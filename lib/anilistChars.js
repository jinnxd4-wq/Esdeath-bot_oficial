// Personajes de AniList para !rw, !waifu y !neko.
// Se piden en lotes y los que salen se guardan, para que !claim y las búsquedas los encuentren.
"use strict";
const fs = require("fs");
const path = require("path");

const ID_BASE = 10_000_000; // no choca con los ids del catálogo local
const MAX_RANDOM_ID = 400_000;
const NEKO_RE = /cat[- ]?girl|cat[- ]?boy|nekomimi|cat ears|\bneko\b/i;
const QUERY = `query ($page: Int, $ids: [Int], $sort: [CharacterSort], $search: String) {
  Page(page: $page, perPage: 50) {
    characters(id_in: $ids, sort: $sort, search: $search) {
      id name { full } gender favourites image { large } description(asHtml: false)
      media(perPage: 1, sort: POPULARITY_DESC) { nodes { isAdult title { romaji } } }
    }
  }
}`;

let file = null;
const known = new Map(); // id → personaje ya sorteado o neko encontrado
let queue = [];
let retryAt = 0;

function init(dir) {
  file = path.join(dir, "anilist_chars.json");
  try { for (const c of JSON.parse(fs.readFileSync(file, "utf-8"))) known.set(c.id, c); } catch (_) {}
}

function remember(char) {
  if (known.has(char.id)) return;
  known.set(char.id, char);
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify([...known.values()])); } catch (_) {}
}

function toChar(c) {
  const media = c.media?.nodes?.[0];
  const image = c.image?.large;
  if (!c.name?.full || !media || media.isAdult || !image || /default\.jpg/.test(image)) return null;
  const fav = c.favourites || 0;
  const rarity = fav >= 3000 ? "SSR" : fav >= 500 ? "SR" : "R";
  return {
    id: ID_BASE + c.id, name: c.name.full, series: media.title?.romaji || "Anime",
    rarity, value: { SSR: 5500, SR: 2500, R: 1000 }[rarity], image,
    female: c.gender === "Female", neko: NEKO_RE.test(c.description || ""),
  };
}

// La rareza depende de la popularidad, así que cada una se busca en sus páginas.
// R: la mitad son ids al azar, para que salgan los poco conocidos.
const PAGES = { SSR: [1, 8], SR: [9, 60], R: [61, 100] };
async function refill(rarity = "R") {
  const [lo, hi] = PAGES[rarity] || PAGES.R;
  const variables = rarity !== "R" || Math.random() < 0.5
    ? { page: lo + Math.floor(Math.random() * (hi - lo + 1)), sort: ["FAVOURITES_DESC"] }
    : { page: 1, ids: Array.from({ length: 50 }, () => 1 + Math.floor(Math.random() * MAX_RANDOM_ID)) };
  queue.push(...(await request(variables)).sort(() => Math.random() - 0.5));
}

async function request(variables) {
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: QUERY, variables }),
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const list = ((await res.json())?.data?.Page?.characters || []).map(toChar).filter(Boolean);
  list.filter((c) => c.neko).forEach(remember);
  return list;
}

/** kind: "any" | "waifu" | "neko". rarity: la que ya salió en la tirada. Devuelve null si no hay: se usa el catálogo local. */
async function pick(kind = "any", rarity) {
  if (kind === "neko") {
    const nekos = [...known.values()].filter((c) => c.neko);
    if (queue.length < 10 && Date.now() > retryAt) await refill().catch(() => { retryAt = Date.now() + 60_000; });
    return nekos.length && Math.random() < 0.5 ? nekos[Math.floor(Math.random() * nekos.length)] : null;
  }
  const fits = (c) => (kind !== "waifu" || c.female) && (!rarity || c.rarity === rarity);
  for (let i = 0; i < 2; i++) {
    const at = queue.findIndex(fits);
    if (at >= 0) { const [c] = queue.splice(at, 1); remember(c); return c; }
    if (Date.now() < retryAt) break;
    if (queue.length > 300) queue = queue.slice(-150);
    try { await refill(rarity); } catch (_) { retryAt = Date.now() + 60_000; break; }
  }
  return null;
}

/** Busca por nombre en toda la base y guarda lo encontrado. Sin red: no hace nada. */
async function search(name) {
  try { (await request({ page: 1, search: name })).forEach(remember); } catch (_) {}
}

module.exports = { init, pick, search, all: () => [...known.values()] };
