/**
 * plugins/ruleta.js
 * !ruleta opción1 | opción2 | opción3
 * !ruleta @user1 @user2 @user3  (elige un mencionado)
 */
module.exports = {
  name: ["ruleta", "girar"],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command, msg } = ctx;
    const raw = args.join(" ").trim();

    // Menciones
    const mentions =
      require("../lib/msgContext").getContextInfo(msg)?.mentionedJid || [];

    if (mentions.length >= 2) {
      await react("🎰");
      const pick = mentions[Math.floor(Math.random() * mentions.length)];
      const num = String(pick).split("@")[0];
      await reply({
        text:
          `🎰 *Ruleta del Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `❄ Candidatos: ${mentions.length}\n` +
          `👑 Ganador: @${num}`,
        mentions: [pick],
      });
      return;
    }

    // Opciones separadas por | o ,
    let options = [];
    if (raw.includes("|")) {
      options = raw.split("|").map((s) => s.trim()).filter(Boolean);
    } else if (raw.includes(",")) {
      options = raw.split(",").map((s) => s.trim()).filter(Boolean);
    } else if (raw) {
      options = raw.split(/\s+/).filter(Boolean);
    }

    if (options.length < 2) {
      await reply({
        text:
          `🎰 *Ruleta*\n\n` +
          `Uso:\n` +
          `• *${usedPrefix}${command} pizza | sushi | tacos*\n` +
          `• *${usedPrefix}${command} @user1 @user2 @user3*\n` +
          `• *${usedPrefix}${command} sí no quizás*`,
      });
      return;
    }

    await react("🎰");
    const winner = options[Math.floor(Math.random() * options.length)];
    await reply({
      text:
        `🎰 *Ruleta del Imperio*\n` +
        `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
        `📋 Opciones (${options.length}):\n` +
        options.map((o, i) => `  ${i + 1}. ${o}`).join("\n") +
        `\n\n👑 *Resultado:* ${winner}`,
    });
  },
};
