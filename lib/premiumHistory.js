/**
 * lib/premiumHistory.js (v2.6.20)
 * Historial de movimientos de premium: quién dio, renovó o quitó premium,
 * a qué número, cuándo y por cuántos días. Lo escriben los comandos de
 * Jinn (!prem, !setpremium, !renewprem, !unsetpremium, !transferprem) y
 * el canje con token (!canjear, cualquiera con el token); nunca cambia
 * ningún comportamiento del bot, solo deja registro para el owner.
 *
 * Persistencia: data/premium-history.json (máx. 200 eventos, los más
 * recientes primero). Sin red, sin API. Jinn puede borrar el archivo
 * para vaciar el historial.
 */

const fs = require("fs");
const path = require("path");

let FILE = path.join(__dirname, "..", "data", "premium-history.json");
let cache = null; // [{ at, action, num, days, detail, by }]
let cacheMtime = -1;

/** Solo para tests: cambiar el archivo de persistencia. */
function _setFile(p) {
  FILE = p;
  cache = null;
  cacheMtime = -1;
}

function load() {
  try {
    const st = fs.statSync(FILE);
    if (cache && st.mtimeMs === cacheMtime) return cache;
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8"));
    cache = Array.isArray(raw) ? raw.filter((e) => e && e.action && e.num) : [];
    cacheMtime = st.mtimeMs;
  } catch (_) {
    cache = [];
    cacheMtime = -1;
  }
  return cache;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(cache, null, 2), "utf8");
    try { cacheMtime = fs.statSync(FILE).mtimeMs; } catch (_) {}
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Guarda un evento. action: "otorgado" | "renovado" | "quitado" |
 * "transferido" (v2.6.54: !transferprem mueve el premium de un sub a otro) |
 * "canjeado" (v2.6.55: !canjear activa premium con un token).
 * num: número del sub-bot. days: días (0 = permanente, null = no aplica).
 * detail: texto corto extra (p. ej. "vencía 06/12/2026"). by: quién lo hizo.
 * Devuelve true si se guardó. Nunca lanza: si falla, devuelve false.
 */
function record(action, num, days, detail, by) {
  try {
    const n = String(num || "").replace(/[^0-9]/g, "");
    if (!action || !n) return false;
    const list = load();
    list.unshift({
      at: Date.now(),
      action: String(action),
      num: n,
      days: days === undefined || days === null ? null : Number(days),
      detail: String(detail || "").slice(0, 120),
      by: String(by || "").slice(0, 40),
    });
    if (list.length > 200) list.length = 200;
    return save();
  } catch (_) {
    return false;
  }
}

/** Eventos guardados, los más recientes primero (copia). */
function list(limit = 50) {
  return load().slice(0, Math.max(1, Math.min(200, limit || 50))).map((e) => ({ ...e }));
}

module.exports = { record, list, _setFile };
