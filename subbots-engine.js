// ============================================
//   subbots-engine.js — v2.6.87 · MOTOR RECONSTRUIDO
//
//   Mismo contrato público que antes (init, initializeSubBot,
//   initializeAllSubBots, stopSubBot, removeSubBot, restartSubBot,
//   getSubBot, ACTIVE_SUBBOTS, caché de metadata de grupos…), pero con
//   la lógica de conexión rehecha:
//
//   · UNA "ranura" por número (slots) con un contador de generación:
//     los eventos de un socket viejo se ignoran, así un socket muerto ya
//     no puede borrar al nuevo de ACTIVE_SUBBOTS ni disparar otra
//     reconexión. Nunca hay dos sockets vivos para el mismo número (eso
//     era lo que se veía como "se desvincula solo" / bucle de 440).
//   · UN solo planificador de reintentos por número (antes había tres
//     caminos que reconectaban a la vez: close, stallWatch y fleetHealth).
//   · Backoff exponencial con jitter (2→60 s; premium 1→30 s) que se
//     reinicia tras 60 s estable: un corte de red ya no hace que 60 subs
//     reconecten a la vez cada 2 s, ni martillea a WhatsApp si algo falla.
//   · UN solo vigilante global (30 s) en vez de un intervalo por socket.
//   · Si abrir la sesión falla (creds corruptos, disco), el sub se
//     reintenta solo; antes quedaba bloqueado hasta reiniciar el bot.
//   · Toda la dependencia del fork (código de desconexión, estado del WS,
//     cierre) pasa por lib/waCompat.js.
// ============================================

const fs = require("fs");
const path = require("path");
const pino = require("pino");
const { createMsgStore, createRetryCache } = require("./lib/msgStore");
const { createConflictGuard } = require("./lib/sessionGuard");
const credsBackup = require("./lib/credsBackup"); // v2.6.62: respaldo de creds tras cada guardado
const disconnectLog = require("./lib/disconnectLog"); // v2.6.62: diario de desconexiones
const { getDisconnectCode, wsState, closeSock, killSock } = require("./lib/waCompat"); // v2.6.87
// Reemplazos de conexión (440) por sub-bot: ver lib/sessionGuard.js
const SUB_CONFLICTS = createConflictGuard();

// MEM FIX: Baileys cierra sus cachés internas al terminar un socket, pero la
// caché de llaves Signal que crea makeCacheableSignalKeyStore() la crea quien
// lo llama y nadie la cierra. Su timer interno (aunque sea unref) mantiene viva
// cada instancia para siempre: 1 fuga por cada reconexión de cada sub-bot.
let NodeCacheCtor = null;
try {
  const nc = require("@cacheable/node-cache");
  NodeCacheCtor = nc.NodeCache || nc.default || nc;
} catch {}
const {
  makeWASocket,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  DisconnectReason,
  downloadMediaMessage,
} = require("@whiskeysockets/baileys");
// v2.6.70 · Guardar view-once ANTES de los filtros que descartan mensajes
// (timestamp viejo, cola vencida): si se descarta primero, !vv nunca la ve.
require("./lib/protoPatch"); // v2.6.72 · campos audioStickerMessage/audioMessage que el Baileys oficial no trae
const viewOnceCache = require("./lib/viewOnceCache");
// v2.6.220 · true solo dentro de fleet-worker.js (proceso hijo de sub-bots).
const IS_FLEET_WORKER = Boolean(process.env.ESDEATH_FLEET_WORKER);
function rememberViewOnce(sock, message) {
  try { viewOnceCache.remember(sock, message, downloadMediaMessage, pino({ level: "silent" })); } catch (_) {}
}

// Sockets realmente conectados (solo mientras connection === "open").
const ACTIVE_SUBBOTS = new Map();
// Cache de metadata de grupos (TTL) compartido entre sub-bots — menos llamadas a WA.
const groupMetaCache = new Map(); // jid -> { metadata, ts }
const groupMetaInflight = new Set(); // jids con groupMetadata() en curso
const GROUP_META_TTL_MS = 5 * 60 * 1000; // 5 min (1h dejaba participantes desactualizados)
// Última actividad por número (para auto-stop por inactividad)
const SUBBOT_LAST_ACTIVITY = new Map(); // number -> timestamp
// v2.6.86 · Por defecto NO se apagan por inactividad (0 = desactivado).
// Antes: 24h y el sub quedaba muerto hasta un reinicio manual. Si quieres
// el comportamiento viejo: SUBBOT_IDLE_MS=86400000 (ms).
const SUBBOT_IDLE_MS = process.env.SUBBOT_IDLE_MS != null && String(process.env.SUBBOT_IDLE_MS).trim() !== ""
  ? Number(process.env.SUBBOT_IDLE_MS)
  : 0;
let _idleWatcherStarted = false;

// Ajustable con GROUP_META_MAX (antes 300 fijo). Cada entrada puede pesar 20-150 KB en grupos grandes.
const GROUP_META_MAX_ENTRIES = Math.max(50, Number(process.env.GROUP_META_MAX) || 150);
// Mensajes guardados por sub-bot (solo para reintentos de descifrado). Antes 300; con 100 sub-bots
// eran ~30.000 mensajes en RAM. Ajustable con SUBBOT_MSGSTORE_MAX.
const SUBBOT_MSGSTORE_MAX = Math.max(50, Number(process.env.SUBBOT_MSGSTORE_MAX) || 120);
// Mensajes ENVIADOS por sub-bot que se guardan para reintentos (los que de verdad se piden).
const SUBBOT_SENT_MAX = Math.max(50, Number(process.env.SUBBOT_SENT_MAX) || 250);

// MEM FIX: en las reconexiones se reenviaba { ...options } completo, con
// ownerSock (socket del bot principal) y ownerMsg (mensaje original). Cada
// cierre de sub-bot dejaba al socket principal VIEJO referenciado desde los
// closures de los 30 sub-bots, así que nunca se liberaba tras reconectar el
// principal. main.js ya mantiene subBots[n].ownerSock actualizado, así que
// en reconexiones no hace falta arrastrarlos.
function reconnectOptions(options = {}) {
  // v2.6.220 · __fleetDirect (modo varios procesos) solo vale para el primer intento.
  const { ownerSock, ownerMsg, __fleetDirect, ...rest } = options;
  // v2.6.93: si el socket cae durante el pairing, la sesión se
  // cierra en silencio (sin mandar códigos nuevos al chat, pedido
  // del owner 2026-12-05); el usuario vuelve a pedir !code.
  if (options.phoneNumber) PAIRING_SESSIONS.delete(String(options.phoneNumber));
  return { ...rest, generatePairingCode: false };
}

