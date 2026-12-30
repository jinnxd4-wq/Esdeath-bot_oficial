/**
 * plugins/currency.js
 * !cambio / !currency / !divisa <cantidad> <de> <a>
 * Ej: !cambio 100 USD EUR
 */
const axios = require("axios");

module.exports = {
  name: ["cambio", "currency", "divisa", "exchange", "convertir"],
  description: "Convierte monedas (!cambio 100 USD EUR)",
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command } = ctx;

    if (args.length < 2) {
      await reply({
        text:
          `❄ *Conversor de divisas*\n\n` +
          `Uso: *${usedPrefix}${command} <cantidad> <DE> <A>*\n` +
          `Ejemplos:\n` +
          `• ${usedPrefix}${command} 100 USD EUR\n` +
          `• ${usedPrefix}${command} 50 EUR CUP\n` +
          `• ${usedPrefix}${command} USD MXN  _(1 unidad)_`,
      });
      return;
    }

    let amount = 1;
    let fromCur;
    let toCur;

    if (/^[\d.,]+$/.test(args[0])) {
      amount = parseFloat(args[0].replace(",", "."));
      fromCur = (args[1] || "").toUpperCase();
      toCur = (args[2] || "USD").toUpperCase();
    } else {
      fromCur = args[0].toUpperCase();
      toCur = (args[1] || "USD").toUpperCase();
    }

    if (!fromCur || fromCur.length !== 3 || !toCur || toCur.length !== 3) {
      await reply({ text: "❄ Usa códigos de 3 letras (USD, EUR, MXN, CUP, ARS…)." });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) {
      await reply({ text: "❄ Cantidad inválida." });
      return;
    }

    try { if (typeof react === "function") await react("💱"); } catch (_) {}
    try {
      // frankfurter.app — gratis, sin API key
      const url = `https://api.frankfurter.app/latest?amount=${amount}&from=${fromCur}&to=${toCur}`;
      const { data } = await axios.get(url, { timeout: 10_000 });
      if (!data?.rates?.[toCur]) {
        // Algunas monedas (CUP, etc.) no están en frankfurter → open.er-api.com
        const url2 = `https://open.er-api.com/v6/latest/${fromCur}`;
        const { data: d2 } = await axios.get(url2, { timeout: 10_000 });
        if (!d2?.rates?.[toCur]) {
          await reply({ text: `❄ No pude convertir *${fromCur}* → *${toCur}*.` });
          return;
        }
        const result = amount * d2.rates[toCur];
        await reply({
          text:
            `💱 *Conversión*\n\n` +
            `*${amount}* ${fromCur} = *${result.toFixed(4)}* ${toCur}\n` +
            `Tasa: 1 ${fromCur} = ${d2.rates[toCur].toFixed(6)} ${toCur}`,
        });
        return;
      }

      const result = data.rates[toCur];
      await reply({
        text:
          `💱 *Conversión*\n\n` +
          `*${amount}* ${fromCur} = *${result}* ${toCur}\n` +
          `Fecha: ${data.date || "hoy"}`,
      });
    } catch (e) {
      await reply({ text: `❄ Error en conversión: ${String(e.message || e).slice(0, 200)}` });
    }
  },
};
