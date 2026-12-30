/**
 * lib/improvements.js — Mejoras: anti-delete, recordatorios, anti-spam
 * Pensado para Esdeath / Esdeath bot.
 */

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(process.cwd(), process.env.DATA_DIR || "data");

// ════════════════════════════════════════════════════════════
//   ANTI-DELETE — cache reciente de mensajes + recuperación
// ════════════════════════════════════════════════════════════
const MSG_CACHE_MAX = 400; // por chat
const MSG_CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
/** @type {Map<string, Map<string, object>>} chatJid -> msgId -> snapshot */
const msgCache = new Map();

function cacheMessage(msg) {
  try {
    if (!msg?.key?.id || !msg?.key?.remoteJid) return;
    if (msg.key.fromMe) return; // no cachear mensajes del bot
    const chat = msg.key.remoteJid;
    const id = msg.key.id;
    if (!msgCache.has(chat)) msgCache.set(chat, new Map());
    const map = msgCache.get(chat);
    const text =
      msg.message?.conversation ||
      msg.message?.extendedTextMessage?.text ||
      msg.message?.imageMessage?.caption ||
      msg.message?.videoMessage?.caption ||
      msg.message?.documentMessage?.caption ||
      null;
    const hasImage = Boolean(msg.message?.imageMessage);
    const hasVideo = Boolean(msg.message?.videoMessage);
    const hasAudio = Boolean(msg.message?.audioMessage);
    const hasSticker = Boolean(msg.message?.stickerMessage);
    const hasDoc = Boolean(msg.message?.documentMessage);
    map.set(id, {
      id,
      chat,
      sender: msg.key.participant || msg.key.remoteJid,
      text,
      hasImage,
      hasVideo,
      hasAudio,
      hasSticker,
      hasDoc,
      ts: Date.now(),
      pushName: msg.pushName || null,
    });
    // Podar viejos
    if (map.size > MSG_CACHE_MAX) {
      const oldest = [...map.entries()].sort((a, b) => a[1].ts - b[1].ts);
      for (let i = 0; i < oldest.length - MSG_CACHE_MAX; i++) map.delete(oldest[i][0]);
    }
    const now = Date.now();
    for (const [k, v] of map) {
      if (now - v.ts > MSG_CACHE_TTL_MS) map.delete(k);
    }
  } catch (_) {}
}

function getCachedMessage(chat, id) {
  return msgCache.get(chat)?.get(id) || null;
}

/**
 * Activa/desactiva anti-delete por grupo.
 * settings guardados en db vía callback (main.js pasa db).
 */
function isAntiDeleteOn(db, groupJid) {
  try {
    return Boolean((db.getSettings(groupJid) || {}).antiDelete);
  } catch {
    return false;
  }
}

function setAntiDelete(db, groupJid, on) {
  db.setSettings(groupJid, "antiDelete", Boolean(on));
  return Boolean(on);
}

/**
 * Handler de messages.update — detecta revoke y reenvía snapshot.
 * Llamar desde sock.ev.on("messages.update", ...)
 * v2.6.62 · opts.isGroupLocked(sock, chat): un sub-bot opt-in apagado
 * en el grupo no debe actuar ahí ni siquiera reenviando borrados.
 * v2.6.63 · opts.isBotOff(sock, chat): con !bot off en el grupo el bot
 * está apagado ahí (también el principal): no reenvía borrados.
 */
