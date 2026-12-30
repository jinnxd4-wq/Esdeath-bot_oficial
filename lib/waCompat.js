// lib/waCompat.js — v2.6.87 · Capa de compatibilidad con los forks de Baileys.
//
// Los forks (oficial 7.x, @itsliaaa/baileys, etc.) difieren en detalles del
// socket: dónde viene el código de desconexión, cómo se lee el estado del
// WebSocket y cómo se cierra. El motor de sub-bots usa SOLO estas funciones,
// así que un cambio de fork se arregla aquí en un único sitio.
"use strict";

/** Código de estado de un `lastDisconnect` (Boom o error plano). 0 si no hay. */
function getDisconnectCode(lastDisconnect) {
  const e = lastDisconnect?.error;
  if (!e) return 0;
  const candidates = [e.output?.statusCode, e.data?.statusCode, e.statusCode, e.status, e.code];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

/**
 * Estado del WebSocket del socket: 0 conectando, 1 abierto, 2 cerrando,
 * 3 cerrado, o null si no se puede saber (en ese caso NO se actúa).
 */
function wsState(sock) {
  const ws = sock?.ws;
  if (!ws) return null;
  if (typeof ws.readyState === "number") return ws.readyState;
  if (typeof ws.socket?.readyState === "number") return ws.socket.readyState;
  if (typeof ws.isOpen === "boolean") {
    if (ws.isOpen) return 1;
    if (ws.isClosed === true) return 3;
    if (ws.isClosing === true) return 2;
    if (ws.isConnecting === true) return 0;
  }
  return null;
}

/** Cierra un socket de todas las formas que existan, sin lanzar nunca. */
function closeSock(sock, error) {
  if (!sock) return;
  try { if (typeof sock.end === "function") sock.end(error); } catch {}
  try { sock.ws?.close?.(); } catch {}
}

/** Corte duro (zombie): además de cerrar, termina el WebSocket si se puede. */
function killSock(sock, error) {
  closeSock(sock, error);
  try { sock?.ws?.terminate?.(); } catch {}
}

module.exports = { getDisconnectCode, wsState, closeSock, killSock };
