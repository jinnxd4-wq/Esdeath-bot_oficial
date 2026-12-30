/**
 * lib/premiumCodes.js (v2.6.55)
 * Tokens premium: generar, validar y canjear.
 *
 * Antes estas funciones vivían en main.js y el canje no tenía ningún
 * llamador (decisión de Jinn en la v2.6.20: canje público desactivado).
 * Ahora Jinn quiere el canje activo (WhatsApp con !canjear y web en /pair),
 * así que la lógica vive aquí: main.js y la web la comparten, y los tests
 * la prueban sin Baileys.
 *
 * REGLA v2.6.55: los tokens NUNCA vencen. `expiresAt` es siempre null al
 * generar, y la validación lo ignora (los códigos viejos guardados CON
 * expiresAt pasan a ser vigentes para siempre sin migrar el archivo).
 * Lo que sí tiene duración es el PREMIUM que da el token (premiumDays;
 * 0 = permanente).
 *
 * Persistencia: data/premium-invites.json (misma carpeta que main.js:
 * settings.storage.dataDir, env DATA_DIR). Sin red, sin API.
 * El token es *bearer*: quien lo tenga lo usa hasta agotar sus usos
 * (default 1, máx. 50). Solo Jinn genera; revocar con !delpremium.
 */

const fs = require("fs");
const path = require("path");
const settings = require("../settings");

// Misma resolución que db.js: DATA_DIR absoluto tal cual, relativo desde cwd.
const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(process.cwd(), rawDataDir);
let FILE = path.join(DATA_DIR, "premium-invites.json");

/** Solo para tests: cambiar el archivo de persistencia. */
function _setFile(p) {
  FILE = p;
}

function loadPremiumCodes() {
  try {
    if (!fs.existsSync(FILE)) return { codes: [] };
    return JSON.parse(fs.readFileSync(FILE, "utf8") || '{"codes":[]}');
  } catch {
    return { codes: [] };
  }
}

function savePremiumCodes(data) {
  try {
    if (!fs.existsSync(path.dirname(FILE))) fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
    return true;
  } catch (_) {
    return false;
  }
}

function generatePremiumCodeToken() {
  // Solo el token legible (sin prefijo ESDEATH). Ejemplo: K7M2-9XQP
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const roll = () => {
    let out = "";
    for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return `${out.slice(0, 4)}-${out.slice(4)}`;
  };
  // v2.6.55 · chequeo de colisión: si el token ya existe, se regenera.
  for (let i = 0; i < 10; i++) {
    const candidate = roll();
    if (!findPremiumCode(candidate)) return candidate;
  }
  return roll();
}

/** Normaliza códigos: quita "ESDEATH-", espacios y unifica guiones. */
function normalizePremiumToken(token) {
  return String(token || "")
    .trim()
    .toUpperCase()
    .replace(/^ESDEATH-?/i, "")
    .replace(/[^A-Z0-9]/g, "");
}

function findPremiumCode(token) {
  const key = normalizePremiumToken(token);
  if (!key) return null;
  const data = loadPremiumCodes();
  return (data.codes || []).find((c) => normalizePremiumToken(c.code) === key) || null;
}

/**
 * Crea un token nuevo y lo guarda. uses: 1–50 (default 1).
 * premiumDays: duración del premium al canjear, 0 = permanente.
 * expiresAt SIEMPRE null: los tokens nunca vencen (v2.6.55).
 * Devuelve la entrada creada o null si no se pudo guardar.
 */
function createPremiumCode({ uses = 1, premiumDays = 30, createdBy = null, note = null } = {}) {
  const data = loadPremiumCodes();
  data.codes = data.codes || [];
  const entry = {
    code: generatePremiumCodeToken(),
    usesLeft: uses,
    maxUses: uses,
    createdAt: Date.now(),
    expiresAt: null, // v2.6.55 · los tokens nunca vencen
    premiumDays,
    createdBy,
    revoked: false,
    used: false,
    redeemedBy: [],
    note: note || null,
  };
  data.codes.push(entry);
  return savePremiumCodes(data) ? entry : null;
}

function validatePremiumCode(token) {
  const key = normalizePremiumToken(token);
  if (!key) return { ok: false, reason: "Escribe el código. Ej: *!canjear K7M2-9XQP*" };
  const data = loadPremiumCodes();
  const entry = (data.codes || []).find((c) => normalizePremiumToken(c.code) === key);
  if (!entry) return { ok: false, reason: "Código inválido o inexistente." };
  if (entry.revoked) return { ok: false, reason: "Este código fue revocado." };
  if (entry.usesLeft <= 0) return { ok: false, reason: "Este código ya no tiene usos disponibles." };
  // v2.6.55 · los tokens nunca vencen: expiresAt (si existe en códigos
  // viejos) se ignora a propósito, no se migra el archivo.
  return { ok: true, entry, key };
}

function redeemPremiumCode(token, redeemedBy, extra = {}) {
  const check = validatePremiumCode(token);
  if (!check.ok) return check;
  const key = check.key;
  const data = loadPremiumCodes();
  const entry = (data.codes || []).find((c) => normalizePremiumToken(c.code) === key);
  if (!entry) return { ok: false, reason: "Código inválido o inexistente." };
  entry.usesLeft -= 1;
  entry.redeemedBy = entry.redeemedBy || [];
  entry.redeemedBy.push({ jid: redeemedBy, at: Date.now(), phone: extra.phone || null });
  if (entry.usesLeft <= 0) entry.used = true;
  savePremiumCodes(data);
  return { ok: true, entry };
}

/**
 * Fecha en que vence el premium que da un token (para la web y el pair).
 * premiumDays 0 (o ausente) = permanente → null.
 */
function premiumUntilFor(entry, now = Date.now()) {
  const days = Number(entry && entry.premiumDays);
  if (!(days > 0)) return null;
  return now + days * 24 * 60 * 60 * 1000;
}

/**
 * Canje para la web (/pair y /api/pair): valida el token y gasta 1 uso.
 * El uso se gasta al generar el código de vinculación: si el usuario
 * nunca vincula el sub con ese código, el uso queda gastado igual.
 * Devuelve { ok, entry, premiumUntil } o { ok: false, reason }.
 */
function redeemTokenForPairing(token, redeemedBy, phone) {
  const check = validatePremiumCode(token);
  if (!check.ok) return { ok: false, reason: check.reason };
  const rd = redeemPremiumCode(token, redeemedBy, { phone: phone || null });
  if (!rd.ok) return { ok: false, reason: rd.reason };
  return { ok: true, entry: rd.entry, premiumUntil: premiumUntilFor(rd.entry) };
}

module.exports = {
  loadPremiumCodes,
  savePremiumCodes,
  generatePremiumCodeToken,
  normalizePremiumToken,
  findPremiumCode,
  createPremiumCode,
  validatePremiumCode,
  redeemPremiumCode,
  premiumUntilFor,
  redeemTokenForPairing,
  _setFile,
};
