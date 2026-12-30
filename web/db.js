/**
 * Persistencia JSON del panel (sin módulos nativos). Ideal para Pterodactyl.
 * v12: caché en memoria, escritura ATÓMICA (tmp + rename), copia .bak y
 * recuperación si el archivo se corrompe (antes un JSON roto vaciaba TODA la base).
 */
const path = require("path");
const fs = require("fs");

const DATA_DIR = process.env.WEB_DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "esdeath.json");
const BAK_FILE = DB_FILE + ".bak";

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

let cache = null;

function parseFile(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  return { users: raw.users || {}, subbots: raw.subbots || {} };
}

function load() {
  if (cache) return cache;
  if (!fs.existsSync(DB_FILE)) {
    cache = { users: {}, subbots: {} };
    return cache;
  }
  try {
    cache = parseFile(DB_FILE);
  } catch (e) {
    // Archivo corrupto: se aparta (no se pierde) y se intenta la copia .bak
    const aside = `${DB_FILE}.corrupt-${Date.now()}`;
    try { fs.renameSync(DB_FILE, aside); } catch (_) {}
    console.error(`⚠️  [web/db] esdeath.json corrupto (${e.message}). Guardado en ${aside}`);
    try {
      cache = parseFile(BAK_FILE);
      console.error("   Recuperado desde esdeath.json.bak");
    } catch (_) {
      cache = { users: {}, subbots: {} };
    }
  }
  return cache;
}

function save() {
  const data = load();
  const tmp = DB_FILE + ".tmp";
  try {
    if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, BAK_FILE);
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    console.error("[web/db] no se pudo guardar:", e.message);
  }
}

// ── Usuarios ────────────────────────────────────────────────────────────────
function getUserById(id) {
  if (!id) return null;
  return load().users[id] || null;
}

function getUserByEmail(email) {
  if (!email) return null;
  const e = String(email).trim().toLowerCase();
  return Object.values(load().users).find((u) => u.email === e) || null;
}

function getUserByGoogleId(googleId) {
  if (!googleId) return null;
  return Object.values(load().users).find((u) => u.google_id === googleId) || null;
}

function createUser({ id, email, passwordHash, name, googleId, avatar }) {
  const data = load();
  const now = Date.now();
  const user = {
    id,
    email: email ? String(email).trim().toLowerCase() : null,
    password_hash: passwordHash || null,
    name: name || null,
    google_id: googleId || null,
    avatar: avatar || null,
    premium: 0,
    premium_until: null,
    created_at: now,
    last_login: now,
    events: [],
  };
  data.users[id] = user;
  save();
  return user;
}

function updateUser(id, patch) {
  const data = load();
  if (!data.users[id]) return null;
  data.users[id] = { ...data.users[id], ...patch };
  save();
  return data.users[id];
}

function touchLogin(id) {
  return updateUser(id, { last_login: Date.now() });
}

/** Historial de seguridad (últimos 20 eventos): login, cambio de contraseña, etc. */
function addUserEvent(id, { type, ip, ua }) {
  const u = getUserById(id);
  if (!u) return null;
  const events = [{ type, ip: ip || "", ua: ua || "", at: Date.now() }, ...(u.events || [])].slice(0, 20);
  return updateUser(id, { events });
}

function deleteUser(id) {
  const data = load();
  const removed = [];
  for (const b of Object.values(data.subbots)) {
    if (b.user_id === id && b.status !== "deleted") {
      removed.push({ ...b });
      b.status = "deleted";
      b.deleted_at = Date.now();
    }
  }
  delete data.users[id];
  save();
  return removed;
}

// ── Sub-bots ────────────────────────────────────────────────────────────────
const ACTIVE = new Set(["pending", "connected"]);

function listSubbots(userId) {
  return Object.values(load().subbots)
    .filter((b) => b.user_id === userId)
    .sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
}

function listVisibleSubbots(userId) {
  return listSubbots(userId).filter((b) => b.status !== "deleted");
}

function countSubbots(userId) {
  return listSubbots(userId).filter((b) => ACTIVE.has(b.status)).length;
}

/** ¿Existe ya un sub-bot activo/pendiente con este número (de cualquier usuario)? */
function findActiveSubbotByPhone(phone) {
  const p = String(phone);
  return Object.values(load().subbots).find((b) => b.phone === p && ACTIVE.has(b.status)) || null;
}

function createSubbot({ id, userId, phone, type }) {
  const data = load();
  const row = {
    id,
    user_id: userId,
    phone: String(phone),
    type: type || "normal",
    status: "pending",
    created_at: Date.now(),
    connected_at: null,
  };
  data.subbots[id] = row;
  save();
  return row;
}

function updateSubbotStatus(id, status) {
  const data = load();
  const row = data.subbots[id];
  if (!row) return null;
  if (row.status === status) return row;
  row.status = status;
  if (status === "connected") row.connected_at = Date.now();
  if (status === "deleted") row.deleted_at = Date.now();
  save();
  return row;
}

function getSubbot(id) {
  return load().subbots[id] || null;
}

/** Quita de la base los sub-bots borrados/caducados con más de `olderThanMs`. */
function purgeSubbots(olderThanMs = 30 * 24 * 60 * 60 * 1000) {
  const data = load();
  const limit = Date.now() - olderThanMs;
  let n = 0;
  for (const [id, b] of Object.entries(data.subbots)) {
    if ((b.status === "deleted" || b.status === "expired") && (b.deleted_at || b.created_at || 0) < limit) {
      delete data.subbots[id];
      n++;
    }
  }
  if (n) save();
  return n;
}

function isPremiumUser(user) {
  if (!user) return false;
  if (user.premium && !user.premium_until) return true;
  if (user.premium_until && Number(user.premium_until) > Date.now()) return true;
  return false;
}

module.exports = {
  getUserById,
  getUserByEmail,
  getUserByGoogleId,
  createUser,
  updateUser,
  touchLogin,
  addUserEvent,
  deleteUser,
  listSubbots,
  listVisibleSubbots,
  countSubbots,
  findActiveSubbotByPhone,
  createSubbot,
  updateSubbotStatus,
  getSubbot,
  purgeSubbots,
  isPremiumUser,
  ACTIVE_STATUSES: ACTIVE,
};
