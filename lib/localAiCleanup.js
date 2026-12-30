// v2.6.179 · Jinn abandonó la IA local («olvida lo de la IA local»,
// 2026-12-21). El kit vivía fuera del zip en el servidor (carpeta ia/
// con el GGUF y plugins/iaexperta.js), y un zip de actualización no
// puede borrar archivos del servidor. Esta limpieza al arrancar, antes
// de cargar plugins, detiene el proceso si seguía vivo y borra SOLO
// esas dos rutas exactas. Idempotente: sin restos, no hace nada.
const fs = require("fs");
const path = require("path");

function _pidEsIaLocal(pid) {
  // Seguridad: solo matar si el cmdline confirma que es el servidor IA.
  try {
    const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
    return /servidor\.js|llama-server/.test(cmd);
  } catch {
    return false; // sin /proc no se mata a ciegas
  }
}

function cleanupLocalAi(baseDir = process.cwd()) {
  const removed = [];
  const iaDir = path.join(baseDir, "ia");
  const pluginFile = path.join(baseDir, "plugins", "iaexperta.js");

  // 1) Detener llama-server si quedó corriendo (pidfile del kit).
  try {
    const pid = Number(fs.readFileSync(path.join(iaDir, "ia.pid"), "utf8").trim());
    if (pid > 1 && pid !== process.pid && _pidEsIaLocal(pid)) {
      process.kill(pid, "SIGTERM");
      removed.push(`proceso IA detenido (PID ${pid})`);
    }
  } catch (_) {}

  // 2) Borrar plugin y carpeta, solo esas rutas exactas.
  try {
    if (fs.existsSync(pluginFile)) { fs.unlinkSync(pluginFile); removed.push("plugins/iaexperta.js"); }
  } catch (_) {}
  try {
    if (fs.existsSync(iaDir)) { fs.rmSync(iaDir, { recursive: true, force: true }); removed.push("ia/"); }
  } catch (_) {}

  if (removed.length) {
    console.log(`[v2.6.179] IA local eliminada: ${removed.join(", ")}`);
  }
  return removed;
}

module.exports = { cleanupLocalAi };
