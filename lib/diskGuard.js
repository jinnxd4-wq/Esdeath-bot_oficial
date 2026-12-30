"use strict";
/**
 * lib/diskGuard.js (v2.6.85 · guardia reforzada tras el ENOSPC de ByteNode)
 * Guardia de espacio en disco: al arrancar y cada 15 min revisa el
 * espacio libre de la carpeta del bot (fs.statfsSync) y actúa por
 * niveles, limpiando SOLO temporales seguros:
 *
 *   · Aviso   (libres < 1 GB o uso > 80%): limpia temporales viejos.
 *   · Crítico (libres < 300 MB o uso > 90%): además borra los .zip de
 *     actualización viejos de la raíz y la caché de npm (.npm/_cacache),
 *     que en paneles tipo Pterodactyl vive dentro de la cuota del bot.
 *
 * Limpieza segura (niveles aviso y crítico):
 *   · tmp/ y temp/ del bot, RECURSIVO (la v2.6.62 solo miraba la
 *     superficie), archivos con más de 24 h (1 h en crítico).
 *   · Temporales huérfanos en el /tmp del sistema con prefijos del bot
 *     (smusic-, astk-, tts-, esdeath-wcard-, esdeath_video_normalize,
 *     esdeath_ytdlp, w2m_*): los trabajos de ffmpeg duran minutos, así
 *     que con más de 2 h son restos de procesos muertos.
 *   · data/viewonce/: archivos .json/.bin con más de 2 h (el TTL de la
 *     caché; lib/viewOnceCache poda los vivos, esto recoge huérfanos).
 *   · logs/errors-*.log con más de 7 días.
 *
 * NUNCA toca auth_info*, el resto de data/ (economía, premium, ajustes)
 * ni sesiones: un disco lleno corrompe creds.json al guardar y obliga a
 * re-vincular; esta guardia actúa antes de llegar ahí.
 *
 * Cuando el disco está bajo, el aviso incluye las carpetas que más
 * pesan (getDiskReport) para identificar al culpable sin abrir el panel:
 * el mismo reporte responde el comando !disk (solo owner).
 *
 * Todo con try/catch: la guardia jamás debe tumbar el bot.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const MIN_FREE_BYTES = 300 * 1024 * 1024;
const MAX_USED_RATIO = 0.90;
const WARN_FREE_BYTES = 1024 * 1024 * 1024;
const WARN_USED_RATIO = 0.80;
const TMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const TMP_CRITICAL_MAX_AGE_MS = 60 * 60 * 1000;
const TMPDIR_ORPHAN_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const TMPDIR_CRITICAL_ORPHAN_MAX_AGE_MS = 15 * 60 * 1000; // v2.6.89: con el /tmp lleno no se espera 2 h
const VIEWONCE_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const ERROR_LOG_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ZIP_CRITICAL_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 15 * 60 * 1000;
const FAST_CHECK_INTERVAL_MS = 2 * 60 * 1000;
const REPORT_MAX_FILES_PER_ENTRY = 30000;

// Prefijos de temporales que el bot crea en os.tmpdir() (ver
// lib/stickerMusic.js, lib/audioSticker.js, lib/tts.js,
// lib/welcomeCard.js, lib/videoNormalize.js, lib/ytdlp.js,
// lib/webpConvert.js). Solo estos nombres se consideran huérfanos.
const TMPDIR_PREFIXES = [
  "smusic-", "astk-", "astk-v-", "astk-fit-", "tts-",
  "esdeath-wcard-", "esdeath_video_normalize", "esdeath_ytdlp", "w2m_",
];

const BOT_DIR = path.join(__dirname, "..");
// Carpetas que la guardia jamás borra ni recorre para limpiar.
const PROTECTED = new Set(["auth_info", "auth_info_subbots", "data", "node_modules"]);

function fmtMb(bytes) {
  return `${(Number(bytes || 0) / (1024 * 1024)).toFixed(0)} MB`;
}

/** Borra un archivo o carpeta y suma lo liberado. */
function removePath(full, acc) {
  try {
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(full)) removePath(path.join(full, name), acc);
      fs.rmdirSync(full);
    } else {
      fs.unlinkSync(full);
      acc.files++;
      acc.bytes += st.size;
    }
  } catch (_) {}
}