const __antiDeleteClaim = require("./messageGuard").createClaim(30 * 60_000);
async function handleAntiDelete(sock, updates, db, opts = {}) {
  if (!Array.isArray(updates)) return;
  for (const u of updates) {
    try {
      const key = u?.key;
      const update = u?.update;
      if (!key?.id || !key?.remoteJid) continue;
      // protocolMessage type 0 = REVOKE
      const proto = update?.message?.protocolMessage;
      const isRevoke =
        proto?.type === 0 ||
        proto?.type === "REVOKE" ||
        update?.messageStubType === 1 || // REVOKE stub
        (update && update.message === null && update.status === undefined && key.fromMe === false);

      if (!isRevoke && !(proto && (proto.type === 0 || proto.type === "REVOKE"))) continue;

      const chat = key.remoteJid;
      if (!chat.endsWith("@g.us")) continue; // solo grupos
      if (opts.isGroupLocked?.(sock, chat)) continue; // sub opt-in apagado aquí
      if (opts.isBotOff?.(sock, chat)) continue; // !bot off: bot apagado en el grupo
      if (!isAntiDeleteOn(db, chat)) continue;

      const cached = getCachedMessage(chat, key.id);
      if (!cached) continue;
      // Un solo aviso por borrado: cada socket del grupo recibe el mismo
      // revoke y WhatsApp puede reentregarlo al reconectar.
      if (!__antiDeleteClaim(`${chat}|${key.id}`)) continue;

      const who = cached.sender || key.participant || "desconocido";
      const tag = `@${String(who).split("@")[0]}`;
      let tipo = "texto";
      if (cached.hasImage) tipo = "imagen";
      else if (cached.hasVideo) tipo = "video";
      else if (cached.hasAudio) tipo = "audio";
      else if (cached.hasSticker) tipo = "sticker";
      else if (cached.hasDoc) tipo = "documento";

      const body =
        cached.text && String(cached.text).trim()
          ? String(cached.text).slice(0, 1500)
          : `_(${tipo} sin texto)_`;

      await sock.sendMessage(chat, {
        text:
          `🗑️ *Mensaje eliminado*\n\n` +
          `▸ De: ${tag}${cached.pushName ? ` (${cached.pushName})` : ""}\n` +
          `▸ Tipo: *${tipo}*\n` +
          `▸ Contenido:\n${body}`,
        mentions: [who],
      });
    } catch (_) {}
  }
}

// ════════════════════════════════════════════════════════════
//   RECORDATORIOS (!remind)
// ════════════════════════════════════════════════════════════
const REMIND_FILE = path.join(DATA_DIR, "reminders.json");
let _remindCache = null;
let _remindTimer = null;

function loadReminders() {
  if (_remindCache) return _remindCache;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(REMIND_FILE)) {
      fs.writeFileSync(REMIND_FILE, JSON.stringify({ items: [] }));
    }
    _remindCache = JSON.parse(fs.readFileSync(REMIND_FILE, "utf8"));
    if (!Array.isArray(_remindCache.items)) _remindCache.items = [];
  } catch {
    _remindCache = { items: [] };
  }
  return _remindCache;
}

function saveReminders(data) {
  _remindCache = data;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(REMIND_FILE, JSON.stringify(data));
  } catch (_) {}
}

/** Parsea "30m", "2h", "1d", "45s" → ms. Null si inválido. */
function parseDuration(str) {
  if (!str) return null;
  const m = String(str).trim().match(/^(\d+)\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|day|days)?$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = (m[2] || "m").toLowerCase();
  if (unit.startsWith("s")) return n * 1000;
  if (unit.startsWith("m")) return n * 60 * 1000;
  if (unit.startsWith("h")) return n * 60 * 60 * 1000;
  if (unit.startsWith("d")) return n * 24 * 60 * 60 * 1000;
  return n * 60 * 1000;
}

