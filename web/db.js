/**
 * Persistencia JSON (sin better-sqlite3 ni módulos nativos).
 * Ideal para Cafirexos / Pterodactyl.
 */
const path = require("path");
const fs = require("fs");

const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "esdeath.json");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function load() {
  try {
    if (!fs.existsSync(DB_FILE)) return { users: {}, subbots: {} };
    const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return { users: raw.users || {}, subbots: raw.subbots || {} };
  } catch {
    return { users: {}, subbots: {} };
  }
}

function save(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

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
  };
  data.users[id] = user;
  save(data);
  return user;
}

function updateUser(id, patch) {
  const data = load();
  if (!data.users[id]) return null;
  data.users[id] = { ...data.users[id], ...patch };
  save(data);
  return data.users[id];
}

function touchLogin(id) {
  return updateUser(id, { last_login: Date.now() });
}

function listSubbots(userId) {
  return Object.values(load().subbots)
    .filter((b) => b.user_id === userId)
    .sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
}

function countSubbots(userId) {
  return listSubbots(userId).filter((b) => b.status !== "deleted").length;
}

function createSubbot({ id, userId, phone, type }) {
  const data = load();
  const row = {
    id,
    user_id: userId,
    phone,
    type: type || "normal",
    status: "pending",
    created_at: Date.now(),
    connected_at: null,
  };
  data.subbots[id] = row;
  save(data);
  return row;
}

function updateSubbotStatus(id, status) {
  const data = load();
  if (!data.subbots[id]) return null;
  data.subbots[id].status = status;
  if (status === "connected") data.subbots[id].connected_at = Date.now();
  save(data);
  return data.subbots[id];
}

function getSubbot(id) {
  return load().subbots[id] || null;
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
  listSubbots,
  countSubbots,
  createSubbot,
  updateSubbotStatus,
  getSubbot,
  isPremiumUser,
};
