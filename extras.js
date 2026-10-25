/**
 * extras.js — Comandos populares de bots WhatsApp (diversión / utilidad)
 * Independiente de APIs de pago; usa endpoints públicos + fallbacks locales.
 */

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(process.cwd(), process.env.DATA_DIR || "data");
const ACTIVITY_FILE = path.join(DATA_DIR, "msg-activity.json");

// ── Persistencia simple de actividad por grupo ───────────────────────────────
function loadActivity() {
  try {
    if (!fs.existsSync(ACTIVITY_FILE)) return { groups: {} };
    return JSON.parse(fs.readFileSync(ACTIVITY_FILE, "utf8"));
  } catch {
    return { groups: {} };
  }
}

function saveActivity(data) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ACTIVITY_FILE, JSON.stringify(data));
  } catch (_) {}
}

/** Llamar desde el handler de mensajes (grupos) para contar actividad. */
function trackMessage(groupId, userId) {
  if (!groupId || !String(groupId).endsWith("@g.us") || !userId) return;
  const data = loadActivity();
  if (!data.groups[groupId]) data.groups[groupId] = {};
  const key = String(userId);
  data.groups[groupId][key] = (data.groups[groupId][key] || 0) + 1;
  // guardar de vez en cuando (cada ~15 msgs globales sería ideal; aquí simple)
  if (Math.random() < 0.08) saveActivity(data);
  else {
    // buffer en memoria vía write ocasional
    if (!trackMessage._n) trackMessage._n = 0;
    trackMessage._n++;
    if (trackMessage._n % 20 === 0) saveActivity(data);
  }
}

