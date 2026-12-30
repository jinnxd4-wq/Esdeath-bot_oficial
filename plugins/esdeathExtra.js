/**
 * plugins/esdeathExtra.js
 * Comandos temáticos de Esdeath:
 * !fraseesdeath / !esdeathquote
 * !freeze @user
 * !empire / !rangoimperio  (basado en nivel si existe)
 * !general @user  (ficha militar broma)
 */
const path = require("path");
const fs = require("fs");

const ESDEATH_QUOTES = [
  "El poder lo es todo. Sin él, no eres nada.",
  "Solo los fuertes merecen sobrevivir.",
  "El amor… es una emoción que debilita. Y aun así, me atrapó.",
  "Congelaré todo lo que se interponga en mi camino.",
  "La batalla es el único lugar donde me siento viva.",
  "Si quieres algo, tómalo. Esa es la ley de los fuertes.",
  "No necesito un ejército. Yo soy el ejército.",
  "El Imperio no perdona a los débiles… y yo tampoco.",
  "La vida es una cacería. Yo soy la depredadora.",
  "Puedes odiarme. Eso no cambiará tu destino.",
  "Tatsumi… eres la única debilidad que me permití.",
  "El hielo no tiene compasión. Yo tampoco.",
  "Cuando todo se congele, solo quedará mi voluntad.",
  "La justicia de los débiles no es más que un lamento.",
  "Si el mundo se opone a mí, congelaré el mundo.",
];

const FREEZE_LINES = [
  "❄ *{user}* ha sido congelado por orden de la General Esdeath.",
  "❄ El tiempo se detiene alrededor de *{user}*. No puede moverse…",
  "❄ *{user}* quedó atrapado en una prisión de hielo eterno.",
  "❄ Esdeath alza la mano… y *{user}* se convierte en estatua de hielo.",
  "❄ *{user}* tiembla… demasiado tarde. Ya es hielo.",
];

const RANKS = [
  { min: 1, name: "Recluta del Imperio", emoji: "🪖" },
  { min: 5, name: "Soldado de Hielo", emoji: "❄️" },
  { min: 10, name: "Cabo de la Jaegers", emoji: "⚔️" },
  { min: 20, name: "Teniente Imperial", emoji: "🛡️" },
  { min: 35, name: "Capitán de Esquadrón", emoji: "🎖️" },
  { min: 50, name: "Comandante de Élite", emoji: "👑" },
  { min: 75, name: "General de División", emoji: "🧊" },
  { min: 100, name: "Mano Derecha de Esdeath", emoji: "💙" },
  { min: 150, name: "Leyenda del Imperio", emoji: "🌟" },
  { min: 200, name: "Igual a Esdeath", emoji: "❄️👑" },
];

function getRank(level) {
  let rank = RANKS[0];
  for (const r of RANKS) {
    if (level >= r.min) rank = r;
  }
  return rank;
}

function tryGetLevel(userId) {
  try {
    const leveling = require("../lib/leveling");
    if (typeof leveling.getUser === "function") {
      const u = leveling.getUser(userId);
      return u?.level || u?.lvl || 1;
    }
    if (typeof leveling.getLevel === "function") {
      return leveling.getLevel(userId) || 1;
    }
  } catch (_) {}
  // Fallback: DATA_DIR/leveling.json
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
    const p = path.join(dataDir, "leveling.json");
    if (fs.existsSync(p)) {
      const db = JSON.parse(fs.readFileSync(p, "utf8"));
      const bare = String(userId).replace(/@.*/, "").replace(/\D/g, "");
      const entry = db[userId] || db[bare] || Object.values(db).find(
        (x) => x && (x.id === userId || x.id === bare)
      );
      if (entry) return entry.level || entry.lvl || 1;
    }
  } catch (_) {}
  return 1 + Math.floor(Math.random() * 15);
}

module.exports = {
  name: [
    "fraseesdeath",
    "esdeathquote",
    "quoteesdeath",
    "freeze",
    "congelar",
    "empire",
    "rangoimperio",
    "rango",
    "general",
    "ficha",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command, msg, sender, from } = ctx;
    const cmd = String(command).toLowerCase();

    // ── Frases de Esdeath ────────────────────────────────
    if (["fraseesdeath", "esdeathquote", "quoteesdeath"].includes(cmd)) {
      await react("❄️");
      const q = ESDEATH_QUOTES[Math.floor(Math.random() * ESDEATH_QUOTES.length)];
      await reply({
        text:
          `❄️ *Esdeath — General del Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `_"${q}"_`,
      });
      return;
    }

    // ── Freeze ───────────────────────────────────────────
    if (["freeze", "congelar"].includes(cmd)) {
      const target =
        require("../lib/msgContext").getContextInfo(msg)?.mentionedJid?.[0] ||
        require("../lib/msgContext").getContextInfo(msg)?.participant ||
        null;
      if (!target) {
        await reply({
          text: `❄ Menciona a alguien: *${usedPrefix}${command} @usuario*`,
        });
        return;
      }
      await react("🧊");
      const line = FREEZE_LINES[Math.floor(Math.random() * FREEZE_LINES.length)];
      const tag = `@${String(target).split("@")[0]}`;
      await reply({
        text: line.replace("{user}", tag),
        mentions: [target],
      });
      return;
    }

    // ── Empire rank ──────────────────────────────────────
    if (["empire", "rangoimperio", "rango"].includes(cmd)) {
      const target =
        require("../lib/msgContext").getContextInfo(msg)?.mentionedJid?.[0] ||
        sender;
      await react("🎖️");
      const level = tryGetLevel(target);
      const rank = getRank(level);
      const next = RANKS.find((r) => r.min > level);
      await reply({
        text:
          `❄️ *Rango del Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `👤 @${String(target).split("@")[0]}\n` +
          `${rank.emoji} *${rank.name}*\n` +
          `📊 Nivel: *${level}*\n` +
          (next
            ? `⬆️ Siguiente: ${next.name} (nv. ${next.min})`
            : `🌟 Has alcanzado el rango máximo.`),
        mentions: [target],
      });
      return;
    }

    // ── Ficha militar (!general) ─────────────────────────
    if (["general", "ficha"].includes(cmd)) {
      const target =
        require("../lib/msgContext").getContextInfo(msg)?.mentionedJid?.[0] ||
        sender;
      await react("🪖");
      const level = tryGetLevel(target);
      const rank = getRank(level);
      const force = 40 + (level * 3) + Math.floor(Math.random() * 20);
      const ice = 30 + (level * 2) + Math.floor(Math.random() * 25);
      const loyalty = 50 + Math.floor(Math.random() * 50);
      await reply({
        text:
          `❄️ *Ficha Militar — Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `👤 Soldado: @${String(target).split("@")[0]}\n` +
          `${rank.emoji} Rango: *${rank.name}*\n` +
          `📊 Nivel: *${level}*\n` +
          `⚔️ Fuerza de combate: *${Math.min(99, force)}*\n` +
          `🧊 Afinidad con el hielo: *${Math.min(99, ice)}*\n` +
          `💙 Lealtad a Esdeath: *${loyalty}%*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `_Sellado por la General del Imperio_`,
        mentions: [target],
      });
      return;
    }
  },
};