function cacheGroupMeta(jid, metadata) {
  _cacheGroupMetaQuiet(jid, metadata);
  // v2.6.220 · Modo varios procesos: se comparte con los demás procesos.
  if (_metaHook) { try { _metaHook(jid, metadata); } catch (_) {} }
}
function _cacheGroupMetaQuiet(jid, metadata) {
  groupMetaCache.set(jid, { metadata, ts: Date.now() });
  while (groupMetaCache.size > GROUP_META_MAX_ENTRIES) {
    groupMetaCache.delete(groupMetaCache.keys().next().value);
  }
}
// v2.6.220 · null en modo de 1 proceso (FLEET_WORKERS=0): no hace nada.
let _metaHook = null;
const _metaHookLast = new Map(); // jid -> último envío (máx. 1 cada 30 s por grupo)
function _fleetSetMetaHook(fn) {
  _metaHook = typeof fn === "function"
    ? (jid, metadata) => {
        const now = Date.now();
        if (now - (_metaHookLast.get(jid) || 0) < 30_000) return;
        _metaHookLast.set(jid, now);
        if (_metaHookLast.size > 2000) _metaHookLast.delete(_metaHookLast.keys().next().value);
        fn(jid, metadata);
      }
    : null;
}

// ── Metadata de grupos COMPARTIDA (principal + todos los sub-bots) ──────
// Antes: cada bot pedía groupMetadata() a WhatsApp por su cuenta y, al entrar
// o salir alguien, se BORRABA la caché → los N bots del grupo la pedían a la
// vez justo cuando había que mandar la bienvenida → "rate-overlimit".
// Ahora: una sola petición en curso por grupo, la caché se ACTUALIZA (no se
// borra) cuando entra/sale alguien, y si WhatsApp limita se usa la copia vieja.
const groupMetaPromises = new Map(); // jid -> Promise
function getCachedGroupMeta(jid, { allowStale = false } = {}) {
  const hit = groupMetaCache.get(jid);
  if (!hit) return undefined;
  if (allowStale || Date.now() - hit.ts < GROUP_META_TTL_MS) return hit.metadata;
  return undefined;
}
async function getGroupMetaShared(sock, jid) {
  const fresh = getCachedGroupMeta(jid);
  if (fresh) return fresh;
  if (groupMetaPromises.has(jid)) return groupMetaPromises.get(jid);
  const p = (async () => {
    try {
      const meta = await sock.groupMetadata(jid);
      if (meta) cacheGroupMeta(jid, meta);
      return meta;
    } catch (e) {
      const stale = getCachedGroupMeta(jid, { allowStale: true });
      if (stale) return stale; // rate-overlimit u otro fallo: mejor datos viejos que nada
      throw e;
    } finally {
      groupMetaPromises.delete(jid);
    }
  })();
  groupMetaPromises.set(jid, p);
  return p;
}
function _pid(p) {
  return typeof p === "string" ? p : (p?.id || p?.jid || p?.lid || p?.phoneNumber || "");
}
/** Aplica un group-participants.update a la caché en vez de borrarla. */
function patchGroupParticipants(update) {
  const jid = update?.id || update?.groupId;
  const hit = jid && groupMetaCache.get(jid);
  if (!hit?.metadata) return;
  const action = String(update?.action || "").toLowerCase();
  const ids = (Array.isArray(update?.participants) ? update.participants : [update?.participants]).filter(Boolean);
  const meta = { ...hit.metadata, participants: [...(hit.metadata.participants || [])] };
  const same = (a, p) => {
    const keys = [p?.id, p?.jid, p?.lid, p?.phoneNumber, typeof p === "string" ? p : null].filter(Boolean);
    return keys.includes(a.id) || (a.lid && keys.includes(a.lid)) || (a.phoneNumber && keys.includes(a.phoneNumber));
  };
  if (action === "add") {
    for (const p of ids) {
      if (!meta.participants.some((a) => same(a, p))) {
        meta.participants.push(typeof p === "string" ? { id: p, admin: null } : { ...p, id: _pid(p), admin: null });
      }
    }
  } else if (action === "remove" || action === "leave") {
    meta.participants = meta.participants.filter((a) => !ids.some((p) => same(a, p)));
  } else if (action === "promote" || action === "demote") {
    meta.participants = meta.participants.map((a) =>
      ids.some((p) => same(a, p)) ? { ...a, admin: action === "promote" ? "admin" : null } : a
    );
  } else {
    groupMetaCache.delete(jid);
    return;
  }
  meta.size = meta.participants.length;
  // Se conserva el ts original: al vencer el TTL se pide la versión real igual.
  groupMetaCache.set(jid, { metadata: meta, ts: hit.ts });
}
// v2.6.217 · Para ENVIAR, Baileys solo necesita la lista de participantes,
// que ya se mantiene al día con group-participants.update. Se acepta una
// copia de hasta 30 min (antes 5): pasado eso Baileys pedía la metadata
// completa a WhatsApp en cada envío, lo que en grupos grandes es lento.
const SEND_META_MAX_AGE_MS = 30 * 60 * 1000;
function cachedGroupMetadataFn(jid) {
  const hit = groupMetaCache.get(jid);
  if (hit && Date.now() - hit.ts < SEND_META_MAX_AGE_MS) return hit.metadata;
  return undefined;
}

function touchSubBotActivity(number) {
  if (!number) return;
  SUBBOT_LAST_ACTIVITY.set(String(number), Date.now());
}

function startSubBotIdleWatcher() {
  if (_idleWatcherStarted) return;
  _idleWatcherStarted = true;
  setInterval(() => {
    const now = Date.now();
    // Solo si SUBBOT_IDLE_MS > 0 (por defecto 0 = nunca apagar por idle).
    // Si se detiene, se marca SHED_FOR_RAM para que pueda reanudarse solo.
    // v2.6.86 · Auto-stop por inactividad DESACTIVADO (nunca se apagan solos).
    for (const [jid, hit] of groupMetaCache) {
      if (now - hit.ts > SEND_META_MAX_AGE_MS) groupMetaCache.delete(jid); // v2.6.217
    }
  }, 15 * 60 * 1000);
}

// ── Estado de conexión por número ───────────────────────────────────────
// Números detenidos a propósito (!stopbot / !delsubbot): no se reconectan solos.
const STOPPED_SUBBOTS = new Set();
// Sub-bots apagados SOLO por falta de RAM (number -> timestamp). Hoy el shed está
// desactivado (v2.6.86), pero resumeShedSubBots sigue funcionando por compatibilidad.
const SHED_FOR_RAM = new Map();
let _lastShedAt = 0;
let _baseRssMb = null;        // RSS justo antes de cargar sub-bots (referencia para medir el costo por sub-bot)
let _resumeOptions = { isCode: false };
// Evita arrancar el mismo número dos veces en paralelo (auto-arranque + !reload).
const STARTING_SUBBOTS = new Set();
// Intentos consecutivos de 401/403 por número (3 y se borra la sesión).
const AUTH_FAIL_ATTEMPTS = new Map();
// Timers de "nunca se conectó tras pedir el código".
const CLEANUP_TIMEOUTS = new Map();
const CLEANUP_TIMEOUT_MS = 5 * 60 * 1000; // v2.6.91: 2 min era poco con conexiones lentas
// v2.6.91 · Sesiones de pairing por código en curso: si el socket se
// cae antes de vincular, la reconexión genera un código NUEVO y el
// anterior muere; sin avisar, el usuario introduce el viejo y WhatsApp
// responde «No se pudo vincular el dispositivo». delivered=true marca
// que el primer código ya salió por settle(); los siguientes van por
// _deps.onPairingCode para que main.js mande el código fresco al chat.
const PAIRING_SESSIONS = new Map();
const PAIRING_TIMEOUT_MS = 30_000;
const RECONNECT_DELAY_MS = 2000; // reintento base de un sub normal (premium: 1 s)
const BACKOFF_CAP_MS = 60_000;
const BACKOFF_CAP_PREMIUM_MS = 30_000;
const STABLE_MS = 60_000; // tras este tiempo abierto, el backoff vuelve a cero
const FLEET_TICK_MS = 30_000;

