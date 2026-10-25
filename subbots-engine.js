// ============================================
//   subbots-engine.js
//   Motor de sub-bots — REEMPLAZADO por el motor de
//   HuTao-Proyect (cmds/socket/subbot.js), adaptado
//   de ESM + baileys estándar a CommonJS +
//   @whiskeysockets/baileys para Esdeath-bot.
//
//   Por qué el cambio: el motor anterior (portado de
//   ELYMAS-bot) traía un watchdog que sondeaba conexiones
//   "sin actividad reciente" y las forzaba a cerrar si no
//   respondían a tiempo, más un backoff exponencial que
//   terminaba dando por perdido un sub-bot tras
//   MAX_RECONNECT_ATTEMPTS (requería !restartbot a mano).
//   En la práctica esto se traducía en desvinculaciones
//   frecuentes de sub-bots que en realidad seguían sanos.
//   El motor de HuTao es deliberadamente más simple: no
//   tiene watchdog ni backoff — ante cualquier corte que no
//   sea logout real, simplemente reintenta a los 3s, sin
//   límite de intentos. A cambio se pierde el registro
//   persistente en JSON, la cola de mensajes pendientes
//   durante el hueco de reconexión, y el aviso "dejo de
//   intentar" (onGiveUp queda como no-op, ya que este motor
//   nunca se rinde solo).
//
//   Se mantiene la MISMA interfaz pública que el motor
//   anterior (init, createSubBotDirectory, initializeSubBot,
//   stopSubBot, removeSubBot, restartSubBot,
//   initializeAllSubBots, getSubBot) para que main.js no
//   necesite cambios en sus puntos de integración.
// ============================================

const fs = require("fs");
const path = require("path");
const pino = require("pino");
const {
  makeWASocket,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  DisconnectReason,
} = require("@whiskeysockets/baileys");

// Sockets realmente conectados (solo mientras connection === "open").
const ACTIVE_SUBBOTS = new Map();
// Cache de metadata de grupos (TTL) compartido entre sub-bots — menos llamadas a WA.
const groupMetaCache = new Map(); // jid -> { metadata, ts }
const GROUP_META_TTL_MS = 60 * 60 * 1000; // 1h
// Última actividad por número (para auto-stop por inactividad)
const SUBBOT_LAST_ACTIVITY = new Map(); // number -> timestamp
const SUBBOT_IDLE_MS = Number(process.env.SUBBOT_IDLE_MS) || 24 * 60 * 60 * 1000; // 24h
let _idleWatcherStarted = false;

function touchSubBotActivity(number) {
  if (!number) return;
  SUBBOT_LAST_ACTIVITY.set(String(number), Date.now());
}

function startSubBotIdleWatcher() {
  if (_idleWatcherStarted) return;
  _idleWatcherStarted = true;
  setInterval(() => {
    const now = Date.now();
    for (const [number, sock] of [...ACTIVE_SUBBOTS.entries()]) {
      const last = SUBBOT_LAST_ACTIVITY.get(String(number)) || sock.__lastActivity || 0;
      if (last && now - last > SUBBOT_IDLE_MS) {
        log("info", `💤 Sub-bot ${number} inactivo >${Math.round(SUBBOT_IDLE_MS / 3600000)}h — deteniendo para liberar RAM`);
        try { stopSubBot(number); } catch (e) {
          log("error", `Error auto-stop sub-bot ${number}: ${e?.message || e}`);
        }
      }
    }
    // Limpiar cache de grupos viejo
    for (const [jid, hit] of groupMetaCache) {
      if (now - hit.ts > GROUP_META_TTL_MS) groupMetaCache.delete(jid);
    }
  }, 15 * 60 * 1000); // revisar cada 15 min
}
// Números detenidos a propósito (!stopbot / !delsubbot): no se reconectan solos.
const STOPPED_SUBBOTS = new Set();
// Evita arrancar el mismo número dos veces en paralelo (ej. el auto-arranque
// al iniciar el proceso todavía está creando el socket de X cuando un !reload
// manual pide arrancar X de nuevo). Sin esto, dos sockets compitiendo por el
// mismo número entran en un loop de "connectionReplaced" que se ve
// exactamente como "el sub-bot se desvincula solo".
const STARTING_SUBBOTS = new Set();
// Cuenta intentos consecutivos de 401/403 por número (igual que HuTao: 3 y se borra la sesión).
const AUTH_FAIL_ATTEMPTS = new Map();
// Timers de "nunca se conectó tras pedir el código" (igual idea que antes, más simple).
const CLEANUP_TIMEOUTS = new Map();
const CLEANUP_TIMEOUT_MS = 2 * 60 * 1000;
const PAIRING_TIMEOUT_MS = 30_000;
const RECONNECT_DELAY_MS = 3000;

