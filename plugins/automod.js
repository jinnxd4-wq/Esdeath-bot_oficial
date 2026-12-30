/**
 * plugins/automod.js — Moderación automática (solo admins)
 *  !antispam on|off|status|limite <n>      → expulsa tras 3 avisos por flood
 *  !antipalabras on|off|add|del|list       → borra mensajes con palabras prohibidas
 *  !unwarn @user                           → quita la última advertencia
 *  !resetwarns [@user]                     → borra todas las advertencias
 */
const db = require("../db");
const H = require("../lib/plusHelpers");
const automod = require("../lib/automod");

const onOff = (v) => (v ? "✅ activado" : "❌ desactivado");

async function antispam(ctx) {
  if (!(await H.adminOnly(ctx))) return;
  const { from, args, usedPrefix, command, reply } = ctx;
  const cfg = db.getSettings(from) || {};
  const sub = String(args[0] || "").toLowerCase();

  if (sub === "on" || sub === "activar") {
    db.setSettings(from, "antiSpam", true);
    return reply({ text: `🛡️ *Antispam activado*\nLímite: ${cfg.spamMax || automod.DEFAULT_MAX} mensajes en ${cfg.spamWindowSec || automod.DEFAULT_WINDOW_SEC}s.\n3 avisos = expulsión (si soy admin). Admins y owner están exentos.` });
  }
  if (sub === "off" || sub === "desactivar") {
    db.setSettings(from, "antiSpam", false);
    return reply({ text: "🛡️ Antispam *desactivado*." });
  }
  if (sub === "limite" || sub === "limit") {
    const n = parseInt(args[1], 10);
    const secs = parseInt(args[2], 10);
    if (!n || n < 3 || n > 30) return reply({ text: `Uso: *${usedPrefix}${command} limite <3-30> [segundos 3-60]*\nEj: ${usedPrefix}${command} limite 8 10` });
    db.setSettings(from, "spamMax", n);
    if (secs >= 3 && secs <= 60) db.setSettings(from, "spamWindowSec", secs);
    const c2 = db.getSettings(from) || {};
    return reply({ text: `🛡️ Límite: *${c2.spamMax}* mensajes en *${c2.spamWindowSec || automod.DEFAULT_WINDOW_SEC}s*.` });
  }
  return reply({
    text:
      `🛡️ *Antispam:* ${onOff(cfg.antiSpam)}\n` +
      `Límite: ${cfg.spamMax || automod.DEFAULT_MAX} mensajes en ${cfg.spamWindowSec || automod.DEFAULT_WINDOW_SEC}s\n\n` +
      `• *${usedPrefix}${command} on* / *off*\n• *${usedPrefix}${command} limite <n> [seg]*`,
  });
}

async function antipalabras(ctx) {
  if (!(await H.adminOnly(ctx))) return;
  const { from, args, usedPrefix, command, reply } = ctx;
  const cfg = db.getSettings(from) || {};
  const list = Array.isArray(cfg.badWords) ? [...cfg.badWords] : [];
  const sub = String(args[0] || "").toLowerCase();
  const word = args.slice(1).join(" ").trim().toLowerCase();

  if (sub === "on" || sub === "activar") {
    db.setSettings(from, "antiBadWords", true);
    return reply({ text: `🚫 *Filtro de palabras activado* (${list.length} palabra(s)).\nNecesito ser admin para borrar mensajes.${list.length ? "" : `\nAñade palabras con *${usedPrefix}${command} add <palabra>*`}` });
  }
  if (sub === "off" || sub === "desactivar") {
    db.setSettings(from, "antiBadWords", false);
    return reply({ text: "🚫 Filtro de palabras *desactivado*." });
  }
  if (sub === "add" || sub === "agregar" || sub === "+") {
    if (!word) return reply({ text: `Uso: *${usedPrefix}${command} add <palabra o frase>*` });
    if (word.length > 40) return reply({ text: "❌ Máximo 40 caracteres." });
    if (list.includes(word)) return reply({ text: "Esa palabra ya está en la lista." });
    if (list.length >= 100) return reply({ text: "❌ Máximo 100 palabras por grupo." });
    list.push(word);
    db.setSettings(from, "badWords", list);
    return reply({ text: `✅ Añadida: *${word}* (${list.length} en total).` });
  }
  if (sub === "del" || sub === "quitar" || sub === "-") {
    const i = list.indexOf(word);
    if (i < 0) return reply({ text: "Esa palabra no está en la lista." });
    list.splice(i, 1);
    db.setSettings(from, "badWords", list);
    return reply({ text: `🗑️ Quitada: *${word}*.` });
  }
  if (sub === "list" || sub === "lista") {
    return reply({ text: list.length ? `🚫 *Palabras prohibidas* (${list.length}):\n${list.map((w) => `• ${w}`).join("\n")}` : "No hay palabras en la lista." });
  }
  return reply({
    text:
      `🚫 *Filtro de palabras:* ${onOff(cfg.antiBadWords)} · ${list.length} palabra(s)\n\n` +
      `• *${usedPrefix}${command} on* / *off*\n• *${usedPrefix}${command} add <palabra>*\n` +
      `• *${usedPrefix}${command} del <palabra>*\n• *${usedPrefix}${command} list*`,
  });
}

async function unwarn(ctx) {
  if (!(await H.adminOnly(ctx))) return;
  const { from, msg, usedPrefix, command, reply, sock } = ctx;
  const target = H.targetOf(msg);
  if (!target) return reply({ text: `Menciona o responde al mensaje de la persona.\nEj: *${usedPrefix}${command} @usuario*` });
  const warnings = { ...((db.getSettings(from) || {}).warnings || {}) };
  const mine = [...(warnings[target] || [])];
  if (!mine.length) return sock.sendMessage(from, { text: `${H.tag(target)} no tiene advertencias.`, mentions: [target] }, { quoted: msg });
  mine.shift(); // la más reciente está primero
  if (mine.length) warnings[target] = mine; else delete warnings[target];
  db.setSettings(from, "warnings", warnings);
  return sock.sendMessage(from, { text: `✅ Se quitó una advertencia a ${H.tag(target)}. Le quedan *${mine.length}*.`, mentions: [target] }, { quoted: msg });
}

async function resetwarns(ctx) {
  if (!(await H.adminOnly(ctx))) return;
  const { from, msg, args, reply, sock } = ctx;
  const target = H.targetOf(msg);
  const warnings = { ...((db.getSettings(from) || {}).warnings || {}) };
  if (!target) {
    if (String(args[0] || "").toLowerCase() !== "todos") {
      return reply({ text: `Menciona a alguien para limpiar sus advertencias, o usa *${ctx.usedPrefix}${ctx.command} todos* para limpiar a todo el grupo.` });
    }
    const n = Object.keys(warnings).length;
    db.setSettings(from, "warnings", {});
    return reply({ text: `🧹 Advertencias borradas para *${n}* miembro(s).` });
  }
  delete warnings[target];
  db.setSettings(from, "warnings", warnings);
  return sock.sendMessage(from, { text: `🧹 Advertencias de ${H.tag(target)} borradas.`, mentions: [target] }, { quoted: msg });
}

const HANDLERS = {
  antispam, antiflood: antispam,
  antipalabras, badwords: antipalabras, antiinsultos: antipalabras,
  unwarn, quitarwarn: unwarn,
  resetwarns, limpiarwarns: resetwarns,
};

module.exports = {
  name: Object.keys(HANDLERS),
  ownerOnly: false,
  async run(ctx) {
    const h = HANDLERS[String(ctx.command || "").toLowerCase()];
    if (h) await h(ctx);
  },
};
