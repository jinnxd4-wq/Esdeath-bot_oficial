"use strict";
// v2.6.188 · Hot-reload sin reiniciar. v2.6.187 · Reglas configurables seguras para CUALQUIER comando.
// Jinn pide en lenguaje natural («haz que !play solo funcione en grupo»)
// y la IA aplica una regla determinista, sin reescribir código de
// producción. Copia previa + escritura atómica + rollback si la
// validación falla. Nunca toca claves, sesiones ni data/ ajena:
// solo data/command-rules.json (creado en runtime, no va en zips).
const fs = require("fs");
const path = require("path");
const DEFAULT_FILE = path.join(__dirname, "..", "data", "command-rules.json");
const _cooldowns = new Map();

function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }

/** Traduce el spec en lenguaje natural a una regla, o null si no es
 *  una regla segura conocida (entonces va al flujo de código con
 *  confirmación, nunca se aplica solo). */
function parseRuleSpec(spec) {
  const t = norm(spec);
  if (!t.trim()) return null;
  if (/(quita|elimina|borra|restablece|resetea).*(regla|restriccion|limite)|vuelve a la normalidad|como estaba antes/.test(t)) return { clear: true };
  const rule = {};
  if (/solo (?:funcione |funciona |se pueda usar )?en (el )?grupo|no funcione en privado|no se pueda usar en privado/.test(t)) rule.groupOnly = true;
  if (/solo (?:funcione |funciona |se pueda usar )?en privado|no funcione en (el )?grupo|no se pueda usar en (el )?grupo/.test(t)) rule.privateOnly = true;
  if (/solo (yo|jinn|el owner|para mi)\b|solo lo pueda usar (yo|jinn)/.test(t)) rule.ownerOnly = true;
  if (/solo (los )?admin|solo administradores/.test(t)) rule.adminOnly = true;
  if (/^(desactiva|apaga|bloquea)\b|que no funcione(?! en)|no se pueda usar(?! en)|desactivado/.test(t) && !rule.groupOnly && !rule.privateOnly) rule.disabled = true;
  if (/^(activa|enciende|desbloquea)\b|vuelve a funcionar/.test(t)) rule.disabled = false;
  let m = t.match(/(?:espera|espere|cooldown|enfriamiento|cada|entre usos? de?)\s*(\d+)\s*(segundos?|minutos?|horas?)/);
  if (m) { const n = +m[1]; rule.cooldownSec = m[2].startsWith("hora") ? n * 3600 : m[2].startsWith("min") ? n * 60 : n; }
  m = t.match(/(?:al menos|minimo|necesita|requiere)\s*(\d+)\s*(argumentos?|palabras?)/);
  if (m) rule.minArgs = +m[1];
  if (/(mencionar|etiquetar) (a )?(un |al )?usuario|requiere mencion|con mencion/.test(t)) rule.requiresTarget = true;
  m = t.match(/(?:desconectado|inactivo|afk|sin actividad)(?:\s+mas de|\s+por mas de|\s+durante)?\s*(\d+)\s*(minutos?|horas?)/)
    || t.match(/(\d+)\s*(minutos?|horas?)\s*(?:desconectado|inactivo|afk)/);
  if (m) rule.targetInactiveMin = m[2].startsWith("hora") ? +m[1] * 60 : +m[1];
  return Object.keys(rule).length ? rule : null;
}

function describe(name, rule) {
  if (!rule || rule.clear) return `*!${name}* volvió a la normalidad (sin reglas).`;
  const parts = [];
  if (rule.disabled === true) parts.push("desactivado");
  if (rule.disabled === false) parts.push("activado");
  if (rule.groupOnly) parts.push("solo en grupo");
  if (rule.privateOnly) parts.push("solo (?:funcione |funciona |se pueda usar )?en privado");
  if (rule.ownerOnly) parts.push("solo Jinn");
  if (rule.adminOnly) parts.push("solo admins");
  if (rule.cooldownSec) parts.push(`espera de ${rule.cooldownSec >= 60 ? Math.round(rule.cooldownSec / 60) + " min" : rule.cooldownSec + " s"} entre usos`);
  if (rule.minArgs) parts.push(`mínimo ${rule.minArgs} argumentos`);
  if (rule.requiresTarget) parts.push("requiere mencionar a un usuario");
  if (rule.targetInactiveMin) parts.push(`solo si el objetivo lleva +${rule.targetInactiveMin} min desconectado/inactivo`);
  return `*!${name}*: ${parts.join(", ")}.`;
}

