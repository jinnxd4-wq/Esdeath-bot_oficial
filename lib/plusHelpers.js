// lib/plusHelpers.js — utilidades comunes de los plugins "plus"
"use strict";

const isGroupJid = (jid) => String(jid || "").endsWith("@g.us");
const tag = (jid) => `@${String(jid || "").split("@")[0].split(":")[0]}`;
const fmt = (n) => Math.floor(Number(n) || 0).toLocaleString("en-US");
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Texto sin tildes, minúsculas y sin signos (para comparar respuestas). */
function plain(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ]+/g, "");
}

/** Primer contextInfo de un mensaje (menciones / citado). */
function ctxInfo(msg) {
  const m = (msg && msg.message) || {};
  for (const v of Object.values(m)) {
    if (v && typeof v === "object" && v.contextInfo) return v.contextInfo;
  }
  return null;
}

/** @mención o autor del mensaje citado. */
function targetOf(msg) {
  const ci = ctxInfo(msg);
  return (ci && ((ci.mentionedJid && ci.mentionedJid[0]) || ci.participant)) || null;
}

/** Economía: usa la del contexto del plugin o, si no viene (ruta IA), la del módulo. */
function getEconomy(ctx) {
  return ctx.economy || require("../economy");
}

/** Carga la cuenta de economía del remitente: { db, u, save }. */
function ecoOf(ctx, jid) {
  const economy = getEconomy(ctx);
  const db = economy.loadEconomy();
  const u = economy.getEcoUser(db, jid || ctx.sender);
  return { db, u, save: () => economy.saveEconomy(db), economy };
}

/** Comprueba admin del grupo (o owner). Responde y devuelve false si no. */
async function adminOnly(ctx) {
  if (!isGroupJid(ctx.from)) {
    await ctx.reply({ text: "❌ Este comando solo funciona en grupos." });
    return false;
  }
  let ok = Boolean(ctx.isOwner);
  if (!ok && typeof ctx.isAdmin === "function") {
    try { ok = Boolean(await ctx.isAdmin()); } catch (_) { ok = false; }
  }
  if (!ok) await ctx.reply({ text: "❌ Solo los admins del grupo pueden usar esto." });
  return ok;
}

/** "1h30m", "90s", "5m", "2h" → milisegundos (null si no es válido). */
function parseDuration(text) {
  const s = String(text || "").toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  const re = /(\d+(?:[.,]\d+)?)(d|h|m|s)/g;
  let total = 0, used = 0, m;
  const mult = { d: 864e5, h: 36e5, m: 6e4, s: 1e3 };
  while ((m = re.exec(s))) {
    total += parseFloat(m[1].replace(",", ".")) * mult[m[2]];
    used += m[0].length;
  }
  if (!total || used !== s.length) return null;
  return Math.round(total);
}

/** ms → "1h 05m 03s" */
function fmtDuration(ms) {
  let s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m || h || d) parts.push(`${String(m).padStart(h || d ? 2 : 1, "0")}m`);
  parts.push(`${String(s).padStart(m || h || d ? 2 : 1, "0")}s`);
  return parts.join(" ");
}

module.exports = {
  isGroupJid, tag, fmt, rand, pick, plain, ctxInfo, targetOf,
  getEconomy, ecoOf, adminOnly, parseDuration, fmtDuration,
};
