/**
 * plugins/utilsext.js — utilidades extra (texto, tiempo, encoding…)
 */
const crypto = require("crypto");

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
      ""
    );
  } catch {
    return "";
  }
}

function toSmallCaps(str) {
  const map = {
    a:"ᴀ",b:"ʙ",c:"ᴄ",d:"ᴅ",e:"ᴇ",f:"ғ",g:"ɢ",h:"ʜ",i:"ɪ",j:"ᴊ",k:"ᴋ",l:"ʟ",m:"ᴍ",
    n:"ɴ",o:"ᴏ",p:"ᴘ",q:"ǫ",r:"ʀ",s:"s",t:"ᴛ",u:"ᴜ",v:"ᴠ",w:"ᴡ",x:"x",y:"ʏ",z:"ᴢ",
  };
  return [...str.toLowerCase()].map((c) => map[c] || c).join("");
}
function toBubble(str) {
  const map = {
    a:"ⓐ",b:"ⓑ",c:"ⓒ",d:"ⓓ",e:"ⓔ",f:"ⓕ",g:"ⓖ",h:"ⓗ",i:"ⓘ",j:"ⓙ",k:"ⓚ",l:"ⓛ",m:"ⓜ",
    n:"ⓝ",o:"ⓞ",p:"ⓟ",q:"ⓠ",r:"ⓡ",s:"ⓢ",t:"ⓣ",u:"ⓤ",v:"ⓥ",w:"ⓦ",x:"ⓧ",y:"ⓨ",z:"ⓩ",
    A:"Ⓐ",B:"Ⓑ",C:"Ⓒ",D:"Ⓓ",E:"Ⓔ",F:"Ⓕ",G:"Ⓖ",H:"Ⓗ",I:"Ⓘ",J:"Ⓙ",K:"Ⓚ",L:"Ⓛ",M:"Ⓜ",
    N:"Ⓝ",O:"Ⓞ",P:"Ⓟ",Q:"Ⓠ",R:"Ⓡ",S:"Ⓢ",T:"Ⓣ",U:"Ⓤ",V:"Ⓥ",W:"Ⓦ",X:"Ⓧ",Y:"Ⓨ",Z:"Ⓩ",
    "0":"⓪","1":"①","2":"②","3":"③","4":"④","5":"⑤","6":"⑥","7":"⑦","8":"⑧","9":"⑨",
  };
  return [...str].map((c) => map[c] || c).join("");
}
function toFancy(str) {
  const map = {
    a:"𝓪",b:"𝓫",c:"𝓬",d:"𝓭",e:"𝓮",f:"𝓯",g:"𝓰",h:"𝓱",i:"𝓲",j:"𝓳",k:"𝓴",l:"𝓵",m:"𝓶",
    n:"𝓷",o:"𝓸",p:"𝓹",q:"𝓺",r:"𝓻",s:"𝓼",t:"𝓽",u:"𝓾",v:"𝓿",w:"𝔀",x:"𝔁",y:"𝔂",z:"𝔃",
    A:"𝓐",B:"𝓑",C:"𝓒",D:"𝓓",E:"𝓔",F:"𝓕",G:"𝓖",H:"𝓗",I:"𝓘",J:"𝓙",K:"𝓚",L:"𝓛",M:"𝓜",
    N:"𝓝",O:"𝓞",P:"𝓟",Q:"𝓠",R:"𝓡",S:"𝓢",T:"𝓣",U:"𝓤",V:"𝓥",W:"𝓦",X:"𝓧",Y:"𝓨",Z:"𝓩",
  };
  return [...str].map((c) => map[c] || c).join("");
}
function toZalgo(str) {
  const marks = ["̍","̎","̄","̅","̿","̑","̆","̐","͒","͗","͑","̇","̈","̊","͂","̓","̈́","͊","͋","͌","̃","̂","̌","͐","̀","́","̋","̏","̒","̓","̔","̽","̉","ͣ","ͤ","ͥ","ͦ","ͧ","ͨ","ͩ","ͪ","ͫ","ͬ","ͭ","ͮ","ͯ","̾","͛","͆","̚"];
  return [...str].map((c) => {
    if (c === " ") return c;
    let o = c;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) o += marks[Math.floor(Math.random() * marks.length)];
    return o;
  }).join("");
}

