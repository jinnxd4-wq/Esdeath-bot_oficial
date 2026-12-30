/**
 * plugins/custom_puto.js — medidor random (humor)
 * !puto [@usuario | respuesta]
 */
module.exports = {
  name: ["puto"],
  description: "Medidor de porcentaje random (humor)",
  ownerOnly: false,
  primaryOwnerOnly: false,
  async run(ctx) {
    const pct = Math.floor(Math.random() * 101);
    const filled = Math.round(pct / 10);
    const bar = "█".repeat(filled) + "░".repeat(10 - filled);
    let target = ctx.sender;
    try {
      if (typeof ctx.getTarget === "function") target = ctx.getTarget() || target;
    } catch (_) {}
    const bare = String(target || "").split("@")[0];
    const label =
      pct >= 90 ? "nivel emperatriz ❄️" :
      pct >= 70 ? "bastante" :
      pct >= 40 ? "moderado" :
      pct >= 15 ? "leve" : "casi nada";
    await ctx.reply({
      text:
        `🧠 *Medidor del Imperio*\n` +
        `@${bare} → *${pct}%* (${label})\n` +
        `\`${bar}\` ${pct}%`,
      mentions: target ? [target] : [],
    });
  },
};
