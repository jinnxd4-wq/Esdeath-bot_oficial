/**
 * plugins/groupinfo.js
 * Comandos de información de grupo:
 * !admins / !listadmins
 * !linkgp / !grouplink  (si el bot es admin)
 * !grupoinfo / !infogp
 * !todos / !mentionall (alias suave de tag — solo info si no hay permiso)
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

module.exports = {
  description: "Info de grupo: admins, enlace, datos del grupo",
  name: [
    "admins", "listadmins", "adminlist",
    "linkgp", "grouplink", "grupolink", "linkgrupo",
    "grupoinfo", "infogp", "infogrupo", // v2.6.225: sin «groupinfo» (lo da el núcleo)
  ],
  ownerOnly: false,
  async run(ctx) {
    const { sock, msg, from, reply, react, usedPrefix, command, isOwner } = ctx;
    const cmd = String(command || "").toLowerCase();
    const isGroup = String(from || "").endsWith("@g.us");

    if (!isGroup) {
      await reply({ text: "❄ Este comando solo funciona en grupos." });
      return;
    }

    try {
      await react("❄");
      const meta = await getGroupMetaCached60(sock, from);
      const participants = meta.participants || [];
      const ownerJid = meta.owner || meta.descOwner || null;

      const admins = participants.filter(
        (p) => p.admin === "admin" || p.admin === "superadmin"
      );
      const superAdmins = participants.filter((p) => p.admin === "superadmin");

      // ── Lista de admins ──────────────────────────────────────
      if (["admins", "listadmins", "adminlist"].includes(cmd)) {
        if (!admins.length) {
          await reply({ text: "❄ No se detectaron administradores." });
          return;
        }
        const lines = admins.map((p, i) => {
          const num = String(p.id || "").split("@")[0];
          const tag = p.admin === "superadmin" ? "👑" : "🛡️";
          return `${i + 1}. ${tag} @${num}`;
        });
        await reply({
          text:
            `❄ *Admins de ${meta.subject || "grupo"}*\n` +
            `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
            `${lines.join("\n")}\n\n` +
            `Total: *${admins.length}* admin(s)`,
          mentions: admins.map((p) => p.id).filter(Boolean),
        });
        return;
      }

      // ── Link del grupo ───────────────────────────────────────
      if (["linkgp", "grouplink", "grupolink", "linkgrupo"].includes(cmd)) {
        try {
          const code = await sock.groupInviteCode(from);
          await reply({
            text:
              `❄ *Enlace del grupo*\n` +
              `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
              `*${meta.subject || "Grupo"}*\n` +
              `https://chat.whatsapp.com/${code}`,
          });
        } catch (e) {
          await reply({
            text:
              `❄ No pude obtener el enlace.\n` +
              `Asegúrate de que el bot sea *administrador* del grupo.\n` +
              `🔧 ${String(e?.message || e).slice(0, 120)}`,
          });
        }
        return;
      }

      // ── Info general ─────────────────────────────────────────
      const created = meta.creation
        ? new Date(meta.creation * 1000).toLocaleString("es-ES")
        : "desconocida";
      const desc = (meta.desc || "Sin descripción").slice(0, 300);
      const ownerNum = ownerJid ? String(ownerJid).split("@")[0] : "—";

      await reply({
        text:
          `❄ *Info del grupo*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `📌 *Nombre:* ${meta.subject || "—"}\n` +
          `🆔 *ID:* ${from}\n` +
          `👤 *Creador:* ${ownerNum !== "—" ? "@" + ownerNum : "—"}\n` +
          `👥 *Miembros:* ${participants.length}\n` +
          `🛡️ *Admins:* ${admins.length} (${superAdmins.length} super)\n` +
          `📅 *Creado:* ${created}\n` +
          `🔒 *Restringido:* ${meta.restrict ? "Sí" : "No"}\n` +
          `📢 *Anuncios:* ${meta.announce ? "Solo admins" : "Todos"}\n\n` +
          `📝 *Descripción:*\n${desc}`,
        mentions: ownerJid ? [ownerJid] : [],
      });
    } catch (e) {
      await react("❌");
      await reply({
        text: `❄ Error al obtener info del grupo.\n🔧 ${String(e?.message || e).slice(0, 200)}`,
      });
    }
  },
};
