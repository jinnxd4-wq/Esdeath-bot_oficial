"use strict";
/**
 * lib/waPing.js — v2.6.226 «Baileys Esdeath»
 *
 * Sonda de "¿la conexión sigue viva?" para el principal y los sub-bots.
 *
 * Antes (v2.6.89–225) la sonda era sock.onWhatsApp(número propio): una
 * consulta de contactos (usync) cada 2 min en el principal y cada 5 min en
 * cada sub. Repetida en cientos de cuentas, se parece a lo que hacen los
 * "verificadores de números".
 *
 * Ahora se usa el mismo ping que WhatsApp Web manda solo todo el tiempo
 * (<iq xmlns="w:p"><ping/></iq>). Cualquier respuesta del servidor, incluso un
 * error, prueba que la conexión está viva (igual que el keepalive de Baileys).
 * Solo si el socket no tiene query() se vuelve a onWhatsApp, y entonces con
 * menos frecuencia (lo decide quien llama).
 */

function hasPing(sock) {
  return !!sock && typeof sock.query === "function";
}

/** Resuelve "ping" | "onWhatsApp"; rechaza si no hay respuesta en timeoutMs. */
async function probeConnection(sock, { timeoutMs = 30_000, number } = {}) {
  let timer = null;
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), timeoutMs); });
  try {
    if (hasPing(sock)) {
      const node = {
        tag: "iq",
        attrs: { to: "s.whatsapp.net", type: "get", xmlns: "w:p" },
        content: [{ tag: "ping", attrs: {} }],
      };
      if (typeof sock.generateMessageTag === "function") node.attrs.id = sock.generateMessageTag();
      const run = Promise.resolve(sock.query(node, timeoutMs)).then(
        () => "ping",
        (err) => {
          // assertNodeErrorFree → Boom con data numérica = el servidor SÍ contestó.
          if (err && typeof err.data === "number") return "ping";
          throw err;
        },
      );
      return await Promise.race([run, timeout]);
    }
    if (typeof sock?.onWhatsApp === "function") {
      await Promise.race([Promise.resolve(sock.onWhatsApp(number)), timeout]);
      return "onWhatsApp";
    }
    throw new Error("socket sin sonda");
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { probeConnection, hasPing };
