/**
 * plugins/voz.js — TTS mejorado
 * !speak [lang] <texto>
 * Idiomas: es, en, pt, fr, it, de, ja, ko, zh…
 * (Google Translate TTS, sin API key)
 * OJO: `!tts` NO es de este plugin — es la búsqueda de TikTok
 * (main.js). Antes la cabecera lo prometía y no existía como voz.
 * v2.6.51: usa lib/tts.js (MP3 → Opus/OGG; nunca MP3 con ptt:true).
 * v2.6.71: el idioma se resuelve con parseVozArgs (lista blanca de
 * Google TTS); palabras de dos letras como "ok" ya no dan HTTP 400.
 */
module.exports = {
  // "voz"/"habla"/"saytts" ya existen en main.js — este plugin cubre aliases extra
  // v2.6.205 · sin "say"/"decir": esos son el repetir mensaje/media del switch (main.js).
  name: ["speak"],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command, msg } = ctx;

    const quoted =
      require("../lib/msgContext").getContextInfo(msg)?.quotedMessage;
    const quotedText =
      quoted?.conversation ||
      quoted?.extendedTextMessage?.text ||
      quoted?.imageMessage?.caption ||
      "";

    // v2.6.71: parseVozArgs solo acepta códigos válidos de Google TTS;
    // "ok", "ya", "me"… son texto en español, no idioma (antes: HTTP 400).
    const { textToVoiceNote, parseVozArgs } = require("../lib/tts");
    const { lang, text: parsedText } = parseVozArgs(args);
    const text = String(parsedText || quotedText || "").trim();

    if (!text) {
      await reply({
        text:
          `🗣️ *Texto a voz*\n\n` +
          `Uso:\n` +
          `• *${usedPrefix}${command} Hola mundo*\n` +
          `• *${usedPrefix}${command} en Hello world*\n` +
          `• *${usedPrefix}${command} ja こんにちは*\n\n` +
          `Idiomas: es, en, pt, fr, it, de, ja, ko, zh, ru…`,
      });
      return;
    }

    // Google TTS limita ~200 chars
    const chunk = text.slice(0, 180);
    await react("🗣️");
    try {
      // v2.6.51 · lib/tts.js: el MP3 se convierte a Opus/OGG antes de
      // mandarlo como nota de voz (WhatsApp no acepta MP3 con ptt:true).
      const note = await textToVoiceNote(chunk, lang);
      // Preferimos el sock del ctx si existe
      const sock = ctx.sock;
      const from = ctx.from;
      if (note.kind === "ogg") {
        const payload = { audio: note.ogg, mimetype: "audio/ogg; codecs=opus", ptt: true };
        if (sock && from) await sock.sendMessage(from, payload, { quoted: msg });
        else await reply(payload);
      } else {
        // ffmpeg falló: el MP3 va como audio normal (ptt:false), que sí reproduce.
        const payload = { audio: note.mp3, mimetype: "audio/mpeg", ptt: false };
        if (sock && from) await sock.sendMessage(from, payload, { quoted: msg });
        else await reply(payload);
      }
    } catch (e) {
      await reply({
        text: `❄ No pude generar la voz.\n_${String(e.message).slice(0, 150)}_`,
      });
    }
  },
};
