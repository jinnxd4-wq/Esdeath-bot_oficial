/**
 * plugins/utilPlus.js
 * Utilidades extra:
 * !password / !clave [longitud]
 * !base64 encode|decode <texto>
 * !hash <texto>   (sha256)
 * !uuid
 * !morse <texto>
 * !binario <texto> | !binario d <bin>
 * !lorem [n]
 * !color <hex|#rrggbb>
 */
const crypto = require("crypto");

const MORSE = {
  a: ".-", b: "-...", c: "-.-.", d: "-..", e: ".", f: "..-.", g: "--.",
  h: "....", i: "..", j: ".---", k: "-.-", l: ".-..", m: "--", n: "-.",
  o: "---", p: ".--.", q: "--.-", r: ".-.", s: "...", t: "-", u: "..-",
  v: "...-", w: ".--", x: "-..-", y: "-.--", z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
  "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  " ": "/",
};
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

module.exports = {
  name: [
    "password",
    "clave",
    "pass",
    "base64",
    "b64",
    "hash",
    "sha256",
    "uuid",
    "morse",
    "binario",
    "binary",
    "lorem",
    "color",
    "hexcolor",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command } = ctx;
    const cmd = String(command).toLowerCase();

    // ── Password ─────────────────────────────────────────
    if (["password", "clave", "pass"].includes(cmd)) {
      let len = parseInt(args[0], 10);
      if (!Number.isFinite(len) || len < 4) len = 16;
      if (len > 64) len = 64;
      const chars =
        "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%&*_-";
      let out = "";
      const bytes = crypto.randomBytes(len);
      for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
      await reply({
        text: `🔐 *Contraseña generada* (${len})\n\`${out}\`\n\n_No la compartas en grupos públicos._`,
      });
      return;
    }

    // ── Base64 ───────────────────────────────────────────
    if (["base64", "b64"].includes(cmd)) {
      const mode = (args[0] || "").toLowerCase();
      const text = args.slice(1).join(" ").trim();
      if (!text || !["encode", "decode", "enc", "dec", "e", "d"].includes(mode)) {
        await reply({
          text:
            `❄ Uso:\n` +
            `• *${usedPrefix}base64 encode hola*\n` +
            `• *${usedPrefix}base64 decode aG9sYQ==*`,
        });
        return;
      }
      try {
        if (["encode", "enc", "e"].includes(mode)) {
          const r = Buffer.from(text, "utf8").toString("base64");
          await reply({ text: `📦 *Base64 encode*\n\`${r}\`` });
        } else {
          const r = Buffer.from(text, "base64").toString("utf8");
          await reply({ text: `📦 *Base64 decode*\n${r}` });
        }
      } catch {
        await reply({ text: "❄ No pude procesar ese base64." });
      }
      return;
    }

    // ── Hash ─────────────────────────────────────────────
    if (["hash", "sha256"].includes(cmd)) {
      const text = args.join(" ").trim();
      if (!text) {
        await reply({ text: `❄ Uso: *${usedPrefix}hash texto*` });
        return;
      }
      const h = crypto.createHash("sha256").update(text, "utf8").digest("hex");
      await reply({ text: `🔏 *SHA-256*\n\`${h}\`` });
      return;
    }

    // ── UUID ─────────────────────────────────────────────
    if (cmd === "uuid") {
      await reply({ text: `🆔 \`${crypto.randomUUID()}\`` });
      return;
    }

    // ── Morse ────────────────────────────────────────────
    if (cmd === "morse") {
      const text = args.join(" ").trim().toLowerCase();
      if (!text) {
        await reply({ text: `❄ Uso: *${usedPrefix}morse hola mundo*` });
        return;
      }
      // Si parece morse, decodificar
      if (/^[.\-\/\s]+$/.test(text)) {
        const decoded = text
          .split(/\s+/)
          .map((c) => MORSE_REV[c] || "?")
          .join("");
        await reply({ text: `📡 *Morse → texto*\n${decoded}` });
      } else {
        const encoded = [...text]
          .map((c) => MORSE[c] || (c === "ñ" ? "-.---" : null))
          .filter(Boolean)
          .join(" ");
        await reply({ text: `📡 *Texto → Morse*\n\`${encoded}\`` });
      }
      return;
    }

    // ── Binario ──────────────────────────────────────────
    if (["binario", "binary"].includes(cmd)) {
      const mode = (args[0] || "").toLowerCase();
      if (mode === "d" || mode === "decode" || mode === "dec") {
        const bin = args.slice(1).join(" ").replace(/\s+/g, "");
        if (!/^[01]+$/.test(bin) || bin.length % 8 !== 0) {
          await reply({ text: "❄ Binario inválido (múltiplos de 8 bits)." });
          return;
        }
        let out = "";
        for (let i = 0; i < bin.length; i += 8) {
          out += String.fromCharCode(parseInt(bin.slice(i, i + 8), 2));
        }
        await reply({ text: `💻 *Binario → texto*\n${out}` });
      } else {
        const text = args.join(" ");
        if (!text) {
          await reply({
            text:
              `❄ Uso:\n` +
              `• *${usedPrefix}binario hola*\n` +
              `• *${usedPrefix}binario d 01101000…*`,
          });
          return;
        }
        const bin = [...text]
          .map((c) => c.charCodeAt(0).toString(2).padStart(8, "0"))
          .join(" ");
        await reply({ text: `💻 *Texto → binario*\n\`${bin}\`` });
      }
      return;
    }

    // ── Lorem ────────────────────────────────────────────
    if (cmd === "lorem") {
      const n = Math.min(10, Math.max(1, parseInt(args[0], 10) || 2));
      const para =
        "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.";
      await reply({ text: Array(n).fill(para).join("\n\n") });
      return;
    }

    // ── Color ────────────────────────────────────────────
    if (["color", "hexcolor"].includes(cmd)) {
      let hex = (args[0] || "").replace(/^#/, "");
      if (!hex) {
        hex = crypto.randomBytes(3).toString("hex");
      }
      if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        await reply({ text: `❄ Uso: *${usedPrefix}color ff5733* o *${usedPrefix}color* (random)` });
        return;
      }
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      // PNG 1x1 simple vía SVG no; enviamos texto con preview
      await reply({
        text:
          `🎨 *Color*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `HEX: #${hex.toUpperCase()}\n` +
          `RGB: rgb(${r}, ${g}, ${b})\n` +
          `https://www.colorhexa.com/${hex}`,
      });
      return;
    }
  },
};
