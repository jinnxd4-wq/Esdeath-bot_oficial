// lib/ytSearch.js — v2.6.67
// Búsqueda de YouTube para !play / !mp4 / !ytsearch.
//
// Causa raíz que arregla (2026-12-01, bot en 2.6.66): la búsqueda por
// texto dependía del scrape de yt-search a youtube.com/results, que
// desde IPs de datacenter muere con HPE_HEADER_OVERFLOW (YouTube
// responde con cabeceras > 16 KB). El único respaldo de !play era
// Salya search_youtube, cuyo host estaba caído (502): el error final
// era un "HTTP 502" pelado antes de llegar a las APIs de descarga.
// En !mp4 el error del scrape se mostraba crudo (volcado JSON).
//
// Cadena nueva (medida en vivo 2026-12-01, orden por fiabilidad):
//   Alyacore /search/yt → Esdeath /api/youtube/search → scrape
//   endurecido → Evogb /search/yt → Salya → OptiShield ytsearch.
// Con cobertura (hedge): si una fuente tarda >2,5 s se lanza la
// siguiente en paralelo; gana la primera con resultados usables.
//
// Con URL directa (videoId) NO se busca: bypass con la URL canónica
// (basta para las APIs de descarga) + enriquecimiento best-effort
// vía oEmbed (título/canal/miniatura) que nunca bloquea ni lanza.
"use strict";

const http = require("http");
const https = require("https");
const { hedged } = require("./hedge");
const { summarizeFailures } = require("./playCandidates");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const YT_REGEX =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/)|[?&]v=)([a-zA-Z0-9_-]{11})/;

function extractVideoId(text) {
  const m = String(text || "").match(YT_REGEX);
  return m ? m[1] : null;
}

/** "2:50" / "1:02:03" / 170 / "170" → segundos (null si no se puede). */
function parseDurationToSec(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return Number(s) || null;
  const parts = s.split(":").map((p) => Number(p));
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0) || null;
}