// Ranura por número: { gen, sock, ctl, timer, backoff, strikes, options, ticks }
//  gen    — sube cada vez que se crea o se retira un socket; los listeners comparan
//           su generación con la actual y se ignoran si ya no coincide.
//  timer  — el ÚNICO reintento pendiente de ese número (nunca dos).
const slots = new Map();
function slotOf(number) {
  let s = slots.get(number);
  if (!s) {
    s = { gen: 0, sock: null, ctl: null, timer: null, backoff: 0, strikes: 0, options: {}, ticks: 0 };
    slots.set(number, s);
  }
  return s;
}

const _deps = {
  subBotsFolder: "./auth_info_subbots",
  browser: ["Chrome", "Android", "13.0.0"], // view-once + misma identidad que el principal
  getBaileysVersion: async () => undefined,
  handler: async () => {},
  onLog: (_level, _text) => {},
  onSocketCreated: () => {},
  onConnected: async () => {},
  onPairingCode: async () => {}, // v2.6.91: código fresco tras reconexión durante el pairing
  onDisconnected: () => {},
  onSessionConflict: () => {},
  onLoggedOut: async () => {},
  onInitFailed: async () => {},
  // Se conserva por compatibilidad de interfaz con main.js: este motor nunca se rinde solo.
  onGiveUp: async () => {},
  getMainBotNumber: () => null,
  onCleanupTimeout: async () => {},
  // ¿Es premium este sub-bot? Lo inyecta main.js (el motor no conoce el sistema premium).
  isPremium: () => false,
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

// "Premium siempre online y primero": no se apagan, arrancan primero, reconectan
// más rápido y guardan más mensajes al reconectar.
function isPremiumNumber(number) {
  try { return Boolean(_deps.isPremium?.(String(number))); } catch { return false; }
}

// Reintento BASE por sub: premium 1 s, normal 2 s. El backoff parte de aquí.
// NO aplica al 440 (SUB_CONFLICTS), que lleva su propia pausa.
function reconnectDelayMs(number) {
  return isPremiumNumber(number) ? 1000 : RECONNECT_DELAY_MS;
}

/**
 * Siguiente espera de reintento con backoff exponencial y jitter.
 * La primera es exactamente la base; las siguientes duplican hasta el tope.
 */
function nextBackoffMs(number) {
  const s = slotOf(number);
  const base = reconnectDelayMs(number);
  const cap = isPremiumNumber(number) ? BACKOFF_CAP_PREMIUM_MS : BACKOFF_CAP_MS;
  const n = s.backoff++;
  if (n === 0) return base;
  const raw = Math.min(cap, base * 2 ** Math.min(n, 8));
  return Math.round(raw * (0.8 + Math.random() * 0.4));
}

// Cola de mensajes al reconectar: los premium guardan el doble y por el doble de tiempo.
function pendingLimitsFor(number) {
  // v2.6.192 · TTL alineado con la guardia anti-replay (45 s): encolar
  // más tiempo solo servía para ejecutar comandos ya viejos al abrir.
  return isPremiumNumber(number)
    ? { max: 100, ttlMs: 45_000 }
    : { max: 50, ttlMs: 45_000 };
}

// Orden de arranque: los premium primero. Estable para los normales.
function sortBootNumbers(numbers) {
  return [...numbers].sort((a, b) => (isPremiumNumber(b) ? 1 : 0) - (isPremiumNumber(a) ? 1 : 0));
}

// Auto-stop por inactividad desactivado (v2.6.86): nunca hay candidatos.
function idleStopCandidates(_now = Date.now()) {
  return [];
}

function createSubBotDirectory(number) {
  const dir = path.join(_deps.subBotsFolder, String(number));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ── Reintentos: UN solo planificador por número ─────────────────────────
function cancelReconnect(number) {
  const s = slots.get(number);
  if (s?.timer) { clearTimeout(s.timer); s.timer = null; }
}

/** Programa un reintento. Si ya hay uno en cola, no hace nada (nunca dos). */
function scheduleReconnect(number, delayMs, options, why) {
  number = String(number);
  if (STOPPED_SUBBOTS.has(number)) return false;
  const s = slotOf(number);
  if (s.timer) return false;
  if (options) s.options = reconnectOptions(options);
  s.timer = setTimeout(() => {
    s.timer = null;
    if (STOPPED_SUBBOTS.has(number) || ACTIVE_SUBBOTS.has(number)) return;
    initializeSubBot(number, reconnectOptions(s.options)).catch((e) =>
      log("error", `Subbot ${number}: reintento falló → ${e?.message || e}`)
    );
  }, Math.max(0, delayMs));
  log("info", `🔁 Subbot ${number}: reintento en ${Math.round(delayMs / 100) / 10}s${why ? ` (${why})` : ""}`);
  return true;
}

/** Retira un socket: lo cierra y suelta sus listeners/caché unos segundos después. */
function retireSocket(sock) {
  if (!sock) return;
  closeSock(sock);
  // Se espera para no perder el último creds.update que Baileys emite al cerrar.
  setTimeout(() => {
    try { sock.ev?.removeAllListeners?.(); } catch {}
    try { sock.__keyCache?.close?.(); } catch {}
  }, 8000).unref?.();
}

/** Invalida el socket actual del número (sus eventos pasan a ignorarse) y lo retira. */
function dropCurrentSocket(number, { kill = false } = {}) {
  const s = slots.get(number);
  if (!s) return;
  s.gen++;
  const old = s.sock;
  s.sock = null;
  s.ctl = null;
  if (old) {
    if (ACTIVE_SUBBOTS.get(number) === old) ACTIVE_SUBBOTS.delete(number);
    if (kill) killSock(old, new Error("fleet-health"));
    retireSocket(old);
  }
}

// ── Vigilante global de la flota (uno solo, cada 30 s) ──────────────────
let _fleetHealthStarted = false;
function startFleetHealthWatch() {
  if (_fleetHealthStarted) return;
  _fleetHealthStarted = true;
  setInterval(fleetTick, FLEET_TICK_MS).unref?.();
}

// v2.6.226 · La sonda ahora es el ping de WhatsApp Web (lib/waPing.js), igual
// cada ~5 min. Si un socket no tuviera query(), se usa onWhatsApp pero solo
// cada 20 min (antes: onWhatsApp cada 5 min en CADA sub).
const PROBE_EVERY_MS = 5 * 60 * 1000;
const PROBE_ONWA_EVERY_MS = 20 * 60 * 1000;
// v2.6.226 · Presencia "available" periódica APAGADA por defecto (antes cada
// ~2 min en cada sub, 24/7: la cuenta del dueño parecía siempre conectada y su
// teléfono dejaba de recibir notificaciones). SUB_PRESENCE_MIN=<minutos> la
// vuelve a encender con ese intervalo (mínimo 10).
const SUB_PRESENCE_EVERY_MS = (() => {
  const m = Number(process.env.SUB_PRESENCE_MIN || 0);
  return m > 0 ? Math.max(10, m) * 60 * 1000 : 0;
})();
const PROBE_TIMEOUT_MS = 30 * 1000;
const PROBES_PER_TICK = 3;

function fleetTick() {
  try {
    const now = Date.now();
    let probesThisTick = 0;
    for (const [number, s] of [...slots.entries()]) {
      const sock = s.sock;
      if (!sock || !s.ctl || STOPPED_SUBBOTS.has(number) || STARTING_SUBBOTS.has(number)) continue;
      const rs = wsState(sock);

      // Conectado pero nunca llegó "open": se da por listo igual (si el WS no está roto).
      if (!s.ctl.isReady() && sock.user?.id && now - s.ctl.startedAt > 15_000 && (rs === 1 || rs === null)) {
        s.ctl.markReady();
      }

      if (!s.ctl.isReady()) continue;

      if (rs != null && rs !== 1) {
        // WS roto estando "listo" (zombie mudo). Dos pasadas seguidas antes de actuar.
        s.strikes++;
        if (s.strikes >= 2) {
          s.strikes = 0;
          log("warn", `🩺 Flota: sub ${number} WS=${rs} — reconectando`);
          dropCurrentSocket(number, { kill: true });
          scheduleReconnect(number, reconnectDelayMs(number), s.options, `ws=${rs}`);
        }
        continue;
      }

      s.strikes = 0;
      touchSubBotActivity(number);
      sock.__lastActivity = now;

      // v2.6.89 · Sonda activa contra el socket "abierto pero mudo" (WS en estado 1
      // pero WhatsApp ya no entrega nada: el sub deja de responder sin cerrarse).
      // El bot principal ya la tenía (watchdog con onWhatsApp); los subs no.
      // Cada sub se prueba cada ~5 min, máx. 3 por pasada para no cargar la
      // flota; 2 sondas fallidas seguidas → reconexión.
      const _ping = require("./lib/waPing");
      const _canPing = _ping.hasPing(sock);
      const _every = _canPing ? PROBE_EVERY_MS : PROBE_ONWA_EVERY_MS;
      if ((_canPing || typeof sock.onWhatsApp === "function") && !s.probing && now - (s.lastProbe || 0) >= _every && probesThisTick < PROBES_PER_TICK) {
        probesThisTick++;
        s.probing = true;
        s.lastProbe = now;
        const probeNumber = bareNumber(sock.user?.id);
        _ping.probeConnection(sock, { timeoutMs: PROBE_TIMEOUT_MS, number: probeNumber })
          .then(() => { s.probeFails = 0; })
          .catch((err) => {
            if (s.sock !== sock) return; // ya fue reemplazado
            s.probeFails = (s.probeFails || 0) + 1;
            if (s.probeFails >= 2) {
              s.probeFails = 0;
              log("warn", `🩺 Flota: sub ${number} no responde a la sonda (${err?.message || err}) — reconectando`);
              dropCurrentSocket(number, { kill: true });
              scheduleReconnect(number, reconnectDelayMs(number), s.options, "sonda sin respuesta");
            }
          })
          .finally(() => { s.probing = false; });
      }
      // v2.6.226 · Antes: presencia "available" cada ~2 min. Ahora apagada
      // salvo que se pida con SUB_PRESENCE_MIN (ver arriba).
      s.ticks++;
      if (SUB_PRESENCE_EVERY_MS > 0 && now - (s.lastPresence || 0) >= SUB_PRESENCE_EVERY_MS) {
        s.lastPresence = now;
        try { sock.sendPresenceUpdate?.("available")?.catch?.(() => {}); } catch (_) {}
      }
    }
  } catch (e) {
    log("error", `fleet health → ${e?.message || e}`);
  }
}

// ── API: consulta y control ─────────────────────────────────────────────
// Reporta si hay un socket activo o una sesión guardada en disco para ese número.
function getSubBot(number) {
  number = String(number);
  if (ACTIVE_SUBBOTS.has(number)) return { number, connected: true };
  const credsPath = path.join(createSubBotDirectory(number), "creds.json");
  if (fs.existsSync(credsPath)) return { number, connected: false };
  return null;
}

function removeSubBot(number) {
  number = String(number);
  STOPPED_SUBBOTS.add(number);
  SHED_FOR_RAM.delete(number);
  SUBBOT_LAST_ACTIVITY.delete(number);
  AUTH_FAIL_ATTEMPTS.delete(number);
  cancelReconnect(number);
  dropCurrentSocket(number);
  slots.delete(number);
  ACTIVE_SUBBOTS.delete(number);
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
  number = String(number);
  STOPPED_SUBBOTS.add(number);
  SUBBOT_LAST_ACTIVITY.delete(number);
  cancelReconnect(number);
  const had = Boolean(slots.get(number)?.sock) || ACTIVE_SUBBOTS.has(number);
  const orphan = ACTIVE_SUBBOTS.get(number);
  dropCurrentSocket(number);
  if (orphan) { ACTIVE_SUBBOTS.delete(number); retireSocket(orphan); }
  if (!had) log("warn", `⚠️ No hay socket activo para ${number}`);
  return true;
}

async function restartSubBot(number, options = {}) {
  number = String(number);
  await stopSubBot(number);
  await delay(2000);
  STOPPED_SUBBOTS.delete(number);
  const s = slotOf(number);
  s.backoff = 0;
  return initializeSubBot(number, options);
}

// ── Conexión de un sub-bot ──────────────────────────────────────────────
// No espera a que la conexión llegue a "open": resuelve apenas hay socket (y, si
// se pidió código, apenas se generó el código). El resto ocurre vía connection.update.
async function initializeSubBot(number, options = {}) {
  number = String(number);
  if (STARTING_SUBBOTS.has(number)) {
    log("warn", `⏳ Subbot ${number}: ya se está iniciando, se ignora este segundo intento en paralelo.`);
    return null;
  }
  STARTING_SUBBOTS.add(number);
  let released = false;
  const release = () => { if (!released) { released = true; STARTING_SUBBOTS.delete(number); } };

  try {
    STOPPED_SUBBOTS.delete(number);
    cancelReconnect(number);
    const slot = slotOf(number);
    // Nunca dos sockets vivos para el mismo número.
    if (slot.sock) dropCurrentSocket(number);
    const gen = ++slot.gen;
    const live = () => slot.gen === gen;
    slot.options = reconnectOptions(options);

    const sessionFolder = createSubBotDirectory(number);
    // Si creds.json quedó corrupto (corte a mitad de escritura o disco lleno),
    // restaurar la copia sana ANTES de abrir la sesión.
    credsBackup.restoreIfCorrupt(sessionFolder, {
      warn: (...a) => log("warn", a.join(" ")),
      error: (...a) => log("error", a.join(" ")),
    });

    let state, saveCreds, version;
    try {
      ({ state, saveCreds } = await useMultiFileAuthState(sessionFolder));
      version = await _deps.getBaileysVersion().catch(() => undefined);
    } catch (error) {
      log("error", `❌ Subbot ${number}: no se pudo abrir la sesión → ${error?.message || error}`);
      try { await _deps.onInitFailed(number, options); } catch {}
      if (!options.generatePairingCode) scheduleReconnect(number, nextBackoffMs(number), options, "sesión no abrió");
      return null;
    }

    // RAM: cada sub-bot guarda pocos mensajes (solo para reintentos de descifrado).
    // Los ENVIADOS van aparte (no los saca la caché de recibidos) y se guardan en disco.
    const msgStore = createMsgStore({
      max: SUBBOT_MSGSTORE_MAX,
      sentMax: SUBBOT_SENT_MAX,
      persistFile: path.join(sessionFolder, "esdeath-sent-store.json"),
    });
    const keyCache = NodeCacheCtor
      ? new NodeCacheCtor({ stdTTL: 5 * 60, useClones: false, deleteOnExpire: true })
      : undefined;

    let sock;
    try {
      // _deps.makeWASocket permite inyectar un socket falso en tests.
      sock = (_deps.makeWASocket || makeWASocket)({
        ...(version ? { version } : {}),
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        // FIX código de vinculación: perfil de escritorio mientras no esté vinculado.
        browser: state.creds.registered ? _deps.browser : (_deps.pairingBrowser || ["Ubuntu", "Chrome", "22.04.4"]),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" }), keyCache),
        },
        shouldIgnoreJid: (jid) => typeof jid === "string" && jid.endsWith("@broadcast"),
        // Opciones ligeras (menos RAM/CPU por sub-bot)
        markOnlineOnConnect: false,
        generateHighQualityLinkPreview: false,
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false, // nunca descargar historial
        keepAliveIntervalMs: 20_000,
        // Para que Baileys pueda REENVIAR un mensaje cuando el destinatario no lo pudo
        // descifrar. Con `undefined` el reintento muere y sale "Esperando mensaje".
        getMessage: async (key) => msgStore.get(key),
        msgRetryCounterCache: createRetryCache(10 * 60 * 1000, 500),
        cachedGroupMetadata: async (jid) => cachedGroupMetadataFn(jid),
      });
      sock.__keyCache = keyCache;
      sock.__lastActivity = Date.now();
      msgStore.bind(sock);
      // Forks que traen handleViewOnce: recupera view-once aunque WA oculte la clave.
      try {
        const { handleViewOnce } = require("@whiskeysockets/baileys");
        if (typeof handleViewOnce === "function" && !sock.__vvHandler) {
          sock.__vvHandler = handleViewOnce(sock, {
            onViewOnce: async ({ msg }) => {
              try {
                if (!msg?.key?.id) return;
                require("./lib/viewOnceCache").remember(sock, msg, null, null);
              } catch (_) {}
            },
          });
        }
      } catch (_) {}
      // Metadata de grupos: se ACTUALIZA (no se borra) cuando alguien entra/sale/cambia rol.
      const _dropGroup = (jid) => { if (jid) groupMetaCache.delete(jid); };
      sock.ev.on("group-participants.update", (u) => { try { patchGroupParticipants(u); } catch (_) { _dropGroup(u?.id); } });
      sock.ev.on("groups.update", (l) => { for (const u of l || []) _dropGroup(u?.id); });
    } catch (error) {
      try { keyCache?.close(); } catch {}
      log("error", `❌ Error creando socket para subbot ${number}: ${error?.message || error}`);
      try { await _deps.onInitFailed(number, options); } catch {}
      if (!options.generatePairingCode) scheduleReconnect(number, nextBackoffMs(number), options, "socket no se creó");
      return null;
    }

    slot.sock = sock;
    release(); // el socket ya existe: reconexiones futuras pasan por el planificador

    sock.ev.on("creds.update", async (...args) => {
      try {
        await saveCreds(...args);
        // Copia sana a creds.json.bak tras cada guardado bueno.
        credsBackup.backupAfterSave(sessionFolder);
      } catch (err) {
        if (err?.code === "ENOENT") return; // sesión ya eliminada
        log("error", `saveCreds falló para el subbot ${number}: ${err?.message || err}`);
      }
    });

    try { _deps.onSocketCreated(number, sock, options); } catch {}

    let botReady = false;
    let bootTime = Date.now();
    // Mensajes que llegan antes de estar listo: se encolan (tope 50 / 60 s; premium 100 / 120 s)
    // y se procesan al abrir la conexión.
    const pendingQueue = []; // [{ message, enqueuedAt }]
    const { max: PENDING_MAX, ttlMs: PENDING_TTL_MS } = pendingLimitsFor(number);

    async function processIncoming(message, type = "notify") {
      try {
        if (!message?.message || message.key?.remoteJid === "status@broadcast") return;
        // Guardar la view-once ANTES del filtro de timestamp (!vv puede necesitarla).
        // v2.6.220 · En un proceso de sub-bots (FLEET_WORKERS>0) solo se guarda
        // lo que NO pasa al manejador: lo que sí pasa lo guarda el principal
        // (mismo archivo, un solo escritor).
        if (!IS_FLEET_WORKER) rememberViewOnce(sock, message);
        // v2.6.182 · append = sync/historial al reconectar: NO ejecutar
        // (antes se convertía a notify y re-ejecutaba comandos viejos).
        // Solo se guardó la view-once de arriba.
        if (type === "append") { if (IS_FLEET_WORKER) rememberViewOnce(sock, message); return; }
        // v2.6.192 · Mismo veredicto anti-replay que el principal:
        // sin timestamp, edición, viejo >45 s o cola de reconexión
        // (antes de __openAt) no se ejecuta.
        if (!require("./lib/messageGuard").replayVerdict(message, {
          type: type || "notify",
          openAt: sock.__openAt || 0,
        }).execute) { if (IS_FLEET_WORKER) rememberViewOnce(sock, message); return; }
        if (message.message.ephemeralMessage) message.message = message.message.ephemeralMessage.message;
        // Refrescar la metadata del grupo (una sola petición en curso por grupo).
        const rjid = message.key?.remoteJid;
        if (rjid && String(rjid).endsWith("@g.us")) {
          const hit = groupMetaCache.get(rjid);
          const fresh = hit && Date.now() - hit.ts < GROUP_META_TTL_MS;
          if (!fresh && !groupMetaPromises.has(rjid)) {
            getGroupMetaShared(sock, rjid).catch(() => {});
          }
        }
        await _deps.handler(sock, message, type);
      } catch (e) {
        log("error", `Subbot ${number}: error procesando mensaje → ${e?.message || e}`);
      }
    }

    async function drainPending() {
      if (!pendingQueue.length) return;
      const queued = pendingQueue.splice(0, pendingQueue.length);
      touchSubBotActivity(number);
      sock.__lastActivity = Date.now();
      for (const { message, enqueuedAt, type } of queued) {
        if (Date.now() - enqueuedAt > PENDING_TTL_MS) {
          // Vencido para comandos, pero su view-once aún puede revelarse con !vv.
          rememberViewOnce(sock, message);
          continue;
        }
        await processIncoming(message, type);
      }
    }

    // Control que usa el vigilante global (listo / forzar listo).
    slot.ctl = {
      startedAt: bootTime,
      isReady: () => botReady,
      markReady: () => {
        if (botReady || !live()) return;
        botReady = true;
        sock.__openAt = Date.now(); // v2.6.192 · marca anti-replay
        ACTIVE_SUBBOTS.set(number, sock);
        log("info", `Subbot ${number}: listo por vigilante (sin evento open)`);
        drainPending().catch(() => {});
      },
    };

    // Mensajes que llegan por sincronización de historial (tras una desconexión) no
    // pasan por messages.upsert: sin esto una view-once recibida con el sub caído se pierde.
    sock.ev.on("messaging-history.set", ({ messages }) => {
      try { for (const m of messages || []) rememberViewOnce(sock, m); } catch (_) {}
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (!live()) return; // socket viejo: el nuevo ya recibe estos mensajes
      // Aceptar notify y append (mensajes en cola / sync).
      if (type && type !== "notify" && type !== "append") return;
      if (!botReady) {
        for (const message of messages || []) {
          // v2.6.192 · append/historial nunca se encola para ejecutar:
          // solo se guarda su view-once.
          if (type === "append") { rememberViewOnce(sock, message); continue; }
          if (pendingQueue.length >= PENDING_MAX) {
            // El descartado por tope también puede traer una view-once revelable.
            const dropped = pendingQueue.shift();
            if (dropped?.message) rememberViewOnce(sock, dropped.message);
          }
          pendingQueue.push({ message, enqueuedAt: Date.now(), type });
        }
        return;
      }
      touchSubBotActivity(number);
      sock.__lastActivity = Date.now();
      // v2.6.195 · Máx. 4 en paralelo; lo que espera >30 s en la
      // cola se descarta sin ejecutar (antes 45 s).
      const enqueuedAt = Date.now();
      let idx = 0;
      let running = 0;
      await new Promise((resolvePump) => {
        const pump = () => {
          while (idx < messages.length && running < 4) {
            const message = messages[idx++];
            if (type === "notify" && Date.now() - enqueuedAt > 30_000) continue;
            running++;
            processIncoming(message, type)
              .catch(() => {})
              .finally(() => { running--; pump(); });
          }
          if (idx >= messages.length && running === 0) resolvePump();
        };
        pump();
      });
    });

    return await new Promise((resolvePromise) => {
      let settled = false;
      const settle = (value) => {
        if (!settled) { settled = true; resolvePromise(value); }
      };

      sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, receivedPendingNotifications, isNewLogin, qr } = update;

        // v2.6.91: el código se pide con el socket ya en estado de
        // emparejamiento (llegó el qr), no con un temporizador fijo.
        if (qr) maybeRequestPairingCode();

        // Socket reemplazado o detenido: sus eventos ya no deciden nada.
        if (!live()) {
          if (connection === "open") retireSocket(sock); // nunca dos vivos
          if (connection === "close") {
            try { msgStore.flush(); } catch {}
            // Detenido/retirado sin reemplazo: main.js debe saber que ya no está conectado.
            if (!slots.get(number)?.sock && !ACTIVE_SUBBOTS.has(number)) {
              try { _deps.onDisconnected(number, sock, options); } catch {}
            }
          }
          settle(null);
          return;
        }

        // Mientras WA sincroniza pendientes, marcar listo para no quedar mudo.
        if (receivedPendingNotifications && !botReady && sock.user?.id) {
          botReady = true;
          bootTime = Date.now();
          sock.__openAt = Date.now(); // v2.6.192 · marca anti-replay
          log("info", `Subbot ${number}: sync de pendientes — marcando listo`);
          drainPending().catch(() => {});
        }

        if (connection === "open") {
          PAIRING_SESSIONS.delete(number);
          // v2.6.226 · Igual que en el principal: si conectó, está registrada.
          try {
            if (!state.creds.registered && state.creds.me?.id) {
              state.creds.registered = true;
              sock.ev.emit("creds.update", { registered: true });
              log("warn", `🔐 Sub ${number}: sesión estaba como registered:false — corregida.`);
            }
          } catch (_) {}
          botReady = true;
          bootTime = Date.now();
          sock.__openAt = Date.now(); // v2.6.192 · marca anti-replay
          drainPending().catch(() => {});
          // Estable 60 s: el backoff vuelve a cero. 5 min: se olvidan los reemplazos 440.
          setTimeout(() => { if (live() && ACTIVE_SUBBOTS.get(number) === sock) slot.backoff = 0; }, STABLE_MS).unref?.();
          setTimeout(() => { if (live() && ACTIVE_SUBBOTS.get(number) === sock) SUB_CONFLICTS.reset(number); }, 5 * 60 * 1000).unref?.();

          const realNumber = bareNumber(sock.user?.id) || number;
          let mainNum = null;
          try { mainNum = _deps.getMainBotNumber(); } catch {}
          if (mainNum && realNumber && realNumber === bareNumber(mainNum)) {
            log("error", `🚫 Subbot ${number} reportó el mismo número que el bot principal — conexión rechazada.`);
            removeSubBot(number);
            settle(null);
            return;
          }

          ACTIVE_SUBBOTS.set(number, sock);
          slot.strikes = 0;
          touchSubBotActivity(number);
          startSubBotIdleWatcher();
          try { startFleetHealthWatch(); } catch {}
          AUTH_FAIL_ATTEMPTS.delete(number);

          const cleanupTimer = CLEANUP_TIMEOUTS.get(number);
          if (cleanupTimer) { clearTimeout(cleanupTimer); CLEANUP_TIMEOUTS.delete(number); }

          // Presencia disponible para que no se vea "esperando mensaje" en el cliente.
          try { await sock.sendPresenceUpdate("available"); } catch (_) {}

          log("success", `✅ SUBBOT CONECTADO: ${number}${isNewLogin ? " (nuevo login)" : ""}`);
          try { await _deps.onConnected(number, sock, options); } catch (e) { log("error", `onConnected(${number}) → ${e?.message || e}`); }
        }

        if (connection === "close") {
          botReady = false;
          if (ACTIVE_SUBBOTS.get(number) === sock) ACTIVE_SUBBOTS.delete(number);
          if (slot.sock === sock) { slot.sock = null; slot.ctl = null; }
          try { _deps.onDisconnected(number, sock, options); } catch {}
          try { msgStore.flush(); } catch {}

          const code = getDisconnectCode(lastDisconnect);
          log("warn", `⚠️ Conexión cerrada: ${number} (código: ${code || "desconocido"})`);
          // Diario de desconexiones (motivo real por sub-bot).
          try {
            const reasonName = Object.entries(DisconnectReason).find(([, v]) => v === code)?.[0] || "desconocido";
            disconnectLog.record({ bot: number, reason: reasonName, code });
          } catch (_) {}

          retireSocket(sock); // suelta listeners y caché de llaves del socket muerto

          if (STOPPED_SUBBOTS.has(number)) {
            log("warn", `⛔ Subbot detenido manualmente: ${number}`);
            settle(null);
            return;
          }

          // 401/403: 3 intentos seguidos y se borra la sesión.
          if ([401, 403].includes(code)) {
            const attempts = (AUTH_FAIL_ATTEMPTS.get(number) || 0) + 1;
            AUTH_FAIL_ATTEMPTS.set(number, attempts);
            if (attempts < 3) {
              log("warn", `Subbot ${number}: conexión cerrada (${code}), intento ${attempts}/3 → reintentando...`);
              scheduleReconnect(number, reconnectDelayMs(number) * attempts, options, `${code} ${attempts}/3`);
            } else {
              log("warn", `Subbot ${number}: falló tras 3 intentos (${code}) — eliminando sesión.`);
              AUTH_FAIL_ATTEMPTS.delete(number);
              // v2.6.89 · Copia de seguridad antes de borrar: con un fork nuevo un
              // 401/403 puede ser transitorio y borrarlo sin copia obligaba a
              // volver a vincular. Queda en auth_info_subbots_perdidas/<número>
              // (FUERA de la carpeta de subs: al arrancar se levanta como sub-bot
              // cualquier carpeta con creds.json). Se sobrescribe cada vez.
              try {
                const dir = createSubBotDirectory(number);
                if (fs.existsSync(dir)) {
                  const bak = path.join(path.dirname(path.resolve(_deps.subBotsFolder)), "auth_info_subbots_perdidas", String(number));
                  fs.mkdirSync(path.dirname(bak), { recursive: true });
                  fs.rmSync(bak, { recursive: true, force: true });
                  fs.cpSync(dir, bak, { recursive: true });
                  log("warn", `Copia de la sesión de ${number} en ${bak}`);
                }
              } catch (e) { log("error", `No se pudo copiar la sesión de ${number}: ${e?.message || e}`); }
              removeSubBot(number);
              try { await _deps.onLoggedOut(number, options); } catch {}
            }
            settle(null);
            return;
          }

          // Logout real desde el teléfono (por si el fork usa otro código para loggedOut).
          if (code && code === DisconnectReason.loggedOut) {
            removeSubBot(number);
            try { await _deps.onLoggedOut(number, options); } catch {}
            settle(null);
            return;
          }

          // 440 = otra copia conectó con esta MISMA sesión: espera creciente y aviso.
          if (code === DisconnectReason.connectionReplaced) {
            const g = SUB_CONFLICTS.noteReplaced(number, Date.now(), { uptimeMs: Date.now() - bootTime });
            log("warn", `🔁 Subbot ${number}: sesión reemplazada (${g.count}x en 30 min, ${g.strongCount || 0} fuertes) — reintento en ${Math.round(g.delayMs / 1000)}s.`);
            if (g.conflict) {
              log("error", `⚠️ Subbot ${number}: conflicto de sesión confirmado (${g.count} reemplazos 440 en 30 min). Pausado ${Math.round(g.delayMs / 60000)} min.`);
              try { _deps.onSessionConflict(number, g.count, { ...options, pauseMs: g.delayMs, pauseLevel: g.pauseLevel }); } catch {}
            }
            scheduleReconnect(number, g.delayMs, options, "440");
            settle(null);
            return;
          }

          // 515 = WhatsApp pide reiniciar (típico justo tras vincular): reconectar ya, sin backoff.
          if (code === DisconnectReason.restartRequired) {
            scheduleReconnect(number, 500, options, "restartRequired");
            settle(null);
            return;
          }

          // Cualquier otro corte (red, timeout, etc.): reintentar siempre, con backoff.
          scheduleReconnect(number, nextBackoffMs(number), options, code ? `código ${code}` : "corte");
          settle(null);
        }
      });

      // v2.6.91 · Gestor de emparejamiento por código: se pide al
      // llegar el qr (o tras un margen de seguridad), si el socket se
      // cae la reconexión entrega código fresco por onPairingCode, y
      // la limpieza es a los 5 min. El perfil de navegador de
      // escritorio para pairing (pairingBrowser) se conserva.
      const pairingPending = Boolean(options.generatePairingCode && !state.creds.registered);
      let pairingAsked = false;
      let pairingFailures = 0;
      const armPairingCleanup = () => {
        const existingTimer = CLEANUP_TIMEOUTS.get(number);
        if (existingTimer) clearTimeout(existingTimer);
        CLEANUP_TIMEOUTS.set(number, setTimeout(async () => {
          CLEANUP_TIMEOUTS.delete(number);
          PAIRING_SESSIONS.delete(number);
          if (!ACTIVE_SUBBOTS.has(number)) {
            log("warn", `🧹 Subbot ${number} nunca se conectó tras pedir el código — eliminando registro.`);
            removeSubBot(number);
            try { await _deps.onCleanupTimeout(number, options); } catch {}
          }
        }, CLEANUP_TIMEOUT_MS));
      };
      const maybeRequestPairingCode = async () => {
        if (!pairingPending || pairingAsked || !live()) return;
        pairingAsked = true;
        try {
          if (typeof sock.requestPairingCode !== "function") throw new Error("este Baileys no trae requestPairingCode");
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
          armPairingCleanup();
          PAIRING_SESSIONS.set(number, { delivered: true });
          settle({ sock, pairingCode });
        } catch (error) {
          pairingFailures += 1;
          pairingAsked = false;
          log("error", `❌ Error generando código para subbot ${number}: ${error?.message || error}`);
          if (pairingFailures >= 2) {
            if (live() && !ACTIVE_SUBBOTS.has(number)) removeSubBot(number);
            try { await _deps.onInitFailed(number, options); } catch {}
            settle(null);
          }
        }
      };

      if (pairingPending) {
        setTimeout(() => { maybeRequestPairingCode(); }, _deps.pairingFallbackMs ?? 12_000);
      } else {
        // Reconexión de una sesión ya vinculada: no hay código que esperar.
        settle(sock);
      }
    });
  } finally {
    release();
  }
}

