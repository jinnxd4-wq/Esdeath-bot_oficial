// ── stickerpacks.js ──────────────────────────────────────────────────────────
// Sistema de paquetes de stickers persistentes para Nightdrive-bot
// (inspirado en cmds/sticker/*.js de Monkey-D-Luffy-Bot-MD).
//
// Almacenamiento:
//   - Metadata (nombre, descripción, visibilidad, lista de archivos) en JSON
//     local, mismo patrón que economy.js (cache en memoria + escritura
//     asíncrona encolada, nunca bloqueante).
//   - Los .webp de cada sticker se guardan sueltos en disco (igual que
//     !setbanner guarda las portadas en data/banners/), no en base64 dentro
//     del JSON, para no inflar el archivo de metadata.

const fs = require("fs");
const path = require("path");
const settings = require("./settings");

const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(process.cwd(), rawDataDir);
const DATA_PATH = path.join(DATA_DIR, "stickerpacks.json");
const STICKERS_DIR = path.join(DATA_DIR, "stickerpacks");

const MAX_PACKS_PER_USER = 20;
const MAX_STICKERS_PER_PACK = 200;

let _dbCache = null;
let _writeQueue = Promise.resolve();

function loadDB() {
  if (_dbCache) return _dbCache;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_PATH)) fs.writeFileSync(DATA_PATH, JSON.stringify({}));
  try {
    _dbCache = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  } catch {
    _dbCache = {};
  }
  return _dbCache;
}

function saveDB(db) {
  _dbCache = db;
  _writeQueue = _writeQueue
    .then(() => fs.promises.writeFile(DATA_PATH, JSON.stringify(db, null, 2)))
    .catch((err) => console.error("stickerpacks.js: error guardando stickerpacks.json →", err?.message || err));
}

function safeFolder(id) {
  return String(id).replace(/[^a-zA-Z0-9_.-]/g, "_");
}

function normalizeKey(name) {
  return String(name || "").trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
}

function ownerDir(ownerId) {
  return path.join(STICKERS_DIR, safeFolder(ownerId));
}

function packDir(ownerId, packKey) {
  return path.join(ownerDir(ownerId), safeFolder(packKey));
}

function getUserPacks(db, ownerId) {
  if (!db[ownerId]) db[ownerId] = {};
  return db[ownerId];
}

function findPack(db, ownerId, packNameArg) {
  const packs = db[ownerId];
  if (!packs) return null;
  const key = normalizeKey(packNameArg);
  return packs[key] ? { key, pack: packs[key] } : null;
}

// ── !newpack <nombre> ────────────────────────────────────────────────────────
async function cmdNewPack(sock, msg, sender, from, packNameArg) {
  const name = (packNameArg || "").trim();
  if (!name) {
    return sock.sendMessage(from, { text: `Usa: *!newpack <nombre>*\nEjemplo: *!newpack Memes Nocturnos*` }, { quoted: msg });
  }
  const key = normalizeKey(name);
  if (!key) {
    return sock.sendMessage(from, { text: "❌ Ese nombre no es válido." }, { quoted: msg });
  }
  const db = loadDB();
  const packs = getUserPacks(db, sender);

  if (Object.keys(packs).length >= MAX_PACKS_PER_USER) {
    return sock.sendMessage(from, { text: `❌ Llegaste al límite de *${MAX_PACKS_PER_USER}* paquetes. Borra alguno con *!delpack* antes de crear otro.` }, { quoted: msg });
  }
  if (packs[key]) {
    return sock.sendMessage(from, { text: `❌ Ya tienes un paquete llamado *${packs[key].name}*.` }, { quoted: msg });
  }

  packs[key] = { name, desc: "", public: false, createdAt: Date.now(), stickers: [] };
  saveDB(db);
  fs.mkdirSync(packDir(sender, key), { recursive: true });

  await sock.sendMessage(from, {
    text: `✅ Paquete *${name}* creado.\nAhora responde a una imagen, video corto o sticker con *!addsticker ${name}* para ir llenándolo.`,
  }, { quoted: msg });
}

