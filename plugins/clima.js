/**
 * plugins/clima.js
 * !clima / !weather / !tiempo / !pronostico <ciudad>
 * Fuente: wttr.in (sin API key).
 */
const axios = require("axios");

module.exports = {
  name: ["clima", "weather", "tiempo", "pronostico"],
  description: "Clima actual de una ciudad",
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command } = ctx;
    const q = args.join(" ").trim() || "La Habana";
    if (q.length > 80) {
      await reply({ text: "❄ Nombre de ciudad demasiado largo." });
      return;
    }
    try {
      if (typeof react === "function") await react("🌤️");
    } catch (_) {}
    try {
      const url = `https://wttr.in/${encodeURIComponent(q)}?format=j1&lang=es`;
      const { data } = await axios.get(url, {
        timeout: 12_000,
        headers: { "User-Agent": "EsdeathBot/2.6", Accept: "application/json" },
        validateStatus: (s) => s >= 200 && s < 300,
      });
      const cur = data?.current_condition?.[0];
      const area = data?.nearest_area?.[0];
      if (!cur) {
        await reply({ text: `❄ No encontré clima para *${q}*. Prueba otro nombre.` });
        return;
      }
      const place =
        [area?.areaName?.[0]?.value, area?.region?.[0]?.value, area?.country?.[0]?.value]
          .filter(Boolean)
          .join(", ") || q;
      const desc = cur.lang_es?.[0]?.value || cur.weatherDesc?.[0]?.value || "—";
      const text =
        `🌤️ *Clima en ${place}*\n\n` +
        `🌡️ *${cur.temp_C}°C* (sensación ${cur.FeelsLikeC}°C)\n` +
        `💧 Humedad: ${cur.humidity}%\n` +
        `💨 Viento: ${cur.windspeedKmph} km/h\n` +
        `☁️ ${desc}\n` +
        `👁️ Visibilidad: ${cur.visibility} km`;
      await reply({ text });
    } catch (_) {
      await reply({
        text: `❄ No pude obtener el clima ahora. Prueba: *${usedPrefix}${command} Madrid*`,
      });
    }
  },
};
