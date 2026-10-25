// lib/optiDl.js
// Helper compartido: descarga media vía OptiShield scrapers.

const { getOptiShield } = require("./optishield");

function dig(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && /^https?:\/\//i.test(v)) return v;
  }
  return null;
}

/**
 * Extrae la mejor URL de media de una respuesta típica de OptiShield.
 */
function pickMediaUrl(out) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data) return null;
  if (typeof data === "string" && /^https?:\/\//i.test(data)) return data;

  const info = data.info || data.data || {};
  const candidates = [
    dig(data, ["file", "url", "downloadUrl", "download_url", "dl", "link", "video", "audio", "mp4", "mp3", "media"]),
    dig(info, ["file", "url", "downloadUrl", "dl", "link", "video", "audio"]),
    dig(data?.data, ["file", "url", "downloadUrl", "dl", "link"]),
  ].filter(Boolean);
  return candidates[0] || null;
}

function pickMeta(out) {
  const data = out?.result?.result || out?.result || out?.data || out || {};
  const info = data.info || data.data || {};
  return {
    title: data.title || info.title || null,
    thumbnail: data.thumbnail || info.thumbnail || data.cover || info.cover || null,
    author: data.author || info.author || null,
    quality: data.quality || info.quality || null,
    via: data.via || info.via || null,
    raw: data,
  };
}

/**
 * Ejecuta un scraper de OptiShield y devuelve { url, meta, source }.
 */
async function optiDownload(scraperName, params = {}) {
  const api = await getOptiShield();
  const out = await api.scraper(scraperName, params);
  const url = pickMediaUrl(out);
  if (!url) {
    throw new Error(
      `OptiShield ${scraperName} sin URL. ${JSON.stringify(out).slice(0, 180)}`
    );
  }
  const meta = pickMeta(out);
  return {
    url,
    meta,
    source: `OptiShield (${scraperName}${meta.via ? "/" + meta.via : ""})`,
    raw: out,
  };
}

/**
 * Prueba varios scrapers en orden hasta que uno devuelva URL.
 */
async function optiDownloadFirst(attempts) {
  const errors = [];
  for (const { name, params } of attempts) {
    try {
      return await optiDownload(name, params);
    } catch (e) {
      errors.push(`${name}: ${e.message}`);
    }
  }
  throw new Error(errors.join(" | ") || "OptiShield falló");
}

module.exports = {
  optiDownload,
  optiDownloadFirst,
  pickMediaUrl,
  pickMeta,
};
