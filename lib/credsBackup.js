"use strict";
/**
 * lib/credsBackup.js (v2.6.62)
 * Respaldo de creds.json DESPUÉS de cada guardado exitoso de Baileys
 * (creds.update → saveCreds), con throttle de 5 s por sesión y solo si
 * el JSON parsea. Complementa el respaldo periódico de
 * lib/authBackup.js (cada 15 min): si el proceso muere a mitad de una
 * escritura, la copia .bak queda como mucho a 5 s del último guardado
 * bueno, no a 15 min.
 *
 * restoreIfCorrupt() se llama justo antes de useMultiFileAuthState en
 * cada sesión (principal y sub-bots): si creds.json falta o no parsea
 * y hay un .bak válido, lo restaura y lo loguea.
 *
 * Nada de esto lanza errores: un fallo de respaldo jamás debe tumbar
 * el bot ni impedir una conexión.
 */
const authBackup = require("./authBackup");

const THROTTLE_MS = 5000;
const _lastBackupAt = new Map(); // folder -> timestamp

function backupAfterSave(folder) {
  try {
    if (!folder) return false;
    const now = Date.now();
    if (now - (_lastBackupAt.get(folder) || 0) < THROTTLE_MS) return false;
    _lastBackupAt.set(folder, now);
    // backupCreds ya valida que el JSON parsea antes de copiar.
    return authBackup.backupCreds(folder);
  } catch {
    return false;
  }
}

function restoreIfCorrupt(folder, log) {
  try {
    return authBackup.restoreCredsIfCorrupt(folder, log);
  } catch {
    return false;
  }
}

module.exports = {
  backupAfterSave,
  restoreIfCorrupt,
  _test: { THROTTLE_MS, _lastBackupAt },
};