// ── Control de RAM: admisión y "alivio" de sub-bots inactivos ─────────────────
const _MB = 1024 * 1024;
function memInfo() {
  let limitMb = 850;
  try { limitMb = require("./lib/memGuard").getMemLimitMb(); } catch {}
  const rssMb = process.memoryUsage().rss / _MB;
  return { rssMb, limitMb, ratio: rssMb / limitMb };
}

// Detiene los sub-bots MENOS activos (solo los que llevan más de minIdleMs sin actividad)
// para bajar la RAM antes de que memGuard tenga que reiniciar todo el proceso.
// Las sesiones se conservan: vuelven a conectarse en el siguiente arranque.
function shedIdleSubBots(_opts = {}) {
  // v2.6.86 · Desactivado: los sub-bots NUNCA se apagan por RAM ni inactividad.
  return 0;
}

function getSubBotStats() {
  const active = ACTIVE_SUBBOTS.size;
  const mi = memInfo();
  let perSubMb = null, capacity = null;
  // Costo marginal aproximado de cada sub-bot = (RSS actual - RSS antes de cargarlos) / activos.
  if (_baseRssMb != null && active >= 3) {
    perSubMb = Math.max(0, (mi.rssMb - _baseRssMb) / active);
    if (perSubMb >= 0.5) capacity = Math.floor((mi.limitMb * 0.85 - _baseRssMb) / perSubMb);
  }
  return { active, ...mi, baseRssMb: _baseRssMb, perSubMb, capacity, shedForRam: SHED_FOR_RAM.size };
}

