// lib/memGuard.js
// Vigila la RAM del proceso y la registra cada 5 min.
// v2.6.86 · Por defecto YA NO reinicia el proceso solo:
//   - MAX_UPTIME_HOURS=0 (antes 24 → reinicio diario automático)
//   - No reinicia por RSS salvo MEM_RESTART=1
//   - No apaga sub-bots (el shed quedó desactivado en subbots-engine)
// Si quieres el reinicio preventivo viejo:
//   MEM_RESTART=1 y/o MAX_UPTIME_HOURS=24
const MB = 1024 * 1024;
const fs = require("fs");
const os = require("os");

function getTotalMemMb() {
  const files = ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"];
  for (const f of files) {
    try {
      const n = Number(fs.readFileSync(f, "utf8").trim());
      if (Number.isFinite(n) && n > 0 && n < os.totalmem() * 1.01) return n / MB;
    } catch (_) {}
  }
  return os.totalmem() / MB;
}

function getMemLimitMb() {
  const manual = Number(process.env.MEM_LIMIT_MB);
  if (Number.isFinite(manual) && manual > 0) return manual;
  return require("./ramTier").getTier().memLimitMb;
}

function startMemGuard(restartFn) {
  const limitMb = getMemLimitMb();
  // 0 = nunca reiniciar por uptime (default v2.6.86)
  const maxUptimeH = process.env.MAX_UPTIME_HOURS != null && String(process.env.MAX_UPTIME_HOURS).trim() !== ""
    ? Number(process.env.MAX_UPTIME_HOURS)
    : 0;
  const allowRestart = /^(1|true|yes)$/i.test(String(process.env.MEM_RESTART || ""));
  const warnAt = limitMb * 0.85;
  const startedAt = Date.now();
  let breaches = 0;
  let warned = false;

  const tick = () => {
    const m = process.memoryUsage();
    const rss = m.rss / MB;
    const heap = m.heapUsed / MB;
    const upH = (Date.now() - startedAt) / 3.6e6;
    let subs = 0;
    try { subs = require("../subbots-engine").ACTIVE_SUBBOTS.size; } catch (_) {}
    console.log(
      `🧠 memGuard: subs=${subs} RSS=${rss.toFixed(0)}MB heap=${heap.toFixed(0)}MB ` +
        `ext=${(m.external / MB).toFixed(0)}MB buf=${(m.arrayBuffers / MB).toFixed(0)}MB ` +
        `up=${upH.toFixed(1)}h limit=${limitMb}MB restart=${allowRestart ? "on" : "off"}`
    );
    // v2.6.220 · Modo varios procesos: RAM y subs de cada proceso.
    try {
      const fm = require("./fleetMaster");
      if (fm.isActive()) console.log(`🧩 flota: ${fm.statusLine()}`);
    } catch (_) {}

    if (rss > warnAt) {
      if (!warned) {
        warned = true;
        console.warn(`⚠️  memGuard: RSS ${rss.toFixed(0)}MB cerca del límite (${limitMb}MB) — no se apagan sub-bots`);
      }
      try {
        if (global.gc) global.gc();
      } catch (_) {}
    } else {
      warned = false;
    }

    breaches = rss > limitMb ? breaches + 1 : 0;
    if (allowRestart && breaches >= 2) {
      return restartFn(`RSS ${rss.toFixed(0)}MB > ${limitMb}MB`);
    }
    if (allowRestart && maxUptimeH > 0 && upH >= maxUptimeH) {
      return restartFn(`uptime ${upH.toFixed(1)}h >= ${maxUptimeH}h`);
    }
    if (!allowRestart && breaches >= 2) {
      console.warn(`⚠️  memGuard: RSS por encima del límite pero MEM_RESTART no está activo — no se reinicia`);
    }
  };

  setInterval(tick, 5 * 60 * 1000).unref?.();
  setTimeout(tick, 30_000).unref?.();
}

module.exports = { startMemGuard, getMemLimitMb };
