"use strict";
/**
 * Catálogo PÚBLICO de comandos para la web — v2.6.15
 *
 * Antes solo leía el menú de main.js y escondía OWNER y NSFW, así que la
 * web no conocía los comandos que solo viven en el `switch` de main.js,
 * en plugins/*.js o en REACTION_COMMANDS, ni sabía quién podía usar cada
 * comando (owner/admin/premium).
 *
 * Ahora la fuente de verdad es lib/cmdCatalog.js (el mismo catálogo que
 * usa la IA): menú + cada `case` del switch + plugins + reacciones +
 * runtime. El menú solo aporta las categorías, el orden y el emoji.
 *
 * - Se sigue ocultando NSFW en la página pública (contenido adulto).
 * - OWNER ya NO se oculta: se muestra con la insignia "Solo Jinn" para
 *   que la web reconozca TODO el bot. Mostrar el nombre de un comando
 *   no ejecuta nada; el permiso real lo aplica main.js en cada `case`.
 * - Cada comando lleva: owner, admin, premium, group y source.
 * - Los comandos que no están en ninguna categoría del menú van a
 *   "Plugins" (source=plugin) o "Otros comandos" (switch/reacción/runtime).
 * - Si lib/cmdCatalog falla por cualquier motivo, se degrada solo al
 *   parseo del menú (comportamiento anterior), nunca se rompe la web.
 */
const fs = require("fs");
const path = require("path");

const HIDDEN = new Set(["NSFW"]);
const MAIN = path.join(__dirname, "..", "..", "main.js");
const CMD_CATALOG = path.join(__dirname, "..", "..", "lib", "cmdCatalog.js");

let CACHE = null;
let CACHE_MTIME = 0;

