/**
 * plugins/rates.js
 * Comandos de porcentaje "medidor" (deterministas por usuario).
 * !inteligente @user, !rico, !lindo, !fuerte, !cringe, etc.
 */
function ratePercent(a, b, salt = "") {
  return Math.floor(Math.random() * 101);
}
function rateBar(pct) {
  const filled = Math.round(pct / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled) + ` ${pct}%`;
}
function verdict(pct) {
  if (pct >= 90) return "Nivel Imperio.";
  if (pct >= 70) return "Notable.";
  if (pct >= 40) return "Aceptable… apenas.";
  if (pct >= 15) return "Patético.";
  return "Congélate de vergüenza.";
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
function bare(jid) {
  return String(jid || "").split("@")[0];
}

/** cmd -> { emoji, label, salt } */
const RATES = {
  inteligente: { emoji: "🧠", label: "inteligente", salt: "iq" },
  iq: { emoji: "🧠", label: "de IQ", salt: "iq" },
  tonto: { emoji: "🤡", label: "tonto", salt: "tonto" },
  estupido: { emoji: "🤡", label: "estúpido", salt: "tonto" },
  rico: { emoji: "💰", label: "rico", salt: "rico" },
  pobre: { emoji: "🥲", label: "pobre", salt: "pobre" },
  lindo: { emoji: "✨", label: "lindo/a", salt: "lindo" },
  linda: { emoji: "✨", label: "linda", salt: "lindo" },
  bello: { emoji: "💎", label: "bello/a", salt: "bello" },
  feo: { emoji: "🙈", label: "feo/a", salt: "feo" },
  fuerte: { emoji: "💪", label: "fuerte", salt: "fuerte" },
  debil: { emoji: "🫠", label: "débil", salt: "debil" },
  cringe: { emoji: "😬", label: "cringe", salt: "cringe" },
  based: { emoji: "🗿", label: "based", salt: "based" },
  simp: { emoji: "🥺", label: "simp", salt: "simp" },
  basedrate: { emoji: "🗿", label: "based", salt: "based" },
  cool: { emoji: "😎", label: "cool", salt: "cool" },
  coolrate: { emoji: "😎", label: "cool", salt: "cool" },
  sexy: { emoji: "🔥", label: "sexy", salt: "sexy" },
  sexyrate: { emoji: "🔥", label: "sexy", salt: "sexy" },
  raro: { emoji: "🛸", label: "raro/a", salt: "raro" },
  weird: { emoji: "🛸", label: "raro/a", salt: "raro" },
  suerte: { emoji: "🍀", label: "suerte", salt: "suerte" },
  luck: { emoji: "🍀", label: "suerte", salt: "suerte" },
  karma: { emoji: "☯️", label: "karma bueno", salt: "karma" },
  maldad: { emoji: "😈", label: "malvado/a", salt: "maldad" },
  evil: { emoji: "😈", label: "malvado/a", salt: "maldad" },
  angel: { emoji: "😇", label: "angelical", salt: "angel" },
  diablo: { emoji: "👿", label: "diabólico/a", salt: "diablo" },
  heroico: { emoji: "🦸", label: "heroico/a", salt: "hero" },
  villano: { emoji: "🦹", label: "villano/a", salt: "villano" },
  epico: { emoji: "⚡", label: "épico/a", salt: "epico" },
  fail: { emoji: "💀", label: "fail", salt: "fail" },
  pro: { emoji: "🏆", label: "pro", salt: "pro" },
  noob: { emoji: "🍼", label: "noob", salt: "noob" },
  gamer: { emoji: "🎮", label: "gamer", salt: "gamer" },
  otaku: { emoji: "🎌", label: "otaku", salt: "otaku" },
  weeb: { emoji: "🎌", label: "weeb", salt: "otaku" },
  femboy: { emoji: "🎀", label: "femboy", salt: "femboy" },
  sigma: { emoji: "🐺", label: "sigma", salt: "sigma" },
  alpha: { emoji: "🦁", label: "alpha", salt: "alpha" },
  beta: { emoji: "🐑", label: "beta", salt: "beta" },
  rizz: { emoji: "💫", label: "rizz", salt: "rizz" },
  charisma: { emoji: "✨", label: "carisma", salt: "rizz" },
  carisma: { emoji: "✨", label: "carisma", salt: "rizz" },
  humor: { emoji: "😂", label: "gracioso/a", salt: "humor" },
  gracioso: { emoji: "😂", label: "gracioso/a", salt: "humor" },
  triste: { emoji: "😢", label: "triste", salt: "triste" },
  feliz: { emoji: "😄", label: "feliz", salt: "feliz" },
  dormilon: { emoji: "😴", label: "dormilón/a", salt: "sleep" },
  vago: { emoji: "🛋️", label: "vago/a", salt: "vago" },
  trabajador: { emoji: "💼", label: "trabajador/a", salt: "work" },
  mentiroso: { emoji: "🤥", label: "mentiroso/a", salt: "lie" },
  leal: { emoji: "🤝", label: "leal", salt: "leal" },
  traidor: { emoji: "🗡️", label: "traidor/a", salt: "traidor" },
  valiente: { emoji: "🦁", label: "valiente", salt: "brave" },
  cobarde: { emoji: "🐔", label: "cobarde", salt: "cobarde" },
  romantico: { emoji: "💘", label: "romántico/a", salt: "romance" },
  toxico: { emoji: "☠️", label: "tóxico/a", salt: "toxic" },
  toxic: { emoji: "☠️", label: "tóxico/a", salt: "toxic" },
  sus: { emoji: "📮", label: "sus", salt: "sus" },
  impostor: { emoji: "🔴", label: "impostor", salt: "sus" },
  maincharacter: { emoji: "🎬", label: "protagonista", salt: "mc" },
  protagonista: { emoji: "🎬", label: "protagonista", salt: "mc" },
  npc: { emoji: "🤖", label: "NPC", salt: "npc" },
  congelado: { emoji: "❄️", label: "congelado por Esdeath", salt: "freeze" },
  imperio: { emoji: "👑", label: "leal al Imperio", salt: "imperio" },
  esdeathrate: { emoji: "❄️", label: "aprobado por Esdeath", salt: "esdeath" },
  force: { emoji: "⚔️", label: "fuerza de combate", salt: "force" },
  poder: { emoji: "⚔️", label: "poder", salt: "force" },
  suertehoy: { emoji: "🔮", label: "suerte de hoy", salt: "todayluck" },
  energia: { emoji: "⚡", label: "energía", salt: "energy" },
  aura: { emoji: "🌌", label: "aura", salt: "aura" },
  drip: { emoji: "🧥", label: "drip", salt: "drip" },
  estilo: { emoji: "🧥", label: "estilo", salt: "drip" },
  cocina: { emoji: "👨‍🍳", label: "buen cocinero/a", salt: "cook" },
  canta: { emoji: "🎤", label: "buen cantante", salt: "sing" },
  baila: { emoji: "💃", label: "buen bailarín/a", salt: "dance" },
  dibuja: { emoji: "🎨", label: "buen dibujante", salt: "draw" },
  programador: { emoji: "💻", label: "programador/a", salt: "code" },
  coder: { emoji: "💻", label: "coder", salt: "code" },
  math: { emoji: "📐", label: "matemático/a", salt: "math" },
  mates: { emoji: "📐", label: "bueno en mates", salt: "math" },
  sortudo: { emoji: "🎰", label: "suerte en apuestas", salt: "gamble" },
  pelea: { emoji: "🥊", label: "buen luchador/a", salt: "fight" },
  paquete: { emoji: "📏", label: "… ehem", salt: "pkg" },
  height: { emoji: "📏", label: "altura épica", salt: "height" },
  alta: { emoji: "📏", label: "alto/a", salt: "height" },
};

module.exports = {
  name: Object.keys(RATES),
  description: "Medidor de porcentaje fijo por usuario (inteligente, sigma, rizz, aura, rico...)",
  ownerOnly: false,
  async run(ctx) {
    const { command, msg, sender, reply, react } = ctx;
    const cfg = RATES[String(command || "").toLowerCase()];
    if (!cfg) {
      await reply({ text: "❄ Medidor no encontrado." });
      return;
    }
    const target = getTarget(msg, sender);
    const pct = ratePercent(target, cfg.salt, cfg.salt);
    await react(cfg.emoji);
    await reply({
      text:
        `${cfg.emoji} *Medidor del Imperio*\n` +
        `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
        `@${bare(target)} es *${pct}%* ${cfg.label}\n` +
        `${rateBar(pct)}\n` +
        `_${verdict(pct)}_`,
      mentions: [target],
    });
  },
};