function addReminder({ chat, user, text, at }) {
  const data = loadReminders();
  const id = `r_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  data.items.push({ id, chat, user, text, at, done: false });
  // Limitar a 200 pendientes
  data.items = data.items.filter((r) => !r.done).slice(-200);
  saveReminders(data);
  return id;
}

function startReminderWatcher(getSockFn) {
  if (_remindTimer) return;
  _remindTimer = setInterval(async () => {
    try {
      const data = loadReminders();
      const now = Date.now();
      let changed = false;
      for (const r of data.items) {
        if (r.done || r.at > now) continue;
        r.done = true;
        changed = true;
        try {
          const sock = typeof getSockFn === "function" ? getSockFn() : null;
          if (!sock) continue;
          const tag = `@${String(r.user).split("@")[0]}`;
          await sock.sendMessage(r.chat, {
            text: `⏰ *Recordatorio*\n${tag}\n\n${r.text || "(sin texto)"}`,
            mentions: [r.user],
          });
        } catch (_) {}
      }
      if (changed) {
        data.items = data.items.filter((r) => !r.done || r.at > now - 60000);
        saveReminders(data);
      }
    } catch (_) {}
  }, 15 * 1000);
}

async function cmdRemind(sock, msg, sender, from, args) {
  const dur = parseDuration(args[0]);
  const text = args.slice(1).join(" ").trim();
  if (!dur || !text) {
    await sock.sendMessage(
      from,
      {
        text:
          `⏰ *Recordatorio*\n\n` +
          `Uso: *!remind <tiempo> <texto>*\n\n` +
          `Ejemplos:\n` +
          `• *!remind 30m sacar la basura*\n` +
          `• *!remind 2h reunión*\n` +
          `• *!remind 1d pagar factura*\n\n` +
          `Unidades: s, m, h, d`,
      },
      { quoted: msg }
    );
    return;
  }
  if (dur > 7 * 24 * 60 * 60 * 1000) {
    await sock.sendMessage(from, { text: "❌ Máximo 7 días." }, { quoted: msg });
    return;
  }
  const at = Date.now() + dur;
  addReminder({ chat: from, user: sender, text, at });
  const when = new Date(at).toLocaleString();
  await sock.sendMessage(
    from,
    { text: `✅ Recordatorio guardado.\n▸ Cuándo: *${when}*\n▸ Texto: ${text}` },
    { quoted: msg }
  );
}

// ════════════════════════════════════════════════════════════
//   ANTI-SPAM (flood de comandos)
// ════════════════════════════════════════════════════════════
/** userJid -> { times: number[], warned: boolean } */
const spamMap = new Map();
const SPAM_WINDOW_MS = 8 * 1000;
const SPAM_MAX = 6; // más de 6 comandos en 8s = flood

function checkCommandSpam(userJid) {
  const now = Date.now();
  let entry = spamMap.get(userJid);
  if (!entry) {
    entry = { times: [], warned: false };
    spamMap.set(userJid, entry);
  }
  entry.times = entry.times.filter((t) => now - t < SPAM_WINDOW_MS);
  entry.times.push(now);
  if (entry.times.length > SPAM_MAX) {
    if (!entry.warned) {
      entry.warned = true;
      return { blocked: true, first: true };
    }
    return { blocked: true, first: false };
  }
  if (entry.times.length <= 2) entry.warned = false;
  return { blocked: false };
}

// ── DEDUP DE REINTENTOS ────────────────────────────────────────────────────
// El mismo remitente repitiendo el mismo comando con los mismos args en
// ~5 s (reintentos del usuario cuando el bot tardó, o del cliente) se
// ignora en silencio: no se ejecuta dos veces ni se encolan respuestas
// duplicadas. Solo cubre comandos idénticos; un comando distinto o con
// otros args pasa siempre. `now` solo existe para los tests.
// v2.6.51
const dupMap = new Map();
const DUP_WINDOW_MS = 5 * 1000;
function isDuplicateCommand(userJid, command, args, now = Date.now()) {
  const key = `${userJid}|${String(command || "").toLowerCase()}|${(args || []).join(" ")}`;
  const last = dupMap.get(key) || 0;
  if (now - last < DUP_WINDOW_MS) return true;
  dupMap.set(key, now);
  if (dupMap.size > 5000) {
    for (const [k, t] of dupMap) if (now - t > DUP_WINDOW_MS) dupMap.delete(k);
  }
  return false;
}

// ════════════════════════════════════════════════════════════
//   AUTO-DL hint (detectar links sin descargar automáticamente
//   para no flodear; solo avisa si el grupo lo tiene activo)
// ════════════════════════════════════════════════════════════
const LINK_RE =
  /https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|tiktok\.com|vm\.tiktok\.com|instagram\.com|facebook\.com|fb\.watch|twitter\.com|x\.com|pin\.it|pinterest\.com)\S+/i;

function detectMediaLink(text) {
  if (!text) return null;
  const m = String(text).match(LINK_RE);
  return m ? m[0] : null;
}

function isAutoDlHintOn(db, groupJid) {
  try {
    return Boolean((db.getSettings(groupJid) || {}).autoDlHint);
  } catch {
    return false;
  }
}

function setAutoDlHint(db, groupJid, on) {
  db.setSettings(groupJid, "autoDlHint", Boolean(on));
  return Boolean(on);
}

// ── Anti-virtex ──────────────────────────────────────────────────────────────
const VIRTEX_MAX_CHARS = 4000;

function isVirtex(text) {
  if (!text || typeof text !== "string") return false;
  if (text.length > VIRTEX_MAX_CHARS) return true;
  if (text.split("\n").length > 80) return true;
  const weird = (text.match(/[\u200b\u200c\u200d\ufeff\u2060]/g) || []).length;
  return weird > 50;
}

function isAntiVirtexOn(db, groupJid) {
  try {
    return Boolean((db.getSettings(groupJid) || {}).antiVirtex);
  } catch {
    return false;
  }
}

function setAntiVirtex(db, groupJid, on) {
  db.setSettings(groupJid, "antiVirtex", Boolean(on));
  return Boolean(on);
}

// ── Cumpleaños ───────────────────────────────────────────────────────────────
let _bdayTimer = null;

const _bdaySent = new Set(); // un aviso por cumpleaños y año, aunque el watcher tickee 2 veces en la hora 9
function startBirthdayWatcher(getSockFn, loadProfilesFn) {
  if (_bdayTimer) return;
  _bdayTimer = setInterval(async () => {
    try {
      if (new Date().getHours() !== 9) return;
      const sock = typeof getSockFn === "function" ? getSockFn() : null;
      if (!sock || typeof loadProfilesFn !== "function") return;
      const data = loadProfilesFn();
      if (!data?.users) return;
      const today = new Date();
      const d = today.getDate();
      const m = today.getMonth() + 1;
      const done = _bdaySent;
      for (const [key, user] of Object.entries(data.users)) {
        if (!user?.birthday) continue;
        const parts = String(user.birthday).split("/");
        if (parts.length < 2) continue;
        if (parseInt(parts[0], 10) !== d || parseInt(parts[1], 10) !== m) continue;
        const uid = user.userId || key.split(":")[0];
        const gid = user.groupId || key.split(":")[1];
        if (!gid || !String(gid).endsWith("@g.us")) continue;
        const stamp = `${gid}:${uid}:${today.getFullYear()}-${m}-${d}`;
        if (done.has(stamp)) continue;
        done.add(stamp);
        try {
          const jid = String(uid).includes("@") ? uid : `${uid}@s.whatsapp.net`;
          await sock.sendMessage(gid, {
            text: `🎂 ¡Feliz cumpleaños @${String(uid).split("@")[0]}! 🎉`,
            mentions: [jid],
          });
        } catch (_) {}
      }
    } catch (_) {}
  }, 35 * 60 * 1000);
}

// ── Encuestas ────────────────────────────────────────────────────────────────
async function cmdPoll(sock, msg, from, args) {
  const parts = args.join(" ").split("|").map((s) => s.trim()).filter(Boolean);
  if (parts.length < 3) {
    return sock.sendMessage(from, {
      text:
        `📊 *Encuesta*\n\nUso: *!poll pregunta | opción1 | opción2 | ...*\n` +
        `Ej: *!poll ¿Pizza o sushi? | Pizza | Sushi | Ambos*`,
    }, { quoted: msg });
  }
  const [question, ...options] = parts;
  if (options.length > 12) {
    return sock.sendMessage(from, { text: "❌ Máximo 12 opciones." }, { quoted: msg });
  }
  try {
    await sock.sendMessage(from, {
      poll: {
        name: question.slice(0, 255),
        values: options.map((o) => o.slice(0, 100)),
        selectableCount: 1,
      },
    }, { quoted: msg });
  } catch {
    const lines = options.map((o, i) => `${i + 1}. ${o}`).join("\n");
    await sock.sendMessage(from, {
      text: `📊 *${question}*\n\n${lines}\n\n_Responde con el número_`,
    }, { quoted: msg });
  }
}

module.exports = {
  cacheMessage,
  handleAntiDelete,
  isAntiDeleteOn,
  setAntiDelete,
  cmdRemind,
  startReminderWatcher,
  parseDuration,
  checkCommandSpam,
  isDuplicateCommand,
  detectMediaLink,
  isAutoDlHintOn,
  setAutoDlHint,
  isVirtex,
  isAntiVirtexOn,
  setAntiVirtex,
  startBirthdayWatcher,
  cmdPoll,
};