function strip(s) {
  return String(s || "")
    .replace(/\\`/g, "`")
    // v2.6.212 · "${p}ahorcadostop" salía tal cual en la web: se pone el prefijo real.
    .replace(/\$\{(?:p|prefix|usedPrefix|PREFIX)\}/g, String(process.env.BOT_PREFIX || "!").slice(0, 3))
    .replace(/`([^`\s]{1,40})`/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function catId(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "otros";
}

function parse(src) {
  const cats = [];
  const headRe = /`✧ ([^\s`]+) \$\{toSansBold\("([^"]+)"\)\}\\n`/g;
  const heads = [];
  let m;
  while ((m = headRe.exec(src))) heads.push({ emoji: m[1], title: m[2], index: m.index });
  for (let i = 0; i < heads.length; i++) {
    const h = heads[i];
    if (HIDDEN.has(h.title)) continue;
    const end = i + 1 < heads.length ? heads[i + 1].index : h.index + 40000;
    const block = src.slice(h.index, Math.min(end, h.index + 60000));
    const cmds = [];
    const lineRe = /▸ ((?:\\`\$\{[A-Za-z_.]+\}[^\\`]+\\`[,\s]*)+)([^➜\n]*)➜ ([^\n]*?)(?:\\n`)?\s*(?:\+|;|\n|$)/g;
    let l;
    while ((l = lineRe.exec(block))) {
      const names = [...l[1].matchAll(/\$\{[A-Za-z_.]+\}([^\\`\s]+)\\`/g)].map((x) => x[1]);
      if (!names.length) continue;
      const usage = strip(l[2]).replace(/^`+|`+$/g, "");
      const desc = strip(l[3]).replace(/\\n$/, "");
      cmds.push({
        name: names[0],
        aliases: names.slice(1),
        usage,
        desc,
        premium: /premium/i.test(desc),
        admin: /\badmin/i.test(desc) || /solo (?:para )?admins?/i.test(desc),
        owner: /solo (?:jinn|owner principal|owner)|\(jinn\)/i.test(desc),
        group: /\bgrupos?\b/i.test(desc) && /solo/i.test(desc),
        source: "menu",
      });
    }
    if (cmds.length) cats.push({ id: catId(h.title), title: h.title, emoji: h.emoji, commands: cmds });
  }
  return cats;
}

/** Catálogo completo (lib/cmdCatalog): Map nombre/alias -> entrada. */
function loadFullCatalog() {
  try {
    delete require.cache[require.resolve(CMD_CATALOG)];
    const cat = require(CMD_CATALOG);
    const entries = cat.build();
    if (!Array.isArray(entries) || !entries.length) return null;
    const byName = new Map();
    for (const e of entries) {
      for (const n of e.names || []) if (!byName.has(n)) byName.set(n, e);
      if (e.name && !byName.has(e.name)) byName.set(e.name, e);
    }
    return { entries, byName, stats: cat.stats() };
  } catch (_) {
    return null;
  }
}

function enrichAndComplete(cats) {
  const full = loadFullCatalog();
  if (!full) return { categories: cats, catalogTotal: null };
  const seen = new Set();
  for (const c of cats) {
    for (const cmd of c.commands) {
      seen.add(cmd.name);
      for (const a of cmd.aliases || []) seen.add(a);
      const e = full.byName.get(cmd.name);
      if (!e) continue;
      // El catálogo completo manda en permisos y descripción si el menú no trae nada.
      if (e.flags) {
        if (e.flags.owner) cmd.owner = true;
        if (e.flags.admin) cmd.admin = true;
        if (e.flags.group) cmd.group = true;
        if (e.flags.nsfw) cmd.nsfw = true;
      }
      if (!cmd.desc && e.desc) cmd.desc = String(e.desc).slice(0, 200);
      if (!cmd.usage && e.usage) cmd.usage = String(e.usage).replace(/^!/, "");
      if (!cmd.source || cmd.source === "menu") cmd.source = e.source || "menu";
    }
  }

  // Comandos que el menú no lista: plugins, switch-only y reacciones.
  const extraPlugins = [];
  const extraOthers = [];
  for (const e of full.entries) {
    if (seen.has(e.name)) continue;
    if (e.flags && e.flags.nsfw) continue; // NSFW nunca en la web pública
    const cmd = {
      name: e.name,
      aliases: (e.names || []).filter((n) => n !== e.name).slice(0, 5),
      usage: String(e.usage || "").replace(/^!/, ""),
      desc: String(e.desc || e.hint || "").slice(0, 200),
      premium: /premium/i.test(e.desc || ""),
      admin: Boolean(e.flags && e.flags.admin),
      owner: Boolean(e.flags && e.flags.owner),
      group: Boolean(e.flags && e.flags.group),
      source: e.source || "switch",
    };
    if (e.source === "plugin") extraPlugins.push(cmd);
    else extraOthers.push(cmd);
    seen.add(e.name);
  }
  const out = [...cats];
  if (extraPlugins.length) {
    extraPlugins.sort((a, b) => a.name.localeCompare(b.name));
    out.push({ id: "plugins", title: "Plugins", emoji: "🔌", commands: extraPlugins });
  }
  if (extraOthers.length) {
    extraOthers.sort((a, b) => a.name.localeCompare(b.name));
    out.push({ id: "otros-comandos", title: "Otros comandos", emoji: "✨", commands: extraOthers });
  }
  return { categories: out, catalogTotal: full.stats ? full.stats.total : full.entries.length };
}

function getCatalog() {
  try {
    const st = fs.statSync(MAIN);
    let mtime = st.mtimeMs;
    try { mtime = Math.max(mtime, fs.statSync(CMD_CATALOG).mtimeMs); } catch (_) {}
    if (CACHE && mtime === CACHE_MTIME) return CACHE;
    const base = parse(fs.readFileSync(MAIN, "utf8"));
    const { categories, catalogTotal } = enrichAndComplete(base);
    CACHE = {
      categories,
      total: categories.reduce((n, c) => n + c.commands.length, 0),
      catalogTotal: catalogTotal || null,
      ownerOnly: categories.reduce((n, c) => n + c.commands.filter((x) => x.owner).length, 0),
      updatedAt: Date.now(),
      source: catalogTotal ? "cmdCatalog+menu" : "menu",
    };
    CACHE_MTIME = mtime;
  } catch (e) {
    if (!CACHE) CACHE = { categories: [], total: 0, catalogTotal: null, ownerOnly: 0, updatedAt: Date.now(), source: "menu" };
  }
  return CACHE;
}

module.exports = { getCatalog, parse };