/**
 * Limpia una carpeta recursivamente: borra archivos más viejos que
 * maxAgeMs (y carpetas que queden vacías). nameRe limita por nombre.
 */
function cleanDirRecursive(target, maxAgeMs, now, acc, nameRe) {
  let names = [];
  try { names = fs.readdirSync(target); } catch { return; }
  for (const name of names) {
    const full = path.join(target, name);
    try {
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        cleanDirRecursive(full, maxAgeMs, now, acc, nameRe);
        try { fs.rmdirSync(full); } catch (_) {} // solo si quedó vacía
      } else if (st.isFile()) {
        if (nameRe && !nameRe.test(name)) continue;
        if (now - st.mtimeMs <= maxAgeMs) continue;
        removePath(full, acc);
      }
    } catch (_) {}
  }
}

/**
 * v2.6.89 · Copias de sesión que el bot deja al borrar una sesión
 * (auth_info_backup_<timestamp>, auth_info_subbots_backup_<timestamp>…).
 * Cada una es una copia COMPLETA de la sesión y nada las limpiaba: con varios
 * cierres de sesión llenaban el disco. Se conserva siempre la más reciente de
 * cada prefijo (por si hace falta restaurar); las demás se borran si tienen
 * más de 3 días, o todas las anteriores si el disco está en crítico.
 * NO toca auth_info/ ni auth_info_subbots/ ni auth_info_subbots_perdidas/.
 */
const SESSION_BACKUP_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
function cleanSessionBackups(dir, now, acc, critical) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return; }
  const groups = new Map();
  for (const name of names) {
    const m = name.match(/^(auth_info[\w-]*?)_backup_(\d{10,})$/);
    if (!m) continue;
    if (!groups.has(m[1])) groups.set(m[1], []);
    groups.get(m[1]).push({ name, ts: Number(m[2]) });
  }
  for (const list of groups.values()) {
    list.sort((a, b) => b.ts - a.ts);
    for (const item of list.slice(1)) { // la más reciente se conserva
      if (critical || now - item.ts > SESSION_BACKUP_MAX_AGE_MS) removePath(path.join(dir, item.name), acc);
    }
  }
}

