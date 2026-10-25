// ============================================
//           NIGHTDRIVE-BOT - BOT DE WHATSAPP
//           Desarrollador: Jinn
//           WhatsApp: 5354185002
// ============================================

const {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  generateWAMessageFromContent,
  proto,
  delay,
} = require("@whiskeysockets/baileys");
const chalk = require("chalk");
const pino = require("pino");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { isLid, sameJid } = require("./lib/jid");
const { scheduleAuthCleanup } = require("./lib/authCleanup");
const authBackup = require("./lib/authBackup");
const BADSESSION_MAX_RESTARTS = 3; // reinicios limpios antes de dar la sesión por muerta
// lib/youtube-scraper.js quedó sin uso: !play/!mp4 se reconstruyeron el
// 2026-08-24 en plugins/play.js y plugins/mp4.js, usando la API de
// lempi.lat (mismo enfoque que el bot "yuta") en vez de esa cadena de
// scrapers.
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
  try {
    const { version, isLatest } = await fetchLatestBaileysVersion();
    cachedBaileysVersion = version;
    log.info(`Versión de WhatsApp Web fijada para este proceso: ${version.join(".")}${isLatest ? "" : " (no es la más reciente, pero es la soportada por la librería instalada)"}`);
  } catch (error) {
    log.error(`No se pudo obtener la versión de Baileys (${error?.message || error}); se usará la versión por defecto del paquete instalado.`);
    cachedBaileysVersion = undefined; // deja que Baileys use su propio default
  }
  return cachedBaileysVersion;
}

let pluginCommands = new Map();

function loadPlugins() {
  pluginCommands = new Map();
  const files = fs.readdirSync(PLUGINS_DIR).filter((f) => f.endsWith(".js"));
  for (const file of files) {
    const full = path.join(PLUGINS_DIR, file);
    try {
      delete require.cache[require.resolve(full)];
      const plugin = require(full);
      const names = Array.isArray(plugin.name) ? plugin.name : [plugin.name];
      for (const n of names) {
        if (n) pluginCommands.set(String(n).toLowerCase(), plugin);
      }
    } catch (error) {
      console.error(`❌ Error cargando plugin ${file}:`, error?.message || error);
    }
  }
  return pluginCommands;
}
loadPlugins();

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
function logMessage({ sock, msg, text, sender, chat, direction = "in", isSubBot = false }) {
  const me = (sock.user?.id || "").split(":")[0].split("@")[0] || "desconocido";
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

const yts = require("yt-search");
const qrcode = require("qrcode");
const AdmZip = require("adm-zip");
// Binario de ffmpeg empaquetado vía npm: evita depender de que el sistema
// (Railway, Docker, Termux, etc.) tenga "ffmpeg" instalado y en el PATH.
// Si por algún motivo el paquete no trae el binario para la plataforma,
// se hace fallback al "ffmpeg" del sistema (comportamiento anterior).
let ffmpegPath;
try {
  const staticPath = require("ffmpeg-static");
  // require() solo devuelve la ruta esperada del binario; no garantiza que
  // el archivo exista (si el postinstall de ffmpeg-static no pudo
  // descargarlo -por falta de internet durante el npm install, node_modules
  // copiado de otra plataforma, etc.- la ruta existe como string pero el
  // archivo no está en disco y spawn() falla con ENOENT).
  ffmpegPath = staticPath && fs.existsSync(staticPath) ? staticPath : "ffmpeg";
  if (staticPath && ffmpegPath === "ffmpeg") {
    logError("[ffmpeg-static] El binario no existe en disco, usando 'ffmpeg' del sistema como fallback:", staticPath);
  }
} catch {
  ffmpegPath = "ffmpeg";
}

// ════════════════════════════════════════════════════════════
//   ESTILO "NIGHTDRIVE" PARA TODOS LOS MENSAJES DEL BOT
//   En vez de editar cada sock.sendMessage(...) del código uno
//   por uno, se envuelve el método una sola vez por socket
//   (bot principal y cada sub-bot). Así cualquier texto/caption
//   que se envíe queda con el mismo estilo automáticamente.
// ════════════════════════════════════════════════════════════
// Canal oficial de WhatsApp de Nightdrive-bot (se muestra en el menú y como firma)
const NIGHTDRIVE_CHANNEL_LINK = "https://whatsapp.com/channel/0029VbELOpwCsU9Q9J898A0C";
// JID de canal/newsletter derivado del link de arriba — se usa para que los
// mensajes salgan con la etiqueta "Reenviado" + firma de canal (como hacen
// otros bots, ej. captura de referencia con canal de newsletter).
const NIGHTDRIVE_NEWSLETTER_JID = "0029VbELOpwCsU9Q9J898A0C@newsletter";

// Banner (menu.jpg) cacheado en memoria una sola vez al arrancar, para no
// leer el archivo del disco en cada mensaje que se manda — se usa como
// miniatura de la tarjeta "externalAdReply" (el recuadro tipo link-preview
// con la marca del bot debajo del mensaje).
let NIGHTDRIVE_BANNER_BUFFER = null;
try {
  NIGHTDRIVE_BANNER_BUFFER = fs.readFileSync(path.join(__dirname, "menu.jpg"));
} catch (e) {
  console.warn("No se pudo cargar menu.jpg para el banner de marca:", e?.message || e);
}

// Arma el contextInfo que le da a los mensajes el look de "reenviado desde
// un canal" + la tarjeta de banner. Se fusiona con cualquier contextInfo que
// ya traiga el mensaje (ej. mentions de !tagall) sin pisarlo.
function nightdriveContextInfo(existing = {}) {
  return {
    isForwarded: true,
    forwardingScore: 9999,
    forwardedNewsletterMessageInfo: {
      newsletterJid: NIGHTDRIVE_NEWSLETTER_JID,
      newsletterName: `❄️ ᜊ ${toSansBold("Esdeath")} ᜊ ⚔️`,
      serverMessageId: 1,
    },
    externalAdReply: {
      title: `❄️ ${toSansBold("Esdeath")} ⚔️`,
      body: "BOT · HOME · SEARCH",
      sourceUrl: NIGHTDRIVE_CHANNEL_LINK,
      mediaType: 1,
      renderLargerThumbnail: false,
      showAdAttribution: false,
      ...(NIGHTDRIVE_BANNER_BUFFER ? { thumbnail: NIGHTDRIVE_BANNER_BUFFER } : {}),
    },
    ...existing,
  };
}

// Código de invitación del canal (sacado del link) — se usa para resolver el
// JID real del canal la primera vez, ya que el código del link no siempre
// coincide 1:1 con el JID @newsletter.
const NIGHTDRIVE_CHANNEL_INVITE_CODE = "0029VbELOpwCsU9Q9J898A0C";

// Cuenta cuántos comandos distintos tiene el bot (para el bloque de stats
// del !menu, campo "CMDS"), contando las etiquetas `case "xxx":` del switch
// de comandos de este mismo archivo. Se calcula UNA sola vez al arrancar
// (no en cada !menu) leyendo el propio main.js del disco.
const TOTAL_COMMANDS_COUNT = (() => {
  try {
    const src = fs.readFileSync(__filename, "utf8");
    const matches = src.match(/case\s+"[^"]+":/g) || [];
    return new Set(matches).size;
  } catch {
    return 0;
  }
})();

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
async function followNightdriveChannel(sock) {
  try {
    let jid = NIGHTDRIVE_NEWSLETTER_JID;
    try {
      const info = await sock.newsletterMetadata("invite", NIGHTDRIVE_CHANNEL_INVITE_CODE);
      if (info?.id) jid = info.id;
    } catch {}
    await sock.newsletterFollow(jid);
    log.info(`Canal de Esdeath seguido automáticamente (${jid}).`);
  } catch (error) {
    // No crítico: WhatsApp cambia seguido la respuesta del API de canales y
    // Baileys 6.7.23 a veces no la reconoce ("unexpected response structure").
    // No afecta la conexión ni ningún comando, así que solo se avisa por
    // consola (warn) sin llenar el log de errores en disco con algo que no
    // se puede "arreglar" desde acá — se resuelve solo cuando Baileys
    // actualice su parser, o subiendo de versión la dependencia.
    log.warn(`No se pudo seguir el canal automáticamente: ${error?.message || error}`);
  }
}

function nightdriveStyleText(text) {
  // El encabezado "🦇 ᜊ Nightdrive ᜊ 🦇" que se agregaba a todo mensaje corto
  // fue retirado a pedido: ahora el texto sale tal cual, sin decorar.
  return text;
}

function applyNightdriveBranding(sock) {
  const originalSend = sock.sendMessage.bind(sock);
  // Set de IDs de mensajes que el propio bot mandó, para poder ignorarlos de
  // forma confiable cuando vuelven a llegar por "messages.upsert" (WhatsApp
  // marca fromMe=true tanto en las respuestas del bot como en los mensajes
  // reales que el dueño del número vinculado escribe con su teléfono — con
  // solo "fromMe" no se pueden distinguir). Se limpian solos a los 5 min.
  sock._nightdriveSentIds = new Set();
  sock.sendMessage = async (jid, content, options) => {
    // BUG FIX: el código de emparejamiento (!code/!qr) se manda a propósito
    // "solo", en su propio texto plano, para que se pueda copiar sin nada
    // más alrededor. Pero como este wrapper decoraba TODO texto saliente con
    // el encabezado "🦇 Nightdrive 🦇", el código igual llegaba envuelto en esa
    // caja — justo lo que se quería evitar. Con `skipNightdriveBrand: true` en
    // options, ese mensaje puntual se manda sin decorar.
    const skipBrand = options?.skipNightdriveBrand;
    if (options && "skipNightdriveBrand" in options) {
      options = { ...options };
      delete options.skipNightdriveBrand;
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
        content = { ...content, text: nightdriveStyleText(content.text) };
      } else if (typeof content.caption === "string") {
        content = { ...content, caption: nightdriveStyleText(content.caption) };
      }
      // REVERTIDO: se probó agregar automáticamente forwardedNewsletterMessageInfo +
      // externalAdReply a TODOS los mensajes salientes (para el look "reenviado
      // desde el canal"), pero el bot dejó de responder poco después de
      // activarlo — WhatsApp probablemente descarta en silencio mensajes con
      // metadata de reenvío "falsa" (no hay error de Baileys, el mensaje
      // simplemente nunca le llega al destinatario). Se deja la función
      // nightdriveContextInfo() definida por si se quiere aplicar de forma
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
      sock._nightdriveSentIds.add(id);
      setTimeout(() => sock._nightdriveSentIds.delete(id), 5 * 60 * 1000);
    }
    return result;
  };
  return sock;
}


const settings = require("./settings");
const { buildCard, resolveAvatarBuffer } = require("./lib/welcomeCard");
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

async function handleOptishieldClima(sock, from, msg, ciudad) {
  if (!ciudad) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}clima <ciudad>*` }, { quoted: msg }); return; }
  await reactToMessage(sock, msg, "⛅");
  try {
    const res = await callOptiShield("clima", ciudad);
    const d = res?.result;
    if (!d) throw new Error("No se encontró información del clima.");
    const text = `⛅ *Clima en ${ciudad}*\n\n${JSON.stringify(d, null, 2).slice(0, 800)}`;
    await sock.sendMessage(from, { text }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en clima:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude obtener el clima.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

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
    await sock.sendMessage(from, { text: `No pude acortar esa URL.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

async function handleOptishieldStalk(sock, from, msg, username, method, label) {
  if (!username) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}${label.cmd} <usuario>*` }, { quoted: msg }); return; }
  await reactToMessage(sock, msg, "🔎");
  try {
    const res = await callOptiShield(method, username);
    const d = res?.result;
    if (!d) throw new Error("No se encontró ese usuario.");
    await sock.sendMessage(from, { text: `🔎 *${label.title}: ${username}*\n\n${JSON.stringify(d, null, 2).slice(0, 800)}` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError(`Error en ${label.cmd}:`, error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude obtener esa información.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
    await sock.sendMessage(from, { text: `No pude consultar esa IP.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
    await sock.sendMessage(from, { text: `No pude consultar ese dominio.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
  cmdRoulette, cmdSteal, cmdEconomyBoard, cmdEconomyInfo,
  cmdMonthly, cmdCoffer, cmdPremiumChest, cmdCasino, cmdPPT,
  cmdAdventure, cmdDungeon, cmdHunt, cmdFish, cmdMine, cmdInvoke, cmdHeal,
  cmdMath, checkMathAnswer,
  cmdShop, cmdBuyItem, cmdInventory, cmdUseItem,
  cmdWeekly,
  cmdBanco, cmdPrestamo, cmdDeuda, cmdPagar, cmdCrediticio, cmdMorosos,
  cmdNegocio, cmdCobrar, cmdInvertir, cmdInteres, cmdDuelo, cmdAceptarDuelo,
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
  checkCommandSpam,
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
// (DeepSeek/Dolphin se registran más abajo, tras su require.)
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
  cmdGuessChar, cmdGuessCharStop,
  cmdChess, cmdChessStop,
  cmdConnect4, cmdConnect4Stop,
  cmdMemory, cmdMemoryStop,
  cmdGameStats,
  cmdAkinator, cmdAkinatorStop,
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

// !qwen / !editar — chat y edición/generación de imágenes con Qwen vía la
// API pública "Ellen" (ellen-api-three.vercel.app), sin navegador, solo HTTP. Ver lib/qwen.js.
const { askQwen, resetQwenSession, generateOrEditImage, qwenUserId } = require("./lib/qwen");
// !deepseek — DeepSeek vía alyacore /ai/deepseek. Ver lib/deepseek.js.
const {
  askDeepseek,
  resetDeepseekSession,
  deepseekUserId,
  checkDeepseekLimit,
  consumeDeepseekLimit,
  setPremiumChecker: setDeepseekPremiumChecker,
} = require("./lib/deepseek");
// !gpt — ChatGPT (Esdeath, creada por Jinn). Ver lib/chatgpt.js.
// !ia / !ai — DeepSeek vía ES-DEATH.API (lib/deepseek.js).
const {
  askIa,
  resetIaSession,
  iaUserId,
  checkIaLimit,
  consumeIaLimit,
  setPremiumChecker: setIaPremiumChecker,
} = require("./lib/chatgpt");
// !gemini — Gemini vía alyacore /ai/gemini. Ver lib/gemini.js.
const {
  askGemini,
  resetGeminiSession,
  geminiUserId,
  checkGeminiLimit,
  consumeGeminiLimit,
  setPremiumChecker: setGeminiPremiumChecker,
} = require("./lib/gemini");
// !phin / !dphn — chat con Dolphin vía esdeath-api. Ver lib/dphn.js.
const {
  askDphn,
  resetDphnSession,
  dphnUserId,
  checkDphnLimit,
  consumeDphnLimit,
  setPremiumChecker: setDphnPremiumChecker,
} = require("./lib/dphn");

// Registrar checkers de premium para IA (después del require; si se hace
// antes → ReferenceError "Cannot access before initialization").
const _iaPremiumFn = (sock) => {
  try { return typeof isSubBotPremium === "function" && isSubBotPremium(sock); }
  catch { return false; }
};
setDeepseekPremiumChecker(_iaPremiumFn);
setIaPremiumChecker(_iaPremiumFn);
setGeminiPremiumChecker(_iaPremiumFn);
setDphnPremiumChecker(_iaPremiumFn);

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

// NOTA: igual que con los demás endpoints de alyacore, no logré confirmar el
// nombre exacto del parámetro de búsqueda ("q") ni la forma de la respuesta
// exitosa (mi herramienta de pruebas no reenvía el query string a este
// dominio), así que la extracción abajo prueba varios nombres de campo
// posibles. Se usa solo como respaldo si yt-search (la librería, que no
// depende de ninguna API externa) falla o no encuentra nada — si el nombre
// del campo está mal, simplemente no habrá resultados del respaldo y seguirá
// funcionando yt-search normal.
async function searchYoutubeAlyacore(query) {
  const { json, raw } = await fetchAlyacoreTextSearch("/search/yt", query);
  const list = json?.result || json?.results || json?.data || json?.items || [];
  if (!Array.isArray(list) || !list.length) throw new Error(`API (search/yt) sin resultados: ${raw.slice(0, 300)}`);
  const videos = list
    .map(v => ({
      type: "video",
      videoId: v?.videoId || v?.id || null,
      title: v?.title || v?.titulo || "Sin título",
      url: v?.url || v?.link || (v?.videoId ? `https://youtu.be/${v.videoId}` : null),
      timestamp: v?.duration || v?.duracion || v?.timestamp || "Desconocido",
      ago: v?.ago || v?.publicado || "Desconocido",
      views: parseViewCount(v?.views ?? v?.vistas) ?? 0,
      thumbnail: extractThumbnail(v?.thumbnail ?? v?.miniatura ?? v?.image ?? v?.thumbnails),
      image: extractThumbnail(v?.thumbnail ?? v?.miniatura ?? v?.image ?? v?.thumbnails),
      author: { name: v?.author || v?.canal || v?.channel || "Desconocido" },
    }))
    .filter(v => v.url);
  if (!videos.length) throw new Error(`API (search/yt) sin resultados usables: ${raw.slice(0, 300)}`);
  return videos;
}

// ── evogb / stellarwa — búsqueda de YouTube ─────────────────────────────────
// Misma API de búsqueda que usa Elymas-Bot en plugins/descargas/play.js y
// play2.js (api.evogb.org/search/yt, con respaldo a stellarwa), y las mismas
// keys que ya usa el bot para la descarga (settings.apis.evogb/stellarwa).
// Se prueba ANTES que yt-search porque es la misma familia de API que la
// descarga (evogb/stellarwa) — evita depender del scraping de yt-search
// (que rompe seguido al cambiar YouTube su HTML) para luego descargar con
// una API distinta.
async function searchYoutubeEvoStellar(query) {
  async function attempt(base, key) {
    const apiUrl = `${base}/search/yt?query=${encodeURIComponent(query)}&key=${key}`;
    const res = await fetch(apiUrl);
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
    let json;
    try { json = JSON.parse(text); } catch { throw new Error(`Respuesta no-JSON: ${text.slice(0, 300)}`); }
    if (!json.status || !Array.isArray(json.result) || !json.result.length) {
      throw new Error(`Sin resultados: ${text.slice(0, 300)}`);
    }
    return json.result;
  }

  let list;
  try {
    list = await attempt("https://api.evogb.org", settings.apis.evogb);
  } catch (e1) {
    logError("[ytSearch] evogb falló, probando stellarwa:", e1?.message || e1);
    list = await attempt("https://api.stellarwa.xyz", settings.apis.stellarwa);
  }

  const videos = list
    .map(v => ({
      type: "video",
      videoId: v?.videoId || v?.id || null,
      title: v?.title || v?.titulo || "Sin título",
      url: v?.url || v?.link || (v?.videoId ? `https://youtu.be/${v.videoId}` : null),
      timestamp: v?.duration || v?.duracion || "Desconocido",
      ago: v?.ago || v?.publicado || "Desconocido",
      views: parseViewCount(v?.views ?? v?.vistas) ?? 0,
      thumbnail: extractThumbnail(v?.image ?? v?.thumbnail ?? v?.cover ?? v?.thumbnails),
      image: extractThumbnail(v?.image ?? v?.thumbnail ?? v?.cover ?? v?.thumbnails),
      author: { name: extractName(v?.autor) || extractName(v?.author) || "Desconocido" },
    }))
    .filter(v => v.url);
  if (!videos.length) throw new Error("evogb/stellarwa (search/yt) sin resultados usables");
  return videos;
}

// Intenta evogb/stellarwa primero (misma API que la descarga); si falla,
// yt-search; si también falla, alyacore como último respaldo.
async function ytSearchWithFallback(query) {
  try {
    const videos = await searchYoutubeEvoStellar(query);
    return { videos, all: videos };
  } catch (e) {
    logError("[ytSearch] evogb/stellarwa falló, probando yt-search:", e?.message || e);
  }
  try {
    const r = await yts(query);
    const all = r?.all?.length ? r.all : (r?.videos?.length ? r.videos : []);
    if (all.length) return { videos: r.videos || all.filter(v => v.type === "video"), all };
  } catch (e) {
    logError("[ytSearch] yt-search falló, probando alyacore:", e?.message || e);
  }
  const videos = await searchYoutubeAlyacore(query);
  return { videos, all: videos };
}

async function getVideoInfo(input, videoId) {
  if (videoId) {
    try {
      const info = await yts({ videoId });
      if (info?.videoId) return { ...info, url: `https://youtu.be/${info.videoId}`, image: info.thumbnail || info.image };
    } catch {}
  }
  const search = await ytSearchWithFallback(input);
  return search.videos?.[0] || search.all?.find(v => v.type === "video") || null;
}

async function getYoutubeUrl(input) {
  const id = getVideoId(input);
  if (id) return `https://youtu.be/${id}`;
  if (isYTUrl(input)) return input;
  const search = await ytSearchWithFallback(input);
  const video = search.videos?.[0] || search.all?.find(v => v.type === "video");
  if (!video?.url) throw new Error("No se encontró un video válido de YouTube");
  return video.url;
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

// ── Helper genérico para api.alyacore.xyz ───────────────────────────────────────
// NOTA: no logré confirmar el nombre exacto de los parámetros de query contra
// esta API (mi entorno de pruebas no reenvía bien el query string), así que
// los nombres usados abajo ("q", "url", "apikey") son la convención más común
// para este tipo de API, pero pueden estar mal. Si algo falla, el mensaje de
// error del bot va a incluir la respuesta cruda de la API — con eso se ajusta
// el nombre del parámetro correcto en una sola línea.
async function fetchAlyacore(path, params) {
  const qs = new URLSearchParams({ apikey: settings.apis.alyacore, ...params });
  const apiUrl = `https://api.alyacore.xyz${path}?${qs.toString()}`;
  const res = await fetch(apiUrl, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0" } });
  const text = await res.text();
  if (!res.ok) throw new Error(`API (${path}) HTTP ${res.status}: ${text.slice(0, 300)}`);
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Respuesta no-JSON de la API (${path}): ${text.slice(0, 300)}`); }
  if (json?.status === false) throw new Error(`API (${path}) → ${json?.message || "sin detalle"}: ${text.slice(0, 300)}`);
  return { json, raw: text };
}

// Variante POST (JSON body) del helper de arriba. Algunos endpoints de alyacore
// devuelven "falta el parámetro X" sin importar qué se mande en el query string
// de un GET — eso suele indicar que solo leen el body de un POST. Se usa como
// último recurso si todos los intentos por GET fallan.
async function fetchAlyacorePost(path, params) {
  const apiUrl = `https://api.alyacore.xyz${path}`;
  const res = await fetch(apiUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "Mozilla/5.0" },
    body: JSON.stringify({ apikey: settings.apis.alyacore, ...params }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`API (${path}) POST HTTP ${res.status}: ${text.slice(0, 300)}`);
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Respuesta no-JSON de la API (${path}) POST: ${text.slice(0, 300)}`); }
  if (json?.status === false) throw new Error(`API (${path}) POST → ${json?.message || "sin detalle"}: ${text.slice(0, 300)}`);
  return { json, raw: text };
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
async function fetchEvoStellar(pathSuffix, params, { evoBase = "https://api.evogb.org", stellarBase = "https://api.stellarwa.xyz" } = {}) {
  async function attempt(base, key) {
    const qs = new URLSearchParams({ ...params, key });
    const apiUrl = `${base}${pathSuffix}?${qs.toString()}`;
    const res = await fetch(apiUrl);
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
    let json;
    try { json = JSON.parse(text); } catch { throw new Error(`Respuesta no-JSON: ${text.slice(0, 300)}`); }
    if (!json.status) throw new Error(`API respondió sin éxito: ${text.slice(0, 300)}`);
    return { json, raw: text };
  }

  try {
    return await attempt(evoBase, settings.apis.evogb);
  } catch (e1) {
    logError(`[${pathSuffix}] evogb falló, probando stellarwa:`, e1?.message || e1);
    return await attempt(stellarBase, settings.apis.stellarwa);
  }
}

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


// ── Alyacore download endpoints (key propia ALYACORE_YT_KEY, igual que stickersearch / tiktok) ──
// Endpoints usados:
//   /dl/facebookv2, /dl/instagram, /dl/tiktok, /dl/tiktokmp3, /dl/mediafire, /dl/spotifyplay,
//   /dl/pinterestimg (pin por URL), /search/pinterest (búsqueda)
const ALYACORE_DL_KEY = "";

async function fetchAlyacoreDl(path, params = {}, { timeoutMs = 60000 } = {}) {
  const qs = new URLSearchParams({ key: ALYACORE_DL_KEY, ...params });
  const apiUrl = `https://api.alyacore.xyz${path}?${qs.toString()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl, {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
      signal: ctrl.signal,
    });
    const raw = await res.text();
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new Error(`Respuesta no-JSON de alyacore (${path}): ${raw.slice(0, 250)}`);
    }
    if (!res.ok || json?.status === false) {
      throw new Error(json?.message || `alyacore (${path}) HTTP ${res.status}: ${raw.slice(0, 250)}`);
    }
    return { json, raw, data: json.data ?? json.result ?? json };
  } finally {
    clearTimeout(timer);
  }
}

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

