"use strict";
/**
 * lib/timelockWatch.js — v2.6.227 "Escudo"
 *
 * Escucha el aviso oficial de WhatsApp de "cuenta limitada temporalmente"
 * (connection.update → reachoutTimeLock) en el principal y en cada sub-bot
 * (en modo flota el aviso llega del proceso de sub-bots al principal).
 *
 * El bloqueo de envíos lo hace Baileys Esdeath dentro del socket real
 * (error code "ESDEATH_TIMELOCK"). Este módulo, en el bot:
 *   - recuerda qué cuentas están limitadas (isLocked); en modo ligero (por
 *     defecto) el bot sigue contestando en grupos y chats conocidos, en modo
 *     total (TIMELOCK_MODE=full) no procesa comandos,
 *   - deja UNA línea en consola al empezar y otra al terminar,
 *   - llama onStart / onEnd UNA vez por cada restricción (para los avisos).
 * Sin pausas ni colas: nada se acumula para mandarse después.
 */

const TIMELOCK_CODE = "ESDEATH_TIMELOCK";

const _state = new WeakMap(); // sock → { isActive, until, enforcementType, since, notifiedKey }
const _attached = new WeakSet();
// Cuentas avisadas como limitadas (por clave de cuenta, sobrevive a reconexiones
// del mismo proceso): un aviso por restricción aunque cambie el socket.
const _activeKeys = new Map(); // key → { since, until }

function isTimelockError(err) {
  return !!err && (err.code === TIMELOCK_CODE || /ESDEATH_TIMELOCK/.test(String(err.message || "")));
}

function toMs(v) {
  if (!v) return 0;
  if (v instanceof Date) return v.getTime();
  const n = typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(n) ? n : 0;
}

/** Modo del escudo: "light" (por defecto, solo chats nuevos) o "full" (todo). */
function isFullMode() {
  return String(process.env.TIMELOCK_MODE || "light").toLowerCase() === "full";
}

function isLocked(sock) {
  const s = sock && _state.get(sock);
  if (!s || !s.isActive) return false;
  if (s.until && Date.now() >= s.until) { s.isActive = false; return false; }
  return true;
}

function status(sock) {
  const s = sock && _state.get(sock);
  if (!s) return { isActive: false, until: null, enforcementType: null, since: null };
  return { isActive: isLocked(sock), until: s.until || null, enforcementType: s.enforcementType || null, since: s.since || null };
}

/** Hora legible en Cuba para los avisos. */
function fmtUntil(ms) {
  if (!ms) return null;
  try {
    return new Date(ms).toLocaleString("es-ES", { timeZone: "America/Havana", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " (hora de Cuba)";
  } catch (_) {
    return new Date(ms).toISOString();
  }
}

/**
 * @param {object} sock   socket real o proxy de la flota
 * @param {object} opts   { label, log:{warn,info}, onStart(info), onEnd(info) }
 */
function watch(sock, opts = {}) {
  if (!sock || !sock.ev || typeof sock.ev.on !== "function" || _attached.has(sock)) return false;
  _attached.add(sock);
  const label = opts.label || "bot";
  const log = opts.log || console;
  if (!_state.has(sock)) _state.set(sock, { isActive: false, until: 0, enforcementType: null, since: 0, notifiedKey: null });
  sock.ev.on("connection.update", (u) => {
    const t = u && u.reachoutTimeLock;
    if (!t) return;
    const s = _state.get(sock);
    if (t.isActive) {
      const until = toMs(t.timeEnforcementEnds);
      const wasActive = isLocked(sock);
      s.isActive = true;
      s.until = until > 0 ? until : 0;
      s.enforcementType = t.enforcementType || null;
      if (!wasActive) s.since = Date.now();
      if (s.until && Date.now() >= s.until) { s.isActive = false; return; }
      // Una restricción = un aviso. Si WhatsApp repite el mismo aviso (o lo
      // alarga), no se vuelve a avisar.
      const k = opts.key;
      const prev = k ? _activeKeys.get(k) : null;
      if (k) _activeKeys.set(k, { since: prev ? prev.since : s.since, until: s.until || 0 });
      if (!wasActive && prev) { s.since = prev.since; return; } // misma restricción, socket nuevo: sin aviso repetido
      if (!wasActive) {
        s.notifiedKey = `${s.since}`;
        try { log.warn(`🛡️ WhatsApp limitó temporalmente ${label}${s.until ? ` hasta ${fmtUntil(s.until)}` : ""} (${s.enforcementType || "DEFAULT"}). ${isFullMode() ? "Sus envíos quedan pausados" : "No puede escribir a chats nuevos"} hasta que se levante.`); } catch (_) {}
        try { opts.onStart && opts.onStart({ label, until: s.until || null, untilText: fmtUntil(s.until), enforcementType: s.enforcementType }); } catch (_) {}
      }
      return;
    }
    // inactivo (levantado por WhatsApp o vencido)
    const k = opts.key;
    const wasActive = s.isActive || (k ? _activeKeys.has(k) : false);
    s.isActive = false;
    s.until = 0;
    if (k) _activeKeys.delete(k);
    if (wasActive) {
      const mins = s.since ? Math.max(1, Math.round((Date.now() - s.since) / 60000)) : null;
      try { log.info(`🛡️ Terminó la restricción de WhatsApp en ${label}${mins ? ` (duró ~${mins} min)` : ""}. Envíos reanudados.`); } catch (_) {}
      try { opts.onEnd && opts.onEnd({ label, minutes: mins }); } catch (_) {}
    }
  });
  return true;
}

function _reset() { _activeKeys.clear(); }

module.exports = { _reset, watch, isLocked, isFullMode, status, isTimelockError, fmtUntil, TIMELOCK_CODE };
