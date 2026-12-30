// lib/optiDl.js
// Helper compartido: descarga media vía OptiShield scrapers.
// La extracción de URLs/meta vive en lib/optiPick.js (pura y testeable);
// aquí solo queda la ejecución del scraper.

const { getOptiShield } = require("./optishield");
const { pickMediaUrl, pickMeta } = require("./optiPick");

/**
 * Ejecuta un scraper de OptiShield y devuelve { url, meta, source }.
 * opts.prefer: "audio" | "video" | null (desempata selected/available).
 */
async function optiDownload(scraperName, params = {}, opts = {}) {
  const api = await getOptiShield();
  const out = await api.scraper(scraperName, params);
  const url = pickMediaUrl(out, opts.prefer || null);
  if (!url) {
    // Sin volcado JSON: este mensaje puede llegar a la tarjeta del usuario.
    throw new Error(`OptiShield ${scraperName} sin URL`);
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
async function optiDownloadFirst(attempts, opts = {}) {
  const errors = [];
  for (const { name, params } of attempts) {
    try {
      return await optiDownload(name, params, opts);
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
