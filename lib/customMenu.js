"use strict";
/**
 * lib/customMenu.js (v2.6.182)
 * Sección dinámica del menú con los comandos personalizados creados por
 * la IA (plugins/custom_*.js). Antes el menú era texto fijo y un comando
 * creado (ej. !migajeros) funcionaba pero no aparecía en !menu.
 * Solo lista plugins cuyo archivo empieza por custom_; los del núcleo ya
 * tienen su línea en el menú imperial y no se duplican aquí.
 */
function cleanText(value, max) {
  return String(value || "").replace(/[`\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function customPlugins(pluginCommands) {
  const seen = new Set();
  const out = [];
  if (!pluginCommands || typeof pluginCommands.values !== "function") return out;
  for (const plugin of pluginCommands.values()) {
    if (!plugin || seen.has(plugin)) continue;
    seen.add(plugin);
    const file = String(plugin.__file || "");
    if (!/^custom_.+\.js$/i.test(file)) continue;
    const names = (Array.isArray(plugin.name) ? plugin.name : [plugin.name])
      .map((n) => cleanText(n, 32).toLowerCase().replace(/^!+/, ""))
      .filter(Boolean);
    if (!names.length) continue;
    out.push({
      names: [...new Set(names)],
      description: cleanText(plugin.description || plugin.desc || "Comando personalizado creado por la IA.", 140),
      ownerOnly: plugin.ownerOnly === true,
      primaryOwnerOnly: plugin.primaryOwnerOnly === true,
    });
  }
  return out.sort((a, b) => a.names[0].localeCompare(b.names[0]));
}
function customMenuSection(pluginCommands, prefix, title) {
  const customs = customPlugins(pluginCommands);
  if (!customs.length) return "";
  const p = String(prefix || "!");
  const lines = customs.map((c) => {
    const label = c.names.map((n) => `\`${p}${n}\``).join(", ");
    return `▸ ${label} ➜ ${c.description}${c.primaryOwnerOnly ? " *Solo Jinn.*" : c.ownerOnly ? " *Solo owner.*" : ""}`;
  });
  return (
    `✧ 🧩 ${title || "COMANDOS PERSONALIZADOS"}\n` +
    `┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
    `✦ Comandos creados por la IA a petición de Jinn; se añaden solos al menú.\n` +
    lines.join("\n") + "\n\n"
  );
}
module.exports = { customPlugins, customMenuSection };
