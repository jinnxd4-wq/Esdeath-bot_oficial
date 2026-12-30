// lib/ramTier.js
// Tamaño del servidor detectado SOLO (v2.6.77): el mismo config sirve
// para todos los servidores, sin configurar núcleos ni RAM uno por uno.
//
// La RAM se obtiene (en este orden) de:
//   1. SERVER_RAM_GB (variable de entorno, ej. 2)  ← solo si quieres fijarla
//   2. El límite del contenedor (cgroup v2/v1: Pterodactyl, Docker…)
//   3. La RAM total de la máquina (os.totalmem)
//
// De la RAM detectada salen, sin tocar nada:
//   - Techo de memoria de memGuard: 83% de la RAM (1 GB → 850 MB,
//     3 GB → 2550 MB, 4 GB → 3400 MB), con mínimo 700 MB.
//   - Límite de sub-bots: los que caben en ese techo a ~24 MB por sub
//     (base ~200 MB del principal), sin pasar de 60 por núcleo ni de
//     300 en total. Es un TECHO: el control real de RAM lo hacen la
//     admisión por memoria de !code, la carga escalonada al arrancar
//     y memGuard, que suelta sub-bots inactivos.
// Si defines MAX_SUBBOTS o MEM_LIMIT_MB (panel o config.js), mandan esos.
const fs = require("fs");
const os = require("os");
const path = require("path");

const GB = 1024 * 1024 * 1024;

// Carpetas cgroup que aplican a ESTE proceso: la raíz y la ruta real
// del contenedor según /proc/self/cgroup (con sus carpetas padre).
// v2.6.78: algunos paneles ponen el límite en la carpeta del
// contenedor y dejan la raíz en "max"; mirar solo la raíz hacía que
// el bot viera la RAM de la máquina anfitriona (en Cafirexos se vio
// un techo de 3400 MB en un plan de 1 GiB). Se toma el límite menor
// de todas las carpetas que aplican.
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

function readCgroupLimit() {
  // ESDEATH_CGROUP_MEM_FILE solo existe para los tests (archivo falso).
  if (process.env.ESDEATH_CGROUP_MEM_FILE) {
    try {
      const v = fs.readFileSync(process.env.ESDEATH_CGROUP_MEM_FILE, "utf8").trim();
      const n = Number(v);
      if (v && v !== "max" && Number.isFinite(n) && n > 0 && n < 1024 * GB) return n;
    } catch (_) {}
    return null;
  }
  const hard = [];
  const soft = [];
  for (const d of cgroupDirs()) {
    for (const [file, bucket] of [
      ["memory.max", hard],               // cgroup v2, límite duro
      ["memory.limit_in_bytes", hard],    // cgroup v1, límite duro
      ["memory.high", soft],              // cgroup v2, límite blando (≈ plan en algunos paneles)
      ["memory.soft_limit_in_bytes", soft], // cgroup v1, límite blando
    ]) {
      try {
        const v = fs.readFileSync(path.join(d, file), "utf8").trim();
        if (!v || v === "max") continue;
        const n = Number(v);
        // valores enormes = "sin límite"
        if (Number.isFinite(n) && n > 0 && n < 1024 * GB) bucket.push(n);
      } catch (_) {}
    }
  }
  if (hard.length) return Math.min(...hard);
  if (soft.length) return Math.min(...soft);
  return null;
}

function detectRamGb() {
  const env = Number(process.env.SERVER_RAM_GB);
  if (Number.isFinite(env) && env > 0) return { gb: env, source: "SERVER_RAM_GB" };
  const cg = readCgroupLimit();
  if (cg) return { gb: cg / GB, source: "cgroup" };
  return { gb: os.totalmem() / GB, source: "os.totalmem" };
}

// Detección de servidor grande tipo Nodaroo (v2.6.115): 6 GB de RAM
// (su plan gratis) o señales del panel. En un servidor así el cupo de
// sub-bots sube a 300 automáticamente; la RAM real la sigue cuidando
// memGuard (apaga inactivos y los reactiva cuando baja la memoria) y
// la admisión por memoria de !code, así que 300 es el cupo de vínculos,
// no una promesa de 300 activos a la vez.
function detectBigServer(gb) {
  try {
    if (/nodaroo/i.test(os.hostname())) return true;
  } catch (_) {}
  const memEnv = Number(process.env.SERVER_MEMORY);
  if (Number.isFinite(memEnv) && memEnv >= 5500) return true;
  if (gb >= 5.5) return true;
  return false;
}

function getTier() {
  const { gb, source } = detectRamGb();
  const detectedMb = Math.max(256, Math.round(gb * 1024));
  // Techo de memGuard: 83% de la RAM detectada (reproduce los techos
  // de siempre: 850 / 1700 / 2550 y da 3400 en 4 GB), mínimo 700 MB.
  // El 17% restante es el margen para el sistema y los picos.
  let memLimitMb = Math.round(detectedMb * 0.83);
  if (memLimitMb < 700) memLimitMb = 700;
  // Sub-bots que caben: ~24 MB por sub sobre una base de ~200 MB,
  // con tope de 60 por núcleo (la CPU manda en servidores flojos).
  const ramCap = Math.floor((memLimitMb - 200) / 24);
  let cpuCap = 300;
  try {
    cpuCap = require("./cpuInfo").getCpuInfo().cpus * 60;
  } catch (_) {}
  const bigServer = detectBigServer(gb);
  const maxSubbots = bigServer ? 300 : Math.max(10, Math.min(300, ramCap, cpuCap));
  return {
    detectedGb: gb,
    source,
    ramGb: Math.round(gb * 10) / 10,
    maxSubbots,
    memLimitMb,
    bigServer,
  };
}

module.exports = { getTier, detectRamGb, detectBigServer };