/** Limpia temporales seguros. Devuelve { files, bytes } liberados. */
function cleanupSafeTemps({ dir = BOT_DIR, now = Date.now(), log, critical = false, tmpDir = os.tmpdir() } = {}) {
  const acc = { files: 0, bytes: 0 };
  const tmpAge = critical ? TMP_CRITICAL_MAX_AGE_MS : TMP_MAX_AGE_MS;
  cleanDirRecursive(path.join(dir, "tmp"), tmpAge, now, acc, null);
  cleanDirRecursive(path.join(dir, "temp"), tmpAge, now, acc, null);
  // v2.6.91: huérfanos de stickers/banner y caché general (v2.6.90).
  cleanDirRecursive(path.join(dir, "temp_stickers"), critical ? 30 * 60 * 1000 : 2 * 60 * 60 * 1000, now, acc, null);
  // v2.6.225: restos de efectos de audio (!bass, !nightcore, …) si un
  // comando falló a medias. Solo archivos con más de 2 h (30 min en crítico).
  cleanDirRecursive(path.join(dir, "temp_audio"), critical ? 30 * 60 * 1000 : 2 * 60 * 60 * 1000, now, acc, null);
  cleanDirRecursive(path.join(dir, ".cache"), critical ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000, now, acc, null);
  cleanDirRecursive(path.join(dir, "logs"), ERROR_LOG_MAX_AGE_MS, now, acc, /^errors-.*\.log$/);
  cleanSessionBackups(dir, now, acc, critical);
  // Caché view-once vencida (huérfanos; los vivos los poda viewOnceCache).
  cleanDirRecursive(path.join(dir, "data", "viewonce"), VIEWONCE_MAX_AGE_MS, now, acc, /\.(json|bin)$/);
  // Huérfanos del bot en el /tmp del sistema. En carpetas manda el
  // archivo más nuevo de adentro (la fecha de la carpeta se mueve al
  // crear/borrar archivos y no prueba actividad real).
  const newestMtime = (full, depth = 0) => {
    let newest = 0;
    try {
      const st = fs.statSync(full);
      if (!st.isDirectory() || depth > 3) return st.mtimeMs;
      for (const n of fs.readdirSync(full)) newest = Math.max(newest, newestMtime(path.join(full, n), depth + 1));
      return newest || st.mtimeMs;
    } catch { return 0; }
  };
  try {
    for (const name of fs.readdirSync(tmpDir)) {
      if (!TMPDIR_PREFIXES.some((p) => name.startsWith(p))) continue;
      const full = path.join(tmpDir, name);
      try {
        if (now - newestMtime(full) <= (critical ? TMPDIR_CRITICAL_ORPHAN_MAX_AGE_MS : TMPDIR_ORPHAN_MAX_AGE_MS)) continue;
        removePath(full, acc);
      } catch (_) {}
    }
  } catch (_) {}
  if (critical) {
    // .zip de actualización viejos en la raíz: ya extraídos, son peso muerto.
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!/\.zip$/i.test(name)) continue;
        const full = path.join(dir, name);
        try {
          const st = fs.statSync(full);
          if (st.isFile() && now - st.mtimeMs > ZIP_CRITICAL_MAX_AGE_MS) removePath(full, acc);
        } catch (_) {}
      }
    } catch (_) {}
    // Caché de npm dentro de la carpeta del bot (HOME=/home/container en
    // Pterodactyl): se regenera en la próxima instalación.
    removePath(path.join(dir, ".npm", "_cacache"), acc);
  }
  if (acc.files && log) {
    try { (log.warn || log.info || console.warn)(`[diskGuard] limpieza segura: ${acc.files} archivo(s), ${fmtMb(acc.bytes)} liberados.`); } catch (_) {}
  }
  return acc;
}

/** Tamaño aproximado de una ruta, con tope de archivos recorridos. */
function dirSizeApprox(full, budget) {
  let bytes = 0;
  try {
    const st = fs.statSync(full);
    if (st.isFile()) return { bytes: st.size, approx: false };
    if (!st.isDirectory()) return { bytes: 0, approx: false };
    let approx = false;
    const walk = (d) => {
      let names = [];
      try { names = fs.readdirSync(d); } catch { return; }
      for (const name of names) {
        if (budget.left <= 0) { approx = true; return; }
        budget.left--;
        const f = path.join(d, name);
        try {
          const s = fs.statSync(f);
          if (s.isDirectory()) walk(f);
          else if (s.isFile()) bytes += s.size;
        } catch (_) {}
      }
    };
    walk(full);
    return { bytes, approx };
  } catch {
    return { bytes: 0, approx: false };
  }
}

/**
 * Reporte de disco: espacio libre/total y las entradas de la raíz del
 * bot que más pesan. Solo lee; nunca borra. Devuelve null si statfs
 * no está disponible.
 */
