// lib/plusStore.js — pequeño almacén JSON para los plugins "plus"
// (notas, tareas, cumpleaños, lotería...). Guarda en settings.storage.dataDir
// con escritura atómica. Todo se mantiene en memoria y se guarda al cambiar.
"use strict";

const fs = require("fs");
const path = require("path");
const settings = require("../settings");
const { readJsonSync, writeAtomicSync } = require("./safeJson");

const raw = (settings.storage && settings.storage.dataDir) || "./data";
const DIR = path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
const cache = new Map();

function fileOf(name) {
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (_) {}
  return path.join(DIR, name);
}

/** Carga (una sola vez) el JSON `name`. Si no existe devuelve una copia de `fallback`. */
function load(name, fallback = {}) {
  if (!cache.has(name)) {
    let data = null;
    try { data = readJsonSync(fileOf(name), null); } catch (_) { data = null; }
    if (!data || typeof data !== "object") data = JSON.parse(JSON.stringify(fallback));
    cache.set(name, data);
  }
  return cache.get(name);
}

/** Guarda en disco lo que haya en memoria para `name`. */
function save(name) {
  const data = cache.get(name);
  if (!data) return;
  try { writeAtomicSync(fileOf(name), data); }
  catch (e) { console.error(`[plusStore] no se pudo guardar ${name}:`, e && e.message); }
}

module.exports = { load, save, DIR };
