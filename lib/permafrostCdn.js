"use strict";
/**
 * Permafrost CDN (CDN propio de Jinn).
 *  POST {PERMAFROST_URL}/api/upload   header x-api-key, multipart: retention + file
 *  → { files: [{ id, name, size, expires, url }] }
 * retention: 1d | 7d | 15d | 30d | perm (perm solo cuentas admin).
 *
 * Config en config.js: PERMAFROST_URL, PERMAFROST_API_KEY, PERMAFROST_RETENTION.
 * Si no hay API key, enabled() devuelve false y el bot usa los hosts de siempre.
 */

const TIMEOUT_MS = 90_000;

function baseUrl() {
  return String(process.env.PERMAFROST_URL || "https://permafrost-cdn.duckdns.org").replace(/\/+$/, "");
}
function apiKey() {
  return String(process.env.PERMAFROST_API_KEY || "").trim();
}
function enabled() {
  return !!apiKey();
}
function defaultRetention() {
  return String(process.env.PERMAFROST_RETENTION || "1d").trim() || "1d";
}

function extFromMime(mime) {
  let ext = String(mime || "application/octet-stream").split("/")[1]?.split(";")[0] || "bin";
  if (ext === "jpeg") ext = "jpg";
  if (ext === "quicktime") ext = "mov";
  return ext.replace(/[^a-z0-9]/gi, "") || "bin";
}

async function _post(buffer, mime, filename, retention) {
  const form = new globalThis.FormData();
  form.append("retention", retention);
  form.append("file", new globalThis.Blob([buffer], { type: mime }), filename);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await globalThis.fetch(baseUrl() + "/api/upload", {
      method: "POST",
      headers: { "x-api-key": apiKey() },
      body: form,
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(`Permafrost HTTP ${res.status}${json?.error ? ": " + json.error : ""}`);
      err.status = res.status;
      throw err;
    }
    const f = json?.files?.[0];
    if (!f?.url) throw new Error("Permafrost: respuesta sin URL");
    let url = String(f.url);
    // El CDN responde http://; si lo configuraste con https, se usa https.
    if (baseUrl().startsWith("https://")) url = url.replace(/^http:\/\//i, "https://");
    return { url, id: f.id, size: f.size, expires: f.expires || null, retention };
  } finally {
    clearTimeout(t);
  }
}

/**
 * Sube un buffer. Devuelve { url, id, size, expires, retention }.
 * Si pides "perm" y la cuenta no lo permite, reintenta con 30d.
 */
async function upload(buffer, mime = "application/octet-stream", { filename, retention } = {}) {
  if (!enabled()) throw new Error("Permafrost sin API key (PERMAFROST_API_KEY en config.js)");
  if (!buffer || !buffer.length) throw new Error("Permafrost: archivo vacío");
  const ret = retention || defaultRetention();
  const name = filename || `esdeath_${Date.now()}.${extFromMime(mime)}`;
  try {
    return await _post(buffer, mime, name, ret);
  } catch (e) {
    if (ret === "perm" && e.status && e.status >= 400 && e.status < 500 && e.status !== 401) {
      return _post(buffer, mime, name, "30d");
    }
    throw e;
  }
}

/** Texto corto para mostrar cuánto dura el enlace. */
function describeExpiry(expires) {
  if (!expires) return "permanente";
  const ms = expires - Date.now();
  if (ms <= 0) return "vencido";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return d > 0 ? `${d} día(s)` : `${Math.max(1, h)} h`;
}

module.exports = { enabled, upload, describeExpiry, baseUrl };
