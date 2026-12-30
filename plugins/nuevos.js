/**
 * plugins/nuevos.js — !novedades / !menuplus
 * Resumen de sistemas recientes (no sustituye !menu).
 */
module.exports = {
  name: ["menuplus", "novedades"],
  description: "Resumen de novedades y sistemas destacados",
  ownerOnly: false,
  async run({ reply, usedPrefix: p }) {
    await reply({
      text:
        `❄ *Esdeath — Novedades*\n\n` +
        `🧠 *IA*\n` +
        `▸ \`${p}ia\` / \`${p}esdeath\` — charla con personalidad\n` +
        `▸ \`${p}aireset\` — olvida la conversación\n` +
        `▸ \`${p}freellm\` — estado de la IA (owner)\n\n` +
        `🛡️ *Moderación*\n` +
        `▸ \`${p}antispam\` · \`${p}antipalabras\` · \`${p}warn\`\n` +
        `▸ \`${p}antilink\` · \`${p}welcome\` · \`${p}goodbye\`\n\n` +
        `🧰 *Utilidades*\n` +
        `▸ \`${p}sticker\` · \`${p}smusic\` · \`${p}play\` · \`${p}calc\`\n` +
        `▸ \`${p}comunidad\` · \`${p}version\`\n\n` +
        `🐾 *Economía / RPG / Gacha*\n` +
        `▸ \`${p}banco\` · \`${p}work\` · \`${p}gacha\` · \`${p}perfil\`\n\n` +
        `Lista completa: *${p}menu*`,
    });
  },
};
