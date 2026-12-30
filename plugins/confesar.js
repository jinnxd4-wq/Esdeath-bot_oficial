/**
 * plugins/confesar.js
 * !confesar / !confesion <texto>
 * Publica una confesión anónima en el grupo (sin revelar quién).
 * Cooldown por usuario para evitar spam.
 */
const cooldowns = new Map(); // sender -> timestamp
const COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_ENTRIES = 2000;

function pruneCooldowns(now) {
  if (cooldowns.size <= MAX_COOLDOWN_ENTRIES) return;
  for (const [k, ts] of cooldowns) {
    if (now - ts > COOLDOWN_MS * 2) cooldowns.delete(k);
  }
  // Si sigue grande, borrar los más viejos
  if (cooldowns.size > MAX_COOLDOWN_ENTRIES) {
    const sorted = [...cooldowns.entries()].sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < sorted.length - MAX_COOLDOWN_ENTRIES; i++) {
      cooldowns.delete(sorted[i][0]);
    }
  }
}

module.exports = {
  name: ["confesar", "confesion", "confesión", "anonimo", "anónimo"],
  description: "Publica una confesión anónima en el grupo sin revelar quién eres",
  ownerOnly: false,
  async run(ctx) {
    const { args, rawText, reply, react, usedPrefix, command, sender, from, isOwner } = ctx;
    const isGroup = String(from || "").endsWith("@g.us");

    if (!isGroup) {
      await reply({ text: "❄ Las confesiones solo funcionan en grupos." });
      return;
    }

    const text = (rawText ?? args.join(" ")).trim();
    if (!text || text.length < 3) {
      await reply({
        text:
          `❄ *Confesión anónima*\n` +
          `Uso: *${usedPrefix}${command} me gusta alguien del grupo*\n\n` +
          `Tu identidad no se revela.`,
      });
      return;
    }

    if (text.length > 500) {
      await reply({ text: "❄ Máximo 500 caracteres." });
      return;
    }

    const now = Date.now();
    pruneCooldowns(now);
    const last = cooldowns.get(sender) || 0;
    if (!isOwner && now - last < COOLDOWN_MS) {
      const left = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
      await reply({ text: `❄ Espera *${left}s* para otra confesión.` });
      return;
    }
    cooldowns.set(sender, now);

    try {
      if (typeof react === "function") await react("❄");
    } catch (_) {}

    await reply({
      text:
        `╭━━━ ⌈ ❄️ CONFESIÓN ⌋ ━━━╮\n` +
        `│ Anónima · Imperio de Esdeath\n` +
        `╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
        `_${text}_\n\n` +
        `— un soldado desconocido`,
    });
  },
};
