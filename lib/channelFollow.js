"use strict";
/**
 * lib/channelFollow.js — v2.6.227 "Escudo"
 *
 * Antes: el principal y CADA sub-bot seguían el canal de Esdeath en cada
 * arranque del bot (~236 "seguir" + ~236 consultas al canal por reinicio,
 * todas casi a la vez). Eso es un patrón muy de bot.
 *
 * Ahora:
 *   - Cada cuenta sigue el canal UNA sola vez. Queda anotado en
 *     data/channel-follows.json (no en las credenciales de la sesión).
 *   - Las cuentas nuevas se siguen de a una, con 25–45 s entre cada una
 *     (nunca en ráfaga), y la primera espera 15 s después de conectar.
 *   - El id real del canal se guarda la primera vez; después ya no se
 *     consulta el canal antes de seguirlo.
 *   - Primera vez con la v2.6.227: las sesiones que ya existían (que llevan
 *     tiempo siguiendo el canal en cada arranque) se anotan como hechas sin
 *     volver a seguirlo.
 *   - Si la cuenta está limitada por WhatsApp, no se intenta.
 * CHANNEL_FOLLOW=0 en el panel lo apaga del todo.
 */

const fs = require("fs");
const path = require("path");

let FILE = null;
let SUBS_DIR = null;
let _data = null;
let _log = console;
let _queue = [];
let _running = false;
let _timer = null;
const _pending = new Set();
let GAP_MIN = 25_000;
let GAP_MAX = 45_000;
let FIRST_DELAY = 15_000;

function _now() { return Date.now(); }

function init({ dataDir, subBotsDir, log, gapMinMs, gapMaxMs, firstDelayMs } = {}) {
  FILE = path.join(dataDir || "./data", "channel-follows.json");
  SUBS_DIR = subBotsDir || "./auth_info_subbots";
  if (log) _log = log;
  if (Number.isFinite(gapMinMs)) GAP_MIN = gapMinMs;
  if (Number.isFinite(gapMaxMs)) GAP_MAX = gapMaxMs;
  if (Number.isFinite(firstDelayMs)) FIRST_DELAY = firstDelayMs;
  _data = null;
  load();
  return _data;
}

function load() {
  if (_data) return _data;
  if (!FILE) init({});
  try {
    if (fs.existsSync(FILE)) {
      const raw = JSON.parse(fs.readFileSync(FILE, "utf8") || "{}");
      _data = { jid: raw.jid || null, principal: raw.principal || 0, subs: raw.subs && typeof raw.subs === "object" ? raw.subs : {}, migratedAt: raw.migratedAt || 0 };
      return _data;
    }
  } catch (e) {
    try { _log.warn(`channelFollow: no se pudo leer ${FILE}: ${e?.message || e}`); } catch (_) {}
  }
  // Primera vez con la v2.6.227: todo lo que ya existía ya venía siguiendo
  // el canal en cada arranque → se anota sin volver a seguir.
  _data = { jid: null, principal: "legacy", subs: {}, migratedAt: _now() };
  try {
    if (SUBS_DIR && fs.existsSync(SUBS_DIR)) {
      for (const name of fs.readdirSync(SUBS_DIR)) {
        const n = String(name).replace(/\D/g, "");
        if (!n || n !== String(name)) continue;
        try { if (fs.statSync(path.join(SUBS_DIR, name)).isDirectory()) _data.subs[n] = "legacy"; } catch (_) {}
      }
    }
  } catch (_) {}
  save();
  try { _log.info(`📣 Canal: ${Object.keys(_data.subs).length} sub-bots existentes anotados como ya seguidos (no se vuelve a seguir en cada arranque).`); } catch (_) {}
  return _data;
}

function save() {
  if (!FILE || !_data) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(_data, null, 2));
    fs.renameSync(tmp, FILE);
  } catch (e) {
    try { _log.warn(`channelFollow: no se pudo guardar: ${e?.message || e}`); } catch (_) {}
  }
}

function keyOf(who) { return who === "principal" ? "principal" : String(who || "").replace(/\D/g, ""); }

function hasFollowed(who) {
  const d = load();
  const k = keyOf(who);
  if (k === "principal") return !!d.principal;
  return !!(k && d.subs[k]);
}

function markFollowed(who) {
  const d = load();
  const k = keyOf(who);
  if (k === "principal") d.principal = _now();
  else if (k) d.subs[k] = _now();
  save();
}

/** Para cuando una sesión se borra del todo (re-vincular = seguir de nuevo). */
function forget(who) {
  const d = load();
  const k = keyOf(who);
  if (k && k !== "principal" && d.subs[k]) { delete d.subs[k]; save(); }
}

function disabled() { return String(process.env.CHANNEL_FOLLOW || "").trim() === "0"; }

/**
 * Pide seguir el canal con `sock` si esa cuenta nunca lo siguió.
 * @param who "principal" o el número del sub-bot
 * @param follow async (sock, knownJid) → jid seguido (lanza si falla)
 * @param isLocked (sock) → true si WhatsApp limitó la cuenta
 */
function request(who, sock, follow, isLocked) {
  if (disabled()) return "off";
  const k = keyOf(who);
  if (!k) return "bad";
  if (hasFollowed(k)) return "done";
  if (_pending.has(k)) return "queued";
  _pending.add(k);
  _queue.push({ k, sock, follow, isLocked });
  pump(FIRST_DELAY);
  return "queued";
}

function pump(delay) {
  if (_running || _timer || !_queue.length) return;
  _timer = setTimeout(runOne, Math.max(0, delay));
  _timer.unref?.();
}

async function runOne() {
  _timer = null;
  const job = _queue.shift();
  if (!job) return;
  _running = true;
  let tried = false;
  try {
    if (hasFollowed(job.k)) return;
    if (typeof job.isLocked === "function" && job.isLocked(job.sock)) return; // se reintenta al reconectar
    tried = true;
    const jid = await job.follow(job.sock, load().jid);
    if (jid && typeof jid === "string" && jid.endsWith("@newsletter") && load().jid !== jid) { _data.jid = jid; }
    markFollowed(job.k);
    try { _log.info(`📣 Canal de Esdeath seguido una sola vez por ${job.k === "principal" ? "el principal" : `+${job.k}`}.`); } catch (_) {}
  } catch (e) {
    try { _log.warn(`📣 No se pudo seguir el canal (${job.k}): ${e?.message || e}. Se reintenta en su próxima conexión.`); } catch (_) {}
  } finally {
    _pending.delete(job.k);
    _running = false;
    const gap = tried ? GAP_MIN + Math.floor(Math.random() * Math.max(1, GAP_MAX - GAP_MIN)) : 0;
    pump(gap);
  }
}

function _reset() {
  if (_timer) clearTimeout(_timer);
  _timer = null; _queue = []; _running = false; _pending.clear(); _data = null;
}

module.exports = { init, load, hasFollowed, markFollowed, forget, request, disabled, _reset, _queueLength: () => _queue.length + (_running ? 1 : 0) };
