"use strict";
// v2.6.195 · Anti-replay más estricto: viejo >30 s, gracia de
// reconexión 15 s → 2 s (la cola offline de antes de conectar ya no
// se responde), futuro >2 min = reloj roto/replay.
// v2.6.192 · Guardia anti-replay reforzada (ver replayVerdict).
// v2.6.182 · Anti-spam por replay/multi-bot.
// WhatsApp reentrega mensajes al reconectar (append/sync y cola offline) y
// cada bot del grupo recibe el MISMO mensaje: sin esto, AFK y comandos
// viejos se ejecutaban una vez por bot y otra vez en cada reconexión.

// messageTimestamp puede venir como número (s), string, Long de protobuf
// ({low,high} o con toNumber()) o, raro, en milisegundos.
function parseTimestampSec(raw) {
  if (raw == null) return 0;
  let n = 0;
  if (typeof raw === "number") n = raw;
  else if (typeof raw === "string") n = Number(raw);
  else if (typeof raw.toNumber === "function") { try { n = raw.toNumber(); } catch (_) { n = 0; } }
  else if (typeof raw.low === "number") n = raw.low + (raw.high || 0) * 4294967296;
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > 1e12) n = Math.floor(n / 1000); // venía en ms
  return n;
}

// Viejo = más de maxAgeSec; futuro lejano también es replay/reloj roto.
function isStaleMessage(msg, nowMs = Date.now(), maxAgeSec = 30) {
  const ts = parseTimestampSec(msg?.messageTimestamp);
  if (!ts) return false; // sin timestamp no se puede juzgar; manda el dedup por id
  const ageSec = nowMs / 1000 - ts;
  return ageSec > maxAgeSec || ageSec < -120;
}

// v2.6.192 · ¿Es una edición? protocolMessage type 14 puede venir
// envuelto (ephemeral/viewOnce/documentWithCaption) y antes solo se
// miraba el nivel superior: la edición de un comando viejo lo
// re-ejecutaba como si fuera nuevo.
function isEditMessage(msg) {
  let m = msg?.message;
  for (let i = 0; i < 5 && m && typeof m === "object"; i++) {
    if (m.editedMessage) return true;
    const pm = m.protocolMessage;
    if (pm && Number(pm.type) === 14) return true;
    m = m.ephemeralMessage?.message
      || m.viewOnceMessage?.message
      || m.viewOnceMessageV2?.message
      || m.viewOnceMessageV2Extension?.message
      || m.documentWithCaptionMessage?.message
      || null;
  }
  return false;
}

// v2.6.192 · Veredicto único anti-replay para principal, sub-bots e IA.
// Capturas de Jinn: al reconectar, el bot respondía TODOS los comandos
// viejos («Pensando…» en cadena). Huecos que esto cierra:
//  - append/historial y cualquier type que no sea "notify": no ejecutar.
//  - sin timestamp: no ejecutar (antes pasaba como nuevo; Baileys
//    siempre pone timestamp en mensajes reales).
//  - marca de reconexión (openAt): todo lo enviado antes de conectar
//    (con 15 s de gracia) es cola offline, no se ejecuta aunque su
//    edad sea <45 s (reconexión rápida tras subir una versión).
//  - ediciones envueltas y mensajes viejos/futuro lejano.
// Devuelve { execute, reason } para poder registrar el motivo.
function replayVerdict(msg, { type = "notify", openAt = 0, nowMs = Date.now(), maxAgeSec = 30, graceMs = 2_000 } = {}) {
  if (type === "append") return { execute: false, reason: "append" };
  if (type && type !== "notify") return { execute: false, reason: `type-${type}` };
  if (isEditMessage(msg)) return { execute: false, reason: "edicion" };
  const ts = parseTimestampSec(msg?.messageTimestamp);
  if (!ts) return { execute: false, reason: "sin-timestamp" };
  if (openAt && ts * 1000 < openAt - graceMs) return { execute: false, reason: "cola-reconexion" };
  const ageSec = nowMs / 1000 - ts;
  if (ageSec > maxAgeSec) return { execute: false, reason: "viejo" };
  if (ageSec < -120) return { execute: false, reason: "futuro" };
  return { execute: true, reason: "ok" };
}

// Claim de un solo uso por clave con TTL. Devuelve true solo al primero.
function createClaim(ttlMs = 10 * 60_000, maxSize = 5000) {
  const seen = new Map();
  return function claim(key, nowMs = Date.now()) {
    if (!key) return true;
    if (seen.size > maxSize) {
      for (const [k, t] of seen) if (nowMs - t > ttlMs) seen.delete(k);
      if (seen.size > maxSize) {
        // Poda dura: fuera los más viejos, nunca vaciar entero (eso
        // reabría el replay de todo lo reciente).
        const excess = seen.size - Math.floor(maxSize / 2);
        let i = 0;
        for (const k of seen.keys()) { if (i++ >= excess) break; seen.delete(k); }
      }
    }
    const prev = seen.get(key);
    if (prev != null && nowMs - prev <= ttlMs) return false;
    seen.set(key, nowMs);
    return true;
  };
}

// Cooldown por clave: true si puede pasar (y registra), false si está en espera.
function createCooldown(cooldownMs = 60_000, maxSize = 2000) {
  const last = new Map();
  return function allow(key, nowMs = Date.now()) {
    if (!key) return true;
    if (last.size > maxSize) {
      for (const [k, t] of last) if (nowMs - t > cooldownMs) last.delete(k);
    }
    const prev = last.get(key);
    if (prev != null && nowMs - prev < cooldownMs) return false;
    last.set(key, nowMs);
    return true;
  };
}

module.exports = { parseTimestampSec, isStaleMessage, isEditMessage, replayVerdict, createClaim, createCooldown };
