"use strict";
/**
 * lib/disconnectLog.js (v2.6.62)
 * Diario persistente de desconexiones de WhatsApp: cada cierre de
 * conexión (principal y sub-bots) deja una entrada
 * { ts, bot, reason, code } en data/disconnect-log.json (tope 300).
 *
 * Para qué: cuando el servidor "se cae y hay que volver a vincular",
 * sin registro no hay forma de saber si fue loggedOut (401), conflicto
 * 440, badSession (500) o red. Con el diario, el patrón se ve de un
 * vistazo en el archivo.
 *
 * Escritura síncrona y pequeña (solo en desconexiones); todo error se
 * traga: el diario jamás debe tumbar el bot.
 */
const fs = require("fs");
const path = require("path");

const MAX_ENTRIES = 300;

const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(process.cwd(), process.env.DATA_DIR || "data");
const LOG_FILE = process.env.ESDEATH_DISCONNECT_LOG || path.join(DATA_DIR, "disconnect-log.json");

let _cache = null;

function load() {
  if (_cache) return _cache;
  try {
    const data = JSON.parse(fs.readFileSync(LOG_FILE, "utf8"));
    _cache = Array.isArray(data) ? data : [];
  } catch {
    _cache = [];
  }
  return _cache;
}

function record({ bot, reason, code } = {}) {
  try {
    const entries = load();
    entries.push({
      ts: new Date().toISOString(),
      bot: String(bot ?? "?"),
      reason: String(reason ?? "desconocido"),
      code: Number(code) || 0,
    });
    while (entries.length > MAX_ENTRIES) entries.shift();
    try { fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true }); } catch (_) {}
    fs.writeFileSync(LOG_FILE, JSON.stringify(entries, null, 1), "utf8");
    return true;
  } catch {
    return false;
  }
}

function readAll() {
  return load().slice();
}

module.exports = {
  record,
  readAll,
  _test: { LOG_FILE, MAX_ENTRIES, _reset: () => { _cache = null; } },
};
