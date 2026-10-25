// lib/youtube-scraper.js
// Cliente de esdeath-api (YouTube audio/video) a prueba de Cloudflare:
//  - User-Agent de navegador real (evita challenge/bloqueo a clientes Node)
//  - Parseo defensivo de JSON con 1 reintento
//  - Flujo en 2 pasos: upload:false (rápido) + probe de la URL directa
//  - Fallback automático a modo CDN (upload:true) si la URL directa no responde
//  - Timeouts sincronizados con la API: audio 30s · video 90s
const API_BASE = "https://optishield.uk/dd9d1773-7e04-4a1d-a7da-507c9f8640b7/3000";

const BROWSER_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

const YT_REGEX =
  /(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

async function apiJson(path, body, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(API_BASE + path, {
      method: "POST",
      headers: BROWSER_HEADERS,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Respuesta no-JSON de esdeath-api (${path}): ${text.slice(0, 120)}`);
    }
    if (!res.ok) {
      throw new Error(`esdeath-api HTTP ${res.status}: ${data?.error || text.slice(0, 120)}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// 1 reintento tras 1.5s (glitch de CF o reinicio puntual del origen)
async function apiJsonRetry(path, body, timeoutMs = 30000) {
  try {
    return await apiJson(path, body, timeoutMs);
  } catch (e) {
    await new Promise((r) => setTimeout(r, 1500));
    return apiJson(path, body, timeoutMs + 15000);
  }
}

async function youtubeSearch(query) {
  const data = await apiJsonRetry("/api/youtube/search", { q: query });
  return data.items || [];
}

function isYoutubeUrl(text) {
  return YT_REGEX.test(text || "");
}

async function resolveVideoUrl(query) {
  if (isYoutubeUrl(query)) return query;
  const items = await youtubeSearch(query);
  if (!items.length) throw new Error(`Sin resultados para: ${query}`);
  return items[0].url;
}

// Probe: confirma que la URL es descargable DESDE este host sin consumirla
async function probeUrl(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_HEADERS["User-Agent"], Range: "bytes=0-1" },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.body && res.body.cancel) await res.body.cancel();
    return res.ok || res.status === 206;
  } catch {
    return false;
  }
}

async function youtubeDownload(query, type = "audio", quality) {
  const videoUrl = await resolveVideoUrl(query);
  const base = { url: videoUrl, type };
  if (quality) base.quality = quality;

  // ⏱️ Sincronizado con los timeouts de la API: audio ≤25s, video ≤40s
  const timeout = type === "video" ? 90000 : 30000;

  // PASO 1: modo rápido (upload:false) → URL directa del motor ganador
  const info = await apiJsonRetry("/api/youtube", { ...base, upload: false }, timeout);
  if (!info?.url) throw new Error("esdeath-api no devolvió URL de descarga");

  // PASO 2: probe de la URL directa desde el bot
  if (await probeUrl(info.url)) return info;

  // PASO 3: fallback a modo CDN (upload:true)
  const cdn = await apiJsonRetry("/api/youtube", base, timeout);
  const cdnUrl =
    cdn.cdn_url || cdn.url_cdn || cdn.public_url || cdn.media_url || cdn.url || cdn.download_url;
  if (!cdnUrl) throw new Error("esdeath-api no devolvió URL de CDN");
  return { ...cdn, url: cdnUrl };
}

module.exports = { youtubeDownload, youtubeSearch, isYoutubeUrl, API_BASE };