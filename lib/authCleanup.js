// ============================================
//   lib/authCleanup.js — Limpieza de sesiones
//   viejas en carpetas de auth de Baileys
//   (useMultiFileAuthState)
// ============================================
//
// PROBLEMA que soluciona:
// useMultiFileAuthState() de Baileys escribe un archivo por cada clave de
// Signal Protocol que se genera (session-<jid>.json, sender-key-*.json,
// pre-key-*.json, etc). Baileys NUNCA borra estos archivos por su cuenta,
// así que la carpeta de auth crece sin límite con el tiempo (uno por cada
// chat/grupo/participante con el que el bot intercambia claves). Esto:
//   1. Vuelve cada vez más lento el arranque (readdir + reads en cada boot).
//   2. Aumenta el uso de disco sin necesidad.
//   3. Puede contribuir a errores de sesión (badSession) si el store queda
//      inconsistente con archivos huérfanos muy viejos.
//
// SOLUCIÓN:
// Un barrido periódico que borra SOLO archivos de sesión "descartables"
// (session-*.json, sender-key-*.json, pre-key-*.json) que no se han
// tocado en N días. Los archivos CRÍTICOS nunca se tocan:
//   - creds.json              (identidad del bot, sin esto se pierde la sesión)
//   - app-state-sync-*.json   (sincronización de estado de la app)
//
// Esto es seguro porque Baileys regenera sesiones de Signal Protocol
// automáticamente la próxima vez que necesita hablar con ese JID (es
// justamente el mecanismo normal de "session establishment" del protocolo).
// Lo único que se pierde al borrar una sesión vieja es tener que
// renegociarla una vez más (invisible para el usuario), no la sesión
// principal del bot.

const fs = require("fs");
const path = require("path");

// Prefijos de archivos que SÍ se pueden borrar si están viejos.
// FIX: sender-key-* (claves de grupo) y pre-key-* (subidas a WhatsApp esperando
// uso) NO se pueden borrar por antigüedad: rompen el cifrado ("Esperando mensaje")
// en grupos poco activos. Solo se limpian sesiones 1:1 viejas.
const PRUNABLE_PREFIXES = ["session-"];

// Archivos que NUNCA se deben borrar bajo ninguna circunstancia.
const PROTECTED_FILES = new Set(["creds.json"]);
const PROTECTED_PREFIXES = ["app-state-sync-"];

function isPrunable(filename) {
  if (PROTECTED_FILES.has(filename)) return false;
  if (PROTECTED_PREFIXES.some((p) => filename.startsWith(p))) return false;
  return PRUNABLE_PREFIXES.some((p) => filename.startsWith(p)) && filename.endsWith(".json");
}

/**
 * Limpia una carpeta de auth (una sola, no recursivo).
 * @param {string} folder - ruta a la carpeta (ej. auth_info, o auth_info_subbots/<jid>)
 * @param {number} maxAgeDays - antigüedad mínima (por mtime) para borrar un archivo
 * @returns {{scanned:number, deleted:number, freedBytes:number, errors:number}}
 */
function pruneAuthFolder(folder, maxAgeDays = 7) {
  const result = { scanned: 0, deleted: 0, freedBytes: 0, errors: 0 };
  if (!fs.existsSync(folder)) return result;

  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return result;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!isPrunable(entry.name)) continue;

    result.scanned++;
    const fullPath = path.join(folder, entry.name);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.mtimeMs < cutoff) {
        result.freedBytes += stat.size;
        fs.unlinkSync(fullPath);
        result.deleted++;
      }
    } catch {
      result.errors++;
    }
  }

  return result;
}

/**
 * Limpia la carpeta de auth principal + todas las subcarpetas de sub-bots.
 * Pensado para llamarse una vez al arrancar y luego con un setInterval.
 */
function pruneAllAuthFolders({ mainFolder, subBotsFolder, maxAgeDays = 7, log } = {}) {
  const totals = { scanned: 0, deleted: 0, freedBytes: 0, errors: 0 };

  const add = (r) => {
    totals.scanned += r.scanned;
    totals.deleted += r.deleted;
    totals.freedBytes += r.freedBytes;
    totals.errors += r.errors;
  };

  if (mainFolder) add(pruneAuthFolder(mainFolder, maxAgeDays));

  if (subBotsFolder && fs.existsSync(subBotsFolder)) {
    let subDirs = [];
    try {
      subDirs = fs
        .readdirSync(subBotsFolder, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => path.join(subBotsFolder, e.name));
    } catch {
      // carpeta de sub-bots no accesible, se ignora
    }
    for (const dir of subDirs) add(pruneAuthFolder(dir, maxAgeDays));
  }

  if (log && (totals.deleted > 0 || totals.errors > 0)) {
    const freedMB = (totals.freedBytes / 1024 / 1024).toFixed(2);
    log.info(
      `🧹 Limpieza de sesiones: ${totals.deleted}/${totals.scanned} archivos borrados (${freedMB} MB liberados)` +
        (totals.errors > 0 ? `, ${totals.errors} errores` : "")
    );
  }

  return totals;
}

/**
 * Arranca un barrido periódico (una vez al iniciar + cada `intervalMinutes`).
 * Devuelve el interval handle por si se necesita limpiar con clearInterval.
 */
function scheduleAuthCleanup({ mainFolder, subBotsFolder, maxAgeDays = 7, intervalMinutes = 10, log } = {}) {
  // Barrido inicial (con un pequeño delay para no competir con el arranque
  // del socket, que es lo más sensible a latencia justo al boot).
  setTimeout(() => {
    pruneAllAuthFolders({ mainFolder, subBotsFolder, maxAgeDays, log });
  }, 30_000);

  return setInterval(() => {
    pruneAllAuthFolders({ mainFolder, subBotsFolder, maxAgeDays, log });
  }, intervalMinutes * 60 * 1000);
}

module.exports = { pruneAuthFolder, pruneAllAuthFolders, scheduleAuthCleanup };
