// lib/esdeath.js
//
// Cliente único para ES-DEATH.API (https://apiowo.vercel.app).
// Reemplaza a alyacore / stellarwa / evogb / apicausas / ellen-api
// para los comandos de descarga e IA que esdeath-api ya cubre.
//
// Todas las rutas devuelven { success, ...datos } o { success:false, error }.
// upload:false por defecto: la API responde más rápido (ideal en Vercel Hobby
// con timeout 10s) y el bot descarga el media con su propia lógica de reintentos.
// Si necesitas CDN de la API, define ESDEATH_UPLOAD=1 en el entorno.

const BASE_URL = (
  process.env.ESDEATH_API_BASE || "https://apiowo.vercel.app"
).replace(/\/$/, "");

const API_KEY =
  process.env.ESDEATH_API_KEY ||
  "";

/** false = más rápido (recomendado en Vercel). true si ESDEATH_UPLOAD=1 */
const UPLOAD =
  process.env.ESDEATH_UPLOAD === "1" ||
  process.env.ESDEATH_UPLOAD === "true";

/** Extrae mensaje de error tanto si viene como string o como { code, message }. */
function errorMessage(json, fallback) {
  if (!json) return fallback;
  const e = json.error;
  if (typeof e === "string" && e.trim()) return e;
  if (e && typeof e === "object") {
    if (typeof e.message === "string" && e.message.trim()) return e.message;
    if (typeof e.code === "string") return e.code;
  }
  if (typeof json.message === "string" && json.message.trim()) return json.message;
  return fallback;
}

/**
 * Normaliza campos de media para que los plugins siempre encuentren:
 *   url | download_url | downloadUrl | dl | link
 */
function normalizeMedia(json) {
  if (!json || typeof json !== "object") return json;
  const media =
    json.url ||
    (json.cdn && json.cdn.url) || // con upload:true, la API devuelve el link acá
    json.download_url ||
    json.downloadUrl ||
    json.dl ||
    json.link ||
    json.media ||
    null;
  if (media && !json.url) json.url = media;
  if (media && !json.download_url) json.download_url = media;
  if (media && !json.downloadUrl) json.downloadUrl = media;
  if (json.cover && !json.thumbnail) json.thumbnail = json.cover;
  if (json.thumbnail && !json.cover) json.cover = json.thumbnail;
  return json;
}

async function esdeathRequest(path, body, timeoutMs = 60_000) {
  if (!BASE_URL || BASE_URL.includes("undefined")) {
    throw new Error("ESDEATH_API_BASE no configurada");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
    };

    const res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body || {}),
      signal: controller.signal,
    });
    const raw = await res.text();

    let json;
    try {
      json = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(
        `Respuesta no-JSON de esdeath-api (${path}): ${raw.slice(0, 300)}`
      );
    }

    if (!res.ok || json?.success === false) {
      throw new Error(
        errorMessage(json, `esdeath-api (${path}) respondió HTTP ${res.status}`)
      );
    }
    return normalizeMedia(json);
  } finally {
    clearTimeout(timer);
  }
}