const _deps = {
  subBotsFolder: "./auth_info_subbots",
  browser: ["Ubuntu", "Chrome", "20.0.04"],
  getBaileysVersion: async () => undefined,
  handler: async () => {},
  onLog: (_level, _text) => {},
  onSocketCreated: () => {},
  onConnected: async () => {},
  onDisconnected: () => {},
  onLoggedOut: async () => {},
  onInitFailed: async () => {},
  // El motor de HuTao no se rinde solo (reintenta siempre), así que este
  // hook prácticamente nunca se dispara. Se conserva por compatibilidad
  // de interfaz con main.js.
  onGiveUp: async () => {},
  getMainBotNumber: () => null,
  onCleanupTimeout: async () => {},
};

function log(level, text) {
  try { _deps.onLog(level, text); } catch {}
}

function init(deps = {}) {
  Object.assign(_deps, deps);
  if (!fs.existsSync(_deps.subBotsFolder)) fs.mkdirSync(_deps.subBotsFolder, { recursive: true });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function bareNumber(id) {
  return String(id || "").replace(/\D/g, "");
}

function createSubBotDirectory(number) {
  const dir = path.join(_deps.subBotsFolder, String(number));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Antes leía un registry.json; ahora se limita a reportar si hay un socket
// activo o una sesión guardada en disco para ese número (mismo uso que le
// da main.js: chequeo de existencia, no lectura de metadata).
function getSubBot(number) {
  if (ACTIVE_SUBBOTS.has(number)) return { number, connected: true };
  const credsPath = path.join(createSubBotDirectory(number), "creds.json");
  if (fs.existsSync(credsPath)) return { number, connected: false };
  return null;
}

function removeSubBot(number) {
  STOPPED_SUBBOTS.add(number);
  ACTIVE_SUBBOTS.delete(number);
  AUTH_FAIL_ATTEMPTS.delete(number);
  const timer = CLEANUP_TIMEOUTS.get(number);
  if (timer) { clearTimeout(timer); CLEANUP_TIMEOUTS.delete(number); }
  try {
    fs.rmSync(createSubBotDirectory(number), { recursive: true, force: true });
  } catch (e) {
    log("error", `No se pudo eliminar la sesión de ${number}: ${e?.message || e}`);
  }
  return true;
}

async function stopSubBot(number) {
  STOPPED_SUBBOTS.add(number);
  const sock = ACTIVE_SUBBOTS.get(number);
  ACTIVE_SUBBOTS.delete(number);
  if (!sock) {
    log("warn", `⚠️ No hay socket activo para ${number}`);
    return true;
  }
  try {
    if (typeof sock.ws?.close === "function") sock.ws.close();
    else if (typeof sock.end === "function") sock.end(undefined);
  } catch (e) {
    log("error", `Error cerrando subbot ${number}: ${e?.message || e}`);
  }
  return true;
}

async function restartSubBot(number, options = {}) {
  STOPPED_SUBBOTS.delete(number);
  await stopSubBot(number);
  STOPPED_SUBBOTS.delete(number);
  await delay(2000);
  return initializeSubBot(number, options);
}

// Igual que antes: no espera a que la conexión llegue a "open" — resuelve
// apenas hay socket (y, si se pidió código, apenas se generó el código).
// La conexión real y el aviso al owner ocurren después, vía onConnected.
async function initializeSubBot(number, options = {}) {
  if (STARTING_SUBBOTS.has(number)) {
    log("warn", `⏳ Subbot ${number}: ya se está iniciando, se ignora este segundo intento en paralelo.`);
    return null;
  }
  STARTING_SUBBOTS.add(number);
  STOPPED_SUBBOTS.delete(number);
  const sessionFolder = createSubBotDirectory(number);
  const { state, saveCreds } = await useMultiFileAuthState(sessionFolder);
  const version = await _deps.getBaileysVersion().catch(() => undefined);

  let sock;
  try {
    sock = makeWASocket({
      ...(version ? { version } : {}),
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      browser: _deps.browser,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" })),
      },
      shouldIgnoreJid: (jid) => typeof jid === "string" && jid.endsWith("@broadcast"),
      // Opciones ligeras (menos RAM/CPU por sub-bot)
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
      keepAliveIntervalMs: 60_000,
      getMessage: async () => undefined,
      cachedGroupMetadata: async (jid) => {
        const hit = groupMetaCache.get(jid);
        if (hit && Date.now() - hit.ts < GROUP_META_TTL_MS) return hit.metadata;
        return undefined;
      },
    });
    // Marcar actividad y refrescar cache de grupos en mensajes
    sock.__lastActivity = Date.now();
    const _origEvOn = sock.ev.on.bind(sock.ev);
    // activity se actualiza en el handler de messages más abajo
  } catch (error) {
    STARTING_SUBBOTS.delete(number);
    log("error", `❌ Error creando socket para subbot ${number}: ${error?.message || error}`);
    try { await _deps.onInitFailed(number, options); } catch {}
    return null;
  }
  // El socket ya existe y está registrado (onSocketCreated corre más abajo);
  // de acá en más, reconexiones futuras de este número pasan por el mismo
  // socket/listener, no por una llamada paralela a initializeSubBot — se
  // puede liberar el guard.
  STARTING_SUBBOTS.delete(number);

  sock.ev.on("creds.update", async (...args) => {
    try {
      await saveCreds(...args);
    } catch (err) {
      if (err?.code === "ENOENT") return; // sesión ya eliminada, nada que guardar
      log("error", `saveCreds falló para el subbot ${number}: ${err?.message || err}`);
    }
  });

  try { _deps.onSocketCreated(number, sock, options); } catch {}

  let botReady = false;
  let bootTime = Date.now();

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (!botReady || type !== "notify") return;
    touchSubBotActivity(number);
    sock.__lastActivity = Date.now();
    for (const message of messages) {
      try {
        if (!message?.message || message.key?.remoteJid === "status@broadcast") continue;
        if ((message.messageTimestamp * 1000) < bootTime - 15_000) continue;
        if (message.message.ephemeralMessage) message.message = message.message.ephemeralMessage.message;
        // Refrescar cache de grupo si el mensaje viene de un grupo
        const rjid = message.key?.remoteJid;
        if (rjid && String(rjid).endsWith("@g.us") && !groupMetaCache.has(rjid)) {
          sock.groupMetadata(rjid).then((meta) => {
            if (meta) groupMetaCache.set(rjid, { metadata: meta, ts: Date.now() });
          }).catch(() => {});
        }
        await _deps.handler(sock, message);
      } catch (e) {
        log("error", `Subbot ${number}: error procesando mensaje → ${e?.message || e}`);
      }
    }
  });

  return new Promise((resolvePromise) => {
    let settled = false;
    const settle = (value) => {
      if (!settled) { settled = true; resolvePromise(value); }
    };

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect } = update;

      if (connection === "open") {
        botReady = true;
        bootTime = Date.now();

        const realNumber = bareNumber(sock.user?.id) || number;
        let mainNum = null;
        try { mainNum = _deps.getMainBotNumber(); } catch {}
        if (mainNum && realNumber && realNumber === bareNumber(mainNum)) {
          log("error", `🚫 Subbot ${number} reportó el mismo número que el bot principal — conexión rechazada.`);
          try { sock.ws?.close?.(); } catch {}
          removeSubBot(number);
          settle(null);
          return;
        }

        ACTIVE_SUBBOTS.set(number, sock);
        touchSubBotActivity(number);
        startSubBotIdleWatcher();
        AUTH_FAIL_ATTEMPTS.delete(number);

        const cleanupTimer = CLEANUP_TIMEOUTS.get(number);
        if (cleanupTimer) { clearTimeout(cleanupTimer); CLEANUP_TIMEOUTS.delete(number); }

        log("success", `✅ SUBBOT CONECTADO: ${number}`);
        try { await _deps.onConnected(number, sock, options); } catch (e) { log("error", `onConnected(${number}) → ${e?.message || e}`); }
      }

      if (connection === "close") {
        botReady = false;
        ACTIVE_SUBBOTS.delete(number);
        try { _deps.onDisconnected(number, sock, options); } catch {}

        const code = lastDisconnect?.error?.output?.statusCode || 0;
        log("warn", `⚠️ Conexión cerrada: ${number} (código: ${code || "desconocido"})`);

        if (STOPPED_SUBBOTS.has(number)) {
          log("warn", `⛔ Subbot detenido manualmente: ${number}`);
          return;
        }

        // 401/403: igual que HuTao — 3 intentos y se borra la sesión.
        if ([401, 403].includes(code)) {
          const attempts = (AUTH_FAIL_ATTEMPTS.get(number) || 0) + 1;
          AUTH_FAIL_ATTEMPTS.set(number, attempts);
          if (attempts < 3) {
            log("warn", `Subbot ${number}: conexión cerrada (${code}), intento ${attempts}/3 → reintentando...`);
            setTimeout(() => {
              initializeSubBot(number, { ...options, generatePairingCode: false }).catch(() => {});
            }, RECONNECT_DELAY_MS);
          } else {
            log("warn", `Subbot ${number}: falló tras 3 intentos (${code}) — eliminando sesión.`);
            AUTH_FAIL_ATTEMPTS.delete(number);
            removeSubBot(number);
            try { await _deps.onLoggedOut(number, options); } catch {}
          }
          settle(null);
          return;
        }

        // Logout real desde el teléfono: no tiene sentido reintentar.
        if (code === DisconnectReason.loggedOut) {
          removeSubBot(number);
          try { await _deps.onLoggedOut(number, options); } catch {}
          settle(null);
          return;
        }

        // Cualquier otro corte (red, timeout, reemplazo de conexión, etc.):
        // reintentar siempre a los 3s, sin límite de intentos ni backoff —
        // esto es lo que evita que un sub-bot sano quede "dado por muerto".
        setTimeout(() => {
          if (!STOPPED_SUBBOTS.has(number)) {
            initializeSubBot(number, { ...options, generatePairingCode: false }).catch(() => {});
          }
        }, RECONNECT_DELAY_MS);

        settle(null);
      }
    });

    if (options.generatePairingCode && !state.creds.registered) {
      setTimeout(async () => {
        try {
          const phoneNumber = String(options.phoneNumber || number).replace(/\D/g, "");
          if (!phoneNumber) throw new Error("Número inválido");
          log("info", `📱 Solicitando código para: ${phoneNumber}`);
          const pairingCode = await Promise.race([
            sock.requestPairingCode(phoneNumber),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error(`Timeout esperando el código de emparejamiento (${PAIRING_TIMEOUT_MS / 1000}s)`)), PAIRING_TIMEOUT_MS)
            ),
          ]);
          log("info", `🔐 Código generado: ${pairingCode}`);
          settle({ sock, pairingCode });

          // Si nunca llega a conectar tras pedir el código, se limpia solo.
          const existingTimer = CLEANUP_TIMEOUTS.get(number);
          if (existingTimer) clearTimeout(existingTimer);
          CLEANUP_TIMEOUTS.set(number, setTimeout(async () => {
            CLEANUP_TIMEOUTS.delete(number);
            if (!ACTIVE_SUBBOTS.has(number)) {
              log("warn", `🧹 Subbot ${number} nunca se conectó tras pedir el código — eliminando registro.`);
              STOPPED_SUBBOTS.add(number);
              try { sock.ws?.close?.(); } catch {}
              removeSubBot(number);
              try { await _deps.onCleanupTimeout(number, options); } catch {}
            }
          }, CLEANUP_TIMEOUT_MS));
        } catch (error) {
          log("error", `❌ Error generando código para subbot ${number}: ${error?.message || error}`);
          try { await _deps.onInitFailed(number, options); } catch {}
          settle(null);
        }
      }, 3000);
    } else {
      // Reconexión de una sesión ya vinculada: no hay código que esperar,
      // se resuelve de inmediato (igual que antes) y el resto ocurre async
      // vía connection.update.
      settle(sock);
    }
  });
}

