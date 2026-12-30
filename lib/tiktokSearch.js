// lib/tiktokSearch.js — búsqueda de videos de TikTok con fallback.
// v2.6.29 · El comando !tts (handleTiktokSearch en main.js) solo probaba
// ESDEATH /api/tiktok/search, que está caído: en vivo el 2026-11-27 devolvió
// HTTP 404 (HTML) y luego timeout, mientras Alyacore /search/tiktok devolvió
// 10 resultados. Ahora Alyacore va primero y Esdeath solo de respaldo — el
// mismo orden que ya usaba plugins/tiktok.js. Los resultados se normalizan a
// una sola forma { id, url, title, author, authorId, plays, dl } y la
// propiedad .via dice qué API respondió (v2.6.122: la propia primero).
"use strict";

function normalizeTiktokItems(arr) {
  const out = [];
  for (const it of Array.isArray(arr) ? arr : []) {
    if (!it || typeof it !== "object") continue;
    const author = it.author?.unique_id || it.author || it.nickname || it.authorId || "?";
    const item = {
      id: it.id ? String(it.id) : null,
      url: it.url || (it.id && author !== "?" ? `https://www.tiktok.com/@${author}/video/${it.id}` : null),
      title: it.title || it.desc || "",
      author: typeof author === "string" ? author : "?",
      authorId: it.author?.unique_id || it.authorId || null,
      plays: it.play_count ?? it.plays ?? it.playCount ?? "?",
      dl: it.dl || it.video || it.play || null,
    };
    if (item.id || item.url || item.dl) out.push(item);
  }
  return out;
}

async function defaultAlyacoreSearch(query) {
  const { fetchAlyacoreDl } = require("./alyacoreDl");
  const { data } = await fetchAlyacoreDl("/search/tiktok", { query });
  return Array.isArray(data) ? data : (data?.result || data?.videos || data?.results || data?.items || data?.data || []);
}

async function defaultEsdeathSearch(query, count) {
  const esdeath = require("./esdeath");
  const res = await esdeath.tiktokSearch(query, count);
  return Array.isArray(res) ? res : (res?.result || res?.items || res?.results || res?.data || []);
}

// ── v2.6.104 · Respaldos sin clave ────────────────────────────────────────
// Alyacore /search/tiktok dejó de devolver resultados (clave #1 sin
// registrar, clave #2 «sin resultados» para todo) y Esdeath sigue 404.
// Brave Search devuelve los enlaces de TikTok en su HTML (verificado en
// vivo) y tikwm da URLs directas de reproducción (puede dar 403 por
// Cloudflare según la IP del servidor, por eso va después de Brave).
const SEARCH_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function extractTiktokLinks(html, limit = 10) {
  const seen = new Set();
  const items = [];
  const re = /tiktok\.com\/(@[\w.\-]+)\/video\/(\d+)/g;
  let m;
  while ((m = re.exec(String(html || ""))) && items.length < limit) {
    const key = `${m[1]}/${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ id: m[2], author: m[1].replace(/^@/, ""), url: `https://www.tiktok.com/${m[1]}/video/${m[2]}` });
  }
  return items;
}

async function defaultBraveSearch(query, count) {
  const q = `site:tiktok.com ${query}`;
  const url = `https://search.brave.com/search?q=${encodeURIComponent(q)}&source=web`;
  // UA simple primero: con UA de Chrome completo Brave devuelve 429.
  let res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "es-ES,es;q=0.9" },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 429) {
    // Brave limita por IP si se le pide mucho seguido: un reintento
    // corto con otro UA suele pasar; si no, cae al siguiente respaldo.
    await new Promise((r) => setTimeout(r, 2_500));
    res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36", "Accept-Language": "es-ES,es;q=0.9" },
      signal: AbortSignal.timeout(20_000),
    });
  }
  if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
  return extractTiktokLinks(await res.text(), count);
}

