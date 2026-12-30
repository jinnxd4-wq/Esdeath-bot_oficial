/**
 * plugins/qrgen.js
 * !qr / !qrcode / !codigoqr <texto o url>
 * Genera un código QR a partir de texto, enlace o mensaje citado.
 */
const QRCode = require("qrcode");

module.exports = {
  name: ["qr", "qrcode", "codigoqr", "genqr"],
  description: "Genera un código QR a partir de texto, enlace o mensaje citado",
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command, msg } = ctx;

    let text = args.join(" ").trim();

    // Si no hay texto, intenta el mensaje citado
    if (!text) {
      try {
        const ctxInfo =
          msg?.message?.extendedTextMessage?.contextInfo ||
          msg?.message?.imageMessage?.contextInfo ||
          {};
        const quoted =
          ctxInfo?.quotedMessage?.conversation ||
          ctxInfo?.quotedMessage?.extendedTextMessage?.text ||
          ctxInfo?.quotedMessage?.imageMessage?.caption ||
          "";
        text = String(quoted || "").trim();
      } catch (_) {}
    }

    if (!text) {
      await reply({
        text:
          `❄ *Generador QR*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `Uso:\n` +
          `• *${usedPrefix}${command} https://ejemplo.com*\n` +
          `• *${usedPrefix}${command} Hola Imperio*\n` +
          `• Responde a un mensaje con *${usedPrefix}${command}*`,
      });
      return;
    }

    if (text.length > 1200) {
      await reply({ text: "❄ El texto es demasiado largo (máx. 1200 caracteres)." });
      return;
    }

    try {
      await react("❄");
      const buffer = await QRCode.toBuffer(text, {
        type: "png",
        width: 512,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#0a1628",
          light: "#e8f4ff",
        },
      });

      await reply({
        image: buffer,
        caption:
          `❄ *Código QR del Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `📝 ${text.length > 80 ? text.slice(0, 77) + "…" : text}`,
      });
      await react("✅");
    } catch (e) {
      await react("❌");
      await reply({
        text: `❄ No pude generar el QR.\n🔧 ${String(e?.message || e).slice(0, 200)}`,
      });
    }
  },
};