function getDiskReport({ dir = BOT_DIR, statfsImpl, topN = 8 } = {}) {
  try {
    const statfs = statfsImpl || fs.statfsSync;
    if (typeof statfs !== "function") return null;
    const st = statfs(dir);
    const bsize = Number(st.bsize) || 0;
    const totalBytes = (Number(st.blocks) || 0) * bsize;
    const freeBytes = (Number(st.bavail) || 0) * bsize;
    const usedRatio = totalBytes > 0 ? 1 - (Number(st.bfree) || 0) / Number(st.blocks) : 0;
    const top = [];
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) {}
    for (const name of names) {
      const { bytes, approx } = dirSizeApprox(path.join(dir, name), { left: REPORT_MAX_FILES_PER_ENTRY });
      if (bytes > 0) top.push({ name, bytes, approx });
    }
    top.sort((a, b) => b.bytes - a.bytes);
    return { freeBytes, totalBytes, usedRatio, top: top.slice(0, topN) };
  } catch {
    return null;
  }
}

function formatReport(report) {
  if (!report) return "No pude leer el espacio en disco.";
  const lines = [
    `💾 Disco: libres ${fmtMb(report.freeBytes)} de ${fmtMb(report.totalBytes)} (uso ${(report.usedRatio * 100).toFixed(1)}%).`,
  ];
  if (report.top.length) {
    lines.push("Lo que más pesa en la carpeta del bot:");
    for (const t of report.top) lines.push(`· ${t.name}: ${fmtMb(t.bytes)}${t.approx ? " (aprox.)" : ""}`);
  }
  return lines.join("\n");
}

/**
 * Revisa el disco. Devuelve { ok, level, freeBytes, totalBytes,
 * usedRatio, cleaned, report } o null si statfs no está
 * disponible/falla. statfsImpl inyectable para tests.
 * level: "ok" | "warn" | "critical". ok=false solo en crítico
 * (compatibilidad con la v2.6.62).
 */
function checkDisk({ dir = BOT_DIR, log, now = Date.now(), statfsImpl, tmpDir } = {}) {
  try {
    const statfs = statfsImpl || fs.statfsSync;
    if (typeof statfs !== "function") return null;
    const st = statfs(dir);
    const bsize = Number(st.bsize) || 0;
    const totalBytes = (Number(st.blocks) || 0) * bsize;
    const freeBytes = (Number(st.bavail) || 0) * bsize;
    const usedRatio = totalBytes > 0 ? 1 - (Number(st.bfree) || 0) / Number(st.blocks) : 0;
    const critical = freeBytes < MIN_FREE_BYTES || usedRatio > MAX_USED_RATIO;
    const warn = critical || freeBytes < WARN_FREE_BYTES || usedRatio > WARN_USED_RATIO;
    const level = critical ? "critical" : warn ? "warn" : "ok";
    let cleaned = { files: 0, bytes: 0 };
    let report = null;
    if (warn) {
      report = getDiskReport({ dir, statfsImpl });
      try {
        (log?.warn || console.warn)(
          `[diskGuard] ⚠️ Disco ${critical ? "casi lleno" : "bajo"} en ${dir}: libres ${fmtMb(freeBytes)} de ${fmtMb(totalBytes)} ` +
          `(uso ${(usedRatio * 100).toFixed(1)}%). Un disco lleno corrompe las sesiones y obliga a re-vincular.` +
          (report && report.top.length ? ` Lo que más pesa: ${report.top.slice(0, 5).map((t) => `${t.name} ${fmtMb(t.bytes)}`).join(", ")}.` : "")
        );
      } catch (_) {}
      cleaned = cleanupSafeTemps({ dir, now, log, critical, tmpDir });
    }
    return { ok: !critical, level, freeBytes, totalBytes, usedRatio, cleaned, report };
  } catch {
    return null;
  }
}

/**
 * v2.6.225 · Limpieza periódica de temp_audio/ (siempre, no solo con el disco
 * bajo): borra SOLO archivos de esa carpeta con más de maxAgeMs (2 h). Los
 * efectos de audio en curso usan archivos de segundos, así que no se tocan.
 */
