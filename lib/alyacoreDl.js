// lib/alyacoreDl.js — helper compartido de descargas vía api.alyacore.xyz
// Usado por los plugins de /plugins (fb, ig, tiktok, mediafire, spotify, etc.)
const { getBuffer, BROWSER_UA } = require("./getBuffer");

// Key de Alya (descargas). Se puede sobrescribir con ALYACORE_KEY / settings.apis.alyacoreYt
let _settings;
try { _settings = require("../settings"); } catch (_) { _settings = {}; }
// Key de descargas de Alya (distinta de settings.apis.alyacore usada en gacha/rw)
const API_KEY =
  process.env.ALYACORE_YT_KEY ||
  _settings.apis?.alyacoreYt ||
  "";
const API_BASE = process.env.ALYACORE_BASE || "https://api.alyacore.xyz";

/**
 * GET a un endpoint /dl/* o /search/* de Alyacore.
 * @returns {{ data: any, json: any, raw: string }}
 */
async function fetchAlyacoreDl(path, params = {}, { timeoutMs = 60000 } = {}) {
  const qs = new URLSearchParams({ key: API_KEY, ...params });
  const apiUrl = `${API_BASE}${path}?${qs.toString()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl, {
      headers: { accept: "application/json", "user-agent": BROWSER_UA },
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
      throw new Error(
        json?.message || `alyacore (${path}) HTTP ${res.status}: ${raw.slice(0, 250)}`
      );
    }
    return { json, raw, data: json.data ?? json.result ?? json };
  } finally {
    clearTimeout(timer);
  }
}

/** Extrae el primer link de descarga de un objeto de respuesta Alyacore. */
function pickDlUrl(data) {
  if (!data || typeof data !== "object") return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const u = pickDlUrl(item);
      if (u) return u;
    }
    return null;
  }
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
    data.hd ||
    null
  );
}

/**
 * Descarga un video a Buffer (útil cuando WhatsApp rechaza URL directa).
 */
async function downloadVideoBuffer(url, referer) {
  return getBuffer(url, {
    timeoutMs: 180_000,
    headers: referer ? { Referer: referer } : undefined,
  });
}

module.exports = {
  API_KEY,
  API_BASE,
  fetchAlyacoreDl,
  pickDlUrl,
  downloadVideoBuffer,
  BROWSER_UA,
};
