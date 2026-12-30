/**
 * lib/owners.js
 * Owners extra del bot (además del owner principal Jinn en settings.bot.ownerNumber).
 * Persistente en data/owners.json (respeta DATA_DIR / Volume de Railway).
 *
 * Formato:
 * {
 *   "owners": [
 *     { "number": "5354...", "name": "REX", "addedBy": "5354...", "addedAt": "ISO" }
 *   ]
 * }
 *
 * - isExtraOwner(num) / listOwners() / addOwner() / removeOwner()
 * - El owner principal (Jinn) NUNCA se guarda aquí ni se puede borrar desde aquí.
 */

const fs = require("fs");
const path = require("path");

function dataDir() {
  try {
    const settings = require("../settings");
    const raw = settings.storage?.dataDir || "./data";
    return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
  } catch {
    return path.join(process.cwd(), "data");
  }
}

function filePath() {
  return path.join(dataDir(), "owners.json");
}

function bare(n) {
  return String(n || "")
    .replace(/@.*$/, "")
    .replace(/:.*$/, "")
    .replace(/\D/g, "");
}

function mainOwnerBare() {
  try {
    const settings = require("../settings");
    return bare(settings.bot?.ownerNumber || process.env.OWNER_NUMBER || "");
  } catch {
    return bare(process.env.OWNER_NUMBER || "");
  }
}

function ensure() {
  const dir = dataDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const fp = filePath();
  if (!fs.existsSync(fp)) {
    fs.writeFileSync(fp, JSON.stringify({ owners: [] }, null, 2));
  }
}

// v2.6.225 · Caché en memoria. Antes cada mensaje hacía 2 existsSync +
// readFileSync + JSON.parse de owners.json (isOwner se llama en todos los
// mensajes). Ahora se lee una vez y se revisa la fecha del archivo como
// mucho cada 2 s (por si alguien lo edita a mano en el panel); al escribir
// desde el bot la caché se actualiza al momento.
const STAT_EVERY_MS = 2000;
let _cache = null; // { owners: [...] }
let _cacheMtime = -1;
let _cachePath = null;
let _lastStat = 0;

function _readDisk() {
  ensure();
  try {
    const raw = JSON.parse(fs.readFileSync(filePath(), "utf8") || "{}");
    const list = Array.isArray(raw.owners) ? raw.owners : [];
    return {
      owners: list
        .map((o) => ({
          number: bare(o.number || o.num || o.phone || ""),
          name: String(o.name || o.label || "").trim().slice(0, 40),
          addedBy: bare(o.addedBy || ""),
          addedAt: o.addedAt || "",
        }))
        .filter((o) => o.number && o.number.length >= 7),
    };
  } catch {
    return { owners: [] };
  }
}

function _mtime(fp) {
  try { return fs.statSync(fp).mtimeMs; } catch { return -1; }
}

function _copy(data) {
  return { owners: data.owners.map((o) => ({ ...o })) };
}

function read() {
  const fp = filePath();
  const now = Date.now();
  if (_cache && _cachePath === fp && now - _lastStat < STAT_EVERY_MS) return _copy(_cache);
  _lastStat = now;
  const m = _mtime(fp);
  if (_cache && _cachePath === fp && m === _cacheMtime && m !== -1) return _copy(_cache);
  _cache = _readDisk();
  _cachePath = fp;
  _cacheMtime = _mtime(fp);
  return _copy(_cache);
}

/** Solo para pruebas / recarga manual: olvida la caché. */
function invalidateCache() {
  _cache = null;
  _cacheMtime = -1;
  _lastStat = 0;
}

function write(data) {
  ensure();
  const tmp = filePath() + ".tmp";
  const payload = {
    owners: (data.owners || []).map((o) => ({
      number: bare(o.number),
      name: String(o.name || "").trim().slice(0, 40),
      addedBy: bare(o.addedBy || ""),
      addedAt: o.addedAt || new Date().toISOString(),
    })),
  };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  fs.renameSync(tmp, filePath());
  // La caché queda igual a lo escrito, al instante.
  _cache = { owners: payload.owners.filter((o) => o.number && o.number.length >= 7).map((o) => ({ ...o })) };
  _cachePath = filePath();
  _cacheMtime = _mtime(_cachePath);
  _lastStat = Date.now();
}

