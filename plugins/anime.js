// plugins/anime.js
// !anime / !animetop — Información de anime (sin descarga de episodios).
// Fuente: API propia ES-DEATH.API (/api/anime/*, AniList → Jikan).
// Si la API propia falla, respaldo directo AniList/Jikan desde el bot.
// Solo metadatos: ficha, portada, sinopsis, episodios totales, puntuación,
// tráiler oficial y enlaces oficiales/legales.
const esdeath = require("../lib/esdeath");
const { toSansBold, FRAME_TOP, FRAME_BOTTOM, DIVIDER } = require("../lib/downloadCard");

const searchCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;
function setCache(chatId, results) { searchCache.set(chatId, { results, expires: Date.now() + CACHE_TTL_MS }); }
function getCache(chatId) {
  const entry = searchCache.get(chatId);
  if (!entry) return null;
  if (Date.now() > entry.expires) { searchCache.delete(chatId); return null; }
  return entry.results;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const FIELDS = "id idMal title{romaji english native} coverImage{extraLarge large} bannerImage description(asHtml:false) genres episodes duration status format averageScore seasonYear season siteUrl trailer{id site} studios(isMain:true){nodes{name}} externalLinks{site url type}";

function mapAnilist(m) {
  return {
    id: m?.id ?? null, idMal: m?.idMal ?? null,
    title: m?.title?.romaji || m?.title?.english || "Sin título",
    titleEnglish: m?.title?.english || "", titleNative: m?.title?.native || "",
    cover: m?.coverImage?.extraLarge || m?.coverImage?.large || "",
    synopsis: String(m?.description || "").replace(/<[^>]+>/g, "").trim(),
    genres: m?.genres || [], episodes: m?.episodes ?? null, duration: m?.duration ?? null,
    status: m?.status || "", format: m?.format || "",
    score: typeof m?.averageScore === "number" ? m.averageScore / 10 : null,
    year: m?.seasonYear ?? null, season: m?.season || "",
    studio: m?.studios?.nodes?.[0]?.name || "",
    trailer: m?.trailer?.id && String(m.trailer.site || "").toLowerCase() === "youtube" ? `https://www.youtube.com/watch?v=${m.trailer.id}` : "",
    siteUrl: m?.siteUrl || "",
    malUrl: m?.idMal ? `https://myanimelist.net/anime/${m.idMal}` : "",
    streaming: (m?.externalLinks || []).filter((l) => l?.url && String(l.type || "").toUpperCase() === "STREAMING").map((l) => ({ site: l.site || "Streaming", url: l.url })),
    source: "anilist",
  };
}

async function directAnilist(query, variables) {
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.errors?.length) throw new Error(`AniList: ${json?.errors?.[0]?.message || `HTTP ${res.status}`}`);
  return json?.data;
}

