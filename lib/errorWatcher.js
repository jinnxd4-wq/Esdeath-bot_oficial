// lib/errorWatcher.js — la IA ve los errores de los comandos y avisa al owner por PV.
//
// main.js llama a record() cada vez que un comando explota (error en plugin o
// error no capturado). El watcher guarda el error en data/error-log.json
// (máx. 100), agrupa por comando+error y avisa a Jinn por privado cuando vale
// la pena: los bugs de código y módulos que faltan avisan al primer fallo;
// los errores de red/API avisan al 3er fallo en 1h. Un mismo error avisa como
// mucho una vez por hora. El aviso dice qué comando arreglar y cómo pedírselo
// a la IA. Las pruebas en seco (test_command / !probar) NO se registran.
// El envío por PV usa global.__esdeathNotifyOwner, que main.js define con el
// socket principal (este módulo no tiene socket propio).
"use strict";
const fs = require("fs");
const path = require("path");
const { notifyOwner } = require("./apiHealth");
const { diagnoseHint } = require("./commandTester");
const { createDebouncedSaver } = require("./debouncedSave");

const DATA_FILE = process.env.ERROR_LOG_FILE || path.join(__dirname, "..", "data", "error-log.json");
// v2.6.51 · Antes saveLog() hacía writeFileSync del log COMPLETO en cada
// record() (en el hilo principal, en cada comando que fallaba). Ahora se
// junta con debouncedSave (máx. 1 escritura cada 2 s; writeFileSync solo
// al salir del proceso). El archivo se escribe igual, solo más tarde.
const _saver = createDebouncedSaver(DATA_FILE, { label: "error-log.json" });
const MAX_ENTRIES = 100;
const WINDOW_MS = 60 * 60 * 1000; // 1h: ventana para contar repeticiones
const NOTIFY_EVERY_MS = 60 * 60 * 1000; // mismo error: avisar 1 vez por hora
const TRANSIENT_NOTIFY_AFTER = 3; // errores de red/API: avisar al 3er fallo en 1h

/** Firma para agrupar repeticiones del mismo error (sin IDs ni números largos). */
function signature(command, error) {
  const e = String(error || "").slice(0, 120).toLowerCase().replace(/\d{4,}/g, "#");
  return `${String(command || "?").toLowerCase()}::${e}`;
}

/** ¿Este error es un bug de código (avisar al primer fallo) o algo transitorio? */
function isImmediateHint(hint) {
  return /error de c[oó]digo|falta un m[oó]dulo/.test(String(hint || ""));
}

let _log = null; // { entries: [...], notified: { sig: ts } }

function loadLog() {
  if (_log) return _log;
  try {
    _log = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    _log = { entries: [], notified: {} };
  }
  if (!_log || typeof _log !== "object") _log = { entries: [], notified: {} };
  if (!Array.isArray(_log.entries)) _log.entries = [];
  if (!_log.notified) _log.notified = {};
  return _log;
}

function saveLog() {
  // Debounced: como mucho 1 escritura cada 2 s (ver _saver). El objeto se
  // guarda por referencia y se serializa al volcar, así que los record()
  // posteriores quedan incluidos aunque el volcado aún no haya ocurrido.
  try { _saver.schedule(_log); } catch {}
}

/** Solo para tests: olvida el estado en memoria (el archivo queda). */
function reset() {
  try { _saver.flushSync(); } catch {}
  _log = null;
}

function ownerAlertText(entry, count) {
  return (
    `⚠️ *Error en el comando !${entry.command}*\n` +
    `Falló ${count === 1 ? "1 vez" : `${count} veces en la última hora`}.\n` +
    `🔧 ${String(entry.error || "").slice(0, 200)}\n` +
    `💡 ${entry.hint}\n` +
    `¿Quieres que lo revise? Responde: *!IA arregla el comando ${entry.command}*`
  );
}

/**
 * Registra un error de comando. Devuelve si se registró y si avisó al owner.
 * Las pruebas en seco no se registran (global.__esdeathTesting).
 */
