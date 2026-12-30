/**
 * lib/audios.js — Audios automáticos por palabra clave (v2.6.206)
 * Portado del bot de referencia de Jinn (services/media.js + _hooks.js):
 *  - audios.json en la raíz: [{ keywords: [...], link, convert?, ptt? }]
 *  - índice de palabras clave ordenado de más larga a más corta
 *    («chamba digital» gana a «chamba»).
 *  - texto normalizado: minúsculas y sin tildes.
 * Mejora sobre la referencia: palabra/frase COMPLETA, no substring
 *  («vete» no salta con «veterinario», «ban» no salta con «banana»).
 *  Se aceptan alargamientos de la última letra («xddd», «sueltameee»)
 *  y risas largas («jajajajaja»).
 * Recarga sola cuando se edita audios.json (sin reiniciar).
 */
const fs = require("fs");
const path = require("path");

const AUDIOS_PATH = path.join(__dirname, "..", "audios.json");

let audios = null;
let audioIndex = null;

function normText(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function keyRegex(key) {
  const k = key.replace(/\s+/g, " ").trim();
  if (!k) return null;
  let body;
  if (/^(?:ja|je|ji|ha|he)+$/.test(k)) {
    // risas: «jajaja» también casa «jajajajaja» / «jajajaj»
    const syl = k.slice(0, 2);
    body = `${escapeRe(k)}(?:${escapeRe(syl)})*${escapeRe(syl[0])}?`;
  } else {
    const parts = k.split(" ").map(escapeRe);
    // alargamiento de la última letra: «xd» → «xddd»
    const last = parts[parts.length - 1];
    if (/[a-z0-9]$/.test(k)) parts[parts.length - 1] = `${last}${escapeRe(k.slice(-1))}*`;
    body = parts.join("\\s+");
  }
  return new RegExp(`(?:^|[^a-z0-9ñ])${body}(?![a-z0-9ñ])`);
}

function getAudios() {
  if (!audios) {
    try {
      const raw = JSON.parse(fs.readFileSync(AUDIOS_PATH, "utf8"));
      audios = Array.isArray(raw) ? raw.filter((e) => e && e.link) : [];
    } catch (e) {
      console.error("❌ audios.json no se pudo leer:", e?.message || e);
      audios = [];
    }
  }
  return audios;
}

function buildIndex() {
  audioIndex = [];
  for (const entry of getAudios()) {
    for (const k of entry.keywords || []) {
      const key = normText(k).trim();
      const re = keyRegex(key);
      if (re) audioIndex.push({ key, re, entry });
    }
  }
  audioIndex.sort((a, b) => b.key.length - a.key.length);
}

/** Devuelve { entry, key } o null. */
function matchAudio(text) {
  if (!audioIndex) buildIndex();
  const t = normText(text);
  if (!t.trim()) return null;
  for (const { key, re, entry } of audioIndex) {
    if (re.test(t)) return { entry, key };
  }
  return null;
}

function reloadAudios() {
  audios = null;
  audioIndex = null;
}

// Recarga al editar audios.json (sondeo barato cada 5 s, no bloquea).
try {
  fs.watchFile(AUDIOS_PATH, { interval: 5000, persistent: false }, () => reloadAudios());
} catch (_) {}

/**
 * ¿Audios activos en este chat?
 * v2.6.210: apagados por defecto en todos lados (grupos y privado).
 * Solo suenan donde alguien los encendió con !audios on (`audios: true`).
 */
function audiosOn(cfg, isGroup) {
  const v = cfg ? cfg.audios : undefined;
  return v === true || v === 1;
}

async function sendMatchedAudio(sock, from, msg, entry) {
  const link = entry.link;
  if (!link) return;
  const lower = String(link).toLowerCase();
  if (lower.includes(".mp4")) {
    await sock.sendMessage(from, { video: { url: link }, gifPlayback: false }, { quoted: msg });
    return;
  }
  if (lower.endsWith(".ogg") || lower.endsWith(".opus") || entry.ptt) {
    await sock.sendMessage(from, { audio: { url: link }, mimetype: "audio/ogg; codecs=opus", ptt: true }, { quoted: msg });
    return;
  }
  await sock.sendMessage(from, { audio: { url: link }, mimetype: "audio/mpeg", ptt: false }, { quoted: msg });
}

module.exports = { AUDIOS_PATH, normText, getAudios, matchAudio, reloadAudios, audiosOn, sendMatchedAudio };
