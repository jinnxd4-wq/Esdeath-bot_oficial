/**
 * lib/cpuInfo.js — Detecta cuántos CPU tiene REALMENTE el servidor y
 * ajusta el bot a eso.
 *
 * Orden de detección:
 *   1. SERVER_CPUS (variable de entorno, ej. 3)  ← lo más fiable
 *   2. Límite del contenedor (cgroup v2/v1). En Pterodactyl/Cafirexos el
 *      plan de "3 CPU" es un límite de cgroup, y os.cpus() suele mostrar
 *      TODOS los núcleos de la máquina física (ej. 32), lo cual engaña.
 *   3. os.availableParallelism() / os.cpus().length
 *
 * Qué se adapta con el número de CPU:
 *   - UV_THREADPOOL_SIZE: hilos para disco, compresión, cifrado y el
 *     PNG de las tarjetas → ese trabajo corre en los OTROS núcleos.
 *   - Cuántos ffmpeg/tarjetas en vídeo a la vez (heavySlots).
 *   - Hilos que usa cada ffmpeg.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

// Carpetas cgroup que aplican a ESTE proceso (raíz + ruta real del
// contenedor según /proc/self/cgroup, con sus padres). v2.6.78:
// igual que en lib/ramTier.js, el límite puede vivir en la carpeta
// del contenedor y no en la raíz; vale la cuota menor que aplique.
function cgroupDirs() {
  const root = process.env.ESDEATH_CGROUP_ROOT || "/sys/fs/cgroup";
  const dirs = new Set([root]);
  try {
    const proc = fs.readFileSync(process.env.ESDEATH_PROC_CGROUP_FILE || "/proc/self/cgroup", "utf8");
    for (const line of proc.split("\n")) {
      const parts = line.split(":");
      if (parts.length < 3) continue;
      const ctrls = parts[1];
      const p = parts.slice(2).join(":").trim();
      if (!p || p === "/") continue;
      const bases = ctrls === "" ? [root] : ctrls.split(",").map((c) => path.join(root, c));
      for (const b of bases) {
        let d = path.join(b, p);
        while (d === root || d.startsWith(root + path.sep)) {
          dirs.add(d);
          if (d === root) break;
          d = path.dirname(d);
        }
      }
    }
  } catch (_) {}
  return [...dirs];
}

function readCgroupCpus() {
  // ESDEATH_CGROUP_CPU_FILE solo existe para los tests (archivo falso).
  if (process.env.ESDEATH_CGROUP_CPU_FILE) {
    try {
      const v = fs.readFileSync(process.env.ESDEATH_CGROUP_CPU_FILE, "utf8").trim().split(/\s+/);
      if (v[0] !== "max") {
        const q = Number(v[0]), p = Number(v[1] || 100000);
        if (q > 0 && p > 0) return q / p;
      }
    } catch (_) {}
    return null;
  }
  const ratios = [];
  for (const d of cgroupDirs()) {
    // cgroup v2: "max 100000" o "300000 100000" (cuota periodo)
    try {
      const v = fs.readFileSync(path.join(d, "cpu.max"), "utf8").trim().split(/\s+/);
      if (v[0] !== "max") {
        const q = Number(v[0]), p = Number(v[1] || 100000);
        if (q > 0 && p > 0) ratios.push(q / p);
      }
    } catch (_) {}
    // cgroup v1
    try {
      const q = Number(fs.readFileSync(path.join(d, "cpu.cfs_quota_us"), "utf8"));
      const p = Number(fs.readFileSync(path.join(d, "cpu.cfs_period_us"), "utf8"));
      if (q > 0 && p > 0) ratios.push(q / p);
    } catch (_) {}
  }
  return ratios.length ? Math.min(...ratios) : null;
}

let _info = null;
function getCpuInfo() {
  if (_info) return _info;
  const hostCpus =
    (typeof os.availableParallelism === "function" ? os.availableParallelism() : 0) ||
    (os.cpus() || []).length || 1;
  let cpus, source;
  const env = Number(process.env.SERVER_CPUS);
  if (Number.isFinite(env) && env > 0) { cpus = env; source = "SERVER_CPUS"; }
  else {
    const cg = readCgroupCpus();
    if (cg) { cpus = Math.min(cg, hostCpus); source = "contenedor"; }
    else { cpus = hostCpus; source = "sistema"; }
  }
  const whole = Math.max(1, Math.floor(cpus + 0.25)); // 2.8 → 3, 0.5 → 1
  // Núcleos "libres" además del principal (que corre el JS del bot)
  const spare = Math.max(1, whole - 1);
  _info = {
    cpus: whole,
    raw: Number(cpus.toFixed(2)),
    hostCpus,
    source,
    threadPool: Math.min(16, Math.max(4, whole * 2)),
    heavySlots: Math.min(4, spare),          // ffmpeg / vídeos a la vez
    ffmpegThreads: Math.max(1, Math.floor(spare / Math.min(4, spare))),
  };
  return _info;
}

/** Debe llamarse ANTES de usar disco/cifrado por primera vez (inicio de index.js). */
function applyThreadPool() {
  const info = getCpuInfo();
  if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = String(info.threadPool);
  return info;
}

// ── Cola para trabajos pesados (ffmpeg, tarjetas en vídeo) ──
let active = 0;
const waiters = [];
async function withHeavySlot(fn) {
  const max = getCpuInfo().heavySlots;
  if (active >= max) await new Promise((r) => waiters.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    const next = waiters.shift();
    if (next) next();
  }
}

/** Codifica un canvas en un hilo aparte (no congela el bot) si se puede. */
async function encodeCanvas(canvas, format = "png", quality) {
  if (typeof canvas.encode === "function") {
    try {
      return format === "jpeg" ? await canvas.encode("jpeg", quality ?? 90) : await canvas.encode(format);
    } catch (_) {}
  }
  return canvas.toBuffer(format === "jpeg" ? "image/jpeg" : `image/${format}`);
}

module.exports = { getCpuInfo, applyThreadPool, withHeavySlot, encodeCanvas };
