// lib/getBuffer.js — descarga de URL a Buffer con UA de navegador y timeout.
const fs = require("fs");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/**
 * @param {string} url
 * @param {{ timeoutMs?: number, headers?: Record<string,string>,
 *           retryDelayMs?: number, retryMaxElapsedMs?: number,
 *           fetchImpl?: typeof fetch }} [opts]
 * @returns {Promise<Buffer>}
 *
 * v2.6.63 · Un reintento tras ~1,5 s si el fallo fue HTTP 5xx o de red
 * Y el intento duró < 15 s: los 502 de CDN vuelven rápido y suelen ser
 * transitorios. Un 4xx no se reintenta, ni un timeout largo (AbortError).
 */
async function getBuffer(url, opts = {}) {
  if (!url) throw new Error("getBuffer: URL vacía");
  const timeoutMs = opts.timeoutMs || 90_000;
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  const retryMaxElapsedMs = opts.retryMaxElapsedMs ?? 15_000;
  const fetchImpl = opts.fetchImpl || fetch;

  const attempt = async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": BROWSER_UA, ...(opts.headers || {}) },
        signal: ctrl.signal,
      });
      if (!res.ok) {
        // Sin URL en el mensaje: puede llevar query con tokens y este
        // texto puede acabar en la tarjeta de error del usuario.
        const err = new Error(`HTTP ${res.status} al descargar el archivo`);
        err.status = res.status;
        throw err;
      }
      return Buffer.from(await res.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  };

  const isRetryable = (e) => {
    if (!e || e.name === "AbortError") return false;
    if (Number.isFinite(e.status)) return e.status >= 500 && e.status < 600;
    return true; // error de red (fetch rechazó sin status HTTP)
  };

  const t0 = Date.now();
  try {
    return await attempt();
  } catch (e) {
    if (!isRetryable(e) || Date.now() - t0 >= retryMaxElapsedMs) throw e;
    await new Promise((r) => setTimeout(r, retryDelayMs));
    return attempt();
  }
}

/**
 * Descarga una URL directamente a un archivo en disco (streaming): no carga
 * el archivo en RAM, ideal para archivos grandes (cientos de MB).
 * - idleMs: aborta si no llegan datos en ese tiempo.
 * - totalMs: tiempo máximo total.
 * - maxBytes: si el archivo es mayor, lanza un error con code "TOO_BIG".
 * @returns {Promise<number>} bytes escritos
 */
async function downloadToFile(url, destPath, opts = {}) {
  if (!url) throw new Error("downloadToFile: URL vacía");
  const idleMs = opts.idleMs || 60_000;
  const totalMs = opts.totalMs || 20 * 60_000;
  const maxBytes = opts.maxBytes || 0;
  const ctrl = new AbortController();
  let idle = setTimeout(() => ctrl.abort(), idleMs);
  const total = setTimeout(() => ctrl.abort(), totalMs);
  const tooBig = (bytes) =>
    Object.assign(new Error("Archivo demasiado grande"), { code: "TOO_BIG", bytes });
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, ...(opts.headers || {}) },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} al descargar el archivo`);
    if (!res.body) throw new Error("La respuesta no trae datos");
    const len = Number(res.headers.get("content-length") || 0);
    if (maxBytes && len > maxBytes) throw tooBig(len);

    let written = 0;
    const body = Readable.fromWeb(res.body);
    body.on("data", (chunk) => {
      written += chunk.length;
      clearTimeout(idle);
      idle = setTimeout(() => ctrl.abort(), idleMs);
      if (maxBytes && written > maxBytes) body.destroy(tooBig(written));
    });
    await pipeline(body, fs.createWriteStream(destPath));
    return written;
  } catch (e) {
    try { fs.unlinkSync(destPath); } catch (_) {}
    if (e?.name === "AbortError") throw new Error("La descarga se quedó sin respuesta (timeout)");
    throw e;
  } finally {
    clearTimeout(idle);
    clearTimeout(total);
  }
}

module.exports = { getBuffer, downloadToFile, BROWSER_UA };
