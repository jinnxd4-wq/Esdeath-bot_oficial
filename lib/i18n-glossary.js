// lib/i18n-glossary.js
// Traducciones ES → EN exactas (instantáneas, sin IA, sin red).
//
// Cada entrada es una LÍNEA completa tal como la manda el bot, escrita con el
// prefijo "!". Los `comandos` entre acentos graves, números, URLs y @menciones
// se protegen con marcadores, así que la entrada también sirve si el prefijo
// del bot es otro. Los marcadores deben quedar en el mismo orden en ambos lados.
//
// Para agregar más líneas: copia la línea en español como sale en WhatsApp y
// pon su traducción. Lo que no esté aquí se traduce con IA la primera vez y
// queda guardado en data/i18n-en.json.

module.exports = {
  // ── Idioma ──
  "▸ `!lang` `en|es` ➜ Cambia el idioma de las respuestas del bot (solo para ti).":
    "▸ `!lang` `en|es` ➜ Changes the language of the bot's replies (only for you).",

  // ── Menú general: Pokémon / Yu-Gi-Oh ──
  "▸ `!pokespawn` `on|off` ➜ Activa/desactiva las apariciones automáticas en el grupo (admins; apagado por defecto).":
    "▸ `!pokespawn` `on|off` ➜ Turns automatic spawns on/off in the group (admins; off by default).",
  "▸ `!ygodrop` `on|off` ➜ Activa/desactiva los drops automáticos de cartas en el grupo (admins; apagado por defecto).":
    "▸ `!ygodrop` `on|off` ➜ Turns automatic card drops on/off in the group (admins; off by default).",

  // ── Menú de administración de grupo ──
  "▸ `!bot` `on|off` ➜ Activa/desactiva el bot en este chat (apagado = ningún proceso automático; solo responde a !bot).":
    "▸ `!bot` `on|off` ➜ Turns the bot on/off in this chat (off = no automatic processes; it only answers to !bot).",
  "▸ `!pokespawn` `on|off` ➜ Apariciones automáticas de Pokémon en el grupo.":
    "▸ `!pokespawn` `on|off` ➜ Automatic Pokémon spawns in the group.",
  "▸ `!ygodrop` `on|off` ➜ Drops automáticos de cartas Yu-Gi-Oh en el grupo.":
    "▸ `!ygodrop` `on|off` ➜ Automatic Yu-Gi-Oh card drops in the group.",

  // ── Menús detallados ──
  "▸ `!pokespawn` `on|off` — Apariciones automáticas del grupo (admins)":
    "▸ `!pokespawn` `on|off` — Automatic spawns in the group (admins)",
  "▸ `!ygodrop` `on|off` — Drops automáticos del grupo (admins, apagado por defecto)":
    "▸ `!ygodrop` `on|off` — Automatic drops in the group (admins, off by default)",
  "💡 Un admin activa las apariciones con `!pokespawn on`. Usa `!pokehunt` si tienes prisa.":
    "💡 An admin turns spawns on with `!pokespawn on`. Use `!pokehunt` if you're in a hurry.",

  // ── Respuestas de comandos ──
  "🌿 *Spawn de Pokémon activado* en este grupo.": "🌿 *Pokémon spawns enabled* in this group.",
  "🚫 *Spawn de Pokémon desactivado* en este grupo.": "🚫 *Pokémon spawns disabled* in this group.",
  "🃏 *Drops de Yu-Gi-Oh activados* en este grupo.": "🃏 *Yu-Gi-Oh drops enabled* in this group.",
  "🃏 *Drops de Yu-Gi-Oh desactivados* en este grupo.": "🃏 *Yu-Gi-Oh drops disabled* in this group.",
  "> Estado actual: Activado ✅": "> Current status: On ✅",
  "> Estado actual: Desactivado ❌": "> Current status: Off ❌",

  // ── Mensajes comunes ──
  "❌ Solo los admins pueden usar este comando.": "❌ Only admins can use this command.",
  "Este comando solo funciona en grupos.": "This command only works in groups.",
};
