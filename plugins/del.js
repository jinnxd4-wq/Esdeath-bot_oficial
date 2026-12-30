/**
 * plugins/del.js — borrar mensajes
 * !del · !delete · !borrar · !eliminar — responde al mensaje a borrar.
 * En grupos, borrar mensajes de otros exige admin (usuario y bot).
 * En privado solo se pueden borrar mensajes del propio bot.
 */
module.exports = {
  name: ["del", "delete", "borrar", "eliminar"],
  description: "Borra un mensaje (responde al mensaje y escribe !del)",
  ownerOnly: false,
  async run(ctx) {
    const {
      sock, msg, from, reply, usedPrefix, command,
      isGroup, isAdmin, isBotAdmin, react,
    } = ctx;

    let ci = {};
    try {
      for (const v of Object.values(msg?.message || {})) {
        if (v && typeof v === "object" && v.contextInfo) {
          ci = v.contextInfo;
          break;
        }
      }
    } catch (_) {}

    if (!ci.stanzaId) {
      await reply({
        text: `❄ Responde al mensaje que quieres borrar y escribe *${usedPrefix}${command}*.`,
      });
      return;
    }

    const bare = (jid) => String(jid || "").split(":")[0].split("@")[0];
    const targetIsBot = bare(ci.participant) === bare(sock?.user?.id);

    if (isGroup && !targetIsBot) {
      let admin = false;
      try { admin = await isAdmin(); } catch (_) {}
      if (!admin) {
        await reply({ text: "❌ Solo los admins del grupo pueden borrar mensajes de otros." });
        return;
      }
      let botAdmin = false;
      try { botAdmin = typeof isBotAdmin === "function" ? isBotAdmin() : !!isBotAdmin; } catch (_) {}
      if (!botAdmin) {
        await reply({ text: "❌ No soy admin del grupo, no puedo borrar mensajes de otros." });
        return;
      }
    }
    if (!isGroup && !targetIsBot) {
      await reply({ text: "❌ En privado solo puedo borrar mis propios mensajes." });
      return;
    }

    try {
      await sock.sendMessage(from, {
        delete: {
          remoteJid: from,
          fromMe: targetIsBot,
          id: ci.stanzaId,
          participant: ci.participant,
        },
      });
      try { if (typeof react === "function") await react("🗑️"); } catch (_) {}
    } catch (e) {
      await reply({
        text: `❌ No pude borrarlo: ${String(e?.message || e).slice(0, 120)}`,
      });
    }
  },
};