// Reactiva (de a uno) los sub-bots que se apagaron por falta de RAM, cuando la memoria ya bajó.
// Histéresis: solo si RAM < maxRatio y pasó `cooldownMs` desde el último apagado (evita el vaivén).
async function resumeShedSubBots({
  maxRatio = Number(process.env.SUBBOT_RESUME_RAM_RATIO) || 0.62,
  cooldownMs = 15 * 60 * 1000,
  initFn = initializeSubBot,
  now = Date.now(),
} = {}) {
  if (!SHED_FOR_RAM.size) return null;
  if (memInfo().ratio > maxRatio) return null;
  if (now - _lastShedAt < cooldownMs) return null;
  const [number] = [...SHED_FOR_RAM.entries()].sort((a, b) => a[1] - b[1])[0];
  SHED_FOR_RAM.delete(number);
  if (ACTIVE_SUBBOTS.has(number) || STARTING_SUBBOTS.has(number)) return null;
  // Si la sesión ya no existe (el usuario la desvinculó), no hay nada que reactivar.
  try {
    if (!fs.existsSync(path.join(_deps.subBotsFolder, number, "creds.json"))) return null;
  } catch { return null; }
  try {
    log("info", `♻️ RAM estable — reactivando sub-bot ${number} (apagado por falta de memoria)`);
    await initFn(number, { ..._resumeOptions, generatePairingCode: false });
    SUBBOT_LAST_ACTIVITY.set(String(number), Date.now());
    return number;
  } catch (e) {
    log("error", `No se pudo reactivar sub-bot ${number}: ${e?.message || e}`);
    SHED_FOR_RAM.set(number, Date.now()); // reintenta más tarde
    return null;
  }
}

