/**
 * lib/authCleanup.js
 * Baileys (useMultiFileAuthState) nunca borra session-*.json / sender-key-*.json /
 * pre-key-*.json / app-state-sync-*.json viejos. Con el tiempo la carpeta crece
 * sin límite. Este módulo agenda un barrido periódico que borra SOLO archivos
 * prescindibles con más de maxAgeDays sin modificarse.
 *
 * NUNCA se tocan:
 *  - creds.json
 *  - pre-key-* y app-state-sync-* (nunca, ver isPurgeableSessionFile)
 *  - device-list-*, lid-mapping-* y tctoken-* (nunca: Baileys 7 los
 *    necesita para el mapeo LID/dispositivos, ver isPurgeableSessionFile)
 *  - esdeath-sent-store.json (mensajes enviados para reintentos)
 */
const fs = require("fs");
const path = require("path");

const KEEP_ALWAYS = new Set(["creds.json"]);
const MIN_AGE_DAYS = 30;

/** Archivos de sesión Baileys que sí se pueden purgar por antigüedad. */
function isPurgeableSessionFile(name) {
  if (!name || KEEP_ALWAYS.has(name)) return false;
  // prefijos típicos de multi-file auth state
  // REFUERZO "Esperando mensaje" (2026-11-25): ya NO se borran
  //  - pre-key-*: los pre-keys sin usar ya están subidos a WhatsApp; si alguien
  //    abre sesión con uno que se borró, el bot no puede descifrar su mensaje.
  //    (Baileys borra solo los pre-keys que ya se usaron.)
  //  - app-state-sync-*: son las llaves de sincronización; borrarlas rompe el estado.
  // REFUERZO Baileys 7 (v2.6.73): tampoco se borran
  //  - device-list-*: la lista de dispositivos de cada contacto; sin ella
  //    Baileys no sabe a qué dispositivos cifrar y puede romper el
  //    descifrado y la identidad (contribuía a re-vinculaciones).
  //  - lid-mapping-*: el mapa LID↔número real que Baileys 7 guarda en
  //    disco; borrarlo deja al bot sin resolver remitentes @lid.
  //  - tctoken-*: tokens de confianza de la sesión; borrarlos puede
  //    invalidar la sesión y forzar re-vincular.
  if (/^(device-list|lid-mapping|tctoken)-/i.test(name)) return false;
  // v2.6.219 · Baileys 7.3.1 escribe cada llave con copia atómica:
  // X.json (actual), X.json.bak (versión anterior) y X.json.tmp (a mitad
  // de escritura). Si se borra X.json pero queda X.json.bak, Baileys lee
  // el .bak y "resucita" la sesión vieja; por eso los compañeros .bak/.tmp
  // se tratan igual que su archivo principal.
  return (
    /^session-.*\.json(\.bak|\.tmp)?$/i.test(name) ||
    /^sender-key-.*\.json(\.bak|\.tmp)?$/i.test(name) ||
    /^sender-key-status@broadcast\.json(\.bak|\.tmp)?$/i.test(name)
  );
}

/** v2.6.219 · Borra los compañeros .bak/.tmp de un X.json ya borrado. */
function unlinkCompanions(full) {
  let bytes = 0;
  if (!/\.json$/i.test(full)) return bytes;
  for (const ext of [".bak", ".tmp"]) {
    try {
      const st = fs.statSync(full + ext);
      fs.unlinkSync(full + ext);
      bytes += st.size || 0;
    } catch {}
  }
  return bytes;
}

