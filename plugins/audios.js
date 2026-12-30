/**
 * plugins/audios.js — Audios automáticos por palabra clave (v2.6.206)
 *  !audios on|off      → enciende/apaga los audios en este chat (admins en grupos)
 *  !audios             → estado actual
 *  !menuaudios         → lista de palabras clave que disparan un audio
 *  !audios reload      → recarga audios.json (owners)
 * Si alguien escribe una palabra clave (sin comando), el bot manda el audio.
 * Apagados por defecto en grupos y privado (v2.6.210); se encienden con !audios on.
 * La lista está en audios.json (raíz del bot) y se recarga sola al editarla.
 */
const db = require("../db");
const audios = require("../lib/audios");

const MENU_NAMES = new Set(["menuaudios", "menuaudio", "listaaudios", "audioslista", "menuadios"]);

async function menu(ctx) {
  const { reply, usedPrefix, settings } = ctx;
  const list = audios.getAudios();
  if (!Array.isArray(list) || !list.length) return reply({ text: "❄ No hay audios registrados todavía." });
  const botName = settings?.bot?.name || "Esdeath";
  let body = `🎧 *Audios de ${botName}*\n`;
  body += `› El bot los suelta al detectar la palabra en el chat.\n`;
  body += `› Apágalos con *${usedPrefix}audios off* · Enciéndelos con *${usedPrefix}audios on*\n\n`;
  let i = 1;
  for (const entry of list) {
    const kw = (entry.keywords || []).map((k) => `*${k}*`).join(" · ");
    if (!kw) continue;
    body += `${i}. ${kw}\n`;
    i++;
  }
  body += `\n_Total: *${i - 1}* audios._`;
  return reply({ text: body });
}

async function toggle(ctx) {
  const { from, args, reply, usedPrefix, command, isOwner } = ctx;
  // Desde la IA el ctx no trae isGroup: se deduce del JID.
  const isGroup = typeof ctx.isGroup === "boolean" ? ctx.isGroup : String(from || "").endsWith("@g.us");
  const opt = String(args[0] || "").toLowerCase();

  if (opt === "reload" || opt === "recargar") {
    if (!isOwner) return reply({ text: "Este subcomando es solo para owners." });
    audios.reloadAudios();
    return reply({ text: `🔄 audios.json recargado: *${audios.getAudios().length}* audios.` });
  }

  const cfg = db.getSettings(from) || {};
  const isOn = audios.audiosOn(cfg, isGroup);
  const wantsOn = ["on", "enable", "activar", "encender"].includes(opt);
  const wantsOff = ["off", "disable", "desactivar", "apagar"].includes(opt);

  if (!wantsOn && !wantsOff) {
    return reply({
      text:
        `Usa: *${usedPrefix}${command} on* ó *${usedPrefix}${command} off*\n` +
        `> Estado actual: ${isOn ? "Activado ✅" : "Desactivado ❌"}\n` +
        `> Lista: *${usedPrefix}menuaudios*`,
    });
  }

  // En grupos solo admins / owners; en privado cada quien decide su chat.
  if (isGroup) {
    let ok = Boolean(isOwner);
    if (!ok && typeof ctx.isAdmin === "function") {
      try { ok = Boolean(await ctx.isAdmin()); } catch (_) { ok = false; }
    }
    if (!ok) return reply({ text: "❌ Solo los admins pueden usar este comando." });
  }

  if (wantsOn) {
    if (isOn) return reply({ text: "☆彡 Los *audios* ya estaban activados en este chat." });
    db.setSettings(from, "audios", true);
    return reply({ text: `🎧 *Audios activados.* Mira las palabras con *${usedPrefix}menuaudios*.` });
  }
  if (!isOn) return reply({ text: "☆彡 Los *audios* ya estaban desactivados en este chat." });
  db.setSettings(from, "audios", false);
  return reply({ text: `🔇 *Audios desactivados* en este chat. Reactivar: *${usedPrefix}audios on*` });
}

module.exports = {
  name: ["audios", "audio", "menuaudios", "menuaudio", "listaaudios", "audioslista", "menuadios"],
  description: "Audios automáticos por palabra clave (on/off y lista)",
  ownerOnly: false,
  async run(ctx) {
    if (MENU_NAMES.has(String(ctx.command || "").toLowerCase())) return menu(ctx);
    return toggle(ctx);
  },
};
