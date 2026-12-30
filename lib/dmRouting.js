"use strict";
// lib/dmRouting.js · v2.6.74, pista eliminada en v2.6.75
//
// Enrutado de mensajes en privado (y del prefijo en general):
//
// El bot respondía a CUALQUIER cosa en privado:
//   - Todo texto sin comando del owner recibía la pista «Para hablar
//     conmigo en privado…», una por mensaje, sin límite (tres seguidas
//     en la captura de Jinn del 2026-12-02).
//   - Un prefijo solo («!», «/») caía en «Comando desconocido».
//   - En modo noprefix (prefijo ""), cualquier palabra normal caía
//     también en «Comando desconocido», porque el caso por defecto
//     respondía siempre aunque el comentario dijera lo contrario.
//
// Reglas nuevas:
//   - Prefijo sin comando («!», «/», «!   ») → silencio: no es un
//     intento de comando.
//   - «Comando desconocido» solo si hubo prefijo real y una palabra
//     de comando; en noprefix, una palabra desconocida es chat normal
//     y se ignora en silencio (los comandos noprefix conocidos siguen
//     funcionando: llegan a su case/plugin antes del default).
//   - En privado, un texto sin comando y sin llamar al bot queda en
//     silencio total (elección A de Jinn, 2026-12-02): la pista se
//     eliminó del todo en la v2.6.75.

function findPrefix(body, prefixes) {
  const text = String(body || "");
  return (prefixes || []).find((p) => p === "" || text.startsWith(p));
}

/**
 * Parsea prefijo + comando + args igual que el parseo histórico de
 * main.js, pero un prefijo sin comando devuelve command "" y args []
 * (antes: [""] → command "" y caía en «Comando desconocido»).
 */
function parseCommand(body, prefixes) {
  const text = String(body || "");
  const usedPrefix = findPrefix(text, prefixes);
  if (usedPrefix === undefined) {
    return { usedPrefix: undefined, command: "", args: [], rawCommand: "" };
  }
  const rest = text.slice(usedPrefix.length).trim();
  if (!rest) {
    return { usedPrefix, command: "", args: [], rawCommand: "" };
  }
  const [rawCommand, ...args] = rest.split(/\s+/);
  return {
    usedPrefix,
    command: (rawCommand || "").toLowerCase(),
    args,
    rawCommand: rawCommand || "",
  };
}

/**
 * ¿Merece «Comando desconocido»? Solo con prefijo real y palabra de
 * comando. Sin prefijo (undefined) ni llega aquí; con prefijo "" el
 * mensaje es chat normal hasta que un case/plugin lo reclame.
 */
function shouldReplyUnknownCommand({ usedPrefix, command } = {}) {
  if (!command) return false;
  if (usedPrefix === "" || usedPrefix === undefined) return false;
  return true;
}

module.exports = {
  findPrefix,
  parseCommand,
  shouldReplyUnknownCommand,
};
