"use strict";
// ════════════════════════════════════════════════════════════
//   v2.6.222 · Pool de GIFs de reacciones ("Reacciones exactas")
// ════════════════════════════════════════════════════════════
// Antes cada comando de interacción mezclaba en un mismo sorteo GIFs de la
// acción pedida con GIFs de acciones "parecidas" (wave→happy, wink→blush,
// smile→happy, love→blush…) y además el clip de la API propia, que para
// cualquier acción que no conoce devuelve un GIF de *abrazo*. Por eso salían
// GIFs que no tenían nada que ver. Y como el catálogo local solo tiene 4
// clips por acción, se repetían mucho.
//
// Ahora:
//  • Solo se usan GIFs de la acción EXACTA (o un sinónimo real del mismo
//    gesto, p. ej. eat → "nom"). Lo "parecido" queda como último recurso,
//    solo si no hay NINGÚN GIF exacto de ninguna fuente.
//  • Se arma un pool grande por acción desde 4 APIs públicas gratis sin key
//    (nekos.best, waifu.pics, otakugifs, purrbot) + los clips locales exactos.
//    Las categorías de nekos.best y otakugifs se descubren en vivo
//    (/endpoints y /gif/allreactions), así que si añaden categorías nuevas
//    el bot las usa solo.
//  • Solo se guardan URLs (no videos) en RAM, con tope por acción y por
//    número de acciones. Se rellena en segundo plano; nunca frena el envío
//    más de ~2,5 s (igual que antes). Sin pausas ni límites nuevos.
//  • Anti-repetición más larga por chat + acción.

const POOL_MAX_PER_ACTION = 150;   // URLs máximas guardadas por acción
const MAX_ACTIONS = 120;           // acciones en caché (LRU)
const REFRESH_MS = 30 * 60 * 1000; // relleno en segundo plano cada 30 min (si se usa)
const REFRESH_SMALL_MS = 3 * 60 * 1000; // pools chicos (<40) se rellenan más seguido para crecer
const SMALL_POOL = 40;
const DISCOVERY_MS = 24 * 60 * 60 * 1000;
const NET_TIMEOUT_MS = 5000;
const RECENT_MAX = 60;             // últimos enviados recordados por chat+acción
const RECENT_KEYS_MAX = 400;       // chats+acciones recordados (tope de RAM)

// Sinónimos REALES (mismo gesto) por comando → nombres de categoría a probar
// en las APIs. El propio nombre del comando siempre se prueba primero.
const EXACT_SYNONYMS = {
  eat: ["nom"],
  nope: ["no"],
  blowkiss: ["airkiss"],
  kisscheek: ["peck"],
  coffee: ["sip"],
  scream: ["shout"],
  snuggle: ["cuddle", "nuzzle"],
  thinkhard: ["think"],
  angry: ["mad"],
  // comfort/prenar: sin categoría exacta en ninguna API → último recurso
};

// Último recurso (solo si no hay NI UN GIF exacto): acción parecida.
const LAST_RESORT = {
  prenar: "cuddle",
  comfort: "cuddle",
  bonk: "punch",
  wave: "happy",
  wink: "blush",
  smile: "happy",
  blowkiss: "kiss",
  handhold: "cuddle",
  highfive: "clap",
  nope: "pout",
  smug: "laugh",
  stare: "think",
  tickle: "poke",
  love: "blush",
  sad: "cry",
  shy: "blush",
  snuggle: "cuddle",
  kisscheek: "kiss",
  thinkhard: "think",
  curious: "think",
};

// Listas de respaldo (si el descubrimiento en vivo falla).
// otakugifs: verificada en vivo 2026-12-29 (/gif/allreactions).
const OTAKU_STATIC = ["airkiss","angrystare","bite","bleh","blush","brofist","celebrate","cheers","clap","confused","cool","cry","cuddle","dance","drool","evillaugh","facepalm","handhold","happy","headbang","hug","huh","kiss","laugh","lick","love","mad","nervous","no","nom","nosebleed","nuzzle","nyah","pat","peek","pinch","poke","pout","punch","roll","run","sad","scared","shout","shrug","shy","sigh","sing","sip","slap","sleep","slowclap","smack","smile","smug","sneeze","sorry","stare","stop","surprised","sweat","thumbsup","tickle","tired","wave","wink","woah","yawn","yay","yes"];
// purrbot SFW GIF: verificada en vivo 2026-12-29 (/v2/list/sfw/{cat}/gif).
const PURRBOT_STATIC = ["angry","bite","blush","comfy","cry","cuddle","dance","feed","hug","kiss","lick","pat","poke","pout","slap","smile","tickle"];
// nekos.best: lista conocida (se reemplaza por /endpoints en vivo).
const NEKOS_STATIC = ["angry","baka","bite","bleh","blowkiss","blush","bored","carry","clap","cry","cuddle","dance","facepalm","feed","handhold","handshake","happy","highfive","hug","kick","kiss","laugh","lurk","nod","nom","nope","nya","pat","peck","poke","pout","punch","run","salute","shake","shocked","shoot","shrug","sip","slap","sleep","smile","smug","spin","stare","teehee","think","thumbsup","tickle","wave","wink","yawn","yeet"];
// waifu.pics SFW (sin categorías estáticas que no sean de reacción).
const WAIFU_STATIC = ["bully","cuddle","cry","hug","kiss","lick","pat","smug","bonk","yeet","blush","smile","wave","highfive","handhold","nom","bite","glomp","slap","kill","kick","happy","wink","poke","dance","cringe"];

