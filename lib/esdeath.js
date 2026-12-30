// lib/esdeath.js
//
// Cliente único para ES-DEATH.API (https://apiowo.vercel.app).
// Todas las rutas devuelven { success, ...datos } o { success:false, error }.

function _settingsApis() {
  try {
    return require("../settings").apis || {};
  } catch {
    return {};
  }
}

const BASE_URL = (
  process.env.ESDEATH_API_BASE ||
  _settingsApis().esdeathBase ||
  "https://apiowo.vercel.app"
).replace(/\/$/, "");

// Owner key de la API (prioridad: env → settings; nunca embebida en el código)
const API_KEY =
  String(process.env.ESDEATH_API_KEY || _settingsApis().esdeathKey || "").trim();

/** false = más rápido en Vercel Hobby */
const UPLOAD = process.env.ESDEATH_UPLOAD !== "0"; // Permafrost ON por defecto

// v2.6.26 · Salud de la API: si ES-DEATH.API se queda sin saldo, avisar a Jinn
// por PV (lib/apiHealth.js). Los hooks van en try/catch para no romper nada.
function _noteApiError(msg) {
  try {
    const h = require("./apiHealth");
    if (h.isBalanceError(msg, "esdeath")) h.recordBalanceError("esdeath", msg);
  } catch {}
}
function _noteApiOk() {
  try { require("./apiHealth").recordSuccess("esdeath"); } catch {}
}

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