function secToTimestamp(sec) {
  const s = Number(sec);
  if (!Number.isFinite(s) || s <= 0) return null;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Vistas: número, "1.2K", "3,4M", "1.234.567" → entero. */
function parseViews(value) {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? Math.floor(value) : 0;
  const raw = String(value).trim();
  const abbrev = raw.match(/^([\d.,]+)\s*([kmb])$/i);
  if (abbrev) {
    const n = parseFloat(abbrev[1].replace(",", "."));
    if (!Number.isFinite(n)) return 0;
    const mult = { k: 1e3, m: 1e6, b: 1e9 }[abbrev[2].toLowerCase()] || 1;
    return Math.floor(n * mult);
  }
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function pickThumb(v) {
  const cands = [v?.thumbnail, v?.image, v?.banner, v?.cover, v?.miniatura, v?.thumbnails];
  for (const c of cands) {
    if (typeof c === "string" && /^https?:\/\//i.test(c)) return c;
    if (Array.isArray(c)) {
      for (const t of c) {
        const u = typeof t === "string" ? t : t?.url;
        if (typeof u === "string" && /^https?:\/\//i.test(u)) return u;
      }
    }
    if (c && typeof c === "object" && typeof c.url === "string") return c.url;
  }
  return null;
}

function pickChannel(v) {
  const raw = v?.channel ?? v?.canal ?? v?.autor ?? v?.author;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (raw && typeof raw === "object") return raw.name || raw.nombre || raw.title || null;
  return null;
}

/** Normaliza un item crudo de cualquier proveedor a la forma común. */
function normalizeItem(raw, source) {
  if (!raw || typeof raw !== "object") return null;
  const videoId =
    raw.videoId ||
    raw.id ||
    extractVideoId(raw.url || raw.link || "") ||
    null;
  const url = raw.url || raw.link || (videoId ? `https://youtu.be/${videoId}` : null);
  if (!url || !videoId) return null;
  const durationSec = parseDurationToSec(raw.durationSec ?? raw.duration ?? raw.timestamp ?? raw.duracion);
  return {
    videoId,
    url: `https://youtu.be/${videoId}`,
    title: String(raw.title || raw.titulo || "Sin título").slice(0, 120),
    channel: pickChannel(raw) || "Desconocido",
    duration: secToTimestamp(durationSec),
    durationSec,
    views: parseViews(raw.views ?? raw.vistas ?? raw.viewCount),
    thumbnail: pickThumb(raw) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    ago: raw.ago || raw.uploaded || raw.publicado || null,
    source,
  };
}

function normalizeList(list, source) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const item = normalizeItem(raw, source);
    if (item) out.push(item);
  }
  return out;
}

// ── Proveedores de búsqueda por API ──────────────────────────────────

async function searchAlyacore(query, deps) {
  const { fetchAlyacoreDl } = require("./alyacoreDl");
  const { json } = await fetchAlyacoreDl("/search/yt", { query }, { timeoutMs: deps.timeoutMs || 10_000 });
  const list = json?.result || json?.results || json?.data || json?.videos || [];
  return normalizeList(list, require("./alyacoreDl").apiLabel()); // v2.6.205 · etiqueta real
}

async function searchEsdeath(query, deps) {
  const esdeath = require("./esdeath");
  // POST: el GET devuelve items:[] (verificado en vivo 2026-12-01).
  const json = await esdeath.esdeathRequest("/api/youtube/search", { q: query }, deps.timeoutMs || 10_000);
  return normalizeList(json?.items || json?.results || [], "Esdeath");
}

async function searchEvogb(query, deps) {
  const settings = require("../settings");
  const { isRealKey } = require("./playCandidates");
  const attempt = async (base, key) => {
    const qs = new URLSearchParams({ query, key });
    const res = await deps.fetchImpl(`${base}/search/yt?${qs}`, {
      headers: { accept: "application/json", "user-agent": BROWSER_UA },
      signal: AbortSignal.timeout(deps.timeoutMs || 10_000),
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new Error(`no-JSON HTTP ${res.status}`); }
    if (!res.ok || json?.status === false) throw new Error(json?.message || `HTTP ${res.status}`);
    return json.result || json.data || [];
  };
  try {
    return normalizeList(await attempt("https://api.evogb.org", settings.apis?.evogb || ""), "Evogb");
  } catch (e) {
    if (!isRealKey(settings.apis?.stellarwa)) throw e;
    return normalizeList(await attempt("https://api.stellarwa.xyz", settings.apis.stellarwa), "Stellarwa");
  }
}

async function searchSalya(query, deps) {
  const { salyaSearchYoutube } = require("./salya");
  const results = await salyaSearchYoutube(query, { timeoutMs: deps.timeoutMs || 8_000 });
  return normalizeList(results, "Salya");
}

async function searchOptiShield(query, deps) {
  const { getOptiShield } = require("./optishield");
  const api = await getOptiShield();
  // El cliente vendor puede tardar minutos (medido: 158 s); tope duro.
  const out = await Promise.race([
    api.scraper("ytsearch", { query, maxResults: 10 }),
    new Promise((_, rej) => setTimeout(() => rej(new Error("timeout 15s")), deps.timeoutMs || 15_000)),
  ]);
  const list =
    out?.result?.data || out?.result?.results || out?.result || out?.data || out?.results || [];
  const arr = Array.isArray(list) ? list : list?.videos || list?.results || [];
  return normalizeList(arr, "OptiShield");
}

// ── Scrape endurecido de youtube.com/results ─────────────────────────
// El fallo HPE_HEADER_OVERFLOW nace en el parser HTTP de Node
// (llhttp): YouTube responde a IPs de datacenter con cabeceras que
// superan el límite por defecto de 16 KB. `maxHeaderSize` en las
// opciones de http(s).get sube ese límite desde código (sin flags
// de arranque: el bot arranca con `node index.js` en paneles).
// La cookie CONSENT/SOCS evita la cadena de redirecciones de
// consentimiento que infla las cabeceras.

const SCRAPE_HEADERS = {
  "user-agent": BROWSER_UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9,es;q=0.8",
  cookie:
    "CONSENT=YES+cb.20240101-00-p0.en+FX+000; SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjQwMTAxLjA3X3AxGgJlbiACGgYIgJnsrwY",
};
const SCRAPE_MAX_HEADER_SIZE = 131072; // 128 KB (defecto Node: 16 KB)
const SCRAPE_MAX_BODY = 3 * 1024 * 1024;

/** GET de página con límite de cabeceras amplio; sigue ≤3 redirecciones. */
function fetchPage(url, { timeoutMs = 14_000, maxRedirects = 3, headers = SCRAPE_HEADERS } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "http:" ? http : https;
    const req = lib.get(
      u,
      { maxHeaderSize: SCRAPE_MAX_HEADER_SIZE, headers, timeout: timeoutMs },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && maxRedirects > 0) {
          res.resume();
          const next = new URL(res.headers.location, u).toString();
          resolve(fetchPage(next, { timeoutMs, maxRedirects: maxRedirects - 1, headers }));
          return;
        }
        const chunks = [];
        let size = 0;
        res.on("data", (c) => {
          size += c.length;
          if (size <= SCRAPE_MAX_BODY) chunks.push(c);
          else res.destroy();
        });
        res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      }
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/** Extrae el objeto JSON que sigue a un marcador, balanceando llaves. */
function extractJsonAfter(html, marker) {
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = html.indexOf("{", idx + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

function runsText(runs) {
  if (!Array.isArray(runs)) return null;
  const t = runs.map((r) => r?.text || "").join("").trim();
  return t || null;
}

/** Recorre el ytInitialData buscando videoRenderer (sin rutas fijas). */
function collectVideoRenderers(node, out = [], depth = 0) {
  if (!node || typeof node !== "object" || depth > 14 || out.length >= 30) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out, depth + 1);
    return out;
  }
  const vr = node.videoRenderer;
  if (vr && typeof vr === "object" && vr.videoId) {
    out.push({
      videoId: vr.videoId,
      title: runsText(vr.title?.runs) || vr.title?.simpleText || null,
      duration: vr.lengthText?.simpleText || null,
      views: vr.viewCountText?.simpleText || vr.shortViewCountText?.simpleText || null,
      channel: runsText(vr.ownerText?.runs) || runsText(vr.longBylineText?.runs) || null,
      thumbnail: vr.thumbnail?.thumbnails?.[vr.thumbnail.thumbnails.length - 1]?.url || null,
      ago: vr.publishedTimeText?.simpleText || null,
    });
    return out;
  }
  for (const key of Object.keys(node)) collectVideoRenderers(node[key], out, depth + 1);
  return out;
}

function parseSearchHtml(html) {
  const data = extractJsonAfter(html, "ytInitialData");
  if (!data) return [];
  return normalizeList(collectVideoRenderers(data), "YouTube (scrape)");
}

async function searchScrape(query, deps) {
  const base = deps.scrapeBaseUrl || "https://www.youtube.com/results";
  const url = `${base}?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
  const { status, body } = await (deps.fetchPageImpl || fetchPage)(url, { timeoutMs: deps.timeoutMs || 14_000 });
  if (status >= 400) throw new Error(`HTTP ${status}`);
  const items = parseSearchHtml(body);
  if (!items.length) {
    if (/consent\.youtube|before you continue/i.test(body)) {
      throw new Error("YouTube pidió consentimiento (scrape bloqueado)");
    }
    throw new Error("sin resultados (scrape)");
  }
  return items;
}

// ── oEmbed: metadata ligera por ID (best-effort, nunca lanza) ────────

async function fetchOEmbed(videoId, deps) {
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://youtu.be/${videoId}`)}&format=json`;
    const res = await deps.fetchImpl(url, {
      headers: { "user-agent": BROWSER_UA, accept: "application/json" },
      signal: AbortSignal.timeout(deps.oembedTimeoutMs || 4_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.title) return null;
    return {
      title: String(json.title).slice(0, 120),
      channel: json.author_name || null,
      thumbnail: json.thumbnail_url || null,
    };
  } catch {
    return null;
  }
}

// ── Orquestación ─────────────────────────────────────────────────────

class SearchError extends Error {
  constructor(message, failures) {
    super(message);
    this.name = "SearchError";
    this.isSearchError = true;
    this.failures = failures || [];
  }
}

function defaultProviders() {
  return [
    { name: "ES-DEATH.API", fn: (q, d) => searchEsdeath(q, d) },
    { name: "Alyacore", fn: (q, d) => searchAlyacore(q, d) },
    { name: "YouTube (scrape)", fn: (q, d) => searchScrape(q, d) },
    { name: "Evogb", fn: (q, d) => searchEvogb(q, d) },
    { name: "Salya", fn: (q, d) => searchSalya(q, d) },
    { name: "OptiShield", fn: (q, d) => searchOptiShield(q, d) },
  ];
}

const baseDeps = {
  fetchImpl: (...args) => fetch(...args),
  fetchPageImpl: null, // null → fetchPage interno
  oembedImpl: null, // null → fetchOEmbed interno
  providers: null, // null → defaultProviders()
  hedgeMs: 2500,
};
let testDeps = null;

function resolveDeps(deps) {
  return { ...baseDeps, ...(testDeps || {}), ...(deps || {}) };
}

/** Solo para tests/harness: fija dependencias y devuelve restaurador. */
function _setDepsForTests(partial) {
  const prev = testDeps;
  testDeps = { ...(testDeps || {}), ...(partial || {}) };
  return () => { testDeps = prev; };
}

/**
 * Busca videos por texto. Devuelve items normalizados (≥1) o lanza
 * SearchError con .failures por fuente (mensajes crudos; el resumen
 * y el saneado los pone la tarjeta).
 */
async function searchVideos(query, deps) {
  const d = resolveDeps(deps);
  const q = String(query || "").trim();
  if (!q) throw new SearchError("No pude buscar el video: búsqueda vacía.", []);
  const providers = d.providers || defaultProviders();
  const failures = [];
  const starters = providers.map((p) => ({
    name: p.name,
    fn: async () => {
      const items = await p.fn(q, d);
      if (!Array.isArray(items) || !items.length) throw new Error("sin resultados");
      return items;
    },
  }));
  try {
    for await (const items of hedged(starters, { hedgeMs: d.hedgeMs, failures })) {
      if (items && items.length) return items;
    }
  } catch (_) {
    // hedged lanza cuando ningún starter entrega; failures ya viene lleno.
  }
  const summary = summarizeFailures(failures, 150);
  throw new SearchError(
    `No pude buscar el video (falló la búsqueda en todas las fuentes: ${summary}).`,
    failures
  );
}

/**
 * Info de un video para !play/!mp4.
 * - URL/ID: bypass sin búsqueda (info mínima + oEmbed best-effort).
 * - Texto: searchVideos → primer resultado.
 * Devuelve { videoId, url, title, channel, duration, durationSec,
 * views, thumbnail, source }.
 */
async function resolveVideoInfo(query, deps) {
  const d = resolveDeps(deps);
  const videoId = extractVideoId(query);
  if (videoId) {
    const enriched = d.oembedImpl ? await d.oembedImpl(videoId, d).catch(() => null) : await fetchOEmbed(videoId, d);
    return {
      videoId,
      url: `https://youtu.be/${videoId}`,
      title: enriched?.title || null,
      channel: enriched?.channel || "Desconocido",
      duration: null,
      durationSec: null,
      views: 0,
      thumbnail: enriched?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      source: enriched ? "URL directa (oEmbed)" : "URL directa",
    };
  }
  const items = await searchVideos(query, d);
  return items[0];
}

module.exports = {
  extractVideoId,
  parseDurationToSec,
  secToTimestamp,
  parseViews,
  normalizeItem,
  normalizeList,
  searchVideos,
  resolveVideoInfo,
  fetchOEmbed,
  fetchPage,
  parseSearchHtml,
  extractJsonAfter,
  SearchError,
  SCRAPE_MAX_HEADER_SIZE,
  _setDepsForTests,
  _providers: { searchAlyacore, searchEsdeath, searchScrape, searchEvogb, searchSalya, searchOptiShield },
};