async function directSearch(q, limit = 10) {
  try {
    const data = await directAnilist(`query($s:String,$n:Int){Page(perPage:$n){media(search:$s,type:ANIME,sort:SEARCH_MATCH){${FIELDS}}}}`, { s: q, n: limit });
    const list = (data?.Page?.media || []).map(mapAnilist);
    if (list.length) return list;
    throw new Error("sin resultados");
  } catch (e) {
    const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=${limit}&order_by=score&sort=desc`, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    const list = (json?.data || []).map((a) => ({
      id: null, idMal: a.mal_id ?? null, title: a.title || "Sin título",
      titleEnglish: a.title_english || "", titleNative: a.title_japanese || "",
      cover: a.images?.jpg?.large_image_url || "", synopsis: a.synopsis || "",
      genres: (a.genres || []).map((g) => g.name), episodes: a.episodes ?? null,
      status: a.status || "", format: a.type || "", score: a.score ?? null,
      year: a.year ?? null, studio: a.studios?.[0]?.name || "",
      trailer: a.trailer?.url || "", siteUrl: "", malUrl: a.url || "",
      streaming: (a.streaming || []).map((l) => ({ site: l.name, url: l.url })),
      source: "jikan",
    }));
    if (list.length) return list;
    throw e;
  }
}

async function searchAnime(q, limit = 10) {
  try {
    const list = await esdeath.animeSearch(q, limit);
    if (list.length) return list;
    throw new Error("sin resultados");
  } catch { return directSearch(q, limit); }
}

async function infoAnime(opts) {
  try {
    const info = await esdeath.animeInfo(opts);
    if (info && info.title) return info;
    throw new Error("sin ficha");
  } catch {
    if (opts.q) {
      const list = await directSearch(opts.q, 1);
      if (list[0]) return list[0];
    }
    if (opts.id || opts.idMal) {
      const arg = opts.id ? "id:$id" : "idMal:$idMal";
      const defs = opts.id ? "$id:Int" : "$idMal:Int";
      const data = await directAnilist(`query(${defs}){Media(${arg},type:ANIME){${FIELDS}}}`, opts.id ? { id: opts.id } : { idMal: opts.idMal });
      if (data?.Media) return mapAnilist(data.Media);
    }
    throw new Error("No encontré ese anime.");
  }
}

async function trendingAnime(limit = 10) {
  try {
    const list = await esdeath.animeTrending(limit);
    if (list.length) return list;
    throw new Error("sin tendencias");
  } catch {
    const data = await directAnilist(`query($n:Int){Page(perPage:$n){media(type:ANIME,sort:TRENDING_DESC){${FIELDS}}}}`, { n: limit });
    return (data?.Page?.media || []).map(mapAnilist);
  }
}

const STATUS_ES = {
  FINISHED: "Finalizado", RELEASING: "En emisión", NOT_YET_RELEASED: "Próximamente",
  CANCELLED: "Cancelado", HIATUS: "En pausa",
  "Finished Airing": "Finalizado", "Currently Airing": "En emisión", "Not yet aired": "Próximamente", finished: "Finalizado", current: "En emisión", upcoming: "Próximamente",
};

function shortSynopsis(s, max = 420) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function fichaText(a, usedPrefix) {
  const lines = [FRAME_TOP, `┊ ❄️ ⌈ ${toSansBold("ANIME")} ⌋ ⚔`, DIVIDER, `┊ 🎬 *${String(a.title || "Sin título").slice(0, 60)}*`];
  if (a.titleEnglish && a.titleEnglish !== a.title) lines.push(`┊ 🇬🇧 ${a.titleEnglish}`);
  if (a.titleNative) lines.push(`┊ 🇯🇵 ${a.titleNative}`);
  lines.push(DIVIDER);
  if (a.score != null) lines.push(`┊ ⭐ *Puntuación:* ${Number(a.score).toFixed(1)}/10`);
  if (a.episodes != null) lines.push(`┊ 📺 *Episodios:* ${a.episodes}${a.duration ? ` · ${a.duration} min c/u` : ""}`);
  if (a.status) lines.push(`┊ 📌 *Estado:* ${STATUS_ES[a.status] || a.status}`);
  if (a.year) lines.push(`┊ 📅 *Año:* ${a.year}${a.season ? ` (${String(a.season).toLowerCase()})` : ""}`);
  if (a.format) lines.push(`┊ 🎞 *Formato:* ${a.format}`);
  if (a.studio) lines.push(`┊ 🏢 *Estudio:* ${a.studio}`);
  if (a.genres?.length) lines.push(`┊ 🏷 *Géneros:* ${a.genres.join(", ")}`);
  const syn = shortSynopsis(a.synopsis);
  if (syn) { lines.push(DIVIDER); lines.push(`┊ 📖 ${syn}`); }
  const links = [];
  if (a.trailer) links.push(`┊ ▶️ *Tráiler:* ${a.trailer}`);
  for (const s of (a.streaming || []).slice(0, 3)) links.push(`┊ 📡 *${s.site}:* ${s.url}`);
  if (a.siteUrl) links.push(`┊ 🔗 *${a.source === "kitsu" ? "Kitsu" : "AniList"}:* ${a.siteUrl}`);
  if (a.malUrl) links.push(`┊ 🔗 *MyAnimeList:* ${a.malUrl}`);
  if (links.length) lines.push(DIVIDER, ...links);
  lines.push(DIVIDER);
  lines.push(`┊ ✎ Buscar otro: \`${usedPrefix}anime buscar <nombre>\``);
  lines.push(`┊ ⚔ Fuente › ${a.source === "jikan" ? "MyAnimeList (Jikan)" : a.source === "kitsu" ? "Kitsu" : "AniList"}`);
  lines.push(FRAME_BOTTOM);
  return lines.join("\n");
}