// ── !addsticker <nombre-pack> (respondiendo a un sticker/imagen/video ya
//    convertido a webp por quien llama a esta función) ──────────────────────
async function cmdAddSticker(sock, msg, sender, from, packNameArg, webpBuffer) {
  const name = (packNameArg || "").trim();
  if (!name) {
    return sock.sendMessage(from, { text: `Usa: *!addsticker <nombre-pack>* respondiendo a una imagen, video corto o sticker.` }, { quoted: msg });
  }
  const db = loadDB();
  const found = findPack(db, sender, name);
  if (!found) {
    return sock.sendMessage(from, { text: `❌ No tienes ningún paquete llamado *${name}*. Créalo con *!newpack ${name}*.` }, { quoted: msg });
  }
  const { key, pack } = found;
  if (pack.stickers.length >= MAX_STICKERS_PER_PACK) {
    return sock.sendMessage(from, { text: `❌ El paquete *${pack.name}* ya tiene el máximo de *${MAX_STICKERS_PER_PACK}* stickers.` }, { quoted: msg });
  }

  const dir = packDir(sender, key);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${Date.now()}-${pack.stickers.length}.webp`;
  fs.writeFileSync(path.join(dir, filename), webpBuffer);
  pack.stickers.push(filename);
  saveDB(db);

  await sock.sendMessage(from, {
    text: `✅ Sticker añadido a *${pack.name}* (${pack.stickers.length}/${MAX_STICKERS_PER_PACK}).`,
  }, { quoted: msg });
}

// ── !delsticker <nombre-pack> <índice> ──────────────────────────────────────
async function cmdDelSticker(sock, msg, sender, from, packNameArg, indexArg) {
  const idx = parseInt(indexArg, 10);
  if (!packNameArg || !idx || idx < 1) {
    return sock.sendMessage(from, { text: `Usa: *!delsticker <nombre-pack> <número>*\nMira los números con *!getpack <nombre-pack>*.` }, { quoted: msg });
  }
  const db = loadDB();
  const found = findPack(db, sender, packNameArg);
  if (!found) {
    return sock.sendMessage(from, { text: `❌ No tienes ningún paquete llamado *${packNameArg}*.` }, { quoted: msg });
  }
  const { key, pack } = found;
  if (idx > pack.stickers.length) {
    return sock.sendMessage(from, { text: `❌ El paquete *${pack.name}* solo tiene ${pack.stickers.length} stickers.` }, { quoted: msg });
  }
  const [removed] = pack.stickers.splice(idx - 1, 1);
  saveDB(db);
  try { fs.unlinkSync(path.join(packDir(sender, key), removed)); } catch {}

  await sock.sendMessage(from, { text: `🗑️ Sticker #${idx} eliminado de *${pack.name}*.` }, { quoted: msg });
}

// ── !delpack <nombre-pack> ───────────────────────────────────────────────────
async function cmdDelPack(sock, msg, sender, from, packNameArg) {
  if (!packNameArg) {
    return sock.sendMessage(from, { text: `Usa: *!delpack <nombre-pack>*` }, { quoted: msg });
  }
  const db = loadDB();
  const found = findPack(db, sender, packNameArg);
  if (!found) {
    return sock.sendMessage(from, { text: `❌ No tienes ningún paquete llamado *${packNameArg}*.` }, { quoted: msg });
  }
  const { key, pack } = found;
  delete db[sender][key];
  saveDB(db);
  fs.rmSync(packDir(sender, key), { recursive: true, force: true });

  await sock.sendMessage(from, { text: `🗑️ Paquete *${pack.name}* eliminado por completo.` }, { quoted: msg });
}

// ── !packlist [@mención] ─────────────────────────────────────────────────────
async function cmdPackList(sock, msg, sender, from, targetId) {
  const db = loadDB();
  const isOwn = !targetId || targetId === sender;
  const packs = db[targetId || sender] || {};
  const keys = Object.keys(packs).filter((k) => isOwn || packs[k].public);

  if (!keys.length) {
    return sock.sendMessage(from, {
      text: isOwn
        ? `📦 No tienes paquetes todavía. Crea uno con *!newpack <nombre>*.`
        : `📦 Esa persona no tiene paquetes públicos.`,
    }, { quoted: msg });
  }

  const lines = keys.map((k) => {
    const p = packs[k];
    const vis = p.public ? "🌐 público" : "🔒 privado";
    return `• *${p.name}* — ${p.stickers.length} stickers (${vis})${p.desc ? `\n   "${p.desc}"` : ""}`;
  });

  await sock.sendMessage(from, {
    text: `📦 *Paquetes de ${isOwn ? "@" + sender.split("@")[0] : "@" + targetId.split("@")[0]}*\n\n${lines.join("\n\n")}`,
    mentions: [targetId || sender],
  }, { quoted: msg });
}

