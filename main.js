// ============================================
//           ESDEATH-BOT - BOT DE WHATSAPP
//           Desarrollador: Jinn
//           WhatsApp: 5354185002
// ============================================

// v2.6.219 · Baileys oficial 7.3.1. Si la librería no carga, se explica
// claro en consola (en vez de solo un stack trace) y se corta el arranque.
let _baileysLib;
try {
  _baileysLib = require("@whiskeysockets/baileys");
  if (typeof (_baileysLib.makeWASocket || _baileysLib.default) !== "function") {
    throw new Error("la librería cargó pero no trae makeWASocket");
  }
} catch (e) {
  console.error("❌ No se pudo cargar la librería de WhatsApp (@whiskeysockets/baileys → Baileys Esdeath 2.6.227 desde github.com/jinnxd4-wq/baileys-esdeath; corre npm install):", e?.message || e);
  console.error("   Solución: en la consola del servidor ejecuta  npm install  y reinicia.");
  console.error("   Volver al Baileys oficial: en package.json pon \"@whiskeysockets/baileys\": \"npm:baileys@7.3.1\", ejecuta npm install y reinicia.");
  throw e;
}
const {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  downloadMediaMessage,
  downloadContentFromMessage,
  generateWAMessageFromContent,
  proto,
  delay,
} = _baileysLib;
const baileysCompat = require("./lib/baileysCompat"); // v2.6.219: atajos del fork → formato oficial 7.3.1
const timelockWatch = require("./lib/timelockWatch"); // v2.6.227: aviso oficial de cuenta limitada
const channelFollow = require("./lib/channelFollow"); // v2.6.227: seguir el canal una sola vez
// Verifica y muestra qué librería de Baileys quedó realmente instalada.
try {
  const _bp = require("@whiskeysockets/baileys/package.json");
  console.log(`📦 Librería WhatsApp: ${_bp.name}@${_bp.version}`);
} catch (_e) {
  console.log("📦 Librería WhatsApp: @whiskeysockets/baileys (versión no legible)");
}
require("./lib/protoPatch"); // v2.6.72 · campos audioStickerMessage/audioMessage que el Baileys oficial no trae
const chalk = require("chalk");
const pino = require("pino");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { isLid, sameJid } = require("./lib/jid");
const { pickAltPnJid, normalizePnJid } = require("./lib/resolvePhone"); // v2.6.73: número real de remitentes @lid (también en privados)
const { scheduleAuthCleanup } = require("./lib/authCleanup");
const { createMsgStore, createRetryCache } = require("./lib/msgStore");
const albumPhotos = require("./lib/albumPhotos"); // v2.6.56: álbumes en !sticker
const { isOwnerNotifyAllowed } = require("./lib/ownerNotify"); // v2.6.59: puerta de avisos al PV del owner
const { isToggleCommand } = require("./lib/toggleCommands"); // v2.6.59: toggles que no se tragan en silencio
try { require("./lib/legacyStateCleanup").cleanupLegacyState(__dirname); } catch (_e) {} // v2.6.149: borra restos del modo oculto eliminado en data/
try { require("./lib/localAiCleanup").cleanupLocalAi(__dirname); } catch (_e) {} // v2.6.179: IA local abandonada; borra ia/ y plugins/iaexperta.js antes de cargar plugins

// v2.6.144 · Comandos que apaga !gacha off / !economia off en un grupo.
const GACHA_GROUP_COMMANDS = new Set([
  "rollwaifu","rw","roll","rwx5","rw5","multirw5","rwx10","rw10","multirw10",
  "waifu","neko","claim","c","reclamar","hbattle","harembattle","batallawaifu",
  "battlerw","dueloharem","haccept","aceptarharem","accepthbattle","hbcancel",
  "cancelhbattle","harem","waifus","claims","charinfo","winfo","waifuinfo",
  "delwaifu","delchar","deletewaifu","givechar","givewaifu","regalar","trade",
  "intercambiar","setfav","setfavourite","delfav","deletefav","vote","votar",
  "waifustop","waifusboard","topwaifus","wtop","favoritetop","favtop",
  "serielist","slist","animelist","serieinfo","ainfo","animeinfo","gachainfo",
  "ginfo","infogacha","setclaimmsg","setclaim","delclaimmsg","searchrw",
  "buscarrw","haremshop","tiendawaifus","wshop","sell","vender","buycharacter",
  "buychar","buyc","removesale","removerventa","charimage","waifuimage",
  "cimage","wimage","giveallharem","robwaifu","robarwaifu",
]);
const ECONOMY_GROUP_COMMANDS = new Set([
  "balance","bal","coins","daily","work","w","crime","slut","deposit","dep",
  "depositar","withdraw","with","retirar","givecoins","pay","coinsgive",
  "coinflip","flip","cf","roulette","rt","steal","robar","rob","economyboard",
  "eboard","baltop","ranking","topcoins","economyinfo","einfo","waittimes",
  "cooldowns","monthly","mensual","weekly","semanal","shop","tienda","buy",
  "comprar","inventory","inventario","inv","usar","use","cofre","coffer",
  "cofreprem","cofrepremium","premchest","vipchest","casino","apostar","ppt",
  "adventure","aventura","dungeon","mazmorra","hunt","cazar","fish","pescar",
  "mine","minar","invoke","ritual","invocar","heal","curar","pocion","potion",
  "banco","bank","prestamo","préstamo","credito","crédito","loan","deuda",
  "deudas","pagar","pagardeuda","crediticio","credithistory","morosos",
  "negocio","business","cobrar","collect","vendernegocio","sellbusiness",
  "venderbiz","mejorarnegocio","upgradenegocio","upgradebusiness","invertir",
  "invest","interes","interés","interest","cobrarinteres","duelo","retar",
  "apuesta","aceptarduelo","acceptduel",
]);
const { buildParticipantPhoneIndex, lookupParticipantPhone } = require("./lib/participantPhoneIndex"); // v2.6.60: índice O(1) de !bots
const authBackup = require("./lib/authBackup");
const { extractRawCommandText } = require("./lib/rawCommandText"); // v2.6.62: texto crudo multilínea tras el comando
const credsBackup = require("./lib/credsBackup"); // v2.6.62: respaldo de creds tras cada guardado
const disconnectLog = require("./lib/disconnectLog"); // v2.6.62: diario de desconexiones
const dmRouting = require("./lib/dmRouting"); // v2.6.74/75: enrutado en privado (prefijo solo y comando desconocido en silencio; sin pista)
const diskGuard = require("./lib/diskGuard"); // v2.6.62: guardia de espacio en disco
const optinMigration = require("./lib/optinMigration"); // v2.6.62: migración opt-in de subs viejos
// Mejoras v2: leveling, IA por mención (NO choca con lib/improvements.js)
let esdeathHook = null;
try { esdeathHook = require("./lib/esdeathHook"); } catch (e) { console.warn("esdeathHook no cargado:", e.message); }
const BADSESSION_MAX_RESTARTS = 5; // reintentos (suaves + limpios) antes de dar la sesión por muerta
// lib/youtube-scraper.js quedó sin uso: !play/!mp4 se reconstruyeron el
// 2026-08-24 en plugins/play.js y plugins/mp4.js, usando la API de
// lempi.lat (mismo enfoque que el bot "yuta") en vez de esa cadena de
// scrapers.
const { claimsToBeOwner } = require("./lib/esdeathPersonality");
const { runEsdeathAgent } = require("./lib/aiAgent");
const soundcloud = require("./lib/soundcloud"); // portado de Yuta-Okotsu-Bot-MD
const esdeath = require("./lib/esdeath"); // API propia: facebook/tiktok/instagram/spotify/youtube/pinterest
const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));

const { exec } = require("child_process");
const os = require("os");
const util = require("util");

// ════════════════════════════════════════════════════════════
//   SISTEMA DE PLUGINS DINÁMICOS
//   Los archivos en /plugins se cargan como comandos extra.
//   Cada plugin exporta: { name: "cmd" | ["cmd","alias"], ownerOnly, run(ctx) }
// ════════════════════════════════════════════════════════════
const PLUGINS_DIR = path.join(__dirname, "plugins");
if (!fs.existsSync(PLUGINS_DIR)) fs.mkdirSync(PLUGINS_DIR, { recursive: true });

// ════════════════════════════════════════════════════════════
//   VERSIÓN DE WHATSAPP WEB (BAILEYS) — CACHEADA POR PROCESO
//   ────────────────────────────────────────────────────────
//   ANTES: cada llamada a startBot()/startSubBot() volvía a pedir
//   fetchLatestBaileysVersion(), que consulta un endpoint remoto.
//   Si WhatsApp publicaba una versión nueva mientras el proceso ya
//   llevaba tiempo corriendo, el bot principal y cada sub-bot que
//   se (re)conectara después empezaban a usar una versión de
//   protocolo distinta a la que traía soportada la librería
//   instalada (@whiskeysockets/baileys). Esto no siempre falla al
//   conectar — a veces conecta "bien" pero al rato empieza a
//   desconectar solo, ignorar mensajes, o entrar en loops de
//   reconexión: exactamente el patrón de "los sub-bots se
//   actualizan y dejan de funcionar".
//
//   AHORA: se pide la versión UNA sola vez, la primera vez que se
//   necesita, y se reutiliza para todos los sockets (principal y
//   sub-bots) durante toda la vida del proceso. Si falla el fetch
//   (sin red, GitHub caído, etc.) se cae a `undefined`, que hace
//   que Baileys use la versión "baked-in" del propio paquete — más
//   seguro que crashear el arranque.
// ════════════════════════════════════════════════════════════
let cachedBaileysVersion = null;
async function getBaileysVersion() {
  if (cachedBaileysVersion) return cachedBaileysVersion;
  // 1) fetchLatestWaWebVersion(): pide la versión REAL actual de WhatsApp Web.
  //    fetchLatestBaileysVersion() puede devolver una versión vieja y WhatsApp
  //    la rechaza (error 405). Si el fork no trae la función, se salta.
  // 2) fetchLatestBaileysVersion() como respaldo.
  // 3) undefined → Baileys usa la versión interna del paquete.
  const resolvers = [
    ["fetchLatestWaWebVersion", fetchLatestWaWebVersion],
    ["fetchLatestBaileysVersion", fetchLatestBaileysVersion],
  ];
  for (const [name, fn] of resolvers) {
    if (typeof fn !== "function") continue;
    try {
      const res = await fn();
      if (res && Array.isArray(res.version) && res.version.length === 3 && !res.error) {
        cachedBaileysVersion = res.version;
        log.info(`Versión de WhatsApp Web fijada (${name}): ${res.version.join(".")}${res.isLatest === false ? " (no es la más reciente)" : ""}`);
        return cachedBaileysVersion;
      }
      log.error(`${name} devolvió una versión no válida o con error; se prueba el siguiente método.`);
    } catch (error) {
      log.error(`${name} falló (${error?.message || error}); se prueba el siguiente método.`);
    }
  }
  log.error("No se pudo obtener la versión de WhatsApp Web; se usará la versión por defecto del paquete instalado.");
  cachedBaileysVersion = undefined;
  return cachedBaileysVersion;
}

let pluginCommands = new Map();
let pluginGeneration = 0;

// v2.6.188 · Hot-reload real: se construye el registro nuevo aparte y se
// intercambia de una vez. Mientras se recarga, los comandos siguen
// respondiendo con el registro anterior; si la lectura falla, se conserva.
function loadPlugins() {
  let files;
  try {
    files = fs.readdirSync(PLUGINS_DIR).filter((f) => f.endsWith(".js"))
      .sort((a, b) => (a.startsWith("custom_") ? 1 : 0) - (b.startsWith("custom_") ? 1 : 0) || a.localeCompare(b));
  } catch (error) {
    console.error("❌ Hot-reload: no se pudo leer plugins/, se conserva el registro anterior:", error?.message || error);
    return { ok: false, generation: pluginGeneration, commands: pluginCommands, error: String(error?.message || error) };
  }
  const next = new Map();
  const errors = [];
  for (const file of files) {
    const full = path.join(PLUGINS_DIR, file);
    try {
      delete require.cache[require.resolve(full)];
      const plugin = require(full);
      if (!plugin || typeof plugin !== "object" || typeof plugin.run !== "function") {
        errors.push(file); console.error(`❌ Plugin ${file} inválido: falta run(ctx); no se registra.`); continue;
      }
      const names = (Array.isArray(plugin.name) ? plugin.name : [plugin.name])
        .map((n) => String(n || "").toLowerCase().replace(/^!+/, "").trim()).filter(Boolean);
      if (!names.length) { errors.push(file); console.error(`❌ Plugin ${file} inválido: falta name; no se registra.`); continue; }
      try { plugin.__file = file; } catch (_) {}
      for (const n of names) {
        const prev = next.get(n);
        if (prev) { console.error(`⚠️ Plugin ${file}: !${n} ya lo registró ${prev.__file || "otro plugin"}; se conserva el primero.`); continue; }
        next.set(n, plugin);
      }
    } catch (error) {
      errors.push(file); console.error(`❌ Error cargando plugin ${file}:`, error?.message || error);
    }
  }
  pluginCommands = next; // intercambio atómico: menú y despacho ven lo nuevo ya
  pluginGeneration++;
  try { const cat = require("./lib/cmdCatalog"); if (typeof cat.reset === "function") cat.reset(); } catch (_) {}
  return { ok: true, generation: pluginGeneration, commands: pluginCommands, count: pluginCommands.size, errors };
}
loadPlugins();
// Hot-reload desde !reloadplugins y desde crear/modificar/quitar comandos:
// sin reiniciar el proceso ni desconectar sockets.
global.__esdeathLoadPlugins = loadPlugins;
global.__esdeathHotReloadPlugins = loadPlugins;
global.__esdeathPluginGeneration = () => pluginGeneration;
// Archivo que registró un comando plugin (verificación real de carga/borrado).
global.__esdeathPluginFileFor = (name) => { const pl = pluginCommands.get(String(name || "").toLowerCase()); return pl ? (pl.__file || null) : null; };

// ── Agente IA: ejecutar plugins y stickersearch desde lib/aiAgent.js ──
global.__esdeathHandleStickerSearch = (...args) => handleStickerSearch(...args);
// Nota: handleStickerSearch se define más abajo; se reasigna al final del arranque si hace falta.
// v2.6.205 · Plugins "solo Jinn" (primaryOwnerOnly) desde la IA / clones:
// antes bastaba con ser cualquier owner (ctx.isOwner). Ahora se verifica
// a Jinn con isPrimaryOwner(), igual que el despacho normal del switch.
function _ctxIsJinn(ctx) {
  if (!ctx) return false;
  if (ctx.isPrimaryOwner === true) return true;
  try {
    return !!(ctx.sender && isPrimaryOwner(ctx.sender, settings, ctx.msg));
  } catch (_) {
    return false;
  }
}
global.__esdeathRunPlugin = async function __esdeathRunPlugin(ctx) {
  try {
    const cmd = String(ctx.command || "").toLowerCase();
    const plugin = pluginCommands.get(cmd);
    if (!plugin || typeof plugin.run !== "function") return false;
    if (plugin.primaryOwnerOnly && !_ctxIsJinn(ctx)) return false; // v2.6.205 · solo Jinn, no cualquier owner
    if (plugin.ownerOnly && !ctx.isOwner && !ctx.senderIsOwner) return false;
    const args = Array.isArray(ctx.args) ? ctx.args : [];
    const ctxIsJinn = _ctxIsJinn(ctx); // v2.6.225 · los plugins saben si es Jinn (p. ej. !addowner)
    const usedPrefix = ctx.prefix || "!";
    await plugin.run({
      sock: ctx.sock,
      msg: ctx.msg,
      from: ctx.from,
      sender: ctx.sender,
      isPrimaryOwner: ctxIsJinn,
      command: cmd,
      args,
      // v2.6.62 · si el llamador trae el body crudo, se conserva multilínea.
      rawText: ctx.body ? extractRawCommandText(ctx.body, usedPrefix) : args.join(" "),
      body: ctx.body || "",
      usedPrefix,
      prefix: usedPrefix,
      reply: async (content) => {
        await ctx.sock.sendMessage(ctx.from, typeof content === "string" ? { text: content } : content, { quoted: ctx.msg });
      },
      react: async (emoji) => {
        try {
          if (typeof reactToMessage === "function") await reactToMessage(ctx.sock, ctx.msg, emoji);
        } catch (_) {}
      },
      askAI: async (prompt, system) => askIa(iaUserId(ctx.sender, ctx.from), String(prompt || ""), { isOwner: ctx.isOwner === true, ...(system ? { systemOverride: String(system) } : {}) }),
      runCommand: (source, c) => runCommandForPlugin(source, c && c.sock ? { ...c, reply: c.reply || (async (content) => { await ctx.sock.sendMessage(ctx.from, typeof content === "string" ? { text: content } : content, { quoted: ctx.msg }); }), react: c.react || (async () => {}), getTarget: c.getTarget || (() => null) } : ctx),
    });
    return true;
  } catch (e) {
    console.error("[aiAgent] plugin error:", e?.message || e);
    return false;
  }
};


// v2.6.183 · Ejecutar otro comando desde un plugin clon (ctx.runCommand).
// Delega en el plugin origen real; medidores del switch sin plugin (gay)
// caen a cmdMedidor. Anti-recursión por cadena de clones.
async function runCommandForPlugin(source, ctx, chain = []) {
  const cmd = String(source || "").toLowerCase().replace(/^!+/, "");
  if (!cmd || chain.includes(cmd) || chain.length > 5) return false;
  const plugin = pluginCommands.get(cmd);
  if (plugin && typeof plugin.run === "function") {
    if (plugin.primaryOwnerOnly && !_ctxIsJinn(ctx)) return false; // v2.6.205 · solo Jinn, no cualquier owner
    if (plugin.ownerOnly && !ctx.isOwner && !ctx.senderIsOwner) return false;
    await plugin.run({ ...ctx, command: cmd, runCommand: (s, c) => runCommandForPlugin(s, c || ctx, [...chain, cmd]) });
    return true;
  }
  const medidores = ["gay","lindo","feo","inteligente","rico","pobre","sortudo","tonto","pro","noob"];
  if (medidores.includes(cmd) && typeof cmdMedidor === "function") {
    await cmdMedidor(ctx.sock, ctx.msg, ctx.from, typeof ctx.getTarget === "function" ? ctx.getTarget() : null, cmd);
    return true;
  }
  return false;
}
global.__esdeathRunCommandForPlugin = runCommandForPlugin;

// Modo privado global (!modeowner): si está activo, el bot ignora a
// cualquiera que no sea owner, en todos los sockets a la vez.
global.modoPrivadoOwner = global.modoPrivadoOwner ?? false;
const execPromise = util.promisify(exec);

// ════════════════════════════════════════════════════════════
//   SISTEMA DE MENSAJES (portado de new_bot/lib/console.js)
//   Logger de consola con caja decorada para cada mensaje entrante/saliente.
// ════════════════════════════════════════════════════════════

function _bytesToHuman(size) {
  if (!size) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const power = Math.floor(Math.log(size) / Math.log(1000));
  const safePower = Math.min(Math.max(power, 0), units.length - 1);
  const value = size / (1000 ** safePower);
  return `${value.toFixed(1)} ${units[safePower]}`;
}

function _getMessageType(message = {}) {
  if (!message || typeof message !== "object") return "Desconocido";
  const firstKey = Object.keys(message)[0];
  if (!firstKey) return "Desconocido";
  return firstKey.replace(/message$/i, "").replace(/^./, (v) => v.toUpperCase());
}

function _estimateMessageSize(msg) {
  try {
    return Buffer.byteLength(JSON.stringify(msg?.message || {}), "utf8");
  } catch {
    return 0;
  }
}

function _formatTimeFromMessage(msg) {
  const raw = msg?.messageTimestamp;
  if (!raw) return new Date().toTimeString().split(" ")[0];
  const secs = typeof raw === "number" ? raw : (raw.low || Number(raw) || Math.floor(Date.now() / 1000));
  return new Date(secs * 1000).toTimeString().split(" ")[0];
}

function _extractText(message = {}) {
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.buttonsResponseMessage?.selectedButtonId ||
    message.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message.text ||
    ""
  );
}

// direction: "in" | "out"
// Estilo consola Esdeath: hielo / militar, limpio y legible.
// RENDIMIENTO: el recuadro de 10+ líneas por mensaje satura la consola de
// paneles tipo Pterodactyl (Cafirexos, etc.) con muchos sub-bots.
// LOG_MESSAGES=compact (defecto, 1 línea) | full (recuadro) | off (nada).
const LOG_MESSAGES_MODE = String(process.env.LOG_MESSAGES || "compact").toLowerCase();

function logMessage({ sock, msg, text, sender, chat, direction = "in", isSubBot = false }) {
  if (LOG_MESSAGES_MODE === "off" || LOG_MESSAGES_MODE === "0" || LOG_MESSAGES_MODE === "false") return;
  const me = (sock.user?.id || "").split(":")[0].split("@")[0] || "desconocido";
  if (LOG_MESSAGES_MODE !== "full") {
    const t = String(text ?? _extractText(msg.message) ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const who = String(sender || "?").split("@")[0];
    const where = String(chat || "?").endsWith("@g.us") ? "grupo" : "privado";
    console.log(
      chalk.hex("#6B8A99")(_formatTimeFromMessage(msg)) + " " +
      chalk.hex("#7EC8E3")(isSubBot ? "SUB " : "MAIN") + " " + me + " ← " + who + " (" + where + ") " +
      chalk.hex("#E8F4F8")(t || `[${_getMessageType(msg.message)}]`)
    );
    return;
  }
  let botName = "Esdeath";
  try {
    if (typeof getBotDisplayName === "function") botName = getBotDisplayName(sock) || botName;
    else botName = sock.user?.name || botName;
  } catch {
    botName = sock.user?.name || "Esdeath";
  }
  const filesize = _estimateMessageSize(msg);
  const mtype = _getMessageType(msg.message);
  const bodyText = String(text ?? _extractText(msg.message) ?? "").trim();
  const isOut = direction === "out";
  const dirLabel = isOut ? "SALIDA" : "ENTRADA";
  const role = isSubBot ? "SUB-BOT" : "PRINCIPAL";
  const ice = chalk.hex("#7EC8E3");
  const deep = chalk.hex("#4A90A4");
  const frost = chalk.hex("#E8F4F8");
  const steel = chalk.hex("#A8C5D4");
  const muted = chalk.hex("#6B8A99");
  const accent = isOut ? chalk.hex("#5B9BD5") : chalk.hex("#3DDC97");
  const line = ice("━".repeat(44));

  console.log("");
  console.log(ice("╔" + "═".repeat(42) + "╗"));
  console.log(
    ice("║ ") +
      frost.bold("❄ ESDEATH") +
      steel(` · ${role}`) +
      ice(" ".repeat(Math.max(1, 28 - String(role).length))) +
      ice("║")
  );
  console.log(ice("╠" + "═".repeat(42) + "╣"));
  console.log(ice("║ ") + deep("BOT") + frost(`  ${me}`) + muted(`  (${String(botName).slice(0, 18)})`));
  console.log(ice("║ ") + deep("DIR") + accent.bold(`  ${dirLabel}`) + muted(`  ${_formatTimeFromMessage(msg)}`));
  console.log(ice("║ ") + deep("CHAT") + frost(` ${chat || "?"}`));
  console.log(ice("║ ") + deep("FROM") + frost(` ${sender || "?"}`));
  console.log(ice("║ ") + deep("TYPE") + steel(` ${mtype}`) + muted(`  ·  ${filesize} B (${_bytesToHuman(filesize)})`));
  if (msg.messageStubType) {
    console.log(ice("║ ") + deep("EVT") + steel(`  stub ${msg.messageStubType}`));
  }
  if (bodyText) {
    const preview = bodyText.length > 120 ? bodyText.slice(0, 117) + "..." : bodyText;
    const lines = preview.split("\n").slice(0, 4);
    console.log(ice("║ ") + deep("MSG") + frost(`  ${lines[0] || ""}`));
    for (let i = 1; i < lines.length; i++) {
      console.log(ice("║ ") + frost(`      ${lines[i]}`));
    }
  }
  console.log(ice("╚" + "═".repeat(42) + "╝"));
  console.log(muted("  ⚔  consola esdeath"));
}

const ytSearch = require("./lib/ytSearch"); // v2.6.67: búsqueda API-first (fuera yt-search)
const qrcode = require("qrcode");
const AdmZip = require("adm-zip");
// Binario de ffmpeg empaquetado vía npm: evita depender de que el sistema
// (Railway, Docker, Termux, etc.) tenga "ffmpeg" instalado y en el PATH.
// Si por algún motivo el paquete no trae el binario para la plataforma,
// se hace fallback al "ffmpeg" del sistema (comportamiento anterior).
// v2.6.148 · Binario único probado (lib/ffmpegBin): el mismo que usan
// las libs del sticker con sonido, con libwebp verificado.
const ffmpegPath = require("./lib/ffmpegBin").ffmpegPath();

// ════════════════════════════════════════════════════════════
//   ESTILO "ESDEATH" PARA TODOS LOS MENSAJES DEL BOT
//   En vez de editar cada sock.sendMessage(...) del código uno
//   por uno, se envuelve el método una sola vez por socket
//   (bot principal y cada sub-bot). Así cualquier texto/caption
//   que se envíe queda con el mismo estilo automáticamente.
// ════════════════════════════════════════════════════════════
// Canal oficial de WhatsApp de Esdeath-bot (se muestra en el menú y como firma)
const ESDEATH_CHANNEL_LINK = "https://whatsapp.com/channel/0029VbELOpwCsU9Q9J898A0C";
// JID de canal/newsletter derivado del link de arriba — se usa para que los
// mensajes salgan con la etiqueta "Reenviado" + firma de canal (como hacen
// otros bots, ej. captura de referencia con canal de newsletter).
const ESDEATH_NEWSLETTER_JID = "0029VbELOpwCsU9Q9J898A0C@newsletter";

// Banner (menu.jpg) cacheado en memoria una sola vez al arrancar, para no
// leer el archivo del disco en cada mensaje que se manda — se usa como
// miniatura de la tarjeta "externalAdReply" (el recuadro tipo link-preview
// con la marca del bot debajo del mensaje).
let ESDEATH_BANNER_BUFFER = null;
for (const _bn of ["menu.jpg", "menu_banner.jpg"]) {
  try {
    ESDEATH_BANNER_BUFFER = fs.readFileSync(path.join(__dirname, _bn));
    break;
  } catch (e) {
    if (_bn === "menu_banner.jpg") console.warn("No se pudo cargar el banner de marca (menu.jpg / menu_banner.jpg):", e?.message || e);
  }
}

// Arma el contextInfo que le da a los mensajes el look de "reenviado desde
// un canal" + la tarjeta de banner. Se fusiona con cualquier contextInfo que
// ya traiga el mensaje (ej. mentions de !tagall) sin pisarlo.
function esdeathContextInfo(existing = {}) {
  return {
    isForwarded: true,
    forwardingScore: 9999,
    forwardedNewsletterMessageInfo: {
      newsletterJid: ESDEATH_NEWSLETTER_JID,
      newsletterName: `❄️ ᜊ ${toSansBold("Esdeath")} ᜊ ⚔️`,
      serverMessageId: 1,
    },
    externalAdReply: {
      title: `❄️ ${toSansBold("Esdeath")} ⚔️`,
      body: "BOT · HOME · SEARCH",
      sourceUrl: ESDEATH_CHANNEL_LINK,
      mediaType: 1,
      renderLargerThumbnail: false,
      showAdAttribution: false,
      ...(ESDEATH_BANNER_BUFFER ? { thumbnail: ESDEATH_BANNER_BUFFER } : {}),
    },
    ...existing,
  };
}

// Código de invitación del canal (sacado del link) — se usa para resolver el
// JID real del canal la primera vez, ya que el código del link no siempre
// coincide 1:1 con el JID @newsletter.
const ESDEATH_CHANNEL_INVITE_CODE = "0029VbELOpwCsU9Q9J898A0C";

// Cuenta cuántos comandos distintos tiene el bot (para el bloque de stats
// del !menu, campo "CMDS"): etiquetas `case "xxx":` del switch de este
// archivo + nombres de plugins ya cargados (pluginCommands, incluye los
// packs con Object.keys) + reacciones y sus alias (parseados del propio
// archivo, porque REACTION_COMMANDS se define más abajo). Se calcula UNA
// sola vez al arrancar.
const TOTAL_COMMANDS_COUNT = (() => {
  try {
    const src = fs.readFileSync(__filename, "utf8");
    const names = new Set((src.match(/case\s+"[^"]+":/g) || []).map((m) => m.slice(6, -2).toLowerCase()));
    try {
      for (const k of pluginCommands.keys()) names.add(k);
    } catch {}
    for (const objName of ["REACTION_COMMANDS", "NSFW_REACTION_COMMANDS"]) {
      const i = src.indexOf(`const ${objName} = {`);
      if (i < 0) continue;
      const j = src.indexOf("\n};", i);
      const body = src.slice(i, j);
      for (const m of body.matchAll(/^\s*([a-z0-9_]+):\s*\{[^}]*aliases:\s*\[([^\]]*)\]/gm)) {
        names.add(m[1].toLowerCase());
        for (const a of m[2].matchAll(/"([^"]+)"/g)) names.add(a[1].toLowerCase());
      }
    }
    return names.size || 0;
  } catch {
    return 0;
  }
})();
// v2.6.212 · Para que la web muestre la misma cifra "con alias" que el menú.
try { global.__esdeathTotalNames = TOTAL_COMMANDS_COUNT; } catch {}

function formatUptime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}h ${m}m ${s}s`;
}

// Hace que el socket (bot principal o cualquier sub-bot vinculado con !code)
// siga automáticamente el canal oficial de WhatsApp al conectarse. No es
// crítico si falla (canal ya seguido, versión de Baileys sin soporte, etc.),
// así que cualquier error solo se loguea y no interrumpe la conexión.
async function followEsdeathChannel(sock, knownJid) {
  // v2.6.227 · Devuelve el jid seguido y LANZA si falla (la cola de
  // lib/channelFollow.js lo reintenta en la próxima conexión). Si ya se
  // conoce el id real del canal, no se vuelve a consultar.
  let jid = knownJid || null;
  if (!jid) {
    try {
      const info = await sock.newsletterMetadata("invite", ESDEATH_CHANNEL_INVITE_CODE);
      if (info?.id) jid = info.id;
    } catch {}
  }
  if (!jid) jid = ESDEATH_NEWSLETTER_JID;
  await sock.newsletterFollow(jid);
  return jid;
}

let _channelFollowReady = false;
function ensureChannelFollow() {
  if (_channelFollowReady) return;
  _channelFollowReady = true;
  try {
    channelFollow.init({ dataDir: APP_DATA_DIR, subBotsDir: settings.baileys.subBotsFolder || "./auth_info_subbots", log });
  } catch (e) { log.warn(`channelFollow.init: ${e?.message || e}`); }
}

/** v2.6.227 · Seguir el canal UNA sola vez por cuenta, en cola espaciada. */
function requestChannelFollow(who, sock) {
  try {
    ensureChannelFollow();
    return channelFollow.request(who, sock, followEsdeathChannel, (s) => timelockWatch.isLocked(s));
  } catch (e) { log.warn(`No se pudo pedir seguir el canal: ${e?.message || e}`); return "error"; }
}

// v2.6.227 · Avisos de "WhatsApp limitó la cuenta" (uno al empezar, uno al
// terminar). El bloqueo de envíos lo hace Baileys Esdeath dentro del socket.
function _ownerJidForNotice() {
  const n = bareNumber(settings.bot.ownerNumber || "");
  return n ? `${n}@s.whatsapp.net` : null;
}
function watchMainTimelock(sock) {
  timelockWatch.watch(sock, {
    key: "principal",
    label: "el bot principal",
    log,
    onStart: ({ untilText, enforcementType }) => {
      const to = _ownerJidForNotice();
      if (!to) return;
      const text =
        `🛡️ *WhatsApp limitó temporalmente al bot principal*\n\n` +
        (untilText ? `Hasta: *${untilText}*\n` : `WhatsApp no dijo hasta cuándo; se revisa solo cada 30 min.\n`) +
        `Tipo: ${enforcementType || "DEFAULT"}\n\n` +
        (timelockWatch.isFullMode()
          ? `Pausé todos sus envíos para no empeorar la restricción. No hace falta hacer nada: vuelve solo cuando WhatsApp lo levante y te aviso.`
          : `Sigue respondiendo en grupos y en chats donde ya habló; solo frené los mensajes a chats nuevos, que es lo que WhatsApp castiga. No hace falta hacer nada: se levanta solo y te aviso.`);
      // ÚNICO envío permitido durante la restricción: este aviso a Jinn.
      sock.sendMessage(to, { text }, { esdeathTimelockBypass: true }).catch((e) => log.warn(`Aviso de restricción no enviado: ${e?.message || e}`));
    },
    onEnd: ({ minutes }) => {
      const to = _ownerJidForNotice();
      if (!to) return;
      sock.sendMessage(to, { text: `✅ Terminó la restricción de WhatsApp en el bot principal${minutes ? ` (duró ~${minutes} min)` : ""}. Todo vuelve a la normalidad.` }).catch(() => {});
    },
  });
}
function watchSubTimelock(phoneNumber, subSock) {
  timelockWatch.watch(subSock, {
    key: `sub:${phoneNumber}`,
    label: `el sub-bot +${phoneNumber}`,
    log,
    onStart: ({ untilText }) => {
      // Se avisa al dueño del sub-bot (es su propia cuenta) DESDE el principal.
      const main = mainSock;
      if (!main || (timelockWatch.isFullMode() && timelockWatch.isLocked(main))) return;
      const num = subBots[phoneNumber]?.realNumber || phoneNumber;
      main.sendMessage(`${num}@s.whatsapp.net`, {
        text:
          `🛡️ WhatsApp limitó temporalmente tu sub-bot *+${num}*` + (untilText ? ` hasta *${untilText}*` : "") + `.\n\n` +
          (timelockWatch.isFullMode()
            ? `Pausé sus envíos para no empeorar la restricción. Sigue vinculado y vuelve a responder solo cuando WhatsApp lo levante.`
            : `Sigue funcionando en grupos y chats donde ya habló; solo frené los mensajes a chats nuevos hasta que WhatsApp lo levante.`) +
          ` Mientras tanto, evita escribirle a gente nueva desde esa cuenta.`,
      }).catch(() => {});
    },
  });
}

function esdeathStyleText(text) {
  // El encabezado "🦇 ᜊ Esdeath ᜊ 🦇" que se agregaba a todo mensaje corto
  // fue retirado a pedido: ahora el texto sale tal cual, sin decorar.
  return text;
}

function applyEsdeathBranding(sock) {
  // v2.6.219 · Primero (capa más interna) el adaptador del fork → 7.3.1:
  // así recibe el texto ya traducido/decorado por el branding de abajo.
  try { baileysCompat.patchSendMessage(sock); } catch (e) { logError("baileysCompat.patchSendMessage", e); }
  const originalSend = sock.sendMessage.bind(sock);
  // Set de IDs de mensajes que el propio bot mandó, para poder ignorarlos de
  // forma confiable cuando vuelven a llegar por "messages.upsert" (WhatsApp
  // marca fromMe=true tanto en las respuestas del bot como en los mensajes
  // reales que el dueño del número vinculado escribe con su teléfono — con
  // solo "fromMe" no se pueden distinguir). Se limpian solos a los 5 min.
  sock._esdeathSentIds = new Set();
  sock.sendMessage = async (jid, content, options) => {
    // BUG FIX: el código de emparejamiento (!code/!qr) se manda a propósito
    // "solo", en su propio texto plano, para que se pueda copiar sin nada
    // más alrededor. Pero como este wrapper decoraba TODO texto saliente con
    // el encabezado "🦇 Esdeath 🦇", el código igual llegaba envuelto en esa
    // caja — justo lo que se quería evitar. Con `skipEsdeathBrand: true` en
    // options, ese mensaje puntual se manda sin decorar.
    const skipBrand = options?.skipEsdeathBrand;
    if (options && "skipEsdeathBrand" in options) {
      options = { ...options };
      delete options.skipEsdeathBrand;
    }
    // Idioma: si el usuario al que se atiende está en inglés (!lang en), se
    // traduce el texto saliente (ver lib/i18n.js). `skipI18n: true` en options
    // manda el mensaje tal cual (ej. el propio mensaje bilingüe de !lang).
    const skipI18n = options?.skipI18n;
    if (options && "skipI18n" in options) {
      options = { ...options };
      delete options.skipI18n;
    }
    if (content && typeof content === "object" && !skipI18n && !skipBrand) {
      content = await i18n.translateContent(content);
    }
    if (content && typeof content === "object" && !skipBrand) {
      if (typeof content.text === "string") {
        content = { ...content, text: esdeathStyleText(content.text) };
      } else if (typeof content.caption === "string") {
        content = { ...content, caption: esdeathStyleText(content.caption) };
      }
      // REVERTIDO: se probó agregar automáticamente forwardedNewsletterMessageInfo +
      // externalAdReply a TODOS los mensajes salientes (para el look "reenviado
      // desde el canal"), pero el bot dejó de responder poco después de
      // activarlo — WhatsApp probablemente descarta en silencio mensajes con
      // metadata de reenvío "falsa" (no hay error de Baileys, el mensaje
      // simplemente nunca le llega al destinatario). Se deja la función
      // esdeathContextInfo() definida por si se quiere aplicar de forma
      // puntual/opcional a un comando específico, pero ya NO se aplica sola
      // a cada sendMessage.

    }
    const result = await originalSend(jid, content, options);
    try {
      logMessage({
        sock,
        msg: { message: content, messageTimestamp: Math.floor(Date.now() / 1000) },
        text: content?.text || content?.caption || "",
        sender: sock.user?.id?.split(":")[0] || "desconocido",
        chat: jid,
        direction: "out",
        isSubBot: isSubBotSock(sock),
      });
    } catch {}
    const id = result?.key?.id;
    if (id) {
      sock._esdeathSentIds.add(id);
      setTimeout(() => sock._esdeathSentIds.delete(id), 5 * 60 * 1000);
      // v2.6.215 · Registro GLOBAL de lo que manda cualquier bot de la flota
      // (principal + subs). Los subs son números de usuarios: si el sub de
      // Fulano respondía algo, los DEMÁS bots lo veían como un mensaje de
      // Fulano y, p. ej., le quitaban el AFK. Ahora se ignora.
      const g = (globalThis.__esdeathFleetSentIds = globalThis.__esdeathFleetSentIds || new Set());
      g.add(id);
      setTimeout(() => g.delete(id), 5 * 60 * 1000);
    }
    return result;
  };
  return sock;
}


const settings = require("./settings");
const { buildCard, resolveAvatarBuffer, buildWelcomeVideoCard } = require("./lib/welcomeCard");
const { buildShipCard } = require("./lib/shipCard");
const { logError } = require("./logger");

// ── OptiShield API (https://optishield.uk) ─────────────────────────────────
// Usada por otros comandos de descarga (ver más abajo). Cliente propio vía
// fetch (el paquete oficial "optishield-api" es ESM y este proyecto es
// CommonJS).
const { callOptiShield } = require("./lib/optishield");

async function optishieldScraper(name, params = {}) {
  const baseUrl = settings.apis.optishieldBaseUrl || "https://optishield.uk/api";
  const apiKey = settings.apis.optishield;
  const res = await fetch(`${baseUrl}/scrapers/${name}/execute?async=0`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg = data?.error || data?.message || `Error HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data; // { scraper, result, usage, timestamp }
}

// ── OptiShield — módulo oficial completo (lib/optishield.js) ───────────────
// A diferencia de optishieldScraper() (arriba), que solo pega al endpoint
// genérico /scrapers/:name/execute a mano, estos handlers usan el paquete
// npm oficial "optishield-api" (via lib/optishield.js) con sus métodos
// tipados: IA (5 motores), editor de imágenes, traductor/clima/IP/dominio,
// stalkers y acortador de URLs. Usa la misma OPTISHIELD_KEY del .env.

async function handleOptishieldShortUrl(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}acortar <url>*` }, { quoted: msg }); return; }
  await reactToMessage(sock, msg, "🔗");
  try {
    const res = await callOptiShield("shortenUrl", url);
    const shortUrl = res?.shortUrl || res?.result?.shortUrl || res?.result;
    if (!shortUrl) throw new Error("No se pudo acortar la URL.");
    await sock.sendMessage(from, { text: `🔗 *URL acortada:*\n${shortUrl}` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en acortar:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude acortar esa URL.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

async function handleOptishieldStalk(sock, from, msg, username, method, label) {
  if (!username) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}${label.cmd} <usuario>*` }, { quoted: msg }); return; }
  await reactToMessage(sock, msg, "🔎");
  try {
    // v2.6.129: API propia primero (stalk TikTok/YouTube); OptiShield de respaldo.
    try {
      const esdeath = require("./lib/esdeath");
      const own = method === "tiktokStalk"
        ? await esdeath.stalkTiktok(username)
        : method === "stalkYt"
          ? await esdeath.stalkYoutube(username)
          : null;
      if (own && (own.username || own.channel || own.title || own.nickname)) {
        await sock.sendMessage(from, { text: `🔎 *${label.title}: ${username}*\n⚡ vía *ES-DEATH.API*\n\n${JSON.stringify(own, null, 2).slice(0, 800)}` }, { quoted: msg });
        await reactToMessage(sock, msg, "✅");
        return;
      }
    } catch (_) {}
    const res = await callOptiShield(method, username);
    const d = res?.result;
    if (!d) throw new Error("No se encontró ese usuario.");
    await sock.sendMessage(from, { text: `🔎 *${label.title}: ${username}*\n\n${JSON.stringify(d, null, 2).slice(0, 800)}` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError(`Error en ${label.cmd}:`, error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude obtener esa información.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

async function handleOptishieldIpInfo(sock, from, msg, ip) {
  if (!ip) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}ipinfo <ip>*` }, { quoted: msg }); return; }
  await reactToMessage(sock, msg, "🌐");
  try {
    const res = await callOptiShield("ipLocation", ip);
    const d = res?.result;
    if (!d) throw new Error("No se encontró información de esa IP.");
    await sock.sendMessage(from, { text: `🌐 *IP: ${ip}*\n\n${JSON.stringify(d, null, 2).slice(0, 800)}` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en ipinfo:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude consultar esa IP.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

async function handlePruebat(sock, from, msg, rawQuery) {
  // Permite filtrar formato con -pdf / -epub al final de la búsqueda,
  // ej: "!pruebat cien años de soledad -epub"
  let query = (rawQuery || "").trim();
  let format;
  const formatMatch = query.match(/-(pdf|epub)\s*$/i);
  if (formatMatch) {
    format = formatMatch[1].toLowerCase();
    query = query.slice(0, formatMatch.index).trim();
  }

  if (!query) {
    await sock.sendMessage(from, {
      text:
        `📚 *PruébaT*\n\n` +
        `Usa: *${settings.prefix}pruebat <título o autor> [-pdf|-epub]*\n` +
        `Ejemplo: *${settings.prefix}pruebat cien años de soledad -epub*`,
    }, { quoted: msg });
    return;
  }

  await reactToMessage(sock, msg, "📚");
  try {
    const params = { query };
    if (format) params.format = format;
    const res = await callOptiShield("scraper", "pruebat", params);
    const list = res?.results || res?.result || [];

    if (!Array.isArray(list) || !list.length) {
      await sock.sendMessage(from, {
        text: `📚 No encontré resultados para *"${query}"* en PruébaT.`,
      }, { quoted: msg });
      await reactToMessage(sock, msg, "❌");
      return;
    }

    const top = list.slice(0, 8);
    let text = `📚 *PruébaT* — resultados para "${query}"\n\n`;
    top.forEach((b, i) => {
      const title = b.title || b.titulo || "Sin título";
      const author = b.author || b.autor;
      const link = b.download_url || b.downloadUrl || b.url || b.link || b.file || b.pdf || b.epub;
      text += `${i + 1}. *${title}*${author ? ` — ${author}` : ""}\n`;
      if (b.format) text += `   📄 ${String(b.format).toUpperCase()}\n`;
      if (link) text += `   🔗 ${link}\n`;
      text += "\n";
    });

    await sock.sendMessage(from, { text }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en pruebat:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, {
      text: `❌ No pude buscar en PruébaT.\n_${error.message}_`,
    }, { quoted: msg });
  }
}

async function handleOptishieldDomain(sock, from, msg, domain) {
  if (!domain) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}dominio <dominio>*` }, { quoted: msg }); return; }
  await reactToMessage(sock, msg, "🌐");
  try {
    const res = await callOptiShield("domainInfo", domain);
    const d = res?.result;
    if (!d) throw new Error("No se encontró información de ese dominio.");
    await sock.sendMessage(from, { text: `🌐 *Dominio: ${domain}*\n\n${JSON.stringify(d, null, 2).slice(0, 800)}` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en dominio:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude consultar ese dominio.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// Carpeta de datos configurable (env DATA_DIR) para poder apuntar a un Volume
// persistente en Railway y que nada se borre en cada redeploy.
const APP_DATA_DIR = path.isAbsolute(settings.storage.dataDir)
  ? settings.storage.dataDir
  : path.join(process.cwd(), settings.storage.dataDir);

const db = require("./db");
const economy = require("./economy");
const {
  cmdBalance, cmdDaily, cmdWork, cmdCrime, cmdSlut,
  cmdDeposit, cmdWithdraw, cmdGiveCoins, cmdSetCoins, cmdResetUserMoney, resetEconomy, cmdCoinFlip,
  cmdRoulette, cmdSteal, cmdEconomyBoard, cmdEconomyInfo, cmdEcoEvent,
  cmdMonthly, cmdCoffer, cmdPremiumChest, cmdCasino, cmdPPT,
  cmdAdventure, cmdDungeon, cmdHunt, cmdFish, cmdMine, cmdInvoke, cmdHeal,
  cmdMath, checkMathAnswer,
  cmdShop, cmdBuyItem, cmdInventory, cmdUseItem,
  cmdWeekly,
  cmdBanco, cmdPrestamo, cmdDeuda, cmdPagar, cmdCrediticio, cmdMorosos,
  cmdNegocio, cmdCobrar, cmdVenderNegocio, cmdMejorarNegocio, cmdInvertir, cmdInteres, cmdDuelo, cmdAceptarDuelo,
} = economy;

const gacha = require("./gacha");
const {
  cmdRollWaifu, cmdMultiRoll, cmdClaim, cmdHarem, cmdCharInfo, cmdDeleteWaifu,
  cmdGiveChar, cmdTrade, cmdSetFav, cmdDelFav, cmdVote,
  cmdWaifusTop, cmdFavTop, cmdSerieList, cmdSerieInfo, cmdGachaInfo,
  cmdSetClaimMsg, cmdDelClaimMsg, cmdHaremShop, cmdSell, cmdBuyChar,
  cmdRemoveSale, cmdCharImage, cmdGiveAllHarem, cmdRobWaifu,
  cmdSetRw, cmdClearRw, cmdSearchRw,
  cmdHaremBattle, cmdAcceptHaremBattle, cmdHaremBattleCancel,
} = gacha;

// Mejoras: anti-delete, remind, anti-spam, auto-dl, virtex, poll, cumpleaños
const improvements = require("./lib/improvements");
const {
  cacheMessage, handleAntiDelete, isAntiDeleteOn, setAntiDelete,
  cmdRemind, startReminderWatcher,
  checkCommandSpam, isDuplicateCommand,
  detectMediaLink, isAutoDlHintOn, setAutoDlHint,
  isVirtex, isAntiVirtexOn, setAntiVirtex,
  startBirthdayWatcher, cmdPoll,
} = improvements;
const { buildRankCard } = require("./lib/rankCard");
const { cmdClan } = require("./lib/clans");
const { cmdWordChain, checkWordChain } = require("./lib/wordchain");

const pokemon = require("./pokemon");
const {
  cmdPokemonMenu, cmdCatch, cmdPokeHunt, cmdPokedex, cmdBox, cmdPinfo,
  cmdSelect, cmdNickname, cmdRelease,
  cmdDeposit: cmdPokeDeposit, cmdWithdrawPoke,
  cmdEvolve, cmdUseItem: cmdPokeUseItem, cmdPokeshop,
  cmdBuyBall, cmdBuyItem: cmdPokeBuyItem,
  cmdBalls, cmdPokeItems, cmdPokeProfile, cmdPokeTop, cmdCurrentSpawn,
  cmdBattle: cmdPokeBattle, cmdAcceptBattle, cmdAttack: cmdPokeAttack,
  cmdRun: cmdPokeRun,
  cmdTradePoke, cmdAcceptTrade, cmdCancelTrade, cmdGiftPoke, trySpawn,
  cmdStarter, cmdNationalDex, cmdPokeDaily, cmdPokeCenter,
  cmdWonderTrade, cmdMassRelease, cmdPokeSearch, cmdCompare,
  cmdHoldItem, cmdUseStone, cmdNpcBattle, cmdBadges, cmdIvs,
  cmdGivePoke,
} = pokemon;

const yugioh = require("./yugioh");
const {
  cmdYgoMenu, cmdYgoShop, cmdYgoPack, cmdYgoCollection, cmdYgoInfo,
  cmdYgoClaim, cmdYgoSell, cmdYgoFav, cmdYgoProfile, cmdYgoTop,
  cmdYgoDuel, cmdAcceptYgo, cmdYgoPlay, cmdYgoForfeit,
  cmdYgoTrade, cmdAcceptYgoTrade, cmdCancelYgoTradeMsg, tryYgoDrop,
} = yugioh;

const extras = require("./extras");
const {
  trackMessage: trackGroupActivity,
  cmdFrase, cmdConsejo, cmdCuriosidad, cmdChiste, cmdPiropo,
  cmdMedidor, cmdPorcentajeLibre, cmdParejaDelDia, cmdTopMsg, cmdMoneda, cmdDados, cmdExtrasMenu,
} = extras;

// Beneficios Premium: economy y gacha consultan isSubBotPremium a través
// de un checker registrado aquí (evita dependencia circular).
// isSubBotPremium se declara más abajo; el checker se evalúa en runtime.
// (La IA se registra más abajo, tras su require.)
economy.setPremiumChecker((sock) => {
  try { return typeof isSubBotPremium === "function" && isSubBotPremium(sock); }
  catch { return false; }
});
gacha.setPremiumChecker((sock) => {
  try { return typeof isSubBotPremium === "function" && isSubBotPremium(sock); }
  catch { return false; }
});

const games = require("./games");
const {
  cmdHangman, cmdHangmanStop,
  cmdTTT, cmdTTTStop,
  cmdGuessNumber, cmdGuessNumberStop,
  cmdTrivia,
  cmdFruit, cmdFruitStop,
  cmdGuessChar, cmdGuessCharStop,
  cmdChess, cmdChessStop,
  cmdConnect4, cmdConnect4Stop,
  cmdMemory, cmdMemoryStop,
  cmdGameStats,
  checkGameAnswers,
} = games;

const profiles = require("./profiles");
const {
  cmdProfile, cmdLevel, cmdLeaderboard,
  recordMessageStat, recordCommandStat, getMessageStats, getMessageRanking,
  cmdSetDescription, cmdDelDescription,
  cmdSetGenre, cmdDelGenre,
  cmdSetBirthday, cmdDelBirthday,
  cmdSetHobby, cmdDelHobby,
  cmdMarry, cmdDivorce,
  cmdAfk, checkAfk,
  addMessageXP,
} = profiles;

// Paquetes de stickers persistentes (!newpack, !addsticker, !getpack, etc.),
// portado del concepto de Monkey-D-Luffy-Bot-MD (cmds/sticker/*.js).
const stickerpacks = require("./stickerpacks");
const {
  cmdNewPack, cmdAddSticker, cmdDelSticker, cmdDelPack,
  cmdPackList, cmdGetPack, cmdSetPackName, cmdSetPackDesc,
  cmdSetPackVisibility,
} = stickerpacks;

// Motor de sub-bots — portado desde ELYMAS-bot (lib/subbots.js), adaptado a
// CommonJS + @whiskeysockets/baileys. Ver subbots-engine.js para detalles.
const subbotsEngine = require("./subbots-engine");

// !imaginar / !editar — edición/generación de imágenes con Qwen vía la
// API pública "Ellen" (ellen-la key de descargas de Alyacore.vercel.app), sin navegador, solo HTTP.
// Ver lib/qwen.js y lib/iaChat.js.
const { generateOrEditImage, qwenUserId } = require("./lib/qwen");
// !ia / !ai / !gpt / !chatgpt — IA de Esdeath (Alyacore). Ver lib/iaChat.js.
const {
  askIa,
  askIaApi,
  resetDpkSession,
  resetIaSession,
  resetIaChat,
  resetDpkChat,
  iaUserId,
  checkIaLimit,
  consumeIaLimit,
  setPremiumChecker: setDeepseekPremiumChecker,
} = require("./lib/iaChat");

// Registrar checkers de premium para IA (después del require; si se hace
// antes → ReferenceError "Cannot access before initialization").
const _iaPremiumFn = (sock) => {
  try { return typeof isSubBotPremium === "function" && isSubBotPremium(sock); }
  catch { return false; }
};
setDeepseekPremiumChecker(_iaPremiumFn);

// ════════════════════════════════════════════════════════════
//   HELPERS GENERALES
// ════════════════════════════════════════════════════════════

async function fetchJson(url, timeout = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function isYTUrl(url = "") {
  return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/i.test(url);
}

function getVideoId(text = "") {
  const raw = String(text || "").trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  return (
    raw.match(
      /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/)|[?&]v=)([a-zA-Z0-9_-]{11})/
    )?.[1] || null
  );
}

// ════════════════════════════════════════════════════════════
//   YOUTUBE — búsqueda con yt-search + descarga via fare.ink
// ════════════════════════════════════════════════════════════



// v2.6.67 · Búsqueda delegada en lib/ytSearch (APIs primero, scrape
// endurecido de respaldo). Antes: Alyacore → evogb/stellarwa →
// yt-search (scrape frágil: HPE_HEADER_OVERFLOW desde el servidor).
// Se conserva la forma { videos, all } que consumen los callers.
async function ytSearchWithFallback(query) {
  const items = await ytSearch.searchVideos(query);
  const videos = items.map((v) => ({
    type: "video",
    videoId: v.videoId,
    title: v.title,
    url: v.url,
    timestamp: v.duration || "Desconocido",
    ago: v.ago || "Desconocido",
    views: v.views || 0,
    thumbnail: v.thumbnail,
    image: v.thumbnail,
    author: { name: v.channel || "Desconocido" },
  }));
  if (!videos.length) throw new Error("Sin resultados de búsqueda en YouTube");
  return { videos, all: videos };
}



// BUG FIX: evogb/stellarwa a veces devuelven "author"/"channel" como objeto
// (ej. { name: "..." }) en vez de string. Antes se guardaba tal cual y al
// interpolarlo en el mensaje salía literalmente "[object Object]". Esta
// función extrae el nombre sea cual sea la forma que venga.
function extractName(value) {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object") return value.name || value.nombre || value.title || null;
  return null;
}

// BUG FIX: la búsqueda de evogb/stellarwa (search/yt) no siempre devuelve
// "views"/"vistas" como un número plano — a veces llega abreviado ("1.2K",
// "3,4M") o como texto con separadores de miles. El código anterior hacía
// `Number(info.views || 0)` directo, y `Number("1.2K")` da NaN, por eso el
// mensaje de !play mostraba literalmente "Vistas › NaN". Esta función intenta
// normalizar cualquiera de esos formatos a un número entero.
function parseViewCount(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  const abbrev = raw.match(/^([\d.,]+)\s*([kmb])$/i);
  if (abbrev) {
    const num = Number(abbrev[1].replace(",", "."));
    if (!Number.isFinite(num)) return null;
    const mult = { k: 1e3, m: 1e6, b: 1e9 }[abbrev[2].toLowerCase()];
    return Math.round(num * mult);
  }
  const plain = Number(raw.replace(/[^\d]/g, ""));
  return Number.isFinite(plain) && raw.match(/\d/) ? plain : null;
}

// BUG FIX: mismo problema que con las vistas pero para la miniatura — la
// búsqueda de evogb/stellarwa a veces no expone "image"/"thumbnail"/"cover"
// como string directo, sino anidado (ej. { url: "..." }) o como array de
// miniaturas en varias resoluciones. Antes, si no calzaba con `v.image`,
// `v.thumbnail` o `v.cover` exactos, el mensaje de !play salía sin foto.
function extractThumbnail(value) {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return extractThumbnail(value[value.length - 1]);
  if (typeof value === "object") return value.url || value.link || value.src || null;
  return null;
}

async function getThumbnailBuffer(url) {
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.length ? buffer : null;
  } catch { return null; }
}

// ── Helper genérico para api.alyacore.xyz (cascada de keys) ───────────────────
// Delega en lib/alyacoreDl.js: prueba ALYACORE_KEY y ALYACORE_YT_KEY si una
// se queda sin saldo (429 rate_limit_balance).
const {
  fetchAlyacoreDl: _fetchAlyacoreDlShared,
  fetchAlyacorePost: _fetchAlyacorePostShared,
} = require("./lib/alyacoreDl");

async function fetchAlyacore(path, params) {
  const { json, raw } = await _fetchAlyacoreDlShared(path, params || {});
  return { json, raw };
}

async function fetchAlyacorePost(path, params) {
  const { json, raw } = await _fetchAlyacorePostShared(path, params || {});
  return { json, raw };
}

// Variante para endpoints que reciben un solo texto/búsqueda como parámetro.
// Como no se pudo confirmar el nombre real del parámetro contra esta API,
// prueba varios nombres comunes en orden hasta que uno funcione (status !== false)
// y se queda con ese para el resto del proceso. Si todos los intentos por GET
// fallan, prueba las mismas variantes por POST (body JSON) antes de rendirse,
// por si el endpoint solo lee el body. Si todo falla, lanza el error del
// último intento (con la respuesta cruda incluida).
const ALYACORE_TEXT_PARAM_CANDIDATES = ["prompt", "text", "q", "query", "texto", "search"];
async function fetchAlyacoreTextSearch(path, value, extraParams = {}) {
  let lastError = null;
  for (const paramName of ALYACORE_TEXT_PARAM_CANDIDATES) {
    try {
      return await fetchAlyacore(path, { [paramName]: value, ...extraParams });
    } catch (e) {
      lastError = e;
    }
  }
  for (const paramName of ALYACORE_TEXT_PARAM_CANDIDATES) {
    try {
      return await fetchAlyacorePost(path, { [paramName]: value, ...extraParams });
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

// ── DESCARGAS: Facebook / TikTok / Instagram / Mediafire / Spotify ─────────
// Portado de Elymas-Bot: evogb como API principal, con respaldo silencioso a
// stellarwa (las mismas keys que ya usa el bot para ytmp3/ytmp4/hd).
// Descarga un video a Buffer en vez de pasarle la URL cruda a Baileys.
// Muchos enlaces de estas APIs de terceros (Facebook/TikTok/etc.) exigen
// headers (Referer/UA) o expiran rápido; si el cliente de WhatsApp falla al
// descargarlos por su cuenta, el resultado típico es "el video no está
// disponible / algo falló con el archivo de video" aunque el mensaje llegue.
// Descargarlo acá y validar que sea un mp4 real evita reenviar basura/HTML.
// downloadVideoBuffer(url, referer) ahora vive en lib/videoNormalize.js
// (valida + transcodifica a H.264/AAC — necesario porque WhatsApp acepta
// subir mp4s en códecs no soportados pero luego falla al reproducirlos).
const { downloadAndNormalizeVideo: downloadVideoBuffer } = require("./lib/videoNormalize");
const { getBuffer } = require("./lib/getBuffer");
const { startWaifuSchedule, enviarMultiplesWaifus, enviarMultiplesVideos } = require("./lib/waifuChannel");
const i18n = require("./lib/i18n");


// ── Alyacore download endpoints (key propia de Alyacore, igual que stickersearch / tiktok) ──
// Endpoints usados:
//   /dl/facebookv2, /dl/instagram, /dl/tiktok, /dl/tiktokmp3, /dl/mediafire, /dl/spotifyplay,
//   /dl/pinterestimg (pin por URL), /search/pinterest (búsqueda)
const ALYACORE_DL_KEYS = (() => {
  try {
    const { getAlyacoreKeys } = require("./lib/alyacoreDl");
    return getAlyacoreKeys();
  } catch {
    return [];
  }
})();
/** GET Alyacore con cascada de las 2 keys */
async function fetchAlyacoreDl(path, params = {}, { timeoutMs = 60000 } = {}) {
  // Cascada de las keys de Alyacore vía lib/alyacoreDl.js
  const r = await _fetchAlyacoreDlShared(path, params, { timeoutMs });
  return { json: r.json, raw: r.raw, data: r.json?.data ?? r.json?.result ?? r.json, via: r.via || require("./lib/alyacoreDl").apiLabel() };
}

// v2.6.123 · Cada descarga dice qué API la sirvió.
const viaLine = (via) => (via ? `\n⚡ vía *${via}*` : "");

function pickDlUrl(data) {
  if (!data || typeof data !== "object") return null;
  return (
    data.dl ||
    data.url ||
    data.download ||
    data.download_url ||
    data.link ||
    data.video ||
    data.audio ||
    data.mp3 ||
    data.media ||
    null
  );
}

// API de TikTok: API (/dl/tiktok para video, /dl/tiktokmp3 para audio
// con el flag -mp3), con key propia de estos endpoints (la key de descargas de Alyacore — la misma
// key usada por !stickersearch, DISTINTA de settings.apis.alyacore que usan
// !pinterest/!pin y !rw/!waifu). Reemplaza la lógica anterior portada de
// HuTao-Proyect (StellarWA: /dl/tiktok, /dl/tiktokmp3, /search/tiktok con la
// key 'proyectsV2') que a su vez había reemplazado la original (evogb +
// fallback stellarwa /dl/tiktokv2).
//
// Estos endpoints son un único GET cada uno (?url=&key=), sin variante de
// búsqueda por texto — por eso !tiktok/!tt solo aceptan un link directo
// (+ opcionalmente -mp3 al final). !ttstalk sigue usando OptiShield sin cambios.
//
// NOTA: no se pudo confirmar contra la API real la forma exacta del JSON de
// /dl/tiktok ni de /dl/tiktokmp3 (mismo caso que el resto de endpoints de
// alyacore, ver notas de fetchAlyacore más arriba). Se asume, siguiendo el
// patrón de los demás endpoints /dl/* de API (ej. /dl/facebook, que usa
// "url"), un objeto en json.data con el link de descarga en algún campo
// común (dl/url/video/link para video; dl/url/audio/mp3 para audio) y datos
// opcionales de autor/stats/música. Si la respuesta trae otra forma, el
// mensaje de error incluye el JSON crudo para ajustar los nombres de campo
// en un solo lugar (abajo).
// ── SoundCloud (portado de Yuta-Okotsu-Bot-MD, sin API key propia) ─────────────
async function handleSoundcloudDownload(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}scdl <link de SoundCloud>*\nTip: usa *${settings.prefix}scsearch <nombre>* para buscar primero.` }, { quoted: msg }); return; }
  if (!soundcloud.isSoundcloudUrl(url)) { await sock.sendMessage(from, { text: "Envía un link válido de SoundCloud." }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "⏳");
  try {
    // 1) ES-DEATH.API primero (v2.6.123): /dl/soundcloud de la API propia
    let track = null;
    let via = "ES-DEATH.API";
    try {
      const { data, via: viaA } = await fetchAlyacoreDl("/dl/soundcloud", { url });
      via = viaA;
      const audioUrl = pickDlUrl(data) || data?.audio || data?.download_url;
      // Un playlist .m3u8 no lo reproduce WhatsApp: cae al directo local.
      if (!audioUrl || /\.m3u8(\?|$)/i.test(audioUrl)) throw new Error("API propia sin audio directo");
      track = {
        title: data.title || "Canción de SoundCloud",
        artist: data.artist || data.author || data.user || "Desconocido",
        duration: data.duration || "",
        thumbnail: data.thumbnail || data.cover || data.artwork || null,
        lyrics_embedded: Boolean(data.lyrics_embedded || data.tags_embedded),
        url: audioUrl,
        buffer: null,
        mimetype: "audio/mpeg",
      };
    } catch (e0) {
      track = await soundcloud.soundcloudDownload(url);
      via = "SoundCloud directo";
    }
    const caption =
      `🟠 *SoundCloud*\n` +
      `📌 ${track.title}\n` +
      `👤 ${track.artist}\n` +
      (track.duration ? `⏱️ ${track.duration}\n` : "") +
      (track.plays != null ? `▶️ ${track.plays.toLocaleString("es")} reproducciones\n` : "") +
      (track.likes != null ? `❤️ ${track.likes.toLocaleString("es")} likes\n` : "") +
      viaLine(via).slice(1);

    if (track.thumbnail) {
      await sock.sendMessage(from, { image: { url: track.thumbnail }, caption }, { quoted: msg });
    } else {
      await sock.sendMessage(from, { text: caption }, { quoted: msg });
    }
    const songSend = require("./lib/songSend");
    const songMeta = { title: track.title, artist: track.artist, duration: track.duration, thumbnail: track.thumbnail, lyrics_embedded: Boolean(track.lyrics_embedded), sourceUrl: url };
    const lyricsP = songSend.fetchLyrics(songMeta).catch(() => null);
    let audioPayload = track.buffer || { url: track.url };
    if (!track.buffer && track.url) {
      try {
        const buf = await getBuffer(track.url, { timeoutMs: 90_000 });
        if (buf && buf.length > 1000) audioPayload = buf;
      } catch (e) {
        console.warn(`[scdl] buffer falló, usando URL:`, e?.message);
      }
    }
    if (Buffer.isBuffer(audioPayload)) {
      audioPayload = (await songSend.prepareTaggedSong(audioPayload, songMeta, { lyricsP })).buffer;
    }
    await sock.sendMessage(from, songSend.buildSongAudioMessage(
      audioPayload, songMeta,
      { mimetype: track.mimetype, ext: track.buffer ? "m4a" : "mp3" }
    ), { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en scdl:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar esa canción de SoundCloud.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

async function handleSoundcloudSearch(sock, from, msg, query) {
  if (!query) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}scsearch <nombre>*` }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "🔍");
  try {
    const results = await soundcloud.soundcloudSearch(query, 5);
    let text = `🟠 *Resultados en SoundCloud para:* _${query}_\n\n`;
    results.forEach((t, i) => {
      text += `*${i + 1}.* ${t.title}\n👤 ${t.artist} · ⏱️ ${t.duration}\n🔗 ${t.url}\n\n`;
    });
    text += `💡 Descarga con *${settings.prefix}scdl <link>*`;
    await sock.sendMessage(from, { text }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en scsearch:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude buscar en SoundCloud.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// ── Comando ytsearch ──────────────────────────────────────────────────────────
async function handleYtSearch(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}ytsearch <título>*\nEjemplo: *${settings.prefix}ytsearch Despacito*`,
    });
    return;
  }

  await reactToMessage(sock, msg, "🔍");

  try {
    const results = await ytSearchWithFallback(query);
    const videos = results.all.filter(v => v.type === "video" || v.type === "channel").slice(0, 8);

    if (!videos.length) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré resultados para *"${query}"*.` });
      return;
    }

    const sep = "\n\n╾─┄─ ─〬─ ┄─╼\n\n";
    const text = videos.map(v => {
      if (v.type === "video") {
        return (
          `➩ *Título ›* *${v.title}*\n\n` +
          `> ⴵ *Duración ›* ${v.timestamp}\n` +
          `> ❖ *Subido ›* ${v.ago}\n` +
          `> ✿ *Vistas ›* ${v.views?.toLocaleString?.() || v.views}\n` +
          `> ❒ *Url ›* ${v.url}`
        ).trim();
      }
      if (v.type === "channel") {
        return (
          `> ❖ Canal › *${v.name}*\n` +
          `> ❒ Url › ${v.url}\n` +
          `> ❀ Suscriptores › ${v.subCountLabel || "N/A"}\n` +
          `> ✿ Videos › ${v.videoCount || "N/A"}`
        ).trim();
      }
      return null;
    }).filter(Boolean).join(sep);

    // Enviar con thumbnail del primer video
    const firstVideo = videos.find(v => v.type === "video");
    if (firstVideo?.thumbnail) {
      try {
        const thumbBuf = await getThumbnailBuffer(firstVideo.thumbnail);
        if (thumbBuf) {
          await sock.sendMessage(from, { image: thumbBuf, caption: text }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
          return;
        }
      } catch {}
    }

    await sock.sendMessage(from, { text }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (err) {
    logError("[ytsearch] Error:", err);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ Error al buscar: _${require("./lib/downloadCard").sanitizeErrorText(err.message, 120)}_` });
  }
}

// ════════════════════════════════════════════════════════════
//   PINTEREST — vía apicausas (rest.apicausas.xyz/buscadores/pinterest)
// ════════════════════════════════════════════════════════════

// Pinterest: sin límites de uso (igual que bot principal).
const _pinterestUsage = new Map(); // key: `${day}__${sender}` → { count, lastAt }

function _pinterestDayKey() {
  return new Date().toISOString().slice(0, 10);
}

function checkPinterestLimit(sender, sock, { isOwner = false, isMainBot = false } = {}) {
  // Sin límites: todos igual que bot principal (premium mantiene beneficios en economía/gacha).
  return { ok: true, skip: true, premium: true, remaining: Infinity, limit: 0 };
  // v2.6.225: se quitó el código viejo de cuotas que nunca se ejecutaba.
}

function consumePinterestLimit(sender) {
  const key = `${_pinterestDayKey()}__${sender || "anon"}`;
  let entry = _pinterestUsage.get(key);
  if (!entry) {
    entry = { count: 0, lastAt: 0 };
    _pinterestUsage.set(key, entry);
  }
  entry.count += 1;
  entry.lastAt = Date.now();
}

async function handlePinterest(sock, from, msg, query, opts = {}) {
  if (!query) {
    await sock.sendMessage(from, {
      text:
        `Usa: *${settings.prefix}pin <búsqueda>*\n` +
        `Ejemplo: *${settings.prefix}pin aesthetic room*\n\n` +
        `Sin límites de uso — disponible para todos.`,
    });
    return;
  }

  const limitCheck = checkPinterestLimit(opts.sender, sock, {
    isOwner: Boolean(opts.isOwner),
    isMainBot: Boolean(opts.isMainBot),
  });
  if (!limitCheck.ok) {
    await sock.sendMessage(from, { text: limitCheck.reason }, { quoted: msg });
    return;
  }

  await reactToMessage(sock, msg, "🔍");
  await sock.sendMessage(from, { text: `🔍 Buscando *"${query}"* en Pinterest...` });

  try {
    const results = await fetchPinterest(query);

    if (!results || !results.length) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, {
        text: `❌ No encontré resultados para *"${query}"*.\nIntenta con otro término o en inglés.`,
      });
      return;
    }

    if (!limitCheck.skip) consumePinterestLimit(opts.sender);

    // Enviar hasta 5 resultados
    const selected = results.slice(0, 5);
    let enviadas = 0;
    for (let i = 0; i < selected.length; i++) {
      try {
        const r = selected[i];
        const caption =
          `🌸 *Pinterest Search* — ${query}\n\n` +
          (r.title && r.title !== "Pinterest Pin" ? `📌 *Título ›* ${r.title}\n` : "") +
          (r.author_username ? `👤 *Autor ›* ${r.author_username}\n` : "") +
          `🔗 *Enlace ›* ${r.link}` + viaLine(r.via);

        await sock.sendMessage(from, {
          image: { url: r.image },
          caption: enviadas === 0 ? caption : "",
        }, enviadas === 0 ? { quoted: msg } : {});
        enviadas++;
      } catch (e) {
        logError("[Pinterest] Error enviando item:", e);
      }
    }

    if (enviadas === 0) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: "❌ No pude enviar ninguna imagen. Intenta de nuevo." });
      return;
    }

    await reactToMessage(sock, msg, "✅");
  } catch (err) {
    logError("[Pinterest] Error general:", err);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ Error al procesar Pinterest.\n_${err.message}_` });
  }
}


// ════════════════════════════════════════════════════════════
//   REACCIONES ANIME
// ════════════════════════════════════════════════════════════

// ── Respaldo local de videos (portado de Yuta-bot, database/anime.json) ──
// A diferencia de apicausas/waifu.pics/nekos.best/purrbot, esto NO es una
// API en vivo: son URLs de video ya alojadas (GitHub raw) organizadas por
// categoría en un JSON local. Se usa como ÚLTIMA capa de respaldo, cuando
// TODAS las APIs en vivo fallan (caídas, rate limit, bloqueo de red, etc.),
// ya que no depende de que ningún servicio externo esté arriba en ese
// momento — solo de que la URL del video (GitHub) siga viva.
const ANIME_FALLBACK_PATH = path.join(__dirname, "anime-fallback.json");
let ANIME_FALLBACK_DATA = {};
try {
  ANIME_FALLBACK_DATA = JSON.parse(fs.readFileSync(ANIME_FALLBACK_PATH, "utf-8"));
} catch (e) {
  logError("[anime-fallback] No se pudo cargar anime-fallback.json:", e);
}

// Mapea las claves de REACTION_COMMANDS (esdeath-bot) a las categorías del
// JSON portado de Yuta-bot, para los casos en que el nombre no coincide
// exactamente o no existe (ej. "prenar" no existe ahí tampoco, así que cae
// a "cuddle" — misma decisión que ya se toma con WAIFUPICS_MAP). El resto
// son las 12 acciones de esdeath-bot sin categoría igual en Yuta: se
// aproximan a la más parecida disponible para que TODO el menú anime tenga
// este respaldo, no solo las que coinciden de nombre.
const ANIME_FALLBACK_MAP = {
  prenar: "cuddle",
  bonk: "punch",       // golpe divertido → puñetazo
  wave: "happy",        // saludo → alegría (no hay "wave" en Yuta)
  wink: "blush",        // guiño → sonrojo
  smile: "happy",       // sonreír → felicidad
  blowkiss: "kiss",     // beso volado → beso
  handhold: "cuddle",   // tomar la mano → acurrucarse
  highfive: "clap",     // chocar los cinco → aplaudir
  nope: "pout",         // decir que no → puchero
  smug: "laugh",        // presumir → risa
  stare: "think",       // mirar fijamente → pensar
  tickle: "poke",       // cosquillas → picar (poke)
  comfort: "cuddle",    // consolar → acurrucarse
};


const REACTION_COMMANDS = {
  // ── Menú anime base (apicausas, con fallback a waifu.pics) ──
  hug:    { aliases: ["abrazar", "abrazo"], emoji: "🤗", needMention: true,  source: "apicausas", text: "le dio un abrazo a" },
  kiss:   { aliases: ["muak", "besar", "beso"],    emoji: "😘", needMention: true,  source: "apicausas", text: "le dio un beso a" },
  pat:    { aliases: ["acariciar"],          emoji: "🫳", needMention: true,  source: "apicausas", text: "acarició a" },
  slap:   { aliases: [],          emoji: "👋", needMention: true,  source: "apicausas", text: "le dio una bofetada a" },
  cry:    { aliases: ["llorar"],  emoji: "😭", needMention: false, source: "apicausas", text: "se puso a llorar" },
  dance:  { aliases: ["bailar"],  emoji: "💃", needMention: false, source: "apicausas", text: "se puso a bailar" },
  lick:   { aliases: ["lamer"],   emoji: "😛", needMention: true,  source: "apicausas", text: "lamió a" },
  bite:   { aliases: ["morder"],  emoji: "🧛", needMention: true,  source: "apicausas", text: "mordió a" },
  blush:  { aliases: [],          emoji: "😊", needMention: false, source: "apicausas", text: "se sonrojó" },
  bonk:   { aliases: [],          emoji: "🔨", needMention: true,  source: "apicausas", text: "le dio un golpe divertido a" },
  cuddle: { aliases: ["acurrucar"], emoji: "🫂", needMention: true,  source: "apicausas", text: "se acurrucó con" },
  kill:   { aliases: ["matar"],   emoji: "💀", needMention: true,  source: "apicausas", text: "atacó dramáticamente a" },
  wave:   { aliases: ["saludar"], emoji: "👋", needMention: false, source: "apicausas", text: "saludó con la mano" },
  wink:   { aliases: [],          emoji: "😉", needMention: false, source: "apicausas", text: "guiñó un ojo" },
  smile:  { aliases: ["sonreir"], emoji: "😄", needMention: false, source: "apicausas", text: "sonrió" },
  sad:    { aliases: ["triste"],  emoji: "😢", needMention: false, source: "apicausas", text: "expresó tristeza" },
  happy:  { aliases: ["feliz"],   emoji: "🥳", needMention: false, source: "apicausas", text: "saltó de felicidad" },
  angry:  { aliases: ["enojado"], emoji: "😠", needMention: false, source: "apicausas", text: "se enojó" },
  shy:    { aliases: ["timido"],  emoji: "🫣", needMention: false, source: "apicausas", text: "se puso tímido" },
  run:    { aliases: ["correr"],  emoji: "🏃", needMention: false, source: "apicausas", text: "salió corriendo" },
  eat:    { aliases: ["nom", "comer"], emoji: "🍔", needMention: false, source: "apicausas", text: "se fue a comer algo delicioso" },
  love:   { aliases: ["enamorado", "enamorada"], emoji: "😍", needMention: false, source: "apicausas", text: "está enamorado/a" },

  // ── Nuevas reacciones (nekos.best) ──
  bleh:     { aliases: ["meh"],        emoji: "😝", needMention: false, source: "nekosbest", text: "sacó la lengua" },
  blowkiss: { aliases: ["besito"],     emoji: "😘", needMention: true,  source: "nekosbest", text: "le lanzó un beso a" },
  bored:    { aliases: ["aburrido", "aburrida"], emoji: "🥱", needMention: false, source: "nekosbest", text: "está aburrido/a" },
  clap:     { aliases: ["aplaudir"],   emoji: "👏", needMention: false, source: "nekosbest", text: "está aplaudiendo" },
  handhold: { aliases: ["tomar"],      emoji: "🤝", needMention: true,  source: "nekosbest", text: "le tomó la mano a" },
  highfive: { aliases: ["chocar"],     emoji: "🖐️", needMention: true,  source: "nekosbest", text: "chocó los cinco con" },
  laugh:    { aliases: ["reir"],       emoji: "😂", needMention: false, source: "nekosbest", text: "se está riendo" },
  nope:     { aliases: ["nop"],        emoji: "🙅", needMention: false, source: "nekosbest", text: "dice que no" },
  pout:     { aliases: ["mueca"],      emoji: "😤", needMention: false, source: "nekosbest", text: "está haciendo pucheros" },
  punch:    { aliases: ["golpear", "puñetazo"], emoji: "👊", needMention: true,  source: "nekosbest", text: "le dio un puñetazo a" },
  sleep:    { aliases: ["dormir"],     emoji: "😴", needMention: false, source: "nekosbest", text: "se quedó dormido/a" },
  smug:     { aliases: ["presumir"],   emoji: "😏", needMention: false, source: "nekosbest", text: "está presumiendo" },
  stare:    { aliases: ["mirar"],      emoji: "👀", needMention: true,  source: "nekosbest", text: "se queda mirando fijamente a" },
  think:    { aliases: ["pensar"],     emoji: "🤔", needMention: false, source: "nekosbest", text: "está pensando profundamente" },
  tickle:   { aliases: ["cosquillas"], emoji: "🤭", needMention: true,  source: "nekosbest", text: "le hizo cosquillas a" },
  comfort:  { aliases: ["consolar"],   emoji: "🤗", needMention: true,  source: "purrbot",   text: "está consolando a" },

  // Sin endpoint propio "pregnant"/"preñar" en ninguna API: se deja como
  // "apicausas" (la misma fuente que usa el resto del menú anime) para que
  // siga el mismo orden hug/kiss/etc. — como apicausas no tiene esa acción,
  // cae automáticamente al fallback de waifu.pics (WAIFUPICS_MAP → cuddle),
  // solo cambia el texto/emoji mostrado.
  prenar:   { aliases: ["preñar", "impregnate", "preg"], emoji: "🤰", needMention: true,  source: "apicausas", text: "dejó embarazada a" },

  // ── Nuevas reacciones (portadas de Yuta-bot, sin equivalente en ninguna
  // de las APIs en vivo que ya usa este bot — apicausas/waifu.pics/
  // nekos.best/purrbot no tienen estas acciones, así que su única fuente es
  // el JSON local portado de Yuta, ver ANIME_FALLBACK_DATA más abajo) ──
  bath:     { aliases: ["banar", "bañar"], emoji: "🛁", needMention: false, source: "yuta", text: "se está bañando" },
  coffee:   { aliases: ["cafe"],           emoji: "☕", needMention: false, source: "yuta", text: "toma café tranquilo/a" },
  drunk:    { aliases: ["borracho", "ebrio"], emoji: "🍺", needMention: false, source: "yuta", text: "está borracho/a" },
  facepalm: { aliases: [],                 emoji: "🤦", needMention: false, source: "yuta", text: "se da un facepalm" },
  poke:     { aliases: ["picar"],          emoji: "👉", needMention: true,  source: "yuta", text: "molesta (poke) a" },
  scared:   { aliases: ["miedo", "asustado"], emoji: "😱", needMention: false, source: "yuta", text: "se asusta" },
  smoke:    { aliases: ["fumar"],          emoji: "🚬", needMention: false, source: "yuta", text: "fuma tranquilo/a" },

  // ── Reacciones portadas de HuTao-Proyect (cmds/anime/inter.js), vía
  // API (ver fetchAlyacoreInteraction) — sin equivalente en ninguna de
  // las otras fuentes que ya usa este bot, así que completan el menú anime
  // con las que le faltaban frente al de HuTao (hug/slap/etc. ya existían).
  peek:      { aliases: ["espiar"],          emoji: "🙈", needMention: true,  source: "alyacore", text: "está espiando a" },
  thinkhard: { aliases: ["pensarduro"],      emoji: "🧠", needMention: true,  source: "alyacore", text: "está pensando profundamente en" },
  curious:   { aliases: ["curioso", "curiosa"], emoji: "🧐", needMention: false, source: "alyacore", text: "se muestra curioso/a por todo" },
  sniff:     { aliases: ["olfatear"],        emoji: "👃", needMention: true,  source: "alyacore", text: "está olfateando a" },
  trip:      { aliases: ["tropezar"],        emoji: "🤸", needMention: true,  source: "alyacore", text: "tropezó accidentalmente con" },
  snuggle:   { aliases: ["acurrucar2"],      emoji: "🧸", needMention: true,  source: "alyacore", text: "se acurruca dulcemente con" },
  cold:      { aliases: ["frio", "frío"],    emoji: "🥶", needMention: false, source: "alyacore", text: "se congela por el frío de" },
  sing:      { aliases: ["cantar"],          emoji: "🎤", needMention: true,  source: "alyacore", text: "le está cantando a" },
  scream:    { aliases: ["gritar"],          emoji: "😱", needMention: true,  source: "alyacore", text: "le está gritando a" },
  push:      { aliases: ["empujar"],         emoji: "🫸", needMention: true,  source: "alyacore", text: "empujó a" },
  jump:      { aliases: ["saltar"],          emoji: "🤾", needMention: true,  source: "alyacore", text: "salta feliz con" },
  heat:      { aliases: ["calor"],           emoji: "🥵", needMention: false, source: "alyacore", text: "tiene mucho calor" },
  gaming:    { aliases: ["jugar", "gamer"],  emoji: "🎮", needMention: true,  source: "alyacore", text: "está jugando con" },
  draw:      { aliases: ["dibujar"],         emoji: "🎨", needMention: true,  source: "alyacore", text: "dibuja inspirado/a en" },
  call:      { aliases: ["llamar"],          emoji: "📞", needMention: true,  source: "alyacore", text: "llamó al número de" },
  seduce:    { aliases: ["seducir"],         emoji: "😏", needMention: true,  source: "alyacore", text: "está intentando seducir a" },
  kisscheek: { aliases: ["besomejilla"],     emoji: "😗", needMention: true,  source: "alyacore", text: "le dio un beso en la mejilla a" },
  bully:     { aliases: ["molestar"],        emoji: "😈", needMention: true,  source: "alyacore", text: "le está haciendo bullying a" },
  cringe:    { aliases: [],                  emoji: "😬", needMention: false, source: "alyacore", text: "siente cringe" },
  dramatic:  { aliases: ["drama"],           emoji: "🎭", needMention: true,  source: "alyacore", text: "le está haciendo un drama a" },
  spit:      { aliases: ["escupir"],         emoji: "🤢", needMention: true,  source: "alyacore", text: "le escupió a" },
  step:      { aliases: ["pisar"],           emoji: "🦶", needMention: true,  source: "alyacore", text: "está pisando a" },
  walk:      { aliases: ["caminar", "pasear"], emoji: "🚶", needMention: true,  source: "alyacore", text: "decidió dar un paseo con" },
};

const COMMAND_ALIASES = Object.entries(REACTION_COMMANDS).reduce((acc, [key, value]) => {
  acc[key] = key;
  for (const alias of value.aliases) acc[alias] = key;
  return acc;
}, {});

// ── Reacciones NSFW (solo con !nsfw on en el grupo) ─────────────────────────
// GIFs vía purrbot.site; categorías verificadas en pruebas.
const NSFW_REACTION_COMMANDS = {
  blowjob:   { aliases: ["mamar", "bj"],           emoji: "🔞", needMention: true,  purr: "blowjob", text: "le está haciendo un oral a" },
  fuck:      { aliases: ["coger"],                 emoji: "🔞", needMention: true,  purr: "fuck",    text: "se está cogiendo a" },
  anal:      { aliases: [],                        emoji: "🔞", needMention: true,  purr: "anal",    text: "le está haciendo un anal a" },
  spank:     { aliases: ["nalgada"],               emoji: "🔞", needMention: true,  purr: "spank",   text: "le dio una nalgada a" },
  cum:       { aliases: ["eyacular"],              emoji: "🔞", needMention: true,  purr: "cum",     text: "eyaculó sobre" },
  yuri:      { aliases: ["tijeras"],               emoji: "🔞", needMention: true,  purr: "yuri",    text: "está haciendo tijeras con" },
  nsfwneko:  { aliases: ["nekon"],                 emoji: "🔞", needMention: false, purr: "neko",    text: "envió una neko NSFW" },
  nsfwsolo:  { aliases: ["fap", "paja"],           emoji: "🔞", needMention: false, purr: "solo",    text: "se está tocando" },
  boobjob:   { aliases: ["rusa"],                  emoji: "🔞", needMention: true,  purr: "fuck",    text: "le hizo una rusa a" },
  footjob:   { aliases: [],                        emoji: "🔞", needMention: true,  purr: "spank",   text: "le hizo un footjob a" },
  handjob:   { aliases: [],                        emoji: "🔞", needMention: true,  purr: "solo",    text: "le hizo una paja a" },
  cumshot:   { aliases: [],                        emoji: "🔞", needMention: true,  purr: "cum",     text: "le hizo un cumshot a" },
  cummouth:  { aliases: [],                        emoji: "🔞", needMention: true,  purr: "blowjob", text: "le corrió en la boca a" },
  sixnine:   { aliases: ["69"],                    emoji: "🔞", needMention: true,  purr: "fuck",    text: "está haciendo un 69 con" },
  grope:     { aliases: [],                        emoji: "🔞", needMention: true,  purr: "spank",   text: "manoseó a" },
  grabboobs: { aliases: [],                        emoji: "🔞", needMention: true,  purr: "spank",   text: "le agarró las tetas a" },
  suckboobs: { aliases: ["chupartetas"],           emoji: "🔞", needMention: true,  purr: "blowjob", text: "le chupa las tetas a" },
  undress:   { aliases: ["encuerar"],              emoji: "🔞", needMention: true,  purr: "solo",    text: "está desvistiendo a" },
  lickass:   { aliases: ["lamercullo"],            emoji: "🔞", needMention: true,  purr: "anal",    text: "le está lamiendo el culo a" },
  lickdick:  { aliases: ["lamerpolla"],            emoji: "🔞", needMention: true,  purr: "blowjob", text: "le está lamiendo la polla a" },
  lickpussy: { aliases: [],                        emoji: "🔞", needMention: true,  purr: "yuri",    text: "le está lamiendo el coño a" },
};

const NSFW_COMMAND_ALIASES = Object.entries(NSFW_REACTION_COMMANDS).reduce((acc, [key, value]) => {
  acc[key] = key;
  for (const alias of value.aliases) acc[alias] = key;
  return acc;
}, {});

async function fetchPurrbotNsfw(category) {
  try {
    const res = await fetch(`https://api.purrbot.site/v2/img/nsfw/${category}/gif`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.error || !json?.link) return null;
    return { url: json.link, isVideo: false };
  } catch (e) {
    logError("[purrbot nsfw]", e);
    return null;
  }
}

async function fetchNekosApiExplicit() {
  try {
    const res = await fetch("https://api.nekosapi.com/v4/images/random?rating=explicit&limit=1", {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const item = Array.isArray(data) ? data[0] : data;
    return item?.url || null;
  } catch (e) {
    logError("[nekosapi explicit]", e);
    return null;
  }
}

// Keys públicas rule34 / gelbooru (override vía settings / env)
const R34_API_KEY = settings.apis.rule34Key;
const R34_USER_ID = settings.apis.rule34UserId;
const GEL_API_KEY = settings.apis.gelbooruKey;
const GEL_USER_ID = settings.apis.gelbooruUserId;

async function fetchRule34Media(tag, { videosOnly = false, imagesOnly = false } = {}) {
  // 1) ES-DEATH.API primero (v2.6.123)
  try {
    const esdeath = require("./lib/esdeath");
    const res = await esdeath.rule34({ tags: tag, tag, limit: 40 });
    const list = res?.results || res?.data || res?.posts || (Array.isArray(res) ? res : []);
    let urls = (Array.isArray(list) ? list : [])
      .map((i) => (typeof i === "string" ? i : i?.file_url || i?.url || i?.sample_url || i?.image))
      .filter((u) => typeof u === "string" && /\.(jpe?g|png|gif|mp4)(\?|$)/i.test(u));
    urls = [...new Set(urls)];
    if (videosOnly) urls = urls.filter((u) => /\.mp4(\?|$)/i.test(u));
    if (imagesOnly) urls = urls.filter((u) => /\.(jpe?g|png|gif)(\?|$)/i.test(u));
    if (urls.length) return urls[Math.floor(Math.random() * urls.length)];
  } catch (_) { /* sigue con rule34 directo */ }
  const url =
    `https://api.rule34.xxx/index.php?page=dapi&s=post&q=index&json=1&limit=40` +
    `&tags=${encodeURIComponent(tag)}&api_key=${R34_API_KEY}&user_id=${R34_USER_ID}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Rule34 HTTP ${res.status}`);
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = []; }
  const data = Array.isArray(json) ? json : json?.post || json?.data || [];
  let urls = data
    .map((i) => i?.file_url || i?.sample_url || i?.preview_url)
    .filter((u) => typeof u === "string" && /\.(jpe?g|png|gif|mp4)(\?|$)/i.test(u));
  urls = [...new Set(urls)];
  if (videosOnly) urls = urls.filter((u) => /\.mp4(\?|$)/i.test(u));
  if (imagesOnly) urls = urls.filter((u) => /\.(jpe?g|png|gif)(\?|$)/i.test(u));
  if (!urls.length) return null;
  return urls[Math.floor(Math.random() * urls.length)];
}

// ES-DEATH.API primero para gelbooru/danbooru (v2.6.129); el directo queda de respaldo.
async function fetchBooruViaApi(kind, tag) {
  try {
    const esdeath = require("./lib/esdeath");
    const fn = kind === "gelbooru" ? esdeath.gelbooru : esdeath.danbooru;
    if (typeof fn !== "function") return null;
    const res = await fn({ tags: tag, tag, limit: 30 });
    const list = res?.results || res?.data || res?.posts || (Array.isArray(res) ? res : []);
    let urls = (Array.isArray(list) ? list : [])
      .map((i) => (typeof i === "string" ? i : i?.file_url || i?.url || i?.sample_url || i?.image))
      .filter((u) => typeof u === "string" && /\.(jpe?g|png|gif|mp4|webp)(\?|$)/i.test(u));
    urls = [...new Set(urls)];
    if (urls.length) return urls[Math.floor(Math.random() * urls.length)];
    const single = res?.url || res?.image;
    if (typeof single === "string" && /^https?:\/\//i.test(single)) return single;
  } catch (_) { /* sigue con el directo */ }
  return null;
}

async function fetchGelbooruMedia(tag) {
  const viaApi = await fetchBooruViaApi("gelbooru", tag);
  if (viaApi) return viaApi;
  const url =
    `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1&limit=30` +
    `&tags=${encodeURIComponent(tag)}&api_key=${GEL_API_KEY}&user_id=${GEL_USER_ID}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      Referer: "https://gelbooru.com/",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Gelbooru HTTP ${res.status}`);
  const json = await res.json();
  const posts = Array.isArray(json?.post) ? json.post : Array.isArray(json) ? json : [];
  const urls = posts
    .map((p) => p.file_url || p.sample_url)
    .filter((u) => typeof u === "string" && /\.(jpe?g|png|gif|mp4)(\?|$)/i.test(u));
  if (!urls.length) return null;
  return urls[Math.floor(Math.random() * urls.length)];
}

async function fetchDanbooruMedia(tag) {
  const viaApi = await fetchBooruViaApi("danbooru", tag);
  if (viaApi) return viaApi;
  // Danbooru a veces bloquea VPS; se intenta y se cae a nekosapi.
  const url = `https://danbooru.donmai.us/posts.json?limit=20&tags=${encodeURIComponent(tag)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "EsdeathBot/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Danbooru HTTP ${res.status}`);
  const posts = await res.json();
  if (!Array.isArray(posts) || !posts.length) return null;
  const urls = posts
    .map((p) => p.file_url || p.large_file_url || p.preview_file_url)
    .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
  if (!urls.length) return null;
  return urls[Math.floor(Math.random() * urls.length)];
}

function isGroupNsfwEnabled(groupJid) {
  if (!groupJid || !String(groupJid).endsWith("@g.us")) return false;
  const cfg = db.getSettings(groupJid) || {};
  return Boolean(cfg.nsfw);
}

async function handleNsfwReaction(sock, msg, sender, from, commandKey) {
  const config = NSFW_REACTION_COMMANDS[commandKey];
  if (!config) return false;

  if (!from.endsWith("@g.us")) {
    await sock.sendMessage(from, { text: "🔞 Los comandos NSFW solo funcionan en *grupos*." }, { quoted: msg });
    return true;
  }
  if (!isGroupNsfwEnabled(from)) {
    await sock.sendMessage(from, {
      text: `🔞 El NSFW está *desactivado* en este grupo.\nUn admin puede activarlo con *${settings.prefix}nsfw on*.`,
    }, { quoted: msg });
    return true;
  }

  const mention = getMentionedJid(msg) || getQuotedParticipant(msg);
  if (config.needMention && !mention) {
    await sock.sendMessage(from, {
      text: `Debes mencionar (o responder) a alguien para usar *${settings.prefix}${commandKey}*.`,
    }, { quoted: msg });
    return true;
  }

  const NSFW_SYMBOLS = ["(≧▽≦)", "(¬‿¬)", "(✧ω✧)", "ʕ•́ᴥ•̀ʔ", "(✯◡✯)", "✿(◕‿◕)✿", "(⌒‿⌒)"];
  const sym = NSFW_SYMBOLS[Math.floor(Math.random() * NSFW_SYMBOLS.length)];
  const senderTag = `@${sender.split("@")[0]}`;
  const mentions = [sender];
  let text = "";
  if (mention) {
    const targetTag = `@${mention.split("@")[0]}`;
    mentions.push(mention);
    text = `${config.emoji} ${senderTag} ${config.text} ${targetTag} ${sym}`;
  } else {
    text = `${config.emoji} ${senderTag} ${config.text} ${sym}`;
  }

  await reactToMessage(sock, msg, config.emoji);
  // Ellen NSFW primero (local, rápido); luego ES-DEATH.API (v2.6.129); respaldo purrbot / nekosapi
  let media = fetchEllenAnime(commandKey, { nsfw: true });
  if (!media && config.purr) {
    try {
      const esdeath = require("./lib/esdeath");
      const res = await esdeath.nsfwReact(config.purr);
      const u = res?.url || res?.image || res?.link;
      if (typeof u === "string" && /^https?:\/\//i.test(u)) {
        media = { url: u, isVideo: /\.(mp4|webm)(\?|$)/i.test(u) };
      }
    } catch (_) { /* sigue con purrbot directo */ }
  }
  if (!media && config.purr) media = await fetchPurrbotNsfw(config.purr);
  if (!media) {
    const url = await fetchNekosApiExplicit();
    if (url) media = typeof url === "string" ? { url, isVideo: /\.(mp4|webm|gif)(\?|$)/i.test(url) } : url;
  }
  if (!media) {
    await sock.sendMessage(from, { text: `${text}\n\n⚠️ No pude obtener el media.` , mentions }, { quoted: msg });
    return true;
  }
  await sendReactionMedia(sock, from, media, text, mentions);
  return true;
}

const WAIFUPICS_MAP = {
  hug: "hug", kiss: "kiss", pat: "pat", slap: "slap", cry: "cry",
  dance: "dance", lick: "lick", bite: "bite", blush: "blush", bonk: "bonk",
  cuddle: "cuddle", kill: "kill", wave: "wave", wink: "wink", smile: "smile",
  sad: "cry", happy: "happy", angry: "angry", shy: "blush", run: "run", eat: "nom",
  love: "blush", prenar: "cuddle",
};

// ════════════════════════════════════════════════════════════
//   UTILIDADES
// ════════════════════════════════════════════════════════════

function formatOwnerNumber(number) {
  return `${number}`.replace(/[^0-9]/g, "");
}


/**
 * Airea el menú: una línea en blanco entre cada comando (▸)
 * y un poco más de aire antes de cada sección (✧).
 * Evita bloques densos difíciles de leer en WhatsApp.
 */
function formatMenuSpacing(text) {
  return String(text || "")
    .replace(/\n(▸ )/g, "\n\n$1")
    .replace(/\n(✧ )/g, "\n\n$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getMessageText(msg) {
  const interactive = msg.message?.interactiveResponseMessage;
  if (interactive) {
    // Respuesta de un botón nativo (nativeFlowMessage, ver sendCopyableCode
    // y lib/ytQualitySelect.js). El texto tocado viene en paramsJson, no en
    // un campo de texto normal — sin esto, getMessageText devolvía "" para
    // cualquier tap de botón y el mensaje se perdía silenciosamente.
    try {
      const params = JSON.parse(interactive.nativeFlowResponseMessage?.paramsJson || "{}");
      if (params.display_text) return params.display_text;
      if (params.id) return params.id;
    } catch {
      /* paramsJson mal formado, seguimos con los otros campos */
    }
  }
  // v2.6.41 · Tap en una lista nativa de WhatsApp (listResponseMessage):
  // el rowId viene como texto y se enruta como si el usuario lo hubiera
  // escrito. La lista de categorías del menú se quitó en v2.6.52 (el
  // `!menu cats` de siempre es texto ahora), pero el manejo queda como
  // plomería genérica por si otra lista la usa.
  const listTap = msg?.message?.listResponseMessage?.singleSelectReply?.selectedRowId;
  if (typeof listTap === "string" && listTap) return listTap;
  return (
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    msg.message?.imageMessage?.caption ||
    msg.message?.videoMessage?.caption ||
    interactive?.body?.text ||
    ""
  );
}

// v2.6.69 · Tap en la lista de categorías del menú (!menu manda un
// listMessage con filas menu_cat_<slug> y menu_full). Traduce el tap al
// comando equivalente para reutilizar TODO el render del caso menu sin
// duplicar lógica: categoría → "<prefijo>menu <slug>" (la misma sección
// que !menu <categoría>) y menu_full → "<prefijo>menu __full" (rama
// interna: la lista completa en un texto, sin banner ni lista).
// Devuelve null para rowIds ajenos (otras listas/botones): no se tocan.
// v2.6.89 · Lee el toque de CUALQUIER botón/lista entrante: id + tipo de mensaje.
// Desenvuelve ephemeral/viewOnce/documentWithCaption (con mensajes temporales
// activados el toque llega envuelto y antes no se reconocía) y acepta las
// variantes de nombre del id que usan distintas versiones del fork.
function tapInfo(msg) {
  let m = msg?.message || {};
  for (let i = 0; i < 5; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.viewOnceMessageV2Extension?.message ||
      m.documentWithCaptionMessage?.message ||
      m.deviceSentMessage?.message;
    if (!inner) break;
    m = inner;
  }
  const out = { id: "", kind: "" };
  const ir = m.interactiveResponseMessage;
  if (ir) {
    out.kind = `interactiveResponseMessage${ir.nativeFlowResponseMessage?.name ? `(${ir.nativeFlowResponseMessage.name})` : ""}`;
    try {
      const params = JSON.parse(ir.nativeFlowResponseMessage?.paramsJson || "{}");
      out.id = params.id || params.selectedRowId || params.row_id || params.rowId || params.selectedId || "";
    } catch {
      /* paramsJson mal formado: se sigue con los campos clásicos */
    }
  }
  const classic =
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.templateButtonReplyMessage?.selectedId ||
    "";
  if (!out.id && classic) out.id = classic;
  if (!out.kind) {
    out.kind = m.listResponseMessage ? "listResponseMessage"
      : m.buttonsResponseMessage ? "buttonsResponseMessage"
      : m.templateButtonReplyMessage ? "templateButtonReplyMessage" : "";
  }
  return out;
}

function menuTapToCommand(msg, prefix) {
  // v2.6.76 · La lista es un botón nativo single_select: el tap llega como
  // interactiveResponseMessage (id en nativeFlowResponseMessage.paramsJson).
  // También se leen las respuestas clásicas por si llega una lista vieja.
  const rowId = tapInfo(msg).id;
  if (typeof rowId !== "string" || !rowId) return null;
  const p = typeof prefix === "string" ? prefix : "!";
  if (rowId === "menu_full") return `${p}menu __full`;
  const cat = rowId.match(/^menu_cat_([a-z0-9_-]+)$/i);
  if (cat) return `${p}menu ${cat[1].toLowerCase()}`;
  return null;
}

function getMentionedJid(msg) {
  return getCtxInfo(msg)?.mentionedJid?.[0] || null;
}

function getQuotedParticipant(msg) {
  return getCtxInfo(msg)?.participant || null;
}

/**
 * Resuelve el número de teléfono de un objetivo a partir de:
 *  1) @mención
 *  2) mensaje citado (responder)
 *  3) args[0] como número escrito
 * Si el JID viene como @lid (común en grupos), intenta sacar el phoneNumber
 * real desde groupMetadata. Devuelve { num, fromMentionOrQuote }.
 */
async function resolveTargetPhone(sock, from, msg, args) {
  const rawJid = getMentionedJid(msg) || getQuotedParticipant(msg) || null;
  let num = "";
  let fromMentionOrQuote = Boolean(rawJid);
  let unresolved = false;

  if (rawJid) {
    // @lid → número real vía metadata del grupo + mapa LID→PN de Baileys.
    // FIX v2.6.21: antes, si el @lid no se resolvía, se devolvían sus
    // dígitos como si fueran un teléfono y !setpremium (o !prem, !kick…)
    // "funcionaba" otorgando el premium a un número fantasma que no es
    // nadie. Ahora, sin resolver, num queda "" y el comando avisa en vez
    // de otorgar nada. Ver lib/resolvePhone.js.
    if (String(rawJid).endsWith("@lid")) {
      try {
        const { resolvePhoneFromJid } = require("./lib/resolvePhone");
        let participants = null;
        if (typeof from === "string" && from.endsWith("@g.us")) {
          try {
            const metadata = await getGroupMetadataCached(sock, from);
            participants = metadata?.participants || null;
          } catch { /* sin metadata, solo queda el mapa LID→PN */ }
        }
        let lidToPn = null;
        try {
          const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(rawJid);
          if (pn) lidToPn = { [bareNumber(rawJid)]: pn };
        } catch { /* sin mapa, solo queda metadata */ }
        const phone = resolvePhoneFromJid(rawJid, participants, lidToPn);
        if (phone) num = normalizePhone(phone);
      } catch {
        num = "";
      }
    } else {
      num = normalizePhone(bareNumber(rawJid));
    }
  }

  if (!num || num.length < 7) {
    // Sin objetivo válido: probar el número escrito en args (comportamiento
    // anterior). Si tampoco hay, no inventar nada.
    const fromArgs = normalizePhone(args?.[0] || "");
    if (fromArgs && fromArgs.length >= 7) {
      num = fromArgs;
      fromMentionOrQuote = false;
    } else {
      num = "";
      fromMentionOrQuote = false;
      unresolved = Boolean(rawJid);
    }
  }

  return { num, fromMentionOrQuote, unresolved };
}

// v2.6.221 · Identidades de una persona para !marry/!divorce.
// Devuelve { canon, aliases }: canon = número real "<dígitos>@s.whatsapp.net"
// cuando se puede resolver (sin sufijo :NN de dispositivo, @lid → número vía
// metadata del grupo o mapa LID→PN de Baileys, la propia cuenta del bot →
// getBotId); si no, el JID limpio tal cual. aliases = todas las formas vistas.
async function resolveUserIdentity(sock, from, jid) {
  const raw = String(jid || "");
  const aliases = [raw];
  if (!raw) return { canon: "", aliases };
  const clean = raw.replace(/:[0-9]+@/, "@");
  aliases.push(clean);
  let canon = clean;
  try {
    const own = [sock?.user?.id, sock?.user?.lid].filter(Boolean).map((j) => bareNumber(j));
    if (own.includes(bareNumber(clean))) {
      canon = getBotId(sock);
      aliases.push(canon, ...[sock?.user?.id, sock?.user?.lid].filter(Boolean));
      return { canon, aliases };
    }
  } catch (_) {}
  if (clean.endsWith("@lid")) {
    try {
      const { resolvePhoneFromJid } = require("./lib/resolvePhone");
      let participants = null;
      if (typeof from === "string" && from.endsWith("@g.us")) {
        try { participants = (await getGroupMetadataCached(sock, from))?.participants || null; } catch (_) {}
      }
      let lidToPn = null;
      try {
        const getPN = sock?.signalRepository?.lidMapping?.getPNForLID;
        if (typeof getPN === "function") {
          // En modo 3 procesos es una llamada al worker: máximo 3 s.
          const pn = await Promise.race([
            Promise.resolve(getPN.call(sock.signalRepository.lidMapping, clean)),
            new Promise((r) => setTimeout(() => r(null), 3000).unref?.()),
          ]);
          if (pn) lidToPn = { [bareNumber(clean)]: pn };
        }
      } catch (_) {}
      const phone = resolvePhoneFromJid(clean, participants, lidToPn);
      if (phone) canon = `${phone}@s.whatsapp.net`;
    } catch (_) {}
  } else if (clean.endsWith("@s.whatsapp.net")) {
    canon = `${bareNumber(clean)}@s.whatsapp.net`;
  }
  aliases.push(canon);
  return { canon, aliases: [...new Set(aliases.filter(Boolean))] };
}

// v2.6.222 · Identidad para AFK con caché corta (10 min): el AFK solo
// resuelve IDs cuando alguien del chat está AFK, y así no repite la
// búsqueda @lid→número en cada mensaje.
const __afkIdCache = new Map();
async function resolveAfkIdentity(sock, from, jid) {
  const key = `${from}|${jid}`;
  const hit = __afkIdCache.get(key);
  if (hit && Date.now() - hit.t < 10 * 60_000) return hit.v;
  const v = await resolveUserIdentity(sock, from, jid);
  if (__afkIdCache.size > 2000) __afkIdCache.clear();
  // Solo se guarda si el @lid quedó resuelto (si no, se reintenta luego).
  if (!String(jid).endsWith("@lid") || !String(v?.canon || "").endsWith("@lid")) __afkIdCache.set(key, { t: Date.now(), v });
  return v;
}

function isOwner(sender, settings, msg) {
  // Owner principal (Jinn) + owners extra persistentes (lib/owners.js).
  const list = [
    settings.bot.ownerNumber,
  ]
    .filter(Boolean)
    .map((n) => bareNumber(n))
    .filter((n) => n && n.length >= 7);

  try {
    const { listOwners } = require("./lib/owners");
    for (const o of listOwners()) {
      if (o.number && o.number.length >= 7 && !list.includes(o.number)) list.push(o.number);
    }
  } catch (_) {}

  // Candidatos: el remitente y cualquier JID alternativo (@lid) que WhatsApp
  // pueda adjuntar al mensaje en vez del número real — mismo criterio que isAdmin().
  const candidates = [
    sender,
    msg?.key?.participantPn,
    msg?.key?.participantAlt,
    msg?.key?.participantLid,
    ...extraSenderJids(msg),
  ]
    .filter(Boolean)
    .map((jid) => bareNumber(jid))
    .filter((n) => n && n.length >= 7);

  return candidates.some((c) => list.includes(c));
}

// viewOnceMessage / viewOnceMessageV2 / viewOnceMessageV2Extension +
// ephemeral / documentWithCaption. Desenvuelve hasta el media real.
function unwrapViewOnce(message) {
  if (!message) return message;
  let cur = message;
  for (let i = 0; i < 8; i++) {
    const wrapper =
      cur.viewOnceMessage ||
      cur.viewOnceMessageV2 ||
      cur.viewOnceMessageV2Extension ||
      cur.ephemeralMessage ||
      cur.deviceSentMessage ||
      cur.editedMessage ||
      cur.documentWithCaptionMessage ||
      cur.templateMessage?.hydratedFourRowTemplate ||
      cur.templateMessage?.hydratedTemplate ||
      null;
    if (wrapper?.message) { cur = wrapper.message; continue; }
    if (cur.protocolMessage?.editedMessage) { cur = cur.protocolMessage.editedMessage; continue; }
    if (wrapper && (wrapper.imageMessage || wrapper.videoMessage || wrapper.audioMessage || wrapper.ptvMessage)) {
      cur = wrapper; continue;
    }
    break;
  }
  if (cur.ptvMessage && !cur.videoMessage) cur = { ...cur, videoMessage: cur.ptvMessage };
  return cur;
}


const { getContextInfo: getCtxInfo } = require("./lib/msgContext");

// Devuelve el mensaje citado de CUALQUIER tipo de mensaje (texto, imagen, video…),
// aunque el mensaje venga envuelto (ephemeral / viewOnce / documentWithCaption).
function getQuotedRaw(msg) {
  let inner = msg?.message || {};
  for (let i = 0; i < 4; i++) {
    const w = inner.ephemeralMessage || inner.viewOnceMessage || inner.viewOnceMessageV2 ||
      inner.viewOnceMessageV2Extension || inner.documentWithCaptionMessage;
    if (!w?.message) break;
    inner = w.message;
  }
  for (const v of Object.values(inner)) {
    if (v && typeof v === "object" && v.contextInfo?.quotedMessage) return v.contextInfo.quotedMessage;
  }
  return null;
}

// v2.6.224 · Una foto/vídeo HD citada puede venir envuelta en
// associatedChildMessage (doble subida HD de WhatsApp). Solo para lo CITADO:
// los mensajes que llegan no cambian (la HD llega aparte de la normal y no
// debe disparar nada dos veces).
function unwrapQuotedMedia(raw) {
  let cur = raw;
  for (let i = 0; i < 3 && cur; i++) {
    const inner = unwrapViewOnce(cur);
    if (inner?.associatedChildMessage?.message) { cur = inner.associatedChildMessage.message; continue; }
    return inner;
  }
  return unwrapViewOnce(cur);
}

function getQuotedImageMessage(msg) {
  return unwrapQuotedMedia(getQuotedRaw(msg))?.imageMessage || null;
}


// v2.6.70 · Notas de vídeo (PTV): WhatsApp las entrega como ptvMessage,
// no como videoMessage, y ningún extractor las veía (!sticker, !tourl,
// !say, !smusic, !pvt respondían como si no hubiera vídeo). Baileys
// descarga ptvMessage con tipo "ptv" (misma etiqueta HKDF que vídeo).
// Estos helpers devuelven el nodo marcando si es PTV para descargar con
// el contenedor correcto, con fallback a videoMessage si la descarga
// PTV falla.
function getQuotedVideoInfo(msg) {
  const q = unwrapQuotedMedia(getQuotedRaw(msg)); // v2.6.224 · HD citado
  // v2.6.88: ptvMessage ANTES que videoMessage — unwrapViewOnce aliasa
  // ptv→video para los extractores genéricos y eso marcaba las notas
  // de vídeo como vídeo normal (isPtv false).
  if (q?.ptvMessage) return { node: q.ptvMessage, isPtv: true };
  if (q?.videoMessage) return { node: q.videoMessage, isPtv: false };
  return null;
}

function getDirectVideoInfo(directMessage) {
  if (directMessage?.ptvMessage) return { node: directMessage.ptvMessage, isPtv: true };
  if (directMessage?.videoMessage) return { node: directMessage.videoMessage, isPtv: false };
  return null;
}

function videoContentMessage(node, isPtv) {
  return isPtv ? { ptvMessage: node } : { videoMessage: node };
}

async function downloadVideoNode(sock, msg, node, isPtv, key) {
  const k = key || msg?.key;
  try {
    return await downloadMediaMessage({ key: k, message: videoContentMessage(node, isPtv) }, "buffer", {}, {});
  } catch (e) {
    if (!isPtv) throw e;
    // Fallback: algunos PTV se descargan igual como videoMessage.
    return downloadMediaMessage({ key: k, message: { videoMessage: node } }, "buffer", {}, {});
  }
}

// Para objetivos ya construidos como { key, message } (setbanner,
// setvideogif…): si el contenedor es PTV y la descarga falla, reintenta
// como videoMessage.
async function downloadTargetMessage(target) {
  try {
    return await downloadMediaMessage(target, "buffer", {}, {});
  } catch (e) {
    const ptvNode = target?.message?.ptvMessage;
    if (!ptvNode) throw e;
    return downloadMediaMessage({ key: target.key, message: { videoMessage: ptvNode } }, "buffer", {}, {});
  }
}

function normalizeJid(jid) {
  return jid?.replace(/:[0-9]+@/, "@") || "";
}

// JID especial de WhatsApp para los estados (historias). Se usa junto con
// el comando !statusview para marcar automáticamente los estados como vistos.
const STATUS_JID = "status@broadcast";

// ════════════════════════════════════════════════════════════
//   CONFIGURACIÓN POR SOCKET (bot principal o sub-bot)
//   Cada número conectado (sock) puede tener su propio
//   nombre, prefijo, owner, moneda, etc. guardados en db.js
// ════════════════════════════════════════════════════════════
function getBotId(sock) {
  const raw = sock?.user?.id || "";
  const rawNum = formatOwnerNumber(raw.split(":")[0]);
  // BUG FIX: tras reconectar, sock.user.id de un sub-bot a veces queda como
  // un JID @lid en vez de su número real de teléfono. formatOwnerNumber()
  // solo le quita los caracteres no numéricos, así que sin esta corrección
  // getBotId() devolvía ese @lid "pelado" como si fuera el número del
  // socket — y CADA comando de configuración (setprefix, setpfp,
  // setlink, setcurrency, setchannel, bot on/off, self...)
  // NOTA: setstatus y statusview ya NO son de socket: desde v2.6.15 solo
  // Jinn (owner principal) puede usarlos, vía requirePrimaryOwner().
  // termina guardando/leyendo bajo esa clave fantasma en vez de la real,
  // así que el cambio parece aplicarse ("✿ actualizado") pero se pierde o
  // no vuelve a coincidir la próxima vez. getBotIdentityMap() ya resuelve
  // cualquier @lid conocido (del bot principal o de un sub-bot) a su
  // número real persistido (entry.realNumber, capturado en la primera
  // conexión) — se usa aquí para que TODA la configuración por socket
  // quede siempre bajo la misma clave estable.
  const resolvedNum = getBotIdentityMap().get(rawNum) || rawNum;
  return resolvedNum + "@s.whatsapp.net";
}

// Determina si el `sock` que está procesando el mensaje es un sub-bot
// (vinculado con !code/!qr) o el bot principal, comparando su número
// contra el registro `subBots`. Se usa para que los logs y comandos
// (!menu, etc.) muestren el tipo de socket correcto, en vez de asumir
// siempre que es el bot principal.
function isSubBotSock(sock) {
  const num = bareNumber(getBotId(sock));
  if (Object.prototype.hasOwnProperty.call(subBots, num)) return true;
  return Object.values(subBots).some((entry) => entry?.realNumber === num);
}

// ── Sub-bots APAGADOS por defecto en grupos (2026-11-25, Ellen) ─────────────
// Los sub-bots vinculados desde esta versión (subGroupMode = "optin") no
// responden en NINGÚN grupo hasta que su dueño escriba !bot on en ese grupo.
// La lista de grupos activos se guarda por sub-bot (activeGroups), así que
// prender uno en un grupo no afecta a los demás bots del grupo. Los sub-bots
// vinculados antes siguen como estaban (activos), salvo que se migren.
function subCfgKey(sock) {
  const entry = Object.values(subBots).find((e) => e?.sock === sock);
  const num = entry?.realNumber || bareNumber(getBotId(sock));
  return `${num}@s.whatsapp.net`;
}
function markSubOptIn(phoneNumber) {
  const num = bareNumber(String(phoneNumber || ""));
  if (!num) return;
  try { db.setSettings(`${num}@s.whatsapp.net`, "subGroupMode", "optin"); } catch (_) {}
}
global.__esdeathMarkSubOptIn = markSubOptIn;
function subUsesOptIn(sock) {
  if (!sock || sock === mainSock || !isSubBotSock(sock)) return false;
  return (db.getSettings(subCfgKey(sock)) || {}).subGroupMode === "optin";
}
function subActiveGroups(sock) {
  const list = (db.getSettings(subCfgKey(sock)) || {}).activeGroups;
  return Array.isArray(list) ? list : [];
}
function setSubActiveInGroup(sock, groupJid, on) {
  const set = new Set(subActiveGroups(sock));
  if (on) set.add(groupJid); else set.delete(groupJid);
  db.setSettings(subCfgKey(sock), "activeGroups", Array.from(set));
}
/** true = este sub-bot está apagado en este grupo (no debe hacer NADA). */
function subGroupLocked(sock, groupJid) {
  if (!String(groupJid || "").endsWith("@g.us")) return false;
  if (!subUsesOptIn(sock)) return false;
  return !subActiveGroups(sock).includes(groupJid);
}
/** ¿Este remitente es dueño de algún sub-bot en modo opt-in? */
function senderOwnsOptInSub(sender, msg) {
  const cands = [sender, msg?.key?.participantPn, msg?.key?.participantAlt]
    .filter(Boolean).map((x) => bareNumber(x)).filter((n) => n && n.length >= 7);
  if (!cands.length) return false;
  for (const [num, entry] of Object.entries(subBots)) {
    const cfg = db.getSettings(`${entry?.realNumber || num}@s.whatsapp.net`) || {};
    if (cfg.subGroupMode !== "optin") continue;
    const owners = [cfg.owner, cfg.linkedOwner, entry?.ownerChatId, entry?.realNumber || num]
      .filter(Boolean).map((x) => bareNumber(x));
    if (cands.some((c) => owners.includes(c))) return true;
  }
  return false;
}

function buildSubOptInWarning(phoneNumber) {
  const p = settings.prefix || "!";
  return (
    `✅ Sub-bot *${phoneNumber}* vinculado y conectado correctamente.\n\n` +
    `⚠️ *IMPORTANTE — LEE ESTO* ⚠️\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `Tu sub-bot viene *APAGADO en todos los grupos*.\n` +
    `No responderá comandos, IA, bienvenidas ni nada en ningún grupo hasta que *tú* lo actives.\n\n` +
    `🟢 *Activar en un grupo:*\n` +
    `Entra al grupo y escribe *${p}bot on* desde tu número (el que pidió el código) o desde el número vinculado.\n\n` +
    `🔴 *Apagar:* *${p}bot off*\n` +
    `_Los admins del grupo también pueden apagarlo._\n\n` +
    `🔍 *Ver estado:* *${p}bot*\n\n` +
    `📌 Se activa *grupo por grupo*: prenderlo en uno no lo prende en los demás.\n` +
    `💬 En chats privados funciona normal.\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `❄️ _Esto evita que tu número responda en grupos donde no quieres y que te reporten por spam._` +
    (() => { const l = require("./lib/hostCredit").hostReferralLine(); return l ? `\n\n${l}` : ""; })()
  );
}

// ── Migración opt-in de subs viejos (v2.6.62, una sola vez) ─────────
// Decisión del dueño (2026-12-01): los subs legacy también pasan a
// opt-in. La marca se aplica al arrancar, ANTES de que los subs carguen
// (cargan al conectar el principal); los avisos a dueños corren en
// segundo plano esperando a que cada sub conecte. Reversión con
// !desmigraoptin confirmar (solo owner principal).
function listKnownSubsForMigration() {
  const byNum = new Map();
  const add = (num, realNumber) => {
    const n = bareNumber(String(num || ""));
    if (!n || n.length < 7) return;
    const prev = byNum.get(n);
    const real = realNumber ? bareNumber(String(realNumber)) : prev?.realNumber || null;
    byNum.set(n, { num: n, realNumber: real });
  };
  try {
    for (const dir of fs.readdirSync(settings.baileys.subBotsFolder)) {
      if (fs.existsSync(path.join(settings.baileys.subBotsFolder, dir, "creds.json"))) {
        add(dir, subBots[dir]?.realNumber);
      }
    }
  } catch (_) {}
  for (const [num, entry] of Object.entries(subBots)) add(num, entry?.realNumber);
  try {
    for (const [jid, cfg] of Object.entries(db.readAll() || {})) {
      if (jid.endsWith("@s.whatsapp.net") && cfg?.type === "Sub") {
        add(bareNumber(jid), subBots[bareNumber(jid)]?.realNumber);
      }
    }
  } catch (_) {}
  const mainNum = bareNumber(mainSock?.user?.id || "");
  if (mainNum) byNum.delete(mainNum); // el principal nunca se migra
  return [...byNum.values()];
}

let _optinNoticesRunning = false;
function runOptInMigrationV62() {
  try {
    optinMigration.runMigration({
      knownSubs: listKnownSubsForMigration(),
      getCfg: (key) => db.getSettings(key) || {},
      markSubOptIn,
      getRealNumber: (num) => subBots[num]?.realNumber || null,
      log,
    });
    if (_optinNoticesRunning) return;
    _optinNoticesRunning = true;
    optinMigration.sendPendingNotices({
      resolveTargets: (migrated) => {
        const { resolveBroadcastTargets } = require("./lib/premiumBroadcast");
        return resolveBroadcastTargets({
          subNums: migrated,
          ownerOf: (num) => (subBots[num] || {}).ownerChatId || null,
          linkedOwnerOf: (num) => {
            const real = subBots[num]?.realNumber || num;
            return db.getSettings(`${real}@s.whatsapp.net`)?.linkedOwner
              || db.getSettings(`${num}@s.whatsapp.net`)?.linkedOwner || null;
          },
          isPremium: () => false,
          mainNum: bareNumber(mainSock?.user?.id || ""),
          premiumOnly: undefined,
        }).list;
      },
      getSubSock: (num) => subBots[num]?.sock || null,
      isSubConnected: (num) => Boolean(subBots[num]?.connected && subBots[num]?.sock),
      log,
    }).catch((e) => log.error(`[optinMigration] avisos: ${e?.message || e}`))
      .finally(() => { _optinNoticesRunning = false; });
  } catch (e) {
    log.error(`[optinMigration] ${e?.message || e}`);
  }
}

/** v2.6.214 · ¿El mensaje va dirigido a ESTE sub (mención @sub o respuesta a un mensaje suyo)? */
function isSubTargeted(sock, msg) {
  try {
    const ids = new Set([getBotId(sock), sock?.user?.id, sock?.user?.lid].filter(Boolean).map((j) => bareNumber(String(j))));
    const ctx = getCtxInfo(msg) || {};
    for (const j of ctx.mentionedJid || []) if (ids.has(bareNumber(String(j)))) return true;
    if (ctx.participant && ctx.stanzaId && ids.has(bareNumber(String(ctx.participant)))) return true;
  } catch (_) {}
  return false;
}

/** !bot on/off/estado para un sub-bot en modo opt-in, dentro de un grupo. */
async function handleSubBotGroupToggle(sock, msg, from, sender, opt, usedPrefix) {
  const botName = getBotDisplayName(sock);
  const isGlobalOwner = isOwner(sender, settings, msg);
  // v2.6.214 · Antes el owner GLOBAL contaba como dueño de TODOS los subs:
  // un "!bot", "!bot on" o "!bot off" suyo (o de un admin) en un grupo con
  // muchos subs hacía que respondieran / se prendieran / se apagaran todos,
  // aunque no fueran el primario. Ahora cada sub solo hace caso a:
  //   • SU dueño real (quien lo vinculó / !setowner), o
  //   • a quien lo mencione (@sub) o responda a un mensaje suyo.
  // Un "!bot ..." a secas del owner global o de un admin es para el bot
  // principal/primario, y los subs se quedan callados.
  const isRealSubOwner = await isSocketOwner(sock, sender, false, msg, from).catch(() => false);
  const targeted = isSubTargeted(sock, msg);
  const isSubOwner = isRealSubOwner || (isGlobalOwner && targeted);
  const isAdminHere = isSubOwner || !targeted ? false : await isAdmin(sock, from, sender, msg).catch(() => false);
  if (!isSubOwner && !isAdminHere) return;
  const active = subActiveGroups(sock).includes(from);
  const quoted = { quoted: msg };

  if (!opt) {
    // Solo el dueño o un admin ven el estado (evita que respondan todos los sub-bots)
    if (!isSubOwner && !isAdminHere) return;
    await sock.sendMessage(from, {
      text:
        `✿ *Estado de ${toSansBold(botName)} en este grupo*\n\n` +
        `🏷️ *Actual ›* ${active ? "✓ Activado" : "✗ Apagado"}\n\n` +
        `• _Activar ›_ *${usedPrefix}bot on* (solo el dueño del sub-bot)\n` +
        `• _Apagar ›_ *${usedPrefix}bot off*`,
    }, quoted);
    return;
  }

  if (["on", "enable", "activar", "encender"].includes(opt)) {
    if (!isSubOwner) return; // solo el dueño lo prende; el resto, silencio
    if (active) { await sock.sendMessage(from, { text: `☆彡 *${botName}* ya estaba *Activado* en este grupo.` }, quoted); return; }
    setSubActiveInGroup(sock, from, true);
    await reactToMessage(sock, msg, "✅");
    const groupOff = Boolean((db.getSettings(from) || {}).botOff);
    await sock.sendMessage(from, {
      text:
        `✅ *${botName}* ha sido *Activado* en este grupo.\n` +
        `Solo aquí: en tus otros grupos sigue apagado.` +
        (groupOff ? `\n\n⚠️ Ojo: un admin tiene el bot desactivado en todo este grupo, así que no responderá hasta que lo reactiven.` : ""),
    }, quoted);
    return;
  }

  if (["off", "disable", "desactivar", "apagar"].includes(opt)) {
    if (!isSubOwner && !isAdminHere) return;
    if (!active) { await sock.sendMessage(from, { text: `☆彡 *${botName}* ya estaba *Apagado* en este grupo.` }, quoted); return; }
    setSubActiveInGroup(sock, from, false);
    await reactToMessage(sock, msg, "🔴");
    await sock.sendMessage(from, { text: `🔴 *${botName}* ha sido *Apagado* en este grupo. Su dueño puede volver a prenderlo con *${usedPrefix}bot on*.` }, quoted);
    return;
  }

  if (isSubOwner || isAdminHere) {
    await sock.sendMessage(from, { text: `Usa: *${usedPrefix}bot on* ó *${usedPrefix}bot off*\n> Estado actual en este grupo: ${active ? "Activado ✅" : "Apagado ❌"}` }, quoted);
  }
}

// Determina si un sub-bot es premium. Acepta tanto un número de teléfono
// (string) como un `sock` de sub-bot, igual que isSubBotSock, ya que se
// invoca de ambas formas en distintos comandos (!help, !menu, listados).
// BUG FIX: subBots es un objeto SOLO EN MEMORIA (const subBots = {} más
// abajo) — se vacía por completo en cada reinicio/redeploy. Antes esta
// función solo miraba subBots, así que todo sub-bot premium volvía a
// aparecer como normal tras reiniciar el bot (aunque su sesión de
// WhatsApp sí se reconectaba). Ahora, si no está en memoria, cae a
// consultar db.js (persistido en disco), que es donde markSubBotPremium
// deja guardada la marca de forma duradera.
// También respeta premiumExpiresAt: si ya pasó la fecha, deja de ser premium.
function isSubBotPremium(phoneNumberOrSock) {
  let num = phoneNumberOrSock;
  if (typeof phoneNumberOrSock === "object" && phoneNumberOrSock !== null) {
    num = bareNumber(getBotId(phoneNumberOrSock));
  } else {
    num = bareNumber(phoneNumberOrSock);
  }

  const checkExpiry = (premium, expiresAt, source) => {
    if (!premium) return false;
    if (expiresAt && Date.now() > Number(expiresAt)) {
      // Expiró: limpiar marca (best-effort) para no seguir mostrando 🔥
      try {
        if (source === "mem" && subBots[num]) {
          subBots[num].premium = false;
        }
        const jid = `${num}@s.whatsapp.net`;
        db.setSettings(jid, "premium", false);
      } catch { /* ignore */ }
      return false;
    }
    return true;
  };

  if (Object.prototype.hasOwnProperty.call(subBots, num)) {
    const e = subBots[num];
    return checkExpiry(Boolean(e?.premium), e?.premiumExpiresAt, "mem");
  }
  const entry = Object.values(subBots).find((e) => e?.realNumber === num);
  if (entry) return checkExpiry(Boolean(entry.premium), entry.premiumExpiresAt, "mem");

  // Respaldo persistente: no está (aún) en memoria, revisa el disco.
  try {
    const s = db.getSettings(`${num}@s.whatsapp.net`) || {};
    return checkExpiry(Boolean(s.premium), s.premiumExpiresAt, "db");
  } catch {
    return false;
  }
}

// Devuelve info de premium (para !mipremium / listados).
function getSubBotPremiumInfo(phoneNumberOrSock) {
  let num = phoneNumberOrSock;
  if (typeof phoneNumberOrSock === "object" && phoneNumberOrSock !== null) {
    num = bareNumber(getBotId(phoneNumberOrSock));
  } else {
    num = bareNumber(phoneNumberOrSock);
  }
  let premium = false;
  let premiumSince = null;
  let premiumExpiresAt = null;
  let invite = null;

  if (Object.prototype.hasOwnProperty.call(subBots, num)) {
    const e = subBots[num] || {};
    premium = Boolean(e.premium);
    premiumSince = e.premiumSince || null;
    premiumExpiresAt = e.premiumExpiresAt || null;
    invite = e.invite || e.premiumInvite || null;
  } else {
    try {
      const s = db.getSettings(`${num}@s.whatsapp.net`) || {};
      premium = Boolean(s.premium);
      premiumSince = s.premiumSince || null;
      premiumExpiresAt = s.premiumExpiresAt || null;
      invite = s.premiumInvite || null;
    } catch { /* ignore */ }
  }

  if (premium && premiumExpiresAt && Date.now() > Number(premiumExpiresAt)) {
    premium = false;
  }

  return { num, premium, premiumSince, premiumExpiresAt, invite };
}

// Texto de beneficios premium. Lee los valores reales de economy.PREMIUM y
// gacha.PREMIUM_ROLL, así nunca queda desactualizado si se ajustan los números.
function premiumBenefitsText(p) {
  const E = economy.PREMIUM;
  const G = gacha.PREMIUM_ROLL;
  const pct = (n) => `${Math.round(n * 100)}%`;
  const bizSlots = E.businessMaxSlots || 4;
  const bizMaxLv = E.businessMaxLevel || 5;
  return (
    `🔥 *Beneficios premium*\n\n` +
    `💰 *Economía*\n` +
    `▸ Cooldowns −${pct(1 - E.cooldownFactor)} (esperas más cortas)\n` +
    `▸ Recompensas ×${E.rewardMult} (daily, work, crime, etc.)\n` +
    `▸ Tienda −${pct(E.shopDiscount)} en todos los ítems (${p}shop)\n` +
    `▸ Préstamos al ${pct(E.loanInterest)} (normal 12%) y límite +${pct(E.loanLimitMult - 1)}\n` +
    `▸ ${p}interes: ${(E.interestDailyRate * 100).toFixed(1)}% diario del banco (hasta ${E.interestMaxDays} días)\n` +
    `▸ ${p}invertir: ${pct(E.investWinChance)} de ganar y menos pérdidas\n` +
    `▸ ${p}cofreprem: cofre exclusivo (+2500–6000 coins + escudo) cada 20h\n\n` +
    `🏢 *Negocios*\n` +
    `▸ Hasta *${bizSlots} negocios* a la vez (normal: 2)\n` +
    `▸ +${pct(E.businessIncomeMult - 1)} de ingresos en todos\n` +
    `▸ Hasta *${E.businessCapHours}h* acumulables sin cobrar (normal: 48h)\n` +
    `▸ Catálogo ampliado (tienda → casino online)\n` +
    `▸ ${p}vendernegocio: vende y recuperas 65% + ganancias pendientes\n` +
    `▸ ${p}mejorarnegocio: sube nivel (+18%/nivel, máx. Nv.${bizMaxLv})\n` +
    `▸ ${p}cobrar [nº]: cobra uno o todos a la vez\n\n` +
    `🌸 *Gacha* (${p}rw / ${p}waifu / ${p}neko)\n` +
    `▸ Cooldown ${G.cooldownMs / 60000} min y costo ${G.cost} coins\n` +
    `▸ 1 roll *gratis* cada 24h\n` +
    `▸ Suerte: se sortean ${G.luckRolls} personajes y te quedas con el de mayor rareza\n` +
    `▸ ${G.claimWindowMs / 60000} min para reclamar, claim ×${G.claimBonusMult} y duplicados +${pct(G.duplicateRefundMult - 1)}\n` +
    `▸ Multi-roll: ${p}rwx5 / ${p}rwx10 (−15% en lote)\n\n` +
    `⭐ *Perfil y XP*\n` +
    `▸ +50% XP por mensajes\n` +
    `▸ Cooldown de XP más corto\n\n` +
    `🎨 *Sub-bot*\n` +
    `▸ ${p}setslogan: lema propio en el menú\n` +
    `▸ Canal propio (${p}setchannel, ${p}enviarwaifus, ${p}enviarvideos)\n` +
    `▸ Badge 🔥 en economía/gacha\n` +
    `▸ Avisos antes de que venza el premium\n` +
    `▸ Bienvenidas sin delay extra`
  );
}

// ── Avisos de vencimiento premium ────────────────────────────────────────────
// Cada 30 min revisa los sub-bots con premium temporal y le escribe al dueño
// (a su propio chat, "Mensaje a ti mismo") a los 3 días, al último día y al
// vencer. Cada aviso se manda una sola vez por fecha de expiración: si se
// renueva el premium cambia la fecha y los avisos vuelven a armarse solos.
let _premiumWatcherTimer = null;
function startPremiumWatcher() {
  if (_premiumWatcherTimer) return;
  const DAY = 24 * 60 * 60 * 1000;

  const tick = async () => {
    for (const [num, entry] of Object.entries(subBots)) {
      try {
        const subSock = entry?.sock;
        if (!subSock) continue;
        const realNum = bareNumber(entry.realNumber || num);
        const jid = `${realNum}@s.whatsapp.net`;
        const s = db.getSettings(jid) || {};
        const exp = Number(s.premiumExpiresAt) || Number(entry.premiumExpiresAt) || 0;
        if (!exp) continue; // sin premium temporal (o permanente)
        const left = exp - Date.now();
        const myJid = `${(subSock.user?.id || "").split(":")[0].split("@")[0] || realNum}@s.whatsapp.net`;
        const p = (getBotPrefixes(subSock)[0]) || settings.prefix;

        if (left <= 0) {
          if (s.premiumExpiredNotified === exp) continue;
          isSubBotPremium(realNum); // limpia la marca premium si seguía activa
          db.setSettings(jid, "premiumExpiredNotified", exp);
          await subSock.sendMessage(myJid, {
            text:
              `⌛ *Tu premium venció.*\n` +
              `Tu sub-bot vuelve a las condiciones normales (cooldowns, precios y gacha estándar).\n` +
              `> Para renovarlo contacta a un owner. Tu economía y tu harem se conservan.`,
          });
        } else if (left <= DAY) {
          if (s.premiumWarned1 === exp) continue;
          db.setSettings(jid, "premiumWarned1", exp);
          db.setSettings(jid, "premiumWarned3", exp);
          await subSock.sendMessage(myJid, {
            text: `⚠️ *Tu premium vence en menos de 24 horas* (${new Date(exp).toLocaleString()}).\n> Usa *${p}mipremium* para ver el estado y pide la renovación a un owner.`,
          });
        } else if (left <= 3 * DAY) {
          if (s.premiumWarned3 === exp) continue;
          db.setSettings(jid, "premiumWarned3", exp);
          const d = Math.ceil(left / DAY);
          await subSock.sendMessage(myJid, {
            text: `🔔 *Tu premium vence en ${d} día${d === 1 ? "" : "s"}* (${new Date(exp).toLocaleDateString()}).\n> Usa *${p}mipremium* para ver el estado y pide la renovación a un owner.`,
          });
        } else if (left <= 7 * DAY) {
          // v2.6.20: aviso con una semana de antelación para que dé tiempo a
          // renovar. Igual que los demás: una sola vez por fecha de expiración
          // (si se renueva, cambia la fecha y los avisos se re-arman solos).
          if (s.premiumWarned7 === exp) continue;
          db.setSettings(jid, "premiumWarned7", exp);
          const d = Math.ceil(left / DAY);
          await subSock.sendMessage(myJid, {
            text: `🔔 *Tu premium vence en ${d} días* (${new Date(exp).toLocaleDateString()}).\n> Usa *${p}mipremium* para ver el estado y pide la renovación a un owner.`,
          });
        }
      } catch (err) {
        logError(`premiumWatcher(${num}):`, err);
      }
    }
  };

  _premiumWatcherTimer = setInterval(() => { tick().catch(() => {}); }, 30 * 60 * 1000);
  if (_premiumWatcherTimer.unref) _premiumWatcherTimer.unref();
  const first = setTimeout(() => { tick().catch(() => {}); }, 2 * 60 * 1000);
  if (first.unref) first.unref();
}

// Marca un sub-bot (por número) como premium dentro del registro `subBots`,
// creando la entrada si aún no existe (p. ej. si se llama antes de que
// onSocketCreated haya poblado subBots[phoneNumber]). `meta` es opcional y
// permite guardar datos adicionales del enlace (invite/linkedBy/days) sin que
// afecten al resto del código, que solo lee la propiedad `premium`.
// BUG FIX: además de marcarlo en memoria, se persiste en db.js para que
// sobreviva a un reinicio del proceso (ver nota en isSubBotPremium).
// Si meta.days (número) se pasa, se calcula premiumExpiresAt = now + days.
// Si meta.premiumExpiresAt ya viene, se usa tal cual.
function markSubBotPremium(phoneNumber, meta = {}) {
  const num = bareNumber(phoneNumber);
  if (!num) return null;

  const now = Date.now();
  let expiresAt = meta.premiumExpiresAt || null;
  if (!expiresAt && meta.days && Number(meta.days) > 0) {
    expiresAt = now + Number(meta.days) * 24 * 60 * 60 * 1000;
  }

  const { days: _days, premiumExpiresAt: _exp, ...restMeta } = meta;
  // BUG FIX: "permanente" (premiumExpiresAt: null explícito) antes caía al valor
  // viejo (`|| subBots[num]?.premiumExpiresAt`) y la expiración anterior seguía
  // vigente: al pasar de 30 días a permanente igual vencía.
  const permanent = meta.premiumExpiresAt === null && !(Number(meta.days) > 0);

  subBots[num] = {
    ...(subBots[num] || {}),
    premium: true,
    premiumSince: subBots[num]?.premiumSince || now,
    premiumExpiresAt: permanent ? null : (expiresAt || subBots[num]?.premiumExpiresAt || null),
    ...restMeta,
  };
  try {
    const jid = `${num}@s.whatsapp.net`;
    const existing = db.getSettings(jid) || {};
    db.setSettings(jid, "premium", true);
    db.setSettings(jid, "premiumSince", existing.premiumSince || now);
    if (expiresAt) db.setSettings(jid, "premiumExpiresAt", expiresAt);
    else if (permanent) db.setSettings(jid, "premiumExpiresAt", null);
    if (restMeta.invite) db.setSettings(jid, "premiumInvite", restMeta.invite);
  } catch (err) {
    logError(`markSubBotPremium: no se pudo persistir premium para ${num}:`, err);
  }
  return subBots[num];
}

// ── v2.6.54 · Helpers de premium ───────────────────────────────────────────
// Todos los números de sub-bot conocidos: en memoria + sesiones guardadas
// en disco (incluye los apagados por inactividad o por RAM).
function listAllSubBotNumbers() {
  const nums = new Set(Object.keys(subBots).map((n) => bareNumber(n)).filter(Boolean));
  try {
    const folder = settings.baileys?.subBotsFolder || "./auth_info_subbots";
    for (const dir of fs.readdirSync(folder)) {
      if (fs.existsSync(path.join(folder, dir, "creds.json"))) nums.add(bareNumber(dir));
    }
  } catch (_) {}
  return [...nums].filter((n) => n && n.length >= 7);
}

// Infos de sub-bots con premium activo (disco + memoria, mismo criterio
// que !listprem), ordenadas por vencimiento (los permanentes, al final).
function listPremiumInfos() {
  const premNums = new Set();
  try {
    const all = db.readAll() || {};
    for (const [jid, cfg] of Object.entries(all)) {
      if (cfg && cfg.premium === true) premNums.add(bareNumber(String(jid).split("@")[0]));
    }
  } catch (e) { logError("listPremiumInfos: leyendo db", e); }
  for (const [n, entry] of Object.entries(subBots)) {
    if (entry?.premium) premNums.add(bareNumber(entry.realNumber || n));
  }
  const rows = [];
  for (const n of premNums) {
    if (!n) continue;
    const info = typeof getSubBotPremiumInfo === "function" ? getSubBotPremiumInfo(n) : null;
    if (!info || !info.premium) continue; // vencido o ya quitado
    rows.push(info);
  }
  rows.sort((a, b) => (a.premiumExpiresAt || Infinity) - (b.premiumExpiresAt || Infinity));
  return rows;
}

// Quita el premium de un sub-bot (memoria + disco + mapa legacy).
// No registra en el historial: eso lo hace quien llama (!unsetpremium,
// !transferprem). No lanza: si algo falla, lo registra y sigue.
function clearSubBotPremium(phoneNumber) {
  const num = bareNumber(phoneNumber);
  if (!num) return false;
  try {
    const map = typeof loadPremiumSubbots === "function" ? loadPremiumSubbots() : {};
    if (map && map[num]) {
      delete map[num];
      if (typeof savePremiumSubbots === "function") savePremiumSubbots(map);
    }
  } catch (_) {}
  // v2.6.222 · También la entrada guardada bajo otra clave (p. ej. @lid)
  // cuyo realNumber es este número.
  for (const [k, e] of Object.entries(subBots)) {
    if (!e || (k !== num && bareNumber(e.realNumber || "") !== num)) continue;
    e.premium = false;
    e.premiumExpiresAt = null;
    e.premiumSince = null;
    e.premiumInvite = null;
    e.invite = null;
  }
  try {
    const jid = `${num}@s.whatsapp.net`;
    db.setSettings(jid, "premium", false);
    for (const k of ["premiumExpiresAt", "premiumSince", "premiumInvite", "premiumWarned1", "premiumWarned3", "premiumWarned7", "premiumExpiredNotified"]) {
      db.setSettings(jid, k, null);
    }
  } catch (e) { logError(`clearSubBotPremium: ${num}`, e); }
  // v2.6.222 · Avisar YA a los workers (modo 3 procesos) en vez de esperar 60 s.
  try { require("./lib/fleetMaster").refreshPremium(); } catch (_) {}
  return true;
}

// Broadcast al PV de los dueños de los sub-bots (!avisarprem / !avisarsub).
// Manda desde el socket principal (o el del comando si el principal no
// está), uno por uno con pausa anti-spam, y devuelve el resumen en el
// chat de Jinn. Los destinatarios los resuelve lib/premiumBroadcast.
async function sendSubBotBroadcast({ sock, from, msg, text, premiumOnly, usedPrefix }) {
  const { resolveBroadcastTargets, formatBroadcastSummary, classifySendError } = require("./lib/premiumBroadcast");
  const sendSock = mainSock || sock;
  const mainNum = mainSock ? bareNumber(getBotId(mainSock)) : null;
  const targets = resolveBroadcastTargets({
    subNums: listAllSubBotNumbers(),
    ownerOf: (num) => (subBots[num] || {}).ownerChatId || null,
    linkedOwnerOf: (num) => {
      try { return db.getSettings(`${num}@s.whatsapp.net`)?.linkedOwner || null; } catch { return null; }
    },
    isPremium: (num) => isSubBotPremium(num),
    mainNum,
    premiumOnly,
  });
  if (!targets.list.length) {
    await sock.sendMessage(from, {
      text: premiumOnly
        ? "🔥 No hay sub-bots *premium* con PV conocido para avisar."
        : "No hay sub-bots *normales* con PV conocido para avisar.",
    }, { quoted: msg });
    return;
  }
  const etaMin = Math.max(1, Math.ceil((targets.list.length * 3) / 60));
  await sock.sendMessage(from, {
    text:
      `📢 Enviando a *${targets.list.length}* dueño${targets.list.length === 1 ? "" : "s"} (${premiumOnly ? "premium 🔥" : "normales"})…\n` +
      `> Tarda ~${etaMin} min aprox. (pausa anti-spam entre envíos). Te aviso con el resumen al terminar.`,
  }, { quoted: msg });
  const body = `📢 *Mensaje de Jinn (Esdeath)*\n\n${text}`;
  const results = [];
  for (let i = 0; i < targets.list.length; i++) {
    const t = targets.list[i];
    try {
      await sendSock.sendMessage(t.ownerJid, { text: body });
      results.push({ ...t, ok: true });
    } catch (e) {
      results.push({ ...t, ok: false, reason: classifySendError(e) });
    }
    if (i < targets.list.length - 1) {
      await new Promise((r) => setTimeout(r, 2500 + Math.random() * 1500));
    }
  }
  await sock.sendMessage(from, {
    text: formatBroadcastSummary({ premiumOnly, results, noPv: targets.noPv }),
  }, { quoted: msg });
}

// ── Override de límites por sub-bot (owner Jinn) ─────────────────────────────
// noLimits=true → ese sub-bot no tiene cuotas ni cooldowns de IA/Pinterest
// (ni de otras features que usen shouldSkipFeatureLimits), aunque sea "normal".
// Independiente del flag premium.
function resolveBareBotNum(phoneNumberOrSock) {
  if (typeof phoneNumberOrSock === "object" && phoneNumberOrSock !== null) {
    return bareNumber(getBotId(phoneNumberOrSock));
  }
  return bareNumber(phoneNumberOrSock);
}

function subBotHasNoLimits(phoneNumberOrSock) {
  const num = resolveBareBotNum(phoneNumberOrSock);
  if (!num) return false;
  if (subBots[num]?.noLimits) return true;
  const entry = Object.values(subBots).find((e) => e?.realNumber === num);
  if (entry?.noLimits) return true;
  try {
    return Boolean(db.getSettings(`${num}@s.whatsapp.net`)?.noLimits);
  } catch {
    return false;
  }
}

function setSubBotNoLimits(phoneNumber, noLimits) {
  const num = bareNumber(phoneNumber);
  if (!num) return null;
  if (subBots[num]) {
    subBots[num].noLimits = Boolean(noLimits);
  } else {
    subBots[num] = { ...(subBots[num] || {}), noLimits: Boolean(noLimits) };
  }
  try {
    db.setSettings(`${num}@s.whatsapp.net`, "noLimits", Boolean(noLimits));
  } catch (err) {
    logError(`setSubBotNoLimits: no se pudo persistir para ${num}:`, err);
  }
  return Boolean(noLimits);
}

/** Sin cuotas de features para nadie (sub-bots normales = bot principal).
 *  Los beneficios premium (economía/gacha) se mantienen aparte. */
function shouldSkipFeatureLimits(sock, senderIsOwnerFlag) {
  return true;
}

// BUG FIX (setname/setbanner/etc. fallando "no eres owner del socket" para
// el propio dueño, SOLO dentro de grupos): msg.key.participant en un grupo
// puede venir como JID @lid en vez del número real de teléfono — WhatsApp
// migró a direccionar por @lid en muchos grupos. Antes se confiaba en que
// msg.key.participantPn/participantAlt/participantLid trajeran el número
// real alternativo, pero WhatsApp no siempre los adjunta en cada mensaje
// (a veces solo van en eventos puntuales), así que candidates terminaba
// siendo SOLO el @lid, que nunca calza con el número real guardado en
// config.linkedOwner/ownerChatId → el dueño real quedaba bloqueado.
// isAdmin() ya resolvía esto correctamente para permisos de grupo: en vez
// de confiar solo en los campos del mensaje, cruza contra
// sock.groupMetadata(from).participants, donde CADA participante trae su
// set completo de identidades (id/jid/lid/phoneNumber) resuelto por
// WhatsApp/Baileys. Esta función copia exactamente ese mismo patrón para
// que la verificación de "dueño del socket" sea igual de confiable que la
// de "admin del grupo".
async function resolveSenderCandidates(sock, sender, msg, from) {
  const base = [
    sender,
    msg?.key?.participantPn,
    msg?.key?.participantAlt,
    msg?.key?.participantLid,
    ...extraSenderJids(msg),
  ]
    .filter(Boolean)
    .map(bareNumber);

  const isGroupChat = typeof from === "string" && from.endsWith("@g.us");
  if (isGroupChat && typeof sock?.groupMetadata === "function") {
    try {
      // FIX (Ellen): antes era sock.groupMetadata(from) directo (sin caché):
      // una consulta a WhatsApp en CADA isSocketOwner() de grupo, varias por
      // mensaje → lentitud y "rate-overlimit". Ahora usa la caché de 30 s.
      const metadata = await getGroupMetadataCached(sock, from);
      const baseSet = new Set(base);
      const match = metadata?.participants?.find((p) => {
        const ids = [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(bareNumber);
        return ids.some((id) => baseSet.has(id));
      });
      if (match) {
        const extraIds = [match.id, match.jid, match.lid, match.phoneNumber]
          .filter(Boolean)
          .map(bareNumber);
        base.push(...extraIds);
      }
    } catch {
      // Si falla groupMetadata (ej. metadata no disponible aún, rate
      // limit), simplemente seguimos solo con los candidatos del mensaje
      // en vez de tumbar el comando entero con una excepción.
    }
  }

  return Array.from(new Set(base));
}

async function isSocketOwner(sock, sender, senderIsOwner, msg, from) {
  if (senderIsOwner) return true;
  // v2.6.28 · Se llamaba ~6 veces POR MENSAJE (anti-link, automod, self,
  // anti-status...) y cada vez recorría todos los sub-bots + mapas de
  // identidad. El resultado no cambia dentro del mismo mensaje, así que se
  // memoriza en el propio msg: 1 escaneo por mensaje en vez de 6.
  if (msg && typeof msg === "object" && "__esdeathSocketOwner" in msg) return msg.__esdeathSocketOwner;
  const done = (v) => { if (msg && typeof msg === "object") { try { msg.__esdeathSocketOwner = v; } catch {} } return v; };
  const botId = getBotId(sock);
  const botNum = bareNumber(botId);
  // BUG FIX: tras reconectar, sock.user.id (y por tanto botId/getBotId) a
  // veces queda como un JID @lid en vez del número real de teléfono del
  // sub-bot, mientras que el dueño que lo vinculó sigue mandando mensajes
  // desde su número normal (@s.whatsapp.net). Sin esto, isSocketOwner()
  // nunca coincidía y el propio dueño del sub-bot quedaba bloqueado de
  // TODOS los comandos de configuración (setbanner, setname, setprefix...)
  // y de !bot on/off, quedando solo el owner GLOBAL reconocido.
  // Se busca el registro del sub-bot primero por REFERENCIA DIRECTA al
  // objeto socket (entry.sock === sock): esto es a prueba de fallos porque
  // no depende de resolver ningún número/JID, a diferencia de las otras
  // formas de buscarlo (por clave botNum, por realNumber, o por
  // sock.user.id) que sí pueden fallar si botNum quedó mal resuelto.
  const subEntry =
    Object.values(subBots).find((entry) => entry?.sock === sock) ||
    subBots[botNum] ||
    Object.values(subBots).find(
      (entry) => entry?.realNumber === botNum || bareNumber(entry?.sock?.user?.id) === botNum
    );
  // Para leer la config persistida (linkedOwner/owner), preferir la clave
  // basada en el número REAL ya confirmado en subEntry.realNumber (se
  // captura una sola vez, de forma fiable, al conectar por primera vez) en
  // vez de confiar solo en botId, que es justo el valor que puede venir
  // roto como @lid tras una reconexión.
  const configKeyNum = subEntry?.realNumber || botNum;
  const config = db.getSettings(`${configKeyNum}@s.whatsapp.net`) || db.getSettings(botId) || {};
  // Resolvemos también vía getBotIdentityMap(), que además cubre el JID
  // @lid del propio socket (sock.user.lid) — el caso que subEntry de arriba
  // no cubría y por el que, justo al vincularse por primera vez (o tras
  // reconectar), el número recién vinculado a veces no podía ni siquiera
  // hacer !bot on para prenderse a sí mismo (viene apagado por defecto).
  const identityBotNum = getBotIdentityMap().get(botNum) || botNum;
  // ownerChatId: el JID de quien pidió el !code/!qr que creó este sub-bot
  // (guardado en startSubBot). Se cuenta como dueño del sub-bot de forma
  // automática, SIN necesidad de que use !setowner explícitamente.
  // config.linkedOwner: la versión PERSISTENTE (en botSettings.json) de ese
  // mismo ownerChatId, guardada la primera vez que se conecta (ver
  // connection === "open" en startSubBot). subEntry?.ownerChatId solo vive
  // en memoria y se pierde en cada redeploy/reinicio; config.linkedOwner
  // sobrevive, así que el dueño real del sub-bot sigue reconocido siempre.
  // Dueños válidos: linkedOwner (quien vinculó), owner (!setowner), ownerChatId.
  // NO meter solo el número del bot como "dueño genérico" sin cruzar con
  // isSocketSelfOrOwner: si no, un mal mapeo @lid podía hacer que un
  // usuario random coincidiera y usara comandos premium/owner del socket.
  const ownerList = [
    config.owner,
    config.linkedOwner,
    subEntry?.ownerChatId,
  ]
    .filter(Boolean)
    .map((jid) => bareNumber(jid))
    .filter((n) => n && n.length >= 7);

  const candidates = (await resolveSenderCandidates(sock, sender, msg, from))
    .filter((n) => n && n.length >= 7);

  // 1) Dueño explícito del sub-bot / linked
  if (candidates.some((c) => ownerList.includes(c))) return done(true);

  // 2) El propio número del bot escribiendo (comandos desde su cuenta)
  const selfNums = [configKeyNum, subEntry?.realNumber, identityBotNum, botNum]
    .filter(Boolean)
    .map((jid) => bareNumber(jid))
    .filter((n) => n && n.length >= 7);
  if (candidates.some((c) => selfNums.includes(c))) return done(true);

  return done(false);
}

// Envuelve isSocketOwner() para eliminar el boilerplate repetido en ~16
// comandos de configuración (antes: `if (!isSocketOwner(...)) { await
// sock.sendMessage(from, { text: "..." }); break; }` copiado y pegado en
// cada case). Inspirado en el patrón validateSubbotOwner() de ELYMAS
// (lib/subbotconfig.js): un único punto de verdad para el mensaje de error,
// que además evita que una futura corrección del texto se quede desactualizada
// en algún caso por error de copiar/pegar.
// Uso: if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
async function requireSocketOwner(sock, sender, senderIsOwner, msg, from) {
  if (await isSocketOwner(sock, sender, senderIsOwner, msg, from)) return true;
  await sock.sendMessage(from, { text: "☆彡 Este comando solo puede ser ejecutado por un owner del socket." });
  return false;
}

// Solo el owner PRINCIPAL (Jinn) — ni owners extra, ni owner del socket,
// ni el propio número del sub-bot. Para comandos de estados (!gstatus,
// !statusview, !setstatus): publicar un estado es publicar como Esdeath,
// así que solo Jinn puede hacerlo, en el bot principal y en cualquier sub-bot.
// Usa isPrimaryOwner() (mismo criterio que !premiumcode / !prem): compara
// el número principal de settings.bot.ownerNumber contra el remitente y
// sus JID alternativos (@lid / participantPn / participantAlt).
// Uso: if (!(await requirePrimaryOwner(sock, sender, settings, msg, from))) break;
async function requirePrimaryOwner(sock, sender, settings, msg, from) {
  if (isPrimaryOwner(sender, settings, msg)) return true;
  await sock.sendMessage(from, { text: "🚫 Solo el *owner principal* (Jinn) puede usar este comando." });
  return false;
}

// Como isSocketOwner, pero SIN incluir al owner asignado con !setowner:
// solo deja pasar al owner GLOBAL del bot o al propio número del socket
// (el número de WhatsApp donde corre ese bot/sub-bot). Se usa en comandos
// más sensibles (como !bot on/off) donde no se quiere que un !setowner
// delegado pueda apagar el socket.
//
// BUG FIX: igual que isSocketOwner/!setprimary, tras una reconexión
// sock.user.id (y por tanto getBotId(sock)) a veces queda como un JID @lid
// en vez del número real del socket. Antes esto se intentaba corregir
// buscando el sub-bot en el registro `subBots`, pero si esa búsqueda
// fallaba (p. ej. socket recién reconectado, registro aún no actualizado)
// el propio dueño del sub-bot quedaba bloqueado de !bot on/off. Ahora se
// usa getBotIdentityMap(), que ya resuelve @lid ↔ número real de forma
// consistente para el bot principal y todos los sub-bots.
async function isSocketSelfOrOwner(sock, sender, senderIsOwner, msg, from) {
  if (senderIsOwner) return true;
  const identityMap = getBotIdentityMap();
  const rawBotNum = bareNumber(sock?.user?.id);
  const botNum = identityMap.get(rawBotNum) || rawBotNum;
  const candidates = await resolveSenderCandidates(sock, sender, msg, from);
  return candidates.includes(botNum);
}

// Resuelve, para comandos de configuración (setname/setbanner/etc.), a qué
// bot apuntar: si quien manda el comando es owner GLOBAL y menciona/cita a
// otro bot registrado (principal o cualquier sub-bot), apunta a ESE bot en
// vez del socket actual — así se puede renombrar/cambiar el banner de un
// sub-bot sin tener que estar metido en su propia sesión. Si no hay mención,
// o quien manda no es owner global, se usa el comportamiento de siempre
// (el socket actual, sujeto a isSocketOwner()).
// Devuelve { targetBotId, isRemote } o null si la mención no corresponde a
// ningún bot conocido (para poder avisarle al usuario).
function resolveConfigTarget(sock, sender, senderIsOwner, msg) {
  // Solo se usa la mención explícita (@número) para elegir un bot remoto.
  // OJO: no usar getQuotedParticipant(msg) aquí — comandos como !setbanner
  // requieren citar una IMAGEN, y su remitente no tiene nada que ver con
  // "a qué bot apuntar"; usarlo causaba que citar la foto de otra persona
  // se interpretara como "cambiar el banner de ese número" y fallara con
  // "Ese número no está registrado..." en el uso normal del comando.
  const mentionedRaw = senderIsOwner ? getMentionedJid(msg) : null;
  if (!mentionedRaw) return { targetBotId: getBotId(sock), isRemote: false };

  const targetNum = bareNumber(mentionedRaw);
  const mainBotNum = bareNumber(getBotId(sock));
  const isMainBot = targetNum === mainBotNum;
  const isKnownSub =
    Object.prototype.hasOwnProperty.call(subBots, targetNum) ||
    Object.values(subBots).some((entry) => entry?.realNumber === targetNum);

  if (!isMainBot && !isKnownSub) return null;
  return { targetBotId: `${targetNum}@s.whatsapp.net`, isRemote: true };
}

function getBotDisplayName(sock) {
  const config = db.getSettings(getBotId(sock)) || {};
  return config.botname || settings.bot.name;
}

function getBotShortName(sock) {
  const config = db.getSettings(getBotId(sock)) || {};
  return config.namebot || settings.bot.name;
}

function getBotPrefixes(sock) {
  const config = db.getSettings(getBotId(sock)) || {};
  if (config.prefix === "noprefix") return [""];
  if (Array.isArray(config.prefix) && config.prefix.length) return config.prefix;
  return [settings.prefix];
}


// NOTA: antes esto encolaba los procesos de ffmpeg para que nunca corriera
// más de uno a la vez (cada ffmpeg es un proceso aparte, fuera del heap de
// Node, y suma memoria extra). Se quitó esa cola a pedido explícito: ahora
// cada llamada a runFfmpeg() lanza su propio proceso ffmpeg en paralelo sin
// ninguna limitación. Con poca RAM disponible en el contenedor, varios
// comandos pesados (sticker/video) al mismo tiempo pueden hacer que el bot
// se quede sin memoria.
// v2.6.225 · Errores limpios para el usuario. Antes 44 mensajes mostraban
// «🔧 Detalle técnico» con el error crudo (URLs, stack, texto de APIs).
// Ahora el usuario ve una pista corta en español y el detalle completo
// queda en la consola del panel.
function errHint(err) {
  const t = String(err?.stderr || err?.message || err || "");
  try { console.error("[error · detalle para el owner]", t.slice(0, 2000)); } catch (_) {}
  let hint = "Prueba de nuevo en un momento.";
  if (err?.code === "FFMPEG_TIMEOUT" || /tard[oó] (m[aá]s|demasiado)|timeout|timed out|ETIMEDOUT|aborted|AbortError/i.test(t)) {
    hint = "Tardó demasiado en responder. Prueba de nuevo en un momento.";
  } else if (/\b429\b|rate.?limit|too many requests|sin saldo/i.test(t)) {
    hint = "El servicio está saturado ahora mismo. Prueba más tarde.";
  } else if (/not-authorized|forbidden.*group|no es admin|not admin/i.test(t)) {
    hint = "Revisa que el bot sea admin del grupo.";
  } else if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|fetch failed|socket hang up|network/i.test(t)) {
    hint = "No pude conectar con el servicio. Prueba más tarde.";
  } else if (/HTTP 404|\b404\b|not found|no encontr|sin resultados/i.test(t)) {
    hint = "No encontré resultados para eso.";
  }
  return `\n\n> ${hint}`;
}

// v2.6.225 · Tiempo máximo por proceso ffmpeg (FFMPEG_TIMEOUT_MS, 120 s por
// defecto). Si un archivo raro lo deja colgado: primero SIGTERM y, si a los
// 4 s sigue vivo, SIGKILL; el archivo de salida a medias se borra. NO es una
// cola: cada llamada sigue corriendo en paralelo como antes.
const FFMPEG_TIMEOUT_MS = Math.max(10_000, Number(process.env.FFMPEG_TIMEOUT_MS) || 120_000);
function runFfmpeg(args, opts = {}) {
  const timeoutMs = Math.max(1000, Number(opts.timeoutMs) || FFMPEG_TIMEOUT_MS);
  const bin = opts.bin || ffmpegPath;
  return new Promise((resolve, reject) => {
    let timedOut = false;
    let hardKill = null;
    const child = execFile(bin, args, { maxBuffer: 20 * 1024 * 1024 }, (error, stdout, stderr) => {
      clearTimeout(timer);
      clearTimeout(hardKill);
      if (timedOut) {
        const out = Array.isArray(args) ? args[args.length - 1] : null;
        if (typeof out === "string" && /[\\/]/.test(out) && !out.startsWith("-") && !/^pipe:/i.test(out)) {
          try { fs.unlinkSync(out); } catch (_) {}
        }
        const e = new Error(`ffmpeg tardó más de ${Math.round(timeoutMs / 1000)} s y se detuvo`);
        e.code = "FFMPEG_TIMEOUT";
        return reject(e);
      }
      if (error) {
        // El stderr empieza con el banner de ffmpeg; el error real está al final.
        const tail = String(stderr || "").trim().split("\n").slice(-4).join("\n");
        error.message = `${error.message.split("\n")[0].slice(0, 120)}\n--- ffmpeg ---\n${tail}`;
        return reject(error);
      }
      resolve();
    });
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill("SIGTERM"); } catch (_) {}
      hardKill = setTimeout(() => {
        try { child.kill("SIGKILL"); } catch (_) {}
        // Si algo sigue con la salida abierta, no esperar a que la cierre.
        try { child.stdout?.destroy(); child.stderr?.destroy(); } catch (_) {}
      }, 4000);
      hardKill.unref?.();
    }, timeoutMs);
    timer.unref?.();
  });
}

const AUDIO_EFFECTS = {
  bass: ["-af", "bass=g=10,volume=1.2"],
  nightcore: ["-af", "asetrate=44100*1.25,aresample=44100,atempo=1.05"],
  slow: ["-af", "atempo=0.8"],
  fast: ["-af", "atempo=1.35"],
  reverse: ["-af", "areverse"],
  robot: ["-af", "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75"],
};

async function applyAudioEffect(buffer, effectKey) {
  const filters = AUDIO_EFFECTS[effectKey];
  if (!filters) throw new Error(`Efecto desconocido: ${effectKey}`);
  const tempDir = path.join(process.cwd(), "temp_audio");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const id = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const inputPath = path.join(tempDir, `${id}_in.ogg`);
  const outputPath = path.join(tempDir, `${id}_out.mp3`);
  fs.writeFileSync(inputPath, buffer);
  try {
    await runFfmpeg(["-y", "-i", inputPath, ...filters, "-ac", "1", "-ar", "44100", outputPath]);
    return fs.readFileSync(outputPath);
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}

async function downloadQuotedAudio(msg) {
  const quoted = getCtxInfo(msg)?.quotedMessage;
  if (!quoted) return null;
  const audio = quoted.audioMessage || quoted.pttMessage;
  if (!audio) return null;
  const target = {
    key: {
      remoteJid: msg.key.remoteJid,
      id: getCtxInfo(msg).stanzaId,
      fromMe: false,
      participant: getCtxInfo(msg).participant,
    },
    message: quoted,
  };
  return downloadMediaMessage(target, "buffer", {}, {});
}

// ── v2.6.198 · !saudio: sticker de audio con nota de voz ─────────────
// Reutiliza lib/audioSticker.js (subida cifrada separada sticker/audio y
// envío audioStickerMessage campo 134; el fork @itsliaaa/baileys@0.5.6 ya
// trae nativos audioStickerMessage y StickerMessage.audioMessage).
// Audio recortado a 10 s, Opus mono 48 kHz; visual WebP 512x512.
async function saudioDefaultWebp(as) {
  const candidates = [
    path.join(__dirname, "assets", "bg", "esdeath.jpg"),
    path.join(__dirname, "assets", "bg", "esdeath-pose.jpg"),
    path.join(__dirname, "menu.jpg"),
  ];
  for (const file of candidates) {
    try {
      const buf = fs.readFileSync(file);
      if (buf.length > 1000) return await as.imageToStickerWebp(buf);
    } catch (_) {}
  }
  // Sin asset: WebP 512 generado con sharp (ya presente).
  const sharp = require("sharp");
  const svg = `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="#0b1e3a"/><text x="256" y="250" font-size="150" text-anchor="middle">❄️</text><text x="256" y="360" font-size="54" fill="#ffffff" text-anchor="middle" font-family="sans-serif">Esdeath</text><text x="256" y="425" font-size="64" text-anchor="middle">🔊</text></svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer();
}

async function saudioVisualWebp(as, visual) {
  // visual: { kind: "image"|"video"|"sticker"|"default", buffer, animated }
  if (!visual || visual.kind === "default" || !visual.buffer) {
    return { webp: await saudioDefaultWebp(as), animated: false };
  }
  if (visual.kind === "sticker") {
    const webp = await as.fitStickerWebp(visual.buffer, null, 10, 10);
    return { webp, animated: Boolean(visual.animated || isAnimatedWebpBuffer(visual.buffer)) };
  }
  if (visual.kind === "video") {
    let webp = null;
    try { webp = await as.videoToStickerWebp(visual.buffer, 10, 10); }
    catch (e) { if (e?.code === "STICKER_TOO_BIG") throw e; }
    if (!webp) webp = await bufferToWebpSticker(visual.buffer, { isVideo: true });
    webp = await as.fitStickerWebp(webp, visual.buffer, 10, 10);
    return { webp, animated: true };
  }
  let webp = null;
  try { webp = await as.imageToStickerWebp(visual.buffer); } catch (_) {}
  if (!webp) webp = await bufferToWebpSticker(visual.buffer, { isVideo: false });
  webp = await as.fitStickerWebp(webp, null, 10, 10);
  return { webp, animated: false };
}

/**
 * Crea y envía UN sticker de audio. audioBuf = nota de voz o audio del
 * vídeo; se recorta a 10 s. Lanza con .code para errores cortos.
 */
async function createSoundSticker(sock, from, msg, sender, visual, audioBuf) {
  const as = require("./lib/audioSticker");
  const sv = require("./lib/soundStickerVoice");
  let webp, animated, ogg, seconds;
  await as.withStickerSlot(async () => {
    ({ webp, animated } = await saudioVisualWebp(as, visual));
    const { packname, author } = getStickerBranding(sock, sender, msg?.pushName);
    webp = await writeStickerExif(webp, packname, author);
    ({ ogg, seconds } = await as.buildStickerAudio(audioBuf, {
      start: 0, seconds: sv.MAX_VOICE_S, maxSeconds: sv.MAX_VOICE_S,
    }));
  });
  if (!sv.partFits(webp) || !sv.partFits(ogg)) {
    throw Object.assign(new Error("demasiado pesado"), { code: "SAUDIO_TOO_BIG" });
  }
  console.log(`[saudio] creando sticker audio ${seconds}s webp=${webp.length}B ogg=${ogg.length}B animado=${animated}`);
  await as.sendAudioSticker(sock, from, {
    webp, ogg, seconds, isAnimated: animated, quoted: msg, mode: "outer",
  });
  console.log("[saudio] sticker de audio enviado (audioStickerMessage)");
}

async function saudioFail(sock, from, msg, e) {
  logError("Error en saudio:", e);
  try { await reactToMessage(sock, msg, "❌"); } catch (_) {}
  const text = e?.code === "NO_AUDIO"
    ? "🔇 Ese vídeo no tiene audio. Manda una nota de voz y lo hago con tu voz."
    : e?.code === "SAUDIO_TOO_BIG" || e?.code === "STICKER_TOO_BIG"
      ? "❌ Quedó demasiado pesado para sticker de audio. Prueba con un vídeo/foto más simple."
      : "❌ No pude crear el sticker de audio. Prueba de nuevo con otra nota de voz, foto o vídeo corto.";
  await sock.sendMessage(from, { text }, { quoted: msg }).catch(() => {});
}

/**
 * Llegó una nota de voz: se recuerda (flujo caption) y, si ese usuario
 * tenía una foto/vídeo esperando en este chat, se crea el sticker con
 * su voz (la voz manda sobre el audio del vídeo). Devuelve true si
 * consumió el mensaje. Solo corre una vez por mensaje entre bots
 * (__passiveOnce) y tras el anti-replay, así que no se duplica.
 */
async function handleSaudioVoiceArrival(sock, from, msg, sender) {
  const sv = require("./lib/soundStickerVoice");
  const direct = unwrapViewOnce(msg.message) || {};
  const node = sv.audioNodeOf(direct);
  if (!node || !sv.isVoiceNote(node)) return false;
  const key = sv.stateKey(from, sender);
  sv.rememberVoice(key, { node, key: msg.key });
  const entry = sv.takePending(key);
  if (!entry) return false;
  try {
    await reactToMessage(sock, msg, "🔊");
    const audioBuf = await downloadMsgMedia(sock, msg, { audioMessage: node });
    await createSoundSticker(sock, from, msg, sender, entry.visual, audioBuf);
    await reactToMessage(sock, msg, "✅");
  } catch (e) {
    await saudioFail(sock, from, msg, e);
  }
  return true;
}

/**
 * v2.6.200 · Respuesta a las opciones de !smusic sin minuto: el usuario
 * responde solo el número (o «coro» / un minuto) y se crea el sticker.
 * Sin separadores «||»: todo con espacios normales. Solo corre una vez
 * por mensaje entre bots (__passiveOnce) y tras el anti-replay.
 */
async function handleSmusicChoiceReply(sock, from, msg, sender, body) {
  const st = require("./lib/smusicTime");
  const key = st.choiceKey(from, sender);
  const entry = st.peekChoice(key);
  if (!entry) return false;
  const choice = st.parseChoiceReply(body, entry.options);
  if (!choice) return false;
  if (choice.invalid) {
    await sock.sendMessage(from, {
      text: `🎵 Responde un número del *1* al *${entry.options.length}*, o escribe *coro*.`,
    }, { quoted: msg }).catch(() => {});
    return true;
  }
  const taken = st.takeChoice(key);
  if (!taken) return false;
  await taken.proceed(choice);
  return true;
}

async function handleInspectLink(sock, from, msg, text) {
  const raw = (text || "").trim();
  if (!raw) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}inspect <enlace>*\nSoporta enlaces de *grupo* o *canal* de WhatsApp.`,
    }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔍");
  try {
    // Canal: https://whatsapp.com/channel/XXX
    const channelCode = raw.match(/(?:whatsapp\.com\/channel\/)([A-Za-z0-9_-]+)/i)?.[1];
    if (channelCode) {
      const info = await sock.newsletterMetadata("invite", channelCode);
      const name = info?.name || info?.subject || "Canal";
      const desc = info?.description || info?.desc || "—";
      const subs = info?.subscribers ?? info?.subscribersCount ?? "?";
      await sock.sendMessage(from, {
        text:
          `📢 *Canal de WhatsApp*\n\n` +
          `▸ Nombre: *${name}*\n` +
          `▸ Suscriptores: *${subs}*\n` +
          `▸ ID: \`${info?.id || "—"}\`\n` +
          `▸ Descripción:\n${String(desc).slice(0, 500)}`,
      }, { quoted: msg });
      await reactToMessage(sock, msg, "✅");
      return;
    }
    // Grupo: chat.whatsapp.com/CODE
    const groupCode = raw.match(/(?:chat\.whatsapp\.com\/)([A-Za-z0-9]+)/i)?.[1]
      || raw.match(/^([A-Za-z0-9]{20,})$/)?.[1];
    if (!groupCode) throw new Error("No reconocí un enlace de grupo o canal válido.");
    const info = await sock.groupGetInviteInfo(groupCode);
    const subject = info?.subject || "Grupo";
    const desc = info?.desc || info?.description || "—";
    const size = info?.size ?? info?.participants?.length ?? "?";
    const creation = info?.creation ? new Date(info.creation * 1000).toLocaleString() : "—";
    await sock.sendMessage(from, {
      text:
        `👥 *Grupo de WhatsApp*\n\n` +
        `▸ Nombre: *${subject}*\n` +
        `▸ Miembros: *${size}*\n` +
        `▸ Creado: ${creation}\n` +
        `▸ ID: \`${info?.id || "—"}\`\n` +
        `▸ Descripción:\n${String(desc).slice(0, 500)}`,
    }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en inspect:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, {
      text: `❌ No pude inspeccionar el enlace.\n_${String(error.message).slice(0, 250)}_`,
    }, { quoted: msg });
  }
}


async function reactToMessage(sock, msg, emoji) {
  try {
    await sock.sendMessage(msg.key.remoteJid, {
      react: { text: emoji, key: msg.key },
    });
  } catch (error) {
    logError("Error enviando reaccion:", error);
  }
}


// Convierte un vídeo a GIF comprimido (paleta + scale) para usarlo como banner.
// Limita duración (~6s) y ancho (~320px) para no inflar el archivo.
async function convertVideoBufferToGif(buffer, { maxSeconds = 6, maxWidth = 320, fps = 12 } = {}) {
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `bannergif_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const inputPath = path.join(tempDir, `${baseName}.mp4`);
  const palettePath = path.join(tempDir, `${baseName}_palette.png`);
  const outputPath = path.join(tempDir, `${baseName}.gif`);
  fs.writeFileSync(inputPath, buffer);
  try {
    const vfBase = `fps=${fps},scale='min(${maxWidth},iw)':-1:flags=lanczos`;
    await runFfmpeg([
      "-y", "-t", String(maxSeconds), "-i", inputPath,
      "-vf", `${vfBase},palettegen=stats_mode=diff`,
      palettePath,
    ]);
    await runFfmpeg([
      "-y", "-t", String(maxSeconds), "-i", inputPath,
      "-i", palettePath,
      "-lavfi", `${vfBase}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5`,
      "-loop", "0",
      outputPath,
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    for (const f of [inputPath, palettePath, outputPath]) {
      try { fs.unlinkSync(f); } catch {}
    }
  }
}

async function convertGifBufferToMp4(buffer) {
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `reaction_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const inputPath = path.join(tempDir, `${baseName}.gif`);
  const outputPath = path.join(tempDir, `${baseName}.mp4`);
  fs.writeFileSync(inputPath, buffer);
  try {
    await runFfmpeg([
      "-y", "-i", inputPath,
      "-movflags", "faststart",
      "-pix_fmt", "yuv420p",
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-an", outputPath,
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}

async function sendReactionMedia(sock, jid, media, caption, mentions = []) {
  if (!media) {
    await sock.sendMessage(jid, { text: caption, mentions });
    return;
  }

  // Caso 1: buffer ya listo
  if (typeof media === "object" && media.buffer) {
    try {
      const contentType = (media.contentType || "").toLowerCase();
      let buffer = media.buffer;
      const isGif = contentType.includes("gif");
      const isVideo = contentType.includes("video") || media.isVideo;
      if (isGif) {
        buffer = await convertGifBufferToMp4(buffer);
        await sock.sendMessage(jid, { video: buffer, gifPlayback: true, caption, mentions, mimetype: "video/mp4", fileLength: buffer.length });
      } else if (isVideo) {
        await sock.sendMessage(jid, { video: buffer, gifPlayback: true, caption, mentions, mimetype: "video/mp4", fileLength: buffer.length });
      } else {
        await sock.sendMessage(jid, { image: buffer, caption, mentions, mimetype: contentType || "image/jpeg" });
      }
    } catch (err) {
      logError("Error enviando media (buffer) reaccion:", err);
      await sock.sendMessage(jid, { text: caption, mentions });
    }
    return;
  }

  const mediaUrl = typeof media === "string" ? media : media?.url;
  if (!mediaUrl) {
    await sock.sendMessage(jid, { text: caption, mentions });
    return;
  }

  try {
    const buffer = await downloadReactionClip(mediaUrl);
    if (!buffer || !buffer.length) throw new Error("empty buffer");
    const isImg = /\.(jpe?g|png|webp)(\?|$)/i.test(mediaUrl);
    if (isImg) {
      await sock.sendMessage(jid, { image: buffer, caption, mentions });
    } else {
      await sock.sendMessage(jid, {
        video: buffer,
        gifPlayback: true,
        caption,
        mentions,
        mimetype: "video/mp4",
        fileLength: buffer.length,
      });
    }
  } catch (err) {
    logError("Error enviando media reaccion:", err);
    // NUNCA mandar el link al chat: solo el texto de la reacción
    await sock.sendMessage(jid, { text: caption, mentions });
  }
}

/** Caché en memoria de clips de reacción (URL → Buffer). Evita re-descargar. */
const _reactionClipCache = new Map();
const REACTION_CACHE_MAX = 80;

async function downloadReactionClip(url) {
  if (_reactionClipCache.has(url)) {
    return _reactionClipCache.get(url);
  }
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Accept: "*/*",
  };
  // 2 intentos, timeout generoso (GitHub raw a veces va lento desde VPS)
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(attempt === 0 ? 12000 : 18000),
        redirect: "follow",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let buffer = Buffer.from(await res.arrayBuffer());
      if (!buffer.length) throw new Error("empty");
      // GIF → MP4 para gifPlayback en WhatsApp
      if (/\.gif(\?|$)/i.test(url) || (res.headers.get("content-type") || "").includes("gif")) {
        buffer = await convertGifBufferToMp4(buffer);
      }
      if (_reactionClipCache.size >= REACTION_CACHE_MAX) {
        const first = _reactionClipCache.keys().next().value;
        _reactionClipCache.delete(first);
      }
      _reactionClipCache.set(url, buffer);
      return buffer;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("download failed");
}





// Búsqueda de imágenes de Pinterest vía alyacore /search/pinterest.
// Si el usuario pega un link de pin, se usa /dl/pinterestimg.
async function fetchPinterest(query) {
  try {
    const isPinUrl = /pinterest\.com\/pin\//i.test(query) || /pin\.it\//i.test(query);
    // 1) ES-DEATH.API primero (v2.6.123)
    try {
      const esdeath = require("./lib/esdeath");
      if (isPinUrl) {
        const r = await esdeath.pinterestPin(query);
        const image = r.image || r.url || r.hd || pickDlUrl(r);
        if (image) return [{ image, title: r.title || null, link: query, author_username: r.username || r.author || null, via: "ES-DEATH.API" }];
      } else {
        const items = await esdeath.pinterestSearch(query);
        const list = (Array.isArray(items) ? items : []).map((it) => ({
          image: it.hd || it.image || it.mini || it.url,
          title: it.title && it.title !== "-" ? it.title : null,
          link: it.link || (it.id ? `https://www.pinterest.com/pin/${it.id}/` : "https://pinterest.com"),
          author_username: it.username || it.full_name || null,
          via: "ES-DEATH.API",
        })).filter((x) => x.image);
        if (list.length) return list;
      }
    } catch (e0) { /* sigue con el respaldo */ }
    if (isPinUrl) {
      const { data, raw } = await fetchAlyacoreDl("/dl/pinterestimg", { url: query });
      const image = pickDlUrl(data) || data?.hd || data?.image || data?.mini;
      if (!image) {
        logError("[alyacore/pinterestimg] sin imagen:", String(raw).slice(0, 200));
        return null;
      }
      return [{
        image,
        title: data?.title || null,
        link: query,
        author_username: data?.username || data?.author || null,
        via: require("./lib/alyacoreDl").apiLabel(),
      }];
    }

    const { data, raw } = await fetchAlyacoreDl("/search/pinterest", { query });
    const items = Array.isArray(data) ? data : (data?.items || data?.result || []);
    if (!Array.isArray(items) || !items.length) {
      logError("[alyacore/pinterest] sin resultados:", String(raw).slice(0, 200));
      return null;
    }
    return items.map((it) => ({
      image: it.hd || it.image || it.mini || it.url,
      title: it.title && it.title !== "-" ? it.title : null,
      link: it.link || (it.id ? `https://www.pinterest.com/pin/${it.id}/` : "https://pinterest.com"),
      author_username: it.username || it.full_name || null,
      via: require("./lib/alyacoreDl").apiLabel(),
    })).filter((x) => x.image);
  } catch (e) {
    logError("[alyacore/pinterest] Error:", e);
    return null;
  }
}

// ── !wiki: búsqueda directa en Wikipedia en español (sin API key) ──────────
async function handleWikipedia(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}wiki <búsqueda>*\nEjemplo: *${settings.prefix}wiki Monkey D. Luffy*`,
    }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔍");
  try {
    let results = [];
    // 1) ES-DEATH.API primero (v2.6.123)
    try {
      const { fetchAlyacoreDl } = require("./lib/alyacoreDl");
      const r = await fetchAlyacoreDl("/search/wikipedia", { query }, { timeoutMs: 30_000 });
      results = (r.json?.data?.results || r.data?.results || []).map((x) => ({ title: x.title, snippet: String(x.snippet || "") }));
      if (!results.length) throw new Error("API propia sin resultados");
    } catch (wikiErr) {
      // Respaldo: Wikipedia directo
      const searchUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json`;
      const res = await fetch(searchUrl, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`Wikipedia respondió con estado ${res.status}`);
      const json = await res.json();
      results = json?.query?.search || [];
    }
    if (!results.length) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré resultados en Wikipedia para *"${query}"*.` }, { quoted: msg });
      return;
    }
    const selected = results.slice(0, 3);
    let texto = `📖 *Wikipedia* — ${query}\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n`;
    for (const r of selected) {
      const snippet = r.snippet.replace(/<\/?span[^>]*>/g, "").replace(/&quot;/g, '"');
      texto += `☆ *${r.title}*\n${snippet}...\n🔗 https://es.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}\n\n`;
    }
    await sock.sendMessage(from, { text: texto.trim() }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en wiki:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `☆彡 No pude buscar en Wikipedia.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// ── !apk: busca y descarga una app de Android vía alyacore ─────────────────
// ── !horoscopo <signo>: consulta el horóscopo del día y lo traduce al
// español. Usa una API gratuita en inglés (horoscope-app-api) + el mismo
// endpoint de Google Translate que ya usa el bot en !translate.
// PORTADO de Naufrabot-base (la API original era privada de pago; se
// reemplazó por una equivalente gratuita).
const SIGNOS_ES_EN = {
  aries: "Aries", tauro: "Taurus", geminis: "Gemini", "géminis": "Gemini",
  cancer: "Cancer", "cáncer": "Cancer", leo: "Leo", virgo: "Virgo",
  libra: "Libra", escorpio: "Scorpio", sagitario: "Sagittarius",
  capricornio: "Capricorn", acuario: "Aquarius", piscis: "Pisces",
};

async function translateText(text, targetLang = "es") {
  const apiUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(apiUrl);
  if (!res.ok) throw new Error(`El servicio de traducción respondió con estado ${res.status}`);
  const data = await res.json();
  return (data?.[0] || []).map((chunk) => chunk[0]).join("");
}

async function handleHoroscopo(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}horoscopo <signo>*\nEjemplo: *${settings.prefix}horoscopo aries*\n\nSignos: ${Object.keys(SIGNOS_ES_EN).join(", ")}`,
    }, { quoted: msg });
    return;
  }
  const signoEs = query.toLowerCase().trim();
  const signoEn = SIGNOS_ES_EN[signoEs];
  if (!signoEn) {
    await sock.sendMessage(from, { text: `❌ No reconozco ese signo. Usa uno de: ${Object.keys(SIGNOS_ES_EN).join(", ")}` }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔮");
  try {
    const apiUrl = `https://horoscope-app-api.vercel.app/api/v1/get-horoscope/daily?sign=${encodeURIComponent(signoEn)}&day=today`;
    const res = await fetch(apiUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const dataEn = json?.data?.horoscope_data;
    if (!dataEn) throw new Error("La API no devolvió un horóscopo.");
    let descripcion;
    try { descripcion = await translateText(dataEn, "es"); } catch { descripcion = dataEn; }
    const mensaje =
      `🔮 *Horóscopo · ${signoEs.charAt(0).toUpperCase() + signoEs.slice(1)}*\n📅 ${json?.data?.date || "Hoy"}\n\n${descripcion}`;
    await sock.sendMessage(from, { text: mensaje }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en horoscopo:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ No pude obtener el horóscopo.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// ── !google <búsqueda>: resultado tipo snippet vía DuckDuckGo (sin API key).
// PORTADO de Naufrabot-base (la API original era privada de pago).

// ── ssweb / imagen / topinactive (Luffy / HuTao / Yuki) ─────────────────────
async function handleSsweb(sock, from, msg, urlArg) {
  let url = (urlArg || "").trim();
  if (!url) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}ssweb <url>*\nEj: *${settings.prefix}ssweb https://google.com*`,
    }, { quoted: msg });
    return;
  }
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  await reactToMessage(sock, msg, "📸");
  try {
    const api = `https://image.thum.io/get/fullpage/${encodeURIComponent(url)}`;
    const res = await fetch(api, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) throw new Error("Respuesta vacía del servicio de captura.");
    await sock.sendMessage(from, {
      image: buf,
      caption: `📸 *Captura*\n${url}`,
    }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en ssweb:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, {
      text: `❌ No pude capturar la página.\n_${String(error.message).slice(0, 200)}_`,
    }, { quoted: msg });
  }
}

async function handleImagenSearch(sock, from, msg, query) {
  const q = (query || "").trim();
  if (!q) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}imagen <búsqueda>*\nEj: *${settings.prefix}imagen gato kawaii*`,
    }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔍");
  try {
    // v2.6.129: API propia primero (Pinterest); siputzx de respaldo.
    let urls = [];
    let via = "ES-DEATH.API";
    try {
      const esdeath = require("./lib/esdeath");
      const items = await esdeath.pinterestSearch(q);
      urls = (Array.isArray(items) ? items : [])
        .map((i) => i?.image || i?.images_url || i?.url || i)
        .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
    } catch (_) {}
    if (!urls.length) {
      via = "Siputzx";
      const api = `https://api.siputzx.my.id/api/s/pinterest?query=${encodeURIComponent(q)}`;
      const res = await fetch(api, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const list = json?.data || json?.result || [];
      urls = (Array.isArray(list) ? list : [])
        .map((i) => i?.image || i?.images_url || i?.url || i)
        .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
    }
    if (!urls.length) throw new Error("Sin resultados.");
    // hasta 3 imágenes
    const pick = urls.sort(() => Math.random() - 0.5).slice(0, 3);
    for (const imageUrl of pick) {
      try {
        await sock.sendMessage(from, {
          image: { url: imageUrl },
          caption: `🖼️ *${q}*\n⚡ vía *${via}*`,
        }, { quoted: msg });
      } catch (e) {
        logError("imagen send:", e);
      }
    }
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en imagen:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, {
      text: `❌ No encontré imágenes para *${q}*.\n_${String(error.message).slice(0, 200)}_`,
    }, { quoted: msg });
  }
}

async function handleTopInactive(sock, from, msg, isGroup) {
  if (!isGroup) {
    await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "📉");
  try {
    const ranking = getMessageRanking(from, 30);
    // miembros del grupo con 0 mensajes en stats también
    // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
    const metadata = await groupMetaShared(sock, from);
    // v2.6.51 · Los stats se guardan con la identidad cruda del remitente
    // (@lid o @s.whatsapp.net según la privacidad del número) y los
    // participantes vienen en la otra forma: comparar los JID tal cual
    // dejaba a los más activos con 0 mensajes y los ponía arriba de la
    // lista de inactivos. Se normaliza todo a número (bareNumber) y se
    // consideran p.id, p.lid y p.phoneNumber de cada participante; si un
    // mismo usuario tiene stats bajo dos identidades, se suman.
    const activeMap = new Map(); // bareNumber -> total (suma ambas identidades)
    for (const r of ranking) {
      const num = bareNumber(r.userId);
      if (!num) continue;
      activeMap.set(num, (activeMap.get(num) || 0) + (r.totalMsgs || 0));
    }
    const byNumber = new Map(); // bareNumber -> { userId, totalMsgs }
    for (const p of metadata.participants || []) {
      const ids = typeof p === "string" ? [p] : [p.id, p.lid, p.phoneNumber].filter(Boolean);
      const nums = [...new Set(ids.map((j) => bareNumber(j)).filter(Boolean))];
      if (!nums.length) continue;
      const key = nums[0];
      if (byNumber.has(key)) continue; // mismo usuario listado dos veces: una sola vez
      const total = nums.reduce((acc, n) => acc + (activeMap.get(n) || 0), 0);
      byNumber.set(key, { userId: ids[0], totalMsgs: total });
    }
    const combined = [...byNumber.values()];
    combined.sort((a, b) => a.totalMsgs - b.totalMsgs);
    const top = combined.slice(0, 15);
    if (!top.length) {
      await sock.sendMessage(from, { text: "No hay datos de mensajes aún." }, { quoted: msg });
      return;
    }
    const lines = top.map((u, i) => {
      const tag = `@${String(u.userId).split("@")[0]}`;
      return `${i + 1}. ${tag} — *${u.totalMsgs}* msgs (30d)`;
    }).join("\n");
    await sock.sendMessage(from, {
      text: `📉 *Top inactivos* (últimos 30 días)\n\n${lines}`,
      mentions: top.map((u) => u.userId),
    }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en topinactive:", error);
    await sock.sendMessage(from, { text: "❌ No pude calcular el top de inactivos." }, { quoted: msg });
  }
}

async function handleGoogleSearch(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, { text: `Usa: *${settings.prefix}google <búsqueda>*\nEjemplo: *${settings.prefix}google receta de tiramisú*` }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔍");
  try {
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();

    const linkRe = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    const snippetRe = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    const stripTags = (s) => s.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
    const decodeDuckUrl = (href) => {
      try {
        const u = new URL(href, "https://duckduckgo.com");
        return u.searchParams.get("uddg") ? decodeURIComponent(u.searchParams.get("uddg")) : href;
      } catch { return href; }
    };

    const links = [];
    let m;
    while ((m = linkRe.exec(html)) && links.length < 3) links.push({ url: decodeDuckUrl(m[1]), title: stripTags(m[2]) });
    const snippets = [];
    while ((m = snippetRe.exec(html)) && snippets.length < 3) snippets.push(stripTags(m[1]));

    if (!links.length) throw new Error("No se encontraron resultados.");

    let texto = `🌐 *Búsqueda* — ${query}\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n`;
    links.forEach((l, i) => {
      texto += `☆ *${l.title}*\n${snippets[i] ? snippets[i] + "\n" : ""}🔗 ${l.url}\n\n`;
    });
    await sock.sendMessage(from, { text: texto.trim() }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en google:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ No pude buscar en Google.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// ── !twitter / !x <link>: descarga de video/imagen de Twitter-X, reusando
// el mismo helper (evogb/stellarwa) que ya usan !fb/!instagram (!tiktok ya
// no lo usa, ver handleTiktokDownload más arriba — pasó a alyacore).
// PORTADO de Naufrabot-base.
// ── !count / !mensajes: contador de mensajes de un usuario en el grupo ──────
// Portado de Monkey-D-Luffy-Bot-MD (cmds/economy/contador.js).
async function handleMessageCount(sock, from, msg, sender, mentionedJid) {
  if (!from.endsWith("@g.us")) {
    await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }, { quoted: msg });
    return;
  }
  const quotedParticipant = getQuotedParticipant(msg);
  const target = mentionedJid || quotedParticipant || sender;
  const { totalMsgs, totalCmds } = getMessageStats(target, from, 30);
  await sock.sendMessage(from, {
    text:
      `❀ *Contador de mensajes de* @${target.split("@")[0]}\n\n` +
      `☆ Mensajes (últimos 30 días) ⋆ ${totalMsgs}\n` +
      `☆ Comandos (últimos 30 días) ⋆ ${totalCmds}`,
    mentions: [target],
  }, { quoted: msg });
}

// ── !topcount: ranking de actividad del grupo ────────────────────────────────
async function handleMessageTop(sock, from, msg, args) {
  if (!from.endsWith("@g.us")) {
    await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }, { quoted: msg });
    return;
  }
  const ranking = getMessageRanking(from, 30);
  if (!ranking.length) {
    await sock.sendMessage(from, { text: "❀ No hay actividad registrada en los últimos 30 días todavía." }, { quoted: msg });
    return;
  }
  const perPage = 10;
  const totalPages = Math.max(1, Math.ceil(ranking.length / perPage));
  let page = parseInt(args[0], 10) || 1;
  if (page < 1) page = 1;
  if (page > totalPages) page = totalPages;
  const start = (page - 1) * perPage;
  const pageRanking = ranking.slice(start, start + perPage);

  let texto = `❀ *Top de mensajes (últimos 30 días)* — página ${page}/${totalPages}\n\n`;
  const mentions = [];
  pageRanking.forEach((u, i) => {
    texto += `*${start + i + 1}.* @${u.userId.split("@")[0]} — ${u.totalMsgs} mensajes, ${u.totalCmds} comandos\n`;
    mentions.push(u.userId);
  });
  if (page < totalPages) {
    texto += `\n› Siguiente página: *${settings.prefix}topcount ${page + 1}*`;
  }
  await sock.sendMessage(from, { text: texto, mentions }, { quoted: msg });
}

// ── !qr: generar un código QR a partir de texto/enlace ───────────────────────
// ── !closet: cierra el grupo por un tiempo y lo reabre solo ──────────────────
// Portado de Monkey-D-Luffy-Bot-MD (cmds/grupo/closet.js). Acepta duraciones
// tipo "10min", "2h", "1d", "1mes". Usa un setTimeout en memoria — si el bot
// se reinicia antes de que se cumpla el tiempo, el grupo queda cerrado y hay
// que abrirlo manualmente con !abrir (se avisa esto en la confirmación).
const closetTimers = new Map(); // groupId -> Timeout

function parseCloset(str) {
  const match = String(str || "").match(/^(\d+)(min|h|d|mes)$/i);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  switch (unit) {
    case "min": return num * 60 * 1000;
    case "h": return num * 60 * 60 * 1000;
    case "d": return num * 24 * 60 * 60 * 1000;
    case "mes": return num * 30 * 24 * 60 * 60 * 1000;
    default: return null;
  }
}

async function handleCloset(sock, from, msg, sender, senderIsOwner, arg) {
  if (!from.endsWith("@g.us")) {
    await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }, { quoted: msg });
    return;
  }
  const senderIsAdmin = await isAdmin(sock, from, sender, msg);
  if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
    await sock.sendMessage(from, { text: "❌ Solo los admins pueden cerrar el grupo por tiempo." }, { quoted: msg });
    return;
  }
  const botIsAdmin = await isBotAdmin(sock, from);
  if (!botIsAdmin) {
    await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }, { quoted: msg });
    return;
  }
  const ms = parseCloset(arg);
  if (!ms) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}closet <tiempo>*\nEjemplos: *${settings.prefix}closet 30min*, *${settings.prefix}closet 2h*, *${settings.prefix}closet 1d*, *${settings.prefix}closet 1mes*`,
    }, { quoted: msg });
    return;
  }
  try {
    await sock.groupSettingUpdate(from, "announcement");
    const existing = closetTimers.get(from);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(async () => {
      try {
        await sock.groupSettingUpdate(from, "not_announcement");
        await sock.sendMessage(from, { text: "🔓 *Grupo reabierto automáticamente* (se cumplió el tiempo de !closet)." });
      } catch (error) {
        logError("Error reabriendo grupo tras closet:", error);
      } finally {
        closetTimers.delete(from);
      }
    }, ms);
    closetTimers.set(from, timer);
    await reactToMessage(sock, msg, "🔒");
    await sock.sendMessage(from, {
      text: `🔒 *Grupo cerrado por ${arg}.* Se reabrirá solo cuando pase el tiempo.\n\n⚠️ Si el bot se reinicia antes de eso, tendrás que reabrirlo a mano con *${settings.prefix}abrir*.`,
    }, { quoted: msg });
  } catch (error) {
    logError("Error en closet:", error);
    await sock.sendMessage(from, { text: "❌ No pude cerrar el grupo." }, { quoted: msg });
  }
}

// ── !ams: búsqueda en Apple Music vía api.alyacore.xyz ───────────────────────
// Portado de Monkey-D-Luffy-Bot-MD (cmds/search/ams.js), adaptado al mismo
// estilo/endpoint que !apk (misma API). No pude confirmar en vivo el nombre
// exacto del endpoint ("/search/applemusic") ni de sus campos — si falla, el
// mensaje de error del bot va a traer la respuesta cruda de la API para
// poder ajustarlo.
async function handleAppleMusicSearch(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}ams <nombre de la canción>*\nEjemplo: *${settings.prefix}ams Blinding Lights*`,
    }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔍");
  try {
    let url, res, raw, json;
    {
      const keys = (() => { try { return require("./lib/alyacoreDl").getAlyacoreKeys(); } catch { return []; } })();
      let last;
      for (const key of keys) {
        try {
          url = `${require("./lib/alyacoreDl").API_BASE}/search/applemusic?query=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`;
          res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
          raw = await res.text();
          if (res.ok) break;
          last = new Error(`HTTP ${res.status}`);
        } catch (e) { last = e; }
      }
      if (!res || !res.ok) throw last || new Error("Apple Music API falló");
    }
    try { json = JSON.parse(raw); } catch { throw new Error(`Respuesta no-JSON de la API: ${raw.slice(0, 300)}`); }
    const data = json?.data;
    if (!json?.status || !Array.isArray(data) || !data.length) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré resultados en Apple Music para *"${query}"*.` }, { quoted: msg });
      return;
    }

    let texto = `✦ *Resultados de Apple Music para:* ${query}\n\n`;
    data.slice(0, 5).forEach((song, i) => {
      texto += `➪ ${i + 1}. ${song.title || "?"}\n`;
      texto += `   › Artista: ${song.artist || "?"}\n`;
      texto += `   › Álbum: ${song.album || "?"}\n`;
      if (song.url) texto += `   › Enlace: ${song.url}\n`;
      texto += `\n`;
    });

    const first = data[0];
    if (first?.thumbnail) {
      await sock.sendMessage(from, { image: { url: first.thumbnail }, caption: texto.trim() }, { quoted: msg });
    } else {
      await sock.sendMessage(from, { text: texto.trim() }, { quoted: msg });
    }

    if (first?.preview) {
      try {
        await sock.sendMessage(from, { audio: { url: first.preview }, mimetype: "audio/mp4", ptt: false }, { quoted: msg });
      } catch (audioError) {
        logError("Error mandando preview de Apple Music:", audioError);
      }
    }
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en ams:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `☆彡 No pude buscar en Apple Music.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

async function handleApkSearch(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}apk <nombre de la app>*\nEjemplo: *${settings.prefix}apk whatsapp*`,
    }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔍");
  try {
    // https://api.alyacore.xyz/search/apk — cascada de las 2 keys
    let json = null;
    let lastErr = null;
    try {
      const { fetchAlyacoreDl } = require("./lib/alyacoreDl");
      const r = await fetchAlyacoreDl("/search/apk", { query }, { timeoutMs: 45_000 });
      json = r.json || r.data;
    } catch (e) {
      lastErr = e;
      const keys = (() => {
        try { return require("./lib/alyacoreDl").getAlyacoreKeys(); }
        catch { return []; }
      })();
      for (const key of keys) {
        try {
          const url = `${require("./lib/alyacoreDl").API_BASE}/search/apk?query=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}&apikey=${encodeURIComponent(key)}`;
          const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
          const j = await res.json();
          if (res.ok && j && j.status !== false) { json = j; break; }
          lastErr = new Error(j?.message || `HTTP ${res.status}`);
        } catch (err) { lastErr = err; }
      }
    }
    if (!json) throw lastErr || new Error("Alyacore APK sin respuesta");
    const data = json?.data;
    if (!data?.name || !data?.dl) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré ninguna app llamada *"${query}"*.` }, { quoted: msg });
      return;
    }
    await sock.sendMessage(from, {
      text:
        `📱 *APK*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
        `☆ Nombre ⋆ ${data.name}\n` +
        `☆ Paquete ⋆ ${data.package || "?"}\n` +
        `☆ Última actualización ⋆ ${data.lastUpdated || "?"}\n` +
        `☆ Tamaño ⋆ ${data.size || "?"}` + viaLine(require("./lib/alyacoreDl").apiLabel()) + `\n\n` +
        `⏳ Enviando archivo...`,
    }, { quoted: msg });
    await sock.sendMessage(from, {
      document: { url: data.dl },
      fileName: `${data.name}.apk`,
      mimetype: "application/vnd.android.package-archive",
    }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en apk:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `☆彡 No pude buscar esa app.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// ── tiktoksearch: búsqueda de videos de TikTok vía esdeath-api ─────────────
const TIKTOKSEARCH_MAX_RESULTS = 3;

async function handleTiktokSearch(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}tiktoksearch <búsqueda>*\nEjemplo: *${settings.prefix}tiktoksearch recetas faciles*`,
    }, { quoted: msg });
    return;
  }

  await reactToMessage(sock, msg, "🔍");
  try {
    // v2.6.123 · API propia primero (su búsqueda TikTok ya funciona);
    // respaldos en lib/tiktokSearch.js.
    const results = await require("./lib/tiktokSearch").searchTiktokVideos(query, { count: TIKTOKSEARCH_MAX_RESULTS });
    if (!results.length) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré videos de TikTok para *"${query}"*.` }, { quoted: msg });
      return;
    }

    const selected = results.slice(0, TIKTOKSEARCH_MAX_RESULTS);

    await sock.sendMessage(from, {
      text: `🎵 *Búsqueda TikTok* — ${query}\nEncontré ${selected.length} video(s), descargando y enviando...`,
    }, { quoted: msg });

    let enviados = 0;
    const fallidos = [];

    for (const r of selected) {
      // v2.6.29 · Alyacore ya trae el enlace directo (r.dl): se usa sin
      // pasar por ESDEATH. Si no lo trae, se arma el link y se descarga
      // como antes.
      const link = r.dl || (r.id && r.authorId ? `https://www.tiktok.com/@${r.authorId}/video/${r.id}` : r.url) || null;

      if (!link) {
        fallidos.push(r.title || "Sin título");
        continue;
      }

      try {
        // v2.6.30 · Sin enlace directo: Esdeath y, si falla, Salya.
        let mediaUrl = r.dl;
        if (!mediaUrl) {
          try {
            mediaUrl = (await esdeath.tiktokDownload(link, "video")).url;
          } catch (_) {
            try { mediaUrl = (await require("./lib/salya").salyaTiktokVideo(link)).videoUrl; } catch (_) {}
          }
        }
        if (!mediaUrl) throw new Error(`Sin enlace descargable.`);

        const caption =
          `☆ *${r.title || "Sin título"}*\n` +
          `✎ Autor ⋆ ${r.author || "?"}\n` +
          `▶ Reproducciones ⋆ ${r.plays ?? "?"}` + viaLine(results.via);

        await sock.sendMessage(from, { video: await downloadVideoBuffer(mediaUrl, "https://www.tiktok.com/"), caption, mimetype: "video/mp4" }, { quoted: msg });
        enviados++;
      } catch (err) {
        logError(`Error descargando resultado de tiktoksearch (${link}):`, err);
        fallidos.push(r.title || link);
      }
    }

    if (enviados > 0) {
      await reactToMessage(sock, msg, "✅");
    } else {
      await reactToMessage(sock, msg, "❌");
    }

    if (fallidos.length) {
      await sock.sendMessage(from, {
        text: `⚠️ No pude descargar ${fallidos.length} video(s):\n${fallidos.map(t => `• ${t}`).join("\n")}`,
      }, { quoted: msg });
    }
  } catch (error) {
    logError("Error en tiktoksearch:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ No pude buscar videos de TikTok para *"${query}"*.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

// ── stickersearch: búsqueda de stickers vía API (stickerly) ────────────
// stickerly/search + stickerly/detail — cascada de las keys de Alyacore
// (la key general, usada por !pinterest/!pin y !rw/!waifu). Las keys vienen
// de settings.apis / variables de entorno, nunca escritas en el código.
//
// Forma real del JSON, confirmada contra el comando equivalente de otro bot
// (HuTao-Proyect, cmds/sticker/stickerpack.js) que usa el mismo endpoint:
//
//   GET /stickerly/search?query=<texto>&key=<key>
//   -> { status: true, resultados: [ { name, url (sticker.ly/s/xxx), ... } ] }
//
//   GET /stickerly/detail?url=<sticker.ly/s/xxx>&key=<key>
//   -> { status: true, detalles: { name, author, thumbnailUrl,
//          stickers: [ { imageUrl, isAnimated }, ... ] } }
//
// Es decir: /search devuelve PACKS (no stickers sueltos), y hay que pedir el
// detalle de un pack para sacar sus stickers individuales (imageUrl). Antes
// este comando asumía (mal) que /search ya traía stickers sueltos en
// json.data/json.results con un campo sticker_url/image_url/url/thumbnail.
// stickersearch usa la cascada compartida de lib/alyacoreDl.js
const STICKERSEARCH_MAX_STICKERS = 10;
const STICKERSEARCH_MAX_PACK_INTENTOS = 8;
// v2.6.181 · packs aleatorios de la misma temática (antes siempre el
// mismo paquete para la misma palabra); ver lib/stickerSearchPick.js
const { pickStickerCandidates, rememberSentPack, shuffle: shuffleStickers } = require("./lib/stickerSearchPick");

async function stickerSearchPacks(query) {
  const json = await esdeath.esdeathGet("/api/stickerly/search", { query }, 25_000);
  return json;
}

async function stickerSearchPackDetail(packUrl) {
  const json = await esdeath.esdeathGet("/api/stickerly/detail", { url: packUrl }, 25_000);
  return json;
}

async function handleStickerSearch(sock, from, msg, query, sender, { soloAnimados = false } = {}) {
  global.__esdeathHandleStickerSearch = handleStickerSearch;
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}stickersearch <búsqueda>*\nEjemplo: *${settings.prefix}stickersearch gato triste*`,
    }, { quoted: msg });
    return;
  }

  await reactToMessage(sock, msg, "🔍");
  try {
    const search = await stickerSearchPacks(query);
    const packs = Array.isArray(search?.resultados) ? search.resultados : [];

    if (!search?.status || !packs.length) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré packs de stickers para *"${query}"*.` }, { quoted: msg });
      return;
    }

    // v2.6.181 · Aleatorio dentro de la misma temática: pool de packs
    // del tema barajado, sin repetir el último enviado en este chat
    // para esta consulta (vale igual para !smov). Si un pack falla al
    // descargar se sigue con el siguiente candidato barajado.
    const pickKey = `${from}|${soloAnimados ? "smov" : "stickersearch"}|${query.toLowerCase().trim()}`;
    const basePacks = soloAnimados ? packs.filter((p) => p?.isAnimated) : packs;
    const candidatos = pickStickerCandidates(basePacks, query, { key: pickKey });

    // BUG FIX: antes, en cuanto UN pack respondía con detalle (lista de
    // stickers), se dejaba de probar los demás candidatos — aunque esa lista
    // trajera URLs rotas/caídas y terminara sin ningún sticker descargable.
    // Eso producía el error "encontré el pack pero no pude procesar sus
    // stickers" incluso habiendo más candidatos sin probar. Ahora, si la
    // descarga de un pack falla por completo, se sigue con el siguiente
    // candidato en vez de rendirse ahí mismo.
    let detalles = null;
    let finalPackUrl = "";
    let finalPackName = "";
    let finalAuthor = "";
    let stickersData = [];
    let intentos = 0;
    const maxIntentos = Math.min(candidatos.length, STICKERSEARCH_MAX_PACK_INTENTOS);
    const { packname: defaultPack, author: defaultAuthor } = getStickerBranding(sock, sender, msg.pushName);

    while (intentos < maxIntentos && stickersData.length === 0) {
      const pack = candidatos[intentos];
      intentos++;
      if (!pack?.url) continue;

      let detail;
      try {
        detail = await stickerSearchPackDetail(pack.url);
      } catch (e) {
        logError("[stickersearch] Error pidiendo detalle de pack:", e?.message || e);
        continue;
      }
      if (!detail?.status || !detail?.detalles?.stickers?.length) continue;

      detalles = detail.detalles;
      finalPackUrl = pack.url;
      const { name: packName, author } = detalles;
      // En modo animado se revisan más, porque los fijos se descartan al descargar
      const stickers = shuffleStickers(detalles.stickers).slice(0, soloAnimados ? STICKERSEARCH_MAX_STICKERS * 3 : STICKERSEARCH_MAX_STICKERS);
      finalPackName = packName || defaultPack;
      finalAuthor = author?.name || author?.username || defaultAuthor;

      // Descarga y convierte cada sticker a webp (igual que antes), pero ya NO
      // se envía uno por uno: se juntan los buffers y se mandan como un único
      // mensaje nativo de "sticker pack" (soportado por @whiskeysockets/baileys, ver
      // README: sock.sendMessage(jid, { cover, stickers: [{ data }], name,
      // publisher, description })). Esto hace que WhatsApp lo muestre como un
      // paquete instalable de una vez, en lugar de N mensajes de sticker sueltos.
      const attemptData = [];
      for (const s of stickers) {
        if (!s?.imageUrl) continue;
        if (attemptData.length >= STICKERSEARCH_MAX_STICKERS) break;
        try {
          const res = await fetch(s.imageUrl, {
            headers: { "User-Agent": "Mozilla/5.0", Accept: "image/webp,image/*,*/*" },
            signal: AbortSignal.timeout(20000),
          });
          if (!res.ok) continue;
          const buffer = Buffer.from(await res.arrayBuffer());
          if (!buffer || buffer.length < 50) continue;
          if (soloAnimados && !isAnimatedWebpBuffer(buffer)) continue;

          // Stickerly ya entrega WebP listo (estático o animado). Reconvertir
          // con ffmpeg (webp→gif→webp) era lo que rompía los packs animados
          // ("encontré packs pero no pude procesar los stickers").
          // Si ya es WebP: solo EXIF y listo. Si no: convertir.
          const isWebp =
            buffer.length >= 12 &&
            buffer.slice(0, 4).toString("ascii") === "RIFF" &&
            buffer.slice(8, 12).toString("ascii") === "WEBP";

          let webpBuffer;
          if (isWebp) {
            webpBuffer = buffer;
          } else {
            const reallyAnimated = Boolean(s.isAnimated) || isAnimatedWebpBuffer(buffer);
            if (reallyAnimated) {
              // GIF/otros animados → webp animado (extensión correcta)
              const tempDir = path.join(process.cwd(), "temp_stickers");
              if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
              const base = `ss_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
              const inPath = path.join(tempDir, `${base}.gif`);
              const outPath = path.join(tempDir, `${base}.webp`);
              fs.writeFileSync(inPath, buffer);
              try {
                await runFfmpeg([
                  "-y", "-i", inPath, "-t", "10",
                  "-vf", "fps=15,scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
                  "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "4",
                  "-qscale", "75", "-loop", "0", "-an", "-preset", "default", "-vsync", "0", outPath,
                ]);
                webpBuffer = fs.readFileSync(outPath);
              } finally {
                try { fs.unlinkSync(inPath); } catch {}
                try { fs.unlinkSync(outPath); } catch {}
              }
            } else {
              webpBuffer = await bufferToWebpSticker(buffer, { isVideo: false });
            }
          }

          const finalBuffer = await writeStickerExif(webpBuffer, finalPackName, finalAuthor);
          if (finalBuffer && finalBuffer.length > 50) attemptData.push(finalBuffer);
        } catch (e) {
          logError("[stickersearch] Error procesando sticker:", e?.message || e);
        }
      }

      if (attemptData.length > 0) {
        stickersData = attemptData;
      } else {
        logError(`[stickersearch] Pack "${finalPackName}" no tenía stickers descargables, probando siguiente candidato...`);
      }
    }

    if (!detalles) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ Encontré packs para *"${query}"* pero ninguno se pudo descargar.` }, { quoted: msg });
      return;
    }

    if (stickersData.length === 0) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, {
        text: `❌ Encontré ${intentos} pack(s) para *"${query}"* pero no pude procesar los stickers de ninguno.`,
      }, { quoted: msg });
      return;
    }

    // Info del pack (texto) antes del mensaje nativo instalable.
    try {
      await sock.sendMessage(from, {
        text:
          `📦 *Pack de stickers*\n` +
          `📌 *${finalPackName}*\n` +
          `👤 ${finalAuthor}\n` +
          `🧊 ${stickersData.length} sticker(s)\n` +
          `_Toca el pack para instalarlo_`,
      }, { quoted: msg });
    } catch (_) {}

    // Envío SOLO como paquete instalable (NO uno por uno).
    // 1) sendStickerPack propio (no necesita sharp; WebP ya listos)
    // 2) API nativa Baileys si sharp está instalado
    const packName = String(finalPackName).slice(0, 64) || "Esdeath Stickers";
    const packPublisher = String(finalAuthor).slice(0, 64) || "Esdeath Bot";
    const packDesc = `${packName} · ${settings.prefix}stickersearch`.slice(0, 128);
    const emojiPool = ["✨", "❄️", "🧊", "⭐", "💎", "🌸", "🔥", "💜"];
    const stickersPayload = stickersData.map((buf, idx) => ({
      data: buf,
      emojis: [emojiPool[idx % emojiPool.length]],
    }));

    const packErrors = [];
    let packSent = false;

    // v2.6.89 · Con @itsliaaa/baileys el pack es nativo del fork (cifra y sube
    // con las rutas/HKDF correctas). El builder propio (lib/stickerPackSend,
    // hecho para el Baileys oficial, que no traía esos tipos) queda de respaldo.
    // Intento A: API nativa del fork (usa sharp para la miniatura)
    try {
      await sock.sendMessage(
        from,
        {
          cover: stickersData[0],
          stickers: stickersPayload,
          name: packName,
          publisher: packPublisher,
          description: packDesc,
        },
        { quoted: msg }
      );
      packSent = true;
      console.log("[stickersearch] Pack enviado vía Baileys nativo (fork)");
    } catch (eA) {
      packErrors.push(`baileys: ${eA?.message || eA}`);
      logError("[stickersearch] Pack Baileys falló:", eA?.message || eA);
    }

    // Intento B: builder propio (sin sharp)
    if (!packSent) {
      try {
        const { sendStickerPack } = require("./lib/stickerPackSend");
        await sendStickerPack(
          sock,
          from,
          {
            cover: stickersData[0],
            stickers: stickersPayload,
            name: packName,
            publisher: packPublisher,
            description: packDesc,
          },
          { quoted: msg }
        );
        packSent = true;
        console.log("[stickersearch] Pack enviado vía lib/stickerPackSend");
      } catch (eB) {
        packErrors.push(`custom: ${eB?.message || eB}`);
        logError("[stickersearch] Pack custom falló:", eB?.message || eB);
      }
    }

    if (!packSent) {
      await reactToMessage(sock, msg, "❌");
      const needSharp = packErrors.some((x) => /image processing library|sharp/i.test(x));
      await sock.sendMessage(
        from,
        {
          text:
            `❌ No pude enviar el *paquete instalable* de stickers.\n` +
            `Se procesaron ${stickersData.length} stickers de *${packName}*.\n\n` +
            (needSharp
              ? `💡 En el servidor ejecuta:\n\`npm i sharp\`\ny reinicia el bot.\n\n`
              : "") +
            errHint(packErrors.slice(0, 4).join(" | ")).trimStart(),
        },
        { quoted: msg }
      );
      return;
    }

    rememberSentPack(pickKey, finalPackUrl);
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en stickersearch:", error);
    await reactToMessage(sock, msg, "❌");
    const errMsg = String(error?.message || error);
    const isBalance = /sin saldo|429|rate_limit_balance|solicitudes disponibles/i.test(errMsg);
    await sock.sendMessage(from, {
      text: isBalance
        ? `❌ *API de stickers sin saldo*\nNo pude buscar *"${query}"* porque se agotaron las solicitudes de Alyacore.\n\n💡 Prueba más tarde o el owner debe recargar/cambiar la key.${errHint(errMsg)}`
        : `❌ No pude buscar stickers para *"${query}"*.${errHint(errMsg)}`,
    }, { quoted: msg });
  }
}


/**
 * Sube un buffer a un host público temporal.
 * Antes solo usaba uguu.se (fácil de bloquear con 403 Cloudflare).
 * Ahora prueba varios hosts; el primero que responda bien gana.
 * Usado por: !tourl, !removebg, !shazam / !whatmusic.
 */
async function uploadBufferToUguu(buffer, mimetype, extHint) {
  const ext = extHint || (mimetype || "application/octet-stream").split("/")[1]?.split(";")[0] || "bin";
  const filename = `esdeathbot_${Date.now()}.${ext}`;
  const mime = mimetype || "application/octet-stream";
  const errors = [];

  // 0) Permafrost CDN propio (si hay PERMAFROST_API_KEY en config.js)
  try {
    const pf = require("./lib/permafrostCdn");
    if (pf.enabled()) {
      const r = await pf.upload(buffer, mime, { filename });
      if (r?.url) return r.url;
    }
  } catch (e) {
    errors.push(`permafrost: ${e?.message || e}`);
  }

  // 1) uguu.se
  try {
    const form = new FormData();
    form.append("files[]", new Blob([buffer], { type: mime }), filename);
    const res = await globalThis.fetch("https://uguu.se/upload.php", { method: "POST", body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const url = json?.files?.[0]?.url;
    if (url && /^https?:\/\//i.test(url)) return url;
    throw new Error("sin URL en respuesta");
  } catch (e) {
    errors.push(`uguu.se: ${e?.message || e}`);
  }

  // 2) 0x0.st
  try {
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mime }), filename);
    const res = await globalThis.fetch("https://0x0.st", { method: "POST", body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = (await res.text()).trim();
    if (text && /^https?:\/\//i.test(text)) return text;
    throw new Error("sin URL en respuesta");
  } catch (e) {
    errors.push(`0x0.st: ${e?.message || e}`);
  }

  // 3) catbox.moe
  try {
    const form = new FormData();
    form.append("reqtype", "fileupload");
    form.append("fileToUpload", new Blob([buffer], { type: mime }), filename);
    const res = await globalThis.fetch("https://catbox.moe/user/api.php", { method: "POST", body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = (await res.text()).trim();
    if (text && /^https?:\/\//i.test(text)) return text;
    throw new Error("sin URL en respuesta");
  } catch (e) {
    errors.push(`catbox.moe: ${e?.message || e}`);
  }

  // 4) StellarWA nube (mismo que banners / remini)
  try {
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mime }), filename);
    const res = await globalThis.fetch("https://nube.stellarwa.xyz/upload", { method: "POST", body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json().catch(() => null);
    const url = json?.url || json?.data?.url || json?.result?.url;
    if (url && /^https?:\/\//i.test(url)) return url;
    throw new Error("sin URL en respuesta");
  } catch (e) {
    errors.push(`stellarwa: ${e?.message || e}`);
  }

  throw new Error(`No se pudo subir el archivo a ningún host.\n${errors.join(" · ")}`);
}

// ── !shazam / !whatmusic — DESACTIVADO (songfinder eliminado) ──────────────
// ── !removebg: quita el fondo de una imagen citada ──────────────────────────
async function handleRemoveBg(sock, from, msg, mediaBuffer, mimetype) {
  await reactToMessage(sock, msg, "✂️");
  try {
    const uguuUrl = await uploadBufferToUguu(mediaBuffer, mimetype);
    // Prueba las 2 keys de Alyacore
    let res = null, lastStatus = 0;
    for (const key of ALYACORE_DL_KEYS) {
      try {
        const apiUrl = `${require("./lib/alyacoreDl").API_BASE}/tools/removebg?method=url&url=${encodeURIComponent(uguuUrl)}&key=${encodeURIComponent(key)}`;
        const r = await fetch(apiUrl, { signal: AbortSignal.timeout(60_000) });
        const ct = r.headers.get("content-type") || "";
        if (r.ok && !ct.includes("json") && !ct.includes("html")) { res = r; break; }
        lastStatus = r.status;
      } catch (_) {}
    }
    if (!res) throw new Error(`La API respondió con estado ${lastStatus || "sin respuesta"}`);
    const arrayBuffer = await res.arrayBuffer();
    const outBuffer = Buffer.from(arrayBuffer);
    if (!outBuffer.length) throw new Error("Respuesta vacía del servicio de removebg.");
    await sock.sendMessage(from, { image: outBuffer, caption: "✂️ Fondo removido." }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en removebg:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `☆彡 No pude remover el fondo.${errHint(String(error.message))}` }, { quoted: msg });
  }
}

async function fetchPinterestVideo(query) {
  // v2.6.129: API propia primero; Stellarwa de respaldo.
  try {
    const esdeath = require("./lib/esdeath");
    const videos = await esdeath.pinterestVideoSearch(query);
    const mapped = (Array.isArray(videos) ? videos : [])
      .map((v) => ({ url: v.video || v.url, title: v.title || "Pinterest", thumbnail: v.image || v.thumbnail || null, via: "ES-DEATH.API" }))
      .filter((v) => v.url);
    if (mapped.length) return mapped;
  } catch (_) {}
  try {
    const url = `https://api.stellarwa.xyz/search/pinterestvideo?query=${encodeURIComponent(query)}&key=${settings.apis.stellarwa}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const videos = json?.data?.videos;
    if (!json?.status || !Array.isArray(videos) || !videos.length) return null;
    return videos;
  } catch (e) {
    logError("[stellarwa/pinterestvideo] Error:", e);
    return null;
  }
}

async function handlePinterestVideo(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, { text: `Usa: *${settings.prefix}pinvid <búsqueda>*\nEjemplo: *${settings.prefix}pinvid edit anime*` });
    return;
  }

  await reactToMessage(sock, msg, "🔍");
  try {
    // Si es un link de Pinterest, descargar ese pin (Alyacore /dl/pinterestvid)
    if (/pinterest\.|pin\.it\//i.test(query)) {
      const { fetchAlyacoreDl, pickDlUrl } = require("./lib/alyacoreDl");
      const link = (query.match(/https?:\/\/\S+/) || [query])[0];
      let r;
      try { r = await fetchAlyacoreDl("/dl/pinterestvid", { url: link }, { timeoutMs: 60_000 }); }
      catch (e) {
        await reactToMessage(sock, msg, "❌");
        const m = /imagen/i.test(e.message) ? "Ese pin es una imagen, no un video. Usa *" + settings.prefix + "pinterest*." : `No pude descargar ese pin.\n_${String(e.message).replace(/\S+…\/\w+: /g, "").slice(0, 160)}_`;
        await sock.sendMessage(from, { text: `❌ ${m}` }, { quoted: msg });
        return;
      }
      const body = r.data || r.json || {};
      const dl = pickDlUrl(body) || body.video_url || body.videoUrl || body.result?.url;
      if (!dl) throw new Error("Alyacore no devolvió el video");
      const buffer = await downloadVideoBuffer(dl, "https://www.pinterest.com/");
      await sock.sendMessage(from, { video: buffer, mimetype: "video/mp4", caption: `🌸 *Pinterest Video*${body.title ? `\n📌 ${body.title}` : ""}` }, { quoted: msg });
      await reactToMessage(sock, msg, "✅");
      return;
    }
    const videos = await fetchPinterestVideo(query);
    if (!videos) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré videos para *"${query}"*.` });
      return;
    }
    const selected = videos[Math.floor(Math.random() * videos.length)];
    const buffer = await downloadVideoBuffer(selected.dl, "https://www.pinterest.com/");
    await sock.sendMessage(
      from,
      {
        video: buffer,
        mimetype: "video/mp4",
        caption: `🌸 *Pinterest Video* — ${query}\n${selected.title ? `📌 ${selected.title}\n` : ""}❤️ ${selected.likes || 0}`,
      },
      { quoted: msg }
    );
    await reactToMessage(sock, msg, "✅");
  } catch (err) {
    logError("[PinterestVideo] Error:", err);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ Error al buscar video en Pinterest.\n_${err.message}_` });
  }
}

async function fetchApicausasAnime(action) {
  try {
    const url = `https://rest.apicausas.xyz/api/v1/anime?apikey=${settings.apis.apicausas}&action=${encodeURIComponent(action)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    // Si la API no reconoce la acción, algunas devuelven JSON de error en vez de binario
    if (contentType.includes("json")) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) return null;
    return { buffer, contentType };
  } catch (e) {
    logError("[apicausas/anime] Error:", e);
    return null;
  }
}

// ── Reacciones vía API (portado de HuTao-Proyect, cmds/anime/inter.js:
// `${api.url}/sfw/interaction?inter=<accion>&key=<key>`). Misma API que ya
// usa este bot para !pinterest/!pin y !stickersearch (api.alyacore.xyz), así
// que reutiliza la misma key en vez de una nueva. Devuelve el video (mp4)
// como buffer directo, igual que fetchApicausasAnime. Se usa sobre todo para
// las reacciones portadas de HuTao que ninguna otra API (apicausas/
// waifu.pics/nekos.best/purrbot) tiene (peek, sniff, trip, snuggle, cold,
// sing, scream, push, jump, heat, gaming, draw, call, seduce, kisscheek,
// bully, cringe, dramatic, spit, step, walk, thinkhard, curious), pero
// también sirve como capa extra de respaldo para el resto del menú anime.
async function fetchAlyacoreInteraction(action) {
  try {
    // Prueba las 2 keys de Alyacore
    for (const key of ALYACORE_DL_KEYS) {
      try {
        const url = `${require("./lib/alyacoreDl").API_BASE}/sfw/interaction?inter=${encodeURIComponent(action)}&key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) continue;
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("json")) {
          const j = await res.json().catch(() => ({}));
          // ES-DEATH.API responde JSON con la URL del clip (v2.6.123)
          const clipUrl = j?.url || j?.result || j?.data?.url;
          // v2.6.222 · La API devuelve "hug" para cualquier acción que no
          // conoce: si la acción devuelta no es la pedida, no se usa.
          const gotAction = String(j?.action || j?.data?.action || "").toLowerCase();
          if (gotAction && gotAction !== String(action).toLowerCase()) return null;
          if (clipUrl && /^https?:\/\//i.test(clipUrl)) {
            const clipRes = await fetch(clipUrl, { signal: AbortSignal.timeout(8000) });
            if (!clipRes.ok) continue;
            const buffer = Buffer.from(await clipRes.arrayBuffer());
            if (!buffer.length) continue;
            const ct = clipRes.headers.get("content-type") || (/\.gif/i.test(clipUrl) ? "image/gif" : "video/mp4");
            return { buffer, contentType: ct, isVideo: !/gif|image/i.test(ct) };
          }
          // ¿acción no soportada o key sin saldo? solo seguir si parece de key
          if (/key|saldo|limit|balance/i.test(String(j?.message || ""))) continue;
          return null;
        }
        const buffer = Buffer.from(await res.arrayBuffer());
        if (!buffer.length) continue;
        return { buffer, contentType: contentType || "video/mp4", isVideo: true };
      } catch (_) {}
    }
    return null;
  } catch (e) {
    logError("[alyacore/interaction] Error:", e);
    return null;
  }
}

// ── Reacciones Ellen-v5: listas locales de MP4 (GitHub Kone457/Nexus) ───────
// Mismo catálogo que ellen-v5 core/anime/sfw.json + nsfw.json. Instantáneo
// (sin API externa salvo bajar el clip).
let ELLEN_SFW = null;
let ELLEN_NSFW = null;
function loadEllenAnimeJson() {
  if (ELLEN_SFW && ELLEN_NSFW) return;
  try {
    const base = path.join(__dirname, "assets", "anime");
    ELLEN_SFW = JSON.parse(fs.readFileSync(path.join(base, "sfw.json"), "utf8"));
  } catch (e) {
    logError("[ellen-anime] sfw.json:", e);
    ELLEN_SFW = {};
  }
  try {
    const base = path.join(__dirname, "assets", "anime");
    ELLEN_NSFW = JSON.parse(fs.readFileSync(path.join(base, "nsfw.json"), "utf8"));
  } catch (e) {
    logError("[ellen-anime] nsfw.json:", e);
    ELLEN_NSFW = {};
  }
}

const ELLEN_ACTION_MAP = {
  prenar: "cuddle",
  comfort: "cuddle",
  matar: "kill",
  abrazar: "hug",
  muak: "kiss",
  golpear: "punch",
  cosquillas: "poke",
  sixnine: "sixnine",
  "69": "sixnine",
};

/**
 * Devuelve { url, isVideo } desde el catálogo Ellen (SFW o NSFW).
 */
function fetchEllenAnime(action, { nsfw = false } = {}) {
  loadEllenAnimeJson();
  const key = ELLEN_ACTION_MAP[action] || action;
  const pool = nsfw
    ? (ELLEN_NSFW?.[key] || ELLEN_SFW?.[key] || ELLEN_NSFW?.[action] || [])
    : (ELLEN_SFW?.[key] || ELLEN_SFW?.[action] || []);
  if (!Array.isArray(pool) || !pool.length) return null;
  const url = pool[Math.floor(Math.random() * pool.length)];
  if (!url) return null;
  const isImg = /\.(jpe?g|png|webp)(\?|$)/i.test(url);
  return { url, isVideo: !isImg };
}

async function fetchPPCouple() {
  try {
    const res = await fetch("https://raw.githubusercontent.com/ShirokamiRyzen/WAbot-DB/main/fitur_db/ppcp.json");
    if (!res.ok) return null;
    const data = await res.json();
    return data[Math.floor(Math.random() * data.length)] || null;
  } catch { return null; }
}

// Extrae solo los dígitos del usuario, ignorando dominio (@s.whatsapp.net / @lid) y sufijo de dispositivo (:NN)
function bareNumber(jid) {
  return `${jid || ""}`.split("@")[0].split(":")[0].replace(/[^0-9]/g, "");
}

// Identidades EXTRA del remitente que calcula el handler de mensajes:
//  - msg.__selfJids: la propia cuenta del socket cuando el mensaje es fromMe (el dueño
//    de la cuenta vinculada escribiendo desde su teléfono). En ese caso WhatsApp no
//    manda participant y `sender` terminaba siendo el JID del GRUPO (o del otro chat
//    privado), así que ni los owners ni los admins se reconocían.
//  - msg.__senderPn: número real cuando el remitente llega como @lid.
function extraSenderJids(msg) {
  // v2.6.73 · En privados el remitente @lid trae su número real en
  // remoteJidAlt: cuenta como identidad extra igual que __senderPn,
  // para que isOwner/isSocketOwner lo reconozcan aunque el handler no
  // haya resuelto __senderPn (p. ej. contextos de IA).
  const dmAlt = String(msg?.key?.remoteJid || "").endsWith("@lid") ? msg?.key?.remoteJidAlt : null;
  return [...(msg?.__selfJids || []), msg?.__senderPn, dmAlt].filter(Boolean);
}

// ── Resolver de JID para el grupo de reportes (!report) ─────────────────
// Se guarda solo el código de invite en settings.js; la primera vez que se
// usa !report en cada corrida del proceso, se resuelve a JID real vía
// sock.groupGetInviteInfo() (no requiere unirse al grupo) y se cachea en
// memoria para no pegarle a WhatsApp en cada reporte.
let cachedReportGroupJid = null;
async function resolveReportGroupJid(sock) {
  if (cachedReportGroupJid) return cachedReportGroupJid;
  const inviteCode = settings?.reports?.groupInviteCode;
  if (!inviteCode) return null;
  try {
    const info = await sock.groupGetInviteInfo(inviteCode);
    if (info?.id) cachedReportGroupJid = info.id;
    return cachedReportGroupJid;
  } catch (error) {
    logError("No se pudo resolver el grupo de reportes:", error);
    return null;
  }
}

// Entrega del reporte al grupo de staff (v2.6.79). Antes se enviaba con
// el socket que recibió el comando y WhatsApp respondía "forbidden"
// cuando ese número no es miembro del grupo de staff (pasa con los
// sub-bots y también si el principal cambió de número/servidor): el
// reporte se perdía. Ahora se intenta, en orden: el socket actual, el
// principal (mainSock), y que el principal se una al grupo con el
// código de invitación y reintente. Si ni así llega, el reporte se
// guarda en data/reports-pendientes.jsonl para que nunca se pierda.
async function deliverReport(currentSock, groupJid, sendFn) {
  const candidates = [];
  const push = (s) => { if (s && !candidates.includes(s)) candidates.push(s); };
  push(currentSock);
  push(mainSock);
  let lastErr = null;
  for (const s of candidates) {
    try {
      await sendFn(s);
      return { ok: true, via: s === mainSock ? "principal" : "actual" };
    } catch (e) {
      lastErr = e;
    }
  }
  const inviteCode = settings?.reports?.groupInviteCode;
  const joinSock = mainSock || currentSock;
  if (inviteCode && joinSock) {
    try {
      await joinSock.groupAcceptInvite(inviteCode);
      await sendFn(joinSock);
      return { ok: true, via: "principal (se unió al grupo de staff)" };
    } catch (e) {
      lastErr = e;
    }
  }
  return { ok: false, error: lastErr };
}

function savePendingReport(entry) {
  try {
    const file = path.join(APP_DATA_DIR, "reports-pendientes.jsonl");
    fs.mkdirSync(APP_DATA_DIR, { recursive: true });
    fs.appendFileSync(file, JSON.stringify(entry) + "\n");
    return true;
  } catch (e) {
    logError("No se pudo guardar el reporte pendiente:", e);
    return false;
  }
}

// ── Caché de groupMetadata ──────────────────────────────────────────────
// ANTES: isAdmin/isBotAdmin llamaban a sock.groupMetadata() en cada mensaje
// con enlace (2 llamadas por mensaje). Eso satura al socket de WhatsApp y
// causa "Timed Out" de Baileys cuando la conexión está un poco cargada.
// AHORA: se cachea por grupo con un TTL corto (suficiente para no perder
// cambios reales de admins, pero evita pedir lo mismo dos veces seguidas).
const GROUP_METADATA_TTL_MS = 30 * 1000;
const GROUP_METADATA_MAX_ENTRIES = 300;
const _groupMetadataCache = new Map(); // groupJid -> { data, at, inflight }
// MEM FIX: antes las entradas solo se borraban si fallaba una petición, así que
// el Map crecía con cada grupo visto (con participantes completos). Ahora se
// barren las entradas vencidas y se limita el tamaño total.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of _groupMetadataCache) {
    if (!v.inflight && now - (v.at || 0) > GROUP_METADATA_TTL_MS * 4) _groupMetadataCache.delete(k);
  }
  while (_groupMetadataCache.size > GROUP_METADATA_MAX_ENTRIES) {
    _groupMetadataCache.delete(_groupMetadataCache.keys().next().value);
  }
}, 60 * 1000).unref();

async function getGroupMetadataCached(sock, groupJid) {
  // v2.6.95 · En privado no hay metadata de grupo: sin esta guarda,
  // isAdmin/isBotAdmin lanzaban (groupMetadata sobre un JID de chat
  // privado) y todo comando que los consultara moría en DM.
  if (!String(groupJid || "").endsWith("@g.us")) return { participants: [] };
  const now = Date.now();
  const cached = _groupMetadataCache.get(groupJid);
  if (cached && cached.data && now - cached.at < GROUP_METADATA_TTL_MS) {
    return cached.data;
  }
  // v2.6.217 · Si otro bot de la flota ya la trajo hace poco, se reutiliza.
  try {
    const shared = require("./subbots-engine").getCachedGroupMeta(groupJid);
    if (shared && !(cached && cached.inflight)) {
      _groupMetadataCache.set(groupJid, { data: shared, at: now, inflight: null });
      return shared;
    }
  } catch (_) {}
  // Si ya hay una petición en curso para el mismo grupo, reutilízala en vez
  // de disparar otra en paralelo (por ejemplo isAdmin + isBotAdmin a la vez).
  if (cached && cached.inflight) {
    return cached.inflight;
  }
  const inflight = sock.groupMetadata(groupJid)
    .then((data) => {
      _groupMetadataCache.set(groupJid, { data, at: Date.now(), inflight: null });
      // v2.6.217 · También a la caché compartida que usa Baileys al ENVIAR
      // a grupos (antes eran dos cachés separadas y Baileys volvía a pedir
      // la lista completa de participantes a WhatsApp).
      try { require("./subbots-engine").cacheGroupMeta(groupJid, data); } catch (_) {}
      return data;
    })
    .catch((err) => {
      // No cachear el fallo: que el siguiente intento vuelva a pedirlo.
      // Pero si había un valor previo (aunque esté vencido), úsalo como
      // respaldo en vez de propagar el timeout hacia arriba.
      _groupMetadataCache.delete(groupJid);
      if (cached && cached.data) return cached.data;
      throw err;
    });
  _groupMetadataCache.set(groupJid, { data: cached?.data || null, at: cached?.at || 0, inflight });
  return inflight;
}

async function isAdmin(sock, groupJid, userJid, msg) {
  const metadata = await getGroupMetadataCached(sock, groupJid);
  // Candidatos: el JID que tenemos del remitente, y cualquier JID alternativo que WhatsApp
  // adjunte en el mensaje (algunos grupos usan @lid en vez de @s.whatsapp.net para los participantes).
  // IMPORTANTE: filtrar números vacíos o demasiado cortos. Si bareNumber() devolvía ""
  // (JID raro / solo letras) y algún admin del grupo también tenía un id vacío tras
  // normalizar, candidates.has("") coincidía y CUALQUIER usuario pasaba como admin.
  // Eso permitía auto-promoverse con !promote @yo.
  const candidates = new Set(
    [
      userJid,
      msg?.key?.participantAlt,
      msg?.key?.participantPn,
      msg?.key?.participantLid,
      ...extraSenderJids(msg),
    ]
      .filter(Boolean)
      .map(bareNumber)
      .filter((n) => n && n.length >= 7)
  );
  if (!candidates.size) return false;

  return metadata.participants.some((p) => {
    if (p.admin !== "admin" && p.admin !== "superadmin") return false;
    const participantIds = [p.id, p.jid, p.lid, p.phoneNumber]
      .filter(Boolean)
      .map(bareNumber)
      .filter((n) => n && n.length >= 7);
    return participantIds.some((id) => candidates.has(id));
  });
}

async function isBotAdmin(sock, groupJid) {
  const metadata = await getGroupMetadataCached(sock, groupJid);
  const botCandidates = new Set(
    [sock.user?.id, sock.user?.lid]
      .filter(Boolean)
      .map(bareNumber)
      .filter((n) => n && n.length >= 7)
  );
  if (!botCandidates.size) return false;
  return metadata.participants.some((p) => {
    if (p.admin !== "admin" && p.admin !== "superadmin") return false;
    const participantIds = [p.id, p.jid, p.lid, p.phoneNumber]
      .filter(Boolean)
      .map(bareNumber)
      .filter((n) => n && n.length >= 7);
    return participantIds.some((id) => botCandidates.has(id));
  });
}

async function createStickerFromImage(msg) {
  const buffer = await downloadMediaMessage(msg, "buffer", {}, {});
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `sticker_${Date.now()}`;
  const inputPath = path.join(tempDir, `${baseName}.jpg`);
  const outputPath = path.join(tempDir, `${baseName}.webp`);
  fs.writeFileSync(inputPath, buffer);
  try {
    await runFfmpeg([
      "-y", "-i", inputPath,
      "-vf", "scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
      "-vcodec", "libwebp", "-lossless", "1", "-compression_level", "6",
      "-qscale", "100", "-preset", "photo", "-loop", "0", "-an", "-vsync", "0", outputPath,
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}


// ── Stickers "especiales" (brat, bratv, emojimix, qc) ──────────────────────
// A diferencia de createStickerFromImage/Video (que parten de un mensaje de
// WhatsApp), estas funciones parten de un Buffer ya descargado de una API
// externa, así que factorizamos la conversión ffmpeg -> webp por separado.

// Parejo de tiempos en WebP animados (bratv): si un frame dura mucho más que los
// demás, la palabra siguiente "tarda en aparecer". Se recorta cualquier frame
// (salvo el último, que se deja como pausa final) que dure más de BRATV_OUTLIER_X
// veces la mediana, y el último se limita a BRATV_LAST_MAX_MS. Edita estas dos
// constantes si quieres otro ritmo. Si algo no cuadra, devuelve el buffer intacto.
const BRATV_OUTLIER_X = 1.4;
const BRATV_LAST_MAX_MS = 1500;
function normalizeWebpFrameDelays(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 32) return buf;
    if (buf.subarray(0, 4).toString("latin1") !== "RIFF" || buf.subarray(8, 12).toString("latin1") !== "WEBP") return buf;
    const frames = [];
    let o = 12;
    while (o + 8 <= buf.length) {
      const fourcc = buf.subarray(o, o + 4).toString("latin1");
      const size = buf.readUInt32LE(o + 4);
      if (fourcc === "ANMF" && size >= 16) frames.push({ at: o + 8 + 12, dur: buf.readUIntLE(o + 8 + 12, 3) });
      o += 8 + size + (size % 2);
    }
    if (frames.length < 3) return buf;
    const body = frames.slice(0, -1).map((f) => f.dur).sort((a, b) => a - b);
    const median = body[Math.floor(body.length / 2)];
    if (!median) return buf;
    const out = Buffer.from(buf);
    let changed = 0;
    frames.forEach((f, i) => {
      let target = f.dur;
      if (i < frames.length - 1) { if (f.dur > median * BRATV_OUTLIER_X) target = median; }
      else if (f.dur > BRATV_LAST_MAX_MS) target = BRATV_LAST_MAX_MS;
      if (target !== f.dur) { out.writeUIntLE(target, f.at, 3); changed++; }
    });
    return changed ? out : buf;
  } catch {
    return buf;
  }
}

async function bufferToWebpSticker(buffer, { isVideo = false } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 200) {
    throw new Error(`La API devolvió un archivo inválido o demasiado pequeño (${buffer && buffer.length})`);
  }
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `special_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  // Detectar formato real por magic bytes (las APIs mienten con la extensión).
  const head = buffer.subarray(0, 16);
  const ascii = head.toString("latin1");
  let ext = isVideo ? "mp4" : "png";
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") ext = "webp";
  else if (ascii.startsWith("GIF8")) ext = "gif";
  else if (ascii.slice(4, 8) === "ftyp") ext = "mp4";
  else if (head[0] === 0x1a && head[1] === 0x45) ext = "webm";
  else if (head[0] === 0x89 && ascii.slice(1, 4) === "PNG") ext = "png";
  else if (head[0] === 0xff && head[1] === 0xd8) ext = "jpg";
  else if (/^\s*[<{]/.test(buffer.subarray(0, 64).toString("utf8"))) {
    throw new Error(`La API no devolvió un archivo válido: ${buffer.subarray(0, 150).toString("utf8")}`);
  }

  // WebP animado: no pasar por ffmpeg (muchas builds no lo decodifican).
  if (ext === "webp" && buffer.includes(Buffer.from("ANMF"))) {
    return normalizeWebpFrameDelays(buffer);
  }
  // WebP estático ya listo
  if (ext === "webp" && !isVideo) return buffer;
  // Si pedían video pero llegó imagen fija, tratar como sticker estático
  if (isVideo && (ext === "png" || ext === "jpg" || (ext === "webp" && !buffer.includes(Buffer.from("ANMF"))))) {
    isVideo = false;
  }

  const inputPath = path.join(tempDir, `${baseName}.${ext}`);
  const outputPath = path.join(tempDir, `${baseName}_out.webp`);
  fs.writeFileSync(inputPath, buffer);

  const tryConvert = async (args) => {
    await runFfmpeg(args);
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size < 100) {
      throw new Error("ffmpeg generó un webp vacío");
    }
    return fs.readFileSync(outputPath);
  };

  try {
    if (isVideo) {
      const attempts = [
        // 1) Ruta principal
        ["-y", "-i", inputPath, "-t", "8",
          "-vf", "fps=15,scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
          "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "4",
          "-q:v", "70", "-loop", "0", "-an", "-vsync", "0", outputPath],
        // 2) Sin pad (algunos ffmpeg-static fallan con pad transparente)
        ["-y", "-i", inputPath, "-t", "8",
          "-vf", "fps=12,scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
          "-vcodec", "libwebp", "-lossless", "0", "-q:v", "70",
          "-loop", "0", "-an", "-vsync", "0", outputPath],
        // 3) GIF intermedio → webp (más compatible)
        null,
      ];
      let lastErr;
      for (const args of attempts) {
        try {
          if (args === null) {
            const gifPath = path.join(tempDir, `${baseName}_mid.gif`);
            try {
              await runFfmpeg([
                "-y", "-i", inputPath, "-t", "8",
                "-vf", "fps=10,scale=384:384:force_original_aspect_ratio=decrease:force_divisible_by=2,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer",
                "-an", gifPath,
              ]);
              const converted = await tryConvert([
                "-y", "-i", gifPath,
                "-vcodec", "libwebp", "-lossless", "0", "-q:v", "70",
                "-loop", "0", "-an", outputPath,
              ]);
              try { fs.unlinkSync(gifPath); } catch {}
              return normalizeWebpFrameDelays(converted);
            } finally {
              try { fs.unlinkSync(gifPath); } catch {}
            }
          } else {
            const converted = await tryConvert(args);
            return normalizeWebpFrameDelays(converted);
          }
        } catch (e) {
          lastErr = e;
          try { fs.unlinkSync(outputPath); } catch {}
        }
      }
      // Último recurso: si el buffer ya es webp (aunque no ANMF), enviarlo
      if (ext === "webp") return buffer;
      // v2.6.148 · Detalle solo a consola; al usuario, error corto.
      logError("[sticker] ffmpeg no pudo convertir el video:", lastErr?.message || lastErr);
      throw Object.assign(new Error("No pude convertir ese video a sticker"), { code: "FFMPEG_FAIL" });
    }

    // Imagen estática
    const attempts = [
      ["-y", "-i", inputPath,
        "-vf", "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
        "-vcodec", "libwebp", "-lossless", "1", "-compression_level", "6",
        "-q:v", "100", "-loop", "0", "-an", outputPath],
      ["-y", "-i", inputPath,
        "-vf", "scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
        "-vcodec", "libwebp", "-lossless", "0", "-q:v", "80",
        "-loop", "0", "-an", outputPath],
    ];
    let lastErr;
    for (const args of attempts) {
      try {
        return await tryConvert(args);
      } catch (e) {
        lastErr = e;
        try { fs.unlinkSync(outputPath); } catch {}
      }
    }
    // Respaldo: si el ffmpeg-static falla con libwebp (return code -22),
    // convertir con sharp, que es más tolerante con PNG raros.
    try {
      const sharp = require("sharp");
      return await sharp(buffer, { failOn: "none", animated: false })
        .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 80 })
        .toBuffer();
    } catch (sharpErr) {
      throw lastErr || sharpErr || new Error("No se pudo convertir la imagen a sticker");
    }
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}

// Escribe el nombre de paquete/autor en el EXIF del webp (lo que WhatsApp
// muestra como "pack" y "autor" del sticker). Si algo falla, se devuelve el
// buffer original sin metadata en vez de romper el envío del sticker.
async function writeStickerExif(webpBuffer, packname, author) {
  try {
    const { Image } = require("node-webpmux");
    const img = new Image();
    await img.load(webpBuffer);
    const json = {
      "sticker-pack-id": `esdeathbot-${Date.now()}`,
      "sticker-pack-name": packname || "",
      "sticker-pack-publisher": author || "",
      emojis: ["🔥"],
    };
    const exifAttr = Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
      0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
    ]);
    const jsonBuffer = Buffer.from(JSON.stringify(json), "utf8");
    const exif = Buffer.concat([exifAttr, jsonBuffer]);
    exif.writeUIntLE(jsonBuffer.length, 14, 4);
    img.exif = exif;
    return await img.save(null);
  } catch (error) {
    logError("Error escribiendo EXIF del sticker:", error);
    return webpBuffer;
  }
}

// Nombre de pack / autor por defecto para los stickers "especiales".
function getStickerBranding(sock, sender, pushName) {
  const packname = getBotDisplayName(sock);
  const author = pushName && pushName.trim() ? pushName.trim() : `@${sender.split("@")[0]}`;
  return { packname, author };
}

// Extrae el texto del mensaje citado (para !brat, !bratv, !qc respondiendo a un mensaje).
function getQuotedText(msg) {
  const quoted = getCtxInfo(msg)?.quotedMessage;
  if (!quoted) return "";
  const real = unwrapViewOnce(quoted);
  return (
    real?.conversation ||
    real?.extendedTextMessage?.text ||
    real?.imageMessage?.caption ||
    real?.videoMessage?.caption ||
    ""
  );
}


// ── Comando !sticker mejorado: formas, efectos, URL y stickers citados ─────


/**
 * Descarga media propia o citada de forma fiable en bot principal y sub-bots.
 * Usa la key del mensaje citado (stanzaId + participant) y reuploadRequest,
 * que es lo que suele fallar en sub-bots con solo msg.key.
 */
async function downloadMsgMedia(sock, msg, contentMessage) {
  const ctx =
    getCtxInfo(msg) ||
    msg?.message?.imageMessage?.contextInfo ||
    msg?.message?.videoMessage?.contextInfo ||
    msg?.message?.documentMessage?.contextInfo ||
    null;

  let key = msg.key;
  if (ctx?.stanzaId) {
    key = {
      remoteJid: msg.key?.remoteJid,
      id: ctx.stanzaId,
      fromMe: false,
      participant: ctx.participant || undefined,
    };
  }

  const opts = {
    logger: typeof pino === "function" ? pino({ level: "silent" }) : undefined,
    reuploadRequest: typeof sock?.updateMediaMessage === "function"
      ? sock.updateMediaMessage.bind(sock)
      : undefined,
  };

  // v2.6.70 · Si el contenido es PTV, tras agotar los intentos como
  // ptvMessage se reintenta como videoMessage (fallback).
  const contentVariants = [contentMessage];
  if (contentMessage?.ptvMessage) contentVariants.push({ videoMessage: contentMessage.ptvMessage });

  for (const content of contentVariants) {
    // Intento 1: key citada / propia correcta
    try {
      const buf = await downloadMediaMessage(
        { key, message: content },
        "buffer",
        {},
        opts
      );
      if (buf && buf.length > 50) return buf;
    } catch (_) {}

    // Intento 2: key del mensaje actual (media adjunta al comando)
    try {
      const buf = await downloadMediaMessage(
        { key: msg.key, message: content },
        "buffer",
        {},
        opts
      );
      if (buf && buf.length > 50) return buf;
    } catch (_) {}
  }

  // Intento 3: mensaje completo (por si el nodo viene anidado)
  try {
    const buf = await downloadMediaMessage(msg, "buffer", {}, opts);
    if (buf && buf.length > 50) return buf;
  } catch (_) {}

  throw new Error("No se pudo descargar el media (sub-bot/LID). Reenvía la imagen o responde de nuevo.");
}

/** Parte un texto largo en trozos de hasta `max` caracteres sin cortar líneas. */
function splitByLines(text, max = 3500) {
  const out = [];
  let cur = "";
  for (const line of String(text || "").split("\n")) {
    // Las líneas de continuación ("┊      ⏱ …") no se separan de su fila.
    const cont = /^┊\s{3,}/.test(line);
    if (cur && !cont && cur.length + line.length + 1 > max) { out.push(cur); cur = ""; }
    cur += (cur ? "\n" : "") + line;
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

function getQuotedStickerMessage(msg) {
  return unwrapViewOnce(getQuotedRaw(msg))?.stickerMessage || null;
}

function isUrlString(text) {
  return /^https?:\/\/\S+$/i.test(text || "");
}

function isAnimatedWebpBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return false;
  return buffer.includes(Buffer.from("ANIM")) || buffer.includes(Buffer.from("ANMF"));
}

const STICKER_SHAPE_FLAGS = {
  "-c": "circle", "-t": "triangle", "-s": "star", "-r": "roundrect", "-h": "hexagon",
  "-d": "diamond", "-f": "frame", "-b": "border", "-w": "wave", "-m": "mirror",
  "-o": "octagon", "-y": "pentagon", "-e": "ellipse", "-z": "cross", "-v": "heart",
  "-x": "cover", "-i": "contain",
};

const STICKER_EFFECT_FLAGS = {
  "-blur": "blur", "-sepia": "sepia", "-sharpen": "sharpen", "-brighten": "brighten",
  "-darken": "darken", "-invert": "invert", "-grayscale": "grayscale",
  "-rotate90": "rotate90", "-rotate180": "rotate180", "-flip": "flip", "-flop": "flop",
  "-normalice": "normalise", "-negate": "negate", "-tint": "tint",
};

const STICKER_LIST_HELP = `ꕥ Lista de formas y efectos disponibles para *${settings.prefix}sticker*:

✦ *Formas* (usa solo una):
- -c circular · -t triangular · -s estrella · -r esquinas redondeadas
- -h hexagonal · -d diamante · -f marco · -b borde · -w onda
- -m espejo · -o octogonal · -y pentagonal · -e elíptico
- -z cruz · -v corazón · -x expandido (cover) · -i expandido (contain)

✧ *Efectos* (puedes combinar varios):
- -blur -sepia -sharpen -brighten -darken -invert -grayscale
- -rotate90 -rotate180 -flip -flop -normalice -negate -tint

También puedes:
- Pegar una *URL* de imagen/gif/video/webp en vez de adjuntar el archivo.
- Escribir texto al final para personalizar el pack/autor: *Pack | Autor*.

> Ejemplo: *${settings.prefix}sticker -c -blur Mi Pack | Mi Nombre*`;

function buildStickerFilters(effects = []) {
  const W = 512;
  const H = 512;
  const filters = [];
  const shape = effects.find((e) => e.type === "shape")?.value;
  const effectList = effects.filter((e) => e.type === "effect").map((e) => e.value);

  if (shape === "cover") {
    filters.push(`scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`);
  } else {
    filters.push(`scale=${W}:${H}:force_original_aspect_ratio=decrease`);
    filters.push(`pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`);
  }
  filters.push("format=rgba");

  for (const effect of effectList) {
    switch (effect) {
      case "blur": filters.push("gblur=sigma=5"); break;
      case "sepia": filters.push("colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131"); break;
      case "sharpen": filters.push("unsharp=5:5:1.0:5:5:0.0"); break;
      case "brighten": filters.push("eq=brightness=0.05"); break;
      case "darken": filters.push("eq=brightness=-0.05"); break;
      case "invert": case "negate": filters.push("negate"); break;
      case "grayscale": filters.push("hue=s=0"); break;
      case "rotate90": filters.push("transpose=1"); break;
      case "rotate180": filters.push("rotate=PI"); break;
      case "flip": filters.push("hflip"); break;
      case "flop": filters.push("vflip"); break;
      case "normalice": filters.push("normalize"); break;
      case "tint": filters.push("colorchannelmixer=1:0:0:0:0:0.5:0:0:0:0:0.5"); break;
    }
  }

  if (shape === "mirror") filters.push("hflip");
  if (shape && !["cover", "contain", "mirror", "border", "frame"].includes(shape)) {
    const cx = W / 2;
    const cy = H / 2;
    const r = Math.min(W, H) / 2;
    let alphaExpr = "";
    switch (shape) {
      case "circle": alphaExpr = `if(lte((X-${cx})*(X-${cx})+(Y-${cy})*(Y-${cy}),${r * r}),255,0)`; break;
      case "triangle": alphaExpr = `if(gte(Y,${H * 0.1})*lte(Y,${H * 0.9})*lte(abs(X-${cx}),((${H * 0.9}-Y)*0.6)),255,0)`; break;
      case "star": alphaExpr = `if(lte(hypot(X-${cx},Y-${cy}),${W * 0.25}+${W * 0.1}*cos(5*atan2(Y-${cy},X-${cx}))),255,0)`; break;
      case "roundrect": {
        const rad = 50;
        alphaExpr = `if(lte(if(gte(X,${rad})*lte(X,${W - rad})*gte(Y,0)*lte(Y,${H}),0,if(gte(Y,${rad})*lte(Y,${H - rad})*gte(X,0)*lte(X,${W}),0,if(lte(X,${rad})*lte(Y,${rad}),(X-${rad})*(X-${rad})+(Y-${rad})*(Y-${rad}),if(gte(X,${W - rad})*lte(Y,${rad}),(X-${W - rad})*(X-${W - rad})+(Y-${rad})*(Y-${rad}),if(lte(X,${rad})*gte(Y,${H - rad}),(X-${rad})*(X-${rad})+(Y-${H - rad})*(Y-${H - rad}),(X-${W - rad})*(X-${W - rad})+(Y-${H - rad})*(Y-${H - rad})))))),${rad * rad}),255,0)`;
        break;
      }
      case "hexagon": alphaExpr = `if(lte(hypot(X-${cx},Y-${cy}),${W * 0.4}*cos(PI/6)/cos(mod(atan2(Y-${cy},X-${cx}),PI/3)-PI/6)),255,0)`; break;
      case "diamond": alphaExpr = `if(lte(abs(X-${cx})+abs(Y-${cy}),${r}),255,0)`; break;
      case "wave": alphaExpr = `if(lte(abs(Y-(${cy}+${H * 0.05}*sin(X*0.05))),${H * 0.4}),255,0)`; break;
      case "octagon": alphaExpr = `if(lte(hypot(X-${cx},Y-${cy}),${W * 0.4}*cos(PI/8)/cos(mod(atan2(Y-${cy},X-${cx}),PI/4)-PI/8)),255,0)`; break;
      case "pentagon": alphaExpr = `if(lte(hypot(X-${cx},Y-${cy}),${W * 0.4}*cos(PI/5)/cos(mod(atan2(Y-${cy},X-${cx}),2*PI/5)-PI/5)),255,0)`; break;
      case "ellipse": alphaExpr = `if(lte(((X-${cx})*(X-${cx}))/(${(W * 0.45) * (W * 0.45)})+((Y-${cy})*(Y-${cy}))/(${(H * 0.4) * (H * 0.4)}),1),255,0)`; break;
      case "cross": alphaExpr = `if(gt(lte(abs(X-${cx}),${W * 0.15})*lte(abs(Y-${cy}),${H * 0.45})+lte(abs(Y-${cy}),${H * 0.15})*lte(abs(X-${cx}),${W * 0.45}),0),255,0)`; break;
      case "heart": alphaExpr = `if(lte(pow((X-${cx})/(${W * 0.3})*(X-${cx})/(${W * 0.3})+(Y-${cy})/(${H * 0.3})*(Y-${cy})/(${H * 0.3})-1,3)-((X-${cx})/(${W * 0.3})*(X-${cx})/(${W * 0.3}))*pow((Y-${cy})/(${H * 0.3}),3),0),255,0)`; break;
    }
    if (alphaExpr) filters.push(`geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${alphaExpr}'`);
  }
  if (shape === "border") filters.push(`drawbox=x=0:y=0:w=${W}:h=${H}:color=white@0.9:t=10`);
  if (shape === "frame") filters.push(`drawbox=x=15:y=15:w=${W - 30}:h=${H - 30}:color=white@0.7:t=8`);
  filters.push("format=yuva420p");
  return filters.join(",");
}

// Convierte cualquier imagen/gif/video (buffer) a webp de sticker, aplicando
// formas/efectos si se piden. Se usa una única ruta (libwebp_anim) tanto para
// estáticos como animados, igual que hace WhatsApp internamente.
async function bufferToStickerWithEffects(buffer, { isVideo = false, effects = [] } = {}) {
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `s_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const ext = isVideo ? "mp4" : "img";
  const inputPath = path.join(tempDir, `${baseName}.${ext}`);
  const outputPath = path.join(tempDir, `${baseName}.webp`);
  fs.writeFileSync(inputPath, buffer);

  const vfBase = buildStickerFilters(effects);

  async function encode(quality, maxSeconds, fps) {
    const args = ["-y", "-i", inputPath];
    if (isVideo) {
      // Calidad alta: más duración, más FPS, mejor q:v (cerca del original)
      args.push("-t", String(maxSeconds));
      args.push(
        "-vf", `${vfBase},fps=${fps}`,
        "-an",
        "-vsync", "0",
        "-c:v", "libwebp",
        "-lossless", "0",
        "-compression_level", "4",
        "-q:v", String(quality),
        "-loop", "0",
        "-preset", "default",
        outputPath
      );
    } else {
      args.push(
        "-vf", vfBase,
        "-an",
        "-c:v", "libwebp",
        "-lossless", "1",
        "-compression_level", "6",
        "-q:v", "95",
        "-loop", "0",
        "-preset", "picture",
        outputPath
      );
    }
    await runFfmpeg(args);
    return fs.readFileSync(outputPath);
  }

  try {
    if (!isVideo) {
      return await encode(95, 0, 0);
    }

    // Prioridad: calidad cercana al original. WhatsApp acepta animados ~1MB.
    // Solo bajamos calidad si supera el límite y no se puede enviar como sticker.
    const attempts = [
      { quality: 80, maxSeconds: 10, fps: 20 },
      { quality: 70, maxSeconds: 10, fps: 18 },
      { quality: 60, maxSeconds: 8, fps: 15 },
      { quality: 50, maxSeconds: 6, fps: 12 },
    ];
    let last = null;
    let lastErr = null;
    for (const a of attempts) {
      try {
        last = await encode(a.quality, a.maxSeconds, a.fps);
        if (!last || last.length < 100) continue;
        // Preferir el primero que quede en tamaño usable como sticker
        if (last.length <= 1024 * 1024) return last;
      } catch (e) {
        lastErr = e;
      }
    }
    // Si todos salieron >1MB, devolver el más pequeño de los intentos bajos
    if (last && last.length > 100) return last;
    throw lastErr || new Error("No se pudo generar el sticker de video");
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}

// Convierte un webp animado (sticker citado) a gif, para poder aplicarle
// formas/efectos con los mismos filtros que el resto de fuentes.
async function convertWebpToGifBuffer(webpBuffer) {
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `conv_${Date.now()}_${Math.floor(Math.random() * 1e5)}`;
  const inputPath = path.join(tempDir, `${baseName}.webp`);
  const gifPath = path.join(tempDir, `${baseName}.gif`);
  fs.writeFileSync(inputPath, webpBuffer);
  const attempts = [
    // Simple: leave native size
    ["-y", "-i", inputPath, "-vf", "fps=12", "-loop", "0", gifPath],
    // Scaled without pad
    ["-y", "-i", inputPath, "-vf", "fps=12,scale=512:-1:flags=lanczos", "-loop", "0", gifPath],
    // With pad (may fail on some ffmpeg builds with alpha)
    ["-y", "-i", inputPath, "-vf", "fps=10,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2", "-loop", "0", gifPath],
  ];
  let lastErr;
  try {
    for (const args of attempts) {
      try {
        await runFfmpeg(args);
        const out = fs.readFileSync(gifPath);
        if (out && out.length > 50) return out;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("No se pudo convertir webp → gif");
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(gifPath); } catch {}
  }
}

/** webp animado → mp4 (mejor para WhatsApp que GIF). */
async function convertWebpToMp4Buffer(webpBuffer) {
  // 1) sharp: lee webp animados (el ffmpeg-static no puede)
  try { return await require("./lib/webpConvert").localWebp2mp4(webpBuffer); } catch (_) {}
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `wmp4_${Date.now()}_${Math.floor(Math.random() * 1e5)}`;
  const inputPath = path.join(tempDir, `${baseName}.webp`);
  const mp4Path = path.join(tempDir, `${baseName}.mp4`);
  fs.writeFileSync(inputPath, webpBuffer);
  const attempts = [
    ["-y", "-i", inputPath, "-movflags", "+faststart", "-pix_fmt", "yuv420p",
     "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "ultrafast",
     "-crf", "28", "-an", "-t", "15", mp4Path],
    ["-y", "-i", inputPath, "-movflags", "+faststart", "-pix_fmt", "yuv420p",
     "-vf", "fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2,format=yuv420p",
     "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28", "-an", "-t", "15", mp4Path],
  ];
  let lastErr;
  try {
    for (const args of attempts) {
      try {
        await runFfmpeg(args);
        const out = fs.readFileSync(mp4Path);
        if (out && out.length > 500) return out;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("No se pudo convertir webp → mp4");
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(mp4Path); } catch {}
  }
}

// ── Pool de reacciones (v2.6.118 → reemplazado en v2.6.222, ver abajo) ──
// v2.6.222 · Reacciones exactas: pool grande por acción (lib/reactionPool.js).
// Solo clips de la acción EXACTA; lo "parecido" solo como último recurso.
// Los clips locales (Ellen + respaldo Yuta) entran SOLO si su categoría se
// llama igual que el comando (sin aproximaciones).
function localExactClips(action) {
  loadEllenAnimeJson();
  const a = Array.isArray(ELLEN_SFW?.[action]) ? ELLEN_SFW[action] : [];
  const entry = ANIME_FALLBACK_DATA[action];
  const b = entry && Array.isArray(entry.videos) ? entry.videos : [];
  return [...a, ...b].filter(Boolean);
}
const reactionPool = require("./lib/reactionPool").createReactionPool({
  localExact: localExactClips,
  log: () => {},
});
global.__esdeathReactionPool = reactionPool;

async function reactionCandidates(commandKey) {
  // Tope corto (2,5 s) para no frenar el envío; el pool se rellena solo.
  return reactionPool.exactCandidates(commandKey, 2500).catch(() => []);
}
async function reactionLastResort(commandKey) {
  return reactionPool.lastResortCandidates(commandKey, 2500).catch(() => []);
}

async function handleAnimeReaction(sock, msg, sender, from, commandKey) {
  const config = REACTION_COMMANDS[commandKey];
  if (!config) return false;
  // Igual que !setprimary: acepta tanto @mención como responder (citar) al
  // mensaje de la persona objetivo, en vez de exigir siempre una @mención.
  const mention = getMentionedJid(msg) || getQuotedParticipant(msg);
  if (config.needMention && !mention) {
    await sock.sendMessage(from, { text: `Debes mencionar (o responder) a alguien para usar *${settings.prefix}${commandKey}*.` });
    return true;
  }
  const senderTag = `@${sender.split("@")[0]}`;
  const mentions = [sender];
  let text = "";
  if (mention) {
    const targetTag = `@${mention.split("@")[0]}`;
    mentions.push(mention);
    text = `${config.emoji} ${senderTag} ${config.text} ${targetTag}`;
  } else {
    text = `${config.emoji} ${senderTag} ${config.text}`;
  }
  await reactToMessage(sock, msg, config.emoji);

  // Fuentes: Ellen-v5 (MP4 locales en lista) + Alyacore de respaldo.
  const alyKey =
    commandKey === "prenar" ? "cuddle" :
    commandKey === "comfort" ? "cuddle" :
    commandKey;

  // v2.6.222 · Pool exacto con anti-repetición larga (últimos 60 por
  // chat+acción). La API propia ya no entra siempre al sorteo: solo se usa
  // si no hubo ningún GIF exacto, y solo si devuelve la MISMA acción (antes,
  // para acciones que no conoce devolvía un abrazo).
  let sent = false;
  const recentKey = `${from}:${commandKey}`;
  const trySend = async (urls) => {
    for (const u of reactionPool.order(recentKey, urls).slice(0, 5)) {
      try {
        const buf = await downloadReactionClip(u);
        if (!buf || !buf.length) continue;
        const isImg = /\.(jpe?g|png|webp)(\?|$)/i.test(u);
        if (isImg) {
          await sock.sendMessage(from, { image: buf, caption: text, mentions });
        } else {
          await sock.sendMessage(from, {
            video: buf,
            gifPlayback: true,
            caption: text,
            mentions,
            mimetype: "video/mp4",
            fileLength: buf.length,
          });
        }
        reactionPool.remember(recentKey, u);
        return true;
      } catch (_) {}
    }
    return false;
  };

  // 1) GIF exacto del pool (APIs públicas + clips locales con el mismo nombre)
  sent = await trySend(await reactionCandidates(commandKey));
  // 2) API propia, solo si devuelve la misma acción
  if (!sent) {
    const own = await fetchAlyacoreInteraction(commandKey).catch(() => null);
    if (own) { await sendReactionMedia(sock, from, own, text, mentions); sent = true; }
  }
  // 3) Último recurso: acción parecida (solo si no hubo ni un GIF exacto)
  if (!sent) sent = await trySend(await reactionLastResort(commandKey));
  if (!sent && alyKey !== commandKey) {
    const own = await fetchAlyacoreInteraction(alyKey).catch(() => null);
    if (own) { await sendReactionMedia(sock, from, own, text, mentions); sent = true; }
  }
  // 4) Nada de nada: solo el texto (nunca un GIF de otra cosa)
  if (!sent) await sendReactionMedia(sock, from, null, text, mentions);
  return true;
}

// ════════════════════════════════════════════════════════════
//   LOGGER
// ════════════════════════════════════════════════════════════
// v2.6.87 · Consola ordenada: hora HH:MM:SS, etiqueta de ancho fijo (antes " OK " y
// " ERROR " tenían anchos distintos y el texto empezaba en columnas distintas) y las
// líneas extra de un mensaje multilínea quedan alineadas bajo el texto.
const _logTime = () => new Date().toTimeString().slice(0, 8);
const _logOut = (badge, color, m) => {
  const lines = String(m ?? "").split("\n");
  const pad = " ".repeat(8 + 1 + 7 + 1); // hora + espacio + etiqueta + espacio
  console.log(
    chalk.gray(_logTime()),
    badge,
    color(lines[0]) + lines.slice(1).map((l) => "\n" + pad + color(l)).join("")
  );
};
const log = {
  info:    (m) => _logOut(chalk.bgBlue.white.bold(" INFO  "),         chalk.white, m),
  success: (m) => _logOut(chalk.bgGreen.white.bold("  OK   "),        chalk.greenBright, m),
  warn:    (m) => _logOut(chalk.bgYellowBright.black.bold(" WARN  "), chalk.yellow, m),
  error:   (m) => _logOut(chalk.bgRed.white.bold(" ERROR "),          chalk.redBright, m),
};

// ════════════════════════════════════════════════════════════
//   NORMALIZACIÓN DE TELÉFONO
// ════════════════════════════════════════════════════════════
// Convierte texto ASCII a Unicode Sans-Serif Bold (𝗲𝘀𝘁𝗲 𝗲𝘀𝘁𝗶𝗹𝗼) — usado para
// unificar el "estilo de letras" del bot en encabezados de marca y títulos
// de sección del menú, sin depender de ningún font externo.
function toSansBold(str) {
  return String(str).replace(/[A-Za-z0-9]/g, (c) => {
    const code = c.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d5d4 + (code - 65));  // A-Z
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d5ee + (code - 97)); // a-z
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ec + (code - 48));  // 0-9
    return c;
  });
}

function normalizePhone(input) {
  let s = String(input).replace(/\D/g, "");
  if (!s) return "";
  if (s.startsWith("0")) s = s.replace(/^0+/, "");
  if (s.length === 10 && s.startsWith("3")) s = "57" + s;
  if (s.startsWith("52") && !s.startsWith("521") && s.length >= 12) s = "521" + s.slice(2);
  if (s.startsWith("54") && !s.startsWith("549") && s.length >= 11) s = "549" + s.slice(2);
  return s;
}

// ════════════════════════════════════════════════════════════
//   MENÚ DE VINCULACIÓN (síncrono, antes de iniciar el bot)
// ════════════════════════════════════════════════════════════
function clearSession() {
  try {
    const sessionDir = settings.baileys.authFolder;
    if (!fs.existsSync(sessionDir)) return;
    for (const file of fs.readdirSync(sessionDir)) {
      try { fs.unlinkSync(path.join(sessionDir, file)); } catch {}
    }
    log.warn("Sesión eliminada — reiniciando para vincular de nuevo...");
  } catch (e) {
    log.error(`clearSession → ${e?.message || e}`);
  }
}

// ════════════════════════════════════════════════════════════
//   SUB-BOTS — conexiones independientes (número vinculado
//   aparte del bot principal, cada uno con su propia sesión)
// ════════════════════════════════════════════════════════════
const subBots = {}; // { [phoneNumber]: { sock, authFolder, connected, isCode, ownerSock, ownerChatId, ownerMsg } }
// v2.6.182 · La IA lee este registro vivo (mismo conteo que !sublist).
global.__ESDEATH_SUBBOTS__ = subBots;
// BUG FIX: subBots[phoneNumber] se borra y se vuelve a crear DESDE CERO en
// cada reconexión (ver "delete subBots[phoneNumber]" antes de startSubBot en
// el handler de "close"), así que cualquier bandera guardada ahí adentro
// (hasNotifiedConnected, hasFollowedChannel) se perdía en cada reconexión —
// esto hacía que el aviso "Sub-bot vinculado y conectado correctamente" se
// repitiera una y otra vez con cada reconexión automática, en vez de una
// sola vez. Estas banderas ahora viven en un objeto aparte que SOLO se
// limpia cuando el sub-bot se desvincula de verdad (se borra su carpeta de
// sesión), no en cada reconexión.
const subBotConnectionFlags = {}; // { [phoneNumber]: { hasNotifiedConnected, hasFollowedChannel } }
let mainSock = null; // referencia al socket principal, usada en el apagado ordenado
const mainConflictGuard = require("./lib/sessionGuard").createConflictGuard();
// Límite de sub-bots automático (v2.6.77): se detectan la RAM y los
// núcleos del contenedor y de ahí salen el techo de memoria y el
// límite de sub-bots (ver lib/ramTier.js). SERVER_RAM_GB/SERVER_CPUS
// solo hacen falta si quieres fijar un dato a mano; si defines
// MAX_SUBBOTS (variable de entorno o config.js), ese valor manda.
const RAM_TIER = require("./lib/ramTier").getTier();
const MAX_SUBBOTS = (() => {
  const n = Math.floor(Number(process.env.MAX_SUBBOTS));
  if (Number.isFinite(n) && n >= 1) {
    console.log(`📦 Límite de sub-bots: ${n} (fijado manualmente con MAX_SUBBOTS)`);
    return n;
  }
  console.log(`📦 Límite de sub-bots: ${RAM_TIER.maxSubbots} (RAM ${RAM_TIER.ramGb} GB, detectada ${RAM_TIER.detectedGb.toFixed(2)} GB vía ${RAM_TIER.source}${RAM_TIER.bigServer ? " · servidor grande/Nodaroo detectado: cupo 300" : ""})`);
  return RAM_TIER.maxSubbots;
})();
const LINK_COOLDOWN_MS = 80_000; // 80s entre solicitudes de vinculación por usuario

// ── Códigos premium para vincular sub-bots (solo owner principal / Jinn) ──────
// v2.6.55 · La lógica vive en lib/premiumCodes.js (la web la usa también
// para canjear tokens en /pair): los tokens NUNCA vencen.
const {
  loadPremiumCodes, savePremiumCodes, normalizePremiumToken,
  validatePremiumCode, redeemPremiumCode, createPremiumCode,
} = require("./lib/premiumCodes");

function isPrimaryOwner(sender, settings, msg) {
  // Único owner (Jinn) — comandos "solo principal"
  const allowed = [
    settings.bot.ownerNumber,
  ]
    .filter(Boolean)
    .map((n) => bareNumber(n));
  if (!allowed.length) return false;
  const candidates = [
    sender,
    msg?.key?.participantPn,
    msg?.key?.participantAlt,
    msg?.key?.participantLid,
    ...extraSenderJids(msg),
  ]
    .filter(Boolean)
    .map((jid) => bareNumber(jid));
  return candidates.some((c) => allowed.includes(c));
}

/**
 * Opciones para las IAs: isOwner = true (Jinn verificado), "impostor"
 * (alguien dice ser Jinn sin serlo) o false (usuario normal).
 */
function aiOpts(sender, settings, msg, question) {
  if (isPrimaryOwner(sender, settings, msg)) return { isOwner: true };
  if (claimsToBeOwner(question)) {
    console.warn(`⚠️ Posible suplantación de Jinn por ${sender}: "${String(question).slice(0, 80)}"`);
    return { isOwner: "impostor" };
  }
  return { isOwner: false };
}


/** Solo el owner (Jinn). */
function isMainOwnerOnly(sender, settings, msg) {
  const main = bareNumber(settings.bot.ownerNumber);
  if (!main) return false;
  const candidates = [
    sender,
    msg?.key?.participantPn,
    msg?.key?.participantAlt,
    msg?.key?.participantLid,
    ...extraSenderJids(msg),
  ]
    .filter(Boolean)
    .map((jid) => bareNumber(jid));
  return candidates.includes(main);
}

/** Jinn — resuelve @lid vía metadata del grupo (mismo fix que isSocketOwner). */
async function isJinn(sock, sender, settings, msg, from) {
  const allowed = [
    settings.bot.ownerNumber,
  ]
    .filter(Boolean)
    .map((n) => bareNumber(n));
  if (!allowed.length) return false;
  const candidates = await resolveSenderCandidates(sock, sender, msg, from);
  return candidates.some((c) => allowed.includes(c));
}

// ════════════════════════════════════════════════════════════
//   BLOQUEO GLOBAL DE USUARIOS (solo Jinn)
//   El bot ignora por completo a quien esté en la lista:
//   no responde comandos ni mensajes. Persistente en data/.
// ════════════════════════════════════════════════════════════
const BLOCKED_USERS_FILE = path.join(APP_DATA_DIR, "blocked-users.json");
let _blockedUsersCache = null;

function loadBlockedUsers() {
  if (_blockedUsersCache) return _blockedUsersCache;
  try {
    if (!fs.existsSync(BLOCKED_USERS_FILE)) {
      _blockedUsersCache = { users: {} };
      return _blockedUsersCache;
    }
    const raw = JSON.parse(fs.readFileSync(BLOCKED_USERS_FILE, "utf8") || "{}");
    _blockedUsersCache = { users: raw.users && typeof raw.users === "object" ? raw.users : {} };
  } catch {
    _blockedUsersCache = { users: {} };
  }
  return _blockedUsersCache;
}

function saveBlockedUsers(data) {
  _blockedUsersCache = data;
  try {
    if (!fs.existsSync(APP_DATA_DIR)) fs.mkdirSync(APP_DATA_DIR, { recursive: true });
    fs.writeFileSync(BLOCKED_USERS_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    logError("saveBlockedUsers:", e);
  }
}

/** true si el número (bare) está bloqueado. Owners Jinn nunca quedan bloqueados de facto. */
function isUserBlocked(senderJid, msg) {
  const data = loadBlockedUsers();
  const candidates = [
    senderJid,
    msg?.key?.participantPn,
    msg?.key?.participantAlt,
    msg?.key?.participantLid,
    ...extraSenderJids(msg), // v2.6.73: __senderPn / remoteJidAlt en privados @lid
  ]
    .filter(Boolean)
    .map((j) => bareNumber(j));
  return candidates.some((c) => c && data.users[c]);
}

function blockUser(num, by, reason) {
  const key = bareNumber(num);
  if (!key) return false;
  const data = loadBlockedUsers();
  data.users[key] = {
    at: Date.now(),
    by: bareNumber(by) || String(by || ""),
    reason: String(reason || "").slice(0, 120) || null,
  };
  saveBlockedUsers(data);
  return true;
}

function unblockUser(num) {
  const key = bareNumber(num);
  if (!key) return false;
  const data = loadBlockedUsers();
  if (!data.users[key]) return false;
  delete data.users[key];
  saveBlockedUsers(data);
  return true;
}

function listBlockedUsers() {
  const data = loadBlockedUsers();
  return Object.entries(data.users || {}).map(([num, info]) => ({ num, ...(info || {}) }));
}

// (find/validate/redeem de tokens premium viven en lib/premiumCodes.js)


// ── Helpers de comandos nuevos (calc, rates, tts, etc.) ─────────────────────
function ratePercent(a, b, salt = "") {
  return Math.floor(Math.random() * 101);
}

function rateBar(pct) {
  const filled = Math.round(pct / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled);
}

const VERDAD_LIST = [
  "¿Cuál es tu mayor secreto?",
  "¿A quién del grupo le tienes envidia?",
  "¿Cuál fue tu peor cita?",
  "¿Qué es lo más vergonzoso que has hecho borracho/a?",
  "¿Quién te gusta del grupo?",
  "¿Mentiste alguna vez a tu mejor amigo?",
  "¿Cuál es tu miedo más ridículo?",
  "¿Qué harías si tuvieras 24h de invisibilidad?",
  "¿Cuál es tu mayor arrepentimiento?",
  "¿Alguna vez husmeaste el teléfono de alguien?",
  "¿Cuál es tu mayor flex?",
  "¿Qué es lo más raro que has comido?",
  "¿A quién salvarías primero del grupo en un apocalipsis?",
  "¿Cuál es tu canción vergonzosa favorita?",
  "¿Alguna vez te has enamorado de un personaje de anime?",
  "¿Qué mentira dices seguido?",
  "¿Cuál fue tu crush de la infancia?",
  "¿Qué es lo peor que has dicho en un audio?",
  "¿Prefieres perder el teléfono o la billetera?",
  "¿Qué secreto del grupo conoces y nadie más debería saber?",
];
const RETO_LIST = [
  "Manda un audio diciendo 'te amo' a un contacto al azar del grupo.",
  "Cambia tu foto de perfil por 10 minutos a algo ridículo.",
  "Escribe un estado vergonzoso y déjalo 5 minutos.",
  "Di el nombre de tu crush en el chat.",
  "Habla solo con emojis durante 5 mensajes.",
  "Pide perdón en público a alguien del grupo (aunque no sepas por qué).",
  "Manda un sticker random sin contexto.",
  "Cuenta un chiste malo ahora mismo.",
  "Imita a alguien del grupo en un audio.",
  "Di 3 cosas que te gustan de la persona que te mencionó.",
  "Envía un mensaje en mayúsculas gritando algo random.",
  "Haz un piropo a la siguiente persona que hable.",
  "Cambia tu nombre del grupo por 10 minutos.",
  "Manda un audio cantando 10 segundos de cualquier canción.",
  "Elige a alguien y dile por qué sería un buen villano.",
  "Publica un confesión anónima falsa (y muy absurda).",
  "Responde solo con preguntas durante 3 mensajes.",
  "Declara tu amor a Esdeath en un audio serio.",
  "Elige tu 'oponente final' del grupo y reta a un !dado.",
  "Escribe tu estado actual como si fueras un personaje de anime.",
];
const BOLA8 = [
  "Sí. Los fuertes no dudan.",
  "Esdeath lo aprueba. Adelante.",
  "El Imperio dice que sí.",
  "Sin duda. Congela tus temores y actúa.",
  "Puedes confiar en ello… si eres digno.",
  "Probablemente. No seas débil al ejecutarlo.",
  "Las señales del hielo apuntan a que sí.",
  "Respuesta confusa. Pregunta cuando seas más fuerte.",
  "Más tarde. Ahora tengo enemigos que congelar.",
  "Mejor no te lo diga… aún.",
  "No cuentes con ello. Los débiles fallan.",
  "Mi respuesta es no. Acepta tu destino.",
  "Muy dudoso. Como tu fuerza.",
  "Impossible. Ni el Imperio lo permitiría.",
  "Claro que no. Qué idea tan patética.",
  "Solo un débil preguntaría eso… pero sí.",
  "Mejor congela esa idea para siempre.",
  "Sí, definitivamente. Demuestra tu lealtad.",
  "El frío lo confirma: así será.",
  "Hazlo. O muere intentándolo.",
  "Las estrellas heladas dicen que sí.",
  "No. Y no insistas, soldado.",
  "Tal vez… si sobrevives al invierno.",
  "Esdeath ha hablado: afirmativo.",
  "Negativo. El Imperio no lo respalda.",
];

const WAIFU_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutos entre usos de !waifu por usuario

// ── Sub-bot "principal" por grupo ──
// Cuando el bot principal y uno o más sub-bots están en el mismo grupo, sin
// esto TODOS responderían al mismo comando. !setprimary (por grupo) elige
// cuál de ellos es el único que debe procesar comandos en ese grupo.
// Se guarda en db.js bajo el JID del grupo (clave "primaryBot" = número bare).
function getAllBotNumbers() {
  const nums = new Set(Object.keys(subBots));
  for (const entry of Object.values(subBots)) {
    if (entry?.realNumber) nums.add(entry.realNumber);
  }
  if (mainSock?.user?.id) nums.add(bareNumber(mainSock.user.id));
  return nums;
}

// BUG FIX: WhatsApp también le asigna un @lid al propio bot dentro de cada
// grupo (igual que a cualquier participante) — igual que ya se maneja en
// isBotAdmin() con [sock.user?.id, sock.user?.lid]. getAllBotNumbers() solo
// conocía el número real, así que si alguien mencionaba o citaba al bot
// principal (o a un sub-bot) usando su @lid en vez de su número real,
// !setprimary nunca lo reconocía. Este mapa traduce CUALQUIER identidad
// conocida de un bot (número real o @lid) a su número real canónico.
function getBotIdentityMap() {
  const map = new Map();
  const add = (sockRef, realNumberOverride) => {
    const real = realNumberOverride || bareNumber(sockRef?.user?.id);
    if (!real) return;
    map.set(real, real);
    if (sockRef?.user?.id) map.set(bareNumber(sockRef.user.id), real);
    if (sockRef?.user?.lid) map.set(bareNumber(sockRef.user.lid), real);
  };
  add(mainSock);
  for (const entry of Object.values(subBots)) {
    add(entry?.sock, entry?.realNumber);
  }
  return map;
}

// BUG FIX (!setprimary "no silencia a nadie"): getBotIdentityMap() resuelve
// TODO a un único número "canónico" antes de comparar. El problema es que
// esa resolución depende de que sock.user.lid esté disponible en el momento
// exacto en que se construye el mapa — si un bot todavía no lo tiene
// poblado (pasa seguido: Baileys lo completa async, o el grupo tiene la
// privacidad de números activada y groupMetadata().participants[].id
// devuelve el @lid en vez del número real al guardar el primario con
// !setprimary), el número guardado como "primario" queda en un formato
// (dígitos del @lid) que get(...) nunca vuelve a encontrar como clave más
// adelante → identityMap.get(rawGroupPrimary) da undefined → el número
// "primario" nunca coincide con nada en knownBotNumbers (que solo contiene
// números YA resueltos) → el filtro no se activa para NINGÚN bot y todos
// siguen respondiendo.
//
// Esta función evita ese único punto de falla: en vez de resolver a una
// forma canónica y comparar con "===", devuelve para cada bot conocido el
// CONJUNTO de todas sus identidades (número real + @lid si lo tiene), y la
// comparación de más abajo se hace por pertenencia a ese conjunto — así
// funciona sin importar en qué formato haya quedado guardado el primario.
function getBotIdentityRecords() {
  const records = [];
  const add = (sockRef, realNumberOverride) => {
    const real = realNumberOverride || bareNumber(sockRef?.user?.id);
    if (!real) return;
    const ids = new Set([real]);
    if (sockRef?.user?.id) ids.add(bareNumber(sockRef.user.id));
    if (sockRef?.user?.lid) ids.add(bareNumber(sockRef.user.lid));
    records.push({ real, ids, sock: sockRef || null });
  };
  add(mainSock);
  for (const entry of Object.values(subBots)) {
    add(entry?.sock, entry?.realNumber);
  }
  return records;
}

function getGroupPrimaryBot(groupJid) {
  return db.getSettings(groupJid)?.primaryBot || null;
}

// FIX (Ellen): además del número se guarda TODO lo que se sepa del bot
// primario (número real y @lid), para que el filtro lo reconozca aunque
// uno de los sockets todavía no tenga sock.user.lid poblado.
function getGroupPrimaryIds(groupJid) {
  const cfg = db.getSettings(groupJid) || {};
  const ids = new Set();
  if (cfg.primaryBot) ids.add(bareNumber(cfg.primaryBot));
  for (const x of cfg.primaryBotIds || []) if (x) ids.add(bareNumber(x));
  ids.delete("");
  return ids;
}

function setGroupPrimaryBot(groupJid, phoneNumber, extraIds) {
  db.setSettings(groupJid, "primaryBot", phoneNumber || null);
  const ids = phoneNumber
    ? Array.from(new Set([phoneNumber, ...(extraIds || [])].map(bareNumber).filter(Boolean)))
    : null;
  db.setSettings(groupJid, "primaryBotIds", ids);
}

// Completa las identidades de cada bot con lo que diga la metadata del grupo
// en caché (participants[].id/jid/lid/phoneNumber), sin pedir nada a WhatsApp.
function enrichRecordsWithGroupMeta(records, groupJid) {
  let meta = null;
  try { meta = require("./subbots-engine").getCachedGroupMeta(groupJid, { allowStale: true }); } catch (_) {}
  if (!meta) meta = _groupMetadataCache.get(groupJid)?.data || null;
  const parts = meta?.participants || [];
  if (!parts.length) return records;
  for (const r of records) {
    for (const p of parts) {
      const pIds = [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(bareNumber).filter(Boolean);
      if (pIds.some((id) => r.ids.has(id))) pIds.forEach((id) => r.ids.add(id));
    }
  }
  return records;
}

// ¿Este socket debe ceder el turno al bot primario del grupo (!setprimary)?
// Se usa tanto para comandos con prefijo como para la IA por mención
// ("Esdeath hola" sin prefijo), que antes se saltaba este filtro.
function yieldsToGroupPrimary(sock, groupJid) {
  try {
    const primaryIds = getGroupPrimaryIds(groupJid);
    if (!primaryIds.size) return false;
    const matches = (set) => Array.from(primaryIds).some((id) => set.has(id));
    const botRecords = enrichRecordsWithGroupMeta(getBotIdentityRecords(), groupJid);
    const ownRecord = botRecords.find((r) => r.sock === sock);
    const ownIds = new Set(ownRecord ? ownRecord.ids : []);
    try {
      for (const x of [sock.user?.id, sock.user?.lid, typeof getBotId === "function" ? getBotId(sock) : null]) {
        const n = bareNumber(x);
        if (n) ownIds.add(n);
      }
    } catch (_) {}
    // Yo soy el primario → siempre respondo
    if (matches(ownIds)) return false;
    // Solo cedo si el primario está ONLINE (socket abierto). Si el
    // primario está caído/desconectado, nadie cede: el grupo no se queda mudo.
    const primaryOnline = botRecords.some((r) => {
      if (!matches(r.ids)) return false;
      if (!r.sock || r.sock === sock) return false;
      try {
        const rs = r.sock.ws?.readyState;
        if (rs != null && rs !== 1) return false;
        if (r.sock.user?.id == null) return false;
      } catch (_) {
        return false;
      }
      return true;
    });
    return primaryOnline;
  } catch (_) {
    return false;
  }
}

// Sin primario, varios bots del mismo grupo reciben el mismo mensaje:
// solo el primero en reclamarlo responde a la mención por IA.
const __mentionClaims = new Map();
function claimMentionMessage(msgId) {
  if (!msgId) return true;
  const now = Date.now();
  if (__mentionClaims.size > 500) {
    for (const [k, t] of __mentionClaims) if (now - t > 60_000) __mentionClaims.delete(k);
  }
  if (__mentionClaims.has(msgId)) return false;
  __mentionClaims.set(msgId, now);
  return true;
}

// FIX (Ellen): !setprimary / !resetprimary deben ejecutarse UNA sola vez por
// mensaje aunque varios bots del grupo lo reciban.
const __primaryCmdClaims = new Map();
function claimPrimaryCmd(chat, msgId) {
  if (!msgId) return true;
  const key = `${chat}|${msgId}`;
  const now = Date.now();
  if (__primaryCmdClaims.size > 200) {
    for (const [k, t] of __primaryCmdClaims) if (now - t > 120_000) __primaryCmdClaims.delete(k);
  }
  if (__primaryCmdClaims.has(key)) return false;
  __primaryCmdClaims.set(key, now);
  return true;
}

// RENDIMIENTO (muchos sub-bots en el mismo grupo): cada socket recibe el
// MISMO mensaje. Las tareas "pasivas" (XP, contador, log, caché anti-delete,
// ver-una-vez) solo deben correr UNA vez por mensaje, no una vez por bot.
// Antes, con 20 bots en un grupo, cada mensaje se contaba/guardaba 20 veces.
const __passiveClaims = new Map();
// v2.6.178 · Claim PROPIO del contador de mensajes. Antes se usaba
// __firstSeen (claim pasivo tomado al entrar, antes de las puertas por
// socket: botOff, subGroupLocked, fromMe…): si el socket que reclamaba
// salía por una puerta, nadie contaba el mensaje, pero el socket que sí
// ejecutaba el comando contaba el comando → cmds > msgs (59 vs 262).
// Ahora reclama el primer socket que LLEGA al punto de conteo.
const __statClaims = new Map();
function claimStatMessage(chat, msgId) {
  if (!msgId) return true;
  const key = `${chat}|${msgId}`;
  const now = Date.now();
  if (__statClaims.size > 2000) {
    for (const [k, t] of __statClaims) if (now - t > 120_000) __statClaims.delete(k);
  }
  if (__statClaims.has(key)) return false;
  __statClaims.set(key, now);
  return true;
}
function claimPassiveMessage(chat, msgId) {
  if (!msgId) return true;
  const key = `${chat}|${msgId}`;
  const now = Date.now();
  if (__passiveClaims.size > 2000) {
    for (const [k, t] of __passiveClaims) if (now - t > 120_000) __passiveClaims.delete(k);
  }
  if (__passiveClaims.has(key)) return false;
  __passiveClaims.set(key, now);
  return true;
}

// v2.6.182 · Claim de handlers automáticos (AFK/mates/juegos), tomado en
// el punto de uso (tras botOff/opt-in) para que un socket apagado no queme
// el mensaje. TTL 10 min: cubre reentregas tardías del mismo id.
const __passiveActionClaim = require("./lib/messageGuard").createClaim(10 * 60_000);
function claimPassiveAction(chat, msgId, scope = "passive") {
  if (!msgId) return true;
  return __passiveActionClaim(`${scope}|${chat}|${msgId}`);
}
// Anti-privado: un solo aviso por usuario cada 10 min (antes avisaba en
// CADA mensaje privado, spam si la persona insistía).
const __antiPrivCooldown = require("./lib/messageGuard").createCooldown(10 * 60_000);


function subBotAuthFolder(phoneNumber) {
  const base = settings.baileys.subBotsFolder || "./auth_info_subbots";
  return path.join(base, phoneNumber);
}

/**
 * Guarda un banner de forma fiable.
 * 1) Intenta CDNs que el bot ya usa (StellarWA, EvoGB).
 * 2) Si fallan (p. ej. Cloudflare 403 en el viejo cdn.dix.lat), guarda en
 *    disco local data/banners/ y devuelve la ruta (el !menu la lee como buffer).
 */
async function uploadBannerToCDN(buffer, filename, mimetype) {
  const mime = mimetype || "image/jpeg";
  const name = filename || `banner_${Date.now()}.bin`;

  // --- 0) Permafrost CDN propio: los banners se guardan permanentes ---
  try {
    const pf = require("./lib/permafrostCdn");
    if (pf.enabled()) {
      const r = await pf.upload(buffer, mime, { filename: name, retention: "perm" });
      if (r?.url) return r.url;
    }
  } catch (e) {
    logError("[banner] Permafrost upload:", e?.message || e);
  }

  // --- 1) StellarWA nube ---
  try {
    const form = new globalThis.FormData();
    form.append("file", new globalThis.Blob([buffer], { type: mime }), name);
    const res = await globalThis.fetch("https://nube.stellarwa.xyz/upload", {
      method: "POST",
      body: form,
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const url = json?.url || json?.data?.url || json?.result?.url;
      if (url && /^https?:\/\//i.test(url)) return url;
    }
  } catch (e) {
    logError("[banner] StellarWA upload:", e?.message || e);
  }

  // --- 2) EvoGB ---
  try {
    const evoKey = settings.apis?.evogb || "";
    const form = new globalThis.FormData();
    form.append("file", new globalThis.Blob([buffer], { type: mime }), name);
    const res = await globalThis.fetch(`https://api.evogb.org/tools/upload?key=${evoKey}`, {
      method: "POST",
      body: form,
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const url = json?.url || json?.data?.url;
      if (url && /^https?:\/\//i.test(url)) return url;
    }
  } catch (e) {
    logError("[banner] EvoGB upload:", e?.message || e);
  }

  // --- 3) Fallback local (no depende de CDNs externos) ---
  const dataDir = path.isAbsolute(settings.storage?.dataDir || "")
    ? settings.storage.dataDir
    : path.join(process.cwd(), settings.storage?.dataDir || "data");
  const bannerDir = path.join(dataDir, "banners");
  fs.mkdirSync(bannerDir, { recursive: true });
  const safeName = String(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  const outPath = path.join(bannerDir, safeName);
  fs.writeFileSync(outPath, buffer);
  return outPath;
}

/** true si el valor de banner es una ruta local existente (no http). */
function isLocalBannerPath(value) {
  if (!value || typeof value !== "string") return false;
  if (/^https?:\/\//i.test(value)) return false;
  try {
    return fs.existsSync(value);
  } catch {
    return false;
  }
}

/** Buffer si es local; string URL si es remoto; null si falla. */
function resolveBannerMedia(bannerValue) {
  if (!bannerValue) return null;
  if (isLocalBannerPath(bannerValue)) {
    try {
      return fs.readFileSync(bannerValue);
    } catch (e) {
      logError("resolveBannerMedia local:", e?.message || e);
      return null;
    }
  }
  return bannerValue;
}

// ── Remini / HD (upscale de imágenes) ──
// Dos proveedores externos (EvoGB y StellarWA) con fallback automático entre
// ellos: si el primero falla (o el usuario pide uno específico con "1"/"2")
// se intenta con el otro. Usa fetch/FormData/Blob nativos de Node (18+) vía
// globalThis, igual que uploadBannerToCDN, para no sumar dependencias.
const REMINI_EVO_KEY = "";
const REMINI_STELLAR_KEY = "";
const REMINI_HUTAO_KEY = "proyectsV2"; // key de StellarWA usada por HuTao-Proyect, como 3er fallback
const REMINI_EVO_UPLOAD_API = "https://api.evogb.org/tools/upload";
const REMINI_STELLAR_UPLOAD_API = "https://nube.stellarwa.xyz/upload";
const REMINI_MAX_SIZE_MB = 45;

async function uploadForRemini(mediaBuffer, mime) {
  const ext = mime.split("/")[1]?.split(";")[0] || "jpg";

  // ---------- Permafrost (CDN propio, 1 día basta para el HD) ----------
  try {
    const pf = require("./lib/permafrostCdn");
    if (pf.enabled()) {
      const r = await pf.upload(mediaBuffer, mime, { filename: `image.${ext}`, retention: "1d" });
      if (r?.url) return r.url;
    }
  } catch (e) {
    logError("[Remini] Permafrost Upload Error:", e?.message || e);
  }

  // ---------- EvoGB ----------
  try {
    const form = new globalThis.FormData();
    const blob = new globalThis.Blob([mediaBuffer], { type: mime });
    form.append("file", blob, `image.${ext}`);

    const res = await globalThis.fetch(`${REMINI_EVO_UPLOAD_API}?key=${REMINI_EVO_KEY}`, {
      method: "POST",
      body: form,
    });

    if (res.ok) {
      const json = await res.json();
      if (json.status && json.url) return json.url;
    }
  } catch (e) {
    logError("[Remini] EvoGB Upload Error:", e.message);
  }

  // ---------- StellarWA ----------
  const form = new globalThis.FormData();
  const blob = new globalThis.Blob([mediaBuffer], { type: mime });
  form.append("file", blob, `image.${ext}`);

  const res = await globalThis.fetch(REMINI_STELLAR_UPLOAD_API, {
    method: "POST",
    body: form,
  });

  if (!res.ok) throw new Error("No se pudo subir la imagen.");

  const json = await res.json();
  if (!json.success || !json.file?.publicUrl) throw new Error("Respuesta inválida del servidor.");
  return json.file.publicUrl;
}

// HD vía ES-DEATH.API (POST /api/hd, multipart con campo "file").
// Respuesta: JSON { success, url?, data_uri?, engine, scale } (o directamente una imagen).
// upload=false para que responda rápido y devuelva la imagen en data_uri.
async function esdeathHdUpscale(mediaBuffer, mime, scale = 2) {
  const base = (process.env.ESDEATH_API_BASE || settings.apis.esdeathBase || "https://apiowo.vercel.app").replace(/\/$/, "");
  const key = process.env.ESDEATH_API_KEY || settings.apis.esdeathKey || "owner_80a9012df01c86f611910967a547f74c185cf39848f10e09";
  if (!key) throw new Error("Falta ESDEATH_API_KEY");
  const ext = mime.split("/")[1]?.split(";")[0] || "jpg";

  // 1er intento upload=false (más rápido, imagen en data_uri). Si la API no
  // devuelve imagen así, 2º intento upload=true (imagen en la URL del CDN).
  let lastError;
  for (const upload of ["false", "true"]) {
    const form = new globalThis.FormData();
    form.append("file", new globalThis.Blob([mediaBuffer], { type: mime }), `image.${ext}`);
    form.append("scale", String(scale));
    form.append("upload", upload);
    form.append("face_enhance", "false");

    const res = await globalThis.fetch(`${base}/api/hd`, {
      method: "POST",
      headers: { "x-api-key": key, Accept: "application/json,image/*" },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    const contentType = res.headers.get("content-type") || "";
    if (contentType.startsWith("image/")) {
      if (!res.ok) throw new Error(`Esdeath HD HTTP ${res.status}`);
      return { buffer: Buffer.from(await res.arrayBuffer()), engine: "esdeath" };
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.success === false) {
      // Error real de la API (key, scope, rate limit...): no tiene sentido reintentar.
      const e = json?.error;
      const msg = (typeof e === "string" ? e : e?.message || e?.code) || `HTTP ${res.status}`;
      throw new Error(`Esdeath HD: ${msg}`);
    }
    if (typeof json.data_uri === "string" && json.data_uri.includes("base64,")) {
      return { buffer: Buffer.from(json.data_uri.split("base64,")[1], "base64"), engine: json.engine || "esdeath" };
    }
    const imgUrl = json.url || json.cdn?.url || json.image || json.result;
    if (imgUrl) {
      const imgRes = await globalThis.fetch(imgUrl);
      if (!imgRes.ok) throw new Error(`No se pudo descargar el resultado HD: HTTP ${imgRes.status}`);
      return { buffer: Buffer.from(await imgRes.arrayBuffer()), engine: json.engine || "esdeath" };
    }
    lastError = new Error(`Esdeath HD no devolvió imagen: ${JSON.stringify(json).slice(0, 200)}`);
  }
  throw lastError;
}

function looksLikeImage(buf) {
  if (!buf || buf.length < 100) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8) return true; // jpeg
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // png
  return buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP";
}

async function processRemini(mediaBuffer, mime, option = "") {
  const size = mediaBuffer.length / (1024 * 1024);
  if (size > REMINI_MAX_SIZE_MB) {
    throw new Error(`La imagen supera el límite permitido (${REMINI_MAX_SIZE_MB} MB).`);
  }

  // Opciones: (nada) = Esdeath y luego respaldos · 1 = respaldo EvoGB primero ·
  // 2 = respaldo StellarWA primero · 3 = SOLO Esdeath (muestra su error real).
  // Esdeath SIEMPRE se intenta primero.
  const selected = option.includes("3") ? 3 : option.includes("2") ? 2 : option.includes("1") ? 1 : 0;
  const errors = [];

  // 1) ES-DEATH.API (principal): no necesita subir la imagen a un host externo.
  try {
    const scaleOpt = /\b4\b|x4/.test(option) ? 4 : 2;
    const out = await esdeathHdUpscale(mediaBuffer, mime, scaleOpt);
    if (!looksLikeImage(out.buffer)) throw new Error("Esdeath devolvió un archivo que no es imagen");
    return { buffer: out.buffer, url: null, method: `Esdeath (${out.engine})` };
  } catch (e) {
    logError("[Remini] Esdeath HD Error:", e.message);
    errors.push(`Esdeath: ${e.message}`);
    if (selected === 3) throw e; // pidió solo Esdeath: mostrar el error real
  }

  // 2) Respaldos (solo si Esdeath falló).
  let uploadedUrl;
  try {
    uploadedUrl = await uploadForRemini(mediaBuffer, mime);
  } catch (e) {
    errors.push(`Subida: ${e.message}`);
    throw new Error(`Ninguna API pudo mejorar la imagen.\n${errors.join("\n")}`.slice(0, 400));
  }

  const backups = [
    { name: "EvoGB", url: `https://api.evogb.org/tools/upscale?method=url&url=${encodeURIComponent(uploadedUrl)}&key=${REMINI_EVO_KEY}` },
    { name: "StellarWA", url: `https://api.stellarwa.xyz/tools/upscale?method=url&url=${encodeURIComponent(uploadedUrl)}&scale=4&key=${REMINI_STELLAR_KEY}` },
    // 3er respaldo: mismo endpoint de StellarWA con la key de HuTao-Proyect por si la propia se queda sin cuota
    { name: "StellarWA (HuTao)", url: `https://api.stellarwa.xyz/tools/upscale?method=url&url=${encodeURIComponent(uploadedUrl)}&scale=4&key=${REMINI_HUTAO_KEY}` },
  ];
  const ordered = selected === 2 ? [backups[1], backups[2], backups[0]] : backups; // 2 = Stellar primero

  for (const api of ordered) {
    try {
      const res = await globalThis.fetch(api.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!looksLikeImage(buf)) throw new Error("respuesta no es una imagen");
      return { buffer: buf, url: uploadedUrl, method: api.name };
    } catch (e) {
      logError(`[Remini] ${api.name} Upscale Error:`, e.message);
      errors.push(`${api.name}: ${e.message}`);
    }
  }

  throw new Error(`Ninguna API pudo mejorar la imagen.\n${errors.join("\n")}`.slice(0, 400));
}

// Envía un mensaje con el botón nativo "Copiar código" de WhatsApp (cta_copy),
// para que el código de vinculación se copie al portapapeles con un toque en
// vez de tener que seleccionar el texto a mano. Si la versión de WhatsApp o
// de Baileys no soporta el botón, cae automáticamente a un mensaje de texto normal.
async function sendCopyableCode(sock, jid, { body, footer, code, quoted } = {}) {
  // v2.6.86 · UN solo mensaje de texto con el código (legible en móvil y PC).
  const plain = [body, code ? `\n\n\`\`\`\n${code}\n\`\`\`` : "", footer ? `\n${footer}` : ""]
    .filter(Boolean)
    .join("");
  return sock.sendMessage(jid, { text: plain || String(code || "") }, quoted ? { quoted } : {});
}

// v2.6.76 · Envía una lista tocable como botón nativo single_select
// (interactiveMessage + nativeFlowMessage), igual que sendCopyableCode.
// La 2.6.72 la mandaba como listMessage clásico vía proto+relayMessage y
// en vivo (ByteNode, 2026-12-02) WhatsApp no lo mostró: relayMessage no
// lanza error, el menú decía "Toca Ver categorías" y no había botón.
// El fork convertía el atajo { buttonText, sections } a single_select
// moderno; aquí se arma ese mismo formato a mano, con el nodo biz que
// WhatsApp espera para los mensajes interactivos.
// list: { text, title, buttonText, footer, sections }
async function sendListMessage(sock, jid, list) {
  // v2.6.86 · Compatibilidad multi-dispositivo:
  // 1) interactive SIN viewOnce (mejor en PC/Web y apps recientes)
  // 2) si falla, interactive CON viewOnce (algunos móviles viejos)
  // 3) si ambos fallan, UN solo texto numerado (siempre legible)
  // No se puede forzar el botón en todos los clientes: WhatsApp Desktop
  // y algunas versiones Web no pintan nativeFlow; eso es límite de Meta.
  const sections = (list.sections || []).map((s) => ({
    title: s.title || "",
    rows: (s.rows || []).map((r) => ({
      header: "",
      title: r.title || "",
      description: r.description || "",
      id: r.rowId || r.id || "",
    })),
  }));
  const interactivePayload = {
    messageContextInfo: { deviceListMetadataVersion: 2, deviceListMetadata: {} },
    interactiveMessage: proto.Message.InteractiveMessage.create({
      header: proto.Message.InteractiveMessage.Header.create({ title: list.title || "" }),
      body: proto.Message.InteractiveMessage.Body.create({ text: list.text || "" }),
      footer: proto.Message.InteractiveMessage.Footer.create({ text: list.footer || "" }),
      nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
        buttons: [
          {
            name: "single_select",
            buttonParamsJson: JSON.stringify({
              title: list.buttonText || "Ver",
              sections,
            }),
          },
        ],
      }),
    }),
  };
  const bizNodes = [
    {
      tag: "biz",
      attrs: {},
      content: [
        {
          tag: "interactive",
          attrs: { type: "native_flow", v: "1" },
          content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }],
        },
      ],
    },
  ];
  const tryRelay = async (content) => {
    const waMsg = generateWAMessageFromContent(jid, content, { userJid: sock.user?.id });
    await sock.relayMessage(jid, waMsg.message, {
      messageId: waMsg.key.id,
      additionalNodes: bizNodes,
    });
    return waMsg;
  };
  // 1) Sin viewOnce (armado manual: el que respondió en vivo)
  if (String(process.env.MENU_LIST_MODE || "").toLowerCase() !== "native") {
    try {
      return await tryRelay(interactivePayload);
    } catch (e1) {
      logError("sendListMessage sin viewOnce:", e1);
    }
  }
  // 1b) v2.6.92 · Atajo nativo del fork como RESPALDO: en la prueba
  //     en vivo (!probarbotones, 2026-12-05) el toque de la lista
  //     nativa (A) no volvió reconocido y el armado manual (B) sí,
  //     así que el manual manda primero. MENU_LIST_MODE=native fuerza
  //     el atajo primero; =manual lo salta del todo.
  try {
    if (String(process.env.MENU_LIST_MODE || "").toLowerCase() !== "manual") {
      return await sock.sendMessage(jid, {
        text: list.text || "",
        title: list.title || "",
        footer: list.footer || "",
        buttonText: list.buttonText || "Ver",
        sections: (list.sections || []).map((sec) => ({
          title: sec.title || "",
          rows: (sec.rows || []).map((r) => ({
            title: r.title || "",
            description: r.description || "",
            id: r.rowId || r.id || "",
          })),
        })),
      });
    }
  } catch (e0) {
    logError("sendListMessage nativo (fork):", e0);
  }
  // 2) Con viewOnce
  try {
    return await tryRelay({ viewOnceMessage: { message: interactivePayload } });
  } catch (e2) {
    logError("sendListMessage con viewOnce:", e2);
  }
  // 3) Texto plano (1 mensaje) — PC / clientes que no pintan botones
  const lines = [];
  if (list.title) lines.push(`*${list.title}*`);
  if (list.text) lines.push(list.text);
  let n = 1;
  for (const s of list.sections || []) {
    if (s.title) lines.push(`\n*${s.title}*`);
    for (const r of s.rows || []) {
      const desc = r.description ? ` — ${r.description}` : "";
      lines.push(`${n}. ${r.title || ""}${desc}`);
      n += 1;
    }
  }
  if (list.footer) lines.push(`\n_${list.footer}_`);
  lines.push("\n_Escribe el número o usa el comando indicado._");
  return sock.sendMessage(jid, { text: lines.filter(Boolean).join("\n") });
}

// ════════════════════════════════════════════════════════════
//   MOTOR DE SUB-BOTS (subbots-engine.js, portado de HuTao-Proyect)
//   ────────────────────────────────────────────────────────
//   Las funciones de abajo son wrappers delgados: la lógica real
//   de reconexión, pairing code, etc. vive en subbots-engine.js
//   (arquitectura de HuTao-Proyect: sin watchdog ni backoff,
//   reintento simple a los 3s ante cualquier corte que no sea
//   logout real). Aquí solo se
//   conecta ese motor con el resto de Esdeath-bot (handler de
//   mensajes, branding, permisos, notificaciones al owner) y se
//   mantiene actualizado el objeto `subBots` en memoria, del que
//   depende el resto del archivo (isSocketOwner, resolveConfigTarget,
//   getAllBotNumbers, getBotIdentityMap, comandos !bots/!sublist, etc.)
// ════════════════════════════════════════════════════════════

// v2.6.57 · Aviso de conflictos AGREGADO (lib/conflictDigest.js): los
// conflictos que llegan juntos salen en UN solo mensaje a Jinn, 90 s
// después del último (con tope de 15 min). Cada note rearma el timer, así
// la ráfaga entera sale junta. El digest vive en global para que lo usen
// tanto onSessionConflict (subs) como el aviso del bot principal.
function scheduleConflictDigestFlush() {
  try {
    const digest = global.__esdeathConflictDigest;
    if (!digest) return;
    if (global.__esdeathConflictFlushTimer) {
      clearTimeout(global.__esdeathConflictFlushTimer);
      global.__esdeathConflictFlushTimer = null;
    }
    const wait = digest.dueIn();
    global.__esdeathConflictFlushTimer = setTimeout(() => {
      global.__esdeathConflictFlushTimer = null;
      try {
        const out = digest.flush();
        if (!out) return;
        // v2.6.59 · El resumen de conflictos pasa por el mismo hook que el
        // resto de avisos al owner (kind "conflict"): con el filtro activo
        // no llega al PV, solo queda en log.
        const notify = global.__esdeathNotifyOwner;
        if (typeof notify !== "function") return;
        notify(out.text, "conflict")
          .catch((e) => log.error(`No pude avisar al owner del resumen de conflictos → ${e?.message || e}`));
      } catch (e) { log.error(`flushConflictDigest → ${e?.message || e}`); }
    }, Math.max(0, wait)).unref?.();
  } catch (e) { log.error(`scheduleConflictDigestFlush → ${e?.message || e}`); }
}

subbotsEngine.init({
  subBotsFolder: settings.baileys.subBotsFolder || "./auth_info_subbots",
  registryFile: path.join(APP_DATA_DIR, "subbots.json"),
  browser: settings.baileys.browser,
  getBaileysVersion,

  // El "handler" del motor recibe (sock, singleMessage); lo adaptamos a
  // la firma que ya espera handleMessages(sock, { messages, type }).
  handler: async (subSock, message, type) => {
    // v2.6.182 · Pasar el tipo real: antes todo se convertía a "notify" y
    // los append (sync/historial al reconectar) re-ejecutaban comandos viejos.
    await handleMessages(subSock, { messages: [message], type: type || "notify" });
  },

  onLog: (level, text) => {
    if (level === "error") log.error(text);
    else if (level === "warn") log.warn(text);
    else if (level === "success") log.success(text);
    else log.info(text);
  },

  // Le permite al motor rechazar que un sub-bot reporte, por error, el
  // mismo número que el bot principal (sesión mal vinculada, credenciales
  // cruzadas, etc.), en vez de dejar que corrompa el registro de sub-bots.
  getMainBotNumber: () => (mainSock ? bareNumber(getBotId(mainSock)) : null),

  // v2.6.54 · El motor pregunta si un sub es premium para aplicar
  // "siempre online y primero" (sin apagado por inactividad/RAM, arranque
  // primero, reconexión en 1 s, cola mayor). Sin esto, todo es como antes.
  isPremium: (num) => {
    try { return isSubBotPremium(num); } catch { return false; }
  },

  // Un sub-bot se vinculó pero nunca llegó a conectar tras pedir el código
  // (usuario no lo introdujo a tiempo, etc.) — el motor ya limpió su
  // registro solo; si tenemos cómo avisarle al owner, se lo decimos.
  onCleanupTimeout: async (phoneNumber, options) => {
    const entry = subBots[phoneNumber];
    delete subBots[phoneNumber];
    const ownerSock = options.ownerSock || entry?.ownerSock;
    const ownerChatId = options.ownerChatId || entry?.ownerChatId;
    if (ownerSock && ownerChatId) {
      try {
        await ownerSock.sendMessage(ownerChatId, {
          text: `⌛ El sub-bot *${phoneNumber}* nunca se conectó tras pedir el código (expiró) — puedes intentar vincularlo de nuevo con *${settings.prefix}code*.`,
        });
      } catch {}
    }
  },

  // Justo al crear el socket (antes de que conecte): aplicar branding y
  // reflejarlo en el objeto subBots en memoria para que el resto del
  // archivo pueda leer subBots[phoneNumber].sock de inmediato.
  onSocketCreated: (phoneNumber, subSock, options) => {
    applyEsdeathBranding(subSock);
    watchSubTimelock(phoneNumber, subSock); // v2.6.227
    // Sub-bots también deben reaccionar a entradas/salidas del grupo.
    // Antes solo el bot principal tenía group-participants.update →
    // si el socket del grupo era un sub-bot, !welcome on no hacía nada.
    attachGroupParticipantsHandler(subSock);
    subBots[phoneNumber] = {
      ...(subBots[phoneNumber] || {}),
      sock: subSock,
      authFolder: subbotsEngine.createSubBotDirectory(phoneNumber),
      connected: false,
      isCode: options.isCode !== false,
      premium: Boolean((subBots[phoneNumber] || {}).premium) || isSubBotPremium(phoneNumber),
      ownerSock: options.ownerSock || subBots[phoneNumber]?.ownerSock || null,
      ownerChatId: options.ownerChatId || subBots[phoneNumber]?.ownerChatId || null,
      ownerMsg: options.ownerMsg || subBots[phoneNumber]?.ownerMsg || null,
    };
  },

  // Al conectar de verdad: actualizar el objeto en memoria, avisar al
  // owner (solo la primera vez) de que ya quedó activo, y seguir el canal
  // oficial. Antes se dejaba el sub-bot Desactivado por defecto (botOff)
  // y había que prenderlo a mano con !bot on; ahora arranca activo.
  onConnected: async (phoneNumber, subSock, options) => {
    const entry = subBots[phoneNumber] || {};
    entry.sock = subSock;
    entry.connected = true;
    entry.realNumber = bareNumber(subSock.user?.id) || phoneNumber;
    // Momento de esta conexión (lo muestra !sublist como "conectado hace Xh").
    entry.connectedAt = Date.now();
    subBots[phoneNumber] = entry;

    // BUG FIX: antes esta bandera se marcaba en true ACÁ, antes de siquiera
    // intentar mandar el mensaje de abajo. Si el envío fallaba (algo común
    // justo después de "open", con la sesión todavía terminando de
    // asentarse), el error solo se logueaba en consola y la bandera ya
    // había quedado en true — así que nunca se volvía a intentar, ni en la
    // siguiente reconexión. Ahora solo se marca DESPUÉS de un envío exitoso
    // (ver más abajo, tras el try/catch con reintento).
    const yaHabiaNotificado = subBotConnectionFlags[phoneNumber]?.hasNotifiedConnected;

    try { db.setSettings(`${phoneNumber}@s.whatsapp.net`, "type", "Sub"); } catch {}

    try {
      const realBotId = `${entry.realNumber || phoneNumber}@s.whatsapp.net`;
      const existingCfg = db.getSettings(realBotId) || {};
      if (entry.ownerChatId && !existingCfg.linkedOwner) {
        db.setSettings(realBotId, "linkedOwner", entry.ownerChatId);
      }
      // El modo opt-in se marcó con el número pedido en !code; si el número
      // real resultó distinto, copiarlo a la clave real.
      const phoneCfg = db.getSettings(`${phoneNumber}@s.whatsapp.net`) || {};
      if (phoneCfg.subGroupMode && !existingCfg.subGroupMode && realBotId !== `${phoneNumber}@s.whatsapp.net`) {
        db.setSettings(realBotId, "subGroupMode", phoneCfg.subGroupMode);
      }
    } catch {}

    // v2.6.227 · Una sola vez por sub-bot (anotado en data/), en cola espaciada.
    requestChannelFollow(phoneNumber, subSock);

    const _optIn = subUsesOptIn(subSock);
    // Sub-bot vinculado desde el panel web (sin chat del dueño): el aviso
    // se manda al propio número vinculado, desde el sub-bot.
    if (!yaHabiaNotificado && _optIn && !(entry.ownerSock && entry.ownerChatId)) {
      setTimeout(() => {
        subSock.sendMessage(`${entry.realNumber || phoneNumber}@s.whatsapp.net`, { text: buildSubOptInWarning(phoneNumber) })
          .then(() => { subBotConnectionFlags[phoneNumber] = { ...subBotConnectionFlags[phoneNumber], hasNotifiedConnected: true }; })
          .catch((e) => log.error(`Sub-bot ${phoneNumber}: no pude mandar el aviso de grupos → ${e?.message || e}`));
      }, 3000);
    }
    if (!yaHabiaNotificado && entry.ownerSock && entry.ownerChatId) {
      const textoAviso = _optIn
        ? buildSubOptInWarning(phoneNumber)
        : `✅ Sub-bot *${phoneNumber}* vinculado y conectado correctamente.\n\n` +
          `🟢 Ya está *Activado* y respondiendo comandos. Puedes desactivarlo cuando quieras con *${settings.prefix}bot off*.` +
          (() => { const l = require("./lib/hostCredit").hostReferralLine(); return l ? `\n\n${l}` : ""; })();

      // Pequeño margen antes del primer intento: justo tras "open" la sesión
      // (prekeys/contactos) a veces todavía no terminó de asentarse y el
      // primer sendMessage puede fallar o quedarse colgado en silencio.
      await delay(1500);

      const intentarEnviar = () => entry.ownerSock.sendMessage(entry.ownerChatId, { text: textoAviso });

      try {
        await intentarEnviar();
        subBotConnectionFlags[phoneNumber] = { ...subBotConnectionFlags[phoneNumber], hasNotifiedConnected: true };
      } catch (err) {
        log.error(`Sub-bot ${phoneNumber}: se conectó pero no pude avisarle al owner (intento 1) → ${err?.message || err}`);
        // Un solo reintento tras una pausa mayor: cubre el caso típico de
        // que el fallo haya sido transitorio (sesión aún sincronizando).
        // Si este también falla, la bandera queda SIN marcar (a diferencia
        // de antes) para que el próximo "open" (reconexión) lo reintente.
        await delay(4000);
        try {
          await intentarEnviar();
          subBotConnectionFlags[phoneNumber] = { ...subBotConnectionFlags[phoneNumber], hasNotifiedConnected: true };
        } catch (err2) {
          log.error(`Sub-bot ${phoneNumber}: se conectó pero no pude avisarle al owner (intento 2) → ${err2?.message || err2}`);
        }
      }
    }
  },

  onDisconnected: (phoneNumber) => {
    if (subBots[phoneNumber]) subBots[phoneNumber].connected = false;
  },

  // Otra copia del bot está usando la sesión de este sub-bot (ver lib/sessionGuard.js).
  // v2.6.57 · El aviso pasa por el digest agregado (lib/conflictDigest.js):
  // varios subs en conflicto en pocos minutos salen en UN solo mensaje a
  // Jinn, en vez de un aviso por sub. Se mantiene el tope de 1 aviso por
  // sub-bot cada 2 h.
  onSessionConflict: (phoneNumber, count, info) => {
    try {
      global.__esdeathConflictNotice = global.__esdeathConflictNotice || {};
      const last = global.__esdeathConflictNotice[phoneNumber] || 0;
      if (Date.now() - last < 2 * 60 * 60 * 1000) return;
      global.__esdeathConflictNotice[phoneNumber] = Date.now();
      const owner = formatOwnerNumber(Array.isArray(settings.bot.ownerNumber) ? settings.bot.ownerNumber[0] : settings.bot.ownerNumber);
      if (!mainSock || !owner) return;
      const { createConflictDigest } = require("./lib/conflictDigest");
      const digest = (global.__esdeathConflictDigest ||= createConflictDigest());
      digest.note(`sub-bot ${phoneNumber}`, count, Date.now(), info?.pauseMs);
      scheduleConflictDigestFlush();
    } catch (e) { log.error(`onSessionConflict → ${e?.message || e}`); }
  },

  // El socket se llegó a crear (onSocketCreated ya guardó subBots[number])
  // pero initializeSubBot() falló después (ej. requestPairingCode) antes
  // de conectar de verdad. Sin esto, ese número quedaba como entrada
  // "fantasma" en subBots para siempre: !code lo veía como "ya existe" y
  // MAX_SUBBOTS lo seguía contando aunque nunca hubiera llegado a conectar.
  onInitFailed: (phoneNumber) => {
    delete subBots[phoneNumber];
    delete subBotConnectionFlags[phoneNumber];
  },

  // Se agotaron los reintentos de reconexión seguidos (ver MAX_RECONNECT_ATTEMPTS
  // en subbots-engine.js). La sesión se conserva (a diferencia de onLoggedOut),
  // así que el owner puede reanudarlo con !restartbot cuando quiera.
  onGiveUp: async (phoneNumber, options) => {
    if (subBots[phoneNumber]) subBots[phoneNumber].connected = false;
    const ownerSock = options?.ownerSock || subBots[phoneNumber]?.ownerSock;
    const ownerChatId = options?.ownerChatId;
    if (ownerSock && ownerChatId) {
      try {
        await ownerSock.sendMessage(ownerChatId, {
          text:
            `⚠️ El sub-bot *${phoneNumber}* no logró reconectar tras varios intentos y quedó *detenido*.\n\n` +
            `La sesión sigue guardada — usa *${settings.prefix}restartbot ${phoneNumber}* para reintentar cuando quieras.`,
        });
      } catch {}
    }
  },

  // El motor decidió que esta sesión ya no se puede recuperar (logout real
  // desde el teléfono, etc.): limpiar todo rastro en memoria y avisar.
  onLoggedOut: async (phoneNumber) => {
    const entry = subBots[phoneNumber];
    delete subBots[phoneNumber];
    delete subBotConnectionFlags[phoneNumber];
    try {
      if (entry?.ownerSock && entry?.ownerChatId) {
        await entry.ownerSock.sendMessage(entry.ownerChatId, {
          text: `⚠️ El sub-bot *${phoneNumber}* se desvinculó. Vuelve a usar *${settings.prefix}code* para generar un nuevo enlace.`,
        });
      }
    } catch {}
  },
});

// Panel web: generador de pairing code (mismo proceso)
try {
  const { attachPairHandler } = require("./lib/webPanel");
  attachPairHandler(subbotsEngine, () => mainSock, { markPremium: markSubBotPremium });
  log.info("❄️ Panel web: pair handler conectado al motor de sub-bots");
} catch (e) {
  log.warn("Panel web pair handler no disponible: " + (e && e.message ? e.message : e));
}

// Arranca (o pide el código de) un sub-bot. Delgado sobre
// subbotsEngine.initializeSubBot — ver subbots-engine.js.
async function startSubBot(phoneNumber, ownerSock, ownerChatId, ownerMsg, isCode = true, replyChatId = null) {
  if (subBots[phoneNumber]?.sock) {
    throw new Error(`Ya existe un sub-bot activo o en proceso para ${phoneNumber}.`);
  }

  // El código se envía al chat donde se pidió el comando (replyChatId).
  // Si no se pasa explícitamente, se cae al PV del owner (ownerChatId) como antes.
  const targetChatId = replyChatId || ownerChatId;

  const result = await subbotsEngine.initializeSubBot(phoneNumber, {
    generatePairingCode: isCode,
    phoneNumber,
    replyChatId: targetChatId,
    subbotOwner: ownerChatId || phoneNumber,
    ownerSock,
    ownerChatId,
    ownerMsg,
    isCode,
  });

  if (!result) {
    throw new Error("No se pudo inicializar el sub-bot (revisa los logs del servidor).");
  }

  // Con generatePairingCode=true, el motor devuelve { sock, pairingCode }.
  const subSock = result.sock || result;
  const pairingCode = result.pairingCode;

  if (isCode && pairingCode) {
    const formatted = pairingCode.match(/.{1,4}/g)?.join("-") || pairingCode;
    // BUG FIX: el mensaje con botón nativo "📋 Copiar código"
    // (interactiveMessage + nativeFlowMessage vía sendCopyableCode) se
    // mandaba sin lanzar ningún error (relayMessage no fallaba), pero
    // WhatsApp lo descartaba en silencio del lado del cliente — patrón ya
    // documentado en este archivo para otros intentos con metadata "no
    // estándar" (ver el comentario sobre forwardedNewsletterMessageInfo más
    // arriba). Se vuelve a texto plano simple (mismo enfoque que usa
    // ELYMAS-bot en su plugins/subbots/code.js: un solo sock.sendMessage
    // con el código y los pasos), que sí se entrega de forma confiable
    // tanto en grupos como en privado.
    const linkText =
      `「 ❄️ ${toSansBold("ESDEATH")} ⚔️ 」\n` +
      `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
      `🔐 ${toSansBold("CÓDIGO DE VINCULACIÓN")}\n\n` +
      `*${formatted}*\n\n` +
      `📱 En el teléfono *${phoneNumber}* realiza lo siguiente:\n\n` +
      `1️⃣ Abre *WhatsApp*\n` +
      `2️⃣ Ve a *Ajustes*\n` +
      `3️⃣ Entra en *Dispositivos vinculados*\n` +
      `4️⃣ Pulsa *Vincular un dispositivo*\n` +
      `5️⃣ Selecciona *Vincular con el número de teléfono*\n` +
      `6️⃣ Introduce el código (ver mensaje siguiente 👇)\n\n` +
      `⚠️ El código puede tardar unos segundos en funcionar.\n` +
      `↩️ En caso de que no funcione la vinculación, intenta con el número de teléfono, incluyendo el código de país *sin el +*. Así (ejemplo): *${settings.prefix}code 5354185002*\n\n` +
      `❄️ Ambos mensajes se autodestruyen en 60s ⚔️`;
    try {
      const codeMsg = await ownerSock.sendMessage(
        targetChatId,
        { text: linkText },
        { quoted: ownerMsg, skipEsdeathBrand: true }
      );
      // Segundo mensaje: SOLO el código, sin nada más alrededor. Mantener
      // presionado y "Copiar" queda a un toque, sin depender del botón
      // interactivo nativo que WhatsApp descarta en cuentas no-Business.
      const plainCodeMsg = await ownerSock.sendMessage(
        targetChatId,
        { text: formatted },
        { skipEsdeathBrand: true }
      );
      setTimeout(() => {
        ownerSock.sendMessage(targetChatId, { delete: codeMsg.key }).catch(() => {});
        ownerSock.sendMessage(targetChatId, { delete: plainCodeMsg.key }).catch(() => {});
      }, 60_000);
    } catch (error) {
      logError(`Sub-bot ${phoneNumber}: error enviando el código:`, error);
    }
  } else if (isCode && !pairingCode) {
    try {
      await ownerSock.sendMessage(targetChatId, {
        text: `❌ No se pudo generar el código para el sub-bot *${phoneNumber}*. Intenta de nuevo en unos segundos.`,
      }, { quoted: ownerMsg });
    } catch {}
  }

  return subSock;
}

// Detiene un sub-bot y borra su sesión (unlink completo). Delgado sobre
// subbotsEngine.stopSubBot + removeSubBot.
//
// BUG FIX: antes stopSubBot(phoneNumber) [cierre del socket, async] y
// removeSubBot(phoneNumber) [borra la carpeta con fs.rmSync, síncrono] se
// disparaban en paralelo sin esperar el uno al otro. Cerrar un WebSocket
// no es instantáneo, así que en esa ventana la carpeta ya estaba borrada
// mientras el socket seguía técnicamente vivo. Si en ese momento Baileys
// emitía un último "creds.update" (algo que hace al cerrar, para guardar
// el estado final), saveCreds intentaba escribir en una carpeta
// inexistente → ENOENT sin capturar → unhandledRejection → caída de TODO
// el proceso (bot principal incluido), no solo del sub-bot. Esto coincide
// con el patrón visto en logs: el mismo ENOENT repitiéndose cada ~30s
// durante horas para un sub-bot ya eliminado.
//
// Ahora se encadena con .then/.finally para garantizar que removeSubBot()
// (el borrado) solo corra después de que el cierre del socket haya
// terminado (o fallado) — nunca en paralelo. La función sigue siendo
// "fire and forget" de cara a quien la llama (no se agregó await en los
// call sites), solo se corrigió el orden interno.
function stopSubBot(phoneNumber) {
  const entry = subBots[phoneNumber];
  if (!entry) return false;
  subbotsEngine
    .stopSubBot(phoneNumber)
    .catch(() => {})
    .finally(() => subbotsEngine.removeSubBot(phoneNumber));
  delete subBots[phoneNumber];
  delete subBotConnectionFlags[phoneNumber];
  return true;
}

// ════════════════════════════════════════════════════════════
//   AUTO-CARGA DE SUB-BOTS YA VINCULADOS
//   Al iniciar, reconecta cualquier sesión que ya tenga
//   creds.json (vinculada previamente fuera de Railway, ej.
//   desde Termux, y luego importada con !importsub).
//   No requiere nuevo código de vinculación, así que no choca
//   con el bloqueo de WhatsApp a IPs de datacenter.
//   Delgado sobre subbotsEngine.initializeAllSubBots().
// ════════════════════════════════════════════════════════════
async function loadExistingSubBots(ownerSock) {
  await subbotsEngine.initializeAllSubBots({ ownerSock, isCode: false });
}

let opcion = "2";
let phoneNumber = "";

// Pide el número por consola cada vez que hace falta vincular.
// Sustituye al antiguo número fijo (DEFAULT_PAIRING_NUMBER) que siempre
// era el mismo.
function askPhoneNumber() {
  const readline = require("readline");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const question = (q) => new Promise((resolve) => rl.question(q, resolve));
  return (async () => {
    let answer = "";
    while (!normalizePhone(answer)) {
      answer = await question(chalk.cyanBright("  📱 Ingresa el número de WhatsApp a vincular (con código de país, sin +): "));
      if (!normalizePhone(answer)) console.log(chalk.red("  Número inválido, intenta de nuevo."));
    }
    rl.close();
    return normalizePhone(answer);
  })();
}

async function chooseLinkMethod() {
  const credsPath = path.join(settings.baileys.authFolder, "creds.json");
  if (fs.existsSync(credsPath)) {
    // FIX código de vinculación: un intento fallido deja un creds.json con
    // registered:false. Antes bastaba que el archivo existiera para saltarse
    // el pedido del número, y tras un reinicio el bot quedaba sin número ni
    // código. Ahora solo se omite si la sesión está de verdad registrada.
    let registered = true; // si el JSON está corrupto, restoreIfCorrupt lo resuelve después
    try { registered = !!JSON.parse(fs.readFileSync(credsPath, "utf8")).registered; } catch (_) {}
    if (registered || phoneNumber) return;
    log.warn("Hay un creds.json sin vincular (intento anterior fallido): se pide el número otra vez.");
  }

  // Vinculación siempre por código (nunca QR).
  opcion = "2";
  phoneNumber = await askPhoneNumber();
  log.info(`Vinculando por código con el número ${phoneNumber}.`);
}

// ════════════════════════════════════════════════════════════
//   BOT PRINCIPAL
// ════════════════════════════════════════════════════════════
let reconexion    = 0;
let bootTime      = Date.now();
let botReady      = false;
let isRestarting  = false;
const retriesLimit = 15;

// Flag a nivel de módulo (no dentro de startBot) para que la limpieza de
// auth_info se agende UNA sola vez por proceso, no en cada reconexión.
let authCleanupScheduled = false;
let authCredsBackupScheduled = false;

// ════════════════════════════════════════════════════════════
//   BIENVENIDA / DESPEDIDA (compartido principal + sub-bots)
// ════════════════════════════════════════════════════════════
// Baileys moderno manda participantes como objeto {id, phoneNumber, lid}
// o como @lid. El handler viejo hacía participant.split() y rompía en
// silencio → "welcome on" pero nadie recibía el mensaje al entrar.
// Además los sub-bots NO tenían el listener group-participants.update.

// Banner generado LOCALMENTE (lib/welcomeCard.js, estilo Esdeath). Ya no
// depende de sm2.alycore.xyz ni de ninguna API externa de canvas.
/** Vídeo de fondo en bucle para bienvenida/despedida (Esdeath). */
/** Vídeos del menú: assets/menu/menu-*.mp4 (aleatorio, completo, en bucle). */
function listMenuVideos() {
  // Preferir assets/menu; si está vacío, assets/bg/esdeath-menu-*.mp4
  const primary = path.join(__dirname, "assets", "menu");
  const fallback = path.join(__dirname, "assets", "bg");
  const out = [];
  const scan = (dir, re) => {
    try {
      if (!fs.existsSync(dir)) return;
      for (const f of fs.readdirSync(dir)) {
        if (!re.test(f)) continue;
        out.push(path.join(dir, f));
      }
    } catch (_) {}
  };
  scan(primary, /^menu[-_]?\d+\.mp4$/i);
  if (!out.length) scan(fallback, /^esdeath-menu[-_]?\d+\.mp4$/i);
  out.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  return out;
}

function resolveMenuVideoPath() {
  const list = listMenuVideos();
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}


/**
 * Portada personalizada guardada con !setwelcomebg / !setgoodbyebg.
 * Despedida → goodbyeBg, si no welcomeBg. Devuelve null si no hay (→ Esdeath).
 * BUG FIX: antes db.getSettings() devolvía {} (truthy) para la primera clave
 * y nunca se probaba la segunda; además se ignoraban rutas locales borradas.
 */
function resolveCustomWelcomeBg(sock, isGoodbye = false) {
  try {
    const botId = typeof getBotId === "function" ? getBotId(sock) : sock?.user?.id;
    const botNum = bareNumber(botId || "");
    const keys = [botNum && `${botNum}@s.whatsapp.net`, botId].filter(Boolean);
    const usable = (v) =>
      typeof v === "string" && v.trim() && (/^https?:\/\//i.test(v) || fs.existsSync(v));
    for (const k of keys) {
      const cfg = db.getSettings(k) || {};
      if (isGoodbye && usable(cfg.goodbyeBg)) return cfg.goodbyeBg;
      if (usable(cfg.welcomeBg)) return cfg.welcomeBg;
    }
  } catch (_) {}
  return null;
}

async function buildWelcomeCanvas({ sock, groupId, participant, text, groupName: cachedGroupName, memberCount }) {
  // Foto REAL del usuario (varios JID, reintento y copia guardada).
  const avatarBuffer = await resolveAvatarBuffer(sock, [participant]);

  const groupName =
    cachedGroupName ||
    (await sock
      .groupMetadata(groupId)
      .then((m) => m.subject)
      .catch(() => "Grupo"));

  // Portada personalizada: bienvenida y despedida por separado (si no hay goodbye → usa welcome → Esdeath)
  const isGoodbye = /good|bye|desped/i.test(String(text));
  const backgroundPath = resolveCustomWelcomeBg(sock, isGoodbye);

  return buildCard({
    kind: isGoodbye ? "goodbye" : "welcome",
    userName: mentionTagFromJid(participant),
    groupName,
    memberCount,
    avatarBuffer,
    backgroundPath,
  });
}

function normalizeParticipantJid(p) {
  if (!p) return null;
  if (typeof p === "string") {
    const s = p.trim();
    if (s.startsWith("{")) {
      try {
        return normalizeParticipantJid(JSON.parse(s));
      } catch {
        return s;
      }
    }
    return s;
  }
  if (typeof p === "object") {
    // Preferir número real (@s.whatsapp.net) para menciones/foto
    const phone = p.phoneNumber || p.pn;
    if (phone) {
      const raw = String(phone);
      return raw.includes("@") ? raw : `${raw.replace(/\D/g, "")}@s.whatsapp.net`;
    }
    return p.id || p.jid || p.lid || null;
  }
  return null;
}

function mentionTagFromJid(jid) {
  if (!jid) return "@usuario";
  const user = String(jid).split("@")[0].split(":")[0];
  return `@${user}`;
}

// Evita que principal + varios sub-bots manden la misma bienvenida/despedida.
// Todos comparten el mismo proceso Node → Map en memoria es suficiente.
const _welcomeClaimed = new Map(); // key → timestamp
const WELCOME_CLAIM_TTL_MS = 120_000; // 2 min: cubre reentregas al reconectar
const SUBBOT_WELCOME_DELAY_MS = 2000; // el principal responde primero

function claimWelcomeEvent(groupId, action, participant) {
  const key = `${groupId}|${action}|${bareNumber(participant) || participant}`;
  const now = Date.now();
  for (const [k, t] of _welcomeClaimed) {
    if (now - t > WELCOME_CLAIM_TTL_MS) _welcomeClaimed.delete(k);
  }
  if (_welcomeClaimed.has(key)) return false;
  _welcomeClaimed.set(key, now);
  return true;
}

/** Metadata de grupo usando la caché compartida (una petición por grupo para todos los bots). */
function groupMetaShared(sock, groupId) {
  try {
    return require("./subbots-engine").getGroupMetaShared(sock, groupId);
  } catch (_) {
    return sock.groupMetadata(groupId);
  }
}

/** true si el bot principal está en el grupo (según metadata del sock actual). */
async function isMainBotInGroup(sock, groupId) {
  try {
    if (!mainSock?.user) return false;
    const mainNum = bareNumber(getBotId(mainSock));
    if (!mainNum) return false;
    // Si este mismo sock ES el principal, sí está
    if (!isSubBotSock(sock) && bareNumber(getBotId(sock)) === mainNum) return true;
    const meta = await groupMetaShared(sock, groupId).catch(() => null);
    const parts = meta?.participants || [];
    const idMap = typeof getBotIdentityMap === "function" ? getBotIdentityMap() : new Map();
    for (const p of parts) {
      const raw = bareNumber(p.id || p.jid || p.lid || p.phoneNumber || "");
      if (!raw) continue;
      const resolved = idMap.get(raw) || raw;
      if (resolved === mainNum || raw === mainNum) return true;
    }
  } catch (_) {}
  return false;
}


function applyGroupMsgTemplate(template, { tag, groupName, desc, members, time }) {
  const now = time || new Date().toLocaleString("es-ES", { timeZone: settings.bot?.timezone || "America/Mexico_City" });
  return String(template || "")
    .replace(/\{user\}/gi, tag)
    .replace(/\{usuario\}/gi, tag)
    .replace(/\{grupo\}/gi, groupName || "Grupo")
    .replace(/\{group\}/gi, groupName || "Grupo")
    .replace(/\{desc\}/gi, desc || "Sin descripción")
    .replace(/\{members\}/gi, String(members ?? "?"))
    .replace(/\{miembros\}/gi, String(members ?? "?"))
    .replace(/\{time\}/gi, now)
    .replace(/\{hora\}/gi, now);
}

async function processGroupParticipantAction(sock, groupId, participants, action) {
  if (!groupId || !String(groupId).endsWith("@g.us")) return;
  const actionNorm = String(action || "").toLowerCase();
  const list = (Array.isArray(participants) ? participants : [participants])
    .map(normalizeParticipantJid)
    .filter(Boolean);
  if (!list.length) return;

  const groupCfg = db.getSettings(groupId) || {};
  // !bot off silencia también bienvenidas/despedidas en este chat
  if (groupCfg.botOff) return;
  // Sub-bot apagado en este grupo (modo opt-in)
  if (subGroupLocked(sock, groupId)) return;
  const welcomeEnabled =
    groupCfg.welcome !== undefined ? Boolean(groupCfg.welcome) : Boolean(settings.groups?.welcome);
  const goodbyeEnabled =
    groupCfg.goodbye !== undefined ? Boolean(groupCfg.goodbye) : Boolean(settings.groups?.goodbye);

  console.log(
    `👥 Grupo ${groupId} | action=${actionNorm} | welcome=${welcomeEnabled} goodbye=${goodbyeEnabled} | n=${list.length}`
  );

  if (!welcomeEnabled && !goodbyeEnabled) return;

  // Si sacaron/salió el PROPIO bot, no hay a quién despedir: WhatsApp ya no
  // le deja leer ni escribir en ese grupo (antes: errores item-not-found / forbidden).
  {
    const me = [sock?.user?.id, sock?.user?.lid, sock?.user?.phoneNumber].map((x) => bareNumber(x || "")).filter(Boolean);
    if ((actionNorm === "remove" || actionNorm === "leave") && list.some((p) => me.includes(bareNumber(p)))) {
      console.log(`👥 Skip goodbye: el bot fue sacado de ${groupId}`);
      return;
    }
  }

  // primaryBot del grupo: si está definido, solo ese socket responde (estilo Yuki).
  const primaryBot = groupCfg.primaryBot ? bareNumber(groupCfg.primaryBot) : null;
  const myNum = bareNumber(getBotId(sock));
  if (primaryBot && myNum && primaryBot !== myNum) {
    console.log(`👥 Skip welcome/goodbye (primaryBot=${primaryBot}, yo=${myNum}) | ${groupId}`);
    return;
  }

  // Si no hay primaryBot: principal tiene prioridad; sub-bots esperan y deduplican.
  const isSub = isSubBotSock(sock);
  if (isSub && !primaryBot) {
    const mainPresent = await isMainBotInGroup(sock, groupId);
    if (mainPresent) {
      console.log(`👥 Skip welcome/goodbye en sub-bot (principal presente) | ${groupId}`);
      return;
    }
    // v2.6.54 · Los sub-bots premium no esperan: responden de inmediato.
    const welcomeDelayMs = isSubBotPremium(sock) ? 0 : SUBBOT_WELCOME_DELAY_MS;
    if (welcomeDelayMs > 0) await new Promise((r) => setTimeout(r, welcomeDelayMs));
  }

  let groupName = "Grupo";
  let groupDesc = "Sin descripción";
  let groupMembers = "?";
  // Reservar ANTES de pedir datos del grupo: si otro bot ya tomó a todos,
  // este no hace ninguna petición a WhatsApp.
  const pending = list.filter((p) => {
    if (claimWelcomeEvent(groupId, actionNorm, p)) return true;
    console.log(`👥 Skip duplicado welcome/goodbye | ${actionNorm} ${p} en ${groupId}`);
    return false;
  });
  if (!pending.length) return;

  try {
    const meta = await groupMetaShared(sock, groupId);
    groupName = meta?.subject || "Grupo";
    groupDesc = meta?.desc || "Sin descripción";
    groupMembers = Array.isArray(meta?.participants) ? meta.participants.length : "?";
  } catch (_) {}

  for (const participant of pending) {
    const tag = mentionTagFromJid(participant);

    if (actionNorm === "add" && welcomeEnabled) {
      const welcomeCaption = groupCfg.welcomeMsg
        ? applyGroupMsgTemplate(groupCfg.welcomeMsg, { tag, groupName, desc: groupDesc, members: groupMembers })
        : (
          `╔════ ❄ *ESDEATH* ════╗\n\n` +
          `┊ ❄️ Bienvenido ${tag}\n` +
          `┊\n` +
          `┊ Has ingresado a *${groupName}*\n` +
          `┊ Miembro *#${groupMembers}* del Imperio\n` +
          `┊\n` +
          `┊ _La debilidad no tiene lugar aquí._\n` +
          `┊ Lee las reglas y no hagas perder el tiempo.\n` +
          `┊\n` +
          `┊ 📢 Canal › ${db.getSettings(getBotId(sock))?.channel_link || ESDEATH_CHANNEL_LINK}\n` +
          `╚══════════════════╝`
        );
      try {
        // Preferir tarjeta ANIMADA: vídeo de Esdeath como fondo + UI de la card encima
        let sent = false;
        // BUG FIX: la tarjeta en vídeo siempre usa el clip de Esdeath y se
        // intentaba PRIMERO, así que la portada de !setwelcomebg nunca se veía
        // (solo en la vista previa). Si hay portada propia → imagen con esa portada.
        const customBg = resolveCustomWelcomeBg(sock, false);
        if (!customBg && typeof buildWelcomeVideoCard === "function") {
          try {
            const avatarBuffer = await resolveAvatarBuffer(sock, [participant]);
            const vbuf = await buildWelcomeVideoCard({
              kind: "welcome",
              userName: mentionTagFromJid(participant).replace(/^@/, "") || "Usuario",
              groupName,
              memberCount: groupMembers,
              avatarBuffer,
            });
            await sock.sendMessage(groupId, {
              video: vbuf,
              caption: welcomeCaption,
              mimetype: "video/mp4",
              gifPlayback: true,
              fileLength: vbuf.length,
              mentions: [participant],
            });
            console.log(`✅ Bienvenida (card+vídeo) enviada a ${participant} en ${groupId}`);
            sent = true;
          } catch (vidCardErr) {
            try { console.warn("[welcome] video-card:", vidCardErr?.message || vidCardErr); } catch (_) {}
          }
        }
        if (!sent) {
          const banner = await buildWelcomeCanvas({
            sock,
            groupId,
            participant,
            text: "Welcome",
            groupName,
            memberCount: groupMembers,
          });
          await sock.sendMessage(groupId, {
            image: banner,
            caption: welcomeCaption,
            mentions: [participant],
          });
          console.log(`✅ Bienvenida (imagen) enviada a ${participant} en ${groupId}`);
        }
      } catch (error) {
        if (isGroupForbiddenError(error)) {
          console.log(`⚠️ Bienvenida omitida: el bot ya no tiene acceso a ${groupId} (forbidden)`);
          continue;
        }
        if (isConnectionClosedError(error)) {
          console.log(`⚠️ Bienvenida omitida: el bot está reconectando (sin conexión con WhatsApp)`);
          continue;
        }
        logError("Error generando banner de bienvenida:", error);
        try {
          await sock.sendMessage(groupId, { text: welcomeCaption, mentions: [participant] });
          console.log(`✅ Bienvenida (solo texto) enviada a ${participant} en ${groupId}`);
        } catch (sendErr) {
          logError("Error enviando bienvenida en texto:", sendErr);
        }
      }
    }

    if ((actionNorm === "remove" || actionNorm === "leave") && goodbyeEnabled) {
      const goodbyeCaption = groupCfg.goodbyeMsg
        ? applyGroupMsgTemplate(groupCfg.goodbyeMsg, { tag, groupName, desc: groupDesc, members: groupMembers })
        : (
          `╔════ ❄ *ESDEATH* ════╗\n\n` +
          `┊ 🌫️ Despedida ${tag}\n` +
          `┊\n` +
          `┊ Ha salido de *${groupName}*\n` +
          `┊ Quedan *${groupMembers}* en el Imperio\n` +
          `┊\n` +
          `┊ _No todos soportan el invierno._\n` +
          `╚══════════════════╝`
        );
      try {
        let sent = false;
        // BUG FIX: la tarjeta en vídeo siempre usa el clip de Esdeath y se
        // intentaba PRIMERO, así que la portada de !setgoodbyebg nunca se veía
        // (solo en la vista previa). Si hay portada propia → imagen con esa portada.
        const customBg = resolveCustomWelcomeBg(sock, true);
        if (!customBg && typeof buildWelcomeVideoCard === "function") {
          try {
            const avatarBuffer = await resolveAvatarBuffer(sock, [participant]);
            const vbuf = await buildWelcomeVideoCard({
              kind: "goodbye",
              userName: mentionTagFromJid(participant).replace(/^@/, "") || "Usuario",
              groupName,
              memberCount: groupMembers,
              avatarBuffer,
            });
            await sock.sendMessage(groupId, {
              video: vbuf,
              caption: goodbyeCaption,
              mimetype: "video/mp4",
              gifPlayback: true,
              fileLength: vbuf.length,
              mentions: [participant],
            });
            console.log(`✅ Despedida (card+vídeo) enviada a ${participant} en ${groupId}`);
            sent = true;
          } catch (vidCardErr) {
            try { console.warn("[goodbye] video-card:", vidCardErr?.message || vidCardErr); } catch (_) {}
          }
        }
        if (!sent) {
          const banner = await buildWelcomeCanvas({
            sock,
            groupId,
            participant,
            text: "Goodbye",
            groupName,
            memberCount: groupMembers,
          });
          await sock.sendMessage(groupId, {
            image: banner,
            caption: goodbyeCaption,
            mentions: [participant],
          });
          console.log(`✅ Despedida (imagen) enviada a ${participant} en ${groupId}`);
        }
      } catch (error) {
        if (isGroupForbiddenError(error)) {
          console.log(`⚠️ Despedida omitida: el bot ya no tiene acceso a ${groupId} (forbidden)`);
          continue;
        }
        if (isConnectionClosedError(error)) {
          console.log(`⚠️ Despedida omitida: el bot está reconectando (sin conexión con WhatsApp)`);
          continue;
        }
        logError("Error generando banner de despedida:", error);
        try {
          await sock.sendMessage(groupId, { text: goodbyeCaption, mentions: [participant] });
          console.log(`✅ Despedida (solo texto) enviada a ${participant} en ${groupId}`);
        } catch (sendErr) {
          logError("Error enviando despedida en texto:", sendErr);
        }
      }
    }
  }
}

function isGroupForbiddenError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  return msg === "forbidden" || msg.includes("forbidden") || err?.data === 403 || err?.output?.statusCode === 403;
}

// El socket está cerrado/reconectando: reintentar el envío no sirve de nada.
function isConnectionClosedError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  return msg.includes("connection closed") || msg.includes("connection lost") || msg.includes("stream errored");
}

function attachGroupParticipantsHandler(sock) {
  if (!sock || sock.__welcomeHandlerAttached) return;
  sock.__welcomeHandlerAttached = true;

  sock.ev.on("group-participants.update", async (update) => {
    try {
      const id = update?.id || update?.groupId;
      const rawParticipants = update?.participants || update?.participant || [];
      const action = update?.action;
      await processGroupParticipantAction(sock, id, rawParticipants, action);
    } catch (error) {
      logError("Error en eventos de grupo:", error);
    }
  });

  // Alertas de cambios del grupo (!alerts on): nombre, desc, foto, etc.
  sock.ev.on("groups.update", async (updates) => {
    try {
      const list = Array.isArray(updates) ? updates : [updates];
      for (const u of list) {
        const id = u?.id;
        if (!id || !String(id).endsWith("@g.us")) continue;
        const cfg = db.getSettings(id) || {};
        if (!cfg.groupAlerts || cfg.botOff) continue;
        if (subGroupLocked(sock, id)) continue;
        // Solo el primaryBot del grupo (si está definido) manda alertas
        if (cfg.primaryBot && bareNumber(cfg.primaryBot) !== bareNumber(getBotId(sock))) continue;
        const parts = [];
        if (u.subject) parts.push(`📝 *Nombre:* ${u.subject}`);
        if (u.desc !== undefined) parts.push(`📄 *Descripción* actualizada.`);
        if (u.announce !== undefined) parts.push(u.announce ? "🔒 Grupo *cerrado* (solo admins)." : "🔓 Grupo *abierto*.");
        if (u.restrict !== undefined) parts.push(u.restrict ? "⚙️ Solo admins editan info." : "⚙️ Todos pueden editar info.");
        if (u.icon || u.author) parts.push("🖼️ Se actualizó la *foto* u otro ajuste del grupo.");
        if (!parts.length) continue;
        await sock.sendMessage(id, {
          text: "🔔 *Alerta del grupo*\n" + parts.join("\n"),
        });
      }
    } catch (error) {
      logError("Error en groups.update alerts:", error);
    }
  });
}

// Rol del servidor por variable de entorno (v2.6.114):
//   ESDEATH_ROLE=full      → principal + sub-bots (defecto)
//   ESDEATH_ROLE=subs      → solo sub-bots (sin vincular principal)
//   ESDEATH_ROLE=principal → solo principal (no carga sub-bots)
// Sirve para repartir el bot entre servidores sin tocar carpetas:
// p. ej. ByteNode con "principal" y Nodaroo con "subs" nunca pelean
// por la misma sesión (440). Las sesiones siguen siendo archivos:
// la copia inicial de auth_info_subbots/data se hace una sola vez.
function esdeathRole() {
  const r = String(process.env.ESDEATH_ROLE || "full").trim().toLowerCase();
  return ["subs", "principal"].includes(r) ? r : "full";
}

async function startBot() {
  if (esdeathRole() === "subs") {
    if (isRestarting) return;
    isRestarting = true;
    bootTime = Date.now();
    log.info("ESDEATH_ROLE=subs — este servidor corre SOLO sub-bots (sin principal).");
    try {
      authBackup.restoreAll({ mainFolder: settings.baileys.authFolder, subBotsFolder: settings.baileys.subBotsFolder }, log);
      runOptInMigrationV62();
      diskGuard.scheduleDiskGuard({ log });
      await subbotsEngine.initializeAllSubBots({ isCode: false });
      log.info("Sub-bots cargados. Esperando mensajes…");
    } catch (e) {
      log.error(`Modo subs: ${e?.message || e}`);
      isRestarting = false;
      setTimeout(() => startBot().catch(() => {}), 15000);
    }
    return;
  }
  if (isRestarting) return;
  isRestarting = true;
  bootTime = Date.now();

  // BUG FIX (causa raíz de "el bot deja de responder al cabo de un rato"):
  // antes este bloque no tenía try/catch propio. isRestarting solo se
  // reseteaba a false dentro de los handlers "open"/"close" de
  // connection.update, más abajo. Si algo explotaba ANTES de llegar a
  // registrar ese listener (ej. useMultiFileAuthState() con un error de
  // disco transitorio, makeWASocket() fallando, un reintento programado
  // con setTimeout(startBot, ...) que rechazaba sin nadie escuchando ese
  // .catch), la excepción quedaba como un unhandledRejection silencioso
  // (solo logueado por el handler global de index.js) y isRestarting se
  // quedaba en true PARA SIEMPRE. A partir de ahí, cualquier futuro
  // intento de reconexión —incluido el del watchdog— hacía return
  // inmediato por el guard de la primera línea, dejando el bot mudo sin
  // ningún error visible más allá de ese primer log. Ahora se atrapa
  // cualquier fallo, se resetea isRestarting, y se reintenta con el mismo
  // backoff que ya se usa para las desconexiones normales.
  try {
    // Aviso: sin AUTH_FOLDER en un volumen persistente, cada redeploy borra la sesión.
    if (!process.env.AUTH_FOLDER && (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID)) {
      log.warn("AUTH_FOLDER no está definido: la sesión se guarda en ./auth_info y se PIERDE en cada redeploy. Usa un Volume y AUTH_FOLDER=/data/auth_info.");
    }
    // Si creds.json quedó corrupto (reinicio a mitad de escritura), restaurar la copia sana.
    authBackup.restoreAll({ mainFolder: settings.baileys.authFolder, subBotsFolder: settings.baileys.subBotsFolder }, log);
    // v2.6.62 · Migración opt-in de subs viejos (una sola vez): se marca
    // ANTES de que los subs carguen al conectar el principal. Los
    // avisos a dueños corren en segundo plano sin bloquear el arranque.
    runOptInMigrationV62();
    if (!authCredsBackupScheduled) {
      authCredsBackupScheduled = true;
      authBackup.scheduleCredsBackup({ mainFolder: settings.baileys.authFolder, subBotsFolder: settings.baileys.subBotsFolder });
    }
    await chooseLinkMethod();

    // v2.6.62 · Restauración puntual justo antes de abrir la sesión
    // (restoreAll ya cubrió principal+subs; esto es idempotente) y
    // guardia de disco (arranque + cada hora).
    credsBackup.restoreIfCorrupt(settings.baileys.authFolder, log);
    diskGuard.scheduleDiskGuard({ log });

    const { state, saveCreds } = await useMultiFileAuthState(settings.baileys.authFolder);
    const version = await getBaileysVersion();

    // BUG FIX (carpetas auth_info/auth_info_subbots crecen sin límite):
    // useMultiFileAuthState() de Baileys nunca borra los archivos
    // session-*.json/sender-key-*.json/pre-key-*.json que va generando, uno
    // por cada JID con el que el bot cruza claves de Signal Protocol. Con
    // meses de uso esto llega a cientos/miles de archivos (ver
    // lib/authCleanup.js para el detalle). Se agenda UNA sola vez por
    // proceso (no en cada reconexión) un barrido que borra los archivos
    // prescindibles con más de authCleanupMaxAgeDays sin tocarse, dejando
    // creds.json y app-state-sync-* intactos siempre.
    if (!authCleanupScheduled) {
      authCleanupScheduled = true;
      scheduleAuthCleanup({
        mainFolder: settings.baileys.authFolder,
        subBotsFolder: settings.baileys.subBotsFolder,
        maxAgeDays: settings.baileys.authCleanupMaxAgeDays,
        intervalMinutes: settings.baileys.authCleanupIntervalMinutes,
        log,
      });
    }

    log.info(`Iniciando ${settings.bot.name} — Baileys ${version ? version.join(".") : "(versión por defecto del paquete)"}`);

    // Enviados del bot persistidos en disco (junto a la sesión) para que los reintentos
    // de descifrado ("Esperando mensaje") funcionen incluso después de reiniciar.
    const mainMsgStore = createMsgStore({
      persistFile: require("path").join(settings.baileys.authFolder, "esdeath-sent-store.json"),
    });
    // v2.6.217 · Caché en RAM de las llaves Signal del principal (los subs
    // ya la tenían). Sin esto, cada envío a un grupo leía de disco un
    // archivo de sesión por CADA dispositivo de cada participante: en
    // grupos grandes eran cientos/miles de lecturas y el bot iba lento.
    let _mainAuth = state;
    try {
      const { makeCacheableSignalKeyStore: _mcks } = require("@whiskeysockets/baileys");
      const _nc = require("@cacheable/node-cache");
      const _NC = _nc.NodeCache || _nc.default || _nc;
      if (typeof _mcks === "function" && typeof _NC === "function") {
        _mainAuth = {
          creds: state.creds,
          keys: _mcks(state.keys, pino({ level: "silent" }), new _NC({ stdTTL: 10 * 60, useClones: false, deleteOnExpire: true })),
        };
      }
    } catch (_) { _mainAuth = state; }
    const sock = makeWASocket({
      version,
      logger: pino({ level: "silent" }),
      auth: _mainAuth,
      getMessage: async (key) => mainMsgStore.get(key),
      msgRetryCounterCache: createRetryCache(),
      printQRInTerminal: false,
      // FIX código de vinculación: el perfil ["Chrome","Android",...] hace que
      // WhatsApp muestre "Android (Chrome)" con id de plataforma de Chrome y
      // rechace el código (400/405). Mientras no esté vinculado se usa un
      // perfil de escritorio canónico; ya vinculado, el de siempre.
      browser: state.creds.registered
        ? settings.baileys.browser
        : (settings.baileys.pairingBrowser || settings.baileys.browser),
      syncFullHistory: settings.baileys.syncFullHistory,
      markOnlineOnConnect: settings.baileys.markOnlineOnConnect,
      keepAliveIntervalMs: 25_000, // v2.6.86: 25 s; 60 s dejaba sockets mudos antes del corte
      // Dejamos pasar status@broadcast (para poder marcar estados como vistos
      // con !statusview) pero seguimos ignorando el resto de broadcasts.
      shouldIgnoreJid: (jid) => jid.endsWith("@broadcast") && jid !== STATUS_JID,
      generateHighQualityLinkPreview: false, // MEM FIX: descargar previews HQ x30 sockets consume RAM
      // Antes el principal NO tenía caché de grupos: cada envío a un grupo
      // pedía la metadata a WhatsApp (lento y causa "rate-overlimit").
      // Usa la misma caché compartida que los sub-bots.
      cachedGroupMetadata: async (jid) => {
        try { return require("./subbots-engine").cachedGroupMetadataFn(jid); } catch (_) { return undefined; }
      },
    });
    applyEsdeathBranding(sock);
    watchMainTimelock(sock); // v2.6.227
    try {
      const eng = require("./subbots-engine");
      sock.ev.on("group-participants.update", (u) => { try { eng.patchGroupParticipants(u); } catch (_) {} });
    } catch (_) {}
    mainMsgStore.bind(sock);
    // BUG FIX (sub-bots): guardamos la referencia al socket principal ANTERIOR
    // antes de pisarla. Los sub-bots guardan su propio "ownerSock" (a quién
    // avisarle cosas como "te desvinculaste" o "ya me conecté"). Si el bot
    // principal se reconecta (nuevo objeto `sock`), esa referencia queda
    // apuntando a un socket muerto y los avisos se pierden en silencio.
    // Más abajo, al reconectar, actualizamos esa referencia en cada sub-bot.
    const previousMainSock = mainSock;
    mainSock = sock;

    // v2.6.26 · Aviso al owner por PV (errores de comandos y saldo de APIs):
    // lib/errorWatcher.js y lib/apiHealth.js no tienen socket; usan este hook.
    // v2.6.59 · Puerta central (lib/ownerNotify.js): con el filtro activo
    // (OWNER_NOTIFY_BALANCE_ONLY, por defecto 1) solo pasan kind "balance"
    // (sin saldo) y "recovery" (la API volvió). Errores de comandos y
    // conflictos 440 se descartan del envío pero quedan en log y en sus
    // registros (data/error-log.json, !listerrors).
    global.__esdeathSendList = sendListMessage; // v2.6.89 · lo usa plugins/probarbotones.js
    global.__esdeathNotifyOwner = async (text, kind) => {
      if (!isOwnerNotifyAllowed(kind)) {
        try { log.info(`Aviso al owner silenciado (kind=${kind || "?"}, OWNER_NOTIFY_BALANCE_ONLY): ${String(text || "").slice(0, 120)}`); } catch {}
        return false;
      }
      try {
        const ownerNum = Array.isArray(settings.bot.ownerNumber) ? settings.bot.ownerNumber[0] : settings.bot.ownerNumber;
        const digits = formatOwnerNumber(ownerNum);
        if (!digits) return false;
        await sock.sendMessage(`${digits}@s.whatsapp.net`, { text });
        return true;
      } catch { return false; }
    };

  // ── Watchdog de conexión zombie ─────────────────────────────────────────
  // A veces Baileys deja el socket "medio abierto": WhatsApp deja de mandar
  // eventos pero el evento connection.update con "close" nunca llega, así
  // que la reconexión automática de más abajo no se dispara y el bot se
  // queda mudo hasta un reinicio manual. Cada 2 min se prueba una acción
  // liviana contra el socket (actualizar presencia); si no responde a
  // tiempo, se lo fuerza a cerrar para que SÍ dispare "close" y entre a la
  // reconexión normal (los sub-bots no suelen sufrir esto porque se
  // reconectan/renuevan con más frecuencia).
  const WATCHDOG_INTERVAL_MS = 2 * 60 * 1000;
  // v2.6.51 · Timeout 15→30 s y hacen falta 2 sondas fallidas SEGUIDAS:
  // una sonda lenta por carga no debe tumbar el socket (antes cualquier
  // timeout forzaba la reconexión).
  const WATCHDOG_TIMEOUT_MS  = 30 * 1000;
  const WATCHDOG_MAX_FAILS   = 2;
  let watchdogFails = 0;
  const watchdogInterval = setInterval(async () => {
    if (!botReady || mainSock !== sock) return;
    try {
      // OJO: sendPresenceUpdate() NO sirve como sonda — es un stanza "fire and
      // forget", la promesa se resuelve al escribirlo en el socket local sin
      // esperar nada del servidor, así que nunca detecta una conexión zombie
      // (que es justo el caso que este watchdog debía cubrir). onWhatsApp()
      // sí hace una consulta (usync) que espera respuesta real del servidor.
      // v2.6.226 · Sonda = ping de WhatsApp Web (w:p), no onWhatsApp: una
      // consulta de contactos cada 2 min se parece a un verificador de números.
      // Si el socket no tuviera query(), onWhatsApp solo cada 10 min.
      const { probeConnection, hasPing } = require("./lib/waPing");
      if (!hasPing(sock)) {
        if (Date.now() - (sock.__lastOnWaProbe || 0) < 10 * 60 * 1000) return;
        sock.__lastOnWaProbe = Date.now();
      }
      const probeNumber = (sock.user?.id || "").split(":")[0].split("@")[0];
      await probeConnection(sock, { timeoutMs: WATCHDOG_TIMEOUT_MS, number: probeNumber });
      watchdogFails = 0; // sonda OK: se olvida el fallo anterior
    } catch (err) {
      watchdogFails += 1;
      if (watchdogFails < WATCHDOG_MAX_FAILS) {
        log.warn(`Watchdog: el bot principal no respondió (${err?.message || err}) — fallo ${watchdogFails}/${WATCHDOG_MAX_FAILS}, se espera a la próxima sonda antes de forzar reconexión.`);
        return;
      }
      log.warn(`Watchdog: el bot principal no respondió (${err?.message || err}) — ${WATCHDOG_MAX_FAILS} sondas fallidas seguidas, forzando reconexión.`);
      clearInterval(watchdogInterval);
      try { sock.end(new Error("watchdog: sin respuesta")); } catch {}

      // BUG FIX: sock.end() debería disparar connection.update("close") y
      // de ahí entrar solo a la reconexión de más arriba, pero en un
      // socket realmente colgado a nivel TCP ese evento a veces nunca
      // llega (Node no se entera de que la conexión está muerta hasta que
      // el propio SO decide cortarla, lo que puede tardar horas). Como red
      // de seguridad: si en 30s este socket sigue siendo "el actual" y
      // nadie lo reemplazó ni reconectó, se fuerza un startBot() manual
      // para no quedar mudo para siempre esperando un evento que no llega.
      setTimeout(() => {
        if (mainSock === sock && !botReady) {
          log.warn("Watchdog: sock.end() no disparó la reconexión — forzando startBot() manual.");
          isRestarting = false;
          startBot();
        }
      }, 30_000);
    }
  }, WATCHDOG_INTERVAL_MS);

  // v2.6.62 · Tras cada guardado bueno de creds, copia a creds.json.bak
  // (throttle 5 s): si el proceso muere a mitad de la siguiente
  // escritura, la copia sana queda a segundos, no a 15 min.
  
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

sock.ev.on("creds.update", async () => {
    await saveCreds();
    credsBackup.backupAfterSave(settings.baileys.authFolder);
  });

  let pairingCodeRequested = false;

  // v2.6.91 · El código se pide con el socket ya en estado de
  // emparejamiento (evento qr) o tras un margen de seguridad si el qr
  // no llega; si la petición falla, un próximo qr puede reintentarla.
  const requestPrincipalPairingCode = async () => {
    if (pairingCodeRequested || state.creds.registered || !phoneNumber) return;
    pairingCodeRequested = true;
    try {
      const code = await sock.requestPairingCode(phoneNumber);
      const formatted = code.match(/.{1,4}/g)?.join("-") || code;
      console.log("\n" + chalk.bold.white(chalk.bgMagenta("  🔢 Código de vinculación:  ")));
      console.log(chalk.bold.cyanBright(`\n  ${formatted}\n`));
      console.log(chalk.gray(`  Número: ${phoneNumber}`));
      console.log(chalk.yellow("  ⏱ Escríbelo ya (vale ~1 min). Si abajo sale otro código, usa SIEMPRE el último."));
      console.log(chalk.gray("  WhatsApp → Dispositivos vinculados → Vincular con número de teléfono\n"));
    } catch (err) {
      pairingCodeRequested = false;
      log.error(`Error al generar código: ${err?.message || err}`);
    }
  };
  if (!state.creds.registered && phoneNumber) {
    setTimeout(() => { requestPrincipalPairingCode(); }, 12_000);
  }

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr, isNewLogin, receivedPendingNotifications }) => {
    if (qr) requestPrincipalPairingCode();
    if (isNewLogin)                   log.info("Nuevo dispositivo detectado.");
    if (receivedPendingNotifications) log.warn("Cargando mensajes pendientes, espera un momento...");

    if (connection === "open") {
      sock.__openAt = Date.now(); // v2.6.116 · marca de conexión para la guardia IA anti-cola
      // v2.6.226 · Sesión ya conectada pero guardada como registered:false
      // (vinculada por QR con el Baileys oficial 7.3.1, que solo lo marcaba con
      // código). Con false, cada reconexión entraba con el perfil de vinculación
      // en vez del normal. Si llegó a "open", la sesión SÍ está registrada.
      try {
        if (!state.creds.registered && state.creds.me?.id) {
          state.creds.registered = true;
          sock.ev.emit("creds.update", { registered: true });
          log.warn("🔐 Sesión del principal estaba como registered:false — corregida (desde la próxima reconexión usa el perfil normal).");
        }
      } catch (_) {}
      reconexion   = 0;
      isRestarting = false;
      botReady     = true;
      bootTime     = Date.now();
      global.__esdeathMainOnline = true;
      // Se resetea acá (y no solo tras usarlo) para que un badSession
      // genuino, ocurrido mucho después de una conexión ya estable, vuelva
      // a tener derecho a su reintento único en vez de quedar "gastado"
      // para siempre por el primer badSession de la vida del proceso.
      // El conteo de badSession ahora vive en disco: se limpia cuando la conexión
      // lleva 2 min estable (no al abrir, o un bucle de reinicios nunca se acumularía).
      setTimeout(() => { if (botReady && mainSock === sock) authBackup.clearBadSession(settings.baileys.authFolder); }, 2 * 60 * 1000).unref?.();
      log.success(`${settings.bot.name} conectado como ${sock.user?.name || sock.user?.id}`);
      // Sesión duplicada: avisar al owner una vez que volvimos a conectar, y
      // olvidar los reemplazos si la conexión aguanta 10 min estable.
      // v2.6.57 · El aviso pasa por el mismo digest agregado que los subs
      // (lib/conflictDigest.js): si el principal y varios subs entran en
      // conflicto a la vez, sale UN solo mensaje que marca copia entera.
      if (global.__esdeathMainConflict) {
        const mc = global.__esdeathMainConflict;
        global.__esdeathMainConflict = 0;
        try {
          const { createConflictDigest } = require("./lib/conflictDigest");
          const digest = (global.__esdeathConflictDigest ||= createConflictDigest());
          digest.note("bot principal", mc.count ?? mc, Date.now(), mc.pauseMs);
          scheduleConflictDigestFlush();
        } catch (_) {}
      }
      // v2.6.51 · 5 min estable = ya no hay otra copia peleando: se olvidan
      // los reemplazos (antes eran 10 min).
      setTimeout(() => { if (botReady && mainSock === sock) mainConflictGuard.reset("main"); }, 5 * 60 * 1000).unref?.();
      // Aviso "✅ Bot reiniciado" si venimos de !restart / !setcpu / !setram.
      setTimeout(() => { try { require("./lib/restartNotice").consume(sock); } catch (_) {} }, 3000).unref?.();
      // v2.6.89 · Si el proceso se reinició por un error, se deja dicho cuál fue
      // en la consola (NO por PV: el owner pidió solo avisos de saldo, ver
      // lib/ownerNotify.js). El stack completo está en logs/errors-AAAA-MM-DD.log.
      setTimeout(() => {
        try {
          const c = require("./lib/crashGuard").consumeLastCrash();
          if (!c) return;
          const mins = Math.max(1, Math.round((Date.now() - c.at) / 60000));
          log.warn(
            `♻️ El proceso se reinició por un error hace ~${mins} min (${c.kind || "error"}): ${String(c.message || "").slice(0, 300)}` +
            (c.stack ? `\n${String(c.stack).slice(0, 600)}` : "")
          );
        } catch (_) {}
      }, 8000).unref?.();

      // Sigue el canal oficial una sola vez por proceso (no en cada
      // reconexión automática, para no golpear la API de newsletters
      // seguido sin necesidad).
      // v2.6.227 · Y ahora una sola vez en toda la vida del bot (data/).
      if (!global._esdeathMainFollowedChannel) {
        global._esdeathMainFollowedChannel = true;
        requestChannelFollow("principal", sock);
      }

      // Cron de waifus al canal (10 cada 6h) — reutiliza este mismo socket,
      // no abre una sesión de WhatsApp aparte. startWaifuSchedule() ya se
      // protege sola contra llamarse más de una vez.
      startWaifuSchedule(sock);

      // Avisos de vencimiento premium a los dueños de sub-bots (se protege solo
      // contra arrancar dos veces).
      startPremiumWatcher();

      // BUG FIX (sub-bots): los sub-bots que ya estaban vinculados desde el
      // socket principal anterior actualizan su "ownerSock" al nuevo, para
      // no quedarse mandando avisos (desvinculado, reconectado, etc.) a un
      // socket ya cerrado.
      for (const entry of Object.values(subBots)) {
        if (entry.ownerSock === previousMainSock) entry.ownerSock = sock;
      }

      if (esdeathRole() === "principal") {
        log.info("ESDEATH_ROLE=principal — no se cargan sub-bots en este servidor.");
      } else {
        loadExistingSubBots(sock).catch((e) => log.error(`loadExistingSubBots → ${e?.message || e}`));
      }
    }

    if (connection === "close") {
      clearInterval(watchdogInterval);
      const reason = lastDisconnect?.error?.output?.statusCode || 0;
      // v2.6.62 · Diario de desconexiones: deja constancia del motivo
      // real (401/403/440/500/red) para diagnosticar caídas.
      try {
        const reasonName = Object.entries(DisconnectReason).find(([, v]) => v === reason)?.[0] || "desconocido";
        disconnectLog.record({ bot: "main", reason: reasonName, code: reason });
      } catch (_) {}
      isRestarting = false;
      // BUG FIX: antes solo se apagaba en los dos casos fatales de abajo,
      // así que durante toda la ventana de reconexión (normal, transitoria)
      // el bot quedaba marcado como "listo" cuando en realidad estaba
      // desconectado. Se apaga acá y se vuelve a prender solo en "open".
      botReady = false;
      global.__esdeathMainOnline = false;

      // Motivos que significan que la sesión ya no sirve para nada: no
      // tiene sentido seguir reintentando, hay que volver a vincular desde
      // cero. badSession se suma acá (antes caía en el conteo de
      // reintentos genérico y terminaba borrando la sesión igual, pero
      // recién después de 15 intentos fallidos en vano).
      //
      // BUG FIX (diagnóstico): antes solo se logueaba el código numérico
      // (ej. "500"), que no dice nada sin mirar la tabla de DisconnectReason
      // en el código fuente de Baileys. Ahora se loguea el nombre legible +
      // el mensaje de error real que mandó Baileys/WhatsApp, para poder
      // diferenciar en los logs de Pterodactyl un loggedOut real (el
      // usuario cerró sesión desde el celular) de un badSession espontáneo
      // (problema del lado de WhatsApp, reportado como recurrente en la
      // propia librería: github.com/WhiskeySockets/Baileys/issues/860).
      //
      // BUG FIX (pérdida de sesión evitable): badSession a veces es
      // transitorio (ver issue de arriba). Antes se borraba la sesión al
      // primer badSession, perdiendo la vinculación aunque la causa fuera
      // pasajera. Ahora, SOLO para badSession, se hace un reintento único
      // con la MISMA sesión antes de darla por muerta; si en ese reintento
      // vuelve a fallar con badSession, recién ahí se borra. loggedOut/
      // forbidden/multideviceMismatch siguen borrando de inmediato porque
      // ahí no hay ambigüedad (la sesión fue invalidada a propósito).
      const FATAL_REASONS = {
        [DisconnectReason.loggedOut]: "loggedOut (401) — se cerró la sesión desde el celular o desde otro dispositivo vinculado",
        [DisconnectReason.forbidden]: "forbidden (403) — WhatsApp rechazó las credenciales",
        [DisconnectReason.multideviceMismatch]: "multideviceMismatch (411) — desfase de protocolo, hace falta actualizar Baileys",
        [DisconnectReason.badSession]: "badSession (500) — sesión inválida (puede ser transitorio del lado de WhatsApp)",
      };

      if (FATAL_REASONS[reason]) {
        const errMsg = lastDisconnect?.error?.message || "(sin mensaje adicional)";
        log.warn(`Motivo de desconexión fatal: ${FATAL_REASONS[reason]}\n   → Detalle de Baileys: ${errMsg}`);

        // FIX: la marca "ya reintenté" era global en memoria y se perdía con el
        // process.exit(1), así que NUNCA se acumulaba. Ahora se cuenta en disco.
        if (reason === DisconnectReason.badSession &&
            authBackup.noteBadSession(settings.baileys.authFolder) <= BADSESSION_MAX_RESTARTS) {
          // ESTRATEGIA ANTI-CAÍDAS (badSession frecuente):
          // 1er–2º fallo: reintento EN EL MISMO proceso (startBot). Mucho más
          //    rápido y no “tira” el panel/hosting. Antes siempre hacía
          //    process.exit → el bot se veía caído cada vez.
          // 3º–5º fallo: reinicio limpio del proceso (conservando sesión),
          //    por si Baileys dejó listeners/estado interno sucio.
          // Tras MAX: se borra la sesión (más abajo) y hay que volver a vincular.
          //
          // También se intenta restaurar creds.json.bak por si el archivo
          // quedó a medias en un corte anterior.
          try { authBackup.restoreCredsIfCorrupt(settings.baileys.authFolder, log); } catch (_) {}

          const fails = (() => {
            try {
              const f = require("path").join(settings.baileys.authFolder, "badsession.json");
              const j = JSON.parse(require("fs").readFileSync(f, "utf8"));
              return Array.isArray(j?.times) ? j.times.length : 1;
            } catch { return 1; }
          })();

          if (fails <= 2) {
            const wait = 5000 + (fails - 1) * 3000; // 5s, luego 8s
            log.warn(
              `badSession transitorio (intento ${fails}/${BADSESSION_MAX_RESTARTS}) — reintento en proceso en ${wait / 1000}s (sin tirar el bot).`
            );
            reconexion = Math.max(reconexion, fails);
            setTimeout(() => {
              try { startBot(); } catch (e) {
                log.error(`Reintento tras badSession falló: ${e?.message || e}`);
                setTimeout(() => process.exit(1), 2000);
              }
            }, wait);
            return;
          }

          log.warn(
            `badSession persistente (intento ${fails}/${BADSESSION_MAX_RESTARTS}) — reinicio limpio del proceso en 5s (sesión conservada).`
          );
          setTimeout(() => process.exit(1), 5000);
          return;
        }

        // Backup antes de borrar: si resulta que la sesión sí era
        // recuperable (falso positivo, corrupción parcial de un solo
        // archivo, etc.), queda una copia para poder revisarla o
        // restaurarla a mano en vez de perderla sin rastro.
        try {
          const sessionDir = settings.baileys.authFolder;
          if (fs.existsSync(sessionDir)) {
            const backupDir = `${sessionDir}_backup_${Date.now()}`;
            fs.cpSync(sessionDir, backupDir, { recursive: true });
            log.warn(`Backup de la sesión guardado en ${backupDir} antes de borrarla.`);
          }
        } catch (e) {
          log.error(`No se pudo hacer backup de la sesión antes de borrarla: ${e?.message || e}`);
        }

        clearSession();
        process.exit(1);
      }

      // BUG FIX: antes esto hacía `return` sin programar NINGÚN reintento
      // — el proceso de Node seguía "vivo" (por eso no se veía nada raro
      // en CPU/RAM del panel) pero el bot quedaba mudo para siempre, sin
      // volver a intentar conectar jamás, incluso si la sesión que lo
      // reemplazó se cerraba minutos después. Ahora sí reintenta, con un
      // poco más de margen para no pelear con una sesión recién abierta.
      // REFUERZO (2026-11-25): si OTRA copia usa la misma sesión, reintentar
      // cada 20 s para siempre hacía que se turnaran sin parar y se pisaran las
      // llaves ("Esperando mensaje" a ratos). Ahora espera cada vez más
      // (20 s → 1 min → 5 min → pausa 30 min) y avisa al owner al reconectar.
      if (reason === DisconnectReason.connectionReplaced) {
        // v2.6.51 · Se pasa evidencia (cuánto llevaba conectado el socket):
        // un 440 al poco de arrancar es el proceso viejo apagándose, no
        // prueba de otra copia; la pausa exige >= 2 hits fuertes.
        const g = mainConflictGuard.noteReplaced("main", Date.now(), { uptimeMs: Date.now() - bootTime });
        if (g.conflict) {
          log.error(`⚠️ Conflicto de sesión confirmado en el bot principal (${g.count} reemplazos 440 en 30 min). Pausa de ${Math.round(g.delayMs / 60000)} min. Revisa que no haya 2 procesos node corriendo.`);
          // v2.6.57 · Se guarda también la pausa real (backoff escalonado)
          // para el aviso agregado; se consume al reconectar.
          global.__esdeathMainConflict = { count: g.count, pauseMs: g.delayMs, pauseLevel: g.pauseLevel };
        } else {
          log.warn(`Conexión reemplazada (${g.count}x en 30 min, ${g.strongCount || 0} fuertes) — reintentando en ${Math.round(g.delayMs / 1000)}s.`);
        }
        setTimeout(startBot, g.delayMs);
        return;
      }

      reconexion++;

      const reasonMessages = {
        [DisconnectReason.connectionLost]:   "Se perdió la conexión.",
        [DisconnectReason.connectionClosed]: "Conexión cerrada.",
        [DisconnectReason.restartRequired]:  "Se requiere reinicio.",
        [DisconnectReason.timedOut]:         "Tiempo de conexión agotado.",
      };
      // BUG FIX: antes, pasado retriesLimit (15) intentos, se borraba la
      // sesión entera y se forzaba a re-vincular desde cero — sin importar
      // que la causa fuera algo tan pasajero como un corte de internet del
      // VPS. Ahora, para estos motivos de conectividad (ninguno implica
      // sesión inválida), se sigue reintentando indefinidamente con el
      // backoff topado en 30s, sin tocar la sesión jamás. Cada 15
      // intentos se deja un aviso más visible en el log para que quede
      // claro que lleva rato sin poder reconectar.
      if (reconexion % retriesLimit === 0) {
        log.error(`Ya van ${reconexion} intentos fallidos de reconexión — revisa la conexión a internet del VPS. La sesión NO se borra por esto.`);
      }
      const delay = Math.min(3000 * reconexion, 30000);
      // Diagnóstico: con código 0 (sin statusCode) el log no decía nada útil. Se añade el
      // mensaje real de Baileys y cuánto llevaba conectado para distinguir red, panel, etc.
      const discMsg = String(lastDisconnect?.error?.message || "sin mensaje").slice(0, 120);
      const uptimeS = Math.round((Date.now() - (bootTime || Date.now())) / 1000);
      log.warn(`${reasonMessages[reason] || `Desconexión (${reason})`} Reconectando en ${delay / 1000}s... (intento ${reconexion}) · motivo: ${discMsg} · conectado ${uptimeS}s`);
      setTimeout(startBot, delay);
    }
  });

  // Bienvenida/despedida: handler compartido (principal + misma lógica para subs)
  attachGroupParticipantsHandler(sock);

  // FIX (Ellen): Baileys agrupa varios mensajes en un solo "messages.upsert"
  // cuando hay carga o tras reconectar. handleMessagesInner() solo mira
  // messages[0], así que el bot principal IGNORABA el resto del lote (los
  // sub-bots no tenían el problema porque su motor ya entrega 1 a 1).
  // Ahora cada mensaje del lote se procesa por separado y en paralelo.
  // v2.6.28 · Antes cada mensaje del lote se lanzaba en paralelo SIN LÍMITE:
  // en una ráfaga (reconexión, grupo movido) decenas de handleMessages a la
  // vez saturaban el bucle y cada respuesta salía más lenta — los sub-bots,
  // que procesan de 1 en 1, no sufrían esto. Ahora máx. 4 en paralelo.
  sock.ev.on("messages.upsert", (payload) => {
    const list = Array.isArray(payload?.messages) ? payload.messages : [];
    const enqueuedAt = Date.now();
    let idx = 0;
    let running = 0;
    const pump = () => {
      while (idx < list.length && running < 4) {
        const m = list[idx++];
        // v2.6.195 · Un lote que esperó >30 s en esta cola ya es
        // viejo: no se ejecuta al llegar su turno (antes 45 s).
        if (payload.type === "notify" && Date.now() - enqueuedAt > 30_000) continue;
        running++;
        handleMessages(sock, { messages: [m], type: payload.type })
          .catch((error) => {
            logError("❌ Error no capturado procesando mensaje:", error);
          })
          .finally(() => {
            running--;
            pump();
          });
      }
    };
    pump();
  });

  // Anti-delete: detectar mensajes revocados en grupos con !antidelete on
  // v2.6.83 · Igual que en el motor de sub-bots: guardar view-once que
  // llegan por sincronización de historial tras una reconexión.
  sock.ev.on("messaging-history.set", ({ messages }) => {
    try {
      for (const m of messages || []) {
        require("./lib/viewOnceCache").remember(sock, m, downloadMediaMessage, pino({ level: "silent" }));
      }
    } catch (_) {}
  });

  sock.ev.on("messages.update", (updates) => {
    // v2.6.70 · Un update puede traer el contenido completo de una
    // view-once que el upsert entregó como stub (Baileys #2105): si trae
    // media view-once, guardarla para !vv. remember() filtra solo.
    try {
      for (const u of updates || []) {
        const m = u?.update?.message || u?.message;
        if (m && u?.key?.id) {
          require("./lib/viewOnceCache").remember(sock, { key: u.key, message: m }, downloadMediaMessage, pino({ level: "silent" }));
        }
      }
    } catch (_) {}
    // v2.6.62 · Un sub-bot opt-in apagado en el grupo no reenvía borrados.
    // v2.6.63 · Tampoco con !bot off en el grupo (mismo botOff del gate
    // de mensajes: db.getSettings(chat).botOff).
    handleAntiDelete(sock, updates, db, {
      isGroupLocked: (s, chat) => subGroupLocked(s, chat),
      isBotOff: (s, chat) => Boolean((db.getSettings(chat) || {}).botOff),
    }).catch(() => {});
  });

  // Recordatorios + cumpleaños: watchers globales (una sola vez por proceso)
  try {
    startReminderWatcher(() => sock);
    startBirthdayWatcher(() => sock, () => profiles.loadProfiles());
  } catch (_) {}
  } catch (error) {
    // Cualquier fallo ocurrido ANTES de que "connection.update" pudiera
    // resetear isRestarting cae acá. Se resetea a mano y se reintenta con
    // el mismo backoff que usa el resto de las reconexiones, en vez de
    // dejar el bot mudo para siempre (ver comentario al inicio de la función).
    isRestarting = false;
    reconexion++;
    const delay = Math.min(3000 * reconexion, 30000);
    log.error(`Error iniciando el bot (antes de conectar): ${error?.message || error}\n   Reintentando en ${delay / 1000}s... (intento ${reconexion})`);
    setTimeout(startBot, delay);
  }
}

// ════════════════════════════════════════════════════════════
//   MANEJADOR DE MENSAJES — reutilizado por el bot principal
//   y por cualquier sub-bot vinculado con !code
// ════════════════════════════════════════════════════════════
async function handleMessages(sock, payload) {
  // Fija el idioma del usuario al que se atiende para todo lo que se envíe
  // durante este mensaje (AsyncLocalStorage, ver lib/i18n.js).
  let lang = "es";
  try {
    const m0 = payload?.messages?.[0];
    const jid0 = m0?.key?.remoteJid;
    if (jid0) {
      const who = jid0.endsWith("@g.us") ? (m0.key.participant || jid0) : jid0;
      lang = i18n.getUserLang(who);
    }
  } catch {}
  return i18n.runAs(lang, () => handleMessagesInner(sock, payload));
}

async function handleMessagesInner(sock, { messages, type }) {
    // v2.6.70 · En upserts "append" (sync/historial) NO se ejecutan
    // comandos ni handlers, pero sí se guardan las view-once: antes se
    // descartaban enteros y !vv decía "no se guardó" para mensajes que
    // llegaron por sync.
    if (type === "append") {
      for (const m of messages || []) {
        try {
          if (m?.message && claimPassiveMessage(m.key?.remoteJid, m.key?.id)) {
            require("./lib/viewOnceCache").remember(sock, m, downloadMediaMessage, pino({ level: "silent" }));
          }
        } catch (_) {}
      }
      return;
    }
    if (type && type !== "notify") return;
    // v2.6.227 · Cuenta limitada por WhatsApp: en modo "ligero" (por defecto)
    // sigue contestando en grupos y chats conocidos; solo en modo total
    // (TIMELOCK_MODE=full) no se procesan comandos que no se podrían contestar.
    if (timelockWatch.isFullMode() && timelockWatch.isLocked(sock)) return;

    const msg = messages[0];
    if (!msg) return;

    // Guarda los mensajes "ver una vez" al llegar (con su media completo) para
    // que !vv pueda revelarlos luego aunque WhatsApp entregue la cita sin media.
    // Primer socket que ve este mensaje (los demás bots del grupo lo saltan
    // para las tareas pasivas). Ver claimPassiveMessage().
    // v2.6.70 · Un stub sin msg.message (solo key.isViewOnce, Baileys
    // #2105) NO consume el claim: antes lo consumía y la entrega buena
    // posterior se saltaba como "ya vista", así que remember nunca
    // guardaba. Un stub sin contenido no tiene nada que procesar, así
    // que el dedup pasivo no se degrada.
    const __firstSeen = msg.__esdeathAgentExec ? false : (msg.message ? claimPassiveMessage(msg.key?.remoteJid, msg.key?.id) : false);
    // Mantener fresca la caché compartida de grupos (una petición por grupo
    // para todos los bots; los sub-bots ya lo hacen en su motor).
    if (__firstSeen && String(msg.key?.remoteJid || "").endsWith("@g.us")) {
      try {
        const eng = require("./subbots-engine");
        if (!eng.getCachedGroupMeta(msg.key.remoteJid)) eng.getGroupMetaShared(sock, msg.key.remoteJid).catch(() => {});
      } catch (_) {}
    }
    if (__firstSeen) {
      try {
        require("./lib/viewOnceCache").remember(sock, msg, downloadMediaMessage, pino({ level: "silent" }));
      } catch (_) {}
    }

    // Ignorar mensajes generados por Baileys / otros bots (anti-loop).
    // FIX v2.6.19: ya NO se descartan los IDs "3EB0…": son los que generan
    // WhatsApp Web/Desktop para mensajes REALES de usuarios. Descartarlos
    // dejaba al bot mudo para cualquiera que escribiera desde la Web
    // (p. ej. el dueño de un sub-bot: a él no le funcionaba ningún comando
    // y a todos los demás sí). Los mensajes del propio bot ya se filtran
    // por _esdeathSentIds (ver fromMe más abajo) y los de otros bots
    // Baileys siguen cayendo por BAE5/B24E. Ver lib/messageFilters.js.
    const msgId = String(msg.key?.id || "");
    if (
      !msg.__esdeathAgentExec &&
      require("./lib/messageFilters").isLoopMessageId(msgId)
    ) {
      return;
    }
    // v2.6.215 · Mensaje que mandó OTRO bot de la flota (ver
    // __esdeathFleetSentIds): no es un humano escribiendo, se ignora.
    if (!msg.__esdeathAgentExec && msgId && globalThis.__esdeathFleetSentIds?.has(msgId)) return;

    // v2.6.99 · No responder mensajes viejos ni ediciones: al
    // reconectar WhatsApp entrega la cola que llegó con el bot
    // caído y la IA respondía todo lo viejo «ya resuelto»; un
    // mensaje EDITADO (protocolMessage MESSAGE_EDIT=14) llegaba
    // como nuevo y disparaba otra vez.
    if (!msg.__esdeathAgentExec) {
      // v2.6.192 · Veredicto anti-replay único: append/historial, sin
      // timestamp, edición (también envuelta), viejo >45 s y cola de
      // reconexión (enviado antes de conectar, marca __openAt) no se
      // ejecutan. Antes, tras subir una versión y reconectar, el bot
      // respondía todos los comandos viejos en cadena.
      const _verdict = require("./lib/messageGuard").replayVerdict(msg, {
        type: type || "notify",
        openAt: sock?.__openAt || 0,
      });
      if (!_verdict.execute) return;
    }


    // Respaldo: a veces Baileys no emite group-participants.update y solo
    // llega un messageStubType de alta/baja de participante.
    // v2.6.73 · Valores exactos del enum StubType de WhatsApp
    // (verificado contra el proto de Baileys 7.0.0): 27 = ADD,
    // 28 = REMOVE, 32 = LEAVE. Antes también se mapeaban 20/21/31,
    // pero 20 = GROUP_CREATE, 21 = GROUP_CHANGE_SUBJECT y 31 =
    // GROUP_PARTICIPANT_INVITE (invitado, aún no entró): con esos el
    // bot despedía a quien cambiaba el asunto del grupo y daba la
    // bienvenida a invitados que no habían entrado.
    if (msg.messageStubType && msg.key?.remoteJid?.endsWith("@g.us")) {
      const stub = Number(msg.messageStubType);
      let action = null;
      if (stub === 27) action = "add";
      else if (stub === 28 || stub === 32) action = "remove";
      if (action) {
        const params = msg.messageStubParameters || [];
        try {
          await processGroupParticipantAction(sock, msg.key.remoteJid, params, action);
        } catch (e) {
          logError("Error welcome vía messageStubType:", e);
        }
      }
    }

    if (!msg.message) return;

    const from = msg.key.remoteJid;

    // ── Ver estados automáticamente (toggle por socket: !statusview) ──
    // Los estados llegan con remoteJid = "status@broadcast" y no son chats
    // reales, así que se procesan aparte y no siguen al resto del flujo
    // (comandos, IA, anti-link, etc.).
    if (from === STATUS_JID) {
      if (!msg.key.fromMe) {
        try {
          const statusCfg = db.getSettings(getBotId(sock)) || {};
          if (statusCfg.statusview) {
            await sock.readMessages([
              { remoteJid: STATUS_JID, id: msg.key.id, participant: msg.key.participant },
            ]);
          }
        } catch (error) {
          logError("Error marcando estado como visto:", error);
        }
      }
      return;
    }

    const isGroup = from.endsWith("@g.us");

    // BUG FIX: en chats privados, msg.key.participant no existe
    // remoteJid es el JID del usuario directamente
    let sender = isGroup
      ? (msg.key.participant || msg.key.remoteJid)
      : msg.key.remoteJid;

    // Identidades extra del remitente (ver extraSenderJids): la cuenta propia si el
    // mensaje es fromMe, o el número real si el remitente llega como @lid.
    if (msg.key.fromMe) {
      msg.__selfJids = [sock.user?.id, sock.user?.lid].filter(Boolean);
    } else if (String(sender).endsWith("@lid")) {
      // v2.6.73 · Remitente @lid: resolver su número real TAMBIÉN en
      // privados (antes solo en grupos). En privado WhatsApp adjunta
      // remoteJidAlt con el número real; si no viene, se consulta el
      // mapa LID→PN de Baileys (getPNForLID). Sin esto, en privado el
      // owner no se reconocía y la economía/premium quedaban bajo los
      // dígitos del @lid: un usuario fantasma distinto de su cuenta.
      try {
        let pn = pickAltPnJid(msg.key, isGroup);
        if (!pn) pn = normalizePnJid(await sock.signalRepository?.lidMapping?.getPNForLID?.(sender));
        if (pn) {
          msg.__senderPn = pn;
          // En privado el remitente ES el chat: la identidad pasa a ser
          // el número real (owner, economía, premium, cooldowns). Las
          // respuestas siguen yendo a `from` (el @lid), como siempre.
          // En grupos `sender` no se toca (comportamiento de siempre;
          // __senderPn ya alimenta isOwner/isSocketOwner).
          if (!isGroup) sender = pn;
        }
      } catch {}
    }

    // v2.6.98 · fromMe en privado: Jinn escribe desde el teléfono del número
    // del bot y remoteJid es la OTRA persona, así que sender quedaba mal (el
    // !profile, la economía y la IA veían a la otra persona como si fuera
    // él). El remitente real es la propia cuenta del bot.
    if (msg.key.fromMe && !isGroup) {
      try { sender = getBotId(sock); } catch {}
    }

    if (msg.key.fromMe) {
      // Ignoramos los mensajes que el propio bot mandó (lo sabemos con
      // certeza por el ID, ver applyEsdeathBranding) para no crear loops.
      // Cualquier OTRO mensaje fromMe=true es porque el dueño del número
      // vinculado lo escribió de verdad con su teléfono (WhatsApp marca
      // fromMe=true en todo lo que sale de esa cuenta, sea el chat privado
      // consigo mismo, un grupo, o un chat con otra persona) — a partir de
      // ahora se procesa exactamente igual que el mensaje de cualquier otro
      // usuario, no solo si "parece" un comando.
      if (sock._esdeathSentIds?.has(msg.key.id)) return;
    }

    // ── !bot off: si este chat está desactivado, no corre NADA automático
    //    (mute, anti-privado, XP, AFK, minijuegos, anti-link, spawn de Pokémon,
    //    drops de Yu-Gi-Oh, etc.). Solo se deja pasar el comando "bot" para
    //    poder volver a activarlo. ──
    // v2.6.59 · También pasan los toggles de grupo (!welcome/!goodbye/
    // !antilink): aunque el bot esté apagado, el ajuste debe guardarse y
    // responderse; antes se tragaba en silencio y nunca quedaba guardado.
    if ((db.getSettings(from) || {}).botOff) {
      const _offBody = getMessageText(msg).trim();
      const _offPrefix = getBotPrefixes(sock).find((p) => p === "" || _offBody.startsWith(p));
      const _offCmd = _offPrefix === undefined ? "" : _offBody.slice(_offPrefix.length).trim().split(/\s+/)[0].toLowerCase();
      if (_offCmd !== "bot" && !isToggleCommand(_offCmd)) return;
    }

    // ── Sub-bots en modo opt-in: apagados en cada grupo hasta !bot on ──
    // El !bot de estos sub-bots se maneja acá (antes de !setprimary), para
    // que su dueño siempre pueda prenderlo aunque otro bot sea el primario.
    if (isGroup && subUsesOptIn(sock)) {
      const _sBody = getMessageText(msg).trim();
      const _sPrefix = getBotPrefixes(sock).find((p) => p !== "" && _sBody.startsWith(p));
      const [_sCmd = "", _sOpt = ""] = _sPrefix === undefined
        ? []
        : _sBody.slice(_sPrefix.length).trim().toLowerCase().split(/\s+/);
      if (_sCmd === "bot") {
        await handleSubBotGroupToggle(sock, msg, from, sender, _sOpt, _sPrefix);
        return;
      }
      // v2.6.59 · Los toggles de grupo pasan aunque el sub esté bloqueado
      // aquí: el ajuste debe guardarse y responderse, no tragarse en silencio.
      if (subGroupLocked(sock, from) && !isToggleCommand(_sCmd)) return;
    }

    // ── Silenciar temporalmente (!mute / !desmute) ──
    // Si el sender está en la lista de silenciados de este grupo y aún no
    // venció su tiempo, se borra el mensaje (requiere que el bot sea admin)
    // y se corta el procesamiento. Si ya venció, se limpia la entrada.
    // PORTADO de Naufrabot-base.
    if (isGroup) {
      try {
        const groupMutesCfg = db.getSettings(from) || {};
        const groupMutes = groupMutesCfg.mutedUsers || {};
        const muteExpiry = groupMutes[sender];
        if (muteExpiry) {
          if (Date.now() < muteExpiry) {
            try {
              const botIsAdminMute = await isBotAdmin(sock, from);
              if (botIsAdminMute) await sock.sendMessage(from, { delete: msg.key });
            } catch (error) {
              logError("Error borrando mensaje de usuario silenciado:", error);
            }
            return;
          } else {
            delete groupMutes[sender];
            db.setSettings(from, "mutedUsers", groupMutes);
          }
        }
      } catch (error) {
        logError("Error en chequeo de mute:", error);
      }
    }

    let body = getMessageText(msg).trim();
    // v2.6.69 · Tap en la lista de categorías del menú: se traduce al
    // comando equivalente ANTES del parseo de prefijo, así el tap pasa
    // por las mismas puertas que un comando escrito (bot off, primario
    // del grupo, anti-spam…) y reutiliza el render del caso menu. Los
    // rowIds ajenos no se tocan (menuTapToCommand devuelve null). Los
    // sub-bots llegan a este mismo handler (handleMessages), así que el
    // menú tocable funciona igual en principal y subs.
    const _menuTapCmd = menuTapToCommand(msg, (getBotPrefixes(sock) || [])[0] ?? settings.prefix ?? "!");
    if (_menuTapCmd) {
      body = _menuTapCmd;
      // v2.6.94 · El mensaje del toque se borra tras procesarlo: en
      // algunos WhatsApp el toque de OTRA persona se pinta como
      // «mensaje no compatible». Solo funciona si el bot es admin
      // del grupo; si no, falla en silencio y no pasa nada.
      sock.sendMessage(from, { delete: msg.key }).catch(() => {});
    }
    // v2.6.89 · Diagnóstico de botones (!probarbotones): confirma que el toque
    // LLEGÓ y por qué tipo de mensaje. Y avisa en consola de toques sin id.
    try {
      const _tap = tapInfo(msg);
      if (_tap.id && /^probe_/.test(_tap.id) && claimPassiveAction(from, msg.key?.id, "probe")) {
        await sock.sendMessage(from, { text: `✅ *Toque recibido*\nID: ${_tap.id}\nTipo: ${_tap.kind}` }, { quoted: msg });
        return;
      }
      if (_tap.kind && !_tap.id) {
        console.warn(`[botones] llegó un toque (${_tap.kind}) pero sin id reconocible — revisa el formato del fork`);
      }
    } catch (_) {}
    const directMessage = unwrapViewOnce(msg.message);
    const isImage = !!directMessage?.imageMessage;
    const quotedImageMessage = getQuotedImageMessage(msg);
    // v2.6.70 · PTV (nota de vídeo) cuenta como vídeo, directo y citado.
    const quotedVideoInfo = getQuotedVideoInfo(msg);
    const quotedVideoMessage = quotedVideoInfo?.node || null;
    const quotedVideoIsPtv = Boolean(quotedVideoInfo?.isPtv);
    const quotedImage = !!quotedImageMessage;
    const directVideoInfo = getDirectVideoInfo(directMessage);
    const directVideoNode = directVideoInfo?.node || null;
    const directVideoIsPtv = Boolean(directVideoInfo?.isPtv);
    const isVideo = !!directVideoNode;
    const quotedVideo = !!quotedVideoMessage;
    const owner1 = formatOwnerNumber(settings.bot.ownerNumber);
    // Número del comando !angel (no es owner)
    const owner2 = formatOwnerNumber(settings.bot.angelNumber || "");

    const senderIsOwner = isOwner(sender, settings, msg);

    // ── Usuarios bloqueados globalmente (!block / !banuser) ──
    // Solo Jinn pueden bloquear. El bot no responde nada (comandos ni chat).
    // Jinn nunca se ignoran aunque estuvieran en la lista por error.
    if (!isPrimaryOwner(sender, settings, msg) && isUserBlocked(sender, msg)) {
      return;
    }

    // ── Anti-privado (!antiprivado / !antipv on/off) ──
    // Si está activo en este socket, ignora (con un único aviso) cualquier
    // mensaje privado que no venga del owner. No aplica a mensajes de grupo.
    // PORTADO de Naufrabot-base.
    if (!isGroup && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
      const antipvCfg = db.getSettings(getBotId(sock)) || {};
      if (antipvCfg.antiPrivado) {
        try {
          if (!__antiPrivCooldown(`${getBotId(sock)}|${sender}`)) return;
          await sock.sendMessage(from, {
            text: "🚫 Este bot tiene los mensajes privados desactivados por ahora. Escríbele al owner o úsalo dentro de un grupo.",
          });
        } catch (error) {
          logError("Error avisando anti-privado:", error);
        }
        return;
      }
    }

    // ── Cache de mensajes para anti-delete ── (barato: Map compartido; se deja
    // en todos los sockets porque ignora fromMe y otro bot puede verlo normal)
    try { cacheMessage(msg); } catch (_) {}

    if (__firstSeen) {
      logMessage({ sock, msg, text: body, sender, chat: from, direction: "in", isSubBot: isSubBotSock(sock) });

      // ── XP automático por mensajes en grupos (premium: +50% y CD más corto) ──
      if (isGroup) {
        const premXp = typeof isSubBotPremium === "function" && isSubBotPremium(sock);
        addMessageXP(sender, from, { premium: Boolean(premXp) });
      }
      if (isGroup) {
        try { trackGroupActivity(from, sender); } catch (_) {}
      }
    }

    // ── Auto-DL hint: si hay link de YT/TikTok/IG y el grupo lo tiene activo ──
    if (isGroup && body && isAutoDlHintOn(db, from) && claimPassiveAction(from, msg.key?.id, "autodl")) {
      try {
        const link = detectMediaLink(body);
        if (link && !body.trim().startsWith(settings.prefix || "!")) {
          // Solo avisar 1 vez cada 45s por chat para no spamear
          const hintKey = `autodlhint:${from}`;
          const lastHint = (db.getSettings(from) || {})._lastAutoDlHint || 0;
          if (Date.now() - lastHint > 45000) {
            db.setSettings(from, "_lastAutoDlHint", Date.now());
            const pfx = (getBotPrefixes(sock)[0]) || settings.prefix;
            await sock.sendMessage(from, {
              text: `🔗 Link detectado. Prueba:\n• *${pfx}play* / *${pfx}mp4*\n• *${pfx}tiktok* / *${pfx}instagram* / *${pfx}fb*`,
            }, { quoted: msg });
          }
        }
      } catch (_) {}
    }

    // ── Contador de mensajes/comandos (!count, !topcount) ──
    // Se registra el mensaje acá (corre para TODO mensaje en un grupo, sea
    // comando o no). Si termina siendo un comando reconocido, se marca aparte
    // más abajo (ver "isCommand" cerca del switch) para no tener que volver
    // a tocar el archivo de perfiles dos veces por el mismo mensaje.
    if (isGroup && claimStatMessage(from, msg.key?.id)) recordMessageStat(sender, from, false); // v2.6.178

    // v2.6.182 · Handlers automáticos UNA sola vez por mensaje entre
    // todos los bots del grupo y ante replay del mismo id: antes AFK
    // (y mates/juegos) corría en cada socket y en cada reentrega.
    // No se corta el flujo: los demás sockets siguen hasta el dedup de
    // comandos, para no quemar el turno del bot primario.
    // v2.6.215 · Si el grupo tiene bot primario (!setprimary) y no soy yo,
    // no tomo el turno de lo automático (AFK, etc.): antes lo agarraba el
    // primer sub que veía el mensaje y respondía además del primario.
    const __passiveOnce = msg.__esdeathAgentExec ||
      (!(isGroup && yieldsToGroupPrimary(sock, from)) && claimPassiveAction(from, msg.key?.id));

    // ── v2.6.198 · !saudio: nota de voz que completa una espera ──
    // Tras anti-replay y dedup multi-bot (__passiveOnce): una sola vez.
    if (__passiveOnce && !msg.__esdeathAgentExec) {
      try {
        if (await handleSaudioVoiceArrival(sock, from, msg, sender)) return;
      } catch (error) {
        logError("Error en saudio (llegada de voz):", error);
      }
    }

    // ── v2.6.200 · !smusic: respuesta numerada a las opciones de minuto ──
    if (__passiveOnce && !msg.__esdeathAgentExec && body) {
      try {
        if (await handleSmusicChoiceReply(sock, from, msg, sender, body)) return;
      } catch (error) {
        logError("Error en smusic (elección de minuto):", error);
      }
    }

    // ── AFK: quita el estado AFK si el sender vuelve, y avisa si menciona/cita a un AFK ──
    if (__passiveOnce) try {
      // v2.6.222 · Todas las menciones, IDs @lid/número/dispositivo
      // reconocidos, y el propio !afk no quita el AFK.
      const __afkBody = String(body || "").trimStart();
      const __isAfkCmd = getBotPrefixes(sock).some((p) => p && __afkBody.startsWith(p) && /^afk(\s|$)/i.test(__afkBody.slice(p.length).trimStart()));
      const __afkMentions = (() => { const m = getCtxInfo(msg)?.mentionedJid; return Array.isArray(m) ? m : []; })();
      await checkAfk(sock, msg, sender, from, __afkMentions, getQuotedParticipant(msg), economy, {
        resolve: (jid) => resolveAfkIdentity(sock, from, jid),
        isAfkCommand: __isAfkCmd,
        ignoreJids: [sock?.user?.id, sock?.user?.lid].filter(Boolean),
      });
    } catch (error) {
      logError("Error en checkAfk:", error);
    }

    // ── Anti-virtex: mensajes enormes / control chars ──
    if (__passiveOnce && isGroup && body && isAntiVirtexOn(db, from) && isVirtex(body) && !senderIsOwner) {
      try {
        const botIsAdminV = await isBotAdmin(sock, from);
        if (botIsAdminV) {
          await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
          await sock.sendMessage(from, {
            text: `🛡️ Mensaje eliminado por *anti-virtex* (@${String(sender).split("@")[0]}).`,
            mentions: [sender],
          });
        }
      } catch (_) {}
      return;
    }

    // ── Minijuego de matemáticas: revisa si el mensaje es la respuesta a un problema pendiente ──
    try {
      const answered = __passiveOnce && await checkMathAnswer(sock, msg, sender, from, body);
      if (answered) return;
    } catch (error) {
      logError("Error en checkMathAnswer:", error);
    }

    // ── Cadena de palabras ──
    try {
      if (isGroup && !yieldsToGroupPrimary(sock, from) && claimPassiveAction(from, msg.key?.id, "wordchain") && (await checkWordChain(sock, msg, sender, from, body, {
        isOwner: senderIsOwner,
        isAdmin: async () => (await isAdmin(sock, from, sender, msg)) || (await isSocketOwner(sock, sender, senderIsOwner, msg, from)),
        canRespond: !yieldsToGroupPrimary(sock, from),
      }))) return;
    } catch (_) {}

    // ── Minijuegos (ahorcado, tic-tac-toe, adivina el número, trivia,
    // adivina el personaje): revisa si el mensaje responde a alguno pendiente ──
    try {
      const answeredGame = __passiveOnce && await checkGameAnswers(sock, msg, sender, from, body, economy);
      if (answeredGame) return;
    } catch (error) {
      logError("Error en checkGameAnswers:", error);
    }

    // ── Anti-link ──
    // El estado por grupo se guarda en db.js (clave = JID del grupo). Si el
    // grupo nunca lo configuró, se usa el valor por defecto de settings.js.
    const groupAntiLinkCfg = isGroup ? db.getSettings(from) : {};

    // Anti-status: borra menciones de estados en el grupo
    try {
      if (isGroup && claimPassiveAction(from, msg.key?.id, "antistatus")) {
        const aCfg = db.getSettings(from) || {};
        if (aCfg.antiStatus) {
          const m = msg.message || {};
          const isStatusMention =
            m.groupStatusMentionMessage ||
            m.protocolMessage?.type === 25 ||
            m.extendedTextMessage?.contextInfo?.quotedMessage?.groupStatusMentionMessage ||
            (typeof body === "string" && /estado|status/i.test(body) && m.extendedTextMessage?.contextInfo?.mentionedJid?.length);
          // Detección principal: groupStatusMentionMessage (campo de
          // Message) o protocolMessage STATUS_MENTION_MESSAGE (25).
          // v2.6.73: antes se buscaba el tipo 14 (MESSAGE_EDIT) y un
          // campo groupStatusMentionMessage dentro de contextInfo /
          // messageContextInfo que el proto no trae: señales muertas.
          const hasStatus =
            Boolean(m.groupStatusMentionMessage) ||
            m.protocolMessage?.type === 25 ||
            Boolean(m.extendedTextMessage?.contextInfo?.quotedMessage?.groupStatusMentionMessage);
          if (hasStatus) {
            const senderIsAdmin = await isAdmin(sock, from, sender, msg);
            if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
              try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
              await sock.sendMessage(from, {
                text: `🚫 @${String(sender).split("@")[0]} no se permiten *estados* en este grupo.`,
                mentions: [sender],
              });
              return;
            }
          }
        }
      }
    } catch (e) {
      logError("Error en antistatus:", e);
    }

    const antiLinkEnabled =
      groupAntiLinkCfg.antiLink !== undefined ? groupAntiLinkCfg.antiLink : settings.groups?.antiLink;
    if (__passiveOnce && isGroup && antiLinkEnabled && body.match(/https?:\/\/|chat\.whatsapp\.com\//i)) {
      try {
        const senderIsAdmin = await isAdmin(sock, from, sender, msg);
        const botIsAdmin = await isBotAdmin(sock, from);
        if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from)) && botIsAdmin) {
          await sock.sendMessage(from, {
            text: `⛔ Enlaces no permitidos, @${sender.split("@")[0]}.`,
            mentions: [sender],
          });
          await sock.groupParticipantsUpdate(from, [sender], "remove");
          return;
        }
      } catch (error) {
        logError("Error en anti-link:", error);
      }
    }

    // ── Automod: antispam + palabras prohibidas (por grupo, ver lib/automod.js) ──
    if (__passiveOnce && isGroup && !msg.key.fromMe) {
      try {
        const automod = require("./lib/automod");
        const consumed = await automod.onMessage({
          sock, msg, from, sender, body: body || "", db,
          isExempt: async () =>
            Boolean(senderIsOwner) ||
            (await isAdmin(sock, from, sender, msg)) ||
            (await isSocketOwner(sock, sender, senderIsOwner, msg, from)),
          isBotAdmin: () => isBotAdmin(sock, from),
        });
        if (consumed) return;
      } catch (e) {
        logError("Error en automod:", e);
      }
    }

    // ── Órdenes permanentes de Jinn (v2.6.196, lib/ownerOrders.js) ──
    // «De ahora en adelante si alguien agota tu paciencia, dale kick»:
    // se guarda en data/owner-orders.json y se cumple sola en cada
    // mensaje (principal y sub-bots, dedup por id + anti-replay 195).
    // Crear/listar/quitar por lenguaje natural: solo Jinn verificado.
    if (__passiveOnce && body && !msg.__esdeathAgentExec) {
      try {
        const ownerOrders = require("./lib/ownerOrders");
        const jinnVerified = isPrimaryOwner(sender, settings, msg);
        const intent = ownerOrders.classifyOrderIntent(body);
        // Solo si se llama al bot (nombre o @mención) o se dice que es una orden:
        // «siempre se la pasan…» en una charla normal no crea nada.
        const called = intent.kind !== "none" && (
          intent.kind === "remove_all_confirmed" ||
          require("./lib/aiMention").isBotMentioned(body, { botName: settings.bot?.name, botJid: sock.user?.id || "", msg }) ||
          (jinnVerified && /\b(?:nueva orden|orden permanente|te doy una orden|[oó]rdenes)(?![a-z])/i.test(body)));
        if (called) {
          const r = ownerOrders.handleNatural({
            text: body, isOwner: jinnVerified, sender, from, isGroup,
            mentionedJids: getCtxInfo(msg)?.mentionedJid || [],
            prefix: settings.prefix || "!",
          });
          if (r.handled) {
            await sock.sendMessage(from, { text: r.text }, { quoted: msg });
            return;
          }
        }
        if (!jinnVerified) {
          const r = await ownerOrders.evaluateMessage({
            sock, msg, from, sender, body: body || "", isGroup,
            mentionedJids: getCtxInfo(msg)?.mentionedJid || [],
            ownerNumber: settings.bot.ownerNumber,
            isOwnerTarget: () => Boolean(senderIsOwner),
            isSenderAdmin: () => isAdmin(sock, from, sender, msg),
            isBotAdmin: () => isBotAdmin(sock, from),
            runCommand: (cmd, args) => require("./lib/aiAgent").executeCommandAsUser(
              { sock, msg, from, sender, prefix: settings.prefix || "!" }, cmd, args),
            muteUser: async (ms) => {
              const cfg = db.getSettings(from) || {};
              const mutes = cfg.mutedUsers || {};
              mutes[sender] = Date.now() + ms;
              db.setSettings(from, "mutedUsers", mutes);
            },
            classifyInsult: async (text) => {
              const r = await require("./lib/aiProvider").chat({
                system: "Clasifica si el mensaje insulta o provoca a Esdeath (el bot) o a Jinn (su creador). Responde solo SI o NO.",
                history: [], prompt: String(text).slice(0, 500), timeoutMs: 8_000,
              });
              const v = String(r?.text || "").trim().toUpperCase();
              return v.startsWith("SI") || v.startsWith("SÍ") ? true : v.startsWith("NO") ? false : null;
            },
            type: type || "notify", openAt: sock?.__openAt || 0,
          });
          if (r.acted) return;
        }
      } catch (e) {
        logError("Error en ownerOrders:", e);
      }
    }

    // ── Modo Self: si está activado PARA ESTE GRUPO, solo responde al owner del socket
    //    dentro de ese grupo (no afecta a otros grupos ni al DM del socket). ──
    if (isGroup) {
      const groupSelfCfg = db.getSettings(from) || {};
      if (groupSelfCfg.self && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) return;
    }

    const botPrefixes = getBotPrefixes(sock);
    const usedPrefix = botPrefixes.find((p) => p === "" || body.startsWith(p));

    // ── Sin prefijo: IA si mencionan "Esdeath" / @bot; spawns en grupos ──
    if (usedPrefix === undefined) {
      // 1) Responder si escriben Esdeath o mencionan al bot (sin !)
      // FIX: antes `!msg.key.fromMe` dejaba fuera al dueño del sub-bot (WhatsApp marca
      // fromMe=true en todo lo que escribe la cuenta vinculada). Los mensajes que el propio
      // bot envía ya se filtran arriba con sock._esdeathSentIds, así que no hay bucle.
      if (body && body.length) {
        try {
          const aiMention = require("./lib/aiMention");
          // Respetar !setprimary también en la IA por mención
          if (isGroup && yieldsToGroupPrimary(sock, from)) return;
          const botJid = sock.user?.id || "";
          const botName =
            (typeof getBotDisplayName === "function" && getBotDisplayName(sock)) ||
            settings.bot?.name ||
            "Esdeath";
          let ownerFlag = false;
          try {
            if (isPrimaryOwner(sender, settings, msg)) ownerFlag = true;
            else if (typeof claimsToBeOwner === "function" && claimsToBeOwner(body))
              ownerFlag = "impostor";
          } catch (_) {}
          // Un solo bot responde por mensaje (si no hay primario)
          if (
            (aiMention.isBotMentioned(body, { botName, botJid, msg }) ||
              (typeof aiMention.isConfirmReply === "function" && aiMention.isConfirmReply(msg, body, botJid))) &&
            !claimMentionMessage(`${from}|${msg.key.id}`)
          ) return;
          // v2.6.110 · Privado normal, igual que en grupos, SIN
          // excepciones (Jinn, 2026-12-06: «No conmigo no, sin
          // excepciones»): comandos y jugadas responden para cualquiera,
          // y la IA solo responde cuando la llaman («Esdeath …»,
          // mención o confirmación citando al bot), también en el chat
          // consigo mismo del número del bot. La v2.6.108 hizo que la IA
          // respondiera a todo texto privado («Xd», «Q bárbaro») y Jinn
          // lo rechazó en vivo; la 109 dejó el chat consigo mismo como
          // excepción y también la rechazó.
          const dmAlways = false;
          const handled = await aiMention.tryHandle({
            sock,
            msg,
            from,
            sender,
            body,
            isGroup: Boolean(isGroup),
            botJid,
            botName,
            prefix: (getBotPrefixes(sock)[0]) || settings.prefix || "!",
            isOwner: ownerFlag,
            settings,
            alwaysReply: dmAlways,
            upsertType: type || "notify", // v2.6.195 · anti-replay con el type real
          });
          if (handled) return;
          // v2.6.109 · Texto sin comando y sin llamar al bot: silencio,
          // igual que en un grupo (sin pista automática).
        } catch (e) {
          logError("aiMention.tryHandle", e);
        }
      }
      // 1b) v2.6.206 · Audios automáticos por palabra clave (lib/audios.js,
      // lista en audios.json). Grupos: encendidos salvo !audios off.
      // Privado: apagados salvo !audios on. Un solo bot por mensaje
      // (claim "audios"); no responde a lo que escribe la propia cuenta.
      if (body && !msg.key.fromMe && !msg.__esdeathAgentExec) {
        try {
          const audios = require("./lib/audios");
          if (audios.audiosOn(db.getSettings(from) || {}, Boolean(isGroup))) {
            const hit = audios.matchAudio(body);
            if (hit && claimPassiveAction(from, msg.key?.id, "audios")) {
              await audios.sendMatchedAudio(sock, from, msg, hit.entry);
            }
          }
        } catch (e) {
          logError(`audios (${from})`, e);
        }
      }
      // 2) Spawns solo en grupos (mensajes que no son comando ni mención a la IA)
      if (isGroup && !msg.key.fromMe && claimPassiveAction(from, msg.key?.id, "spawn")) {
        try {
          await i18n.runAs("es", () => trySpawn(sock, from, true));
        } catch (e) {
          logError("pokemon.trySpawn", e);
        }
        try {
          await i18n.runAs("es", () => tryYgoDrop(sock, from, true));
        } catch (e) {
          logError("yugioh.tryYgoDrop", e);
        }
      }
      return;
    }
    if (!body.length) return;

    // ── Bot primario del grupo (!setprimary) ──
    // Si este grupo tiene un bot marcado como primario y no es este socket,
    // solo cede el turno si ese bot primario sigue siendo válido (parte de
    // la flota); si no, se abre el paso para que cualquier bot responda
    // (evita que el grupo se quede sin respuesta si el primario se
    // desvinculó por completo).
    //
    // BUG FIX: antes se exigía que getAllBotNumbers().has(groupPrimary) Y
    // que sock.groupMetadata() (llamada a la API en CADA mensaje) mostrara
    // al primario como participante. !setprimary ya no valida el número
    // resuelto contra getAllBotNumbers() (se sacó esa validación por líos
    // con @lid), así que ese "has()" casi nunca daba true y el filtro nunca
    // se activaba — todos los bots seguían respondiendo.
    //
    // BUG FIX #2: el intento siguiente (resolver todo a un único "número
    // canónico" con getBotIdentityMap().get(...)) mejoraba el caso anterior
    // pero seguía teniendo un único punto de falla: si esa resolución no
    // encontraba coincidencia (ej. sock.user.lid todavía no poblado al
    // guardar el primario), el valor guardado quedaba en un formato que
    // nunca volvía a matchear con nada — mismo síntoma, todos seguían
    // respondiendo. Ahora se usa getBotIdentityRecords(), que compara por
    // pertenencia al conjunto COMPLETO de identidades de cada bot (real +
    // @lid) en vez de depender de resolver a una sola forma primero.
    if (isGroup && yieldsToGroupPrimary(sock, from)) return;

    // v2.6.51 · `!use  potion` con doble espacio daba args[0] === "" y
    // caía en el texto de uso sin activar nada. Se parte por cualquier
    // cantidad de espacios, como el resto del parseo.
    // v2.6.74 · Parseo en lib/dmRouting.js: un prefijo solo («!», «/»)
    // ya no cae en «Comando desconocido», queda en silencio.
    const _parsedCmd = dmRouting.parseCommand(body, botPrefixes);
    let command = _parsedCmd.command;
    let args = _parsedCmd.args;
    if (!command) return;
    // v2.6.198 · «!sticker voz» = !saudio (sticker de audio con nota de voz).
    if ((command === "sticker" || command === "s") && /^(voz|audio)$/i.test(args[0] || "")) {
      command = "saudio";
      args = args.slice(1);
    }

    // v2.6.102 · Dedup AQUÍ, tras las puertas por socket (botOff,
    // opt-in, yieldsToGroupPrimary): antes el primer socket que
    // veía el mensaje quemaba el id aunque luego cediera al
    // primario, y el primario lo descartaba como duplicado —
    // ningún bot respondía comandos en grupos.
    if (!msg.__esdeathAgentExec && msgId) {
      const _dk = `${from}:${msgId}`;
      globalThis.__esdeathSeenMsgs = globalThis.__esdeathSeenMsgs || new Set();
      if (globalThis.__esdeathSeenMsgs.has(_dk)) return;
      globalThis.__esdeathSeenMsgs.add(_dk);
      if (globalThis.__esdeathSeenMsgs.size > 4000) {
        globalThis.__esdeathSeenMsgs = new Set([...globalThis.__esdeathSeenMsgs].slice(-2000));
      }
    }

    // v2.6.187 · Reglas configurables que Jinn pide a la IA para
    // cualquier comando (solo grupo/privado, cooldown, desactivar…).
    try {
      const _cr = require("./lib/commandRules");
      const _rule = _cr.load()[command];
      if (_rule) {
        const _gate = _cr.checkRule(command, {
          isGroup, isOwner: senderIsOwner, args, sender, from,
          isAdmin: _rule.adminOnly && isGroup ? await isAdmin(sock, from, sender, msg).catch(() => false) : false,
          target: getMentionedJid(msg) || getQuotedParticipant(msg),
          getInactivity: (u, g) => { try { return require("./profiles").getInactivity(u, g); } catch (_) { return null; } },
        });
        if (!_gate.ok) { await sock.sendMessage(from, { text: _gate.message }, { quoted: msg }); return; }
      }
    } catch (_) {}

    // ── Anti-spam de comandos (más de 6 en 8s) ──
    if (command && !senderIsOwner) {
      const spam = checkCommandSpam(sender);
      if (spam.blocked) {
        if (spam.first) {
          await sock.sendMessage(from, {
            text: "🚫 Vas muy rápido. Espera unos segundos antes de seguir usando comandos.",
          }, { quoted: msg });
        }
        return;
      }
    }

    // ── Dedup de reintentos (v2.6.51) ──
    // Mismo remitente + mismo comando + mismos args en 5 s: es un reintento
    // (el usuario cree que no se activó y lo manda otra vez) y se ignora en
    // silencio para no ejecutar dos veces ni duplicar respuestas.
    // Si el comando responde a un mensaje, el citado forma parte de la
    // clave: dos `!del` seguidos sobre mensajes distintos no colisionan.
    if (command) {
      const quotedStanza = getCtxInfo(msg)?.stanzaId || "";
      const dedupArgs = quotedStanza ? [...args, `↩${quotedStanza}`] : args;
      if (isDuplicateCommand(sender, command, dedupArgs)) return;
    }

    // ── Contador de comandos (!count, !topcount) ──
    // El mensaje ya se contó como "msg" más arriba; acá solo se marca que,
    // además, fue un intento de comando (tenga o no un case válido más abajo).
    if (isGroup && command) recordCommandStat(sender, from);

    // ── Encendido/Apagado del bot (!bot on/off) ──
    // CAMBIADO (2026-09-05): antes era global por socket (db.getSettings(botId)),
    // así que !bot off en un grupo apagaba el bot en TODOS lados. Ahora es
    // por chat: se guarda con clave `from` (el JID del grupo o del DM),
    // igual que ya se hacía con !soloadmin más abajo. Se ignora cualquier
    // comando salvo "bot" (así siempre se puede volver a encender ese
    // mismo chat con !bot on, o consultar el estado).
    const chatBotOff = Boolean((db.getSettings(from) || {}).botOff);
    // v2.6.59 · Los toggles de grupo pasan aunque el chat esté apagado (el
    // gate de arriba ya los dejó pasar; este es el segundo gate de botOff,
    // después del parseo del comando).
    if (chatBotOff && command !== "bot" && !isToggleCommand(command)) return;

    // ── Modo Privado global (!modeowner on/off) ──
    // Ignora a todo el que no sea owner, salvo que esté ejecutando
    // justamente el comando para desactivarlo.
    if (global.modoPrivadoOwner && !senderIsOwner && command !== "modeowner") return;

    // ── Modo Solo Admin por grupo (!soloadmin on/off) ──
    // Si está activo en este grupo, el bot ignora por completo (sin
    // avisar) cualquier comando de quien no sea admin del grupo u owner
    // del bot. Se deja pasar siempre "soloadmin" para que un admin pueda
    // desactivarlo si alguien se equivocó al activarlo.
    if (isGroup && command !== "soloadmin" && !senderIsOwner) {
      const groupCfg = db.getSettings(from) || {};
      if (groupCfg.adminOnly) {
        const senderIsAdmin = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdmin && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) return;
      }
    }

    // ── Gacha / Economía por grupo (!gacha on|off, !economia on|off) ──
    // v2.6.144 · Idea de Jenny: poder desactivar el gacha y la economía
    // en un grupo concreto. Se guarda en db settings con clave = JID del
    // grupo (gachaOff / economyOff), igual que antilink. Solo afecta a
    // ese grupo; el privado y los demás grupos siguen igual. Los comandos
    // de owner (setcoins, reseteconomy, setrw…) no se bloquean.
    if (isGroup && command !== "gacha" && command !== "economia" && command !== "economy") {
      const _grpCfg = db.getSettings(from) || {};
      if (_grpCfg.gachaOff && GACHA_GROUP_COMMANDS.has(command)) {
        await sock.sendMessage(from, {
          text: `📜 El *gacha* está desactivado en este grupo. Un admin puede activarlo con *${usedPrefix}gacha on*.`,
        }, { quoted: msg });
        return;
      }
      if (_grpCfg.economyOff && ECONOMY_GROUP_COMMANDS.has(command)) {
        await sock.sendMessage(from, {
          text: `💰 La *economía* está desactivada en este grupo. Un admin puede activarla con *${usedPrefix}economia on*.`,
        }, { quoted: msg });
        return;
      }
    }

    const mappedReaction = COMMAND_ALIASES[command];

    if (mappedReaction) {
      await handleAnimeReaction(sock, msg, sender, from, mappedReaction);
      return;
    }

    const mappedNsfw = NSFW_COMMAND_ALIASES[command];
    if (mappedNsfw) {
      await handleNsfwReaction(sock, msg, sender, from, mappedNsfw);
      return;
    }

    // ── Red de seguridad global: cualquier error no capturado dentro de un
    // comando (case) cae aquí en vez de tumbar el proceso o perderse en un
    // unhandledRejection silencioso. Se avisa al usuario y se loguea con
    // contexto (comando + chat) para poder depurarlo después.
    let __skipXp = false; // true si el comando no existe (no da XP)
    // v2.6.211 · "Escribiendo…" al instante (no retrasa nada); se quita
    // solo al responder. Apagar con TYPING=off.
    let __stopTyping = () => {};
    if (!msg.__esdeathAgentExec) {
      try { __stopTyping = require("./lib/typing").start(sock, from); } catch (_) {}
    }
    // ── Mejoras v2: rate-limit + delays + IA por mención ──
    if (esdeathHook) {
      try {
        const consumed = await esdeathHook.beforeCommand({
          sock, msg, from, sender,
          body: typeof body !== "undefined" ? body : "",
          command: command || null,
          args: typeof args !== "undefined" ? args : [],
          isGroup: Boolean(typeof isGroup !== "undefined" && isGroup),
          isOwner: Boolean(typeof senderIsOwner !== "undefined" && senderIsOwner),
          botJid: sock?.user?.id,
          botName: "Esdeath",
          prefix: typeof usedPrefix !== "undefined" ? usedPrefix : (settings.prefix || "!"),
          reply: (content) => sock.sendMessage(from, content, { quoted: msg }),
        });
        if (consumed) { __stopTyping(); return; }
      } catch (e) {
        logError("esdeathHook.beforeCommand", e);
      }
    }

    try {
    switch (command) {

      // ── BÁSICOS ───────────────────────────────────────────────────────────────
      case "lang":
      case "language":
      case "idioma":
      case "english":
      case "espanol":
      case "español": {
        let target = null;
        if (command === "english") target = "en";
        else if (command === "espanol" || command === "español") target = "es";
        else target = i18n.normalizeLang(args[0]);
        const current = i18n.getUserLang(sender);
        if (!target) {
          await sock.sendMessage(from, {
            text:
              "🌐 *Idioma / Language*\n\n" +
              `▸ Actual / Current: *${i18n.SUPPORTED[current]}*\n\n` +
              `• Español ➜ *${usedPrefix}lang es*\n` +
              `• English ➜ *${usedPrefix}lang en*`,
          }, { skipI18n: true });
          break;
        }
        i18n.setUserLang(sender, target);
        await sock.sendMessage(from, {
          text: target === "en"
            ? "🌐 Language set to *English*. The bot will now reply to you in English.\n" +
              "> Commands stay the same (e.g. *" + usedPrefix + "menu*).\n" +
              "> The first time a message is translated it may take a few seconds or show up in Spanish; after that it's instant.\n" +
              "> Use *" + usedPrefix + "lang es* to switch back to Spanish."
            : "🌐 Idioma cambiado a *Español*. El bot volverá a responderte en español.",
        }, { skipI18n: true });
        break;
      }

      case "ping":
      case "p": {
        await reactToMessage(sock, msg, "🏓");
        const t0 = Date.now();
        const mem = process.memoryUsage();
        const ramMB = (mem.rss / 1024 / 1024).toFixed(1);
        const heapMB = (mem.heapUsed / 1024 / 1024).toFixed(1);
        const uptimeSec = process.uptime();
        const uptimeStr = `${Math.floor(uptimeSec / 3600)}h ${Math.floor((uptimeSec % 3600) / 60)}m ${Math.floor(uptimeSec % 60)}s`;
        let plugins = 0;
        try { plugins = pluginCommands.size; } catch {}
        const sent = await sock.sendMessage(from, { text: "🏓 Calculando..." });
        const latency = Date.now() - t0;
        const pongText =
          `🏓 *Pong!*\n\n` +
          `⏱️ *Latencia:* ${latency} ms\n` +
          `💾 *RAM:* ${ramMB} MB (heap ${heapMB} MB)\n` +
          `⏳ *Uptime:* ${uptimeStr}\n` +
          `📦 *Plugins:* ${plugins}\n` +
          `🧩 *Node:* ${process.version}`;
        // BUG FIX: si por lo que sea "sent" (o sent.key) llega sin
        // definir, antes esto tiraba "Cannot read properties of
        // undefined (reading 'key')" y el comando entero fallaba. Ahora,
        // si no hay con qué editar, simplemente se manda como mensaje
        // nuevo en vez de editar el anterior.
        if (sent?.key) {
          await sock.sendMessage(from, { text: pongText, edit: sent.key });
        } else {
          await sock.sendMessage(from, { text: pongText });
        }
        break;
      }

      case "info":
        await reactToMessage(sock, msg, "ℹ️");
        await sock.sendMessage(from, {
          text: `*${toSansBold(getBotDisplayName(sock))}*\nDev: Jinn\nOwner: ${owner1}\nPrefijo: ${usedPrefix || getBotPrefixes(sock)[0]}` + (() => { const l = require("./lib/hostCredit").hostReferralLine(); return l ? `\n${l}` : ""; })(),
        });
        break;

      // !host / !hosting / !bytenode (v2.6.197): crédito ByteNode +
      // enlace de referido, solo cuando lo piden (sin spam).
      case "host":
      case "hosting":
      case "bytenode": {
        await reactToMessage(sock, msg, "⚡");
        await sock.sendMessage(from, { text: require("./lib/hostCredit").hostCommandText() }, { quoted: msg });
        break;
      }

      case "owner": {
        await reactToMessage(sock, msg, "👑");

        if (!owner1) {
          await sock.sendMessage(from, { text: "❌ No hay un owner configurado." }, { quoted: msg });
          break;
        }

        // Tarjeta de contacto nativa de WhatsApp (con la foto/bolita y botón de mensaje).
        // El campo waid es lo que hace que WhatsApp enlace el perfil real del número.
        const ownerVCard =
          `BEGIN:VCARD\n` +
          `VERSION:3.0\n` +
          `FN:Jinn\n` +
          `ORG:${getBotDisplayName(sock)};\n` +
          `TITLE:Owner y Desarrollador\n` +
          `TEL;type=CELL;type=VOICE;waid=${owner1}:+${owner1}\n` +
          `END:VCARD`;

        await sock.sendMessage(from, {
          contacts: {
            displayName: "Jinn",
            contacts: [{ displayName: "Jinn", vcard: ownerVCard }],
          },
        }, { quoted: msg });
        break;
      }

      // ── !angel: temática "ángel encantador", pensado igual que !owner pero ─────
      // con otro texto/diseño (mensaje de presentación + tarjeta de contacto).
      case "angel": {
        await reactToMessage(sock, msg, "😇");

        if (!owner2) {
          await sock.sendMessage(from, { text: "❌ No hay un número configurado para este comando." }, { quoted: msg });
          break;
        }

        const angelText =
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `😇✨ *¿Buscas un ángel encantador?*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n` +
          `🕊️ Del cielo bajó alguien especial para ti hoy. Un ángel hermoso, dulce y con una luz que ilumina cualquier conversación. 🤍✨\n\n` +
          `🪽 Encantador por dentro y por fuera, siempre con una palabra bonita para regalarte.\n\n` +
          `¿Quieres conocerlo? 👼 Aquí tienes su número.`;
        await sock.sendMessage(from, { text: angelText }, { quoted: msg });

        const angelVCard =
          `BEGIN:VCARD\nVERSION:3.0\nFN:Ángel Encantador 😇\nTITLE:Hermoso, dulce y celestial ✨\nTEL;type=CELL;type=VOICE;waid=${owner2}:+${owner2}\nEND:VCARD`;

        await sock.sendMessage(from, {
          contacts: {
            displayName: "Ángel Encantador 😇",
            contacts: [{ displayName: "Ángel Encantador 😇", vcard: angelVCard }],
          },
        }, { quoted: msg });
        break;
      }

      // ── !angel: personaje temático con tarjeta de contacto ─────────────────────
      case "angel":
      case "angelito":
      case "angelcelestial": {
        await reactToMessage(sock, msg, "😇");

        const angelText =
          `😇✨ ¿Buscas un ángel que te ilumine el día? 🕊️\n\n` +
          `🌟 Aquí llegó tu momento 👼💫 Un ángel encantador, hermoso y de alma pura está disponible para cuidarte y llenarte de luz.\n\n` +
          `👁️✨ ¿Quieres conocerlo? Aquí tienes su número.`;
        await sock.sendMessage(from, { text: angelText }, { quoted: msg });

        const angelVCard =
          `BEGIN:VCARD\nVERSION:3.0\nFN:Ángel Encantador 😇\nTITLE:Puro, hermoso y celestial\nTEL;type=CELL;type=VOICE;waid=${owner2}:+${owner2}\nEND:VCARD`;
        await sock.sendMessage(from, {
          contacts: {
            displayName: "Ángel Encantador",
            contacts: [{ displayName: "Ángel Encantador 😇", vcard: angelVCard }],
          },
        }, { quoted: msg });
        break;
      }

      case "myid":
        await reactToMessage(sock, msg, "🆔");
        await sock.sendMessage(from, {
          text: `*Tu identificador detectado*\n\nJID completo: ${sender}\nNumero limpio: ${formatOwnerNumber(`${sender}`.split(":")[0])}`,
        });
        break;

      case "help":
      case "menu":
      case "ayuda":
        await reactToMessage(sock, msg, "📋");
        {
          // v2.6.52 · El menú vuelve a ser como en el primer zip (2.6.14):
          // la lista completa clásica con su banner. Sin tarjeta home
          // (lib/menuHome.js, borrado) ni lista para tocar
          // (lib/menuPicker.js, borrado). La hora de Cuba sigue viniendo
          // de lib/havanaTime.js (v2.6.47, conservado).
          const { getHavanaHour } = require("./lib/havanaTime");
          const p = usedPrefix || getBotPrefixes(sock)[0] || settings.prefix;
          const pkgVersion = require("./package.json").version || "1.0.0";
          const pushName = msg.pushName || "Usuario";
          const botDisplayName = getBotDisplayName(sock);
          const totalUsers = (() => {
            try { return Object.keys(economy.loadEconomy()).length; } catch { return 1; }
          })();

          // Saludo del menú según la hora de CUBA (America/Havana), no la
          // del servidor: de 6:00 a 17:59 es "día", el resto (18:00 a 5:59)
          // es "noche". v2.6.47: el servidor va 4-5 h por delante y a las 3
          // de la mañana en Cuba el menú decía "este día" (Jinn).
          const menuHour = getHavanaHour();
          const menuIsDaytime = menuHour >= 6 && menuHour < 18;
          const menuTimeOfDay = menuIsDaytime ? "este día" : "esta noche";

          // Genera una línea por comando de reacción anime (con su función al
          // lado), leyendo directo de REACTION_COMMANDS para que el menú quede
          // siempre sincronizado si se agrega/quita alguna reacción — "prenar"
          // se excluye porque ya tiene su propia línea con texto a medida más
          // abajo. Todas las descripciones con needMention terminan en una
          // preposición ("a"/"con"), así que agregar "alguien." al final
          // siempre lee de forma natural.
          const animeReactionLines = Object.entries(REACTION_COMMANDS)
            .filter(([key]) => key !== "prenar")
            .map(([key, cfg]) => {
              const cmdLabel = [`${p}${key}`, ...cfg.aliases.map((a) => `${p}${a}`)]
                .map((c) => `\`${c}\``)
                .join(", ");
              const argsLabel = cfg.needMention ? " `<mention>`" : "";
              const desc = cfg.text.charAt(0).toUpperCase() + cfg.text.slice(1) + (cfg.needMention ? " alguien." : ".");
              return `▸ ${cmdLabel}${argsLabel} ➜ ${desc}`;
            })
            .join("\n\n");

          // Lema personalizado del sub-bot (beneficio premium: !setslogan)
          const premSlogan = (isSubBotSock(sock) && isSubBotPremium(sock))
            ? String(db.getSettings(getBotId(sock))?.slogan || "").trim()
            : "";

          // v2.6.73 · Crédito de hosting (patrocinio): línea en la lista
          // de categorías y en la caja de cierre del menú completo, solo
          // si HOST_CREDIT trae texto (config.js o variable del panel).
          // Sin HOST_CREDIT el menú queda byte a byte como siempre. Se
          // sanea a una sola línea corta para no empujar los límites
          // (caption ≤1024 no se toca; el texto único se compacta igual).
          // v2.6.80: el crédito viene puesto en config.js; una variable
          // del panel HOST_CREDIT=off (o no/false/0) lo oculta en ese
          // servidor sin tocar el zip.
          const _hostCreditLib = require("./lib/hostCredit");
          const hostCredit = _hostCreditLib.hostCredit();
          const hostReferralUrl = _hostCreditLib.hostReferralUrl();

          // v2.6.52 · Restaurado el menú del primer zip: la primera línea
          // vuelve a ser la caja de Esdeath, como siempre. El enlace del
          // canal sigue solo como texto en el panel INFO (nada de
          // "Reenviado" ni metadata de canal en el menú).
          const menuChannelLink = db.getSettings(getBotId(sock))?.channel_link || ESDEATH_CHANNEL_LINK;
          // v2.6.182 · Comandos custom de la IA (plugins/custom_*.js) en el menú.
          const customMenuSection = require("./lib/customMenu").customMenuSection(pluginCommands, p, toSansBold("COMANDOS PERSONALIZADOS"));

          let menuCaption =
              // v2.6.46 · El menú vuelve a ser como estaba antes (Jinn):
              // sin el bloque creador de Alya arriba — empieza con la caja
              // de Esdeath, como siempre.
              `╭━━━ ⌈ ❄️ 👑 ${toSansBold(botDisplayName)} 👑 ❄️ ⌋ ━━━╮\n` +
              `│ Atenta al llamado, @${sender.split("@")[0]}\n` +
              `│ ¿Qué designio reclamas ${menuTimeOfDay}?\n` +
              `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
              `┌─ ❄️ *ARCHIVOS DEL IMPERIO*\n` +
              `│ ❄ Bot Suprema › *${toSansBold(botDisplayName)}*\n` +
              `│ 📡 Canal Imperial › ${menuChannelLink}\n` +
              `│ 🧩 Rango › ${isSubBotSock(sock) ? (isSubBotPremium(sock) ? "Sub-bot Imperial 🔥" : "Sub-bot") : "General Principal"}\n` +
              (premSlogan ? `│ ✨ Decreto › ${premSlogan}\n` : "") +
              `│ 👤 Autoridad › ${senderIsOwner ? "Imperator (Owner)" : "Súbdito"}\n` +
              `│ 👨‍💻 Creador › Jinn\n` +
              `│ ⌨️ Prefijo › \`${p}\`\n` +
              `│ 📦 Versión › ^${pkgVersion}\n` +
              `│ ⏱️ Tiempo Activo › ${formatUptime(process.uptime())}\n` +
              `│ 👥 Súbditos › ${totalUsers}\n` +
              // v2.6.212 · Misma cifra que la web: comandos reales + nombres con alias.
              `│ 🔢 Arsenal › ${(() => { try { return require("./lib/cmdCounts").label(TOTAL_COMMANDS_COUNT); } catch { return TOTAL_COMMANDS_COUNT; } })()}\n` +
              (hostCredit ? `│ ⚡ ${hostCredit}\n` : "") +
              `└──────────────────────────────\n\n` +
              `💡 \`${p}menu cats\` · índice de dominios\n` +
              `💡 \`${p}menu <cat>\` · ej: \`${p}menu economia\`\n` +
              `💡 Nuevas: \`${p}menu texto\` · \`${p}menu medidores\` · \`${p}menu imperio\` · \`${p}menu social\`\n` +
              `💡 Despliega *Ver categorías* 👇 · en PC escribe \`${p}menu cats\`\n\n` +

              `❄️ ⚔️ ${toSansBold("ECONOMÍA")} ⚔️ ❄️\n` +
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
              `✦ Arsenal de comandos económicos para amasar fortuna en el Imperio.\n` +
              `▸ \`${p}work\`, \`${p}w\` ➜ Ganar coins trabajando.\n` +
              `▸ \`${p}balance\`, \`${p}bal\`, \`${p}coins\` \`<mention>\` ➜ Ver cuántos coins tienes.\n` +
              `▸ \`${p}coinflip\`, \`${p}flip\`, \`${p}cf\` \`<cantidad / cara|cruz>\` ➜ Apostar coins en un cara o cruz.\n` +
              `▸ \`${p}crime\` ➜ Ganar coins rápido.\n` +
              `▸ \`${p}daily\` ➜ Reclamar tu recompensa diaria (con racha).\n` +
              `▸ \`${p}deposit\`, \`${p}dep\`, \`${p}depositar\` ➜ Depositar tus coins en el banco.\n` +
              `▸ \`${p}economyboard\`, \`${p}eboard\`, \`${p}baltop\`, \`${p}ranking\`, \`${p}topcoins\` \`<page>\` ➜ Ranking de coins (billetera + banco) y tu posición.\n` +
              `▸ \`${p}casino\`, \`${p}apostar\` \`<cantidad>\` ➜ Apostar coins en las tragamonedas.\n` +
              `▸ \`${p}economyinfo\`, \`${p}einfo\`, \`${p}waittimes\`, \`${p}cooldowns\` ➜ Info de economía, ranking, salud y *todos los cooldowns visibles*.\n` +
              `▸ \`${p}givecoins\`, \`${p}pay\`, \`${p}coinsgive\` \`<cantidad / mention>\` ➜ Dar coins a un usuario.\n` +
              `▸ \`${p}setcoins\`, \`${p}setmoney\`, \`${p}setbalance\` \`<cantidad> [@user]\` ➜ Fija la *billetera* de un usuario al monto exacto (no toca el banco). *Solo owner.*\n` +
              `▸ \`${p}resetmoney\`, \`${p}resetcoins\`, \`${p}reiniciardinero\`, \`${p}resetbal\`, \`${p}resetbalance\` \`[@user]\` ➜ *Reinicia el dinero* de un usuario: pone *billetera y banco en 0*. No borra inventario ni cooldowns. Sin mención se aplica a ti. También sirve respondiendo al mensaje del usuario. *Solo owner.*\n` +
              `▸ \`${p}reseteconomy\`, \`${p}reseteco\`, \`${p}reiniciareconomia\`, \`${p}reiniciareco\` \`principal|all confirmar\` ➜ Reinicia la economía de *todos*. *Solo owner principal.* Usa *principal* (coins, bank, inventario, cooldowns) o *all* (lo anterior + gacha). Requiere escribir *confirmar*. Irreversible.\n` +
              `▸ \`${p}roulette\`, \`${p}rt\` \`<cantidad / color>\` ➜ Apostar coins en una ruleta.\n` +
              `▸ \`${p}slut\` ➜ Ganar coins de forma arriesgada.\n` +
              `▸ \`${p}steal\`, \`${p}robar\`, \`${p}rob\` \`<mention>\` ➜ Intentar robar coins a un usuario.\n` +
              `▸ \`${p}withdraw\`, \`${p}with\`, \`${p}retirar\` ➜ Retirar tus coins del banco.\n` +
              `▸ \`${p}minar\`, \`${p}mine\` ➜ Realizar trabajos de minería y ganar coins.\n` +
              `▸ \`${p}cofre\`, \`${p}coffer\` ➜ Reclamar tu cofre (cada 12h).\n` +
              `▸ \`${p}monthly\`, \`${p}mensual\` ➜ Reclamar tu recompensa mensual.\n` +
              `▸ \`${p}aventura\`, \`${p}adventure\` ➜ Ir de aventuras para ganar coins.\n` +
              `▸ \`${p}curar\`, \`${p}heal\`, \`${p}pocion\`, \`${p}potion\` \`<mention>\` ➜ Curar salud para salir de aventuras.\n` +
              `▸ \`${p}cazar\`, \`${p}hunt\` ➜ Cazar animales para ganar coins.\n` +
              `▸ \`${p}fish\`, \`${p}pescar\` ➜ Ganar coins pescando.\n` +
              `▸ \`${p}mazmorra\`, \`${p}dungeon\` ➜ Explorar mazmorras para ganar coins (mayor riesgo).\n` +
              `▸ \`${p}invoke\`, \`${p}ritual\`, \`${p}invocar\` ➜ Hacer un ritual arriesgado (cuesta 100 coins).\n` +
              `▸ \`${p}math\`, \`${p}matematicas\` \`<facil|medio|dificil|imposible|imposible2>\` ➜ Cálculos por dificultad: más difícil, más coins (hasta 16.000) y más tiempo.\n` +
              `▸ \`${p}ppt\` \`<piedra|papel|tijera>\` ➜ Jugar piedra, papel o tijera con el bot y gana o pierde coins.\n` +
              `▸ \`${p}weekly\`, \`${p}semanal\` ➜ Reclamar tu recompensa semanal.\n` +
              `▸ \`${p}shop\`, \`${p}tienda\` ➜ Ver la tienda de ítems (pociones, boosters…).\n` +
              `▸ \`${p}buy\`, \`${p}comprar\` \`<item> [cantidad]\` ➜ Comprar un ítem de la tienda.\n` +
              `▸ \`${p}inv\`, \`${p}inventario\`, \`${p}inventory\` ➜ Ver tu inventario.\n` +
              `▸ \`${p}usar\`, \`${p}use\` \`<item>\` ➜ Usar un ítem del inventario.\n` +
              `▸ \`${p}banco\`, \`${p}bank\` ➜ Guía del banco, préstamos e historial crediticio.\n` +
              `▸ \`${p}prestamo\`, \`${p}credito\`, \`${p}préstamo\`, \`${p}crédito\`, \`${p}loan\` \`<cantidad>\` ➜ Pedir un préstamo al banco (interés 12%, *8% en premium* 🔥 · 4 cuotas).\n` +
              `▸ \`${p}deuda\`, \`${p}deudas\` ➜ Ver el detalle de tus cuotas pendientes.\n` +
              `▸ \`${p}pagar\`, \`${p}pagardeuda\` \`<cantidad|all>\` ➜ Pagar cuota o liquidar el préstamo.\n` +
              `▸ \`${p}crediticio\`, \`${p}credithistory\` ➜ Consultar tu score y límite de crédito.\n` +
              `▸ \`${p}morosos\` ➜ Ranking de usuarios con deudas al banco.\n` +
              `▸ \`${p}negocio\`, \`${p}business\` \`[1-10]\` ➜ Ver/comprar negocios (varios slots).\n` +
              `▸ \`${p}cobrar\`, \`${p}collect\` \`[nº]\` ➜ Cobrar ganancias (todos o uno).\n` +
              `▸ \`${p}vendernegocio\`, \`${p}sellbusiness\`, \`${p}venderbiz\` \`<nº>\` ➜ Vender un negocio (65% del costo).\n` +
              `▸ \`${p}mejorarnegocio\`, \`${p}upgradenegocio\`, \`${p}upgradebusiness\` \`<nº>\` ➜ Subir nivel del negocio (+18%/nivel).\n` +
              `▸ \`${p}invertir\`, \`${p}invest\` \`<cantidad>\` ➜ Invertir coins (riesgo/recompensa, CD 30 min). *Premium:* mejores probabilidades 🔥\n` +
              `▸ \`${p}interes\`, \`${p}interés\`, \`${p}interest\`, \`${p}cobrarinteres\` ➜ *Premium 🔥* Cobra el interés diario de tu banco (1.5%/día, hasta 7 días acumulados).\n` +
              `▸ \`${p}duelo\`, \`${p}retar\`, \`${p}apuesta\` \`@user <cantidad>\` ➜ Retar a un usuario apostando coins.\n` +
              `▸ \`${p}aceptarduelo\`, \`${p}acceptduel\` ➜ Aceptar un duelo pendiente.\n` +
              `▸ \`${p}cofreprem\`, \`${p}cofrepremium\`, \`${p}premchest\`, \`${p}vipchest\` ➜ Cofre premium de coins (cada 20h). *Premium.*\n` +
              `▸ \`${p}clan\`, \`${p}clanes\` ➜ Sistema de clanes de economía.\n` +
              `▸ \`${p}ecoevent\`, \`${p}eventoeconomia\`, \`${p}economyevent\` ➜ Eventos de economía. *Solo owner.*\n` +
              `▸ \`${p}adoptar\`, \`${p}mimascota\`, \`${p}mipet\` ➜ Adopta y cuida tu mascota.\n` +
              `▸ \`${p}darcomida\`, \`${p}alimentarpet\`, \`${p}paseomascota\`, \`${p}paseopet\`, \`${p}renombrar\`, \`${p}soltarmascota\`, \`${p}topmascotas\` ➜ Alimenta, pasea, renombra o suelta tu mascota y mira el top.\n` +
              `▸ \`${p}expedicion\`, \`${p}cobrarexp\` ➜ Envía a tu mascota de expedición y cobra lo ganado.\n` +
              `▸ \`${p}blackjack\`, \`${p}veintiuna\` \`<cantidad>\` ➜ Blackjack contra el bot apostando coins.\n` +
              `▸ \`${p}loteria\` ➜ Lotería del Imperio.\n` +
              `▸ \`${p}logros\` ➜ Tus logros y recompensas.\n\n` +

              `✧ 🎭 ${toSansBold("JUEGOS")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Minijuegos para jugar en el chat, en solitario o contra otros. Todos dan coins al ganar.\n` +
              `▸ \`${p}ahorcado\`, \`${p}hangman\`, \`${p}hangmanstop\` ➜ Adivina la palabra letra por letra (o completa). Cancela con \`${p}ahorcadostop\`.\n` +
              `▸ \`${p}ttt\`, \`${p}tictactoe\` \`<mention>\` ➜ Tic-tac-toe contra otro usuario. Responde con el número de casilla (1-9). Cancela con \`${p}tttstop\`.\n` +
              `▸ \`${p}adivina\`, \`${p}adivinanumero\`, \`${p}guessnumber\`, \`${p}guessnumberstop\` \`[máximo]\` ➜ Adivina el número (1-máximo, por defecto 100). Da pistas de más alto/bajo y qué tan cerca estás. Cancela con \`${p}adivinastop\`.\n` +
              `▸ \`${p}trivia\` ➜ Pregunta de trivia (anime primero, cultura general si falla) con 4 opciones. Responde con el número.\n` +
              `▸ \`${p}fruta\`, \`${p}frutas\`, \`${p}adivinafruta\`, \`${p}guessfruit\`, \`${p}fruitstop\` ➜ Adivina la fruta: sale una foto, una pista o las letras revueltas. Escribe su nombre y gana coins. Cancela con \`${p}frutastop\`.\n` +
              `▸ \`${p}adivinapj\`, \`${p}guesschar\`, \`${p}adivinapersonaje\`, \`${p}guesscharstop\` ➜ Adivina el personaje a partir de una imagen. Cancela con \`${p}adivinapjstop\`.\n` +
              `▸ \`${p}ajedrez\`, \`${p}chess\`, \`${p}chessstop\` \`[mention]\` ➜ Partida de ajedrez contra otro usuario o contra el bot. Juega con notación algebraica (ej: e4, Nf3). Cancela con \`${p}ajedrezstop\`.\n` +
              `▸ \`${p}conecta4\`, \`${p}c4\`, \`${p}4enlinea\`, \`${p}conecta4stop\` \`<mention>\` ➜ Conecta 4 (columnas 1-7). Cancela con \`${p}c4stop\`.\n` +
              `▸ \`${p}memoria\` ➜ Empareja 4 pares (escribe dos números, ej: 3 7). Cancela con \`${p}memoriastop\`.\n` +
              `▸ \`${p}juegostats\`, \`${p}gamestats\`, \`${p}statsjuegos\` \`<mention>\` ➜ Ver tus victorias (o las de otro usuario) en cada minijuego.\n` +
              `▸ \`${p}cadena\`, \`${p}wordchain\`, \`${p}palabras\` ➜ Cadena de palabras: sigue con la última letra.\n` +
              `▸ \`${p}wordle\` ➜ Adivina la palabra de 5 letras.\n` +
              `▸ \`${p}buscaminas\`, \`${p}minas\`, \`${p}bm\` ➜ Buscaminas en el chat.\n` +
              `▸ \`${p}acertijo\`, \`${p}adivinanza\`, \`${p}emojiquiz\`, \`${p}pista\`, \`${p}resp\`, \`${p}respuesta\` ➜ Acertijos y quiz de emojis (responde o pide pista).\n\n` +

              `✧ 🔴 ${toSansBold("POKÉMON")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ RPG completo: captura, IVs, naturalezas, tipos, piedras, medallas, NPC y más.\n` +
              `▸ \`${p}pokemon\`, \`${p}pkm\`, \`${p}pokemenu\` ➜ Menú detallado del sistema.\n` +
              `▸ \`${p}starter\`, \`${p}inicial\` \`<nombre>\` ➜ Elegir Pokémon inicial.\n` +
              `▸ \`${p}pokedaily\`, \`${p}dailypoke\` ➜ Recompensa diaria (balls, poción, coins).\n` +
              `▸ \`${p}pokecenter\`, \`${p}centropokemon\`, \`${p}healpoke\` ➜ Centro Pokémon (cura + poción).\n` +
              `▸ \`${p}catch\`, \`${p}capturar\`, \`${p}atrapar\` \`<nombre>\` ➜ Capturar el Pokémon salvaje del grupo.\n` +
              `▸ \`${p}pokehunt\`, \`${p}huntpoke\` ➜ Forzar aparición (cuesta coins, cooldown).\n` +
              `▸ \`${p}pokespawn\` \`on|off\` ➜ Activa/desactiva las apariciones automáticas en el grupo (admins; apagado por defecto).\n` +
              `▸ \`${p}pcatch\`, \`${p}spawn\`, \`${p}actualpoke\` ➜ Ver el spawn actual del chat.\n` +
              `▸ \`${p}pokedex\`, \`${p}pd\`, \`${p}mypokemon\`, \`${p}mispokemon\` \`[página]\` ➜ Ver tu equipo (máx. 6).\n` +
              `▸ \`${p}box\`, \`${p}pc\`, \`${p}cajapoke\` \`[página]\` ➜ Caja de almacenamiento.\n` +
              `▸ \`${p}nationaldex\`, \`${p}dexnacional\`, \`${p}pokedexnacional\` \`[página]\` ➜ Pokédex nacional (vistos/capturados).\n` +
              `▸ \`${p}pinfo\`, \`${p}pokeinfo\`, \`${p}pokemoninfo\` \`<nombre|nº>\` ➜ Info, sprite, XP y evolución.\n` +
              `▸ \`${p}ivs\`, \`${p}iv\` \`[nº]\` ➜ Ver IVs del Pokémon.\n` +
              `▸ \`${p}compare\`, \`${p}comparar\` \`<nº> <nº>\` ➜ Comparar dos del equipo.\n` +
              `▸ \`${p}pokesearch\`, \`${p}buscarpoke\` \`<texto|shiny|rareza>\` ➜ Buscar en tu colección.\n` +
              `▸ \`${p}select\`, \`${p}elegir\`, \`${p}selectpoke\` \`<nº>\` ➜ Elegir Pokémon principal.\n` +
              `▸ \`${p}nickname\`, \`${p}apodo\`, \`${p}nickpoke\` \`<nº> <nombre>\` ➜ Poner apodo.\n` +
              `▸ \`${p}release\`, \`${p}liberar\`, \`${p}releasepoke\` \`<nº>\` ➜ Liberar del equipo.\n` +
              `▸ \`${p}massrelease\`, \`${p}liberarmasivo\` \`<common|uncommon|rare>\` ➜ Liberar por rareza.\n` +
              `▸ \`${p}depositpoke\`, \`${p}guardarpoke\`, \`${p}pokedeposit\` \`<nº>\` ➜ Guardar en la caja.\n` +
              `▸ \`${p}sacarpoke\`, \`${p}withdrawpoke\`, \`${p}pokewithdraw\` \`<nº>\` ➜ Sacar de la caja.\n` +
              `▸ \`${p}wondertrade\`, \`${p}intercambiom\` \`<nº>\` ➜ Wonder Trade (intercambio aleatorio).\n` +
              `▸ \`${p}evolve\`, \`${p}evolucionar\` \`<nº>\` ➜ Evolucionar por nivel.\n` +
              `▸ \`${p}usestone\`, \`${p}piedra\` \`<nº> <piedra>\` ➜ Evolucionar con piedra.\n` +
              `▸ \`${p}useitem\`, \`${p}usaritem\` \`<item> <nº>\` ➜ Usar ítem (poción, caramelo, etc.).\n` +
              `▸ \`${p}holditem\`, \`${p}equiparitem\` \`<nº> <item|none>\` ➜ Equipar objeto.\n` +
              `▸ \`${p}battle\`, \`${p}duelopoke\`, \`${p}peleapoke\` \`@user\` ➜ Desafiar a batalla PvP.\n` +
              `▸ \`${p}acceptbattle\`, \`${p}aceptarbatalla\`, \`${p}acceptpoke\`, \`${p}atacar\`, \`${p}huir\` ➜ Aceptar batalla · \`${p}attack\` atacar · \`${p}run\` huir.\n` +
              `▸ \`${p}npctrainer\`, \`${p}entrenador\`, \`${p}npcpoke\` \`[nº]\` ➜ Pelear vs NPC / líderes de gimnasio.\n` +
              `▸ \`${p}badges\`, \`${p}medallas\` ➜ Ver tus medallas.\n` +
              `▸ \`${p}tradepoke\`, \`${p}poketrade\`, \`${p}intercambiop\` \`@user <nº>\` ➜ Ofrecer *intercambio* de un Pokémon de tu equipo (el otro debe ofrecer uno a cambio y luego \`${p}accepttrade\`).\n` +
              `▸ \`${p}accepttrade\` / \`${p}canceltrade\`, \`${p}aceptartrade\`, \`${p}cancelartrade\` ➜ Aceptar o cancelar un intercambio pendiente.\n` +
              `▸ \`${p}regalarpoke\`, \`${p}giftpoke\`, \`${p}darpokemon\`, \`${p}regalarpokemon\` \`@user <nº>\` ➜ *Regalar* un Pokémon de tu equipo al usuario (un solo sentido, sin pedir nada a cambio). El nº es la posición en \`${p}pokedex\`. Si su equipo está lleno, va a su caja. Si equipo y caja están llenos, no se regala.\n` +
              `▸ \`${p}pokeshop\`, \`${p}pshop\`, \`${p}poketienda\` ➜ Tienda (balls, ítems, piedras).\n` +
              `▸ \`${p}buyball\` / \`${p}buyitem\`, \`${p}comprarball\`, \`${p}buyballs\`, \`${p}compraritem\`, \`${p}buypokeitem\` ➜ Comprar con coins.\n` +
              `▸ \`${p}balls\` / \`${p}pokeitems\`, \`${p}pokeballs\`, \`${p}misballs\`, \`${p}pokeitem\` ➜ Ver inventario de balls e ítems.\n` +
              `▸ \`${p}pokeprofile\`, \`${p}trainer\` ➜ Perfil de entrenador.\n` +
              `▸ \`${p}poketop\`, \`${p}ptop\`, \`${p}toppoke\` ➜ Ranking de entrenadores.\n\n` +

              `✧ 🎴 ${toSansBold("YU-GI-OH")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Colección de cartas, sobres, duelos, trades y ranking (YGOPRODeck).\n` +
              `▸ \`${p}yugioh\`, \`${p}ygo\`, \`${p}ygomenu\` ➜ Menú completo del sistema.\n` +
              `▸ \`${p}ygoshop\`, \`${p}ygotienda\` ➜ Tienda de sobres.\n` +
              `▸ \`${p}ygopack\`, \`${p}sobre\`, \`${p}abrirsobre\` \`[tipo]\` ➜ Abrir sobre (starter/classic/premium/legendary).\n` +
              `▸ \`${p}cartas\`, \`${p}ygodeck\`, \`${p}ygocollection\`, \`${p}miscartas\` \`[página]\` ➜ Tu colección.\n` +
              `▸ \`${p}ygoinfo\`, \`${p}cardinfo\`, \`${p}cartainfo\` \`<nombre|nº>\` ➜ Info + imagen de carta.\n` +
              `▸ \`${p}ygoclaim\`, \`${p}reclamarcarta\` ➜ Reclamar carta suelta del grupo.\n` +
              `▸ \`${p}ygodrop\` \`on|off\` ➜ Activa/desactiva los drops automáticos de cartas en el grupo (admins; apagado por defecto).\n` +
              `▸ \`${p}ygosell\`, \`${p}vendercarta\` \`<nº>\` ➜ Vender carta por polvo.\n` +
              `▸ \`${p}ygofav\`, \`${p}ygofavorite\` \`<nº>\` ➜ Marcar carta favorita.\n` +
              `▸ \`${p}ygoduel\`, \`${p}dueloygo\` \`@user\` ➜ Desafiar a duelo.\n` +
              `▸ \`${p}acceptygo\`, \`${p}aceptarygo\` ➜ Aceptar duelo pendiente.\n` +
              `▸ \`${p}ygoplay\`, \`${p}jugarygo\` \`<nº>\` ➜ Jugar una carta en el duelo.\n` +
              `▸ \`${p}ygoforfeit\`, \`${p}rendirseygo\` ➜ Rendirse en el duelo.\n` +
              `▸ \`${p}ygotrade\`, \`${p}tradeygo\` \`@user <nº>\` ➜ Ofrecer intercambio de cartas.\n` +
              `▸ \`${p}acceptygotrade\` / \`${p}cancelygotrade\`, \`${p}aceptarygotrade\`, \`${p}cancelarygotrade\` ➜ Aceptar o cancelar trade.\n` +
              `▸ \`${p}ygoprofile\`, \`${p}ygostats\`, \`${p}duelista\` ➜ Perfil de duelista.\n` +
              `▸ \`${p}ygotop\`, \`${p}ytop\`, \`${p}topygo\` ➜ Ranking de duelistas.\n\n` +

              `✧ 📜 ${toSansBold("GACHA")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos de Gacha para reclamar e intercambiar personajes.\n` +
              `▸ \`${p}buycharacter\`, \`${p}buychar\`, \`${p}buyc\` \`<waifu>\` ➜ Comprar un personaje en venta.\n` +
              `▸ \`${p}charimage\`, \`${p}waifuimage\`, \`${p}cimage\`, \`${p}wimage\` \`<waifu>\` ➜ Ver una imagen aleatoria de un personaje.\n` +
              `▸ \`${p}charinfo\`, \`${p}winfo\`, \`${p}waifuinfo\` \`<waifu>\` ➜ Ver información de un personaje.\n` +
              `▸ \`${p}claim\`, \`${p}c\`, \`${p}reclamar\` \`<cite / waifu>\` ➜ Reclamar un personaje.\n` +
              `▸ \`${p}delclaimmsg\` ➜ Restablecer el mensaje al reclamar un personaje.\n` +
              `▸ \`${p}deletewaifu\`, \`${p}delwaifu\`, \`${p}delchar\` \`<waifu>\` ➜ Eliminar un personaje reclamado.\n` +
              `▸ \`${p}favoritetop\`, \`${p}favtop\` ➜ Ver el top de personajes favoritos.\n` +
              `▸ \`${p}gachainfo\`, \`${p}ginfo\`, \`${p}infogacha\` ➜ Ver tu información de gacha.\n` +
              `▸ \`${p}giveallharem\` \`<mention>\` ➜ Regalar todos tus personajes a otro usuario.\n` +
              `▸ \`${p}givechar\`, \`${p}givewaifu\`, \`${p}regalar\` \`<waifu / mention>\` ➜ Regalar un personaje a otro usuario.\n` +
              `▸ \`${p}harem\`, \`${p}waifus\`, \`${p}claims\` \`<mention>\` ➜ Ver tus personajes reclamados.\n` +
              `▸ \`${p}haremshop\`, \`${p}tiendawaifus\`, \`${p}wshop\` \`<page>\` ➜ Ver los personajes en venta.\n` +
              `▸ \`${p}removesale\`, \`${p}removerventa\` \`<waifu>\` ➜ Eliminar un personaje en venta.\n` +
              `▸ \`${p}robwaifu\`, \`${p}robarwaifu\` \`<mention>\` ➜ Intentar robar un personaje a otro usuario.\n` +
              `▸ \`${p}hbattle\`, \`${p}batallawaifu\`, \`${p}harembattle\`, \`${p}battlerw\`, \`${p}dueloharem\` \`@user [char]\` ➜ Batalla de personajes del harem.\n` +
              `▸ \`${p}haccept\`, \`${p}aceptarharem\`, \`${p}accepthbattle\` \`[char]\` ➜ Aceptar batalla de harem.\n` +
              `▸ \`${p}hbcancel\`, \`${p}cancelhbattle\` ➜ Cancelar batalla de harem pendiente.\n` +
              `▸ \`${p}rollwaifu\`, \`${p}rw\`, \`${p}roll\` ➜ Waifu o husbando aleatorio (envía imagen del personaje). Enfriamiento: 15 min.\n` +
              `▸ \`${p}rw5\`, \`${p}multirw5\`, \`${p}rwx5\` ➜ Roll x5 de waifus.\n` +
              `▸ \`${p}rw10\`, \`${p}multirw10\`, \`${p}rwx10\` ➜ Roll x10 de waifus.\n` +
              `▸ \`${p}waifu\` ➜ Personaje femenino aleatorio (solo waifus). Reclamable con !claim. Mismo costo/enfriamiento que !rw.\n` +
              `▸ \`${p}neko\` ➜ Personaje "neko"/catgirl aleatorio. Reclamable con !claim. Mismo costo/enfriamiento que !rw.\n` +
              `▸ \`${p}sell\`, \`${p}vender\` \`<valor> <waifu>\` ➜ Poner un personaje a la venta.\n` +
              `▸ \`${p}serieinfo\`, \`${p}ainfo\`, \`${p}animeinfo\` \`<nombre>\` ➜ Información de un anime.\n` +
              `▸ \`${p}serielist\`, \`${p}slist\`, \`${p}animelist\` ➜ Listar series del bot.\n` +
              `▸ \`${p}setclaimmsg\`, \`${p}setclaim\` \`<texto>\` ➜ Modificar el mensaje al reclamar un personaje.\n` +
              `▸ \`${p}trade\`, \`${p}intercambiar\` \`<tu personaje / personaje 2>\` ➜ Intercambiar un personaje con otro usuario.\n` +
              `▸ \`${p}vote\`, \`${p}votar\` \`<waifu>\` ➜ Votar por un personaje para subir su valor.\n` +
              `▸ \`${p}waifusboard\`, \`${p}waifustop\`, \`${p}topwaifus\`, \`${p}wtop\` \`<page>\` ➜ Ver el top de personajes con mayor valor.\n` +
              `▸ \`${p}setfavourite\`, \`${p}setfav\` \`<waifu>\` ➜ Establecer tu claim favorito.\n` +
              `▸ \`${p}deletefav\`, \`${p}delfav\` \`<waifu>\` ➜ Borrar tu claim favorito.\n\n` +

              `✧ ❄️ ${toSansBold("DESCARGAS")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos de Descargas para descargar archivos de varias fuentes.\n` +
              `▸ \`${p}play\`, \`${p}mp3\`, \`${p}playaudio\`, \`${p}ytmp3\` \`<búsqueda o link>\` ➜ Busca y descarga audio de YouTube.\n` +
              `▸ \`${p}mp4\`, \`${p}ytmp4\`, \`${p}play2\`, \`${p}playvideo\` \`<búsqueda o link>\` ➜ Busca y descarga video de YouTube en 480p. Prueba varios servidores en cascada si alguno falla, para mayor confiabilidad.\n` +
              `▸ \`${p}pinterest\`, \`${p}pin\`, \`${p}pint\` \`<búsqueda>\` ➜ Buscar imágenes en Pinterest (se envían en *álbum*).\n` +
              `▸ \`${p}pinterestvid\`, \`${p}pinvid\` \`<búsqueda>\` ➜ Buscar videos en Pinterest.\n` +
              `▸ \`${p}ytsearch\`, \`${p}search\`, \`${p}yts\` \`<búsqueda>\` ➜ Buscar videos de YouTube.\n` +
              `▸ \`${p}tiktoksearch\`, \`${p}ttsearch\`, \`${p}tts\` \`<búsqueda>\` ➜ Buscar videos de TikTok.\n` +
              `▸ \`${p}fb\`, \`${p}facebook\` \`<link>\` ➜ Descargar un video de Facebook.\n` +
              `▸ \`${p}twitter\`, \`${p}x\`, \`${p}xdl\` \`<link>\` ➜ Descargar un video/imagen de Twitter/X.\n` +
              `▸ \`${p}tiktok\`, \`${p}tt\` \`<link> [-mp3]\` ➜ Descargar un video de TikTok (o su audio con \`-mp3\`).\n` +
              `▸ \`${p}ig\`, \`${p}instagram\`, \`${p}reel\` \`<link>\` ➜ Descargar contenido de Instagram.\n` +
              `▸ \`${p}mediafire\`, \`${p}mf\`, \`${p}mfdl\` \`<link>\` ➜ Descargar un archivo de MediaFire.\n` +
              `▸ \`${p}capcut\`, \`${p}cc\` \`<link>\` ➜ Descargar plantilla de CapCut.\n` +
              `▸ \`${p}deezer\`, \`${p}dz\` \`<link de track>\` ➜ Info y vista previa de Deezer.\n` +
              `▸ \`${p}fbmp3\`, \`${p}fbaudio\`, \`${p}facebookmp3\` \`<link>\` ➜ Audio MP3 de un video de Facebook.\n` +
              `▸ \`${p}wallpaper\`, \`${p}wp\`, \`${p}fondo\`, \`${p}wallpapers\` \`<búsqueda>\` ➜ Buscar wallpapers.\n` +
              `▸ \`${p}cosplay\` \`<búsqueda> [cantidad]\` ➜ Fotos de cosplay (cosplaytele).\n` +
              `▸ \`${p}spotify\`, \`${p}music\` \`<link>\` ➜ Descargar una canción de Spotify (solo link directo, ya no busca por nombre).\n` +
              `▸ \`${p}scdl\`, \`${p}sc\` \`<link>\` ➜ Descargar una canción de SoundCloud.\n` +
              `▸ \`${p}scsearch\`, \`${p}scbuscar\`, \`${p}scb\` \`<nombre>\` ➜ Buscar canciones en SoundCloud.\n` +
              `▸ \`${p}ams\`, \`${p}applemusicsearch\` \`<nombre>\` ➜ Buscar canciones en Apple Music.\n` +
              `▸ \`${p}apk\`, \`${p}aptoide\`, \`${p}apkdl\` \`<nombre>\` ➜ Buscar y descargar una app de Android.\n` +
              `▸ \`${p}song\`, \`${p}quecancion\`, \`${p}shazam\`, \`${p}songfinder\`, \`${p}whatmusic\` \`<responde a un audio/video>\` ➜ Identifica qué canción suena.\n` +
              `▸ \`${p}stickersearch\`, \`${p}stickerbuscar\` \`<búsqueda>\` ➜ Buscar packs y enviarlos como *paquete instalable* (Stickerly).\n` +
              `▸ \`${p}stickermov\`, \`${p}smov\` \`<búsqueda>\` ➜ Buscar solo packs de stickers *animados*.\n` +
              `▸ \`${p}pruebat\`, \`${p}libro\`, \`${p}libros\` \`<búsqueda> [-pdf|-epub]\` ➜ Buscar y descargar libros de la biblioteca digital PruébaT (OptiShield).\n\n` +

              `✧ 🪞 ${toSansBold("PERFILES")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos de Perfil para ver y configurar tu perfil.\n` +
              `▸ \`${p}profile\`, \`${p}perfil\` \`<mention/cite>\` ➜ Tarjeta de perfil con *foto de perfil*, nivel, XP, rango en el grupo, coins, banco y personajes. Menciona o responde a alguien para ver el suyo.\n` +
              `▸ \`${p}leaderboard\`, \`${p}lboard\`, \`${p}lb\` \`<page>\` ➜ Top de usuarios con más experiencia.\n` +
              `▸ \`${p}level\`, \`${p}lvl\` \`<mention>\` ➜ Ver tu nivel y experiencia actual.\n` +
              `▸ \`${p}count\`, \`${p}mensajes\`, \`${p}messages\`, \`${p}msgcount\` \`<mention>\` ➜ Ver cuántos mensajes/comandos mandaste en el grupo (últimos 30 días).\n` +
              `▸ \`${p}topcount\`, \`${p}topmensajes\`, \`${p}topmsgcount\`, \`${p}topmessages\` \`<page>\` ➜ Top de mensajes del grupo (últimos 30 días).\n` +
              `▸ \`${p}topinactive\`, \`${p}inactivos\` ➜ Miembros menos activos del grupo.\n` +
              `▸ \`${p}setgenre\` \`<hombre|mujer>\` ➜ Establecer tu género.\n` +
              `▸ \`${p}delgenre\` ➜ Eliminar tu género.\n` +
              `▸ \`${p}setbirth\` \`<dia/mes/año>\` ➜ Establecer tu fecha de cumpleaños.\n` +
              `▸ \`${p}delbirth\` ➜ Borrar tu fecha de cumpleaños.\n` +
              `▸ \`${p}setdescription\`, \`${p}setdesc\` \`<texto>\` ➜ Establecer tu descripción.\n` +
              `▸ \`${p}deldescription\`, \`${p}deldesc\` ➜ Eliminar tu descripción de perfil.\n` +
              `▸ \`${p}marry\`, \`${p}casarse\` \`<mention>\` ➜ Casarte con alguien.\n` +
              `▸ \`${p}divorce\`, \`${p}divorciarse\` ➜ Divorciarte de tu pareja.\n` +
              `▸ \`${p}ship\`, \`${p}amor\`, \`${p}shipo\` \`<@user1> <@user2>\` ➜ Calculadora de amor entre dos personas.\n` +
              `▸ \`${p}setpasatiempo\`, \`${p}sethobby\` \`<texto>\` ➜ Establecer tu pasatiempo.\n` +
              `▸ \`${p}delpasatiempo\`, \`${p}delhobby\` ➜ Eliminar tu pasatiempo del perfil.\n` +
              `▸ \`${p}afk\` \`<motivo>\` ➜ Activar el modo ausente (AFK).\n` +
              `▸ \`${p}rankcard\`, \`${p}card\`, \`${p}tarjetarank\` \`[@user]\` ➜ Tu tarjeta de rango con nivel y XP.\n\n` +

              `✧ 🛡️ ${toSansBold("GRUPOS")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos para administradores de grupos.\n` +
              `▸ \`${p}tagall\` ➜ Menciona a todos en el grupo.\n` +
              `▸ \`${p}hidetag\`, \`${p}tag\`, \`${p}htag\` \`<texto>\` ➜ Envía un mensaje mencionando a todos (oculto).\n` +
              `▸ \`${p}abrir\`, \`${p}open\` ➜ Abre el grupo para que todos puedan escribir.\n` +
              `▸ \`${p}cerrar\`, \`${p}close\` ➜ Cierra el grupo para solo administradores.\n` +
              `▸ \`${p}closet\` \`<10min|2h|1d|1mes>\` ➜ Cierra el grupo por un tiempo y lo reabre solo.\n` +
              `▸ \`${p}kick\`, \`${p}ban\` \`<mención/cite>\` ➜ Expulsar a un usuario del grupo (no a admins ni owners). Requiere que *tú* y *el bot* seáis admins (los owners del bot también pueden).\n` +
              `▸ \`${p}del\`, \`${p}borrar\`, \`${p}delete\`, \`${p}eliminar\` ➜ Borra el mensaje al que respondes (solo admins; el bot también tiene que ser admin).\n` +
              `▸ \`${p}mute\` \`<mención/cite> <tiempo>\` ➜ Silencia a un usuario (borra sus mensajes) por 30s/30m/1h/1d.\n` +
              `▸ \`${p}desmute\` \`<mención/cite>\` ➜ Quita el silencio a un usuario.\n` +
              `▸ \`${p}sorteo\` \`<premio>\` ➜ Elige un ganador random entre los participantes del grupo.\n` +
              `▸ \`${p}promote\`, \`${p}promover\` \`<mención/cite>\` ➜ Ascender a un usuario a admin. Requiere que *tú* y *el bot* seáis admins (los owners del bot también pueden).\n` +
              `▸ \`${p}demote\`, \`${p}degradar\` \`<mención/cite>\` ➜ Quitar admin a un usuario. Requiere que *tú* y *el bot* seáis admins (los owners del bot también pueden).\n` +
              `▸ \`${p}link\` ➜ Obtener el enlace de invitación del grupo.\n` +
              `▸ \`${p}revoke\`, \`${p}restablecer\` ➜ Restablecer el enlace del grupo.\n` +
              `▸ \`${p}setgpname\` \`<nombre>\` ➜ Cambiar el nombre del grupo.\n` +
              `▸ \`${p}setgpdesc\` \`<descripción>\` ➜ Cambiar la descripción del grupo.\n` +
              `▸ \`${p}setgpbanner\` ➜ Cambiar la foto del grupo (responde a una imagen).\n` +
              `▸ \`${p}groupinfo\`, \`${p}gp\` / \`${p}grupoinfo\` ➜ Ver información del grupo.\n` +
              `▸ \`${p}admins\`, \`${p}listadmins\`, \`${p}adminlist\`, \`${p}grupolink\`, \`${p}linkgrupo\`, \`${p}infogp\`, \`${p}infogrupo\` ➜ Lista de administradores.\n` +
              `▸ \`${p}linkgp\`, \`${p}grouplink\` ➜ Enlace del grupo (bot admin).\n` +
              `▸ \`${p}miembros\` ➜ Total de miembros y admins.\n` +
              `▸ \`${p}randommember\`, \`${p}someone\`, \`${p}aleatorio\`, \`${p}miembrorandom\` ➜ Elige un miembro al azar.\n` +
              `▸ \`${p}reglas\`, \`${p}rules\`, \`${p}normas\` ➜ Normas sugeridas del Imperio.\n` +
              `▸ \`${p}setprimary\`, \`${p}setbot\` \`<mención>\` ➜ Elige qué bot (principal o sub-bot) responde comandos en este grupo cuando hay varios presentes.\n` +
              `▸ \`${p}resetprimary\`, \`${p}resetbot\`, \`${p}resetprimario\` ➜ Quita el bot primario para que todos vuelvan a responder.\n` +
              `▸ \`${p}welcome\`, \`${p}bienvenida\` \`on|off\` ➜ Activa/desactiva bienvenida al entrar.\n` +
              `▸ \`${p}goodbye\`, \`${p}despedida\` \`on|off\` ➜ Activa/desactiva despedida al salir.\n` +
              `▸ \`${p}setwelcome\`, \`${p}setbienvenida\` \`<texto>\` ➜ Mensaje de bienvenida ({user}, {grupo}).\n` +
              `▸ \`${p}nsfw\` \`on|off\` ➜ Activa/desactiva NSFW (admins del grupo u owners).\n` +
              `▸ \`${p}bot\` \`on|off\` ➜ Activa/desactiva el bot en este chat (apagado = ningún proceso automático; solo responde a ${p}bot). *Sub-bots nuevos:* vienen apagados en todos los grupos; su dueño los prende grupo por grupo con ${p}bot on.\n` +
              `▸ \`${p}pokespawn\` \`on|off\` ➜ Apariciones automáticas de Pokémon en el grupo.\n` +
              `▸ \`${p}ygodrop\` \`on|off\` ➜ Drops automáticos de cartas Yu-Gi-Oh en el grupo.\n` +
              `▸ \`${p}antilink\` \`on|off\` ➜ Expulsa a quien mande enlaces (admins exentos).\n` +
              `▸ \`${p}audios\`, \`${p}audio\` \`on|off\` ➜ Audios automáticos por palabra clave en este chat (apagados por defecto, se encienden con on).\n` +
              `▸ \`${p}menuaudios\`, \`${p}listaaudios\`, \`${p}menuaudio\`, \`${p}audioslista\`, \`${p}menuadios\` ➜ Lista de palabras que disparan un audio.\n` +
              `▸ \`${p}comunidad\`, \`${p}usuarioscomunidad\`, \`${p}communitycount\`, \`${p}miembroscomunidad\` ➜ Cuenta los miembros reales (únicos) de la comunidad y sus grupos.\n` +
              `▸ \`${p}gacha\` \`on|off\` ➜ Activa/desactiva el gacha en este grupo (admins).\n` +
              `▸ \`${p}economia\`, \`${p}economy\` \`on|off\` ➜ Activa/desactiva la economía en este grupo (admins).\n` +
              `▸ \`${p}adminonly\`, \`${p}onlyadmin\`, \`${p}soloadmin\` \`on|off\` ➜ Solo admins usan comandos.\n` +
              `▸ \`${p}alerts\`, \`${p}alertas\` \`on|off\` ➜ Avisa cambios de nombre, foto, descripción y ajustes.\n` +
              `▸ \`${p}warn\`, \`${p}advertir\` \`<mention> [razón]\` ➜ Advierte a un usuario.\n` +
              `▸ \`${p}warns\`, \`${p}advertencias\` \`<mention>\` ➜ Ver advertencias.\n` +
              `▸ \`${p}delwarn\`, \`${p}borrarwarn\`, \`${p}unwarn\`, \`${p}quitarwarn\`, \`${p}resetwarns\`, \`${p}limpiarwarns\` \`<mention> [n|all]\` ➜ Quitar advertencias.\n` +
              `▸ \`${p}setwarnlimit\` \`<número>\` ➜ Límite de warns antes de kick.\n` +
              `▸ \`${p}listnum\`, \`${p}listanum\` \`<prefijo>\` ➜ Lista miembros por prefijo (ej: 52).\n` +
              `▸ \`${p}kicknum\` \`<prefijo>\` ➜ Expulsa miembros por prefijo (bot admin).\n` +
              `▸ \`${p}antistatus\` \`on|off\` ➜ Borra menciones de estados en el grupo.\n` +
              `▸ \`${p}setgoodbye\`, \`${p}setdespedida\` \`<texto>\` ➜ Mensaje de despedida ({user}, {grupo}).\n` +
              `▸ \`${p}antidelete\`, \`${p}antidel\` \`on|off\` ➜ Reenvía los mensajes borrados en el grupo.\n` +
              `▸ \`${p}antivirtex\`, \`${p}antivirtexto\` \`on|off\` ➜ Borra mensajes enormes o con caracteres raros (virtex).\n` +
              `▸ \`${p}antispam\`, \`${p}antiflood\` \`on|off\` ➜ Anti-spam y anti-flood del grupo.\n` +
              `▸ \`${p}antipalabras\`, \`${p}badwords\`, \`${p}antiinsultos\` \`on|off\` ➜ Filtro de palabras prohibidas e insultos.\n` +
              `▸ \`${p}autodl\`, \`${p}autodlhint\` \`on|off\` ➜ Sugiere el comando de descarga al pegar un link (admins).\n` +
              `▸ \`${p}encuesta\`, \`${p}poll\` \`<pregunta | opciones>\` ➜ Crear una encuesta en el grupo.\n` +
              `▸ \`${p}topactivos\`, \`${p}activos\` ➜ Miembros más activos del grupo.\n` +
              `▸ \`${p}members\`, \`${p}membercount\`, \`${p}totalmiembros\` ➜ Conteo de miembros del grupo.\n` +
              `▸ \`${p}ownergrupo\`, \`${p}groupowner\`, \`${p}creadorgrupo\` ➜ Owner del grupo.\n` +
              `▸ \`${p}descgrupo\`, \`${p}groupdesc\`, \`${p}descripciongrupo\` ➜ Descripción del grupo.\n` +
              `▸ \`${p}nombregrupo\`, \`${p}groupname\`, \`${p}subject\` ➜ Nombre del grupo.\n` +
              `▸ \`${p}adminscount\`, \`${p}cuantosadmins\`, \`${p}soyadmin\`, \`${p}amadmin\`, \`${p}botadmin\`, \`${p}esbotadmin\` ➜ Admins: cuántos hay y si tú o el bot lo sois.\n` +
              `▸ \`${p}grupoid\`, \`${p}chatid\`, \`${p}idgrupo\` ➜ ID del chat o grupo.\n` +
              `▸ \`${p}mencionados\`, \`${p}mentions\`, \`${p}quienmenciona\` ➜ Quién ha mencionado a quién.\n` +
              `▸ \`${p}todosids\`, \`${p}listids\` ➜ IDs de todos los miembros.\n` +
              `▸ \`${p}silenciados\`, \`${p}mutedinfo\` ➜ Usuarios silenciados del grupo.\n` +
              `▸ \`${p}activosapprox\`, \`${p}onlineapprox\` ➜ Actividad aproximada del grupo.\n` +
              `▸ \`${p}bienvenidastatus\`, \`${p}welcomestatus\`, \`${p}antilinkstatus\`, \`${p}statusantilink\` ➜ Estado de bienvenida y antilink del grupo.\n` +
              `▸ \`${p}fantasma\`, \`${p}ghostping\` ➜ Detecta menciones fantasma.\n\n` +

              `✧ 🗝️ ${toSansBold("UTILIDADES")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Pequeñas herramientas para tu noche.\n` +
              `▸ \`${p}get\`, \`${p}fetch\` \`<url>\` ➜ Realizar una solicitud GET a una página web.\n` +
              `▸ \`${p}pfp\`, \`${p}getpic\` \`<mention/cite>\` ➜ Ver la foto de perfil de un usuario.\n` +
              `▸ \`${p}git\`, \`${p}gitclone\` \`<url/nombre>\` ➜ Buscar y descargar un repositorio de GitHub.\n` +
              `▸ \`${p}revelar\`, \`${p}vv\`, \`${p}readvo\`, \`${p}read\`, \`${p}readviewonce\`, \`${p}reveal\`, \`${p}openvo\` \`<responde a ver una vez>\` ➜ Reenvía el media *normal* (se puede ver siempre). *Normal:* solo fotos. *Premium / owner:* fotos, videos y audios.\n` +
              `▸ \`${p}translate\`, \`${p}trad\`, \`${p}traducir\` \`<idioma> <texto/cite>\` ➜ Traducir un texto a otro idioma.\n` +
              `▸ \`${p}tourl\` \`<cite>\` ➜ Convertir una imagen, video o sticker en un enlace de *Permafrost CDN* (por defecto dura 7 días; el bot te dice cuánto dura).\n` +
              `▸ \`${p}qr\` \`<texto/enlace>\` ➜ Generar un código QR.\n` +
              `▸ \`${p}pvt\` \`<cite>\` ➜ Convertir un video en nota de video circular.\n` +
              `▸ \`${p}tovideo\`, \`${p}ptv2video\`, \`${p}nota\` \`<cite>\` ➜ Nota de video circular → video normal.\n` +
              `▸ \`${p}report\`, \`${p}reportar\` \`<motivo/cite>\` ➜ Enviar un reporte al staff.\n` +
              `▸ \`${p}say\`, \`${p}decir\` \`<texto/cite>\` ➜ Hacer que el bot repita un mensaje.\n` +
              `▸ \`${p}spoiler\` \`<texto>\` ➜ Manda texto oculto tras "Leer más" (usa \`visible|oculto\`).\n` +
              `▸ \`${p}gstatus\`, \`${p}estadowa\` \`<texto>\` ➜ Publica un estado de WhatsApp (foto, video o texto citado/adjunto). Si se usa en un grupo, notifica a sus participantes. *Solo Jinn (owner principal).*\n` +
              `▸ \`${p}toimg\`, \`${p}toimage\` \`<cite sticker>\` ➜ Convertir un sticker en imagen o video.\n` +
              `▸ \`${p}hd\`, \`${p}enhance\`, \`${p}remini\` \`<cite imagen>\` ➜ Mejorar la calidad de una imagen con *ES-DEATH.API* (con respaldos EvoGB/StellarWA). Opciones: \`${p}hd 3\` solo Esdeath · \`${p}hd 4\` escala 4× · \`${p}hd 1\` / \`${p}hd 2\` elige el primer respaldo.\n` +
              `▸ \`${p}wiki\`, \`${p}wikipedia\` \`<búsqueda>\` ➜ Buscar en Wikipedia.\n` +
              `▸ \`${p}google\`, \`${p}g\` \`<búsqueda>\` ➜ Buscar en la web.\n` +
              `▸ \`${p}ssweb\`, \`${p}ss\`, \`${p}screenshot\` \`<url>\` ➜ Captura de pantalla de una web.\n` +
              `▸ \`${p}calc\`, \`${p}calcular\`, \`${p}math\`, \`${p}calculadora\` \`<expresión>\` ➜ Calculadora (ej: \`${p}calc (2+3)*5\`).\n` +
              `▸ \`${p}dado\`, \`${p}dados\`, \`${p}dice\` ➜ Lanzar dados.\n` +
              `▸ \`${p}voz\`, \`${p}habla\`, \`${p}saytts\` \`[idioma] <texto>\` ➜ Texto a voz (ej: \`${p}voz en Hello\` · \`${p}voz ja こんにちは\`).\n` +
              `▸ \`${p}lyrics\`, \`${p}letra\`, \`${p}letras\`, \`${p}lyric\` \`<artista - canción>\` ➜ Letra de canciones.\n` +
              `▸ \`${p}clima\`, \`${p}weather\`, \`${p}tiempo\`, \`${p}pronostico\` \`<ciudad>\` ➜ Clima actual.\n` +
              `▸ \`${p}cambio\`, \`${p}divisa\`, \`${p}currency\`, \`${p}exchange\`, \`${p}convertir\` \`<cantidad> <DE> <A>\` ➜ Conversor de monedas (ej: \`${p}cambio 100 USD EUR\`).\n` +
              `▸ \`${p}level\`, \`${p}nivel\`, \`${p}xp\`, \`${p}rank\`, \`${p}rankingxp\` ➜ Tu nivel y rango de Esdeath.\n` +
              `▸ \`${p}toplevel\`, \`${p}topxp\` ➜ Ranking global de niveles.\n` +
              `▸ \`${p}meme\` / \`${p}cat\` / \`${p}dog\` / \`${p}fox\`, \`${p}perro\`, \`${p}zorro\`, \`${p}gato\` ➜ Memes y animalitos.\n` +
              `▸ \`${p}botinfo\`, \`${p}infobot\`, \`${p}dashboard\` ➜ Panel del bot (RAM, sub-bots).\n` +
              `▸ \`${p}bass\` / \`${p}nightcore\` / \`${p}slow\` / \`${p}fast\` / \`${p}reverse\` / \`${p}robot\` ➜ Efectos de audio (responde a un audio).\n` +
              `▸ \`${p}toaudio\`, \`${p}tomp3\`, \`${p}extraeraudio\`, \`${p}extractaudio\`, \`${p}getaudio\`, \`${p}sacaraudio\` \`[ptt]\` ➜ Extrae el audio de un *video* (responde al video). Añade \`ptt\` para nota de voz.\n` +
              `▸ \`${p}github\`, \`${p}gh\`, \`${p}npmjs\` \`<user|user/repo>\` ➜ Info de usuario o repositorio de GitHub.\n` +
              `▸ \`${p}npm\` \`<paquete>\` ➜ Info de un paquete npm.\n` +
              `▸ \`${p}password\`, \`${p}clave\`, \`${p}pass\` \`[longitud]\` ➜ Genera una contraseña segura.\n` +
              `▸ \`${p}base64\`, \`${p}b64\` \`encode|decode <texto>\` ➜ Codificar/decodificar Base64.\n` +
              `▸ \`${p}hash\`, \`${p}sha256\` \`<texto>\` ➜ Hash SHA-256.\n` +
              `▸ \`${p}uuid\` ➜ Genera un UUID.\n` +
              `▸ \`${p}morse\` \`<texto>\` ➜ Texto ↔ código Morse.\n` +
              `▸ \`${p}binario\`, \`${p}binary\` \`<texto>\` ➜ Texto ↔ binario (\`${p}binario d …\` para decodificar).\n` +
              `▸ \`${p}color\`, \`${p}hexcolor\` \`[hex]\` ➜ Info de un color (o random).\n` +
              `▸ \`${p}inspect\`, \`${p}inspeccionar\` \`<enlace>\` ➜ Info de un grupo o canal de WhatsApp.\n` +
              `▸ \`${p}suggest\`, \`${p}sugerir\`, \`${p}sugerencia\` \`<texto>\` ➜ Enviar una sugerencia al owner.\n` +
              `▸ \`${p}imagen\`, \`${p}img\`, \`${p}image\` \`<búsqueda>\` ➜ Buscar imágenes.\n` +
              `▸ \`${p}topinactive\`, \`${p}inactivos\` ➜ Top de miembros menos activos (30 días).\n` +
              `▸ \`${p}horoscopo\`, \`${p}horóscopo\` \`<signo>\` ➜ Consultar el horóscopo del día.\n` +
              `▸ \`${p}removebg\` \`<cite imagen>\` ➜ Quitar el fondo de una imagen.\n` +
              `▸ \`${p}qr\`, \`${p}qrcode\`, \`${p}codigoqr\`, \`${p}genqr\` \`<texto/url/cite>\` ➜ Genera un código QR en imagen.\n` +
              `▸ \`${p}timestamp\`, \`${p}unix\` ➜ Timestamp actual (ms / s / ISO).\n` +
              `▸ \`${p}fecha\` / \`${p}hora\` ➜ Fecha y hora UTC.\n` +
              `▸ \`${p}md5\` / \`${p}sha1\` / \`${p}hash2\` \`<texto>\` ➜ Hashes.\n` +
              `▸ \`${p}slug\` \`<texto>\` ➜ Convierte texto a slug-url.\n` +
              `▸ \`${p}rot13\` \`<texto>\` ➜ Cifrado ROT13.\n` +
              `▸ \`${p}palindromo\` \`<texto>\` ➜ Comprueba si es palíndromo.\n` +
              `▸ \`${p}shuffle\` / \`${p}sorttext\` / \`${p}unique\` ➜ Mezclar, ordenar o unicos.\n\n` +
              `▸ \`${p}speak\`, \`${p}say\`, \`${p}decir\` \`<texto>\` ➜ Convierte texto a voz.\n` +
              `▸ \`${p}acortar\`, \`${p}shorturl\` \`<url>\` ➜ Acorta un enlace.\n` +
              `▸ \`${p}ipinfo\` \`<ip>\` ➜ Información de una IP.\n` +
              `▸ \`${p}dominio\`, \`${p}domain\` \`<dominio>\` ➜ Información de un dominio.\n` +
              `▸ \`${p}stalkyt\`, \`${p}ytstalk\`, \`${p}ttstalk\`, \`${p}tiktokstalk\` \`<usuario>\` ➜ Info pública de un canal de YouTube o cuenta de TikTok.\n` +
              `▸ \`${p}msginfo\` \`<cite>\` ➜ Info técnica del mensaje citado.\n` +
              `▸ \`${p}timer\`, \`${p}temporizador\` \`<tiempo> [texto]\` ➜ Aviso cuando termine el tiempo (máx. 12h).\n` +
              `▸ \`${p}crono\`, \`${p}cronometro\` \`[vuelta|stop]\` ➜ Cronómetro personal.\n` +
              `▸ \`${p}nota\`, \`${p}notas\` \`<texto> | list | del <n>\` ➜ Tus notas personales.\n` +
              `▸ \`${p}tarea\`, \`${p}tareas\` \`<texto> | ok <n> | del <n>\` ➜ Tus tareas personales.\n` +
              `▸ \`${p}cumple\`, \`${p}cumpleanos\`, \`${p}cumples\` \`<dd/mm>\` ➜ Cumpleaños del chat.\n` +
              `▸ \`${p}recordatorio\`, \`${p}recordar\`, \`${p}remind\` ➜ Recordatorios personales.\n` +
              `▸ \`${p}lorem\` \`[n]\` ➜ Texto lorem ipsum de relleno.\n` +
              `▸ \`${p}m2km\` \`${p}m2cm\` \`${p}m2mm\` \`${p}m2mi\` \`${p}m2yd\` \`${p}m2ft\` \`${p}m2in\` \`${p}km2m\` \`${p}km2cm\` \`${p}km2mm\` \`${p}km2mi\` \`${p}km2yd\` \`${p}km2ft\` \`${p}km2in\` \`${p}cm2m\` \`${p}cm2km\` ➜ Conversores de longitud (ej: \`${p}m2km 10\`).\n` +
              `▸ \`${p}cm2mm\` \`${p}cm2mi\` \`${p}cm2yd\` \`${p}cm2ft\` \`${p}cm2in\` \`${p}mm2m\` \`${p}mm2km\` \`${p}mm2cm\` \`${p}mm2mi\` \`${p}mm2yd\` \`${p}mm2ft\` \`${p}mm2in\` \`${p}mi2m\` \`${p}mi2km\` \`${p}mi2cm\` \`${p}mi2mm\` ➜ Conversores de longitud (ej: \`${p}m2km 10\`).\n` +
              `▸ \`${p}mi2yd\` \`${p}mi2ft\` \`${p}mi2in\` \`${p}yd2m\` \`${p}yd2km\` \`${p}yd2cm\` \`${p}yd2mm\` \`${p}yd2mi\` \`${p}yd2ft\` \`${p}yd2in\` \`${p}ft2m\` \`${p}ft2km\` \`${p}ft2cm\` \`${p}ft2mm\` \`${p}ft2mi\` \`${p}ft2yd\` ➜ Conversores de longitud (ej: \`${p}m2km 10\`).\n` +
              `▸ \`${p}ft2in\` \`${p}in2m\` \`${p}in2km\` \`${p}in2cm\` \`${p}in2mm\` \`${p}in2mi\` \`${p}in2yd\` \`${p}in2ft\` ➜ Conversores de longitud (ej: \`${p}m2km 10\`).\n` +
              `▸ \`${p}kg2g\` \`${p}kg2mg\` \`${p}kg2lb\` \`${p}kg2oz\` \`${p}kg2t\` \`${p}g2kg\` \`${p}g2mg\` \`${p}g2lb\` \`${p}g2oz\` \`${p}g2t\` \`${p}mg2kg\` \`${p}mg2g\` \`${p}mg2lb\` \`${p}mg2oz\` \`${p}mg2t\` \`${p}lb2kg\` ➜ Conversores de masa (ej: \`${p}kg2g 10\`).\n` +
              `▸ \`${p}lb2g\` \`${p}lb2mg\` \`${p}lb2oz\` \`${p}lb2t\` \`${p}oz2kg\` \`${p}oz2g\` \`${p}oz2mg\` \`${p}oz2lb\` \`${p}oz2t\` \`${p}t2kg\` \`${p}t2g\` \`${p}t2mg\` \`${p}t2lb\` \`${p}t2oz\` ➜ Conversores de masa (ej: \`${p}kg2g 10\`).\n` +
              `▸ \`${p}l2ml\` \`${p}l2gal\` \`${p}l2qt\` \`${p}l2pt\` \`${p}l2cup\` \`${p}l2floz\` \`${p}ml2l\` \`${p}ml2gal\` \`${p}ml2qt\` \`${p}ml2pt\` \`${p}ml2cup\` \`${p}ml2floz\` \`${p}gal2l\` \`${p}gal2ml\` \`${p}gal2qt\` \`${p}gal2pt\` ➜ Conversores de volumen (ej: \`${p}l2ml 10\`).\n` +
              `▸ \`${p}gal2cup\` \`${p}gal2floz\` \`${p}qt2l\` \`${p}qt2ml\` \`${p}qt2gal\` \`${p}qt2pt\` \`${p}qt2cup\` \`${p}qt2floz\` \`${p}pt2l\` \`${p}pt2ml\` \`${p}pt2gal\` \`${p}pt2qt\` \`${p}pt2cup\` \`${p}pt2floz\` \`${p}cup2l\` \`${p}cup2ml\` ➜ Conversores de volumen (ej: \`${p}l2ml 10\`).\n` +
              `▸ \`${p}cup2gal\` \`${p}cup2qt\` \`${p}cup2pt\` \`${p}cup2floz\` \`${p}floz2l\` \`${p}floz2ml\` \`${p}floz2gal\` \`${p}floz2qt\` \`${p}floz2pt\` \`${p}floz2cup\` ➜ Conversores de volumen (ej: \`${p}l2ml 10\`).\n` +
              `▸ \`${p}byte2kb\` \`${p}byte2mb\` \`${p}byte2gb\` \`${p}byte2tb\` \`${p}kb2byte\` \`${p}kb2mb\` \`${p}kb2gb\` \`${p}kb2tb\` \`${p}mb2byte\` \`${p}mb2kb\` \`${p}mb2gb\` \`${p}mb2tb\` \`${p}gb2byte\` \`${p}gb2kb\` \`${p}gb2mb\` \`${p}gb2tb\` ➜ Conversores de datos (ej: \`${p}byte2kb 10\`).\n` +
              `▸ \`${p}tb2byte\` \`${p}tb2kb\` \`${p}tb2mb\` \`${p}tb2gb\` ➜ Conversores de datos (ej: \`${p}byte2kb 10\`).\n` +
              `▸ \`${p}ms2kmh\` \`${p}ms2mph\` \`${p}ms2kn\` \`${p}kmh2ms\` \`${p}kmh2mph\` \`${p}kmh2kn\` \`${p}mph2ms\` \`${p}mph2kmh\` \`${p}mph2kn\` \`${p}kn2ms\` \`${p}kn2kmh\` \`${p}kn2mph\` ➜ Conversores de velocidad (ej: \`${p}ms2kmh 10\`).\n` +
              `▸ \`${p}s2min\` \`${p}s2h\` \`${p}s2d\` \`${p}s2sem\` \`${p}min2s\` \`${p}min2h\` \`${p}min2d\` \`${p}min2sem\` \`${p}h2s\` \`${p}h2min\` \`${p}h2d\` \`${p}h2sem\` \`${p}d2s\` \`${p}d2min\` \`${p}d2h\` \`${p}d2sem\` ➜ Conversores de tiempo (ej: \`${p}s2min 10\`).\n` +
              `▸ \`${p}sem2s\` \`${p}sem2min\` \`${p}sem2h\` \`${p}sem2d\` ➜ Conversores de tiempo (ej: \`${p}s2min 10\`).\n` +
              `▸ \`${p}c2f\` \`${p}f2c\` \`${p}c2k\` \`${p}k2c\` \`${p}f2k\` \`${p}k2f\` ➜ Conversores de temperatura (ej: \`${p}c2f 10\`).\n` +
              `▸ \`${p}bin2oct\` \`${p}bin2dec\` \`${p}bin2hex\` \`${p}oct2bin\` \`${p}oct2dec\` \`${p}oct2hex\` \`${p}dec2bin\` \`${p}dec2oct\` \`${p}dec2hex\` \`${p}hex2bin\` \`${p}hex2oct\` \`${p}hex2dec\` ➜ Conversores de bases numéricas (ej: \`${p}bin2oct 10\`).\n` +
              `▸ \`${p}raizcuadrada\` \`${p}cuadradode\` \`${p}cubode\` \`${p}raizcubica\` \`${p}potenciade\` \`${p}factorialde\` \`${p}fibonaccide\` \`${p}esprimo\` \`${p}divisoresde\` \`${p}mcdde\` \`${p}mcmde\` \`${p}porcentajede\` \`${p}aplicardescuento\` ➜ Mates y geometría.\n` +
              `▸ \`${p}calcularpropina\` \`${p}promediode\` \`${p}medianade\` \`${p}maximode\` \`${p}minimode\` \`${p}sumatoria\` \`${p}productoria\` \`${p}hipotenusa\` \`${p}areacirculo\` \`${p}perimetrocirculo\` \`${p}areacuadrado\` \`${p}arearectangulo\` \`${p}areatriangulo\` ➜ Mates y geometría.\n` +
              `▸ \`${p}volumenesfera\` \`${p}volumencubo\` \`${p}volumencilindro\` \`${p}grados2rad\` \`${p}rad2grados\` \`${p}logaritmode\` \`${p}seno\` \`${p}coseno\` \`${p}tangente\` \`${p}aromano\` \`${p}deromano\` ➜ Mates y geometría.\n` +
              `▸ \`${p}hashmd5\` \`${p}hashsha1\` \`${p}hashsha256\` \`${p}hashsha512\` \`${p}base64codificar\` \`${p}base64decodificar\` \`${p}hexcodificar\` \`${p}hexdecodificar\` \`${p}urlcodificar\` \`${p}urldecodificar\` \`${p}rotatrece\` \`${p}atextomorse\` \`${p}demorsetexto\` ➜ Hashes, codificación y utilidades.\n` +
              `▸ \`${p}atextobinario\` \`${p}debinariotexto\` \`${p}generaruuid\` \`${p}generarclave\` \`${p}numeroaleatorio\` \`${p}colorhex\` \`${p}colorrgb\` ➜ Hashes, codificación y utilidades.\n` +
              `▸ \`${p}repeat\` \`${p}repetir\` \`${p}spamtext\` \`${p}wrap\` \`${p}caja\` \`${p}boxtext\` \`${p}epoch\` \`${p}date\` \`${p}hoy\` \`${p}time\` \`${p}reloj\` \`${p}ping2\` \`${p}latencia\` \`${p}ms\` ➜ Utilidades extra.\n` +
              `▸ \`${p}uuid2\` \`${p}guid\` \`${p}encodeuri\` \`${p}decodeuri\` \`${p}urlencode\` \`${p}urldecode\` \`${p}bin2\` \`${p}hex2\` \`${p}ascii2\` \`${p}palindrome\` \`${p}firstlast\` \`${p}iniciales\` \`${p}capitalize\` ➜ Utilidades extra.\n` +
              `▸ \`${p}slugify\` \`${p}length\` \`${p}largo\` \`${p}empty\` \`${p}vacio\` \`${p}numlist\` \`${p}mezclar\` \`${p}ordenar\` \`${p}unicos\` \`${p}lines\` \`${p}lineas\` \`${p}trim\` \`${p}limpiar\` ➜ Utilidades extra.\n` +
              `▸ \`${p}replace\` \`${p}reemplazar\` ➜ Utilidades extra.\n` +


              `✧ ✨ ${toSansBold("EXTRAS")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Diversión, ranking y comandos temáticos de Esdeath.\n` +
              `▸ \`${p}extras\`, \`${p}menuextras\`, \`${p}nuevos\` ➜ Menú de extras.\n` +
              `▸ \`${p}frase\` / \`${p}consejo\` / \`${p}curiosidad\` / \`${p}chiste\`, \`${p}quote\`, \`${p}advice\`, \`${p}fact\`, \`${p}dato\`, \`${p}joke\` ➜ Contenido aleatorio.\n` +
              `▸ \`${p}fraseesdeath\`, \`${p}esdeathquote\`, \`${p}quoteesdeath\`, \`${p}rangoimperio\` ➜ Cita de la General Esdeath.\n` +
              `▸ \`${p}freeze\`, \`${p}congelar\`, \`${p}ice\`, \`${p}juzgar\`, \`${p}juramento\` \`@user\` ➜ Congela a alguien (broma del Imperio).\n` +
              `▸ \`${p}empire\`, \`${p}rango\` / \`${p}imperio\` \`[@user]\` ➜ Rango militar del Imperio según nivel.\n` +
              `▸ \`${p}general\`, \`${p}ficha\` \`[@user]\` ➜ Ficha militar temática.\n` +
              `▸ \`${p}juicio\` / \`${p}sentencia\` \`@user\` ➜ Tribunal del Imperio (veredicto random).\n` +
              `▸ \`${p}lealtad\` ➜ Jura lealtad a Esdeath.\n` +
              `▸ \`${p}ruleta\` / \`${p}girar\`, \`${p}pick\`, \`${p}elige\` \`opción1 | opción2\` ➜ Elige una opción al azar (o entre @menciones).\n` +
              `▸ \`${p}piropo\` / \`${p}roast\` \`[@user]\` ➜ Piropo o roast.\n` +
              `▸ \`${p}confesar\`, \`${p}confesion\`, \`${p}confesión\`, \`${p}anonimo\`, \`${p}anónimo\` \`<texto>\` ➜ Confesión anónima en el grupo.\n` +
              `▸ \`${p}slotfun\` / \`${p}tragamonedas\` ➜ Tragamonedas de emojis.\n` +
              `▸ \`${p}destino\` / \`${p}powerlevel\` \`[@user]\` ➜ Destino o power level random.\n` +
              `▸ \`${p}parejadeldia\`, \`${p}pdd\`, \`${p}pareja\` ➜ Pareja aleatoria del grupo.\n` +
              `▸ \`${p}topmsg\`, \`${p}rankmsg\` ➜ Ranking de mensajes del grupo.\n` +
              `▸ \`${p}moneda\` / \`${p}dados\`, \`${p}caracruz\` \`[n]\` ➜ Azar rápido.\n` +
              `▸ \`${p}verdad\` / \`${p}reto\` / \`${p}8ball\`, \`${p}bola8\`, \`${p}pregunta\` ➜ Verdad o reto y bola 8.\n` +
              `▸ \`${p}gay\` \`${p}lindo\` \`${p}feo\` \`${p}inteligente\` \`${p}rico\` \`${p}sigma\` \`${p}rizz\` \`${p}aura\`, \`${p}sortudo\`… ➜ +60 medidores. Usa \`${p}menu medidores\`.\n` +
              `▸ \`${p}porcentaje\`, \`${p}rate\`, \`${p}cuanto\`, \`${p}medir\`, \`${p}percent\`, \`${p}medidorlibre\` \`[@user] <cosa>\` ➜ Medidor libre de cualquier cosa.\n` +
              `▸ \`${p}piropos\` \`${p}halago\` \`${p}insulto\` \`${p}quemar\` \`${p}consejos\` \`${p}tip\` \`${p}chiste2\` \`${p}joke2\` \`${p}risa\` \`${p}randomemoji\` \`${p}emojis\` \`${p}horoscopo2\` \`${p}signo\` \`${p}colorrandom\` ➜ Diversión rápida.\n` +
              `▸ \`${p}randomcolor\` \`${p}animalspirit\` \`${p}espiritu\` \`${p}totem\` \`${p}elemento\` \`${p}element\` \`${p}clase\` \`${p}classrpg\` \`${p}rpgclass\` \`${p}nombrerandom\` \`${p}randomname\` \`${p}password2\` \`${p}genpass\` \`${p}coin\` ➜ Diversión rápida.\n` +
              `▸ \`${p}carasellofun\` \`${p}randomnum\` \`${p}numero\` \`${p}rng\` \`${p}siouno\` \`${p}yesno\` \`${p}siono\` \`${p}decide\` \`${p}decision\` \`${p}shipname\` \`${p}combinarnombres\` \`${p}loveletter\` \`${p}cartadeamor\` \`${p}amenaza\` ➜ Diversión rápida.\n` +
              `▸ \`${p}threaten\` \`${p}motivacion\` \`${p}motivation\` \`${p}motiva\` \`${p}desmotivacion\` \`${p}demotivate\` \`${p}preguntafun\` \`${p}wouldyourather\` \`${p}quepreferirias\` \`${p}verdad2\` \`${p}reto2\` \`${p}story\` \`${p}historia\` \`${p}cuento\` ➜ Diversión rápida.\n` +
              `▸ \`${p}haiku\` \`${p}maldicion\` \`${p}curse\` \`${p}bendicion\` \`${p}bless\` \`${p}titulo\` \`${p}ranktitle\` \`${p}arma\` \`${p}weapon\` \`${p}mascota\` \`${p}pet\` \`${p}comida\` \`${p}food\` \`${p}bebida\` ➜ Diversión rápida.\n` +
              `▸ \`${p}drink\` \`${p}fate\` \`${p}nivelpoder\` \`${p}scout\` \`${p}scoutrate\` \`${p}ball\` \`${p}magicball\` \`${p}ruletaemoji\` \`${p}combo\` \`${p}randomcombo\` ➜ Diversión rápida.\n` +
              `▸ \`${p}d4\`, \`${p}d6\`, \`${p}d8\`, \`${p}d10\`, \`${p}d12\`, \`${p}d20\`, \`${p}d100\` \`[cantidad]\` ➜ Dados (ej: \`${p}d6 3\`).\n` +
              `▸ \`${p}aries\`, \`${p}tauro\`, \`${p}geminis\`, \`${p}cancer\`, \`${p}leo\`, \`${p}virgo\`, \`${p}libra\`, \`${p}escorpio\`, \`${p}sagitario\`, \`${p}capricornio\`, \`${p}acuario\`, \`${p}piscis\` ➜ Horóscopo por signo.\n` +
              `▸ \`${p}horamadrid\` \`${p}horamexico\` \`${p}horabogota\` \`${p}horalima\` \`${p}horasantiago\` \`${p}horabuenosaires\` \`${p}horacaracas\` \`${p}horalapaz\` \`${p}horamontevideo\` \`${p}horaquito\` \`${p}horalahabana\` \`${p}horapanama\` ➜ Hora mundial por ciudad.\n` +
              `▸ \`${p}horasanjose\` \`${p}horaguatemala\` \`${p}horategucigalpa\` \`${p}horamanagua\` \`${p}horasansalvador\` \`${p}horasantodomingo\` \`${p}horasanjuan\` \`${p}horaasuncion\` \`${p}horabrasilia\` \`${p}horanewyork\` \`${p}horachicago\` \`${p}horadenver\` ➜ Hora mundial por ciudad.\n` +
              `▸ \`${p}horalosangeles\` \`${p}horatoronto\` \`${p}horavancouver\` \`${p}horalondres\` \`${p}horaparis\` \`${p}horaberlin\` \`${p}horaroma\` \`${p}horalisboa\` \`${p}horamoscu\` \`${p}horaestambul\` \`${p}horadubai\` \`${p}horamumbai\` ➜ Hora mundial por ciudad.\n` +
              `▸ \`${p}horabangkok\` \`${p}horapekin\` \`${p}horatokio\` \`${p}horaseul\` \`${p}horamanila\` \`${p}horasidney\` \`${p}horaauckland\` \`${p}horaelcairo\` \`${p}horalagos\` \`${p}horajohannesburgo\` \`${p}horahonolulu\` \`${p}horaanchorage\` ➜ Hora mundial por ciudad.\n` +
              `▸ \`${p}menuextra\`, \`${p}comandosextra\` ➜ Menú del pack extra (conversores, dados, hora mundial…).\n` +
              `▸ \`${p}menuplus\`, \`${p}novedades\` ➜ Novedades y comandos nuevos.\n\n` +

              `✧ ✍️ ${toSansBold("TEXTO")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Estilos y transformaciones de texto.\n` +
              `▸ \`${p}reverso\` / \`${p}mock\` / \`${p}clap\` / \`${p}vapor\`, \`${p}alreves\`, \`${p}sarcasmo\`, \`${p}spongebob\`, \`${p}aplausos\`, \`${p}aesthetic\`, \`${p}vaporwave\` ➜ Efectos rápidos.\n` +
              `▸ \`${p}fancy\` / \`${p}smallcaps\` / \`${p}bubble\` / \`${p}zalgo\` ➜ Fuentes decorativas.\n` +
              `▸ \`${p}mayus\` / \`${p}minus\` / \`${p}titlecase\`, \`${p}uppercase\`, \`${p}lowercase\` ➜ Mayúsculas / minúsculas.\n` +
              `▸ \`${p}contar\` / \`${p}wordcount\`, \`${p}chars\` ➜ Contar caracteres y palabras.\n` +
              `▸ \`${p}estilobold\` \`${p}estiloitalic\` \`${p}estilobolditalic\` \`${p}estiloscript\` \`${p}estiloboldscript\` \`${p}estilofraktur\` \`${p}estiloboldfraktur\` \`${p}estilodoublestruck\` \`${p}estilosans\` \`${p}estilosansbold\` ➜ Estilos de texto.\n` +
              `▸ \`${p}estilosansitalic\` \`${p}estilosansbolditalic\` \`${p}estilomono\` \`${p}estilocircled\` \`${p}estilosquared\` \`${p}estilonegcircled\` \`${p}estilosmallcaps\` \`${p}estiloflip\` \`${p}estilofullwidth\` ➜ Estilos de texto.\n` +
              `▸ \`${p}invertirtexto\` \`${p}espaciartexto\` \`${p}camelcase\` \`${p}snakecase\` \`${p}kebabcase\` \`${p}alternarmayus\` \`${p}sinvocales\` \`${p}solovocales\` \`${p}sinespacios\` \`${p}sinacentos\` \`${p}tachartexto\` ➜ Herramientas de texto.\n` +
              `▸ \`${p}subrayartexto\` \`${p}contarpalabras\` \`${p}contarletras\` \`${p}contarvocales\` \`${p}contarlineas\` \`${p}esfpalindromo\` \`${p}palabraslargas\` \`${p}repetirtexto\` \`${p}ordenarpalabras\` \`${p}mezclarpalabras\` ➜ Herramientas de texto.\n` +
              `▸ \`${p}minicaps\` \`${p}capsmini\` \`${p}bubbles\` \`${p}circulos\` \`${p}cursiva\` \`${p}script\` \`${p}glitch\` \`${p}caos\` ➜ Fuentes decorativas extra.\n\n` +

              `✧ 📊 ${toSansBold("MEDIDORES")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Porcentajes fijos por usuario (siempre el mismo % para la misma persona).\n` +
              `▸ \`${p}inteligente\` \`${p}tonto\` \`${p}rico\` \`${p}pobre\` \`${p}lindo\` \`${p}feo\`\n` +
              `▸ \`${p}fuerte\` \`${p}cringe\` \`${p}based\` \`${p}simp\` \`${p}sigma\` \`${p}rizz\`\n` +
              `▸ \`${p}otaku\` \`${p}gamer\` \`${p}pro\` \`${p}noob\` \`${p}toxic\` \`${p}sus\`\n` +
              `▸ \`${p}aura\` \`${p}drip\` \`${p}carisma\` \`${p}poder\` \`${p}esdeathrate\`\n` +
              `▸ \`${p}gayrate\` \`[@user]\` ➜ Medidor gay.\n` +
              `▸ \`${p}iq\` \`${p}estupido\` \`${p}linda\` \`${p}bello\` \`${p}debil\` \`${p}basedrate\` \`${p}cool\` \`${p}coolrate\` \`${p}sexy\` \`${p}sexyrate\` \`${p}raro\` \`${p}weird\` \`${p}suerte\` \`${p}luck\` \`${p}karma\` ➜ Medidores.\n` +
              `▸ \`${p}maldad\` \`${p}evil\` \`${p}diablo\` \`${p}heroico\` \`${p}villano\` \`${p}epico\` \`${p}fail\` \`${p}weeb\` \`${p}femboy\` \`${p}alpha\` \`${p}beta\` \`${p}charisma\` \`${p}humor\` \`${p}gracioso\` \`${p}triste\` ➜ Medidores.\n` +
              `▸ \`${p}feliz\` \`${p}dormilon\` \`${p}vago\` \`${p}trabajador\` \`${p}mentiroso\` \`${p}leal\` \`${p}traidor\` \`${p}valiente\` \`${p}cobarde\` \`${p}romantico\` \`${p}toxico\` \`${p}impostor\` \`${p}maincharacter\` \`${p}protagonista\` \`${p}npc\` ➜ Medidores.\n` +
              `▸ \`${p}congelado\` \`${p}force\` \`${p}suertehoy\` \`${p}energia\` \`${p}estilo\` \`${p}cocina\` \`${p}canta\` \`${p}baila\` \`${p}dibuja\` \`${p}programador\` \`${p}coder\` \`${p}mates\` \`${p}pelea\` \`${p}paquete\` \`${p}height\` ➜ Medidores.\n` +
              `▸ \`${p}alta\` ➜ Medidores.\n` +
              `▸ Menciona a alguien o te mide a ti.\n\n` +

              `✧ 👑 ${toSansBold("IMPERIO")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Roleplay y flavor del Imperio de Esdeath.\n` +
              `▸ \`${p}citaesdeath\` / \`${p}ordenimperio\` / \`${p}mahapadma\` ➜ Frases y órdenes.\n` +
              `▸ \`${p}saludoimperio\` / \`${p}lealtad\` / \`${p}reclutar\` \`@user\`\n` +
              `▸ \`${p}ejecutar\` / \`${p}perdon\` / \`${p}castigo\` / \`${p}medalla\` \`@user\`\n` +
              `▸ \`${p}decreto\` \`<texto>\` / \`${p}arenga\` / \`${p}himno\`\n` +
              `▸ \`${p}enemigo\` / \`${p}aliado\` / \`${p}espionaje\` \`@user\`\n` +
              `▸ \`${p}quoteice\` \`${p}fraseshielo\` \`${p}order\` \`${p}mandato\` \`${p}hail\` \`${p}saludoesdeath\` \`${p}desafio\` \`${p}challengeice\` \`${p}retarimperio\` \`${p}execute\` \`${p}ajusticiar\` \`${p}mercy\` \`${p}clemencia\` \`${p}promocion\` ➜ Frases y acciones del Imperio.\n` +
              `▸ \`${p}promoteice\` \`${p}ascensoice\` \`${p}degradacion\` \`${p}demoteice\` \`${p}entrenamiento\` \`${p}train\` \`${p}drill\` \`${p}campo\` \`${p}battlefield\` \`${p}batallaflavor\` \`${p}trono\` \`${p}throne\` \`${p}generalato\` \`${p}generales\` ➜ Frases y acciones del Imperio.\n` +
              `▸ \`${p}timestop\` \`${p}rumor\` \`${p}rumores\` \`${p}lealtadcheck\` \`${p}loyalty\` \`${p}enemy\` \`${p}ally\` \`${p}spy\` \`${p}recruit\` \`${p}medal\` \`${p}honores\` \`${p}honors\` \`${p}punish\` \`${p}recompensaice\` ➜ Frases y acciones del Imperio.\n` +
              `▸ \`${p}rewardice\` \`${p}anthem\` \`${p}bandera\` \`${p}flag\` \`${p}mapa\` \`${p}mapice\` \`${p}cuartel\` \`${p}barracks\` \`${p}patrulla\` \`${p}patrol\` \`${p}guardia\` \`${p}guard\` \`${p}centinela\` \`${p}sentinel\` ➜ Frases y acciones del Imperio.\n` +
              `▸ \`${p}vanguardia\` \`${p}vanguard\` \`${p}retaguardia\` \`${p}rearguard\` \`${p}estrategia\` \`${p}strategy\` \`${p}tacticas\` \`${p}tactics\` \`${p}sitio\` \`${p}siege\` \`${p}invasión\` \`${p}invasion\` \`${p}conquista\` \`${p}conquest\` ➜ Frases y acciones del Imperio.\n` +
              `▸ \`${p}dominion\` \`${p}tirania\` \`${p}tyranny\` \`${p}justiciaice\` \`${p}justiceice\` \`${p}leyimperial\` \`${p}imperiallaw\` \`${p}decree\` \`${p}edicto\` \`${p}edict\` \`${p}proclamacion\` \`${p}proclamation\` \`${p}discurso\` ➜ Frases y acciones del Imperio.\n` +
              `▸ \`${p}speech\` \`${p}rally\` ➜ Frases y acciones del Imperio.\n\n` +

              `✧ 🤝 ${toSansBold("SOCIAL")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Acciones sociales y roleplay ligero.\n` +
              `▸ \`${p}hug2\` \`${p}kiss2\` \`${p}pat2\` \`${p}highfive\` \`${p}cheer\` \`@user\`\n` +
              `▸ \`${p}bff\` / \`${p}rival\` / \`${p}crush\` / \`${p}compat2\` \`@user\`\n` +
              `▸ \`${p}mood\` / \`${p}vibes\` \`[@user]\` ➜ Estado de ánimo random.\n` +
              `▸ \`${p}brb\` \`<motivo>\` / \`${p}volvi\` ➜ Ausencia rápida.\n` +
              `▸ \`${p}abrazar2\` \`${p}abrazo2\` \`${p}besar2\` \`${p}beso2\` \`${p}golpear2\` \`${p}punch2\` \`${p}pegar2\` \`${p}acariciar2\` \`${p}bailar2\` \`${p}dance2\` \`${p}saludar\` \`${p}hello\` \`${p}hola2\` \`${p}despedir\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}bye2\` \`${p}adios2\` \`${p}gracias2\` \`${p}thanks2\` \`${p}perdon2\` \`${p}sorry2\` \`${p}chocar\` \`${p}fistbump\` \`${p}chocala\` \`${p}choca5\` \`${p}mirar\` \`${p}stare\` \`${p}ignorar\` \`${p}ignore\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}proteger\` \`${p}protect\` \`${p}cargar\` \`${p}carry\` \`${p}perseguir\` \`${p}chase\` \`${p}esconder\` \`${p}hide\` \`${p}buscar2\` \`${p}seek\` \`${p}sonreir\` \`${p}smile\` \`${p}llorar2\` \`${p}cry2\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}reir\` \`${p}laugh\` \`${p}guiñar\` \`${p}wink\` \`${p}guiño\` \`${p}sonrojarse\` \`${p}blush\` \`${p}bostezar\` \`${p}yawn\` \`${p}dormir2\` \`${p}sleep2\` \`${p}despertar\` \`${p}wake\` \`${p}cocinar\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}cook\` \`${p}alimentar\` \`${p}feed\` \`${p}invitar\` \`${p}invite\` \`${p}regalar2\` \`${p}gift2\` \`${p}felicitar\` \`${p}congrats\` \`${p}congratulation\` \`${p}animar\` \`${p}consolar\` \`${p}comfort\` \`${p}apoyar\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}support\` \`${p}criticar\` \`${p}critique\` \`${p}elogiar\` \`${p}praise\` \`${p}bromear\` \`${p}jokeat\` \`${p}asustar\` \`${p}scare\` \`${p}sorprender\` \`${p}surprise\` \`${p}celebrar\` \`${p}celebrate\` \`${p}brindar\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}cheers\` \`${p}bailarcon\` \`${p}dancewith\` \`${p}cantarcon\` \`${p}singwith\` \`${p}entrenarcon\` \`${p}trainwith\` \`${p}dueloflavor\` \`${p}spar\` \`${p}rivales\` \`${p}mejoramigo\` \`${p}enemigomortal\` \`${p}archenemy\` \`${p}crushof\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}odicame\` \`${p}hateme\` \`${p}quiéreme\` \`${p}loveme\` \`${p}casamientoflavor\` \`${p}weddingfun\` \`${p}divorcioflavor\` \`${p}divorcefun\` \`${p}familia\` \`${p}family\` \`${p}hermano\` \`${p}bro\` \`${p}hermana\` \`${p}sis\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}mentor\` \`${p}sensei\` \`${p}alumno\` \`${p}student\` \`${p}compañero\` \`${p}partner\` \`${p}equipo\` \`${p}teamup\` \`${p}clanflavor\` \`${p}clanfun\` \`${p}bandafun\` \`${p}crew\` \`${p}topfriend\` \`${p}amigotop\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}topenemy\` \`${p}enemigotop\` \`${p}compatibility2\` \`${p}humorhoy\` \`${p}energia2\` \`${p}energytoday\` \`${p}vibra\` \`${p}statusfun\` \`${p}estadio\` \`${p}afkfun\` \`${p}back\` \`${p}presentar\` \`${p}introduce\` \`${p}describir\` ➜ Acciones sociales (menciona a alguien).\n` +
              `▸ \`${p}describeuser\` \`${p}aliasfun\` \`${p}nicknamefun\` \`${p}firma\` \`${p}signature\` \`${p}tarjeta\` \`${p}bizcard\` \`${p}perfilfun\` \`${p}profilefun\` ➜ Acciones sociales (menciona a alguien).\n\n` +

              `✧ 🧊 ${toSansBold("STICKERS")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Crea stickers al instante y arma tus propios paquetes para compartirlos.\n` +
              `▸ \`${p}sticker\`, \`${p}s\` \`<cite imagen/video/GIF>\` ➜ Convertir una imagen, video o GIF en sticker (\`${p}s -list\` muestra las opciones). Responde a una foto de un álbum y hace un sticker por cada foto (máx. 10).\n` +
              `▸ \`${p}brat\` \`<texto/cite>\` ➜ Sticker estilo *brat* (fondo blanco, texto en negro).\n` +
              `▸ \`${p}bratv\` \`<texto/cite>\` ➜ Sticker *brat animado*: las palabras aparecen una a una.\n` +
              `▸ \`${p}emojimix\` \`<emoji>+<emoji>\` ➜ Combina dos emojis en un sticker. Ej: \`${p}emojimix 👻+👀\`.\n` +
              `▸ \`${p}qc\` \`<texto/cite>\` ➜ Sticker de cita (máx. 30 caracteres).\n` +
              `▸ \`${p}toimg\`, \`${p}toimage\` \`<cite sticker>\` ➜ Convertir un sticker en imagen o video.\n` +
              `▸ \`${p}smusic\`, \`${p}stickermusica\`, \`${p}stickermusic\`, \`${p}musicsticker\`, \`${p}smusica\`, \`${p}ssonido\`, \`${p}stickersonido\` \`<cite sticker/foto/video> [canción] [coro|minuto]\` ➜ *Sticker con sonido*: responde a un sticker, foto, GIF o video con la canción y suena al tocarlo, todo con espacios, sin separadores. *${p}smusic despacito* te da opciones y respondes el *número*; *${p}smusic despacito coro* va directo al coro; *${p}smusic despacito 1:20* desde ese minuto. Dura 10 s (otro largo: *5s* al final). Citando un video *sin* canción usa el audio del propio video. Espera de 20 s entre usos.\n` +
              `▸ \`${p}saudio\`, \`${p}stickeraudio\`, \`${p}audiosticker\`, \`${p}stickervoz\`, \`${p}sticker voz\` ➜ *Sticker de audio con tu voz*: 1) graba una nota de voz y respóndele *${p}saudio* = sticker con tu voz e imagen de Esdeath. 2) Responde a una *foto* con *${p}saudio* y manda tu nota de voz enseguida = sticker con esa imagen y tu voz. 3) Responde a un *vídeo corto* con *${p}saudio* = sticker animado con el sonido del vídeo; si mandas nota de voz después, tu voz reemplaza el sonido. Máx. *10 s* (se recorta). Toca el sticker y suena; WhatsApp viejo puede verlo sin sonido.\n\n` +
              `— *Paquetes* —\n` +
              `▸ \`${p}newpack\` \`<nombre>\` ➜ Crear un paquete nuevo.\n` +
              `▸ \`${p}addsticker\` \`<nombre-pack>\` \`<cite imagen/video/sticker>\` ➜ Agregar un sticker al paquete.\n` +
              `▸ \`${p}delsticker\` \`<nombre-pack> <número>\` ➜ Borrar un sticker del paquete (ver números con *${p}getpack*).\n` +
              `▸ \`${p}delpack\` \`<nombre-pack>\` ➜ Borrar un paquete completo.\n` +
              `▸ \`${p}packlist\`, \`${p}mypacks\` \`[mención]\` ➜ Ver tus paquetes (o los públicos de otro usuario).\n` +
              `▸ \`${p}getpack\` \`<nombre-pack> [mención]\` ➜ Recibir todos los stickers de un paquete.\n` +
              `▸ \`${p}setpackname\` \`<actual> | <nuevo>\` ➜ Renombrar un paquete.\n` +
              `▸ \`${p}setpackdesc\` \`<nombre-pack> <descripción>\` ➜ Poner una descripción al paquete.\n` +
              `▸ \`${p}setpackpublic\` / \`${p}setpackprivate\` \`<nombre-pack>\` ➜ Hacer público o privado un paquete.\n` +
              `▸ \`${p}stickerinfo\` \`<cite sticker>\` ➜ Info del sticker citado.\n\n` +

              `✧ 🔞 ${toSansBold("NSFW")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Requiere *${p}nsfw on* (admins del grupo u owners).\n` +
              `▸ \`${p}menu2\`, \`${p}labiblia\`, \`${p}menunsfw\` ➜ Lista completa de comandos NSFW.\n` +
              `▸ \`${p}blowjob\`, \`${p}bj\`, \`${p}mamar\` \`[@user]\` ➜ Hacerle un oral a alguien.\n` +
              `▸ \`${p}fuck\`, \`${p}coger\` \`[@user]\` ➜ Cogerse a alguien.\n` +
              `▸ \`${p}anal\` \`[@user]\` ➜ Hacerle un anal a alguien.\n` +
              `▸ \`${p}spank\`, \`${p}nalgada\` \`[@user]\` ➜ Darle una nalgada a alguien.\n` +
              `▸ \`${p}cum\`, \`${p}eyacular\` \`[@user]\` ➜ Eyacular sobre alguien.\n` +
              `▸ \`${p}cumshot\` \`[@user]\` ➜ Hacerle un cumshot a alguien.\n` +
              `▸ \`${p}cummouth\` \`[@user]\` ➜ Correrle en la boca a alguien.\n` +
              `▸ \`${p}yuri\`, \`${p}tijeras\` \`[@user]\` ➜ Hacer tijeras con alguien.\n` +
              `▸ \`${p}sixnine\`, \`${p}69\` \`[@user]\` ➜ Hacer un 69 con alguien.\n` +
              `▸ \`${p}boobjob\`, \`${p}rusa\` \`[@user]\` ➜ Hacerle una rusa a alguien.\n` +
              `▸ \`${p}footjob\` \`[@user]\` ➜ Hacerle un footjob a alguien.\n` +
              `▸ \`${p}handjob\` \`[@user]\` ➜ Hacerle una paja a alguien.\n` +
              `▸ \`${p}grope\` \`[@user]\` ➜ Manosear a alguien.\n` +
              `▸ \`${p}grabboobs\` \`[@user]\` ➜ Agarrarle las tetas a alguien.\n` +
              `▸ \`${p}suckboobs\`, \`${p}chupartetas\` \`[@user]\` ➜ Chuparle las tetas a alguien.\n` +
              `▸ \`${p}lickass\`, \`${p}lamercullo\` \`[@user]\` ➜ Lamerle el culo a alguien.\n` +
              `▸ \`${p}lickdick\`, \`${p}lamerpolla\` \`[@user]\` ➜ Lamerle la polla a alguien.\n` +
              `▸ \`${p}lickpussy\` \`[@user]\` ➜ Lamerle el coño a alguien.\n` +
              `▸ \`${p}undress\`, \`${p}encuerar\` \`[@user]\` ➜ Desvestir a alguien.\n` +
              `▸ \`${p}nsfwsolo\`, \`${p}fap\`, \`${p}paja\` ➜ Tocarse (sin mención).\n` +
              `▸ \`${p}nsfwneko\`, \`${p}nekon\` ➜ Enviar una neko NSFW (sin mención).\n` +
              `▸ \`${p}hentai\`, \`${p}ecchi\`, \`${p}trap\`, \`${p}nekohentai\` ➜ Imagen NSFW aleatoria de esa categoría (sin mención).\n` +
              `▸ \`${p}r34\`, \`${p}rule34\`, \`${p}rule\` \`<tag>\` ➜ Buscar imagen NSFW en Rule34.\n` +
              `▸ \`${p}r34vid\` \`<tag>\` ➜ Buscar video NSFW en Rule34.\n` +
              `▸ \`${p}gelbooru\`, \`${p}gbooru\` \`<tag>\` ➜ Buscar imagen NSFW en Gelbooru.\n` +
              `▸ \`${p}danbooru\`, \`${p}dbooru\` \`<tag>\` ➜ Buscar imagen NSFW en Danbooru.\n\n` +

              `✧ 🔮 ${toSansBold("INTELIGENCIA ARTIFICIAL")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ La IA responde con *personalidad de Esdeath* (General del Imperio).\n` +
              `\n` +
              `▸ \`${p}ia\`, \`${p}ai\`, \`${p}esdeath\` \`<pregunta>\` ➜ Habla con *Esdeath*. \`${p}ia reset\` olvida el chat.\n` +
              `▸ \`${p}gpt\`, \`${p}chatgpt\` \`<pregunta>\` ➜ Alias de *ia* (misma IA de Esdeath).\n` +
              `▸ \`${p}probar\`, \`${p}testcmd\`, \`${p}test\` \`<comando>\` ➜ Prueba si un comando funciona sin enviar nada al chat (ej: \`${p}probar ping\`). También puedes pedirle a la IA: \`${p}ia revisa si ping funciona\`. Botones: \`${p}probarbotones\`, \`${p}testbotones\`, \`${p}probarbotón\` ➜ envía 5 estilos de botón para ver cuál se muestra en tu WhatsApp.\n\n` +
              `▸ \`${p}aireset\`, \`${p}olvidar\`, \`${p}resetai\`, \`${p}clearmemory\` ➜ Olvida la memoria de la IA contigo.\n` +
              `▸ \`${p}freellm\`, \`${p}freellmapi\` ➜ estado de FreeLLMAPI, IA principal (solo owner).\n` +

              
              `▸ \`${p}imaginar\`, \`${p}imagine\`, \`${p}txt2img\`, \`${p}generarimg\`, \`${p}qwenimg\`, \`${p}text2img\`, \`${p}genimg\`, \`${p}iaimg\`, \`${p}imgia\` \`<descripción>\` ➜ Genera una imagen con IA.\n` +
              `▸ \`${p}editar\`, \`${p}iaedit\`, \`${p}aiedit\`, \`${p}editai\`, \`${p}editarimg\`, \`${p}editimg\` \`<instrucciones>\` + imagen ➜ Edita una imagen con IA.\n` +
              `▸ \`${p}tochibi\`, \`${p}toreal\`, \`${p}tolego\`, \`${p}tofigure\`, \`${p}tomirror\`, \`${p}tohijab\`, \`${p}barba\`, \`${p}chibi\`, \`${p}realista\`, \`${p}anime2real\`, \`${p}lego\`, \`${p}tf\`, \`${p}tofigura\`, \`${p}tf2\`, \`${p}hijab\`, \`${p}tobrewok\`, \`${p}brewok\`, \`${p}mirror\`, \`${p}iphonephoto\`, \`${p}tomekah\`, \`${p}mekah\` + imagen ➜ Transformaciones AI fijas.\n` +
              `▸ \`${p}hd\`, \`${p}hd2\`, \`${p}hd3\`, \`${p}hdv4\`, \`${p}superhd\`, \`${p}remini\` + imagen ➜ Mejora la calidad de una imagen (Esdeath primero; \`${p}hd 4\` para 4×).\n` +
              `▸ \`${p}stickerai\`, \`${p}saitest\` \`<descripción>\` ➜ Genera un sticker con IA.\n\n` +

              `✧ 🌙 ${toSansBold("ANIME")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos de reacciones de Anime.\n` +
              `▸ \`${p}waifu\`, \`${p}neko\` ➜ Buscar una waifu aleatoria.\n` +
              `▸ \`${p}ppcouple\`, \`${p}ppcp\` ➜ Generar imágenes para amistades o parejas.\n` +
              `▸ \`${p}anime\` \`<nombre>\` ➜ Ficha de anime: portada, sinopsis, episodios, tráiler.\n` +
              `▸ \`${p}anime buscar\` \`<nombre>\`, \`${p}animesearch\` \`<nombre>\` ➜ Lista de resultados; elige con \`${p}anime <número>\`.\n` +
              `▸ \`${p}animetop\`, \`${p}animetrending\` ➜ Anime en tendencia.\n\n` +
              `${animeReactionLines}\n` +
              `▸ \`${p}prenar\`, \`${p}preñar\`, \`${p}impregnate\`, \`${p}preg\` \`<mention>\` ➜ Reacción para "dejar embarazada" a alguien (de broma).\n\n` +

              `✧ 🔷 ${toSansBold("GENERAL")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos generales del bot.\n` +
              `▸ \`${p}ping\`, \`${p}p\` ➜ Medir tiempo de respuesta del bot.\n` +
              `▸ \`${p}lang\`, \`${p}language\`, \`${p}idioma\`, \`${p}english\`, \`${p}espanol\`, \`${p}español\` \`en|es\` ➜ Cambia el idioma de las respuestas del bot (solo para ti).\n` +
              `▸ \`${p}info\` ➜ Muestra información del bot.\n` +
              `▸ \`${p}host\`, \`${p}hosting\`, \`${p}bytenode\` ➜ Servidor donde vive Esdeath (ByteNode Hosting) y enlace para conseguir el tuyo.\n` +
              `▸ \`${p}owner\` ➜ Muestra los owners del bot.\n` +
              `▸ \`${p}angel\` ➜ Un ángel encantador te manda su contacto ✨\n` +
              `▸ \`${p}angel\`, \`${p}angelito\`, \`${p}angelcelestial\` ➜ Un ángel encantador te manda su contacto ✨.\n` +
              `▸ \`${p}myid\` ➜ Muestra el número que detecta el bot.\n` +
              `▸ \`${p}code\`, \`${p}vincular\`, \`${p}serbot\`, \`${p}codigo\` \`[número]\` ➜ Genera un código para vincular tu propio sub-bot (uso libre). Límite del servidor: *${MAX_SUBBOTS}* sub-bots. Si falla, pasa tu número con código de país sin el *+*.\n\n` +

              `▸ \`${p}help\`, \`${p}menu\`, \`${p}ayuda\` ➜ Muestra esta lista de comandos.\n` +
              `▸ \`${p}statusview\` \`<on/off>\` ➜ Activa/desactiva que este socket marque automáticamente los estados como vistos. *Solo Jinn (owner principal).*\n` +
              `▸ \`${p}antiprivado\`, \`${p}antipv\` \`<on/off>\` ➜ Ignora los mensajes privados de quien no sea el owner (solo owner del socket).\n` +
              `▸ \`${p}version\`, \`${p}ver\`, \`${p}botversion\` ➜ Versión del bot.\n\n` +

              `✧ 👑 ${toSansBold("OWNER")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos exclusivos para los dueños del bot.\n` +
              `▸ \`${p}estado\` ➜ Muestra el estado del bot.\n` +
              `▸ \`${p}unpremiumall\`, \`${p}quitarpremiums\`, \`${p}resetpremium\`, \`${p}delpremiumbot\` \`confirmar\` ➜ Quita el premium a *todos* los sub-bots (siguen vinculados como normales).\n` +
              `▸ \`${p}prem\`, \`${p}setpremium\`, \`${p}premium\`, \`${p}subpremium\`, \`${p}darpremium\`, \`${p}giveprem\` \`<número> [días]\` ➜ Dar premium a un sub-bot (30 días por defecto, 0 = permanente). *Solo Jinn.*\n` +
              `▸ \`${p}renewprem\`, \`${p}renovarprem\`, \`${p}extendprem\`, \`${p}renovarpremium\` \`<número> [días]\` ➜ Renovar premium SUMANDO días al vencimiento actual. *Solo Jinn.*\n` +
              `▸ \`${p}listprem\`, \`${p}listpremiumsub\`, \`${p}listapremium\`, \`${p}premiums\` ➜ Lista de sub-bots premium con días restantes. *Solo Jinn.*\n` +
              `▸ \`${p}premexp\`, \`${p}porvencer\`, \`${p}vencen\` \`[días]\` ➜ Premiums por vencer en ≤7 días (o los días indicados). *Solo Jinn.*\n` +
              `▸ \`${p}premstats\`, \`${p}estadisticasprem\`, \`${p}estadisticaspremium\` ➜ Estadísticas de premium: cuántos hay, cuántos vencen pronto y cuántos vencieron. *Solo Jinn.*\n` +
              `▸ \`${p}transferprem\`, \`${p}moverprem\`, \`${p}transferpremium\` \`<origen> <destino> [días]\` ➜ Mover el premium de un sub a otro (hereda los días restantes). *Solo Jinn.*\n` +
              `▸ \`${p}esprem\`, \`${p}checkprem\`, \`${p}checkpremium\` \`<número>\` ➜ Consultar si un número es premium y hasta cuándo. *Solo Jinn.*\n` +
              `▸ \`${p}premhistory\`, \`${p}historialprem\`, \`${p}historialpremium\` ➜ Historial de movimientos de premium. *Solo Jinn.*\n` +
              `▸ \`${p}unsetpremium\` / \`${p}quitarprem\` / \`${p}quitarpremium\` / \`${p}sacarpremium\` / \`${p}delprem\` / \`${p}unprem\` / \`${p}removeprem\` / \`${p}removepremium\` \`<número | @ | responder>\` ➜ Quitar el premium de un sub-bot (avisa si no tenía). *Solo Jinn.*\n` +
              `▸ \`${p}mipremium\`, \`${p}mypremium\`, \`${p}premiumstatus\` ➜ Ver tu estado premium y los beneficios. (Cualquiera)\n` +
              `▸ \`${p}beneficios\`, \`${p}beneficiosprem\` ➜ Ver qué incluye el premium. (Cualquiera)\n` +
              `▸ \`${p}avisarprem\`, \`${p}bcprem\`, \`${p}difusionprem\` \`<mensaje>\` ➜ Mandar un mensaje al PV de los dueños de los subs *premium*. *Solo Jinn.*\n` +
              `▸ \`${p}avisarsub\`, \`${p}bcsub\`, \`${p}difusionsub\` \`<mensaje>\` ➜ Mandar un mensaje al PV de los dueños de los subs *normales*. *Solo Jinn.*\n` +
              `▸ \`${p}premiumcode\`, \`${p}gentoken\`, \`${p}gencode\`, \`${p}codigopremium\`, \`${p}invitepremium\`, \`${p}creartoken\`, \`${p}token\` \`[usos] [días]\` ➜ Generar un token premium (el token nunca vence; 0 días = premium permanente al canjear). *Solo Jinn.*\n` +
              `▸ \`${p}listcodes\`, \`${p}codigospremium\`, \`${p}listpremium\` ➜ Lista de tokens premium generados (usos y estado). *Solo Jinn.*\n` +
              `▸ \`${p}delpremium\`, \`${p}delcode\`, \`${p}revokepremium\` \`<token>\` ➜ Revocar un token premium. *Solo Jinn.*\n` +
              `▸ \`${p}canjear\`, \`${p}redeem\`, \`${p}activarpremium\`, \`${p}usartoken\` \`<token>\` ➜ Activar el premium de este sub-bot con un token. Canjéalo en el PV del sub-bot. (Cualquiera)\n` +
              `▸ \`${p}addowner\` \`<número>\` ➜ Añade un owner del bot. *Solo Jinn.*\n` +
              `▸ \`${p}delowner\`, \`${p}removeowner\` \`<número>\` ➜ Quita un owner del bot. *Solo Jinn.*\n` +
              `▸ \`${p}owners\`, \`${p}listowners\`, \`${p}ownerlist\` ➜ Lista de owners del bot.\n` +
              `▸ \`${p}modeowner\` \`on|off\` ➜ Modo privado: solo owners usan el bot. *Solo Jinn.*\n` +
              `▸ \`${p}setlimits\`, \`${p}limites\`, \`${p}limitessub\` \`<número> on|off\` ➜ Límites de uso por sub-bot. *Solo owner.*\n` +
              `▸ \`${p}importsub\` \`<número> + zip citado\` ➜ Importa un sub-bot ya vinculado desde su zip de sesión. *Solo owner.*\n` +
              `▸ \`${p}delsubbot\`, \`${p}deletebot\`, \`${p}deletesubbot\`, \`${p}delsessions\` \`<número>\` ➜ Elimina un sub-bot y su sesión. *Solo owner.*\n` +
              `▸ \`${p}saveplugin\` \`<nombre> + código citado\` ➜ Crea un comando custom validado desde código citado. *Solo Jinn.*\n` +
              `▸ \`${p}delcustom\`, \`${p}quitarcomando\`, \`${p}borrarcomando\` \`<nombre> confirmar\` ➜ Borra un comando custom creado por la IA. *Solo Jinn.*\n` +
              `▸ \`${p}ordenes\`, \`${p}orders\`, \`${p}orden\` \`borrar|pausa|reanudar <n>\` ➜ Ver y manejar tus órdenes permanentes al bot. *Solo Jinn.*\n` +
              `▸ \`${p}reloadplugins\`, \`${p}recargar\` ➜ Recarga los plugins sin reiniciar. *Solo owner.*\n` +
              `▸ \`${p}check\`, \`${p}checkbot\`, \`${p}verificar\` ➜ Diagnóstico del bot (libs, plugins, herramientas). *Solo owner.*\n` +
              `▸ \`${p}broadcast\`, \`${p}bc\` \`<mensaje>\` ➜ Envía un mensaje a los chats del bot.\n` +
              `▸ \`${p}setchannel\`, \`${p}setcanal\`, \`${p}canal\` \`<id|enlace|del>\` ➜ Configura el *canal propio* del sub-bot (*premium*, solo dueño). Acepta enlace \`whatsapp.com/channel/...\` o ID \`@newsletter\`.\n` +
              `▸ \`${p}mychannel\`, \`${p}micanal\` ➜ Muestra el canal configurado de este sub-bot.\n` +
              `▸ \`${p}enviarwaifus\` \`[1-50]\` ➜ Envía imágenes *NSFW* al canal del sub-bot. Solo *dueño* + *premium* (bot principal usa canal global). Auto diario *12:00 MX* solo en bot principal.\n` +
              `▸ \`${p}enviarvideos\`, \`${p}enviargifs\`, \`${p}enviargif\` \`[n]\` ➜ Envía *1 vídeo* de *Dalomanga* (YouTube, memes) al canal. Solo *dueño* + *premium*. Auto *21:00 MX* solo bot principal.\n` +
              `▸ \`${p}reseteconomy\`, \`${p}reseteco\` \`principal|all confirmar\` ➜ Borra la economía de *todos los usuarios*. *principal* = coins, bank, inventario y cooldowns · *all* = lo anterior + progreso de gacha. *Solo owner principal.* Requiere *confirmar*. Irreversible.\n` +
              `▸ \`${p}setcoins\`, \`${p}setmoney\`, \`${p}setbalance\` \`<cantidad> [@user]\` ➜ Fija la *billetera* de un usuario al monto exacto (el banco no se toca). Ejemplo: \`${p}setcoins @user 5000\`. *owner.*\n` +
              `▸ \`${p}resetmoney\`, \`${p}resetcoins\`, \`${p}reiniciardinero\`, \`${p}resetbal\` \`[@user]\` ➜ Reinicia el *dinero completo* de un usuario (billetera + banco → 0). No borra inventario ni cooldowns. Sin mención o respondiendo a un mensaje aplica a ese usuario/ti. *owner.*\n` +
              `▸ \`${p}block\`, \`${p}banuser\`, \`${p}bloquear\`, \`${p}baneareuser\` \`[@user]\` ➜ El bot *deja de responder* a esa persona en todos los chats. *Solo Jinn.*\n` +
              `▸ \`${p}unblock\`, \`${p}desbloquear\`, \`${p}unbanuser\`, \`${p}desbaneareuser\` \`[@user]\` ➜ Quita el bloqueo. *Solo Jinn.*\n` +
              `▸ \`${p}blocklist\`, \`${p}listblock\`, \`${p}banlist\`, \`${p}listaban\` ➜ Lista de usuarios bloqueados. *Solo Jinn.*\n` +
              `▸ \`${p}setprefix\` \`<valor>\` ➜ Cambia el prefijo del bot.\n` +
              `▸ \`${p}restart\`, \`${p}reiniciar\` \`[todo]\` ➜ Reinicia el bot y avisa en el chat cuando vuelve. Desde un *sub-bot* reinicia solo ese sub-bot; \`${p}restart todo\` reinicia el bot completo.\n` +
              `▸ \`${p}disk\`, \`${p}disco\`, \`${p}espacio\` ➜ Estado del *disco del servidor*: espacio libre y carpetas que más pesan; si está bajo, limpia temporales seguros en el acto. *Solo owner.*\n` +
              `▸ \`${p}servidor\`, \`${p}server\` ➜ Estado del servidor: CPUs, RAM, límite de memoria, sub-bots conectados y tiempo encendido. *Solo bot principal.*\n` +
              `▸ \`${p}setcpu\`, \`${p}setcpus\` \`<1-32|auto> [norestart]\` ➜ Cambia cuántos CPU usa el bot (o \`auto\` para detectarlo) y reinicia para aplicarlo. Con \`norestart\` solo lo guarda. *Solo bot principal.*\n` +
              `▸ \`${p}setram\` \`<1-64|auto> [norestart]\` ➜ Cambia los GB de RAM del plan (ajusta el límite de memoria y el cupo de sub-bots) y reinicia. Ej: \`${p}setram 1\` para un servidor de 1 GB. *Solo bot principal.*\n` +
              `▸ \`${p}update\`, \`${p}fix\`, \`${p}actualizar\` ➜ Actualiza el bot con \`git pull\`.\n` +
              `▸ \`${p}unlink\`, \`${p}desvincular\`, \`${p}delbot\` \`<número>\` ➜ Elimina un sub-bot vinculado.\n` +
              `▸ \`${p}sublist\`, \`${p}listbots\`, \`${p}sublista\`, \`${p}subbots\` ➜ Muestra los sub-bots activos y su uso de RAM.\n` +
              `▸ \`${p}exec\`, \`${p}ex\`, \`${p}e\` \`<código>\` ➜ Ejecuta código JavaScript en el bot. *Solo Jinn.*\n` +
              `▸ \`${p}shell\`, \`${p}r\` \`<comando>\` ➜ Ejecuta un comando en la terminal del servidor. *Solo Jinn.*\n` +
              `▸ \`${p}setrw\`, \`${p}forzerw\`, \`${p}forzaroll\` \`<nombre>\` ➜ *(Jinn)* Fuerza el personaje del próximo *!rw* / *!waifu* / *!neko* de este chat.\n` +
              `▸ \`${p}clearrw\`, \`${p}quitarrw\` ➜ *(Jinn)* Quita el forzado; los rolls vuelven a ser aleatorios.\n` +
              `▸ \`${p}searchrw\`, \`${p}buscarrw\` \`<texto>\` ➜ Busca personajes del catálogo gacha.\n` +
              `▸ \`${p}givepoke\`, \`${p}darpoke\`, \`${p}setpoke\`, \`${p}spawnpoke\` \`<nombre> [nivel] [shiny]\` ➜ *(Jinn)* Obtener un Pokémon a elección (ej: meowth).\n\n` +

              `✧ ⛓️ ${toSansBold("SOCKET")}\n` +
              `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
              `✦ Comandos para configurar este socket (bot principal o sub-bot). Solo para el owner del socket.\n` +
              `▸ \`${p}bots\`, \`${p}sockets\` \`<all>\` ➜ Ver los sockets activos (principal y subs).\n` +
              `▸ \`${p}self\` \`<on/off>\` ➜ Hacer privado o público este socket, solo en el grupo donde se ejecuta.\n` +
              `▸ \`${p}setbotname\`, \`${p}setname\` \`<corto/largo>\` ➜ Cambiar el nombre de este socket.\n` +
              `▸ \`${p}setbotowner\`, \`${p}setowner\` \`<mention/número/clear>\` ➜ Cambiar el owner de este socket.\n` +
              `▸ \`${p}setbotprefix\` \`<valor/multi/noprefix/reset>\` ➜ Cambiar el prefijo de este socket.\n` +
              `▸ \`${p}setstatus\` \`<texto>\` ➜ Cambiar el estado de WhatsApp de este socket. *Solo Jinn (owner principal).*\n` +
              `▸ \`${p}setusername\` \`<texto>\` ➜ Cambiar el nombre de perfil de WhatsApp de este socket.\n` +
              `▸ \`${p}setbotlink\`, \`${p}setlink\` \`<url>\` ➜ Cambiar el enlace mostrado de este socket.\n` +
              `▸ \`${p}setbotcurrency\`, \`${p}setcurrency\` \`<texto>\` ➜ Cambiar el nombre de moneda de este socket.\n` +
              `▸ \`${p}setslogan\`, \`${p}setlema\` \`<texto|clear>\` ➜ Lema propio que aparece en el menú (*premium* 🔥, solo dueño).\n` +
              `▸ \`${p}setbotchannel\` \`<enlace>\` ➜ Canal de WhatsApp de este socket (metadata). Para *enviarwaifus/videos* usa \`${p}setchannel\`.\n` +
              `▸ \`${p}setchannel\`, \`${p}setcanal\` \`<id|enlace>\` ➜ Canal de publicación NSFW/Shorts de este sub-bot (*premium*, solo dueño).\n` +
              `▸ \`${p}mychannel\` ➜ Ver canal de publicación de este sub-bot.\n` +
              `▸ \`${p}setimage\`, \`${p}setpfp\` \`<imagen citada>\` ➜ Cambiar la foto de perfil de este socket.\n` +
              `▸ \`${p}seticon\` \`<imagen citada>\` ➜ Cambiar el ícono de este socket (alias de setpfp).\n` +
              `▸ \`${p}setbanner\` ➜ Banner del menú: *imagen*, *video*, *GIF* o *URL* (los GIF se envían con autoplay).\n` +
              `▸ \`${p}setbannergif\`, \`${p}setvideogif\`, \`${p}bannergif\` ➜ Convierte un vídeo a GIF comprimido y lo usa de banner.\n` +
              `▸ \`${p}setwelcomebg\`, \`${p}setportada\`, \`${p}setwelcomeimg\`, \`${p}portadabienvenida\` \`<cite imagen/URL>\` ➜ Portada de *bienvenida* (responde a una imagen o pon una URL). Si hay portada propia, se usa en lugar del video de Esdeath. Por socket.\n` +
              `▸ \`${p}delwelcomebg\`, \`${p}resetportada\`, \`${p}resetwelcomebg\` ➜ Restaura la portada de bienvenida (Esdeath).\n` +
              `▸ \`${p}setgoodbyebg\`, \`${p}setportadadespedida\`, \`${p}setgoodbyeimg\`, \`${p}portadadespedida\` \`<cite imagen/URL>\` ➜ Portada de *despedida* (responde a una imagen o pon una URL). Si no hay, usa la de bienvenida.\n` +
              `▸ \`${p}delgoodbyebg\`, \`${p}resetgoodbyebg\`, \`${p}resetportadadespedida\` ➜ Restaura la portada de despedida.\n` +
              `▸ \`${p}join\`, \`${p}unir\` \`<enlace de grupo>\` ➜ Unir este socket a un grupo.\n` +
              `▸ \`${p}leave\`, \`${p}salir\` \`<id de grupo>\` ➜ Sacar este socket de un grupo.\n` +
              `▸ \`${p}logout\` ➜ Cerrar la sesión de este socket (solo sub-bots).\n` +
              `▸ \`${p}reload\` ➜ Reconectar la sesión de este socket (solo sub-bots).\n` +
              `▸ \`${p}stopbot\`, \`${p}pararbot\` ➜ Detiene este socket (solo sub-bots).\n` +
              `▸ \`${p}restartbot\`, \`${p}reiniciarbot\`, \`${p}restartsubbot\` ➜ Reinicia este socket (solo sub-bots).\n\n` +
              `╭─────────────────────╮\n` +
              `│ ❄️ Imperio de ${botDisplayName}\n` +
              `│ ♡ Hecho con amor por *Jinn*\n` +
              (hostCredit ? `│ ⚡ ${hostCredit}\n` : "") +
              (hostReferralUrl ? `│ 🔗 ${hostReferralUrl}\n` : "") +
              `╰─────────────────────╯`;

          if (customMenuSection) {
            const footerMark = "\n╭─────────────────────╮\n│ ❄️ Imperio de ";
            const footerIdx = menuCaption.lastIndexOf(footerMark);
            menuCaption = footerIdx >= 0
              ? menuCaption.slice(0, footerIdx + 1) + customMenuSection + menuCaption.slice(footerIdx + 1)
              : menuCaption + "\n" + customMenuSection;
          }
          // Espaciado legible entre comandos (no tan pegados)
          menuCaption = formatMenuSpacing(menuCaption);

          // v2.6.68 · Menú en UN solo mensaje de texto (petición del
          // dueño): el banner lleva solo la cabecera (caja + INFO, ~550
          // caracteres; WhatsApp corta los captions de media a 1024) y la
          // lista completa viaja en UN único texto (un texto de WhatsApp
          // admite 65 536 caracteres; la lista con pie mide ~63 200 con
          // nombre normal). Si un nombre larguísimo (o un lema premium)
          // empuja el texto sobre el objetivo de 65 000, se compacta por
          // niveles de formato SIN perder comandos ni categorías:
          //   1) fuera la línea en blanco entre comandos (▸)
          //   2) fuera la línea en blanco antes de cada sección (✧)
          //   3) fuera las líneas decorativas ┈┈┈ de cada categoría
          //   4) fuera las líneas ✦ de presentación de cada categoría
          // Solo si ni así cabe (nombres absurdos de miles de caracteres)
          // se parte por fronteras de categoría como último recurso.
          const MENU_CAPTION_MAX = 1024;
          const MENU_TEXT_MAX = 65536; // límite de un texto de WhatsApp
          const MENU_TEXT_TARGET = 65000; // objetivo con margen
          const firstSectionIdx = menuCaption.indexOf("\n✧ ");
          const menuHeader = firstSectionIdx >= 0 ? menuCaption.slice(0, firstSectionIdx).trim() : menuCaption;
          const menuBody = firstSectionIdx >= 0 ? menuCaption.slice(firstSectionIdx + 1).trim() : "";
          const boxCloseIdx = menuHeader.indexOf("╰━━");
          const boxBlock = boxCloseIdx >= 0
            ? menuHeader.slice(0, menuHeader.indexOf("\n", boxCloseIdx)).trim()
            : menuHeader;
          const headerFitsCaption = menuHeader.length <= MENU_CAPTION_MAX;
          const boxCaption = boxBlock + "\n\n📋 Lista completa de comandos 👇";
          const boxFitsCaption = boxCaption.length <= MENU_CAPTION_MAX;
          const menuBannerCaption = headerFitsCaption
            ? menuHeader
            : boxFitsCaption
              ? boxCaption
              : "❄️ 📋 *Lista completa de comandos* 👇";
          // Con banner: si la cabecera cupo en el caption, el texto es
          // solo la lista; si solo cupo la caja, el INFO viaja al
          // principio del texto; si ni la caja cabe (nombre de miles de
          // caracteres), la cabecera entera va en el texto.
          const menuTextBody = headerFitsCaption
            ? menuBody
            : boxFitsCaption
              ? menuHeader.slice(boxBlock.length).trim() + "\n\n" + menuBody
              : menuHeader + "\n\n" + menuBody;
          const compactMenuText = (text, level) => {
            let out = String(text || "");
            if (level >= 1) out = out.replace(/\n\n(▸ )/g, "\n$1");
            if (level >= 2) out = out.replace(/\n\n(✧ )/g, "\n$1");
            if (level >= 3) out = out.replace(/\n┈+\n/g, "\n");
            if (level >= 4) out = out.replace(/\n✦ [^\n]*/g, "");
            // v2.6.70 · Nivel 5 (solo nombres larguísimos): fuera las
            // comillas invertidas de los comandos (~2 caracteres por
            // nombre). Sin esto, la línea nueva de !tovideo empujaba el
            // caso nombre-800 a partir el menú en dos textos.
            if (level >= 5) out = out.replace(/`/g, "");
            return out.replace(/\n{3,}/g, "\n\n").trim();
          };
          // Devuelve el texto compactado al nivel mínimo que cumple el
          // objetivo; overflow=true solo si ni el nivel 5 baja del
          // límite duro de WhatsApp (con la reserva ya descontada).
          const fitMenuText = (text, reserve = 0) => {
            for (let level = 0; level <= 5; level++) {
              const out = compactMenuText(text, level);
              if (out.length + reserve <= MENU_TEXT_TARGET) return { text: out, level, overflow: false };
            }
            const out = compactMenuText(text, 5);
            return { text: out, level: 5, overflow: out.length + reserve > MENU_TEXT_MAX };
          };
          // Último recurso (solo overflow): partir por categorías.
          const splitMenuText = (text) => {
            const parts = [];
            let cur = "";
            for (const block of String(text || "").split(/\n(?=✧ )/)) {
              if (cur && cur.length + 1 + block.length > MENU_TEXT_MAX) {
                parts.push(cur);
                cur = block;
              } else {
                cur = cur ? cur + "\n" + block : block;
              }
            }
            if (cur) parts.push(cur);
            return parts;
          };
          // Manda la lista en un solo texto (partida solo si overflow).
          // Devuelve cuántos textos mandó.
          const sendMenuList = async (text, { reserve = 0, tail = "", mentions } = {}) => {
            const fitted = fitMenuText(text, reserve);
            try { console.log(`[menu] lista: ${fitted.text.length} caracteres (compactación nivel ${fitted.level}${fitted.overflow ? ", overflow" : ""})`); } catch (_) {}
            const extra = mentions ? { mentions } : {};
            if (!fitted.overflow) {
              await sock.sendMessage(from, { text: fitted.text + tail, ...extra });
              return 1;
            }
            const parts = splitMenuText(fitted.text);
            for (let i = 0; i < parts.length; i++) {
              const isLast = i === parts.length - 1;
              await sock.sendMessage(from, { text: parts[i] + (isLast ? tail : ""), ...(i === 0 ? extra : {}) });
            }
            return parts.length;
          };
          let bannerSent = false;
          let bannerFailed = false;

          // ── Menú por categorías (estilo Alya: !menu economia, !menu cats…) ──
          const MENU_CATS = {
            economia: { keys: ["economia", "economy", "eco", "coins"], title: "ECONOMÍA", emoji: "💎" },
            juegos: { keys: ["juegos", "games", "game"], title: "JUEGOS", emoji: "🎭" },
            pokemon: { keys: ["pokemon", "pokémon", "poke"], title: "POKÉMON", emoji: "🔴" },
            yugioh: { keys: ["yugioh", "yugi", "yu-gi-oh"], title: "YU-GI-OH", emoji: "🎴" },
            gacha: { keys: ["gacha", "harem", "waifu", "waifus"], title: "GACHA", emoji: "📜" },
            descargas: { keys: ["descargas", "download", "dl", "media"], title: "DESCARGAS", emoji: "❄️" },
            perfiles: { keys: ["perfiles", "profile", "perfil"], title: "PERFILES", emoji: "🪞" },
            grupos: { keys: ["grupos", "grupo", "group", "admin"], title: "GRUPOS", emoji: "🛡️" },
            utilidades: { keys: ["utilidades", "utils", "tools", "util"], title: "UTILIDADES", emoji: "🗝️" },
            texto: { keys: ["texto", "text", "fonts", "estilos"], title: "TEXTO", emoji: "✍️" },
            medidores: { keys: ["medidores", "rates", "rate", "porcentajes"], title: "MEDIDORES", emoji: "📊" },
            imperio: { keys: ["imperio", "esdeath", "ice", "empire"], title: "IMPERIO", emoji: "👑" },
            social: { keys: ["social", "rp", "roleplay", "acciones"], title: "SOCIAL", emoji: "🤝" },
            extras: { keys: ["extras", "extra", "fun", "diversion"], title: "EXTRAS", emoji: "✨" },
            stickers: { keys: ["stickers", "sticker", "pack", "brat"], title: "STICKERS", emoji: "🧊" },
            nsfw: { keys: ["nsfw", "xxx", "hot"], title: "NSFW", emoji: "🔞" },
            ia: { keys: ["ia", "ai", "inteligencia"], title: "INTELIGENCIA ARTIFICIAL", short: "IA", emoji: "🔮" },
            anime: { keys: ["anime", "reacciones", "reactions"], title: "ANIME", emoji: "🌙" },
            general: { keys: ["general", "info"], title: "GENERAL", emoji: "🔷" },
            owner: { keys: ["owner", "dueño"], title: "OWNER", emoji: "👑" },
            ...(customMenuSection ? { personalizados: { keys: ["personalizados", "custom", "creados", "ia-creados"], title: "COMANDOS PERSONALIZADOS", short: "PERSONALIZADOS", emoji: "🧩" } } : {}),
            socket: { keys: ["socket", "subbot", "subs"], title: "SOCKET", emoji: "⛓️" },
          };

          // v2.6.69 · Menú tocable por categorías: !menu manda, tras el
          // banner, un listMessage de WhatsApp (los botones rápidos solo
          // permiten 3; la lista admite las 21 categorías). Límites de
          // WhatsApp: máx. 10 filas por sección y 10 secciones, título
          // de fila ≤24 caracteres y descripción ≤72. Las 21 categorías
          // se agrupan en 3 secciones y la última fila es el menú
          // completo. Al tocar una fila llega un listResponseMessage
          // que menuTapToCommand traduce a !menu <slug> / !menu __full.
          const MENU_LIST_GROUPS = [
            { title: "🎮 Diversión y juegos", slugs: ["juegos", "pokemon", "yugioh", "gacha", "anime", "social", "extras", "medidores"] },
            { title: "💎 Economía y contenido", slugs: ["economia", "descargas", "perfiles", "stickers", "texto", "nsfw", "ia"] },
            { title: "🛡️ Grupos y bot", slugs: ["grupos", "utilidades", "imperio", "general", "owner", "personalizados", "socket"] },
          ];
          // Texto de una categoría dentro del menú completo (misma
          // extracción que usa !menu <categoría>).
          const menuSectionText = (cat) => {
            const esc = toSansBold(cat.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const re = new RegExp(
              // v2.6.225 · ECONOMÍA usa su cabecera propia «❄️ ⚔️ … ⚔️ ❄️» (sin ✧):
              // antes !menu economia no la encontraba y mandaba el menú entero.
              `((?:✧|❄️ ⚔️)[^\\n]*${esc}[^\\n]*[\\s\\S]*?)(?=\\n✧ |\\n╭─+╮\\n│ ❄️ Imperio|$)`
            );
            const m = menuCaption.match(re);
            return m ? m[1] : "";
          };
          // Nº de nombres de comando de una sección (los `!nombre` entre
          // comillas invertidas), para la descripción de cada fila.
          const countSectionCommands = (txt) => {
            const escP = String(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            return (String(txt || "").match(new RegExp("`" + escP + "[^`\\s]+`", "g")) || []).length;
          };
          const buildMenuCategoryList = () => {
            const sections = MENU_LIST_GROUPS.map((g) => ({
              title: g.title,
              rows: g.slugs
                .filter((slug) => MENU_CATS[slug])
                .map((slug) => {
                  const cat = MENU_CATS[slug];
                  const rowTitle = [...`${cat.emoji} ${cat.short || cat.title}`].slice(0, 24).join("");
                  return {
                    title: rowTitle,
                    description: `${countSectionCommands(menuSectionText(cat))} comandos`,
                    rowId: `menu_cat_${slug}`,
                  };
                }),
            })).filter((s) => s.rows.length);
            if (sections.length) {
              sections[sections.length - 1].rows.push({
                title: "📋 Menú completo",
                description: "Toda la lista en un solo mensaje",
                rowId: "menu_full",
              });
            }
            return {
              text: "Toca una categoría para ver sus comandos 👇\nSi no ves el botón (PC/Web), escribe " + p + "menu cats" + (hostCredit ? `\n⚡ ${hostCredit}` : "") + (hostReferralUrl ? `\n🔗 ${hostReferralUrl}` : ""),
              title: [...`❄️ Menú de ${botDisplayName}`].slice(0, 60).join(""),
              buttonText: "📋 Ver categorías",
              footer: `Hecho con amor por Jinn · también: ${p}menu <categoría>`,
              sections,
            };
          };
          const sendMenuCategoryList = async () => {
            // v2.6.72 · lista explícita (el oficial no convierte el atajo
            // { buttonText, sections } de sendMessage; ver sendListMessage)
            await sendListMessage(sock, from, buildMenuCategoryList());
          };

          const catArg = String(args[0] || "").toLowerCase().trim();
          // v2.6.69 · Rama interna del tap "Menú completo": la lista
          // entera en un solo texto (como la 2.6.68), sin banner ni
          // lista otra vez.
          if (catArg === "__full") {
            await sendMenuList(menuTextBody);
            break;
          }
          if (catArg === "cats" || catArg === "categorias" || catArg === "categorías" || catArg === "cat") {
            // v2.6.84 · Lista numerada: en WhatsApp Web/PC la lista
            // interactiva no se muestra, así que las categorías también
            // se eligen por número (!menu 3) o por nombre.
            const list = Object.values(MENU_CATS)
              .map((c, i) => `│ *${i + 1}.* ${c.emoji}  \`${p}menu ${i + 1}\`  ›  ${c.title}`)
              .join("\n\n");
            await sock.sendMessage(from, {
              text:
                `╭━━━ ⌈ ❄️ CATEGORÍAS ⌋ ━━━╮\n` +
                `${list}\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `💡 Usa \`${p}menu <número>\` o \`${p}menu <categoría>\`\n` +
                `Ej: \`${p}menu 1\` · \`${p}menu economia\``,
              mentions: [sender],
            }, { quoted: msg });
            break;
          }

          if (catArg) {
            // v2.6.84 · Selección por número (mismo orden que !menu cats):
            // la vía que funciona en PC/Web, donde el botón no se ve.
            const byNumber = /^\d+$/.test(catArg) ? Object.values(MENU_CATS)[Number(catArg) - 1] : null;
            const found = byNumber || Object.values(MENU_CATS).find((c) => c.keys.includes(catArg));
            if (found) {
              // Extrae la sección entre ✧ EMOJI TITLE y el siguiente ✧ o el footer final
              // Los encabezados del menú usan toSansBold(), así que se busca el título con esa misma fuente.
              const sectionText = menuSectionText(found);
              if (sectionText) {
                const header =
                  `╭━━━ ⌈ ❄️ ${toSansBold(botDisplayName)} ⌋ ━━━╮\n` +
                  `│ @${sender.split("@")[0]}\n` +
                  `│ Categoría: *${found.emoji} ${found.title}*\n` +
                  `╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;
                const footer =
                  `\n┌─────────────────\n` +
                  `│ 💡 \`${p}menu cats\` — categorías\n` +
                  `│ 💡 \`${p}menu\` — menú completo\n` +
                  `└─────────────────`;
                await sock.sendMessage(from, {
                  text: header + formatMenuSpacing(sectionText.trim()) + footer,
                  mentions: [sender],
                }, { quoted: msg });
                break;
              }
            } else {
              await sock.sendMessage(from, {
                text:
                  `❌ Categoría *${catArg}* no encontrada.\n` +
                  `Usa \`${p}menu cats\` para ver la lista.`,
              }, { quoted: msg });
              break;
            }
          }

          try {
            // BUG FIX: !setbanner guardaba la URL en db.getSettings(botId).banner
            // pero el menú nunca la leía — siempre mandaba el mismo
            // menu_banner.mp4 del proyecto sin importar lo que el usuario
            // hubiera configurado con !setbanner. Ahora se usa el banner
            // personalizado de este socket si existe (imagen o video, según
            // la extensión de la URL), y solo si no hay ninguno guardado se
            // cae al mp4 por defecto incluido en el proyecto.
            const botSettings = db.getSettings(getBotId(sock)) || {};
            const customBanner = botSettings.banner;
            const bannerKind = String(botSettings.bannerKind || "").toLowerCase(); // "gif" | "video" | "image"
            const isGifBanner =
              bannerKind === "gif" ||
              (customBanner && /\.gif(\?|$)/i.test(customBanner));
            const isVideoBanner =
              bannerKind === "video" ||
              bannerKind === "gif" ||
              (customBanner && /\.(mp4|webm|mov|gif)(\?|$)/i.test(customBanner));

            // v2.6.44 · El banner personalizado (tu amiga lo cambia con
            // !setbanner) nunca rompe el menú: si el archivo o la URL
            // están rotos, se ignora y se usa el vídeo de Esdeath.
            bannerSent = false;
            try {
              if (customBanner && isVideoBanner) {
              // GIFs/vídeos de banner: enviar con gifPlayback para que WhatsApp
              // los muestre como GIF (autoplay en bucle), NO como vídeo con botón ▶.
              // No usar downloadAndNormalizeVideo: reencodea y a veces rompe el loop corto.
              let bannerBuffer = null;
              if (isLocalBannerPath(customBanner)) {
                bannerBuffer = fs.readFileSync(customBanner);
              } else {
                try {
                  bannerBuffer = await getBuffer(customBanner, { timeoutMs: 60_000 });
                } catch (e1) {
                  try {
                    bannerBuffer = await downloadVideoBuffer(customBanner);
                  } catch (e2) {
                    throw e2 || e1;
                  }
                }
              }
              // Si es un GIF real (image/gif), convertirlo a mp4 corto para gifPlayback
              if (isGifBanner && bannerBuffer && bannerBuffer.length > 100) {
                const head = bannerBuffer.slice(0, 6).toString("ascii");
                if (head.startsWith("GIF")) {
                  try {
                    bannerBuffer = await convertGifBufferToMp4(bannerBuffer);
                  } catch (convErr) {
                    logError("convertGifBufferToMp4 banner:", convErr);
                  }
                }
              }
              await sock.sendMessage(from, {
                video: bannerBuffer,
                caption: menuBannerCaption,
                mentions: [sender],
                mimetype: "video/mp4",
                gifPlayback: true,
              });
              bannerSent = true;
            } else if (customBanner) {
              // Local (data/banners/...) → buffer; URL remota → { url }
              const resolved = resolveBannerMedia(customBanner);
              if (!resolved) throw new Error("No se pudo leer el banner guardado");
              await sock.sendMessage(from, {
                image: Buffer.isBuffer(resolved) ? resolved : { url: resolved },
                caption: menuBannerCaption,
                mentions: [sender],
              });
              bannerSent = true;
            }
          } catch (customErr) {
            // v2.6.44 · El banner personalizado falló (archivo borrado,
            // URL muerta...): no se rompe el menú, se usa el vídeo de
            // Esdeath de siempre (el `if (!bannerSent)` de abajo).
            logError("El banner personalizado falló, usando el vídeo de Esdeath:", customErr);
          }
            if (!bannerSent) {
              // Banner por defecto: vídeo ALEATORIO de Esdeath (completo + bucle gifPlayback).
              // assets/menu/menu-1.mp4, menu-2.mp4, … Si no hay vídeos, cae a Pinterest
              // y luego a menu_banner.jpg.
              const menuVideo = typeof resolveMenuVideoPath === "function" ? resolveMenuVideoPath() : null;
              if (menuVideo && fs.existsSync(menuVideo)) {
                const vbuf = fs.readFileSync(menuVideo);
                await sock.sendMessage(from, {
                  video: vbuf,
                  caption: menuBannerCaption,
                  mentions: [sender],
                  mimetype: "video/mp4",
                  gifPlayback: true,
                  fileLength: vbuf.length,
                });
                try { console.log("[menu] banner vídeo:", path.basename(menuVideo)); } catch (_) {}
                bannerSent = true;
              } else {
                try {
                  const pinResults = await fetchPinterest("Esdeath Akame ga Kill");
                  if (!pinResults || !pinResults.length) throw new Error("Sin resultados de Pinterest");
                  const randomPin = pinResults[Math.floor(Math.random() * pinResults.length)];
                  await sock.sendMessage(from, {
                    image: { url: randomPin.image },
                    caption: menuBannerCaption,
                    mentions: [sender],
                  });
                  bannerSent = true;
                } catch (pinError) {
                  logError("Pinterest banner falló, usando menu_banner.jpg:", pinError);
                  const menuImage = fs.readFileSync(path.join(__dirname, "menu_banner.jpg"));
                  await sock.sendMessage(from, {
                    image: menuImage,
                    caption: menuBannerCaption,
                    mentions: [sender],
                  });
                  bannerSent = true;
                }
              }
            }
          } catch (error) {
            logError("No se pudo enviar el banner del menú:", error);
            bannerFailed = true;
          }
          // v2.6.69 · Tras el banner va la lista tocable de categorías.
          // Sin banner, la cabecera va como texto y luego la lista. Si
          // WhatsApp/Baileys rechaza la lista, fallback obligatorio: el
          // menú completo en un texto como la 2.6.68 (con el aviso de
          // banner fallido al final cuando toca).
          if (!bannerSent) {
            await sock.sendMessage(from, { text: menuHeader, mentions: [sender] });
          } else if (!headerFitsCaption) {
            // La cabecera no cupo en el caption (nombre largo): el INFO
            // que quedó fuera viaja como texto antes de la lista.
            const infoText = boxFitsCaption
              ? menuHeader.slice(boxBlock.length).trim()
              : menuHeader;
            if (infoText) await sock.sendMessage(from, { text: infoText, mentions: [sender] });
          }
          let menuListSent = false;
          try {
            await sendMenuCategoryList();
            menuListSent = true;
          } catch (listErr) {
            logError("La lista de categorías del menú falló, mandando el menú completo en texto:", listErr);
          }
          if (!menuListSent) {
            if (bannerSent) {
              await sendMenuList(menuTextBody);
            } else {
              const bannerFailTail = bannerFailed ? "\n\n⚠️ *No se pudo adjuntar el banner del menú.*" : "";
              await sendMenuList(menuBody, { reserve: bannerFailTail.length, tail: bannerFailTail });
            }
          }
        }
        break;

      // ── OWNER ─────────────────────────────────────────────────────────────────

      case "premiumcode":
      case "gencode":
      case "codigopremium":
      case "invitepremium":
      case "gentoken":
      case "creartoken":
      case "token": {
        if (!isPrimaryOwner(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* (Jinn) puede generar tokens premium de sub-bot.",
          }, { quoted: msg });
          break;
        }
        // v2.6.55 · !premiumcode [usos] [días_premium] [nota]
        // usos: cuántas veces se puede canjear el token (default 1, máx. 50)
        // días_premium: duración del premium al canjear (default 30, 0 = permanente)
        // El TOKEN NUNCA VENCE (se quitó días_código): si Jinn pasa 3 números
        // por costumbre (forma vieja: usos, días_código, días_premium), el del
        // medio se ignora.
        const nums = [];
        let ni = 0;
        while (ni < args.length && /^\d+$/.test(args[ni])) { nums.push(parseInt(args[ni], 10)); ni++; }
        const uses = Math.max(1, Math.min(50, nums[0] ?? 1));
        const daysPremium = Math.max(0, Math.min(365, nums.length >= 3 ? nums[2] : (nums[1] ?? 30)));
        const note = args.slice(ni).join(" ").trim() || null;
        const entry = createPremiumCode({ uses, premiumDays: daysPremium, createdBy: sender, note });
        if (!entry) {
          await sock.sendMessage(from, { text: "❌ No se pudo guardar el token. Inténtalo de nuevo." }, { quoted: msg });
          break;
        }
        const code = entry.code;
        await reactToMessage(sock, msg, "🎟️");
        await sock.sendMessage(from, {
          text:
            `🎟️ *Token Premium generado*\n\n` +
            `*${code}*\n\n` +
            `▸ Usos: *${uses}*\n` +
            `▸ Premium al canjear: *${daysPremium > 0 ? `${daysPremium} día(s)` : "permanente"}*\n` +
            `▸ Vencimiento del token: *nunca* ♾️\n\n` +
            `Para activarlo, quien tenga el token usa:\n` +
            `*${settings.prefix}canjear ${code}* (en el PV de su sub-bot)\n` +
            `o lo pega en la web al vincular su sub-bot.\n\n` +
            `> Revocar: *${settings.prefix}delpremium ${code}* · Ver tokens: *${settings.prefix}listcodes*`,
        }, { quoted: msg });
        await sock.sendMessage(from, { text: code });
        break;
      }

      case "listpremium":
      case "listcodes":
      case "codigospremium": {
        if (!isPrimaryOwner(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede listar códigos premium.",
          }, { quoted: msg });
          break;
        }
        const data = loadPremiumCodes();
        const codes = data.codes || [];
        if (!codes.length) {
          await sock.sendMessage(from, { text: "No hay tokens premium generados." }, { quoted: msg });
          break;
        }
        // v2.6.55 · los tokens nunca vencen: sin estado expirado ni fecha.
        const lines = codes.slice(-20).reverse().map((c, idx) => {
          let st = "✅ activo";
          if (c.revoked) st = "🚫 revocado";
          else if (c.usesLeft <= 0) st = "✔ agotado";
          return `${idx + 1}. \`${c.code}\` · usos ${c.usesLeft}/${c.maxUses} · ${st} · ♾️ sin vencimiento`;
        });
        await sock.sendMessage(from, {
          text: `🎟️ *Tokens premium* (últimos ${lines.length})\n\n` + lines.join("\n"),
        }, { quoted: msg });
        break;
      }

      case "delpremium":
      case "delcode":
      case "revokepremium": {
        if (!isPrimaryOwner(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede revocar códigos premium.",
          }, { quoted: msg });
          break;
        }
        const token = normalizePremiumToken(args[0] || "");
        if (!token) {
          await sock.sendMessage(from, {
            text: `Usa: *${settings.prefix}delpremium XXXX-XXXX*`,
          }, { quoted: msg });
          break;
        }
        const data = loadPremiumCodes();
        const entry = (data.codes || []).find((c) => normalizePremiumToken(c.code) === token);
        if (!entry) {
          await sock.sendMessage(from, { text: "❌ Código no encontrado." }, { quoted: msg });
          break;
        }
        entry.revoked = true;
        entry.usesLeft = 0;
        savePremiumCodes(data);
        await sock.sendMessage(from, { text: `🚫 Código *${token}* revocado.` }, { quoted: msg });
        break;
      }

      // v2.6.55 · Canje de tokens premium (!canjear / !redeem / !activarpremium
      // / !usartoken). El token ES la autorización: cualquiera con el token
      // puede usarlo. El premium va al sub-bot que atiende el comando, no a
      // quien escribe. El uso se gasta SOLO si todo sale bien (si el sub ya
      // es premium o el token falla, no se gasta nada).
      case "canjear":
      case "redeem":
      case "activarpremium":
      case "usartoken": {
        const token = normalizePremiumToken(args[0] || "");
        if (!token) {
          await sock.sendMessage(from, {
            text:
              `🎟️ *Canjear token premium*\n\n` +
              `Usa: *${usedPrefix}canjear XXXX-XXXX*\n\n` +
              `> Canjéalo en el *PV de tu sub-bot* (no en el principal ni en un grupo: en un grupo cada sub presente atendería el comando y podría gastar un uso por sub, además de exponer el token).\n` +
              `> También puedes pegar el token en la web al vincular tu sub-bot.`,
          }, { quoted: msg });
          break;
        }
        if (!isSubBotSock(sock)) {
          await sock.sendMessage(from, {
            text:
              `🚫 Este comando se usa en el chat con *tu sub-bot*, no aquí en el principal.\n\n` +
              `Escríbele a tu sub-bot: *${usedPrefix}canjear XXXX-XXXX* (en su PV), o pega el token en la web al vincularlo.`,
          }, { quoted: msg });
          break;
        }
        const target = bareNumber(getBotId(sock));
        if (isSubBotPremium(sock)) {
          await sock.sendMessage(from, {
            text: `🔥 Este sub-bot *ya es premium*. No se gastó el token.`,
          }, { quoted: msg });
          break;
        }
        const check = validatePremiumCode(token);
        if (!check.ok) {
          await sock.sendMessage(from, { text: `❌ ${check.reason}` }, { quoted: msg });
          break;
        }
        const days = Number(check.entry.premiumDays) || 0;
        markSubBotPremium(target, {
          invite: "TOKEN:" + check.entry.code,
          linkedBy: sender,
          ...(days > 0 ? { days } : { premiumExpiresAt: null }),
        });
        const rd = redeemPremiumCode(token, sender, { phone: target });
        if (!rd.ok) {
          // El token se agotó entre la validación y el canje: revertir.
          try { clearSubBotPremium(target); } catch (_) {}
          await sock.sendMessage(from, { text: `❌ ${rd.reason}` }, { quoted: msg });
          break;
        }
        try { require("./lib/premiumHistory").record("canjeado", target, days, "token " + check.entry.code, bareNumber(sender)); } catch (_) {}
        await reactToMessage(sock, msg, "🔥");
        await sock.sendMessage(from, {
          text: days > 0
            ? `🔥 *¡Premium activado!* Este sub-bot es premium por *${days} día(s)*.\n> Canjeado con el token *${check.entry.code}*. Mira lo que incluye con *${usedPrefix}beneficios*.`
            : `🔥 *¡Premium activado!* Este sub-bot es premium *permanente*.\n> Canjeado con el token *${check.entry.code}*. Mira lo que incluye con *${usedPrefix}beneficios*.`,
        }, { quoted: msg });
        break;
      }


      case "prem":
      case "premium":
      case "subpremium":
      case "darpremium":
      case "giveprem": {
        // Solo el owner principal (Jinn) puede otorgar premium a un sub-bot
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede dar premium a un usuario.",
          }, { quoted: msg });
          break;
        }

        // !prem <número|@mención|responder> [días]
        // días: default 30 · 0 = permanente
        const { num, fromMentionOrQuote, unresolved } = await resolveTargetPhone(sock, from, msg, args);
        const daysArg = fromMentionOrQuote
          ? (args[0] !== undefined ? parseInt(args[0], 10) : 30)
          : (args[1] !== undefined ? parseInt(args[1], 10) : 30);
        const days = Number.isFinite(daysArg) ? Math.max(0, Math.min(365, daysArg)) : 30;

        if (!num || num.length < 7) {
          if (unresolved) {
            await sock.sendMessage(from, {
              text:
                `⚠️ No pude identificar a quién le quieres dar premium: WhatsApp mandó ese mensaje citado o mencionado como @lid y no pude resolver su número.\n\n` +
                `Prueba mencionando con @ o escribiendo el número:\n` +
                `• *${usedPrefix}prem @usuario [días]*\n` +
                `• *${usedPrefix}prem <número> [días]*`,
            }, { quoted: msg });
            break;
          }
          await sock.sendMessage(from, {
            text:
              `🎟️ *Dar Sub-Bot Premium* _(solo owner principal)_\n\n` +
              `Usa:\n` +
              `• *${usedPrefix}prem <número> [días]*\n` +
              `• *${usedPrefix}prem @usuario [días]*\n` +
              `• Responde a un mensaje del usuario: *${usedPrefix}prem [días]*\n\n` +
              `Ej: *${usedPrefix}prem 50234194295 30*\n` +
              `> Por defecto *30 días*. Usa *0* para permanente.\n` +
              `> Si ya tiene premium, *!prem* reinicia la fecha desde hoy. Para SUMAR días sin perder los que quedan usa *${usedPrefix}renewprem @usuario 30*.\n` +
              `> Ver todos los premium: *${usedPrefix}listprem*\n` +
              `> Quitar: *${usedPrefix}unsetpremium @usuario*`,
          }, { quoted: msg });
          break;
        }

        markSubBotPremium(num, {
          invite: "OWNER_GRANT",
          linkedBy: sender,
          ...(days > 0 ? { days } : { premiumExpiresAt: null }),
        });
        try { require("./lib/premiumHistory").record("otorgado", num, days, days > 0 ? `${days} día(s)` : "permanente", bareNumber(sender)); } catch (_) {}
        await reactToMessage(sock, msg, "🔥");
        await sock.sendMessage(from, {
          text: days > 0
            ? `🔥 *${num}* ahora es *premium* por *${days} día(s)*.\n> Otorgado por el owner principal.`
            : `🔥 *${num}* ahora es *premium permanente*.\n> Otorgado por el owner principal.`,
        }, { quoted: msg });
        break;
      }

      // v2.6.20: lista de sub-bots con premium activo (solo Jinn).
      // No existía: !listpremium lista CÓDIGOS, no premiums. No toca nada:
      // solo lee (disco + memoria) y muestra días restantes / permanente.
      case "listprem":
      case "listpremiumsub":
      case "listapremium":
      case "premiums": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede listar los premiums.",
          }, { quoted: msg });
          break;
        }
        // Premiums existentes: los guardados en disco + los que estén en memoria
        // (mismo criterio que !unpremiumall).
        const premNums = new Set();
        try {
          const all = db.readAll() || {};
          for (const [jid, cfg] of Object.entries(all)) {
            if (cfg && cfg.premium === true) premNums.add(bareNumber(String(jid).split("@")[0]));
          }
        } catch (e) { logError("listprem: leyendo db", e); }
        for (const [n, entry] of Object.entries(subBots)) {
          if (entry?.premium) premNums.add(bareNumber(entry.realNumber || n));
        }
        const rows = [];
        for (const n of premNums) {
          if (!n) continue;
          const info = typeof getSubBotPremiumInfo === "function" ? getSubBotPremiumInfo(n) : null;
          if (!info || !info.premium) continue; // vencido o ya quitado
          rows.push(info);
        }
        if (!rows.length) {
          await sock.sendMessage(from, { text: "🔥 No hay sub-bots con premium activo." }, { quoted: msg });
          break;
        }
        const { formatDaysLeft, DAY } = require("./lib/premium");
        // Los que vencen antes, primero; los permanentes, al final.
        rows.sort((a, b) => (a.premiumExpiresAt || Infinity) - (b.premiumExpiresAt || Infinity));
        const now = Date.now();
        const soon = rows.filter((r) => r.premiumExpiresAt && Number(r.premiumExpiresAt) - now <= 7 * DAY).length;
        const lines = rows.slice(0, 25).map((r, idx) => {
          const since = r.premiumSince ? new Date(r.premiumSince).toLocaleDateString() : "—";
          const exp = r.premiumExpiresAt ? new Date(r.premiumExpiresAt).toLocaleDateString() : "permanente";
          return `${idx + 1}. *${r.num}* — quedan *${formatDaysLeft(r.premiumExpiresAt, now)}* (vence: ${exp}, desde: ${since})`;
        });
        if (rows.length > 25) lines.push(`…y ${rows.length - 25} más.`);
        await sock.sendMessage(from, {
          text:
            `🔥 *Sub-bots premium* (${rows.length})\n\n` +
            lines.join("\n") +
            (soon ? `\n\n⚠️ *${soon}* vencen en 7 días o menos.` : ""),
        }, { quoted: msg });
        break;
      }

      // v2.6.20: renovar SUMANDO días al vencimiento actual (solo Jinn).
      // !prem reinicia la fecha desde hoy (así estaba y así se queda); este
      // comando suma sobre lo que ya tenía para no perder días pagados.
      // Si no tenía premium (o ya venció), cuenta desde hoy, como !prem.
      // Si ya es permanente, no hay nada que renovar.
      case "renewprem":
      case "renovarprem":
      case "extendprem":
      case "renovarpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede renovar premium.",
          }, { quoted: msg });
          break;
        }
        const { num, fromMentionOrQuote, unresolved } = await resolveTargetPhone(sock, from, msg, args);
        const daysArg = fromMentionOrQuote
          ? (args[0] !== undefined ? parseInt(args[0], 10) : 30)
          : (args[1] !== undefined ? parseInt(args[1], 10) : 30);
        const days = Number.isFinite(daysArg) ? Math.max(1, Math.min(365, daysArg)) : 30;
        if (!num || num.length < 7) {
          if (unresolved) {
            await sock.sendMessage(from, {
              text:
                `⚠️ No pude identificar a quién le quieres renovar el premium: WhatsApp mandó ese mensaje citado o mencionado como @lid y no pude resolver su número.\n\n` +
                `Prueba mencionando con @ o escribiendo el número:\n` +
                `• *${usedPrefix}renewprem @usuario [días]*\n` +
                `• *${usedPrefix}renewprem <número> [días]*`,
            }, { quoted: msg });
            break;
          }
          await sock.sendMessage(from, {
            text:
              `🔥 *Renovar Premium (suma días)* _(solo owner principal)_\n\n` +
              `Usa:\n` +
              `• *${usedPrefix}renewprem <número> [días]*\n` +
              `• *${usedPrefix}renewprem @usuario [días]*\n` +
              `• Responde a un mensaje del usuario: *${usedPrefix}renewprem [días]*\n\n` +
              `Ej: *${usedPrefix}renewprem 50234194295 30*\n` +
              `> Por defecto *30 días*. Los días se SUMAN al vencimiento actual (si ya venció o no tenía, cuenta desde hoy).\n` +
              `> A diferencia de *${usedPrefix}prem*, no reinicia la fecha ni pierdes los días que quedaban.`,
          }, { quoted: msg });
          break;
        }
        const info = typeof getSubBotPremiumInfo === "function" ? getSubBotPremiumInfo(num) : { premium: false, premiumExpiresAt: null };
        const { computeRenewedExpiry, formatDaysLeft } = require("./lib/premium");
        const renewed = computeRenewedExpiry(info, days, Date.now());
        if (renewed.permanent) {
          await sock.sendMessage(from, {
            text: `♾️ *${num}* ya es *premium permanente*, no necesita renovación.`,
          }, { quoted: msg });
          break;
        }
        markSubBotPremium(num, {
          invite: "RENEW",
          linkedBy: sender,
          premiumExpiresAt: renewed.expiresAt,
        });
        try {
          require("./lib/premiumHistory").record(
            "renovado", num, days,
            renewed.base === "expiry"
              ? `+${days} días sobre vencimiento ${new Date(renewed.previousExpiresAt).toLocaleDateString()}`
              : `+${days} días desde hoy`,
            bareNumber(sender)
          );
        } catch (_) {}
        await reactToMessage(sock, msg, "🔥");
        await sock.sendMessage(from, {
          text:
            `🔥 *${num}* renovado: *+${days} día(s)*.\n` +
            (renewed.base === "expiry"
              ? `▸ Vencía: ${new Date(renewed.previousExpiresAt).toLocaleDateString()}\n`
              : `▸ No tenía premium activo, cuenta desde hoy.\n`) +
            `▸ Ahora vence: *${new Date(renewed.expiresAt).toLocaleDateString()}* (quedan ${formatDaysLeft(renewed.expiresAt)}).`,
        }, { quoted: msg });
        break;
      }

      // v2.6.54 · Premiums por vencer (solo Jinn). !listprem los muestra
      // todos mezclados; este solo trae los que vencen pronto, ordenados.
      case "premexp":
      case "porvencer":
      case "vencen": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede ver los premiums por vencer.",
          }, { quoted: msg });
          break;
        }
        const daysArg = parseInt(args[0], 10);
        const days = Number.isFinite(daysArg) ? Math.max(1, Math.min(365, daysArg)) : 7;
        const { formatDaysLeft, DAY } = require("./lib/premium");
        const rows = listPremiumInfos().filter(
          (r) => r.premiumExpiresAt && Number(r.premiumExpiresAt) - Date.now() <= days * DAY
        );
        if (!rows.length) {
          await sock.sendMessage(from, {
            text: `🔥 Ningún premium vence en los próximos *${days} día${days === 1 ? "" : "s"}*.`,
          }, { quoted: msg });
          break;
        }
        const now = Date.now();
        const lines = rows.map((r, idx) => {
          const exp = new Date(r.premiumExpiresAt).toLocaleDateString();
          return `${idx + 1}. *${r.num}* — quedan *${formatDaysLeft(r.premiumExpiresAt, now)}* (vence: ${exp})`;
        });
        await sock.sendMessage(from, {
          text:
            `⏳ *Premiums por vencer* (≤${days} días, ${rows.length})\n\n` +
            lines.join("\n") +
            `\n\n> Renovar: *${usedPrefix}renewprem <número> [días]* · Todos: *${usedPrefix}listprem*`,
        }, { quoted: msg });
        break;
      }

      // v2.6.54 · Estadísticas de premium (solo Jinn): totales, por vencer
      // y vencidos en el último mes. Solo lectura.
      case "premstats":
      case "estadisticasprem":
      case "estadisticaspremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede ver las estadísticas de premium.",
          }, { quoted: msg });
          break;
        }
        const { DAY } = require("./lib/premium");
        const now = Date.now();
        const infos = listPremiumInfos();
        const permanent = infos.filter((r) => !r.premiumExpiresAt).length;
        const expiring7 = infos.filter((r) => r.premiumExpiresAt && Number(r.premiumExpiresAt) - now <= 7 * DAY).length;
        const expiring3 = infos.filter((r) => r.premiumExpiresAt && Number(r.premiumExpiresAt) - now <= 3 * DAY).length;
        const expiring1 = infos.filter((r) => r.premiumExpiresAt && Number(r.premiumExpiresAt) - now <= DAY).length;
        const totalSubs = listAllSubBotNumbers().length;
        const normal = Math.max(0, totalSubs - infos.length);
        let expiredMonth = 0;
        try {
          const all = db.readAll() || {};
          for (const cfg of Object.values(all)) {
            const exp = Number(cfg?.premiumExpiresAt) || 0;
            if (exp && exp <= now && exp > now - 30 * DAY) expiredMonth++;
          }
        } catch (e) { logError("premstats: leyendo db", e); }
        let grantedMonth = 0, renewedMonth = 0, transferredMonth = 0;
        try {
          for (const e of require("./lib/premiumHistory").list(200)) {
            if (!e.at || e.at <= now - 30 * DAY) continue;
            if (e.action === "otorgado") grantedMonth++;
            else if (e.action === "renovado") renewedMonth++;
            else if (e.action === "transferido") transferredMonth++;
          }
        } catch (_) {}
        await sock.sendMessage(from, {
          text:
            `🔥 *Estadísticas de premium*\n\n` +
            `▸ Premium activos: *${infos.length}* (${infos.length - permanent} temporales · ${permanent} permanentes)\n` +
            `▸ Sub-bots normales: *${normal}* (de ${totalSubs} en total)\n\n` +
            `▸ Vencen en ≤7 días: *${expiring7}*\n` +
            `▸ Vencen en ≤3 días: *${expiring3}*\n` +
            `▸ Vencen en ≤24h: *${expiring1}*\n\n` +
            `▸ Vencidos en el último mes: *${expiredMonth}*\n` +
            `▸ Otorgados en el último mes: *${grantedMonth}* · Renovados: *${renewedMonth}* · Transferidos: *${transferredMonth}*\n\n` +
            `> Detalle: *${usedPrefix}listprem* · Por vencer: *${usedPrefix}premexp*`,
        }, { quoted: msg });
        break;
      }

      // v2.6.54 · Mover el premium de un sub a otro (solo Jinn). Sin días:
      // el destino hereda los días restantes del origen (o permanente si
      // el origen es permanente). Con días: el destino recibe esos días.
      case "transferprem":
      case "moverprem":
      case "transferpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede transferir premium.",
          }, { quoted: msg });
          break;
        }
        const fromNum = normalizePhone(bareNumber(args[0] || ""));
        const toNum = normalizePhone(bareNumber(args[1] || ""));
        const daysArg = parseInt(args[2], 10);
        const days = Number.isFinite(daysArg) ? Math.max(1, Math.min(365, daysArg)) : null;
        if (!fromNum || fromNum.length < 7 || !toNum || toNum.length < 7) {
          await sock.sendMessage(from, {
            text:
              `🔀 *Transferir Premium* _(solo owner principal)_\n\n` +
              `Usa: *${usedPrefix}transferprem <origen> <destino> [días]*\n\n` +
              `Ej: *${usedPrefix}transferprem 50211111111 50222222222*\n` +
              `> Sin días, el destino hereda los días que le quedaban al origen (o permanente si el origen es permanente).\n` +
              `> El origen pierde el premium y el destino lo gana con la misma fecha (o los días indicados).`,
          }, { quoted: msg });
          break;
        }
        if (fromNum === toNum) {
          await sock.sendMessage(from, {
            text: `⚠️ Origen y destino son el mismo número (*${fromNum}*).`,
          }, { quoted: msg });
          break;
        }
        const { formatDaysLeft, DAY } = require("./lib/premium");
        const originInfo = typeof getSubBotPremiumInfo === "function" ? getSubBotPremiumInfo(fromNum) : { premium: false };
        if (!originInfo.premium) {
          await sock.sendMessage(from, {
            text: `⚠️ *${fromNum}* no tiene premium activo, no hay nada que mover.`,
          }, { quoted: msg });
          break;
        }
        const destInfo = typeof getSubBotPremiumInfo === "function" ? getSubBotPremiumInfo(toNum) : { premium: false };
        if (destInfo.premium) {
          await sock.sendMessage(from, {
            text:
              `⚠️ *${toNum}* ya es premium (quedan ${formatDaysLeft(destInfo.premiumExpiresAt)}).\n` +
              `> Quítaselo primero con *${usedPrefix}unsetpremium ${toNum}* o renuévalo con *${usedPrefix}renewprem ${toNum} [días]*.`,
          }, { quoted: msg });
          break;
        }
        let destMeta;
        let destLabel;
        if (days) {
          destMeta = { days };
          destLabel = `${days} día(s)`;
        } else if (!originInfo.premiumExpiresAt) {
          destMeta = { premiumExpiresAt: null };
          destLabel = "permanente";
        } else {
          const remaining = Math.max(1, Math.ceil((Number(originInfo.premiumExpiresAt) - Date.now()) / DAY));
          destMeta = { days: remaining };
          destLabel = `${remaining} día(s) (los que le quedaban al origen)`;
        }
        clearSubBotPremium(fromNum);
        markSubBotPremium(toNum, { invite: "TRANSFER", linkedBy: sender, ...destMeta });
        try {
          require("./lib/premiumHistory").record(
            "transferido", toNum, days || null,
            `desde ${fromNum} (${destLabel})`, bareNumber(sender)
          );
        } catch (_) {}
        await reactToMessage(sock, msg, "🔀");
        await sock.sendMessage(from, {
          text:
            `🔀 Premium transferido.\n\n` +
            `▸ Origen: *${fromNum}* (ya no es premium)\n` +
            `▸ Destino: *${toNum}* — premium por *${destLabel}*.`,
        }, { quoted: msg });
        break;
      }

      // v2.6.54 · Consulta rápida de premium (solo Jinn): ¿este número es
      // premium? ¿hasta cuándo? Acepta número, @mención o responder.
      case "esprem":
      case "checkprem":
      case "checkpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede consultar el premium de un sub-bot.",
          }, { quoted: msg });
          break;
        }
        const { num, unresolved } = await resolveTargetPhone(sock, from, msg, args);
        if (!num || num.length < 7) {
          if (unresolved) {
            await sock.sendMessage(from, {
              text:
                `⚠️ No pude identificar a quién quieres consultar: WhatsApp mandó ese mensaje citado o mencionado como @lid y no pude resolver su número.\n\n` +
                `Prueba mencionando con @ o escribiendo el número:\n` +
                `• *${usedPrefix}esprem @usuario*\n` +
                `• *${usedPrefix}esprem <número>*`,
            }, { quoted: msg });
            break;
          }
          await sock.sendMessage(from, {
            text:
              `🔥 *Consultar Premium* _(solo owner principal)_\n\n` +
              `Usa:\n` +
              `• *${usedPrefix}esprem <número>*\n` +
              `• *${usedPrefix}esprem @usuario*\n` +
              `• Responde a un mensaje: *${usedPrefix}esprem*`,
          }, { quoted: msg });
          break;
        }
        const info = typeof getSubBotPremiumInfo === "function" ? getSubBotPremiumInfo(num) : { premium: false };
        const { formatDaysLeft } = require("./lib/premium");
        const since = info.premiumSince ? new Date(info.premiumSince).toLocaleDateString() : "—";
        const exp = !info.premium
          ? "—"
          : info.premiumExpiresAt
            ? `${new Date(info.premiumExpiresAt).toLocaleDateString()} (quedan ${formatDaysLeft(info.premiumExpiresAt)})`
            : "Nunca (permanente ♾️)";
        await sock.sendMessage(from, {
          text:
            `🔥 *Consulta premium — ${num}*\n\n` +
            `▸ Premium: *${info.premium ? "Sí 🔥" : "No"}*\n` +
            `▸ Tipo: ${!info.premium ? "—" : info.premiumExpiresAt ? "Temporal" : "Permanente ♾️"}\n` +
            `▸ Desde: ${since}\n` +
            `▸ Expira: ${exp}\n` +
            (info.premium
              ? `\n> Renovar: *${usedPrefix}renewprem ${num} 30* · Quitar: *${usedPrefix}unsetpremium ${num}*`
              : `\n> Dar premium: *${usedPrefix}prem ${num} 30*`),
        }, { quoted: msg });
        break;
      }

      // v2.6.54 · Ver qué incluye el premium (cualquiera, sin ser premium).
      case "beneficios":
      case "beneficiosprem": {
        await sock.sendMessage(from, {
          text: premiumBenefitsText(usedPrefix || settings.prefix),
        }, { quoted: msg });
        break;
      }

      // v2.6.54 · Broadcast al PV de los dueños de los subs PREMIUM
      // (solo Jinn). El !broadcast de siempre manda a los chats del propio
      // socket; este manda al PV de cada dueño de sub premium.
      case "avisarprem":
      case "bcprem":
      case "difusionprem": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede avisar a los premium.",
          }, { quoted: msg });
          break;
        }
        if (!args.length) {
          await sock.sendMessage(from, {
            text:
              `📢 *Avisar a los premium* _(solo owner principal)_\n\n` +
              `Usa: *${usedPrefix}avisarprem <mensaje>*\n\n` +
              `Ej: *${usedPrefix}avisarprem Tu premium vence en 3 días, renueva con Jinn*\n` +
              `> El mensaje llega al PV de los dueños de los sub-bots *premium*.\n` +
              `> Para los normales usa *${usedPrefix}avisarsub <mensaje>*.`,
          }, { quoted: msg });
          break;
        }
        await sendSubBotBroadcast({ sock, from, msg, text: extractRawCommandText(body, usedPrefix), premiumOnly: true, usedPrefix });
        break;
      }

      // v2.6.54 · Broadcast al PV de los dueños de los subs NORMALES
      // (solo Jinn). Igual que !avisarprem, pero para los que no son premium.
      case "avisarsub":
      case "bcsub":
      case "difusionsub": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede avisar a los subs.",
          }, { quoted: msg });
          break;
        }
        if (!args.length) {
          await sock.sendMessage(from, {
            text:
              `📢 *Avisar a los subs normales* _(solo owner principal)_\n\n` +
              `Usa: *${usedPrefix}avisarsub <mensaje>*\n\n` +
              `Ej: *${usedPrefix}avisarsub Hay nuevos comandos premium, pregunta por ellos*\n` +
              `> El mensaje llega al PV de los dueños de los sub-bots *normales* (sin premium).\n` +
              `> Para los premium usa *${usedPrefix}avisarprem <mensaje>*.`,
          }, { quoted: msg });
          break;
        }
        await sendSubBotBroadcast({ sock, from, msg, text: extractRawCommandText(body, usedPrefix), premiumOnly: false, usedPrefix });
        break;
      }

      // v2.6.62 · Reversión de la migración opt-in de subs viejos.
      // Solo owner principal. Sin entrada en el menú (comando de rescate).
      case "desmigraoptin": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede revertir la migración opt-in.",
          }, { quoted: msg });
          break;
        }
        const opt = String(args[0] || "").toLowerCase();
        if (opt !== "confirmar") {
          await sock.sendMessage(from, {
            text:
              `🔕 *Revertir migración opt-in (v2.6.62)*\n\n` +
              `La migración apagó los sub-bots viejos en los grupos por defecto (cada dueño reactiva con *!bot on* por grupo).\n` +
              `Si confirmas, esos subs vuelven a responder en grupos como antes (legacy).\n\n` +
              `Para revertir escribe: *${usedPrefix}desmigraoptin confirmar*`,
          }, { quoted: msg });
          break;
        }
        const res = optinMigration.revertMigration({
          clearOptIn: (num) => {
            try { db.setSettings(`${num}@s.whatsapp.net`, "subGroupMode", null); } catch (_) {}
          },
          getRealNumber: (num) => subBots[num]?.realNumber || null,
          log,
        });
        await sock.sendMessage(from, {
          text: res.nothing
            ? "ℹ️ No hay ninguna migración opt-in activa que revertir."
            : `✅ Migración revertida: *${res.restored}* sub-bot(s) vuelven a responder en grupos como antes.`,
        }, { quoted: msg });
        break;
      }

      case "code":
      case "codigo":
      case "serbot":
      case "vincular": {
        // NOTA: el motor portado de ELYMAS-bot solo soporta vinculación por
        // código de emparejamiento (igual que su plugins/subbots/code.js);
        // no genera QR. El comando !qr se retiró junto con el sistema anterior.
        const isCodeMode = true;

        // Número de quien pide el comando: prioriza los JIDs alternos (@lid) que WhatsApp
        // a veces usa en vez del número real, igual que isAdmin().
        // Se pasa por normalizePhone() para corregir casos que WhatsApp exige para que
        // el código de vinculación sea válido (México necesita un "1" extra, Argentina
        // un "9" extra, ceros a la izquierda, etc.) — sin esto, el código se genera
        // "casi bien" pero falla al ingresarlo en el teléfono real.
        const requesterNumber = normalizePhone(bareNumber(msg?.key?.participantPn || msg?.key?.participantAlt || sender));

        // !code [número] — disponible para cualquier usuario, como fallback
        // cuando la autodetección del número (requesterNumber) falla o queda
        // mal formateada (casos de JIDs @lid, prefijos de país raros, etc.).
        // El owner conserva además la posibilidad de usarlo para vincular
        // números de otras personas (soporte/administración).
        let phoneArg = requesterNumber;
        const maybePhone = args[0] ? normalizePhone(args[0]) : "";
        if (maybePhone && maybePhone.length >= 7) phoneArg = maybePhone;

        if (!phoneArg || phoneArg.length < 7) {
          await sock.sendMessage(from, {
            text:
              `📱 *Vincular Sub-Bot*\n\n` +
              `Usa: *${settings.prefix}${command}* o *${settings.prefix}${command} <número>*`,
          }, { quoted: msg });
          break;
        }

        // ── Cooldown anti-spam: 80s por usuario entre solicitudes de vinculación ──
        if (!senderIsOwner) {
          const cooldownKey = `${sender}@link`;
          const lastLink = db.getSettings(cooldownKey)?.lastLink || 0;
          const elapsed = Date.now() - lastLink;
          if (elapsed < LINK_COOLDOWN_MS) {
            const remainingSec = Math.ceil((LINK_COOLDOWN_MS - elapsed) / 1000);
            await sock.sendMessage(from, {
              text: `⏳ Debes esperar *${remainingSec}s* para volver a intentar vincular un sub-bot.`,
            }, { quoted: msg });
            break;
          }
        }

        if (subBots[phoneArg]) {
          await sock.sendMessage(from, {
            text:
              `⚠️ Ya hay un sub-bot activo o en proceso para *${phoneArg}*.\n` +
              `Usa *${settings.prefix}unlink ${phoneArg}* para eliminarlo primero.`,
          }, { quoted: msg });
          break;
        }

        // ── Límite máximo de sub-bots: desborde a otro servidor si está lleno ──
        if (Object.keys(subBots).length >= MAX_SUBBOTS) {
          const overflowCfg = settings.subbotOverflow || {};
          const overflowBots = Array.isArray(overflowCfg.bots) ? overflowCfg.bots : [];
          const overflowOn = overflowCfg.enabled !== false && overflowBots.length > 0;

          if (overflowOn) {
            let text =
              `⚠️ *Este servidor está lleno*\n` +
              `Sub-bots: *${Object.keys(subBots).length}/${MAX_SUBBOTS}*\n\n` +
              `Tu sub-bot se puede alojar en *otro servidor*.\n` +
              `Escribe *!code* (o toca el enlace) al bot de abajo:\n\n`;

            for (const b of overflowBots) {
              const deepLink = `https://wa.me/${b.number}?text=${encodeURIComponent(`!code ${phoneArg}`)}`;
              text +=
                `🖥️ *${b.name}*\n` +
                `• Bot: wa.me/${b.number}\n` +
                `• Enlace directo: ${deepLink}\n\n`;
            }

            text +=
              `_Número detectado: *${phoneArg}*_\n` +
              `_En el otro bot usa el mismo !code; el sub quedará en ese servidor._`;

            await sock.sendMessage(from, { text }, { quoted: msg });
          } else {
            await sock.sendMessage(from, {
              text:
                `✐ No hay espacios en este servidor (*${MAX_SUBBOTS}* sub-bots).\n` +
                `> El owner puede configurar otro servidor con *OVERFLOW_BOTS* en el .env`,
            }, { quoted: msg });
          }
          break;
        }

        // ── Admisión por RAM: aunque queden "espacios", si la memoria ya está casi llena
        //    no se acepta otro sub-bot (así no se cae ni se reinicia el servidor). ──
        try {
          const mi = subbotsEngine.memInfo();
          const maxRatio = Number(process.env.SUBBOT_ADMIT_RAM_RATIO) || 0.80;
          if (mi.ratio > maxRatio) {
            await sock.sendMessage(from, {
              text:
                `⚠️ *Servidor al límite de memoria*\n` +
                `Ahora mismo no puedo aceptar más sub-bots (RAM ${Math.round(mi.rssMb)}/${Math.round(mi.limitMb)} MB).\n` +
                `Intenta de nuevo más tarde.`,
            }, { quoted: msg });
            break;
          }
        } catch (_) {}

        // BUG FIX: el "owner" del sub-bot (a quién se le manda el código y
        // quién queda reconocido después como dueño vía linkedOwner en
        // isSocketOwner()) debe ser SIEMPRE el JID personal de quien pidió
        // el !code (sender), nunca `from`. En un chat privado from === sender,
        // pero en un GRUPO `from` es el JID del grupo — usar `from` ahí hacía
        // que el código se publicara en el grupo (en vez de mandarse en
        // privado) y que el owner quedara guardado como el grupo, así que la
        // persona real nunca era reconocida como dueña de su propio sub-bot.
        const ownerJid = normalizeJid(msg?.key?.participantPn || msg?.key?.participantAlt || sender);

        await reactToMessage(sock, msg, isCodeMode ? "🔢" : "📷");
        try {
          markSubOptIn(phoneArg); // nuevo sub-bot: apagado en todos los grupos
          await startSubBot(phoneArg, sock, ownerJid, msg, isCodeMode, from);
          db.setSettings(`${sender}@link`, "lastLink", Date.now());
        } catch (error) {
          await sock.sendMessage(from, {
            text: `❌ No se pudo iniciar el sub-bot.\n> ${error?.message || "Error desconocido"}`,
          }, { quoted: msg });
        }
        break;
      }

      case "unlink":
      case "delbot":
      case "desvincular": {
        // Mismo modelo de permisos que !code: cualquiera puede desvincular, pero si no
        // es owner del bot, solo puede desvincular su propio número (auto-detectado).
        const requesterNumber = normalizePhone(bareNumber(msg?.key?.participantPn || msg?.key?.participantAlt || sender));
        const overrideArg = args[0] ? normalizePhone(args[0]) : "";
        const phoneArg = overrideArg || requesterNumber;

        if (!phoneArg) {
          await sock.sendMessage(from, {
            text: `Usa: *${settings.prefix}unlink <número>*\n> O solo *${settings.prefix}unlink* para desvincular tu propio sub-bot.`,
          }, { quoted: msg });
          break;
        }

        if (!senderIsOwner && overrideArg && overrideArg !== requesterNumber) {
          await sock.sendMessage(from, {
            text: `☆彡 Solo puedes desvincular *tu propio número* (${requesterNumber}).`,
          }, { quoted: msg });
          break;
        }

        const removed = stopSubBot(phoneArg);
        await sock.sendMessage(from, {
          text: removed ? `✅ Sub-bot *${phoneArg}* desvinculado.` : `⚠️ No había ningún sub-bot activo para *${phoneArg}*.`,
        }, { quoted: msg });
        break;
      }

      // ── Comandos portados de ELYMAS-bot (plugins/subbots/) ──

      case "delsubbot":
      case "deletebot":
      case "deletesubbot":
      case "delsessions": {
        // Igual que delsubbot.js de ELYMAS: exclusivo del owner GLOBAL, borra
        // la sesión (y el registro) exista o no un socket activo — útil para
        // limpiar sub-bots "fantasma" que quedaron corruptos/desconectados.
        if (!senderIsOwner) {
          await sock.sendMessage(from, { text: "🚫 Este comando es exclusivo para el Owner Global del bot principal." }, { quoted: msg });
          break;
        }
        let targetNumber = getQuotedParticipant(msg) || getMentionedJid(msg) || args[0] || "";
        targetNumber = normalizePhone(bareNumber(targetNumber) || targetNumber);
        if (!targetNumber || targetNumber.length < 7) {
          await sock.sendMessage(from, {
            text:
              `❌ Debes especificar el número del sub-bot a eliminar.\n\n` +
              `Ejemplo:\n• *${settings.prefix}delsubbot 521XXXXXXXXXX*\n` +
              `• Responder al mensaje del sub-bot con *${settings.prefix}delsubbot*\n` +
              `• Mencionar al sub-bot con *${settings.prefix}delsubbot @subbot*`,
          }, { quoted: msg });
          break;
        }
        const existed = Boolean(subBots[targetNumber]) || Boolean(subbotsEngine.getSubBot(targetNumber));
        stopSubBot(targetNumber);
        await sock.sendMessage(from, {
          text:
            `🗑️ *ELIMINANDO SUBBOT (${targetNumber})*\n\n` +
            (existed
              ? `✅ Sesión y configuración eliminadas correctamente.\n\n✨ El usuario ya puede volver a generar un nuevo *${settings.prefix}code*.`
              : `⚠️ No se encontró ningún sub-bot registrado con ese número (ya estaba limpio).`),
        }, { quoted: msg });
        break;
      }

      case "stopbot":
      case "pararbot": {
        // Igual que stopbot.js de ELYMAS: cierra la conexión SIN borrar la
        // sesión (a diferencia de !unlink/!delsubbot); se puede reanudar con
        // !restartbot. Solo owners, para evitar que cualquiera apague sub-bots ajenos.
        if (!senderIsOwner) {
          await sock.sendMessage(from, { text: "🚫 Este comando es solo para owners." }, { quoted: msg });
          break;
        }
        const targetNumber = normalizePhone(args[0] || "");
        if (!targetNumber) {
          await sock.sendMessage(from, { text: `❌ Debes indicar el número del sub-bot.\n\n📌 Ejemplo:\n${settings.prefix}stopbot 521XXXXXXXXXX` }, { quoted: msg });
          break;
        }
        if (!subBots[targetNumber] && !subbotsEngine.getSubBot(targetNumber)) {
          await sock.sendMessage(from, { text: `❌ No encontré un subbot con ese número.\n\n📱 Número buscado: ${targetNumber}` }, { quoted: msg });
          break;
        }
        await subbotsEngine.stopSubBot(targetNumber);
        if (subBots[targetNumber]) subBots[targetNumber].connected = false;
        await sock.sendMessage(from, {
          text: `🛑 *SUBBOT DETENIDO*\n\n📱 Número: ${targetNumber}\n✅ La conexión fue cerrada (la sesión se conserva; usa *${settings.prefix}restartbot ${targetNumber}* para reanudarlo).`,
        }, { quoted: msg });
        break;
      }

      case "restartbot":
      case "reiniciarbot":
      case "restartsubbot": {
        // Igual que restartbot.js de ELYMAS: reinicia la conexión de un
        // sub-bot puntual (distinto de !restart, que reinicia todo el proceso).
        if (!senderIsOwner) {
          await sock.sendMessage(from, { text: "🚫 Este comando es solo para owners." }, { quoted: msg });
          break;
        }
        const targetNumber = normalizePhone(args[0] || "");
        if (!targetNumber) {
          await sock.sendMessage(from, { text: `❌ Debes indicar el número del sub-bot.\n\n📌 Ejemplo:\n${settings.prefix}restartbot 521XXXXXXXXXX` }, { quoted: msg });
          break;
        }
        if (!subBots[targetNumber] && !subbotsEngine.getSubBot(targetNumber)) {
          await sock.sendMessage(from, { text: `❌ No encontré un subbot con ese número.\n\n📱 Número buscado: ${targetNumber}` }, { quoted: msg });
          break;
        }
        await sock.sendMessage(from, { text: `🔄 *REINICIANDO SUBBOT*\n\n📱 Número: ${targetNumber}\n⏳ Espera un momento...` }, { quoted: msg });
        try {
          const wasCode = subBots[targetNumber]?.isCode !== false;
          const entry = subBots[targetNumber] || {};
          const restarted = await subbotsEngine.restartSubBot(targetNumber, {
            isCode: false,
            ownerSock: entry.ownerSock || sock,
            ownerChatId: entry.ownerChatId || from,
            ownerMsg: entry.ownerMsg || msg,
            subbotOwner: entry.ownerChatId || targetNumber,
          });
          if (!restarted) {
            await sock.sendMessage(from, { text: "❌ No se pudo reiniciar el subbot." }, { quoted: msg });
            break;
          }
          await sock.sendMessage(from, { text: `✅ *SUBBOT REINICIADO*\n\n📱 Número: ${targetNumber}\n🔄 La conexión está siendo iniciada nuevamente.` }, { quoted: msg });
        } catch (error) {
          await sock.sendMessage(from, { text: `❌ Ocurrió un error al reiniciar el subbot.\n> ${error?.message || "Error desconocido"}` }, { quoted: msg });
        }
        break;
      }

      case "importsub": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }

        const phoneArg = normalizePhone(args[0] || "");
        if (!phoneArg) {
          await sock.sendMessage(from, {
            text:
              `📦 *Importar Sub-Bot ya vinculado*\n\n` +
              `Usa: *${settings.prefix}importsub <número>* respondiendo (citando) al archivo *.zip* de la sesión.\n\n` +
              `> El .zip debe contener directamente creds.json y los demás archivos de la carpeta de sesión (sin subcarpeta extra).`,
          }, { quoted: msg });
          break;
        }

        const target = getCtxInfo(msg)?.quotedMessage
          ? { message: getCtxInfo(msg).quotedMessage, key: msg.key }
          : null;
        const docMsg = target?.message?.documentMessage;

        if (!docMsg) {
          await sock.sendMessage(from, {
            text: `⚠️ Responde (cita) al archivo *.zip* de la sesión junto con *${settings.prefix}importsub ${phoneArg}*.`,
          }, { quoted: msg });
          break;
        }

        if (subBots[phoneArg]) {
          await sock.sendMessage(from, {
            text: `⚠️ Ya hay un sub-bot activo para *${phoneArg}*. Usa *${settings.prefix}unlink ${phoneArg}* primero.`,
          }, { quoted: msg });
          break;
        }

        await reactToMessage(sock, msg, "📦");
        try {
          const buffer = await downloadMediaMessage(target, "buffer", {}, {});
          const authFolder = subBotAuthFolder(phoneArg);
          fs.mkdirSync(authFolder, { recursive: true });

          const zip = new AdmZip(buffer);
          zip.extractAllTo(authFolder, true);

          const credsPath = path.join(authFolder, "creds.json");
          if (!fs.existsSync(credsPath)) {
            fs.rmSync(authFolder, { recursive: true, force: true });
            await sock.sendMessage(from, {
              text: `❌ El .zip no contiene un *creds.json* válido en la raíz. Revisa que no tenga una subcarpeta extra.`,
            }, { quoted: msg });
            break;
          }

          markSubOptIn(phoneArg); // nuevo sub-bot: apagado en todos los grupos
          await startSubBot(phoneArg, sock, from, msg, false);
          await sock.sendMessage(from, {
            text: `📦 Sesión importada para *${phoneArg}*. Conectando...`,
          }, { quoted: msg });
        } catch (error) {
          await sock.sendMessage(from, {
            text: `❌ No se pudo importar la sesión.\n> ${error?.message || "Error desconocido"}`,
          }, { quoted: msg });
        }
        break;
      }

      case "sublist":
      case "sublista":
      case "listbots":
      case "subbots": {
        if (!senderIsOwner) {
          await sock.sendMessage(from, { text: "☆ Solo el *owner* puede ver la flota de sub-bots." }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "❄");

        const nums = Object.keys(subBots);
        const totalSubs = require("./lib/subbotCount").countSubBots(subBots).total;
        const mem = process.memoryUsage();
        const rssMb = mem.rss / 1024 / 1024;
        const heapMb = mem.heapUsed / 1024 / 1024;
        const heapTotalMb = mem.heapTotal / 1024 / 1024;
        const memLimit = require("./lib/memGuard").getMemLimitMb();
        const ramPct = memLimit > 0 ? Math.min(100, (rssMb / memLimit) * 100) : 0;
        const uptimeSec = Math.floor(process.uptime());
        const upH = Math.floor(uptimeSec / 3600);
        const upM = Math.floor((uptimeSec % 3600) / 60);

        let st = null;
        try { st = subbotsEngine.getSubBotStats(); } catch (_) {}

        const perSub =
          st && st.perSubMb != null
            ? st.perSubMb
            : totalSubs > 0
              ? rssMb / (totalSubs + 1)
              : null;
        const baseRss = st && st.baseRssMb != null ? st.baseRssMb : null;
        const capacity = st && st.capacity != null ? st.capacity : null;
        const shedForRam = st && st.shedForRam ? st.shedForRam : 0;

        // Última actividad conocida de un sub-bot (último mensaje que procesó).
        const subLastActivity = (n) => {
          const e = subBots[n] || {};
          try {
            const t = subbotsEngine.SUBBOT_LAST_ACTIVITY?.get(String(n));
            if (t) return t;
          } catch (_) {}
          return e.sock?.__lastActivity || 0;
        };
        // "3h 20m" / "12m" / "45s"
        const fmtDur = (ms) => {
          const s = Math.max(0, Math.floor(ms / 1000));
          if (s < 60) return `${s}s`;
          const m = Math.floor(s / 60);
          if (m < 60) return `${m}m`;
          const h = Math.floor(m / 60);
          if (h < 24) return `${h}h ${m % 60}m`;
          return `${Math.floor(h / 24)}d ${h % 24}h`;
        };

        // Orden: online primero, premium después, el más recientemente activo
        // antes y por número como último criterio.
        const sorted = [...nums].sort((a, b) => {
          const ea = subBots[a] || {};
          const eb = subBots[b] || {};
          const oa = ea.connected || ea.sock?.user ? 1 : 0;
          const ob = eb.connected || eb.sock?.user ? 1 : 0;
          if (ob !== oa) return ob - oa;
          const pa = ea.premium || isSubBotPremium(a) ? 1 : 0;
          const pb = eb.premium || isSubBotPremium(b) ? 1 : 0;
          if (pb !== pa) return pb - pa;
          const aa = subLastActivity(a);
          const ab = subLastActivity(b);
          if (ab !== aa) return ab - aa;
          return String(a).localeCompare(String(b));
        });

        let onlineCount = 0;
        let premCount = 0;
        let activeLastHour = 0;
        const rows = [];
        const mentionJids = [];

        for (const n of sorted) {
          const entry = subBots[n] || {};
          let real = bareNumber(entry.realNumber || entry.sock?.user?.id || n);
          if (!real || real.length < 7) real = String(n);

          const connected = Boolean(entry.connected || entry.sock?.user);
          if (connected) onlineCount++;

          let premInfo = { premium: false, premiumExpiresAt: null };
          try {
            if (typeof getSubBotPremiumInfo === "function") {
              premInfo = getSubBotPremiumInfo(n) || premInfo;
            } else {
              premInfo.premium = Boolean(entry.premium || isSubBotPremium(n));
              premInfo.premiumExpiresAt = entry.premiumExpiresAt || null;
            }
          } catch (_) {
            premInfo.premium = Boolean(entry.premium || isSubBotPremium(n));
            premInfo.premiumExpiresAt = entry.premiumExpiresAt || null;
          }
          if (premInfo.premium) premCount++;

          const name = entry.sock
            ? (getBotShortName(entry.sock) || getBotDisplayName(entry.sock) || "Sub")
            : "Sub";
          const mode = entry.isCode === false ? "QR" : "código";
          const status = connected ? "🟢 Online" : "🟡 Vinculando";
          const upMs = entry.connectedAt ? Date.now() - entry.connectedAt : 0;
          const idleMs = (subLastActivity(n) ? Date.now() - subLastActivity(n) : 0);
          if (connected && idleMs && idleMs <= 3600_000) activeLastHour++;
          if (connected && real && real.length >= 7) {
            try { mentionJids.push(`${real}@s.whatsapp.net`); } catch (_) {}
          }

          let premLine = "";
          if (premInfo.premium) {
            const exp = Number(premInfo.premiumExpiresAt) || 0;
            if (exp > Date.now()) {
              const left = Math.max(0, Math.floor((exp - Date.now()) / 1000));
              const d = Math.floor(left / 86400);
              const h = Math.floor((left % 86400) / 3600);
              premLine = `┊    🔥 Premium · vence en *${d ? d + "d " : ""}${h}h*\n`;
            } else {
              premLine = `┊    🔥 Premium · *permanente*\n`;
            }
          }

          // Una línea por sub-bot: así caben los 50+ en un solo mensaje.
          const premTag = premLine
            ? (premLine.includes("permanente") ? " 🔥∞" : " 🔥" + (premLine.match(/\*([^*]+)\*/) || [, ""])[1].replace(/\s+/g, ""))
            : "";
          rows.push(
            `┊ ${rows.length + 1}. ${connected ? "🟢" : "🟡"}${premTag} *${name}* · @${real}` +
              (String(n) !== String(real) ? ` · \`${n}\`` : "") +
              `\n┊      ⏱ ${upMs ? fmtDur(upMs) : "—"}` +
              (idleMs ? ` · 💤 ${fmtDur(idleMs)}` : "") +
              (mode === "QR" ? " · QR" : "")
          );
        }

        onlineCount = require("./lib/subbotCount").countSubBots(subBots).online;
        const botName = (settings.bot?.name || "Esdeath").toUpperCase();
        let report =
          `╔═══════ ❄ ═══════╗\n` +
          `   ❄️ *${botName}* · SUBLIST\n` +
          `╚═══════ ❄ ═══════╝\n\n`;

        report += `┊ 👑 Principal › *Online*\n`;
        report += `┊ 📡 Cupo › *${totalSubs}/${MAX_SUBBOTS}*\n`;
        report += `┊ 🟢 Online › *${onlineCount}* · 🟡 otros › *${Math.max(0, totalSubs - onlineCount)}*\n`;
        report += `┊ ⚡ Activos (1h) › *${activeLastHour}*\n`;
        report += `┊ 🔥 Premium › *${premCount}*\n`;
        // v2.6.221 · En modo 3 procesos la RAM es la SUMA de todos (antes
        // esta línea mostraba solo el principal y parecía que sobraba RAM).
        const _fleetMem = (() => { try { const fm = require("./lib/fleetMaster"); return fm.isActive() ? fm.memReport() : null; } catch (_) { return null; } })();
        if (_fleetMem) {
          report += `┊ 💾 RAM total › *${_fleetMem.totalMb}* / *${_fleetMem.limitMb}* MB (*${_fleetMem.pct.toFixed(0)}%*)\n`;
          for (const p of _fleetMem.procs) {
            report += `┊    · ${p.name === "principal" ? "principal" : `worker ${p.name.slice(1)}`} › *${p.rssMb != null ? p.rssMb : "—"}* MB` + (p.name === "principal" ? "" : ` · ${p.subs} subs`) + (p.alive ? "" : " (caído)") + `\n`;
          }
        } else {
          report += `┊ 💾 RAM › *${rssMb.toFixed(1)}* / *${memLimit}* MB (*${ramPct.toFixed(0)}%*)\n`;
        }
        report += `┊ 🧠 Heap${_fleetMem ? " principal" : ""} › *${heapMb.toFixed(0)}* / *${heapTotalMb.toFixed(0)}* MB\n`;
        if (perSub != null) {
          report += `┊ 📏 Costo real/sub › *~${Number(perSub).toFixed(1)}* MB`;
          if (baseRss != null) report += ` (base *${Number(baseRss).toFixed(0)}*)`;
          report += `\n`;
        }
        if (capacity != null) {
          report += `┊ 🎯 Capacidad estable › *~${capacity}* subs\n`;
        }
        // v2.6.221 · Hasta dónde deja vincular !code (mismo cálculo que su freno de RAM).
        if (perSub != null && baseRss != null && Number(perSub) >= 0.5) {
          const _ratio = Number(process.env.SUBBOT_ADMIT_RAM_RATIO) || 0.80;
          const _lim = _fleetMem ? _fleetMem.limitMb : memLimit;
          const _admit = Math.max(0, Math.floor((_lim * _ratio - Number(baseRss)) / Number(perSub)));
          report += `┊ 🚪 !code admite hasta › *~${_admit}* subs (${Math.round(_ratio * 100)}% RAM)\n`;
        }
        if (shedForRam) {
          report += `┊ 💤 Pausados por RAM › *${shedForRam}* _(se reactivan solos)_\n`;
        }
        report += `┊ ⏱️ Uptime › *${upH}h ${upM}m*\n`;
        const _now = new Date();
        const _dd = String(_now.getDate()).padStart(2, "0");
        const _mm = String(_now.getMonth() + 1).padStart(2, "0");
        const _hh = String(_now.getHours()).padStart(2, "0");
        const _mi = String(_now.getMinutes()).padStart(2, "0");
        const updatedAt = `${_dd}/${_mm} ${_hh}:${_mi}`;
        report += `┊ 🕒 Actualizado › *${updatedAt}*\n`;

        const ovBots = (settings.subbotOverflow?.bots || []).filter((b) => b.number);
        if (settings.subbotOverflow?.enabled !== false && ovBots.length) {
          report += `┊ 🔀 Desborde › *activo* → ${ovBots.map((b) => b.name || b.number).join(", ")}\n`;
        } else if (totalSubs >= MAX_SUBBOTS) {
          report += `┊ ⚠️ Cupo lleno · sin OVERFLOW_BOTS\n`;
        }

        report += `\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n`;
        if (rows.length) {
          report += `┊ 📋 *Lista de sub-bots* (${rows.length})\n┊\n`;
          report += rows.join("\n");
          report += `\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n`;
          report += `┊ ❄️ _El Imperio no tolera sockets fantasma._\n`;
          report += `┊ _Tip: !stopbot <num> · !restartbot <num>_\n`;
        } else {
          report += `┊ _No hay sub-bots activos._\n`;
          report += `┊ ❄️ _El Imperio espera refuerzos._\n`;
          report += `┊ _Crea uno con !code o !qr_\n`;
        }

        // v2.6.57 · Sin foto: todo el reporte en UN solo mensaje de texto.
        // WhatsApp admite 65.536 caracteres; con 53 subs el reporte ronda
        // 7k y con el tope de 180 subs ~25k, así que cabe en uno. El corte
        // a 60k es solo seguridad, no debería pasar nunca.
        const _parts = report.length > 60000 ? splitByLines(report, 60000) : [report];
        for (let i = 0; i < _parts.length; i++) {
          await sock.sendMessage(from, { text: _parts[i], mentions: mentionJids }, i === 0 ? { quoted: msg } : {});
        }
        break;
      }

      case "setprimary":
      case "setbot": {
        // Cuando el bot principal y uno o más sub-bots están juntos en el mismo
        // grupo, sin esto todos responderían al mismo comando. Este comando
        // (por grupo) elige cuál de esos números debe ser el único que procese
        // comandos aquí — ver el gate correspondiente en handleMessages().
        //
        // NOTA: a diferencia de una versión anterior, este comando YA NO exige
        // que el número resuelto coincida con una lista interna de "bots
        // conocidos" (getAllBotNumbers()). Esa validación fallaba una y otra
        // vez porque WhatsApp no siempre expone el número real (PN) de un
        // @lid de forma consistente entre mención, cita y group metadata.
        // Ahora, igual que en Ellen-Joe-Bot: se resuelve el @lid contra
        // `participants` si aplica, y se confía directamente en el resultado
        // (mención, mensaje citado, o número escrito a mano).
        if (!isGroup) { await sock.sendMessage(from, { text: "⚠️ Este comando solo puede usarse en grupos." }, { quoted: msg }); break; }

        // FIX (Ellen): sin primario, TODOS los bots del grupo ejecutaban este
        // comando a la vez: respuestas duplicadas y cada uno guardaba el
        // primario en un formato distinto (número o @lid) → ganaba el último
        // en escribir y a veces quedaba un valor que nadie reconocía.
        // Ahora solo el primer socket que reclama el mensaje lo procesa.
        if (!claimPrimaryCmd(from, msg.key?.id)) break;

        const senderIsAdmin = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo los admins del grupo pueden usar este comando." }, { quoted: msg });
          break;
        }

        // Sin args / sin mención → este mismo bot (el que recibe el comando).
        let who = getMentionedJid(msg) || getQuotedParticipant(msg);
        if (!who && args[0]) {
          const digits = String(args[0]).replace(/[^0-9]/g, "");
          if (digits) who = `${digits}@s.whatsapp.net`;
        }
        if (!who) {
          who = sock.user?.id || (typeof getBotId === "function" ? getBotId(sock) : null);
        }
        if (!who) {
          await sock.sendMessage(from, {
            text: `⚠️ Debes mencionar, responder, o escribir el número del bot.\nTambién: *${settings.prefix}setprimary* solo (este bot).\nEj: *${settings.prefix}setprimary @521234567890*`,
          }, { quoted: msg });
          break;
        }

        let botJid = who;
        const extraIds = [bareNumber(who)].filter(Boolean);
        const metadata = await getGroupMetadataCached(sock, from).catch(() => null);
        const pInfo = metadata?.participants?.find((p) =>
          [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).some((x) => bareNumber(x) === bareNumber(who))
        );
        if (pInfo) extraIds.push(...[pInfo.id, pInfo.jid, pInfo.lid, pInfo.phoneNumber].filter(Boolean));
        if (typeof isLid === "function" && isLid(who)) {
          const lidDigits = bareNumber(who);
          let real = getBotIdentityMap().get(lidDigits) || null;
          if (!real) {
            const pn = [pInfo?.phoneNumber, pInfo?.jid, pInfo?.id].find((x) => x && !(typeof isLid === "function" && isLid(x)));
            if (pn) real = bareNumber(pn);
          }
          if (!real) {
            try {
              const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(who);
              if (pn) real = bareNumber(pn);
            } catch (_) {}
          }
          if (real) botJid = `${real}@s.whatsapp.net`;
        }

        let targetNumber = bareNumber(botJid);
        // Completar con TODAS las identidades del bot de la flota (número + lid)
        const records = enrichRecordsWithGroupMeta(getBotIdentityRecords(), from);
        const hit = records.find(
          (r) => r.ids.has(targetNumber) || extraIds.some((x) => r.ids.has(bareNumber(x)))
        );
        if (hit) {
          targetNumber = hit.real || targetNumber;
          for (const id of hit.ids) extraIds.push(id);
          if (hit.sock?.user?.id) botJid = hit.sock.user.id;
        }

        const currentIds = getGroupPrimaryIds(from);
        if (currentIds.has(targetNumber) || extraIds.some((x) => currentIds.has(bareNumber(x)))) {
          await sock.sendMessage(from, {
            text: `✨ @${targetNumber} ya es el bot primario de este grupo.`,
            mentions: [botJid],
          }, { quoted: msg });
          break;
        }

        const isKnownBot = Boolean(hit);
        // Normalizamos a bareNumber (solo dígitos) para asegurar consistencia
        // al comparar con getGroupPrimaryIds() y al guardar en la base de datos.
        // Esto evita que !setprimary "se pierda" tras una reconexión cuando
        // sock.user.id venga como @lid en vez del número real.
        const finalNumber = targetNumber;
        setGroupPrimaryBot(from, finalNumber, extraIds);
        if (!isKnownBot) {
          await sock.sendMessage(from, {
            text: `⚠️ Ojo: @${finalNumber} no aparece como bot conectado ahora mismo. Si no es de esta flota, el filtro no silenciará a nadie.`,
            mentions: [botJid],
          }, { quoted: msg });
        }
        await sock.sendMessage(from, {
          text:
            `⭐ Bot primario de este grupo: @${finalNumber}\n` +
            `> Solo ese bot responde aquí.\n` +
            `> *${settings.prefix}resetprimary* — vuelven a responder todos.`,
          mentions: [botJid],
        }, { quoted: msg });
        break;
      }

      case "resetprimary":
      case "resetbot":
      case "resetprimario": {
        if (!isGroup) { await sock.sendMessage(from, { text: "⚠️ Este comando solo puede usarse en grupos." }, { quoted: msg }); break; }
        if (!claimPrimaryCmd(from, msg.key?.id)) break;

        const senderIsAdmin2 = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdmin2 && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo los admins del grupo pueden usar este comando." }, { quoted: msg });
          break;
        }

        if (!getGroupPrimaryBot(from)) {
          await sock.sendMessage(from, { text: "《✧》No hay ningún bot primario establecido en este grupo." }, { quoted: msg });
          break;
        }

        setGroupPrimaryBot(from, null);
        await sock.sendMessage(from, {
          text: "✐ ¡Listo! Se restableció la configuración.\n> A partir de ahora, todos los bots volverán a responder en este grupo.",
        }, { quoted: msg });
        break;
      }

      case "estado":
        await reactToMessage(sock, msg, "📊");
        await sock.sendMessage(from, {
          text:
            `*Estado del bot*\n\n` +
            `Nombre: ${toSansBold(getBotDisplayName(sock))}\n` +
            `Tipo de socket: ${isSubBotSock(sock) ? "Sub-Bot" : "Principal"}\n` +
            `Tu rol: ${senderIsOwner ? "Owner" : "Usuario"}\n` +
            `Prefijo: ${usedPrefix || getBotPrefixes(sock)[0] || settings.prefix}\n` +
            `Grupos: ${settings.groups ? "activo" : "inactivo"}\n` +
            `Owner mode: ${settings.owner?.allowOnlyOwnersCommands ? "activo" : "inactivo"}`,
        });
        break;

      case "gstatus":
      case "estadowa": {
        // Solo Jinn (owner principal): publicar un estado es publicar como Esdeath.
        if (!(await requirePrimaryOwner(sock, sender, settings, msg, from))) break;
        try {
          const userText = extractRawCommandText(body, usedPrefix);
          const quotedText = getQuotedText(msg);
          const captionOrText = userText || quotedText || "";

          // Si el grupo desde donde se ejecuta el comando existe, notificamos
          // el estado a sus participantes (statusJidList) además de publicarlo.
          let statusJidList;
          if (isGroup) {
            // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
            const metadata = await groupMetaShared(sock, from).catch(() => null);
            const ownJid = sock.user?.id;
            statusJidList = (metadata?.participants || []).map((p) => p.id).filter((jid) => jid !== ownJid);
          }

          await reactToMessage(sock, msg, "🕒");

          let content;
          let statusTextStyle = null;
          if (isImage) {
            const buffer = await downloadMediaMessage(msg, "buffer", {}, {});
            content = { image: buffer, caption: captionOrText };
          } else if (quotedImage) {
            const buffer = await downloadMediaMessage({ key: msg.key, message: { imageMessage: quotedImageMessage } }, "buffer", {}, {});
            content = { image: buffer, caption: captionOrText };
          } else if (isVideo) {
            const buffer = await downloadMediaMessage(msg, "buffer", {}, {});
            content = { video: buffer, caption: captionOrText, mimetype: "video/mp4" };
          } else if (quotedVideo) {
            const buffer = await downloadVideoNode(sock, msg, quotedVideoMessage, quotedVideoIsPtv);
            content = { video: buffer, caption: captionOrText, mimetype: "video/mp4" };
          } else if (captionOrText) {
            // v2.6.73 · backgroundColor/font van en las OPCIONES de
            // sendMessage, no en el contenido: en el contenido Baileys
            // (fork y oficial) los descarta en silencio y el estado de
            // texto salía sin color ni fuente.
            content = { text: captionOrText };
            statusTextStyle = { backgroundColor: "#25D366", font: 1 };
          } else {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, {
              text:
                `📵 *Publicar estado*\n\n` +
                `Responde a una foto, video o texto con *${usedPrefix}gstatus*, o adjúntalo junto al comando.\n` +
                `También puedes escribir texto directo: *${usedPrefix}gstatus <texto>*`,
            }, { quoted: msg });
            break;
          }

          await sock.sendMessage(STATUS_JID, content, {
            ...(statusJidList ? { statusJidList } : {}),
            ...(statusTextStyle || {}),
          });
          await reactToMessage(sock, msg, "✅");
          await sock.sendMessage(from, {
            text: `✅ Estado publicado${statusJidList ? ` y notificado a ${statusJidList.length} participante(s) de este grupo` : ""}.`,
          }, { quoted: msg });
        } catch (error) {
          logError("Error en gstatus:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: "❌ No pude publicar el estado." }, { quoted: msg });
        }
        break;
      }

      case "setchannel":
      case "setcanal":
      case "canal": {
        // `!canal` sin argumentos: muestra el canal oficial a cualquier usuario.
        // Configurar (!setchannel / !canal <id|enlace|del|info>) sigue siendo solo del dueño.
        if (command === "canal" && args.length === 0) {
          const _chLink = db.getSettings(getBotId(sock))?.channel_link || ESDEATH_CHANNEL_LINK;
          await sock.sendMessage(from, {
            text:
              `❄️ *Canal oficial de ${getBotDisplayName(sock) || "Esdeath"}*\n\n` +
              `Novedades, avisos y actualizaciones del bot:\n${_chLink}`,
          }, { quoted: msg });
          break;
        }
        // Solo dueño del socket + sub-bot premium (o owner principal del bot).
        if (!(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, {
            text: "┊ 🔒 Solo el *dueño de este sub-bot* puede configurar el canal.",
          }, { quoted: msg });
          break;
        }
        // Premium: sub-bot marcado premium, o owner principal del bot.
        // NO usar "!isSubBotSock" (eso daba premium a cualquiera en el bot principal).
        const isPrem =
          (typeof isSubBotPremium === "function" && isSubBotPremium(sock)) ||
          (typeof isPrimaryOwner === "function" && isPrimaryOwner(sender, settings, msg)) ||
          senderIsOwner;
        if (!isPrem) {
          await sock.sendMessage(from, {
            text:
              `┊ 🔒 *Solo Premium*\n` +
              `┊ Configurar un canal propio requiere *sub-bot premium*.`,
          }, { quoted: msg });
          break;
        }
        const botId = getBotId(sock);
        const arg = args.join(" ").trim();
        if (!arg || arg === "info" || arg === "ver") {
          const cur = db.getSettings(botId)?.channelId || null;
          await sock.sendMessage(from, {
            text:
              `▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜\n` +
              `┊ ❄️ ⌈ *CANAL DEL SUB-BOT* ⌋ ⚔\n` +
              `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
              (cur
                ? `┊ Canal actual:\n┊ \`${cur}\`\n`
                : `┊ Aún no hay canal configurado.\n`) +
              `┊\n` +
              `┊ *Uso:*\n` +
              `┊ \`${usedPrefix}setchannel <id o enlace>\`\n` +
              `┊ \`${usedPrefix}setchannel del\` → borrar\n` +
              `┊\n` +
              `┊ El bot debe ser *admin* del canal.\n` +
              `┊ ID típico: \`xxxxxxxxxx@newsletter\`\n` +
              `▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟`,
          }, { quoted: msg });
          break;
        }
        if (/^(del|delete|borrar|remove|off)$/i.test(arg)) {
          db.setSettings(botId, "channelId", null);
          await sock.sendMessage(from, { text: "┊ ✅ Canal eliminado de este sub-bot." }, { quoted: msg });
          break;
        }
        // Acepta: JID @newsletter, o enlace https://whatsapp.com/channel/CODE
        let channelId = arg;
        const inviteMatch = arg.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
        if (inviteMatch) {
          try {
            const info = await sock.newsletterMetadata("invite", inviteMatch[1]);
            if (info?.id) channelId = info.id;
            else throw new Error("No se pudo resolver el enlace del canal");
          } catch (e) {
            await sock.sendMessage(from, {
              text: `┊ ❌ No pude resolver ese enlace.\n┊ ${e.message}\n┊ Prueba con el ID \`...@newsletter\`.`,
            }, { quoted: msg });
            break;
          }
        }
        if (!/@newsletter$/i.test(channelId) && !/^\d+$/.test(channelId)) {
          // si solo viene el código de invite sin URL
          if (/^[A-Za-z0-9_-]{10,}$/.test(channelId) && !channelId.includes("@")) {
            try {
              const info = await sock.newsletterMetadata("invite", channelId);
              if (info?.id) channelId = info.id;
            } catch {
              /* keep as-is */
            }
          }
        }
        if (!String(channelId).includes("@")) {
          channelId = `${channelId}@newsletter`;
        }
        db.setSettings(botId, "channelId", channelId);
        db.setSettings(botId, "newsletter_id", channelId);
        await reactToMessage(sock, msg, "✅");
        await sock.sendMessage(from, {
          text:
            `┊ ✅ Canal guardado para *este sub-bot*:\n` +
            `┊ \`${channelId}\`\n` +
            `┊ Usa \`${usedPrefix}enviarwaifus\` / \`${usedPrefix}enviarvideos\``,
        }, { quoted: msg });
        break;
      }

      case "mychannel":
      case "micanal": {
        if (!(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "┊ Solo el dueño del sub-bot." }, { quoted: msg });
          break;
        }
        const cur = db.getSettings(getBotId(sock))?.channelId || null;
        await sock.sendMessage(from, {
          text: cur
            ? `┊ ❄️ Canal de este bot:\n┊ \`${cur}\``
            : `┊ No hay canal. Usa \`${usedPrefix}setchannel <id o enlace>\``,
        }, { quoted: msg });
        break;
      }

      case "enviarwaifus": {
        // Solo dueño del sub-bot (o owner principal). Requiere premium en sub-bots.
        if (!(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, {
            text: "┊ 🔒 Solo el *dueño de este sub-bot* puede usar este comando.",
          }, { quoted: msg });
          break;
        }
        if (isSubBotSock(sock) && !isSubBotPremium(sock) && !senderIsOwner) {
          await sock.sendMessage(from, {
            text: "┊ 🔒 *enviarwaifus* requiere *sub-bot premium*.",
          }, { quoted: msg });
          break;
        }
        const _cfgCh = db.getSettings(getBotId(sock)) || {};
        const botChannel =
          _cfgCh.channelId ||
          _cfgCh.newsletter_id ||
          (isSubBotSock(sock) ? null : process.env.WAIFU_CHANNEL_ID || null);
        if (!botChannel && isSubBotSock(sock)) {
          await sock.sendMessage(from, {
            text:
              `┊ ⚠️ Primero configura tu canal:\n` +
              `┊ \`${usedPrefix}setchannel <id o enlace>\``,
          }, { quoted: msg });
          break;
        }
        const rawQty = args[0];
        let cantidadWaifus = parseInt(rawQty, 10);
        if (rawQty != null && rawQty !== "" && (Number.isNaN(cantidadWaifus) || cantidadWaifus < 1)) {
          await sock.sendMessage(from, {
            text:
              `┊ ❄️ *enviarwaifus*\n` +
              `┊ Uso: *${usedPrefix}enviarwaifus <número>*\n` +
              `┊ Ej: *${usedPrefix}enviarwaifus 12*\n` +
              `┊ Rango: *1 – 50* (sin número = 8)`,
          }, { quoted: msg });
          break;
        }
        if (!cantidadWaifus || cantidadWaifus < 1) cantidadWaifus = 8;
        if (cantidadWaifus > 50) {
          await sock.sendMessage(from, {
            text: `┊ Máximo *50* por envío. Se enviarán 50.`,
          }, { quoted: msg });
          cantidadWaifus = 50;
        }
        await reactToMessage(sock, msg, "📸");
        await sock.sendMessage(from, {
          text: `┊ ❄️ Enviando *${cantidadWaifus}* waifu(s) al canal…`,
        }, { quoted: msg });
        try {
          const enviadas = await enviarMultiplesWaifus(sock, cantidadWaifus, true, botChannel || undefined);
          await sock.sendMessage(from, {
            text: `✅ Envié *${enviadas}/${cantidadWaifus}* waifu(s) al canal.`,
          }, { quoted: msg });
        } catch (error) {
          logError("Error en enviarwaifus:", error);
          await sock.sendMessage(from, { text: `❌ No pude enviar las waifus.\n_${error.message}_` }, { quoted: msg });
        }
        break;
      }

      case "enviarvideos":
      case "enviargifs":
      case "enviargif": {
        if (!(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, {
            text: "┊ 🔒 Solo el *dueño de este sub-bot* puede usar este comando.",
          }, { quoted: msg });
          break;
        }
        if (isSubBotSock(sock) && !isSubBotPremium(sock) && !senderIsOwner) {
          await sock.sendMessage(from, {
            text: "┊ 🔒 *enviarvideos* requiere *sub-bot premium*.",
          }, { quoted: msg });
          break;
        }
        const _cfgVid = db.getSettings(getBotId(sock)) || {};
        const botChannelVid =
          _cfgVid.channelId ||
          _cfgVid.newsletter_id ||
          (isSubBotSock(sock) ? null : process.env.WAIFU_CHANNEL_ID || null);
        if (!botChannelVid && isSubBotSock(sock)) {
          await sock.sendMessage(from, {
            text:
              `┊ ⚠️ Primero configura tu canal:\n` +
              `┊ \`${usedPrefix}setchannel <id o enlace>\``,
          }, { quoted: msg });
          break;
        }
        const cantidadVids = parseInt(args[0], 10) || 1;
        await reactToMessage(sock, msg, "🎬");
        try {
          const enviadas = await enviarMultiplesVideos(sock, cantidadVids, botChannelVid || undefined);
          await sock.sendMessage(from, {
            text: `✅ Envié ${enviadas} vídeo(s) de *Dalomanga* (memes) al canal.`,
          }, { quoted: msg });
        } catch (error) {
          logError("Error en enviarvideos:", error);
          await sock.sendMessage(from, { text: `❌ No pude enviar los vídeos.\n_${error.message}_` }, { quoted: msg });
        }
        break;
      }

      case "broadcast":
      case "bc":
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        if (!args.length) { await sock.sendMessage(from, { text: `Usa *${settings.prefix}broadcast mensaje*` }); break; }
        await reactToMessage(sock, msg, "📢");
        try {
          const textToSend = `*Broadcast del bot*\n\n${extractRawCommandText(body, usedPrefix)}`;
          // v2.6.73 · sock.store no existe sin makeInMemoryStore (ni en
          // el fork ni en el oficial 7.0.0, y el bot nunca lo enlazó):
          // el broadcast siempre respondía "No hay chats". Ahora, sin
          // store, los destinatarios son los grupos donde está el bot
          // (groupFetchAllParticipating, presente en Baileys 7.0.0).
          const chatsMap = sock.store?.chats?.all?.() || [];
          let chats = Array.isArray(chatsMap)
            ? chatsMap.map(c => c.id)
            : Object.keys(sock.store?.chats || {});
          if (!chats.length && typeof sock.groupFetchAllParticipating === "function") {
            const groups = await sock.groupFetchAllParticipating().catch(() => ({}));
            chats = Object.keys(groups || {}).filter((jid) => jid.endsWith("@g.us"));
          }
          if (!chats.length) {
            await sock.sendMessage(from, { text: "No hay chats disponibles para el broadcast." });
            break;
          }
          let sent = 0;
          for (const jid of chats) {
            try { await sock.sendMessage(jid, { text: textToSend }); sent++; } catch {}
          }
          await sock.sendMessage(from, { text: `Broadcast enviado a ${sent} chats.` });
        } catch (error) {
          logError("Error en broadcast:", error);
          await sock.sendMessage(from, { text: "No pude enviar el broadcast." });
        }
        break;

      // ── SOCKET: configuración del bot principal o de un sub-bot ────────────────
      case "bots":
      case "sockets": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const isAll = args[0]?.toLowerCase() === "all" || !isGroup;
        // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
        const groupMetadata = isGroup ? await groupMetaShared(sock, from).catch(() => null) : null;
        const participants = groupMetadata?.participants || [];

        // Índice de identidades presentes en el grupo (PN + @lid + phoneNumber)
        const inGroupIds = new Set();
        for (const p of participants) {
          for (const raw of [p.id, p.jid, p.lid, p.phoneNumber, p.pn]) {
            const b = bareNumber(raw);
            if (b) inGroupIds.add(b);
          }
        }

        // v2.6.60 · Índice bareNumber → teléfono del participante (una sola
        // vez por invocación): antes resolveReal() recorría todos los
        // participantes por cada sub-bot (O(S×P)); ahora es O(1).
        const participantPhoneIndex = buildParticipantPhoneIndex(participants, bareNumber);

        const identityMap = getBotIdentityMap(); // lid/pn → real
        const resolveReal = (sockRef, fallbackNum) => {
          // 1) número real guardado / user.id
          let real = bareNumber(
            (fallbackNum && String(fallbackNum).length >= 8 ? fallbackNum : null) ||
            sockRef?.user?.id
          );
          // 2) si parece lid corto o inválido, mapear
          if (real && identityMap.has(real)) real = identityMap.get(real);
          // 3) cruzar con participantes del grupo (phoneNumber)
          // v2.6.60 · por el índice O(1) (mismo resultado que el bucle
          // original: primer participante que coincida, por lid o por id).
          if (sockRef && isGroup) {
            try {
              const phone = lookupParticipantPhone(
                participantPhoneIndex,
                bareNumber(sockRef.user?.lid),
                bareNumber(sockRef.user?.id)
              );
              if (phone && phone.length >= 8 && !String(phone).startsWith("0")) {
                // Preferir phoneNumber del grupo si parece número real
                if (phone.length >= 10 || !real) real = phone;
              }
            } catch (_) {}
          }
          return real || fallbackNum || "?";
        };

        const isInGroup = (realNum, sockRef) => {
          if (isAll || !isGroup) return true;
          const candidates = new Set([bareNumber(realNum)]);
          if (sockRef?.user?.id) candidates.add(bareNumber(sockRef.user.id));
          if (sockRef?.user?.lid) candidates.add(bareNumber(sockRef.user.lid));
          if (identityMap) {
            for (const c of [...candidates]) {
              if (identityMap.has(c)) candidates.add(identityMap.get(c));
            }
          }
          for (const c of candidates) {
            if (c && inGroupIds.has(c)) return true;
          }
          return false;
        };

        const mentionedJid = [];
        const lines = [];

        // —— Principal (el socket desde el que se ejecuta, o mainSock)
        const mainSockRef = mainSock || sock;
        const mainReal = resolveReal(mainSockRef, bareNumber(mainSockRef?.user?.id));
        const mainName = getBotShortName(mainSockRef) || settings.bot?.name || "Esdeath";
        if (isInGroup(mainReal, mainSockRef)) {
          const mainJid = `${mainReal}@s.whatsapp.net`;
          mentionedJid.push(mainJid);
          lines.push({
            kind: "main",
            text:
              `┊ 👑 *Principal* · *${mainName}*\n` +
              `┊    ❄ @${mainReal}\n` +
              `┊    🔗 wa.me/${mainReal}\n` +
              `┊    📶 Online`,
          });
        }

        // —— Sub-bots
        let onlineSubs = 0;
        let premSubs = 0;
        for (const num of Object.keys(subBots)) {
          const entry = subBots[num] || {};
          const realNum = resolveReal(entry.sock, entry.realNumber || num);
          if (!isInGroup(realNum, entry.sock)) continue;
          const subName = entry.sock ? (getBotShortName(entry.sock) || "Sub-Bot") : "Sub-Bot";
          const connected = Boolean(entry.connected || entry.sock?.user);
          if (connected) onlineSubs++;
          const prem = Boolean(entry.premium || isSubBotPremium(num) || isSubBotPremium(realNum));
          if (prem) premSubs++;
          const jid = `${realNum}@s.whatsapp.net`;
          mentionedJid.push(jid);
          lines.push({
            kind: "sub",
            text:
              `┊ ${connected ? "🟢" : "🟡"} *Sub* · *${subName}*${prem ? " 🔥" : ""}\n` +
              `┊    ❄ @${realNum}\n` +
              `┊    🔗 wa.me/${realNum}\n` +
              `┊    📶 ${connected ? "Conectado" : "Vinculando…"}` +
              (entry.realNumber && entry.realNumber !== num && entry.realNumber !== realNum
                ? `\n┊    🪪 id: ${num}`
                : ""),
          });
        }

        // RAM / flota (valores reales)
        let fleetExtra = "";
        try {
          const mem = process.memoryUsage();
          const rss = mem.rss / 1024 / 1024;
          const heap = mem.heapUsed / 1024 / 1024;
          const memLimit = require("./lib/memGuard").getMemLimitMb();
          const st = subbotsEngine.getSubBotStats();
          const _fm = (() => { try { const fm = require("./lib/fleetMaster"); return fm.isActive() ? fm.memReport() : null; } catch (_) { return null; } })();
          if (_fm) {
            fleetExtra += `┊ 💾 RAM total › *${_fm.totalMb}* / *${_fm.limitMb}* MB (*${_fm.pct.toFixed(0)}%*)\n`;
            fleetExtra += `┊    · ` + _fm.procs.map((p) => `${p.name} ${p.rssMb != null ? p.rssMb : "—"} MB${p.name === "principal" ? "" : ` (${p.subs})`}`).join(" · ") + `\n`;
          } else {
            fleetExtra += `┊ 💾 RAM › *${rss.toFixed(1)}* / *${memLimit}* MB\n`;
          }
          fleetExtra += `┊ 🧠 Heap${_fm ? " principal" : ""} › *${heap.toFixed(0)}* MB\n`;
          if (st.perSubMb != null) {
            fleetExtra += `┊ 📏 Costo/sub › *~${st.perSubMb.toFixed(1)}* MB\n`;
            if (st.capacity != null) fleetExtra += `┊ 🎯 Capacidad › *~${st.capacity}* subs\n`;
          }
          if (st.shedForRam) fleetExtra += `┊ 💤 En pausa (RAM) › *${st.shedForRam}*\n`;
          fleetExtra += `┊ ⏱️ Uptime › *${(process.uptime() / 3600).toFixed(1)}* h\n`;
        } catch (_) {}

        const totalActive = 1 + Object.keys(subBots).length;
        const shown = lines.length;
        const botName = settings.bot?.name || "Esdeath";

        let message =
          `╔═══════ ❄ ═══════╗\n` +
          `   ❄️ *${botName.toUpperCase()}* · FLOTA\n` +
          `╚═══════ ❄ ═══════╝\n\n` +
          `┊ ⚔️ Sockets activos › *${totalActive}*\n` +
          `┊ 👑 Principal › *1*\n` +
          `┊ 🧊 Sub-bots › *${Object.keys(subBots).length}* (*${onlineSubs}* online`;
        if (premSubs) message += `, *${premSubs}* premium`;
        message += `)\n`;
        message += isAll
          ? `┊ 📋 Vista › *lista completa* (${shown})\n`
          : `┊ 📋 Vista › *en este grupo* (${shown})\n`;
        message += fleetExtra;
        message += `┊\n`;
        message += `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n`;
        if (!lines.length) {
          message += `┊ _Ningún bot visible aquí._\n` +
            `┊ Usa *${usedPrefix}bots all* para ver la flota completa.\n`;
        } else {
          message += lines.map((l) => l.text).join("\n┊\n") + "\n";
        }
        message += `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n`;
        message += `┊ ❄️ _El Imperio no tolera sockets fantasma._\n`;
        if (!isAll && isGroup) {
          message += `┊ _Tip: *${usedPrefix}bots all* muestra todos._\n`;
        }

        await sock.sendMessage(from, { text: message, mentions: mentionedJid }, { quoted: msg });
        break;
      }

      case "bot": {
        const cfg = db.getSettings(from) || {};
        const isOff = Boolean(cfg.botOff);
        const opt = (args[0] || "").toLowerCase();
        const botName = getBotDisplayName(sock);

        // Ver estado: cualquiera puede consultarlo (útil si el bot está
        // apagado y alguien quiere confirmar por qué no responde).
        if (!opt) {
          await sock.sendMessage(from, {
            text:
              `✿ *Estado de ${toSansBold(botName)} en este chat* (｡•́‿•̀｡)\n\n` +
              `🏷️ *Actual ›* ${isOff ? "✗ Desactivado" : "✓ Activado"}\n\n` +
              `🏷️ Puedes cambiarlo con:\n` +
              `  • _Activar ›_ *${usedPrefix}bot on*\n` +
              `  • _Desactivar ›_ *${usedPrefix}bot off*`,
          });
          break;
        }

        // Cambiar el estado: admin del grupo (si aplica), el owner GLOBAL,
        // o el dueño del sub-bot (el número vinculado, quien lo generó con
        // !code/!qr, o quien se le asignó con !setowner).
        const senderIsAdminForBotCmd = isGroup ? await isAdmin(sock, from, sender, msg) : false;
        const senderIsSubOwner = await isSocketOwner(sock, sender, senderIsOwner, msg, from);
        // Si quien escribe es dueño de un sub-bot (modo opt-in), su !bot on/off
        // va para SU sub-bot: este bot no responde para no confundir.
        const ownsOptInSub = isGroup && !senderIsSubOwner && senderOwnsOptInSub(sender, msg);
        if (ownsOptInSub && (!senderIsAdminForBotCmd || (["on", "enable", "activar"].includes(opt) && !isOff))) break;
        if (!senderIsSubOwner && !senderIsAdminForBotCmd) {
          await sock.sendMessage(from, {
            text: isGroup
              ? "☆彡 Solo un admin del grupo, el owner, o el dueño del sub-bot puede activar o desactivarlo."
              : "☆彡 Solo el owner o el dueño del sub-bot puede activar o desactivarlo.",
          });
          break;
        }
        if (opt === "on" || opt === "enable" || opt === "activar") {
          if (!isOff) { await sock.sendMessage(from, { text: "☆彡 El bot ya estaba *Activado* en este chat." }); break; }
          db.setSettings(from, "botOff", false);
          await reactToMessage(sock, msg, "✅");
          await sock.sendMessage(from, { text: `✅ *${botName}* ha sido *Activado* en este chat. Ya vuelve a responder a los comandos acá.` });
        } else if (opt === "off" || opt === "disable" || opt === "desactivar" || opt === "apagar") {
          if (isOff) { await sock.sendMessage(from, { text: "☆彡 El bot ya estaba *Desactivado* en este chat." }); break; }
          db.setSettings(from, "botOff", true);
          await reactToMessage(sock, msg, "🔴");
          await sock.sendMessage(from, { text: `🔴 *${botName}* ha sido *Desactivado* en este chat. No responderá acá hasta que uses *${usedPrefix}bot on*.` });
        } else {
          await sock.sendMessage(from, {
            text: `Usa: *${usedPrefix}bot on* ó *${usedPrefix}bot off*\n> Estado actual en este chat: ${isOff ? "Desactivado ❌" : "Activado ✅"}`,
          });
        }
        break;
      }

      case "self": {
        // El modo Self ahora es POR GRUPO: solo aplica al grupo donde se ejecuta
        // el comando, no a todo el socket (otros grupos y el DM del socket no
        // se ven afectados).
        if (!isGroup) { await sock.sendMessage(from, { text: "☆彡 El modo *Self* ahora es por grupo — usa este comando dentro del grupo que quieras restringir." }); break; }
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const cfg = db.getSettings(from) || {};
        const isOn = Boolean(cfg.self);
        const opt = (args[0] || "").toLowerCase();
        if (opt === "on" || opt === "enable") {
          if (isOn) { await sock.sendMessage(from, { text: "☆彡 El modo *Self* ya estaba activado en este grupo." }); break; }
          db.setSettings(from, "self", true);
          await sock.sendMessage(from, { text: "☆彡 Has *Activado* el modo *Self* en este grupo (solo el owner del socket podrá usar comandos aquí)." });
        } else if (opt === "off" || opt === "disable") {
          if (!isOn) { await sock.sendMessage(from, { text: "☆彡 El modo *Self* ya estaba desactivado en este grupo." }); break; }
          db.setSettings(from, "self", false);
          await sock.sendMessage(from, { text: "☆彡 Has *Desactivado* el modo *Self* en este grupo." });
        } else {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}self on* ó *${usedPrefix}self off*\n> Estado actual en este grupo: ${isOn ? "Activado" : "Desactivado"}` });
        }
        break;
      }

      // ── !antiprivado / !antipv: ignora los DM que no sean del owner ──
      // PORTADO de Naufrabot-base.
      case "antiprivado":
      case "antipv": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const botId = getBotId(sock);
        const cfg = db.getSettings(botId) || {};
        const isOn = Boolean(cfg.antiPrivado);
        const opt = (args[0] || "").toLowerCase();
        if (opt === "on" || opt === "enable" || opt === "activar") {
          if (isOn) { await sock.sendMessage(from, { text: "☆彡 El *Anti-privado* ya estaba activado." }); break; }
          db.setSettings(botId, "antiPrivado", true);
          await sock.sendMessage(from, { text: "🚫 *Anti-privado activado.* Este socket ignorará los mensajes privados de quien no sea el owner." });
        } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
          if (!isOn) { await sock.sendMessage(from, { text: "☆彡 El *Anti-privado* ya estaba desactivado." }); break; }
          db.setSettings(botId, "antiPrivado", false);
          await sock.sendMessage(from, { text: "✅ *Anti-privado desactivado* para este socket." });
        } else {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}antiprivado on* ó *${usedPrefix}antiprivado off*\n> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}` });
        }
        break;
      }

      case "statusview": {
        // Solo Jinn (owner principal): ver estados automáticamente es una
        // acción del socket como Esdeath, no un ajuste para cualquier usuario.
        if (!(await requirePrimaryOwner(sock, sender, settings, msg, from))) break;
        const botId = getBotId(sock);
        const cfg = db.getSettings(botId) || {};
        const isOn = Boolean(cfg.statusview);
        const opt = (args[0] || "").toLowerCase();
        if (opt === "on" || opt === "enable") {
          if (isOn) { await sock.sendMessage(from, { text: "☆彡 El visto automático de estados ya estaba activado en este socket." }); break; }
          db.setSettings(botId, "statusview", true);
          await sock.sendMessage(from, { text: "☆彡 Activado ✅ — este socket marcará automáticamente los estados de sus contactos como vistos." });
        } else if (opt === "off" || opt === "disable") {
          if (!isOn) { await sock.sendMessage(from, { text: "☆彡 El visto automático de estados ya estaba desactivado en este socket." }); break; }
          db.setSettings(botId, "statusview", false);
          await sock.sendMessage(from, { text: "☆彡 Desactivado ❌ — este socket ya no marcará los estados como vistos." });
        } else {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}statusview on* ó *${usedPrefix}statusview off*\n> Estado actual en este socket: ${isOn ? "Activado ✅" : "Desactivado ❌"}` });
        }
        break;
      }

      case "setbotname":
      case "setname": {
        const target = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!target) { await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." }); break; }
        if (!target.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        // Si se apuntó a otro bot por mención, esa parte del texto queda como
        // "@1234567890" dentro de args — se limpia antes de parsear el nombre.
        const value = args.join(" ").replace(/@\d+/g, "").trim();
        if (!value) { await sock.sendMessage(from, { text: `✐ Debes escribir un nombre corto y un nombre largo.\n> Ejemplo: *${usedPrefix + command} Yuki / Yuki Suou*` }); break; }
        const formatted = value.replace(/\s*\/\s*/g, "/");
        let [short, long] = formatted.includes("/") ? formatted.split("/") : [value, value];
        if (!short || !long) { await sock.sendMessage(from, { text: "✎ Usa el formato: Nombre Corto / Nombre Largo" }); break; }
        if (/\s/.test(short)) { await sock.sendMessage(from, { text: "❖ El nombre corto no puede contener espacios." }); break; }
        db.setSettings(target.targetBotId, "namebot", short.trim());
        db.setSettings(target.targetBotId, "botname", long.trim());
        const who = target.isRemote ? `@${target.targetBotId.split("@")[0]}` : "este socket";
        await sock.sendMessage(from, {
          text: `✿ El nombre de ${who} ha sido actualizado!\n\n❒ Nombre corto: *${short.trim()}*\n❒ Nombre largo: *${long.trim()}*`,
          mentions: target.isRemote ? [target.targetBotId] : [],
        });
        break;
      }

      case "setbotowner":
      case "setowner": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const botId = getBotId(sock);
        const cfg = db.getSettings(botId) || {};
        const text = args.join(" ").trim();
        if (text.toLowerCase() === "clear") {
          if (!cfg.owner) { await sock.sendMessage(from, { text: "❀ No hay ningún propietario asignado actualmente." }); break; }
          db.setSettings(botId, "owner", "");
          await sock.sendMessage(from, { text: "❀ Se ha eliminado el propietario de este socket." });
          break;
        }
        const mentioned = getMentionedJid(msg) || getQuotedParticipant(msg);
        const cleanNum = text.replace(/[^0-9]/g, "");
        const nuevo = mentioned || (cleanNum.length >= 7 ? `${cleanNum}@s.whatsapp.net` : null);
        if (!nuevo) { await sock.sendMessage(from, { text: `❀ Menciona a alguien o escribe un número válido.\n> Ejemplo: *${usedPrefix + command} 18091234567*` }); break; }
        db.setSettings(botId, "owner", nuevo);
        await sock.sendMessage(from, { text: `❀ El propietario de este socket ahora es @${nuevo.split("@")[0]}.`, mentions: [nuevo] });
        break;
      }

      case "setbotprefix":
      case "setprefix": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const botId = getBotId(sock);
        const cfg = db.getSettings(botId) || {};
        const value = args.join(" ").trim();
        if (!value) {
          const lista = cfg.prefix === "noprefix" ? "`sin prefijos`" : (Array.isArray(cfg.prefix) ? cfg.prefix : [cfg.prefix || settings.prefix]).map((pr) => `\`${pr}\``).join(", ");
          await sock.sendMessage(from, {
            text: `❀ Elige alguno de los siguientes métodos:\n\n> *○ Un solo prefijo* » ${usedPrefix + command} *.*\n> *○ Multi-prefijo* » ${usedPrefix + command} *!/.#*\n> *○ Sin prefijo* » ${usedPrefix + command} *noprefix*\n> *○ Restablecer* » ${usedPrefix + command} *reset*\n\nꕥ Actualmente en uso: ${lista}`,
          });
          break;
        }
        if (value.toLowerCase() === "reset") {
          db.setSettings(botId, "prefix", "");
          await sock.sendMessage(from, { text: `❀ El prefijo de este socket fue restablecido al predeterminado (*${settings.prefix}*).` });
          break;
        }
        if (value.toLowerCase() === "noprefix") {
          db.setSettings(botId, "prefix", "noprefix");
          await sock.sendMessage(from, { text: "❀ Este socket ahora funciona *sin prefijo*." });
          break;
        }
        const chars = Array.from(value).filter((c) => c !== " ");
        if (!chars.length) { await sock.sendMessage(from, { text: "ꕥ Prefijo inválido." }); break; }
        db.setSettings(botId, "prefix", chars);
        await sock.sendMessage(from, { text: `❀ El/los prefijo(s) de este socket ahora son: ${chars.map((c) => `\`${c}\``).join(", ")}` });
        break;
      }

      case "setstatus": {
        // Antes: requireSocketOwner (cualquier owner del socket / sub-bot).
        // Ahora: solo Jinn (owner principal), igual que !gstatus y !statusview.
        if (!(await requirePrimaryOwner(sock, sender, settings, msg, from))) break;
        const value = args.join(" ").trim();
        if (!value) { await sock.sendMessage(from, { text: `✐ Debes escribir un estado válido.\n> Ejemplo: *${usedPrefix + command} Hola! soy un bot*` }); break; }
        try {
          await sock.updateProfileStatus(value);
          await sock.sendMessage(from, { text: `✿ Se ha actualizado el estado de este socket a *${value}*!` });
        } catch (error) {
          await sock.sendMessage(from, { text: `❌ No se pudo actualizar el estado.\n> ${error?.message || "Error desconocido"}` });
        }
        break;
      }

      case "setusername": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const value = args.join(" ").trim();
        if (!value) { await sock.sendMessage(from, { text: `✎ Debes escribir un nombre de usuario válido.\n> Ejemplo: *${usedPrefix + command} Yuki Suou*` }); break; }
        try {
          await sock.updateProfileName(value);
          await sock.sendMessage(from, { text: `✿ El nombre de usuario de este socket ha sido actualizado a *${value}*!` });
        } catch (error) {
          await sock.sendMessage(from, { text: `❌ No se pudo actualizar el nombre.\n> ${error?.message || "Error desconocido"}` });
        }
        break;
      }

      case "setbotlink":
      case "setlink": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const value = args.join(" ").trim();
        if (!value) { await sock.sendMessage(from, { text: "✿ Ingresa un enlace válido que comience con http:// o https://" }); break; }
        if (!/^https?:\/\//i.test(value)) { await sock.sendMessage(from, { text: "ꕥ El enlace debe comenzar con http:// o https://" }); break; }
        db.setSettings(getBotId(sock), "link", value);
        await sock.sendMessage(from, { text: "✎ Se cambió el enlace de este socket correctamente." });
        break;
      }

      case "setbotcurrency":
      case "setcurrency": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const value = args.join(" ").trim();
        if (!value) { await sock.sendMessage(from, { text: `✐ Debes escribir un nombre de moneda válido.\n> Ejemplo: *${usedPrefix + command} Coins*` }); break; }
        db.setSettings(getBotId(sock), "currency", value);
        await sock.sendMessage(from, { text: `✿ Se ha cambiado la moneda de este socket a *${value}*\n> Nota: esto solo actualiza la etiqueta guardada; los comandos de economía siguen usando "coins" internamente.` });
        break;
      }

      case "setslogan":
      case "setlema": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        if (!isSubBotSock(sock) || !isSubBotPremium(sock)) {
          await sock.sendMessage(from, {
            text: "🔒 El *lema personalizado* del menú es un beneficio *premium* de los sub-bots.",
          }, { quoted: msg });
          break;
        }
        const botIdForSlogan = getBotId(sock);
        const rawSlogan = args.join(" ").replace(/\s+/g, " ").trim();
        if (!rawSlogan) {
          const current = String(db.getSettings(botIdForSlogan)?.slogan || "").trim();
          await sock.sendMessage(from, {
            text:
              `✨ *Lema del menú* 🔥\n` +
              `Actual: ${current ? `*${current}*` : "_ninguno_"}\n\n` +
              `Usa: *${usedPrefix + command} <texto>* (máx. 60 caracteres)\n` +
              `Para quitarlo: *${usedPrefix + command} clear*`,
          }, { quoted: msg });
          break;
        }
        if (["clear", "borrar", "reset", "off"].includes(rawSlogan.toLowerCase())) {
          db.setSettings(botIdForSlogan, "slogan", "");
          await sock.sendMessage(from, { text: "✿ Lema eliminado del menú." }, { quoted: msg });
          break;
        }
        const newSlogan = rawSlogan.replace(/[*_~`]/g, "").slice(0, 60);
        db.setSettings(botIdForSlogan, "slogan", newSlogan);
        await sock.sendMessage(from, {
          text: `✿ Lema actualizado 🔥\n> Ahora el menú muestra: *— LEMA › ${newSlogan}*`,
        }, { quoted: msg });
        break;
      }

      case "setbotchannel": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const value = args.join(" ").trim();
        if (!value) { await sock.sendMessage(from, { text: `❀ Ingresa el enlace de un canal de WhatsApp.\n\nEjemplo:\n*${usedPrefix + command}* https://whatsapp.com/channel/XXXXXXXXXXXXXX` }); break; }
        const code = value.match(/(?:https:\/\/)?(?:www\.)?(?:chat\.|wa\.)?whatsapp\.com\/channel\/([0-9A-Za-z]{22,24})/i)?.[1];
        if (!code) { await sock.sendMessage(from, { text: "ꕥ El enlace proporcionado no es válido." }); break; }
        try {
          const info = await sock.newsletterMetadata("invite", code);
          if (!info) { await sock.sendMessage(from, { text: "ꕥ No se pudo obtener información del canal." }); break; }
          db.setSettings(getBotId(sock), "newsletter_id", info.id);
          db.setSettings(getBotId(sock), "nameid", info.thread_metadata?.name?.text || "Canal sin nombre");
          db.setSettings(getBotId(sock), "channel_link", `https://whatsapp.com/channel/${code}`);
          await sock.sendMessage(from, { text: `✿ Canal de este socket actualizado a *${info.thread_metadata?.name?.text || code}*.` });
        } catch (error) {
          await sock.sendMessage(from, { text: `❌ No se pudo obtener el canal (puede que tu versión de Baileys no soporte esta función).\n> ${error?.message || "Error desconocido"}` });
        }
        break;
      }

      case "setimage":
      case "setpfp":
      case "seticon": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const target = quotedImageMessage ? { message: { imageMessage: quotedImageMessage } } : (isImage ? msg : null);
        if (!target) { await sock.sendMessage(from, { text: "❀ Responde/envía una imagen citándola con este comando." }); break; }
        try {
          const buffer = await downloadMediaMessage(target, "buffer", {}, {});
          await sock.updateProfilePicture(getBotId(sock), buffer);
          await sock.sendMessage(from, { text: "✿ Se actualizó la foto de perfil de este socket." });
        } catch (error) {
          await sock.sendMessage(from, { text: `❌ No se pudo actualizar la foto de perfil.\n> ${error?.message || "Error desconocido"}` });
        }
        break;
      }

      case "setbanner": {
        const configTarget = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!configTarget) { await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." }); break; }
        if (!configTarget.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;

        // Acepta: URL directa, imagen, video o GIF (enviado o citado).
        // URL → se guarda tal cual. Media → se sube a CDN y se guarda el link.
        const urlArg = args.find((a) => /^https?:\/\//i.test(a));
        let mediaTarget = null;
        let mediaMime = null;
        if (quotedImageMessage) {
          mediaTarget = { key: msg.key, message: { imageMessage: quotedImageMessage } };
          mediaMime = quotedImageMessage.mimetype || "image/jpeg";
        } else if (quotedVideoMessage) {
          mediaTarget = { key: msg.key, message: videoContentMessage(quotedVideoMessage, quotedVideoIsPtv) };
          mediaMime = quotedVideoMessage.mimetype || "video/mp4";
        } else if (isImage && directMessage?.imageMessage) {
          mediaTarget = msg;
          mediaMime = directMessage.imageMessage.mimetype || "image/jpeg";
        } else if (isVideo && directVideoNode) {
          // Incluye GIFs de WhatsApp (llegan como videoMessage + gifPlayback)
          mediaTarget = msg;
          mediaMime = directVideoNode.mimetype || "video/mp4";
        } else if (directMessage?.documentMessage) {
          const docMime = String(directMessage.documentMessage.mimetype || "");
          if (/^(image|video)\//i.test(docMime) || /gif/i.test(docMime)) {
            mediaTarget = msg;
            mediaMime = docMime;
          }
        }

        if (!urlArg && !mediaTarget) {
          await sock.sendMessage(from, {
            text:
              `❀ *Cómo usar setbanner*

` +
              `• Envía o *responde* a una *imagen*, *video* o *GIF* con *${usedPrefix}setbanner*
` +
              `• O pasa una URL directa:
  *${usedPrefix}setbanner* https://i.imgur.com/ejemplo.jpg`,
          });
          break;
        }

        try {
          let bannerUrl;
          if (urlArg) {
            bannerUrl = urlArg;
          } else {
            const buffer = await downloadTargetMessage(mediaTarget);
            if (!buffer || !buffer.length) throw new Error("Buffer vacío");
            const mimetype = mediaMime || "image/jpeg";
            let ext = mimetype.split("/")[1]?.split(";")[0] || "bin";
            if (ext === "jpeg") ext = "jpg";
            if (/gif/i.test(mimetype)) ext = "gif";
            const filename = `banner_${configTarget.targetBotId.split("@")[0]}_${Date.now()}.${ext}`;
            bannerUrl = await uploadBannerToCDN(buffer, filename, mimetype);
          }

          db.setSettings(configTarget.targetBotId, "banner", bannerUrl);
          // Guardar tipo para que !menu sepa si debe usar gifPlayback
          let kindFlag = "image";
          if (mediaMime) {
            if (/gif/i.test(mediaMime) || (quotedVideoMessage?.gifPlayback) || (directVideoNode?.gifPlayback)) {
              kindFlag = "gif";
            } else if (/^video\//i.test(mediaMime)) {
              kindFlag = "video";
            }
          } else if (urlArg) {
            if (/\.gif(\?|$)/i.test(urlArg)) kindFlag = "gif";
            else if (/\.(mp4|webm|mov)(\?|$)/i.test(urlArg)) kindFlag = "video";
          }
          db.setSettings(configTarget.targetBotId, "bannerKind", kindFlag);
          const who = configTarget.isRemote ? `@${configTarget.targetBotId.split("@")[0]}` : "este socket";
          const kind = kindFlag === "gif" ? "GIF" : kindFlag === "video" ? "video" : "imagen";
          const storedLabel = /^https?:\/\//i.test(bannerUrl)
            ? `🔗 *URL:* ${bannerUrl}`
            : `💾 *Guardado localmente* (sin depender de CDN externo)`;
          await sock.sendMessage(from, {
            text:
              `✿ Banner actualizado para ${who} (${kind}).\n` +
              `${storedLabel}\n` +
              `> Se usa en el menú de este socket.`,
            mentions: configTarget.isRemote ? [configTarget.targetBotId] : [],
          });
        } catch (error) {
          logError("Error en setbanner:", error);
          await sock.sendMessage(from, {
            text: `❌ No se pudo guardar el banner.\n> ${error?.message || "Error desconocido"}`,
          });
        }
        break;
      }

      // Portada del banner de bienvenida/despedida (por socket / sub-bot)
      case "setwelcomebg":
      case "setportada":
      case "setwelcomeimg":
      case "portadabienvenida": {
        const configTarget = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!configTarget) {
          await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." });
          break;
        }
        if (!configTarget.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;

        const urlArgBg = args.find((a) => /^https?:\/\//i.test(a));
        let mediaTargetBg = null;
        if (quotedImageMessage) {
          mediaTargetBg = { key: msg.key, message: { imageMessage: quotedImageMessage } };
        } else if (isImage && directMessage?.imageMessage) {
          mediaTargetBg = msg;
        } else if (directMessage?.documentMessage && /^image\//i.test(String(directMessage.documentMessage.mimetype || ""))) {
          mediaTargetBg = msg;
        }

        if (!urlArgBg && !mediaTargetBg) {
          await sock.sendMessage(from, {
            text:
              `🖼️ *Portada de bienvenida*\n\n` +
              `Cambia la imagen de fondo del banner cuando alguien entra/sale del grupo.\n` +
              `(Por defecto es Esdeath.)\n\n` +
              `• Envía o *responde* a una *imagen* con *${usedPrefix}setwelcomebg*\n` +
              `• O URL: *${usedPrefix}setwelcomebg https://...*\n` +
              `• Restaurar: *${usedPrefix}delwelcomebg*`,
          }, { quoted: msg });
          break;
        }

        try {
          const dataDir = path.isAbsolute(settings.storage?.dataDir || "")
            ? settings.storage.dataDir
            : path.join(process.cwd(), settings.storage?.dataDir || "data");
          const bgDir = path.join(dataDir, "welcomebg");
          fs.mkdirSync(bgDir, { recursive: true });
          const botKey = bareNumber(configTarget.targetBotId) || String(configTarget.targetBotId).split("@")[0];
          const outPath = path.join(bgDir, `${botKey}.jpg`);

          let savePath = outPath;
          if (urlArgBg) {
            // Guardar URL directa (welcomeCard la descarga al generar)
            db.setSettings(configTarget.targetBotId, "welcomeBg", urlArgBg);
            savePath = urlArgBg;
          } else {
            const buffer = await downloadMediaMessage(mediaTargetBg, "buffer", {}, {});
            if (!buffer || !buffer.length) throw new Error("Buffer vacío");
            fs.writeFileSync(outPath, buffer);
            db.setSettings(configTarget.targetBotId, "welcomeBg", outPath);
          }

          const who = configTarget.isRemote ? `@${configTarget.targetBotId.split("@")[0]}` : "este socket";
          await sock.sendMessage(from, {
            text:
              `✅ *Portada de bienvenida* actualizada para ${who}.\n` +
              `Se usará en los banners de entrada y salida.\n` +
              `> Restaurar Esdeath: *${usedPrefix}delwelcomebg*`,
            mentions: configTarget.isRemote ? [configTarget.targetBotId] : [],
          }, { quoted: msg });

          // Vista previa del banner
          try {
            const preview = await buildCard({
              kind: "welcome",
              userName: "Preview",
              groupName: getBotDisplayName(sock) || "Grupo",
              memberCount: 1,
              backgroundPath: savePath,
            });
            await sock.sendMessage(from, { image: preview, caption: "🖼️ Vista previa de la portada" }, { quoted: msg });
          } catch (e) {
            logError("preview welcomebg:", e);
          }
        } catch (error) {
          logError("Error en setwelcomebg:", error);
          await sock.sendMessage(from, {
            text: `❌ No se pudo guardar la portada.\n> ${error?.message || "Error"}`,
          }, { quoted: msg });
        }
        break;
      }

      case "delwelcomebg":
      case "resetwelcomebg":
      case "resetportada": {
        const configTarget = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!configTarget) {
          await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." });
          break;
        }
        if (!configTarget.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;

        const prev = db.getSettings(configTarget.targetBotId)?.welcomeBg;
        db.setSettings(configTarget.targetBotId, "welcomeBg", null);
        if (prev && typeof prev === "string" && !/^https?:\/\//i.test(prev)) {
          try { if (fs.existsSync(prev)) fs.unlinkSync(prev); } catch (_) {}
        }
        await sock.sendMessage(from, {
          text: `✅ Portada de *bienvenida* restaurada a *Esdeath* (por defecto).`,
        }, { quoted: msg });
        break;
      }

      // Portada solo de despedida
      case "setgoodbyebg":
      case "setportadadespedida":
      case "setgoodbyeimg":
      case "portadadespedida": {
        const configTarget = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!configTarget) {
          await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." });
          break;
        }
        if (!configTarget.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;

        const urlArgGb = args.find((a) => /^https?:\/\//i.test(a));
        let mediaTargetGb = null;
        if (quotedImageMessage) {
          mediaTargetGb = { key: msg.key, message: { imageMessage: quotedImageMessage } };
        } else if (isImage && directMessage?.imageMessage) {
          mediaTargetGb = msg;
        } else if (directMessage?.documentMessage && /^image\//i.test(String(directMessage.documentMessage.mimetype || ""))) {
          mediaTargetGb = msg;
        }

        if (!urlArgGb && !mediaTargetGb) {
          await sock.sendMessage(from, {
            text:
              `🖼️ *Portada de despedida*\n\n` +
              `Cambia solo la imagen de fondo cuando alguien *sale* del grupo.\n\n` +
              `• Envía o *responde* a una *imagen* con *${usedPrefix}setgoodbyebg*\n` +
              `• O URL: *${usedPrefix}setgoodbyebg https://...*\n` +
              `• Restaurar: *${usedPrefix}delgoodbyebg*\n\n` +
              `> Si no configuras despedida, se usa la de bienvenida (o Esdeath).`,
          }, { quoted: msg });
          break;
        }

        try {
          const dataDir = path.isAbsolute(settings.storage?.dataDir || "")
            ? settings.storage.dataDir
            : path.join(process.cwd(), settings.storage?.dataDir || "data");
          const bgDir = path.join(dataDir, "welcomebg");
          fs.mkdirSync(bgDir, { recursive: true });
          const botKey = bareNumber(configTarget.targetBotId) || String(configTarget.targetBotId).split("@")[0];
          const outPath = path.join(bgDir, `${botKey}_goodbye.jpg`);

          let savePath = outPath;
          if (urlArgGb) {
            db.setSettings(configTarget.targetBotId, "goodbyeBg", urlArgGb);
            savePath = urlArgGb;
          } else {
            const buffer = await downloadMediaMessage(mediaTargetGb, "buffer", {}, {});
            if (!buffer || !buffer.length) throw new Error("Buffer vacío");
            fs.writeFileSync(outPath, buffer);
            db.setSettings(configTarget.targetBotId, "goodbyeBg", outPath);
          }

          const who = configTarget.isRemote ? `@${configTarget.targetBotId.split("@")[0]}` : "este socket";
          await sock.sendMessage(from, {
            text:
              `✅ *Portada de despedida* actualizada para ${who}.\n` +
              `> Restaurar: *${usedPrefix}delgoodbyebg*`,
            mentions: configTarget.isRemote ? [configTarget.targetBotId] : [],
          }, { quoted: msg });

          try {
            const preview = await buildCard({
              kind: "goodbye",
              userName: "Preview",
              groupName: getBotDisplayName(sock) || "Grupo",
              memberCount: 1,
              backgroundPath: savePath,
            });
            await sock.sendMessage(from, { image: preview, caption: "🖼️ Vista previa de la despedida" }, { quoted: msg });
          } catch (e) {
            logError("preview goodbyebg:", e);
          }
        } catch (error) {
          logError("Error en setgoodbyebg:", error);
          await sock.sendMessage(from, {
            text: `❌ No se pudo guardar la portada de despedida.\n> ${error?.message || "Error"}`,
          }, { quoted: msg });
        }
        break;
      }

      case "delgoodbyebg":
      case "resetgoodbyebg":
      case "resetportadadespedida": {
        const configTarget = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!configTarget) {
          await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." });
          break;
        }
        if (!configTarget.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;

        const prev = db.getSettings(configTarget.targetBotId)?.goodbyeBg;
        db.setSettings(configTarget.targetBotId, "goodbyeBg", null);
        if (prev && typeof prev === "string" && !/^https?:\/\//i.test(prev)) {
          try { if (fs.existsSync(prev)) fs.unlinkSync(prev); } catch (_) {}
        }
        await sock.sendMessage(from, {
          text: `✅ Portada de *despedida* restaurada.\n> Ahora usa la de bienvenida (si hay) o Esdeath.`,
        }, { quoted: msg });
        break;
      }

      case "setvideogif":
      case "setbannergif":
      case "bannergif": {
        const configTarget = resolveConfigTarget(sock, sender, senderIsOwner, msg);
        if (!configTarget) { await sock.sendMessage(from, { text: "❀ Ese número no está registrado como bot principal ni como sub-bot." }); break; }
        if (!configTarget.isRemote && !(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;

        // Solo vídeo / GIF (no imagen estática)
        let mediaTarget = null;
        if (quotedVideoMessage) {
          mediaTarget = { key: msg.key, message: videoContentMessage(quotedVideoMessage, quotedVideoIsPtv) };
        } else if (isVideo && directVideoNode) {
          mediaTarget = msg;
        } else if (directMessage?.documentMessage && /^(video\/|image\/gif)/i.test(String(directMessage.documentMessage.mimetype || ""))) {
          mediaTarget = msg;
        }

        const urlArg = args.find((a) => /^https?:\/\//i.test(a));

        if (!mediaTarget && !urlArg) {
          await sock.sendMessage(from, {
            text:
              `❀ *setvideogif* — convierte un vídeo a GIF comprimido y lo usa de banner.\n\n` +
              `• Envía o *responde* a un *vídeo* o *GIF* con *${usedPrefix}setvideogif*\n` +
              `• O pasa una URL de vídeo:\n  *${usedPrefix}setvideogif* https://...\n\n` +
              `> Se recorta a ~6s, ancho máx. 320px y se comprime para el menú.`,
          });
          break;
        }

        try {
          await reactToMessage(sock, msg, "⏳");
          let inputBuffer;
          if (urlArg) {
            // v2.6.225 · tope real de 50 MB, 120 s y sin direcciones internas.
            const { safeFetch } = require("./lib/safeFetch");
            const r = await safeFetch(urlArg, { maxBytes: 50 * 1024 * 1024, timeoutMs: 120_000 });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            inputBuffer = r.buffer;
          } else {
            inputBuffer = await downloadTargetMessage(mediaTarget);
          }
          if (!inputBuffer?.length) throw new Error("No se pudo obtener el vídeo");

          const gifBuffer = await convertVideoBufferToGif(inputBuffer);
          if (!gifBuffer?.length) throw new Error("FFmpeg no generó el GIF");

          const filename = `banner_gif_${configTarget.targetBotId.split("@")[0]}_${Date.now()}.gif`;
          const bannerUrl = await uploadBannerToCDN(gifBuffer, filename, "image/gif");
          db.setSettings(configTarget.targetBotId, "banner", bannerUrl)
          db.setSettings(configTarget.targetBotId, "bannerKind", "gif");;

          const who = configTarget.isRemote ? `@${configTarget.targetBotId.split("@")[0]}` : "este socket";
          const sizeKb = (gifBuffer.length / 1024).toFixed(1);
          await reactToMessage(sock, msg, "✅");
          await sock.sendMessage(from, {
            text:
              `✿ Banner GIF actualizado para ${who}.\n` +
              `📦 Tamaño: *${sizeKb} KB*\n` +
              `🔗 *URL:* ${bannerUrl}\n` +
              `> El menú usará este GIF (vídeo convertido y comprimido).`,
            mentions: configTarget.isRemote ? [configTarget.targetBotId] : [],
          });
        } catch (error) {
          logError("Error en setvideogif:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No se pudo convertir/guardar el GIF.\n> ${error?.message || "Error desconocido"}`,
          });
        }
        break;
      }



      case "join":
      case "unir": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const match = (args[0] || "").match(/chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i);
        if (!match) { await sock.sendMessage(from, { text: "☆彡 Ingresa el enlace del grupo para unir este socket." }); break; }
        try {
          await sock.groupAcceptInvite(match[1]);
          await sock.sendMessage(from, { text: `❀ ${getBotShortName(sock)} se ha unido exitosamente al grupo.` });
        } catch (error) {
          const errMsg = String(error?.message || error);
          let friendly = `❌ No se pudo unir al grupo.\n> ${errMsg}`;
          if (errMsg.includes("not-authorized") || errMsg.includes("requires-admin")) {
            friendly = "☆彡 La unión requiere aprobación de un administrador. Espera a que acepten la solicitud.";
          } else if (errMsg.includes("not-in-group") || errMsg.includes("removed")) {
            friendly = "☆彡 No se pudo unir al grupo porque el bot fue eliminado recientemente.";
          } else if (errMsg.includes("gone") || errMsg.includes("410")) {
            friendly = "☆彡 El enlace del grupo ya no es válido.";
          }
          await sock.sendMessage(from, { text: friendly });
        }
        break;
      }

      case "leave":
      case "salir": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const groupId = args[0] || from;
        try {
          await sock.groupLeave(groupId);
        } catch (error) {
          await sock.sendMessage(from, { text: `> Ocurrió un error inesperado al ejecutar *${usedPrefix + command}*.\n> [Error: *${error.message}*]` });
        }
        break;
      }

      case "logout": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const botNumber = getBotId(sock).split("@")[0];
        if (!subBots[botNumber]) { await sock.sendMessage(from, { text: "☆彡 Este comando solo puede ser usado desde una instancia de Sub-Bot." }); break; }
        await sock.sendMessage(from, { text: "☆彡 Cerrando sesión de este sub-bot..." });
        stopSubBot(botNumber);
        break;
      }

      case "reload": {
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
        const botNumber = getBotId(sock).split("@")[0];
        if (!subBots[botNumber]) { await sock.sendMessage(from, { text: "☆彡 Este comando solo puede ser usado desde una instancia de Sub-Bot." }); break; }
        const wasCode = subBots[botNumber]?.isCode !== false;
        const reloadOwnerJid = normalizeJid(msg?.key?.participantPn || msg?.key?.participantAlt || sender);
        await sock.sendMessage(from, { text: "☆彡 Recargando sesión de este sub-bot..." });
        stopSubBot(botNumber);
        setTimeout(() => {
          startSubBot(botNumber, sock, reloadOwnerJid, msg, wasCode).catch((e) => {
            log.error(`Sub-bot ${botNumber} → ${e?.message || e}`);
          });
        }, 1500);
        break;
      }


      // v2.6.88 · Estado del disco del servidor (solo owner): espacio
      // libre y carpetas que más pesan; si está bajo, limpia temporales
      // seguros en el acto (lib/diskGuard.js). Nació del ENOSPC de
      // ByteNode: ver el culpable desde WhatsApp sin abrir el panel.
      case "disk":
      case "disco":
      case "espacio": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        await reactToMessage(sock, msg, "💾");
        const report = diskGuard.getDiskReport({});
        let text = diskGuard.formatReport(report);
        if (report && (report.freeBytes < diskGuard._test.WARN_FREE_BYTES || report.usedRatio > diskGuard._test.WARN_USED_RATIO)) {
          const critical = report.freeBytes < diskGuard._test.MIN_FREE_BYTES || report.usedRatio > diskGuard._test.MAX_USED_RATIO;
          const cleaned = diskGuard.cleanupSafeTemps({ critical, log });
          text += `\n🧹 Limpieza segura: ${cleaned.files} archivo(s), ${(cleaned.bytes / 1048576).toFixed(0)} MB liberados.`;
          const after = diskGuard.getDiskReport({});
          if (after) text += `\nAhora: libres ${(after.freeBytes / 1048576).toFixed(0)} MB.`;
        }
        await sock.sendMessage(from, { text });
        break;
      }

      case "restart":
      case "reiniciar": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        await reactToMessage(sock, msg, "♻️");

        // Si el comando se ejecuta desde un sub-bot, solo reiniciamos ESE
        // sub-bot (igual que !reload) en vez de matar el proceso completo,
        // que también tumbaría al bot principal y al resto de sub-bots.
        const restartBotNumber = getBotId(sock).split("@")[0];
        // "!restart todo" desde un sub-bot reinicia el proceso completo.
        const restartAll = /^(todo|all|full|completo)$/i.test(String(args[0] || ""));
        if (subBots[restartBotNumber] && !restartAll) {
          const wasCode = subBots[restartBotNumber]?.isCode !== false;
          await sock.sendMessage(from, { text: "🚀 *Reiniciando motores de este sub-bot...*" });
          stopSubBot(restartBotNumber);
          setTimeout(() => {
            startSubBot(restartBotNumber, sock, from, msg, wasCode).catch((e) => {
              log.error(`Sub-bot ${restartBotNumber} → ${e?.message || e}`);
            });
          }, 1500);
          break;
        }

        await sock.sendMessage(from, { text: "✎ Reiniciando el bot...\n> *Espere un momento...*" });
        // Al volver, el bot principal avisa en este chat (lib/restartNotice).
        try { require("./lib/restartNotice").request(from, "restart"); } catch (_) {}
        // Cierre limpio: cierra los sockets (guarda creds) y sale con 1.
        // El vigilante (lib/supervisor) lo vuelve a prender solo.
        setTimeout(() => gracefulShutdown("restart", 1), 1500);
        // Exit != 0 a propósito: si el vigilante está apagado (SUPERVISOR: "off"),
        // Pterodactyl lo toma como caída y el auto-restart del panel lo prende.
        break;
      }

      // ⚠️ Ejecuta código JavaScript en el proceso del bot. Solo para el owner: equivale a control total del servidor.
      case "exec":
      case "ex":
      case "e": {
        // v2.6.225 · Solo Jinn (owner principal): un owner extra ya no puede ejecutar código en el servidor.
        if (!isPrimaryOwner(sender, settings, msg)) { await sock.sendMessage(from, { text: "🚫 Este comando es solo para el owner principal (Jinn)." }); break; }
        const codeText = extractRawCommandText(body, usedPrefix);
        if (!codeText.trim()) {
          await sock.sendMessage(from, { text: "Debes escribir código a ejecutar. Ej: *!e 1+1*" });
          break;
        }
        await reactToMessage(sock, msg, "🕒");
        try {
          const isExpr = command === "e";
          const wrapped = isExpr ? `return (${codeText})` : codeText;
          const fn = new Function(
            "sock", "msg", "from", "sender", "args", "settings", "economy", "require", "process",
            `return (async () => { ${wrapped} })();`
          );
          const result = await fn(sock, msg, from, sender, args, settings, economy, require, process);
          await reactToMessage(sock, msg, "✔️");
          const out = typeof result === "string" ? result : util.inspect(result, { depth: 1 });
          await sock.sendMessage(from, { text: out.slice(0, 4000) || "✅ Ejecutado sin valor de retorno." }, { quoted: msg });
        } catch (error) {
          await reactToMessage(sock, msg, "✖️");
          await sock.sendMessage(from, { text: `❌ Error:\n${String(error?.stack || error).slice(0, 4000)}` }, { quoted: msg });
        }
        break;
      }

      // ⚠️ Ejecuta comandos directamente en la terminal del servidor. Solo para el owner.
      case "shell":
      case "r": {
        // v2.6.225 · Solo Jinn (owner principal): un owner extra ya no puede usar la terminal del servidor.
        if (!isPrimaryOwner(sender, settings, msg)) { await sock.sendMessage(from, { text: "🚫 Este comando es solo para el owner principal (Jinn)." }); break; }
        const shellCmd = extractRawCommandText(body, usedPrefix);
        if (!shellCmd.trim()) {
          await sock.sendMessage(from, { text: "Debes escribir un comando a ejecutar. Ej: *!shell ls*" });
          break;
        }
        await reactToMessage(sock, msg, "🕒");
        try {
          const { stdout, stderr } = await execPromise(shellCmd, { timeout: 30000 });
          await reactToMessage(sock, msg, "✔️");
          const out = (stdout?.trim() ? stdout : "") + (stderr?.trim() ? `\n${stderr}` : "");
          await sock.sendMessage(from, { text: out.trim().slice(0, 4000) || "✅ Comando ejecutado sin salida." }, { quoted: msg });
        } catch (error) {
          await reactToMessage(sock, msg, "✖️");
          await sock.sendMessage(from, { text: `❌ Error:\n${String(error?.stderr || error?.message || error).slice(0, 4000)}` }, { quoted: msg });
        }
        break;
      }

      case "update":
      case "fix":
      case "actualizar":
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        await reactToMessage(sock, msg, "🔄");
        await sock.sendMessage(from, { text: "✨ *Sincronizando con el repositorio...*" });
        try {
          const { stdout, stderr } = await execPromise("git pull", { cwd: __dirname, timeout: 60000 });
          const out = stdout?.trim() || "";
          let replyMsg;
          if (out.includes("Already up to date")) {
            replyMsg = "🔥 *El bot ya está actualizado a la última versión.*";
          } else {
            replyMsg = `✅ *Cambios aplicados con éxito:*\n\n${out}${stderr ? `\n${stderr}` : ""}\n\n_Usa !restart para aplicar los cambios._`;
          }
          await sock.sendMessage(from, { text: replyMsg });
        } catch (error) {
          await sock.sendMessage(from, {
            text: `❌ No se pudo actualizar (¿el bot está en un repositorio git?):\n${String(error?.stderr || error?.message || error).slice(0, 2000)}`,
          });
        }
        break;

      // ── STICKER ───────────────────────────────────────────────────────────────
      case "sticker":
      case "s":
        try {
          if (args[0] === "-list") {
            await sock.sendMessage(from, { text: STICKER_LIST_HELP });
            break;
          }

          // Separar la URL (si la hay) del resto de argumentos
          let urlArg = null;
          const argsWithoutUrl = [];
          for (const a of args) {
            if (!urlArg && isUrlString(a)) urlArg = a;
            else argsWithoutUrl.push(a);
          }

          // Formas y efectos pedidos por flags (-c, -blur, etc.)
          const effects = [];
          for (const a of argsWithoutUrl) {
            if (STICKER_SHAPE_FLAGS[a]) effects.push({ type: "shape", value: STICKER_SHAPE_FLAGS[a] });
            else if (STICKER_EFFECT_FLAGS[a]) effects.push({ type: "effect", value: STICKER_EFFECT_FLAGS[a] });
          }

          // Lo que quede de texto (sin flags) permite personalizar "Pack | Autor"
          const brandingText = argsWithoutUrl
            .filter((a) => !STICKER_SHAPE_FLAGS[a] && !STICKER_EFFECT_FLAGS[a])
            .join(" ")
            .trim();
          let customPack, customAuthor;
          if (brandingText) {
            const parts = brandingText.split(/[|•]/).map((p) => p.trim());
            customPack = parts[0] || undefined;
            customAuthor = parts[1] || undefined;
          }

          const quotedStickerMessage = getQuotedStickerMessage(msg);

          let sourceBuffer = null;
          let sourceIsVideo = false;
          let sourceIsAnimatedWebp = false;

          if (urlArg) {
            if (!/\.(jpe?g|png|gif|webp|mp4|mov|avi|mkv|webm)(\?.*)?$/i.test(urlArg)) {
              await sock.sendMessage(from, {
                text: "La URL debe apuntar a una imagen (jpg, png, gif, webp) o video (mp4, mov, avi, mkv, webm).",
              });
              break;
            }
            // v2.6.225 · tope real de 20 MB, 30 s y sin direcciones internas.
            const { safeFetch, userMessage: safeFetchMsg } = require("./lib/safeFetch");
            let res;
            try {
              res = await safeFetch(urlArg, { maxBytes: 20 * 1024 * 1024, timeoutMs: 30_000 });
            } catch (e) {
              logError("sticker url:", e?.code || "", e?.message || e);
              await sock.sendMessage(from, { text: safeFetchMsg(e, { maxBytes: 20 * 1024 * 1024 }) });
              break;
            }
            if (!res.ok) {
              await sock.sendMessage(from, { text: "No pude descargar ese archivo desde la URL." });
              break;
            }
            sourceBuffer = res.buffer;
            sourceIsVideo = /\.(mp4|mov|avi|mkv|webm)(\?.*)?$/i.test(urlArg);
            if (/\.webp(\?.*)?$/i.test(urlArg)) sourceIsAnimatedWebp = isAnimatedWebpBuffer(sourceBuffer);
          } else if (quotedStickerMessage) {
            sourceBuffer = await downloadMsgMedia(sock, msg, { stickerMessage: quotedStickerMessage });
            sourceIsAnimatedWebp = isAnimatedWebpBuffer(sourceBuffer);
          } else if (isImage || quotedImage) {
            if (isImage && directMessage?.imageMessage) {
              sourceBuffer = await downloadMsgMedia(sock, msg, { imageMessage: directMessage.imageMessage });
            } else {
              sourceBuffer = await downloadMsgMedia(sock, msg, { imageMessage: quotedImageMessage });
            }
          } else if (isVideo || quotedVideo) {
            if (isVideo && directVideoNode) {
              sourceBuffer = await downloadMsgMedia(sock, msg, videoContentMessage(directVideoNode, directVideoIsPtv));
            } else {
              sourceBuffer = await downloadMsgMedia(sock, msg, videoContentMessage(quotedVideoMessage, quotedVideoIsPtv));
            }
            sourceIsVideo = true;
          } else {
            await sock.sendMessage(from, {
              text: `Envía o responde a una imagen/video/sticker con *${settings.prefix}sticker*, o pega una URL.\nUsa *${settings.prefix}sticker -list* para ver formas y efectos disponibles.`,
            });
            break;
          }

          // ── ÁLBUMES (v2.6.56) ──────────────────────────────────────
          // Si la foto/vídeo citado (o directo) pertenece a un álbum de
          // WhatsApp, se hacen stickers de TODAS las fotos del álbum, en
          // orden. La asociación MEDIA_ALBUM vive en el mensaje (ver
          // lib/albumPhotos.js); las hermanas se reúnen del store de
          // mensajes de este socket. Si no hay álbum (o las hermanas ya
          // no están en RAM), queda el comportamiento de siempre: 1 sticker.
          // Tope: ALBUM_MAX_ITEMS stickers por álbum, con aviso si había más.
          // Sin álbum no cambia nada: una sola fuente, como siempre.
          let stickerSources = null; // [{ buffer, isVideo, isAnimatedWebp }]
          let albumTotal = 0;
          let albumTruncated = false; // el tope cortó el álbum (no una descarga fallida)
          if (!urlArg && !quotedStickerMessage && (quotedImage || quotedVideo || isImage || isVideo)) {
            try {
              // La resolución de arriba prefiere la imagen/vídeo directo
              // (el comando con foto adjunta) sobre el citado.
              const usedDirect = isImage || isVideo;
              let sourceContent = null;
              let selfId = null;
              if (usedDirect) {
                selfId = msg.key?.id || null;
                sourceContent = msg.message || null;
              } else {
                selfId = getCtxInfo(msg)?.stanzaId || null;
                // La store guarda el mensaje original completo (con su
                // messageContextInfo); el quotedMessage puede no traerlo.
                // v2.6.224 · { album: true }: si se citó la versión HD de una
                // foto, la store devuelve su foto normal (la del álbum).
                if (selfId && sock.__msgStore?.get) sourceContent = (await Promise.resolve(sock.__msgStore.get({ id: selfId }, { album: true })).catch(() => null)) || null; // v2.6.221: en un sub se lo pide al worker
                if (!sourceContent) sourceContent = unwrapViewOnce(getQuotedRaw(msg)) || null;
              }
              // v2.6.224 · Foto HD (doble subida): no trae la asociación al
              // álbum, apunta a su foto normal → se salta a esa.
              const dualOf = sourceContent && !albumPhotos.getAlbumAssociation(sourceContent)
                ? albumPhotos.getDualUploadParent(sourceContent)
                : null;
              if (dualOf && sock.__msgStore?.get) {
                const parentContent = (await Promise.resolve(sock.__msgStore.get({ id: dualOf.parentId }, { album: true })).catch(() => null)) || null;
                if (parentContent) { sourceContent = parentContent; selfId = dualOf.parentId; }
              } else if (sourceContent && selfId) {
                // La store devolvió la foto normal de una HD citada: su id es el del álbum.
                try {
                  const pid = sock.__msgStore?.dualParentOf ? sock.__msgStore.dualParentOf(selfId) : null;
                  if (pid && typeof pid === "string") selfId = pid;
                } catch (_) {}
              }
              const assoc = sourceContent ? albumPhotos.getAlbumAssociation(sourceContent) : null;
              const group = assoc && sock.__msgStore?.getAlbum ? await Promise.resolve(sock.__msgStore.getAlbum(assoc.parentId)).catch(() => null) : null;
              if (group && group.items.length >= 2) {
                const capped = albumPhotos.capAlbumItems(group.items, albumPhotos.ALBUM_MAX_ITEMS);
                albumTotal = group.total || capped.total;
                albumTruncated = capped.truncated;
                const list = [];
                for (const item of capped.items) {
                  if (item.key.id === selfId) {
                    // La foto citada/directa ya se descargó arriba: se reutiliza.
                    list.push({
                      buffer: sourceBuffer,
                      isVideo: sourceIsVideo,
                      isAnimatedWebp: sourceIsAnimatedWebp,
                    });
                  } else {
                    // Hermana del álbum: se descarga; si ya no está
                    // disponible se salta sin romper el resto.
                    try {
                      // v2.6.224 · media rehecho desde el mensaje si llegó sin él.
                      const im = albumPhotos.itemMedia(item);
                      if (!im || !im.media) continue;
                      const mediaArg =
                        im.kind === "video"
                          ? videoContentMessage(im.media, im.isPtv)
                          : { imageMessage: im.media };
                      const buf = await downloadMsgMedia(
                        sock,
                        { key: item.key, message: mediaArg },
                        mediaArg
                      );
                      if (buf && buf.length > 50) {
                        list.push({
                          buffer: buf,
                          isVideo: im.kind === "video",
                          isAnimatedWebp:
                            im.kind === "image" ? isAnimatedWebpBuffer(buf) : false,
                        });
                      }
                    } catch (_) {}
                  }
                }
                // Solo es álbum si quedó más de 1 foto convertible.
                if (list.length >= 2) stickerSources = list;
              }
            } catch (_) {
              stickerSources = null;
            }
          }
          const isAlbumMode = !!stickerSources;
          if (!isAlbumMode) {
            stickerSources = [{
              buffer: sourceBuffer,
              isVideo: sourceIsVideo,
              isAnimatedWebp: sourceIsAnimatedWebp,
            }];
          }

          // Límites WhatsApp para stickers animados
          const STICKER_MAX_SEC = 10;
          const STICKER_MAX_BYTES = 1024 * 1024; // ~1 MB

          if (!isAlbumMode && sourceIsVideo) {
            const vMeta =
              (isVideo && directVideoNode) ||
              quotedVideoMessage ||
              null;
            const videoSec = Number(vMeta?.seconds) || 0;
            if (videoSec > STICKER_MAX_SEC) {
              await sock.sendMessage(
                from,
                {
                  text:
                    `⚠️ *Advertencia — límite de sticker*

` +
                    `Tu vídeo dura *${videoSec}s* y WhatsApp solo permite stickers animados de hasta *${STICKER_MAX_SEC}s*.
` +
                    `Se usarán solo los *primeros ${STICKER_MAX_SEC} segundos*.

` +
                    `_También se redimensiona a 512×512 (formato sticker)._`,
                },
                { quoted: msg }
              );
            } else if (videoSec > 0) {
              // Aviso suave si está cerca del límite
              if (videoSec >= 8) {
                await sock.sendMessage(
                  from,
                  {
                    text:
                      `ℹ️ Vídeo de *${videoSec}s* (máx. *${STICKER_MAX_SEC}s*). ` +
                      `Si queda muy pesado, WhatsApp puede mostrarlo como archivo en vez de sticker.`,
                  },
                  { quoted: msg }
                );
              }
            }
          }

          await reactToMessage(sock, msg, "🖼️");

          // Aviso de tope del álbum (antes de los stickers, para que se
          // sepa que no vienen todos).
          if (isAlbumMode && albumTruncated) {
            await sock.sendMessage(
              from,
              {
                text: `⚠️ El álbum tenía *${albumTotal}* fotos/vídeos y solo hago los primeros *${stickerSources.length}* stickers.`,
              },
              { quoted: msg }
            );
          }

          const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
          let stickersSent = 0;
          for (const src of stickerSources) {
            try {
              let webpBuffer;
              if (src.isAnimatedWebp && effects.length === 0) {
                // Sticker citado sin formas/efectos: se reenvía tal cual (solo se re-etiqueta el EXIF).
                webpBuffer = src.buffer;
              } else if (src.isAnimatedWebp) {
                const gifBuffer = await convertWebpToGifBuffer(src.buffer);
                webpBuffer = await bufferToStickerWithEffects(gifBuffer, { isVideo: true, effects });
              } else {
                webpBuffer = await bufferToStickerWithEffects(src.buffer, { isVideo: src.isVideo, effects });
              }

              if (!webpBuffer || webpBuffer.length < 100) {
                throw new Error("El sticker generado quedó vacío. Prueba con otra imagen.");
              }

              if (!isAlbumMode && src.isVideo && webpBuffer.length > STICKER_MAX_BYTES) {
                const sizeMb = (webpBuffer.length / (1024 * 1024)).toFixed(2);
                await sock.sendMessage(
                  from,
                  {
                    text:
                      `⚠️ *Advertencia — tamaño*

` +
                      `El sticker quedó en *${sizeMb} MB* (límite recomendado ~1 MB).
` +
                      `WhatsApp puede mostrarlo como *archivo descargable* en vez de sticker.
` +
                      `Prueba un vídeo más corto o con menos movimiento.`,
                  },
                  { quoted: msg }
                );
              }

              const finalBuffer = await writeStickerExif(webpBuffer, customPack || packname, customAuthor || author);
              await sock.sendMessage(from, { sticker: finalBuffer }, { quoted: msg });
              stickersSent++;
            } catch (itemError) {
              // En álbum, una foto que falla se salta y siguen las demás;
              // con una sola foto el error sube como siempre.
              if (!isAlbumMode) throw itemError;
              logError("Error creando un sticker del álbum (se salta esa foto):", itemError);
            }
          }
          if (stickersSent === 0) {
            throw new Error("No se pudo crear ningún sticker del álbum. Reenvía las fotos o responde de nuevo.");
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error creando sticker:", error);
          await sock.sendMessage(from, {
            text: `No pude crear el sticker.${errHint(String(error?.stderr || error?.message || error))}`,
          });
        }
        break;

      // ── PAQUETES DE STICKERS PERSISTENTES ───────────────────────────────────────
      // Portado del concepto de cmds/sticker/*.js de Monkey-D-Luffy-Bot-MD:
      // cada usuario puede crear sus propios paquetes, ir agregando stickers
      // (reutilizando la misma conversión a webp que !sticker) y compartirlos
      // como públicos. Persistencia y helpers en ./stickerpacks.js.
      case "newpack":
        await cmdNewPack(sock, msg, sender, from, args.join(" "));
        break;

      case "addsticker": {
        try {
          const packNameArg = args.join(" ");
          const quotedStickerMessageAdd = getQuotedStickerMessage(msg);

          let sourceBuffer = null;
          let sourceIsVideo = false;
          let sourceIsAnimatedWebp = false;

          if (quotedStickerMessageAdd) {
            sourceBuffer = await downloadMediaMessage(
              { key: msg.key, message: { stickerMessage: quotedStickerMessageAdd } }, "buffer", {}, {}
            );
            sourceIsAnimatedWebp = isAnimatedWebpBuffer(sourceBuffer);
          } else if (isImage || quotedImage) {
            const targetMessage = isImage ? msg : { key: msg.key, message: { imageMessage: quotedImageMessage } };
            sourceBuffer = await downloadMediaMessage(targetMessage, "buffer", {}, {});
          } else if (isVideo || quotedVideo) {
            sourceBuffer = isVideo
              ? await downloadMediaMessage(msg, "buffer", {}, {})
              : await downloadVideoNode(sock, msg, quotedVideoMessage, quotedVideoIsPtv);
            sourceIsVideo = true;
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${settings.prefix}addsticker <nombre-pack>* respondiendo a una imagen, video corto o sticker.`,
            }, { quoted: msg });
            break;
          }

          await reactToMessage(sock, msg, "🖼️");

          let webpBuffer;
          if (sourceIsAnimatedWebp) {
            webpBuffer = sourceBuffer;
          } else {
            webpBuffer = await bufferToStickerWithEffects(sourceBuffer, { isVideo: sourceIsVideo, effects: [] });
          }

          const { author } = getStickerBranding(sock, sender, msg.pushName);
          const finalBuffer = await writeStickerExif(webpBuffer, packNameArg || "Esdeath", author);

          await cmdAddSticker(sock, msg, sender, from, packNameArg, finalBuffer);
        } catch (error) {
          logError("Error en addsticker:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `☆彡 No pude agregar el sticker.${errHint(String(error.message))}` }, { quoted: msg });
        }
        break;
      }

      case "delsticker": {
        const [packNameForDel, indexForDel] = [args.slice(0, -1).join(" "), args[args.length - 1]];
        await cmdDelSticker(sock, msg, sender, from, packNameForDel, indexForDel);
        break;
      }

      case "delpack":
        await cmdDelPack(sock, msg, sender, from, args.join(" "));
        break;

      case "packlist":
      case "mypacks": {
        const mentionPackList = getMentionedJid(msg);
        await cmdPackList(sock, msg, sender, from, mentionPackList);
        break;
      }

      case "getpack": {
        const mentionGetPack = getMentionedJid(msg);
        const packNameForGet = args.filter((a) => !a.startsWith("@")).join(" ");
        await cmdGetPack(sock, msg, sender, from, packNameForGet, mentionGetPack);
        break;
      }

      case "setpackname": {
        const [oldPackName, newPackName] = args.join(" ").split(/[|>]/).map((p) => p.trim());
        await cmdSetPackName(sock, msg, sender, from, oldPackName, newPackName);
        break;
      }

      case "setpackdesc": {
        const [packNameForDesc, ...descParts] = args;
        await cmdSetPackDesc(sock, msg, sender, from, packNameForDesc, descParts.join(" "));
        break;
      }

      case "setpackpublic":
        await cmdSetPackVisibility(sock, msg, sender, from, args.join(" "), true);
        break;

      case "setpackprivate":
        await cmdSetPackVisibility(sock, msg, sender, from, args.join(" "), false);
        break;

      // ── STICKERS ESPECIALES ─────────────────────────────────────────────────────
// ── Brat vía ES-DEATH.API (con fallback a skyzxu) ─────────────────────────────
async function fetchBratFromEsdeath(text, animated = false) {
  const base = (process.env.ESDEATH_API_BASE || settings.apis.esdeathBase || "https://apiowo.vercel.app").replace(/\/$/, "");
  const key = process.env.ESDEATH_API_KEY || settings.apis.esdeathKey || "owner_80a9012df01c86f611910967a547f74c185cf39848f10e09";
  const path = animated ? "/api/bratv" : "/api/brat";
  const qs = new URLSearchParams({ text });
  const res = await fetch(`${base}${path}?${qs}`, {
    headers: { "x-api-key": key, Accept: "image/*,application/json" },
  });
  const contentType = res.headers.get("content-type") || "";
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`esdeath brat HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  if (contentType.includes("application/json")) {
    const json = await res.json();
    const imgUrl = json?.url || json?.image || json?.result || json?.link;
    if (!imgUrl) throw new Error(`esdeath brat no devolvió imagen: ${JSON.stringify(json).slice(0, 200)}`);
    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) throw new Error(`No se pudo descargar brat: HTTP ${imgRes.status}`);
    return Buffer.from(await imgRes.arrayBuffer());
  }
  return Buffer.from(await res.arrayBuffer());
}

async function fetchBratImage(text) {
  const errors = [];
  try {
    return await fetchBratFromEsdeath(text, false);
  } catch (error) {
    errors.push(`Esdeath: ${error.message}`);
    logError("esdeath brat falló, usando fallbacks:", error);
  }
  try {
    const res = await fetch(`https://skyzxu-brat.hf.space/brat?text=${encodeURIComponent(text)}`, {
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200) throw new Error("respuesta vacía");
    return buf;
  } catch (e) {
    errors.push(`skyzxu: ${e.message}`);
  }
  try {
    const { callOptiShield } = require("./lib/optishield");
    const out = await callOptiShield("brat", text);
    const url = out?.result?.url || out?.result?.result?.url || out?.url || out?.result;
    if (typeof url === "string" && /^https?:\/\//i.test(url)) {
      const imgRes = await fetch(url);
      if (!imgRes.ok) throw new Error(`HTTP ${imgRes.status}`);
      return Buffer.from(await imgRes.arrayBuffer());
    }
    throw new Error("sin imagen");
  } catch (e) {
    errors.push(`OptiShield: ${e.message}`);
  }
  throw new Error(`APIs de brat fallaron: ${errors.join(" | ")}`);
}


      case "brat": {
        try {
          const text = (getQuotedText(msg) || args.join(" ")).trim();
          if (!text) {
            await sock.sendMessage(from, {
              text: `Responde a un mensaje o escribe un texto.\nEj: *${settings.prefix}brat hola mundo*`,
            });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const buffer = await fetchBratImage(text);
          const webp = await bufferToWebpSticker(buffer, { isVideo: false });
          const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
          const finalBuffer = await writeStickerExif(webp, packname, author);
          await sock.sendMessage(from, { sticker: finalBuffer });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en brat:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `No pude crear el sticker brat.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "bratv": {
        try {
          const text = (getQuotedText(msg) || args.join(" ")).trim();
          if (!text) {
            await sock.sendMessage(from, {
              text: `Responde a un mensaje o escribe un texto.\nEj: *${settings.prefix}bratv hola mundo*`,
            });
            break;
          }
          if (text.length > 200) {
            await sock.sendMessage(from, { text: "❄ Texto demasiado largo para bratv (máx. 200 caracteres)." });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          let buffer = null;
          const errors = [];
          // 1) Esdeath API
          try {
            buffer = await fetchBratFromEsdeath(text, true);
          } catch (e) {
            errors.push(`Esdeath: ${e.message}`);
            logError("esdeath bratv falló:", e);
          }
          // 2) skyzxu
          if (!buffer) {
            try {
              const res = await fetch(`https://skyzxu-brat.hf.space/brat-animated?text=${encodeURIComponent(text)}`, {
                signal: AbortSignal.timeout(45_000),
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              buffer = Buffer.from(await res.arrayBuffer());
            } catch (e) {
              errors.push(`skyzxu: ${e.message}`);
            }
          }
          // 3) OptiShield brat-video
          if (!buffer) {
            try {
              const { callOptiShield } = require("./lib/optishield");
              const out = await callOptiShield("bratVideo", text);
              const url = out?.result?.url || out?.result?.result?.url || out?.url || out?.result;
              if (typeof url === "string" && /^https?:\/\//i.test(url)) {
                const imgRes = await fetch(url);
                if (!imgRes.ok) throw new Error(`HTTP ${imgRes.status}`);
                buffer = Buffer.from(await imgRes.arrayBuffer());
              } else if (Buffer.isBuffer(out)) {
                buffer = out;
              } else {
                throw new Error("sin media");
              }
            } catch (e) {
              errors.push(`OptiShield: ${e.message}`);
            }
          }
          // 4) Último recurso: brat estático (mejor algo que nada)
          if (!buffer) {
            try {
              buffer = await fetchBratImage(text);
              const webp = await bufferToWebpSticker(buffer, { isVideo: false });
              const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
              const finalBuffer = await writeStickerExif(webp, packname, author);
              await sock.sendMessage(from, { sticker: finalBuffer });
              await reactToMessage(sock, msg, "✅");
              await sock.sendMessage(from, { text: "❄ bratv animado no estuvo disponible; envié la versión estática." });
              break;
            } catch (e) {
              errors.push(`brat estático: ${e.message}`);
            }
          }
          if (!buffer) {
            throw new Error(errors.slice(0, 3).join(" | ") || "Sin fuentes de bratv");
          }
          const webp = await bufferToWebpSticker(buffer, { isVideo: true });
          const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
          const finalBuffer = await writeStickerExif(webp, packname, author);
          await sock.sendMessage(from, { sticker: finalBuffer });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en bratv:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `No pude crear el video-sticker bratv.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "emojimix": {
        try {
          const text = args.join(" ").trim();
          if (!text || !text.includes("+")) {
            await sock.sendMessage(from, {
              text: `Ingresa 2 emojis para combinar.\nEj: *${settings.prefix}emojimix 👻+👀*`,
            });
            break;
          }
          const [emoji1, emoji2] = text.split("+").map((e) => e.trim());
          if (!emoji1 || !emoji2) {
            await sock.sendMessage(from, {
              text: `Ingresa 2 emojis separados por "+".\nEj: *${settings.prefix}emojimix 👻+👀*`,
            });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          // Nota: esta key pública de Tenor (Emoji Kitchen) es la que usan la mayoría
          // de bots de WhatsApp/Telegram para esta función; no es una key propia del bot.
          const apiUrl = `https://tenor.googleapis.com/v2/featured?key=AIzaSyAyimkuYQYF_FXVALexPuGQctUWRURdCYQ&contentfilter=high&media_filter=png_transparent&component=proactive&collection=emoji_kitchen_v5&q=${encodeURIComponent(emoji1)}_${encodeURIComponent(emoji2)}`;
          const apiRes = await fetch(apiUrl);
          const data = await apiRes.json();
          if (!data?.results?.length) {
            throw new Error("No se encontró una combinación para esos emojis.");
          }
          const imgRes = await fetch(data.results[0].url);
          const buffer = Buffer.from(await imgRes.arrayBuffer());
          const webp = await bufferToWebpSticker(buffer, { isVideo: false });
          const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
          const finalBuffer = await writeStickerExif(webp, packname, author);
          await sock.sendMessage(from, { sticker: finalBuffer });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en emojimix:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `No pude mezclar esos emojis.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "qc": {
        try {
          const textFinal = (args.join(" ") || getQuotedText(msg)).trim();
          if (!textFinal) {
            await sock.sendMessage(from, {
              text: `Ingresa un texto o responde a un mensaje.\nEj: *${settings.prefix}qc hola mundo*`,
            });
            break;
          }
          if (textFinal.length > 30) {
            await sock.sendMessage(from, { text: "El texto no puede tener más de 30 caracteres." });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const quotedParticipant = getQuotedParticipant(msg);
          const target = quotedParticipant || sender;
          const pp = await sock
            .profilePictureUrl(target, "image")
            .catch(() => "https://telegra.ph/file/24fa902ead26340f3df2c.png");
          const displayName = msg.pushName && !quotedParticipant ? msg.pushName : target.split("@")[0];
          const quoteRes = await fetch("https://bot.lyo.su/quote/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "quote",
              format: "png",
              backgroundColor: "#000000",
              width: 512,
              height: 768,
              scale: 2,
              messages: [
                {
                  entities: [],
                  avatar: true,
                  from: { id: 1, name: displayName, photo: { url: pp } },
                  text: textFinal,
                  replyMessage: {},
                },
              ],
            }),
          });
          const quoteData = await quoteRes.json();
          if (!quoteData?.result?.image) throw new Error("La API de quote-card no devolvió una imagen.");
          const buffer = Buffer.from(quoteData.result.image, "base64");
          const webp = await bufferToWebpSticker(buffer, { isVideo: false });
          const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
          const finalBuffer = await writeStickerExif(webp, packname, author);
          await sock.sendMessage(from, { sticker: finalBuffer });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en qc:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `No pude crear el sticker de cita.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      // ── GRUPOS ────────────────────────────────────────────────────────────────
      case "tagall":
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
            await sock.sendMessage(from, { text: "Solo los admins pueden usar este comando." });
            break;
          }
          await reactToMessage(sock, msg, "📢");
          // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
          const metadata = await groupMetaShared(sock, from);
          const mentions = metadata.participants.map((p) => p.id);
          const text = metadata.participants.map((p, i) => `${i + 1}. @${p.id.split("@")[0]}`).join("\n");
          await sock.sendMessage(from, { text: `*Mención a todos*\n\n${text}`, mentions });
        } catch (error) {
          logError("Error en tagall:", error);
          await sock.sendMessage(from, { text: "No pude ejecutar tagall." });
        }
        break;

      case "abrir":
      case "open":
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden abrir el grupo." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }
          await sock.groupSettingUpdate(from, "not_announcement");
          await reactToMessage(sock, msg, "🔓");
          await sock.sendMessage(from, { text: "🔓 *Grupo abierto.* Todos pueden enviar mensajes." });
        } catch (error) {
          logError("Error al abrir grupo:", error);
          await sock.sendMessage(from, { text: "❌ No pude abrir el grupo." });
        }
        break;

      case "cerrar":
      case "close":
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden cerrar el grupo." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }
          await sock.groupSettingUpdate(from, "announcement");
          await reactToMessage(sock, msg, "🔒");
          await sock.sendMessage(from, { text: "🔒 *Grupo cerrado.* Solo los admins pueden enviar mensajes." });
        } catch (error) {
          logError("Error al cerrar grupo:", error);
          await sock.sendMessage(from, { text: "❌ No pude cerrar el grupo." });
        }
        break;

      case "nsfw": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          // Owners del bot, dueño del socket y administradores del grupo.
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          const canToggleNsfw =
            senderIsOwner ||
            senderIsAdmin ||
            (await isSocketOwner(sock, sender, senderIsOwner, msg, from));
          if (!canToggleNsfw) {
            await sock.sendMessage(from, {
              text: "❌ Solo los *admins del grupo*, *owners* o *admins del bot* pueden activar o desactivar el NSFW.",
            }, { quoted: msg });
            break;
          }
          const cfg = db.getSettings(from) || {};
          const isOn = Boolean(cfg.nsfw);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "enable" || opt === "activar") {
            if (isOn) { await sock.sendMessage(from, { text: "❄️ El contenido *NSFW* ya estaba activado en este grupo." }); break; }
            db.setSettings(from, "nsfw", true);
            await reactToMessage(sock, msg, "🔞");
            await sock.sendMessage(from, {
              text:
                "🔞 *Contenido NSFW activado* para este grupo.\n" +
                "Recuerda: asegúrate de que los miembros sean mayores de edad. Admins del grupo, owners o admins del bot pueden desactivarlo con *!nsfw off*.",
            });
          } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
            if (!isOn) { await sock.sendMessage(from, { text: "❄️ El contenido *NSFW* ya estaba desactivado en este grupo." }); break; }
            db.setSettings(from, "nsfw", false);
            await reactToMessage(sock, msg, "🔞");
            await sock.sendMessage(from, { text: "🔞 *Contenido NSFW desactivado* para este grupo." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}nsfw on* ó *${usedPrefix}nsfw off*\n> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}\n> Admins del grupo, owners o admins del bot pueden cambiarlo.`,
            });
          }
        } catch (error) {
          logError("Error en nsfw:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el estado del NSFW." });
        }
        break;
      }

      case "menu2":
      case "labiblia":
      case "menunsfw": {
        if (isGroup && !isGroupNsfwEnabled(from)) {
          await sock.sendMessage(from, {
            text: `🔞 Activa el NSFW primero: *${usedPrefix}nsfw on* (admins del grupo u owners).`,
          }, { quoted: msg });
          break;
        }
        const nsfwMenu =
          `「 🔞 ${toSansBold("NSFW")} 」\n` +
          `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
          `✦ Requiere *${usedPrefix}nsfw on* (admins del grupo u owners).\n\n` +
          `*Reacciones (menciona o responde):*\n` +
          `▸ \`${usedPrefix}blowjob\`, \`${usedPrefix}bj\`, \`${usedPrefix}mamar\` \`[@user]\` ➜ Hacerle un oral a alguien.\n` +
          `▸ \`${usedPrefix}fuck\`, \`${usedPrefix}coger\` \`[@user]\` ➜ Cogerse a alguien.\n` +
          `▸ \`${usedPrefix}anal\` \`[@user]\` ➜ Hacerle un anal a alguien.\n` +
          `▸ \`${usedPrefix}spank\`, \`${usedPrefix}nalgada\` \`[@user]\` ➜ Darle una nalgada a alguien.\n` +
          `▸ \`${usedPrefix}cum\`, \`${usedPrefix}eyacular\` \`[@user]\` ➜ Eyacular sobre alguien.\n` +
          `▸ \`${usedPrefix}cumshot\` \`[@user]\` ➜ Hacerle un cumshot a alguien.\n` +
          `▸ \`${usedPrefix}cummouth\` \`[@user]\` ➜ Correrle en la boca a alguien.\n` +
          `▸ \`${usedPrefix}yuri\`, \`${usedPrefix}tijeras\` \`[@user]\` ➜ Hacer tijeras con alguien.\n` +
          `▸ \`${usedPrefix}sixnine\`, \`${usedPrefix}69\` \`[@user]\` ➜ Hacer un 69 con alguien.\n` +
          `▸ \`${usedPrefix}boobjob\`, \`${usedPrefix}rusa\` \`[@user]\` ➜ Hacerle una rusa a alguien.\n` +
          `▸ \`${usedPrefix}footjob\` \`[@user]\` ➜ Hacerle un footjob a alguien.\n` +
          `▸ \`${usedPrefix}handjob\` \`[@user]\` ➜ Hacerle una paja a alguien.\n` +
          `▸ \`${usedPrefix}grope\` \`[@user]\` ➜ Manosear a alguien.\n` +
          `▸ \`${usedPrefix}grabboobs\` \`[@user]\` ➜ Agarrarle las tetas a alguien.\n` +
          `▸ \`${usedPrefix}suckboobs\`, \`${usedPrefix}chupartetas\` \`[@user]\` ➜ Chuparle las tetas a alguien.\n` +
          `▸ \`${usedPrefix}lickass\`, \`${usedPrefix}lamercullo\` \`[@user]\` ➜ Lamerle el culo a alguien.\n` +
          `▸ \`${usedPrefix}lickdick\`, \`${usedPrefix}lamerpolla\` \`[@user]\` ➜ Lamerle la polla a alguien.\n` +
          `▸ \`${usedPrefix}lickpussy\` \`[@user]\` ➜ Lamerle el coño a alguien.\n` +
          `▸ \`${usedPrefix}undress\`, \`${usedPrefix}encuerar\` \`[@user]\` ➜ Desvestir a alguien.\n` +
          `▸ \`${usedPrefix}nsfwsolo\`, \`${usedPrefix}fap\`, \`${usedPrefix}paja\` ➜ Tocarse (sin mención).\n` +
          `▸ \`${usedPrefix}nsfwneko\`, \`${usedPrefix}nekon\` ➜ Enviar una neko NSFW (sin mención).\n\n` +
          `*Búsqueda de imágenes:*\n` +
          `▸ \`${usedPrefix}r34\`, \`${usedPrefix}rule34\`, \`${usedPrefix}rule\` \`<tag>\` ➜ Buscar imagen NSFW en Rule34.\n` +
          `▸ \`${usedPrefix}r34vid\` \`<tag>\` ➜ Buscar video NSFW en Rule34.\n` +
          `▸ \`${usedPrefix}gelbooru\`, \`${usedPrefix}gbooru\` \`<tag>\` ➜ Buscar imagen NSFW en Gelbooru.\n` +
          `▸ \`${usedPrefix}danbooru\`, \`${usedPrefix}dbooru\` \`<tag>\` ➜ Buscar imagen NSFW en Danbooru.\n`;
        await sock.sendMessage(from, { text: nsfwMenu }, { quoted: msg });
        break;
      }

      case "r34":
      case "rule34":
      case "r34vid":
      case "rule":
      case "gelbooru":
      case "gbooru":
      case "danbooru":
      case "dbooru": {
        if (isGroup && !isGroupNsfwEnabled(from)) {
          await sock.sendMessage(from, {
            text: `🔞 Activa el NSFW primero: *${usedPrefix}nsfw on* (admins del grupo u owners).`,
          }, { quoted: msg });
          break;
        }
        if (!isGroup && !senderIsOwner) {
          await sock.sendMessage(from, { text: "🔞 Este comando está pensado para grupos con NSFW activo." }, { quoted: msg });
          break;
        }
        const tagQuery = (args.join(" ").trim() || "").replace(/\s+/g, "_");
        if (!tagQuery) {
          await sock.sendMessage(from, {
            text: `《✧》 Debes especificar tags.\nEj: *${usedPrefix}${command} neko*`,
          }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "🔍");
        try {
          let mediaUrl = null;
          const wantVideo = ["r34vid", "rule34vid", "rulevid"].includes(command);
          if (["r34", "rule34", "rule", "r34vid"].includes(command)) {
            mediaUrl = await fetchRule34Media(tagQuery, {
              videosOnly: wantVideo,
              imagesOnly: !wantVideo,
            });
          } else if (["gelbooru", "gbooru"].includes(command)) {
            mediaUrl = await fetchGelbooruMedia(tagQuery);
          } else {
            try {
              mediaUrl = await fetchDanbooruMedia(tagQuery);
            } catch (e) {
              logError("danbooru fallback:", e);
            }
          }
          if (!mediaUrl) mediaUrl = await fetchNekosApiExplicit();
          if (!mediaUrl) throw new Error(`No se encontraron resultados para ${tagQuery}`);

          const isVid = /\.mp4(\?|$)/i.test(mediaUrl);
          const caption = `🔞 *${command}* · \`${tagQuery}\``;
          if (isVid) {
            await sock.sendMessage(from, { video: { url: mediaUrl }, caption, mimetype: "video/mp4" }, { quoted: msg });
          } else {
            await sock.sendMessage(from, { image: { url: mediaUrl }, caption }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError(`Error en ${command}:`, error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude buscar *${tagQuery}*.\n_${String(error.message).slice(0, 300)}_`,
          }, { quoted: msg });
        }
        break;
      }


      // ── Comandos nuevos: utils / fun / premium owner ─────────────────────────
      // v2.6.205 · !calc/!calcular/!calculadora → plugins/calc.js (este case lo tapaba).

      case "dado":
      case "dados":
      case "dice": {
        // !dado | !dado 20 | !dados 2d6
        let textArg = args.join("").toLowerCase() || "1d6";
        let n = 1, faces = 6;
        const m = textArg.match(/^(\d+)?d(\d+)$/i) || textArg.match(/^(\d+)$/);
        if (m) {
          if (m[2]) { n = Math.min(10, Math.max(1, parseInt(m[1] || "1", 10))); faces = Math.min(100, Math.max(2, parseInt(m[2], 10))); }
          else { faces = Math.min(100, Math.max(2, parseInt(m[1], 10))); n = 1; }
        }
        const rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * faces));
        const total = rolls.reduce((a, b) => a + b, 0);
        await sock.sendMessage(from, {
          text: `🎲 *${n}d${faces}*\n▸ Resultados: ${rolls.join(", ")}\n▸ Total: *${total}*`,
        }, { quoted: msg });
        break;
      }

      case "verdad": {
        const q = VERDAD_LIST[Math.floor(Math.random() * VERDAD_LIST.length)];
        await sock.sendMessage(from, { text: `🗣️ *Verdad*\n${q}` }, { quoted: msg });
        break;
      }
      case "reto": {
        const q = RETO_LIST[Math.floor(Math.random() * RETO_LIST.length)];
        await sock.sendMessage(from, { text: `🔥 *Reto*\n${q}` }, { quoted: msg });
        break;
      }
      case "8ball":
      case "bola8":
      case "pregunta": {
        const q = args.join(" ").trim() || getQuotedText(msg) || "";
        if (!q) {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}8ball ¿voy a ganar?*` }, { quoted: msg });
          break;
        }
        const a = BOLA8[Math.floor(Math.random() * BOLA8.length)];
        await sock.sendMessage(from, { text: `🎱 *${q}*\n> ${a}` }, { quoted: msg });
        break;
      }

      case "gay":
      case "gayrate": {
        const target = getMentionedJid(msg) || getQuotedParticipant(msg) || sender;
        const pct = ratePercent(target, "gay", "gay");
        await sock.sendMessage(from, {
          text: `🏳️‍🌈 @${String(target).split("@")[0]} es *${pct}%* gay\n${rateBar(pct)}`,
          mentions: [target],
        }, { quoted: msg });
        break;
      }
      case "amor":
      case "shipo":
      case "love": {
        const t1 = getMentionedJid(msg) || sender;
        // segunda mención si hay
        const ctx = getCtxInfo(msg);
        const mentions = (ctx?.mentionedJid || []).filter(Boolean);
        const t2 = mentions[1] || mentions[0] || getQuotedParticipant(msg) || sender;
        const a = mentions[0] || t1;
        const b = (mentions[1] || (mentions[0] && getQuotedParticipant(msg)) || t2);
        const left = a;
        const right = b === a ? (getQuotedParticipant(msg) || sender) : b;
        const pct = ratePercent(left, right, "amor");
        await sock.sendMessage(from, {
          text:
            `💘 *@${String(left).split("@")[0]}* + *@${String(right).split("@")[0]}*\n` +
            `Compatibilidad: *${pct}%*\n${rateBar(pct)}`,
          mentions: [left, right],
        }, { quoted: msg });
        break;
      }

      case "voz":
      case "habla":
      case "saytts": {
        // !voz [lang] <texto> — lang opcional (es, en, ja, pt…)
        // v2.6.71: parseVozArgs solo acepta códigos válidos de Google
        // TTS; palabras de dos letras ("ok", "ya", "me"…) son texto en
        // español. Antes se pedía tl=ok y Google respondía HTTP 400.
        const { textToVoiceNote, parseVozArgs } = require("./lib/tts");
        const { lang: ttsLang, text: parsedText } = parseVozArgs(args);
        const ttsText = (parsedText || getQuotedText(msg) || "").trim();
        if (!ttsText) {
          await sock.sendMessage(from, {
            text:
              `🗣️ *Texto a voz*\n` +
              `• *${usedPrefix}voz Hola mundo*\n` +
              `• *${usedPrefix}voz en Hello world*\n` +
              `• *${usedPrefix}voz ja こんにちは*`,
          }, { quoted: msg });
          break;
        }
        try {
          await reactToMessage(sock, msg, "🗣️");
          // v2.6.51 · lib/tts.js: el MP3 se convierte a Opus/OGG antes de
          // mandarlo como nota de voz. WhatsApp no acepta MP3 con ptt:true
          // y el audio llegaba roto en 0:01.
          // v2.6.129: API propia primero (TTS con CDN); Google de respaldo.
          let note = null;
          try {
            const esdeath = require("./lib/esdeath");
            const { mp3ToVoiceNote } = require("./lib/tts");
            const r = await esdeath.tts(ttsText, ttsLang);
            let mp3 = null;
            if (r?.url) {
              const ar = await fetch(r.url, { signal: AbortSignal.timeout(30_000) });
              if (ar.ok) mp3 = Buffer.from(await ar.arrayBuffer());
            } else if (r?.data_uri) {
              mp3 = Buffer.from(String(r.data_uri).split(",")[1] || "", "base64");
            }
            if (mp3?.length) note = await mp3ToVoiceNote(mp3);
          } catch (_) {}
          if (!note) note = await textToVoiceNote(ttsText, ttsLang);
          if (note.kind === "ogg") {
            await sock.sendMessage(from, { audio: note.ogg, mimetype: "audio/ogg; codecs=opus", ptt: true }, { quoted: msg });
          } else {
            // ffmpeg falló: el MP3 va como audio normal (ptt:false), que sí reproduce.
            await sock.sendMessage(from, { audio: note.mp3, mimetype: "audio/mpeg", ptt: false }, { quoted: msg });
          }
        } catch (e) {
          // Al log va el detalle técnico (tl + fragmento saneado del
          // cuerpo HTTP); al usuario, solo el mensaje breve.
          logError("voz:", e?.detail ? new Error(`${e.message} · ${e.detail}`) : e);
          await sock.sendMessage(from, { text: `❌ No pude generar la voz.\n_${e.message}_` }, { quoted: msg });
        }
        break;
      }

      // v2.6.205 · !lyrics/!letra/!letras → plugins/lyrics.js (Altare → LRCLIB → lyrics.ovh, con timeout).

      case "cat":
      case "gato": {
        try {
          await reactToMessage(sock, msg, "🐱");
          const res = await fetch("https://api.thecatapi.com/v1/images/search");
          const data = await res.json();
          const url = data?.[0]?.url;
          if (!url) throw new Error("Sin imagen");
          await sock.sendMessage(from, { image: { url }, caption: "🐱" }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: "❌ No pude traer un gato." }, { quoted: msg });
        }
        break;
      }
      case "dog":
      case "perro": {
        try {
          await reactToMessage(sock, msg, "🐶");
          const res = await fetch("https://dog.ceo/api/breeds/image/random");
          const data = await res.json();
          const url = data?.message;
          if (!url) throw new Error("Sin imagen");
          await sock.sendMessage(from, { image: { url }, caption: "🐶" }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: "❌ No pude traer un perro." }, { quoted: msg });
        }
        break;
      }
      case "fox":
      case "zorro": {
        try {
          await reactToMessage(sock, msg, "🦊");
          const res = await fetch("https://randomfox.ca/floof/");
          const data = await res.json();
          const url = data?.image;
          if (!url) throw new Error("Sin imagen");
          await sock.sendMessage(from, { image: { url }, caption: "🦊" }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: "❌ No pude traer un zorro." }, { quoted: msg });
        }
        break;
      }
      case "meme": {
        try {
          await reactToMessage(sock, msg, "😂");
          const res = await fetch("https://meme-api.com/gimme");
          const data = await res.json();
          const url = data?.url || data?.preview?.slice(-1)?.[0];
          if (!url) throw new Error("Sin meme");
          await sock.sendMessage(from, {
            image: { url },
            caption: `😂 *${data.title || "Meme"}*\nr/${data.subreddit || "memes"}`,
          }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: "❌ No pude traer un meme." }, { quoted: msg });
        }
        break;
      }

      case "topactivos":
      case "activos": {
        // Reutiliza el top de mensajes (más activos)
        if (typeof handleMessageTop === "function") {
          await handleMessageTop(sock, from, msg, args);
        } else {
          await sock.sendMessage(from, { text: `Usa *${usedPrefix}topmensajes*` }, { quoted: msg });
        }
        break;
      }

      case "botinfo":
      case "infobot":
      case "dashboard": {
        const mem = process.memoryUsage();
        const subs = Object.keys(subBots || {});
        const online = subs.filter((n) => subBots[n]?.connected).length;
        const prem = subs.filter((n) => subBots[n]?.premium || (typeof isSubBotPremium === "function" && isSubBotPremium(n))).length;
        const text =
          `📊 *${settings.bot.name} — Panel*\n\n` +
          `▸ Uptime: *${typeof formatUptime === "function" ? formatUptime(process.uptime()) : Math.floor(process.uptime()) + "s"}*\n` +
          `▸ RAM: *${(mem.rss / 1024 / 1024).toFixed(1)} MB*\n` +
          `▸ Sub-bots: *${online}/${subs.length}* online\n` +
          `▸ Premium: *${prem}*\n` +
          `▸ Prefijo: *${settings.prefix || "!"}*\n` +
          `▸ Node: ${process.version}`;
        await sock.sendMessage(from, { text }, { quoted: msg });
        break;
      }

      case "premiumstatus":
      case "mipremium":
      case "mypremium": {
        // Info del sub-bot actual (si se ejecuta en un sub) o del número del usuario
        const sockNum = bareNumber(getBotId(sock));
        const userNum = normalizePhone(bareNumber(msg?.key?.participantPn || msg?.key?.participantAlt || sender));
        const infoSock = getSubBotPremiumInfo(sock);
        const infoUser = getSubBotPremiumInfo(userNum);

        const fmtExp = (ts) => {
          if (!ts) return "Sin expiración (permanente)";
          const left = Number(ts) - Date.now();
          if (left <= 0) return "Expirado";
          const d = Math.floor(left / 86400000);
          const h = Math.floor((left % 86400000) / 3600000);
          return `${new Date(ts).toLocaleDateString()} (quedan ${d}d ${h}h)`;
        };

        let text = `🔥 *Estado Premium*\n\n`;
        if (isSubBotSock(sock)) {
          text +=
            `*Este socket (${sockNum}):*\n` +
            `▸ Premium: *${infoSock.premium ? "Sí 🔥" : "No"}*\n` +
            `▸ Desde: ${infoSock.premiumSince ? new Date(infoSock.premiumSince).toLocaleDateString() : "—"}\n` +
            `▸ Expira: ${fmtExp(infoSock.premiumExpiresAt)}\n` +
            `▸ Invitación: ${infoSock.invite || "—"}\n\n`;
        }
        text +=
          `*Tu número (${userNum}):*\n` +
          `▸ Premium: *${infoUser.premium ? "Sí 🔥" : "No"}*\n` +
          `▸ Expira: ${fmtExp(infoUser.premiumExpiresAt)}\n\n`;

        if (infoSock.premium || infoUser.premium) {
          text += premiumBenefitsText(usedPrefix || settings.prefix);
        } else {
          text += `> El premium lo otorga el *owner principal* con *${settings.prefix}prem <número> [días]*, o canjea un token con *${settings.prefix}canjear XXXX-XXXX* en el PV de tu sub-bot.`;
        }

        await sock.sendMessage(from, { text }, { quoted: msg });
        break;
      }

      case "setpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, { text: "🚫 Solo el *owner principal* puede dar premium." }, { quoted: msg });
          break;
        }
        // Acepta: número escrito, @mención o responder al mensaje del usuario
        const { num, fromMentionOrQuote, unresolved } = await resolveTargetPhone(sock, from, msg, args);
        // Si hay mención/cita, args[0] es días; si no, args[1] es días
        const daysArg = fromMentionOrQuote
          ? (args[0] !== undefined ? parseInt(args[0], 10) : 30)
          : (args[1] !== undefined ? parseInt(args[1], 10) : 30);
        const days = Number.isFinite(daysArg) ? Math.max(0, Math.min(365, daysArg)) : 30;
        if (!num || num.length < 7) {
          if (unresolved) {
            await sock.sendMessage(from, {
              text:
                `⚠️ No pude identificar a quién le quieres dar premium: WhatsApp mandó ese mensaje citado o mencionado como @lid y no pude resolver su número.\n\n` +
                `Prueba mencionando con @ o escribiendo el número:\n` +
                `• *${usedPrefix}setpremium @usuario [días]*\n` +
                `• *${usedPrefix}setpremium <número> [días]*`,
            }, { quoted: msg });
            break;
          }
          await sock.sendMessage(from, {
            text:
              `Usa:\n` +
              `• *${usedPrefix}setpremium <número> [días]*\n` +
              `• *${usedPrefix}setpremium @usuario [días]*\n` +
              `• Responde a un mensaje: *${usedPrefix}setpremium [días]*\n\n` +
              `Ej: *${usedPrefix}setpremium @usuario 30*\n` +
              `> Por defecto: *30 días*. Usa *0* para permanente.\n` +
              `> Si ya tiene premium, *!setpremium* reinicia la fecha desde hoy. Para SUMAR días usa *${usedPrefix}renewprem @usuario 30*.`,
          }, { quoted: msg });
          break;
        }
        markSubBotPremium(num, {
          invite: "MANUAL",
          linkedBy: sender,
          ...(days > 0 ? { days } : { premiumExpiresAt: null }),
        });
        try { require("./lib/premiumHistory").record("otorgado", num, days, days > 0 ? `${days} día(s)` : "permanente", bareNumber(sender)); } catch (_) {}
        await sock.sendMessage(from, {
          text: days > 0
            ? `🔥 *${num}* marcado como *premium* por *${days} día(s)*.`
            : `🔥 *${num}* marcado como *premium* permanente.`,
        }, { quoted: msg });
        break;
      }

      // Owner (Jinn): activar/desactivar límites de features (IA, Pinterest…)
      // en un sub-bot concreto, independiente de si es premium o normal.
      //   !setlimits <número> off  → sin límites
      //   !setlimits <número> on   → límites normales (según premium/normal)
      //   !setlimits <número>      → consulta estado
      case "setlimits":
      case "limites":
      case "limitessub": {
        if (!isPrimaryOwner(sender, settings, msg) && !senderIsOwner) {
          await sock.sendMessage(from, { text: "🚫 Solo el owner puede cambiar los límites de un sub-bot." }, { quoted: msg });
          break;
        }
        const limNum = normalizePhone(args[0] || "");
        const limMode = (args[1] || "").toLowerCase();
        if (!limNum || limNum.length < 7) {
          await sock.sendMessage(from, {
            text:
              `⚙️ *Límites por sub-bot*\n\n` +
              `*${usedPrefix}setlimits <número> off* — quita límites (IA, Pinterest…)\n` +
              `*${usedPrefix}setlimits <número> on* — aplica límites según sea normal/premium\n` +
              `*${usedPrefix}setlimits <número>* — ver estado\n\n` +
              `Ej: *${usedPrefix}setlimits 521XXXXXXXX off*`,
          }, { quoted: msg });
          break;
        }

        if (!limMode || limMode === "status" || limMode === "estado") {
          const noLim = subBotHasNoLimits(limNum);
          const prem = isSubBotPremium(limNum);
          await sock.sendMessage(from, {
            text:
              `⚙️ *Límites — ${limNum}*\n\n` +
              `▸ Tipo: ${prem ? "Premium 🔥" : "Normal"}\n` +
              `▸ Límites de features: *${noLim ? "DESACTIVADOS (sin cuota)" : "ACTIVOS"}*\n\n` +
              (noLim
                ? `> Este sub-bot no tiene tope de IA/Pinterest aunque sea normal.`
                : `> Se aplican las reglas normales (normal limitado / premium ilimitado).`),
          }, { quoted: msg });
          break;
        }

        if (["off", "no", "sin", "disable", "disabled", "0", "false"].includes(limMode)) {
          setSubBotNoLimits(limNum, true);
          await sock.sendMessage(from, {
            text: `✅ Límites *desactivados* en *${limNum}*.\n> IA, Pinterest y features similares quedan *sin cuota* en ese sub-bot.`,
          }, { quoted: msg });
          break;
        }
        if (["on", "si", "sí", "yes", "enable", "enabled", "1", "true"].includes(limMode)) {
          setSubBotNoLimits(limNum, false);
          const prem = isSubBotPremium(limNum);
          await sock.sendMessage(from, {
            text:
              `✅ Límites *reactivados* en *${limNum}*.\n` +
              (prem
                ? `> Es premium 🔥 → sigue ilimitado en IA, con cooldown corto.`
                : `> Es normal → aplica cuota diaria y cooldowns.`),
          }, { quoted: msg });
          break;
        }

        await sock.sendMessage(from, {
          text: `Usa: *${usedPrefix}setlimits ${limNum} on|off*\nO sin segundo argumento para ver el estado.`,
        }, { quoted: msg });
        break;
      }

      case "delpremiumbot":
      // Quita el premium a TODOS los sub-bots. No toca sesiones ni vinculación:
      // siguen conectados como sub-bots normales.
      case "unpremiumall":
      case "quitarpremiums":
      case "resetpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, { text: "🚫 Solo el *owner principal* puede quitar premium." }, { quoted: msg });
          break;
        }
        // Premiums existentes: los guardados en disco + los que estén en memoria
        const premJids = new Set();
        try {
          const all = db.readAll() || {};
          for (const [jid, cfg] of Object.entries(all)) {
            if (cfg && (cfg.premium === true || cfg.premiumExpiresAt || cfg.premiumSince)) premJids.add(jid);
          }
        } catch (e) { logError("unpremiumall: leyendo db", e); }
        for (const [n, entry] of Object.entries(subBots)) {
          if (entry?.premium) premJids.add(`${bareNumber(entry.realNumber || n)}@s.whatsapp.net`);
        }

        if (String(args[0] || "").toLowerCase() !== "confirmar") {
          await sock.sendMessage(from, {
            text:
              `⚠️ *Quitar premium a todos*\n\n` +
              `Sub-bots con premium actualmente: *${premJids.size}*\n` +
              `Seguirán vinculados y conectados como sub-bots *normales* (no se borran sesiones).\n\n` +
              `Para confirmar usa:\n*${usedPrefix + command} confirmar*`,
          }, { quoted: msg });
          break;
        }

        let cleared = 0;
        for (const jid of premJids) {
          try {
            db.setSettings(jid, "premium", false);
            for (const k of ["premiumExpiresAt", "premiumSince", "premiumInvite", "premiumWarned1", "premiumWarned3", "premiumWarned7", "premiumExpiredNotified"]) {
              db.setSettings(jid, k, null);
            }
            cleared++;
          } catch (e) { logError(`unpremiumall: ${jid}`, e); }
        }
        for (const entry of Object.values(subBots)) {
          if (!entry) continue;
          entry.premium = false;
          entry.premiumExpiresAt = null;
          entry.premiumSince = null;
          entry.premiumInvite = null;
          entry.invite = null;
        }
        await reactToMessage(sock, msg, "✅");
        await sock.sendMessage(from, {
          text:
            `✅ Premium eliminado de *${cleared}* sub-bot${cleared === 1 ? "" : "s"}.\n` +
            `> Siguen vinculados como sub-bots normales. Para volver a darlo: *${usedPrefix}prem <número> [días]*.`,
        }, { quoted: msg });
        break;
      }

      // v2.6.222 · Alias en español/cortos. (delpremium NO: ese revoca tokens.)
      case "unsetpremium":
      case "quitarpremium":
      case "quitarprem":
      case "sacarpremium":
      case "delprem":
      case "unprem":
      case "removeprem":
      case "removepremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, { text: "🚫 Solo el *owner principal* puede quitar premium." }, { quoted: msg });
          break;
        }
        // Acepta: número escrito, @mención o responder al mensaje del usuario
        const { num, unresolved } = await resolveTargetPhone(sock, from, msg, args);
        if (!num || num.length < 7) {
          if (unresolved) {
            await sock.sendMessage(from, {
              text:
                `⚠️ No pude identificar a quién le quieres quitar el premium: WhatsApp mandó ese mensaje citado o mencionado como @lid y no pude resolver su número.\n\n` +
                `Prueba mencionando con @ o escribiendo el número:\n` +
                `• *${usedPrefix}unsetpremium @usuario*\n` +
                `• *${usedPrefix}unsetpremium <número>*`,
            }, { quoted: msg });
            break;
          }
          await sock.sendMessage(from, {
            text:
              `Usa:\n` +
              `• *${usedPrefix}unsetpremium <número>*\n` +
              `• *${usedPrefix}unsetpremium @usuario*\n` +
              `• Responde a un mensaje: *${usedPrefix}unsetpremium*`,
          }, { quoted: msg });
          break;
        }
        try {
          // v2.6.222 · Primero mira si de verdad tenía premium (vigente o
          // vencido sin limpiar) para no decir "quitado" en falso.
          const before = (() => { try { return getSubBotPremiumInfo(num); } catch (_) { return null; } })();
          let rawHad = false;
          try {
            const sdb = db.getSettings(`${num}@s.whatsapp.net`) || {};
            rawHad = Boolean(sdb.premium) || Object.values(subBots).some((e) => e && e.premium && (bareNumber(e.realNumber || "") === num)) || Boolean(subBots[num]?.premium);
            const map = typeof loadPremiumSubbots === "function" ? loadPremiumSubbots() : {};
            if (map && map[num]) rawHad = true;
          } catch (_) {}
          const active = Boolean(before?.premium);
          if (!active && !rawHad) {
            await sock.sendMessage(from, {
              text: `ℹ️ *${num}* no tenía premium. No cambié nada.\n> Para darlo: *${usedPrefix}prem ${num} [días]*`,
            }, { quoted: msg });
            break;
          }
          // v2.6.54 · Limpieza centralizada (memoria + disco + mapa legacy).
          clearSubBotPremium(num);
          try { require("./lib/premiumHistory").record("quitado", num, null, "", bareNumber(sender)); } catch (_) {}
          const fmtD = (t) => { try { return new Date(Number(t)).toLocaleDateString("es", { day: "2-digit", month: "short", year: "numeric" }); } catch (_) { return null; } };
          const connected = Object.prototype.hasOwnProperty.call(subBots, num) || Object.values(subBots).some((e) => e && bareNumber(e.realNumber || "") === num);
          const lines = [`✅ *Premium quitado* de *${num}*`];
          if (!active) lines.push(`> ○ Ya estaba vencido; limpié lo que quedaba.`);
          else if (before?.premiumExpiresAt) lines.push(`> ○ Vencía » *${fmtD(before.premiumExpiresAt)}*`);
          else lines.push(`> ○ Era » *permanente*`);
          if (before?.premiumSince) lines.push(`> ○ Lo tenía desde » *${fmtD(before.premiumSince)}*`);
          lines.push(connected
            ? `> ○ Sigue conectado como sub-bot *normal* (sin borrar sesión). Pierde lo premium al instante.`
            : `> ○ No está conectado ahora; cuando vuelva será sub-bot normal.`);
          try { await reactToMessage(sock, msg, "✅"); } catch (_) {}
          await sock.sendMessage(from, { text: lines.join("\n") }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: `❌ ${e.message}` }, { quoted: msg });
        }
        break;
      }

      // v2.6.20: historial de movimientos de premium (solo Jinn).
      // Lee data/premium-history.json (lo escriben !prem, !setpremium,
      // !renewprem y !unsetpremium). Solo lectura, no toca nada.
      case "premhistory":
      case "historialprem":
      case "historialpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* puede ver el historial de premium.",
          }, { quoted: msg });
          break;
        }
        let events = [];
        try { events = require("./lib/premiumHistory").list(15); } catch (_) { events = []; }
        if (!events.length) {
          await sock.sendMessage(from, { text: "📜 No hay movimientos de premium registrados todavía." }, { quoted: msg });
          break;
        }
        const icon = { otorgado: "🔥", renovado: "🔄", quitado: "🚫", transferido: "🔀" };
        const lines = events.map((e) => {
          const when = new Date(e.at).toLocaleString();
          const days = e.days ? ` (${e.days} día${e.days === 1 ? "" : "s"})` : "";
          const detail = e.detail ? ` — ${e.detail}` : "";
          return `${icon[e.action] || "•"} ${when} · *${e.num}* · ${e.action}${days}${detail}`;
        });
        await sock.sendMessage(from, {
          text: `📜 *Historial de premium* (últimos ${events.length})\n\n` + lines.join("\n"),
        }, { quoted: msg });
        break;
      }

      case "antistatus": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Solo en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
            await sock.sendMessage(from, { text: "❌ Solo admins del grupo u owners." }, { quoted: msg });
            break;
          }
          const cfg = db.getSettings(from) || {};
          const isOn = Boolean(cfg.antiStatus);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "activar" || opt === "enable") {
            db.setSettings(from, "antiStatus", true);
            await sock.sendMessage(from, { text: "🚫 *Anti-status activado.* Se borrarán las menciones de estados." }, { quoted: msg });
          } else if (opt === "off" || opt === "desactivar" || opt === "disable") {
            db.setSettings(from, "antiStatus", false);
            await sock.sendMessage(from, { text: "✅ *Anti-status desactivado.*" }, { quoted: msg });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}antistatus on|off*\n> Estado: ${isOn ? "Activado ✅" : "Desactivado ❌"}`,
            }, { quoted: msg });
          }
        } catch (error) {
          logError("Error en antistatus:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar anti-status." }, { quoted: msg });
        }
        break;
      }

      case "inspect":
      case "inspeccionar": {
        await handleInspectLink(sock, from, msg, args.join(" ") || getQuotedText(msg) || "");
        break;
      }

      case "suggest":
      case "sugerir":
      case "sugerencia": {
        const textSug = (args.join(" ") || getQuotedText(msg) || "").trim();
        if (!textSug) {
          await sock.sendMessage(from, {
            text: `Usa: *${usedPrefix}suggest <texto>*\nEnvía una sugerencia al owner.`,
          }, { quoted: msg });
          break;
        }
        try {
          const owners = [
            settings.bot.ownerNumber,
          ].filter(Boolean).map((n) => `${String(n).replace(/\D/g, "")}@s.whatsapp.net`);
          const payload =
            `💡 *Nueva sugerencia*\n` +
            `De: @${String(sender).split("@")[0]}\n` +
            `Chat: ${from}\n\n` +
            textSug.slice(0, 1500);
          for (const oj of owners) {
            try {
              await sock.sendMessage(oj, { text: payload, mentions: [sender] });
            } catch {}
          }
          await sock.sendMessage(from, {
            text: "✅ Gracias. Tu sugerencia fue enviada al staff.",
          }, { quoted: msg });
        } catch (error) {
          logError("Error en suggest:", error);
          await sock.sendMessage(from, { text: "❌ No pude enviar la sugerencia." }, { quoted: msg });
        }
        break;
      }

      case "bass":
      case "nightcore":
      case "slow":
      case "fast":
      case "reverse":
      case "robot": {
        try {
          const effect = command === "bass" || command === "nightcore" || command === "slow"
            || command === "fast" || command === "reverse" || command === "robot"
            ? command
            : "bass";
          let buffer = await downloadQuotedAudio(msg);
          if (!buffer) {
            // audio adjunto en el mismo mensaje
            const audioMsg = msg.message?.audioMessage;
            if (audioMsg) {
              buffer = await downloadMediaMessage(msg, "buffer", {}, {});
            }
          }
          if (!buffer) {
            await sock.sendMessage(from, {
              text: `☆ Responde a un *audio* o *nota de voz* con *${usedPrefix}${command}*`,
            }, { quoted: msg });
            break;
          }
          await reactToMessage(sock, msg, "🎧");
          const out = await applyAudioEffect(buffer, effect);
          await sock.sendMessage(from, {
            audio: out,
            mimetype: "audio/mpeg",
            ptt: false,
          }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError(`Error en ${command}:`, error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude aplicar el efecto *${command}*.\n_${String(error.message).slice(0, 200)}_`,
          }, { quoted: msg });
        }
        break;
      }

      case "toaudio":
      case "tomp3":
      case "extraeraudio":
      case "extractaudio":
      case "getaudio":
      case "sacaraudio": {
        // Extrae el audio de un video (respondido o adjunto) y lo envía como MP3.
        // Uso: responde a un video con !tomp3
        //      !tomp3 ptt  → lo manda como nota de voz
        try {
          const quoted = getCtxInfo(msg)?.quotedMessage;
          const videoMsg =
            quoted?.videoMessage ||
            msg.message?.videoMessage ||
            // Algunos envían video como documento
            (quoted?.documentMessage?.mimetype?.startsWith("video/")
              ? quoted.documentMessage
              : null) ||
            (msg.message?.documentMessage?.mimetype?.startsWith("video/")
              ? msg.message.documentMessage
              : null);

          if (!videoMsg) {
            await sock.sendMessage(from, {
              text:
                `🎵 *Extraer audio*\n\n` +
                `Responde a un *video* con:\n` +
                `• *${usedPrefix}tomp3* — audio normal\n` +
                `• *${usedPrefix}tomp3 ptt* — nota de voz\n\n` +
                `_También: ${usedPrefix}toaudio · ${usedPrefix}extraeraudio_`,
            }, { quoted: msg });
            break;
          }

          const asPtt = args.some((a) =>
            ["ptt", "vn", "nota", "voice", "voz"].includes(String(a).toLowerCase())
          );

          await reactToMessage(sock, msg, "🎵");
          await sock.sendMessage(from, {
            text: "⏳ Extrayendo audio del video…",
          }, { quoted: msg });

          const ctxInfo = getCtxInfo(msg);
          const target = quoted
            ? {
                key: {
                  remoteJid: msg.key.remoteJid,
                  id: ctxInfo?.stanzaId,
                  fromMe: Boolean(ctxInfo?.participant && ctxInfo.participant === sock.user?.id),
                  participant: ctxInfo?.participant,
                },
                message: quoted,
              }
            : msg;

          let buffer;
          try {
            buffer = await downloadMediaMessage(
              target,
              "buffer",
              {},
              { reuploadRequest: sock.updateMediaMessage || sock.reuploadRequest }
            );
          } catch (dlErr) {
            // Fallback: baixar por stream de Baileys
            const { downloadContentFromMessage } = require("@whiskeysockets/baileys");
            const mediaType = quoted?.videoMessage || msg.message?.videoMessage
              ? "video"
              : "document";
            const stream = await downloadContentFromMessage(videoMsg, mediaType);
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            buffer = Buffer.concat(chunks);
          }

          if (!buffer || buffer.length < 100) {
            throw new Error("No se pudo descargar el video (vacío o muy corto).");
          }

          // Límite razonable (~80 MB de video)
          if (buffer.length > 80 * 1024 * 1024) {
            throw new Error("El video es demasiado pesado (máx. ~80 MB).");
          }

          const tempDir = path.join(process.cwd(), "temp_audio");
          if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
          const id = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
          const inPath = path.join(tempDir, `${id}.mp4`);
          const outPath = path.join(tempDir, `${id}.mp3`);
          fs.writeFileSync(inPath, buffer);

          try {
            // -vn: sin video | libmp3lame | calidad decente, tamaño moderado
            await runFfmpeg([
              "-y",
              "-i", inPath,
              "-vn",
              "-acodec", "libmp3lame",
              "-q:a", "3",
              "-ar", "44100",
              "-ac", "2",
              outPath,
            ]);
            if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 100) {
              throw new Error("ffmpeg no generó el MP3 (¿el video no tiene pista de audio?).");
            }
            const out = fs.readFileSync(outPath);
            const sizeMb = (out.length / (1024 * 1024)).toFixed(2);
            await sock.sendMessage(
              from,
              {
                audio: out,
                mimetype: "audio/mpeg",
                ptt: asPtt,
                fileName: `audio_${id}.mp3`,
              },
              { quoted: msg }
            );
            await sock.sendMessage(from, {
              text: `✅ Audio extraído (${sizeMb} MB)${asPtt ? " · nota de voz" : ""}`,
            }, { quoted: msg });
            await reactToMessage(sock, msg, "✅");
          } finally {
            try { fs.unlinkSync(inPath); } catch {}
            try { fs.unlinkSync(outPath); } catch {}
          }
        } catch (error) {
          logError("Error en toaudio:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text:
              `❌ No pude extraer el audio.\n` +
              `_${String(error.message).slice(0, 250)}_\n\n` +
              `Asegúrate de *responder* a un video (no solo enviarlo sin quote).`,
          }, { quoted: msg });
        }
        break;
      }

      case "gacha":
      case "economia":
      case "economy": {
        // v2.6.144 · Toggle por grupo (idea de Jenny), patrón antilink.
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const isGacha = command === "gacha";
          const key = isGacha ? "gachaOff" : "economyOff";
          const label = isGacha ? "Gacha 📜" : "Economía 💰";
          const cfg = db.getSettings(from) || {};
          const isOff = Boolean(cfg[key]);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "off" || opt === "disable" || opt === "desactivar" || opt === "apagar") {
            if (isOff) { await sock.sendMessage(from, { text: `☆彡 *${label}* ya estaba desactivado en este grupo.` }); break; }
            db.setSettings(from, key, true);
            await reactToMessage(sock, msg, "🔕");
            await sock.sendMessage(from, { text: `🔕 *${label} desactivado* en este grupo. Los demás grupos y el privado no se afectan. Reactivar: *${usedPrefix}${command} on*` });
          } else if (opt === "on" || opt === "enable" || opt === "activar" || opt === "encender") {
            if (!isOff) { await sock.sendMessage(from, { text: `☆彡 *${label}* ya estaba activado en este grupo.` }); break; }
            db.setSettings(from, key, false);
            await reactToMessage(sock, msg, "🔔");
            await sock.sendMessage(from, { text: `🔔 *${label} activado* en este grupo.` });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}${command} on* ó *${usedPrefix}${command} off*\n> Estado actual en este grupo: ${isOff ? "Desactivado ❌" : "Activado ✅"}`,
            });
          }
        } catch (error) {
          logError("Error en toggle gacha/economia:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el estado." });
        }
        break;
      }

      case "antilink": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const cfg = db.getSettings(from) || {};
          const isOn = cfg.antiLink !== undefined ? Boolean(cfg.antiLink) : Boolean(settings.groups?.antiLink);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "enable" || opt === "activar") {
            if (isOn) { await sock.sendMessage(from, { text: "☆彡 El *Anti-link* ya estaba activado en este grupo." }); break; }
            db.setSettings(from, "antiLink", true);
            await reactToMessage(sock, msg, "🔗");
            await sock.sendMessage(from, { text: "🔗 *Anti-link activado.* Quien envíe enlaces será expulsado (los admins y el owner están exentos)." });
          } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
            if (!isOn) { await sock.sendMessage(from, { text: "☆彡 El *Anti-link* ya estaba desactivado en este grupo." }); break; }
            db.setSettings(from, "antiLink", false);
            await reactToMessage(sock, msg, "🔗");
            await sock.sendMessage(from, { text: "⛓️‍💥 *Anti-link desactivado* para este grupo." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}antilink on* ó *${usedPrefix}antilink off*\n> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}`,
            });
          }
        } catch (error) {
          logError("Error en antilink:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el estado del Anti-link." });
        }
        break;
      }

      case "setwelcome":
      case "setbienvenida": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          // v2.6.62 · texto crudo: conserva saltos de línea y Unicode tal cual
          // (args.join(" ") los destruía y la ficha salía toda corrida).
          const text = extractRawCommandText(body, usedPrefix);
          const cfg = db.getSettings(from) || {};

          if (!text) {
            await sock.sendMessage(from, {
              text:
                `✿ *Mensaje de bienvenida de este grupo*\n\n` +
                `${cfg.welcomeMsg ? cfg.welcomeMsg : "_(usando el mensaje por defecto del bot)_"}\n\n` +
                `🏷️ Cambiarlo › *${usedPrefix}setwelcome <mensaje>*\n` +
                `🏷️ Variables › *{user}* *{usuario}* *{grupo}* *{desc}* *{members}* *{miembros}* *{time}* *{hora}*\n` +
                `🏷️ Volver al mensaje por defecto › *${usedPrefix}setwelcome reset*`,
            });
            break;
          }

          if (["reset", "borrar", "clear", "default"].includes(text.toLowerCase())) {
            db.setSettings(from, "welcomeMsg", null);
            await reactToMessage(sock, msg, "✅");
            await sock.sendMessage(from, { text: "✅ Se restauró el mensaje de bienvenida por defecto de este grupo." });
            break;
          }

          db.setSettings(from, "welcomeMsg", text);
          await reactToMessage(sock, msg, "✅");
          const preview = applyGroupMsgTemplate(text, { tag: `@${sender.split("@")[0]}`, groupName: "Este grupo", desc: "Descripción", members: "?" });
          await sock.sendMessage(from, {
            text: `✅ *Mensaje de bienvenida actualizado.*\n\n*Vista previa:*\n${preview}`,
            mentions: [sender],
          });
        } catch (error) {
          logError("Error en setwelcome:", error);
          await sock.sendMessage(from, { text: "❌ No pude actualizar el mensaje de bienvenida." });
        }
        break;
      }

      case "setgoodbye":
      case "setdespedida": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
            await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." });
            break;
          }
          // v2.6.62 · texto crudo multilínea (ver setwelcome).
          const textGb = extractRawCommandText(body, usedPrefix);
          const cfg = db.getSettings(from) || {};
          if (!textGb) {
            await sock.sendMessage(from, {
              text:
                `✿ *Mensaje de despedida de este grupo*\n\n` +
                `${cfg.goodbyeMsg ? cfg.goodbyeMsg : "_(usando el mensaje por defecto del bot)_"}\n\n` +
                `🏷️ Cambiarlo › *${usedPrefix}setgoodbye <mensaje>*\n` +
                `🏷️ Variables › *{user}* *{grupo}* *{desc}* *{members}* *{time}*\n` +
                `🏷️ Reset › *${usedPrefix}setgoodbye reset*`,
            });
            break;
          }
          if (["reset", "borrar", "clear", "default"].includes(textGb.toLowerCase())) {
            db.setSettings(from, "goodbyeMsg", null);
            await reactToMessage(sock, msg, "✅");
            await sock.sendMessage(from, { text: "✅ Se restauró el mensaje de despedida por defecto." });
            break;
          }
          db.setSettings(from, "goodbyeMsg", textGb);
          await reactToMessage(sock, msg, "✅");
          const preview = applyGroupMsgTemplate(textGb, {
            tag: `@${sender.split("@")[0]}`,
            groupName: "Este grupo",
            desc: "Descripción del grupo",
            members: "?",
          });
          await sock.sendMessage(from, {
            text: `✅ *Mensaje de despedida actualizado.*\n\n*Vista previa:*\n${preview}`,
            mentions: [sender],
          });
        } catch (error) {
          logError("Error en setgoodbye:", error);
          await sock.sendMessage(from, { text: "❌ No pude actualizar el mensaje de despedida." });
        }
        break;
      }

      case "welcome":
      case "bienvenida": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const cfg = db.getSettings(from) || {};
          const isOn = cfg.welcome !== undefined ? Boolean(cfg.welcome) : Boolean(settings.groups?.welcome);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "enable" || opt === "activar") {
            if (isOn) { await sock.sendMessage(from, { text: "☆彡 La bienvenida ya estaba activada en este grupo." }); break; }
            db.setSettings(from, "welcome", true);
            await reactToMessage(sock, msg, "✅");
            await sock.sendMessage(from, { text: "✅ *Bienvenida activada* en este grupo." });
          } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
            if (!isOn) { await sock.sendMessage(from, { text: "☆彡 La bienvenida ya estaba desactivada en este grupo." }); break; }
            db.setSettings(from, "welcome", false);
            await reactToMessage(sock, msg, "🔴");
            await sock.sendMessage(from, { text: "🔴 *Bienvenida desactivada* en este grupo." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}welcome on* ó *${usedPrefix}welcome off*\n> Estado actual: ${isOn ? "Activada ✅" : "Desactivada ❌"}`,
            });
          }
        } catch (error) {
          logError("Error en welcome:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el estado de la bienvenida." });
        }
        break;
      }

      case "goodbye":
      case "despedida": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const cfg = db.getSettings(from) || {};
          const isOn = cfg.goodbye !== undefined ? Boolean(cfg.goodbye) : Boolean(settings.groups?.goodbye);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "enable" || opt === "activar") {
            if (isOn) { await sock.sendMessage(from, { text: "☆彡 La despedida ya estaba activada en este grupo." }); break; }
            db.setSettings(from, "goodbye", true);
            await reactToMessage(sock, msg, "✅");
            await sock.sendMessage(from, { text: "✅ *Despedida activada* en este grupo." });
          } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
            if (!isOn) { await sock.sendMessage(from, { text: "☆彡 La despedida ya estaba desactivada en este grupo." }); break; }
            db.setSettings(from, "goodbye", false);
            await reactToMessage(sock, msg, "🔴");
            await sock.sendMessage(from, { text: "🔴 *Despedida desactivada* en este grupo." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}goodbye on* ó *${usedPrefix}goodbye off*\n> Estado actual: ${isOn ? "Activada ✅" : "Desactivada ❌"}`,
            });
          }
        } catch (error) {
          logError("Error en goodbye:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el estado de la despedida." });
        }
        break;
      }

      case "soloadmin":
      case "adminonly":
      case "onlyadmin": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const cfg = db.getSettings(from) || {};
          const isOn = Boolean(cfg.adminOnly);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "enable" || opt === "activar") {
            if (isOn) { await sock.sendMessage(from, { text: "☆彡 El modo *Solo Admin* ya estaba activado en este grupo." }); break; }
            db.setSettings(from, "adminOnly", true);
            await reactToMessage(sock, msg, "🛡️");
            await sock.sendMessage(from, { text: "🛡️ *Modo Solo Admin activado.* Solo los admins (y el owner del bot) podrán usar comandos en este grupo." });
          } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
            if (!isOn) { await sock.sendMessage(from, { text: "☆彡 El modo *Solo Admin* ya estaba desactivado en este grupo." }); break; }
            db.setSettings(from, "adminOnly", false);
            await reactToMessage(sock, msg, "🛡️");
            await sock.sendMessage(from, { text: "🛡️ *Modo Solo Admin desactivado.* Todos pueden volver a usar comandos." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}soloadmin on* ó *${usedPrefix}soloadmin off*\n> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}`,
            });
          }
        } catch (error) {
          
        logError("Error en soloadmin:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el estado del modo Solo Admin." });
        }
        break;
      }

      case "alerts":
      case "alertas": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const cfg = db.getSettings(from) || {};
          const isOn = Boolean(cfg.groupAlerts);
          const opt = (args[0] || "").toLowerCase();
          if (opt === "on" || opt === "enable" || opt === "activar") {
            if (isOn) { await sock.sendMessage(from, { text: "☆ Las *alertas* ya estaban activadas." }); break; }
            db.setSettings(from, "groupAlerts", true);
            await sock.sendMessage(from, { text: "🔔 *Alertas activadas.* Avisaré cambios de nombre, descripción, foto y ajustes del grupo." });
          } else if (opt === "off" || opt === "disable" || opt === "desactivar") {
            if (!isOn) { await sock.sendMessage(from, { text: "☆ Las *alertas* ya estaban desactivadas." }); break; }
            db.setSettings(from, "groupAlerts", false);
            await sock.sendMessage(from, { text: "🔔 *Alertas desactivadas.*" });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}alerts on* ó *${usedPrefix}alerts off*\n> Estado: ${isOn ? "Activado ✅" : "Desactivado ❌"}`,
            });
          }
        } catch (error) {
          logError("Error en alerts:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar las alertas." });
        }
        break;
      }

      case "kicknum":
      case "listnum":
      case "listanum": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Solo en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo admins." }); break; }
          const prefixNum = (args[0] || "").replace(/\D/g, "");
          if (!prefixNum || prefixNum.length < 1 || prefixNum.length > 4) {
            await sock.sendMessage(from, {
              text: `Uso:\n*${usedPrefix}listnum 52* → lista miembros con prefijo 52\n*${usedPrefix}kicknum 52* → expulsa esos miembros (el bot debe ser admin)`,
            }, { quoted: msg });
            break;
          }
          const doKick = command === "kicknum";
          // v2.6.60 · por la caché de 30 s (datos de admin frescos): kicknum
          // expulsa y listanum lista por prefijo, ambos sensibles a permisos
          const metadata = await getGroupMetadataCached(sock, from);
          const matches = (metadata.participants || [])
            .map((p) => p.id || p)
            .filter((jid) => {
              const n = String(jid).split("@")[0].split(":")[0];
              return n.startsWith(prefixNum);
            })
            .filter((jid) => jid !== getBotId(sock) && !String(jid).includes(getBotId(sock)?.split(":")[0] || "___"));
          if (!matches.length) {
            await sock.sendMessage(from, { text: `No hay miembros con prefijo *${prefixNum}*.` }, { quoted: msg });
            break;
          }
          if (!doKick) {
            const lines = matches.map((j, i) => `${i + 1}. @${String(j).split("@")[0]}`).join("\n");
            await sock.sendMessage(from, {
              text: `📋 *Prefijo ${prefixNum}* — ${matches.length} miembro(s):\n\n${lines}`,
              mentions: matches,
            }, { quoted: msg });
            break;
          }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) {
            await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para expulsar." }, { quoted: msg });
            break;
          }
          let ok = 0, fail = 0;
          for (const jid of matches) {
            try {
              await sock.groupParticipantsUpdate(from, [jid], "remove");
              ok++;
            } catch {
              fail++;
            }
          }
          await sock.sendMessage(from, {
            text: `👢 *kicknum ${prefixNum}*\nExpulsados: *${ok}*\nFallidos: *${fail}*`,
          }, { quoted: msg });
        } catch (error) {
          logError("Error en kicknum/listnum:", error);
          await sock.sendMessage(from, { text: "❌ No pude listar/expulsar por prefijo." });
        }
        break;
      }

      case "stickerai":
      case "saitest": {
        const saiPrompt = (args.join(" ") || getQuotedText(msg)).trim();
        if (!saiPrompt) {
          await sock.sendMessage(from, {
            text: `☆ Uso: *${usedPrefix}stickerai <descripción>*\nEj: *${usedPrefix}stickerai gato ninja kawaii*`,
          }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "🎨");
        try {
          const { images } = await generateOrEditImage(qwenUserId(sender, from), saiPrompt, null);
          const imgUrl = images?.[0];
          if (!imgUrl) throw new Error("Qwen no devolvió imagen.");
          const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(30000) });
          if (!imgRes.ok) throw new Error(`HTTP ${imgRes.status} al bajar la imagen`);
          const imgBuf = Buffer.from(await imgRes.arrayBuffer());
          const webp = await bufferToWebpSticker(imgBuf, { isVideo: false });
          const withExif = await writeStickerExif(webp, "Esdeath", "stickerai");
          await sock.sendMessage(from, { sticker: withExif }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en stickerai:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude generar el sticker.\n_${String(error.message).slice(0, 400)}_`,
          }, { quoted: msg });
        }
        break;
      }


      case "warn":
      case "advertir": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden advertir usuarios." }); break; }

          const mentioned = getMentionedJid(msg);
          const target = mentioned || getQuotedParticipant(msg);
          if (!target) {
            await sock.sendMessage(from, { text: `Menciona o responde al mensaje de la persona que quieres advertir.\nEj: *${usedPrefix}warn @usuario <razón>*` }, { quoted: msg });
            break;
          }
          const targetBase = bareNumber(target);
          if (targetBase === bareNumber(sock.user?.id)) { await sock.sendMessage(from, { text: "No puedo advertirme a mí mismo." }); break; }
          if (isOwner(target, settings)) { await sock.sendMessage(from, { text: "No puedo advertir a un owner del bot." }); break; }

          const reason = (mentioned ? args.slice(1) : args.slice(0)).join(" ").trim() || "Sin razón.";

          const groupCfg = db.getSettings(from) || {};
          const warnings = { ...(groupCfg.warnings || {}) };
          const userWarnings = [...(warnings[target] || [])];
          const now = new Date();
          const timestamp = now.toLocaleString("es-CO", {
            timeZone: "America/Bogota",
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
          userWarnings.unshift({ reason, timestamp, by: sender });
          warnings[target] = userWarnings;
          db.setSettings(from, "warnings", warnings);

          const total = userWarnings.length;
          const warningList = userWarnings
            .map((w, i) => `\`#${total - i}\` » ${w.reason}\n> » Fecha: ${w.timestamp}`)
            .join("\n");

          let message = `✐ Se ha añadido una advertencia a @${targetBase}.\n✿ Advertencias totales \`(${total})\`:\n\n${warningList}`;

          const warnLimit = groupCfg.warnLimit || 3;
          const expulsar = groupCfg.warnExpulsar === true;

          if (total >= warnLimit && expulsar) {
            const botIsAdmin = await isBotAdmin(sock, from);
            if (botIsAdmin) {
              try {
                await sock.groupParticipantsUpdate(from, [target], "remove");
                const clearedWarnings = { ...warnings };
                delete clearedWarnings[target];
                db.setSettings(from, "warnings", clearedWarnings);
                message += `\n\n> ❖ El usuario alcanzó el límite de advertencias y fue expulsado del grupo.`;
              } catch (error) {
                logError("Error expulsando por warn:", error);
                message += `\n\n> ❖ El usuario alcanzó el límite, pero no pude expulsarlo automáticamente.`;
              }
            } else {
              message += `\n\n> ❖ El usuario alcanzó el límite, pero necesito ser admin del grupo para expulsarlo.`;
            }
          } else if (total >= warnLimit && !expulsar) {
            message += `\n\n> ❖ El usuario ha alcanzado el límite de advertencias.`;
          }

          await reactToMessage(sock, msg, "⚠️");
          await sock.sendMessage(from, { text: message, mentions: [target] }, { quoted: msg });
        } catch (error) {
          logError("Error en warn:", error);
          await sock.sendMessage(from, { text: "❌ No pude registrar la advertencia." });
        }
        break;
      }

      case "warns":
      case "advertencias": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const target = getMentionedJid(msg) || getQuotedParticipant(msg);
          if (!target) {
            await sock.sendMessage(from, { text: `Menciona o responde al mensaje de la persona para ver sus advertencias.\nEj: *${usedPrefix}warns @usuario*` }, { quoted: msg });
            break;
          }
          const targetBase = bareNumber(target);
          const groupCfg = db.getSettings(from) || {};
          const userWarnings = groupCfg.warnings?.[target] || [];
          const total = userWarnings.length;
          if (total === 0) {
            await sock.sendMessage(from, { text: `☆彡 @${targetBase} no tiene advertencias registradas.`, mentions: [target] }, { quoted: msg });
            break;
          }
          const mentionsList = [target, ...userWarnings.map((w) => w.by).filter(Boolean)];
          const warningList = userWarnings
            .map((w, i) => {
              const author = w.by ? `\n> » Por: @${bareNumber(w.by)}` : "";
              return `\`#${total - i}\` » ${w.reason}\n> » Fecha: ${w.timestamp}${author}`;
            })
            .join("\n");
          await sock.sendMessage(
            from,
            { text: `✐ Advertencias de @${targetBase}:\n> ✧ Total: \`${total}\`\n\n${warningList}`, mentions: mentionsList },
            { quoted: msg }
          );
        } catch (error) {
          logError("Error en warns:", error);
          await sock.sendMessage(from, { text: "❌ No pude consultar las advertencias." });
        }
        break;
      }

      case "delwarn":
      case "borrarwarn": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden borrar advertencias." }); break; }

          const mentioned = getMentionedJid(msg);
          const target = mentioned || getQuotedParticipant(msg);
          if (!target) {
            await sock.sendMessage(from, { text: `Menciona o responde al mensaje de la persona cuya advertencia quieres borrar.\nEj: *${usedPrefix}delwarn @usuario 1* ó *${usedPrefix}delwarn @usuario all*` }, { quoted: msg });
            break;
          }
          const targetBase = bareNumber(target);
          const groupCfg = db.getSettings(from) || {};
          const warnings = { ...(groupCfg.warnings || {}) };
          const userWarnings = warnings[target] || [];
          const total = userWarnings.length;
          if (total === 0) {
            await sock.sendMessage(from, { text: `☆彡 @${targetBase} no tiene advertencias registradas.`, mentions: [target] }, { quoted: msg });
            break;
          }

          const rawIndex = mentioned ? args[1] : args[0];
          if ((rawIndex || "").toLowerCase() === "all") {
            delete warnings[target];
            db.setSettings(from, "warnings", warnings);
            await sock.sendMessage(from, { text: `✅ Se eliminaron todas las advertencias de @${targetBase}.`, mentions: [target] }, { quoted: msg });
            break;
          }

          const index = parseInt(rawIndex, 10);
          if (isNaN(index)) {
            await sock.sendMessage(from, { text: `Debes especificar el índice de la advertencia a eliminar o usar *all* para borrar todas.\nEj: *${usedPrefix}delwarn @usuario 1*` }, { quoted: msg });
            break;
          }
          if (index < 1 || index > total) {
            await sock.sendMessage(from, { text: `El índice debe ser un número entre 1 y ${total}.` }, { quoted: msg });
            break;
          }

          const realIndex = total - index;
          userWarnings.splice(realIndex, 1);
          warnings[target] = userWarnings;
          db.setSettings(from, "warnings", warnings);
          await sock.sendMessage(from, { text: `✅ Se eliminó la advertencia #${index} de @${targetBase}.`, mentions: [target] }, { quoted: msg });
        } catch (error) {
          logError("Error en delwarn:", error);
          await sock.sendMessage(from, { text: "❌ No pude borrar la advertencia." });
        }
        break;
      }

      case "setwarnlimit": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden cambiar el límite de advertencias." }); break; }

          const groupCfg = db.getSettings(from) || {};
          const limit = parseInt(args[0], 10);

          if (isNaN(limit) || limit < 0 || limit > 10) {
            const currentLimit = groupCfg.warnLimit || 3;
            const currentExpulsar = groupCfg.warnExpulsar === true;
            await sock.sendMessage(from, {
              text:
                `✐ El límite de advertencias debe ser un número entre \`1\` y \`10\`, o \`0\` para desactivar.\n` +
                `> Ejemplo 1 › *${usedPrefix}setwarnlimit 5*\n` +
                `> Ejemplo 2 › *${usedPrefix}setwarnlimit 0*\n\n` +
                `> Si usas \`0\`, se desactivará la expulsión automática al llegar al límite.\n` +
                `❖ Estado actual: ${currentExpulsar ? `\`${currentLimit}\` advertencias` : "`Desactivado`"}`,
            });
            break;
          }

          if (limit === 0) {
            db.setSettings(from, "warnLimit", 0);
            db.setSettings(from, "warnExpulsar", false);
            await sock.sendMessage(from, { text: "✅ Se desactivó la expulsión automática al alcanzar el límite de advertencias." });
            break;
          }

          db.setSettings(from, "warnLimit", limit);
          db.setSettings(from, "warnExpulsar", true);
          await sock.sendMessage(from, {
            text: `✅ Límite de advertencias establecido en \`${limit}\` para este grupo.\n> Los usuarios serán expulsados automáticamente al alcanzarlo.`,
          });
        } catch (error) {
          logError("Error en setwarnlimit:", error);
          await sock.sendMessage(from, { text: "❌ No pude cambiar el límite de advertencias." });
        }
        break;
      }

      // ── !ordenes / !orden borrar|pausa|reanudar <n> (v2.6.196) ──
      // Órdenes permanentes de Jinn; solo él verificado las maneja.
      case "ordenes":
      case "orden":
      case "orders": {
        const r = require("./lib/ownerOrders").handleCommand({
          command, args, isOwner: isPrimaryOwner(sender, settings, msg),
          prefix: usedPrefix || settings.prefix || "!",
        });
        await sock.sendMessage(from, { text: r.text }, { quoted: msg });
        break;
      }

      case "kick":
      case "ban": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden expulsar usuarios." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }

          const target = getMentionedJid(msg) || getQuotedParticipant(msg);
          if (!target) {
            await sock.sendMessage(from, { text: `Menciona o responde al mensaje de la persona que quieres expulsar.\nEj: *${settings.prefix}kick @usuario*` }, { quoted: msg });
            break;
          }

          // v2.6.60 · por la caché de 30 s (datos de admin frescos): hay que
          // saber si el objetivo es admin antes de expulsarlo
          const metadata = await getGroupMetadataCached(sock, from);
          const botId = bareNumber(sock.user?.id);
          const targetBase = bareNumber(target);
          const participant = metadata.participants.find((p) =>
            [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(bareNumber).includes(targetBase)
          );

          if (targetBase === botId) { await sock.sendMessage(from, { text: "No puedo expulsarme a mí mismo." }); break; }
          if (metadata.owner && bareNumber(metadata.owner) === targetBase) { await sock.sendMessage(from, { text: "No puedo expulsar al creador del grupo." }); break; }
          if (isOwner(target, settings)) { await sock.sendMessage(from, { text: "No puedo expulsar a un owner del bot." }); break; }
          if (participant?.admin && !senderIsOwner) { await sock.sendMessage(from, { text: "No puedo expulsar a otro administrador." }); break; }

          await sock.groupParticipantsUpdate(from, [target], "remove");
          await sock.sendMessage(from, { text: `✅ @${targetBase} fue expulsado del grupo.`, mentions: [target] }, { quoted: msg });
        } catch (error) {
          logError("Error en kick:", error);
          await sock.sendMessage(from, { text: `No pude expulsar al usuario.${errHint(String(error.message))}` });
        }
        break;
      }

      // ── !mute <mención(es)/cite> <tiempo> ────────────────────────────────
      // Silencia temporalmente a uno o más usuarios: mientras dure, se les
      // borran los mensajes (requiere que el bot sea admin). Tiempo con
      // sufijo s/m/h/d. PORTADO de Naufrabot-base.
      case "mute": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden silenciar usuarios." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }

          const mentionedJids = getCtxInfo(msg)?.mentionedJid || [];
          const quotedParticipant = getQuotedParticipant(msg);
          const usuarios = mentionedJids.length ? mentionedJids : (quotedParticipant ? [quotedParticipant] : []);

          if (!usuarios.length) {
            await sock.sendMessage(from, {
              text: `📍 Menciona o responde al usuario que deseas silenciar.\n\n> • Ejemplo:\n${usedPrefix}mute @usuario 30m\n\n> • Tiempo:\n30s = segundos\n30m = minutos\n1h = horas\n1d = días`,
            });
            break;
          }

          const tiempo = args[args.length - 1];
          const match = (tiempo || "").match(/^(\d+)([smhd])$/i);
          if (!match) {
            await sock.sendMessage(from, { text: `❌ Debes indicar el tiempo al final.\n\nEjemplo:\n${usedPrefix}mute @usuario 30m` });
            break;
          }

          const cantidad = Number(match[1]);
          const unidad = match[2].toLowerCase();
          const unidadesMs = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
          const unidadesTexto = { s: "segundo", m: "minuto", h: "hora", d: "día" };
          const ms = cantidad * unidadesMs[unidad];
          const textoTiempo = `${cantidad} ${unidadesTexto[unidad]}${cantidad > 1 ? "s" : ""}`;

          const groupCfg = db.getSettings(from) || {};
          const groupMutes = groupCfg.mutedUsers || {};
          let mensajeMute = "";
          for (const user of usuarios) {
            groupMutes[user] = Date.now() + ms;
            mensajeMute += `🔇 *@${user.split("@")[0]}* fue silenciado durante *${textoTiempo}* por *@${sender.split("@")[0]}*\n`;
          }
          db.setSettings(from, "mutedUsers", groupMutes);
          mensajeMute += "\n• Todos sus mensajes serán eliminados hasta que termine el tiempo.";

          await sock.sendMessage(from, { text: mensajeMute, mentions: [...usuarios, sender] }, { quoted: msg });
        } catch (error) {
          logError("Error en mute:", error);
          await sock.sendMessage(from, { text: "❌ No pude silenciar al usuario." });
        }
        break;
      }

      case "desmute": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden desilenciar usuarios." }); break; }

          const mentionedJidsD = getCtxInfo(msg)?.mentionedJid || [];
          const quotedParticipantD = getQuotedParticipant(msg);
          const usuariosD = mentionedJidsD.length ? mentionedJidsD : (quotedParticipantD ? [quotedParticipantD] : []);

          if (!usuariosD.length) {
            await sock.sendMessage(from, { text: "❌ Menciona o responde al usuario que deseas desilenciar." });
            break;
          }

          const groupCfgD = db.getSettings(from) || {};
          const groupMutesD = groupCfgD.mutedUsers || {};
          let mensajeDesmute = "";
          for (const user of usuariosD) {
            if (groupMutesD[user] !== undefined) {
              delete groupMutesD[user];
              mensajeDesmute += `🔊 *@${user.split("@")[0]}* fue desilenciado por *@${sender.split("@")[0]}*\n`;
            }
          }
          db.setSettings(from, "mutedUsers", groupMutesD);

          if (!mensajeDesmute) { await sock.sendMessage(from, { text: "⚠️ Ese usuario no estaba silenciado." }); break; }
          mensajeDesmute += "\n– Ahora puede hablar libremente.";
          await sock.sendMessage(from, { text: mensajeDesmute, mentions: [...usuariosD, sender] }, { quoted: msg });
        } catch (error) {
          logError("Error en desmute:", error);
          await sock.sendMessage(from, { text: "❌ No pude desilenciar al usuario." });
        }
        break;
      }

      // ── !sorteo <premio> — elige un ganador random entre los participantes
      // del grupo. PORTADO de Naufrabot-base.
      case "sorteo": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden iniciar un sorteo." }); break; }
          const premio = args.join(" ").trim();
          if (!premio) { await sock.sendMessage(from, { text: `Escribe qué se sortea, por ejemplo: ${usedPrefix}sorteo 100 monedas` }); break; }

          // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
          const metadata = await groupMetaShared(sock, from);
          const participantes = metadata.participants.filter((p) => bareNumber(p.id) !== bareNumber(sock.user?.id));
          if (!participantes.length) { await sock.sendMessage(from, { text: "No hay suficientes participantes en el grupo para sortear." }); break; }

          const ganador = participantes[Math.floor(Math.random() * participantes.length)];
          await sock.sendMessage(from, {
            text: `🎉 ¡Felicitaciones al ganador del sorteo: *${premio}*!\n\n🥳 *Ganador:* @${ganador.id.split("@")[0]}`,
            mentions: [ganador.id],
          }, { quoted: msg });
        } catch (error) {
          logError("Error en sorteo:", error);
          await sock.sendMessage(from, { text: "❌ Ocurrió un error, intenta de nuevo." });
        }
        break;
      }

      case "promote":
      case "promover": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          // Solo admins del grupo, owners globales o dueño del socket.
          // isAdmin ya filtra JIDs vacíos/cortos para evitar falsos positivos
          // que permitían a cualquier usuario auto-promoverse.
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          const senderIsSockOwner = await isSocketOwner(sock, sender, senderIsOwner, msg, from);
          // Pueden usarlo: admins del grupo, owners globales y dueño del socket.
          if (!senderIsAdmin && !senderIsOwner && !senderIsSockOwner) {
            await sock.sendMessage(from, { text: "❌ Solo los admins u owners pueden ascender usuarios." }, { quoted: msg });
            break;
          }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }, { quoted: msg }); break; }

          const target = getMentionedJid(msg) || getQuotedParticipant(msg);
          if (!target) {
            await sock.sendMessage(from, { text: `Menciona o responde al usuario que deseas ascender a admin.\nEj: *${settings.prefix}promote @usuario*` }, { quoted: msg });
            break;
          }

          const targetBase = bareNumber(target);
          if (!targetBase || targetBase.length < 7) {
            await sock.sendMessage(from, { text: "❌ No pude identificar al usuario mencionado." }, { quoted: msg });
            break;
          }

          // Anti auto-promote (defensa en profundidad): nadie puede ascenderse a
          // sí mismo salvo owners globales o del socket (por si necesitan
          // recuperarse). Un admin del grupo ya es admin — no necesita
          // auto-promoverse; un usuario normal nunca debería poder.
          const senderCandidates = new Set(
            [sender, msg?.key?.participantPn, msg?.key?.participantAlt, msg?.key?.participantLid, ...extraSenderJids(msg)]
              .filter(Boolean)
              .map(bareNumber)
              .filter((n) => n && n.length >= 7)
          );
          const isSelfTarget = senderCandidates.has(targetBase);
          if (isSelfTarget && !senderIsOwner && !senderIsSockOwner) {
            await sock.sendMessage(from, { text: "❌ No puedes auto-ascenderte a administrador." }, { quoted: msg });
            break;
          }

          // v2.6.60 · por la caché de 30 s (datos de admin frescos): hay que
          // saber si el objetivo ya es admin antes de ascenderlo
          const metadata = await getGroupMetadataCached(sock, from);
          const participant = metadata.participants.find((p) => {
            const ids = [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(bareNumber);
            return ids.includes(targetBase);
          });
          if (participant?.admin) {
            await sock.sendMessage(from, { text: `@${targetBase} ya es administrador.`, mentions: [target] }, { quoted: msg });
            break;
          }

          await sock.groupParticipantsUpdate(from, [target], "promote");
          await sock.sendMessage(from, { text: `⬆️ @${targetBase} ahora es administrador del grupo.`, mentions: [target] }, { quoted: msg });
        } catch (error) {
          logError("Error en promote:", error);
          await sock.sendMessage(from, { text: `No pude ascender al usuario.${errHint(String(error.message))}` });
        }
        break;
      }

      case "demote":
      case "degradar": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          const senderIsSockOwner = await isSocketOwner(sock, sender, senderIsOwner, msg, from);
          // Pueden usarlo: admins del grupo, owners globales y dueño del socket.
          if (!senderIsAdmin && !senderIsOwner && !senderIsSockOwner) {
            await sock.sendMessage(from, { text: "❌ Solo los admins u owners pueden degradar usuarios." }, { quoted: msg });
            break;
          }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }, { quoted: msg }); break; }

          const target = getMentionedJid(msg) || getQuotedParticipant(msg);
          if (!target) {
            await sock.sendMessage(from, { text: `Menciona o responde al usuario que deseas degradar.\nEj: *${settings.prefix}demote @usuario*` }, { quoted: msg });
            break;
          }

          const targetBase = bareNumber(target);
          if (!targetBase || targetBase.length < 7) {
            await sock.sendMessage(from, { text: "❌ No pude identificar al usuario mencionado." }, { quoted: msg });
            break;
          }

          // v2.6.60 · por la caché de 30 s (datos de admin frescos): hay que
          // saber si el objetivo es admin (y no el creador) antes de degradarlo
          const metadata = await getGroupMetadataCached(sock, from);
          if (metadata.owner && bareNumber(metadata.owner) === targetBase) {
            await sock.sendMessage(from, { text: "No puedo degradar al creador del grupo." }, { quoted: msg });
            break;
          }
          const participant = metadata.participants.find((p) => {
            const ids = [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(bareNumber);
            return ids.includes(targetBase);
          });
          if (!participant?.admin) {
            await sock.sendMessage(from, { text: `@${targetBase} no es administrador.`, mentions: [target] }, { quoted: msg });
            break;
          }

          await sock.groupParticipantsUpdate(from, [target], "demote");
          await sock.sendMessage(from, { text: `⬇️ @${targetBase} ya no es administrador del grupo.`, mentions: [target] }, { quoted: msg });
        } catch (error) {
          logError("Error en demote:", error);
          await sock.sendMessage(from, { text: `No pude degradar al usuario.${errHint(String(error.message))}` });
        }
        break;
      }

      case "link": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para obtener el enlace." }); break; }
          const code = await sock.groupInviteCode(from);
          await sock.sendMessage(from, { text: `🔗 *Enlace del grupo:*\nhttps://chat.whatsapp.com/${code}` }, { quoted: msg });
        } catch (error) {
          logError("Error en link:", error);
          await sock.sendMessage(from, { text: `No pude obtener el enlace del grupo.${errHint(String(error.message))}` });
        }
        break;
      }



      case "revoke":
      case "restablecer": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden restablecer el enlace." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }
          await sock.groupRevokeInvite(from);
          const code = await sock.groupInviteCode(from);
          await sock.sendMessage(from, { text: `🔄 *Enlace restablecido:*\nhttps://chat.whatsapp.com/${code}` }, { quoted: msg });
        } catch (error) {
          logError("Error en revoke:", error);
          await sock.sendMessage(from, { text: `No pude restablecer el enlace.${errHint(String(error.message))}` });
        }
        break;
      }

      case "setgpname": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden cambiar el nombre del grupo." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }
          const newName = args.join(" ").trim();
          if (!newName) { await sock.sendMessage(from, { text: `Escribe el nuevo nombre.\nEj: *${settings.prefix}setgpname Mi Grupo*` }, { quoted: msg }); break; }
          await sock.groupUpdateSubject(from, newName);
          await sock.sendMessage(from, { text: "✅ Nombre del grupo actualizado." }, { quoted: msg });
        } catch (error) {
          logError("Error en setgpname:", error);
          await sock.sendMessage(from, { text: `No pude cambiar el nombre del grupo.${errHint(String(error.message))}` });
        }
        break;
      }

      case "setgpdesc": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden cambiar la descripción del grupo." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }
          const newDesc = extractRawCommandText(body, usedPrefix);
          if (!newDesc) { await sock.sendMessage(from, { text: `Escribe la nueva descripción.\nEj: *${settings.prefix}setgpdesc Bienvenidos al grupo*` }, { quoted: msg }); break; }
          await sock.groupUpdateDescription(from, newDesc);
          await sock.sendMessage(from, { text: "✅ Descripción del grupo actualizada." }, { quoted: msg });
        } catch (error) {
          logError("Error en setgpdesc:", error);
          await sock.sendMessage(from, { text: `No pude cambiar la descripción del grupo.${errHint(String(error.message))}` });
        }
        break;
      }

      case "setgpbanner": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden cambiar la foto del grupo." }); break; }
          const botIsAdmin = await isBotAdmin(sock, from);
          if (!botIsAdmin) { await sock.sendMessage(from, { text: "❌ El bot necesita ser admin para hacer esto." }); break; }

          const quotedMsg = getCtxInfo(msg)?.quotedMessage;
          const imageMsg = msg.message?.imageMessage || quotedMsg?.imageMessage;
          if (!imageMsg) {
            await sock.sendMessage(from, { text: "Envía o responde a una imagen para usarla como foto del grupo." }, { quoted: msg });
            break;
          }
          const target = quotedMsg
            ? { message: quotedMsg, key: msg.key }
            : msg;
          const buffer = await downloadMediaMessage(target, "buffer", {}, {});
          await sock.updateProfilePicture(from, buffer);
          await sock.sendMessage(from, { text: "✅ Foto del grupo actualizada." }, { quoted: msg });
        } catch (error) {
          logError("Error en setgpbanner:", error);
          await sock.sendMessage(from, { text: `No pude cambiar la foto del grupo.${errHint(String(error.message))}` });
        }
        break;
      }

      case "hidetag":
      case "htag":
      case "tag": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar hidetag." }); break; }

          // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
          const metadata = await groupMetaShared(sock, from);
          const mentions = metadata.participants.map((p) => p.id);
          const quotedMsg = getCtxInfo(msg)?.quotedMessage;
          const userText = extractRawCommandText(body, usedPrefix);

          if (quotedMsg) {
            const target = { message: quotedMsg, key: msg.key };
            const quotedText = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || quotedMsg.imageMessage?.caption || quotedMsg.videoMessage?.caption || "";
            if (quotedMsg.imageMessage) {
              const buffer = await downloadMediaMessage(target, "buffer", {}, {});
              await sock.sendMessage(from, { image: buffer, caption: quotedText || userText || undefined, mentions });
            } else if (quotedMsg.videoMessage) {
              const buffer = await downloadMediaMessage(target, "buffer", {}, {});
              await sock.sendMessage(from, { video: buffer, caption: quotedText || userText || undefined, mentions, mimetype: "video/mp4" });
            } else {
              await sock.sendMessage(from, { text: quotedText || userText || " ", mentions });
            }
          } else if (userText) {
            await sock.sendMessage(from, { text: userText, mentions });
          } else {
            await sock.sendMessage(from, { text: `Escribe un texto o responde a un mensaje.\nEj: *${settings.prefix}hidetag hola a todos*` }, { quoted: msg });
          }
        } catch (error) {
          logError("Error en hidetag:", error);
          await sock.sendMessage(from, { text: `No pude ejecutar hidetag.${errHint(String(error.message))}` });
        }
        break;
      }

      case "groupinfo":
      case "gp": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
          const metadata = await groupMetaShared(sock, from);
          const admins = metadata.participants.filter((p) => p.admin === "admin" || p.admin === "superadmin");
          const creatorJid = metadata.owner || null;
          const createdAt = metadata.creation ? new Date(metadata.creation * 1000).toLocaleDateString("es-ES") : "Desconocida";

          const text =
            `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
            `📋 *Información del grupo*\n` +
            `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n` +
            `☆ Nombre ⋆ ${metadata.subject}\n` +
            `☆ Creador ⋆ ${creatorJid ? `@${creatorJid.split("@")[0]}` : "Desconocido"}\n` +
            `☆ Creado ⋆ ${createdAt}\n` +
            `☆ Participantes ⋆ ${metadata.participants.length}\n` +
            `☆ Admins ⋆ ${admins.length}\n` +
            `☆ Grupo cerrado ⋆ ${metadata.announce ? "Sí" : "No"}\n` +
            (metadata.desc ? `\n📝 *Descripción:*\n${metadata.desc}` : "");

          await sock.sendMessage(from, { text, mentions: creatorJid ? [creatorJid] : [] }, { quoted: msg });
        } catch (error) {
          logError("Error en groupinfo:", error);
          await sock.sendMessage(from, { text: `No pude obtener la información del grupo.${errHint(String(error.message))}` });
        }
        break;
      }

      // ── INTELIGENCIA ARTIFICIAL ─────────────────────────────────────────────
      // Cadena Alyacore como antes (v2.6.180), Pollinations de último respaldo. !gpt / !chatgpt son alias de !ia.
      case "ia":
      case "ai":
      case "esdeath":
      case "gpt":
      case "chatgpt": {
        const iaSub = (args[0] || "").toLowerCase();
        const iaUid = iaUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(iaSub)) {
          try {
            // v2.6.98 · En privado el reset borra TODOS los hilos del chat
            // (Jinn y la otra persona compartían uno contaminado).
            if (!isGroup) resetIaChat(from);
            else await resetIaSession(iaUid);
            await sock.sendMessage(from, { text: "❄ Listo. He olvidado nuestra conversación anterior." }, { quoted: msg });
          } catch (error) {
            logError("Error en ia reset:", error);
            await sock.sendMessage(from, { text: `❌ No pude reiniciar la sesión.\n_${error.message}_` }, { quoted: msg });
          }
          break;
        }

        const iaQuestion = (args.join(" ") || getQuotedText(msg)).trim();
        if (!iaQuestion) {
          const p = settings.prefix;
          await sock.sendMessage(from, {
            text:
              `❄ *Esdeath IA*\n\n` +
              `Usa: *${p}ia <pregunta o orden>* (o responde a un mensaje)\n` +
              `*${p}ia reset* → olvida la conversación.\n\n` +
              `Habla con *Esdeath* (General del Imperio).\n` +
              `Puede *ejecutar* acciones: buscar packs de stickers, play, balance, work, clima…\n` +
              `Ej: *${p}ia busca un paquete de stickers llamado gatos*\n\n` +
              `_También: *${p}gpt* · *${p}chatgpt*_`,
          }, { quoted: msg });
          break;
        }

        const skipIaLimits = shouldSkipFeatureLimits(sock, senderIsOwner);
        let iaLimitCheck = { ok: true, remaining: Infinity, limit: 0, premium: true };
        if (!skipIaLimits) {
          iaLimitCheck = checkIaLimit(iaUid, sock, false);
          if (!iaLimitCheck.ok) {
            await sock.sendMessage(from, { text: iaLimitCheck.reason }, { quoted: msg });
            break;
          }
        }

        await reactToMessage(sock, msg, "🧠");
        try {
          // Agente: puede EJECUTAR comandos (stickers, play, economy…) o solo responder
          const agentResult = await runEsdeathAgent({
            sock,
            msg,
            from,
            sender,
            text: iaQuestion,
            userId: iaUid,
            isOwner: aiOpts(sender, settings, msg, iaQuestion).isOwner,
            prefix: settings.prefix || "!",
            settings,
            askFn: askIa,
          });
          if (!skipIaLimits) consumeIaLimit(iaUid);
          if (agentResult && agentResult.text) {
            let footer = "";
            if (!skipIaLimits && !(iaLimitCheck.premium || iaLimitCheck.limit === 0)) {
              if (iaLimitCheck.remaining > 1) footer = `\n\n_Quedan ${iaLimitCheck.remaining - 1}/${iaLimitCheck.limit} hoy_`;
              else footer = `\n\n_Último mensaje del día_`;
            } else if (skipIaLimits || iaLimitCheck.limit === 0) {
              footer = `\n\n_❄ Esdeath · IA con comandos_`;
            }
            const textOut = String(agentResult.text).length > 3800
              ? String(agentResult.text).slice(0, 3800) + "…"
              : String(agentResult.text);
            await sock.sendMessage(from, { text: textOut + footer }, { quoted: msg });
            // v2.6.27 · Que la IA recuerde su propia respuesta (memoria persistente).
            try { require("./lib/iaChat").recordAssistantReply(iaUid, textOut); } catch {}
          }
          if (!agentResult || !agentResult.text) {
            await sock.sendMessage(from, { text: "❄ No obtuve respuesta de la IA. Inténtalo de nuevo en un momento." }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en ia (agente):", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: error?.userMessage || "❄ No pude responder ahora. Inténtalo de nuevo en un momento.",
          }, { quoted: msg });
        }
        break;
      }

      case "imaginar":
      case "generarimg":
      case "qwenimg":
      case "imagine":
      case "txt2img":
      case "text2img": {
        const genPrompt = (args.join(" ") || getQuotedText(msg)).trim();
        if (!genPrompt) {
          await sock.sendMessage(from, {
            text: `☆ Decime qué imagen querés que genere. Ej: *${settings.prefix}imaginar un dragón de cristal al atardecer*`,
          }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "🪄");
        try {
          await sock.sendMessage(from, {
            text: "🪄 Generando tu imagen con IA… Puede tardar un momento.",
          }, { quoted: msg });
          const { images, answer } = await generateOrEditImage(qwenUserId(sender, from), genPrompt, null);
          const caption = (answer ? `${answer}\n\n` : "") + "🪄 *Imagen generada*";
          for (const imgUrl of images) {
            await sock.sendMessage(from, { image: { url: imgUrl }, caption }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en imaginar:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude generar la imagen.${errHint(String(error.message))}`,
          }, { quoted: msg });
        }
        break;
      }

      case "editar":
      case "iaedit":
      case "editai":
      case "aiedit": {
        let editTarget, editMimetype;
        if (isImage) { editTarget = msg; editMimetype = directMessage.imageMessage.mimetype; }
        else if (quotedImage) { editTarget = { key: msg.key, message: { imageMessage: quotedImageMessage } }; editMimetype = quotedImageMessage.mimetype; }
        else {
          await sock.sendMessage(from, {
            text: `☆ Responde o envía una *imagen* junto con *${settings.prefix}editar <instrucciones>*.\nEjemplo: *${settings.prefix}editar ponle un sombrero de mago*`,
          }, { quoted: msg });
          break;
        }
        if (!/^image\/(jpe?g|png|webp)/i.test(editMimetype || "")) {
          await sock.sendMessage(from, { text: `☆彡 El formato *${editMimetype}* no es compatible.` }, { quoted: msg });
          break;
        }
        const editPrompt = (args.join(" ") || getQuotedText(msg)).trim();
        if (!editPrompt) {
          await sock.sendMessage(from, {
            text: `☆ Decime qué querés que le haga a la imagen. Ej: *${settings.prefix}editar ponle un sombrero de mago*`,
          }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "🪄");
        let editStep = "descargando tu foto";
        const editSay = (text) => sock.sendMessage(from, { text }, { quoted: msg }).catch(() => {});
        // Si algo se cuelga sin dar error, se avisa en el chat.
        const editWatchdog = setTimeout(() => editSay(`⚠️ La edición no ha terminado en 5 minutos. Se quedó en: *${editStep}*.`), 300_000);
        try {
          await sock.sendMessage(from, {
            text: "🪄 Editando tu imagen con IA… Un momento.",
          }, { quoted: msg });
          const editBuffer = await downloadMediaMessage(editTarget, "buffer", {}, {});
          const editImageDataUri = `data:${editMimetype};base64,${editBuffer.toString("base64")}`;
          const editWaitTimer = setTimeout(() => {
            sock.sendMessage(from, { text: `🪄 Sigue en proceso: ${editStep}…` }, { quoted: msg }).catch(() => {});
          }, 60_000);
          let images, answer;
          try {
            ({ images, answer } = await generateOrEditImage(qwenUserId(sender, from), editPrompt, editImageDataUri, (s) => { editStep = s; }));
          } finally {
            clearTimeout(editWaitTimer);
          }
          editStep = "enviando el resultado";
          const caption = "🪄 *Imagen editada*";
          for (const imgUrl of images) {
            await sock.sendMessage(from, { image: { url: imgUrl }, caption }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en editar:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude editar la imagen.${errHint(`[paso ${editStep}] ${String(error?.message || error)}`)}`,
          }, { quoted: msg });
        }
        clearTimeout(editWatchdog);
        break;
      }

      // ── Transformaciones AI fijas (menú Kitty-style) vía Qwen ─────────────
      case "tochibi":
      case "chibi":
      case "toreal":
      case "realista":
      case "anime2real":
      case "tolego":
      case "lego":
      case "tofigure":
      case "tf":
      case "tofigura":
      case "tf2":
      case "tohijab":
      case "hijab":
      case "tobrewok":
      case "barba":
      case "brewok":
      case "tomirror":
      case "mirror":
      case "iphonephoto":
      case "tomekah":
      case "mekah": {
        const AI_TRANSFORMS = {
          tochibi: "Transform this person into a cute anime chibi character, big head, small body, kawaii style, high quality",
          chibi: "Transform this person into a cute anime chibi character, big head, small body, kawaii style, high quality",
          toreal: "Transform this anime/illustration character into a realistic photo of a real person, photorealistic, natural lighting, detailed face",
          realista: "Transform this anime/illustration character into a realistic photo of a real person, photorealistic, natural lighting, detailed face",
          anime2real: "Transform this anime/illustration character into a realistic photo of a real person, photorealistic, natural lighting, detailed face",
          tolego: "Transform this person into a LEGO minifigure toy, plastic brick style, toy photography, studio lighting",
          lego: "Transform this person into a LEGO minifigure toy, plastic brick style, toy photography, studio lighting",
          tofigure: "Transform this person into a collectible anime figure / nendoroid style figurine on a display stand, product photography",
          tf: "Transform this person into a collectible anime figure / nendoroid style figurine on a display stand, product photography",
          tofigura: "Transform this person into an alternate collectible figure style, detailed paint, display base, product shot",
          tf2: "Transform this person into an alternate collectible figure style, detailed paint, display base, product shot",
          tohijab: "Add a elegant hijab to this person, modest fashion, natural look, high quality photo edit",
          hijab: "Add a elegant hijab to this person, modest fashion, natural look, high quality photo edit",
          tobrewok: "Add a full realistic beard to this person, natural hair, photorealistic face edit",
          barba: "Add a full realistic beard to this person, natural hair, photorealistic face edit",
          brewok: "Add a full realistic beard to this person, natural hair, photorealistic face edit",
          tomirror: "Transform this into an iPhone mirror selfie style photo, bathroom mirror, phone visible, casual realistic",
          mirror: "Transform this into an iPhone mirror selfie style photo, bathroom mirror, phone visible, casual realistic",
          iphonephoto: "Transform this into an iPhone mirror selfie style photo, bathroom mirror, phone visible, casual realistic",
          tomekah: "Reimagine this person on a pilgrimage to Mecca (Hajj/Umrah), wearing ihram, Kaaba in background, respectful realistic photo",
          mekah: "Reimagine this person on a pilgrimage to Mecca (Hajj/Umrah), wearing ihram, Kaaba in background, respectful realistic photo",
        };
        const transformPrompt = AI_TRANSFORMS[command];
        if (!transformPrompt) break;

        let tfTarget, tfMime;
        if (isImage) {
          tfTarget = msg;
          tfMime = directMessage.imageMessage.mimetype;
        } else if (quotedImage) {
          tfTarget = { key: msg.key, message: { imageMessage: quotedImageMessage } };
          tfMime = quotedImageMessage.mimetype;
        } else {
          await sock.sendMessage(from, {
            text: `☆ Responde o envía una *imagen* con *${settings.prefix}${command}*.`,
          }, { quoted: msg });
          break;
        }
        if (!/^image\/(jpe?g|png|webp)/i.test(tfMime || "")) {
          await sock.sendMessage(from, { text: `☆彡 Formato *${tfMime}* no compatible.` }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "✨");
        try {
          const tfBuffer = await downloadMediaMessage(tfTarget, "buffer", {}, {});
          const tfDataUri = `data:${tfMime};base64,${tfBuffer.toString("base64")}`;
          const { images, answer } = await generateOrEditImage(
            qwenUserId(sender, from),
            transformPrompt,
            tfDataUri
          );
          const caption = (answer ? `${answer}\n\n` : "") + `✨ *${command}* (Qwen)`;
          for (const imgUrl of images) {
            await sock.sendMessage(from, { image: { url: imgUrl }, caption }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError(`Error en ${command}:`, error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude aplicar *${command}*.${errHint(error)}`,
          }, { quoted: msg });
        }
        break;
      }

      case "waifu":
        await gacha.cmdRollWaifuCharacter(sock, msg, sender, from, economy);
        break;

      case "neko":
        await gacha.cmdRollNekoCharacter(sock, msg, sender, from, economy);
        break;

      case "ppcouple":
      case "ppcp": {
        await reactToMessage(sock, msg, "💞");
        const pair = await fetchPPCouple();
        if (!pair) { await sock.sendMessage(from, { text: "No pude obtener las imágenes. Intenta de nuevo." }); break; }
        await sendReactionMedia(sock, from, pair.cowo, "💞 *Masculino* ♂", [sender]);
        await sendReactionMedia(sock, from, pair.cewe, "💞 *Femenina* ♀", [sender]);
        break;
      }

      case "ytsearch":
      case "yts":
      case "search":
        await handleYtSearch(sock, from, msg, args.join(" "));
        break;

      // ── PINTEREST ─────────────────────────────────────────────────────────────
      // !pinterest / !pin / !pint → ahora en plugins/pinterest.js
      // (reescrito con mejoras de HuTao-Proyect: dual URL/búsqueda,
      // captions ricos, hasta 10 resultados, soporte imagen+video por link).
      // Los cases se dejan comentados para que el plugin en default tome el control.
      // case "pinterest":
      // case "pin":
      // case "pint":
      //   await handlePinterest(...);
      //   break;

      case "pinterestvid":
      case "pinvid":
        await handlePinterestVideo(sock, from, msg, args.join(" "));
        break;

      // ── PRUÉBAT (libros PDF/EPUB, vía OptiShield) ────────────────────────────
      case "pruebat":
      case "libro":
      case "libros":
        await handlePruebat(sock, from, msg, args.join(" "));
        break;

      // ── WIKIPEDIA / APK ──────────────────────────────────────────────────────
      case "wiki":
      case "wikipedia":
        await handleWikipedia(sock, from, msg, args.join(" "));
        break;

      case "horoscopo":
      case "horóscopo":
        await handleHoroscopo(sock, from, msg, args.join(" "));
        break;

      // ── EXTRAS (nuevos) ───────────────────────────────────────────────────────
      case "extras":
      case "menuextras":
      case "nuevos":
        await cmdExtrasMenu(sock, msg, from, usedPrefix);
        break;
      case "frase":
      case "quote":
        await cmdFrase(sock, msg, from);
        break;
      case "consejo":
      case "advice":
        await cmdConsejo(sock, msg, from);
        break;
      case "curiosidad":
      case "fact":
      case "dato":
        await cmdCuriosidad(sock, msg, from);
        break;
      case "chiste":
      case "joke":
        await cmdChiste(sock, msg, from);
        break;
      case "piropo":
        await cmdPiropo(sock, msg, from, getMentionedJid(msg));
        break;
      case "parejadeldia":
      case "pdd":
      case "pareja": {
        if (!isGroup) {
          await sock.sendMessage(from, { text: "❌ Solo en grupos." }, { quoted: msg });
          break;
        }
        let memberJids = [];
        try {
          // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
          const meta = await groupMetaShared(sock, from);
          memberJids = (meta.participants || []).map((p) => p.id || p.jid || p.phoneNumber).filter(Boolean);
        } catch (_) {}
        await cmdParejaDelDia(sock, msg, from, memberJids);
        break;
      }
      case "topmsg":
      case "topmensajes":
      case "rankmsg":
        await cmdTopMsg(sock, msg, from, from);
        break;
      case "moneda":
      case "caracruz":
        await cmdMoneda(sock, msg, from);
        break;
      case "lindo":
      case "feo":
      case "inteligente":
      case "rico":
      case "pobre":
      case "sortudo":
      case "tonto":
      case "pro":
      case "noob":
        await cmdMedidor(sock, msg, from, getMentionedJid(msg), command);
        break;

      case "porcentaje":
      case "percent":
      case "rate":
      case "cuanto":
      case "medidorlibre":
      case "medir": {
        // Medidor libre: cualquier texto al azar.
        // Uso: !porcentaje @user otaku  |  !rate vago  |  respondiendo a un msg
        const targetPct =
          getMentionedJid(msg) || getQuotedParticipant(msg) || sender;
        // args sin las menciones @...
        const trait = args.filter((a) => !String(a).startsWith("@")).join(" ");
        await cmdPorcentajeLibre(sock, msg, from, targetPct, trait, usedPrefix);
        break;
      }

      case "google":
      case "g":
        await handleGoogleSearch(sock, from, msg, args.join(" "));
        break;

      case "ssweb":
      case "ss":
      case "screenshot":
        await handleSsweb(sock, from, msg, args.join(" "));
        break;

      case "imagen":
      case "img":
      case "image":
        await handleImagenSearch(sock, from, msg, args.join(" "));
        break;

      case "topinactive":
      case "inactivos":
        await handleTopInactive(sock, from, msg, isGroup);
        break;

      case "apk":
      case "aptoide":
      case "apkdl":
        await handleApkSearch(sock, from, msg, args.join(" "));
        break;

      // ── Apple Music (portado de Monkey-D-Luffy-Bot-MD) ─────────────────────────
      case "ams":
      case "applemusicsearch":
        await handleAppleMusicSearch(sock, from, msg, args.join(" "));
        break;

      // ── Contador de mensajes (portado de Monkey-D-Luffy-Bot-MD) ────────────────
      case "count":
      case "mensajes":
      case "messages":
      case "msgcount":
        await handleMessageCount(sock, from, msg, sender, getMentionedJid(msg));
        break;

      case "topcount":
      case "topmsgcount":
      case "topmessages":
        await handleMessageTop(sock, from, msg, args);
        break;

      // v2.6.205 · !qr → plugins/qrgen.js (acepta mensaje citado).

      // ── Cierre programado de grupo (portado de Monkey-D-Luffy-Bot-MD) ──────────
      case "closet":
        await handleCloset(sock, from, msg, sender, senderIsOwner, args[0]);
        break;

      case "tiktoksearch":
      case "ttsearch":
      case "tts":
        await handleTiktokSearch(sock, from, msg, args.join(" "));
        break;

      case "stickermov":
      case "smov":
        await handleStickerSearch(sock, from, msg, args.join(" "), sender, { soloAnimados: true });
        break;

      case "stickersearch":
      case "stickerbuscar":
        await handleStickerSearch(sock, from, msg, args.join(" "), sender);
        break;

      // ── FACEBOOK / TIKTOK / INSTAGRAM / MEDIAFIRE / SPOTIFY / TWITTER ───────
      // Reescritos como plugins (mejoras HuTao-Proyect):
      //   plugins/fb.js, tiktok.js, instagram.js, mediafire.js,
      //   spotify.js, twitter.js, play.js, mp4.js
      // Los cases se dejan comentados para que el loader de plugins
      // (default) tome el control.
      // case "fb": case "facebook": ...
      // case "twitter": case "x": ...
      // case "tiktok": case "tt": ...
      // case "ig": case "instagram": ...
      // case "mediafire": case "mf": case "mfdl": ...
      // case "spotify": case "music": ...

      case "scdl":
      case "sc":
        await handleSoundcloudDownload(sock, from, msg, args.join(" "));
        break;

      case "scsearch":
      case "scbuscar":
      case "scb":
        await handleSoundcloudSearch(sock, from, msg, args.join(" "));
        break;

      // ── OPTISHIELD: HERRAMIENTAS ─────────────────────────────────────────────
      // v2.6.205 · !clima → plugins/clima.js (wttr.in, formateado; este case mandaba JSON crudo).

      case "acortar":
      case "shorturl":
        await handleOptishieldShortUrl(sock, from, msg, args[0]);
        break;

      case "stalkyt":
      case "ytstalk":
        await handleOptishieldStalk(sock, from, msg, args[0], "stalkYt", { cmd: "stalkyt", title: "YouTube" });
        break;

      case "ttstalk":
      case "tiktokstalk":
        await handleOptishieldStalk(sock, from, msg, args[0], "tiktokStalk", { cmd: "ttstalk", title: "TikTok" });
        break;

      case "ipinfo":
        await handleOptishieldIpInfo(sock, from, msg, args[0]);
        break;

      case "dominio":
      case "domain":
        await handleOptishieldDomain(sock, from, msg, args[0]);
        break;

      // ── ECONOMÍA ──────────────────────────────────────────────────────────────
      case "balance":
      case "bal":
      case "coins": {
        const target = getMentionedJid(msg);
        await cmdBalance(sock, from, sender, target);
        break;
      }

      case "daily":
        await cmdDaily(sock, from, sender);
        break;

      case "work":
      case "w":
        await cmdWork(sock, from, sender);
        break;

      case "crime":
        await cmdCrime(sock, from, sender);
        break;

      case "slut":
        await cmdSlut(sock, from, sender);
        break;

      case "deposit":
      case "dep":
      case "depositar":
        await cmdDeposit(sock, from, sender, args[0]);
        break;

      case "withdraw":
      case "with":
      case "retirar":
        await cmdWithdraw(sock, from, sender, args[0]);
        break;

      case "givecoins":
      case "pay":
      case "coinsgive": {
        // v2.6.160: funciona mencionando o citando (respondiendo) el
        // mensaje de la persona. resolveTargetPhone resuelve @lid al
        // número real para no pagar a una cuenta fantasma.
        let target = null;
        if (getMentionedJid(msg) || getQuotedParticipant(msg)) {
          const { num, unresolved } = await resolveTargetPhone(sock, from, msg, []);
          if (num) target = `${num}@s.whatsapp.net`;
          else if (unresolved) {
            await sock.sendMessage(from, {
              text: "❌ No pude identificar a esa persona. Prueba mencionándola: *!pay @usuario [cantidad]*",
            }, { quoted: msg });
            break;
          }
        }
        // La cantidad puede venir en cualquier posición.
        const amount = args.find(a => !a.startsWith("@")) || args[1] || args[0];
        const senderPn = normalizeJid(msg?.key?.participantPn || msg?.key?.participantAlt || msg?.__senderPn || sender);
        await cmdGiveCoins(sock, from, senderPn, target, amount, {
          senderAlias: sender,
          targetAlias: getMentionedJid(msg) || getQuotedParticipant(msg),
        });
        break;
      }

      case "setcoins":
      case "setmoney":
      case "setbalance": {
        // Solo Jinn (owner).
        // isJinn resuelve @lid vía metadata del grupo.
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner* puede usar este comando.",
          }, { quoted: msg });
          break;
        }
        const target = getMentionedJid(msg) || sender;
        // Igual que en !pay: la cantidad puede venir en cualquier posición,
        // sea que haya @mención o no.
        const amount = args.find(a => !a.startsWith("@")) || args[0];
        await cmdSetCoins(sock, from, sender, target, amount);
        break;
      }

      case "resetmoney":
      case "resetcoins":
      case "reiniciardinero":
      case "resetbal":
      case "resetbalance": {
        // Owner (Jinn) — reinicia billetera + banco de un usuario a 0.
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner* puede usar este comando.",
          }, { quoted: msg });
          break;
        }
        // Mención, mensaje citado, o sin target = el propio sender.
        const targetMoney = getMentionedJid(msg) || getQuotedParticipant(msg) || sender;
        await cmdResetUserMoney(sock, from, sender, targetMoney);
        break;
      }

      case "block":
      case "banuser":
      case "bloquear":
      case "baneareuser": {
        // Solo Jinn — el bot deja de responder a esa persona (global).
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner* puede bloquear usuarios.",
          }, { quoted: msg });
          break;
        }
        const blockTarget =
          getMentionedJid(msg) ||
          getQuotedParticipant(msg) ||
          (args[0] && !args[0].startsWith("@") ? normalizePhone(args[0]) : null);
        if (!blockTarget) {
          await sock.sendMessage(from, {
            text:
              `🚫 *Bloquear usuario*\n\n` +
              `El bot *no responderá* a esa persona (comandos ni mensajes).\n\n` +
              `*Uso:*\n` +
              `• \`${usedPrefix}block @usuario\`\n` +
              `• Responde a un mensaje + \`${usedPrefix}block\`\n` +
              `• \`${usedPrefix}block 5359...\` (número con código de país)\n\n` +
              `Desbloquear: \`${usedPrefix}unblock @usuario\`\n` +
              `Lista: \`${usedPrefix}blocklist\``,
          }, { quoted: msg });
          break;
        }
        const blockNum = bareNumber(blockTarget);
        const protectedOwners = [
          settings.bot.ownerNumber,
        ].filter(Boolean).map((n) => bareNumber(n));
        if (protectedOwners.includes(blockNum)) {
          await sock.sendMessage(from, {
            text: "❌ No puedes bloquear al *owner*.",
          }, { quoted: msg });
          break;
        }
        const reason = args.filter((a) => !String(a).startsWith("@") && !/^\d{8,}$/.test(String(a))).join(" ").trim();
        if (isUserBlocked(blockNum.includes("@") ? blockNum : `${blockNum}@s.whatsapp.net`, null) ||
            loadBlockedUsers().users[blockNum]) {
          await sock.sendMessage(from, {
            text: `⚠️ @${blockNum} *ya está bloqueado*.\nUsa \`${usedPrefix}unblock @${blockNum}\` para quitar el bloqueo.`,
            mentions: [`${blockNum}@s.whatsapp.net`],
          }, { quoted: msg });
          break;
        }
        blockUser(blockNum, sender, reason);
        await sock.sendMessage(from, {
          text:
            `🚫 *Usuario bloqueado*\n\n` +
            `👤 @${blockNum}\n` +
            (reason ? `📝 Motivo: ${reason}\n` : "") +
            `El bot *no le responderá* en ningún chat.\n` +
            `Desbloquear: \`${usedPrefix}unblock @${blockNum}\``,
          mentions: [`${blockNum}@s.whatsapp.net`],
        }, { quoted: msg });
        break;
      }

      case "unblock":
      case "desbloquear":
      case "unbanuser":
      case "desbaneareuser": {
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner* puede desbloquear usuarios.",
          }, { quoted: msg });
          break;
        }
        const unTarget =
          getMentionedJid(msg) ||
          getQuotedParticipant(msg) ||
          (args[0] ? normalizePhone(args[0]) : null);
        if (!unTarget) {
          await sock.sendMessage(from, {
            text: `Uso: \`${usedPrefix}unblock @usuario\` o responde a su mensaje.`,
          }, { quoted: msg });
          break;
        }
        const unNum = bareNumber(unTarget);
        if (!unblockUser(unNum)) {
          await sock.sendMessage(from, {
            text: `⚠️ @${unNum} no estaba en la lista de bloqueados.`,
            mentions: [`${unNum}@s.whatsapp.net`],
          }, { quoted: msg });
          break;
        }
        await sock.sendMessage(from, {
          text: `✅ @${unNum} *desbloqueado*. El bot ya puede responderle.`,
          mentions: [`${unNum}@s.whatsapp.net`],
        }, { quoted: msg });
        break;
      }

      case "blocklist":
      case "listblock":
      case "banlist":
      case "listaban": {
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner* puede ver la lista de bloqueados.",
          }, { quoted: msg });
          break;
        }
        const list = listBlockedUsers();
        if (!list.length) {
          await sock.sendMessage(from, {
            text: "📋 No hay usuarios bloqueados.",
          }, { quoted: msg });
          break;
        }
        const mentions = list.map((u) => `${u.num}@s.whatsapp.net`);
        let text =
          `📋 *Usuarios bloqueados* (${list.length})\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n`;
        list.forEach((u, i) => {
          const when = u.at ? new Date(u.at).toLocaleString("es-ES") : "—";
          text += `${i + 1}. @${u.num}` + (u.reason ? ` — ${u.reason}` : "") + `\n   _${when}_\n`;
        });
        text += `\n\`${usedPrefix}unblock @usuario\` para quitar.`;
        await sock.sendMessage(from, { text, mentions }, { quoted: msg });
        break;
      }

      case "reseteconomy":
      case "reseteco":
      case "reiniciareconomia":
      case "reiniciareco": {
        // SOLO owner principal.
        //   principal → borra economy (coins, bank, inventario, cooldowns)
        //   all/todos → economy + gacha (harems, rolls)
        // Requiere "confirmar".
        if (!isPrimaryOwner(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner principal* del bot puede reiniciar la economía.",
          }, { quoted: msg });
          break;
        }
        const modeRaw = (args[0] || "").toLowerCase();
        const confirmRaw = (args[1] || "").toLowerCase();
        const mode =
          ["principal", "main", "bot", "solo"].includes(modeRaw) ? "principal" :
          ["all", "todos", "todo", "everything", "full"].includes(modeRaw) ? "all" :
          null;
        const confirmed = ["confirmar", "confirm", "si", "sí", "yes"].includes(confirmRaw);

        if (!mode || !confirmed) {
          await sock.sendMessage(from, {
            text:
              `▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜\n` +
              `┊ ❄️ ⌈ *REINICIAR ECONOMÍA* ⌋ ⚔\n` +
              `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
              `┊ Solo *owner principal*.\n` +
              `┊\n` +
              `┊ *Modos:*\n` +
              `┊ ▸ *principal* → coins, bank, inventario\n` +
              `┊    y cooldowns de todos los usuarios\n` +
              `┊ ▸ *all* / *todos* → lo anterior +\n` +
              `┊    progreso de *gacha* (harems, rolls)\n` +
              `┊\n` +
              `┊ *Uso (obligatorio confirmar):*\n` +
              `┊ \`${usedPrefix}reseteconomy principal confirmar\`\n` +
              `┊ \`${usedPrefix}reseteconomy all confirmar\`\n` +
              `┊\n` +
              `┊ ⚠️ *No se puede deshacer.*\n` +
              `▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟`,
          }, { quoted: msg });
          break;
        }

        try {
          await reactToMessage(sock, msg, "⏳");
          const ecoResult = (typeof resetEconomy === "function" ? resetEconomy : economy.resetEconomy)();
          let gachaMsg = "";
          if (mode === "all") {
            const gRes = gacha.resetGachaUsers ? gacha.resetGachaUsers() : { usersCleared: 0 };
            gachaMsg = `\n┊ Gacha reiniciado: *${gRes.usersCleared}* usuarios`;
          }
          await reactToMessage(sock, msg, "✅");
          await sock.sendMessage(from, {
            text:
              `┊ ✅ *Economía reiniciada* (${mode})\n` +
              `┊ Usuarios economía: *${ecoResult.usersCleared}*` +
              gachaMsg +
              `\n┊ ⚔️ *Esdeath* · owner principal`,
          }, { quoted: msg });
        } catch (error) {
          logError("Error en reseteconomy:", error);
          await sock.sendMessage(from, {
            text: `❌ Falló el reinicio.\n_${error.message}_`,
          }, { quoted: msg });
        }
        break;
      }

      case "coinflip":
      case "flip":
      case "cf":
        await cmdCoinFlip(sock, from, sender, args[0], args[1]);
        break;

      case "roulette":
      case "rt":
        await cmdRoulette(sock, from, sender, args[0], args[1]);
        break;

      case "steal":
      case "robar":
      case "rob": {
        const target = getMentionedJid(msg);
        await cmdSteal(sock, from, sender, target);
        break;
      }

      case "economyboard":
      case "eboard":
      case "baltop":
      case "ranking":
      case "topcoins":
        await cmdEconomyBoard(sock, from, parseInt(args[0]) || 1, sender);
        break;

      case "economyinfo":
      case "einfo":
      case "waittimes":
      case "cooldowns":
        await cmdEconomyInfo(sock, from, sender);
        break;

      case "ecoevent":
      case "eventoeconomia":
      case "economyevent": {
        if (!senderIsOwner) {
          await sock.sendMessage(from, { text: "☆ Solo el owner puede gestionar eventos de economía." }, { quoted: msg });
          break;
        }
        await cmdEcoEvent(sock, from, sender, args);
        break;
      }

      case "monthly":
      case "mensual":
        await cmdMonthly(sock, from, sender);
        break;

      case "weekly":
      case "semanal":
        await cmdWeekly(sock, from, sender);
        break;

      case "shop":
      case "tienda":
        await cmdShop(sock, from);
        break;

      case "buy":
      case "comprar":
        await cmdBuyItem(sock, from, sender, args[0], args[1]);
        break;

      case "inventory":
      case "inventario":
      case "inv": {
        const target = getMentionedJid(msg);
        await cmdInventory(sock, from, sender, target);
        break;
      }

      case "usar":
      case "use":
        await cmdUseItem(sock, from, sender, args[0]);
        break;

      case "cofre":
      case "coffer":
        await cmdCoffer(sock, from, sender);
        break;
      case "cofreprem":
      case "cofrepremium":
      case "premchest":
      case "vipchest":
        await cmdPremiumChest(sock, from, sender, msg);
        break;

      case "casino":
      case "apostar":
        await cmdCasino(sock, from, sender, args[0]);
        break;

      case "ppt":
        await cmdPPT(sock, from, sender, args[0], args[1]);
        break;

      case "adventure":
      case "aventura":
        await cmdAdventure(sock, from, sender);
        break;

      case "dungeon":
      case "mazmorra":
        await cmdDungeon(sock, from, sender);
        break;

      case "hunt":
      case "cazar":
        await cmdHunt(sock, from, sender);
        break;

      case "fish":
      case "pescar":
        await cmdFish(sock, from, sender);
        break;

      case "mine":
      case "minar":
        await cmdMine(sock, from, sender);
        break;

      case "invoke":
      case "ritual":
      case "invocar":
        await cmdInvoke(sock, from, sender);
        break;

      case "heal":
      case "curar":
      case "pocion":
      case "potion": {
        const target = getMentionedJid(msg);
        await cmdHeal(sock, from, sender, target);
        break;
      }

      case "math":
      case "matematicas":
        await cmdMath(sock, from, sender, args);
        break;

      // ── Banco / préstamos / negocios / invertir / duelo ──
      case "banco":
      case "bank":
        await cmdBanco(sock, from, sender);
        break;

      case "prestamo":
      case "préstamo":
      case "credito":
      case "crédito":
      case "loan":
        await cmdPrestamo(sock, from, sender, args[0]);
        break;

      case "deuda":
      case "deudas":
        await cmdDeuda(sock, from, sender);
        break;

      case "pagar":
      case "pagardeuda":
        await cmdPagar(sock, from, sender, args[0]);
        break;

      case "crediticio":
      case "credithistory":
        await cmdCrediticio(sock, from, sender);
        break;

      case "morosos":
        await cmdMorosos(sock, from);
        break;

      case "negocio":
      case "business":
        await cmdNegocio(sock, from, sender, args[0]);
        break;

      case "cobrar":
      case "collect":
        await cmdCobrar(sock, from, sender, args[0]);
        break;

      case "vendernegocio":
      case "sellbusiness":
      case "venderbiz":
        await cmdVenderNegocio(sock, from, sender, args[0]);
        break;

      case "mejorarnegocio":
      case "upgradenegocio":
      case "upgradebusiness":
        await cmdMejorarNegocio(sock, from, sender, args[0]);
        break;

      case "invertir":
      case "invest":
        await cmdInvertir(sock, from, sender, args[0]);
        break;

      // Interés del banco (beneficio premium)
      case "interes":
      case "interés":
      case "interest":
      case "cobrarinteres":
        await cmdInteres(sock, from, sender);
        break;

      case "duelo":
      case "retar":
      case "apuesta": {
        const target = getMentionedJid(msg);
        const amountArg = args.find((a) => !a.startsWith("@")) || args[1] || args[0];
        await cmdDuelo(sock, from, sender, target, amountArg);
        break;
      }

      case "aceptarduelo":
      case "acceptduel":
        await cmdAceptarDuelo(sock, from, sender);
        break;

      // ── MINIJUEGOS ────────────────────────────────────────────────────────────
      case "ahorcado":
      case "hangman":
        await cmdHangman(sock, from, msg);
        break;

      case "ahorcadostop":
      case "hangmanstop":
        await cmdHangmanStop(sock, from, msg);
        break;

      case "ttt":
      case "tictactoe":
        await cmdTTT(sock, from, sender, msg, getMentionedJid(msg));
        break;

      case "tttstop":
        await cmdTTTStop(sock, from, sender, msg);
        break;

      case "conecta4":
      case "c4":
      case "4enlinea":
        await cmdConnect4(sock, from, sender, msg, getMentionedJid(msg));
        break;
      case "c4stop":
      case "conecta4stop":
        await cmdConnect4Stop(sock, from, sender, msg);
        break;

      case "memoria":
        await cmdMemory(sock, from, sender, msg);
        break;
      case "memoriastop":
        await cmdMemoryStop(sock, from, sender, msg);
        break;

      case "adivina":
      case "adivinanumero":
      case "guessnumber":
        await cmdGuessNumber(sock, from, msg, args[0]);
        break;

      case "adivinastop":
      case "guessnumberstop":
        await cmdGuessNumberStop(sock, from, msg);
        break;

      case "trivia":
        await cmdTrivia(sock, from, msg);
        break;

      case "fruta":
      case "frutas":
      case "adivinafruta":
      case "guessfruit":
        await cmdFruit(sock, from, msg);
        break;

      case "frutastop":
      case "fruitstop":
        await cmdFruitStop(sock, from, msg);
        break;

      case "adivinapj":
      case "guesschar":
      case "adivinapersonaje":
        await cmdGuessChar(sock, from, msg, gacha);
        break;

      case "adivinapjstop":
      case "guesscharstop":
        await cmdGuessCharStop(sock, from, msg);
        break;

      case "ajedrez":
      case "chess":
        await cmdChess(sock, from, sender, msg, getMentionedJid(msg));
        break;

      case "ajedrezstop":
      case "chessstop":
        await cmdChessStop(sock, from, sender, msg);
        break;

      case "juegostats":
      case "gamestats":
      case "statsjuegos":
        await cmdGameStats(sock, from, sender, msg, getMentionedJid(msg), economy);
        break;

      // ── POKÉMON ───────────────────────────────────────────────────────────────
      case "pokemon":
      case "pkm":
      case "pokemenu":
        await cmdPokemonMenu(sock, msg, from, usedPrefix);
        break;

      case "pokespawn": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const isOn = (db.getSettings(from) || {}).pokeSpawn === true;
          const opt = (args[0] || "").toLowerCase();
          if (["on", "enable", "activar"].includes(opt)) {
            db.setSettings(from, "pokeSpawn", true);
            await sock.sendMessage(from, { text: "🌿 *Spawn de Pokémon activado* en este grupo." });
          } else if (["off", "disable", "desactivar"].includes(opt)) {
            db.setSettings(from, "pokeSpawn", false);
            await sock.sendMessage(from, { text: "🚫 *Spawn de Pokémon desactivado* en este grupo." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}pokespawn on* ó *${usedPrefix}pokespawn off*\n> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}`,
            });
          }
        } catch (error) {
          logError("Error en pokespawn:", error);
        }
        break;
      }

      case "ygodrop": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) { await sock.sendMessage(from, { text: "❌ Solo los admins pueden usar este comando." }); break; }
          const isOn = (db.getSettings(from) || {}).ygoDrop === true;
          const opt = (args[0] || "").toLowerCase();
          if (["on", "enable", "activar"].includes(opt)) {
            db.setSettings(from, "ygoDrop", true);
            await sock.sendMessage(from, { text: "🃏 *Drops de Yu-Gi-Oh activados* en este grupo." });
          } else if (["off", "disable", "desactivar"].includes(opt)) {
            db.setSettings(from, "ygoDrop", false);
            await sock.sendMessage(from, { text: "🚫 *Drops de Yu-Gi-Oh desactivados* en este grupo." });
          } else {
            await sock.sendMessage(from, {
              text: `Usa: *${usedPrefix}ygodrop on* ó *${usedPrefix}ygodrop off*\n> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}`,
            });
          }
        } catch (error) {
          logError("Error en ygodrop:", error);
        }
        break;
      }

      case "catch":
      case "capturar":
      case "atrapar":
        await cmdCatch(sock, msg, sender, from, args, economy);
        break;

      case "pokehunt":
      case "huntpoke":
      case "buscarpoke":
        await cmdPokeHunt(sock, msg, sender, from, economy);
        break;

      case "pokedex":
      case "pd":
      case "mypokemon":
      case "mispokemon":
        await cmdPokedex(sock, msg, sender, from, args);
        break;

      case "box":
      case "pc":
      case "cajapoke":
        await cmdBox(sock, msg, sender, from, args);
        break;

      case "pinfo":
      case "pokeinfo":
      case "pokemoninfo":
        await cmdPinfo(sock, msg, sender, from, args);
        break;

      case "select":
      case "elegir":
      case "selectpoke":
        await cmdSelect(sock, msg, sender, from, args);
        break;

      case "nickname":
      case "apodo":
      case "nickpoke":
        await cmdNickname(sock, msg, sender, from, args);
        break;

      case "release":
      case "liberar":
      case "releasepoke":
        await cmdRelease(sock, msg, sender, from, args);
        break;

      case "depositpoke":
      case "guardarpoke":
      case "pokedeposit":
        await cmdPokeDeposit(sock, msg, sender, from, args);
        break;

      case "withdrawpoke":
      case "sacarpoke":
      case "pokewithdraw":
        await cmdWithdrawPoke(sock, msg, sender, from, args);
        break;

      case "evolve":
      case "evolucionar":
        await cmdEvolve(sock, msg, sender, from, args);
        break;

      case "useitem":
      case "usaritem":
        await cmdPokeUseItem(sock, msg, sender, from, args);
        break;

      case "pokeshop":
      case "pshop":
      case "poketienda":
        await cmdPokeshop(sock, msg, from, usedPrefix);
        break;

      case "buyball":
      case "comprarball":
      case "buyballs":
        await cmdBuyBall(sock, msg, sender, from, args, economy);
        break;

      case "buyitem":
      case "compraritem":
      case "buypokeitem":
        await cmdPokeBuyItem(sock, msg, sender, from, args, economy);
        break;

      case "balls":
      case "pokeballs":
      case "misballs":
        await cmdBalls(sock, msg, sender, from);
        break;

      case "pokeitems":
      case "pokeitem":
        await cmdPokeItems(sock, msg, sender, from);
        break;

      case "pokeprofile":
      case "trainer":
      case "entrenador":
        await cmdPokeProfile(sock, msg, sender, from, getMentionedJid(msg));
        break;

      case "poketop":
      case "ptop":
      case "toppoke":
        await cmdPokeTop(sock, msg, from, args);
        break;

      case "pcatch":
      case "spawn":
      case "actualpoke":
        await cmdCurrentSpawn(sock, msg, from);
        break;

      case "battle":
      case "duelopoke":
      case "peleapoke":
        await cmdPokeBattle(sock, msg, sender, from, args, getMentionedJid(msg));
        break;

      case "acceptbattle":
      case "aceptarbatalla":
      case "acceptpoke":
        await cmdAcceptBattle(sock, msg, sender, from);
        break;

      case "attack":
      case "atacar":
        await cmdPokeAttack(sock, msg, sender, from);
        break;

      case "run":
      case "huir":
        await cmdPokeRun(sock, msg, sender, from);
        break;

      case "tradepoke":
      case "intercambiop":
      case "poketrade":
        await cmdTradePoke(sock, msg, sender, from, args, getMentionedJid(msg));
        break;

      case "accepttrade":
      case "aceptartrade":
        await cmdAcceptTrade(sock, msg, sender, from);
        break;

      case "canceltrade":
      case "cancelartrade":
        await cmdCancelTrade(sock, msg, sender, from);
        break;

      case "regalarpoke":
      case "giftpoke":
      case "darpokemon":
      case "regalarpokemon": {
        const giftTarget = getMentionedJid(msg) || getQuotedParticipant(msg);
        await cmdGiftPoke(sock, msg, sender, from, args, giftTarget);
        break;
      }

      case "starter":
      case "inicial":
        await cmdStarter(sock, msg, sender, from, args);
        break;

      case "nationaldex":
      case "dexnacional":
      case "pokedexnacional":
        await cmdNationalDex(sock, msg, sender, from, args);
        break;

      case "pokedaily":
      case "dailypoke":
        await cmdPokeDaily(sock, msg, sender, from, economy);
        break;

      case "pokecenter":
      case "centropokemon":
      case "healpoke":
        await cmdPokeCenter(sock, msg, sender, from);
        break;

      case "wondertrade":
      case "intercambiom":
        await cmdWonderTrade(sock, msg, sender, from, args);
        break;

      case "massrelease":
      case "liberarmasivo":
        await cmdMassRelease(sock, msg, sender, from, args);
        break;

      case "pokesearch":
      case "buscarpoke":
        await cmdPokeSearch(sock, msg, sender, from, args);
        break;

      case "compare":
      case "comparar":
        await cmdCompare(sock, msg, sender, from, args);
        break;

      case "holditem":
      case "equiparitem":
        await cmdHoldItem(sock, msg, sender, from, args);
        break;

      case "usestone":
      case "piedra":
        await cmdUseStone(sock, msg, sender, from, args);
        break;

      case "npctrainer":
      case "entrenador":
      case "npcpoke":
        await cmdNpcBattle(sock, msg, sender, from, args);
        break;

      case "badges":
      case "medallas":
        await cmdBadges(sock, msg, sender, from);
        break;

      case "ivs":
      case "iv":
        await cmdIvs(sock, msg, sender, from, args);
        break;

      case "givepoke":
      case "darpoke":
      case "setpoke":
      case "spawnpoke": {
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo *Jinn* puede darse un Pokémon a elección." }, { quoted: msg });
          break;
        }
        await cmdGivePoke(sock, msg, sender, from, args);
        break;
      }

      // ── YU-GI-OH ───────────────────────────────────────────────────────────────
      case "yugioh":
      case "ygo":
      case "ygomenu":
        await cmdYgoMenu(sock, msg, from, usedPrefix);
        break;

      case "ygoshop":
      case "ygotienda":
        await cmdYgoShop(sock, msg, from, usedPrefix);
        break;

      case "ygopack":
      case "sobre":
      case "abrirsobre":
        await cmdYgoPack(sock, msg, sender, from, args, economy);
        break;

      case "cartas":
      case "ygodeck":
      case "ygocollection":
      case "miscartas":
        await cmdYgoCollection(sock, msg, sender, from, args);
        break;

      case "ygoinfo":
      case "cardinfo":
      case "cartainfo":
        await cmdYgoInfo(sock, msg, sender, from, args);
        break;

      case "ygoclaim":
      case "reclamarcarta":
        await cmdYgoClaim(sock, msg, sender, from);
        break;

      case "ygosell":
      case "vendercarta":
        await cmdYgoSell(sock, msg, sender, from, args);
        break;

      case "ygofav":
      case "ygofavorite":
        await cmdYgoFav(sock, msg, sender, from, args);
        break;

      case "ygoprofile":
      case "ygostats":
      case "duelista":
        await cmdYgoProfile(sock, msg, sender, from, getMentionedJid(msg));
        break;

      case "ygotop":
      case "ytop":
      case "topygo":
        await cmdYgoTop(sock, msg, from);
        break;

      case "ygoduel":
      case "dueloygo":
        await cmdYgoDuel(sock, msg, sender, from, getMentionedJid(msg));
        break;

      case "acceptygo":
      case "aceptarygo":
        await cmdAcceptYgo(sock, msg, sender, from);
        break;

      case "ygoplay":
      case "jugarygo":
        await cmdYgoPlay(sock, msg, sender, from, args);
        break;

      case "ygoforfeit":
      case "rendirseygo":
        await cmdYgoForfeit(sock, msg, sender, from);
        break;

      case "ygotrade":
      case "tradeygo":
        await cmdYgoTrade(sock, msg, sender, from, args, getMentionedJid(msg));
        break;

      case "acceptygotrade":
      case "aceptarygotrade":
        await cmdAcceptYgoTrade(sock, msg, sender, from);
        break;

      case "cancelygotrade":
      case "cancelarygotrade":
        await cmdCancelYgoTradeMsg(sock, msg, sender, from);
        break;

      // ── GACHA ─────────────────────────────────────────────────────────────────
      case "rollwaifu":
      case "rw":
      case "roll":
        await cmdRollWaifu(sock, msg, sender, from, economy);
        break;

      case "rwx5":
      case "rw5":
      case "multirw5":
        await cmdMultiRoll(sock, msg, sender, from, economy, 5);
        break;

      case "rwx10":
      case "rw10":
      case "multirw10":
        await cmdMultiRoll(sock, msg, sender, from, economy, 10);
        break;

      case "claim":
      case "c":
      case "reclamar":
        await cmdClaim(sock, msg, sender, from, args, economy);
        break;

      case "hbattle":
      case "harembattle":
      case "batallawaifu":
      case "battlerw":
      case "dueloharem":
        await cmdHaremBattle(sock, msg, sender, from, args, getMentionedJid(msg));
        break;

      case "haccept":
      case "aceptarharem":
      case "accepthbattle":
        await cmdAcceptHaremBattle(sock, msg, sender, from, args, economy);
        break;

      case "hbcancel":
      case "cancelhbattle":
        await cmdHaremBattleCancel(sock, msg, sender, from);
        break;

      case "harem":
      case "waifus":
      case "claims": {
        const mention = getMentionedJid(msg);
        await cmdHarem(sock, msg, sender, from, args, mention);
        break;
      }

      case "charinfo":
      case "winfo":
      case "waifuinfo":
        await cmdCharInfo(sock, msg, from, args);
        break;

      case "delwaifu":
      case "delchar":
      case "deletewaifu":
        await cmdDeleteWaifu(sock, msg, sender, from, args);
        break;

      case "givechar":
      case "givewaifu":
      case "regalar": {
        const mention = getMentionedJid(msg);
        await cmdGiveChar(sock, msg, sender, from, args, mention);
        break;
      }

      case "trade":
      case "intercambiar": {
        const mention = getMentionedJid(msg);
        await cmdTrade(sock, msg, sender, from, args, mention);
        break;
      }

      case "setfav":
      case "setfavourite":
        await cmdSetFav(sock, msg, sender, from, args);
        break;

      case "delfav":
      case "deletefav":
        await cmdDelFav(sock, msg, sender, from);
        break;

      case "vote":
      case "votar":
        await cmdVote(sock, msg, sender, from, args);
        break;

      case "waifustop":
      case "waifusboard":
      case "topwaifus":
      case "wtop":
        await cmdWaifusTop(sock, msg, from, args);
        break;

      case "favoritetop":
      case "favtop":
        await cmdFavTop(sock, msg, from);
        break;

      case "serielist":
      case "slist":
      case "animelist":
        await cmdSerieList(sock, msg, from, args);
        break;

      case "serieinfo":
      case "ainfo":
      case "animeinfo":
        await cmdSerieInfo(sock, msg, from, args);
        break;

      case "gachainfo":
      case "ginfo":
      case "infogacha":
        await cmdGachaInfo(sock, msg, sender, from);
        break;

      case "setclaimmsg":
      case "setclaim":
        await cmdSetClaimMsg(sock, msg, sender, from, args);
        break;

      case "delclaimmsg":
        await cmdDelClaimMsg(sock, msg, sender, from);
        break;

      // Forzar personaje del próximo !rw / !waifu / !neko (Jinn)
      case "setrw":
      case "forzerw":
      case "forzaroll": {
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo *Jinn* puede forzar el personaje del roll." }, { quoted: msg });
          break;
        }
        await cmdSetRw(sock, msg, from, args);
        break;
      }

      case "clearrw":
      case "quitarrw": {
        if (!(await isJinn(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo *Jinn* puede quitar el forzado." }, { quoted: msg });
          break;
        }
        await cmdClearRw(sock, msg, from);
        break;
      }

      case "searchrw":
      case "buscarrw":
        await cmdSearchRw(sock, msg, from, args);
        break;

      case "haremshop":
      case "tiendawaifus":
      case "wshop":
        await cmdHaremShop(sock, msg, from, args);
        break;

      case "sell":
      case "vender":
        await cmdSell(sock, msg, sender, from, args);
        break;

      case "buycharacter":
      case "buychar":
      case "buyc":
        await cmdBuyChar(sock, msg, sender, from, args, economy);
        break;

      case "removesale":
      case "removerventa":
        await cmdRemoveSale(sock, msg, sender, from, args);
        break;

      case "charimage":
      case "waifuimage":
      case "cimage":
      case "wimage":
        await cmdCharImage(sock, msg, from, args);
        break;

      case "giveallharem": {
        const mention = getMentionedJid(msg);
        await cmdGiveAllHarem(sock, msg, sender, from, mention);
        break;
      }

      case "robwaifu":
      case "robarwaifu": {
        const mention = getMentionedJid(msg);
        await cmdRobWaifu(sock, msg, sender, from, mention);
        break;
      }

      // ── PERFILES ──────────────────────────────────────────────────────────────
      case "profile":
      case "perfil": {
        const mention = getMentionedJid(msg);
        await cmdProfile(sock, msg, sender, from, mention, gacha, economy);
        break;
      }

      case "level":
      case "lvl": {
        const mention = getMentionedJid(msg);
        await cmdLevel(sock, msg, sender, from, mention);
        break;
      }

      case "leaderboard":
      case "lboard":
      case "lb":
        await cmdLeaderboard(sock, msg, from, args);
        break;

      case "setdescription":
      case "setdesc":
        await cmdSetDescription(sock, msg, sender, from, args);
        break;

      case "deldescription":
      case "deldesc":
        await cmdDelDescription(sock, msg, sender, from);
        break;

      case "setgenre":
        await cmdSetGenre(sock, msg, sender, from, args);
        break;

      case "delgenre":
        await cmdDelGenre(sock, msg, sender, from);
        break;

      case "setbirth":
        await cmdSetBirthday(sock, msg, sender, from, args);
        break;

      case "delbirth":
        await cmdDelBirthday(sock, msg, sender, from);
        break;

      case "sethobby":
      case "setpasatiempo":
        await cmdSetHobby(sock, msg, sender, from, args);
        break;

      case "delhobby":
      case "delpasatiempo":
        await cmdDelHobby(sock, msg, sender, from);
        break;

      case "afk":
        await cmdAfk(sock, msg, sender, from, args, { resolve: (jid) => resolveAfkIdentity(sock, from, jid) });
        break;

      case "remind":
      case "recordatorio":
      case "recordar":
        await cmdRemind(sock, msg, sender, from, args);
        break;

      case "antidelete":
      case "antidel": {
        if (!isGroup) {
          await sock.sendMessage(from, { text: "Solo en grupos." }, { quoted: msg });
          break;
        }
        const senderIsAdminAd = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdminAd && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo admins." }, { quoted: msg });
          break;
        }
        const adArg = String(args[0] || "").toLowerCase();
        if (adArg === "on" || adArg === "activar") {
          setAntiDelete(db, from, true);
          await sock.sendMessage(from, { text: "✅ *Anti-delete* activado.\nCuando borren un mensaje, el bot mostrará quién y el contenido (si estaba en caché)." }, { quoted: msg });
        } else if (adArg === "off" || adArg === "desactivar") {
          setAntiDelete(db, from, false);
          await sock.sendMessage(from, { text: "❌ *Anti-delete* desactivado." }, { quoted: msg });
        } else {
          const on = isAntiDeleteOn(db, from);
          await sock.sendMessage(from, {
            text: `Anti-delete: *${on ? "ON" : "OFF"}*\nUsa: *${usedPrefix}antidelete on|off*`,
          }, { quoted: msg });
        }
        break;
      }

      case "autodl":
      case "autodlhint": {
        if (!isGroup) {
          await sock.sendMessage(from, { text: "Solo en grupos." }, { quoted: msg });
          break;
        }
        const senderIsAdminDl = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdminDl && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo admins." }, { quoted: msg });
          break;
        }
        const dlArg = String(args[0] || "").toLowerCase();
        if (dlArg === "on" || dlArg === "activar") {
          setAutoDlHint(db, from, true);
          await sock.sendMessage(from, { text: "✅ *Auto-DL hint* activado.\nSi alguien pega un link de YT/TikTok/IG/FB, el bot sugiere el comando de descarga." }, { quoted: msg });
        } else if (dlArg === "off" || dlArg === "desactivar") {
          setAutoDlHint(db, from, false);
          await sock.sendMessage(from, { text: "❌ *Auto-DL hint* desactivado." }, { quoted: msg });
        } else {
          const on = isAutoDlHintOn(db, from);
          await sock.sendMessage(from, {
            text: `Auto-DL hint: *${on ? "ON" : "OFF"}*\nUsa: *${usedPrefix}autodl on|off*`,
          }, { quoted: msg });
        }
        break;
      }

      case "antivirtex":
      case "antivirtexto": {
        if (!isGroup) {
          await sock.sendMessage(from, { text: "Solo en grupos." }, { quoted: msg });
          break;
        }
        const senderIsAdminVx = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdminVx && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo admins." }, { quoted: msg });
          break;
        }
        const vxArg = String(args[0] || "").toLowerCase();
        if (vxArg === "on" || vxArg === "activar") {
          setAntiVirtex(db, from, true);
          await sock.sendMessage(from, { text: "✅ *Anti-virtex* activado. Se borrarán mensajes enormes o con caracteres raros." }, { quoted: msg });
        } else if (vxArg === "off" || vxArg === "desactivar") {
          setAntiVirtex(db, from, false);
          await sock.sendMessage(from, { text: "❌ *Anti-virtex* desactivado." }, { quoted: msg });
        } else {
          const on = isAntiVirtexOn(db, from);
          await sock.sendMessage(from, { text: `Anti-virtex: *${on ? "ON" : "OFF"}*\nUsa: *${usedPrefix}antivirtex on|off*` }, { quoted: msg });
        }
        break;
      }

      case "poll":
      case "encuesta":
        await cmdPoll(sock, msg, from, args);
        break;

      case "clan":
      case "clanes":
        await cmdClan(sock, msg, sender, from, args, economy);
        break;

      case "cadena":
      case "wordchain":
      case "palabras":
        await cmdWordChain(sock, from, msg, args, sender, {
          isOwner: senderIsOwner,
          isAdmin: async () => (await isAdmin(sock, from, sender, msg)) || (await isSocketOwner(sock, sender, senderIsOwner, msg, from)),
        });
        break;

      case "rankcard":
      case "card":
      case "tarjetarank": {
        try {
          const target = getMentionedJid(msg) || sender;
          const pdata = profiles.loadProfiles();
          const puser = profiles.getProfileUser(pdata, target, from);
          const { level, currentXP, needed } = profiles.getLevelFromXP(puser.xp || 0);
          let coins = 0, bank = 0, chars = 0, ssr = 0;
          try {
            const ecoData = economy.loadEconomy();
            const ecoUser = economy.getEcoUser(ecoData, target);
            coins = ecoUser.wallet || 0;
            bank = ecoUser.bank || 0;
          } catch {}
          try {
            const gdata = gacha.loadGacha();
            const gu = gacha.getUser(gdata, target, from);
            chars = (gu.harem || []).length;
            ssr = (gu.harem || []).filter((h) => h.rarity === "SSR").length;
          } catch {}
          let name = String(target).split("@")[0];
          try {
            const result = await sock.onWhatsApp(target);
            const p = Array.isArray(result) ? result[0] : result;
            if (p?.notify) name = p.notify;
          } catch {}
          const prem = typeof isSubBotPremium === "function" && isSubBotPremium(sock);
          const buf = await buildRankCard({
            sock, jid: target, name,
            level, xp: currentXP, xpNeeded: needed,
            coins, bank, chars, ssr,
            msgs: puser.msgCount || 0,
            premium: Boolean(prem),
          });
          await sock.sendMessage(from, {
            image: buf,
            caption: `🏅 Rank card de @${String(target).split("@")[0]}${prem ? " 🔥" : ""}`,
            mentions: [target],
          }, { quoted: msg });
        } catch (e) {
          logError("rankcard:", e);
          await sock.sendMessage(from, { text: `❌ No pude generar la card.\n${String(e.message || e).slice(0, 120)}` }, { quoted: msg });
        }
        break;
      }

      case "marry":
      case "casarse": {
        // v2.6.221 · Se acepta @mención o responder al mensaje de la persona.
        const mention = getMentionedJid(msg) || getQuotedParticipant(msg) || null;
        if (!mention) { await cmdMarry(sock, msg, sender, from, null); break; }
        // Clave de perfil: en privado el número real (la misma que usa
        // !profile en privado); en grupo la forma de siempre.
        const me = await resolveUserIdentity(sock, from, sender);
        const other = await resolveUserIdentity(sock, from, mention);
        const meAliases = [...me.aliases, msg.__senderPn, ...(msg.__selfJids || [])].filter(Boolean);
        await cmdMarry(sock, msg, sender, from, mention, {
          isGroup,
          senderKey: isGroup ? sender : (me.canon || sender),
          targetKey: isGroup ? mention : (other.canon || mention),
          senderAliases: meAliases,
          targetAliases: other.aliases,
        });
        break;
      }

      case "divorce":
      case "divorciarse": {
        const me = await resolveUserIdentity(sock, from, sender);
        await cmdDivorce(sock, msg, sender, from, {
          senderKey: isGroup ? sender : (me.canon || sender),
          senderAliases: [...me.aliases, msg.__senderPn, ...(msg.__selfJids || [])].filter(Boolean),
        });
        break;
      }

      // ── !ship <@user1> <@user2> — calculadora de amor entre dos personas.
      // El porcentaje es determinístico (hash del par de JIDs, sin importar
      // el orden en que se mencionen), así el resultado es siempre el mismo
      // para ese par. PORTADO de Naufrabot-base.
      case "ship": {
        if (!isGroup) { await sock.sendMessage(from, { text: "💞 Este comando solo funciona en grupos." }); break; }
        const shipMentions = getCtxInfo(msg)?.mentionedJid || [];
        if (shipMentions.length < 2) {
          await sock.sendMessage(from, { text: `💞 Menciona a dos personas para calcular su *nivel de amor*.\nEj: *${usedPrefix}ship @user1 @user2*` });
          break;
        }
        try {
          const [user1, user2] = shipMentions;
          const pairKey = [bareNumber(user1), bareNumber(user2)].sort().join("+");
          const loveRate = Math.floor(Math.random() * 100) + 1;

          const corazon = loveRate >= 80 ? "💞" : loveRate >= 50 ? "💘" : loveRate >= 25 ? "💔" : "🥀";
          const barLength = 10;
          const filled = Math.round((loveRate / 100) * barLength);
          const bar = "🩷".repeat(filled) + "🤍".repeat(barLength - filled);

          const captionShip =
            `${corazon} *CALCULADORA DE AMOR* ${corazon}\n\n` +
            `@${user1.split("@")[0]} 💖 @${user2.split("@")[0]}\n\n` +
            `${bar}\n` +
            `*${loveRate}% de compatibilidad*`;

          // Imagen local: foto de cada usuario + corazón + barra con porcentaje.
          let shipImage = null;
          try {
            const [av1, av2] = await Promise.all([
              resolveAvatarBuffer(sock, [user1]),
              resolveAvatarBuffer(sock, [user2]),
            ]);
            shipImage = await buildShipCard({ rate: loveRate, avatar1: av1, avatar2: av2 });
          } catch (imgErr) {
            logError("Error generando imagen de ship:", imgErr);
          }

          if (shipImage) {
            await sock.sendMessage(from, { image: shipImage, caption: captionShip, mentions: [user1, user2] }, { quoted: msg });
          } else {
            await sock.sendMessage(from, { text: captionShip, mentions: [user1, user2] }, { quoted: msg });
          }
        } catch (error) {
          logError("Error en ship:", error);
          await sock.sendMessage(from, { text: "❌ No pude calcular el ship." });
        }
        break;
      }

      // ── UTILIDADES ───────────────────────────────────────────────────────────
      case "get":
      case "fetch": {
        try {
          const urlArg = args[0];
          if (!urlArg || !/^https?:\/\//i.test(urlArg)) {
            await sock.sendMessage(from, {
              text: `☆ Ingresa un enlace válido que comience con http o https.\n☆ Ej: *${settings.prefix}get https://api.example.com*`,
            });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          // v2.6.225 · Descarga protegida: tope real de 60 MB (también sin
          // content-length), 30 s máximo y sin direcciones internas (SSRF).
          const { safeFetch, userMessage: safeFetchMsg } = require("./lib/safeFetch");
          const GET_MAX_BYTES = 60 * 1024 * 1024;
          let res;
          try {
            res = await safeFetch(urlArg, { maxBytes: GET_MAX_BYTES, timeoutMs: 30_000 });
          } catch (e) {
            logError("get: descarga rechazada:", e?.code || "", e?.message || e);
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, { text: `☆彡 ${safeFetchMsg(e, { maxBytes: GET_MAX_BYTES })}` });
            break;
          }
          if (!res.ok) {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, { text: `☆彡 El enlace respondió con error (HTTP ${res.status}).` });
            break;
          }
          const contentType = res.contentType || "";
          if (/text|json|xml/i.test(contentType)) {
            const raw = res.buffer.toString("utf8");
            let pretty = raw;
            if (contentType.includes("json")) {
              try { pretty = JSON.stringify(JSON.parse(raw), null, 2); } catch {}
            }
            if (pretty.length > 3500) {
              const ext = contentType.includes("json") ? "json" : contentType.includes("html") ? "html" : "txt";
              await sock.sendMessage(from, {
                document: Buffer.from(pretty, "utf8"),
                fileName: `respuesta_${Date.now()}.${ext}`,
                mimetype: contentType.split(";")[0] || "text/plain",
              });
            } else {
              await sock.sendMessage(from, { text: `🔮 *Respuesta invocada*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` + "```" + pretty.slice(0, 3500) + "```" });
            }
          } else {
            await sock.sendMessage(from, {
              document: res.buffer,
              fileName: `archivo_${Date.now()}`,
              mimetype: contentType || "application/octet-stream",
            });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en get:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude realizar la solicitud. Prueba más tarde.`,
          });
        }
        break;
      }

      case "pfp":
      case "getpic": {
        try {
          const mention = getMentionedJid(msg);
          const quotedParticipant = getQuotedParticipant(msg);
          const target = mention || quotedParticipant || sender;
          await reactToMessage(sock, msg, "🕒");
          const img = await sock.profilePictureUrl(target, "image").catch(() => null);
          if (!img) {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, {
              text: `☆彡 No pude ver el retrato de @${target.split("@")[0]}.`,
              mentions: [target],
            });
            break;
          }
          await sock.sendMessage(from, { image: { url: img }, caption: `🪞 *Retrato de* @${target.split("@")[0]}`, mentions: [target] }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en pfp:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude obtener la foto de perfil.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "git":
      case "gitclone": {
        try {
          const query = args.join(" ").trim();
          if (!query) {
            await sock.sendMessage(from, {
              text: `☆ Ingresa un enlace o nombre de repositorio de GitHub.\n☆ Ej: *${settings.prefix}git https://github.com/WhiskeySockets/Baileys*`,
            });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const directMatch = query.match(/^(?:https:\/\/|git@)github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
          let owner, repoName;
          if (directMatch) {
            [, owner, repoName] = directMatch;
          } else {
            const searchRes = await fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(query)}`);
            const searchData = await searchRes.json();
            if (!searchData.items?.length) {
              await reactToMessage(sock, msg, "❌");
              await sock.sendMessage(from, { text: "☆彡 No se encontraron repositorios con ese nombre." });
              break;
            }
            owner = searchData.items[0].owner.login;
            repoName = searchData.items[0].name;
          }
          const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}`);
          if (!repoRes.ok) throw new Error(`GitHub respondió con estado ${repoRes.status}`);
          const repo = await repoRes.json();
          const info =
            `📦 *Repositorio encontrado ⋆ ${repo.full_name}*\n` +
            `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
            `☆ Descripción ⋆ ${repo.description || "Sin descripción"}\n` +
            `☆ Estrellas ⋆ ${repo.stargazers_count}\n` +
            `☆ Forks ⋆ ${repo.forks}\n` +
            `☆ Issues abiertos ⋆ ${repo.open_issues}\n` +
            `☆ Lenguaje ⋆ ${repo.language || "N/D"}\n` +
            `☆ Actualizado ⋆ ${new Date(repo.updated_at).toLocaleDateString("es")}\n` +
            `☆ Enlace ⋆ ${repo.html_url}`;
          await sock.sendMessage(from, { text: info });
          // v2.6.225 · El zip se cuenta mientras baja: si pasa de 90 MB se
          // corta (antes, sin content-length, se descargaba entero a la RAM).
          {
            const { safeFetch } = require("./lib/safeFetch");
            let zipRes = null;
            try {
              zipRes = await safeFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/zipball`, {
                maxBytes: 90 * 1024 * 1024,
                timeoutMs: 120_000,
              });
            } catch (e) {
              if (e?.code === "TOO_BIG") {
                await sock.sendMessage(from, { text: "☆彡 El repositorio es demasiado grande para enviarlo como archivo (máximo 90 MB)." });
              } else {
                logError("gitclone zip:", e?.code || "", e?.message || e);
                await sock.sendMessage(from, { text: "☆彡 No pude descargar el zip del repositorio. Prueba más tarde." });
              }
            }
            if (zipRes?.ok) {
              await sock.sendMessage(from, { document: zipRes.buffer, fileName: `${repoName}.zip`, mimetype: "application/zip" });
            }
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en gitclone:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude obtener el repositorio.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "read":
      case "readvo":
      case "readviewonce":
      case "revelar":
      case "reveal":
      case "vv":
      case "openvo": {
        // Revela "ver una vez":
        //  - Usuarios normales → solo FOTOS
        //  - Premium / owner → fotos, videos y audios
        try {
          const ctx = getCtxInfo(msg)
            || msg.message?.imageMessage?.contextInfo
            || msg.message?.videoMessage?.contextInfo
            || msg.message?.buttonsResponseMessage?.contextInfo
            || null;

          const quotedRaw = ctx?.quotedMessage || null;
          const stanzaId = ctx?.stanzaId || null;

          // v2.6.70 · Consultar la caché y el msgStore ANTES de la puerta
          // wrapper/flag: WhatsApp a veces entrega el citado "pelado"
          // (sin wrapper view-once ni flag, solo la miniatura) y antes
          // se rechazaba aunque la caché tuviera el media completo. El
          // msgStore guarda todos los protos en sesión y rescata casos
          // en que el guardado en caché no ocurrió. También se permite
          // stanzaId sin quotedMessage.
          const voCache = require("./lib/viewOnceCache");
          const cached = stanzaId ? voCache.get(stanzaId) : null;
          let storeProto = null;
          try { storeProto = stanzaId && sock.__msgStore?.get ? ((await Promise.resolve(sock.__msgStore.get({ id: stanzaId })).catch(() => null)) || null) : null; } catch (_) {} // v2.6.221: en un sub se lo pide al worker
          const storeInfo = storeProto ? voCache.inspect({ key: { id: stanzaId }, message: storeProto }) : null;
          const cachedInfo = cached?.msg ? voCache.inspect(cached.msg) : null;

          if (!quotedRaw && !cached && !storeInfo) {
            await sock.sendMessage(from, {
              text:
                `▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜\n` +
                `┊ ❄️ ⌈ *REVELAR · VER UNA VEZ* ⌋ ⚔\n` +
                `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
                `┊ Responde a un mensaje *ver una vez*.\n` +
                `┊ ✦ Normal › solo *fotos*\n` +
                `┊ ✦ Premium › fotos, *videos* y *audios*\n` +
                `┊ ✎ \`${settings.prefix}revelar\`  ·  \`${settings.prefix}vv\`\n` +
                `▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟`,
            }, { quoted: msg });
            break;
          }

          const isViewOnceWrapper = Boolean(quotedRaw && (
            quotedRaw.viewOnceMessage ||
            quotedRaw.viewOnceMessageV2 ||
            quotedRaw.viewOnceMessageV2Extension
          ));
          const real = quotedRaw ? unwrapViewOnce(quotedRaw) : null;
          const mediaHasViewOnceFlag = Boolean(
            real?.imageMessage?.viewOnce ||
            real?.videoMessage?.viewOnce ||
            real?.audioMessage?.viewOnce
          );

          const quotedHasPayload = Boolean(
            real?.imageMessage?.mediaKey || real?.imageMessage?.directPath || real?.imageMessage?.url ||
            real?.videoMessage?.mediaKey || real?.videoMessage?.directPath || real?.videoMessage?.url ||
            real?.audioMessage?.mediaKey || real?.audioMessage?.directPath || real?.audioMessage?.url ||
            real?.ptvMessage?.mediaKey || real?.ptvMessage?.directPath
          );

          if (!isViewOnceWrapper && !mediaHasViewOnceFlag && !cached && !storeInfo && !quotedHasPayload) {
            await sock.sendMessage(from, {
              text:
                `┊ ⚠️ Solo puedo revelar mensajes de\n` +
                `┊ *ver una vez* (foto, video o audio).\n` +
                `┊ Ese mensaje no es de una sola vista.`,
            }, { quoted: msg });
            break;
          }

          // v2.6.70 · Tipo y nodo desde la mejor fuente disponible: la
          // copia guardada trae directPath/mediaKey completos; el citado
          // puede venir pelado (solo miniatura).
          let type = null;
          if (cachedInfo?.type) type = cachedInfo.type;
          else if (cached?.type) type = cached.type;
          else if (storeInfo?.type) type = storeInfo.type;
          else if (real?.imageMessage) type = "imageMessage";
          else if (real?.videoMessage) type = "videoMessage";
          else if (real?.audioMessage) type = "audioMessage";
          else if (real?.ptvMessage) {
            real.videoMessage = real.ptvMessage;
            type = "videoMessage";
          }
          const cachedNode = type ? (cachedInfo?.real?.[type] || null) : null;
          const storeNode = type ? (storeInfo?.real?.[type] || null) : null;
          const quotedNode = type ? (real?.[type] || null) : null;
          const mediaNode = cachedNode || storeNode || quotedNode;

          if (!type || !mediaNode) {
            await sock.sendMessage(from, {
              text:
                `┊ ⚠️ Solo se revelan *fotos, videos y audios*\n` +
                `┊ de una sola vista. Este tipo no es compatible.`,
            }, { quoted: msg });
            break;
          }

          // Premium SOLO para: owner principal del bot, o dueño del sub-bot PREMIUM.
          // Un usuario random en un grupo con sub-bot premium NO cuenta como premium.
          let isPremiumUser = false;
          if (senderIsOwner || (typeof isPrimaryOwner === "function" && isPrimaryOwner(sender, settings, msg))) {
            isPremiumUser = true;
          } else if (await isSocketOwner(sock, sender, senderIsOwner, msg, from)) {
            // Dueño del socket: en sub-bot requiere que el sub-bot sea premium;
            // en bot principal solo los owners globales (ya cubiertos arriba).
            if (isSubBotSock(sock)) {
              isPremiumUser = typeof isSubBotPremium === "function" && isSubBotPremium(sock);
            }
          }

          if (type !== "imageMessage" && !isPremiumUser) {
            const kind = type === "videoMessage" ? "videos" : "audios";
            await sock.sendMessage(from, {
              text:
                `▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜\n` +
                `┊ 🔒 ⌈ *SOLO PREMIUM* ⌋ ⚔\n` +
                `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
                `┊ Los usuarios normales solo pueden\n` +
                `┊ revelar *fotos* de una sola vista.\n` +
                `┊ Revelar *${kind}* requiere *Premium*.\n` +
                `┊ ⚔️ *Esdeath*\n` +
                `▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟`,
            }, { quoted: msg });
            break;
          }

          await reactToMessage(sock, msg, "👁️");

          const mediaKey = {
            remoteJid: from,
            id: stanzaId || msg.key?.id,
            fromMe: Boolean(ctx?.participant ? false : msg.key?.fromMe),
            participant: ctx?.participant || undefined,
          };

          let buffer = null;
          if (cached?.buffer) buffer = cached.buffer;
          if (!buffer && cached?.cdnUrl) {
            try { const r = await fetch(cached.cdnUrl, { signal: AbortSignal.timeout(60000) }); if (r.ok) buffer = Buffer.from(await r.arrayBuffer()); } catch (_) {}
          }

          // v2.6.70 · Intentos en orden de fiabilidad. Antes nunca se
          // probaba el nodo cacheado DESENVUELTO ni
          // downloadContentFromMessage, y lastErr se perdía.
          const dlOpts = {
            reuploadRequest: sock.updateMediaMessage,
            logger: pino({ level: "silent" }),
          };
          const baileysType = type === "imageMessage" ? "image" : type === "videoMessage" ? "video" : "audio";
          const attempts = [];
          if (cached?.msg) attempts.push(() => downloadMediaMessage(cached.msg, "buffer", {}, dlOpts));
          if (cachedNode) attempts.push(() => downloadMediaMessage({ key: mediaKey, message: { [type]: cachedNode } }, "buffer", {}, dlOpts));
          if (cachedNode && typeof downloadContentFromMessage === "function") {
            attempts.push(async () => {
              const stream = await downloadContentFromMessage(cachedNode, baileysType);
              const chunks = [];
              for await (const chunk of stream) chunks.push(chunk);
              return Buffer.concat(chunks);
            });
          }
          if (storeProto) attempts.push(() => downloadMediaMessage({ key: mediaKey, message: storeProto }, "buffer", {}, dlOpts));
          if (storeNode) attempts.push(() => downloadMediaMessage({ key: mediaKey, message: { [type]: storeNode } }, "buffer", {}, dlOpts));
          if (quotedNode) attempts.push(() => downloadMediaMessage({ key: mediaKey, message: { [type]: quotedNode } }, "buffer", {}, dlOpts));
          if (quotedRaw) attempts.push(() => downloadMediaMessage({ key: mediaKey, message: quotedRaw }, "buffer", {}, dlOpts));
          if (quotedNode) attempts.push(() => downloadMediaMessage({ key: msg.key, message: { [type]: quotedNode } }, "buffer", {}, dlOpts));

          // v2.6.83 · Rescate por re-subida: el citado llega sin url ni
          // directPath ("No valid media URL or directPath"), pero conserva
          // mediaKey/fileSha256. updateMediaMessage pide al dispositivo del
          // remitente que re-suba el media y devuelve un nodo fresco con
          // directPath: rescata los casos en que la caché no guardó el
          // mensaje (bot caído al llegar, sincronización tardía).
          if (quotedNode?.mediaKey && typeof sock.updateMediaMessage === "function") {
            attempts.push(async () => {
              const refreshed = await sock.updateMediaMessage({ key: mediaKey, message: { [type]: quotedNode } });
              const info = refreshed ? voCache.inspect(refreshed) : null;
              const node = info?.real?.[type] || null;
              if (!node) throw new Error("re-subida sin nodo fresco");
              return downloadMediaMessage({ key: mediaKey, message: { [type]: node } }, "buffer", {}, dlOpts);
            });
          }

          let lastErr = null;
          for (const attempt of buffer ? [] : attempts) {
            try {
              buffer = await attempt();
              if (buffer && buffer.length > 100) break;
              buffer = null;
            } catch (e) {
              lastErr = e;
              buffer = null;
            }
          }

          if (!buffer || buffer.length < 100) {
            const errMsg = String(lastErr?.message || lastErr || "");
            const errTxt = errMsg ? ` (último error: ${errMsg.slice(0, 160)})` : "";
            const emptyKey = /empty media key|derive from empty/i.test(errMsg)
              || (mediaNode && (!mediaNode.mediaKey || (Buffer.isBuffer(mediaNode.mediaKey) && !mediaNode.mediaKey.length)));
            if (emptyKey) {
              throw new Error(
                "WhatsApp no entregó la clave del media a este dispositivo (cambio de nov 2026). " +
                "Vuelve a vincular el bot (borra auth y empareja de nuevo). Con identidad Android sí llegan los «ver una vez». " +
                "Mientras, pide el media en modo normal." + errTxt
              );
            }
            if (!cached && !storeInfo) {
              throw new Error(`El bot no guardó ese mensaje (llegó con el bot apagado o pasó >2 h). Responde !vv apenas llegue.${errTxt}`);
            }
            // v2.6.88: con caché/store el mensaje SÍ se guardó; el fallo
            // es de descarga (CDN/clave), no de captura. Decirlo claro.
            throw new Error(`El bot sí guardó el mensaje, pero WhatsApp no dejó descargarlo ahora (puede haber expirado en el CDN).${errTxt}`);
            throw new Error(`WhatsApp ya no deja descargar el media (expiró o visto). Pide que lo reenvíen.${errTxt}`);
          }

          const originalCaption = (mediaNode?.caption || "").trim();
          const kindLabel = type === "imageMessage" ? "FOTO" : type === "videoMessage" ? "VIDEO" : "AUDIO";
          const revealCaption =
            `▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜\n` +
            `┊ 👁️ ⌈ *REVELADO · ${kindLabel}* ⌋ ⚔\n` +
            `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
            (originalCaption ? `┊ ${originalCaption}\n` : "") +
            `┊ ⚔️ *Esdeath* · ver una vez\n` +
            `▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟`;

          if (type === "imageMessage") {
            await sock.sendMessage(from, {
              image: buffer,
              caption: revealCaption,
              mimetype: mediaNode?.mimetype || "image/jpeg",
            }, { quoted: msg });
          } else if (type === "videoMessage") {
            await sock.sendMessage(from, {
              video: buffer,
              caption: revealCaption,
              mimetype: mediaNode?.mimetype || "video/mp4",
            }, { quoted: msg });
          } else {
            await sock.sendMessage(from, {
              audio: buffer,
              mimetype: mediaNode?.mimetype || "audio/ogg; codecs=opus",
              ptt: Boolean(mediaNode?.ptt),
            }, { quoted: msg });
            await sock.sendMessage(from, { text: revealCaption }, { quoted: msg });
          }

          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en readviewonce:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text:
              `┊ ⚠️ No pude revelar ese mensaje.\n` +
              `┊ Puede que ya se haya visto, haya expirado\n` +
              `┊ o WhatsApp no entregó el media al bot.\n\n` +
              errHint(error).trimStart(),
          }, { quoted: msg });
        }
        break;
      }

      case "translate":
      case "trad":
      case "traducir": {
        try {
          const defaultLang = "es";
          let lang = args[0];
          let text = "";
          const quotedText = getQuotedText(msg);
          if (lang && /^[a-z]{2}$/i.test(lang)) {
            text = args.slice(1).join(" ") || quotedText;
          } else {
            lang = defaultLang;
            text = args.join(" ") || quotedText;
          }
          text = (text || "").trim();
          if (!text) {
            await sock.sendMessage(from, {
              text: `☆ Ingresa el idioma (código de 2 letras) seguido del texto, o responde a un mensaje.\n☆ Ej: *${settings.prefix}translate en Hola mundo*`,
            });
            break;
          }
          await reactToMessage(sock, msg, "🌐");
          const apiUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(lang.toLowerCase())}&dt=t&q=${encodeURIComponent(text)}`;
          const res = await fetch(apiUrl);
          if (!res.ok) throw new Error(`El servicio de traducción respondió con estado ${res.status}`);
          const data = await res.json();
          const translated = (data?.[0] || []).map((chunk) => chunk[0]).join("");
          const detectedLang = data?.[2] || "?";
          if (!translated) throw new Error("No se recibió una traducción válida.");
          await sock.sendMessage(from, {
            text: `🌐 *Traducción nocturna*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n☆ ${detectedLang} ⟶ ${lang.toLowerCase()}\n\n${translated}`,
          }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en translate:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude traducir el texto.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "tourl": {
        try {
          const stickerMsgTourl = getQuotedStickerMessage(msg);
          let targetMessage, mimetype;
          if (isImage) { targetMessage = msg; mimetype = directMessage.imageMessage.mimetype; }
          else if (quotedImage) { targetMessage = { key: msg.key, message: { imageMessage: quotedImageMessage } }; mimetype = quotedImageMessage.mimetype; }
          else if (isVideo) { targetMessage = msg; mimetype = directVideoNode.mimetype; }
          else if (quotedVideo) { targetMessage = { key: msg.key, message: videoContentMessage(quotedVideoMessage, quotedVideoIsPtv) }; mimetype = quotedVideoMessage.mimetype; }
          else if (stickerMsgTourl) { targetMessage = { key: msg.key, message: { stickerMessage: stickerMsgTourl } }; mimetype = stickerMsgTourl.mimetype || "image/webp"; }
          else {
            await sock.sendMessage(from, { text: `☆ Responde a una imagen, video o sticker con *${settings.prefix}tourl*.` });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const buffer = await downloadTargetMessage(targetMessage);
          const ext = (mimetype || "application/octet-stream").split("/")[1]?.split(";")[0] || "bin";
          // Primero el Permafrost CDN propio (si tiene API key); si no, multi-host (uguu → 0x0 → catbox → stellar)
          let url = null, durTxt = "temporal, ~3h";
          try {
            const pf = require("./lib/permafrostCdn");
            if (pf.enabled()) {
              const r = await pf.upload(buffer, mimetype, { filename: `esdeath_${Date.now()}.${ext}` });
              url = r.url;
              durTxt = `Permafrost, ${pf.describeExpiry(r.expires)}`;
            }
          } catch (e) {
            logError("[tourl] Permafrost:", e?.message || e);
          }
          if (!url) url = await uploadBufferToUguu(buffer, mimetype, ext);
          const sizeKb = (buffer.length / 1024).toFixed(1);
          await sock.sendMessage(from, {
            text: `🔗 *Portal invocado* (${durTxt})\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n☆ URL ⋆ ${url}\n☆ Tipo ⋆ ${mimetype}\n☆ Peso ⋆ ${sizeKb} KB`,
          }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en tourl:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude subir el archivo.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      case "removebg": {
        try {
          let targetMessage, mimetype;
          if (isImage) { targetMessage = msg; mimetype = directMessage.imageMessage.mimetype; }
          else if (quotedImage) { targetMessage = { key: msg.key, message: { imageMessage: quotedImageMessage } }; mimetype = quotedImageMessage.mimetype; }
          else {
            await sock.sendMessage(from, { text: `☆ Responde a una imagen (o envíala junto al comando) con *${settings.prefix}removebg*.` }, { quoted: msg });
            break;
          }
          const buffer = await downloadMediaMessage(targetMessage, "buffer", {}, {});
          await handleRemoveBg(sock, from, msg, buffer, mimetype);
        } catch (error) {
          logError("Error en removebg:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `☆彡 No pude procesar esa imagen.${errHint(String(error.message))}` }, { quoted: msg });
        }
        break;
      }

      // v2.6.205 · !shazam/!whatmusic → plugins/songfinder.js (ES-DEATH.API; este case solo decía "desactivado").

      // ── PVT (video → nota de video) ──────────────────────────────────────────
      // PORTADO de Yuta-Okotsu-Bot-MD (plugins/misc/pvt.js): convierte un video
      // (propio o citado) en nota de video circular (ptv: true). Reutiliza la
      // detección de video/quotedVideo ya declarada arriba en el handler.
      case "pvt": {
        try {
          let targetMessage;
          if (isVideo) {
            targetMessage = msg;
          } else if (quotedVideo) {
            targetMessage = { key: msg.key, message: videoContentMessage(quotedVideoMessage, quotedVideoIsPtv) };
          } else {
            await sock.sendMessage(from, { text: `☆ Responde a un video (o envíalo junto al comando) con *${settings.prefix}pvt* para convertirlo en nota de video.` });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const videoBuffer = await downloadTargetMessage(targetMessage);
          if (!videoBuffer || !videoBuffer.length) throw new Error("Buffer de video vacío.");
          await sock.sendMessage(from, {
            video: videoBuffer,
            mimetype: "video/mp4",
            ptv: true,
          }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en pvt:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `☆彡 No pude convertir el video a nota.${errHint(String(error.message))}` });
        }
        break;
      }

      // ── TOVIDEO (nota de video → video normal) ─────────────────────────────
      // v2.6.70 · Inverso de !pvt: descarga una nota de vídeo circular
      // (ptvMessage) y la reenvía como vídeo normal, sin flag ptv. Si el
      // citado ya es un vídeo normal, avisa y no reenvía (evita duplicar
      // el mismo vídeo en el chat).
      case "tovideo":
      case "ptv2video":
      case "nota": {
        try {
          let node = null;
          let isPtv = false;
          let direct = false;
          if (quotedVideoInfo) {
            node = quotedVideoMessage;
            isPtv = quotedVideoIsPtv;
          } else if (directVideoNode) {
            node = directVideoNode;
            isPtv = directVideoIsPtv;
            direct = true;
          }
          if (!node) {
            await sock.sendMessage(from, { text: `☆ Responde a una *nota de video* (la circular) con *${settings.prefix}tovideo* para convertirla en video normal.` }, { quoted: msg });
            break;
          }
          if (!isPtv) {
            await sock.sendMessage(from, { text: `☆ Ese ya es un *video normal*, no una nota de video circular. No hace falta convertirlo.` }, { quoted: msg });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const videoBuffer = direct
            ? await downloadMediaMessage(msg, "buffer", {}, {})
            : await downloadVideoNode(sock, msg, node, true);
          if (!videoBuffer || !videoBuffer.length) throw new Error("Buffer de video vacío.");
          await sock.sendMessage(from, {
            video: videoBuffer,
            mimetype: "video/mp4",
          }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en tovideo:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `☆彡 No pude convertir la nota a video.${errHint(String(error.message))}` }, { quoted: msg });
        }
        break;
      }

      // ── REPORT (reporte a staff) ────────────────────────────────────────────
      // PORTADO de Yuta-Okotsu-Bot-MD (plugins/utilidades/report.js). Cualquier
      // usuario puede reportar un problema o a otro usuario; se envía al grupo
      // de staff configurado en settings.reports.groupInviteCode, junto con el
      // mensaje citado (reenviado) si el reporte fue una respuesta a un mensaje.
      case "report":
      case "reportar": {
        try {
          const reportQuotedCtx = getCtxInfo(msg);
          const reportText = args.join(" ").trim();
          if (!reportText && !reportQuotedCtx?.stanzaId) {
            await sock.sendMessage(from, {
              text: `☆ Escribe el motivo del reporte o responde a un mensaje.\n\n✎ *Ejemplo:* ${settings.prefix}report el usuario me está enviando spam`,
            });
            break;
          }

          const reportGroupJid = await resolveReportGroupJid(sock);
          if (!reportGroupJid) {
            await sock.sendMessage(from, { text: "❌ No se pudo resolver el grupo de reportes. Verifica settings.reports.groupInviteCode." });
            break;
          }

          const senderNum = bareNumber(sender);
          // BUG FIX: `groupName` no existía en este scope (ReferenceError → el reporte
          // fallaba siempre que se usaba dentro de un grupo).
          let reportGroupName = "Grupo";
          if (isGroup) {
            try { reportGroupName = (await getGroupMetadataCached(sock, from))?.subject || "Grupo"; } catch {}
          }
          const origen = isGroup ? `Grupo: "${reportGroupName}"` : "Chat privado";

          let reportBody =
            `╭━━━━━━━━━━━○\n` +
            `│🚨 *NUEVO REPORTE*\n` +
            `│\n` +
            `│【👤】*De:* @${senderNum}\n` +
            `│【📍】*Origen:* ${origen}\n`;
          reportBody += reportText
            ? `│【📝】*Motivo:* "${reportText}"\n`
            : `│【📝】*Motivo:* (mensaje citado abajo)\n`;
          reportBody += `╰━━━━━━━━━━━━━○`;

          const sendReport = async (s) => {
            if (reportQuotedCtx?.stanzaId) {
              await s.sendMessage(reportGroupJid, {
                forward: {
                  key: {
                    remoteJid: from,
                    id: reportQuotedCtx.stanzaId,
                    participant: reportQuotedCtx.participant,
                    fromMe: false,
                  },
                  message: reportQuotedCtx.quotedMessage,
                },
              });
            }
            await s.sendMessage(reportGroupJid, { text: reportBody, mentions: [`${senderNum}@s.whatsapp.net`] });
          };

          const delivered = await deliverReport(sock, reportGroupJid, sendReport);
          if (delivered.ok) {
            await reactToMessage(sock, msg, "✅");
            await sock.sendMessage(from, { text: "✅ Tu reporte fue enviado al equipo de staff. ¡Gracias!" });
          } else {
            // Nunca se pierde: queda guardado para el staff.
            const saved = savePendingReport({
              at: new Date().toISOString(),
              from,
              sender: senderNum,
              origen,
              motivo: reportText || "(mensaje citado)",
              quotedId: reportQuotedCtx?.stanzaId || null,
              error: String(delivered.error?.message || delivered.error || "").slice(0, 300),
            });
            logError("Reporte no entregado al grupo de staff:", delivered.error);
            await reactToMessage(sock, msg, saved ? "✅" : "❌");
            await sock.sendMessage(from, {
              text: saved
                ? "✅ Tu reporte quedó registrado para el equipo de staff. ¡Gracias!"
                : "❌ No se pudo enviar el reporte. Inténtalo de nuevo en unos minutos.",
            });
          }
        } catch (error) {
          logError("Error en report:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `❌ No se pudo enviar el reporte.\n> ${String(error.message).slice(0, 300)}` });
        }
        break;
      }

      case "say":
      case "decir": {
        try {
          const stickerMsgSay = getQuotedStickerMessage(msg);
          const quotedAudioMessage = unwrapViewOnce(getCtxInfo(msg)?.quotedMessage)?.audioMessage || null;
          const userText = extractRawCommandText(body, usedPrefix);
          const quotedText = getQuotedText(msg);
          const textToSend = userText || quotedText;

          let groupMentions = [];
          if (isGroup && textToSend) {
            // v2.6.60 · por la caché compartida (5 min) en vez de pedirla fresca
            const metadata = await groupMetaShared(sock, from).catch(() => null);
            const participants = metadata?.participants || [];
            groupMentions = participants.map((p) => p.id).filter((jid) => textToSend.includes(bareNumber(jid)));
          }

          await reactToMessage(sock, msg, "🕒");

          if (quotedImage) {
            const buffer = await downloadMediaMessage({ key: msg.key, message: { imageMessage: quotedImageMessage } }, "buffer", {}, {});
            await sock.sendMessage(from, { image: buffer, caption: textToSend || quotedImageMessage.caption || "", mentions: groupMentions });
          } else if (quotedVideo) {
            const buffer = await downloadVideoNode(sock, msg, quotedVideoMessage, quotedVideoIsPtv);
            await sock.sendMessage(from, { video: buffer, caption: textToSend || quotedVideoMessage.caption || "", mimetype: "video/mp4", mentions: groupMentions });
          } else if (stickerMsgSay) {
            const buffer = await downloadMediaMessage({ key: msg.key, message: { stickerMessage: stickerMsgSay } }, "buffer", {}, {});
            await sock.sendMessage(from, { sticker: buffer });
          } else if (quotedAudioMessage) {
            const buffer = await downloadMediaMessage({ key: msg.key, message: { audioMessage: quotedAudioMessage } }, "buffer", {}, {});
            await sock.sendMessage(from, { audio: buffer, mimetype: "audio/ogg; codecs=opus", ptt: quotedAudioMessage.ptt || false });
          } else if (textToSend) {
            await sock.sendMessage(from, { text: textToSend, mentions: groupMentions });
          } else {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, {
              text: `☆ Escribe un texto o responde a un mensaje/media para que lo repita.\n☆ Ej: *${settings.prefix}say Hola a todos*`,
            });
            break;
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en say:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude repetir ese mensaje.${errHint(String(error.message))}`,
          });
        }
        break;
      }

      // Portado de Yuta-Okotsu-Bot-MD (plugins/utilidades/spoiler.js): usa
      // espacios de ancho cero para forzar el "Leer más" de WhatsApp justo
      // después del texto visible, ocultando el resto hasta que lo tocan.
      case "spoiler": {
        const fullSpoilerText = args.join(" ").trim();
        if (!fullSpoilerText) {
          await sock.sendMessage(from, {
            text: `☆ Escribe el texto que quieres ocultar.\n☆ Ej: *${settings.prefix}spoiler la respuesta es 42*\n☆ O con visible|oculto: *${settings.prefix}spoiler pista | respuesta*`,
          }, { quoted: msg });
          break;
        }
        const spoilerParts = fullSpoilerText.split("|").map((p) => p.trim());
        const spoilerVisible = spoilerParts[0];
        const spoilerHidden = spoilerParts[1] || spoilerParts[0];
        const zeroWidthPadding = "\u200b".repeat(3000);
        await sock.sendMessage(from, { text: `${spoilerVisible}${zeroWidthPadding}${spoilerHidden}` }, { quoted: msg });
        break;
      }

      // v2.6.198 · Sticker de audio con nota de voz (y vídeo con su audio).
      case "saudio":
      case "stickeraudio":
      case "audiosticker":
      case "stickervoz": {
        try {
          const sv = require("./lib/soundStickerVoice");
          const p = settings.prefix || "!";
          const raw = unwrapViewOnce(getQuotedRaw(msg)) || {};
          const own = unwrapViewOnce(msg.message) || {};
          const quotedAudio = sv.audioNodeOf(raw);
          const ownAudio = sv.audioNodeOf(own);
          const stk = raw.stickerMessage || raw.audioStickerMessage?.message?.stickerMessage || null;
          const img = raw.imageMessage || own.imageMessage || null;
          const vid = raw.videoMessage || raw.ptvMessage || own.videoMessage || own.ptvMessage || null;
          const vidIsPtv = Boolean(!raw.videoMessage && !own.videoMessage && (raw.ptvMessage || own.ptvMessage));
          const key = sv.stateKey(from, sender);

          // Enfriamiento compartido con !smusic (protege el CPU).
          const cooldownLeft = () => {
            globalThis.__smusicCd = globalThis.__smusicCd || new Map();
            const k = bareNumber(sender);
            return 20_000 - (Date.now() - (globalThis.__smusicCd.get(k) || 0));
          };
          const markCooldown = () => {
            globalThis.__smusicCd = globalThis.__smusicCd || new Map();
            globalThis.__smusicCd.set(bareNumber(sender), Date.now());
            if (globalThis.__smusicCd.size > 500) globalThis.__smusicCd.clear();
          };
          const tooSoon = async () => {
            const left = cooldownLeft();
            if (left <= 0 || senderIsOwner) return false;
            await sock.sendMessage(from, { text: `⏳ Espera *${Math.ceil(left / 1000)} s* para hacer otro sticker con sonido.` }, { quoted: msg });
            return true;
          };

          // 1) Citando nota de voz/audio: imagen por defecto de Esdeath.
          if (quotedAudio || (ownAudio && !img && !vid && !stk)) {
            if (await tooSoon()) break;
            markCooldown();
            await reactToMessage(sock, msg, "🔊");
            const audioBuf = await downloadMsgMedia(sock, msg, { audioMessage: quotedAudio || ownAudio });
            await createSoundSticker(sock, from, msg, sender, { kind: "default" }, audioBuf);
            await reactToMessage(sock, msg, "✅");
            break;
          }

          if (!stk && !img && !vid) {
            await sock.sendMessage(from, { text: sv.HELP(p) }, { quoted: msg });
            break;
          }

          // 2) Foto/vídeo/sticker citado o con caption: descargar el visual.
          let visual;
          if (stk) {
            const buffer = await downloadMsgMedia(sock, msg, { stickerMessage: stk });
            visual = { kind: "sticker", buffer, animated: Boolean(stk.isAnimated || isAnimatedWebpBuffer(buffer)) };
          } else if (img) {
            visual = { kind: "image", buffer: await downloadMsgMedia(sock, msg, { imageMessage: img }) };
          } else {
            visual = { kind: "video", buffer: await downloadMsgMedia(sock, msg, videoContentMessage(vid, vidIsPtv)) };
          }
          if (!visual.buffer || visual.buffer.length > sv.MAX_VISUAL_RAW_BYTES) {
            await sock.sendMessage(from, { text: "❌ Ese archivo es demasiado pesado. Prueba con una foto o un vídeo corto." }, { quoted: msg });
            break;
          }

          // 3) Nota de voz reciente del mismo usuario: su voz manda
          //    (también sobre el audio del vídeo).
          const recent = sv.getRecentVoice(key);
          if (recent) {
            if (await tooSoon()) break;
            markCooldown();
            await reactToMessage(sock, msg, "🔊");
            const audioBuf = await downloadMediaMessage(
              { key: recent.key || msg.key, message: { audioMessage: recent.node } },
              "buffer", {}, {
                logger: pino({ level: "silent" }),
                reuploadRequest: sock.updateMediaMessage?.bind(sock),
              }
            );
            await createSoundSticker(sock, from, msg, sender, visual, audioBuf);
            await reactToMessage(sock, msg, "✅");
            break;
          }

          // 4) Vídeo sin voz reciente: gracia de 20 s por si manda nota
          //    de voz (su voz manda); si no llega, audio del propio vídeo.
          if (visual.kind === "video") {
            const videoVisual = visual;
            const cmdMsg = msg;
            sv.setPending(key, visual, {
              waitMs: sv.VIDEO_GRACE_MS,
              fallback: async () => {
                try {
                  await createSoundSticker(sock, from, cmdMsg, sender, videoVisual, videoVisual.buffer);
                  await reactToMessage(sock, cmdMsg, "✅");
                } catch (e) {
                  await saudioFail(sock, from, cmdMsg, e);
                }
              },
            });
            await reactToMessage(sock, msg, "🎬");
            await sock.sendMessage(from, {
              text: `🎬 *Vídeo listo.* Manda tu *nota de voz* en 20 s si quieres que suene tu voz; si no, uso el audio del vídeo. _(máx. 10 s)_`,
            }, { quoted: msg });
            break;
          }

          // 5) Foto/sticker: esperar la nota de voz hasta 2 minutos.
          sv.setPending(key, visual, { waitMs: sv.WAIT_MS });
          await reactToMessage(sock, msg, "🎙️");
          await sock.sendMessage(from, {
            text: `🎙️ *Ahora manda tu nota de voz* (tienes 2 minutos) y te hago el sticker de audio. _(máx. 10 s)_`,
          }, { quoted: msg });
        } catch (e) {
          await saudioFail(sock, from, msg, e);
        }
        break;
      }

      case "smusic":
      case "stickermusica":
      case "stickermusic":
      case "musicsticker":
      case "smusica":
      case "ssonido":
      case "stickersonido": {
        // Sticker CON SONIDO (función nueva de WhatsApp): el sticker lleva su
        // propio audio y suena al tocarlo. Ver lib/audioSticker.js.
        try {
          const raw = unwrapViewOnce(getQuotedRaw(msg)) || {};
          const own = msg.message || {};
          const stk = raw.stickerMessage || raw.audioStickerMessage?.message?.stickerMessage || null;
          const img = raw.imageMessage || own.imageMessage || null;
          // v2.6.70 · Una nota de vídeo (PTV) también sirve de fuente visual.
          const vid = raw.videoMessage || raw.ptvMessage || own.videoMessage || own.ptvMessage || null;
          const vidIsPtv = Boolean(!raw.videoMessage && !own.videoMessage && (raw.ptvMessage || own.ptvMessage));
          // v2.6.200 · Sin separadores «||»: todo con espacios normales.
          // «despacito» (opciones numeradas), «despacito coro»,
          // «despacito 1:20» (también 1.20, 80s, «minuto 1:20»…).
          // Si alguien escribe «||» por costumbre, se acepta y se limpia.
          const st = require("./lib/smusicTime");
          const parsed = st.parseSmusicArgs(args.join(" "));
          const query = parsed.query;
          const sm = require("./lib/stickerMusic");
          const as = require("./lib/audioSticker");
          const mode = String(process.env.SMUSIC_MODE || "sticker").toLowerCase();
          const isVideoMode = mode === "video";
          // v2.6.85 · Audio hasta 60 s en cualquier fuente (foto, sticker o
          // vídeo): el audio viaja como audioMessage propio y no pesa en el
          // webp. El VISUAL de vídeo se recorta a MAX_VISUAL_S (15 s por
          // defecto): el sticker animado se repite en bucle mientras suena
          // el audio completo (los stickers siempre loopean).
          const isVideoSource = !stk && !img;
          const maxS = as.MAX_AUDIO_S;
          const useOwnAudio = !query && Boolean(vid);
          const askedS = Number(parsed.duration) || 0;
          if (askedS > maxS) {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, { text: `❌ No se puede hacer el sticker: el máximo son *${maxS} s* de audio.\nEj: *${settings.prefix}smusic ${query || "canción"} coro ${maxS}s*` }, { quoted: msg });
            break;
          }
          // v2.6.51 · Por defecto 10 s (SMUSIC_DEFAULT_S): antes era 8 y
          // fitStickerWebp recortaba el visual a 8 s cuando el webp pesaba
          // > 1 MB, mientras el audio seguía en 10 s.
          const seconds = Math.min(maxS, askedS || st.DEFAULT_SECONDS); // v2.6.200 · 10 s por defecto, sin pedirlo
          // v2.6.85 · Segundos del VISUAL: en fuente vídeo se limita a
          // MAX_VISUAL_S (el bucle) y el audio puede seguir hasta maxS.
          const visualS = Math.min(seconds, as.MAX_VISUAL_S || 60);
          if (!stk && !img && !vid) {
            await sock.sendMessage(from, { text: st.HELP(settings.prefix) }, { quoted: msg });
            break;
          }
          if (!query && !useOwnAudio) {
            await sock.sendMessage(from, { text: `🔊 Este no tiene audio propio. Escribe la canción: *${settings.prefix}smusic despacito* (o *${settings.prefix}smusic despacito coro*)` }, { quoted: msg });
            break;
          }
          // Enfriamiento por usuario (protege el CPU)
          globalThis.__smusicCd = globalThis.__smusicCd || new Map();
          const smKey = bareNumber ? bareNumber(sender) : String(sender);
          const smLeft = 20_000 - (Date.now() - (globalThis.__smusicCd.get(smKey) || 0));
          if (smLeft > 0 && !senderIsOwner) {
            await sock.sendMessage(from, { text: `⏳ Espera *${Math.ceil(smLeft / 1000)} s* para hacer otro sticker con sonido.` }, { quoted: msg });
            break;
          }
          globalThis.__smusicCd.set(smKey, Date.now());
          if (globalThis.__smusicCd.size > 500) globalThis.__smusicCd.clear();
          await reactToMessage(sock, msg, "🎵");

          // 1) Canción y visual en paralelo
          const songP = useOwnAudio
            ? Promise.resolve({ buffer: null, title: "" })
            : require("./plugins/play").fetchSongAudio(query);
          songP.catch(() => {});
          let visualBuf, kind, stickerWebp = null, animated = false;
          if (stk) {
            visualBuf = await downloadMsgMedia(sock, msg, { stickerMessage: stk });
            animated = Boolean(stk.isAnimated || isAnimatedWebpBuffer(visualBuf));
            stickerWebp = visualBuf;
            kind = animated ? "animated" : "image";
          } else if (img) {
            visualBuf = await downloadMsgMedia(sock, msg, { imageMessage: img });
            kind = "image";
          } else {
            visualBuf = await downloadMsgMedia(sock, msg, videoContentMessage(vid, vidIsPtv));
            kind = "video";
            animated = true;
          }
          const song = await songP;
          const audioSrc = useOwnAudio ? visualBuf : song.buffer;

          const proceedSmusic = async (start, choiceLabel) => {
           try {
            if (choiceLabel) {
              await sock.sendMessage(from, {
                text: `🎤 *${choiceLabel}* desde *${st.formatTime(start)}* · ${askedS ? `dura ${seconds} s` : "hasta el final"}`,
              }, { quoted: msg }).catch(() => {});
            }
          const sendAsVideo = async () => {
            let vBuf = visualBuf, vKind = kind === "image" ? "image" : "video";
            if (kind === "animated") {
              const { webp2mp4 } = require("./lib/webpConvert");
              try { vBuf = await webp2mp4(visualBuf); } catch (_) { vBuf = await convertWebpToMp4Buffer(visualBuf); }
            }
            const video = await sm.buildStickerMusicVideo({ visual: vBuf, kind: vKind, audio: song.buffer, start, duration: seconds });
            await sock.sendMessage(from, { video, mimetype: "video/mp4", ptv: true }, { quoted: msg });
          };

          if (isVideoMode) {
            await sendAsVideo();
          } else {
            // 2) Sticker (webp) + audio (ogg hasta 60 s; el visual de vídeo
            // se repite en bucle, ≤ MAX_VISUAL_S s)
            // v2.6.56 · Toda la conversión bajo UN solo slot pesado de la
            // cola ffmpeg: un !smusic ya no acapara los 3 núcleos. El envío
            // (upload a WhatsApp) queda fuera del slot para no retenerlo.
            let ogg, realS;
            await as.withStickerSlot(async () => {
              if (!stickerWebp && kind === "image") {
                try { stickerWebp = await as.imageToStickerWebp(visualBuf); } catch (_) { stickerWebp = null; }
              }
              if (!stickerWebp && kind === "video") {
                // Video: fondo transparente, sin franjas negras y buena calidad.
                // El visual se limita al bucle (MAX_VISUAL_S), no al audio.
                try { stickerWebp = await as.videoToStickerWebp(visualBuf, visualS, as.MAX_VISUAL_S); }
                catch (eV) { if (eV?.code === "STICKER_TOO_BIG") throw eV; stickerWebp = null; }
              }
              if (!stickerWebp) {
                stickerWebp = await bufferToWebpSticker(visualBuf, { isVideo: kind === "video" });
              }
              // Que el sticker no pase del límite de peso (si no, WhatsApp lo
              // rechaza). Se recodifica más ligero; si ni así cabe, se avisa.
              if (animated && stickerWebp.length > as.MAX_STICKER_BYTES) {
                let src = kind === "video" ? visualBuf : null;
                if (!src) {
                  try { src = await require("./lib/webpConvert").webp2mp4(stickerWebp); }
                  catch (_) { try { src = await convertWebpToMp4Buffer(stickerWebp); } catch (_) { src = null; } }
                }
                stickerWebp = await as.fitStickerWebp(stickerWebp, src, visualS, as.MAX_VISUAL_S);
              } else {
                stickerWebp = await as.fitStickerWebp(stickerWebp, null, visualS, as.MAX_VISUAL_S);
              }
              const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
              stickerWebp = await writeStickerExif(stickerWebp, packname, author);
              ({ ogg, seconds: realS } = await as.buildStickerAudio(audioSrc, { start, seconds, maxSeconds: maxS }));
            });
            // Siempre como sticker con sonido: ya no se manda como video.
            await as.sendAudioSticker(sock, from, { webp: stickerWebp, ogg, seconds: realS, isAnimated: animated, quoted: msg, mode });
          }
          await reactToMessage(sock, msg, "✅");
           } catch (e) {
          if (e?.code === "NO_AUDIO") {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, { text: `🔇 Ese video no tiene audio. Ponle una canción: *${settings.prefix}smusic despacito coro*` }, { quoted: msg });
            return;
          }
          if (e?.code === "STICKER_TOO_BIG") {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, { text: `❌ No se puede hacer el sticker: el video es demasiado pesado para un sticker con sonido (máx. ${(require("./lib/audioSticker").MAX_STICKER_BYTES / 1024 / 1024).toFixed(1)} MB).\nPrueba con un video más corto o más simple, o con una foto/sticker.` }, { quoted: msg });
            return;
          }
          logError("Error en smusic:", e);
          await reactToMessage(sock, msg, "❌");
          // v2.6.148 · Sin comandos crudos ni errores técnicos al usuario.
          const smMsg = e?.code === "FFMPEG_FAIL"
            ? "❌ No pude convertir ese video a sticker con sonido. Prueba con otro video, un gif o una foto."
            : `❌ No pude hacer el sticker con sonido.\n${String(e?.message || e).replace(/\/home\/\S+/g, "").slice(0, 160)}`;
          await sock.sendMessage(from, { text: smMsg }, { quoted: msg });
           }
          };

          if (useOwnAudio) {
            await proceedSmusic(parsed.start || 0, null);
          } else if (parsed.wantChorus) {
            const det = await st.detectChorus(audioSrc).catch(() => null);
            await proceedSmusic(det?.chorusStart ?? 50, "Coro");
          } else if (parsed.start != null) {
            await proceedSmusic(parsed.start, null);
          } else {
            // Sin minuto: opciones numeradas, responde solo el número.
            const det = await st.detectChorus(audioSrc).catch(() => null);
            const options = st.buildOptions(det?.duration || 0, det?.chorusStart ?? null);
            st.setChoice(st.choiceKey(from, sender), {
              options,
              proceed: (choice) => proceedSmusic(choice.start, choice.chorus ? "Coro" : null),
            });
            await sock.sendMessage(from, {
              text: st.optionsText(settings.prefix, song.title || query, options, seconds),
            }, { quoted: msg });
          }
        } catch (e) {
          logError("Error en smusic:", e);
          await reactToMessage(sock, msg, "❌").catch(() => {});
          await sock.sendMessage(from, {
            text: "❌ No pude hacer el sticker con sonido. Prueba otra vez: *" + settings.prefix + "smusic " + (query || "canción") + " coro*",
          }, { quoted: msg }).catch(() => {});
        }
        break;
      }

      case "stickerinfo":
      case "msginfo": {
        // Diagnóstico (solo owner): muestra la estructura del mensaje citado
        // sin claves ni enlaces de descarga. Sirve para ver cómo llega un
        // sticker con sonido hecho desde la app oficial.
        if (!senderIsOwner) break;
        const q = getCtxInfo(msg)?.quotedMessage;
        if (!q) {
          await sock.sendMessage(from, { text: `Responde a un mensaje con *${settings.prefix}stickerinfo*` }, { quoted: msg });
          break;
        }
        const HIDE = /^(mediaKey|url|directPath|fileSha256|fileEncSha256|jpegThumbnail|pngThumbnail|firstFrameSidecar|thumbnailDirectPath|thumbnailSha256|thumbnailEncSha256|waveform|streamingSidecar|messageSecret|contextInfo)$/;
        const clean = (v, d = 0) => {
          if (d > 8) return "…";
          if (v == null) return v;
          if (Buffer.isBuffer(v) || v instanceof Uint8Array) return `<${v.length} bytes>`;
          if (typeof v === "object" && typeof v.low === "number" && typeof v.high === "number") return Number(v.low);
          if (Array.isArray(v)) return v.slice(0, 5).map((x) => clean(x, d + 1));
          if (typeof v === "object") {
            const o = {};
            for (const [k, val] of Object.entries(v)) o[k] = HIDE.test(k) ? (val == null ? val : "<oculto>") : clean(val, d + 1);
            return o;
          }
          return v;
        };
        const txt = JSON.stringify(clean(q), null, 1).slice(0, 3500);
        await sock.sendMessage(from, { text: "```" + txt + "```" }, { quoted: msg });
        break;
      }

      case "toimg":
      case "toimage": {
        try {
          // v2.6.56 · Un sticker con sonido llega envuelto en
          // audioStickerMessage (así lo manda !smusic); getQuotedStickerMessage
          // solo ve stickerMessage, así que se desempaqueta acá como en !smusic.
          const rawQuotedToimg = unwrapViewOnce(getQuotedRaw(msg)) || {};
          const stickerMsgToimg = rawQuotedToimg.stickerMessage || rawQuotedToimg.audioStickerMessage?.message?.stickerMessage || null;
          if (!stickerMsgToimg) {
            await sock.sendMessage(from, {
              text: `☆ Responde a un *sticker* con *${settings.prefix}toimg* para convertirlo.`,
            }, { quoted: msg });
            break;
          }
          await reactToMessage(sock, msg, "🖼️");

          let buffer;
          try {
            buffer = await downloadMsgMedia(sock, msg, { stickerMessage: stickerMsgToimg });
          } catch {
            buffer = await downloadMediaMessage(
              { key: msg.key, message: { stickerMessage: stickerMsgToimg } },
              "buffer",
              {},
              {
                logger: typeof pino === "function" ? pino({ level: "silent" }) : undefined,
                reuploadRequest: sock.updateMediaMessage?.bind(sock),
              }
            );
          }
          if (!buffer || buffer.length < 50) {
            throw new Error("No se pudo descargar el sticker.");
          }

          // Animado: flag de WhatsApp O chunks ANIM/ANMF en el webp
          const animated =
            Boolean(stickerMsgToimg.isAnimated) ||
            isAnimatedWebpBuffer(buffer);

          // v2.6.56 · Sticker CON SONIDO (audioMessage dentro del sticker):
          // se convierte en VIDEO CON MÚSICA con lib/stickerMusic (que ya usa
          // withHeavySlot) y se manda como video normal. Si algo falla, se
          // cae al flujo de siempre (video/imagen sin sonido).
          const audioMsgToimg = stickerMsgToimg.audioMessage || null;
          if (audioMsgToimg) {
            try {
              const opusToimg = await downloadMsgMedia(sock, msg, { audioMessage: audioMsgToimg });
              if (opusToimg && opusToimg.length > 100) {
                const smToimg = require("./lib/stickerMusic");
                const asToimg = require("./lib/audioSticker");
                const durToimg = Math.min(asToimg.MAX_AUDIO_S, Math.max(1, Number(audioMsgToimg.seconds) || asToimg.MAX_AUDIO_S));
                let musicVideo = null;
                if (animated) {
                  // El webp animado primero a mp4 por el camino de siempre
                  // (el ffmpeg del servidor no lee webp animados directo).
                  let mp4Toimg = null;
                  try { mp4Toimg = await require("./lib/webpConvert").webp2mp4(buffer); }
                  catch (_) { try { mp4Toimg = await convertWebpToMp4Buffer(buffer); } catch (_) { mp4Toimg = null; } }
                  if (mp4Toimg) musicVideo = await smToimg.buildStickerMusicVideo({ visual: mp4Toimg, kind: "video", audio: opusToimg, start: 0, duration: durToimg });
                } else {
                  musicVideo = await smToimg.buildStickerMusicVideo({ visual: buffer, kind: "image", audio: opusToimg, start: 0, duration: durToimg });
                }
                if (musicVideo) {
                  await sock.sendMessage(
                    from,
                    { video: musicVideo, mimetype: "video/mp4", caption: "🎵 *Sticker con sonido → video con música*" },
                    { quoted: msg }
                  );
                  break;
                }
              }
            } catch (_) { /* sin sonido: sigue el flujo normal de abajo */ }
          }

          // Método YukiBot: conversión online vía ezgif (más fiable que ffmpeg local)
          const { webp2mp4, webp2png } = require("./lib/webpConvert");

          if (animated) {
            try {
              const mp4Buffer = await webp2mp4(buffer);
              await sock.sendMessage(
                from,
                {
                  video: mp4Buffer,
                  gifPlayback: true,
                  mimetype: "video/mp4",
                  caption: "🖼️ *Sticker animado → video*",
                },
                { quoted: msg }
              );
            } catch (eEz) {
              // Respaldo: ffmpeg local (convertWebpToMp4Buffer)
              try {
                const outBuffer = await convertWebpToMp4Buffer(buffer);
                await sock.sendMessage(
                  from,
                  {
                    video: outBuffer,
                    gifPlayback: true,
                    mimetype: "video/mp4",
                    caption: "🖼️ *Sticker animado → video*",
                  },
                  { quoted: msg }
                );
              } catch (eLocal) {
                throw new Error(
                  `Conversión animada falló.\n• ezgif: ${String(eEz.message).slice(0, 120)}\n• local: ${String(eLocal.message).slice(0, 120)}`
                );
              }
            }
          } else {
            try {
              const pngBuffer = await webp2png(buffer);
              await sock.sendMessage(
                from,
                { image: pngBuffer, caption: "🖼️ *Sticker → imagen*" },
                { quoted: msg }
              );
            } catch (eEz) {
              // Respaldo ffmpeg local
              const tempDir = path.join(process.cwd(), "temp_stickers");
              if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
              const baseName = `toimg_${Date.now()}_${Math.floor(Math.random() * 1e5)}`;
              const inputPath = path.join(tempDir, `${baseName}.webp`);
              const outputPath = path.join(tempDir, `${baseName}.png`);
              fs.writeFileSync(inputPath, buffer);
              try {
                try {
                  await runFfmpeg(["-y", "-i", inputPath, "-frames:v", "1", outputPath]);
                } catch (_) {
                  await runFfmpeg(["-y", "-i", inputPath, outputPath]);
                }
                const outBuffer = fs.readFileSync(outputPath);
                await sock.sendMessage(
                  from,
                  { image: outBuffer, caption: "🖼️ *Sticker → imagen*" },
                  { quoted: msg }
                );
              } catch (eLocal) {
                // Último recurso: webp como documento
                await sock.sendMessage(
                  from,
                  {
                    document: buffer,
                    mimetype: "image/webp",
                    fileName: "sticker.webp",
                    caption: "🖼️ *Sticker (webp)*",
                  },
                  { quoted: msg }
                );
              } finally {
                try { fs.unlinkSync(inputPath); } catch {}
                try { fs.unlinkSync(outputPath); } catch {}
              }
            }
          }
        } catch (error) {
          logError("Error en toimg:", error);
          await sock.sendMessage(from, {
            text:
              `☆ No pude convertir el sticker.${errHint(error)}`,
          }, { quoted: msg });
        }
        break;

      }

      case "hd":
      case "enhance":
      case "remini":
      case "hd2":
      case "superhd":
      case "hd3":
      case "hdv4": {
        try {
          let targetMessage, mimetype;
          if (isImage) { targetMessage = msg; mimetype = directMessage.imageMessage.mimetype; }
          else if (quotedImage) { targetMessage = { key: msg.key, message: { imageMessage: quotedImageMessage } }; mimetype = quotedImageMessage.mimetype; }
          else {
            await sock.sendMessage(from, {
              text:
                "🖼️ *REMINI / UPSCALE*\n\n" +
                `Responde a una imagen o envíala junto al comando *${settings.prefix}hd*.\n\n` +
                "Opciones:\n" +
                `• ${settings.prefix}hd → Esdeath (con respaldos)\n` +
                `• ${settings.prefix}hd 1 → respaldo EvoGB primero\n` +
                `• ${settings.prefix}hd 2 → respaldo StellarWA primero\n` +
                `• ${settings.prefix}hd 3 → solo Esdeath\n` +
                `• ${settings.prefix}hd 4 → escala 4×`,
            }, { quoted: msg });
            break;
          }

          if (!/^image\/(jpe?g|png|webp)/i.test(mimetype || "")) {
            await sock.sendMessage(from, { text: `☆彡 El formato *${mimetype}* no es compatible.` }, { quoted: msg });
            break;
          }

          await reactToMessage(sock, msg, "🪄");

          await sock.sendMessage(from, {
            text:
              "╭━━━〔 ⏳ PROCESANDO 〕━━━⬣\n" +
              "┃ 📥 Descargando imagen...\n" +
              "┃ ☁️ Subiendo imagen...\n" +
              "┃ ✨ Mejorando calidad...\n" +
              "╰━━━━━━━━━━━━━━━━━━━━⬣",
          }, { quoted: msg });

          const mediaBuffer = await downloadMediaMessage(targetMessage, "buffer", {}, {});
          if (!mediaBuffer) throw new Error("No pude descargar la imagen.");

          const result = await processRemini(mediaBuffer, mimetype, args.join(" "));

          await sock.sendMessage(from, {
            image: result.buffer,
            caption:
              "╭━━━〔 ✨ REMINI UPSCALE 〕━━━⬣\n" +
              `┃ ⚙️ Método: ${result.method}\n` +
              "┃ ✅ Imagen mejorada correctamente.\n" +
              "╰━━━━━━━━━━━━━━━━━━━━⬣",
          }, { quoted: msg });

          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en remini:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude mejorar la imagen.${errHint(String(error.message))}`,
          }, { quoted: msg });
        }
        break;
      }

      // ── Verifica librerías, herramientas y sintaxis de plugins ──
      case "check":
      case "checkbot":
      case "verificar": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        await reactToMessage(sock, msg, "🔍");

        let libsOk = [];
        let libsFail = [];
        try {
          const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf-8"));
          const deps = Object.keys(pkg.dependencies || {});
          for (const dep of deps) {
            try { require.resolve(dep); libsOk.push(dep); }
            catch { libsFail.push(dep); }
          }
        } catch (error) {
          libsFail.push(`package.json: ${error.message}`);
        }

        let pluginsOk = [];
        let pluginsFail = [];
        if (fs.existsSync(PLUGINS_DIR)) {
          for (const file of fs.readdirSync(PLUGINS_DIR).filter((f) => f.endsWith(".js"))) {
            try {
              await execPromise(`node --check "${path.join(PLUGINS_DIR, file)}"`);
              pluginsOk.push(file);
            } catch (error) {
              pluginsFail.push({ name: file, error: (error.stderr || error.message || "").split("\n")[0] });
            }
          }
        }

        const tools = ["ffmpeg", "ffprobe"];
        const toolsStatus = {};
        for (const tool of tools) {
          try {
            const { stdout } = await execPromise(`${tool} -version`);
            toolsStatus[tool] = { ok: true, version: stdout.split("\n")[0].slice(0, 40) };
          } catch {
            toolsStatus[tool] = { ok: false };
          }
        }
        try {
          const { stdout } = await execPromise("node --version");
          toolsStatus.node = { ok: true, version: stdout.trim() };
        } catch {
          toolsStatus.node = { ok: false };
        }
        const nodeModulesExiste = fs.existsSync(path.join(__dirname, "node_modules"));

        let text = `🔍 *Verificación del sistema*\n\n`;
        text += `🔧 *Herramientas*\n`;
        for (const [tool, status] of Object.entries(toolsStatus)) {
          text += `  ${status.ok ? "✅" : "❌"} ${tool}${status.ok ? `: ${status.version}` : ": no encontrado"}\n`;
        }
        text += `  ${nodeModulesExiste ? "✅" : "❌"} node_modules${nodeModulesExiste ? ": instalado" : ": falta, correr npm install"}\n\n`;

        text += `📦 *Librerías* (${libsOk.length} ok)\n`;
        if (libsFail.length) text += libsFail.map((l) => `  ❌ ${l}`).join("\n") + "\n";
        else text += `  ✅ Todas instaladas\n`;
        text += "\n";

        text += `🧩 *Plugins* (${pluginsOk.length} ok)\n`;
        if (pluginsFail.length) text += pluginsFail.map((p) => `  ❌ ${p.name}: ${p.error?.slice(0, 60)}`).join("\n") + "\n";
        else text += `  ✅ Sin errores de sintaxis\n`;

        await reactToMessage(sock, msg, "✅");
        await sock.sendMessage(from, { text }, { quoted: msg });
        break;
      }

      // ── Activa/desactiva el modo privado global (solo owners globales) ──
      case "modeowner": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        const opt = (args[0] || "").toLowerCase();
        if (opt === "on") {
          global.modoPrivadoOwner = true;
          await reactToMessage(sock, msg, "🔒");
          await sock.sendMessage(from, { text: `🔒 *Modo privado activado.*\n\n${toSansBold(getBotDisplayName(sock))} ignorará a todos menos a los owners, en todos los sockets.` });
        } else if (opt === "off") {
          global.modoPrivadoOwner = false;
          await reactToMessage(sock, msg, "🔓");
          await sock.sendMessage(from, { text: "🔓 *Modo privado desactivado.* El bot vuelve a responder a todos." });
        } else {
          await sock.sendMessage(from, { text: `Uso: *${usedPrefix}modeowner on* ó *${usedPrefix}modeowner off*\nEstado actual: ${global.modoPrivadoOwner ? "Activado" : "Desactivado"}` });
        }
        break;
      }

      // ── Guarda código citado como un nuevo plugin en /plugins y lo recarga ──
      case "delcustom":
      case "quitarcomando":
      case "borrarcomando": {
        // v2.6.182 · Quitar comandos custom: SOLO Jinn (owner principal),
        // con confirmación exacta. Sale del menú al recargar plugins.
        if (!isPrimaryOwner(sender, settings, msg)) { await sock.sendMessage(from, { text: "🚫 Solo Jinn puede quitar comandos." }); break; }
        const delName = String(args[0] || "").replace(/^!/, "").toLowerCase();
        if (!delName) { await sock.sendMessage(from, { text: `Uso: *${usedPrefix}delcustom nombre confirmar*` }); break; }
        if (String(args[1] || "").toLowerCase() !== "confirmar") {
          await sock.sendMessage(from, { text: `⚠️ Para borrar *!${delName}* escribe exacto: *${usedPrefix}delcustom ${delName} confirmar*` });
          break;
        }
        const doneDel = require("./lib/pluginBuilder").deletePlugin(delName);
        await sock.sendMessage(from, { text: doneDel.ok ? `${doneDel.message}\nYa no sale en el menú.` : "❄ " + doneDel.message });
        break;
      }

      case "saveplugin": {
        // v2.6.182 · Crear comandos: SOLO Jinn, ningún otro owner.
        // Mismo camino seguro que la IA: custom_<nombre>.js validado, con
        // copia previa, sin pisar el núcleo y verificando carga real.
        if (!isPrimaryOwner(sender, settings, msg)) { await sock.sendMessage(from, { text: "🚫 Solo Jinn puede crear comandos." }); break; }
        const quoted = getCtxInfo(msg)?.quotedMessage;
        const codigo = quoted?.conversation || quoted?.extendedTextMessage?.text;
        if (!codigo) {
          await sock.sendMessage(from, { text: "⚠️ Debes responder al mensaje que contiene el código del plugin (CommonJS: module.exports = { name, ownerOnly, async run(ctx) {...} })." });
          break;
        }
        if (!args[0]) {
          await sock.sendMessage(from, { text: `Uso: responde al código y escribe *${usedPrefix}saveplugin nombre*` });
          break;
        }
        const savedManual = require("./lib/pluginBuilder").saveManualPlugin(args[0], codigo);
        if (!savedManual.ok) {
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `❌ No se guardó: ${savedManual.error}` });
          break;
        }
        await reactToMessage(sock, msg, "✅");
        await sock.sendMessage(from, { text: `✅ Comando creado de verdad: *!${savedManual.name}* (plugins/${savedManual.file})${savedManual.aliases && savedManual.aliases.length ? `, alias: ${savedManual.aliases.map((a) => "!" + a).join(", ")}` : ""}, cargado y en el menú. Ya puedes usarlo, sin reiniciar.` });
        break;
      }

      default: {
        // Comandos cargados dinámicamente desde /plugins
        const plugin = pluginCommands.get(command);
        if (plugin) {
          if (plugin.primaryOwnerOnly && !isPrimaryOwner(sender, settings, msg)) {
            await sock.sendMessage(from, { text: "🚫 Este comando es solo para Jinn." });
            break;
          }
          if (plugin.ownerOnly && !senderIsOwner) {
            await sock.sendMessage(from, { text: "Este comando es solo para owners." });
            break;
          }
          try {
            await plugin.run({
              sock, msg, from, sender, args, text: args.join(" "),
              // v2.6.62 · texto crudo tras el comando (con saltos de línea);
              // `text` se deja como estaba para no cambiar plugins viejos.
              rawText: extractRawCommandText(body, usedPrefix), body,
              settings, economy, isOwner: senderIsOwner, isPrimaryOwner: isPrimaryOwner(sender, settings, msg), usedPrefix, command,
              reply: (content) => sock.sendMessage(from, typeof content === "string" ? { text: content } : content, { quoted: msg }),
              askAI: async (prompt, system) => askIa(iaUserId(sender, from), String(prompt || ""), { isOwner: senderIsOwner, ...(system ? { systemOverride: String(system) } : {}) }),
              react: (emoji) => reactToMessage(sock, msg, emoji),
              // Extras para plugins de grupo (admin / objetivo)
              isGroup,
              isAdmin: async () =>
                (await isAdmin(sock, from, sender, msg)) ||
                (await isSocketOwner(sock, sender, senderIsOwner, msg, from)),
              isBotAdmin: () => isBotAdmin(sock, from),
              getTarget: () => getMentionedJid(msg) || getQuotedParticipant(msg),
              runCommand: (source, c) => runCommandForPlugin(source, c && c.sock ? c : { sock, msg, from, sender, args, text: args.join(" "), rawText: extractRawCommandText(body, usedPrefix), body, settings, economy, isOwner: senderIsOwner, isPrimaryOwner: isPrimaryOwner(sender, settings, msg), usedPrefix, command, reply: (content) => sock.sendMessage(from, content, { quoted: msg }), react: (emoji) => reactToMessage(sock, msg, emoji), isGroup, getTarget: () => getMentionedJid(msg) || getQuotedParticipant(msg) }),
            });
          } catch (error) {
            logError(`Error en plugin "${command}":`, error);
            try { require("./lib/errorWatcher").record({ command, error, from, sender }); } catch {}
            await sock.sendMessage(from, { text: `❌ Error en el plugin: ${String(error?.message || error).slice(0, 400)}` });
          }
          break;
        }
        // BUG FIX: no responder "comando desconocido" a mensajes normales
        // Solo responder si el body claramente tenía el prefijo
        // v2.6.74 · Ahora sí se comprueba (lib/dmRouting.js): sin comando
        // o en modo noprefix (prefijo "") una palabra desconocida es chat
        // normal y queda en silencio; con prefijo real sí se avisa.
        __skipXp = true;
        if (dmRouting.shouldReplyUnknownCommand({ usedPrefix, command })) {
          await sock.sendMessage(from, {
            text: `❓ Comando desconocido. Usa *${settings.prefix}help* para ver los comandos disponibles.`,
          });
        }
        break;
      }
    }
    __stopTyping();
    // XP / leveling tras comando
    if (esdeathHook && command && !__skipXp) {
      try {
        await esdeathHook.afterCommand({
          sock, msg, from, sender, command,
          reply: (content) => sock.sendMessage(from, content, { quoted: msg }),
        });
      } catch {}
    }
    } catch (error) {
      __stopTyping();
      // Cualquier comando que explote (API caída, media corrupta, lo que sea)
      // termina aquí en vez de matar el proceso o el listener de mensajes.
      logError(`❌ Error no capturado en comando "${command}" (${from}):`, error);
      try { require("./lib/errorWatcher").record({ command, error, from, sender }); } catch {}
      // XP / afterCommand aunque haya fallado el comando
      if (esdeathHook && command) {
        try {
          await esdeathHook.afterCommand({
            sock, msg, from, sender, command,
            reply: (content) => sock.sendMessage(from, content, { quoted: msg }),
          });
        } catch {}
      }
      try {
        await reactToMessage(sock, msg, "❌");
      } catch {}
      try {
        const _errTxt = String(error?.message || error);
        await sock.sendMessage(from, {
          text: /rate-overlimit|rate limit|too many requests/i.test(_errTxt)
            ? `⏳ WhatsApp está limitando los envíos de este bot por un momento. Espera unos segundos y vuelve a intentarlo.`
            : `☆彡 Ocurrió un error al ejecutar *${settings.prefix}${command}*, pero el bot sigue en pie.${errHint(_errTxt)}`,
        }, { quoted: msg }).catch(() => {});
      } catch {}
    }
}

// ════════════════════════════════════════════════════════════
//   AGENTE IA → ejecutar CUALQUIER comando como el usuario
//   Reutiliza handleMessagesInner: owner, admin, soloadmin, botOff,
//   premium, rate-limit, etc. se aplican igual que si escribiera !cmd.
// ════════════════════════════════════════════════════════════
global.__esdeathGetGroupMeta = getGroupMetadataCached;
global.__esdeathCommunitySockets = function __esdeathCommunitySockets() {
  const out=[]; if(mainSock)out.push(mainSock);
  for(const v of Object.values(subBots||{})) if(v?.sock&&(v.connected||v.sock.user))out.push(v.sock);
  return out;
};
// v2.6.182 · Conteo vivo único de sub-bots para la IA: mismo registro que !sublist.
global.__esdeathSubBotCount = function __esdeathSubBotCount() {
  const c = require("./lib/subbotCount").countSubBots(subBots);
  return { total: c.total, online: c.online, max: MAX_SUBBOTS };
};

// Validación para el agente IA: ¿existe este comando? (plugins + cases del switch)
let __staticCmdNames = null;
global.__esdeathGetBotId = function __esdeathGetBotId(sock) { return bareNumber(getBotId(sock)); };
global.__esdeathListCommands = function __esdeathListCommands() {
  global.__esdeathCommandExists("ping"); // asegura que la caché estática esté cargada
  const all = new Set(__staticCmdNames || []);
  try { for (const k of pluginCommands.keys()) all.add(k); } catch {}
  try { for (const k of Object.keys(COMMAND_ALIASES)) all.add(k); } catch {}
  try { for (const k of Object.keys(NSFW_COMMAND_ALIASES)) all.add(k); } catch {}
  return [...all].sort();
};
global.__esdeathCommandExists = function __esdeathCommandExists(name) {
  const cmd = String(name || "").toLowerCase().replace(/^!+/, "").trim();
  if (!cmd) return false;
  try { if (pluginCommands && pluginCommands.has(cmd)) return true; } catch {}
  // Comandos de reacción (hug, kiss, slap… y alias): se resuelven antes del switch
  try { if (COMMAND_ALIASES && COMMAND_ALIASES[cmd]) return true; } catch {}
  try { if (NSFW_COMMAND_ALIASES && NSFW_COMMAND_ALIASES[cmd]) return true; } catch {}
  if (!__staticCmdNames) {
    __staticCmdNames = new Set();
    try {
      const src = require("fs").readFileSync(__filename, "utf8");
      for (const m of src.matchAll(/^\s*case "([a-z0-9_]{2,24})"\s*:/gm)) __staticCmdNames.add(m[1]);
    } catch {}
  }
  return __staticCmdNames.has(cmd);
};

global.__esdeathRunCommandAsUser = async function __esdeathRunCommandAsUser(opts = {}) {
  const sock = opts.sock;
  const baseMsg = opts.msg;
  if (!sock || !baseMsg) throw new Error("sock/msg requeridos");

  const depth = Number(baseMsg.__esdeathAgentDepth || 0);
  if (depth >= 2) throw new Error("Límite de profundidad del agente (evita bucles)");

  const command = String(opts.command || "").toLowerCase().replace(/^!+/, "").trim();
  if (!command) throw new Error("comando vacío");

  let prefix = opts.prefix;
  if (!prefix) {
    try {
      prefix = (getBotPrefixes(sock)[0]) || (settings.prefix || "!");
    } catch {
      prefix = settings.prefix || "!";
    }
  }
  if (prefix === "") prefix = "!";

  const argsText = String(opts.args || "").trim();
  const body = `${prefix}${command}${argsText ? " " + argsText : ""}`;

  // Contexto del mensaje original (mensaje citado, @menciones) para que comandos como
  // kick/promote/sticker/pfp/hidetag vean a quién se refiere el usuario. Se quita al propio bot
  // de las menciones ("@bot expulsa a @juan" no debe apuntar al bot).
  let carriedCtx = null;
  try {
    let inner = baseMsg.message || {};
    for (let i = 0; i < 4; i++) {
      const w = inner.ephemeralMessage || inner.viewOnceMessage || inner.viewOnceMessageV2 || inner.documentWithCaptionMessage;
      if (!w?.message) break;
      inner = w.message;
    }
    for (const v of Object.values(inner)) {
      if (v && typeof v === "object" && v.contextInfo) { carriedCtx = { ...v.contextInfo }; break; }
    }
    if (carriedCtx && Array.isArray(carriedCtx.mentionedJid)) {
      const botBare = [sock.user?.id, sock.user?.lid]
        .filter(Boolean)
        .map((x) => String(x).split(":")[0].split("@")[0]);
      carriedCtx.mentionedJid = carriedCtx.mentionedJid.filter(
        (j) => !botBare.includes(String(j).split(":")[0].split("@")[0])
      );
    }
  } catch {}

  // Si el usuario adjuntó imagen/video/documento ("esdeath hazlo sticker" + foto),
  // se conserva esa media con el comando como caption; antes se perdía y comandos
  // como sticker/toimg fallaban.
  let mediaMessage = null;
  try {
    let inner2 = baseMsg.message || {};
    for (let i = 0; i < 4; i++) {
      const w = inner2.ephemeralMessage || inner2.viewOnceMessage || inner2.viewOnceMessageV2 || inner2.documentWithCaptionMessage;
      if (!w?.message) break;
      inner2 = w.message;
    }
    for (const k of ["imageMessage", "videoMessage", "documentMessage"]) {
      if (inner2[k]) {
        mediaMessage = {
          [k]: { ...inner2[k], caption: body, contextInfo: carriedCtx || inner2[k].contextInfo },
        };
        break;
      }
    }
  } catch {}

  // Mensaje sintético: mismo key/sender, texto = comando completo
  const fakeMsg = {
    key: baseMsg.key,
    pushName: baseMsg.pushName,
    messageTimestamp: baseMsg.messageTimestamp || Math.floor(Date.now() / 1000),
    message: mediaMessage
      ? mediaMessage
      : carriedCtx
      ? { extendedTextMessage: { text: body, contextInfo: carriedCtx } }
      : { conversation: body },
    __esdeathAgentExec: true,
    __esdeathAgentDepth: depth + 1,
    __selfJids: baseMsg.__selfJids,
    __senderPn: baseMsg.__senderPn,
  };

  await handleMessagesInner(sock, { messages: [fakeMsg], type: "notify" });
  return true;
};

// ════════════════════════════════════════════════════════════
//   AGENTE IA → PROBAR un comando en seco (v2.6.23)
//   Ejecuta el comando con un socket de captura (lib/commandTester):
//   lo que el comando enviaría se guarda SIN mandarlo a WhatsApp y las
//   acciones que mutan el grupo se bloquean y se registran. Devuelve el
//   informe {ok, exists, outputs…}.
// ════════════════════════════════════════════════════════════
global.__esdeathTestCommand = async function __esdeathTestCommand(opts = {}) {
  const tester = require("./lib/commandTester");
  const command = String(opts.command || "").toLowerCase().replace(/^!+/, "").trim();
  if (!command) throw new Error("comando vacío");
  if (!opts.sock || !opts.msg) throw new Error("sock/msg requeridos");
  if (!global.__esdeathCommandExists(command)) {
    let sug = [];
    try { sug = require("./lib/cmdCatalog").suggest(command, 3); } catch {}
    const suggestion = sug.length ? String(sug[0]).toLowerCase() : "";
    const r = { ok: false, exists: false, command, args: String(opts.args || ""), ms: 0, outputs: [], blocked: [], error: "No existe el comando *" + command + "*.", suggestion };
    return { ...r, summary: tester.buildSummary(r) };
  }
  // v2.6.26 · Las pruebas en seco NO se registran como errores reales.
  global.__esdeathTesting = true;
  let res;
  try {
    res = await tester.testCommand({
      command,
      args: String(opts.args || "").trim(),
      sock: opts.sock,
      timeoutMs: opts.timeoutMs || 20000,
      // Archivo del comando (para el diagnóstico si falla): plugins/x.js o main.js.
      source: (() => { try { return require("./lib/cmdCatalog").sourceFile(command); } catch { return null; } })(),
      run: (captureSock) => global.__esdeathRunCommandAsUser({ ...opts, sock: captureSock }),
    });
  } finally {
    global.__esdeathTesting = false;
  }
  return res;
};

// ════════════════════════════════════════════════════════════
//   APAGADO ORDENADO
//   Railway envía SIGTERM al contenedor en cada redeploy/reinicio.
//   Sin esto, Node se mata en seco y una escritura de creds.json a
//   medias puede corromper la sesión (obligando a re-vincular).
//   Aquí solo cerramos la conexión (sock.end), NUNCA logout(), para
//   no invalidar la sesión: junto con un Volume persistente en
//   Railway (ver README) esto permite que, al reiniciar, el bot
//   principal y todos los sub-bots reconecten solos automáticamente
//   gracias a loadExistingSubBots().
// ════════════════════════════════════════════════════════════
let shuttingDown = false;
async function gracefulShutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.warn(`Señal ${signal} recibida — cerrando sockets antes de salir (redeploy/reinicio)...`);

  const sockets = [];
  for (const phoneNumber of Object.keys(subBots)) {
    try {
      const s = subBots[phoneNumber].sock;
      if (s) sockets.push(s);
      subBots[phoneNumber].sock.end(undefined);
    } catch {}
  }
  try { if (mainSock) { sockets.push(mainSock); mainSock.end(undefined); } } catch {}

  // v2.6.51 · Antes se salía a los 1200 ms fijos aunque los sockets no
  // hubieran cerrado: si el proceso nuevo arrancaba antes, los dos
  // peleaban por la sesión (440 mutuos → pausa de 30 min). Ahora se
  // espera a que los sockets confirmen el cierre (máx. 5 s).
  const closed = sockets.map((s) => new Promise((resolve) => {
    try {
      const ws = s.ws;
      if (!ws || ws.readyState === 3) return resolve(); // 3 = CLOSED
      const done = () => { try { ws.removeListener("close", done); } catch {} resolve(); };
      ws.on("close", done);
    } catch { resolve(); }
  }));
  await Promise.race([
    Promise.all(closed),
    new Promise((r) => setTimeout(r, 5000)),
  ]);
  process.exit(exitCode);
}

// v2.6.188 · Crear/modificar/quitar comandos ya NO reinicia el bot:
// hot-reload atómico del registro (loadPlugins) + menú/catálogo al momento.

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

module.exports = { startBot, gracefulShutdown };
