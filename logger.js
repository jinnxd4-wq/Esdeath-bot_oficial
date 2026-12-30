// ============================================
//           LOGGER DE ERRORES
//   Guarda los errores en /logs/errors-YYYY-MM-DD.log
//   además de mostrarlos en consola. Pensado para servidores
//   con RAM ajustada (Pterodactyl): no guarda nada en memoria,
//   escribe directo a disco con fs.appendFile (async, no bloquea
//   el event loop) y borra logs viejos para no llenar el disco.
// ============================================

const fs = require("fs");
const path = require("path");

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, "logs");
const MAX_LOG_DAYS = Number(process.env.LOG_MAX_DAYS || 7);

try {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
} catch (e) {
  console.error("❌ No se pudo crear la carpeta de logs:", e.message);
}

function todayFileName() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `errors-${yyyy}-${mm}-${dd}.log`;
}

function cleanOldLogs() {
  fs.readdir(LOG_DIR, (err, files) => {
    if (err) return;
    const cutoff = Date.now() - MAX_LOG_DAYS * 24 * 60 * 60 * 1000;
    for (const file of files) {
      if (!file.startsWith("errors-") || !file.endsWith(".log")) continue;
      const filePath = path.join(LOG_DIR, file);
      fs.stat(filePath, (statErr, stats) => {
        if (statErr) return;
        if (stats.mtimeMs < cutoff) fs.unlink(filePath, () => {});
      });
    }
  });
}

/** Errores esperados / ruido de red: no llenar el log con stack completo. */
const NOISE_RE =
  /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|AbortError|operation was aborted|getaddrinfo|Respuesta no-JSON|Cannot POST|socket hang up|network timeout|fetch failed/i;

/** Rate-limit por contexto: máx 1 log a disco cada 60s por misma clave. */
const _lastDisk = new Map();
const DISK_COOLDOWN_MS = 60_000;

function isNoise(message, err) {
  const name = err && err.name ? err.name : "";
  const code = err && err.code ? err.code : "";
  return (
    NOISE_RE.test(String(message)) ||
    NOISE_RE.test(name) ||
    /ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|ABORT_ERR/.test(code)
  );
}

/**
 * @param {string} context
 * @param {Error|any} err
 */
let _tlAt = 0, _tlCount = 0;
function logError(context, err) {
  // v2.6.227 · Envío frenado por el escudo (WhatsApp limitó la cuenta): no es
  // un fallo del bot. Una línea por minuto en consola, nada al disco.
  if (err && err.code === "ESDEATH_TIMELOCK") {
    _tlCount++;
    if (Date.now() - _tlAt > 60_000) { _tlAt = Date.now(); console.warn(`🛡️ ${_tlCount} envío(s) frenados: cuenta limitada por WhatsApp (último en ${context})`); _tlCount = 0; }
    return;
  }
  const timestamp = new Date().toISOString();
  const message = err && err.message ? err.message : String(err);
  const noise = isNoise(message, err);

  if (noise) {
    // Una línea corta en consola, sin stack
    console.warn(`⚠️  [${context}] ${String(message).slice(0, 160)}`);
  } else {
    console.error(`❌ [${context}] ${message}`);
  }

  // Disco: ruido con cooldown; errores reales siempre
  const key = `${context}|${String(message).slice(0, 80)}`;
  const now = Date.now();
  if (noise) {
    const last = _lastDisk.get(key) || 0;
    if (now - last < DISK_COOLDOWN_MS) return;
    _lastDisk.set(key, now);
  }

  const stack = noise
    ? "(ruido de red / API — stack omitido)"
    : err && err.stack
      ? err.stack
      : "(sin stack trace)";
  const line = `[${timestamp}] [${context}] ${String(message).slice(0, 500)}\n${stack}\n\n`;
  const filePath = path.join(LOG_DIR, todayFileName());
  fs.appendFile(filePath, line, (err2) => {
    if (err2) console.error("❌ No se pudo escribir en el log de errores:", err2.message);
  });
}

cleanOldLogs();
setInterval(cleanOldLogs, 24 * 60 * 60 * 1000);

module.exports = { logError };
