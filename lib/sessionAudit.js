"use strict";
/**
 * lib/sessionAudit.js — v2.6.226 «Baileys Esdeath»
 *
 * Al arrancar, cuenta las sesiones (principal + sub-bots) que ya están
 * vinculadas (creds.me existe) pero guardadas como registered:false.
 * Con el Baileys oficial 7.3.1 eso pasaba con las vinculadas por QR, y el bot
 * las reconectaba con el perfil de VINCULACIÓN (Ubuntu/Chrome) en vez del
 * normal (Chrome/Android). Solo lee y avisa en consola: NO toca ningún archivo.
 * La corrección se hace sola y segura al conectar (connection "open"), en
 * main.js y subbots-engine.js.
 */
const fs = require("fs");
const path = require("path");

function readCreds(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return null; }
}

function auditSessions({ authFolder = "./auth_info", subBotsFolder = "./auth_info_subbots" } = {}) {
  const out = { principal: null, subs: 0, subsUnregistered: [] };
  const main = readCreds(path.join(authFolder, "creds.json"));
  if (main && main.me && main.me.id) out.principal = main.registered ? "ok" : "registered:false";
  let dirs = [];
  try { dirs = fs.readdirSync(subBotsFolder, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) {}
  for (const d of dirs) {
    const c = readCreds(path.join(subBotsFolder, d, "creds.json"));
    if (!c || !c.me || !c.me.id) continue;
    out.subs++;
    if (!c.registered) out.subsUnregistered.push(d);
  }
  return out;
}

function logAudit(settings, log = console) {
  try {
    const b = (settings && settings.baileys) || {};
    const r = auditSessions({ authFolder: b.authFolder, subBotsFolder: b.subBotsFolder });
    const bad = r.subsUnregistered.length;
    if (r.principal === "registered:false" || bad) {
      log.warn(`🔐 Sesiones con registered:false → principal: ${r.principal === "registered:false" ? "sí" : "no"}, sub-bots: ${bad}/${r.subs}${bad ? ` (${r.subsUnregistered.slice(0, 5).join(", ")}${bad > 5 ? "…" : ""})` : ""}. Se corrigen solas al conectar.`);
    } else {
      log.log(`🔐 Sesiones revisadas: principal ${r.principal || "sin vincular"}, ${r.subs} sub-bot(s) registrados correctamente.`);
    }
    return r;
  } catch (_) { return null; }
}

module.exports = { auditSessions, logAudit };