async function handleFacebookDownload(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}fb <link de Facebook>*` }, { quoted: msg }); return; }
  if (!/facebook\.com|fb\.watch/.test(url)) { await sock.sendMessage(from, { text: "Envía un link válido de Facebook." }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "⏳");
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/facebookv2", { url });
    const videoUrl = pickDlUrl(data) || (Array.isArray(data) ? pickDlUrl(data[0]) : null);
    if (!videoUrl) throw new Error(`No se encontró un enlace descargable. Respuesta: ${String(raw).slice(0, 300)}`);

    const buffer = await downloadVideoBuffer(videoUrl, "https://www.facebook.com/");
    const caption = data?.title ? `🎬 *Facebook*\n📌 ${data.title}` : "🎬 *Facebook Download*";
    await sock.sendMessage(from, { video: buffer, caption, mimetype: "video/mp4" }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en fb:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar ese video de Facebook.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

// API de TikTok: API (/dl/tiktok para video, /dl/tiktokmp3 para audio
// con el flag -mp3), con key propia de estos endpoints (ALYACORE_YT_KEY — la misma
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
function buildTiktokCaption(data) {
  return (
    `🎵 *TikTok Download*\n` +
    `👤 *Autor:* ${data.author || "Desconocido"}\n` +
    (data.title ? `📌 *Título:* ${data.title}\n` : "") +
    `❤️ 👀 ${(data.views || 0).toLocaleString?.() ?? data.views ?? 0}`
  );
}

async function handleTiktokDownload(sock, from, msg, rawArgs) {
  const args = (rawArgs || "").trim().split(/\s+/).filter(Boolean);
  const isMp3 = args.includes("--mp3") || args.includes("-mp3");
  const url = args.find(a => a !== "--mp3" && a !== "-mp3");

  if (!url) {
    await sock.sendMessage(from, { text: `Usa: *${settings.prefix}tiktok <link de TikTok>* \`[-mp3]\`` }, { quoted: msg });
    return;
  }
  if (!/tiktok\.com/.test(url)) {
    await sock.sendMessage(from, { text: "Envía un link válido de TikTok." }, { quoted: msg });
    return;
  }

  await reactToMessage(sock, msg, "⏳");
  try {
    const path = isMp3 ? "/dl/tiktokmp3" : "/dl/tiktok";
    const { data, raw } = await fetchAlyacoreDl(path, { url });
    const mediaUrl = pickDlUrl(data);
    if (!mediaUrl) throw new Error(`No se encontró un enlace descargable. Respuesta: ${String(raw).slice(0, 300)}`);

    const meta = {
      author: data.author || data.author_name || data.nickname || data.username || "Desconocido",
      title: data.title || data.desc || data.description || "",
      views: data.views || data.play_count || data.playCount || 0,
      cover: data.cover || data.thumbnail || data.thumb || null,
      fileName: data.fileName || null,
    };

    if (isMp3) {
      const caption = buildTiktokCaption(meta);
      if (meta.cover) await sock.sendMessage(from, { image: { url: meta.cover }, caption }, { quoted: msg });
      else await sock.sendMessage(from, { text: caption }, { quoted: msg });
      await sock.sendMessage(from, {
        audio: { url: mediaUrl },
        mimetype: "audio/mpeg",
        fileName: meta.fileName || `${meta.title || "tiktok"}.mp3`.replace(/[\\/:*?"<>|]/g, "_"),
      }, { quoted: msg });
    } else {
      const videoBuffer = await downloadVideoBuffer(mediaUrl, "https://www.tiktok.com/");
      await sock.sendMessage(from, { video: videoBuffer, caption: buildTiktokCaption(meta), mimetype: "video/mp4" }, { quoted: msg });
    }
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en tiktok:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar ese contenido de TikTok.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

async function handleInstagramDownload(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}ig <link de Instagram>*` }, { quoted: msg }); return; }
  if (!/instagram\.com/.test(url)) { await sock.sendMessage(from, { text: "Envía un link válido de Instagram." }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "⏳");
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/instagram", { url });
    const caption = "📸 *Instagram Download*";

    // Normaliza posibles formas de respuesta de alyacore
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.media)
        ? data.media
        : Array.isArray(data?.urls)
          ? data.urls.map((u) => (typeof u === "string" ? { url: u } : u))
          : Array.isArray(data?.images)
            ? data.images.map((u) => (typeof u === "string" ? { url: u, type: "image" } : u))
            : data
              ? [data]
              : [];

    const items = [];
    for (const item of list) {
      if (typeof item === "string" && /^https?:\/\//i.test(item)) {
        items.push({ url: item, type: /\.(mp4|mov|webm)(\?|$)/i.test(item) ? "video" : "image" });
        continue;
      }
      if (!item || typeof item !== "object") continue;
      const mediaUrl =
        item.dl || item.url || item.download || item.download_url || item.link ||
        item.video || item.image || item.hd || item.display_url || null;
      if (!mediaUrl) continue;
      const typeHint = String(item.type || item.media_type || item.kind || "").toLowerCase();
      const isVideo =
        typeHint.includes("video") ||
        typeHint === "reel" ||
        typeHint === "mp4" ||
        /\.(mp4|mov|webm)(\?|$)/i.test(mediaUrl);
      items.push({ url: mediaUrl, type: isVideo ? "video" : "image" });
    }

    // Fallback: un solo campo de descarga en data
    if (!items.length) {
      const single = pickDlUrl(data);
      if (single) {
        const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(single) || String(data?.type || "").toLowerCase().includes("video");
        items.push({ url: single, type: isVideo ? "video" : "image" });
      }
    }

    if (!items.length) {
      throw new Error(`No se encontró contenido descargable. Respuesta: ${String(raw).slice(0, 300)}`);
    }

    let sent = 0;
    for (const item of items.slice(0, 10)) {
      try {
        if (item.type === "video") {
          const videoBuffer = await downloadVideoBuffer(item.url, "https://www.instagram.com/");
          await sock.sendMessage(from, {
            video: videoBuffer,
            caption: sent === 0 ? caption : undefined,
            mimetype: "video/mp4",
          }, { quoted: msg });
        } else {
          await sock.sendMessage(from, {
            image: { url: item.url },
            caption: sent === 0 ? caption : undefined,
          }, { quoted: msg });
        }
        sent++;
      } catch (e) {
        logError("[ig] error enviando item:", e?.message || e);
      }
    }

    if (!sent) throw new Error("No pude enviar ningún archivo de Instagram.");
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en instagram:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar ese contenido de Instagram.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

async function handleMediafireDownload(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}mf <link de MediaFire>*` }, { quoted: msg }); return; }
  if (!/mediafire\.com/.test(url)) { await sock.sendMessage(from, { text: "Envía un link válido de MediaFire." }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "⏳");
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/mediafire", { url });
    const dl = pickDlUrl(data);
    if (!dl) throw new Error(`No se pudo extraer la descarga. Respuesta: ${String(raw).slice(0, 300)}`);

    const name = data.name || data.filename || data.fileName || data.title || "archivo";
    const size = data.size || data.filesize || data.fileSize || "Desconocido";
    const mimeType = data.mimetype || data.mime || data.mimeType || "application/octet-stream";

    await sock.sendMessage(from, { text: `📁 *MediaFire*\n📄 ${name}\n⚖️ ${size}\n\n⏳ Enviando archivo...` }, { quoted: msg });

    const filename = String(name).includes(".") ? String(name) : `${name}.zip`;
    await sock.sendMessage(from, { document: { url: dl }, fileName: filename, mimetype: mimeType }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en mediafire:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar ese archivo de MediaFire.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

async function handleSpotifyDownload(sock, from, msg, query) {
  if (!query) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}spotify <nombre o link de Spotify>*\nEjemplo: *${settings.prefix}spotify never gonna give you up*`,
    }, { quoted: msg });
    return;
  }

  await reactToMessage(sock, msg, "⏳");
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/spotifyplay", { query });
    const audioUrl = pickDlUrl(data);
    if (!audioUrl) throw new Error(`No se encontró un enlace de audio. Respuesta: ${String(raw).slice(0, 300)}`);

    const title = data.title || "Canción de Spotify";
    const artist = data.artist || data.author || "Desconocido";
    const cover = data.cover || data.coverHd || data.thumbnail || null;
    const caption = `🟢 *Spotify*\n📌 ${title}\n👤 ${artist}` + (data.album ? `\n💿 ${data.album}` : "") + (data.duration ? `\n⏱️ ${data.duration}` : "");

    if (cover) {
      await sock.sendMessage(from, { image: { url: cover }, caption }, { quoted: msg });
    } else {
      await sock.sendMessage(from, { text: caption }, { quoted: msg });
    }
    await sock.sendMessage(from, {
      audio: { url: audioUrl },
      mimetype: "audio/mpeg",
      fileName: `${artist} - ${title}.mp3`.replace(/[\\/:*?"<>|]/g, "_"),
      ptt: false,
    }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en spotify:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar esa canción de Spotify.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

// ── SoundCloud (portado de Yuta-Okotsu-Bot-MD, sin API key propia) ─────────────
async function handleSoundcloudDownload(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}scdl <link de SoundCloud>*\nTip: usa *${settings.prefix}scsearch <nombre>* para buscar primero.` }, { quoted: msg }); return; }
  if (!soundcloud.isSoundcloudUrl(url)) { await sock.sendMessage(from, { text: "Envía un link válido de SoundCloud." }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "⏳");
  try {
    const track = await soundcloud.soundcloudDownload(url);
    const caption =
      `🟠 *SoundCloud*\n` +
      `📌 ${track.title}\n` +
      `👤 ${track.artist}\n` +
      `⏱️ ${track.duration}\n` +
      (track.plays != null ? `▶️ ${track.plays.toLocaleString("es")} reproducciones\n` : "") +
      (track.likes != null ? `❤️ ${track.likes.toLocaleString("es")} likes\n` : "");

    if (track.thumbnail) {
      await sock.sendMessage(from, { image: { url: track.thumbnail }, caption }, { quoted: msg });
    } else {
      await sock.sendMessage(from, { text: caption }, { quoted: msg });
    }
    await sock.sendMessage(from, { audio: track.buffer, mimetype: track.mimetype, ptt: false, fileName: `${track.title}.m4a` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en scdl:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar esa canción de SoundCloud.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
    await sock.sendMessage(from, { text: `No pude buscar en SoundCloud.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
    await sock.sendMessage(from, { text: `❌ Error al buscar: _${err.message}_` });
  }
}

// ════════════════════════════════════════════════════════════
//   PINTEREST — vía apicausas (rest.apicausas.xyz/buscadores/pinterest)
// ════════════════════════════════════════════════════════════

// Pinterest: sin límites de uso (igual que bot principal).
const PINTEREST_LIMITS = {
  // Sin límites para normal ni premium (igual que bot principal).
  // Premium sigue teniendo beneficios en economía/gacha, no aquí.
  normal:  { daily: 0, cooldownMs: 0 },
  premium: { daily: 0, cooldownMs: 0 }, // daily 0 = ilimitado
};
const _pinterestUsage = new Map(); // key: `${day}__${sender}` → { count, lastAt }

function _pinterestDayKey() {
  return new Date().toISOString().slice(0, 10);
}

function checkPinterestLimit(sender, sock, { isOwner = false, isMainBot = false } = {}) {
  // Sin límites: todos igual que bot principal (premium mantiene beneficios en economía/gacha).
  return { ok: true, skip: true, premium: true, remaining: Infinity, limit: 0 };
  // (código legacy de cuotas dejado inalcanzable por compatibilidad)
  if (isOwner || isMainBot || (typeof subBotHasNoLimits === "function" && subBotHasNoLimits(sock))) {
    return { ok: true, skip: true, premium: true, remaining: Infinity, limit: 0 };
  }
  const premium = typeof isSubBotPremium === "function" && isSubBotPremium(sock);
  const lim = premium ? PINTEREST_LIMITS.premium : PINTEREST_LIMITS.normal;
  const key = `${_pinterestDayKey()}__${sender || "anon"}`;
  let entry = _pinterestUsage.get(key);
  if (!entry) {
    entry = { count: 0, lastAt: 0 };
    _pinterestUsage.set(key, entry);
  }
  const now = Date.now();
  if (entry.lastAt && now - entry.lastAt < lim.cooldownMs) {
    const wait = Math.ceil((lim.cooldownMs - (now - entry.lastAt)) / 1000);
    return {
      ok: false,
      reason:
        `⏳ Espera *${wait}s* antes de volver a buscar en Pinterest.` +
        (premium ? "" : "\n> Los bots *premium* tienen cooldown más bajo."),
    };
  }
  if (lim.daily > 0 && entry.count >= lim.daily) {
    return {
      ok: false,
      reason:
        `🚫 Límite diario de Pinterest alcanzado (*${lim.daily}* búsquedas).\n` +
        `> En un bot *premium* es *ilimitado*.\n> O espera a mañana.`,
    };
  }
  return {
    ok: true,
    skip: false,
    premium,
    remaining: lim.daily > 0 ? lim.daily - entry.count : Infinity,
    limit: lim.daily > 0 ? lim.daily : 0,
  };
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
          `🔗 *Enlace ›* ${r.link}`;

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

// Mapea las claves de REACTION_COMMANDS (nightdrive-bot) a las categorías del
// JSON portado de Yuta-bot, para los casos en que el nombre no coincide
// exactamente o no existe (ej. "prenar" no existe ahí tampoco, así que cae
// a "cuddle" — misma decisión que ya se toma con WAIFUPICS_MAP). El resto
// son las 12 acciones de nightdrive-bot sin categoría igual en Yuta: se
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

function fetchAnimeFallback(commandKey) {
  const category = ANIME_FALLBACK_MAP[commandKey] || commandKey;
  const entry = ANIME_FALLBACK_DATA[category];
  if (!entry || !Array.isArray(entry.videos) || !entry.videos.length) return null;
  const video = entry.videos[Math.floor(Math.random() * entry.videos.length)];
  return { url: video, isVideo: true };
}

const REACTION_COMMANDS = {
  // ── Menú anime base (apicausas, con fallback a waifu.pics) ──
  hug:    { aliases: ["abrazar"], emoji: "🤗", needMention: true,  source: "apicausas", text: "le dio un abrazo a" },
  kiss:   { aliases: ["muak"],    emoji: "😘", needMention: true,  source: "apicausas", text: "le dio un beso a" },
  pat:    { aliases: [],          emoji: "🫳", needMention: true,  source: "apicausas", text: "acarició a" },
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
    const res = await fetch(`https://purrbot.site/api/img/nsfw/${category}/gif`, {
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

// Keys públicas usadas por Luffy/Yuki/HuTao (rule34 / gelbooru)
const R34_API_KEY = "a4e807dd6d4c9e55768772996946e4074030ec02c49049d291e5edb8808a97b004190660b4b36c3d21699144c823ad93491d066e73682a632a38f9b6c3cf951b";
const R34_USER_ID = "5753302";
const GEL_API_KEY = "f965be362e70972902e69652a472b8b2df2c5d876cee2dc9aebc7d5935d128db98e9f30ea4f1a7d497e762f8a82f132da65bc4e56b6add0f6283eb9b16974a1a";
const GEL_USER_ID = "1862243";

async function fetchRule34Media(tag, { videosOnly = false, imagesOnly = false } = {}) {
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

async function fetchGelbooruMedia(tag) {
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
  // Ellen NSFW primero (local, rápido); respaldo purrbot / nekosapi
  let media = fetchEllenAnime(commandKey, { nsfw: true });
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

function formatMenuDate(date) {
  const meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  let h = date.getHours();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${date.getDate()} ${meses[date.getMonth()]} ${date.getFullYear()}, ${String(h).padStart(2, "0")}:${m} ${ampm}`;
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
  return (
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    msg.message?.imageMessage?.caption ||
    msg.message?.videoMessage?.caption ||
    interactive?.body?.text ||
    ""
  );
}

function getMentionedJid(msg) {
  return msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || null;
}

function getQuotedParticipant(msg) {
  return msg.message?.extendedTextMessage?.contextInfo?.participant || null;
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

  if (rawJid) {
    // @lid → intentar número real vía metadata del grupo
    if (String(rawJid).endsWith("@lid") && typeof from === "string" && from.endsWith("@g.us")) {
      try {
        const metadata = await getGroupMetadataCached(sock, from);
        const targetBare = bareNumber(rawJid);
        const match = metadata?.participants?.find((p) => {
          const ids = [p.id, p.jid, p.lid].filter(Boolean).map(bareNumber);
          return ids.includes(targetBare);
        });
        if (match) {
          const phone = match.phoneNumber || match.pn || match.jid;
          if (phone) num = normalizePhone(bareNumber(phone));
        }
      } catch {
        // Si falla metadata, caemos al bareNumber del JID
      }
    }
    if (!num || num.length < 7) {
      num = normalizePhone(bareNumber(rawJid));
    }
  }

  if (!num || num.length < 7) {
    num = normalizePhone(args?.[0] || "");
    fromMentionOrQuote = false;
  }

  return { num, fromMentionOrQuote };
}

function isOwner(sender, settings, msg) {
  const list = [
    settings.bot.ownerNumber,
    settings.bot.ashleyOwnerNumber,
    settings.bot.secondaryOwnerNumber,
    settings.bot.tertiaryOwnerNumber,
    settings.bot.quaternaryOwnerNumber,
    settings.bot.quinaryOwnerNumber,
  ]
    .filter(Boolean)
    .map((n) => bareNumber(n));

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
    .map((jid) => bareNumber(jid));

  return candidates.some((c) => list.includes(c));
}

// viewOnceMessage / viewOnceMessageV2 / viewOnceMessageV2Extension +
// ephemeral / documentWithCaption. Desenvuelve hasta el media real.
function unwrapViewOnce(message) {
  if (!message) return message;
  const wrapper =
    message.viewOnceMessage ||
    message.viewOnceMessageV2 ||
    message.viewOnceMessageV2Extension ||
    message.ephemeralMessage ||
    message.documentWithCaptionMessage ||
    message.templateMessage?.hydratedFourRowTemplate ||
    message.templateMessage?.hydratedTemplate;
  if (wrapper?.message) return unwrapViewOnce(wrapper.message);
  // Algunos payloads traen el media directo bajo "message"
  if (wrapper && typeof wrapper === "object" && (wrapper.imageMessage || wrapper.videoMessage || wrapper.audioMessage)) {
    return unwrapViewOnce(wrapper);
  }
  return message;
}

function getQuotedImageMessage(msg) {
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return unwrapViewOnce(quoted)?.imageMessage || null;
}

function getQuotedVideoMessage(msg) {
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return unwrapViewOnce(quoted)?.videoMessage || null;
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
  // socket — y CADA comando de configuración (setprefix, setpfp, setstatus,
  // setlink, setcurrency, setchannel, bot on/off, self, statusview...)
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
  return (
    `*Beneficios premium:*\n\n` +
    `💰 *Economía*\n` +
    `▸ Cooldowns −${pct(1 - E.cooldownFactor)} y recompensas ×${E.rewardMult}\n` +
    `▸ Tienda −${pct(E.shopDiscount)} (${p}shop)\n` +
    `▸ Préstamos al ${pct(E.loanInterest)} (normal 12%) y límite +${pct(E.loanLimitMult - 1)}\n` +
    `▸ Negocios +${pct(E.businessIncomeMult - 1)} de ingresos y hasta ${E.businessCapHours}h acumulables\n` +
    `▸ ${p}invertir con mejores probabilidades (${pct(E.investWinChance)} de ganar y menos pérdidas)\n` +
    `▸ ${p}interes: ${(E.interestDailyRate * 100).toFixed(1)}% diario sobre tu banco\n` +
    `▸ ${p}cofreprem: cofre exclusivo (+2500–6000 coins + escudo) cada 20h\n\n` +
    `🌸 *Gacha* (!rw / !waifu / !neko)\n` +
    `▸ Cooldown ${G.cooldownMs / 60000} min y costo ${G.cost} coins\n` +
    `▸ 1 roll *gratis* cada 24h\n` +
    `▸ Suerte: se sortean ${G.luckRolls} personajes y te quedas con el de mayor rareza\n` +
    `▸ ${G.claimWindowMs / 60000} min para reclamar, bonus de claim ×${G.claimBonusMult} y duplicados +${pct(G.duplicateRefundMult - 1)}\n` +
    `▸ Multi-roll: ${p}rwx5 / ${p}rwx10 (−15% en lote)\n\n` +
    `⭐ *Perfil*\n` +
    `▸ +50% XP por mensajes y cooldown de XP más corto\n\n` +
    `🎨 *Sub-bot*\n` +
    `▸ ${p}setslogan: lema propio en el menú\n` +
    `▸ Canal propio (${p}setchannel, ${p}enviarwaifus, ${p}enviarvideos)\n` +
    `▸ Badge 🔥 en economía/gacha y aviso antes de que venza`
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
      const metadata = await sock.groupMetadata(from);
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

  const candidates = await resolveSenderCandidates(sock, sender, msg, from);

  // 1) Dueño explícito del sub-bot / linked
  if (candidates.some((c) => ownerList.includes(c))) return true;

  // 2) El propio número del bot escribiendo (comandos desde su cuenta)
  const selfNums = [configKeyNum, subEntry?.realNumber, identityBotNum, botNum]
    .filter(Boolean)
    .map((jid) => bareNumber(jid))
    .filter((n) => n && n.length >= 7);
  if (candidates.some((c) => selfNums.includes(c))) return true;

  return false;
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

function getBotCurrency(sock) {
  const config = db.getSettings(getBotId(sock)) || {};
  return config.currency || "coins";
}

// NOTA: antes esto encolaba los procesos de ffmpeg para que nunca corriera
// más de uno a la vez (cada ffmpeg es un proceso aparte, fuera del heap de
// Node, y suma memoria extra). Se quitó esa cola a pedido explícito: ahora
// cada llamada a runFfmpeg() lanza su propio proceso ffmpeg en paralelo sin
// ninguna limitación. Con poca RAM disponible en el contenedor, varios
// comandos pesados (sticker/video) al mismo tiempo pueden hacer que el bot
// se quede sin memoria.
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, (error) => {
      if (error) return reject(error);
      resolve();
    });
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
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quoted) return null;
  const audio = quoted.audioMessage || quoted.pttMessage;
  if (!audio) return null;
  const target = {
    key: {
      remoteJid: msg.key.remoteJid,
      id: msg.message.extendedTextMessage.contextInfo.stanzaId,
      fromMe: false,
      participant: msg.message.extendedTextMessage.contextInfo.participant,
    },
    message: quoted,
  };
  return downloadMediaMessage(target, "buffer", {}, {});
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

async function fetchWaifuPics(endpoint) {
  try {
    const res = await fetch(`https://api.waifu.pics/sfw/${endpoint}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.url) return null;
    return { url: json.url, isVideo: /\.(mp4|webm)(\?|$)/i.test(json.url) };
  } catch (e) {
    logError("[waifu.pics] Error:", e);
    return null;
  }
}

// Fuente alterna para el comando !waifu: waifu.im, más estable/mantenida que
// waifu.pics (tiene su propia página de status pública y se actualiza seguido).
async function fetchWaifuIm() {
  try {
    const res = await fetch(`https://api.waifu.im/search?included_tags=waifu&is_nsfw=false`, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const url = json?.images?.[0]?.url;
    if (!url) return null;
    return { url, isVideo: false };
  } catch (e) {
    logError("[waifu.im] Error:", e);
    return null;
  }
}

async function fetchNekosBest(endpoint) {
  try {
    const res = await fetch(`https://nekos.best/api/v2/${endpoint}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const url = json?.results?.[0]?.url;
    if (!url) return null;
    return { url, isVideo: /\.(mp4|webm)(\?|$)/i.test(url) };
  } catch (e) {
    logError("[nekos.best] Error:", e);
    return null;
  }
}

async function fetchPurrbot(endpoint) {
  try {
    const res = await fetch(`https://api.purrbot.site/v2/img/sfw/${endpoint}/gif`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.error || !json?.link) return null;
    return { url: json.link, isVideo: /\.(mp4|webm)(\?|$)/i.test(json.link) };
  } catch (e) {
    logError("[purrbot] Error:", e);
    return null;
  }
}

// Búsqueda de imágenes de Pinterest vía alyacore /search/pinterest.
// Si el usuario pega un link de pin, se usa /dl/pinterestimg.
async function fetchPinterest(query) {
  try {
    const isPinUrl = /pinterest\.com\/pin\//i.test(query) || /pin\.it\//i.test(query);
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
    const searchUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json`;
    const res = await fetch(searchUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`Wikipedia respondió con estado ${res.status}`);
    const json = await res.json();
    const results = json?.query?.search || [];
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
    await sock.sendMessage(from, { text: `☆彡 No pude buscar en Wikipedia.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
      `🔮 *Horóscopo de ${signoEs.charAt(0).toUpperCase() + signoEs.slice(1)}*\n📅 ${json?.data?.date || "Hoy"}\n\n${descripcion}\n\n✨ ¡Que tengas un excelente día!`;
    await sock.sendMessage(from, { text: mensaje }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en horoscopo:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ No pude obtener el horóscopo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` }, { quoted: msg });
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
    // Fuente estable usada en varios bots MD (Pinterest search API pública)
    const api = `https://api.siputzx.my.id/api/s/pinterest?query=${encodeURIComponent(q)}`;
    const res = await fetch(api, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const list = json?.data || json?.result || [];
    const urls = (Array.isArray(list) ? list : [])
      .map((i) => i?.image || i?.images_url || i?.url || i)
      .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
    if (!urls.length) throw new Error("Sin resultados.");
    // hasta 3 imágenes
    const pick = urls.sort(() => Math.random() - 0.5).slice(0, 3);
    for (const imageUrl of pick) {
      try {
        await sock.sendMessage(from, {
          image: { url: imageUrl },
          caption: `🖼️ *${q}*`,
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
    const metadata = await sock.groupMetadata(from);
    const participants = (metadata.participants || []).map((p) => p.id || p).filter(Boolean);
    const activeMap = new Map(ranking.map((r) => [r.userId, r.totalMsgs]));
    const combined = participants.map((jid) => ({
      userId: jid,
      totalMsgs: activeMap.get(jid) || 0,
    }));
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
    await sock.sendMessage(from, { text: `❌ No pude buscar en Google.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` }, { quoted: msg });
  }
}

// ── !twitter / !x <link>: descarga de video/imagen de Twitter-X, reusando
// el mismo helper (evogb/stellarwa) que ya usan !fb/!instagram (!tiktok ya
// no lo usa, ver handleTiktokDownload más arriba — pasó a alyacore).
// PORTADO de Naufrabot-base.
async function handleTwitterDownload(sock, from, msg, url) {
  if (!url) { await sock.sendMessage(from, { text: `Usa: *${settings.prefix}twitter <link de Twitter/X>*` }, { quoted: msg }); return; }
  if (!/twitter\.com|x\.com/.test(url)) { await sock.sendMessage(from, { text: "Envía un link válido de Twitter/X." }, { quoted: msg }); return; }

  await reactToMessage(sock, msg, "⏳");
  try {
    const { json, raw } = await fetchEvoStellar("/dl/twitter", { url });
    // La forma exacta de la respuesta varía según el proveedor; se prueban
    // las formas más comunes vistas en el resto de los downloaders de este
    // bot (data[] al estilo instagram, resultados[] al estilo facebook, o
    // un campo url/video directo) antes de rendirse.
    let items = [];
    if (Array.isArray(json.data)) {
      items = json.data.map((item) => ({ url: item.url, type: item.type || (item.url?.includes(".mp4") ? "video" : "image") }));
    } else if (Array.isArray(json.resultados)) {
      items = json.resultados.map((item) => ({ url: item.url, type: "video" }));
    } else if (json.url || json.video) {
      items = [{ url: json.url || json.video, type: "video" }];
    }
    items = items.filter((i) => i.url);
    if (!items.length) throw new Error(`No se encontró un enlace descargable. Respuesta: ${raw.slice(0, 300)}`);

    const caption = "🐦 *Twitter/X Download*";
    for (const item of items.slice(0, 10)) {
      const isVid = item.type === "video" || item.url.includes(".mp4");
      if (isVid) {
        const buffer = await downloadVideoBuffer(item.url, "https://twitter.com/");
        await sock.sendMessage(from, { video: buffer, caption, mimetype: "video/mp4" }, { quoted: msg });
      } else {
        await sock.sendMessage(from, { image: { url: item.url }, caption }, { quoted: msg });
      }
    }
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en twitter:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `No pude descargar ese contenido de Twitter/X.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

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
async function handleQrGenerate(sock, from, msg, text) {
  if (!text) {
    await sock.sendMessage(from, {
      text: `Usa: *${settings.prefix}qr <texto o enlace>*\nEjemplo: *${settings.prefix}qr https://wa.me/123456789*`,
    }, { quoted: msg });
    return;
  }
  await reactToMessage(sock, msg, "🔳");
  try {
    const buffer = await qrcode.toBuffer(text, { type: "png", width: 512, margin: 2 });
    await sock.sendMessage(from, { image: buffer, caption: `🔳 QR generado para:\n${text}` }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en qr:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: "❌ No pude generar el código QR." }, { quoted: msg });
  }
}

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
    const url = `https://api.alyacore.xyz/search/applemusic?query=${encodeURIComponent(query)}&key=${settings.apis.alyacore}`;
    const res = await fetch(url);
    const raw = await res.text();
    if (!res.ok) throw new Error(`La API respondió con estado ${res.status}: ${raw.slice(0, 300)}`);
    let json;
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
    await sock.sendMessage(from, { text: `☆彡 No pude buscar en Apple Music.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
    const url = `https://api.alyacore.xyz/search/apk?query=${encodeURIComponent(query)}&key=${settings.apis.alyacore}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`La API respondió con estado ${res.status}`);
    const json = await res.json();
    const data = json?.data;
    if (!data?.name || !data?.dl) {
      await reactToMessage(sock, msg, "❌");
      await sock.sendMessage(from, { text: `❌ No encontré ninguna app llamada *"${query}"*.` }, { quoted: msg });
      return;
    }
    await sock.sendMessage(from, {
      text:
        `📱 *APK Mod*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
        `☆ Nombre ⋆ ${data.name}\n` +
        `☆ Paquete ⋆ ${data.package || "?"}\n` +
        `☆ Última actualización ⋆ ${data.lastUpdated || "?"}\n` +
        `☆ Tamaño ⋆ ${data.size || "?"}\n\n` +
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
    await sock.sendMessage(from, { text: `☆彡 No pude buscar esa app.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
    const searchData = await esdeath.tiktokSearch(query, { count: TIKTOKSEARCH_MAX_RESULTS });
    const results = Array.isArray(searchData?.items) ? searchData.items : [];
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
      const link = r.id && r.authorId ? `https://www.tiktok.com/@${r.authorId}/video/${r.id}` : null;

      if (!link) {
        fallidos.push(r.title || "Sin título");
        continue;
      }

      try {
        const dl = await esdeath.tiktokDownload(link, "video");
        if (!dl.url) throw new Error(`Sin enlace descargable. Respuesta: ${JSON.stringify(dl).slice(0, 300)}`);

        const caption =
          `☆ *${r.title || "Sin título"}*\n` +
          `✎ Autor ⋆ ${r.author || "?"}\n` +
          `▶ Reproducciones ⋆ ${r.plays ?? "?"}`;

        await sock.sendMessage(from, { video: await downloadVideoBuffer(dl.url, "https://www.tiktok.com/"), caption, mimetype: "video/mp4" }, { quoted: msg });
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
    await sock.sendMessage(from, { text: `❌ No pude buscar videos de TikTok para *"${query}"*.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

// ── stickersearch: búsqueda de stickers vía API (stickerly) ────────────
// Key propia para este endpoint (ALYACORE_YT_KEY), DISTINTA de settings.apis.alyacore
// (ALYACORE_KEY, usada por !pinterest/!pin y !rw/!waifu). Se deja fija en el
// código en vez de sumarla a settings.apis porque así se indicó explícitamente
// al pedir este comando — si se prefiere manejarla como el resto de las APIs,
// bastaría moverla a settings.js con su propia variable de entorno.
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
const STICKERSEARCH_API_KEY = "";
const STICKERSEARCH_MAX_STICKERS = 8; // tope para no floodear el chat
const STICKERSEARCH_MAX_PACK_INTENTOS = 5; // packs a probar si el primero falla/está vacío

async function stickerSearchPacks(query) {
  const url = `https://api.alyacore.xyz/stickerly/search?query=${encodeURIComponent(query)}&key=${STICKERSEARCH_API_KEY}`;
  const res = await fetch(url);
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Respuesta no-JSON: ${text.slice(0, 300)}`); }
  return json;
}

async function stickerSearchPackDetail(packUrl) {
  const url = `https://api.alyacore.xyz/stickerly/detail?url=${encodeURIComponent(packUrl)}&key=${STICKERSEARCH_API_KEY}`;
  const res = await fetch(url);
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Respuesta no-JSON: ${text.slice(0, 300)}`); }
  return json;
}

// Prioriza los packs cuyo nombre contenga literalmente la búsqueda, como
// hace filterRelevantPacks() en HuTao-Proyect; si ninguno calza, prueba
// igual con todos los resultados (por si el nombre del pack no coincide
// textualmente pero sigue siendo relevante).
function stickerSearchRelevantPacks(packs, query) {
  const term = query.toLowerCase().trim();
  if (!term) return packs;
  const wantsAnimated = /movim|animad|animated|gif|movimento/.test(term);
  let list = packs.slice();
  if (wantsAnimated) {
    // Prioriza packs marcados como animados
    const anim = list.filter((p) => p?.isAnimated);
    if (anim.length) list = [...anim, ...list.filter((p) => !p?.isAnimated)];
  }
  const relevant = list.filter((p) => (p?.name || "").toLowerCase().includes(term));
  return relevant.length > 0 ? relevant : list;
}

async function handleStickerSearch(sock, from, msg, query, sender) {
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

    // Prueba packs (los más relevantes primero, en orden aleatorio entre
    // ellos) hasta encontrar uno que sí traiga stickers descargables.
    const candidatos = stickerSearchRelevantPacks(packs, query);
    for (let i = candidatos.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidatos[i], candidatos[j]] = [candidatos[j], candidatos[i]];
    }

    // BUG FIX: antes, en cuanto UN pack respondía con detalle (lista de
    // stickers), se dejaba de probar los demás candidatos — aunque esa lista
    // trajera URLs rotas/caídas y terminara sin ningún sticker descargable.
    // Eso producía el error "encontré el pack pero no pude procesar sus
    // stickers" incluso habiendo más candidatos sin probar. Ahora, si la
    // descarga de un pack falla por completo, se sigue con el siguiente
    // candidato en vez de rendirse ahí mismo.
    let detalles = null;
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
      const { name: packName, author } = detalles;
      const stickers = detalles.stickers.slice(0, STICKERSEARCH_MAX_STICKERS);
      finalPackName = packName || defaultPack;
      finalAuthor = author?.name || author?.username || defaultAuthor;

      // Descarga y convierte cada sticker a webp (igual que antes), pero ya NO
      // se envía uno por uno: se juntan los buffers y se mandan como un único
      // mensaje nativo de "sticker pack" (soportado por @itsliaaa/baileys, ver
      // README: sock.sendMessage(jid, { cover, stickers: [{ data }], name,
      // publisher, description })). Esto hace que WhatsApp lo muestre como un
      // paquete instalable de una vez, en lugar de N mensajes de sticker sueltos.
      const attemptData = [];
      for (const s of stickers) {
        if (!s?.imageUrl) continue;
        try {
          const res = await fetch(s.imageUrl, {
            headers: { "User-Agent": "Mozilla/5.0", Accept: "image/webp,image/*,*/*" },
            signal: AbortSignal.timeout(20000),
          });
          if (!res.ok) continue;
          const buffer = Buffer.from(await res.arrayBuffer());
          if (!buffer || buffer.length < 50) continue;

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
                  "-vf", "fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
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

    try {
      // cover y stickers ya vienen en webp (bufferToWebpSticker), que es el
      // requisito del fork cuando no hay sharp/@napi-rs/image instalado.
      await sock.sendMessage(from, {
        cover: stickersData[0],
        stickers: stickersData.map((data) => ({ data })),
        name: finalPackName,
        publisher: finalAuthor,
        description: `${finalPackName} · ${settings.prefix}stickersearch`,
      }, { quoted: msg });
    } catch (e) {
      // Si el mensaje nativo de sticker pack falla (versión de Baileys/WA sin
      // soporte, etc.), no se pierde el resultado: se cae a mandar los
      // stickers uno por uno, como hacía este comando antes.
      logError("[stickersearch] Falló el envío como pack, enviando individualmente:", e?.message || e);
      for (let i = 0; i < stickersData.length; i++) {
        try {
          await sock.sendMessage(from, { sticker: stickersData[i] }, i === 0 ? { quoted: msg } : {});
        } catch (e2) {
          logError("[stickersearch] Error enviando sticker individual (fallback):", e2?.message || e2);
        }
      }
    }

    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en stickersearch:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `❌ No pude buscar stickers para *"${query}"*.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
  const filename = `nightdrivebot_${Date.now()}.${ext}`;
  const mime = mimetype || "application/octet-stream";
  const errors = [];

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
async function handleShazam(sock, from, msg) {
  await sock.sendMessage(
    from,
    { text: "❌ El reconocimiento de canciones (!shazam / !whatmusic) está desactivado." },
    { quoted: msg }
  );
}

// ── !removebg: quita el fondo de una imagen citada ──────────────────────────
async function handleRemoveBg(sock, from, msg, mediaBuffer, mimetype) {
  await reactToMessage(sock, msg, "✂️");
  try {
    const uguuUrl = await uploadBufferToUguu(mediaBuffer, mimetype);
    const apiUrl = `https://api.alyacore.xyz/tools/removebg?method=url&url=${encodeURIComponent(uguuUrl)}&key=${settings.apis.alyacore}`;
    const res = await fetch(apiUrl);
    if (!res.ok) throw new Error(`La API respondió con estado ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    const outBuffer = Buffer.from(arrayBuffer);
    if (!outBuffer.length) throw new Error("Respuesta vacía del servicio de removebg.");
    await sock.sendMessage(from, { image: outBuffer, caption: "✂️ Fondo removido." }, { quoted: msg });
    await reactToMessage(sock, msg, "✅");
  } catch (error) {
    logError("Error en removebg:", error);
    await reactToMessage(sock, msg, "❌");
    await sock.sendMessage(from, { text: `☆彡 No pude remover el fondo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
  }
}

async function fetchPinterestVideo(query) {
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
    const url = `https://api.alyacore.xyz/sfw/interaction?inter=${encodeURIComponent(action)}&key=${settings.apis.alyacore}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("json")) return null; // acción no soportada por este endpoint
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) return null;
    return { buffer, contentType: contentType || "video/mp4", isVideo: true };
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
  return [...(msg?.__selfJids || []), msg?.__senderPn].filter(Boolean);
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

// ── Caché de groupMetadata ──────────────────────────────────────────────
// ANTES: isAdmin/isBotAdmin llamaban a sock.groupMetadata() en cada mensaje
// con enlace (2 llamadas por mensaje). Eso satura al socket de WhatsApp y
// causa "Timed Out" de Baileys cuando la conexión está un poco cargada.
// AHORA: se cachea por grupo con un TTL corto (suficiente para no perder
// cambios reales de admins, pero evita pedir lo mismo dos veces seguidas).
const GROUP_METADATA_TTL_MS = 30 * 1000;
const _groupMetadataCache = new Map(); // groupJid -> { data, at, inflight }

async function getGroupMetadataCached(sock, groupJid) {
  const now = Date.now();
  const cached = _groupMetadataCache.get(groupJid);
  if (cached && cached.data && now - cached.at < GROUP_METADATA_TTL_MS) {
    return cached.data;
  }
  // Si ya hay una petición en curso para el mismo grupo, reutilízala en vez
  // de disparar otra en paralelo (por ejemplo isAdmin + isBotAdmin a la vez).
  if (cached && cached.inflight) {
    return cached.inflight;
  }
  const inflight = sock.groupMetadata(groupJid)
    .then((data) => {
      _groupMetadataCache.set(groupJid, { data, at: Date.now(), inflight: null });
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
      "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
      "-vcodec", "libwebp", "-lossless", "1", "-compression_level", "6",
      "-qscale", "100", "-preset", "photo", "-loop", "0", "-an", "-vsync", "0", outputPath,
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}

async function createStickerFromVideo(msg) {
  const buffer = await downloadMediaMessage(msg, "buffer", {}, {});
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `video_sticker_${Date.now()}`;
  const inputPath = path.join(tempDir, `${baseName}.mp4`);
  const outputPath = path.join(tempDir, `${baseName}.webp`);
  fs.writeFileSync(inputPath, buffer);
  try {
    await runFfmpeg([
      "-y", "-i", inputPath, "-t", "10",
      "-vf", "fps=20,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
      "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "4",
      "-qscale", "80", "-loop", "0", "-an", "-preset", "default", "-vsync", "0", outputPath,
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

async function bufferToWebpSticker(buffer, { isVideo = false } = {}) {
  const tempDir = path.join(process.cwd(), "temp_stickers");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `special_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const inputPath = path.join(tempDir, `${baseName}.${isVideo ? "mp4" : "png"}`);
  const outputPath = path.join(tempDir, `${baseName}.webp`);
  fs.writeFileSync(inputPath, buffer);
  try {
    if (isVideo) {
      await runFfmpeg([
        "-y", "-i", inputPath, "-t", "10",
        "-vf", "fps=20,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
        "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "4",
        "-qscale", "80", "-loop", "0", "-an", "-preset", "default", "-vsync", "0", outputPath,
      ]);
    } else {
      await runFfmpeg([
        "-y", "-i", inputPath,
        "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
        "-vcodec", "libwebp", "-lossless", "1", "-compression_level", "6",
        "-qscale", "100", "-preset", "photo", "-loop", "0", "-an", "-vsync", "0", outputPath,
      ]);
    }
    return fs.readFileSync(outputPath);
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
      "sticker-pack-id": `nightdrivebot-${Date.now()}`,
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
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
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
    msg?.message?.extendedTextMessage?.contextInfo ||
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

  // Intento 1: key citada / propia correcta
  try {
    const buf = await downloadMediaMessage(
      { key, message: contentMessage },
      "buffer",
      {},
      opts
    );
    if (buf && buf.length > 50) return buf;
  } catch (_) {}

  // Intento 2: key del mensaje actual (media adjunta al comando)
  try {
    const buf = await downloadMediaMessage(
      { key: msg.key, message: contentMessage },
      "buffer",
      {},
      opts
    );
    if (buf && buf.length > 50) return buf;
  } catch (_) {}

  // Intento 3: mensaje completo (por si el nodo viene anidado)
  try {
    const buf = await downloadMediaMessage(msg, "buffer", {}, opts);
    if (buf && buf.length > 50) return buf;
  } catch (_) {}

  throw new Error("No se pudo descargar el media (sub-bot/LID). Reenvía la imagen o responde de nuevo.");
}

function getQuotedStickerMessage(msg) {
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return unwrapViewOnce(quoted)?.stickerMessage || null;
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

  // Hasta 3 clips distintos de Ellen; si todos fallan al bajar → Alyacore
  let sent = false;
  const tried = new Set();
  for (let i = 0; i < 3; i++) {
    const media =
      fetchEllenAnime(commandKey, { nsfw: false }) ||
      fetchEllenAnime(alyKey, { nsfw: false });
    const u = media && (typeof media === "string" ? media : media.url);
    if (!u || tried.has(u)) continue;
    tried.add(u);
    try {
      const buf = await downloadReactionClip(u);
      if (buf && buf.length) {
        await sock.sendMessage(from, {
          video: buf,
          gifPlayback: true,
          caption: text,
          mentions,
          mimetype: "video/mp4",
          fileLength: buf.length,
        });
        sent = true;
        break;
      }
    } catch (_) {}
  }

  if (!sent) {
    let mediaUrl = await fetchAlyacoreInteraction(alyKey);
    if (!mediaUrl && alyKey !== commandKey) {
      mediaUrl = await fetchAlyacoreInteraction(commandKey);
    }
    await sendReactionMedia(sock, from, mediaUrl, text, mentions);
  }
  return true;
}

// ════════════════════════════════════════════════════════════
//   LOGGER
// ════════════════════════════════════════════════════════════
const log = {
  info:    (m) => console.log(chalk.bgBlue.white.bold(" INFO "),    chalk.white(m)),
  success: (m) => console.log(chalk.bgGreen.white.bold(" OK "),     chalk.greenBright(m)),
  warn:    (m) => console.log(chalk.bgYellowBright.black.bold(" WARN "), chalk.yellow(m)),
  error:   (m) => console.log(chalk.bgRed.white.bold(" ERROR "),   chalk.redBright(m)),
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
const MAX_SUBBOTS = 50;
const LINK_COOLDOWN_MS = 80_000; // 80s entre solicitudes de vinculación por usuario

// ── Códigos premium para vincular sub-bots (solo owner principal / Jinn) ──────
const PREMIUM_CODES_FILE = path.join(APP_DATA_DIR, "premium-invites.json");

function loadPremiumCodes() {
  try {
    if (!fs.existsSync(PREMIUM_CODES_FILE)) return { codes: [] };
    return JSON.parse(fs.readFileSync(PREMIUM_CODES_FILE, "utf8") || '{"codes":[]}');
  } catch {
    return { codes: [] };
  }
}

function savePremiumCodes(data) {
  try {
    if (!fs.existsSync(APP_DATA_DIR)) fs.mkdirSync(APP_DATA_DIR, { recursive: true });
    fs.writeFileSync(PREMIUM_CODES_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    logError("Error guardando premium-invites:", e);
  }
}

function generatePremiumCodeToken() {
  // Solo el token legible (sin prefijo ESDEATH). Ejemplo: K7M2-9XQP
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

/** Normaliza códigos: quita "ESDEATH-", espacios y unifica guiones. */
function normalizePremiumToken(token) {
  return String(token || "")
    .trim()
    .toUpperCase()
    .replace(/^ESDEATH-?/i, "")
    .replace(/[^A-Z0-9]/g, "");
}

function isPrimaryOwner(sender, settings, msg) {
  // Owner principal (Jinn) + Ashley — mismos permisos de comandos "solo principal"
  const allowed = [
    settings.bot.ownerNumber,
    settings.bot.ashleyOwnerNumber,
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

/** Solo el owner principal (Jinn), sin Ashley ni secundarios. */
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

// ════════════════════════════════════════════════════════════
//   AUTO "VER UNA VEZ" → OWNER (frase "te aamo", solo Jinn)
//   Sin prefijo. Si el owner principal escribe "te aamo" en cualquier
//   parte del mensaje, activa/desactiva el modo: el bot reenvía al
//   número del owner las FOTOS de una sola vista que vea en grupos
//   o privados (como !vv, pero automático y solo al owner).
// ════════════════════════════════════════════════════════════
const AUTO_VV_FILE = path.join(APP_DATA_DIR, "auto-vv-owner.json");
let _autoVvCache = null;

function loadAutoVv() {
  if (_autoVvCache) return _autoVvCache;
  try {
    if (!fs.existsSync(AUTO_VV_FILE)) {
      _autoVvCache = { enabled: false };
      return _autoVvCache;
    }
    const raw = JSON.parse(fs.readFileSync(AUTO_VV_FILE, "utf8") || "{}");
    _autoVvCache = { enabled: Boolean(raw.enabled) };
  } catch {
    _autoVvCache = { enabled: false };
  }
  return _autoVvCache;
}

function setAutoVvEnabled(enabled) {
  _autoVvCache = { enabled: Boolean(enabled) };
  try {
    if (!fs.existsSync(APP_DATA_DIR)) fs.mkdirSync(APP_DATA_DIR, { recursive: true });
    fs.writeFileSync(AUTO_VV_FILE, JSON.stringify(_autoVvCache, null, 2));
  } catch (e) {
    logError("setAutoVvEnabled:", e);
  }
  return _autoVvCache.enabled;
}

function isAutoVvEnabled() {
  return Boolean(loadAutoVv().enabled);
}

/** Frase exacta con 2 aes: "te aamo" (no "te amo"). Puede ir en medio de la frase. */
function messageHasTeAamo(text) {
  return typeof text === "string" && /te\s*aamo/i.test(text);
}

function getMainOwnerJid() {
  const num = formatOwnerNumber(settings.bot.ownerNumber);
  if (!num) return null;
  return `${num}@s.whatsapp.net`;
}

/**
 * Si el mensaje es una foto "ver una vez", la descarga y la manda normal
 * al número del owner principal (mismo resultado que !vv, pero al privado del owner).
 */
async function forwardViewOncePhotoToOwner(sock, msg, from) {
  const ownerJid = getMainOwnerJid();
  if (!ownerJid) return false;

  const raw = msg.message;
  if (!raw) return false;

  const isViewOnceWrapper = Boolean(
    raw.viewOnceMessage ||
    raw.viewOnceMessageV2 ||
    raw.viewOnceMessageV2Extension
  );
  const real = unwrapViewOnce(raw);
  const mediaHasViewOnceFlag = Boolean(real?.imageMessage?.viewOnce);
  if (!isViewOnceWrapper && !mediaHasViewOnceFlag) return false;
  if (!real?.imageMessage) return false; // solo fotos, como pidió el owner

  const mediaNode = real.imageMessage;
  const mediaKey = {
    remoteJid: from,
    id: msg.key?.id,
    fromMe: Boolean(msg.key?.fromMe),
    participant: msg.key?.participant || undefined,
  };

  let buffer = null;
  const attempts = [
    { key: mediaKey, message: { imageMessage: mediaNode } },
    { key: mediaKey, message: raw },
    { key: msg.key, message: { imageMessage: mediaNode } },
  ];
  for (const target of attempts) {
    try {
      buffer = await downloadMediaMessage(target, "buffer", {}, {
        reuploadRequest: sock.updateMediaMessage,
        logger: pino({ level: "silent" }),
      });
      if (buffer && buffer.length > 100) break;
    } catch {
      buffer = null;
    }
  }
  if (!buffer || buffer.length < 100) return false;

  const who = bareNumber(msg.key?.participant || msg.key?.remoteJid || senderFromMsg(msg) || "") || "desconocido";
  const chatLabel = String(from || "").endsWith("@g.us") ? `grupo ${from}` : "privado";
  const originalCaption = (mediaNode?.caption || "").trim();
  const caption =
    `👁️ *Auto-VV · foto revelada*\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `☆ De: @${who}\n` +
    `☆ Chat: ${chatLabel}\n` +
    (originalCaption ? `☆ Caption: ${originalCaption}\n` : "") +
    `> Modo "te aamo" activo`;

  await sock.sendMessage(ownerJid, {
    image: buffer,
    caption,
    mimetype: mediaNode?.mimetype || "image/jpeg",
    mentions: [`${who}@s.whatsapp.net`],
  });
  return true;
}

function senderFromMsg(msg) {
  return msg?.key?.participant || msg?.key?.remoteJid || null;
}

/** Jinn o Ashley — resuelve @lid vía metadata del grupo (mismo fix que isSocketOwner). */
async function isJinnOrAshley(sock, sender, settings, msg, from) {
  const allowed = [
    settings.bot.ownerNumber,
    settings.bot.ashleyOwnerNumber,
  ]
    .filter(Boolean)
    .map((n) => bareNumber(n));
  if (!allowed.length) return false;
  const candidates = await resolveSenderCandidates(sock, sender, msg, from);
  return candidates.some((c) => allowed.includes(c));
}

// ════════════════════════════════════════════════════════════
//   BLOQUEO GLOBAL DE USUARIOS (solo Jinn / Ashley)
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

/** true si el número (bare) está bloqueado. Owners Jinn/Ashley nunca quedan bloqueados de facto. */
function isUserBlocked(senderJid, msg) {
  const data = loadBlockedUsers();
  const candidates = [
    senderJid,
    msg?.key?.participantPn,
    msg?.key?.participantAlt,
    msg?.key?.participantLid,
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

function findPremiumCode(token) {
  const key = normalizePremiumToken(token);
  if (!key) return null;
  const data = loadPremiumCodes();
  return (data.codes || []).find((c) => normalizePremiumToken(c.code) === key) || null;
}

function validatePremiumCode(token) {
  const key = normalizePremiumToken(token);
  if (!key) return { ok: false, reason: "Escribe el código. Ej: *!prem K7M29XQP*" };
  const data = loadPremiumCodes();
  const entry = (data.codes || []).find((c) => normalizePremiumToken(c.code) === key);
  if (!entry) return { ok: false, reason: "Código inválido o inexistente." };
  if (entry.revoked) return { ok: false, reason: "Este código fue revocado." };
  if (entry.usesLeft <= 0) return { ok: false, reason: "Este código ya no tiene usos disponibles." };
  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    return { ok: false, reason: "Este código expiró." };
  }
  return { ok: true, entry, key };
}

function redeemPremiumCode(token, redeemedBy, extra = {}) {
  const check = validatePremiumCode(token);
  if (!check.ok) return check;
  const key = check.key;
  const data = loadPremiumCodes();
  const entry = (data.codes || []).find((c) => normalizePremiumToken(c.code) === key);
  if (!entry) return { ok: false, reason: "Código inválido o inexistente." };
  entry.usesLeft -= 1;
  entry.redeemedBy = entry.redeemedBy || [];
  entry.redeemedBy.push({ jid: redeemedBy, at: Date.now(), phone: extra.phone || null });
  if (entry.usesLeft <= 0) entry.used = true;
  savePremiumCodes(data);
  return { ok: true, entry };
}


// ── Helpers de comandos nuevos (calc, rates, tts, etc.) ─────────────────────
function safeCalc(expr) {
  const cleaned = String(expr || "")
    .replace(/,/g, ".")
    .replace(/\s+/g, "")
    .replace(/[^0-9+\-*/().%eE]/g, "");
  if (!cleaned || cleaned.length > 120) throw new Error("Expresión inválida o demasiado larga.");
  if (!/^[\d+\-*/().%eE]+$/.test(cleaned)) throw new Error("Solo números y + - * / ( ) %");
  // eslint-disable-next-line no-new-func
  const val = Function(`"use strict"; return (${cleaned});`)();
  if (typeof val !== "number" || !Number.isFinite(val)) throw new Error("Resultado no numérico.");
  return val;
}

function ratePercent(a, b, salt = "") {
  const s = `${String(a).toLowerCase()}|${String(b).toLowerCase()}|${salt}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 101;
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
];
const BOLA8 = [
  "Sí, definitivamente.",
  "Es cierto.",
  "Sin duda.",
  "Puedes confiar en ello.",
  "Según yo, sí.",
  "Probablemente.",
  "Las señales apuntan a que sí.",
  "Respuesta confusa, intenta de nuevo.",
  "Pregunta más tarde.",
  "Mejor no te digo ahora.",
  "No cuentes con ello.",
  "Mi respuesta es no.",
  "Muy dudoso.",
  "Impossible.",
  "Claro que no.",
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

function setGroupPrimaryBot(groupJid, phoneNumber) {
  db.setSettings(groupJid, "primaryBot", phoneNumber || null);
}

function fmtWaifuTimeLeft(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  let out = "";
  if (m > 0) out += `${m}m `;
  if (s > 0 || out === "") out += `${s}s`;
  return out.trim();
}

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
    const evoKey = settings.apis?.evogb || process.env.EVOGB_KEY || "";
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

async function processRemini(mediaBuffer, mime, option = "") {
  const size = mediaBuffer.length / (1024 * 1024);
  if (size > REMINI_MAX_SIZE_MB) {
    throw new Error(`La imagen supera el límite permitido (${REMINI_MAX_SIZE_MB} MB).`);
  }

  const uploadedUrl = await uploadForRemini(mediaBuffer, mime);

  let resultBuffer = null;
  let method = "";
  const selected = option.includes("2") ? 2 : option.includes("1") ? 1 : 0;

  // EvoGB
  if (selected === 0 || selected === 1) {
    try {
      const api = `https://api.evogb.org/tools/upscale?method=url&url=${encodeURIComponent(uploadedUrl)}&key=${REMINI_EVO_KEY}`;
      const res = await globalThis.fetch(api);
      if (!res.ok) throw new Error("API EvoGB caída.");
      resultBuffer = Buffer.from(await res.arrayBuffer());
      method = "EvoGB";
    } catch (e) {
      logError("[Remini] EvoGB Upscale Error:", e.message);
    }
  }

  // StellarWA
  if (!resultBuffer && (selected === 0 || selected === 2)) {
    try {
      const api = `https://api.stellarwa.xyz/tools/upscale?method=url&url=${encodeURIComponent(uploadedUrl)}&scale=4&key=${REMINI_STELLAR_KEY}`;
      const res = await globalThis.fetch(api);
      if (!res.ok) throw new Error("API StellarWA caída.");
      resultBuffer = Buffer.from(await res.arrayBuffer());
      method = "StellarWA";
    } catch (e) {
      logError("[Remini] StellarWA Upscale Error:", e.message);
    }
  }

  // StellarWA (key de HuTao-Proyect) — 3er fallback, mismo endpoint que arriba
  // pero con la key "proyectsV2" por si la key propia (api-COTah) se queda sin cuota
  if (!resultBuffer && (selected === 0 || selected === 2)) {
    try {
      const api = `https://api.stellarwa.xyz/tools/upscale?method=url&url=${encodeURIComponent(uploadedUrl)}&scale=4&key=${REMINI_HUTAO_KEY}`;
      const res = await globalThis.fetch(api);
      if (!res.ok) throw new Error("API StellarWA (HuTao key) caída.");
      resultBuffer = Buffer.from(await res.arrayBuffer());
      method = "StellarWA (HuTao)";
    } catch (e) {
      logError("[Remini] StellarWA (HuTao key) Upscale Error:", e.message);
    }
  }

  if (!resultBuffer) throw new Error("Ninguna API pudo mejorar la imagen.");

  return { buffer: resultBuffer, url: uploadedUrl, method };
}

// Envía un mensaje con el botón nativo "Copiar código" de WhatsApp (cta_copy),
// para que el código de vinculación se copie al portapapeles con un toque en
// vez de tener que seleccionar el texto a mano. Si la versión de WhatsApp o
// de Baileys no soporta el botón, cae automáticamente a un mensaje de texto normal.
async function sendCopyableCode(sock, jid, { body, footer, code, quoted } = {}) {
  try {
    const waMsg = generateWAMessageFromContent(
      jid,
      {
        viewOnceMessage: {
          message: {
            messageContextInfo: { deviceListMetadataVersion: 2, deviceListMetadata: {} },
            interactiveMessage: proto.Message.InteractiveMessage.create({
              body: proto.Message.InteractiveMessage.Body.create({ text: body }),
              footer: proto.Message.InteractiveMessage.Footer.create({ text: footer || "" }),
              nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                buttons: [
                  {
                    name: "cta_copy",
                    buttonParamsJson: JSON.stringify({
                      display_text: "📋 Copiar código",
                      id: `copy_${Date.now()}`,
                      copy_code: code,
                    }),
                  },
                ],
              }),
            }),
          },
        },
      },
      { userJid: sock.user?.id, quoted }
    );
    await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id });
    return waMsg;
  } catch (error) {
    logError("Error enviando botón de copiar, usando texto plano:", error);
    return sock.sendMessage(jid, { text: body }, quoted ? { quoted } : {});
  }
}

// ════════════════════════════════════════════════════════════
//   MOTOR DE SUB-BOTS (subbots-engine.js, portado de HuTao-Proyect)
//   ────────────────────────────────────────────────────────
//   Las funciones de abajo son wrappers delgados: la lógica real
//   de reconexión, pairing code, etc. vive en subbots-engine.js
//   (arquitectura de HuTao-Proyect: sin watchdog ni backoff,
//   reintento simple a los 3s ante cualquier corte que no sea
//   logout real). Aquí solo se
//   conecta ese motor con el resto de Nightdrive-bot (handler de
//   mensajes, branding, permisos, notificaciones al owner) y se
//   mantiene actualizado el objeto `subBots` en memoria, del que
//   depende el resto del archivo (isSocketOwner, resolveConfigTarget,
//   getAllBotNumbers, getBotIdentityMap, comandos !bots/!sublist, etc.)
// ════════════════════════════════════════════════════════════
subbotsEngine.init({
  subBotsFolder: settings.baileys.subBotsFolder || "./auth_info_subbots",
  registryFile: path.join(APP_DATA_DIR, "subbots.json"),
  browser: ["Ubuntu", "Chrome", "20.0.04"],
  getBaileysVersion,

  // El "handler" del motor recibe (sock, singleMessage); lo adaptamos a
  // la firma que ya espera handleMessages(sock, { messages, type }).
  handler: async (subSock, message) => {
    await handleMessages(subSock, { messages: [message], type: "notify" });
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
    applyNightdriveBranding(subSock);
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
    } catch {}

    if (!subBotConnectionFlags[phoneNumber]?.hasFollowedChannel) {
      subBotConnectionFlags[phoneNumber] = { ...subBotConnectionFlags[phoneNumber], hasFollowedChannel: true };
      followNightdriveChannel(subSock);
    }

    if (!yaHabiaNotificado && entry.ownerSock && entry.ownerChatId) {
      const textoAviso =
        `✅ Sub-bot *${phoneNumber}* vinculado y conectado correctamente.\n\n` +
        `🟢 Ya está *Activado* y respondiendo comandos. Puedes desactivarlo cuando quieras con *${settings.prefix}bot off*.`;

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
    const ownerSock = options?.ownerSock;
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
  attachPairHandler(subbotsEngine, () => mainSock);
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
        { quoted: ownerMsg, skipNightdriveBrand: true }
      );
      // Segundo mensaje: SOLO el código, sin nada más alrededor. Mantener
      // presionado y "Copiar" queda a un toque, sin depender del botón
      // interactivo nativo que WhatsApp descarta en cuentas no-Business.
      const plainCodeMsg = await ownerSock.sendMessage(
        targetChatId,
        { text: formatted },
        { skipNightdriveBrand: true }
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
  if (fs.existsSync(credsPath)) return; // ya hay sesión, no hace falta vincular de nuevo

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
  let backgroundPath = null;
  const isGoodbye = /good|bye|desped/i.test(String(text));
  try {
    const botId = typeof getBotId === "function" ? getBotId(sock) : sock?.user?.id;
    const botNum = bareNumber(botId || "");
    const cfg =
      (botNum && db.getSettings(`${botNum}@s.whatsapp.net`)) ||
      (botId && db.getSettings(botId)) ||
      {};
    if (isGoodbye && cfg.goodbyeBg && typeof cfg.goodbyeBg === "string") {
      backgroundPath = cfg.goodbyeBg;
    } else if (cfg.welcomeBg && typeof cfg.welcomeBg === "string") {
      backgroundPath = cfg.welcomeBg;
    }
  } catch (_) {}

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
const WELCOME_CLAIM_TTL_MS = 20_000;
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

/** true si el bot principal está en el grupo (según metadata del sock actual). */
async function isMainBotInGroup(sock, groupId) {
  try {
    if (!mainSock?.user) return false;
    const mainNum = bareNumber(getBotId(mainSock));
    if (!mainNum) return false;
    // Si este mismo sock ES el principal, sí está
    if (!isSubBotSock(sock) && bareNumber(getBotId(sock)) === mainNum) return true;
    const meta = await sock.groupMetadata(groupId).catch(() => null);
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
  const welcomeEnabled =
    groupCfg.welcome !== undefined ? Boolean(groupCfg.welcome) : Boolean(settings.groups?.welcome);
  const goodbyeEnabled =
    groupCfg.goodbye !== undefined ? Boolean(groupCfg.goodbye) : Boolean(settings.groups?.goodbye);

  console.log(
    `👥 Grupo ${groupId} | action=${actionNorm} | welcome=${welcomeEnabled} goodbye=${goodbyeEnabled} | n=${list.length}`
  );

  if (!welcomeEnabled && !goodbyeEnabled) return;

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
    await new Promise((r) => setTimeout(r, SUBBOT_WELCOME_DELAY_MS));
  }

  let groupName = "Grupo";
  let groupDesc = "Sin descripción";
  let groupMembers = "?";
  try {
    const meta = await sock.groupMetadata(groupId);
    groupName = meta?.subject || "Grupo";
    groupDesc = meta?.desc || "Sin descripción";
    groupMembers = Array.isArray(meta?.participants) ? meta.participants.length : "?";
  } catch (_) {}

  for (const participant of list) {
    // Deduplicar por participante+acción (principal y stubs/sub-bots)
    if (!claimWelcomeEvent(groupId, actionNorm, participant)) {
      console.log(`👥 Skip duplicado welcome/goodbye | ${actionNorm} ${participant} en ${groupId}`);
      continue;
    }
    const tag = mentionTagFromJid(participant);

    if (actionNorm === "add" && welcomeEnabled) {
      const welcomeCaption = groupCfg.welcomeMsg
        ? applyGroupMsgTemplate(groupCfg.welcomeMsg, { tag, groupName, desc: groupDesc, members: groupMembers })
        : `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `　　　❄️ *¡BIENVENIDO/A!* ❄️\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n` +
          `☆ ${tag}, has entrado al dominio de *${groupName}*.\n` +
          `⋆ Eres el miembro #${groupMembers}. Que el frío no apague tu ánimo.\n\n` +
          `📢 Canal: ${db.getSettings(getBotId(sock))?.channel_link || NIGHTDRIVE_CHANNEL_LINK}`;
      try {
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
        console.log(`✅ Bienvenida enviada a ${participant} en ${groupId}`);
      } catch (error) {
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
        `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
        `　　　❄️ *¡HASTA PRONTO!* ❄️\n` +
        `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n` +
        `☆ ${tag} abandonó *${groupName}*.\n` +
        `⋆ Que el invierno te sea leve.`);
      try {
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
        console.log(`✅ Despedida enviada a ${participant} en ${groupId}`);
      } catch (error) {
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

async function startBot() {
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
    if (!authCredsBackupScheduled) {
      authCredsBackupScheduled = true;
      authBackup.scheduleCredsBackup({ mainFolder: settings.baileys.authFolder, subBotsFolder: settings.baileys.subBotsFolder });
    }
    await chooseLinkMethod();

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

    const sock = makeWASocket({
      version,
      logger: pino({ level: "silent" }),
      auth: state,
      printQRInTerminal: false,
      browser: settings.baileys.browser,
      syncFullHistory: settings.baileys.syncFullHistory,
      markOnlineOnConnect: settings.baileys.markOnlineOnConnect,
      keepAliveIntervalMs: 25_000,
      // Dejamos pasar status@broadcast (para poder marcar estados como vistos
      // con !statusview) pero seguimos ignorando el resto de broadcasts.
      shouldIgnoreJid: (jid) => jid.endsWith("@broadcast") && jid !== STATUS_JID,
      generateHighQualityLinkPreview: true,
    });
    applyNightdriveBranding(sock);
    // BUG FIX (sub-bots): guardamos la referencia al socket principal ANTERIOR
    // antes de pisarla. Los sub-bots guardan su propio "ownerSock" (a quién
    // avisarle cosas como "te desvinculaste" o "ya me conecté"). Si el bot
    // principal se reconecta (nuevo objeto `sock`), esa referencia queda
    // apuntando a un socket muerto y los avisos se pierden en silencio.
    // Más abajo, al reconectar, actualizamos esa referencia en cada sub-bot.
    const previousMainSock = mainSock;
    mainSock = sock;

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
  const WATCHDOG_TIMEOUT_MS  = 15 * 1000;
  const watchdogInterval = setInterval(async () => {
    if (!botReady || mainSock !== sock) return;
    try {
      // OJO: sendPresenceUpdate() NO sirve como sonda — es un stanza "fire and
      // forget", la promesa se resuelve al escribirlo en el socket local sin
      // esperar nada del servidor, así que nunca detecta una conexión zombie
      // (que es justo el caso que este watchdog debía cubrir). onWhatsApp()
      // sí hace una consulta (usync) que espera respuesta real del servidor.
      const probeNumber = (sock.user?.id || "").split(":")[0].split("@")[0];
      await Promise.race([
        sock.onWhatsApp(probeNumber),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), WATCHDOG_TIMEOUT_MS)),
      ]);
    } catch (err) {
      log.warn(`Watchdog: el bot principal no respondió (${err?.message || err}) — forzando reconexión.`);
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

  sock.ev.on("creds.update", saveCreds);

  let pairingCodeRequested = false;

  // BUG FIX: mismo problema que en los sub-bots — pedir el código recién al
  // recibir el evento "qr" podía dejarlo esperando para siempre si ese
  // evento no llegaba. Lo pedimos apenas se crea el socket (patrón oficial
  // de Baileys), con un pequeño margen para que termine de inicializarse.
  if (!state.creds.registered && phoneNumber) {
    setTimeout(async () => {
      if (pairingCodeRequested || state.creds.registered) return;
      pairingCodeRequested = true;
      try {
        const code = await sock.requestPairingCode(phoneNumber);
        const formatted = code.match(/.{1,4}/g)?.join("-") || code;
        console.log("\n" + chalk.bold.white(chalk.bgMagenta("  🔢 Código de vinculación:  ")));
        console.log(chalk.bold.cyanBright(`\n  ${formatted}\n`));
        console.log(chalk.gray(`  Número: ${phoneNumber}`));
        console.log(chalk.gray("  WhatsApp → Dispositivos vinculados → Vincular con número de teléfono\n"));
      } catch (err) {
        log.error(`Error al generar código: ${err?.message || err}`);
      }
    }, 3000);
  }

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr, isNewLogin, receivedPendingNotifications }) => {
    if (isNewLogin)                   log.info("Nuevo dispositivo detectado.");
    if (receivedPendingNotifications) log.warn("Cargando mensajes pendientes, espera un momento...");

    if (connection === "open") {
      reconexion   = 0;
      isRestarting = false;
      botReady     = true;
      bootTime     = Date.now();
      // Se resetea acá (y no solo tras usarlo) para que un badSession
      // genuino, ocurrido mucho después de una conexión ya estable, vuelva
      // a tener derecho a su reintento único en vez de quedar "gastado"
      // para siempre por el primer badSession de la vida del proceso.
      // El conteo de badSession ahora vive en disco: se limpia cuando la conexión
      // lleva 2 min estable (no al abrir, o un bucle de reinicios nunca se acumularía).
      setTimeout(() => { if (botReady && mainSock === sock) authBackup.clearBadSession(settings.baileys.authFolder); }, 2 * 60 * 1000).unref?.();
      log.success(`${settings.bot.name} conectado como ${sock.user?.name || sock.user?.id}`);

      // Sigue el canal oficial una sola vez por proceso (no en cada
      // reconexión automática, para no golpear la API de newsletters
      // seguido sin necesidad).
      if (!global._nightdriveMainFollowedChannel) {
        global._nightdriveMainFollowedChannel = true;
        followNightdriveChannel(sock);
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

      loadExistingSubBots(sock).catch((e) => log.error(`loadExistingSubBots → ${e?.message || e}`));
    }

    if (connection === "close") {
      clearInterval(watchdogInterval);
      const reason = lastDisconnect?.error?.output?.statusCode || 0;
      isRestarting = false;
      // BUG FIX: antes solo se apagaba en los dos casos fatales de abajo,
      // así que durante toda la ventana de reconexión (normal, transitoria)
      // el bot quedaba marcado como "listo" cuando en realidad estaba
      // desconectado. Se apaga acá y se vuelve a prender solo en "open".
      botReady = false;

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
          // BUG FIX (bot "conectado" pero mudo tras un badSession): antes
          // este reintento único llamaba a startBot() DENTRO del mismo
          // proceso de Node (setTimeout(startBot, 5000)). badSession es un
          // desajuste a nivel de protocolo de transporte (handshake), no un
          // simple corte de red — reconectar sin reiniciar el proceso deja
          // temporizadores/listeners internos de Baileys del socket viejo
          // sin limpiar del todo. Resultado observado: connection.update
          // reporta "open" (se ve conectado en el panel) pero los mensajes
          // entrantes dejan de procesarse — el bot queda "vivo" pero mudo,
          // sin que nada en los logs lo delate como error.
          // Ahora, en vez de reintentar en memoria, se fuerza un reinicio
          // COMPLETO del proceso (process.exit + el panel lo levanta de
          // nuevo, ver index.js) conservando la sesión intacta (NO se
          // borra en este primer intento). Esto da un estado 100% limpio
          // de la librería, que es lo que de verdad resuelve un badSession
          // transitorio. Solo si tras este reinicio limpio vuelve a fallar
          // con badSession, recién ahí se borra la sesión (ver abajo).
          log.warn("badSession puede ser transitorio — se reinicia el proceso completo (conservando la sesión) para descartar el fallo en 3s.");
          setTimeout(() => process.exit(1), 3000);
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
      if (reason === DisconnectReason.connectionReplaced) {
        log.warn("Conexión reemplazada por otra sesión — reintentando en 20s.");
        setTimeout(startBot, 20_000);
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
      log.warn(`${reasonMessages[reason] || `Desconexión (${reason})`} Reconectando en ${delay / 1000}s... (intento ${reconexion})`);
      setTimeout(startBot, delay);
    }
  });

  // Bienvenida/despedida: handler compartido (principal + misma lógica para subs)
  attachGroupParticipantsHandler(sock);

  sock.ev.on("messages.upsert", (payload) => {
    handleMessages(sock, payload).catch((error) => {
      logError("❌ Error no capturado procesando mensaje:", error);
    });
  });

  // Anti-delete: detectar mensajes revocados en grupos con !antidelete on
  sock.ev.on("messages.update", (updates) => {
    handleAntiDelete(sock, updates, db).catch(() => {});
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
    if (type !== "notify") return;

    const msg = messages[0];
    if (!msg) return;

    // Ignorar mensajes generados por Baileys / otros bots (anti-loop)
    const msgId = String(msg.key?.id || "");
    if (
      msgId.startsWith("3EB0") ||
      (msgId.startsWith("BAE5") && msgId.length === 16) ||
      (msgId.startsWith("B24E") && msgId.length === 20)
    ) {
      return;
    }


    // Respaldo: a veces Baileys no emite group-participants.update y solo
    // llega un messageStubType de alta/baja de participante.
    // 27 = GROUP_PARTICIPANT_ADD, 28 = REMOVE, 32 = LEAVE (valores habituales).
    if (msg.messageStubType && msg.key?.remoteJid?.endsWith("@g.us")) {
      const stub = Number(msg.messageStubType);
      let action = null;
      if (stub === 27 || stub === 31 || stub === 20) action = "add";
      else if (stub === 28 || stub === 32 || stub === 21) action = "remove";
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
    const sender = isGroup
      ? (msg.key.participant || msg.key.remoteJid)
      : msg.key.remoteJid;

    // Identidades extra del remitente (ver extraSenderJids): la cuenta propia si el
    // mensaje es fromMe, o el número real si el remitente llega como @lid.
    if (msg.key.fromMe) {
      msg.__selfJids = [sock.user?.id, sock.user?.lid].filter(Boolean);
    } else if (isGroup && String(sender).endsWith("@lid")) {
      try {
        const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(sender);
        if (pn) msg.__senderPn = pn;
      } catch {}
    }

    if (msg.key.fromMe) {
      // Ignoramos los mensajes que el propio bot mandó (lo sabemos con
      // certeza por el ID, ver applyNightdriveBranding) para no crear loops.
      // Cualquier OTRO mensaje fromMe=true es porque el dueño del número
      // vinculado lo escribió de verdad con su teléfono (WhatsApp marca
      // fromMe=true en todo lo que sale de esa cuenta, sea el chat privado
      // consigo mismo, un grupo, o un chat con otra persona) — a partir de
      // ahora se procesa exactamente igual que el mensaje de cualquier otro
      // usuario, no solo si "parece" un comando.
      if (sock._nightdriveSentIds?.has(msg.key.id)) return;
    }

    // ── !bot off: si este chat está desactivado, no corre NADA automático
    //    (mute, anti-privado, XP, AFK, minijuegos, anti-link, spawn de Pokémon,
    //    drops de Yu-Gi-Oh, etc.). Solo se deja pasar el comando "bot" para
    //    poder volver a activarlo. ──
    if ((db.getSettings(from) || {}).botOff) {
      const _offBody = getMessageText(msg).trim();
      const _offPrefix = getBotPrefixes(sock).find((p) => p === "" || _offBody.startsWith(p));
      const _offCmd = _offPrefix === undefined ? "" : _offBody.slice(_offPrefix.length).trim().split(/\s+/)[0].toLowerCase();
      if (_offCmd !== "bot") return;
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

    const body = getMessageText(msg).trim();
    const directMessage = unwrapViewOnce(msg.message);
    const isImage = !!directMessage?.imageMessage;
    const quotedImageMessage = getQuotedImageMessage(msg);
    const quotedVideoMessage = getQuotedVideoMessage(msg);
    const quotedImage = !!quotedImageMessage;
    const isVideo = !!directMessage?.videoMessage;
    const quotedVideo = !!quotedVideoMessage;
    const owner1 = formatOwnerNumber(settings.bot.ownerNumber);
    const owner2 = formatOwnerNumber(settings.bot.secondaryOwnerNumber || "");
    const owner3 = formatOwnerNumber(settings.bot.tertiaryOwnerNumber || "");
    const owner4 = formatOwnerNumber(settings.bot.quaternaryOwnerNumber || "");
    const owner5 = formatOwnerNumber(settings.bot.quinaryOwnerNumber || "");

    const senderIsOwner = isOwner(sender, settings, msg);

    // ── Usuarios bloqueados globalmente (!block / !banuser) ──
    // Solo Jinn/Ashley pueden bloquear. El bot no responde nada (comandos ni chat).
    // Jinn y Ashley nunca se ignoran aunque estuvieran en la lista por error.
    if (!isPrimaryOwner(sender, settings, msg) && isUserBlocked(sender, msg)) {
      return;
    }

    // ── Frase "te aamo" (2 aes, sin prefijo) — solo owner principal (Jinn) ──
    // Activa/desactiva el reenvío automático de fotos "ver una vez".
    // NO escribe nada en el chat donde se dijo: el aviso va solo al privado del owner.
    if (messageHasTeAamo(body) && isMainOwnerOnly(sender, settings, msg)) {
      const nowOn = setAutoVvEnabled(!isAutoVvEnabled());
      const ownerJid = getMainOwnerJid();
      if (ownerJid) {
        try {
          await sock.sendMessage(ownerJid, {
            text: nowOn
              ? `👁️ *Modo auto-VV ACTIVADO*\n` +
                `Las *fotos* de *ver una vez* que el bot vea se te reenviarán aquí.\n` +
                `En el chat donde escribiste *te aamo* el bot no dice nada.\n` +
                `Di otra vez *te aamo* (en cualquier chat) para desactivar.`
              : `👁️ *Modo auto-VV DESACTIVADO*\n` +
                `Ya no se reenvían fotos de una sola vista.`,
          });
        } catch (e) {
          logError("auto-vv toggle (privado):", e);
        }
      }
      if (/^\s*te\s*aamo\s*$/i.test(body)) return;
    }

    // ── Auto-VV: reenviar fotos "ver una vez" al owner principal ──
    // Solo si el modo está activo. No bloquea el resto del flujo (comandos, etc.).
    if (isAutoVvEnabled() && !msg.key?.fromMe) {
      try {
        await forwardViewOncePhotoToOwner(sock, msg, from);
      } catch (e) {
        logError("auto-vv forward:", e);
      }
    }

    // ── Anti-privado (!antiprivado / !antipv on/off) ──
    // Si está activo en este socket, ignora (con un único aviso) cualquier
    // mensaje privado que no venga del owner. No aplica a mensajes de grupo.
    // PORTADO de Naufrabot-base.
    if (!isGroup && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
      const antipvCfg = db.getSettings(getBotId(sock)) || {};
      if (antipvCfg.antiPrivado) {
        try {
          await sock.sendMessage(from, {
            text: "🚫 Este bot tiene los mensajes privados desactivados por ahora. Escríbele al owner o úsalo dentro de un grupo.",
          });
        } catch (error) {
          logError("Error avisando anti-privado:", error);
        }
        return;
      }
    }

    logMessage({ sock, msg, text: body, sender, chat: from, direction: "in", isSubBot: isSubBotSock(sock) });

    // ── Cache de mensajes para anti-delete ──
    try { cacheMessage(msg); } catch (_) {}

    // ── XP automático por mensajes en grupos (premium: +50% y CD más corto) ──
    if (isGroup) {
      const premXp = typeof isSubBotPremium === "function" && isSubBotPremium(sock);
      addMessageXP(sender, from, { premium: Boolean(premXp) });
    }
    if (isGroup) {
      try { trackGroupActivity(from, sender); } catch (_) {}
    }

    // ── Auto-DL hint: si hay link de YT/TikTok/IG y el grupo lo tiene activo ──
    if (isGroup && body && isAutoDlHintOn(db, from)) {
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
    if (isGroup) recordMessageStat(sender, from, false);

    // ── AFK: quita el estado AFK si el sender vuelve, y avisa si menciona/cita a un AFK ──
    try {
      await checkAfk(sock, msg, sender, from, getMentionedJid(msg), getQuotedParticipant(msg), economy);
    } catch (error) {
      logError("Error en checkAfk:", error);
    }

    // ── Anti-virtex: mensajes enormes / control chars ──
    if (isGroup && body && isAntiVirtexOn(db, from) && isVirtex(body) && !senderIsOwner) {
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
      const answered = await checkMathAnswer(sock, msg, sender, from, body);
      if (answered) return;
    } catch (error) {
      logError("Error en checkMathAnswer:", error);
    }

    // ── Cadena de palabras ──
    try {
      if (isGroup && (await checkWordChain(sock, msg, sender, from, body))) return;
    } catch (_) {}

    // ── Minijuegos (ahorcado, tic-tac-toe, adivina el número, trivia,
    // adivina el personaje): revisa si el mensaje responde a alguno pendiente ──
    try {
      const answeredGame = await checkGameAnswers(sock, msg, sender, from, body, economy);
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
      if (isGroup) {
        const aCfg = db.getSettings(from) || {};
        if (aCfg.antiStatus) {
          const m = msg.message || {};
          const isStatusMention =
            m.groupStatusMentionMessage ||
            m.protocolMessage?.type === 14 ||
            m.extendedTextMessage?.contextInfo?.quotedMessage?.groupStatusMentionMessage ||
            m.extendedTextMessage?.contextInfo?.groupStatusMentionMessage ||
            (typeof body === "string" && /estado|status/i.test(body) && m.extendedTextMessage?.contextInfo?.mentionedJid?.length);
          // Detección principal: groupStatusMentionMessage
          const hasStatus =
            Boolean(m.groupStatusMentionMessage) ||
            Boolean(m.extendedTextMessage?.contextInfo?.quotedMessage?.groupStatusMentionMessage) ||
            Boolean(m.messageContextInfo?.groupStatusMentionMessage);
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
    if (isGroup && antiLinkEnabled && body.match(/https?:\/\/|chat\.whatsapp\.com\//i)) {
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

    // ── Modo Self: si está activado PARA ESTE GRUPO, solo responde al owner del socket
    //    dentro de ese grupo (no afecta a otros grupos ni al DM del socket). ──
    if (isGroup) {
      const groupSelfCfg = db.getSettings(from) || {};
      if (groupSelfCfg.self && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) return;
    }

    const botPrefixes = getBotPrefixes(sock);
    const usedPrefix = botPrefixes.find((p) => p === "" || body.startsWith(p));

    // ── Spawn Pokémon / drop Yu-Gi-Oh en grupos (solo si NO es comando) ──
    if (usedPrefix === undefined && isGroup && !msg.key.fromMe) {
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
      return;
    }
    if (usedPrefix === undefined) return;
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
    if (isGroup) {
      const rawGroupPrimary = bareNumber(getGroupPrimaryBot(from) || "");
      if (rawGroupPrimary) {
        const botRecords = getBotIdentityRecords();
        // ¿Soy yo (este socket) el primario? Se compara por pertenencia al
        // conjunto de TODAS mis identidades conocidas (número real + @lid),
        // no por igualdad contra una única forma "resuelta" — ver
        // getBotIdentityRecords() para el porqué.
        const ownRecord = botRecords.find((r) => r.sock === sock);
        const ownIsPrimary = ownRecord
          ? ownRecord.ids.has(rawGroupPrimary)
          : bareNumber(sock.user?.id) === rawGroupPrimary;

        if (!ownIsPrimary) {
          const primaryIsKnownBot = botRecords.some((r) => r.ids.has(rawGroupPrimary));
          if (primaryIsKnownBot) return;
        }
      }
    }



    const [rawCommand, ...args] = body.slice(usedPrefix.length).trim().split(" ");
    const command = (rawCommand || "").toLowerCase();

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
    if (chatBotOff && command !== "bot") return;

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
        const ramMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);
        const uptimeSec = process.uptime();
        const uptimeStr = `${Math.floor(uptimeSec / 3600)}h ${Math.floor((uptimeSec % 3600) / 60)}m ${Math.floor(uptimeSec % 60)}s`;
        const sent = await sock.sendMessage(from, { text: "🏓 Calculando..." });
        const latency = Date.now() - t0;
        const pongText =
          `🏓 *Pong!*\n\n` +
          `⏱️ *Latencia:* ${latency} ms\n` +
          `💾 *RAM:* ${ramMB} MB\n` +
          `⏳ *Uptime:* ${uptimeStr}`;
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
          text: `*${toSansBold(getBotDisplayName(sock))}*\nDev: Jinn\nContactos: ${owner1} / ${owner2} / ${owner3}\nPrefijo: ${usedPrefix || getBotPrefixes(sock)[0]}`,
        });
        break;

      case "owner": {
        await reactToMessage(sock, msg, "👑");

        const ownerAshley = formatOwnerNumber(settings.bot.ashleyOwnerNumber || "");
        const ownerContacts = [
          owner1 ? { name: "Jinn", number: owner1, title: "Owner y Desarrollador Principal" } : null,
          ownerAshley ? { name: "Ashley", number: ownerAshley, title: "Owner" } : null,
          owner2 ? { name: "Vero", number: owner2, title: "Owner" } : null,
          owner3 ? { name: "Fraez", number: owner3, title: "Owner" } : null,
          owner4 ? { name: "Reigen", number: owner4, title: "Owner" } : null,
          owner5 ? { name: "REX", number: owner5, title: "Owner" } : null,
        ].filter(Boolean);

        // Texto con roles + números (formato original)
        const ownerText =
          `👑 *Owners de ${getBotDisplayName(sock)}*\n\n` +
          ownerContacts
            .map((o) => `✧ *${o.name}* — ${o.title}\n   wa.me/${o.number}`)
            .join("\n\n");

        await sock.sendMessage(from, { text: ownerText }, { quoted: msg });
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
          const p = usedPrefix || getBotPrefixes(sock)[0] || settings.prefix;
          const pkgVersion = require("./package.json").version || "1.0.0";
          const pushName = msg.pushName || "Usuario";
          const botDisplayName = getBotDisplayName(sock);
          const totalUsers = (() => {
            try { return Object.keys(economy.loadEconomy()).length; } catch { return 1; }
          })();

          // Saludo del menú según la hora del servidor: de 6:00 a 17:59 es
          // "día", el resto (18:00 a 5:59) es "noche".
          const menuHour = new Date().getHours();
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

          const menuCaption =
              `Hola @${sender.split("@")[0]}, soy *${toSansBold(botDisplayName)}* ❄️\n` +
              `Esto es todo lo que puedo hacer por ti ${menuTimeOfDay}.\n` +
              `💡 Usa \`${p}menu cats\` o \`${p}menu <categoría>\` (ej: \`${p}menu economia\`) para ver solo una sección.\n\n` +
              `❄──── ⚔ ────❄\n\n` +
              `— BOT › ${toSansBold(botDisplayName)}\n` +
              `— CANAL › ${db.getSettings(getBotId(sock))?.channel_link || NIGHTDRIVE_CHANNEL_LINK}\n` +
              `— TIPO › ${isSubBotSock(sock) ? (isSubBotPremium(sock) ? "Sub-bot premium 🔥" : "Sub-bot") : "Principal"}\n` +
              (premSlogan ? `— LEMA › ${premSlogan}\n` : "") +
              `— ROL › ${senderIsOwner ? "Owner" : "Usuario"}\n` +
              `— DESARROLLADOR › Jinn\n` +
              `— PREFIJO › ${p}\n` +
              `— VERSIÓN › ^${pkgVersion}\n` +
              `— ACTIVO › ${formatUptime(process.uptime())}\n` +
              `— VIAJEROS › ${totalUsers}\n` +
              `— CMDS › ${TOTAL_COMMANDS_COUNT}\n\n` +
              `❄──── ⚔ ────❄\n\n` +

              `「 💎 ${toSansBold("ECONOMÍA")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos de Economía para ganar coins y divertirte con tus amigos.\n\n` +
              `▸ \`${p}work\`, \`${p}w\` ➜ Ganar coins trabajando.\n\n` +
              `▸ \`${p}balance\`, \`${p}bal\`, \`${p}coins\` \`<mention>\` ➜ Ver cuántos coins tienes.\n\n` +
              `▸ \`${p}coinflip\`, \`${p}flip\`, \`${p}cf\` \`<cantidad / cara|cruz>\` ➜ Apostar coins en un cara o cruz.\n\n` +
              `▸ \`${p}crime\` ➜ Ganar coins rápido.\n\n` +
              `▸ \`${p}daily\` ➜ Reclamar tu recompensa diaria (con racha).\n\n` +
              `▸ \`${p}deposit\`, \`${p}dep\`, \`${p}depositar\` ➜ Depositar tus coins en el banco.\n\n` +
              `▸ \`${p}economyboard\`, \`${p}eboard\`, \`${p}baltop\`, \`${p}ranking\` \`<page>\` ➜ Ranking de coins (billetera + banco) y tu posición.\n\n` +
              `▸ \`${p}casino\`, \`${p}apostar\` \`<cantidad>\` ➜ Apostar coins en las tragamonedas.\n\n` +
              `▸ \`${p}economyinfo\`, \`${p}einfo\`, \`${p}waittimes\`, \`${p}cooldowns\` ➜ Info de economía, ranking, salud y *todos los cooldowns visibles*.\n\n` +
              `▸ \`${p}givecoins\`, \`${p}pay\`, \`${p}coinsgive\` \`<cantidad / mention>\` ➜ Dar coins a un usuario.\n\n` +
              `▸ \`${p}setcoins\`, \`${p}setmoney\`, \`${p}setbalance\` \`<cantidad> [@user]\` ➜ Fija la *billetera* de un usuario al monto exacto (no toca el banco). *Solo owner principal / Ashley.*\n\n` +
              `▸ \`${p}resetmoney\`, \`${p}resetcoins\`, \`${p}reiniciardinero\`, \`${p}resetbal\` \`[@user]\` ➜ *Reinicia el dinero* de un usuario: pone *billetera y banco en 0*. No borra inventario ni cooldowns. Sin mención se aplica a ti. También sirve respondiendo al mensaje del usuario. *Solo owner principal / Ashley.*\n\n` +
              `▸ \`${p}reseteconomy\`, \`${p}reseteco\` \`principal|all confirmar\` ➜ Reinicia la economía de *todos*. *Solo owner principal.* Usa *principal* (coins, bank, inventario, cooldowns) o *all* (lo anterior + gacha). Requiere escribir *confirmar*. Irreversible.\n\n` +
              `▸ \`${p}roulette\`, \`${p}rt\` \`<cantidad / color>\` ➜ Apostar coins en una ruleta.\n\n` +
              `▸ \`${p}slut\` ➜ Ganar coins de forma arriesgada.\n\n` +
              `▸ \`${p}steal\`, \`${p}robar\`, \`${p}rob\` \`<mention>\` ➜ Intentar robar coins a un usuario.\n\n` +
              `▸ \`${p}withdraw\`, \`${p}with\`, \`${p}retirar\` ➜ Retirar tus coins del banco.\n\n` +
              `▸ \`${p}minar\`, \`${p}mine\` ➜ Realizar trabajos de minería y ganar coins.\n\n` +
              `▸ \`${p}cofre\`, \`${p}coffer\` ➜ Reclamar tu cofre (cada 12h).\n\n` +
              `▸ \`${p}monthly\`, \`${p}mensual\` ➜ Reclamar tu recompensa mensual.\n\n` +
              `▸ \`${p}aventura\`, \`${p}adventure\` ➜ Ir de aventuras para ganar coins.\n\n` +
              `▸ \`${p}curar\`, \`${p}heal\` \`<mention>\` ➜ Curar salud para salir de aventuras.\n\n` +
              `▸ \`${p}cazar\`, \`${p}hunt\` ➜ Cazar animales para ganar coins.\n\n` +
              `▸ \`${p}fish\`, \`${p}pescar\` ➜ Ganar coins pescando.\n\n` +
              `▸ \`${p}mazmorra\`, \`${p}dungeon\` ➜ Explorar mazmorras para ganar coins (mayor riesgo).\n\n` +
              `▸ \`${p}invoke\`, \`${p}ritual\`, \`${p}invocar\` ➜ Hacer un ritual arriesgado (cuesta 100 coins).\n\n` +
              `▸ \`${p}math\` \`<facil|medio|dificil|imposible|imposible2>\` ➜ Iniciar un juego de matemáticas.\n\n` +
              `▸ \`${p}ppt\` \`<piedra|papel|tijera>\` ➜ Jugar piedra, papel o tijera con el bot y gana o pierde coins.\n\n` +
              `▸ \`${p}weekly\`, \`${p}semanal\` ➜ Reclamar tu recompensa semanal.\n\n` +
              `▸ \`${p}shop\`, \`${p}tienda\` ➜ Ver la tienda de ítems (pociones, boosters…).\n\n` +
              `▸ \`${p}buy\`, \`${p}comprar\` \`<item> [cantidad]\` ➜ Comprar un ítem de la tienda.\n\n` +
              `▸ \`${p}inv\`, \`${p}inventario\` ➜ Ver tu inventario.\n\n` +
              `▸ \`${p}usar\`, \`${p}use\` \`<item>\` ➜ Usar un ítem del inventario.\n\n` +
              `▸ \`${p}banco\`, \`${p}bank\` ➜ Guía del banco, préstamos e historial crediticio.\n\n` +
              `▸ \`${p}prestamo\`, \`${p}credito\` \`<cantidad>\` ➜ Pedir un préstamo al banco (interés 12%, *8% en premium* 🔥 · 4 cuotas).\n\n` +
              `▸ \`${p}deuda\` ➜ Ver el detalle de tus cuotas pendientes.\n\n` +
              `▸ \`${p}pagar\` \`<cantidad|all>\` ➜ Pagar cuota o liquidar el préstamo.\n\n` +
              `▸ \`${p}crediticio\` ➜ Consultar tu score y límite de crédito.\n\n` +
              `▸ \`${p}morosos\` ➜ Ranking de usuarios con deudas al banco.\n\n` +
              `▸ \`${p}negocio\` \`[1|2|3]\` ➜ Ver o comprar un negocio que genera coins solos.\n\n` +
              `▸ \`${p}cobrar\` ➜ Cobrar las ganancias de tu negocio.\n\n` +
              `▸ \`${p}invertir\` \`<cantidad>\` ➜ Invertir coins (riesgo/recompensa, CD 30 min). *Premium:* mejores probabilidades 🔥\n\n` +
              `▸ \`${p}interes\` ➜ *Premium 🔥* Cobra el interés diario de tu banco (1.5%/día, hasta 7 días acumulados).\n\n` +
              `▸ \`${p}duelo\`, \`${p}retar\` \`@user <cantidad>\` ➜ Retar a un usuario apostando coins.\n\n` +
              `▸ \`${p}aceptarduelo\` ➜ Aceptar un duelo pendiente.\n\n` +

              `「 🎭 ${toSansBold("JUEGOS")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Minijuegos para jugar en el chat, en solitario o contra otros. Todos dan coins al ganar.\n\n` +
              `▸ \`${p}ahorcado\`, \`${p}hangman\` ➜ Adivina la palabra letra por letra (o completa). Cancela con \`${p}ahorcadostop\`.\n\n` +
              `▸ \`${p}ttt\`, \`${p}tictactoe\` \`<mention>\` ➜ Tic-tac-toe contra otro usuario. Responde con el número de casilla (1-9). Cancela con \`${p}tttstop\`.\n\n` +
              `▸ \`${p}adivina\`, \`${p}adivinanumero\` \`[máximo]\` ➜ Adivina el número (1-máximo, por defecto 100). Da pistas de más alto/bajo y qué tan cerca estás. Cancela con \`${p}adivinastop\`.\n\n` +
              `▸ \`${p}trivia\` ➜ Pregunta de trivia (anime primero, cultura general si falla) con 4 opciones. Responde con el número.\n\n` +
              `▸ \`${p}akinator\`, \`${p}aki\` ➜ El genio adivina el personaje en el que piensas. Responde si/no/nose… Cancela con \`${p}akistop\`.\n\n` +
              `▸ \`${p}adivinapj\`, \`${p}guesschar\` ➜ Adivina el personaje a partir de una imagen. Cancela con \`${p}adivinapjstop\`.\n\n` +
              `▸ \`${p}ajedrez\`, \`${p}chess\` \`[mention]\` ➜ Partida de ajedrez contra otro usuario o contra el bot. Juega con notación algebraica (ej: e4, Nf3). Cancela con \`${p}ajedrezstop\`.\n\n` +
              `▸ \`${p}conecta4\`, \`${p}c4\`, \`${p}4enlinea\` \`<mention>\` ➜ Conecta 4 (columnas 1-7). Cancela con \`${p}c4stop\`.\n\n` +
              `▸ \`${p}memoria\` ➜ Empareja 4 pares (escribe dos números, ej: 3 7). Cancela con \`${p}memoriastop\`.\n\n` +
              `▸ \`${p}juegostats\`, \`${p}gamestats\` \`<mention>\` ➜ Ver tus victorias (o las de otro usuario) en cada minijuego.\n\n` +

              `「 🔴 ${toSansBold("POKÉMON")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ RPG completo: captura, IVs, naturalezas, tipos, piedras, medallas, NPC y más.\n\n` +
              `▸ \`${p}pokemon\`, \`${p}pkm\`, \`${p}pokemenu\` ➜ Menú detallado del sistema.\n\n` +
              `▸ \`${p}starter\`, \`${p}inicial\` \`<nombre>\` ➜ Elegir Pokémon inicial.\n\n` +
              `▸ \`${p}pokedaily\`, \`${p}dailypoke\` ➜ Recompensa diaria (balls, poción, coins).\n\n` +
              `▸ \`${p}pokecenter\`, \`${p}centropokemon\` ➜ Centro Pokémon (cura + poción).\n\n` +
              `▸ \`${p}catch\`, \`${p}capturar\` \`<nombre>\` ➜ Capturar el Pokémon salvaje del grupo.\n\n` +
              `▸ \`${p}pokehunt\`, \`${p}huntpoke\` ➜ Forzar aparición (cuesta coins, cooldown).\n\n` +
              `▸ \`${p}pokespawn\` \`on|off\` ➜ Activa/desactiva las apariciones automáticas en el grupo (admins; apagado por defecto).\n\n` +
              `▸ \`${p}pcatch\`, \`${p}spawn\` ➜ Ver el spawn actual del chat.\n\n` +
              `▸ \`${p}pokedex\`, \`${p}pd\` \`[página]\` ➜ Ver tu equipo (máx. 6).\n\n` +
              `▸ \`${p}box\`, \`${p}pc\` \`[página]\` ➜ Caja de almacenamiento.\n\n` +
              `▸ \`${p}nationaldex\`, \`${p}dexnacional\` \`[página]\` ➜ Pokédex nacional (vistos/capturados).\n\n` +
              `▸ \`${p}pinfo\` \`<nombre|nº>\` ➜ Info, sprite, XP y evolución.\n\n` +
              `▸ \`${p}ivs\`, \`${p}iv\` \`[nº]\` ➜ Ver IVs del Pokémon.\n\n` +
              `▸ \`${p}compare\`, \`${p}comparar\` \`<nº> <nº>\` ➜ Comparar dos del equipo.\n\n` +
              `▸ \`${p}pokesearch\`, \`${p}buscarpoke\` \`<texto|shiny|rareza>\` ➜ Buscar en tu colección.\n\n` +
              `▸ \`${p}select\`, \`${p}elegir\` \`<nº>\` ➜ Elegir Pokémon principal.\n\n` +
              `▸ \`${p}nickname\`, \`${p}apodo\` \`<nº> <nombre>\` ➜ Poner apodo.\n\n` +
              `▸ \`${p}release\`, \`${p}liberar\` \`<nº>\` ➜ Liberar del equipo.\n\n` +
              `▸ \`${p}massrelease\`, \`${p}liberarmasivo\` \`<common|uncommon|rare>\` ➜ Liberar por rareza.\n\n` +
              `▸ \`${p}depositpoke\`, \`${p}guardarpoke\` \`<nº>\` ➜ Guardar en la caja.\n\n` +
              `▸ \`${p}sacarpoke\`, \`${p}withdrawpoke\` \`<nº>\` ➜ Sacar de la caja.\n\n` +
              `▸ \`${p}wondertrade\`, \`${p}intercambiom\` \`<nº>\` ➜ Wonder Trade (intercambio aleatorio).\n\n` +
              `▸ \`${p}evolve\`, \`${p}evolucionar\` \`<nº>\` ➜ Evolucionar por nivel.\n\n` +
              `▸ \`${p}usestone\`, \`${p}piedra\` \`<nº> <piedra>\` ➜ Evolucionar con piedra.\n\n` +
              `▸ \`${p}useitem\` \`<item> <nº>\` ➜ Usar ítem (poción, caramelo, etc.).\n\n` +
              `▸ \`${p}holditem\`, \`${p}equiparitem\` \`<nº> <item|none>\` ➜ Equipar objeto.\n\n` +
              `▸ \`${p}battle\`, \`${p}duelopoke\` \`@user\` ➜ Desafiar a batalla PvP.\n\n` +
              `▸ \`${p}acceptbattle\` ➜ Aceptar batalla · \`${p}attack\` atacar · \`${p}run\` huir.\n\n` +
              `▸ \`${p}npctrainer\`, \`${p}entrenador\` \`[nº]\` ➜ Pelear vs NPC / líderes de gimnasio.\n\n` +
              `▸ \`${p}badges\`, \`${p}medallas\` ➜ Ver tus medallas.\n\n` +
              `▸ \`${p}tradepoke\`, \`${p}poketrade\`, \`${p}intercambiop\` \`@user <nº>\` ➜ Ofrecer *intercambio* de un Pokémon de tu equipo (el otro debe ofrecer uno a cambio y luego \`${p}accepttrade\`).\n\n` +
              `▸ \`${p}accepttrade\` / \`${p}canceltrade\` ➜ Aceptar o cancelar un intercambio pendiente.\n\n` +
              `▸ \`${p}regalarpoke\`, \`${p}giftpoke\`, \`${p}darpokemon\` \`@user <nº>\` ➜ *Regalar* un Pokémon de tu equipo al usuario (un solo sentido, sin pedir nada a cambio). El nº es la posición en \`${p}pokedex\`. Si su equipo está lleno, va a su caja. Si equipo y caja están llenos, no se regala.\n\n` +
              `▸ \`${p}pokeshop\`, \`${p}pshop\` ➜ Tienda (balls, ítems, piedras).\n\n` +
              `▸ \`${p}buyball\` / \`${p}buyitem\` ➜ Comprar con coins.\n\n` +
              `▸ \`${p}balls\` / \`${p}pokeitems\` ➜ Ver inventario de balls e ítems.\n\n` +
              `▸ \`${p}pokeprofile\`, \`${p}trainer\` ➜ Perfil de entrenador.\n\n` +
              `▸ \`${p}poketop\`, \`${p}ptop\` ➜ Ranking de entrenadores.\n\n` +

              `「 🎴 ${toSansBold("YU-GI-OH")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Colección de cartas, sobres, duelos, trades y ranking (YGOPRODeck).\n\n` +
              `▸ \`${p}yugioh\`, \`${p}ygo\`, \`${p}ygomenu\` ➜ Menú completo del sistema.\n\n` +
              `▸ \`${p}ygoshop\`, \`${p}ygotienda\` ➜ Tienda de sobres.\n\n` +
              `▸ \`${p}ygopack\`, \`${p}sobre\`, \`${p}abrirsobre\` \`[tipo]\` ➜ Abrir sobre (starter/classic/premium/legendary).\n\n` +
              `▸ \`${p}cartas\`, \`${p}ygodeck\`, \`${p}ygocollection\` \`[página]\` ➜ Tu colección.\n\n` +
              `▸ \`${p}ygoinfo\`, \`${p}cardinfo\` \`<nombre|nº>\` ➜ Info + imagen de carta.\n\n` +
              `▸ \`${p}ygoclaim\`, \`${p}reclamarcarta\` ➜ Reclamar carta suelta del grupo.\n\n` +
              `▸ \`${p}ygodrop\` \`on|off\` ➜ Activa/desactiva los drops automáticos de cartas en el grupo (admins; apagado por defecto).\n\n` +
              `▸ \`${p}ygosell\`, \`${p}vendercarta\` \`<nº>\` ➜ Vender carta por polvo.\n\n` +
              `▸ \`${p}ygofav\`, \`${p}ygofavorite\` \`<nº>\` ➜ Marcar carta favorita.\n\n` +
              `▸ \`${p}ygoduel\`, \`${p}dueloygo\` \`@user\` ➜ Desafiar a duelo.\n\n` +
              `▸ \`${p}acceptygo\`, \`${p}aceptarygo\` ➜ Aceptar duelo pendiente.\n\n` +
              `▸ \`${p}ygoplay\`, \`${p}jugarygo\` \`<nº>\` ➜ Jugar una carta en el duelo.\n\n` +
              `▸ \`${p}ygoforfeit\`, \`${p}rendirseygo\` ➜ Rendirse en el duelo.\n\n` +
              `▸ \`${p}ygotrade\`, \`${p}tradeygo\` \`@user <nº>\` ➜ Ofrecer intercambio de cartas.\n\n` +
              `▸ \`${p}acceptygotrade\` / \`${p}cancelygotrade\` ➜ Aceptar o cancelar trade.\n\n` +
              `▸ \`${p}ygoprofile\`, \`${p}ygostats\`, \`${p}duelista\` ➜ Perfil de duelista.\n\n` +
              `▸ \`${p}ygotop\`, \`${p}ytop\`, \`${p}topygo\` ➜ Ranking de duelistas.\n\n` +

              `「 📜 ${toSansBold("GACHA")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos de Gacha para reclamar e intercambiar personajes.\n\n` +
              `▸ \`${p}buycharacter\`, \`${p}buychar\`, \`${p}buyc\` \`<waifu>\` ➜ Comprar un personaje en venta.\n\n` +
              `▸ \`${p}charimage\`, \`${p}waifuimage\`, \`${p}cimage\`, \`${p}wimage\` \`<waifu>\` ➜ Ver una imagen aleatoria de un personaje.\n\n` +
              `▸ \`${p}charinfo\`, \`${p}winfo\`, \`${p}waifuinfo\` \`<waifu>\` ➜ Ver información de un personaje.\n\n` +
              `▸ \`${p}claim\`, \`${p}c\`, \`${p}reclamar\` \`<cite / waifu>\` ➜ Reclamar un personaje.\n\n` +
              `▸ \`${p}delclaimmsg\` ➜ Restablecer el mensaje al reclamar un personaje.\n\n` +
              `▸ \`${p}deletewaifu\`, \`${p}delwaifu\`, \`${p}delchar\` \`<waifu>\` ➜ Eliminar un personaje reclamado.\n\n` +
              `▸ \`${p}favoritetop\`, \`${p}favtop\` ➜ Ver el top de personajes favoritos.\n\n` +
              `▸ \`${p}gachainfo\`, \`${p}ginfo\`, \`${p}infogacha\` ➜ Ver tu información de gacha.\n\n` +
              `▸ \`${p}giveallharem\` \`<mention>\` ➜ Regalar todos tus personajes a otro usuario.\n\n` +
              `▸ \`${p}givechar\`, \`${p}givewaifu\`, \`${p}regalar\` \`<waifu / mention>\` ➜ Regalar un personaje a otro usuario.\n\n` +
              `▸ \`${p}harem\`, \`${p}waifus\`, \`${p}claims\` \`<mention>\` ➜ Ver tus personajes reclamados.\n\n` +
              `▸ \`${p}haremshop\`, \`${p}tiendawaifus\`, \`${p}wshop\` \`<page>\` ➜ Ver los personajes en venta.\n\n` +
              `▸ \`${p}removesale\`, \`${p}removerventa\` \`<waifu>\` ➜ Eliminar un personaje en venta.\n\n` +
              `▸ \`${p}robwaifu\`, \`${p}robarwaifu\` \`<mention>\` ➜ Intentar robar un personaje a otro usuario.\n\n` +
              `▸ \`${p}hbattle\`, \`${p}batallawaifu\` \`@user [char]\` ➜ Batalla de personajes del harem.\n\n` +
              `▸ \`${p}haccept\` \`[char]\` ➜ Aceptar batalla de harem.\n\n` +
              `▸ \`${p}rollwaifu\`, \`${p}rw\`, \`${p}roll\` ➜ Waifu o husbando aleatorio (envía imagen del personaje). Enfriamiento: 15 min.\n\n` +
              `▸ \`${p}waifu\` ➜ Personaje femenino aleatorio (solo waifus). Reclamable con !claim. Mismo costo/enfriamiento que !rw.\n\n` +
              `▸ \`${p}neko\` ➜ Personaje "neko"/catgirl aleatorio. Reclamable con !claim. Mismo costo/enfriamiento que !rw.\n\n` +
              `▸ \`${p}sell\`, \`${p}vender\` \`<valor> <waifu>\` ➜ Poner un personaje a la venta.\n\n` +
              `▸ \`${p}serieinfo\`, \`${p}ainfo\`, \`${p}animeinfo\` \`<nombre>\` ➜ Información de un anime.\n\n` +
              `▸ \`${p}serielist\`, \`${p}slist\`, \`${p}animelist\` ➜ Listar series del bot.\n\n` +
              `▸ \`${p}setclaimmsg\`, \`${p}setclaim\` \`<texto>\` ➜ Modificar el mensaje al reclamar un personaje.\n\n` +
              `▸ \`${p}trade\`, \`${p}intercambiar\` \`<tu personaje / personaje 2>\` ➜ Intercambiar un personaje con otro usuario.\n\n` +
              `▸ \`${p}vote\`, \`${p}votar\` \`<waifu>\` ➜ Votar por un personaje para subir su valor.\n\n` +
              `▸ \`${p}waifusboard\`, \`${p}waifustop\`, \`${p}topwaifus\`, \`${p}wtop\` \`<page>\` ➜ Ver el top de personajes con mayor valor.\n\n` +
              `▸ \`${p}setfavourite\`, \`${p}setfav\` \`<waifu>\` ➜ Establecer tu claim favorito.\n\n` +
              `▸ \`${p}deletefav\`, \`${p}delfav\` \`<waifu>\` ➜ Borrar tu claim favorito.\n\n` +

              `「 ❄️ ${toSansBold("DESCARGAS")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos de Descargas para descargar archivos de varias fuentes.\n\n` +
              `▸ \`${p}play\`, \`${p}mp3\`, \`${p}playaudio\`, \`${p}ytmp3\` \`<búsqueda o link>\` ➜ Busca y descarga audio de YouTube.\n\n` +
              `▸ \`${p}mp4\`, \`${p}ytmp4\` \`<búsqueda o link>\` ➜ Busca y descarga video de YouTube en 480p. Prueba varios servidores en cascada si alguno falla, para mayor confiabilidad.\n\n` +
              `▸ \`${p}pinterest\`, \`${p}pin\` \`<búsqueda>\` ➜ Buscar imágenes en Pinterest.\n\n` +
              `▸ \`${p}pinterestvid\`, \`${p}pinvid\` \`<búsqueda>\` ➜ Buscar videos en Pinterest.\n\n` +
              `▸ \`${p}ytsearch\`, \`${p}search\`, \`${p}yts\` \`<búsqueda>\` ➜ Buscar videos de YouTube.\n\n` +
              `▸ \`${p}tiktoksearch\`, \`${p}ttsearch\`, \`${p}tts\` \`<búsqueda>\` ➜ Buscar videos de TikTok.\n\n` +
              `▸ \`${p}fb\`, \`${p}facebook\` \`<link>\` ➜ Descargar un video de Facebook.\n\n` +
              `▸ \`${p}twitter\`, \`${p}x\` \`<link>\` ➜ Descargar un video/imagen de Twitter/X.\n\n` +
              `▸ \`${p}tiktok\`, \`${p}tt\` \`<link> [-mp3]\` ➜ Descargar un video de TikTok (o su audio con \`-mp3\`).\n\n` +
              `▸ \`${p}ig\`, \`${p}instagram\` \`<link>\` ➜ Descargar contenido de Instagram.\n\n` +
              `▸ \`${p}mediafire\`, \`${p}mf\`, \`${p}mfdl\` \`<link>\` ➜ Descargar un archivo de MediaFire.\n\n` +
              `▸ \`${p}spotify\`, \`${p}music\` \`<link>\` ➜ Descargar una canción de Spotify (solo link directo, ya no busca por nombre).\n\n` +
              `▸ \`${p}scdl\`, \`${p}sc\` \`<link>\` ➜ Descargar una canción de SoundCloud.\n\n` +
              `▸ \`${p}scsearch\`, \`${p}scbuscar\` \`<nombre>\` ➜ Buscar canciones en SoundCloud.\n\n` +
              `▸ \`${p}ams\`, \`${p}applemusicsearch\` \`<nombre>\` ➜ Buscar canciones en Apple Music.\n\n` +
              `▸ \`${p}apk\`, \`${p}aptoide\`, \`${p}apkdl\` \`<nombre>\` ➜ Buscar y descargar una app de Android.\n\n` +
              `▸ \`${p}stickersearch\`, \`${p}stickerbuscar\` \`<búsqueda>\` ➜ Buscar y enviar stickers (Stickerly).\n\n` +
              `▸ \`${p}pruebat\`, \`${p}libro\`, \`${p}libros\` \`<búsqueda> [-pdf|-epub]\` ➜ Buscar y descargar libros de la biblioteca digital PruébaT (OptiShield).\n\n` +

              `「 🪞 ${toSansBold("PERFILES")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos de Perfil para ver y configurar tu perfil.\n\n` +
              `▸ \`${p}profile\`, \`${p}perfil\` \`<mention>\` ➜ Ver tu perfil o el de un usuario.\n\n` +
              `▸ \`${p}leaderboard\`, \`${p}lboard\`, \`${p}lb\` \`<page>\` ➜ Top de usuarios con más experiencia.\n\n` +
              `▸ \`${p}level\`, \`${p}lvl\` \`<mention>\` ➜ Ver tu nivel y experiencia actual.\n\n` +
              `▸ \`${p}count\`, \`${p}mensajes\` \`<mention>\` ➜ Ver cuántos mensajes/comandos mandaste en el grupo (últimos 30 días).\n\n` +
              `▸ \`${p}topcount\`, \`${p}topmensajes\` \`<page>\` ➜ Top de mensajes del grupo (últimos 30 días).\n\n` +
              `▸ \`${p}topinactive\`, \`${p}inactivos\` ➜ Miembros menos activos del grupo.\n\n` +
              `▸ \`${p}setgenre\` \`<hombre|mujer>\` ➜ Establecer tu género.\n\n` +
              `▸ \`${p}delgenre\` ➜ Eliminar tu género.\n\n` +
              `▸ \`${p}setbirth\` \`<dia/mes/año>\` ➜ Establecer tu fecha de cumpleaños.\n\n` +
              `▸ \`${p}delbirth\` ➜ Borrar tu fecha de cumpleaños.\n\n` +
              `▸ \`${p}setdescription\`, \`${p}setdesc\` \`<texto>\` ➜ Establecer tu descripción.\n\n` +
              `▸ \`${p}deldescription\`, \`${p}deldesc\` ➜ Eliminar tu descripción de perfil.\n\n` +
              `▸ \`${p}marry\`, \`${p}casarse\` \`<mention>\` ➜ Casarte con alguien.\n\n` +
              `▸ \`${p}divorce\`, \`${p}divorciarse\` ➜ Divorciarte de tu pareja.\n\n` +
              `▸ \`${p}ship\` \`<@user1> <@user2>\` ➜ Calculadora de amor entre dos personas.\n\n` +
              `▸ \`${p}setpasatiempo\`, \`${p}sethobby\` \`<texto>\` ➜ Establecer tu pasatiempo.\n\n` +
              `▸ \`${p}delpasatiempo\`, \`${p}delhobby\` ➜ Eliminar tu pasatiempo del perfil.\n\n` +
              `▸ \`${p}afk\` \`<motivo>\` ➜ Activar el modo ausente (AFK).\n\n` +

              `「 🛡️ ${toSansBold("GRUPOS")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos para administradores de grupos.\n\n` +
              `▸ \`${p}tagall\` ➜ Menciona a todos en el grupo.\n\n` +
              `▸ \`${p}hidetag\`, \`${p}tag\` \`<texto>\` ➜ Envía un mensaje mencionando a todos (oculto).\n\n` +
              `▸ \`${p}abrir\`, \`${p}open\` ➜ Abre el grupo para que todos puedan escribir.\n\n` +
              `▸ \`${p}cerrar\`, \`${p}close\` ➜ Cierra el grupo para solo administradores.\n\n` +
              `▸ \`${p}closet\` \`<10min|2h|1d|1mes>\` ➜ Cierra el grupo por un tiempo y lo reabre solo.\n\n` +
              `▸ \`${p}kick\`, \`${p}ban\` \`<mención>\` ➜ Expulsar a un usuario del grupo.\n\n` +
              `▸ \`${p}mute\` \`<mención/cite> <tiempo>\` ➜ Silencia a un usuario (borra sus mensajes) por 30s/30m/1h/1d.\n\n` +
              `▸ \`${p}desmute\` \`<mención/cite>\` ➜ Quita el silencio a un usuario.\n\n` +
              `▸ \`${p}sorteo\` \`<premio>\` ➜ Elige un ganador random entre los participantes del grupo.\n\n` +
              `▸ \`${p}promote\`, \`${p}promover\` \`<mención>\` ➜ Ascender a un usuario a admin.\n\n` +
              `▸ \`${p}demote\`, \`${p}degradar\` \`<mención>\` ➜ Quitar admin a un usuario.\n\n` +
              `▸ \`${p}link\` ➜ Obtener el enlace de invitación del grupo.\n\n` +
              `▸ \`${p}revoke\`, \`${p}restablecer\` ➜ Restablecer el enlace del grupo.\n\n` +
              `▸ \`${p}setgpname\` \`<nombre>\` ➜ Cambiar el nombre del grupo.\n\n` +
              `▸ \`${p}setgpdesc\` \`<descripción>\` ➜ Cambiar la descripción del grupo.\n\n` +
              `▸ \`${p}setgpbanner\` ➜ Cambiar la foto del grupo (responde a una imagen).\n\n` +
              `▸ \`${p}groupinfo\`, \`${p}gp\` ➜ Ver información del grupo.\n\n` +
              `▸ \`${p}setprimary\`, \`${p}setbot\` \`<mención>\` ➜ Elige qué bot (principal o sub-bot) responde comandos en este grupo cuando hay varios presentes.\n\n` +
              `▸ \`${p}resetprimary\`, \`${p}resetbot\` ➜ Quita el bot primario para que todos vuelvan a responder.\n\n` +
              `▸ \`${p}welcome\`, \`${p}bienvenida\` \`on|off\` ➜ Activa/desactiva bienvenida al entrar.\n\n` +
              `▸ \`${p}goodbye\`, \`${p}despedida\` \`on|off\` ➜ Activa/desactiva despedida al salir.\n\n` +
              `▸ \`${p}setwelcome\` \`<texto>\` ➜ Mensaje de bienvenida ({user}, {grupo}).\n\n` +
              `▸ \`${p}nsfw\` \`on|off\` ➜ Activa/desactiva NSFW (admins del grupo u owners).\n\n` +
              `▸ \`${p}bot\` \`on|off\` ➜ Activa/desactiva el bot en este chat (apagado = ningún proceso automático; solo responde a ${p}bot).\n\n` +
              `▸ \`${p}pokespawn\` \`on|off\` ➜ Apariciones automáticas de Pokémon en el grupo.\n\n` +
              `▸ \`${p}ygodrop\` \`on|off\` ➜ Drops automáticos de cartas Yu-Gi-Oh en el grupo.\n\n` +
              `▸ \`${p}antilink\` \`on|off\` ➜ Expulsa a quien mande enlaces (admins exentos).\n\n` +
              `▸ \`${p}adminonly\`, \`${p}onlyadmin\`, \`${p}soloadmin\` \`on|off\` ➜ Solo admins usan comandos.\n\n` +
              `▸ \`${p}alerts\`, \`${p}alertas\` \`on|off\` ➜ Avisa cambios de nombre, foto, descripción y ajustes.\n\n` +
              `▸ \`${p}warn\`, \`${p}advertir\` \`<mention> [razón]\` ➜ Advierte a un usuario.\n\n` +
              `▸ \`${p}warns\` \`<mention>\` ➜ Ver advertencias.\n\n` +
              `▸ \`${p}delwarn\` \`<mention> [n|all]\` ➜ Quitar advertencias.\n\n` +
              `▸ \`${p}setwarnlimit\` \`<número>\` ➜ Límite de warns antes de kick.\n\n` +
              `▸ \`${p}listnum\` \`<prefijo>\` ➜ Lista miembros por prefijo (ej: 52).\n\n` +
              `▸ \`${p}kicknum\` \`<prefijo>\` ➜ Expulsa miembros por prefijo (bot admin).\n\n` +
              `▸ \`${p}antistatus\` \`on|off\` ➜ Borra menciones de estados en el grupo.\n\n` +

              `「 🗝️ ${toSansBold("UTILIDADES")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Pequeñas herramientas para tu noche.\n\n` +
              `▸ \`${p}get\`, \`${p}fetch\` \`<url>\` ➜ Realizar una solicitud GET a una página web.\n\n` +
              `▸ \`${p}pfp\`, \`${p}getpic\` \`<mention/cite>\` ➜ Ver la foto de perfil de un usuario.\n\n` +
              `▸ \`${p}git\`, \`${p}gitclone\` \`<url/nombre>\` ➜ Buscar y descargar un repositorio de GitHub.\n\n` +
              `▸ \`${p}revelar\`, \`${p}vv\`, \`${p}readvo\`, \`${p}read\` \`<responde a ver una vez>\` ➜ Reenvía el media *normal* (se puede ver siempre). *Normal:* solo fotos. *Premium / owner:* fotos, videos y audios.\n\n` +
              `▸ \`${p}translate\`, \`${p}trad\`, \`${p}traducir\` \`<idioma> <texto/cite>\` ➜ Traducir un texto a otro idioma.\n\n` +
              `▸ \`${p}tourl\` \`<cite>\` ➜ Convertir una imagen, video o sticker en un enlace.\n\n` +
              `▸ \`${p}qr\` \`<texto/enlace>\` ➜ Generar un código QR.\n\n` +
              `▸ \`${p}pvt\` \`<cite>\` ➜ Convertir un video en nota de video circular.\n\n` +
              `▸ \`${p}report\`, \`${p}reportar\` \`<motivo/cite>\` ➜ Enviar un reporte al staff.\n\n` +
              `▸ \`${p}say\`, \`${p}decir\` \`<texto/cite>\` ➜ Hacer que el bot repita un mensaje.\n\n` +
              `▸ \`${p}spoiler\` \`<texto>\` ➜ Manda texto oculto tras "Leer más" (usa \`visible|oculto\`).\n\n` +
              `▸ \`${p}gstatus\`, \`${p}estadowa\` \`<texto>\` ➜ Publica un estado de WhatsApp (foto, video o texto citado/adjunto). Si se usa en un grupo, notifica a sus participantes.\n\n` +
              `▸ \`${p}toimg\`, \`${p}toimage\` \`<cite sticker>\` ➜ Convertir un sticker en imagen o video.\n\n` +
              `▸ \`${p}hd\`, \`${p}enhance\`, \`${p}remini\` \`<cite imagen>\` ➜ Mejorar la calidad de una imagen.\n\n` +
              `▸ \`${p}wiki\`, \`${p}wikipedia\` \`<búsqueda>\` ➜ Buscar en Wikipedia.\n\n` +
              `▸ \`${p}google\`, \`${p}g\` \`<búsqueda>\` ➜ Buscar en la web.\n\n` +
              `▸ \`${p}ssweb\`, \`${p}ss\` \`<url>\` ➜ Captura de pantalla de una web.\n\n` +
              `▸ \`${p}calc\` / \`${p}dado\` ➜ Calculadora y dados.\n\n` +
              `▸ \`${p}voz\` \`<texto>\` ➜ Texto a voz.\n\n` +
              `▸ \`${p}lyrics\` \`<canción>\` ➜ Letra de canciones.\n\n` +
              `▸ \`${p}meme\` / \`${p}cat\` / \`${p}dog\` / \`${p}fox\` ➜ Memes y animalitos.\n\n` +
              `▸ \`${p}botinfo\` ➜ Panel del bot (RAM, sub-bots).\n\n` +
              `▸ \`${p}bass\` / \`${p}nightcore\` / \`${p}slow\` / \`${p}fast\` / \`${p}reverse\` / \`${p}robot\` ➜ Efectos de audio (responde a un audio).\n\n` +
              `▸ \`${p}toaudio\`, \`${p}tomp3\` ➜ Extrae el audio de un video.\n\n` +
              `▸ \`${p}inspect\` \`<enlace>\` ➜ Info de un grupo o canal de WhatsApp.\n\n` +
              `▸ \`${p}suggest\` \`<texto>\` ➜ Enviar una sugerencia al owner.\n\n` +
              `▸ \`${p}imagen\`, \`${p}img\` \`<búsqueda>\` ➜ Buscar imágenes.\n\n` +
              `▸ \`${p}topinactive\`, \`${p}inactivos\` ➜ Top de miembros menos activos (30 días).\n\n` +
              `▸ \`${p}horoscopo\` \`<signo>\` ➜ Consultar el horóscopo del día.\n\n` +
              `▸ \`${p}removebg\` \`<cite imagen>\` ➜ Quitar el fondo de una imagen.\n\n` +

              `「 ✨ ${toSansBold("EXTRAS")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Nuevos comandos de diversión y ranking.\n\n` +
              `▸ \`${p}extras\` ➜ Menú de extras.\n\n` +
              `▸ \`${p}frase\` / \`${p}consejo\` / \`${p}curiosidad\` / \`${p}chiste\` ➜ Contenido aleatorio.\n\n` +
              `▸ \`${p}piropo\` \`[@user]\` ➜ Piropo random.\n\n` +
              `▸ \`${p}parejadeldia\` ➜ Pareja aleatoria del grupo.\n\n` +
              `▸ \`${p}topmsg\` ➜ Ranking de mensajes del grupo.\n\n` +
              `▸ \`${p}moneda\` / \`${p}dados\` \`[n]\` ➜ Azar rápido.\n\n` +
              `▸ \`${p}gay\` \`${p}lindo\` \`${p}feo\` \`${p}inteligente\` \`${p}rico\` \`${p}pobre\` \`${p}sortudo\` \`${p}tonto\` \`${p}pro\` \`${p}noob\` ➜ Medidores fijos divertidos. Marca a alguien (o a ti) y sale un % al azar de esa categoría.\n\n` +
              `▸ \`${p}porcentaje\`, \`${p}rate\`, \`${p}cuanto\`, \`${p}medir\` \`[@user] <cosa>\` ➜ *Medidor libre*: mide *cualquier cosa* al azar (otaku, vago, tóxico, pro player…). Ejemplo: \`${p}porcentaje @juan otaku\` → «@juan es 73% otaku». Sin mención te mide a ti. El % es random cada vez (0–100).\n\n` +

              `「 🧊 ${toSansBold("PAQUETES DE STICKERS")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Crea tus propios paquetes de stickers y compártelos.\n\n` +
              `▸ \`${p}newpack\` \`<nombre>\` ➜ Crear un paquete nuevo.\n\n` +
              `▸ \`${p}addsticker\` \`<nombre-pack>\` \`<cite imagen/video/sticker>\` ➜ Agregar un sticker al paquete.\n\n` +
              `▸ \`${p}delsticker\` \`<nombre-pack> <número>\` ➜ Borrar un sticker del paquete (ver números con *${p}getpack*).\n\n` +
              `▸ \`${p}delpack\` \`<nombre-pack>\` ➜ Borrar un paquete completo.\n\n` +
              `▸ \`${p}packlist\`, \`${p}mypacks\` \`[mención]\` ➜ Ver tus paquetes (o los públicos de otro usuario).\n\n` +
              `▸ \`${p}getpack\` \`<nombre-pack> [mención]\` ➜ Recibir todos los stickers de un paquete.\n\n` +
              `▸ \`${p}setpackname\` \`<actual> | <nuevo>\` ➜ Renombrar un paquete.\n\n` +
              `▸ \`${p}setpackdesc\` \`<nombre-pack> <descripción>\` ➜ Poner una descripción al paquete.\n\n` +
              `▸ \`${p}setpackpublic\` / \`${p}setpackprivate\` \`<nombre-pack>\` ➜ Hacer público o privado un paquete.\n\n` +

              `「 🔞 ${toSansBold("NSFW")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Requiere *${p}nsfw on* (admins del grupo u owners).\n\n` +
              `▸ \`${p}menu2\`, \`${p}labiblia\`, \`${p}menunsfw\` ➜ Lista completa de comandos NSFW.\n\n` +
              `▸ \`${p}blowjob\`, \`${p}bj\`, \`${p}fuck\`, \`${p}anal\`, \`${p}spank\`, \`${p}yuri\`, \`${p}fap\`, \`${p}69\`, \`${p}undress\` \`[@user]\` ➜ Reacciones NSFW.\n\n` +
              `▸ \`${p}r34\`, \`${p}rule34\`, \`${p}gelbooru\`, \`${p}danbooru\` \`<tag>\` ➜ Buscar imágenes NSFW.\n\n` +

              `「 🔮 ${toSansBold("INTELIGENCIA ARTIFICIAL")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `▸ \`${p}ia\`, \`${p}ai\` \`<pregunta>\` ➜ Habla con *DeepSeek*. \`${p}ia reset\` olvida el chat.\n\n` +
              `▸ \`${p}gpt\` \`<pregunta>\` ➜ Habla con *Esdeath* (ChatGPT, creada por Jinn). \`${p}gpt reset\` olvida el chat.\n\n` +
              `▸ \`${p}deepseek\` \`<pregunta>\` ➜ DeepSeek (igual que !ia). \`${p}deepseek reset\` olvida el chat.\n\n` +
              `▸ \`${p}gemini\` \`<pregunta>\` ➜ Habla con Gemini. \`${p}gemini reset\` olvida el chat.\n\n` +
              `▸ \`${p}qwen\`, \`${p}chatgpt\`, \`${p}esdeath\` \`<pregunta>\` ➜ Habla con Qwen. \`${p}qwen reset\` olvida el chat.\n\n` +
              `▸ \`${p}phin\`, \`${p}dphn\`, \`${p}dolphin\` \`<pregunta>\` ➜ Habla con Dolphin. \`${p}phin reset\` olvida el chat.\n\n` +
              `▸ \`${p}imaginar\`, \`${p}imagine\`, \`${p}txt2img\` \`<descripción>\` ➜ Genera una imagen con IA (Qwen).\n\n` +
              `▸ \`${p}editar\`, \`${p}iaedit\`, \`${p}aiedit\` \`<instrucciones>\` + imagen ➜ Edita una imagen con IA.\n\n` +
              `▸ \`${p}tochibi\`, \`${p}toreal\`, \`${p}tolego\`, \`${p}tofigure\`, \`${p}tomirror\`, \`${p}tohijab\`, \`${p}barba\` + imagen ➜ Transformaciones AI fijas.\n\n` +
              `▸ \`${p}hd\`, \`${p}hd2\`, \`${p}superhd\`, \`${p}remini\` + imagen ➜ Mejora la calidad de una imagen.\n\n` +
              `▸ \`${p}stickerai\`, \`${p}saitest\` \`<descripción>\` ➜ Genera un sticker con IA.\n\n` +

              `「 🌙 ${toSansBold("ANIME")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos de reacciones de Anime.\n\n` +
              `▸ \`${p}waifu\`, \`${p}neko\` ➜ Buscar una waifu aleatoria.\n\n` +
              `▸ \`${p}ppcouple\`, \`${p}ppcp\` ➜ Generar imágenes para amistades o parejas.\n\n` +
              `${animeReactionLines}\n\n` +
              `▸ \`${p}prenar\`, \`${p}preñar\` \`<mention>\` ➜ Reacción para "dejar embarazada" a alguien (de broma).\n\n` +

              `「 🔷 ${toSansBold("GENERAL")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos generales del bot.\n\n` +
              `▸ \`${p}ping\`, \`${p}p\` ➜ Medir tiempo de respuesta del bot.\n\n` +
              `▸ \`${p}lang\` \`en|es\` ➜ Cambia el idioma de las respuestas del bot (solo para ti).\n\n` +
              `▸ \`${p}info\` ➜ Muestra información del bot.\n\n` +
              `▸ \`${p}owner\` ➜ Muestra los owners del bot.\n\n` +
              `▸ \`${p}angel\` ➜ Un ángel encantador te manda su contacto ✨\n\n` +
              `▸ \`${p}angel\`, \`${p}angelito\` ➜ Un ángel encantador te manda su contacto ✨.\n\n` +
              `▸ \`${p}myid\` ➜ Muestra el número que detecta el bot.\n\n` +
              `▸ \`${p}code\`, \`${p}vincular\`, \`${p}serbot\` \`[número]\` ➜ Genera un código para vincular tu propio sub-bot (uso libre). Si la vinculación automática falla, pásale tu número con código de país sin el *+* (ej: \`${p}code 5354185002\`).\n\n` +

              `▸ \`${p}help\`, \`${p}menu\`, \`${p}ayuda\` ➜ Muestra esta lista de comandos.\n\n` +
              `▸ \`${p}statusview\` \`<on/off>\` ➜ Activa/desactiva que este socket marque automáticamente los estados como vistos.\n\n` +
              `▸ \`${p}antiprivado\`, \`${p}antipv\` \`<on/off>\` ➜ Ignora los mensajes privados de quien no sea el owner (solo owner del socket).\n\n` +

              `「 👑 ${toSansBold("OWNER")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos exclusivos para los dueños del bot.\n\n` +
              `▸ \`${p}estado\` ➜ Muestra el estado del bot.\n\n` +
              `▸ \`${p}unpremiumall\`, \`${p}quitarpremiums\` \`confirmar\` ➜ Quita el premium a *todos* los sub-bots (siguen vinculados como normales).\n\n` +
              `▸ \`${p}broadcast\`, \`${p}bc\` \`<mensaje>\` ➜ Envía un mensaje a los chats del bot.\n\n` +
              `▸ \`${p}setchannel\`, \`${p}setcanal\` \`<id|enlace|del>\` ➜ Configura el *canal propio* del sub-bot (*premium*, solo dueño). Acepta enlace \`whatsapp.com/channel/...\` o ID \`@newsletter\`.\n\n` +
              `▸ \`${p}mychannel\`, \`${p}micanal\` ➜ Muestra el canal configurado de este sub-bot.\n\n` +
              `▸ \`${p}enviarwaifus\` \`[1-50]\` ➜ Envía imágenes *NSFW* al canal del sub-bot. Solo *dueño* + *premium* (bot principal usa canal global). Auto diario *12:00 MX* solo en bot principal.\n\n` +
              `▸ \`${p}enviarvideos\`, \`${p}enviargifs\` \`[n]\` ➜ Envía *1 vídeo* de *Dalomanga* (YouTube, memes) al canal. Solo *dueño* + *premium*. Auto *21:00 MX* solo bot principal.\n\n` +
              `▸ \`${p}reseteconomy\`, \`${p}reseteco\` \`principal|all confirmar\` ➜ Borra la economía de *todos los usuarios*. *principal* = coins, bank, inventario y cooldowns · *all* = lo anterior + progreso de gacha. *Solo owner principal.* Requiere *confirmar*. Irreversible.\n\n` +
              `▸ \`${p}setcoins\`, \`${p}setmoney\`, \`${p}setbalance\` \`<cantidad> [@user]\` ➜ Fija la *billetera* de un usuario al monto exacto (el banco no se toca). Ejemplo: \`${p}setcoins @user 5000\`. *Owner principal / Ashley.*\n\n` +
              `▸ \`${p}resetmoney\`, \`${p}resetcoins\`, \`${p}reiniciardinero\`, \`${p}resetbal\` \`[@user]\` ➜ Reinicia el *dinero completo* de un usuario (billetera + banco → 0). No borra inventario ni cooldowns. Sin mención o respondiendo a un mensaje aplica a ese usuario/ti. *Owner principal / Ashley.*\n\n` +
              `▸ \`${p}block\`, \`${p}banuser\`, \`${p}bloquear\` \`[@user]\` ➜ El bot *deja de responder* a esa persona en todos los chats. *Solo Jinn / Ashley.*\n\n` +
              `▸ \`${p}unblock\`, \`${p}desbloquear\` \`[@user]\` ➜ Quita el bloqueo. *Solo Jinn / Ashley.*\n\n` +
              `▸ \`${p}blocklist\`, \`${p}listblock\` ➜ Lista de usuarios bloqueados. *Solo Jinn / Ashley.*\n\n` +
              `▸ \`${p}setprefix\` \`<valor>\` ➜ Cambia el prefijo del bot.\n\n` +
              `▸ \`${p}restart\`, \`${p}reiniciar\` ➜ Reinicia el bot.\n\n` +
              `▸ \`${p}update\`, \`${p}fix\`, \`${p}actualizar\` ➜ Actualiza el bot con \`git pull\`.\n\n` +
              `▸ \`${p}unlink\`, \`${p}desvincular\` \`<número>\` ➜ Elimina un sub-bot vinculado.\n\n` +
              `▸ \`${p}sublist\`, \`${p}listbots\` ➜ Muestra los sub-bots activos y su uso de RAM.\n\n` +
              `▸ \`${p}exec\`, \`${p}ex\`, \`${p}e\` \`<código>\` ➜ Ejecuta código JavaScript en el bot.\n\n` +
              `▸ \`${p}shell\`, \`${p}r\` \`<comando>\` ➜ Ejecuta un comando en la terminal del servidor.\n\n` +
              `▸ \`${p}setrw\`, \`${p}forzerw\` \`<nombre>\` ➜ *(Jinn / Ashley)* Fuerza el personaje del próximo *!rw* / *!waifu* / *!neko* de este chat.\n\n` +
              `▸ \`${p}clearrw\` ➜ *(Jinn / Ashley)* Quita el forzado; los rolls vuelven a ser aleatorios.\n\n` +
              `▸ \`${p}searchrw\` \`<texto>\` ➜ Busca personajes del catálogo gacha.\n\n` +
              `▸ \`${p}givepoke\`, \`${p}darpoke\` \`<nombre> [nivel] [shiny]\` ➜ *(Jinn / Ashley)* Obtener un Pokémon a elección (ej: meowth).\n\n` +

              `「 ⛓️ ${toSansBold("SOCKET")} 」\n` +
              `▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
              `✦ Comandos para configurar este socket (bot principal o sub-bot). Solo para el owner del socket.\n\n` +
              `▸ \`${p}bots\`, \`${p}sockets\` \`<all>\` ➜ Ver los sockets activos (principal y subs).\n\n` +
              `▸ \`${p}self\` \`<on/off>\` ➜ Hacer privado o público este socket, solo en el grupo donde se ejecuta.\n\n` +
              `▸ \`${p}setbotname\`, \`${p}setname\` \`<corto/largo>\` ➜ Cambiar el nombre de este socket.\n\n` +
              `▸ \`${p}setbotowner\`, \`${p}setowner\` \`<mention/número/clear>\` ➜ Cambiar el owner de este socket.\n\n` +
              `▸ \`${p}setbotprefix\` \`<valor/multi/noprefix/reset>\` ➜ Cambiar el prefijo de este socket.\n\n` +
              `▸ \`${p}setstatus\` \`<texto>\` ➜ Cambiar el estado de WhatsApp de este socket.\n\n` +
              `▸ \`${p}setusername\` \`<texto>\` ➜ Cambiar el nombre de perfil de WhatsApp de este socket.\n\n` +
              `▸ \`${p}setbotlink\`, \`${p}setlink\` \`<url>\` ➜ Cambiar el enlace mostrado de este socket.\n\n` +
              `▸ \`${p}setbotcurrency\`, \`${p}setcurrency\` \`<texto>\` ➜ Cambiar el nombre de moneda de este socket.\n\n` +
              `▸ \`${p}setslogan\`, \`${p}setlema\` \`<texto|clear>\` ➜ Lema propio que aparece en el menú (*premium* 🔥, solo dueño).\n\n` +
              `▸ \`${p}setbotchannel\` \`<enlace>\` ➜ Canal de WhatsApp de este socket (metadata). Para *enviarwaifus/videos* usa \`${p}setchannel\`.\n\n` +
              `▸ \`${p}setchannel\`, \`${p}setcanal\` \`<id|enlace>\` ➜ Canal de publicación NSFW/Shorts de este sub-bot (*premium*, solo dueño).\n\n` +
              `▸ \`${p}mychannel\` ➜ Ver canal de publicación de este sub-bot.\n\n` +
              `▸ \`${p}setimage\`, \`${p}setpfp\` \`<imagen citada>\` ➜ Cambiar la foto de perfil de este socket.\n\n` +
              `▸ \`${p}seticon\` \`<imagen citada>\` ➜ Cambiar el ícono de este socket (alias de setpfp).\n\n` +
              `▸ \`${p}setbanner\` ➜ Banner del menú: *imagen*, *video*, *GIF* o *URL* (los GIF se envían con autoplay).\n\n` +
              `▸ \`${p}setbannergif\`, \`${p}setvideogif\` ➜ Convierte un vídeo a GIF comprimido y lo usa de banner.\n\n` +
              `▸ \`${p}setwelcomebg\`, \`${p}setportada\` ➜ Portada del banner de *bienvenida* (imagen o URL). Por socket.\n\n` +
              `▸ \`${p}delwelcomebg\`, \`${p}resetportada\` ➜ Restaura la portada de bienvenida (Esdeath).\n\n` +
              `▸ \`${p}setgoodbyebg\`, \`${p}setportadadespedida\` ➜ Portada del banner de *despedida* (imagen o URL).\n\n` +
              `▸ \`${p}delgoodbyebg\` ➜ Restaura la portada de despedida.\n\n` +
              `▸ \`${p}join\`, \`${p}unir\` \`<enlace de grupo>\` ➜ Unir este socket a un grupo.\n\n` +
              `▸ \`${p}leave\`, \`${p}salir\` \`<id de grupo>\` ➜ Sacar este socket de un grupo.\n\n` +
              `▸ \`${p}logout\` ➜ Cerrar la sesión de este socket (solo sub-bots).\n\n` +
              `▸ \`${p}reload\` ➜ Reconectar la sesión de este socket (solo sub-bots).\n\n` +
              `❄──── ⚔ ────❄\n` +
              `♡ Creado con mucho amor por Jinn, los amo ❤️`;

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
            extras: { keys: ["extras", "extra", "fun"], title: "EXTRAS", emoji: "✨" },
            stickers: { keys: ["stickers", "sticker", "pack"], title: "PAQUETES DE STICKERS", emoji: "🧊" },
            nsfw: { keys: ["nsfw", "xxx", "hot"], title: "NSFW", emoji: "🔞" },
            ia: { keys: ["ia", "ai", "inteligencia"], title: "INTELIGENCIA ARTIFICIAL", emoji: "🔮" },
            anime: { keys: ["anime", "reacciones", "reactions"], title: "ANIME", emoji: "🌙" },
            general: { keys: ["general", "info"], title: "GENERAL", emoji: "🔷" },
            owner: { keys: ["owner", "dueño"], title: "OWNER", emoji: "👑" },
            socket: { keys: ["socket", "subbot", "subs"], title: "SOCKET", emoji: "⛓️" },
          };

          const catArg = String(args[0] || "").toLowerCase().trim();
          if (catArg === "cats" || catArg === "categorias" || catArg === "categorías" || catArg === "cat") {
            const list = Object.values(MENU_CATS)
              .map((c) => `▸ \`${p}menu ${c.keys[0]}\` ➜ ${c.emoji} ${c.title}`)
              .join("\n");
            await sock.sendMessage(from, {
              text:
                `📋 *Categorías del menú*\n\n${list}\n\n` +
                `Usa \`${p}menu <categoría>\` para ver solo esa sección.\n` +
                `Ejemplo: \`${p}menu economia\``,
              mentions: [sender],
            }, { quoted: msg });
            break;
          }

          if (catArg) {
            const found = Object.values(MENU_CATS).find((c) => c.keys.includes(catArg));
            if (found) {
              // Extrae la sección entre 「 ... TITLE ... 」 y el siguiente 「 o el cierre final
              const esc = found.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              const re = new RegExp(
                `(「[^\\n]*${esc}[^\\n]*」[\\s\\S]*?)(?=\\n「 |\\n❄──── ⚔ ────❄\\n♡|$)`
              );
              const match = menuCaption.match(re);
              if (match) {
                const header =
                  `Hola @${sender.split("@")[0]}, soy *${toSansBold(botDisplayName)}* ❄️\n` +
                  `Categoría: *${found.emoji} ${found.title}*\n\n` +
                  `❄──── ⚔ ────❄\n\n`;
                const footer =
                  `\n❄──── ⚔ ────❄\n` +
                  `💡 \`${p}menu cats\` — ver todas las categorías\n` +
                  `💡 \`${p}menu\` — menú completo`;
                await sock.sendMessage(from, {
                  text: header + match[1].trim() + footer,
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
                caption: menuCaption,
                mentions: [sender],
                mimetype: "video/mp4",
                gifPlayback: true,
              });
            } else if (customBanner) {
              // Local (data/banners/...) → buffer; URL remota → { url }
              const resolved = resolveBannerMedia(customBanner);
              if (!resolved) throw new Error("No se pudo leer el banner guardado");
              await sock.sendMessage(from, {
                image: Buffer.isBuffer(resolved) ? resolved : { url: resolved },
                caption: menuCaption,
                mentions: [sender],
              });
            } else {
              // Banner por defecto: imagen ALEATORIA de Esdeath
              // buscada en Pinterest, usando la misma función fetchPinterest()
              // (api.alyacore.xyz) que ya usan !pinterest/!waifu/!neko. Si
              // falla la búsqueda o no hay API key configurada, se cae a la
              // imagen local menu_banner.jpg para no romper el !menu.
              try {
                const pinResults = await fetchPinterest("Esdeath Akame ga Kill");
                if (!pinResults || !pinResults.length) throw new Error("Sin resultados de Pinterest");
                const randomPin = pinResults[Math.floor(Math.random() * pinResults.length)];
                await sock.sendMessage(from, {
                  image: { url: randomPin.image },
                  caption: menuCaption,
                  mentions: [sender],
                });
              } catch (pinError) {
                logError("Pinterest banner falló, usando menu_banner.jpg:", pinError);
                const menuImage = fs.readFileSync(path.join(__dirname, "menu_banner.jpg"));
                await sock.sendMessage(from, {
                  image: menuImage,
                  caption: menuCaption,
                  mentions: [sender],
                });
              }
            }
          } catch (error) {
            logError("No se pudo enviar el banner del menú:", error);
            await sock.sendMessage(from, {
              text: `${menuCaption}\n\n⚠️ *No se pudo adjuntar el banner del menú.*\n🔧 *Detalle técnico:* ${error.message}`,
              mentions: [sender],
            });
          }
        }
        break;

      // ── OWNER ─────────────────────────────────────────────────────────────────

      case "premiumcode":
      case "gencode":
      case "codigopremium":
      case "invitepremium": {
        if (!isPrimaryOwner(sender, settings, msg)) {
          await sock.sendMessage(from, {
            text: "🚫 Solo el *owner principal* (Jinn) puede generar códigos premium de sub-bot.",
          }, { quoted: msg });
          break;
        }
        // !premiumcode [usos] [días_código] [días_premium]
        // usos: cuántas veces se puede canjear el código (default 1)
        // días_código: cuánto dura el código antes de expirar (default 30)
        // días_premium: duración del premium al canjear (default 30)
        const uses = Math.max(1, Math.min(50, parseInt(args[0], 10) || 1));
        const daysCode = Math.max(1, Math.min(365, parseInt(args[1], 10) || 30));
        const daysPremium = Math.max(1, Math.min(365, parseInt(args[2], 10) || 30));
        const note = args.slice(3).join(" ").trim() || null;
        const code = generatePremiumCodeToken();
        const codeCompact = normalizePremiumToken(code);
        const data = loadPremiumCodes();
        data.codes = data.codes || [];
        data.codes.push({
          code,
          usesLeft: uses,
          maxUses: uses,
          createdAt: Date.now(),
          expiresAt: Date.now() + daysCode * 24 * 60 * 60 * 1000,
          premiumDays: daysPremium,
          createdBy: sender,
          revoked: false,
          used: false,
          redeemedBy: [],
          note,
        });
        savePremiumCodes(data);
        await reactToMessage(sock, msg, "🎟️");
        await sock.sendMessage(from, {
          text:
            `🎟️ *Código Premium generado*\n\n` +
            `*${code}*\n\n` +
            `▸ Usos: *${uses}*\n` +
            `▸ Código válido: *${daysCode} día(s)*\n` +
            `▸ Premium al canjear: *${daysPremium} día(s)*\n\n` +
            `Nota: el canje público está *desactivado*.\n` +
            `Otorga premium (solo owner principal) con:\n` +
            `*${settings.prefix}prem <número> [días]*\n\n` +
            `> Código guardado por si lo reactivas en el futuro.`,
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
          await sock.sendMessage(from, { text: "No hay códigos premium generados." }, { quoted: msg });
          break;
        }
        const now = Date.now();
        const lines = codes.slice(-20).reverse().map((c, idx) => {
          const exp = c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : "—";
          let st = "✅ activo";
          if (c.revoked) st = "🚫 revocado";
          else if (c.usesLeft <= 0) st = "✔ agotado";
          else if (c.expiresAt && now > c.expiresAt) st = "⏰ expirado";
          return `${idx + 1}. \`${c.code}\` · usos ${c.usesLeft}/${c.maxUses} · ${st} · exp ${exp}`;
        });
        await sock.sendMessage(from, {
          text: `🎟️ *Códigos premium* (últimos ${lines.length})\n\n` + lines.join("\n"),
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
        const { num, fromMentionOrQuote } = await resolveTargetPhone(sock, from, msg, args);
        const daysArg = fromMentionOrQuote
          ? (args[0] !== undefined ? parseInt(args[0], 10) : 30)
          : (args[1] !== undefined ? parseInt(args[1], 10) : 30);
        const days = Number.isFinite(daysArg) ? Math.max(0, Math.min(365, daysArg)) : 30;

        if (!num || num.length < 7) {
          await sock.sendMessage(from, {
            text:
              `🎟️ *Dar Sub-Bot Premium* _(solo owner principal)_\n\n` +
              `Usa:\n` +
              `• *${usedPrefix}prem <número> [días]*\n` +
              `• *${usedPrefix}prem @usuario [días]*\n` +
              `• Responde a un mensaje del usuario: *${usedPrefix}prem [días]*\n\n` +
              `Ej: *${usedPrefix}prem 50234194295 30*\n` +
              `> Por defecto *30 días*. Usa *0* para permanente.\n` +
              `> Quitar: *${usedPrefix}unsetpremium @usuario*`,
          }, { quoted: msg });
          break;
        }

        markSubBotPremium(num, {
          invite: "OWNER_GRANT",
          linkedBy: sender,
          ...(days > 0 ? { days } : { premiumExpiresAt: null }),
        });
        await reactToMessage(sock, msg, "🔥");
        await sock.sendMessage(from, {
          text: days > 0
            ? `🔥 *${num}* ahora es *premium* por *${days} día(s)*.\n> Otorgado por el owner principal.`
            : `🔥 *${num}* ahora es *premium permanente*.\n> Otorgado por el owner principal.`,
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

        const target = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage
          ? { message: msg.message.extendedTextMessage.contextInfo.quotedMessage, key: msg.key }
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
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }

        const nums = Object.keys(subBots);
        const totalSubs = nums.length;
        const memoryUsedMB = process.memoryUsage().rss / 1024 / 1024;
        const ramPerBot = (memoryUsedMB / (totalSubs + 1)).toFixed(2);

        let report = `*ESTADO DE LA FLOTA — ${settings.bot.name}*\n\n`;
        report += `👑 *Bot principal:* Online\n`;
        report += `📡 *Sub-bots activos:* ${totalSubs}/${MAX_SUBBOTS}\n`;
        report += `💾 *RAM total:* ${memoryUsedMB.toFixed(2)} MB\n`;
        report += `⚡ *RAM aprox. por bot:* ${ramPerBot} MB\n`;

        const ovBots = (settings.subbotOverflow?.bots || []).filter((b) => b.number);
        if (settings.subbotOverflow?.enabled !== false && ovBots.length) {
          report += `🔀 *Desborde:* activo → ${ovBots.map((b) => b.name || b.number).join(", ")}\n`;
        } else if (totalSubs >= MAX_SUBBOTS) {
          report += `⚠️ *Servidor lleno* (sin OVERFLOW_BOTS configurado)\n`;
        }

        if (totalSubs) {
          report += `\n*Lista de sub-bots:*\n`;
          const premCount = nums.filter((n) => (subBots[n]?.premium || isSubBotPremium(n))).length;
          report += `🔥 *Premium:* ${premCount}\n`;
          report += nums.map((n) => {
            const entry = subBots[n] || {};
            const realTag = entry.realNumber && entry.realNumber !== n ? ` — número real: ${entry.realNumber}` : "";
            const premTag = (entry.premium || isSubBotPremium(n)) ? " 🔥 *PREMIUM*" : "";
            return `• wa.me/${n} — ${entry.connected ? "🟢 conectado" : "🟡 vinculando..."}${premTag}${realTag}`;
          }).join("\n");
        } else {
          report += `\n_No hay sub-bots activos actualmente._`;
        }

        await sock.sendMessage(from, { text: report }, { quoted: msg });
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

        const senderIsAdmin = await isAdmin(sock, from, sender, msg);
        if (!senderIsAdmin && !senderIsOwner && !(await isSocketOwner(sock, sender, senderIsOwner, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo los admins del grupo pueden usar este comando." }, { quoted: msg });
          break;
        }

        let who = getMentionedJid(msg) || getQuotedParticipant(msg);
        if (!who && args[0]) {
          const digits = args[0].replace(/[^0-9]/g, "");
          if (digits) who = `${digits}@s.whatsapp.net`;
        }
        if (!who) {
          await sock.sendMessage(from, {
            text: `⚠️ Debes mencionar, responder, o escribir el número del bot que deseas establecer como primario.\nEj: *${settings.prefix}setprimary @521234567890*`,
          }, { quoted: msg });
          break;
        }

        // Si el JID viene como @lid, tratamos de resolverlo al número real
        // (PN) solo para que el mensaje de confirmación muestre una mención
        // "linda". Ya NO es crítico que esto tenga éxito: el filtro en
        // handleMessages() (getBotIdentityRecords) compara por pertenencia a
        // TODAS las identidades conocidas de cada bot, así que funciona
        // igual aunque acá quede guardado el @lid sin resolver.
        let botJid = who;
        if (isLid(who)) {
          const lidDigits = bareNumber(who);
          const knownReal = getBotIdentityMap().get(lidDigits);
          if (knownReal) {
            botJid = `${knownReal}@s.whatsapp.net`;
          } else {
            const metadata = await sock.groupMetadata(from).catch(() => null);
            const pInfo = metadata?.participants?.find((p) => sameJid(p.lid, who) || sameJid(p.jid, who));
            if (pInfo?.id) botJid = pInfo.id;
          }
        }

        const targetNumber = bareNumber(botJid);
        if (getGroupPrimaryBot(from) === targetNumber) {
          await sock.sendMessage(from, { text: `✨ @${targetNumber} ya es el bot primario de este grupo.`, mentions: [botJid] }, { quoted: msg });
          break;
        }

        setGroupPrimaryBot(from, targetNumber);
        await sock.sendMessage(from, {
          text: `⭐ Se estableció a @${targetNumber} como bot primario de este grupo.\n> A partir de ahora, solo ese número procesará comandos aquí (el resto se queda callado).\n> Usa *${settings.prefix}resetprimary* para que todos los bots vuelvan a responder.`,
          mentions: [botJid],
        }, { quoted: msg });
        break;
      }

      case "resetprimary":
      case "resetbot":
      case "resetprimario": {
        if (!isGroup) { await sock.sendMessage(from, { text: "⚠️ Este comando solo puede usarse en grupos." }, { quoted: msg }); break; }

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
        try {
          const userText = args.join(" ").trim();
          const quotedText = getQuotedText(msg);
          const captionOrText = userText || quotedText || "";

          // Si el grupo desde donde se ejecuta el comando existe, notificamos
          // el estado a sus participantes (statusJidList) además de publicarlo.
          let statusJidList;
          if (isGroup) {
            const metadata = await sock.groupMetadata(from).catch(() => null);
            const ownJid = sock.user?.id;
            statusJidList = (metadata?.participants || []).map((p) => p.id).filter((jid) => jid !== ownJid);
          }

          await reactToMessage(sock, msg, "🕒");

          let content;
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
            const buffer = await downloadMediaMessage({ key: msg.key, message: { videoMessage: quotedVideoMessage } }, "buffer", {}, {});
            content = { video: buffer, caption: captionOrText, mimetype: "video/mp4" };
          } else if (captionOrText) {
            content = {
              text: captionOrText,
              backgroundColor: "#25D366",
              font: 1,
            };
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

          await sock.sendMessage(STATUS_JID, content, statusJidList ? { statusJidList } : {});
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
          const _chLink = db.getSettings(getBotId(sock))?.channel_link || NIGHTDRIVE_CHANNEL_LINK;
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
          const textToSend = `*Broadcast del bot*\n\n${args.join(" ")}`;
          // BUG FIX: sock.store no siempre existe; usar el store de Baileys correctamente
          const chatsMap = sock.store?.chats?.all?.() || [];
          const chats = Array.isArray(chatsMap)
            ? chatsMap.map(c => c.id)
            : Object.keys(sock.store?.chats || {});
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
        const isAll = args[0]?.toLowerCase() === "all";
        const groupMetadata = isGroup ? await sock.groupMetadata(from).catch(() => null) : null;
        const groupParticipants = (groupMetadata?.participants || []).map((p) => p.id);
        const mentionedJid = [];
        const lines = { Principal: [], Sub: [] };
        const mainBotId = getBotId(sock);
        if (isAll || groupParticipants.includes(mainBotId)) {
          mentionedJid.push(mainBotId);
          lines.Principal.push(`- [Principal *${getBotShortName(sock)}*] › @${mainBotId.split("@")[0]}`);
        }
        for (const num of Object.keys(subBots)) {
          const entry = subBots[num];
          const realNum = entry?.realNumber || num;
          const jid = `${realNum}@s.whatsapp.net`;
          if (!isAll && !groupParticipants.includes(jid)) continue;
          mentionedJid.push(jid);
          const subName = entry?.sock ? getBotShortName(entry.sock) : "Sub-Bot";
          lines.Sub.push(`- [Sub ${entry?.connected ? "🟢" : "🟡"} *${subName}*] › @${realNum}`);
        }
        const total = 1 + Object.keys(subBots).length;
        const shown = lines.Principal.length + lines.Sub.length;
        let message = `ꕥ Números de Sockets activos *(${total})*\n\n`;
        message += `ੈ❖‧₊˚ Principales › *1*\n`;
        message += `ੈ✿‧₊˚ Subs › *${Object.keys(subBots).length}*\n\n`;
        message += isAll ? `➭ *Lista completa ›* ${shown}\n` : `➭ *Bots en el grupo ›* ${shown}\n`;
        if (lines.Principal.length) message += lines.Principal.join("\n") + "\n";
        if (lines.Sub.length) message += lines.Sub.join("\n") + "\n";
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
        if (!(await requireSocketOwner(sock, sender, senderIsOwner, msg, from))) break;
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
          mediaTarget = { key: msg.key, message: { videoMessage: quotedVideoMessage } };
          mediaMime = quotedVideoMessage.mimetype || "video/mp4";
        } else if (isImage && directMessage?.imageMessage) {
          mediaTarget = msg;
          mediaMime = directMessage.imageMessage.mimetype || "image/jpeg";
        } else if (isVideo && directMessage?.videoMessage) {
          // Incluye GIFs de WhatsApp (llegan como videoMessage + gifPlayback)
          mediaTarget = msg;
          mediaMime = directMessage.videoMessage.mimetype || "video/mp4";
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
            const buffer = await downloadMediaMessage(mediaTarget, "buffer", {}, {});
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
            if (/gif/i.test(mediaMime) || (quotedVideoMessage?.gifPlayback) || (directMessage?.videoMessage?.gifPlayback)) {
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
          mediaTarget = { key: msg.key, message: { videoMessage: quotedVideoMessage } };
        } else if (isVideo && directMessage?.videoMessage) {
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
            inputBuffer = await getBuffer(urlArg, { timeoutMs: 120_000 }).catch(async () => {
              // fallback si getBuffer no está en scope de forma global
              const res = await fetch(urlArg, {
                headers: { "User-Agent": "Mozilla/5.0" },
                signal: AbortSignal.timeout(120000),
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              return Buffer.from(await res.arrayBuffer());
            });
          } else {
            inputBuffer = await downloadMediaMessage(mediaTarget, "buffer", {}, {});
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

      case "restart":
      case "reiniciar": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        await reactToMessage(sock, msg, "♻️");

        // Si el comando se ejecuta desde un sub-bot, solo reiniciamos ESE
        // sub-bot (igual que !reload) en vez de matar el proceso completo,
        // que también tumbaría al bot principal y al resto de sub-bots.
        const restartBotNumber = getBotId(sock).split("@")[0];
        if (subBots[restartBotNumber]) {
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
        // Código de salida distinto de 0: paneles como Pterodactyl
        // suelen interpretar exit(0) como "detención intencional" y NO
        // reinician el proceso solos, mientras que un código != 0 se
        // trata como caída y sí dispara el auto-restart (si el egg lo
        // tiene habilitado). En Railway/PM2 cualquier código reinicia
        // igual, así que este cambio es seguro en ambos casos.
        setTimeout(() => process.exit(1), 1500);
        break;
      }

      // ⚠️ Ejecuta código JavaScript en el proceso del bot. Solo para el owner: equivale a control total del servidor.
      case "exec":
      case "ex":
      case "e": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        const codeText = args.join(" ");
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
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        const shellCmd = args.join(" ");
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
            const res = await fetch(urlArg, {
              headers: { "User-Agent": "Mozilla/5.0" },
              signal: AbortSignal.timeout(30_000),
            });
            if (!res.ok) {
              await sock.sendMessage(from, { text: "No pude descargar ese archivo desde la URL." });
              break;
            }
            sourceBuffer = Buffer.from(await res.arrayBuffer());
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
            if (isVideo && directMessage?.videoMessage) {
              sourceBuffer = await downloadMsgMedia(sock, msg, { videoMessage: directMessage.videoMessage });
            } else {
              sourceBuffer = await downloadMsgMedia(sock, msg, { videoMessage: quotedVideoMessage });
            }
            sourceIsVideo = true;
          } else {
            await sock.sendMessage(from, {
              text: `Envía o responde a una imagen/video/sticker con *${settings.prefix}sticker*, o pega una URL.\nUsa *${settings.prefix}sticker -list* para ver formas y efectos disponibles.`,
            });
            break;
          }

          // Límites WhatsApp para stickers animados
          const STICKER_MAX_SEC = 10;
          const STICKER_MAX_BYTES = 1024 * 1024; // ~1 MB

          if (sourceIsVideo) {
            const vMeta =
              (isVideo && directMessage?.videoMessage) ||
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

          let webpBuffer;
          if (sourceIsAnimatedWebp && effects.length === 0) {
            // Sticker citado sin formas/efectos: se reenvía tal cual (solo se re-etiqueta el EXIF).
            webpBuffer = sourceBuffer;
          } else if (sourceIsAnimatedWebp) {
            const gifBuffer = await convertWebpToGifBuffer(sourceBuffer);
            webpBuffer = await bufferToStickerWithEffects(gifBuffer, { isVideo: true, effects });
          } else {
            webpBuffer = await bufferToStickerWithEffects(sourceBuffer, { isVideo: sourceIsVideo, effects });
          }

          if (!webpBuffer || webpBuffer.length < 100) {
            throw new Error("El sticker generado quedó vacío. Prueba con otra imagen.");
          }

          if (sourceIsVideo && webpBuffer.length > STICKER_MAX_BYTES) {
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

          const { packname, author } = getStickerBranding(sock, sender, msg.pushName);
          const finalBuffer = await writeStickerExif(webpBuffer, customPack || packname, customAuthor || author);

          await sock.sendMessage(from, { sticker: finalBuffer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error creando sticker:", error);
          await sock.sendMessage(from, {
            text: `No pude crear el sticker.\n\n🔧 *Detalle técnico:*\n${String(error?.stderr || error?.message || error).slice(0, 700)}`,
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
            const targetMessage = isVideo ? msg : { key: msg.key, message: { videoMessage: quotedVideoMessage } };
            sourceBuffer = await downloadMediaMessage(targetMessage, "buffer", {}, {});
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
          await sock.sendMessage(from, { text: `☆彡 No pude agregar el sticker.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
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
  const base = (settings.apis.esdeathBase || process.env.ESDEATH_API_BASE || "https://apiowo.vercel.app").replace(/\/$/, "");
  const key = settings.apis.esdeathKey || process.env.ESDEATH_API_KEY || "";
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
  try {
    return await fetchBratFromEsdeath(text, false);
  } catch (error) {
    logError("esdeath brat falló, usando fallback skyzxu:", error);
    const res = await fetch(`https://skyzxu-brat.hf.space/brat?text=${encodeURIComponent(text)}`);
    if (!res.ok) throw new Error(`Ambas APIs de brat fallaron. Último error: ${error.message}`);
    return Buffer.from(await res.arrayBuffer());
  }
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
            text: `No pude crear el sticker brat.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
          await reactToMessage(sock, msg, "🕒");
          let buffer;
          try {
            buffer = await fetchBratFromEsdeath(text, true);
          } catch (e) {
            logError("esdeath bratv falló, usando skyzxu:", e);
            const res = await fetch(`https://skyzxu-brat.hf.space/brat-animated?text=${encodeURIComponent(text)}`);
            if (!res.ok) throw new Error(`La API de bratv respondió con estado ${res.status}`);
            buffer = Buffer.from(await res.arrayBuffer());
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
            text: `No pude crear el video-sticker bratv.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
            text: `No pude mezclar esos emojis.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
            text: `No pude crear el sticker de cita.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
          const metadata = await sock.groupMetadata(from);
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
          `▸ \`${usedPrefix}blowjob\` / \`${usedPrefix}bj\` / \`${usedPrefix}mamar\`\n` +
          `▸ \`${usedPrefix}fuck\` / \`${usedPrefix}coger\`\n` +
          `▸ \`${usedPrefix}anal\` · \`${usedPrefix}spank\` / \`${usedPrefix}nalgada\`\n` +
          `▸ \`${usedPrefix}cum\` / \`${usedPrefix}eyacular\` · \`${usedPrefix}cumshot\` · \`${usedPrefix}cummouth\`\n` +
          `▸ \`${usedPrefix}yuri\` / \`${usedPrefix}tijeras\` · \`${usedPrefix}sixnine\` / \`${usedPrefix}69\`\n` +
          `▸ \`${usedPrefix}boobjob\` / \`${usedPrefix}rusa\` · \`${usedPrefix}footjob\` · \`${usedPrefix}handjob\`\n` +
          `▸ \`${usedPrefix}grope\` · \`${usedPrefix}grabboobs\` · \`${usedPrefix}suckboobs\`\n` +
          `▸ \`${usedPrefix}undress\` / \`${usedPrefix}encuerar\`\n` +
          `▸ \`${usedPrefix}fap\` / \`${usedPrefix}paja\` · \`${usedPrefix}nsfwneko\`\n\n` +
          `*Búsqueda de imágenes:*\n` +
          `▸ \`${usedPrefix}r34\` / \`${usedPrefix}rule34\` \`<tag>\`\n` +
          `▸ \`${usedPrefix}gelbooru\` / \`${usedPrefix}gbooru\` \`<tag>\`\n` +
          `▸ \`${usedPrefix}danbooru\` / \`${usedPrefix}dbooru\` \`<tag>\`\n`;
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
      case "calc":
      case "calculadora":
      case "calcular": {
        const expr = args.join(" ").trim();
        if (!expr) {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}calc 2+2*3*` }, { quoted: msg });
          break;
        }
        try {
          const result = safeCalc(expr);
          await sock.sendMessage(from, {
            text: `🧮 *${expr}* = *${result}*`,
          }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: `❌ ${e.message}` }, { quoted: msg });
        }
        break;
      }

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
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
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
        const text = (args.join(" ") || getQuotedText(msg) || "").trim();
        if (!text) {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}voz Hola mundo*` }, { quoted: msg });
          break;
        }
        try {
          await reactToMessage(sock, msg, "🗣️");
          const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text.slice(0, 180))}&tl=es&client=tw-ob`;
          const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = Buffer.from(await res.arrayBuffer());
          await sock.sendMessage(from, { audio: buf, mimetype: "audio/mpeg", ptt: true }, { quoted: msg });
        } catch (e) {
          logError("voz:", e);
          await sock.sendMessage(from, { text: `❌ No pude generar la voz.\n_${e.message}_` }, { quoted: msg });
        }
        break;
      }

      case "lyrics":
      case "letra":
      case "letras": {
        const q = args.join(" ").trim();
        if (!q) {
          await sock.sendMessage(from, { text: `Usa: *${usedPrefix}lyrics nombre de la canción*` }, { quoted: msg });
          break;
        }
        try {
          await reactToMessage(sock, msg, "📜");
          // lrclib search
          const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
          const sres = await fetch(searchUrl);
          const list = await sres.json();
          if (!Array.isArray(list) || !list.length) {
            await sock.sendMessage(from, { text: "❌ No encontré la letra." }, { quoted: msg });
            break;
          }
          const hit = list[0];
          let lyric = hit.plainLyrics || hit.syncedLyrics || "";
          if (!lyric && hit.id) {
            const dres = await fetch(`https://lrclib.net/api/get/${hit.id}`);
            const det = await dres.json();
            lyric = det.plainLyrics || det.syncedLyrics || "";
          }
          if (!lyric) {
            await sock.sendMessage(from, { text: "❌ Sin letra disponible." }, { quoted: msg });
            break;
          }
          const header = `📜 *${hit.trackName || q}*\n👤 ${hit.artistName || "—"}\n\n`;
          const body = lyric.slice(0, 3500);
          await sock.sendMessage(from, { text: header + body }, { quoted: msg });
        } catch (e) {
          logError("lyrics:", e);
          await sock.sendMessage(from, { text: `❌ Error buscando letra.\n_${e.message}_` }, { quoted: msg });
        }
        break;
      }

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
          text += `> El premium lo otorga solo el *owner principal* con *${settings.prefix}prem <número> [días]*.`;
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
        const { num, fromMentionOrQuote } = await resolveTargetPhone(sock, from, msg, args);
        // Si hay mención/cita, args[0] es días; si no, args[1] es días
        const daysArg = fromMentionOrQuote
          ? (args[0] !== undefined ? parseInt(args[0], 10) : 30)
          : (args[1] !== undefined ? parseInt(args[1], 10) : 30);
        const days = Number.isFinite(daysArg) ? Math.max(0, Math.min(365, daysArg)) : 30;
        if (!num || num.length < 7) {
          await sock.sendMessage(from, {
            text:
              `Usa:\n` +
              `• *${usedPrefix}setpremium <número> [días]*\n` +
              `• *${usedPrefix}setpremium @usuario [días]*\n` +
              `• Responde a un mensaje: *${usedPrefix}setpremium [días]*\n\n` +
              `Ej: *${usedPrefix}setpremium @usuario 30*\n` +
              `> Por defecto: *30 días*. Usa *0* para permanente.`,
          }, { quoted: msg });
          break;
        }
        markSubBotPremium(num, {
          invite: "MANUAL",
          linkedBy: sender,
          ...(days > 0 ? { days } : { premiumExpiresAt: null }),
        });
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
            for (const k of ["premiumExpiresAt", "premiumSince", "premiumInvite", "premiumWarned1", "premiumWarned3", "premiumExpiredNotified"]) {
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

      case "unsetpremium": {
        if (!isMainOwnerOnly(sender, settings, msg)) {
          await sock.sendMessage(from, { text: "🚫 Solo el *owner principal* puede quitar premium." }, { quoted: msg });
          break;
        }
        // Acepta: número escrito, @mención o responder al mensaje del usuario
        const { num } = await resolveTargetPhone(sock, from, msg, args);
        if (!num || num.length < 7) {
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
          const map = typeof loadPremiumSubbots === "function" ? loadPremiumSubbots() : {};
          if (map[num]) {
            delete map[num];
            if (typeof savePremiumSubbots === "function") savePremiumSubbots(map);
          }
          if (subBots[num]) subBots[num].premium = false;
          // BUG FIX: también se limpia la marca persistida; antes solo se apagaba en
          // memoria y, tras un reinicio, isSubBotPremium() la volvía a leer del disco.
          db.setSettings(`${num}@s.whatsapp.net`, "premium", false);
          await sock.sendMessage(from, { text: `✅ Premium quitado de *${num}*.` }, { quoted: msg });
        } catch (e) {
          await sock.sendMessage(from, { text: `❌ ${e.message}` }, { quoted: msg });
        }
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
            settings.bot.ashleyOwnerNumber,
            settings.bot.secondaryOwnerNumber,
            settings.bot.tertiaryOwnerNumber,
            settings.bot.quaternaryOwnerNumber,
            settings.bot.quinaryOwnerNumber,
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
      case "tomp3": {
        try {
          const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
          const videoMsg = quoted?.videoMessage || msg.message?.videoMessage;
          if (!videoMsg) {
            await sock.sendMessage(from, {
              text: `☆ Responde a un *video* con *${usedPrefix}toaudio*`,
            }, { quoted: msg });
            break;
          }
          await reactToMessage(sock, msg, "🎵");
          const target = quoted
            ? {
                key: {
                  remoteJid: msg.key.remoteJid,
                  id: msg.message.extendedTextMessage.contextInfo.stanzaId,
                  fromMe: false,
                  participant: msg.message.extendedTextMessage.contextInfo.participant,
                },
                message: quoted,
              }
            : msg;
          const buffer = await downloadMediaMessage(target, "buffer", {}, {});
          const tempDir = path.join(process.cwd(), "temp_audio");
          if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
          const id = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
          const inPath = path.join(tempDir, `${id}.mp4`);
          const outPath = path.join(tempDir, `${id}.mp3`);
          fs.writeFileSync(inPath, buffer);
          try {
            await runFfmpeg(["-y", "-i", inPath, "-vn", "-acodec", "libmp3lame", "-ar", "44100", "-ac", "2", outPath]);
            const out = fs.readFileSync(outPath);
            await sock.sendMessage(from, { audio: out, mimetype: "audio/mpeg" }, { quoted: msg });
            await reactToMessage(sock, msg, "✅");
          } finally {
            try { fs.unlinkSync(inPath); } catch {}
            try { fs.unlinkSync(outPath); } catch {}
          }
        } catch (error) {
          logError("Error en toaudio:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `❌ No pude extraer el audio.\n_${String(error.message).slice(0, 200)}_` }, { quoted: msg });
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
          const text = args.join(" ").trim();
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
          const textGb = args.join(" ").trim();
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
          const metadata = await sock.groupMetadata(from);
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

          const metadata = await sock.groupMetadata(from);
          const botId = bareNumber(sock.user?.id);
          const targetBase = bareNumber(target);
          const participant = metadata.participants.find((p) => bareNumber(p.id) === targetBase);

          if (targetBase === botId) { await sock.sendMessage(from, { text: "No puedo expulsarme a mí mismo." }); break; }
          if (metadata.owner && bareNumber(metadata.owner) === targetBase) { await sock.sendMessage(from, { text: "No puedo expulsar al creador del grupo." }); break; }
          if (isOwner(target, settings)) { await sock.sendMessage(from, { text: "No puedo expulsar a un owner del bot." }); break; }
          if (participant?.admin && !senderIsOwner) { await sock.sendMessage(from, { text: "No puedo expulsar a otro administrador." }); break; }

          await sock.groupParticipantsUpdate(from, [target], "remove");
          await sock.sendMessage(from, { text: `✅ @${targetBase} fue expulsado del grupo.`, mentions: [target] }, { quoted: msg });
        } catch (error) {
          logError("Error en kick:", error);
          await sock.sendMessage(from, { text: `No pude expulsar al usuario.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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

          const mentionedJids = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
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

          const mentionedJidsD = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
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

          const metadata = await sock.groupMetadata(from);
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
          if (!senderIsAdmin && !senderIsOwner && !senderIsSockOwner) {
            await sock.sendMessage(from, { text: "❌ Solo los admins pueden ascender usuarios." }, { quoted: msg });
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

          const metadata = await sock.groupMetadata(from);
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
          await sock.sendMessage(from, { text: `No pude ascender al usuario.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
        }
        break;
      }

      case "demote":
      case "degradar": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const senderIsAdmin = await isAdmin(sock, from, sender, msg);
          const senderIsSockOwner = await isSocketOwner(sock, sender, senderIsOwner, msg, from);
          if (!senderIsAdmin && !senderIsOwner && !senderIsSockOwner) {
            await sock.sendMessage(from, { text: "❌ Solo los admins pueden degradar usuarios." }, { quoted: msg });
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

          const metadata = await sock.groupMetadata(from);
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
          await sock.sendMessage(from, { text: `No pude degradar al usuario.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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
          await sock.sendMessage(from, { text: `No pude obtener el enlace del grupo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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
          await sock.sendMessage(from, { text: `No pude restablecer el enlace.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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
          await sock.sendMessage(from, { text: `No pude cambiar el nombre del grupo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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
          const newDesc = args.join(" ").trim();
          if (!newDesc) { await sock.sendMessage(from, { text: `Escribe la nueva descripción.\nEj: *${settings.prefix}setgpdesc Bienvenidos al grupo*` }, { quoted: msg }); break; }
          await sock.groupUpdateDescription(from, newDesc);
          await sock.sendMessage(from, { text: "✅ Descripción del grupo actualizada." }, { quoted: msg });
        } catch (error) {
          logError("Error en setgpdesc:", error);
          await sock.sendMessage(from, { text: `No pude cambiar la descripción del grupo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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

          const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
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
          await sock.sendMessage(from, { text: `No pude cambiar la foto del grupo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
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

          const metadata = await sock.groupMetadata(from);
          const mentions = metadata.participants.map((p) => p.id);
          const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
          const userText = args.join(" ").trim();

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
          await sock.sendMessage(from, { text: `No pude ejecutar hidetag.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
        }
        break;
      }

      case "groupinfo":
      case "gp": {
        if (!isGroup) { await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." }); break; }
        try {
          const metadata = await sock.groupMetadata(from);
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
          await sock.sendMessage(from, { text: `No pude obtener la información del grupo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 300)}` });
        }
        break;
      }

      // ── INTELIGENCIA ARTIFICIAL ─────────────────────────────────────────────
      case "qwen":
      case "chatgpt":
      case "esdeath": {
        const qwenSub = (args[0] || "").toLowerCase();
        const qwenUid = qwenUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(qwenSub)) {
          try {
            await resetQwenSession(qwenUid);
            await sock.sendMessage(from, { text: "🧹 Listo, olvidé nuestra conversación anterior con Qwen." }, { quoted: msg });
          } catch (error) {
            logError("Error en qwen reset:", error);
            await sock.sendMessage(from, { text: `❌ No pude reiniciar la sesión.\n_${error.message}_` }, { quoted: msg });
          }
          break;
        }

        const qwenQuestion = (args.join(" ") || getQuotedText(msg)).trim();
        if (!qwenQuestion) {
          await sock.sendMessage(from, {
            text:
              `☆ Usa: *${settings.prefix}qwen <pregunta>* (o responde a un mensaje)\n` +
              `Ejemplo: *${settings.prefix}qwen ¿qué es una API?*\n` +
              `*${settings.prefix}qwen reset* → olvida la conversación anterior.`,
          }, { quoted: msg });
          break;
        }
        await reactToMessage(sock, msg, "🤖");
        try {
          const qwenAnswer = await askQwen(qwenUid, qwenQuestion);
          await sock.sendMessage(from, { text: qwenAnswer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en qwen:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude obtener respuesta de Qwen.\n_${error.message}_`,
          }, { quoted: msg });
        }
        break;
      }

      // !ia / !ai — DeepSeek vía ES-DEATH.API
      case "ia":
      case "ai": {
        const iaSub = (args[0] || "").toLowerCase();
        const iaUid = deepseekUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(iaSub)) {
          try {
            await resetDeepseekSession(iaUid);
            await sock.sendMessage(from, { text: "🧹 Listo, olvidé nuestra conversación anterior (DeepSeek)." }, { quoted: msg });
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
              `🧠 *DeepSeek (IA)*\n\n` +
              `Usa: *${p}ia <pregunta>* (o responde a un mensaje)\n` +
              `*${p}ia reset* → olvida la conversación.\n\n` +
              `Modelo: *DeepSeek* vía ES-DEATH.API.\n` +
              `Sin límites de uso — disponible para todos.\n\n` +
              `_Para ChatGPT (Esdeath): *${p}gpt <pregunta>*_`,
          }, { quoted: msg });
          break;
        }

        const skipIaLimits = shouldSkipFeatureLimits(sock, senderIsOwner);
        let iaLimitCheck = { ok: true, remaining: Infinity, limit: 0, premium: true };
        if (!skipIaLimits) {
          iaLimitCheck = checkDeepseekLimit(iaUid, sock, false);
          if (!iaLimitCheck.ok) {
            await sock.sendMessage(from, { text: iaLimitCheck.reason }, { quoted: msg });
            break;
          }
        }

        await reactToMessage(sock, msg, "🧠");
        try {
          const iaAnswer = await askDeepseek(iaUid, iaQuestion);
          if (!skipIaLimits) consumeDeepseekLimit(iaUid);
          let footer = "";
          if (skipIaLimits) {
            footer = "";
          } else if (iaLimitCheck.premium || iaLimitCheck.limit === 0) {
            footer = `\n\n_DeepSeek · IA ilimitada 🔥_`;
          } else if (iaLimitCheck.remaining > 1) {
            footer = `\n\n_Quedan ${iaLimitCheck.remaining - 1}/${iaLimitCheck.limit} hoy_`;
          } else {
            footer = `\n\n_Último mensaje del día_`;
          }
          const textOut = String(iaAnswer).length > 3800
            ? String(iaAnswer).slice(0, 3800) + "…"
            : String(iaAnswer);
          await sock.sendMessage(from, { text: textOut + footer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en ia (DeepSeek):", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude obtener respuesta de DeepSeek.\n_${error.message}_`,
          }, { quoted: msg });
        }
        break;
      }

      // !gpt — ChatGPT personalizado como Esdeath (creada por Jinn)
      case "gpt": {
        const gptSub = (args[0] || "").toLowerCase();
        const gptUid = iaUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(gptSub)) {
          try {
            await resetIaSession(gptUid);
            await sock.sendMessage(from, { text: "🧹 Listo, olvidé nuestra conversación anterior con Esdeath (GPT)." }, { quoted: msg });
          } catch (error) {
            logError("Error en gpt reset:", error);
            await sock.sendMessage(from, { text: `❌ No pude reiniciar la sesión.\n_${error.message}_` }, { quoted: msg });
          }
          break;
        }

        const gptQuestion = (args.join(" ") || getQuotedText(msg)).trim();
        if (!gptQuestion) {
          const p = settings.prefix;
          await sock.sendMessage(from, {
            text:
              `🤖 *Esdeath (GPT)*\n\n` +
              `Usa: *${p}gpt <pregunta>* (o responde a un mensaje)\n` +
              `*${p}gpt reset* → olvida la conversación.\n\n` +
              `Soy *Esdeath*, creada por *Jinn* (ChatGPT).\n\n` +
              `Sin límites de uso — disponible para todos.\n\n` +
              `_Para DeepSeek: *${p}ia <pregunta>*_`,
          }, { quoted: msg });
          break;
        }

        const skipGptLimits = shouldSkipFeatureLimits(sock, senderIsOwner);
        let gptLimitCheck = { ok: true, remaining: Infinity, limit: 0, premium: true };
        if (!skipGptLimits) {
          gptLimitCheck = checkIaLimit(gptUid, sock, false);
          if (!gptLimitCheck.ok) {
            await sock.sendMessage(from, { text: gptLimitCheck.reason }, { quoted: msg });
            break;
          }
        }

        await reactToMessage(sock, msg, "🤖");
        try {
          const gptAnswer = await askIa(gptUid, gptQuestion);
          if (!skipGptLimits) consumeIaLimit(gptUid);
          let footer = "";
          if (skipGptLimits) {
            footer = "";
          } else if (gptLimitCheck.premium || gptLimitCheck.limit === 0) {
            footer = `\n\n_GPT · IA ilimitada 🔥_`;
          } else if (gptLimitCheck.remaining > 1) {
            footer = `\n\n_Quedan ${gptLimitCheck.remaining - 1}/${gptLimitCheck.limit} hoy_`;
          } else {
            footer = `\n\n_Último mensaje del día_`;
          }
          const textOut = String(gptAnswer).length > 3800
            ? String(gptAnswer).slice(0, 3800) + "…"
            : String(gptAnswer);
          await sock.sendMessage(from, { text: textOut + footer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en gpt:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude obtener respuesta de Esdeath (GPT).\n_${error.message}_`,
          }, { quoted: msg });
        }
        break;
      }

      // !deepseek — DeepSeek (mismo backend que !ia)
      case "deepseek": {
        const dsSub = (args[0] || "").toLowerCase();
        const dsUid = deepseekUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(dsSub)) {
          try {
            await resetDeepseekSession(dsUid);
            await sock.sendMessage(from, { text: "🧹 Listo, olvidé nuestra conversación anterior con DeepSeek." }, { quoted: msg });
          } catch (error) {
            logError("Error en deepseek reset:", error);
            await sock.sendMessage(from, { text: `❌ No pude reiniciar la sesión.\n_${error.message}_` }, { quoted: msg });
          }
          break;
        }

        const dsQuestion = (args.join(" ") || getQuotedText(msg)).trim();
        if (!dsQuestion) {
          const p = settings.prefix;
          await sock.sendMessage(from, {
            text:
              `🧠 *DeepSeek*\n\n` +
              `Usa: *${p}deepseek <pregunta>* (o responde a un mensaje)\n` +
              `*${p}deepseek reset* → olvida la conversación.\n\n` +
              `Sin límites de uso — disponible para todos.`,
          }, { quoted: msg });
          break;
        }

        const skipDsLimits = shouldSkipFeatureLimits(sock, senderIsOwner);
        let dsLimitCheck = { ok: true, remaining: Infinity, limit: 0, premium: true };
        if (!skipDsLimits) {
          dsLimitCheck = checkDeepseekLimit(dsUid, sock, false);
          if (!dsLimitCheck.ok) {
            await sock.sendMessage(from, { text: dsLimitCheck.reason }, { quoted: msg });
            break;
          }
        }

        await reactToMessage(sock, msg, "🧠");
        try {
          const dsAnswer = await askDeepseek(dsUid, dsQuestion);
          if (!skipDsLimits) consumeDeepseekLimit(dsUid);
          let footer = "";
          if (skipDsLimits) {
            footer = "";
          } else if (dsLimitCheck.premium || dsLimitCheck.limit === 0) {
            footer = `\n\n_DeepSeek ilimitado 🔥_`;
          } else if (dsLimitCheck.remaining > 1) {
            footer = `\n\n_Quedan ${dsLimitCheck.remaining - 1}/${dsLimitCheck.limit} hoy_`;
          } else {
            footer = `\n\n_Último mensaje del día_`;
          }
          const textOut = String(dsAnswer).length > 3800
            ? String(dsAnswer).slice(0, 3800) + "…"
            : String(dsAnswer);
          await sock.sendMessage(from, { text: textOut + footer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en deepseek:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude obtener respuesta de DeepSeek.\n_${error.message}_`,
          }, { quoted: msg });
        }
        break;
      }

      // !gemini — Gemini vía Alyacore
      case "gemini": {
        const gmSub = (args[0] || "").toLowerCase();
        const gmUid = geminiUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(gmSub)) {
          try {
            await resetGeminiSession(gmUid);
            await sock.sendMessage(from, { text: "🧹 Listo, olvidé nuestra conversación anterior con Gemini." }, { quoted: msg });
          } catch (error) {
            logError("Error en gemini reset:", error);
            await sock.sendMessage(from, { text: `❌ No pude reiniciar la sesión.\n_${error.message}_` }, { quoted: msg });
          }
          break;
        }

        const gmQuestion = (args.join(" ") || getQuotedText(msg)).trim();
        if (!gmQuestion) {
          const p = settings.prefix;
          await sock.sendMessage(from, {
            text:
              `✨ *Gemini*\n\n` +
              `Usa: *${p}gemini <pregunta>* (o responde a un mensaje)\n` +
              `*${p}gemini reset* → olvida la conversación.\n\n` +
              `Sin límites de uso — disponible para todos.`,
          }, { quoted: msg });
          break;
        }

        const skipGmLimits = shouldSkipFeatureLimits(sock, senderIsOwner);
        let gmLimitCheck = { ok: true, remaining: Infinity, limit: 0, premium: true };
        if (!skipGmLimits) {
          gmLimitCheck = checkGeminiLimit(gmUid, sock, false);
          if (!gmLimitCheck.ok) {
            await sock.sendMessage(from, { text: gmLimitCheck.reason }, { quoted: msg });
            break;
          }
        }

        await reactToMessage(sock, msg, "✨");
        try {
          const gmAnswer = await askGemini(gmUid, gmQuestion);
          if (!skipGmLimits) consumeGeminiLimit(gmUid);
          let footer = "";
          if (skipGmLimits) {
            footer = "";
          } else if (gmLimitCheck.premium || gmLimitCheck.limit === 0) {
            footer = `\n\n_Gemini ilimitado 🔥_`;
          } else if (gmLimitCheck.remaining > 1) {
            footer = `\n\n_Quedan ${gmLimitCheck.remaining - 1}/${gmLimitCheck.limit} hoy_`;
          } else {
            footer = `\n\n_Último mensaje del día_`;
          }
          const textOut = String(gmAnswer).length > 3800
            ? String(gmAnswer).slice(0, 3800) + "…"
            : String(gmAnswer);
          await sock.sendMessage(from, { text: textOut + footer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en gemini:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude obtener respuesta de Gemini.\n_${error.message}_`,
          }, { quoted: msg });
        }
        break;
      }

      // !phin / !dphn / !dolphin — Dolphin (mismos límites que !ia; !p es ping)
      case "phin":
      case "dphn":
      case "dolphin": {
        const dphnSub = (args[0] || "").toLowerCase();
        const dphnUid = dphnUserId(sender, from);
        if (["reset", "clear", "olvidar", "limpiar"].includes(dphnSub)) {
          try {
            await resetDphnSession(dphnUid);
            await sock.sendMessage(from, { text: "🧹 Listo, olvidé nuestra conversación anterior con Dolphin." }, { quoted: msg });
          } catch (error) {
            logError("Error en dphn reset:", error);
            await sock.sendMessage(from, { text: `❌ No pude reiniciar la sesión.\n_${error.message}_` }, { quoted: msg });
          }
          break;
        }

        const dphnQuestion = (args.join(" ") || getQuotedText(msg)).trim();
        if (!dphnQuestion) {
          const pfx = settings.prefix;
          await sock.sendMessage(from, {
            text:
              `🐬 *Dolphin*\n\n` +
              `Usa: *${pfx}phin <pregunta>* (o responde a un mensaje)\n` +
              `También: *${pfx}dphn* / *${pfx}dolphin*\n` +
              `*${pfx}phin reset* → olvida la conversación.\n\n` +
              `Sin límites de uso — disponible para todos.`,
          }, { quoted: msg });
          break;
        }

        const skipDphnLimits = shouldSkipFeatureLimits(sock, senderIsOwner);
        let dphnLimit = { ok: true, remaining: Infinity, limit: 0, premium: true };
        if (!skipDphnLimits) {
          dphnLimit = checkDphnLimit(dphnUid, sock, false);
          if (!dphnLimit.ok) {
            await sock.sendMessage(from, { text: dphnLimit.reason }, { quoted: msg });
            break;
          }
        }

        await reactToMessage(sock, msg, "🐬");
        try {
          const dphnAnswer = await askDphn(dphnUid, dphnQuestion);
          if (!skipDphnLimits) consumeDphnLimit(dphnUid);
          let footer = "";
          if (skipDphnLimits) {
            footer = "";
          } else if (dphnLimit.premium || dphnLimit.limit === 0) {
            footer = `\n\n_Dolphin ilimitado 🔥_`;
          } else if (dphnLimit.remaining > 1) {
            footer = `\n\n_Quedan ${dphnLimit.remaining - 1}/${dphnLimit.limit} usos hoy_`;
          } else {
            footer = `\n\n_Último uso del día (${dphnLimit.limit}/${dphnLimit.limit})_`;
          }
          const textOut =
            String(dphnAnswer).length > 3800
              ? String(dphnAnswer).slice(0, 3800) + "…"
              : String(dphnAnswer);
          await sock.sendMessage(from, { text: textOut + footer }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en dphn:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `❌ No pude obtener respuesta de Dolphin.\n_${error.message}_`,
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
            text: "🪄 Generando con OptiShield… Puede tardar un momento.",
          }, { quoted: msg });
          const { images, answer } = await generateOrEditImage(qwenUserId(sender, from), genPrompt, null);
          const caption = (answer ? `${answer}\n\n` : "") + "🪄 *Imagen generada (OptiShield)*";
          for (const imgUrl of images) {
            await sock.sendMessage(from, { image: { url: imgUrl }, caption }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en imaginar:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude generar la imagen.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 1500)}`,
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
        try {
          await sock.sendMessage(from, {
            text: "🪄 Editando con OptiShield… Un momento.",
          }, { quoted: msg });
          const editBuffer = await downloadMediaMessage(editTarget, "buffer", {}, {});
          const editImageDataUri = `data:${editMimetype};base64,${editBuffer.toString("base64")}`;
          const { images, answer } = await generateOrEditImage(qwenUserId(sender, from), editPrompt, editImageDataUri);
          const caption = (answer ? `${answer}\n\n` : "") + "🪄 *Imagen editada (OptiShield)*";
          for (const imgUrl of images) {
            await sock.sendMessage(from, { image: { url: imgUrl }, caption }, { quoted: msg });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en editar:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude editar la imagen.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 1500)}`,
          }, { quoted: msg });
        }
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
            text: `☆彡 No pude aplicar *${command}*.\n\n🔧 ${String(error.message).slice(0, 800)}`,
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
          const meta = await sock.groupMetadata(from);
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
      case "dados":
        await cmdDados(sock, msg, from, args);
        break;
      case "gay":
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
        // Medidor libre: cualquier texto al azar (pedido por Ashley).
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
      case "topmensajes":
      case "topmsgcount":
      case "topmessages":
        await handleMessageTop(sock, from, msg, args);
        break;

      // ── QR (portado de Monkey-D-Luffy-Bot-MD) ──────────────────────────────────
      case "qr":
        await handleQrGenerate(sock, from, msg, args.join(" "));
        break;

      // ── Cierre programado de grupo (portado de Monkey-D-Luffy-Bot-MD) ──────────
      case "closet":
        await handleCloset(sock, from, msg, sender, senderIsOwner, args[0]);
        break;

      case "tiktoksearch":
      case "ttsearch":
      case "tts":
        await handleTiktokSearch(sock, from, msg, args.join(" "));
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
      case "clima":
        await handleOptishieldClima(sock, from, msg, args.join(" "));
        break;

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
        const target = getMentionedJid(msg);
        // BUG FIX: la cantidad puede venir en args[0] si no hay @ como arg[0]
        const amount = args.find(a => !a.startsWith("@")) || args[1] || args[0];
        await cmdGiveCoins(sock, from, sender, target, amount);
        break;
      }

      case "setcoins":
      case "setmoney":
      case "setbalance": {
        // Jinn (owner principal) y Ashley — mismos permisos.
        // isJinnOrAshley resuelve @lid vía metadata del grupo.
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner principal* y *Ashley* pueden usar este comando.",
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
        // Owner principal (Jinn) y Ashley — reinicia billetera + banco de un usuario a 0.
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner principal* y *Ashley* pueden usar este comando.",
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
        // Solo Jinn / Ashley — el bot deja de responder a esa persona (global).
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner principal* y *Ashley* pueden bloquear usuarios.",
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
          settings.bot.ashleyOwnerNumber,
        ].filter(Boolean).map((n) => bareNumber(n));
        if (protectedOwners.includes(blockNum)) {
          await sock.sendMessage(from, {
            text: "❌ No puedes bloquear al *owner principal* ni a *Ashley*.",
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
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner principal* y *Ashley* pueden desbloquear usuarios.",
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
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, {
            text: "❌ Solo el *owner principal* y *Ashley* pueden ver la lista de bloqueados.",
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
        await cmdCobrar(sock, from, sender);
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

      case "akinator":
      case "aki":
        await cmdAkinator(sock, from, sender, msg);
        break;

      case "akistop":
      case "akinatorstop":
        await cmdAkinatorStop(sock, from, sender, msg);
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
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo *Jinn* y *Ashley* pueden darse un Pokémon a elección." }, { quoted: msg });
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

      // Forzar personaje del próximo !rw / !waifu / !neko (Jinn + Ashley)
      case "setrw":
      case "forzerw":
      case "forzaroll": {
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo *Jinn* y *Ashley* pueden forzar el personaje del roll." }, { quoted: msg });
          break;
        }
        await cmdSetRw(sock, msg, from, args);
        break;
      }

      case "clearrw":
      case "quitarrw": {
        if (!(await isJinnOrAshley(sock, sender, settings, msg, from))) {
          await sock.sendMessage(from, { text: "❌ Solo *Jinn* y *Ashley* pueden quitar el forzado." }, { quoted: msg });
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
        await cmdAfk(sock, msg, sender, from, args);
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
        await cmdWordChain(sock, from, msg, args);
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
        const mention = getMentionedJid(msg);
        await cmdMarry(sock, msg, sender, from, mention);
        break;
      }

      case "divorce":
      case "divorciarse":
        await cmdDivorce(sock, msg, sender, from);
        break;

      // ── !ship <@user1> <@user2> — calculadora de amor entre dos personas.
      // El porcentaje es determinístico (hash del par de JIDs, sin importar
      // el orden en que se mencionen), así el resultado es siempre el mismo
      // para ese par. PORTADO de Naufrabot-base.
      case "ship": {
        if (!isGroup) { await sock.sendMessage(from, { text: "💞 Este comando solo funciona en grupos." }); break; }
        const shipMentions = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        if (shipMentions.length < 2) {
          await sock.sendMessage(from, { text: `💞 Menciona a dos personas para calcular su *nivel de amor*.\nEj: *${usedPrefix}ship @user1 @user2*` });
          break;
        }
        try {
          const [user1, user2] = shipMentions;
          const pairKey = [bareNumber(user1), bareNumber(user2)].sort().join("+");
          let hash = 0;
          for (let i = 0; i < pairKey.length; i++) hash = (hash * 31 + pairKey.charCodeAt(i)) >>> 0;
          const loveRate = hash % 100 + 1;

          const corazon = loveRate >= 80 ? "💞" : loveRate >= 50 ? "💘" : loveRate >= 25 ? "💔" : "🥀";
          const barLength = 10;
          const filled = Math.round((loveRate / 100) * barLength);
          const bar = "🩷".repeat(filled) + "🤍".repeat(barLength - filled);

          let fotoUser1;
          try { fotoUser1 = await sock.profilePictureUrl(user1, "image"); } catch { fotoUser1 = null; }

          const captionShip =
            `${corazon} *CALCULADORA DE AMOR* ${corazon}\n\n` +
            `@${user1.split("@")[0]} 💖 @${user2.split("@")[0]}\n\n` +
            `${bar}\n` +
            `*${loveRate}% de compatibilidad*`;

          if (fotoUser1) {
            await sock.sendMessage(from, { image: { url: fotoUser1 }, caption: captionShip, mentions: [user1, user2] }, { quoted: msg });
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
          const res = await fetch(urlArg, { headers: { "User-Agent": "Mozilla/5.0" } });
          const contentType = res.headers.get("content-type") || "";
          const contentLength = parseInt(res.headers.get("content-length") || "0", 10);
          if (contentLength > 60 * 1024 * 1024) {
            await reactToMessage(sock, msg, "❌");
            await sock.sendMessage(from, {
              text: `☆彡 El archivo es demasiado grande (${(contentLength / 1024 / 1024).toFixed(1)} MB).`,
            });
            break;
          }
          if (/text|json|xml/i.test(contentType)) {
            const raw = await res.text();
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
            const buffer = Buffer.from(await res.arrayBuffer());
            await sock.sendMessage(from, {
              document: buffer,
              fileName: `archivo_${Date.now()}`,
              mimetype: contentType || "application/octet-stream",
            });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en get:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude realizar la solicitud.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
            text: `☆彡 No pude obtener la foto de perfil.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
          const zipHead = await fetch(`https://api.github.com/repos/${owner}/${repoName}/zipball`, { method: "HEAD" }).catch(() => null);
          const zipLength = parseInt(zipHead?.headers?.get("content-length") || "0", 10);
          if (!zipLength || zipLength < 90 * 1024 * 1024) {
            const zipRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}/zipball`);
            if (zipRes.ok) {
              const zipBuffer = Buffer.from(await zipRes.arrayBuffer());
              await sock.sendMessage(from, { document: zipBuffer, fileName: `${repoName}.zip`, mimetype: "application/zip" });
            }
          } else {
            await sock.sendMessage(from, { text: "☆彡 El repositorio es demasiado grande para enviarlo como archivo." });
          }
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en gitclone:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude obtener el repositorio.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
          const ctx = msg.message?.extendedTextMessage?.contextInfo
            || msg.message?.imageMessage?.contextInfo
            || msg.message?.videoMessage?.contextInfo
            || msg.message?.buttonsResponseMessage?.contextInfo
            || null;

          const quotedRaw = ctx?.quotedMessage || null;
          if (!quotedRaw) {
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

          const isViewOnceWrapper = Boolean(
            quotedRaw.viewOnceMessage ||
            quotedRaw.viewOnceMessageV2 ||
            quotedRaw.viewOnceMessageV2Extension
          );
          const real = unwrapViewOnce(quotedRaw);
          const mediaHasViewOnceFlag = Boolean(
            real?.imageMessage?.viewOnce ||
            real?.videoMessage?.viewOnce ||
            real?.audioMessage?.viewOnce
          );

          if (!isViewOnceWrapper && !mediaHasViewOnceFlag) {
            await sock.sendMessage(from, {
              text:
                `┊ ⚠️ Solo puedo revelar mensajes de\n` +
                `┊ *ver una vez* (foto, video o audio).\n` +
                `┊ Ese mensaje no es de una sola vista.`,
            }, { quoted: msg });
            break;
          }

          let type = null;
          if (real?.imageMessage) type = "imageMessage";
          else if (real?.videoMessage) type = "videoMessage";
          else if (real?.audioMessage) type = "audioMessage";

          if (!type) {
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
            id: ctx?.stanzaId || msg.key?.id,
            fromMe: Boolean(ctx?.participant ? false : msg.key?.fromMe),
            participant: ctx?.participant || undefined,
          };

          const mediaNode = real[type];
          let buffer = null;
          const attempts = [
            { key: mediaKey, message: { [type]: mediaNode } },
            { key: mediaKey, message: quotedRaw },
            { key: msg.key, message: { [type]: mediaNode } },
          ];

          let lastErr = null;
          for (const target of attempts) {
            try {
              buffer = await downloadMediaMessage(target, "buffer", {}, {
                reuploadRequest: sock.updateMediaMessage,
                logger: pino({ level: "silent" }),
              });
              if (buffer && buffer.length > 100) break;
            } catch (e) {
              lastErr = e;
              buffer = null;
            }
          }

          if (!buffer || buffer.length < 100) {
            throw lastErr || new Error("No se pudo descargar el media (posiblemente ya fue visto o expiró).");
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
              `🔧 ${String(error?.message || error).slice(0, 300)}`,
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
            text: `☆彡 No pude traducir el texto.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
          else if (isVideo) { targetMessage = msg; mimetype = directMessage.videoMessage.mimetype; }
          else if (quotedVideo) { targetMessage = { key: msg.key, message: { videoMessage: quotedVideoMessage } }; mimetype = quotedVideoMessage.mimetype; }
          else if (stickerMsgTourl) { targetMessage = { key: msg.key, message: { stickerMessage: stickerMsgTourl } }; mimetype = stickerMsgTourl.mimetype || "image/webp"; }
          else {
            await sock.sendMessage(from, { text: `☆ Responde a una imagen, video o sticker con *${settings.prefix}tourl*.` });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const buffer = await downloadMediaMessage(targetMessage, "buffer", {}, {});
          const ext = (mimetype || "application/octet-stream").split("/")[1]?.split(";")[0] || "bin";
          // Usa el uploader multi-host (uguu → 0x0 → catbox → stellar) en vez de solo uguu.se
          const url = await uploadBufferToUguu(buffer, mimetype, ext);
          const sizeKb = (buffer.length / 1024).toFixed(1);
          await sock.sendMessage(from, {
            text: `🔗 *Portal invocado* (temporal, ~3h)\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n☆ URL ⋆ ${url}\n☆ Tipo ⋆ ${mimetype}\n☆ Peso ⋆ ${sizeKb} KB`,
          }, { quoted: msg });
          await reactToMessage(sock, msg, "✅");
        } catch (error) {
          logError("Error en tourl:", error);
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, {
            text: `☆彡 No pude subir el archivo.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
          await sock.sendMessage(from, { text: `☆彡 No pude procesar esa imagen.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` }, { quoted: msg });
        }
        break;
      }

      case "shazam":
      case "whatmusic": {
        await handleShazam(sock, from, msg);
        break;
      }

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
            targetMessage = { key: msg.key, message: { videoMessage: quotedVideoMessage } };
          } else {
            await sock.sendMessage(from, { text: `☆ Responde a un video (o envíalo junto al comando) con *${settings.prefix}pvt* para convertirlo en nota de video.` });
            break;
          }
          await reactToMessage(sock, msg, "🕒");
          const videoBuffer = await downloadMediaMessage(targetMessage, "buffer", {}, {});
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
          await sock.sendMessage(from, { text: `☆彡 No pude convertir el video a nota.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}` });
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
          const reportQuotedCtx = directMessage?.extendedTextMessage?.contextInfo;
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
          const origen = isGroup ? `Grupo: "${groupName}"` : "Chat privado";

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

          if (reportQuotedCtx?.stanzaId) {
            await sock.sendMessage(reportGroupJid, {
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

          await sock.sendMessage(reportGroupJid, { text: reportBody, mentions: [`${senderNum}@s.whatsapp.net`] });
          await reactToMessage(sock, msg, "✅");
          await sock.sendMessage(from, { text: "✅ Tu reporte fue enviado al equipo de staff. ¡Gracias!" });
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
          const quotedAudioMessage = unwrapViewOnce(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage)?.audioMessage || null;
          const userText = args.join(" ").trim();
          const quotedText = getQuotedText(msg);
          const textToSend = userText || quotedText;

          let groupMentions = [];
          if (isGroup && textToSend) {
            const metadata = await sock.groupMetadata(from).catch(() => null);
            const participants = metadata?.participants || [];
            groupMentions = participants.map((p) => p.id).filter((jid) => textToSend.includes(bareNumber(jid)));
          }

          await reactToMessage(sock, msg, "🕒");

          if (quotedImage) {
            const buffer = await downloadMediaMessage({ key: msg.key, message: { imageMessage: quotedImageMessage } }, "buffer", {}, {});
            await sock.sendMessage(from, { image: buffer, caption: textToSend || quotedImageMessage.caption || "", mentions: groupMentions });
          } else if (quotedVideo) {
            const buffer = await downloadMediaMessage({ key: msg.key, message: { videoMessage: quotedVideoMessage } }, "buffer", {}, {});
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
            text: `☆彡 No pude repetir ese mensaje.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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

      case "toimg":
      case "toimage": {
        try {
          const stickerMsgToimg = getQuotedStickerMessage(msg);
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
              `☆ No pude convertir el sticker.\n\n` +
              `🔧 *Detalle técnico:*\n${String(error?.message || error).slice(0, 500)}`,
          }, { quoted: msg });
        }
        break;

      }
// Detecta el tipo real de una imagen por sus primeros bytes (magic numbers),
// en vez de confiar solo en el mimetype que reporta WhatsApp — así un
// archivo mal etiquetado falla acá con un mensaje claro, en vez de fallar
// más adelante en la API externa con un error críptico.
// (Tomado de YukiBot-MD, que usa file-type; acá se hace a mano para no
// sumar una dependencia nueva.)
function sniffImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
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
                `• ${settings.prefix}hd → Automático\n` +
                `• ${settings.prefix}hd 1 → EvoGB\n` +
                `• ${settings.prefix}hd 2 → StellarWA`,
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
            text: `☆彡 No pude mejorar la imagen.\n\n🔧 *Detalle técnico:*\n${String(error.message).slice(0, 400)}`,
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
      case "saveplugin": {
        if (!senderIsOwner) { await sock.sendMessage(from, { text: "Este comando es solo para owners." }); break; }
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const codigo = quoted?.conversation || quoted?.extendedTextMessage?.text;
        if (!codigo) {
          await sock.sendMessage(from, { text: "⚠️ Debes responder al mensaje que contiene el código del plugin (CommonJS: module.exports = { name, ownerOnly, async run(ctx) {...} })." });
          break;
        }
        if (!args[0]) {
          await sock.sendMessage(from, { text: `Uso: responde al código y escribe *${usedPrefix}saveplugin nombre.js*` });
          break;
        }
        let fileName = args[0].replace(/\.\.\//g, "").replace(/\//g, "_");
        if (!fileName.endsWith(".js")) fileName += ".js";
        const targetPath = path.join(PLUGINS_DIR, fileName);
        try {
          fs.writeFileSync(targetPath, codigo, "utf8");
          loadPlugins();
          await reactToMessage(sock, msg, "✅");
          await sock.sendMessage(from, { text: `✅ Plugin guardado y cargado: *plugins/${fileName}*` });
        } catch (error) {
          await reactToMessage(sock, msg, "❌");
          await sock.sendMessage(from, { text: `❌ Error guardando el plugin: ${error.message}` });
        }
        break;
      }

      default: {
        // Comandos cargados dinámicamente desde /plugins
        const plugin = pluginCommands.get(command);
        if (plugin) {
          if (plugin.ownerOnly && !senderIsOwner) {
            await sock.sendMessage(from, { text: "Este comando es solo para owners." });
            break;
          }
          try {
            await plugin.run({
              sock, msg, from, sender, args, text: args.join(" "),
              settings, economy, isOwner: senderIsOwner, usedPrefix, command,
              reply: (content) => sock.sendMessage(from, content, { quoted: msg }),
              react: (emoji) => reactToMessage(sock, msg, emoji),
            });
          } catch (error) {
            logError(`Error en plugin "${command}":`, error);
            await sock.sendMessage(from, { text: `❌ Error en el plugin: ${String(error?.message || error).slice(0, 400)}` });
          }
          break;
        }
        // BUG FIX: no responder "comando desconocido" a mensajes normales
        // Solo responder si el body claramente tenía el prefijo
        await sock.sendMessage(from, {
          text: `❓ Comando desconocido. Usa *${settings.prefix}help* para ver los comandos disponibles.`,
        });
        break;
      }
    }
    } catch (error) {
      // Cualquier comando que explote (API caída, media corrupta, lo que sea)
      // termina aquí en vez de matar el proceso o el listener de mensajes.
      logError(`❌ Error no capturado en comando "${command}" (${from}):`, error);
      try {
        await reactToMessage(sock, msg, "❌");
      } catch {}
      try {
        await sock.sendMessage(from, {
          text:
            `☆彡 Ocurrió un error al ejecutar *${settings.prefix}${command}*, pero el bot sigue en pie.\n\n` +
            `🔧 *Detalle técnico:*\n${String(error?.message || error).slice(0, 400)}`,
        }, { quoted: msg }).catch(() => {});
      } catch {}
    }
}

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
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.warn(`Señal ${signal} recibida — cerrando sockets antes de salir (redeploy/reinicio)...`);

  for (const phoneNumber of Object.keys(subBots)) {
    try { subBots[phoneNumber].sock.end(undefined); } catch {}
  }
  try { if (mainSock) mainSock.end(undefined); } catch {}

  // Pequeño margen para que terminen de volcarse a disco las últimas
  // escrituras de creds.json (saveCreds) antes de que el proceso muera.
  setTimeout(() => process.exit(0), 1200);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

module.exports = { startBot };