const TEMP_AUDIO_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const TEMP_AUDIO_INTERVAL_MS = 30 * 60 * 1000;
function cleanTempAudio({ dir = BOT_DIR, now = Date.now(), maxAgeMs = TEMP_AUDIO_MAX_AGE_MS } = {}) {
  const acc = { files: 0, bytes: 0 };
  cleanDirRecursive(path.join(dir, "temp_audio"), maxAgeMs, now, acc, null);
  return acc;
}

let _scheduled = false;
function scheduleDiskGuard({ dir = BOT_DIR, log } = {}) {
  if (_scheduled) return;
  _scheduled = true;
  try { checkDisk({ dir, log }); } catch (_) {}
  try { cleanTempAudio({ dir }); } catch (_) {}
  const ta = setInterval(() => {
    try {
      const r = cleanTempAudio({ dir });
      if (r.files) (log?.info || console.log)(`[diskGuard] 🧹 temp_audio: ${r.files} restos borrados (${fmtMb(r.bytes)}).`);
    } catch (_) {}
  }, TEMP_AUDIO_INTERVAL_MS);
  ta.unref?.();
  const t = setInterval(() => { try { checkDisk({ dir, log }); } catch (_) {} }, CHECK_INTERVAL_MS);
  t.unref?.();
  // v2.6.89 · Cada 2 min una lectura barata del espacio libre: si está bajo se
  // limpia YA, sin esperar los 15 min (el log del 2026-12-05 mostró ENOSPC todo
  // el día: smusic y los stickers llenan /tmp en minutos).
  const lowAt = (p) => {
    try {
      const st = fs.statfsSync(p);
      const free = (Number(st.bavail) || 0) * (Number(st.bsize) || 0);
      const used = Number(st.blocks) > 0 ? 1 - (Number(st.bfree) || 0) / Number(st.blocks) : 0;
      const inodesLow = Number(st.files) > 0 && Number(st.ffree) / Number(st.files) < 0.05;
      return { low: free < WARN_FREE_BYTES || used > WARN_USED_RATIO || inodesLow, critical: free < MIN_FREE_BYTES || used > MAX_USED_RATIO || (Number(st.files) > 0 && Number(st.ffree) / Number(st.files) < 0.02), free, inodesLow };
    } catch (_) { return null; }
  };
  const fast = setInterval(() => {
    try {
      const vol = lowAt(dir);
      if (vol && vol.low) checkDisk({ dir, log });
      // v2.6.89 · El /tmp puede ser OTRO sistema de archivos (tmpfs/capa pequeña del
      // contenedor) y llenarse con el volumen del bot casi vacío: se mide aparte.
      const tmpPath = os.tmpdir();
      const t = lowAt(tmpPath);
      if (t && t.low && !(vol && vol.low)) {
        (log?.warn || console.warn)(
          `[diskGuard] ⚠️ Temporales (${tmpPath}) casi llenos: libres ${fmtMb(t.free)}${t.inodesLow ? " / inodos casi agotados" : ""} — limpiando.`
        );
        cleanupSafeTemps({ dir, log, critical: t.critical });
      }
    } catch (_) {}
  }, FAST_CHECK_INTERVAL_MS);
  fast.unref?.();
}

module.exports = {
  cleanTempAudio,
  checkDisk,
  cleanupSafeTemps,
  cleanSessionBackups,
  scheduleDiskGuard,
  getDiskReport,
  formatReport,
  _test: {
    MIN_FREE_BYTES, MAX_USED_RATIO, WARN_FREE_BYTES, WARN_USED_RATIO,
    TMP_MAX_AGE_MS, TMP_CRITICAL_MAX_AGE_MS, TMPDIR_ORPHAN_MAX_AGE_MS,
    VIEWONCE_MAX_AGE_MS, ERROR_LOG_MAX_AGE_MS, ZIP_CRITICAL_MAX_AGE_MS,
    TMPDIR_PREFIXES, PROTECTED, BOT_DIR,
  },
};
