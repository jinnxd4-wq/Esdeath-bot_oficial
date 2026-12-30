// lib/soundStickerVoice.js · v2.6.198
// Stickers de audio creados con nota de voz (!saudio).
//
// Estado en memoria (compartido entre principal y sub-bots del mismo
// proceso, igual que el dedup multi-bot):
//   - pending: imagen/vídeo citado esperando la nota de voz del mismo
//     usuario en el mismo chat (2 min; vídeo con audio propio: gracia
//     corta de 20 s y luego se usa el audio del vídeo).
//   - lastVoice: última nota de voz de cada usuario/chat, para el flujo
//     "foto/vídeo con caption !saudio" si la voz fue hace <2 min.
//
// Límites del sticker de audio de WhatsApp: visual WebP 512x512 y audio
// Ogg/Opus mono 48 kHz, cada uno ≤ ~950 KB, audio ≤10 s (se recorta).
"use strict";

const MAX_VOICE_S = 600;
const WAIT_MS = 120_000; // espera de la nota de voz tras citar imagen
const VIDEO_GRACE_MS = 20_000; // gracia para que la voz mande sobre el vídeo
const MAX_PART_BYTES = 950_000;
const MAX_VISUAL_RAW_BYTES = 16 * 1024 * 1024; // tope de memoria al esperar

const pending = new Map(); // key -> { visual, expiresAt, timer, fallback }
const lastVoice = new Map(); // key -> { node, key, at }

function stateKey(chat, sender) {
  return `${String(chat || "")}|${String(sender || "").replace(/:[0-9]+@/, "@")}`;
}

function prune(now = Date.now()) {
  for (const [k, v] of pending) {
    if (v.expiresAt <= now) {
      if (v.timer) clearTimeout(v.timer);
      pending.delete(k);
    }
  }
  for (const [k, v] of lastVoice) {
    if (now - v.at > WAIT_MS) lastVoice.delete(k);
  }
  // Topes duros de memoria: nunca crecer sin límite en grupos grandes.
  while (pending.size > 200) pending.delete(pending.keys().next().value);
  while (lastVoice.size > 500) lastVoice.delete(lastVoice.keys().next().value);
}

/**
 * Guarda una espera. visual = { kind: "image"|"video"|"sticker", buffer,
 * animated }. Si fallback es función, se ejecuta al vencer la gracia
 * (vídeo: crear con su propio audio); sin fallback, la espera caduca en
 * silencio. Devuelve la entrada guardada.
 */
function setPending(key, visual, { waitMs = WAIT_MS, fallback = null, now = Date.now(), setTimeoutFn = setTimeout } = {}) {
  prune(now);
  const old = pending.get(key);
  if (old?.timer) clearTimeout(old.timer);
  const entry = { visual, expiresAt: now + waitMs, fallback, timer: null };
  if (typeof fallback === "function") {
    entry.timer = setTimeoutFn(() => {
      if (pending.get(key) !== entry) return; // la voz llegó y mandó
      pending.delete(key);
      Promise.resolve()
        .then(() => fallback(entry.visual))
        .catch(() => {});
    }, waitMs);
    if (entry.timer && typeof entry.timer.unref === "function") entry.timer.unref();
  }
  pending.set(key, entry);
  prune(now);
  return entry;
}

/** Consume la espera (llegó la nota de voz): cancela el fallback. */
function takePending(key, now = Date.now()) {
  const entry = pending.get(key);
  if (!entry) return null;
  pending.delete(key);
  if (entry.timer) clearTimeout(entry.timer);
  if (entry.expiresAt <= now) return null;
  return entry;
}

function peekPending(key, now = Date.now()) {
  const entry = pending.get(key);
  if (!entry || entry.expiresAt <= now) return null;
  return entry;
}

function rememberVoice(key, voice, now = Date.now()) {
  if (!voice?.node) return;
  lastVoice.set(key, { node: voice.node, key: voice.key || null, at: now });
  prune(now);
}

/** Última nota de voz si fue hace <2 min; si no, null (y se olvida). */
function getRecentVoice(key, now = Date.now()) {
  const v = lastVoice.get(key);
  if (!v) return null;
  if (now - v.at > WAIT_MS) {
    lastVoice.delete(key);
    return null;
  }
  return v;
}

/** Nodo de nota de voz/audio de un contenido (directo o citado). */
function audioNodeOf(content) {
  if (!content || typeof content !== "object") return null;
  const inner = content.audioStickerMessage?.message || content;
  return inner.audioMessage || inner.pttMessage || null;
}

function isVoiceNote(node) {
  return Boolean(node && (node.ptt === true || /opus/i.test(String(node.mimetype || ""))));
}

/** Segundos efectivos del audio del sticker: recorta a 10 s. */
function clampVoiceSeconds(seconds) {
  const s = Number(seconds) || MAX_VOICE_S;
  return Math.max(1, Math.min(MAX_VOICE_S, Math.round(s)));
}

function partFits(buf) {
  return Buffer.isBuffer(buf) && buf.length > 100 && buf.length <= MAX_PART_BYTES;
}

const HELP = (p) =>
  `🔊❄️ *STICKER DE AUDIO CON TU VOZ* ❄️🔊\n` +
  `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n\n` +
  `🎙️ *Con tu voz e imagen de Esdeath*\n` +
  `1. Graba una *nota de voz* normal, como siempre.\n` +
  `2. Respóndele (cítala) escribiendo *${p}saudio*.\n` +
  `3. ¡Listo! Sale un sticker con *tu voz* y la imagen de Esdeath.\n\n` +
  `🖼️ *Con tu foto y tu voz*\n` +
  `1. Responde a una *imagen* escribiendo *${p}saudio*.\n` +
  `2. Manda tu *nota de voz* enseguida (tienes 2 minutos).\n` +
  `3. Sale el sticker con *esa imagen* y *tu voz*.\n\n` +
  `🎬 *Con un vídeo corto*\n` +
  `1. Responde a un *vídeo corto* escribiendo *${p}saudio* (o mándalo con caption *${p}saudio*).\n` +
  `2. Sale un sticker *animado* con el *sonido del vídeo*.\n` +
  `3. Si mandas una *nota de voz* después, *tu voz reemplaza* el sonido del vídeo.\n\n` +
  `⏱️ Máximo *10 segundos*: si tu voz o el vídeo duran más, se recorta solo.\n` +
  `👆 *Toca el sticker* y se reproduce el sonido. En un WhatsApp viejo puede verse sin sonido.\n\n` +
  `_Alias: ${p}stickeraudio · ${p}audiosticker · ${p}sticker voz_`;

module.exports = {
  MAX_VOICE_S,
  WAIT_MS,
  VIDEO_GRACE_MS,
  MAX_PART_BYTES,
  MAX_VISUAL_RAW_BYTES,
  stateKey,
  setPending,
  takePending,
  peekPending,
  rememberVoice,
  getRecentVoice,
  audioNodeOf,
  isVoiceNote,
  clampVoiceSeconds,
  partFits,
  HELP,
  __test__: { pending, lastVoice, prune },
};
