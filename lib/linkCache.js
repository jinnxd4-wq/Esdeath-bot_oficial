// lib/linkCache.js — caché en memoria con caducidad (búsquedas y links de descarga).
// Si alguien pide de nuevo la misma canción/video en pocos minutos, se salta la
// búsqueda y la consulta a la API.
const store = new Map();

function get(key) {
  const e = store.get(key);
  if (!e) return null;
  if (Date.now() > e.exp) {
    store.delete(key);
    return null;
  }
  return e.v;
}

function set(key, value, ttlMs = 10 * 60_000) {
  if (store.size >= 300) store.delete(store.keys().next().value);
  store.set(key, { v: value, exp: Date.now() + ttlMs });
}

function del(key) {
  store.delete(key);
}

module.exports = { get, set, del };
