/**
 * plugins/level.js
 * !level / !nivel / !xp / !rank — perfil de nivel
 * !toplevel / !topxp — ranking de XP
 */
const leveling = require("../lib/leveling");

module.exports = {
  // v2.6.205 · sin "level": !level/!lvl es el del perfil (profiles.js), el mismo XP que !perfil y !lb.
  name: ["nivel", "xp", "rank", "toplevel", "topxp", "rankingxp"],
  ownerOnly: false,
  async run(ctx) {
    const { sock, msg, from, sender, command, args, reply, react } = ctx;
    const cmd = String(command || "").toLowerCase();

    if (cmd === "toplevel" || cmd === "topxp" || cmd === "rankingxp") {
      const limit = Math.min(15, Math.max(5, parseInt(args[0], 10) || 10));
      const board = leveling.leaderboard(limit);
      if (!board.length) {
        await reply({ text: "❄ Aún no hay datos de niveles. Usa comandos para ganar XP." });
        return;
      }
      let text = `❄ *Ranking de niveles* (Top ${board.length})\n\n`;
      board.forEach((u, i) => {
        const medal = i === 0 ? "👑" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`;
        text += `${medal} *${u.id}* — Nv.${u.level} · ${u.xp} XP\n`;
      });
      await react("❄");
      await reply({ text });
      return;
    }

    // Perfil: propio o mencionado
    let target = sender;
    const ctxInfo = require("../lib/msgContext").getContextInfo(msg);
    if (ctxInfo?.mentionedJid?.[0]) target = ctxInfo.mentionedJid[0];
    else if (ctxInfo?.participant) target = ctxInfo.participant;

    const p = leveling.getProfile(target);
    const bar = leveling.progressBar(p.progress, 12);
    const num = String(target).split("@")[0];

    const text =
      `❄ *Perfil de nivel*\n\n` +
      `👤 ${num}\n` +
      `🎖️ Rango: *${p.rank}*\n` +
      `📊 Nivel: *${p.level}*\n` +
      `✨ XP: *${p.xpIntoLevel}* / ${p.xpNeeded}\n` +
      `▢ ${bar} ${Math.floor(p.progress * 100)}%\n` +
      `📈 Comandos usados: *${p.commands}*\n\n` +
      `_Ganas XP al usar comandos del bot._`;

    await react("❄");
    await reply({ text });
  },
};
