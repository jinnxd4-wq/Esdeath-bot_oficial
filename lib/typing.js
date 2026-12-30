/**
 * lib/typing.js — "Escribiendo…" antes de responder (v2.6.211)
 *
 * Al recibir un comando el bot muestra "escribiendo…" en ese chat al
 * instante (sin esperar nada: NO retrasa la respuesta ni el gacha).
 * Se renueva cada 10 s mientras el comando trabaja (descargas, IA…)
 * y se quita solo en cuanto el bot manda su respuesta a ese chat.
 * Tope de seguridad: 2 minutos.
 *
 * Apagar en todo el bot: variable TYPING=off (panel o config.js).
 */
const REFRESH_MS = 10_000;
const MAX_MS = 120_000;

function enabled() {
  return !/^(off|0|false|no)$/i.test(String(process.env.TYPING || "on").trim());
}

// Un registro por socket: jid → { iv, to }
function stateOf(sock) {
  if (!sock.__typingState) sock.__typingState = new Map();
  return sock.__typingState;
}

function stop(sock, jid) {
  try {
    const st = stateOf(sock);
    const t = st.get(jid);
    if (!t) return;
    clearInterval(t.iv);
    clearTimeout(t.to);
    st.delete(jid);
    sock.sendPresenceUpdate("paused", jid).catch(() => {});
  } catch (_) {}
}

// Envuelve sock.sendMessage una sola vez: al responder en un chat,
// se quita el "escribiendo…" de ese chat (las reacciones no cuentan).
function patch(sock) {
  if (sock.__typingPatched || typeof sock.sendMessage !== "function") return;
  const orig = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, opts) => {
    try {
      if (content && !content.react && sock.__typingState?.has(jid)) {
        const t = sock.__typingState.get(jid);
        clearInterval(t.iv);
        clearTimeout(t.to);
        sock.__typingState.delete(jid);
      }
    } catch (_) {}
    return orig(jid, content, opts);
  };
  sock.__typingPatched = true;
}

/** Empieza "escribiendo…" en jid. Devuelve una función para quitarlo. */
function start(sock, jid) {
  const noop = () => {};
  try {
    if (!enabled() || !sock || !jid || typeof sock.sendPresenceUpdate !== "function") return noop;
    if (/@newsletter$|@broadcast$/.test(jid)) return noop;
    patch(sock);
    const st = stateOf(sock);
    if (st.has(jid)) return () => stop(sock, jid);
    const ping = () => sock.sendPresenceUpdate("composing", jid).catch(() => {});
    ping();
    const iv = setInterval(ping, REFRESH_MS);
    const to = setTimeout(() => stop(sock, jid), MAX_MS);
    if (iv.unref) iv.unref();
    if (to.unref) to.unref();
    st.set(jid, { iv, to });
  } catch (_) { return noop; }
  return () => stop(sock, jid);
}

module.exports = { start, stop, enabled };
