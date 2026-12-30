/**
 * plugins/groupplus.js — extras de grupo
 */

// v2.6.60 · Metadata por la caché compartida (5 min, dedup entre sockets)
// en vez de pedirla fresca a WhatsApp en cada comando. Si el motor no se
// puede cargar, se cae a la llamada directa como antes.
async function getGroupMetaCached60(sock, from) {
  try {
    return await require("../subbots-engine").getGroupMetaShared(sock, from);
  } catch (_) {
    return await sock.groupMetadata(from);
  }
}

function bare(j) {
  return String(j || "").split("@")[0];
}

module.exports = {
  description: "Info de grupo: miembros, admins, link, miembro aleatorio, reglas",
  name: [
    "miembros", "members", "membercount", "totalmiembros",
    "ownergrupo", "groupowner", "creadorgrupo",
    "descgrupo", "groupdesc", "descripciongrupo",
    "nombregrupo", "groupname", "subject",
    "adminscount", "cuantosadmins",
    "soyadmin", "amadmin",
    "botadmin", "esbotadmin",
    "grupoid", "chatid", "idgrupo",
    "mencionados", "mentions", "quienmenciona",
    "aleatorio", "randommember", "miembrorandom", "someone",
    "todosids", "listids",
    "silenciados", "mutedinfo",
    "activosapprox", "onlineapprox",
    "reglas", "rules", "normas",
    "bienvenidastatus", "welcomestatus",
    "antilinkstatus", "statusantilink",
    // v2.6.225: sin «invocar»/«invoke» (son el ritual de economía)
    "fantasma", "ghostping",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { sock, msg, from, sender, reply, react, command, isOwner, usedPrefix } = ctx;
    const cmd = String(command || "").toLowerCase();
    const isGroup = String(from || "").endsWith("@g.us");

    if (!isGroup && !["chatid", "grupoid", "idgrupo"].includes(cmd)) {
      await reply({ text: "❄ Solo en grupos." });
      return;
    }

    try {
      await react("❄");

      if (["chatid", "grupoid", "idgrupo"].includes(cmd)) {
        await reply({ text: `🆔 *ID*\n\`${from}\`\nTu JID: \`${sender}\`` });
        return;
      }

      const meta = await getGroupMetaCached60(sock, from);
      const parts = meta.participants || [];
      const admins = parts.filter((p) => p.admin === "admin" || p.admin === "superadmin");
      const me = parts.find((p) => {
        const id = String(p.id || "");
        const botId = String(sock?.user?.id || "").split(":")[0];
        return id.includes(botId) || id === sock?.user?.id;
      });
      const senderPart = parts.find((p) => p.id === sender || String(p.id).includes(bare(sender)));

      if (["miembros", "members", "membercount", "totalmiembros"].includes(cmd)) {
        await reply({ text: `👥 Miembros: *${parts.length}*\n🛡️ Admins: *${admins.length}*` });
        return;
      }
      if (["ownergrupo", "groupowner", "creadorgrupo"].includes(cmd)) {
        const ow = meta.owner || meta.descOwner;
        if (!ow) {
          await reply({ text: "❄ No se pudo detectar el creador." });
          return;
        }
        await reply({ text: `👑 Creador: @${bare(ow)}`, mentions: [ow] });
        return;
      }
      if (["descgrupo", "groupdesc", "descripciongrupo"].includes(cmd)) {
        await reply({ text: `📝 *Descripción*\n${meta.desc || "Sin descripción"}` });
        return;
      }
      if (["nombregrupo", "groupname", "subject"].includes(cmd)) {
        await reply({ text: `📌 *${meta.subject || "—"}*` });
        return;
      }
      if (["adminscount", "cuantosadmins"].includes(cmd)) {
        await reply({ text: `🛡️ Admins: *${admins.length}*` });
        return;
      }
      if (["soyadmin", "amadmin"].includes(cmd)) {
        const yes = senderPart && (senderPart.admin === "admin" || senderPart.admin === "superadmin");
        await reply({ text: yes ? "✅ Eres admin." : "❌ No eres admin." });
        return;
      }
      if (["botadmin", "esbotadmin"].includes(cmd)) {
        const yes = me && (me.admin === "admin" || me.admin === "superadmin");
        await reply({ text: yes ? "✅ El bot es admin." : "❌ El bot no es admin." });
        return;
      }
      if (["mencionados", "mentions", "quienmenciona"].includes(cmd)) {
        const ctx =
          msg?.message?.extendedTextMessage?.contextInfo ||
          msg?.message?.imageMessage?.contextInfo ||
          {};
        const m = ctx?.mentionedJid || [];
        if (!m.length) {
          await reply({ text: "❄ No hay menciones en ese mensaje." });
          return;
        }
        await reply({
          text: `📣 Mencionados (${m.length}):\n` + m.map((j, i) => `${i + 1}. @${bare(j)}`).join("\n"),
          mentions: m,
        });
        return;
      }
      if (["aleatorio", "randommember", "miembrorandom", "someone"].includes(cmd)) {
        const pick = parts[Math.floor(Math.random() * parts.length)];
        await reply({
          text: `🎯 Miembro aleatorio: @${bare(pick.id)}`,
          mentions: [pick.id],
        });
        return;
      }
      if (["todosids", "listids"].includes(cmd)) {
        if (!isOwner) {
          await reply({ text: "❄ Solo owners (lista larga)." });
          return;
        }
        const lines = parts.slice(0, 50).map((p, i) => `${i + 1}. ${bare(p.id)}`);
        await reply({ text: `IDs (máx 50):\n${lines.join("\n")}` });
        return;
      }
      if (["reglas", "rules", "normas"].includes(cmd)) {
        await reply({
          text:
            `📜 *Normas sugeridas del Imperio*\n` +
            `1. Respeto entre soldados\n` +
            `2. No spam de comandos\n` +
            `3. No links sospechosos\n` +
            `4. Escucha a los admins\n` +
            `5. Que gane el más fuerte`,
        });
        return;
      }
      if (["invocar", "invoke", "fantasma", "ghostping"].includes(cmd)) {
        // soft: mention random 3 members without being full tagall
        const shuffled = [...parts].sort(() => Math.random() - 0.5).slice(0, 5);
        await reply({
          text:
            `❄ *Invocación selectiva*\n` +
            shuffled.map((p) => `@${bare(p.id)}`).join(" "),
          mentions: shuffled.map((p) => p.id),
        });
        return;
      }
      if (["silenciados", "mutedinfo", "activosapprox", "onlineapprox", "bienvenidastatus", "welcomestatus", "antilinkstatus", "statusantilink"].includes(cmd)) {
        await reply({
          text:
            `❄ Info avanzada de moderación:\n` +
            `Usa los comandos nativos del bot:\n` +
            `• *${usedPrefix}welcome*\n` +
            `• *${usedPrefix}antilink*\n` +
            `• *${usedPrefix}grupoinfo*`,
        });
        return;
      }

      await reply({ text: "❄ Subcomando de grupo no reconocido." });
    } catch (e) {
      await reply({ text: `❄ Error: ${String(e?.message || e).slice(0, 200)}` });
    }
  },
};