async function fetchJson(url, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "EsdeathBot/2.1", Accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// ── Fallbacks locales (ES) ───────────────────────────────────────────────────
const FRASES = [
  "No cuentes los días; haz que los días cuenten. — Muhammad Ali",
  "El éxito es la suma de pequeños esfuerzos repetidos día tras día.",
  "La única forma de hacer un gran trabajo es amar lo que haces. — Steve Jobs",
  "Cae siete veces, levántate ocho.",
  "Tu limitación es solo tu imaginación.",
  "Haz de cada día tu obra maestra. — John Wooden",
  "El momento es ahora. Si no es ahora, ¿cuándo?",
  "Sé el cambio que quieres ver en el mundo. — Gandhi",
  "No esperes el momento perfecto; toma el momento y hazlo perfecto.",
  "La disciplina es el puente entre metas y logros.",
  "Si puedes soñarlo, puedes hacerlo. — Walt Disney",
  "El fracaso es éxito si aprendemos de él.",
  "Actúa como si lo que haces marcara la diferencia. Lo hace. — William James",
  "La vida es 10% lo que te ocurre y 90% cómo reaccionas.",
  "Nunca es tarde para ser quien podrías haber sido.",
];

const CONSEJOS = [
  "Bebe agua. En serio.",
  "Si algo te quita la paz, no vale la pena.",
  "Guarda antes de cerrar. Siempre.",
  "No discutas con alguien que no quiere entender, solo quiere ganar.",
  "Duerme bien: es el mejor truco de productividad.",
  "Di que no sin explicar de más.",
  "Celebra lo pequeño; lo grande tarda.",
  "Si no lo publicarías con tu nombre, no lo envíes al grupo.",
  "Camina 10 minutos si estás trabado en un problema.",
  "Revisa dos veces el destinatario antes de mandar el audio.",
];

const CURIOSIDADES = [
  "Los pulpos tienen tres corazones.",
  "La miel nunca se echa a perder.",
  "Los flamencos no nacen rosas: se ponen así por la comida.",
  "Un día en Venus dura más que un año en Venus.",
  "Los plátanos son bayas; las fresas no.",
  "Tu estómago se renueva su revestimiento cada pocos días.",
  "Los koalas tienen huellas dactilares casi iguales a las humanas.",
  "El corazón de una gamba está en la cabeza.",
  "Hay más estrellas en el universo que granos de arena en la Tierra… o al revés, según a quién preguntes.",
  "Los caracoles pueden dormir hasta 3 años.",
];

const CHISTES = [
  "—¿Qué le dice un pez a otro?\n—Nada.",
  "—¿Cómo se dice pelo sucio en inglés?\n—Dirty hair… ¡no! Se dice *greña*.",
  "—Doctor, me siento invisible.\n—¡El siguiente!",
  "—¿Qué hace una abeja en el gimnasio?\n—¡Zum-ba!",
  "—¿Por qué los pájaros no usan Facebook?\n—Porque ya tienen Twitter.",
  "—Oye, ¿cuál es el animal más antiguo?\n—La cebra, porque está en blanco y negro.",
  "—¿Qué es un terapeuta?\n—Un te-rapeutas… ¡no! Uno que te escucha cobrar.",
  "Programar es fácil: solo tienes que pensar como un ordenador y rezar como un humano.",
];

const PIROPOS = [
  "Si fueras un bug, no querría arreglarte.",
  "¿Eres WiFi? Porque siento la conexión.",
  "No soy fotógrafo, pero puedo imaginarnos juntos.",
  "Si la belleza fuera tiempo, serías la eternidad.",
  "¿Crees en el amor a primera vista o debería pasarme otra vez el mensaje?",
  "Eres como JavaScript: me tienes confuso pero no puedo dejarte.",
];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pct() {
  return Math.floor(Math.random() * 101);
}

function bar(n) {
  const filled = Math.round(n / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled);
}

// ── Comandos ────────────────────────────────────────────────────────────────

async function cmdFrase(sock, msg, from) {
  let text = pick(FRASES);
  const data = await fetchJson("https://api.quotable.io/random");
  if (data?.content) {
    text = `"${data.content}"\n— ${data.author || "Anónimo"}`;
  }
  await sock.sendMessage(from, {
    text: `💬 *Frase del momento*\n\n${text}`,
  }, { quoted: msg });
}

async function cmdConsejo(sock, msg, from) {
  let text = pick(CONSEJOS);
  const data = await fetchJson("https://api.adviceslip.com/advice");
  if (data?.slip?.advice) text = data.slip.advice;
  await sock.sendMessage(from, {
    text: `🧭 *Consejo*\n\n${text}`,
  }, { quoted: msg });
}

async function cmdCuriosidad(sock, msg, from) {
  let text = pick(CURIOSIDADES);
  const data = await fetchJson("https://uselessfacts.jsph.pl/api/v2/facts/random?language=en");
  if (data?.text) text = data.text;
  await sock.sendMessage(from, {
    text: `🧠 *Curiosidad*\n\n${text}`,
  }, { quoted: msg });
}

async function cmdChiste(sock, msg, from) {
  await sock.sendMessage(from, {
    text: `😂 *Chiste*\n\n${pick(CHISTES)}`,
  }, { quoted: msg });
}

async function cmdPiropo(sock, msg, from, mentionedJid) {
  const target = mentionedJid || msg.key.participant || msg.key.remoteJid;
  const tag = `@${String(target).split("@")[0]}`;
  await sock.sendMessage(from, {
    text: `💘 ${tag}\n${pick(PIROPOS)}`,
    mentions: [target],
  }, { quoted: msg });
}

async function cmdMedidor(sock, msg, from, mentionedJid, tipo) {
  const target = mentionedJid || msg.key.participant || msg.key.remoteJid;
  const tag = `@${String(target).split("@")[0]}`;
  const n = pct();
  const labels = {
    gay: ["🏳️‍🌈", "Gay"],
    lindo: ["✨", "Lindo/a"],
    feo: ["💀", "Feo/a"],
    inteligente: ["🧠", "Inteligente"],
    rico: ["💰", "Rico/a"],
    pobre: ["🪙", "Pobre"],
    sortudo: ["🍀", "Sortudo/a"],
    tonto: ["🤡", "Tonto/a"],
    pro: ["🔥", "Pro"],
    noob: ["🍼", "Noob"],
  };
  const [emoji, name] = labels[tipo] || ["📊", tipo];
  await sock.sendMessage(from, {
    text:
      `${emoji} *Medidor ${name}*\n\n` +
      `${tag}\n` +
      `${bar(n)} *${n}%*`,
    mentions: [target],
  }, { quoted: msg });
}

/**
 * Medidor libre / random: mide CUALQUIER cosa que escriba el usuario.
 * Ej: !porcentaje @user otaku  →  "@user es 73% otaku"
 * Ashley: "que lo pongas a lo random" (no limitado a pocos tipos fijos).
 */
async function cmdPorcentajeLibre(sock, msg, from, mentionedJid, traitRaw, usedPrefix) {
  const p = usedPrefix || "!";
  const target =
    mentionedJid ||
    msg.message?.extendedTextMessage?.contextInfo?.participant ||
    msg.key.participant ||
    msg.key.remoteJid;

  // Quitar menciones del texto y limpiar "de " inicial opcional
  let trait = String(traitRaw || "")
    .replace(/@\d+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  trait = trait.replace(/^(de|del|la|el|los|las)\s+/i, "").trim();

  if (!trait) {
    return sock.sendMessage(from, {
      text:
        `📊 *Medidor libre*\n\n` +
        `Mide *cualquier cosa* al azar.\n\n` +
        `*Uso:*\n` +
        `\`${p}porcentaje @usuario <cosa>\`\n` +
        `\`${p}porcentaje <cosa>\` _(te mide a ti)_\n\n` +
        `*Ejemplos:*\n` +
        `\`${p}porcentaje @juan otaku\`\n` +
        `\`${p}rate @maria de vaga\`\n` +
        `\`${p}cuanto guapo\``,
    }, { quoted: msg });
  }

  // Límite de longitud para no spamear
  if (trait.length > 60) trait = trait.slice(0, 57) + "...";

  const n = pct();
  const tag = `@${String(target).split("@")[0]}`;

  let comment = "";
  if (n >= 90) comment = "\n_Nivel dios 🔥_";
  else if (n >= 70) comment = "\n_Bastante alto_";
  else if (n >= 40) comment = "\n_Ni fu ni fa_";
  else if (n >= 15) comment = "\n_Bastante bajo_";
  else comment = "\n_Casi cero 💀_";

  await sock.sendMessage(from, {
    text:
      `📊 *Medidor libre*\n\n` +
      `${tag} es *${n}%* ${trait}\n` +
      `${bar(n)} *${n}%*` +
      comment,
    mentions: [target],
  }, { quoted: msg });
}

async function cmdParejaDelDia(sock, msg, from, sockGroupMembers) {
  let members = sockGroupMembers || [];
  if (!members.length) {
    return sock.sendMessage(from, {
      text: "❌ Este comando solo funciona en *grupos* con varios miembros.",
    }, { quoted: msg });
  }
  members = members.filter((m) => m && !String(m).includes("status"));
  if (members.length < 2) {
    return sock.sendMessage(from, { text: "❌ Hacen falta al menos 2 miembros." }, { quoted: msg });
  }
  const a = pick(members);
  let b = pick(members);
  let guard = 0;
  while (b === a && guard++ < 20) b = pick(members);
  const n = 40 + Math.floor(Math.random() * 61);
  await sock.sendMessage(from, {
    text:
      `💞 *Pareja del día*\n\n` +
      `@${String(a).split("@")[0]} 💕 @${String(b).split("@")[0]}\n` +
      `Compatibilidad: *${n}%*\n` +
      `${bar(n)}\n\n` +
      `_¡Felicidades a los novios del grupo!_`,
    mentions: [a, b],
  }, { quoted: msg });
}

async function cmdTopMsg(sock, msg, from, groupId) {
  if (!groupId || !String(groupId).endsWith("@g.us")) {
    return sock.sendMessage(from, { text: "❌ Solo en grupos." }, { quoted: msg });
  }
  const data = loadActivity();
  const g = data.groups[groupId] || {};
  const ranked = Object.entries(g)
    .map(([jid, count]) => ({ jid, count: Number(count) || 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  if (!ranked.length) {
    return sock.sendMessage(from, {
      text: "📊 Aún no hay datos de actividad.\n_Hablen un rato y vuelvan a intentar._",
    }, { quoted: msg });
  }

  let text = `📊 *Top mensajes del grupo*\n\n`;
  const mentions = [];
  ranked.forEach((r, i) => {
    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`;
    text += `${medal} @${r.jid.split("@")[0]} — *${r.count}* msgs\n`;
    mentions.push(r.jid);
  });
  text += `\n_Contador desde que se activó el tracking._`;
  await sock.sendMessage(from, { text, mentions }, { quoted: msg });
}

async function cmdMoneda(sock, msg, from) {
  const r = Math.random() < 0.5 ? "🪙 *Cara*" : "🪙 *Cruz*";
  await sock.sendMessage(from, { text: `La moneda dice…\n${r}` }, { quoted: msg });
}

async function cmdDados(sock, msg, from, args) {
  let n = parseInt(args[0], 10);
  if (!Number.isFinite(n) || n < 1) n = 1;
  if (n > 10) n = 10;
  const rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6));
  const sum = rolls.reduce((a, b) => a + b, 0);
  await sock.sendMessage(from, {
    text:
      `🎲 *Dados* (×${n})\n\n` +
      rolls.map((v, i) => `Dado ${i + 1}: *${v}*`).join("\n") +
      (n > 1 ? `\n\nSuma: *${sum}*` : ""),
  }, { quoted: msg });
}

async function cmdExtrasMenu(sock, msg, from, usedPrefix) {
  const p = usedPrefix || "!";
  await sock.sendMessage(from, {
    text:
      `✨ *Menú Extras / Nuevos*\n\n` +
      `💬 \`${p}frase\` — Frase motivacional\n` +
      `🧭 \`${p}consejo\` — Consejo aleatorio\n` +
      `🧠 \`${p}curiosidad\` — Dato curioso\n` +
      `😂 \`${p}chiste\` — Chiste rápido\n` +
      `💘 \`${p}piropo [@user]\` — Piropo\n` +
      `💞 \`${p}parejadeldia\` — Pareja random del grupo\n` +
      `📊 \`${p}topmsg\` — Ranking de mensajes del grupo\n` +
      `🪙 \`${p}moneda\` — Cara o cruz\n` +
      `🎲 \`${p}dados [n]\` — Lanza 1–10 dados\n\n` +
      `*Medidores fijos* (marca a alguien):\n` +
      `\`${p}gay\` \`${p}lindo\` \`${p}feo\` \`${p}inteligente\`\n` +
      `\`${p}rico\` \`${p}pobre\` \`${p}sortudo\` \`${p}tonto\` \`${p}pro\` \`${p}noob\`\n\n` +
      `*Medidor libre (cualquier cosa al azar):*\n` +
      `\`${p}porcentaje\` / \`${p}rate\` / \`${p}cuanto\` / \`${p}medir\`\n` +
      `Uso: \`${p}porcentaje @user <cosa>\` o \`${p}porcentaje <cosa>\`\n` +
      `Ej: \`${p}porcentaje @juan otaku\` → «@juan es 73% otaku»\n` +
      `El % es *random* cada vez (0–100). Sirve para medir lo que quieras.\n`,
  }, { quoted: msg });
}

module.exports = {
  trackMessage,
  cmdFrase,
  cmdConsejo,
  cmdCuriosidad,
  cmdChiste,
  cmdPiropo,
  cmdMedidor,
  cmdPorcentajeLibre,
  cmdParejaDelDia,
  cmdTopMsg,
  cmdMoneda,
  cmdDados,
  cmdExtrasMenu,
};