let _cache = { file: null, mtimeMs: -1, data: {} };
function load(file) {
  const f = file || DEFAULT_FILE;
  try {
    const st = fs.statSync(f);
    if (_cache.file === f && _cache.mtimeMs === st.mtimeMs) return _cache.data;
    const d = JSON.parse(fs.readFileSync(f, "utf8"));
    _cache = { file: f, mtimeMs: st.mtimeMs, data: d && typeof d === "object" ? d : {} };
    return _cache.data;
  } catch (_) { if (_cache.file === f) _cache = { file: f, mtimeMs: -1, data: {} }; return {}; }
}
function invalidate(file) { _cache = { file: file || DEFAULT_FILE, mtimeMs: -1, data: {} }; }

/** Aplica (fusiona) una regla con copia previa y rollback. */
function applyRule(name, rule, opts) {
  const file = (opts && opts.file) || DEFAULT_FILE;
  const cmd = String(name || "").toLowerCase().replace(/^!+/, "");
  if (!/^[a-z][a-z0-9_]{1,23}$/.test(cmd) || !rule) return { ok: false, error: "regla o nombre inválido" };
  let backup = null;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const before = load(file);
    if (fs.existsSync(file)) { backup = file + ".bak-" + Date.now(); fs.copyFileSync(file, backup); }
    const next = { ...before };
    if (rule.clear) delete next[cmd];
    else next[cmd] = { ...(before[cmd] || {}), ...rule, updatedAt: new Date().toISOString() };
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    JSON.parse(fs.readFileSync(tmp, "utf8")); // validación antes de aplicar
    fs.renameSync(tmp, file); invalidate(file);
    const check = load(file);
    if (rule.clear ? check[cmd] : !check[cmd]) throw new Error("verificación falló");
    return { ok: true, backup, rule: next[cmd] || null, text: describe(cmd, rule.clear ? rule : next[cmd]) };
  } catch (e) {
    try { if (backup && fs.existsSync(backup)) fs.copyFileSync(backup, file); invalidate(file); } catch (_) {}
    return { ok: false, error: String(e && e.message || e) };
  }
}

/** Puerta en el despacho: devuelve {ok} o {ok:false, message}. */
function checkRule(name, ctx) {
  const rule = load(ctx && ctx.file)[String(name || "").toLowerCase()];
  if (!rule) return { ok: true };
  const c = ctx || {};
  if (rule.disabled && !c.isOwner) return { ok: false, message: `🚫 *!${name}* está desactivado por Jinn.` };
  if (rule.groupOnly && !c.isGroup) return { ok: false, message: `🚫 *!${name}* solo funciona en grupos.` };
  if (rule.privateOnly && c.isGroup) return { ok: false, message: `🚫 *!${name}* solo funciona en privado.` };
  if (rule.ownerOnly && !c.isOwner) return { ok: false, message: `🚫 *!${name}* es solo para Jinn.` };
  if (rule.adminOnly && !c.isOwner && !c.isAdmin) return { ok: false, message: `🚫 *!${name}* es solo para admins.` };
  if (rule.minArgs && (c.args || []).length < rule.minArgs) return { ok: false, message: `🚫 *!${name}* necesita al menos ${rule.minArgs} argumentos.` };
  if (rule.requiresTarget && !c.target) return { ok: false, message: `🚫 *!${name}* requiere mencionar a un usuario.` };
  if (rule.targetInactiveMin) {
    if (!c.target) return { ok: false, message: `🚫 *!${name}* requiere mencionar a un usuario.` };
    const inact = typeof c.getInactivity === "function" ? c.getInactivity(c.target, c.from) : null;
    if (!inact || !inact.known || inact.inactiveMs <= rule.targetInactiveMin * 60000)
      return { ok: false, message: `🚫 *!${name}* solo funciona si el usuario lleva más de ${rule.targetInactiveMin} minutos desconectado/inactivo.` };
  }
  if (rule.cooldownSec && !c.isOwner) {
    const key = name + ":" + (c.sender || "");
    const last = _cooldowns.get(key) || 0;
    const wait = rule.cooldownSec * 1000 - (Date.now() - last);
    if (wait > 0) return { ok: false, message: `⏳ Espera ${Math.ceil(wait / 1000)} s para usar *!${name}* otra vez.` };
    _cooldowns.set(key, Date.now());
  }
  return { ok: true };
}

module.exports = { parseRuleSpec, applyRule, checkRule, describe, load, invalidate, DEFAULT_FILE };
