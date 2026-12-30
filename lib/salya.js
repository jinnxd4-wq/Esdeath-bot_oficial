// lib/salya.js — APIs de respaldo Salya (salya.alycore.xyz).
// v2.6.30 · Jinn pidió añadir estas 9 APIs como respaldo de descargas.
// Auth verificada en vivo el 2026-11-28: `?key=<clave>` (la API misma lo
// dice en su error 401; `?apikey=` NO vale). Formatos verificados en vivo:
//   search_youtube → { results: [{ title, url, channel, duration (s),
//                     thumbnails: [{ url }] }] }
//   download_video → { file_url, title, quality, duration, video_id }
//   download_audio → { file_url, title, duration, video_id }
//   Tiktok_videodl → { video_url }
//   Tiktok_slidesdl → { slides: [url de imagen, ...] }
//   Facebook_videodl → { video_url } (o file_url/url según el backend)
//   upload-cookies → formulario multipart (cookies.txt + apikey), ver
//     salyaUploadCookies.
// La clave sale de settings.apis.salya o de la variable SALYA_API_KEY; nunca
// se escribe en este archivo. Los errores de Salya a veces traen códigos
// ANSI de colores (ej. download_videoV2) — se limpian antes de mostrarlos.
"use strict";

const BASE = "https://salya.alycore.xyz";

function getKey() {
  try {
    const settings = require("../settings");
    return process.env.SALYA_API_KEY || settings.apis?.salya || "";
  } catch {
    return process.env.SALYA_API_KEY || "";
  }
}

