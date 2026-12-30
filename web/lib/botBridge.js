"use strict";
/**
 * Puente web ⇄ motor de sub-bots (mismo proceso).
 * Da estado EN VIVO (no depende de que el usuario pulse "ya conecté") y
 * acciones reales: detener, reiniciar y desvincular (borra la sesión).
 * Si el motor no está disponible (panel aislado) todo degrada a lo guardado en la base.
 */
const PENDING_TTL_MS = Number(process.env.WEB_PAIR_TTL_MS) || 125 * 1000; // el motor cancela a los 2 min

function ctx() {
  return global.__esdeathSubbots || null;
}
function available() {
  return Boolean(ctx() && ctx().engine);
}
function isOnline(phone) {
  try {
    return Boolean(ctx()?.engine?.ACTIVE_SUBBOTS?.has(String(phone)));
  } catch (_) {
    return false;
  }
}
function hasSavedSession(phone) {
  try {
    return Boolean(ctx()?.engine?.getSubBot?.(String(phone)));
  } catch (_) {
    return false;
  }
}

/** Estado visible de una fila de la base, calculado contra el motor. */
function liveStatus(row) {
  if (!row) return { key: "unknown", label: "Desconocido", tone: "muted" };
  if (row.status === "deleted") return { key: "deleted", label: "Eliminado", tone: "muted" };
  if (row.status === "expired") return { key: "expired", label: "Código caducado", tone: "warn" };

  if (!available()) {
    if (row.status === "connected") return { key: "unknown", label: "Conectado (sin verificar)", tone: "muted" };
    return { key: "pending", label: "Esperando vinculación", tone: "warn", secondsLeft: 0 };
  }
  if (isOnline(row.phone)) return { key: "online", label: "En línea", tone: "ok", online: true };
  if (row.status === "connected") return { key: "offline", label: "Desconectado", tone: "bad" };

  const left = PENDING_TTL_MS - (Date.now() - (row.created_at || 0));
  if (left > 0) return { key: "pending", label: "Esperando vinculación", tone: "warn", secondsLeft: Math.ceil(left / 1000) };
  return { key: "expired", label: "Código caducado", tone: "warn" };
}

/** Sincroniza la base con la realidad del motor (conectado / caducado). */
function syncRow(row, db) {
  const st = liveStatus(row);
  try {
    if (st.key === "online" && row.status !== "connected") db.updateSubbotStatus(row.id, "connected");
    else if (st.key === "expired" && row.status === "pending") db.updateSubbotStatus(row.id, "expired");
  } catch (_) {}
  return st;
}

async function stop(phone) {
  const e = ctx()?.engine;
  if (!e) return { ok: false, error: "El motor de sub-bots no está disponible." };
  await e.stopSubBot(String(phone));
  return { ok: true };
}

/** Desvincula: cierra el socket y BORRA la sesión guardada. */
async function unlink(phone) {
  const e = ctx()?.engine;
  if (!e) return { ok: true, skipped: true };
  const p = String(phone);
  try { await e.stopSubBot(p); } catch (_) {}
  e.removeSubBot(p);
  return { ok: true };
}

/** Inicia o reinicia un sub-bot que ya tiene sesión guardada. */
async function restart(row) {
  const c = ctx();
  if (!c?.engine) return { ok: false, error: "El motor de sub-bots no está disponible." };
  const phone = String(row.phone);
  if (!hasSavedSession(phone)) {
    return { ok: false, error: "No hay sesión guardada. Elimínalo y vuelve a vincular el número." };
  }
  let ownerSock = null;
  try { ownerSock = typeof c.getOwnerSock === "function" ? c.getOwnerSock() : null; } catch (_) {}
  const r = await c.engine.restartSubBot(phone, {
    isCode: false,
    ownerSock: ownerSock || undefined,
    subbotOwner: String(row.user_id || phone),
    fromWeb: true,
    webType: row.type || "normal",
  });
  return r ? { ok: true } : { ok: false, error: "No se pudo reiniciar el sub-bot (mira los logs del servidor)." };
}

function markPremium(phone, meta) {
  try {
    const fn = ctx()?.markPremium;
    if (typeof fn === "function") return fn(String(phone), meta || {});
  } catch (_) {}
  return null;
}

function mainOnline() {
  if (typeof global.__esdeathMainOnline === "boolean") return global.__esdeathMainOnline;
  return typeof global.__esdeathPairHandler === "function";
}

module.exports = { PENDING_TTL_MS, available, isOnline, hasSavedSession, liveStatus, syncRow, stop, unlink, restart, markPremium, mainOnline };