// ── Auto-carga al iniciar: recorre las carpetas con creds.json y reconecta. ──
async function initializeAllSubBots(defaultOptions = {}) {
  const folder = _deps.subBotsFolder;
  if (!fs.existsSync(folder)) return;

  const numbers = sortBootNumbers(fs.readdirSync(folder).filter((dir) => {
    const credsPath = path.join(folder, dir, "creds.json");
    return fs.existsSync(credsPath);
  })); // v2.6.54 · los premium arrancan primero

  if (_baseRssMb == null) _baseRssMb = process.memoryUsage().rss / _MB;
  { const { ownerSock, ownerMsg, ...keep } = defaultOptions || {}; _resumeOptions = keep; }
  const bootGate = Number(process.env.SUBBOT_BOOT_RAM_RATIO) || 0.88;
  let skipped = 0;
  const skippedNumbers = [];
  for (const number of numbers) {
    if (ACTIVE_SUBBOTS.has(number)) continue;
    // Si la RAM ya está casi llena, no seguimos cargando sesiones (evita el bucle
    // "arranca → se llena → memGuard reinicia → arranca…"). Siguen guardadas en disco.
    if (memInfo().ratio > bootGate) { skipped++; skippedNumbers.push(number); continue; }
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
  if (skipped) {
    log("warn", `⚠️ ${skipped} sub-bot(s) NO se cargaron: la RAM superó el ${Math.round(bootGate * 100)}% del límite. Sus sesiones siguen guardadas. Sube la RAM o libera sub-bots inactivos.`);
    // v2.6.51 · Segundo pase: la RAM puede haberse liberado (memGuard apaga
    // sub-bots inactivos, etc.). Se reintenta una sola vez con los que se
    // saltaron; si la RAM sigue llena, se quedan guardados sin más.
    // SUBBOT_BOOT_RETRY_MS ajusta el margen (60 s por defecto; en tests, ms).
    const retryMs = Number(process.env.SUBBOT_BOOT_RETRY_MS) || 60_000;
    setTimeout(async () => {
      for (const number of sortBootNumbers(skippedNumbers)) { // v2.6.54 · premium primero también aquí
        if (ACTIVE_SUBBOTS.has(number)) continue;
        if (memInfo().ratio > bootGate) continue;
        try {
          log("info", `🔄 Segundo pase: iniciando subbot ${number}`);
          await initializeSubBot(number, { ...defaultOptions, generatePairingCode: false });
        } catch (error) {
          log("error", `No se pudo recargar sub-bot ${number} en el segundo pase → ${error?.message || error}`);
        }
        await delay(2500 + Math.random() * 1500);
      }
    }, retryMs).unref?.();
  }
}

function disconnectAllSubBots() {
  for (const number of [...slots.keys()]) {
    STOPPED_SUBBOTS.add(number);
    cancelReconnect(number);
    dropCurrentSocket(number);
  }
  for (const [number, sock] of [...ACTIVE_SUBBOTS]) {
    STOPPED_SUBBOTS.add(number);
    ACTIVE_SUBBOTS.delete(number);
    retireSocket(sock);
  }
}

/** Resumen por número para el panel/!sublist: estado, backoff y desde cuándo está abierto. */
function getFleetStatus() {
  const out = [];
  for (const [number, s] of slots) {
    out.push({
      number,
      active: ACTIVE_SUBBOTS.has(number),
      stopped: STOPPED_SUBBOTS.has(number),
      reconnecting: Boolean(s.timer),
      backoff: s.backoff,
      ready: Boolean(s.ctl?.isReady()),
    });
  }
  return out;
}

module.exports = {
  init,
  getGroupMetaShared,
  getCachedGroupMeta,
  cacheGroupMeta,
  patchGroupParticipants,
  cachedGroupMetadataFn,
  ACTIVE_SUBBOTS,
  createSubBotDirectory,
  getSubBot,
  removeSubBot,
  initializeSubBot,
  initializeAllSubBots,
  shedIdleSubBots,
  resumeShedSubBots,
  getSubBotStats,
  memInfo,
  stopSubBot,
  restartSubBot,
  disconnectAllSubBots,
  touchSubBotActivity,
  startSubBotIdleWatcher,
  SUBBOT_IDLE_MS,
  // Helpers de "premium siempre online y primero" (para tests).
  isPremiumNumber,
  reconnectDelayMs,
  nextBackoffMs,
  pendingLimitsFor,
  sortBootNumbers,
  idleStopCandidates,
  getFleetStatus,
  _fleetTick: fleetTick, // gancho para tests
  _probeReset: (n) => { const sl = slots.get(String(n)); if (sl) sl.lastProbe = 0; }, // gancho para tests de la sonda
  // Map number -> timestamp de última actividad (lo usa !sublist).
  SUBBOT_LAST_ACTIVITY,
  // v2.6.220 · ganchos del modo varios procesos (sin efecto con FLEET_WORKERS=0).
  _fleetSetMetaHook,
  _fleetCacheGroupMetaQuiet: _cacheGroupMetaQuiet,
};

// v2.6.220 "Tres núcleos" · En el proceso principal, si FLEET_WORKERS>0, los
// sockets de los sub-bots pasan a procesos hijos (lib/fleetMaster.js). Con
// FLEET_WORKERS=0 no se toca nada: todo queda exactamente como en v2.6.219.
if (!IS_FLEET_WORKER) {
  try { require("./lib/fleetMaster").attach(module.exports); }
  catch (e) { try { console.error(`[flota] no se pudo preparar el modo varios procesos: ${e?.message || e}`); } catch (_) {} }
}
