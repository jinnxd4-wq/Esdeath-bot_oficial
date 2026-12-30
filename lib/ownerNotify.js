// lib/ownerNotify.js — v2.6.59 · Puerta central de avisos al PV del owner.
//
// Jinn pidió que el bot NO le mande ningún aviso a su PV salvo saldo de
// API (y el aviso de recuperación). Todos los avisos al owner pasan por el
// hook global.__esdeathNotifyOwner (main.js) con un `kind`:
//   "balance"  → sin saldo en una API (lib/apiHealth.js)
//   "recovery" → una API caída por saldo volvió a funcionar
//   "error"    → errores de comandos (lib/errorWatcher.js)
//   "conflict" → resumen de conflictos 440 (digest de main.js)
//
// Con el filtro activo (por defecto) solo pasan "balance" y "recovery".
// Lo demás se descarta del envío pero queda en log y en sus registros
// (data/error-log.json, !listerrors), nunca se pierde en silencio.
// Interruptor: OWNER_NOTIFY_BALANCE_ONLY=0 reabre todos los avisos.
"use strict";

function ownerNotifyBalanceOnly() {
  const v = process.env.OWNER_NOTIFY_BALANCE_ONLY;
  if (v === undefined || v === null || String(v).trim() === "") return true; // por defecto ACTIVADO
  return !/^(0|false|no|off)$/i.test(String(v).trim());
}

/**
 * ¿Puede este aviso llegar al PV del owner?
 * Con el filtro apagado pasa todo (comportamiento de antes). Con el filtro
 * activo solo saldo y recuperación. Un kind ausente o desconocido NO pasa:
 * si alguien olvida el kind, el aviso se silencia en vez de colarse.
 */
function isOwnerNotifyAllowed(kind) {
  if (!ownerNotifyBalanceOnly()) return true;
  return kind === "balance" || kind === "recovery";
}

module.exports = { ownerNotifyBalanceOnly, isOwnerNotifyAllowed };
