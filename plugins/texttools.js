/**
 * plugins/texttools.js
 * Efectos de texto y utilidades rápidas:
 * !reverso / !alreves <texto>   (v2.6.225: !reverse es el efecto de audio del núcleo)
 * !mock / !sarcasmo <texto>   (AlTeRnAdO)
 * !clap / !aplausos <texto>   (texto 👏 con 👏 aplausos)
 * !vapor / !aesthetic <texto>
 * !mayus / !minus <texto>
 * !contar / !chars [texto|cita]   (v2.6.225: !count es el contador de mensajes)  → caracteres, palabras, líneas
 * !pick / !elige a | b | c   (v2.6.225: !elegir es elegir Pokémon)
 */
function getQuotedText(msg) {
  try {
    const ctx =
      msg?.message?.extendedTextMessage?.contextInfo ||
      msg?.message?.imageMessage?.contextInfo ||
      {};
    const q = ctx?.quotedMessage;
    if (!q) return "";
    return (
      q.conversation ||
      q.extendedTextMessage?.text ||
      q.imageMessage?.caption ||
      q.videoMessage?.caption ||
      q.documentMessage?.caption ||
      ""
    );
  } catch {
    return "";
  }
}

function toVaporwave(str) {
  const map = {
    a: "ａ", b: "ｂ", c: "ｃ", d: "ｄ", e: "ｅ", f: "ｆ", g: "ｇ", h: "ｈ",
    i: "ｉ", j: "ｊ", k: "ｋ", l: "ｌ", m: "ｍ", n: "ｎ", o: "ｏ", p: "ｐ",
    q: "ｑ", r: "ｒ", s: "ｓ", t: "ｔ", u: "ｕ", v: "ｖ", w: "ｗ", x: "ｘ",
    y: "ｙ", z: "ｚ",
    A: "Ａ", B: "Ｂ", C: "Ｃ", D: "Ｄ", E: "Ｅ", F: "Ｆ", G: "Ｇ", H: "Ｈ",
    I: "Ｉ", J: "Ｊ", K: "Ｋ", L: "Ｌ", M: "Ｍ", N: "Ｎ", O: "Ｏ", P: "Ｐ",
    Q: "Ｑ", R: "Ｒ", S: "Ｓ", T: "Ｔ", U: "Ｕ", V: "Ｖ", W: "Ｗ", X: "Ｘ",
    Y: "Ｙ", Z: "Ｚ",
    "0": "０", "1": "１", "2": "２", "3": "３", "4": "４",
    "5": "５", "6": "６", "7": "７", "8": "８", "9": "９",
    " ": "　",
  };
  return [...str].map((c) => map[c] || c).join("");
}

function toMock(str) {
  let upper = false;
  return [...str]
    .map((c) => {
      if (!/[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/.test(c)) return c;
      upper = !upper;
      return upper ? c.toUpperCase() : c.toLowerCase();
    })
    .join("");
}

module.exports = {
  description: "Efectos de texto: reverso, mock, clap, vapor, contar, elegir",
  name: [
    "reverso", "alreves", // v2.6.225: sin «reverse» (lo usa el efecto de audio)
    "mock", "sarcasmo", "spongebob",
    "clap", "aplausos",
    "vapor", "aesthetic", "vaporwave",
    "mayus", "minus", "uppercase", "lowercase",
    "contar", "chars", // v2.6.225: sin «count» (contador de mensajes)
    "pick", "elige", // v2.6.225: sin «elegir» (Pokémon)
  ],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command, msg } = ctx;
    const cmd = String(command || "").toLowerCase();
    let text = args.join(" ").trim() || getQuotedText(msg).trim();

    // ── Elegir / pick ──────────────────────────────────────────
    if (["elegir", "pick", "elige"].includes(cmd)) {
      const raw = args.join(" ").trim();
      let options = [];
      if (raw.includes("|")) options = raw.split("|").map((s) => s.trim()).filter(Boolean);
      else if (raw.includes(",")) options = raw.split(",").map((s) => s.trim()).filter(Boolean);
      else options = raw.split(/\s+/).filter(Boolean);

      if (options.length < 2) {
        await reply({
          text:
            `❄ *Elegir*\n` +
            `Uso: *${usedPrefix}${command} pizza | sushi | tacos*\n` +
            `También: *${usedPrefix}${command} sí no quizás*`,
        });
        return;
      }
      await react("🎯");
      const winner = options[Math.floor(Math.random() * options.length)];
      await reply({
        text:
          `🎯 *Decisión del Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `Opciones: ${options.map((o) => `• ${o}`).join("\n")}\n\n` +
          `👑 *Elegido:* ${winner}`,
      });
      return;
    }

    // ── Contar ─────────────────────────────────────────────────
    if (["contar", "count", "chars"].includes(cmd)) {
      if (!text) {
        await reply({ text: `❄ Uso: *${usedPrefix}${command} <texto>* o responde a un mensaje.` });
        return;
      }
      const chars = text.length;
      const charsNoSpace = text.replace(/\s/g, "").length;
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      const lines = text.split(/\r?\n/).length;
      await reply({
        text:
          `📊 *Conteo*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `• Caracteres: *${chars}*\n` +
          `• Sin espacios: *${charsNoSpace}*\n` +
          `• Palabras: *${words}*\n` +
          `• Líneas: *${lines}*`,
      });
      return;
    }

    if (!text) {
      await reply({
        text:
          `❄ *Text Tools*\n` +
          `Uso: *${usedPrefix}${command} <texto>* (o responde a un mensaje)\n\n` +
          `Comandos:\n` +
          `• reverso / alreves\n` +
          `• mock / sarcasmo\n` +
          `• clap / aplausos\n` +
          `• vapor / aesthetic\n` +
          `• mayus / minus\n` +
          `• contar / chars\n` +
          `• pick / elige a | b | c`,
      });
      return;
    }

    if (text.length > 2000) {
      await reply({ text: "❄ Texto demasiado largo (máx. 2000)." });
      return;
    }

    let out = text;
    let label = "Resultado";

    if (["reverso", "reverse", "alreves"].includes(cmd)) {
      out = [...text].reverse().join("");
      label = "Reverso";
    } else if (["mock", "sarcasmo", "spongebob"].includes(cmd)) {
      out = toMock(text);
      label = "Sarcasmo";
    } else if (["clap", "aplausos"].includes(cmd)) {
      out = text.trim().split(/\s+/).join(" 👏 ");
      label = "Aplausos";
    } else if (["vapor", "aesthetic", "vaporwave"].includes(cmd)) {
      out = toVaporwave(text);
      label = "Aesthetic";
    } else if (["mayus", "uppercase"].includes(cmd)) {
      out = text.toUpperCase();
      label = "Mayúsculas";
    } else if (["minus", "lowercase"].includes(cmd)) {
      out = text.toLowerCase();
      label = "Minúsculas";
    }

    await react("❄");
    await reply({
      text: `❄ *${label}*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n${out}`,
    });
  },
};
