/**
 * plugins/esdeathfun.js
 * Comandos temáticos de Esdeath / Imperio:
 * !congelar / !freeze @user
 * !imperio  (estado / rango temático)
 * !juicio / !sentencia @user
 * !lealtad  (juramento al Imperio)
 * !fraseesdeath ya existe en esdeathExtra — aquí añadimos más interacción
 */
const fs = require("fs");
const path = require("path");

function bare(jid) {
  return String(jid || "").split("@")[0].replace(/\D/g, "");
}

function getMentionOrQuoted(msg, sender) {
  try {
    const ctx =
      msg?.message?.extendedTextMessage?.contextInfo ||
      msg?.message?.imageMessage?.contextInfo ||
      {};
    const mentions = ctx?.mentionedJid || [];
    if (mentions[0]) return mentions[0];
    if (ctx?.participant) return ctx.participant;
  } catch (_) {}
  return sender;
}

const FREEZE_LINES = [
  "❄ El aire se vuelve gélido… {user} ha sido *congelado* por orden de Esdeath.",
  "❄ *¡Congelación!* {user} queda atrapado en hielo eterno. El Imperio no perdona.",
  "❄ Esdeath alza la mano… y {user} se convierte en una estatua de hielo.",
  "❄ Temperatura crítica. {user} ha sido sellado en el frío del Imperio.",
  "❄ *Mahapadma.* {user} queda detenido en el tiempo. Qué patético.",
];

const JUDGMENT = [
  { verdict: "Culpable", sentence: "Congelación eterna", emoji: "❄️" },
  { verdict: "Culpable", sentence: "Servir al Imperio 100 años", emoji: "⚔️" },
  { verdict: "Inocente", sentence: "Libre… por ahora", emoji: "🕊️" },
  { verdict: "Culpable", sentence: "Exilio a las tierras heladas", emoji: "🏔️" },
  { verdict: "Dudoso", sentence: "Vigilancia permanente", emoji: "👁️" },
  { verdict: "Culpable", sentence: "Duelo a muerte con un General", emoji: "🗡️" },
  { verdict: "Inocente", sentence: "Perdón imperial (único)", emoji: "👑" },
  { verdict: "Culpable", sentence: "Trabajo forzado en la economía del bot", emoji: "💰" },
];

const RANKS = [
  { min: 0, name: "Recluta", emoji: "🪖" },
  { min: 5, name: "Soldado", emoji: "⚔️" },
  { min: 15, name: "Cabo", emoji: "🛡️" },
  { min: 30, name: "Sargento", emoji: "🎖️" },
  { min: 50, name: "Teniente", emoji: "🔱" },
  { min: 80, name: "Capitán", emoji: "⚜️" },
  { min: 120, name: "General", emoji: "👑" },
  { min: 200, name: "Brazo Derecho de Esdeath", emoji: "❄️" },
];

function rankForLevel(level) {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (level >= r.min) current = r;
  }
  return current;
}

function tryGetLevel(userId) {
  try {
    const leveling = require("../lib/leveling");
    if (typeof leveling.getUser === "function") {
      const u = leveling.getUser(userId);
      return u?.level || u?.lvl || 1;
    }
  } catch (_) {}
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
    const p = path.join(dataDir, "leveling.json");
    if (fs.existsSync(p)) {
      const db = JSON.parse(fs.readFileSync(p, "utf8"));
      const b = bare(userId);
      const entry = db[userId] || db[b];
      if (entry) return entry.level || entry.lvl || 1;
    }
  } catch (_) {}
  return 1;
}

module.exports = {
  description: "Comandos temáticos del Imperio: congelar, juicio, lealtad, rango imperio",
  name: [
    // v2.6.225: !congelar/!freeze/!rangoimperio los registra antes
    // esdeathExtra.js (es la versión que siempre respondió); aquí se quitan
    // para que no haya duplicados ni el aviso en consola al arrancar.
    "ice",
    "juicio", "sentencia", "juzgar",
    "lealtad", "juramento",
    "imperio",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command, msg, sender, from } = ctx;
    const cmd = String(command || "").toLowerCase();

    // ── Congelar ───────────────────────────────────────────────
    if (["congelar", "freeze", "ice"].includes(cmd)) {
      const target = getMentionOrQuoted(msg, null);
      if (!target || target === sender) {
        await reply({
          text:
            `❄ *Congelación*\n` +
            `Uso: *${usedPrefix}${command} @usuario*\n` +
            `o responde al mensaje de alguien.`,
        });
        return;
      }
      await react("❄");
      const line = FREEZE_LINES[Math.floor(Math.random() * FREEZE_LINES.length)].replace(
        "{user}",
        `@${bare(target)}`
      );
      await reply({
        text:
          `${line}\n\n` +
          `_«Los débiles no merecen compasión.» — Esdeath_`,
        mentions: [target],
      });
      return;
    }

    // ── Juicio ─────────────────────────────────────────────────
    if (["juicio", "sentencia", "juzgar"].includes(cmd)) {
      const target = getMentionOrQuoted(msg, sender);
      const j = JUDGMENT[Math.floor(Math.random() * JUDGMENT.length)];
      await react("⚖️");
      await reply({
        text:
          `⚖️ *Tribunal del Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `👤 Acusado: @${bare(target)}\n` +
          `${j.emoji} Veredicto: *${j.verdict}*\n` +
          `📜 Sentencia: *${j.sentence}*\n\n` +
          `_Firmado: General Esdeath_`,
        mentions: [target],
      });
      return;
    }

    // ── Lealtad ────────────────────────────────────────────────
    if (["lealtad", "juramento"].includes(cmd)) {
      await react("⚔️");
      await reply({
        text:
          `⚔️ *Juramento al Imperio*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `@${bare(sender)} jura lealtad eterna a *Esdeath* y al Imperio.\n\n` +
          `«En la fuerza se encuentra la justicia.\n` +
          `Los débiles serán aplastados.\n` +
          `Solo los fuertes merecen vivir.»\n\n` +
          `❄ *Juramento aceptado.* Bienvenido, soldado.`,
        mentions: [sender],
      });
      return;
    }

    // ── Imperio / rango ────────────────────────────────────────
    if (["imperio", "rangoimperio"].includes(cmd)) {
      const target = getMentionOrQuoted(msg, sender);
      const level = tryGetLevel(target);
      const rank = rankForLevel(level);
      const next = RANKS.find((r) => r.min > level);
      await react("👑");
      await reply({
        text:
          `👑 *Imperio de Esdeath*\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `👤 @${bare(target)}\n` +
          `${rank.emoji} Rango: *${rank.name}*\n` +
          `⭐ Nivel: *${level}*\n` +
          (next
            ? `📈 Siguiente: *${next.name}* (nivel ${next.min})\n`
            : `❄️ Has alcanzado el rango máximo del Imperio.\n`) +
          `\n_«Solo los fuertes ascienden.»_`,
        mentions: [target],
      });
      return;
    }
  },
};