/** Extrae items de la respuesta JSON de la búsqueda web de TikTok. */
function parseTiktokItemList(json) {
  const list = json?.item_list || json?.itemList || (Array.isArray(json?.data) ? json.data.map((d) => d?.item || d) : []);
  const out = [];
  for (const it of Array.isArray(list) ? list : []) {
    if (!it || typeof it !== "object") continue;
    const unique = it.author?.uniqueId || it.author?.unique_id || "";
    const id = it.id || it.video?.id || "";
    if (!id || !unique) continue;
    out.push({
      id: String(id),
      title: it.desc || it.title || "",
      author: { unique_id: unique },
      url: `https://www.tiktok.com/@${unique}/video/${id}`,
      play_count: it.stats?.playCount ?? it.statsV2?.playCount,
    });
  }
  return out;
}

/**
 * Búsqueda en la web de TikTok (api/search/item/full): primero pide la
 * página de búsqueda para la cookie ttwid y luego el JSON de resultados.
 * Sin clave; TikTok puede tardar o limitar según la IP del servidor.
 */
async function defaultTiktokWebSearch(query, count) {
  const page = await fetch(`https://www.tiktok.com/search?q=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": SEARCH_UA, "Accept-Language": "es-ES,es;q=0.9" },
    signal: AbortSignal.timeout(15_000),
  });
  const cookies = (page.headers.getSetCookie ? page.headers.getSetCookie() : [])
    .map((c) => c.split(";")[0])
    .join("; ");
  await page.text().catch(() => "");
  const msToken = (cookies.match(/msToken=([^;]+)/) || [])[1] || "";
  const deviceId = String(7_200_000_000_000_000_000n + BigInt(Math.floor(Math.random() * 1e12)));
  const params = new URLSearchParams({
    aid: "1988",
    app_name: "tiktok_web",
    device_platform: "web_pc",
    device_id: deviceId,
    region: "US",
    os: "windows",
    referer: "",
    cookie_enabled: "true",
    screen_width: "1920",
    screen_height: "1080",
    browser_language: "es-ES",
    browser_platform: "Win32",
    browser_name: "Mozilla",
    browser_version: "5.0",
    browser_online: "true",
    keyword: query,
    count: String(count || 10),
    cursor: "0",
    web_search_code: "tiktok_desktop_search",
  });
  if (msToken) params.set("msToken", msToken);
  const res = await fetch(`https://www.tiktok.com/api/search/item/full/?${params}`, {
    headers: { "User-Agent": SEARCH_UA, Cookie: cookies, Referer: `https://www.tiktok.com/search?q=${encodeURIComponent(query)}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`TikTokWeb HTTP ${res.status}`);
  const json = await res.json().catch(() => null);
  const items = parseTiktokItemList(json);
  if (!items.length) throw new Error("TikTokWeb sin items");
  return items;
}

async function defaultBingSearch(query, count) {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(`site:tiktok.com ${query}`)}&count=30`;
  const res = await fetch(url, {
    headers: { "User-Agent": SEARCH_UA, "Accept-Language": "es-ES,es;q=0.9" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Bing HTTP ${res.status}`);
  const html = await res.text();
  // Bing envuelve los destinos en /ck/a?...&u=a1<base64>: se decodifican
  // para recuperar la URL real de TikTok.
  const decoded = [];
  for (const m of html.matchAll(/u=a1([A-Za-z0-9+/=_-]+)/g)) {
    try {
      decoded.push(Buffer.from(m[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    } catch (_) {}
  }
  const items = extractTiktokLinks(decoded.join("\n"), count);
  return items.length ? items : extractTiktokLinks(html, count);
}

async function defaultDdgSearch(query, count) {
  const res = await fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(`site:tiktok.com ${query}`)}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`DDG HTTP ${res.status}`);
  return extractTiktokLinks(await res.text(), count);
}

async function defaultTikwmFeedSearch(query) {
  const res = await fetch(
    `https://www.tikwm.com/api/feed/search?keywords=${encodeURIComponent(query)}&count=10&cursor=0&web=1&hd=1`,
    { headers: { "User-Agent": SEARCH_UA, Referer: "https://www.tikwm.com/" }, signal: AbortSignal.timeout(20_000) }
  );
  if (!res.ok) throw new Error(`tikwm-feed HTTP ${res.status}`);
  const json = await res.json().catch(() => null);
  const videos = json?.data?.videos;
  if (json?.code !== 0 || !Array.isArray(videos) || !videos.length) throw new Error("tikwm-feed sin resultados");
  return videos.map((v) => ({
    id: v.video_id || v.id,
    title: v.title || "",
    author: { unique_id: v.author?.unique_id || "" },
    dl: v.hdplay || v.play || null,
    play_count: v.play_count,
  }));
}

async function defaultTikwmSearch(query) {
  const body = new URLSearchParams({ keywords: query, count: "10", cursor: "0", web: "1", hd: "1" });
  const res = await fetch("https://www.tikwm.com/api/feed/search", {
    method: "POST",
    headers: { "User-Agent": SEARCH_UA, "Content-Type": "application/x-www-form-urlencoded", Referer: "https://www.tikwm.com/" },
    body,
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`tikwm HTTP ${res.status}`);
  const json = await res.json().catch(() => null);
  const videos = json?.data?.videos;
  if (json?.code !== 0 || !Array.isArray(videos) || !videos.length) {
    throw new Error(`tikwm sin resultados (code ${json?.code ?? "?"})`);
  }
  return videos.map((v) => ({
    id: v.video_id || v.id,
    title: v.title || "",
    author: { unique_id: v.author?.unique_id || "" },
    dl: v.hdplay || v.play || null,
    play_count: v.play_count,
  }));
}

/**
 * Busca videos de TikTok. Alyacore primero, Esdeath de respaldo.
 * opts: { count, alyacoreSearch, esdeathSearch } — los dos últimos son
 * inyectables para tests; por defecto usan las APIs reales.
 */

/** Búsqueda vía page scraper genérico (varias queries). */
async function defaultMultiWebSearch(query, count = 10) {
  const UA =
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
  const queries = [
    `site:tiktok.com/video ${query}`,
    `site:tiktok.com ${query}`,
    `"${query}" site:tiktok.com`,
  ];
  const engines = [
    (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}&count=30`,
    (q) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
    (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}`,
  ];
  const seen = new Set();
  const items = [];
  for (const q of queries) {
    for (const makeUrl of engines) {
      if (items.length >= count) break;
      try {
        const res = await fetch(makeUrl(q), {
          headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", accept: "text/html" },
          signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok) continue;
        const html = await res.text();
        for (const it of extractTiktokLinks(html, count)) {
          const key = it.url || it.id;
          if (!key || seen.has(key)) continue;
          seen.add(key);
          items.push(it);
          if (items.length >= count) break;
        }
      } catch {}
    }
  }
  return items;
}


/**
 * v2.6.130 · Búsqueda real vía tikwm challenge:
 * feed/search está bloqueado (403) desde datacenter, pero
 * /api/challenge/search + /api/challenge/posts SÍ responden.
 */
async function defaultTikwmChallengeSearch(query, count = 10) {
  const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/121.0.0.0 Safari/537.36";
  const headers = { "user-agent": UA, referer: "https://www.tikwm.com/", accept: "application/json" };
  const q = String(query || "").trim();
  if (!q) return [];
  const variants = [
    q,
    q.replace(/\s+/g, ""),
    q.replace(/\s+/g, "_"),
    q.split(/\s+/)[0],
  ].filter((v, i, a) => v && a.indexOf(v) === i);

  let challenges = [];
  for (const kw of variants) {
    try {
      const res = await fetch(
        `https://www.tikwm.com/api/challenge/search?keywords=${encodeURIComponent(kw)}&count=5`,
        { headers, signal: AbortSignal.timeout(12_000) },
      );
      const json = await res.json();
      const list = json?.data?.challenge_list || [];
      if (Array.isArray(list) && list.length) {
        challenges = list;
        break;
      }
    } catch {}
  }
  if (!challenges.length) return [];

  // Prefer exact-ish name match, else highest views
  const norm = (s) => String(s || "").toLowerCase().replace(/[_\s]+/g, "");
  const qn = norm(q);
  challenges.sort((a, b) => {
    const ae = norm(a.cha_name) === qn ? 0 : norm(a.cha_name).includes(qn) ? 1 : 2;
    const be = norm(b.cha_name) === qn ? 0 : norm(b.cha_name).includes(qn) ? 1 : 2;
    if (ae !== be) return ae - be;
    return (Number(b.view_count) || 0) - (Number(a.view_count) || 0);
  });

  const out = [];
  const seen = new Set();
  for (const ch of challenges.slice(0, 3)) {
    if (out.length >= count) break;
    try {
      const res = await fetch(
        `https://www.tikwm.com/api/challenge/posts?challenge_id=${encodeURIComponent(ch.id)}&count=${Math.min(count, 12)}&cursor=0`,
        { headers, signal: AbortSignal.timeout(15_000) },
      );
      const json = await res.json();
      const videos = json?.data?.videos || [];
      for (const v of videos) {
        const id = String(v.video_id || v.id || "");
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const author = v.author?.unique_id || v.author?.uniqueId || v.author || "user";
        out.push({
          id,
          url: `https://www.tiktok.com/@${author}/video/${id}`,
          title: v.title || v.content_desc || "",
          author: typeof author === "string" ? author : "user",
          authorId: author,
          plays: v.play_count ?? v.playCount ?? "?",
          dl: v.play || v.hdplay || v.wmplay || null,
          cover: v.cover || v.origin_cover || null,
        });
        if (out.length >= count) break;
      }
    } catch {}
  }
  return out;
}

async function searchTiktokVideos(query, opts = {}) {
  const count = Number(opts.count) || 10;
  const alyacoreSearch = opts.alyacoreSearch || defaultAlyacoreSearch;
  const tiktokWebSearch = opts.tiktokWebSearch || defaultTiktokWebSearch;
  const braveSearch = opts.braveSearch || defaultBraveSearch;
  const tikwmSearch = opts.tikwmSearch || defaultTikwmSearch;
  const esdeathSearch = opts.esdeathSearch || defaultEsdeathSearch;

  // v2.6.126 · API propia primero; si no trae nada, los respaldos web van
  // EN PARALELO (antes en serie: cada timeout sumaba y el comando moría
  // sin resultados). Gana el primero que devuelva videos.
  const first = [
    ["ES-DEATH.API", () => esdeathSearch(query, count)],
    [require("./alyacoreDl").apiLabel(), () => alyacoreSearch(query)],
  ];
  const withCap = (fn, ms) =>
    Promise.race([
      fn(),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout ${ms}ms`)), ms)),
    ]);
  for (const [name, fn] of first) {
    try {
      const items = normalizeTiktokItems(await withCap(fn, 12_000));
      if (items.length) { const out = items.slice(0, count); out.via = name; return out; }
    } catch (e) {
      try { console.warn(`[tts search] ${name}:`, String(e?.message || e).slice(0, 120)); } catch {}
    }
  }
  const webSources = [
    ["tikwm-challenge", () => defaultTikwmChallengeSearch(query, count)],
    ["MultiWeb", () => defaultMultiWebSearch(query, count)],
    ["tikwm", () => tikwmSearch(query)],
    ["tikwm-feed", () => defaultTikwmFeedSearch(query)],
    ["Brave", () => braveSearch(query, count)],
    ["Bing", () => defaultBingSearch(query, count)],
    ["DuckDuckGo", () => defaultDdgSearch(query, count)],
    ["TikTokWeb", () => tiktokWebSearch(query, count)],
  ];
  // Gana la primera fuente que devuelva videos (no se espera a las demás).
  try {
    const winner = await Promise.any(
      webSources.map(async ([name, fn]) => {
        const items = normalizeTiktokItems(await withCap(fn, 25_000));
        if (!items.length) throw new Error("sin resultados");
        return { name, items };
      })
    );
    const out = winner.items.slice(0, count);
    out.via = winner.name;
    return out;
  } catch (e) {
    try { console.warn(`[tts search] respaldos web sin resultados`); } catch {}
    return [];
  }
}

module.exports = { searchTiktokVideos, normalizeTiktokItems, extractTiktokLinks, parseTiktokItemList };
