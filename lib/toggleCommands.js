// lib/toggleCommands.js — v2.6.59 · Comandos de ajuste de grupo que nunca
// deben tragarse en silencio.
//
// Bug reportado: con el bot apagado en un grupo (botOff) o con un sub-bot
// opt-in bloqueado ahí, escribir !goodbye off (o !welcome / !antilink)
// no hacía NADA: los early-returns de handleMessages (main.js) cortaban
// el mensaje antes de llegar al switch y el ajuste nunca quedaba guardado.
// Estos comandos se dejan pasar por los gates (botOff, sub bloqueado y
// chatBotOff) hasta el switch, donde guardan el ajuste y responden como
// siempre. El resto de comandos sigue bloqueado igual que antes.
"use strict";

// Aliases tal como los define el switch de main.js.
const TOGGLE_COMMANDS = new Set([
  "welcome", "bienvenida",
  "goodbye", "despedida",
  "antilink",
  "gacha", "economia", "economy", // v2.6.144
]);

function isToggleCommand(cmd) {
  return TOGGLE_COMMANDS.has(String(cmd || "").toLowerCase());
}

module.exports = { TOGGLE_COMMANDS, isToggleCommand };
