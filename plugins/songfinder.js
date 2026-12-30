/**
 * plugins/songfinder.js
 * !song / !quecancion / !shazam / !songfinder
 * Busca o reconoce canción vía ES-DEATH.API.
 */
const esdeath = require("../lib/esdeath");

module.exports = {
  // v2.6.205 · único !shazam (el case del switch solo decía "desactivado").
  name: ["song", "quecancion", "shazam", "whatmusic", "songfinder"],
  description: "Busca o reconoce canciones",
  ownerOnly: false,
  async run(ctx) {
    const { sock, from, msg, args, rawText, reply, react, usedPrefix, command } = ctx;
    const q = String(rawText ?? args.join(" ") ?? "").trim();
    if (!q) {
      await reply({
        text:
          `🎵 *Buscar / reconocer canción*\n\n` +
          `• *${usedPrefix}${command} never gonna give you up* — búsqueda\n` +
          `• *${usedPrefix}${command} https://...mp3* — reconocer audio`,
      });
      return;
    }
    if (q.length > 200) {
      await reply({ text: "❄ Consulta demasiado larga." });
      return;
    }

    try {
      if (typeof react === "function") await react("🔎");
    } catch (_) {}

    try {
      const isUrl = /^https?:\/\//i.test(q);
      const data = await esdeath.songfinder(isUrl ? { url: q } : { q });
      const lines = ["🎵 *Resultado*"];
      if (data?.track) {
        const t = data.track;
        lines.push(`*${t.title || "?"}* — ${t.artist || "?"}`);
        if (t.album) lines.push(`Álbum: ${t.album}`);
      }
      if (Array.isArray(data?.results) && data.results.length) {
        data.results.slice(0, 5).forEach((r, i) => {
          lines.push(`${i + 1}. *${r.title || "?"}* — ${r.artist || "?"}`);
        });
      }
      if (lines.length === 1) {
        lines.push("_Sin resultados claros._");
      }
      await reply({ text: lines.join("\n") });
    } catch (e) {
      await reply({
        text: `❌ Songfinder: ${String(e?.message || e).slice(0, 150)}`,
      });
    }
  },
};
