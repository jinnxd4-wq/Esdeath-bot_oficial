/**
 * plugins/comunidad.js — conteo real de miembros de la comunidad
 * !comunidad / !usuarioscomunidad / !communitycount / !miembroscomunidad
 */
module.exports = {
  name: ["comunidad", "usuarioscomunidad", "communitycount", "miembroscomunidad"],
  description: "Cuenta participantes únicos de la comunidad/grupos (sin inventar)",
  ownerOnly: false,
  async run(ctx) {
    const {
      communityCount,
      formatCommunityCount,
      hasFreshCache,
    } = require("../lib/communityCount");

    const countP = communityCount(ctx);
    // Aviso solo si tarda (sin caché fresca)
    if (!hasFreshCache()) {
      let done = false;
      countP.then(() => { done = true; }, () => { done = true; });
      await new Promise((res) => setTimeout(res, 1500));
      if (!done) {
        await ctx.reply({
          text: "❄ Contando la comunidad… puede tardar un poco.",
        }).catch(() => {});
      }
    }
    const r = await countP;
    await ctx.reply({ text: formatCommunityCount(r) });
  },
};
