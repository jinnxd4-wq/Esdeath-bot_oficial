// v2.6.181 · Selección aleatoria de packs de stickers de la misma temática.
//
// Antes stickersearch/smov probaban los packs en orden fijo de relevancia,
// así que la misma palabra (p. ej. «jinwoo») enviaba siempre el mismo
// paquete. Ahora el pool son los packs que de verdad tratan del tema
// (nombre que contiene el término o todas sus palabras) y se barajan;
// además se recuerda el último pack enviado por chat+consulta+modo para
// no repetirlo seguido si hay alternativas.

function stickerPackScore(pack, query) {
  const term = String(query || "").toLowerCase().trim();
  const name = String(pack?.name || "").toLowerCase().trim();
  if (!term || !name) return 0;
  const wantsAnimated = /movim|animad|animated|gif|movimento/.test(term);
  const words = term.split(/\s+/).filter((w) => w.length >= 2);
  let sc = 0;
  if (name === term) sc += 100;
  else if (name.startsWith(term)) sc += 60;
  else if (name.includes(term)) sc += 30;
  for (const w of words) {
    if (new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(name)) sc += 10;
    else if (name.includes(w)) sc += 3;
  }
  if (wantsAnimated && pack?.isAnimated) sc += 15;
  return sc;
}

function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Pool temático: packs cuyo nombre contiene el término completo o todas
// las palabras de la búsqueda. Si ninguno calza (la API devolvió packs
// con nombres distintos pero relevantes), se usa toda la lista.
function thematicPool(packs, query) {
  const term = String(query || "").toLowerCase().trim();
  if (!term) return packs;
  const words = term.split(/\s+/).filter((w) => w.length >= 2);
  const pool = packs.filter((p) => {
    const name = String(p?.name || "").toLowerCase();
    if (!name) return false;
    // Prioridad 1: nombre contiene toda la búsqueda
    if (name.includes(term)) return true;
    // Prioridad 2: nombre contiene todas las palabras individually (coincidencia suelta)
    // ej: buscar "gato triste" coincidirá si el nombre tiene "gato" O "triste"
    if (words.length > 0 && words.every((w) => name.includes(w))) return true;
    return false;
  });
  // Si encontramos coincidencias temáticas, usarlas; sino, regresar algunos packs
  // pero priorizando aquellos que compartan ALGUNA palabra con la búsqueda
  // en lugar de regresar TODOS los packs aleatoriamente.
  if (pool.length > 0) return pool;
  // Regresar packs que tengan al menos una palabra en común
  const fallback = packs.filter((p) => {
    const name = String(p?.name || "").toLowerCase();
    return words.length > 0 && words.some((w) => name.includes(w));
  });
  // Si aún así no hay nada, regresar como máximo 8 packs para no saturar
  return fallback.length > 0 ? fallback.slice(0, 8) : packs.slice(0, 8);
}

const lastSentByKey = new Map(); // clave -> { url, at }
const LAST_SENT_TTL_MS = 6 * 60 * 60 * 1000;

function rememberSentPack(key, url) {
  if (!key || !url) return;
  lastSentByKey.set(key, { url, at: Date.now() });
  if (lastSentByKey.size > 500) {
    const cutoff = Date.now() - LAST_SENT_TTL_MS;
    for (const [k, v] of lastSentByKey) if (v.at < cutoff) lastSentByKey.delete(k);
  }
}

// Devuelve los candidatos en orden de intento: pool temático barajado,
// con el último pack enviado al final (solo se repite si los demás
// fallan o no hay alternativas). El resto de packs queda detrás como
// respaldo por si todo el pool falla al descargar.
function pickStickerCandidates(packs, query, { key = "", rand = Math.random } = {}) {
  const list = Array.isArray(packs) ? packs.filter((p) => p?.url) : [];
  if (!list.length) return [];
  const pool = thematicPool(list, query);
  const rest = list.filter((p) => !pool.includes(p));
  let ordered = shuffle(pool, rand);
  const last = key ? lastSentByKey.get(key) : null;
  if (last && ordered.length > 1 && ordered[0]?.url === last.url) {
    ordered = [...ordered.slice(1), ordered[0]];
  }
  return [...ordered, ...shuffle(rest, rand)];
}

module.exports = {
  stickerPackScore,
  thematicPool,
  pickStickerCandidates,
  rememberSentPack,
  shuffle,
};
