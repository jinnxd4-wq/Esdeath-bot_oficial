/**
 * lib/leveling.js
 * Sistema de XP / Niveles independiente de la economía.
 * Persistencia en DATA_DIR/leveling.json
 *
 * Integración sugerida (en el handler de comandos, tras ejecutar con éxito):
 *   const leveling = require("./lib/leveling");
 *   const result = leveling.addXp(sender, 8 + Math.floor(Math.random() * 5));
 *   if (result.leveledUp) {
 *     await reply(`❄ Subiste al nivel *${result.level}*!`);
 *   }
 */

const fs = require("fs");
const path = require("path");
const settings = require("../settings");

const DATA_DIR = settings.storage?.dataDir || process.env.DATA_DIR || "./data";
const FILE = path.join(DATA_DIR, "leveling.json");

const XP_PER_LEVEL_BASE = 100;
const XP_GROWTH = 1.18; // curva suave
const MAX_LEVEL = 200;

/** XP necesario para pasar del nivel L al L+1 */
function xpForLevel(level) {
  if (level <= 0) return XP_PER_LEVEL_BASE;
  return Math.floor(XP_PER_LEVEL_BASE * Math.pow(XP_GROWTH, level - 1));
}

/** XP total acumulado para estar en nivel L (inicio del nivel) */
function totalXpForLevel(level) {
  let total = 0;
  for (let i = 1; i < level; i++) total += xpForLevel(i);
  return total;
}

function levelFromTotalXp(totalXp) {
  let level = 1;
  let remaining = totalXp;
  while (level < MAX_LEVEL) {
    const need = xpForLevel(level);
    if (remaining < need) break;
    remaining -= need;
    level++;
  }
  return { level, xpIntoLevel: remaining, xpNeeded: xpForLevel(level) };
}

let cache = null;
let dirty = false;
let saveTimer = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function load() {
  if (cache) return cache;
  ensureDir();
  try {
    if (fs.existsSync(FILE)) {
      cache = JSON.parse(fs.readFileSync(FILE, "utf8"));
    } else {
      cache = { users: {} };
    }
  } catch {
    cache = { users: {} };
  }
  return cache;
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!dirty) return;
    dirty = false;
    try {
      ensureDir();
      try {
        const { writeAtomicSync } = require("./safeJson");
        writeAtomicSync(FILE, cache);
      } catch {
        fs.writeFileSync(FILE, JSON.stringify(cache, null, 0), "utf8");
      }
    } catch (e) {
      console.error("[leveling] save error:", e.message);
    }
  }, 2_000);
  saveTimer.unref?.();
}

function userKey(jid) {
  return String(jid || "").split("@")[0].split(":")[0];
}

function getUser(jid) {
  const db = load();
  const k = userKey(jid);
  if (!db.users[k]) {
    db.users[k] = { xp: 0, level: 1, commands: 0, lastXpAt: 0 };
  }
  return db.users[k];
}

/**
 * Añade XP. Respeta un pequeño anti-farm (mín. 1.2s entre gains del mismo user).
 * @returns {{ leveledUp: boolean, level: number, xp: number, xpIntoLevel: number, xpNeeded: number, gained: number }}
 */
function addXp(jid, amount = 10) {
  const u = getUser(jid);
  const t = Date.now();
  if (t - (u.lastXpAt || 0) < 1_200) {
    const info = levelFromTotalXp(u.xp);
    return {
      leveledUp: false,
      level: info.level,
      xp: u.xp,
      xpIntoLevel: info.xpIntoLevel,
      xpNeeded: info.xpNeeded,
      gained: 0,
    };
  }

  const before = levelFromTotalXp(u.xp).level;
  const gained = Math.max(0, Math.floor(amount));
  u.xp += gained;
  u.commands = (u.commands || 0) + 1;
  u.lastXpAt = t;

  const after = levelFromTotalXp(u.xp);
  u.level = after.level;
  scheduleSave();

  return {
    leveledUp: after.level > before,
    level: after.level,
    xp: u.xp,
    xpIntoLevel: after.xpIntoLevel,
    xpNeeded: after.xpNeeded,
    gained,
  };
}

function getProfile(jid) {
  const u = getUser(jid);
  const info = levelFromTotalXp(u.xp);
  const rank = getRankTitle(info.level);
  return {
    level: info.level,
    xp: u.xp,
    xpIntoLevel: info.xpIntoLevel,
    xpNeeded: info.xpNeeded,
    progress: info.xpNeeded ? Math.min(1, info.xpIntoLevel / info.xpNeeded) : 1,
    commands: u.commands || 0,
    rank,
  };
}

function getRankTitle(level) {
  if (level >= 100) return "❄ Emperatriz de Hielo";
  if (level >= 80) return "👑 General de Esdeath";
  if (level >= 60) return "⚔️ Comandante";
  if (level >= 45) return "🛡️ Capitán";
  if (level >= 30) return "❄️ Teniente";
  if (level >= 20) return "🗡️ Soldado de Élite";
  if (level >= 10) return "🌨️ Recluta";
  if (level >= 5) return "🧊 Novato";
  return "❄️ Principiante";
}

function leaderboard(limit = 10) {
  const db = load();
  return Object.entries(db.users)
    .map(([id, u]) => ({
      id,
      xp: u.xp || 0,
      level: levelFromTotalXp(u.xp || 0).level,
      commands: u.commands || 0,
    }))
    .sort((a, b) => b.xp - a.xp)
    .slice(0, limit);
}

function progressBar(progress, size = 10) {
  const filled = Math.round(progress * size);
  return "█".repeat(filled) + "░".repeat(Math.max(0, size - filled));
}

module.exports = {
  addXp,
  getProfile,
  getRankTitle,
  leaderboard,
  progressBar,
  xpForLevel,
  levelFromTotalXp,
  MAX_LEVEL,
};