function listText(results, usedPrefix, title = "ANIME SEARCH") {
  const lines = [FRAME_TOP, `┊ ❄️ ⌈ ${toSansBold(title)} ⌋ ⚔`, DIVIDER];
  results.forEach((r, i) => {
    const extra = [r.year, r.score != null ? `⭐${Number(r.score).toFixed(1)}` : "", r.episodes ? `${r.episodes} eps` : ""].filter(Boolean).join(" · ");
    lines.push(`┊ *${i + 1}.* ${String(r.title || "Sin título").slice(0, 48)}${extra ? `\n┊    └ ${extra}` : ""}`);
  });
  lines.push(DIVIDER);
  lines.push(`┊ ✎ Ver ficha: \`${usedPrefix}anime <número>\``);
  lines.push(FRAME_BOTTOM);
  return lines.join("\n");
}

function usage(usedPrefix) {
  return [
    FRAME_TOP, `┊ ❄️ ⌈ ${toSansBold("ANIME")} ⌋ ⚔`, DIVIDER,
    `┊ Información de anime: ficha, portada,`,
    `┊ sinopsis, episodios y tráiler oficial.`, DIVIDER,
    `┊ ✎ *Ficha directa:*`, `┊   \`${usedPrefix}anime <nombre>\``,
    `┊ ✎ *Buscar (lista):*`, `┊   \`${usedPrefix}anime buscar <nombre>\``,
    `┊ ✎ *Elegir de la lista:*`, `┊   \`${usedPrefix}anime <número>\``,
    `┊ ✎ *Tendencias:*`, `┊   \`${usedPrefix}animetop\``, DIVIDER,
    `┊ Ejemplo: \`${usedPrefix}anime frieren\``, FRAME_BOTTOM,
  ].join("\n");
}

async function sendFicha(ctx, info) {
  const { reply, sock, from, msg, usedPrefix } = ctx;
  const caption = fichaText(info, usedPrefix);
  if (info.cover && sock?.sendMessage) {
    try {
      await sock.sendMessage(from, { image: { url: info.cover }, caption: caption.slice(0, 1024) }, { quoted: msg });
      if (caption.length > 1024) await reply({ text: caption });
      return;
    } catch { /* cae a texto */ }
  }
  await reply({ text: caption });
}

module.exports = {
  name: ["anime", "animesearch", "animetop", "animetrending"],
  ownerOnly: false,
  async run(ctx) {
    const { args, usedPrefix, command, reply, react, from } = ctx;
    const chatId = from;
    try {
      if (command === "animetop" || command === "animetrending") {
        if (react) await react("⏳");
        const results = await trendingAnime(10);
        if (!results.length) return reply({ text: "No pude cargar las tendencias ahora mismo." });
        setCache(chatId, results);
        return reply({ text: listText(results, usedPrefix, "ANIME TOP") });
      }
      if (!args.length) return reply({ text: usage(usedPrefix) });
      if (args.length === 1 && /^\d+$/.test(args[0])) {
        const results = getCache(chatId);
        if (!results?.length) return reply({ text: `No hay búsqueda reciente en este chat. Usa primero \`${usedPrefix}anime buscar <nombre>\`.` });
        const idx = parseInt(args[0], 10) - 1;
        if (idx < 0 || idx >= results.length) return reply({ text: `Número fuera de rango (1-${results.length}).` });
        if (react) await react("⏳");
        const picked = results[idx];
        const info = await infoAnime(picked.id ? { id: picked.id } : picked.idMal ? { idMal: picked.idMal } : { q: picked.title }).catch(() => picked);
        return sendFicha(ctx, info);
      }
      if (command === "animesearch" || /^(buscar|search|lista)$/i.test(args[0])) {
        const q = (command === "animesearch" ? args : args.slice(1)).join(" ").trim();
        if (!q) return reply({ text: usage(usedPrefix) });
        if (react) await react("⏳");
        const results = await searchAnime(q, 10);
        if (!results.length) return reply({ text: `Sin resultados para «${q}».` });
        setCache(chatId, results);
        return reply({ text: listText(results, usedPrefix) });
      }
      const q = args.join(" ").trim();
      if (react) await react("⏳");
      const info = await infoAnime({ q });
      searchAnime(q, 10).then((r) => r.length && setCache(chatId, r)).catch(() => {});
      return sendFicha(ctx, info);
    } catch (e) {
      return reply({ text: `⚠️ No pude buscar ese anime ahora mismo.\n${String(e?.message || e).slice(0, 180)}` });
    }
  },
  _test: { fichaText, listText, usage, mapAnilist, setCache, getCache },
};