// ── !getpack <nombre-pack> [@mención] ───────────────────────────────────────
async function cmdGetPack(sock, msg, sender, from, packNameArg, targetId) {
  if (!packNameArg) {
    return sock.sendMessage(from, { text: `Usa: *!getpack <nombre-pack>* (o *!getpack <nombre> @usuario* para uno público de otra persona)` }, { quoted: msg });
  }
  const db = loadDB();
  const ownerId = targetId || sender;
  const found = findPack(db, ownerId, packNameArg);

  if (!found || (ownerId !== sender && !found.pack.public)) {
    return sock.sendMessage(from, { text: `❌ No encontré ese paquete (o no es público).` }, { quoted: msg });
  }
  const { key, pack } = found;
  if (!pack.stickers.length) {
    return sock.sendMessage(from, { text: `📦 *${pack.name}* está vacío todavía.` }, { quoted: msg });
  }

  await sock.sendMessage(from, { text: `📦 Enviando *${pack.name}* (${pack.stickers.length} stickers)...` }, { quoted: msg });
  const dir = packDir(ownerId, key);
  for (const filename of pack.stickers) {
    try {
      const buffer = fs.readFileSync(path.join(dir, filename));
      await sock.sendMessage(from, { sticker: buffer });
    } catch {
      // Si un archivo se corrompió/borró a mano, seguimos con el resto.
    }
  }
}

// ── !setpackname <actual> <nuevo> ───────────────────────────────────────────
async function cmdSetPackName(sock, msg, sender, from, oldName, newName) {
  if (!oldName || !newName) {
    return sock.sendMessage(from, { text: `Usa: *!setpackname <nombre-actual> <nombre-nuevo>*` }, { quoted: msg });
  }
  const db = loadDB();
  const found = findPack(db, sender, oldName);
  if (!found) {
    return sock.sendMessage(from, { text: `❌ No tienes ningún paquete llamado *${oldName}*.` }, { quoted: msg });
  }
  const newKey = normalizeKey(newName);
  const packs = db[sender];
  if (packs[newKey] && newKey !== found.key) {
    return sock.sendMessage(from, { text: `❌ Ya tienes un paquete llamado *${newName}*.` }, { quoted: msg });
  }

  const oldDir = packDir(sender, found.key);
  found.pack.name = newName.trim();
  delete packs[found.key];
  packs[newKey] = found.pack;
  saveDB(db);
  if (newKey !== found.key) {
    try { fs.renameSync(oldDir, packDir(sender, newKey)); } catch {}
  }

  await sock.sendMessage(from, { text: `✅ Paquete renombrado a *${newName.trim()}*.` }, { quoted: msg });
}

// ── !setpackdesc <nombre-pack> <descripción> ────────────────────────────────
async function cmdSetPackDesc(sock, msg, sender, from, packNameArg, desc) {
  if (!packNameArg) {
    return sock.sendMessage(from, { text: `Usa: *!setpackdesc <nombre-pack> <descripción>*` }, { quoted: msg });
  }
  const db = loadDB();
  const found = findPack(db, sender, packNameArg);
  if (!found) {
    return sock.sendMessage(from, { text: `❌ No tienes ningún paquete llamado *${packNameArg}*.` }, { quoted: msg });
  }
  found.pack.desc = (desc || "").trim().slice(0, 200);
  saveDB(db);

  await sock.sendMessage(from, {
    text: found.pack.desc ? `✅ Descripción actualizada para *${found.pack.name}*.` : `✅ Descripción borrada de *${found.pack.name}*.`,
  }, { quoted: msg });
}

// ── !setpackpublic / !setpackprivate <nombre-pack> ──────────────────────────
async function cmdSetPackVisibility(sock, msg, sender, from, packNameArg, isPublic) {
  if (!packNameArg) {
    return sock.sendMessage(from, { text: `Usa: *!${isPublic ? "setpackpublic" : "setpackprivate"} <nombre-pack>*` }, { quoted: msg });
  }
  const db = loadDB();
  const found = findPack(db, sender, packNameArg);
  if (!found) {
    return sock.sendMessage(from, { text: `❌ No tienes ningún paquete llamado *${packNameArg}*.` }, { quoted: msg });
  }
  found.pack.public = !!isPublic;
  saveDB(db);

  await sock.sendMessage(from, {
    text: isPublic
      ? `🌐 *${found.pack.name}* ahora es público. Cualquiera puede verlo con *!getpack ${found.pack.name} @ti*.`
      : `🔒 *${found.pack.name}* ahora es privado.`,
  }, { quoted: msg });
}

module.exports = {
  cmdNewPack,
  cmdAddSticker,
  cmdDelSticker,
  cmdDelPack,
  cmdPackList,
  cmdGetPack,
  cmdSetPackName,
  cmdSetPackDesc,
  cmdSetPackVisibility,
};