function listOwners() {
  return read().owners;
}

function isExtraOwner(numberOrJid) {
  const n = bare(numberOrJid);
  if (!n || n.length < 7) return false;
  return read().owners.some((o) => o.number === n);
}

/** true si es owner principal O extra */
function isAnyOwner(numberOrJid) {
  const n = bare(numberOrJid);
  if (!n || n.length < 7) return false;
  if (n === mainOwnerBare()) return true;
  return isExtraOwner(n);
}

/**
 * Añade un owner extra.
 * @returns {{ ok: boolean, message: string, owner?: object }}
 */
function addOwner({ number, name = "", addedBy = "" } = {}) {
  const num = bare(number);
  if (!num || num.length < 7) {
    return { ok: false, message: "número inválido (mínimo 7 dígitos)" };
  }
  if (num === mainOwnerBare()) {
    return { ok: false, message: "ese número ya es el owner principal (Jinn); no hace falta añadirlo" };
  }
  const data = read();
  const existing = data.owners.find((o) => o.number === num);
  if (existing) {
    if (name && name !== existing.name) {
      existing.name = String(name).trim().slice(0, 40);
      write(data);
      return { ok: true, message: `owner actualizado: ${existing.name || num} (+${num})`, owner: existing };
    }
    return { ok: false, message: `ya es owner: ${existing.name || num} (+${num})` };
  }
  const entry = {
    number: num,
    name: String(name || "").trim().slice(0, 40),
    addedBy: bare(addedBy),
    addedAt: new Date().toISOString(),
  };
  data.owners.push(entry);
  write(data);
  const label = entry.name ? `${entry.name} (+${num})` : `+${num}`;
  return { ok: true, message: `owner añadido: ${label}`, owner: entry };
}

/**
 * Quita un owner extra por número o por nombre (case-insensitive).
 */
function removeOwner(numberOrName) {
  const raw = String(numberOrName || "").trim();
  if (!raw) return { ok: false, message: "indica número o nombre del owner a quitar" };

  const num = bare(raw);
  const data = read();
  let idx = -1;

  if (num && num.length >= 7) {
    if (num === mainOwnerBare()) {
      return { ok: false, message: "no se puede quitar al owner principal (Jinn)" };
    }
    idx = data.owners.findIndex((o) => o.number === num);
  }
  if (idx < 0) {
    const lower = raw.toLowerCase();
    idx = data.owners.findIndex((o) => o.name && o.name.toLowerCase() === lower);
  }
  if (idx < 0) {
    return { ok: false, message: `no encontré owner "${raw}" en la lista` };
  }

  const removed = data.owners.splice(idx, 1)[0];
  write(data);
  const label = removed.name ? `${removed.name} (+${removed.number})` : `+${removed.number}`;
  return { ok: true, message: `owner eliminado: ${label}`, owner: removed };
}

function formatList(prefix = "!") {
  const main = mainOwnerBare();
  const extras = listOwners();
  const lines = [];
  lines.push(`👑 *Owner principal:* +${main || "?"} (Jinn)`);
  if (!extras.length) {
    lines.push("No hay owners extra.");
    lines.push(`\nAñadir: *${prefix}addowner <número> [nombre]*`);
    lines.push(`Quitar: *${prefix}delowner <número|nombre>*`);
    return lines.join("\n");
  }
  lines.push(`\n*Owners extra (${extras.length}):*`);
  for (const o of extras) {
    const label = o.name ? `*${o.name}* · +${o.number}` : `+${o.number}`;
    lines.push(`• ${label}`);
  }
  return lines.join("\n");
}

module.exports = {
  listOwners,
  isExtraOwner,
  isAnyOwner,
  addOwner,
  removeOwner,
  formatList,
  bare,
  mainOwnerBare,
  invalidateCache,
};