function stripAnsi(s) {
  return String(s || "").replace(/\[[0-9;]*m/g, "");
}

function pickUrl(data) {
  if (!data || typeof data !== "object") return null;
  const u = data.video_url || data.file_url || data.download_url || data.dl || data.url || data.link;
  return typeof u === "string" && /^https?:\/\//i.test(u) ? u : null;
}

/** GET con `?key=`; devuelve el JSON (o lanza con el error limpio). */
async function salyaGet(path, params = {}, { timeoutMs = 45_000, fetchFn } = {}) {
  const key = getKey();
  if (!key) throw new Error("Sin clave Salya (define SALYA_API_KEY)");
  const qs = new URLSearchParams({ ...params, key });
  const doFetch = fetchFn || fetch;
  let res, text;
  try {
    res = await doFetch(`${BASE}${path}?${qs}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await res.text();
  } catch (e) {
    throw e;
  }
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!res.ok) {
    const msg = stripAnsi(json?.error || json?.message || `HTTP ${res.status}`).slice(0, 200) || `HTTP ${res.status}`;
    // v2.6.33 · hooks de salud como el resto de APIs (antes Salya no
    // avisaba a Jinn cuando se quedaba sin saldo).
    try {
      const h = require("./apiHealth");
      if (h.isBalanceError(msg, "salya")) h.recordBalanceError("salya", msg);
    } catch {}
    throw new Error(msg);
  }
  if (json && typeof json.error === "string" && json.error) {
    const msg = stripAnsi(json.error).slice(0, 200);
    try {
      const h = require("./apiHealth");
      if (h.isBalanceError(msg, "salya")) h.recordBalanceError("salya", msg);
    } catch {}
    throw new Error(msg);
  }
  try { require("./apiHealth").recordSuccess("salya"); } catch {}
  return json;
}

/** Búsqueda de YouTube. Devuelve el array `results` tal cual. */
async function salyaSearchYoutube(query, opts = {}) {
  const json = await salyaGet("/search_youtube", { query }, opts);
  const results = Array.isArray(json?.results) ? json.results : [];
  if (!results.length) throw new Error("Salya: sin resultados de YouTube");
  return results;
}

function normMedia(json) {
  return {
    fileUrl: pickUrl(json),
    title: json?.title || null,
    quality: json?.quality || null,
    duration: json?.duration ?? null,
    durationFormatted: json?.duration_formatted || null,
    videoId: json?.video_id || null,
  };
}

/** Descarga de video (YouTube y otros). */
async function salyaDownloadVideo(url, opts = {}) {
  const out = normMedia(await salyaGet("/download_video", { url }, { timeoutMs: 60_000, ...opts }));
  if (!out.fileUrl) throw new Error("Salya download_video: sin enlace");
  return out;
}

/** Descarga de video V2 (otro backend; en vivo falló con 500 para un video
 *  concreto, así que siempre se prueba DESPUÉS de V1, nunca en su lugar). */
async function salyaDownloadVideoV2(url, opts = {}) {
  const out = normMedia(await salyaGet("/download_videoV2", { url }, { timeoutMs: 60_000, ...opts }));
  if (!out.fileUrl) throw new Error("Salya download_videoV2: sin enlace");
  return out;
}

/** Descarga de audio. */
async function salyaDownloadAudio(url, opts = {}) {
  const out = normMedia(await salyaGet("/download_audio", { url }, { timeoutMs: 60_000, ...opts }));
  if (!out.fileUrl) throw new Error("Salya download_audio: sin enlace");
  return out;
}

/** Descarga de audio V2 (lento en vivo: 30 s sin responder; timeout 60 s). */
async function salyaDownloadAudioV2(url, opts = {}) {
  const out = normMedia(await salyaGet("/download_audioV2", { url }, { timeoutMs: 60_000, ...opts }));
  if (!out.fileUrl) throw new Error("Salya download_audioV2: sin enlace");
  return out;
}

/** Descarga de video de TikTok (enlace directo). */
async function salyaTiktokVideo(url, opts = {}) {
  const json = await salyaGet("/Tiktok_videodl", { url }, opts);
  const videoUrl = pickUrl(json);
  if (!videoUrl) throw new Error("Salya Tiktok_videodl: sin enlace");
  return { videoUrl, title: json?.title || null };
}

/** Fotos de un slideshow de TikTok. Devuelve { slides: [urls] }. */
async function salyaTiktokSlides(url, opts = {}) {
  const json = await salyaGet("/Tiktok_slidesdl", { url }, opts);
  const slides = Array.isArray(json?.slides) ? json.slides.filter((u) => typeof u === "string" && /^https?:\/\//i.test(u)) : [];
  if (!slides.length) throw new Error("Salya Tiktok_slidesdl: sin imágenes");
  return { slides };
}

/** Descarga de video de Facebook (enlace directo). */
async function salyaFacebookVideo(url, opts = {}) {
  const json = await salyaGet("/Facebook_videodl", { url }, opts);
  const videoUrl = pickUrl(json);
  if (!videoUrl) throw new Error("Salya Facebook_videodl: sin enlace");
  return { videoUrl, title: json?.title || null };
}

/**
 * Sube un cookies.txt a Salya (el formulario de /upload-cookies pide un
 * archivo `cookies` y un campo de texto `apikey`). Sirve para refrescar la
 * sesión cuando TikTok/YouTube empiezan a bloquear descargas.
 * `cookiesText`: contenido del cookies.txt (formato Netscape).
 * Devuelve la respuesta del servidor (JSON si la hay, si no el texto).
 */
async function salyaUploadCookies(cookiesText, opts = {}) {
  const key = getKey();
  if (!key) throw new Error("Sin clave Salya (define SALYA_API_KEY)");
  const text = String(cookiesText || "").trim();
  if (!text) throw new Error("cookies.txt vacío");
  const form = new FormData();
  form.append("cookies", new Blob([text], { type: "text/plain" }), "cookies.txt");
  form.append("apikey", key);
  const doFetch = opts.fetchFn || fetch;
  const res = await doFetch(`${BASE}/upload-cookies`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(opts.timeoutMs || 60_000),
  });
  const body = await res.text();
  let json = null;
  try { json = JSON.parse(body); } catch {}
  if (!res.ok) {
    throw new Error(stripAnsi(json?.error || json?.message || `HTTP ${res.status}`).slice(0, 200) || `HTTP ${res.status}`);
  }
  return json || { ok: true, raw: body.slice(0, 300) };
}

module.exports = {
  salyaGet,
  salyaSearchYoutube,
  salyaDownloadVideo,
  salyaDownloadVideoV2,
  salyaDownloadAudio,
  salyaDownloadAudioV2,
  salyaTiktokVideo,
  salyaTiktokSlides,
  salyaFacebookVideo,
  salyaUploadCookies,
  getKey,
};