function safeStatMtime(filePath) {
  try {
    return fs.statSync(filePath).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Limpia una carpeta de auth (principal o de un sub-bot).
 * @returns {{ deleted: number, kept: number, bytes: number }}
 */
function cleanAuthFolder(folder, maxAgeDays, log) {
  const result = { deleted: 0, kept: 0, bytes: 0 };
  if (!folder || !fs.existsSync(folder)) return result;

  // Mínimo 30 días: borrar la sesión o la sender-key de alguien que solo estuvo
  // callado unos días hace que su próximo mensaje llegue como "Esperando mensaje".
  const maxAgeMs = Math.max(MIN_AGE_DAYS, Number(maxAgeDays) || MIN_AGE_DAYS) * 24 * 60 * 60 * 1000;
  const now = Date.now();

  let entries = [];
  try {
    entries = fs.readdirSync(folder);
  } catch (e) {
    try {
      (log?.warn || console.warn)(`[authCleanup] no se pudo leer ${folder}: ${e.message}`);
    } catch (_) {}
    return result;
  }

  for (const name of entries) {
    const full = path.join(folder, name);
    let st;
    try {
      st = fs.statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      // subcarpeta de un sub-bot: limpiar recursivo un nivel
      const sub = cleanAuthFolder(full, maxAgeDays, log);
      result.deleted += sub.deleted;
      result.kept += sub.kept;
      result.bytes += sub.bytes;
      continue;
    }
    if (!st.isFile()) continue;
    if (!isPurgeableSessionFile(name)) {
      result.kept++;
      continue;
    }
    const age = now - st.mtimeMs;
    if (age < maxAgeMs) {
      result.kept++;
      continue;
    }
    try {
      fs.unlinkSync(full);
      result.deleted++;
      result.bytes += st.size || 0;
      result.bytes += unlinkCompanions(full);
    } catch (e) {
      result.kept++;
      try {
        (log?.warn || console.warn)(`[authCleanup] no se pudo borrar ${full}: ${e.message}`);
      } catch (_) {}
    }
  }
  return result;
}

/**
 * Una pasada sobre principal + sub-bots.
 */
function runAuthCleanupOnce({ mainFolder, subBotsFolder, maxAgeDays = 7, log } = {}) {
  const logger = log || console;
  const info = logger.info || logger.log || console.log;
  const total = { deleted: 0, kept: 0, bytes: 0 };

  if (mainFolder) {
    const r = cleanAuthFolder(mainFolder, maxAgeDays, logger);
    total.deleted += r.deleted;
    total.kept += r.kept;
    total.bytes += r.bytes;
  }
  if (subBotsFolder) {
    const r = cleanAuthFolder(subBotsFolder, maxAgeDays, logger);
    total.deleted += r.deleted;
    total.kept += r.kept;
    total.bytes += r.bytes;
  }

  if (total.deleted > 0) {
    const mb = (total.bytes / (1024 * 1024)).toFixed(2);
    try {
      info.call(logger, `[authCleanup] eliminados ${total.deleted} archivos (~${mb} MB), conservados ${total.kept}`);
    } catch (_) {
      console.log(`[authCleanup] eliminados ${total.deleted} archivos (~${mb} MB)`);
    }
  }
  return total;
}

/**
 * Agenda limpieza periódica (una sola vez por proceso).
 * API usada por main.js:
 *   scheduleAuthCleanup({ mainFolder, subBotsFolder, maxAgeDays, intervalMinutes, log })
 */
function scheduleAuthCleanup(opts = {}) {
  const intervalMinutes = Math.max(1, Number(opts.intervalMinutes) || 10);
  const intervalMs = intervalMinutes * 60 * 1000;

  // Primera pasada un poco después del arranque (no bloquear connect)
  const firstDelay = Math.min(30_000, intervalMs);
  setTimeout(() => {
    try {
      runAuthCleanupOnce(opts);
    } catch (e) {
      try {
        (opts.log?.error || console.error)("[authCleanup] error:", e?.message || e);
      } catch (_) {}
    }
  }, firstDelay).unref?.();

  const timer = setInterval(() => {
    try {
      runAuthCleanupOnce(opts);
    } catch (e) {
      try {
        (opts.log?.error || console.error)("[authCleanup] error:", e?.message || e);
      } catch (_) {}
    }
  }, intervalMs);
  timer.unref?.();

  return { stop: () => clearInterval(timer) };
}

module.exports = {
  scheduleAuthCleanup,
  runAuthCleanupOnce,
  cleanAuthFolder,
  isPurgeableSessionFile,
};
