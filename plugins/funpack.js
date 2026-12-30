/**
 * plugins/funpack.js — generadores y mini-comandos de diversión
 */
const CRYPTO = require("crypto");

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
      ""
    );
  } catch {
    return "";
  }
}
function bare(j) {
  return String(j || "").split("@")[0];
}
function getTarget(msg, sender) {
  try {
    const ctx =
      msg?.message?.extendedTextMessage?.contextInfo ||
      msg?.message?.imageMessage?.contextInfo ||
      {};
    if (ctx?.mentionedJid?.[0]) return ctx.mentionedJid[0];
    if (ctx?.participant) return ctx.participant;
  } catch (_) {}
  return sender;
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function randInt(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

const PIROPOS = [
  "Si la belleza fuera delito, te condenarían a cadena perpetua.",
  "No soy fotógrafo, pero puedo imaginarte conmigo.",
  "¿Crees en el amor a primera vista o tengo que pasarme otra vez?",
  "Eres como el WiFi: todos quieren conectarse contigo.",
  "Si fueras un sticker, te usaría en todos mis chats.",
  "El Imperio se rinde ante tu presencia.",
  "Hasta Esdeath sonreiría al verte.",
  "Eres el boss final… y yo ya perdí.",
];
const INSULTOS_SUAVES = [
  "Tienes el carisma de un router sin señal.",
  "Eres la razón por la que los tutoriales tienen modo fácil.",
  "Si la pereza fuera un deporte, serías olímpico.",
  "Tu aura grita 'NPC de relleno'.",
  "Hasta el bot se piensa dos veces antes de responderte.",
  "Eres como un commit sin mensaje: nadie sabe qué haces aquí.",
];
const CONSEJOS = [
  "Entrena hasta que el miedo tenga frío.",
  "Los débiles buscan excusas; los fuertes, resultados.",
  "Duerme bien: hasta el Imperio necesita soldados descansados.",
  "No compares tu capítulo 3 con el 30 de otro.",
  "Si vas a fallar, falla hacia adelante.",
  "Guarda energía para las batallas que importan.",
];
const CHISTES = [
  "—¿Qué le dice un jardinero a otro?\n—¡Disfrutemos mientras podamos!",
  "—¿Por qué los pájaros no usan Facebook?\n—Porque ya tienen Twitter.",
  "Programar es como el sexo: si es bueno quieres más; si es malo, lo haces por dinero.",
  "—Doctor, me duele cuando hago esto.\n—Pues no lo haga.",
  "Esdeath no cuenta chistes… congela al público hasta que ría.",
];
const EMOJI_STORY = ["❄️", "⚔️", "👑", "🩸", "🗡️", "🐺", "🔥", "💀", "🛡️", "⚡"];
const ZODIAC = [
  "aries","tauro","geminis","cancer","leo","virgo",
  "libra","escorpio","sagitario","capricornio","acuario","piscis",
];
const HOROSCOPE = {
  aries: "Hoy tu fuerza brilla. Ataca primero.",
  tauro: "Paciencia. El botín llega a quien espera.",
  geminis: "Dos caminos; elige el más frío.",
  cancer: "Protege lo tuyo. El Imperio respeta la lealtad.",
  leo: "Brilla, pero no bajes la guardia.",
  virgo: "Orden y disciplina te darán victoria.",
  libra: "Equilibra corazón y espada.",
  escorpio: "Tu rencor es un arma. Úsala con precisión.",
  sagitario: "Aventura al norte. El hielo te espera.",
  capricornio: "Ambición sólida. Sube de rango.",
  acuario: "Ideas rebeldes… el Imperio te vigila.",
  piscis: "Sueña, pero despierta listo para pelear.",
};
const COLORS = [
  ["Rojo sangre", "#8B0000"], ["Azul glacial", "#00BFFF"], ["Negro imperio", "#0A0A0A"],
  ["Blanco nieve", "#F5F5F5"], ["Violeta real", "#6A0DAD"], ["Verde veneno", "#228B22"],
  ["Dorado", "#FFD700"], ["Plateado", "#C0C0C0"], ["Cian mágico", "#00FFFF"],
];
const ANIMALES = [
  "lobo","tigre","águila","zorro","dragón","cuervo","serpiente","oso","pantera","halcón",
  "tiburón","fenix","kraken","hydra","quimera",
];
const ELEMENTOS = ["hielo","fuego","rayo","viento","tierra","sombra","luz","sangre","veneno","metal"];
const CLASES = ["Guerrero","Mago","Asesino","Tanque","Sanador","Arquero","Nigromante","Paladín","Bárbaro","Monje"];

const NAMES = Object.keys({
  piropo:1, piropos:1, halago:1,
  insulto:1, roast:1, quemar:1,
  consejo:1, consejos:1, tip:1,
  chiste2:1, joke2:1, risa:1,
  randomemoji:1, emojis:1,
  horoscopo2:1, signo:1,
  colorrandom:1, randomcolor:1,
  animalspirit:1, espiritu:1, totem:1,
  elemento:1, element:1,
  clase:1, classrpg:1, rpgclass:1,
  nombrerandom:1, randomname:1,
  password2:1, genpass:1,
  coin:1, moneda:1, carasellofun:1,
  randomnum:1, numero:1, rng:1,
  porcentaje:1, percent:1,
  siouno:1, yesno:1, siono:1,
  decide:1, decision:1,
  shipname:1, combinarnombres:1,
  loveletter:1, cartadeamor:1,
  amenaza:1, threaten:1,
  motivacion:1, motivation:1, motiva:1,
  desmotivacion:1, demotivate:1,
  preguntafun:1, wouldyourather:1, quepreferirias:1,
  verdad2:1, reto2:1,
  story:1, historia:1, cuento:1,
  haiku:1,
  maldicion:1, curse:1,
  bendicion:1, bless:1,
  titulo:1, ranktitle:1,
  arma:1, weapon:1,
  mascota:1, pet:1,
  comida:1, food:1,
  bebida:1, drink:1,
  clima_fun:1, weatherfun:1,
  destino:1, fate:1,
  nivelpoder:1, powerlevel:1,
  scout:1, scoutrate:1,
  ball:1, magicball:1,
  slotfun:1, tragamonedas:1,
  ruletaemoji:1,
  combo:1, randomcombo:1,
});

module.exports = {
  description: "Diversión: piropos, roast, slots, destino, powerlevel, horóscopo, elegir al azar",
  name: Object.keys({
    piropo:1, piropos:1, halago:1,
    insulto:1, roast:1, quemar:1,
    consejo:1, consejos:1, tip:1,
    chiste2:1, joke2:1, risa:1,
    randomemoji:1, emojis:1,
    horoscopo2:1, signo:1,
    colorrandom:1, randomcolor:1,
    animalspirit:1, espiritu:1, totem:1,
    elemento:1, element:1,
    clase:1, classrpg:1, rpgclass:1,
    nombrerandom:1, randomname:1,
    password2:1, genpass:1,
    coin:1, moneda:1, carasellofun:1,
    randomnum:1, numero:1, rng:1,
    porcentaje:1, percent:1,
    siouno:1, yesno:1, siono:1,
    decide:1, decision:1,
    shipname:1, combinarnombres:1,
    loveletter:1, cartadeamor:1,
    amenaza:1, threaten:1,
    motivacion:1, motivation:1, motiva:1,
    desmotivacion:1, demotivate:1,
    preguntafun:1, wouldyourather:1, quepreferirias:1,
    verdad2:1, reto2:1,
    story:1, historia:1, cuento:1,
    haiku:1,
    maldicion:1, curse:1,
    bendicion:1, bless:1,
    titulo:1, ranktitle:1,
    arma:1, weapon:1,
    mascota:1, pet:1,
    comida:1, food:1,
    bebida:1, drink:1,
    destino:1, fate:1,
    nivelpoder:1, powerlevel:1,
    scout:1, scoutrate:1,
    ball:1, magicball:1,
    slotfun:1, tragamonedas:1,
    ruletaemoji:1,
    combo:1, randomcombo:1,
  }),
  ownerOnly: false,
  async run(ctx) {
    const { command, args, msg, sender, reply, react, usedPrefix } = ctx;
    const cmd = String(command || "").toLowerCase();
    const text = args.join(" ").trim() || getQuotedText(msg).trim();
    const target = getTarget(msg, sender);

    const send = async (t, mentions) => {
      await react("❄");
      await reply(mentions ? { text: t, mentions } : { text: t });
    };

    if (["piropo", "piropos", "halago"].includes(cmd)) {
      return send(`💘 @${bare(target)}, ${pick(PIROPOS)}`, [target]);
    }
    if (["insulto", "roast", "quemar"].includes(cmd)) {
      return send(`🔥 Roast a @${bare(target)}:\n${pick(INSULTOS_SUAVES)}`, [target]);
    }
    if (["consejo", "consejos", "tip"].includes(cmd)) {
      return send(`💡 *Consejo del Imperio*\n${pick(CONSEJOS)}`);
    }
    if (["chiste2", "joke2", "risa"].includes(cmd)) {
      return send(`😂 *Chiste*\n${pick(CHISTES)}`);
    }
    if (["randomemoji", "emojis"].includes(cmd)) {
      const n = Math.min(20, Math.max(1, parseInt(args[0], 10) || 8));
      const out = Array.from({ length: n }, () => pick(EMOJI_STORY)).join(" ");
      return send(`✨ ${out}`);
    }
    if (["horoscopo2", "signo"].includes(cmd)) {
      const s = (args[0] || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
      const key = ZODIAC.find((z) => z === s) || pick(ZODIAC);
      return send(`🔮 *${key.toUpperCase()}*\n${HOROSCOPE[key]}`);
    }
    if (["colorrandom", "randomcolor"].includes(cmd)) {
      const [name, hex] = pick(COLORS);
      return send(`🎨 *Color del Imperio*\n${name}\nCódigo: \`${hex}\``);
    }
    if (["animalspirit", "espiritu", "totem"].includes(cmd)) {
      return send(`🐺 El espíritu animal de @${bare(target)} es: *${pick(ANIMALES)}*`, [target]);
    }
    if (["elemento", "element"].includes(cmd)) {
      return send(`✨ Elemento de @${bare(target)}: *${pick(ELEMENTOS)}*`, [target]);
    }
    if (["clase", "classrpg", "rpgclass"].includes(cmd)) {
      return send(`⚔️ Clase RPG de @${bare(target)}: *${pick(CLASES)}*`, [target]);
    }
    if (["nombrerandom", "randomname"].includes(cmd)) {
      const a = ["Kael","Nyx","Vex","Rin","Ash","Lux","Draven","Sora","Yuri","Zane","Mira","Cole"];
      const b = ["Frost","Blade","Storm","Night","Iron","Shadow","Wolf","Fire","Ice","Crown"];
      return send(`🏷️ Nombre generado: *${pick(a)} ${pick(b)}*`);
    }
    if (["password2", "genpass"].includes(cmd)) {
      const len = Math.min(64, Math.max(8, parseInt(args[0], 10) || 16));
      const pass = CRYPTO.randomBytes(len).toString("base64url").slice(0, len);
      return send(`🔐 Contraseña (${len}): \`${pass}\``);
    }
    if (["coin", "moneda", "carasellofun"].includes(cmd)) {
      return send(`🪙 *${pick(["Cara", "Cruz"])}*`);
    }
    if (["randomnum", "numero", "rng"].includes(cmd)) {
      let min = 1, max = 100;
      if (args[0] && args[1]) {
        min = parseInt(args[0], 10);
        max = parseInt(args[1], 10);
      } else if (args[0]) {
        max = parseInt(args[0], 10);
      }
      if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
        return send(`❄ Uso: *${usedPrefix}${cmd} [min] [max]*`);
      }
      return send(`🎲 Número: *${randInt(min, max)}* (${min}–${max})`);
    }
    if (["porcentaje", "percent"].includes(cmd)) {
      return send(`📊 *${randInt(0, 100)}%*`);
    }
    if (["siouno", "yesno", "siono"].includes(cmd)) {
      return send(`❄ *${pick(["Sí", "No", "Tal vez", "Obvio", "Ni de broma"])}*`);
    }
    if (["decide", "decision"].includes(cmd)) {
      const opts = text.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
      if (opts.length < 2) return send(`❄ Uso: *${usedPrefix}${cmd} opción1 | opción2*`);
      return send(`🎯 El Imperio elige: *${pick(opts)}*`);
    }
    if (["shipname", "combinarnombres"].includes(cmd)) {
      const parts = text.split(/\s+/).filter(Boolean);
      if (parts.length < 2) return send(`❄ Uso: *${usedPrefix}${cmd} Nombre1 Nombre2*`);
      const a = parts[0], b = parts[1];
      const mid = Math.ceil(a.length / 2);
      const mid2 = Math.floor(b.length / 2);
      const ship = (a.slice(0, mid) + b.slice(mid2)).replace(/^\w/, (c) => c.toUpperCase());
      return send(`💘 Ship name: *${ship}*`);
    }
    if (["loveletter", "cartadeamor"].includes(cmd)) {
      return send(
        `💌 *Carta*\nPara @${bare(target)}:\n` +
          `«En el frío del Imperio, tu presencia es el único calor que no congelo.»\n— un soldado anónimo`,
        [target]
      );
    }
    if (["amenaza", "threaten"].includes(cmd)) {
      return send(
        `❄️ @${bare(target)}, el Imperio te observa.\n_«La próxima vez no habrá advertencia.» — Esdeath_`,
        [target]
      );
    }
    if (["motivacion", "motivation", "motiva"].includes(cmd)) {
      return send(`⚔️ *${pick([
        "Levántate. El trono no se rinde solo.",
        "Hoy también puedes ser más fuerte que ayer.",
        "El hielo no perdona… y tú tampoco deberías perdonarte la mediocridad.",
        "Un soldado del Imperio no se detiene.",
      ])}*`);
    }
    if (["desmotivacion", "demotivate"].includes(cmd)) {
      return send(`🫠 *${pick([
        "Para qué intentarlo si el RNG ya decidió.",
        "Duerme. El Imperio sigue sin ti.",
        "Tu potencial está en modo AFK.",
        "Ni el bot cree en ti hoy… broma, o no.",
      ])}*`);
    }
    if (["preguntafun", "wouldyourather", "quepreferirias"].includes(cmd)) {
      const pairs = [
        ["tener poder de hielo", "tener poder de fuego"],
        ["ser inmortal y solo", "mortal pero amado"],
        ["ganar siempre y aburrirte", "perder y aprender"],
        ["vivir en el Imperio", "vivir libre y débil"],
        ["saber tu fecha de muerte", "saber quién te traicionará"],
      ];
      const [x, y] = pick(pairs);
      return send(`🤔 *¿Qué preferirías?*\nA) ${x}\nB) ${y}`);
    }
    if (["verdad2", "reto2"].includes(cmd)) {
      if (cmd === "verdad2") {
        return send(`🗣️ *Verdad*\n${pick([
          "¿Qué harías si Esdeath te reclutara mañana?",
          "¿A quién del grupo congelarías primero?",
          "¿Cuál es tu mayor flex oculto?",
          "¿Qué secreto no contarías ni bajo tortura de hielo?",
        ])}`);
      }
      return send(`🔥 *Reto*\n${pick([
        "Declara lealtad al Imperio en voz alta (audio).",
        "Menciona a alguien y dile un piropo epico.",
        "Cambia tu descripción del grupo por 5 minutos.",
        "Elige a tu rival y reta un !dado.",
      ])}`);
    }
    if (["story", "historia", "cuento"].includes(cmd)) {
      return send(
        `📖 *Relato corto*\nEn las tierras del norte, @${bare(target)} desafió al frío.\n` +
          `Esdeath observó en silencio… y sonrió.\nFin.`,
        [target]
      );
    }
    if (cmd === "haiku") {
      return send(
        `🍃 *Haiku*\nNieve en la hoja\nla espada no tiembla hoy\nImperio eterno`
      );
    }
    if (["maldicion", "curse"].includes(cmd)) {
      return send(`诅咒 ❄ @${bare(target)} queda maldito con *RNG horrible* por 24h (broma).`, [target]);
    }
    if (["bendicion", "bless"].includes(cmd)) {
      return send(`✨ @${bare(target)} recibe la bendición del Imperio. +suerte simbólica.`, [target]);
    }
    if (["titulo", "ranktitle"].includes(cmd)) {
      const titles = [
        "Cazador de Débiles","General de Hielo","Sombra del Trono","Verdugo del Norte",
        "Caballero del Imperio","Estratega Frío","Lobo Blanco","Hoja Eterna",
      ];
      return send(`🎖️ Título de @${bare(target)}: *${pick(titles)}*`, [target]);
    }
    if (["arma", "weapon"].includes(cmd)) {
      const armas = [
        "Rapier glacial","Hacha del norte","Arco de escarcha","Guadaña imperial",
        "Katana negra","Lanza del trueno","Bastón de hielo eterno",
      ];
      return send(`🗡️ Arma destinada a @${bare(target)}: *${pick(armas)}*`, [target]);
    }
    if (["mascota", "pet"].includes(cmd)) {
      return send(`🐾 Mascota de @${bare(target)}: *${pick(["lobo de hielo","cuervo imperial","dragón bebé","zorro blanco","golem de nieve"])}*`, [target]);
    }
    if (["comida", "food"].includes(cmd)) {
      return send(`🍽️ Hoy te toca: *${pick(["ramen","sushi","tacos","pizza","asado","helado del Imperio"])}*`);
    }
    if (["bebida", "drink"].includes(cmd)) {
      return send(`🥤 Bebida del día: *${pick(["café negro","té de hielo","agua de glaciar","sake","energética","chocolate caliente"])}*`);
    }
    if (["destino", "fate"].includes(cmd)) {
      return send(`🔮 Destino de @${bare(target)}: *${pick([
        "Gloria en batalla",
        "Traición cercana",
        "Ascenso inesperado",
        "Prueba de hielo",
        "Encuentro fatal",
        "Fortuna oculta",
      ])}*`, [target]);
    }
    if (["nivelpoder", "powerlevel"].includes(cmd)) {
      return send(`📊 Power level de @${bare(target)}: *${randInt(100, 9001)}*`, [target]);
    }
    if (["scout", "scoutrate"].includes(cmd)) {
      return send(`📡 Scout: @${bare(target)} → *${randInt(1, 100)}%* de amenaza`, [target]);
    }
    if (["ball", "magicball"].includes(cmd)) {
      const q = text || "???";
      return send(`🎱 ${q}\n> ${pick(["Sí.","No.","Quizá.","El hielo dice que sí.","No cuentes con ello."])}`);
    }
    if (["slotfun", "tragamonedas"].includes(cmd)) {
      const sym = ["❄️", "👑", "⚔️", "💎", "💀", "7️⃣"];
      const a = pick(sym), b = pick(sym), c = pick(sym);
      const win = a === b && b === c;
      return send(`🎰 | ${a} | ${b} | ${c} |\n${win ? "🎉 ¡Jackpot del Imperio!" : "Sigue intentando, soldado."}`);
    }
    if (cmd === "ruletaemoji") {
      return send(`🎯 ${pick(EMOJI_STORY)}`);
    }
    if (["combo", "randomcombo"].includes(cmd)) {
      return send(
        `🎲 *Combo*\nClase: *${pick(CLASES)}*\nElemento: *${pick(ELEMENTOS)}*\nAnimal: *${pick(ANIMALES)}*`
      );
    }

    await reply({ text: `❄ Comando fun no reconocido. Prueba *${usedPrefix}consejo* o *${usedPrefix}piropo*.` });
  },
};