/** También acepta GET con query string (pinterest, searches). */
async function esdeathGet(path, params = {}, timeoutMs = 30_000) {
  if (!BASE_URL || BASE_URL.includes("undefined")) {
    throw new Error("ESDEATH_API_BASE no configurada");
  }

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const url = `${BASE_URL}${path}${qs.toString() ? `?${qs}` : ""}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { "x-api-key": API_KEY, Accept: "application/json" },
      signal: controller.signal,
    });
    const raw = await res.text();
    let json;
    try {
      json = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(
        `Respuesta no-JSON de esdeath-api (${path}): ${raw.slice(0, 300)}`
      );
    }
    if (!res.ok || json?.success === false) {
      throw new Error(
        errorMessage(json, `esdeath-api (${path}) respondió HTTP ${res.status}`)
      );
    }
    return normalizeMedia(json);
  } finally {
    clearTimeout(timer);
  }
}

/** POST /api/facebook */
async function facebookDownload(url) {
  // Igual que TikTok: el CDN de Facebook suele ir muy lento (o bloquea)
  // desde IPs de VPS. upload:true hace que la API re-aloje el video en su
  // propio servidor antes de devolver el link.
  return esdeathRequest("/api/facebook", { url, upload: true });
}

/** POST /api/tiktok */
async function tiktokDownload(url, type = "video") {
  // TikTok, a diferencia de YouTube, bloquea con HTTP 403 la descarga
  // directa desde IPs de VPS. upload:true hace que la propia API suba el
  // video a SU servidor y devuelva ese link (sí descargable desde el bot),
  // en vez del CDN de TikTok. Tarda un poco más, pero evita el 403.
  return esdeathRequest("/api/tiktok", { url, type, upload: true });
}

/** POST /api/tiktok/search */
async function tiktokSearch(keyword, opts = {}) {
  return esdeathRequest("/api/tiktok/search", {
    keyword: keyword || opts.keyword,
    count: opts.count || 10,
    ...opts,
  });
}

/** POST /api/instagram */
async function instagramDownload(url) {
  return esdeathRequest("/api/instagram", { url, upload: UPLOAD });
}

/** POST /api/spotify */
async function spotifyDownload(url) {
  return esdeathRequest("/api/spotify", { url, upload: UPLOAD });
}

/** POST /api/waifu — opcional */
async function waifuFetch(category = "waifu", nsfw = false) {
  return esdeathRequest("/api/waifu", { category, nsfw, upload: UPLOAD });
}

/**
 * POST /api/youtube
 * YouTube (y2mate/cnv) suele devolver URLs atadas a la IP del servidor.
 * Por eso aquí upload va en true por defecto → CDN público (uguu) para
 * poder enviar video/audio:{url} estilo Yuki desde el bot.
 * Forzar sin CDN: youtubeDl(url, type, quality, { upload: false })
 */
async function youtubeDl(url, type = "video", quality, opts = {}) {
  const doUpload = opts.upload !== undefined ? !!opts.upload : true;
  const body = { url, type, upload: doUpload };
  if (quality) body.quality = quality;
  return esdeathRequest("/api/youtube", body, doUpload ? 90_000 : 45_000);
}

/** GET|POST /api/youtube/search */
async function youtubeSearch(query) {
  try {
    const json = await esdeathRequest("/api/youtube/search", { q: query });
    return json.items || json.results || [];
  } catch {
    const json = await esdeathGet("/api/youtube/search", { q: query });
    return json.items || json.results || [];
  }
}

/** GET|POST /api/pinterest */
async function pinterestSearch(query) {
  try {
    const json = await esdeathRequest("/api/pinterest", { q: query }, 15_000);
    return json.items || json.results || [];
  } catch {
    const json = await esdeathGet("/api/pinterest", { q: query }, 15_000);
    return json.items || json.results || [];
  }
}

/**
 * POST /api/deepseek
 * Acepta { prompt } o { text/message } mapeado a prompt.
 */
async function deepseekChat(body) {
  const payload = { ...body };
  if (!payload.prompt && payload.text) payload.prompt = payload.text;
  if (!payload.prompt && payload.message) payload.prompt = payload.message;
  return esdeathRequest("/api/deepseek", payload, 90_000);
}

/** POST /api/dphn — opcional */
async function dphnChat(body) {
  return esdeathRequest("/api/dphn", body, 60_000);
}

/** POST /api/v1/fetch — unificado */
async function unifiedFetch(url, opts = {}) {
  return esdeathRequest("/api/v1/fetch", {
    url,
    upload: opts.upload !== undefined ? opts.upload : UPLOAD,
    type: opts.type,
  });
}

module.exports = {
  BASE_URL,
  API_KEY,
  UPLOAD,
  facebookDownload,
  tiktokDownload,
  tiktokSearch,
  instagramDownload,
  spotifyDownload,
  waifuFetch,
  youtubeDl,
  youtubeSearch,
  pinterestSearch,
  deepseekChat,
  dphnChat,
  unifiedFetch,
};