module.exports = {
  description: "Utilidades de texto: fancy, zalgo, rot13, slug, timestamp, hashes",
  name: [
    "smallcaps", "minicaps", "capsmini",
    "bubble", "bubbles", "circulos",
    "fancy", "cursiva", "script",
    "zalgo", "glitch", "caos",
    "repeat", "repetir", "spamtext",
    "wrap", "caja", "boxtext",
    "timestamp", "unix", "epoch",
    "fecha", "date", "hoy",
    "hora", "time", "reloj",
    "ping2", "latencia", "ms",
    "uuid2", "guid",
    "md5", "sha1", "hash2",
    "encodeuri", "decodeuri", "urlencode", "urldecode",
    "bin2", "hex2", "ascii2",
    "palindrome", "palindromo",
    "wordcount", // v2.6.225: sin «palabras» (es la cadena de palabras)
    "firstlast", "iniciales",
    "titlecase", "capitalize",
    "slug", "slugify",
    "rot13",
    "length", "largo",
    "empty", "vacio", // v2.6.225: sin «espacio» (es !disk, solo owner)
    "numlist", // v2.6.225: sin «listanum» (lista miembros por prefijo)
    "shuffle", "mezclar",
    "sorttext", "ordenar",
    "unique", "unicos",
    "lines", "lineas",
    "trim", "limpiar",
    "replace", "reemplazar",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { command, args, msg, reply, react, usedPrefix } = ctx;
    const cmd = String(command || "").toLowerCase();
    let text = args.join(" ").trim() || getQuotedText(msg).trim();

    const out = async (t) => {
      await react("❄");
      await reply({ text: t });
    };

    if (["timestamp", "unix", "epoch"].includes(cmd)) {
      const now = Date.now();
      return out(
        `⏱️ *Timestamp*\n` +
          `ms: \`${now}\`\n` +
          `s: \`${Math.floor(now / 1000)}\`\n` +
          `ISO: \`${new Date(now).toISOString()}\``
      );
    }
    if (["fecha", "date", "hoy"].includes(cmd)) {
      return out(`📅 ${new Date().toLocaleString("es-ES", { timeZone: "UTC" })} UTC`);
    }
    if (["hora", "time", "reloj"].includes(cmd)) {
      return out(`🕐 ${new Date().toLocaleTimeString("es-ES", { timeZone: "UTC" })} UTC`);
    }
    if (["ping2", "latencia", "ms"].includes(cmd)) {
      const t0 = Date.now();
      await reply({ text: "❄ midiendo…" });
      return; // simple; main already has ping
    }
    if (["uuid2", "guid"].includes(cmd)) {
      return out(`🆔 \`${crypto.randomUUID()}\``);
    }
    if (["md5", "sha1", "hash2"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      const algo = cmd === "sha1" ? "sha1" : cmd === "md5" ? "md5" : "sha256";
      const h = crypto.createHash(algo).update(text, "utf8").digest("hex");
      return out(`🔐 *${algo}*\n\`${h}\``);
    }
    if (["encodeuri", "urlencode"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      return out(`🔗 \`${encodeURIComponent(text)}\``);
    }
    if (["decodeuri", "urldecode"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      try {
        return out(`🔗 ${decodeURIComponent(text)}`);
      } catch {
        return out("❄ No se pudo decodificar.");
      }
    }
    if (["bin2"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}bin2 <texto>*`);
      return out([...text].map((c) => c.charCodeAt(0).toString(2).padStart(8, "0")).join(" "));
    }
    if (["hex2"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}hex2 <texto>*`);
      return out(Buffer.from(text, "utf8").toString("hex"));
    }
    if (["ascii2"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}ascii2 <texto>*`);
      return out([...text].map((c) => c.charCodeAt(0)).join(" "));
    }
    if (["palindrome", "palindromo"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      const norm = text.toLowerCase().replace(/[^a-z0-9áéíóúüñ]/gi, "");
      const ok = norm === [...norm].reverse().join("");
      return out(ok ? `✅ Es palíndromo` : `❌ No es palíndromo`);
    }
    if (["wordcount", "palabras"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      return out(`📝 Palabras: *${text.trim().split(/\s+/).filter(Boolean).length}*`);
    }
    if (["firstlast", "iniciales"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} Nombre Apellido*`);
      const parts = text.split(/\s+/).filter(Boolean);
      const ini = parts.map((p) => p[0]?.toUpperCase() || "").join(".");
      return out(`🔤 *${ini}*`);
    }
    if (["titlecase", "capitalize"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      const r = text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      return out(r);
    }
    if (["slug", "slugify"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      const r = text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      return out(`🔗 \`${r}\``);
    }
    if (cmd === "rot13") {
      if (!text) return out(`❄ Uso: *${usedPrefix}rot13 <texto>*`);
      const r = text.replace(/[a-zA-Z]/g, (c) => {
        const base = c <= "Z" ? 65 : 97;
        return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
      });
      return out(r);
    }
    if (["length", "largo"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      return out(`📏 Longitud: *${text.length}*`);
    }
    if (["empty", "vacio", "espacio"].includes(cmd)) {
      return out("‎"); // invisible char
    }
    if (["listanum", "numlist"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} a | b | c*`);
      const items = text.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
      return out(items.map((it, i) => `${i + 1}. ${it}`).join("\n"));
    }
    if (["shuffle", "mezclar"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} a b c* o *a | b | c*`);
      let items = text.includes("|")
        ? text.split("|").map((s) => s.trim()).filter(Boolean)
        : text.split(/\s+/).filter(Boolean);
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      return out(`🔀 ${items.join(" · ")}`);
    }
    if (["sorttext", "ordenar"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} a | b | c*`);
      const items = text.split(/[|,]/).map((s) => s.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b, "es"));
      return out(`🔤 ${items.join(" · ")}`);
    }
    if (["unique", "unicos"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} a b a c*`);
      const items = text.split(/[\s|,]+/).filter(Boolean);
      return out([...new Set(items)].join(" · "));
    }
    if (["lines", "lineas"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      return out(`📄 Líneas: *${text.split(/\r?\n/).length}*`);
    }
    if (["trim", "limpiar"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      return out(text.replace(/\s+/g, " ").trim());
    }
    if (["replace", "reemplazar"].includes(cmd)) {
      // !replace viejo | nuevo | texto
      const parts = text.split("|").map((s) => s.trim());
      if (parts.length < 3) return out(`❄ Uso: *${usedPrefix}${cmd} buscar | cambiar | texto*`);
      const [a, b, ...rest] = parts;
      return out(rest.join("|").split(a).join(b));
    }
    if (["repeat", "repetir", "spamtext"].includes(cmd)) {
      const n = Math.min(30, Math.max(1, parseInt(args[0], 10) || 2));
      const body = args.slice(1).join(" ").trim() || getQuotedText(msg).trim();
      if (!body) return out(`❄ Uso: *${usedPrefix}${cmd} <n> <texto>*`);
      return out(Array(n).fill(body).join("\n"));
    }
    if (["wrap", "caja", "boxtext"].includes(cmd)) {
      if (!text) return out(`❄ Uso: *${usedPrefix}${cmd} <texto>*`);
      const line = "─".repeat(Math.min(20, Math.max(6, text.length)));
      return out(`┌${line}┐\n│ ${text.slice(0, 40)} │\n└${line}┘`);
    }

    // style transforms
    if (!text) {
      return out(`❄ Uso: *${usedPrefix}${cmd} <texto>* (o responde a un mensaje)`);
    }
    if (text.length > 1500) return out("❄ Texto demasiado largo.");

    if (["smallcaps", "minicaps", "capsmini"].includes(cmd)) return out(toSmallCaps(text));
    if (["bubble", "bubbles", "circulos"].includes(cmd)) return out(toBubble(text));
    if (["fancy", "cursiva", "script"].includes(cmd)) return out(toFancy(text));
    if (["zalgo", "glitch", "caos"].includes(cmd)) return out(toZalgo(text));

    return out("❄ Utilidad no reconocida.");
  },
};