function normalizeMedia(json) {
  if (!json || typeof json !== "object") return json;
  const media =
    json.url ||
    (json.cdn && json.cdn.url) ||
    json.download_url ||
    json.downloadUrl ||
    json.image_url ||
    json.dl ||
    json.link ||
    json.media ||
    (Array.isArray(json.images) && json.images[0] && (json.images[0].url || json.images[0])) ||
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
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
        Accept: "application/json",
      },
      body: JSON.stringify(body || {}),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw apiError(`ESDEATH ${path} HTTP ${res.status}: ${text.slice(0, 180)}`, res.status, null);
    }
    if (!res.ok || json.success === false) {
      const msg = errorMessage(json, `ESDEATH ${path} HTTP ${res.status}`);
      _noteApiError(msg);
      throw apiError(msg, res.status, json);
    }
    _noteApiOk();
    return normalizeMedia(json);
  } catch (e) {
    // v2.6.223 · timeout propio marcado para reintentos/mensajes claros
    if (e?.name === "AbortError" || /aborted/i.test(String(e?.message || ""))) {
      const err = new Error(`ESDEATH ${path}: timeout ${Math.round(timeoutMs / 1000)}s`);
      err.code = "TIMEOUT";
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/**
 * v2.6.223 · Error de la API con datos útiles para el bot:
 * status HTTP y code (TOO_LONG 413, PROCESSING 202, NO_SPACE 507 desde
 * la API 1.6.3). Con la 1.6.2 el texto «No space left on device» también
 * se reconoce como NO_SPACE.
 */
function apiError(msg, status, json) {
  const err = new Error(msg);
  err.status = status;
  let code = json && typeof json.code === "string" ? json.code : null;
  if (!code && /no space left|errno 28|enospc|sin espacio/i.test(String(msg))) code = "NO_SPACE";
  if (!code && status === 413) code = "TOO_LONG";
  if (code) err.code = code;
  if (json && json.durationSec != null) err.durationSec = Number(json.durationSec) || null;
  if (json && json.retry_after != null) err.retryAfter = Number(json.retry_after) || null;
  return err;
}

async function esdeathGet(path, query = {}, timeoutMs = 30_000) {
  if (!BASE_URL || BASE_URL.includes("undefined")) {
    throw new Error("ESDEATH_API_BASE no configurada");
  }
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const url = `${BASE_URL}${path}${qs.toString() ? `?${qs}` : ""}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { "x-api-key": API_KEY, Accept: "application/json" },
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`ESDEATH GET ${path} HTTP ${res.status}: ${text.slice(0, 180)}`);
    }
    if (!res.ok || json.success === false) {
      const msg = errorMessage(json, `ESDEATH GET ${path} HTTP ${res.status}`);
      _noteApiError(msg);
      throw new Error(msg);
    }
    _noteApiOk();
    return normalizeMedia(json);
  } finally {
    clearTimeout(t);
  }
}

async function upscale(url) {
  return esdeathRequest("/api/upscale", { url }, 60_000);
}

async function health() {
  return esdeathGet("/api/health", {}, 15_000);
}

async function facebookDownload(url, opts = {}) {
  return esdeathRequest(
    "/api/facebook",
    { url, upload: opts.upload !== undefined ? opts.upload : UPLOAD },
    60_000,
  );
}

// v2.6.223 · TikTok largos (4-5 min) tardaban ~51 s en Altare y el bot
// cortaba a los 60 s: ahora 110 s (TIKTOK_API_TIMEOUT_MS).
const TIKTOK_API_TIMEOUT_MS = Number(process.env.TIKTOK_API_TIMEOUT_MS) || 110_000;
async function tiktokDownload(url, type = "video", opts = {}) {
  return esdeathRequest(
    "/api/tiktok",
    {
      url,
      type,
      upload: opts.upload !== undefined ? opts.upload : UPLOAD,
    },
    opts.timeoutMs || TIKTOK_API_TIMEOUT_MS,
  );
}

async function tiktokSearch(q, count = 10) {
  const json = await esdeathRequest("/api/tiktok/search", { q, keyword: q, count }, 30_000);
  const list = json.result || json.items || json.results || json.data || [];
  return Array.isArray(list) ? list : [];
}

async function instagramDownload(url, opts = {}) {
  return esdeathRequest(
    "/api/instagram",
    { url, upload: opts.upload !== undefined ? opts.upload : UPLOAD },
    60_000,
  );
}

// v2.6.179 · /api/spotify acepta link de track ({url}) o texto ({query}:
// busca y baja la canción ya etiquetada). Antes !music con texto caía a
// Alyacore, cuyas claves murieron (401 «Key no registrada»).
async function spotifyDownload(urlOrQuery, opts = {}) {
  const q = String(urlOrQuery || "").trim();
  const body = /open\.spotify\.com\/track\//i.test(q) ? { url: q } : { query: q };
  return esdeathRequest("/api/spotify", body, 90_000);
}

async function mediafireDownload(url) {
  return esdeathRequest("/api/mediafire", { url }, 45_000);
}

async function twitterDownload(url) {
  return esdeathRequest("/api/twitter", { url }, 30_000);
}

async function pinterestSearch(query) {
  try {
    const json = await esdeathRequest("/api/pinterest", { q: query }, 20_000);
    const list = json.result || json.items || json.results || json.data || [];
    return Array.isArray(list) ? list : [];
  } catch {
    const json = await esdeathGet("/api/pinterest", { q: query }, 20_000);
    const list = json.result || json.items || json.results || json.data || [];
    return Array.isArray(list) ? list : [];
  }
}

async function pinterestPin(url) {
  // Preferir endpoint de descarga por URL. /api/pinterest con url corta (pin.it)
  // a veces responde como *búsqueda* ({ result: [...] }) en vez de un pin.
  try {
    const json = await esdeathRequest("/dl/pinterestimg", { url }, 25_000);
    if (json?.url || json?.image || json?.dl) return json;
  } catch (_) {}
  try {
    const json = await esdeathGet("/dl/pinterestimg", { url }, 25_000);
    if (json?.url || json?.image || json?.dl) return json;
  } catch (_) {}
  const json = await esdeathRequest("/api/pinterest", { url }, 20_000);
  // Si vino como lista de búsqueda, tomar el primer item con imagen
  const list = json?.result || json?.items || json?.results;
  if (Array.isArray(list) && list.length) {
    const first = list.find((x) => x && (x.image || x.url || x.dl)) || list[0];
    return {
      ...json,
      url: first.image || first.url || first.dl,
      image: first.image || first.url || first.dl,
      title: first.title || json.title || null,
      dl: first.dl || first.image || first.url,
    };
  }
  return json;
}

async function pinterestVideoSearch(query) {
  const json = await esdeathRequest("/search/pinterestvideo", { query }, 25_000);
  return json.videos || json.items || json.result?.videos || [];
}

async function stalkTiktok(username) {
  const json = await esdeathRequest("/stalk/tiktok", { username }, 30_000);
  return json.result || json;
}

async function stalkYoutube(username) {
  const json = await esdeathRequest("/stalk/youtube", { username }, 35_000);
  return json.result || json;
}

async function tts(text, lang = "es", effect) {
  const body = { text, lang };
  if (effect) body.effect = effect;
  return esdeathRequest("/api/tts", body, 60_000);
}

async function songfinder(opts = {}) {
  const body = {};
  if (opts.q || opts.query) body.q = opts.q || opts.query;
  if (opts.url) body.url = opts.url;
  return esdeathRequest("/api/songfinder", body, 45_000);
}

async function waifuFetch(opts = {}) {
  const body = {};
  if (opts.category) body.category = opts.category;
  if (opts.nsfw != null) body.nsfw = opts.nsfw;
  try {
    return await esdeathRequest("/api/waifu", body, 20_000);
  } catch {
    return esdeathGet("/api/waifu", body, 20_000);
  }
}

async function rwFetch() {
  try {
    return await esdeathGet("/api/rw", {}, 15_000);
  } catch {
    return esdeathRequest("/api/rw", {}, 15_000);
  }
}

async function reactFetch(action = "hug") {
  try {
    return await esdeathGet("/api/react", { action }, 15_000);
  } catch {
    return esdeathRequest("/api/react", { action }, 15_000);
  }
}

async function rule34(opts = {}) {
  const q = {
    tags: opts.tags || "1girl",
    limit: opts.limit || 1,
    random: opts.random !== false,
  };
  try {
    return await esdeathGet("/api/rule34", q, 20_000);
  } catch {
    return esdeathRequest("/api/rule34", q, 20_000);
  }
}

async function gelbooru(opts = {}) {
  const q = {
    tags: opts.tags || "1girl",
    limit: opts.limit || 30,
    random: opts.random !== false,
  };
  try {
    return await esdeathGet("/api/gelbooru", q, 20_000);
  } catch {
    return esdeathRequest("/api/gelbooru", q, 20_000);
  }
}

async function danbooru(opts = {}) {
  const q = {
    tags: opts.tags || "1girl",
    limit: opts.limit || 20,
    random: opts.random !== false,
  };
  try {
    return await esdeathGet("/api/danbooru", q, 20_000);
  } catch {
    return esdeathRequest("/api/danbooru", q, 20_000);
  }
}

async function nsfwReact(category = "neko") {
  try {
    return await esdeathGet("/api/nsfw/react", { cat: category }, 15_000);
  } catch {
    return esdeathRequest("/api/nsfw/react", { cat: category }, 15_000);
  }
}

async function youtubeDl(url, type = "video", quality, opts = {}) {
  // v2.6.135: upload:true por defecto → Permafrost (WA reproduce).
  // Solo link directo si opts.upload === false.
  const doUpload = opts.upload !== false;
  const body = { url, type, upload: doUpload };
  if (quality) body.quality = quality;
  return esdeathRequest("/api/youtube", body, doUpload ? 120_000 : 25_000);
}

async function youtubeSearch(query) {
  try {
    const json = await esdeathRequest("/api/youtube/search", { q: query });
    const list = json.result || json.items || json.results || json.data || [];
    return Array.isArray(list) ? list : [];
  } catch {
    const json = await esdeathGet("/api/youtube/search", { q: query });
    const list = json.result || json.items || json.results || json.data || [];
    return Array.isArray(list) ? list : [];
  }
}

async function brat(text, opts = {}) {
  return esdeathRequest(
    "/api/brat",
    { text, json: true, ...opts },
    30_000,
  );
}

async function bratv(text, opts = {}) {
  return esdeathRequest(
    "/api/bratv",
    { text, format: opts.format || "webp", json: true, ...opts },
    45_000,
  );
}

async function toimg(url, opts = {}) {
  return esdeathRequest("/api/toimg", { url, ...opts }, 30_000);
}

async function toimgvid(url, opts = {}) {
  return esdeathRequest("/api/toimgvid", { url, ...opts }, 45_000);
}

// 2026-11-25 (Ellen): aiImage() eliminado; la IA ahora
// vive en lib/aiProvider.js.

async function animeSearch(q, limit = 10) {
  const json = await esdeathGet("/api/anime/search", { q, limit }, 30_000);
  const list = json.results || json.items || json.result || [];
  return Array.isArray(list) ? list : [];
}

async function animeInfo(opts = {}) {
  const json = await esdeathGet("/api/anime/info", opts, 30_000);
  return json.result || json;
}

async function animeTrending(limit = 10) {
  const json = await esdeathGet("/api/anime/trending", { limit }, 30_000);
  const list = json.results || json.items || json.result || [];
  return Array.isArray(list) ? list : [];
}

async function unifiedFetch(url, opts = {}) {
  return esdeathRequest("/api/v1/fetch", {
    url,
    upload: opts.upload !== undefined ? opts.upload : UPLOAD,
    type: opts.type,
  });
}

module.exports = {
  apiError,
  TIKTOK_API_TIMEOUT_MS,
  BASE_URL,
  API_KEY,
  UPLOAD,
  esdeathRequest,
  esdeathGet,
  health,
  facebookDownload,
  tiktokDownload,
  tiktokSearch,
  instagramDownload,
  spotifyDownload,
  mediafireDownload,
  twitterDownload,
  pinterestSearch,
  pinterestPin,
  pinterestVideoSearch,
  stalkTiktok,
  stalkYoutube,
  tts,
  songfinder,
  waifuFetch,
  rwFetch,
  reactFetch,
  rule34,
  gelbooru,
  danbooru,
  nsfwReact,
  upscale,
  youtubeDl,
  youtubeSearch,
  brat,
  bratv,
  animeSearch,
  animeInfo,
  animeTrending,
  toimg,
  toimgvid,
  unifiedFetch,
};
