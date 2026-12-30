"use strict";
/**
 * lib/rawCommandText.js (v2.6.62)
 * Extrae el texto CRUDO que el usuario escribió después del comando,
 * conservando saltos de línea y Unicode tal cual.
 *
 * Por qué existe: el parseo de comandos parte el mensaje con
 * split(/\s+/) y los comandos reconstruían el texto con args.join(" "),
 * lo que destruía los saltos de línea (una ficha multilínea pegada en
 * !setwelcome salía toda corrida en la vista previa y en el envío).
 *
 * Solo recorta los espacios extremos. El body ya viene sin espacios
 * extremos (getMessageText(msg).trim()), pero la función es segura
 * igual con cualquier entrada.
 */
function extractRawCommandText(body, usedPrefix) {
  const b = String(body || "");
  const p = String(usedPrefix || "");
  const rest = p && b.startsWith(p) ? b.slice(p.length) : b;
  // Quita la palabra del comando (hasta el primer espacio o salto) y
  // recorta solo los extremos; el interior queda intacto.
  const m = rest.match(/^\s*\S+([\s\S]*)$/);
  return (m ? m[1] : "").trim();
}

module.exports = { extractRawCommandText };