function record({ command, error, from, sender } = {}) {
  if (global.__esdeathTesting) return { recorded: false, testing: true };
  const cmd = String(command || "?").toLowerCase().replace(/^!+/, "");
  const errText = String((error && error.message) || error || "error desconocido").slice(0, 300);
  const hint = diagnoseHint(errText);
  const now = Date.now();
  const entry = { ts: now, command: cmd, error: errText, hint, from: from || "", sender: sender || "" };
  const log = loadLog();
  log.entries.push(entry);
  while (log.entries.length > MAX_ENTRIES) log.entries.shift();

  const sig = signature(cmd, errText);
  const count = log.entries.filter(
    (x) => signature(x.command, x.error) === sig && now - x.ts <= WINDOW_MS
  ).length;
  const lastNotified = log.notified[sig] || 0;
  const threshold = isImmediateHint(hint) ? 1 : TRANSIENT_NOTIFY_AFTER;
  let notified = false;
  if (count >= threshold && now - lastNotified >= NOTIFY_EVERY_MS) {
    // v2.6.33 · se marca "avisado" ya (para no re-avisar en 1h), pero si el
    // PV FALLA se desmarca: el próximo error vuelve a intentarlo (antes se
    // marcaba aunque el envío fallara).
    log.notified[sig] = now;
    notified = true;
    // v2.6.59 · kind "error": con el filtro activo el hook lo descarta del
    // PV (pero el error queda registrado y visible con !listerrors).
    Promise.resolve(notifyOwner(ownerAlertText(entry, count), "error")).then((sent) => {
      if (sent) return;
      const l2 = loadLog();
      delete l2.notified[sig];
      saveLog();
    });
  }
  saveLog();
  return { recorded: true, notified, count, hint, entry };
}

/** Últimos errores (los más recientes primero). */
function getRecent(limit = 10) {
  const log = loadLog();
  return log.entries.slice(-Math.max(1, limit)).reverse();
}

/** Errores agrupados por comando+error, con conteo (los más recientes primero). */
function getStats() {
  const log = loadLog();
  const groups = new Map();
  for (const e of log.entries) {
    const sig = signature(e.command, e.error);
    const g = groups.get(sig) || {
      command: e.command, error: e.error, hint: e.hint, count: 0, firstTs: e.ts, lastTs: 0,
    };
    g.count += 1;
    g.firstTs = Math.min(g.firstTs, e.ts);
    g.lastTs = Math.max(g.lastTs, e.ts);
    groups.set(sig, g);
  }
  return [...groups.values()].sort((a, b) => b.lastTs - a.lastTs);
}

/** Texto para la IA (herramienta list_errors): errores agrupados + saldo de APIs. */
function formatForAI() {
  const stats = getStats();
  const lines = [];
  if (!stats.length) {
    lines.push("No hay errores de comandos registrados.");
  } else {
    lines.push(`Errores de comandos registrados (${stats.length} distintos):`);
    for (const s of stats.slice(0, 10)) {
      lines.push(
        `- !${s.command} ×${s.count} — ${s.error.slice(0, 120)} (pista: ${s.hint}; último: ${new Date(s.lastTs).toISOString().slice(0, 16).replace("T", " ")})`
      );
    }
  }
  let api = [];
  try {
    api = require("./apiHealth").getStatus();
  } catch {}
  const down = api.filter((p) => p.down);
  if (down.length) {
    lines.push("APIs sin saldo (caídas):");
    for (const p of down) lines.push(`- ${p.label}: ${p.detail.slice(0, 120)} (×${p.count})`);
  } else if (api.length) {
    lines.push(`APIs: ${api.map((p) => `${p.label} OK`).join(", ")}.`);
  }
  return lines.join("\n");
}

module.exports = {
  record,
  getRecent,
  getStats,
  formatForAI,
  ownerAlertText,
  signature,
  isImmediateHint,
  reset,
};
