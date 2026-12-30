/**
 * plugins/owners.js
 * !addowner / !delowner / !owners — gestión de owners extra del bot.
 * Solo el owner principal (Jinn) puede añadir o quitar (v2.6.225: comprobado con ctx.isPrimaryOwner).
 * Los owners extra sí cuentan como isOwner para el resto de comandos.
 */
const owners = require("../lib/owners");

module.exports = {
  name: ["addowner", "delowner", "removeowner", "owners", "listowners", "ownerlist"],
  ownerOnly: true,
  async run(ctx) {
    const { command, args, reply, msg, sender, usedPrefix } = ctx;
    const cmd = String(command || "").toLowerCase();

    // ── Listar ────────────────────────────────────────────────────────────
    if (cmd === "owners" || cmd === "listowners" || cmd === "ownerlist") {
      await reply({ text: "❄ " + owners.formatList(usedPrefix || "!") });
      return;
    }

    // v2.6.225 · Añadir o quitar owners: SOLO Jinn (owner principal).
    // Un owner extra puede ver la lista, pero no crear más owners (antes
    // podía, y un owner tiene casi todo el control del bot).
    if (cmd === "addowner" || cmd === "delowner" || cmd === "removeowner") {
      if (ctx.isPrimaryOwner !== true) {
        await reply({ text: "🚫 Solo el owner principal (Jinn) puede añadir o quitar owners." });
        return;
      }
    }

    // ── Añadir ────────────────────────────────────────────────────────────
    if (cmd === "addowner") {
      // args: [numero] [nombre...]  o solo nombre si hay mención
      let number = "";
      let name = "";

      // Mención o mensaje citado
      try {
        const mentioned =
          msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid ||
          msg?.message?.extendedTextMessage?.contextInfo?.participant ||
          null;
        if (Array.isArray(mentioned) && mentioned[0]) number = mentioned[0];
        else if (typeof mentioned === "string") number = mentioned;
        const quoted =
          msg?.message?.extendedTextMessage?.contextInfo?.participant ||
          msg?.message?.extendedTextMessage?.contextInfo?.participantPn;
        if (!number && quoted) number = quoted;
      } catch (_) {}

      const joined = (args || []).join(" ").trim();
      const digits = joined.replace(/[^\d+]/g, "");
      const onlyDigits = digits.replace(/\D/g, "");

      if (onlyDigits.length >= 7) {
        number = onlyDigits;
        // nombre = resto sin el número
        name = joined
          .replace(new RegExp(onlyDigits.replace(/(\d)/g, "\\$1")), "")
          .replace(/[+\s\-()]+/g, " ")
          .trim();
      } else if (joined) {
        // Solo nombre (y número debe venir de mención)
        name = joined;
      }

      // Intentar "nombre numero" o "numero nombre"
      if (!owners.bare(number) || owners.bare(number).length < 7) {
        const parts = joined.split(/\s+/).filter(Boolean);
        for (const p of parts) {
          const d = p.replace(/\D/g, "");
          if (d.length >= 7) {
            number = d;
            name = parts.filter((x) => x.replace(/\D/g, "") !== d).join(" ");
            break;
          }
        }
      }

      const num = owners.bare(number);
      if (!num || num.length < 7) {
        await reply({
          text:
            `❄ Uso: *${usedPrefix}addowner <número> [nombre]*\n` +
            `O menciona/cita a la persona: *${usedPrefix}addowner REX*\n` +
            `Ejemplo: *${usedPrefix}addowner 53541234567 REX*`,
        });
        return;
      }

      const r = owners.addOwner({ number: num, name, addedBy: sender });
      await reply({ text: (r.ok ? "✅ " : "⚠️ ") + r.message });
      return;
    }

    // ── Quitar ────────────────────────────────────────────────────────────
    if (cmd === "delowner" || cmd === "removeowner") {
      let target = (args || []).join(" ").trim();
      if (!target) {
        try {
          const mentioned = msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid;
          if (Array.isArray(mentioned) && mentioned[0]) target = mentioned[0];
          const quoted = msg?.message?.extendedTextMessage?.contextInfo?.participant;
          if (!target && quoted) target = quoted;
        } catch (_) {}
      }
      if (!target) {
        await reply({
          text:
            `❄ Uso: *${usedPrefix}delowner <número|nombre>*\n` +
            `Ejemplo: *${usedPrefix}delowner REX* o *${usedPrefix}delowner 53541234567*`,
        });
        return;
      }
      const r = owners.removeOwner(target);
      await reply({ text: (r.ok ? "✅ " : "⚠️ ") + r.message });
      return;
    }
  },
};