// ── Auto-carga al iniciar: recorre las carpetas con creds.json y reconecta. ──
async function initializeAllSubBots(defaultOptions = {}) {
  const folder = _deps.subBotsFolder;
  if (!fs.existsSync(folder)) return;

  const numbers = fs.readdirSync(folder).filter((dir) => {
    const credsPath = path.join(folder, dir, "creds.json");
    return fs.existsSync(credsPath);
  });

  for (const number of numbers) {
    if (ACTIVE_SUBBOTS.has(number)) continue;
    try {
      log("info", `🔄 Iniciando subbot: ${number}`);
      await initializeSubBot(number, { ...defaultOptions, generatePairingCode: false });
    } catch (error) {
      log("error", `No se pudo recargar sub-bot ${number} → ${error?.message || error}`);
    }
    // Desincroniza los arranques para no generar ráfagas simultáneas de
    // sondas a WhatsApp desde la misma IP.
    await delay(2500 + Math.random() * 1500);
  }
}

function disconnectAllSubBots() {
  for (const [number, sock] of ACTIVE_SUBBOTS) {
    STOPPED_SUBBOTS.add(number);
    try {
      if (typeof sock.ws?.close === "function") sock.ws.close();
      else if (typeof sock.end === "function") sock.end(undefined);
    } catch {}
    ACTIVE_SUBBOTS.delete(number);
  }
}

module.exports = {
  init,
  ACTIVE_SUBBOTS,
  createSubBotDirectory,
  getSubBot,
  removeSubBot,
  initializeSubBot,
  initializeAllSubBots,
  stopSubBot,
  restartSubBot,
  disconnectAllSubBots,
  touchSubBotActivity,
  startSubBotIdleWatcher,
  SUBBOT_IDLE_MS,
};
