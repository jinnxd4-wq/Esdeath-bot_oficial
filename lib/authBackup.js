// ============================================
//   lib/authBackup.js — Protección de la sesión
//   (evita tener que volver a vincular por terminal)
// ============================================
// useMultiFileAuthState escribe creds.json sin escritura atómica: si el proceso
// muere justo ahí (process.exit del manejador de errores, reinicio del panel,
// redeploy) el archivo queda a medias, Baileys lo lee como inválido, crea
// credenciales NUEVAS y el bot pide vincular otra vez.
//
// Esto mantiene una copia sana (creds.json.bak, escrita de forma atómica) y la
// restaura al arrancar si creds.json está corrupto. También lleva el conteo de
// badSession en disco (la marca en memoria se perdía con process.exit).

const fs = require("fs");
const path = require("path");

const CREDS = "creds.json";
const BAK = "creds.json.bak";
const BADSESSION_FILE = "badsession.json";

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}
function looksLikeCreds(o) {
  return !!o && typeof o === "object" && !!o.noiseKey && !!o.signedIdentityKey && !!o.advSecretKey;
}
function writeAtomic(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function listSessionFolders({ mainFolder, subBotsFolder } = {}) {
  const dirs = [];
  if (mainFolder) dirs.push(mainFolder);
  if (subBotsFolder && fs.existsSync(subBotsFolder)) {
    try {
      for (const e of fs.readdirSync(subBotsFolder, { withFileTypes: true })) {
        if (e.isDirectory()) dirs.push(path.join(subBotsFolder, e.name));
      }
    } catch {}
  }
  return dirs;
}

/** Si creds.json existe pero está corrupto y hay copia sana, la restaura. */
function restoreCredsIfCorrupt(folder, log) {
  const creds = path.join(folder, CREDS);
  const bak = path.join(folder, BAK);
  if (!fs.existsSync(creds)) return false;
  if (looksLikeCreds(readJson(creds))) return false;
  const good = readJson(bak);
  if (!looksLikeCreds(good)) {
    log?.warn?.(`creds.json corrupto en ${folder} y sin copia válida: no se pudo restaurar.`);
    return false;
  }
  try {
    fs.copyFileSync(creds, path.join(folder, `creds.corrupt.${Date.now()}.json`));
  } catch {}
  writeAtomic(creds, fs.readFileSync(bak));
  log?.warn?.(`creds.json corrupto en ${folder}: restaurado desde creds.json.bak (no hace falta volver a vincular).`);
  return true;
}

/** Copia sana de creds.json (solo si es una sesión vinculada y válida). */
function backupCreds(folder) {
  const creds = path.join(folder, CREDS);
  if (!fs.existsSync(creds)) return false;
  let raw;
  try { raw = fs.readFileSync(creds); } catch { return false; }
  let obj;
  try { obj = JSON.parse(raw.toString("utf8")); } catch { return false; }
  if (!looksLikeCreds(obj) || !obj.me) return false; // no pisar una copia buena con creds sin vincular
  const bak = path.join(folder, BAK);
  try {
    if (fs.existsSync(bak) && fs.readFileSync(bak).equals(raw)) return false; // sin cambios
    writeAtomic(bak, raw);
    return true;
  } catch { return false; }
}

function restoreAll(opts, log) {
  for (const dir of listSessionFolders(opts)) {
    try { restoreCredsIfCorrupt(dir, log); } catch {}
  }
}

function scheduleCredsBackup({ mainFolder, subBotsFolder, intervalMinutes = 5 } = {}) {
  const run = () => { for (const dir of listSessionFolders({ mainFolder, subBotsFolder })) backupCreds(dir); };
  setTimeout(run, 60_000).unref?.();
  const t = setInterval(run, intervalMinutes * 60 * 1000);
  t.unref?.();
  return t;
}

// ── Conteo de badSession persistente ─────────────────────────────────────
function noteBadSession(folder, windowMs = 30 * 60 * 1000) {
  const file = path.join(folder, BADSESSION_FILE);
  const now = Date.now();
  const prev = readJson(file);
  const times = (Array.isArray(prev?.times) ? prev.times : []).filter((t) => now - t < windowMs);
  times.push(now);
  try { writeAtomic(file, JSON.stringify({ times })); } catch {}
  return times.length;
}
function clearBadSession(folder) {
  try { fs.unlinkSync(path.join(folder, BADSESSION_FILE)); } catch {}
}

module.exports = { restoreAll, restoreCredsIfCorrupt, backupCreds, scheduleCredsBackup, noteBadSession, clearBadSession };
