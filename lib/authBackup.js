/**
 * lib/authBackup.js
 * - Copia de seguridad de creds.json (principal y sub-bots)
 * - Restauración si creds.json está corrupto o vacío
 * - Contador de badSession en disco (sobrevive a process.exit)
 */
const fs = require("fs");
const path = require("path");

const CREDS = "creds.json";
const CREDS_BAK = "creds.json.bak";
const CREDS_BAK2 = "creds.json.bak2";
const BAD_SESSION_FILE = ".bad_session_count";

function ensureDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (_) {}
}

function readJsonSafe(file) {
  try {
    const raw = fs.readFileSync(file, "utf8");
    if (!raw || raw.length < 10) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    // Heurística mínima de creds Baileys
    if (!data.me && !data.noiseKey && !data.signedIdentityKey && !data.account) {
      // puede ser creds parciales válidos al inicio; aceptar si tiene algún key
      if (!Object.keys(data).length) return null;
    }
    return data;
  } catch {
    return null;
  }
}

// v2.6.220 · Con FLEET_WORKERS>0 las sesiones de los sub-bots las escribe
// su proceso (fleet-worker.js); el principal no las restaura ni las copia en
// caliente (lo hace el dueño de la sesión antes de abrirla y tras cada
// guardado). Con FLEET_WORKERS=0, igual que antes.
function fleetMasterOwnsNoSubs() {
  return process.env.ESDEATH_FLEET === "1" && !process.env.ESDEATH_FLEET_WORKER;
}

function copyFileSafe(src, dest) {
  try {
    if (process.env.ESDEATH_FLEET === "1") {
      const tmp = `${dest}.${process.pid}.tmp`;
      try { fs.copyFileSync(src, tmp); fs.renameSync(tmp, dest); }
      catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
      return true;
    }
    fs.copyFileSync(src, dest);
    return true;
  } catch {
    return false;
  }
}

/** Backup de creds.json → .bak → .bak2 (rotación simple). */
function backupCreds(folder) {
  if (!folder || !fs.existsSync(folder)) return false;
  const credsPath = path.join(folder, CREDS);
  if (!fs.existsSync(credsPath)) return false;
  if (!readJsonSafe(credsPath)) return false; // no respaldar basura

  const bak = path.join(folder, CREDS_BAK);
  const bak2 = path.join(folder, CREDS_BAK2);
  try {
    if (fs.existsSync(bak)) copyFileSafe(bak, bak2);
    return copyFileSafe(credsPath, bak);
  } catch {
    return false;
  }
}

/** Si creds.json falta o está corrupto, restaura desde .bak / .bak2. */
function restoreCredsIfCorrupt(folder, log) {
  if (!folder) return false;
  ensureDir(folder);
  const credsPath = path.join(folder, CREDS);
  const current = fs.existsSync(credsPath) ? readJsonSafe(credsPath) : null;
  if (current) return false; // sano

  const candidates = [CREDS_BAK, CREDS_BAK2];
  for (const name of candidates) {
    const p = path.join(folder, name);
    if (!fs.existsSync(p)) continue;
    const data = readJsonSafe(p);
    if (!data) continue;
    try {
      fs.copyFileSync(p, credsPath);
      try {
        (log?.warn || console.warn)(`[authBackup] restaurado ${CREDS} desde ${name} en ${folder}`);
      } catch (_) {}
      return true;
    } catch (e) {
      try {
        (log?.error || console.error)(`[authBackup] falló restaurar ${name}:`, e?.message || e);
      } catch (_) {}
    }
  }
  return false;
}

/** Restaura principal + cada subcarpeta de sub-bots. */
function restoreAll({ mainFolder, subBotsFolder } = {}, log) {
  let n = 0;
  if (mainFolder) {
    if (restoreCredsIfCorrupt(mainFolder, log)) n++;
  }
  if (subBotsFolder && fs.existsSync(subBotsFolder) && !fleetMasterOwnsNoSubs()) {
    let entries = [];
    try {
      entries = fs.readdirSync(subBotsFolder);
    } catch (_) {}
    for (const name of entries) {
      const full = path.join(subBotsFolder, name);
      try {
        if (!fs.statSync(full).isDirectory()) continue;
      } catch {
        continue;
      }
      if (restoreCredsIfCorrupt(full, log)) n++;
    }
  }
  return n;
}

/** Backup periódico de creds (principal + sub-bots). */
function scheduleCredsBackup({ mainFolder, subBotsFolder, intervalMinutes = 15 } = {}) {
  const intervalMs = Math.max(5, Number(intervalMinutes) || 15) * 60 * 1000;

  const run = () => {
    try {
      if (mainFolder) backupCreds(mainFolder);
      if (subBotsFolder && fs.existsSync(subBotsFolder) && !fleetMasterOwnsNoSubs()) {
        let entries = [];
        try {
          entries = fs.readdirSync(subBotsFolder);
        } catch (_) {}
        for (const name of entries) {
          const full = path.join(subBotsFolder, name);
          try {
            if (fs.statSync(full).isDirectory()) backupCreds(full);
          } catch (_) {}
        }
      }
    } catch (_) {}
  };

  // primer backup tras arranque
  setTimeout(run, 20_000).unref?.();
  const t = setInterval(run, intervalMs);
  t.unref?.();
  return { stop: () => clearInterval(t) };
}

function badSessionPath(folder) {
  return path.join(folder || ".", BAD_SESSION_FILE);
}

/** Incrementa contador de badSession en disco; devuelve el nuevo valor. */
function noteBadSession(folder) {
  const p = badSessionPath(folder);
  let n = 0;
  try {
    n = parseInt(fs.readFileSync(p, "utf8"), 10) || 0;
  } catch (_) {
    n = 0;
  }
  n += 1;
  try {
    ensureDir(folder || ".");
    fs.writeFileSync(p, String(n), "utf8");
  } catch (_) {}
  return n;
}

/** Limpia el contador (tras conexión estable). */
function clearBadSession(folder) {
  const p = badSessionPath(folder);
  try {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch (_) {}
}

function getBadSessionCount(folder) {
  try {
    return parseInt(fs.readFileSync(badSessionPath(folder), "utf8"), 10) || 0;
  } catch {
    return 0;
  }
}

module.exports = {
  backupCreds,
  restoreCredsIfCorrupt,
  restoreAll,
  scheduleCredsBackup,
  noteBadSession,
  clearBadSession,
  getBadSessionCount,
};