function createReactionPool(opts = {}) {
  const fetchImpl = opts.fetch || globalThis.fetch;
  const now = opts.now || (() => Date.now());
  const localExact = opts.localExact || (() => []); // (action) => [urls] SOLO exactos
  const log = opts.log || (() => {});
  const UA = opts.userAgent || "EsdeathBot/2.6.222";

  const pools = new Map(); // action -> { urls:[], at, filling:Promise|null }
  const discovery = {
    nekos: { set: new Set(NEKOS_STATIC), at: 0, live: false },
    otaku: { set: new Set(OTAKU_STATIC), at: 0, live: false },
    waifu: { set: new Set(WAIFU_STATIC), at: 0, live: false },
    purr:  { set: new Set(PURRBOT_STATIC), at: 0, live: true },
  };
  let discovering = null;
  const recent = new Map(); // chatKey -> [urls]

  async function getJson(url, init = {}) {
    const res = await fetchImpl(url, {
      ...init,
      headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers || {}) },
      signal: AbortSignal.timeout(NET_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function discover() {
    const t = now();
    const jobs = [];
    if (t - discovery.nekos.at > DISCOVERY_MS) {
      discovery.nekos.at = t;
      jobs.push(getJson("https://nekos.best/api/v2/endpoints").then((j) => {
        const gif = Object.entries(j || {}).filter(([, v]) => !v || !v.format || v.format === "gif").map(([k]) => k);
        if (gif.length) { discovery.nekos.set = new Set(gif); discovery.nekos.live = true; }
      }).catch((e) => log("nekos endpoints", e)));
    }
    if (t - discovery.otaku.at > DISCOVERY_MS) {
      discovery.otaku.at = t;
      jobs.push(getJson("https://api.otakugifs.xyz/gif/allreactions").then((j) => {
        const list = Array.isArray(j?.reactions) ? j.reactions : [];
        if (list.length) { discovery.otaku.set = new Set(list); discovery.otaku.live = true; }
      }).catch((e) => log("otaku allreactions", e)));
    }
    if (t - discovery.waifu.at > DISCOVERY_MS) {
      discovery.waifu.at = t;
      jobs.push(getJson("https://api.waifu.pics/endpoints").then((j) => {
        const list = Array.isArray(j?.sfw) ? j.sfw : [];
        // Solo categorías de reacción: intersección con la lista conocida
        // (waifu/neko/shinobu/megumin/awoo son retratos, no reacciones).
        const keep = list.filter((c) => WAIFU_STATIC.includes(c));
        if (keep.length) { discovery.waifu.set = new Set(keep); discovery.waifu.live = true; }
      }).catch((e) => log("waifu endpoints", e)));
    }
    if (jobs.length) await Promise.all(jobs);
  }
  function ensureDiscovery() {
    if (!discovering) discovering = discover().finally(() => { discovering = null; });
    return discovering;
  }

  function categoriesFor(action) {
    return [action, ...(EXACT_SYNONYMS[action] || [])];
  }

  // Cada fuente devuelve SOLO URLs de la categoría pedida.
  const sources = {
    async nekos(cat) {
      if (!discovery.nekos.set.has(cat)) return [];
      const one = () => getJson(`https://nekos.best/api/v2/${encodeURIComponent(cat)}?amount=20`)
        .then((j) => (j?.results || []).map((r) => r?.url).filter(Boolean)).catch(() => []);
      const [a, b] = await Promise.all([one(), one()]);
      return [...a, ...b];
    },
    async waifu(cat) {
      if (!discovery.waifu.set.has(cat)) return [];
      try {
        const j = await getJson(`https://api.waifu.pics/many/sfw/${encodeURIComponent(cat)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ exclude: [] }),
        });
        const files = Array.isArray(j?.files) ? j.files.filter(Boolean) : [];
        if (files.length) return files;
      } catch (_) {}
      try {
        const j = await getJson(`https://api.waifu.pics/sfw/${encodeURIComponent(cat)}`);
        return j?.url ? [j.url] : [];
      } catch (_) { return []; }
    },
    async otaku(cat) {
      if (!discovery.otaku.set.has(cat)) return [];
      const one = () => getJson(`https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(cat)}`)
        .then((j) => (j?.url ? [j.url] : [])).catch(() => []);
      const res = await Promise.all(Array.from({ length: 8 }, one));
      return res.flat();
    },
    async purr(cat) {
      if (!discovery.purr.set.has(cat)) return [];
      try {
        const j = await getJson(`https://api.purrbot.site/v2/list/sfw/${encodeURIComponent(cat)}/gif`);
        if (!j?.error && Array.isArray(j?.links)) return j.links.filter(Boolean);
      } catch (_) {}
      try {
        const j = await getJson(`https://api.purrbot.site/v2/img/sfw/${encodeURIComponent(cat)}/gif`);
        return !j?.error && j?.link ? [j.link] : [];
      } catch (_) { return []; }
    },
  };

  function touch(action) {
    let p = pools.get(action);
    if (p) { pools.delete(action); pools.set(action, p); return p; }
    p = { urls: [], at: 0, filling: null };
    pools.set(action, p);
    while (pools.size > MAX_ACTIONS) pools.delete(pools.keys().next().value);
    return p;
  }

  function merge(p, urls) {
    if (!urls || !urls.length) return;
    const set = new Set(p.urls);
    for (const u of urls) {
      if (typeof u !== "string" || !/^https?:\/\//i.test(u) || set.has(u)) continue;
      set.add(u);
      p.urls.push(u);
    }
    if (p.urls.length > POOL_MAX_PER_ACTION) p.urls.splice(0, p.urls.length - POOL_MAX_PER_ACTION);
  }

  function fill(action) {
    const p = touch(action);
    if (p.filling) return p.filling;
    p.at = now();
    p.filling = (async () => {
      await ensureDiscovery().catch(() => {});
      const jobs = [];
      for (const cat of categoriesFor(action)) {
        for (const [name, fn] of Object.entries(sources)) {
          // Cada fuente se fusiona apenas termina (así a los 2,5 s ya hay algo).
          jobs.push(fn(cat).then((urls) => merge(p, urls)).catch((e) => log(`${name}:${cat}`, e)));
        }
      }
      await Promise.all(jobs);
    })().finally(() => { p.filling = null; });
    return p.filling;
  }

  /**
   * Candidatos EXACTOS para la acción (pool en vivo + locales exactos).
   * Espera como máximo `waitMs` si todavía no hay nada en caché.
   */
  async function exactCandidates(action, waitMs = 2500) {
    const p = touch(action);
    const local = localExact(action) || [];
    const stale = now() - p.at > (p.urls.length < SMALL_POOL ? REFRESH_SMALL_MS : REFRESH_MS);
    if (!p.urls.length) {
      const job = fill(action);
      let timer;
      await Promise.race([job, new Promise((r) => { timer = setTimeout(r, waitMs); })]);
      clearTimeout(timer);
    } else if (stale) {
      fill(action); // segundo plano, sin esperar
    }
    return [...new Set([...p.urls, ...local])];
  }

  /** Candidatos de último recurso (acción parecida), solo si no hay exactos. */
  async function lastResortCandidates(action, waitMs = 2500) {
    const alt = LAST_RESORT[action];
    if (!alt || alt === action) return [];
    return exactCandidates(alt, waitMs);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Ordena candidatos: primero los no enviados hace poco (al azar), luego los más viejos. */
  function order(chatKey, urls) {
    const rec = recent.get(chatKey) || [];
    const recSet = new Set(rec);
    const fresh = shuffle(urls.filter((u) => !recSet.has(u)));
    const used = rec.filter((u) => urls.includes(u)); // del más viejo al más nuevo
    return [...fresh, ...used];
  }

  function remember(chatKey, url) {
    const rec = recent.get(chatKey) || [];
    const i = rec.indexOf(url);
    if (i >= 0) rec.splice(i, 1);
    rec.push(url);
    if (rec.length > RECENT_MAX) rec.splice(0, rec.length - RECENT_MAX);
    recent.delete(chatKey);
    recent.set(chatKey, rec);
    while (recent.size > RECENT_KEYS_MAX) recent.delete(recent.keys().next().value);
  }

  function stats() {
    const out = {};
    for (const [k, p] of pools) out[k] = p.urls.length;
    return {
      actions: pools.size,
      perAction: out,
      recentKeys: recent.size,
      discovery: Object.fromEntries(Object.entries(discovery).map(([k, v]) => [k, { live: v.live, count: v.set.size }])),
    };
  }

  return { exactCandidates, lastResortCandidates, order, remember, stats, fill, _pools: pools, _recent: recent };
}

module.exports = {
  createReactionPool,
  EXACT_SYNONYMS,
  LAST_RESORT,
  POOL_MAX_PER_ACTION,
  MAX_ACTIONS,
  RECENT_MAX,
  RECENT_KEYS_MAX,
};
