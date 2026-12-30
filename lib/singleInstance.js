// lib/singleInstance.js — una sola instancia del bot por despliegue (v2.6.51).
//
// Causa raíz de las alertas de "sesión duplicada": el panel y el supervisor
// pueden relanzar el bot a la vez, o un redeploy arranca el proceso nuevo
// antes de que muera el viejo. Los dos procesos pelean por la misma sesión
// (440 mutuos) y el guard pausa el bot 30 min.
//
// El lock se toma en el proceso LANZADOR (index.js, antes del supervisor):
// si otro `node index.js` de la misma carpeta ya corre, el segundo sale
// limpio con un mensaje claro, sin lanzar otro bot hijo ni entrar en bucle
// de relanzamientos. El lock vive en data/.esdeath.lock (data/ no se
// empaqueta en el zip). Si el proceso anterior murió sin borrar el lock
// (SIGKILL), se detecta por PID muerto y se recupera solo.
//
// v2.6.57 · El lock de carpeta NO ve una segunda copia en OTRA carpeta:
// cada despliegue tiene su propio data/.esdeath.lock. Por eso index.js
// toma además un lock GLOBAL en el /tmp del servidor
// (defaultGlobalLockPath): dos copias en el mismo contenedor comparten
// /tmp y la segunda no arranca. LÍMITE: si las dos copias corren en
// servidores distintos, ningún lock local ayuda — ahí solo queda el guard
// de sesión (que ya detecta el patrón y avisa). Para desactivar el lock
// global (dos bots distintos a propósito en el mismo servidor):
// ESDEATH_GLOBAL_LOCK=off.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

function defaultLockPath() {
  return path.join(__dirname, "..", "data", ".esdeath.lock");
}

function defaultGlobalLockPath() {
  return path.join(os.tmpdir(), ".esdeath.lock");
}

function pidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === "EPERM"; // existe pero no se puede señalizar
  }
}

// v2.6.62 · PID reciclado: en contenedores el PID guardado en el lock
// (p. ej. 7) puede pasar a ser OTRO proceso cuando el bot muere. Solo
// comprobar existencia (kill(pid, 0)) rechazaba todo arranque nuevo
// para siempre ("Ya hay otra instancia (PID 7)") aunque el bot ya no
// corriera. Ahora se verifica que el PID ES este bot leyendo
// /proc/<pid>/cmdline: debe ser un `node` corriendo el index.js de la
// carpeta que tomó el lock (campo dir). Si el cmdline no coincide, el
// lock es huérfano y se recupera. Si /proc no está disponible, se cae
// al chequeo de existencia de siempre (bloquear: conservador).
function readProcCmdline(pid) {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
    const parts = raw.split("\0").filter(Boolean);
    return parts.length ? parts.join(" ") : "";
  } catch {
    return null; // sin /proc (no-Linux, proceso ya ido, sin permiso)
  }
}

function readProcCwd(pid) {
  try {
    return fs.readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    return null;
  }
}

function cmdlineIsThisBot(cmdline, lockDir, cwd) {
  const tokens = String(cmdline || "").split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  const nodeOk = tokens.some((t) => /(^|\/)node(\.exe)?$/.test(t));
  if (!nodeOk) return false;
  const script = tokens.find((t) => /(^|\/)index\.js$/.test(t));
  if (!script) return false;
  const dir = lockDir ? path.resolve(String(lockDir)) : null;
  if (path.isAbsolute(script)) {
    if (!dir) return true;
    return path.resolve(path.dirname(script)) === dir;
  }
  // Script relativo ("index.js" / "./index.js"): manda el cwd del proceso.
  if (cwd) return dir ? path.resolve(cwd) === dir : true;
  return true; // sin cwd legible: conservador (se bloquea, evita 440)
}

function pidIsThisBot(pid, lockDir, deps = {}) {
  const isAlive = deps.isAlive || pidAlive;
  if (!isAlive(pid)) return false;
  if (pid === process.pid) return true; // el lock ya lo tiene ESTE proceso
  const readCmdline = deps.readCmdline || readProcCmdline;
  const readCwd = deps.readCwd || readProcCwd;
  const cmdline = readCmdline(pid);
  if (cmdline === null) return true; // sin /proc: chequeo de existencia
  return cmdlineIsThisBot(cmdline, lockDir, readCwd(pid));
}

function readLock(lockPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    return raw && typeof raw.pid === "number" ? raw : null;
  } catch {
    return null;
  }
}

function writeLock(lockPath) {
  const fd = fs.openSync(lockPath, "wx");
  // Se guarda la carpeta que tomó el lock: si otra copia choca con él, el
  // mensaje dice dónde está la copia que ya corre.
  fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now(), dir: process.cwd() }));
  fs.closeSync(fd);
}

/**
 * Intenta tomar el lock. Devuelve { ok: true, ... } o { ok: false, pid?, error? }.
 * Si el lock existe y su PID sigue vivo CON ESTE BOT (ver pidIsThisBot),
 * NO se toma. Si el PID murió, fue reciclado por otro proceso o el lock
 * está corrupto, se recupera (recovered: true + recoveredReason).
 * deps (para tests): { isAlive, readCmdline, readCwd }.
 */
function acquireLock(lockPath = defaultLockPath(), deps = {}) {
  try { fs.mkdirSync(path.dirname(lockPath), { recursive: true }); } catch {}
  try {
    writeLock(lockPath);
    return { ok: true, pid: process.pid, lockPath };
  } catch (e) {
    if (!e || e.code !== "EEXIST") return { ok: false, error: e?.message || String(e), lockPath };
  }
  const prev = readLock(lockPath);
  if (prev && pidIsThisBot(prev.pid, prev.dir, deps)) {
    return { ok: false, pid: prev.pid, dir: prev.dir || null, lockPath };
  }
  // Lock huérfano: proceso muerto, PID reciclado por otro proceso o
  // lock corrupto. Se recupera.
  const isAlive = deps.isAlive || pidAlive;
  const recoveredReason = !prev
    ? "lock-corrupto"
    : !isAlive(prev.pid)
      ? "pid-muerto"
      : "pid-reciclado";
  try { fs.unlinkSync(lockPath); } catch {}
  try {
    writeLock(lockPath);
    return { ok: true, pid: process.pid, lockPath, recovered: true, recoveredReason, prevPid: prev?.pid || null };
  } catch (e2) {
    return { ok: false, error: e2?.message || String(e2), lockPath };
  }
}

function releaseLock(lockPath = defaultLockPath()) {
  try {
    const prev = readLock(lockPath);
    if (prev && prev.pid === process.pid) fs.unlinkSync(lockPath);
  } catch {}
}

module.exports = {
  acquireLock, releaseLock, pidAlive, defaultLockPath, defaultGlobalLockPath,
  // v2.6.62 · verificación anti PID-reciclado (exportado para tests)
  pidIsThisBot, cmdlineIsThisBot, readProcCmdline, readProcCwd,
};
