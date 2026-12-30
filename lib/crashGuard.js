// lib/crashGuard.js — v2.6.89
// Manejo de uncaughtException sin tumbar a TODOS los sub-bots por ruido de red.
//
// Antes: cualquier excepción no capturada (incluidas las de sockets/WebSocket de
// Baileys o de un fetch) hacía process.exit(1) → se reiniciaba el bot principal y
// los sub-bots quedaban sin responder hasta reconectar. Ahora:
//   · errores transitorios (red, socket cerrado, Boom de Baileys): se registran y
//     se sigue; si hay demasiados seguidos (bucle) se reinicia igual.
//   · errores reales: se guarda el motivo en data/last-crash.json y se reinicia
//     como antes (Node desaconseja seguir tras una excepción de código propio).
// Al volver, el bot principal avisa al owner del motivo (consumeLastCrash).
"use strict";
const fs = require("fs");
const path = require("path");

const TRANSIENT_RE =
  /ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|socket hang up|Connection (Closed|Terminated|Lost|Failure)|Timed Out|Stream Errored|WebSocket|rate-overlimit|Intentional Logout|fetch failed|AbortError|operation was aborted|Cannot call (write|writev|end) after a stream was destroyed/i;
const TRANSIENT_STATUS = new Set([408, 428, 440, 500, 503, 515]);

const WINDOW_MS = 5 * 60 * 1000;
const MAX_TRANSIENT_IN_WINDOW = 15;

// v2.6.89 · Disco lleno. Reiniciar NO lo arregla (el log del 2026-12-05 tenía 236
// uncaughtException ENOSPC = 236 reinicios, con los subs mudos cada vez): se
// limpian temporales seguros al instante y se sigue. Máx. 1 limpieza por minuto.
const DISK_FULL_RE = /ENOSPC|EDQUOT|no space left on device|disk quota exceeded/i;
function isDiskFull(err) {
  if (!err) return false;
  return DISK_FULL_RE.test(String(err.message || err)) || DISK_FULL_RE.test(String(err.code || ""));
}
let _lastDiskAct = 0;
function onDiskFull(err, opts = {}) {
  const now = (opts.now || Date.now)();
  if (now - _lastDiskAct < 60_000) return false;
  _lastDiskAct = now;
  const log = opts.log || console;
  let freed = "";
  try {
    const dg = opts.diskGuard || require("./diskGuard");
    const r = dg.cleanupSafeTemps({ critical: true });
    freed = ` Limpieza de emergencia: ${r.files} archivos, ${(r.bytes / 1048576).toFixed(0)} MB liberados.`;
  } catch (_) {}
  try {
    (log.warn || console.warn).call(log,
      `💾 DISCO LLENO (${String(err?.message || err).slice(0, 80)}) — no se reinicia el bot.${freed} ` +
      `Si sigue lleno: usa !disk (o 'du -h --max-depth=1 | sort -h' en la consola) para ver qué pesa y borra o amplía el espacio.`);
  } catch (_) {}
  return true;
}
function _resetDiskThrottle() { _lastDiskAct = 0; }

function isTransient(err) {
  if (!err) return false;
  const msg = String(err.message || err);
  if (TRANSIENT_RE.test(msg) || TRANSIENT_RE.test(String(err.code || "")) || TRANSIENT_RE.test(String(err.name || ""))) return true;
  const st = Number(err?.output?.statusCode ?? err?.data?.statusCode ?? err?.statusCode);
  if (err.isBoom && (!Number.isFinite(st) || TRANSIENT_STATUS.has(st))) return true;
  return false;
}

function crashFile() {
  return path.join(process.env.ESDEATH_DATA_DIR || path.join(__dirname, "..", "data"), "last-crash.json");
}

function saveCrash(err, extra = {}) {
  try {
    const f = crashFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({
      at: Date.now(),
      message: String(err?.message || err).slice(0, 500),
      stack: String(err?.stack || "").split("\n").slice(0, 8).join("\n"),
      ...extra,
    }));
  } catch (_) {}
}

/** Lee y borra el último cierre por error (≤ 30 min). null si no hay. */
function consumeLastCrash() {
  const f = crashFile();
  let d;
  try { d = JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return null; }
  try { fs.unlinkSync(f); } catch (_) {}
  if (!d || Date.now() - Number(d.at || 0) > 30 * 60 * 1000) return null;
  return d;
}

/**
 * Instala el manejador. opts: { logError, exit (por defecto process.exit), now }
 * Devuelve la función handler (para tests).
 */
function install(opts = {}) {
  const logError = opts.logError || (() => {});
  const exit = opts.exit || ((c) => process.exit(c));
  const now = opts.now || (() => Date.now());
  const recent = [];
  const handler = (err) => {
    if (isDiskFull(err)) {
      onDiskFull(err, { now, log: opts.log });
      return "disco-lleno";
    }
    if (isTransient(err)) {
      const t = now();
      recent.push(t);
      while (recent.length && t - recent[0] > WINDOW_MS) recent.shift();
      logError("uncaughtException (transitoria, se sigue)", err);
      if (recent.length <= MAX_TRANSIENT_IN_WINDOW) return "tolerada";
      saveCrash(err, { kind: "bucle de errores transitorios", count: recent.length });
      setTimeout(() => exit(1), 1000);
      return "reinicio-bucle";
    }
    logError("uncaughtException", err);
    saveCrash(err, { kind: "uncaughtException" });
    setTimeout(() => exit(1), 1000);
    return "reinicio";
  };
  process.on("uncaughtException", handler);
  return handler;
}

module.exports = { install, isTransient, isDiskFull, onDiskFull, _resetDiskThrottle, consumeLastCrash, saveCrash, crashFile };
