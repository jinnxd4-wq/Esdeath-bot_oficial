// Sticker con sonido (función nueva de WhatsApp, 2026).
//
// En el protocolo de WhatsApp el sticker con sonido es un stickerMessage que
// lleva dentro un audioMessage (campo "audio" del StickerMessage), envuelto en
// audioStickerMessage { message: { stickerMessage } } — igual que los Lottie
// van en lottieStickerMessage. Ambos campos existen en el WAProto de
// @whiskeysockets/baileys.
//
// Modos (config.js → SMUSIC_MODE):
//   "sticker"        (por defecto) envuelto en audioStickerMessage
//   "sticker-inner"  stickerMessage con audioMessage, sin envoltorio
//   "video"          nota de video (ptv), como en la v2.6.9
//
// v2.6.85 · Audio de hasta 60 s: el audio viaja como audioMessage propio
// (no pesa en el webp), y en vídeo la animación se repite en bucle mientras
// suena el audio completo, así que el visual se recorta a MAX_VISUAL_S.
"use strict";

require("./protoPatch"); // v2.6.72 · el oficial no trae audioStickerMessage/StickerMessage.audioMessage: parche encode/decode
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { ffmpegPath, ffprobePath } = require("./ffmpegBin"); // v2.6.148 binario único probado
const { AsyncLocalStorage } = require("async_hooks");

// v2.6.56 · Cola ffmpeg para !smusic (el pico de CPU al 300%).
// Antes cada invocación ffmpeg de este archivo se lanzaba directa, sin
// límite: un !smusic puede disparar hasta ~7 ffmpeg (video→webp, detección
// de bandas, hasta 5 re-encodes en fitStickerWebp, más el audio) y varios
// !smusic a la vez saturaban los 3 núcleos. Ahora todo pasa por
// withHeavySlot de lib/cpuInfo.js (máx. 2 trabajos pesados a la vez con
// 3 CPUs), y UN sticker completo ocupa UN solo slot de principio a fin:
// withStickerSlot toma el slot una vez y las llamadas internas lo
// reutilizan (AsyncLocalStorage), sin volver a pedirlo. stickerMusic.js y
// welcomeCard.js ya usaban withHeavySlot; acá faltaba.
let withHeavySlot = (fn) => fn();
let ffThreads = 1;
try {
  const cpu = require("./cpuInfo");
  if (cpu.withHeavySlot) withHeavySlot = cpu.withHeavySlot;
  ffThreads = cpu.getCpuInfo().ffmpegThreads || 1;
} catch (_) {}

const stickerSlotStore = new AsyncLocalStorage();
let _slotAcquisitions = 0;
function acquireSlot(fn) {
  _slotAcquisitions++;
  return withHeavySlot(fn);
}
/** Un sticker completo bajo UN solo slot pesado. Anidado: no vuelve a pedir. */
function withStickerSlot(fn) {
  if (stickerSlotStore.getStore()) return fn();
  return acquireSlot(() => stickerSlotStore.run(true, fn));
}
/** Una llamada ffmpeg/ffprobe: reutiliza el slot del sticker en curso o toma uno nuevo. */
function withSlot(fn) {
  if (stickerSlotStore.getStore()) return fn();
  return acquireSlot(fn);
}

// Gancho solo para tests: sustituye el spawn de ffmpeg/ffprobe.
let _spawnImpl = spawn;
const __test__ = {
  setSpawn(fn) { _spawnImpl = typeof fn === "function" ? fn : spawn; },
  resetSpawn() { _spawnImpl = spawn; },
  get slotAcquisitions() { return _slotAcquisitions; },
};

// v2.6.85 · Tope de AUDIO del sticker: 60 s. WhatsApp reproduce el audio
// del sticker hasta 1 minuto (la app oficial de stickers con audio también
// permite 60 s), y como el audio viaja como audioMessage propio, su
// duración no influye en el peso del webp.
const MAX_AUDIO_S = 600;
// v2.6.51 · Duración por defecto de los stickers con sonido: antes el 8
// v2.6.86 · Por defecto 60 s (1 min), el tope que WhatsApp reproduce en
// stickers con audio vía campo 26. Antes era 10 s y la gente pedía el minuto.
const SMUSIC_DEFAULT_S = 60;
// v2.6.61→v2.6.85 · Tope de audio para foto/sticker (configurable con
// SMUSIC_MAX_S en config.js): el webp es UN solo cuadro y no crece con la
// duración. Con el tope de vídeo ya en 60 s, por defecto también es 60;
// SMUSIC_MAX_S solo sirve para subirlo más (nunca baja del de vídeo).
const MAX_AUDIO_STATIC_S = Math.max(MAX_AUDIO_S, Number(process.env.SMUSIC_MAX_S) || MAX_AUDIO_S);
// v2.6.87 · Tope del VISUAL de vídeo: 10 s, el máximo que WhatsApp documenta para un
// sticker animado (la guía oficial de stickers pide animaciones de ≤10 s y ≤500 KB;
// fuera de eso el cliente no las trata como sticker "válido": no se pueden guardar en
// favoritos y el bucle se corta). El AUDIO sigue hasta 60 s: viaja como audioMessage
// aparte y suena completo mientras la animación (10 s) se repite en bucle.
// SMUSIC_VISUAL_S solo puede BAJAR este tope (1-10), nunca subirlo. Para ver el vídeo
// completo con la música usa SMUSIC_MODE=video (nota de vídeo).
const WA_MAX_ANIMATION_S = 10;
const MAX_VISUAL_S = Math.min(WA_MAX_ANIMATION_S, MAX_AUDIO_S);
// v2.6.85 · Frames máx. del webp animado (SMUSIC_MAX_FRAMES): 60 s a 6 fps
// son 360 frames. Limita el tiempo de encode y el tirón de CPU.
const MAX_STICKER_FRAMES = Math.min(720, Math.max(60, Number(process.env.SMUSIC_MAX_FRAMES) || 480));
// v2.6.87 · Peso máximo del sticker (webp): 480 KB. WhatsApp documenta 500 KB para un
// sticker animado; por encima se muestra en el chat pero no se puede añadir a favoritos
// (antes el tope era 1 MB). SMUSIC_MAX_KB solo puede BAJARlo, nunca pasar de 500 KB.
const MAX_STICKER_BYTES = Math.min(500, Math.max(50, Number(process.env.SMUSIC_MAX_KB) || 480)) * 1000;

function stickerLimitError(bytes) {
  return Object.assign(
    new Error(`El sticker pesa ${(bytes / 1024 / 1024).toFixed(2)} MB y el máximo es ${(MAX_STICKER_BYTES / 1024 / 1024).toFixed(2)} MB`),
    { code: "STICKER_TOO_BIG", bytes },
  );
}

// v2.6.56 · Timeout por proceso 120-180 s (150 s) con kill al expirar.
const FFMPEG_TIMEOUT_MS = 150_000;

function ffmpeg(args, timeoutMs = FFMPEG_TIMEOUT_MS) {
  return withSlot(
    () =>
      new Promise((resolve, reject) => {
        // -threads en el encoder (justo antes del archivo de salida),
        // como hace lib/stickerMusic.js. El último arg es siempre la salida.
        const out = args[args.length - 1];
        const rest = args.slice(0, -1);
        const p = _spawnImpl(ffmpegPath(), ["-hide_banner", "-loglevel", "error", ...rest, "-threads", String(ffThreads), out]);
        let err = "";
        const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch (_) {} reject(new Error("ffmpeg tardó demasiado")); }, timeoutMs);
        p.stderr.on("data", (d) => { if (err.length < 4000) err += d; });
        p.on("error", (e) => { clearTimeout(t); reject(e); });
        p.on("close", (code) => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(err.trim().split("\n").pop() || `ffmpeg salió con ${code}`)); });
      })
  );
}

function probeDuration(file) {
  return withSlot(
    () =>
      new Promise((resolve) => {
        const p = _spawnImpl(ffprobePath(), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.on("error", () => resolve(0));
        p.on("close", () => resolve(parseFloat(out) || 0));
      })
  );
}

function hasAudioStream(file) {
  return withSlot(
    () =>
      new Promise((resolve) => {
        const p = _spawnImpl(ffprobePath(), ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file]);
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.on("error", () => resolve(false));
        p.on("close", () => resolve(out.trim().length > 0));
      })
  );
}

/**
 * Recorta el audio (de una canción o del propio video) a ≤maxSeconds y lo
 * pasa a OGG/Opus mono, el formato de las notas de voz de WhatsApp.
 * maxSeconds es el tope efectivo de la fuente (10 s en vídeo,
 * MAX_AUDIO_STATIC_S en foto/sticker); por defecto MAX_AUDIO_S.
 * @returns {Promise<{ogg: Buffer, seconds: number}>}
 */
async function buildStickerAudio(source, { start = 0, seconds = SMUSIC_DEFAULT_S, maxSeconds = MAX_AUDIO_S } = {}) {
  // v2.6.56 · Todo el audio (2 ffprobe + 1 ffmpeg) bajo un solo slot del sticker.
  return withStickerSlot(async () => {
    const dur = Math.min(maxSeconds, Math.max(1, Number(seconds) || SMUSIC_DEFAULT_S));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "astk-"));
    const inp = path.join(dir, "in.bin");
    const out = path.join(dir, "out.ogg");
    try {
      fs.writeFileSync(inp, source);
      if (!(await hasAudioStream(inp))) throw Object.assign(new Error("NO_AUDIO"), { code: "NO_AUDIO" });
      const total = await probeDuration(inp);
      const real = total > 0 ? Math.min(dur, Math.max(0.5, total - Math.max(0, start))) : dur;
      // v2.6.85 · Bitrate adaptativo: 64 k para clips cortos y 32 k a partir
      // de 20 s (60 s × 32 kbps ≈ 240 KB, como una nota de voz larga; el
      // audio viaja aparte del webp, no pesa en el sticker).
      // El audio debe quedar por debajo de ~950 KB o el teléfono no lo reproduce.
      const kbps = Math.min(real > 30 ? 48 : 64, Math.floor(6500 / real)); // v2.6.86 calidad de audio más limpia
      await ffmpeg([
        "-y", "-ss", String(Math.max(0, start)), "-i", inp, "-t", String(real),
        "-vn", "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", `${kbps}k`,
        "-af", `afade=t=in:d=0.15,afade=t=out:st=${Math.max(0, real - 0.5)}:d=0.5`,
        "-avoid_negative_ts", "make_zero", out,
      ]);
      const ogg = fs.readFileSync(out);
      if (ogg.length < 200) throw new Error("audio vacío");
      return { ogg, seconds: Math.max(1, Math.round(real)) };
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    }
  });
}


/**
 * Detecta franjas negras del propio video (letterbox) con cropdetect.
 * Devuelve "crop=w:h:x:y" o "" si no hay nada que recortar.
 */
function detectBlackBars(file, seconds = 8) {
  return withSlot(
    () =>
      new Promise((resolve) => {
        const p = _spawnImpl(ffmpegPath(), ["-hide_banner", "-t", String(Math.max(1, seconds)), "-i", file,
          "-vf", "fps=4,cropdetect=limit=24:round=2:reset=0", "-an", "-f", "null", "-threads", String(ffThreads), "-"]);
        let err = "";
        const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch (_) {} }, 120_000);
        p.stderr.on("data", (d) => { err += d; if (err.length > 200000) err = err.slice(-50000); });
        p.on("error", () => { clearTimeout(t); resolve(""); });
        p.on("close", () => {
          clearTimeout(t);
          const all = [...err.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
          if (!all.length) return resolve("");
          const [, w, h, x, y] = all[all.length - 1].map(Number);
          const dims = err.match(/Stream.*Video.*?, (\d{2,5})x(\d{2,5})/);
          const W = dims ? +dims[1] : 0, H = dims ? +dims[2] : 0;
          // Solo recortar si de verdad hay franjas (≥3 % del lado) y queda imagen.
          if (!W || !H || w < 32 || h < 32) return resolve("");
          if ((W - w) < W * 0.03 && (H - h) < H * 0.03) return resolve("");
          resolve(`crop=${w}:${h}:${x}:${y}`);
        });
      })
  );
}

// Cómo encaja el video en el cuadrado del sticker (config.js → SMUSIC_FIT):
//   "cover"   (por defecto) llena todo el cuadrado y recorta lo que sobra
//             por los lados, centrado — sin bordes, como los stickers "llenos".
//   "contain" se ve el video entero, con bordes transparentes.
function fitMode() {
  return String(process.env.SMUSIC_FIT || "cover").toLowerCase() === "contain" ? "contain" : "cover";
}

/** Filtro de video → sticker cuadrado, sin franjas negras. */
function stickerVf({ fps = 15, size = 512, crop = "", fit = fitMode() } = {}) {
  const parts = [];
  if (fps) parts.push(`fps=${fps}`);
  parts.push(stickerScaleFilter({ size, crop, fit }));
  return parts.join(",");
}

/** Escalado al cuadrado del sticker (sin el fps): lo reutiliza el muestreo. */
function stickerScaleFilter({ size = 512, crop = "", fit = fitMode() } = {}) {
  if (fit === "cover") {
    return [
      crop,
      `scale=${size}:${size}:force_original_aspect_ratio=increase:flags=lanczos`,
      `crop=${size}:${size}`,
      "setsar=1",
    ].filter(Boolean).join(",");
  }
  return [
    crop,
    `scale=${size}:${size}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`,
    "format=rgba", // sin esto el relleno sale NEGRO (yuv420p no tiene transparencia)
    `pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
  ].filter(Boolean).join(",");
}

// ─── v2.6.85 · Planificador para clips largos ──────────────────────────
//
// El webp animado crece ~lineal con el Nº DE FRAMES (fps × duración), así
// que para clips largos (> LONG_CLIP_S s) la escalera fija de re-encodes no
// alcanza: a 15 fps y 60 s son 900 frames. La técnica de los sound stickers
// probados (Baileys + ffmpeg) es medir el costo real por frame sobre una
// muestra corta del clip y, con eso, elegir la combinación fps/calidad/
// tamaño que quepa en el presupuesto antes de codificar el clip completo:
//
//   1. Se corta una muestra de 3 ventanas de 1 s repartidas por el clip.
//   2. Se codifica la muestra a cada calidad (en paralelo, ≤3) y se mide
//      el promedio de bytes por frame.
//   3. Se elige el fps más alto que deja una calidad decente dentro del
//      presupuesto (primero calidad ≥30, luego ≥12), con el cuadrado más
//      grande posible.
//   4. Se codifica el clip completo; si aún pesa, se baja un escalón y se
//      reintenta (máx. MAX_FULL_ENCODES_LONG + un último intento al mínimo).
const LONG_CLIP_S = 8;
const FPS_LADDER_LONG = [12, 10, 8, 6, 5, 4];
const QUALITY_LADDER_LONG = [70, 55, 40, 30, 20, 12];
const QUALITY_FLOORS_LONG = [30, 12];
const SIZE_LADDER_LONG = [512, 448, 384, 320];
// Se apunta al 95% del límite para absorber errores de la estimación.
const BUDGET_RATIO = 0.95;
const MAX_FULL_ENCODES_LONG = 4;
const SAMPLE_WINDOWS = 3;
const SAMPLE_WINDOW_S = 1;
const SAMPLE_FPS = 10;

/** Duración total (ms) y Nº de frames de un webp animado (chunks ANMF). */
function webpAnimInfo(buf) {
  if (!buf || buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return { ms: 0, frames: 0 };
  }
  let off = 12, total = 0, frames = 0;
  while (off + 8 <= buf.length) {
    const fourcc = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (fourcc === "ANMF") { total += buf.readUIntLE(off + 8 + 12, 3); frames++; }
    off += 8 + size + (size % 2);
  }
  return { ms: total, frames };
}

/** Ventanas de muestreo repartidas a lo largo del clip. */
function sampleWindows(duration, count = SAMPLE_WINDOWS, windowSeconds = SAMPLE_WINDOW_S) {
  if (duration <= count * windowSeconds) return [{ start: 0, end: duration }];
  return Array.from({ length: count }, (_, i) => {
    const start = ((duration - windowSeconds) * (i + 0.5)) / count;
    return { start, end: start + windowSeconds };
  });
}

/** Corre fn sobre items con a lo sumo `limit` promesas a la vez. */
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

/**
 * Mide el costo en bytes por frame del clip a cada calidad de
 * QUALITY_LADDER_LONG: codifica una muestra corta (3 ventanas de 1 s a
 * SAMPLE_FPS) sin pérdida y luego a cada calidad, en paralelo (≤3).
 * @returns {Promise<Record<number, number>>} calidad → bytes/frame
 */
async function measureBytesPerFrame(input, output, duration, crop = "") {
  const sample = `${output}.sample.mkv`;
  const windows = sampleWindows(Math.max(1, duration))
    .map(({ start, end }) => `between(t,${start.toFixed(3)},${end.toFixed(3)})`).join("+");
  try {
    await ffmpeg([
      "-y", "-t", Math.max(1, duration).toFixed(3), "-i", input, "-an",
      "-vf", `fps=${SAMPLE_FPS},select='${windows}',setpts=N/(${SAMPLE_FPS}*TB),` +
        stickerScaleFilter({ size: 512, crop }),
      "-c:v", "ffv1", sample,
    ]);
    const limit = Math.min(3, os.cpus().length || 1);
    const measured = await mapWithConcurrency(QUALITY_LADDER_LONG, limit, async (quality) => {
      const file = `${output}.q${quality}.webp`;
      try {
        await ffmpeg([
          "-y", "-i", sample,
          "-c:v", "libwebp", "-lossless", "0", "-compression_level", "4",
          "-q:v", String(quality), "-preset", "picture", "-loop", "0", "-an", file,
        ], 60_000);
        const buf = fs.readFileSync(file);
        const info = webpAnimInfo(buf);
        return [quality, buf.length / Math.max(1, info.frames)];
      } catch {
        return [quality, Infinity];
      } finally {
        try { fs.rmSync(file, { force: true }); } catch (_) {}
      }
    });
    return Object.fromEntries(measured);
  } finally {
    try { fs.rmSync(sample, { force: true }); } catch (_) {}
  }
}

/**
 * Elige fps/tamaño/calidad para un clip largo (función pura, testeable).
 * Busca primero el fps más alto con calidad ≥30 (fps alto = movimiento
 * fluido) y el cuadrado más grande que quepa; si nada entra, relaja a
 * calidad ≥12; si aún nada, usa el fps y tamaño mínimos con la mejor
 * calidad que quepa. El costo por frame escala con el área ((size/512)²).
 * Devuelve fitsBudget:false si ni el más liviano entra en el presupuesto.
 */
function planWebpEncoding({ duration, bytesPerFrame, budgetBytes, maxFrames }) {
  const bpf = {};
  for (const q of QUALITY_LADDER_LONG) bpf[q] = Number(bytesPerFrame[q]);
  const qualities = QUALITY_LADDER_LONG.filter((q) => Number.isFinite(bpf[q]));
  const allowedFps = FPS_LADDER_LONG.filter((f) => f * duration <= maxFrames);
  const fpsOptions = allowedFps.length ? allowedFps : [FPS_LADDER_LONG[FPS_LADDER_LONG.length - 1]];
  const predict = (fps, size, q) => Math.round(bpf[q] * (size / 512) ** 2 * fps * duration);
  for (const floor of QUALITY_FLOORS_LONG) {
    for (const fps of fpsOptions) {
      for (const size of SIZE_LADDER_LONG) {
        for (const q of qualities) {
          if (q < floor) break;
          const predictedBytes = predict(fps, size, q);
          if (predictedBytes <= budgetBytes) return { fps, size, quality: q, predictedBytes, fitsBudget: true };
        }
      }
    }
  }
  const fps = fpsOptions[fpsOptions.length - 1];
  const size = SIZE_LADDER_LONG[SIZE_LADDER_LONG.length - 1];
  for (const q of qualities) {
    const predictedBytes = predict(fps, size, q);
    if (predictedBytes <= budgetBytes) return { fps, size, quality: q, predictedBytes, fitsBudget: true };
  }
  const qMin = qualities[qualities.length - 1] ?? 6;
  return { fps, size, quality: qMin, predictedBytes: predict(fps, size, qMin), fitsBudget: false };
}

/** Siguiente combinación más liviana: calidad ↓ (hasta 12) → tamaño ↓ → fps ↓ → calidad al mínimo. */
function lighterLongSetting({ fps, size, quality }) {
  const lowerQ = QUALITY_LADDER_LONG.find((q) => q < quality);
  if (lowerQ !== undefined && quality > 12) return { fps, size, quality: lowerQ };
  const smallerSize = SIZE_LADDER_LONG.find((s) => s < size);
  if (smallerSize !== undefined) return { fps, size: smallerSize, quality };
  const lowerFps = FPS_LADDER_LONG.find((f) => f < fps);
  if (lowerFps !== undefined) return { fps: lowerFps, size, quality };
  if (lowerQ !== undefined) return { fps, size, quality: lowerQ };
  return null;
}

/** Codifica el clip largo con una combinación del planificador. */
async function encodeLongWebp(inp, out, dur, crop, { fps, size, quality }) {
  await ffmpeg([
    "-y", "-i", inp, "-t", String(dur),
    "-vf", stickerVf({ fps, size, crop }),
    "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "4",
    "-q:v", String(quality), "-preset", "picture", "-loop", "0", "-an", "-vsync", "0", out,
  ], 240_000);
  return fs.statSync(out).size;
}

/**
 * Clips largos (> LONG_CLIP_S s): mide, planifica y codifica; si no cabe,
 * baja un escalón y reintenta. Lanza STICKER_TOO_BIG si ni el más liviano
 * entra. La duración efectiva es min(dur, la del propio archivo): el visual
 * se recorta en el encode de todas formas.
 */
async function encodeLongClip(inp, out, dur, crop) {
  const total = await probeDuration(inp);
  const durEff = total > 0 ? Math.min(dur, total) : dur;
  let bytesPerFrame;
  try {
    bytesPerFrame = await measureBytesPerFrame(inp, out, durEff, crop);
  } catch (e) {
    // v2.6.148 · El muestreo murió (ffmpeg raro/video extraño): antes esto
    // tumbaba todo el !smusic. Escalera segura directa, sin planificador.
    console.error("[smusic] muestreo falló, escalera segura:", e?.message || e);
    return await encodeLadder(inp, out, dur, crop);
  }
  const setting = planWebpEncoding({
    duration: durEff,
    bytesPerFrame,
    budgetBytes: MAX_STICKER_BYTES * BUDGET_RATIO,
    maxFrames: MAX_STICKER_FRAMES,
  });
  const keyOf = (c) => `${c.fps}-${c.size}-${c.quality}`;
  const tried = new Set();
  let lastBytes = Infinity;
  let current = setting;
  let encodes = 0;
  while (current && encodes < MAX_FULL_ENCODES_LONG) {
    encodes++;
    tried.add(keyOf(current));
    try {
      lastBytes = await encodeLongWebp(inp, out, dur, crop, current);
    } catch (_) {
      // Encode roto (vídeo raro/timeout): tratar como "no cabe" y bajar un
      // escalón, igual que hacía la escalera fija de re-encodes.
      lastBytes = Infinity;
    }
    if (lastBytes <= MAX_STICKER_BYTES) return fs.readFileSync(out);
    current = lighterLongSetting(current);
  }
  // Último recurso: el mínimo absoluto (3 fps, 320 px, calidad 6) si no se probó.
  const lightest = {
    fps: FPS_LADDER_LONG[FPS_LADDER_LONG.length - 1],
    size: SIZE_LADDER_LONG[SIZE_LADDER_LONG.length - 1],
    quality: QUALITY_LADDER_LONG[QUALITY_LADDER_LONG.length - 1],
  };
  if (!tried.has(keyOf(lightest))) {
    const bytes = await encodeLongWebp(inp, out, dur, crop, lightest);
    if (bytes <= MAX_STICKER_BYTES) return fs.readFileSync(out);
    lastBytes = Number.isFinite(lastBytes) ? Math.min(lastBytes, bytes) : bytes;
  }
  throw stickerLimitError(Number.isFinite(lastBytes) ? lastBytes : 0);
}
// ─── fin planificador ─────────────────────────────────────────────────────

/** Foto → sticker cuadrado lleno (cover) o entero con bordes transparentes. */
async function imageToStickerWebp(imgBuf) {
  const sharp = require("sharp");
  const fit = fitMode();
  let img = sharp(imgBuf).rotate();
  img = fit === "cover"
    ? img.resize(512, 512, { fit: "cover", position: "attention", kernel: "lanczos3" })
    : img.resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
  for (const q of [90, 80, 70, 60]) {
    const out = await img.clone().webp({ quality: q, effort: 6 }).toBuffer();
    if (out.length <= 500 * 1000) return out;
  }
  return img.webp({ quality: 50 }).toBuffer();
}

/**
 * Escalera segura de encodes (v2.6.148): de calidad alta a mínima y, si
 * ni así, un fotograma estático. Lanza error corto con código
 * FFMPEG_FAIL (detalle solo a consola) si ffmpeg no puede con el video.
 */
async function encodeLadder(inp, out, dur, crop) {
  const tries = [
    { fps: 12, q: 70, size: 512 },
    { fps: 10, q: 55, size: 448 },
    { fps: 8, q: 40, size: 384 },
    { fps: 6, q: 30, size: 320 },
  ];
  let lastErr = null;
  for (const t of tries) {
    try {
      await ffmpeg([
        "-y", "-i", inp, "-t", String(dur),
        "-vf", stickerVf({ ...t, crop }),
        "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "4",
        "-q:v", String(t.q), "-preset", "picture", "-loop", "0", "-an", "-vsync", "0", out,
      ], 150_000);
      const buf = fs.readFileSync(out);
      if (buf.length > 100 && buf.length <= MAX_STICKER_BYTES) return buf;
    } catch (e) { lastErr = e; }
  }
  try {
    await ffmpeg([
      "-y", "-i", inp, "-vframes", "1",
      "-vf", stickerVf({ size: 512, crop, fps: 1 }),
      "-vcodec", "libwebp", "-lossless", "0", "-q:v", "85", "-an", out,
    ], 60_000);
    const one = fs.readFileSync(out);
    if (one.length > 100 && one.length <= MAX_STICKER_BYTES) return one;
  } catch (e) { lastErr = e; }
  console.error("[smusic] ffmpeg no pudo convertir el video:", lastErr?.message || lastErr);
  throw Object.assign(new Error("No pude convertir ese video a sticker"), { code: "FFMPEG_FAIL" });
}

/**
 * Video/gif → sticker webp animado de buena calidad, sin bordes negros.
 * v2.6.85 · El visual de vídeo se recorta a maxSeconds (que main.js pasa
 * como MAX_VISUAL_S: la animación se repite en bucle mientras suena el
 * audio, así que no necesita durar lo mismo que el audio).
 * Cortos (≤ LONG_CLIP_S s): escalera de encodes de calidad alta hacia abajo.
 * Largos: planificador por muestreo (encodeLongClip).
 */
async function videoToStickerWebp(videoSrc, seconds = SMUSIC_DEFAULT_S, maxSeconds = MAX_VISUAL_S) {
  // v2.6.56 · Toda la conversión (bandas + muestreo + hasta 6 encodes) bajo un solo slot del sticker.
  return withStickerSlot(async () => {
    const dur = Math.max(1, Math.min(maxSeconds, Number(seconds) || SMUSIC_DEFAULT_S));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "astk-v-"));
    const inp = path.join(dir, "in.mp4");
    const out = path.join(dir, "out.webp");
    let smallest = Infinity;
    try {
      fs.writeFileSync(inp, videoSrc);
      // La detección de bandas basta con los primeros 10 s (es una franja
      // del video, no cambia con la duración).
      const crop = await detectBlackBars(inp, Math.min(dur, 10));
      if (dur > LONG_CLIP_S) return await encodeLongClip(inp, out, dur, crop);
      const tries = [
        { fps: 15, q: 90, size: 512 },
        { fps: 15, q: 80, size: 512 },
        { fps: 15, q: 70, size: 512 },
        { fps: 12, q: 65, size: 512 },
        { fps: 12, q: 55, size: 448 },
        { fps: 10, q: 45, size: 384 },
        { fps: 8, q: 35, size: 320 },
      ];
      for (const t of tries) {
        try {
          await ffmpeg([
            "-y", "-i", inp, "-t", String(dur),
            "-vf", stickerVf({ ...t, crop }),
            "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "6",
            "-q:v", String(t.q), "-preset", "picture", "-loop", "0", "-an", "-vsync", "0", out,
          ], 150_000);
          const buf = fs.readFileSync(out);
          if (buf.length > 100) {
            smallest = Math.min(smallest, buf.length);
            if (buf.length <= MAX_STICKER_BYTES) return buf;
          }
        } catch (_) { /* siguiente nivel */ }
      }
      // Último recurso: un solo fotograma estático + audio de hasta 60 s.
      try {
        await ffmpeg([
          "-y", "-i", inp, "-vframes", "1",
          "-vf", stickerVf({ size: 512, crop, fps: 1 }),
          "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "6",
          "-q:v", "90", "-an", out,
        ], 60_000);
        const one = fs.readFileSync(out);
        if (one.length > 100 && one.length <= MAX_STICKER_BYTES) return one;
      } catch (_) {}
      throw stickerLimitError(smallest === Infinity ? 0 : smallest);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    }
  });
}

/**
 * Deja el sticker por debajo del límite de peso. Si ya cabe, lo devuelve tal
 * cual. Si es animado/video y pesa demasiado, lo vuelve a codificar: cortos
 * (≤ LONG_CLIP_S s) con la escalera de siempre, largos con el planificador
 * por muestreo. Si ni así cabe, lanza STICKER_TOO_BIG (no se manda nada).
 * @param {Buffer} webp      sticker ya convertido
 * @param {Buffer|null} videoSrc  mp4 de origen para recodificar (si hay)
 * @param {number} seconds   duración deseada del sticker animado (visual)
 * @param {number} maxSeconds  tope efectivo del visual (main.js pasa MAX_VISUAL_S)
 */
async function fitStickerWebp(webp, videoSrc, seconds = SMUSIC_DEFAULT_S, maxSeconds = MAX_VISUAL_S) {
  // v2.6.56 · Todo el ajuste (bandas + re-encodes) bajo un solo slot del sticker.
  return withStickerSlot(async () => {
    if (webp && webp.length <= MAX_STICKER_BYTES) return webp;
    if (!videoSrc) throw stickerLimitError(webp ? webp.length : 0);
    const dur = Math.max(1, Math.min(maxSeconds, Number(seconds) || SMUSIC_DEFAULT_S));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "astk-fit-"));
    const inp = path.join(dir, "in.mp4");
    const out = path.join(dir, "out.webp");
    let smallest = webp ? webp.length : Infinity;
    try {
      fs.writeFileSync(inp, videoSrc);
      const crop = await detectBlackBars(inp, Math.min(dur, 10));
      if (dur > LONG_CLIP_S) return await encodeLongClip(inp, out, dur, crop);
      const tries = [
        { fps: 15, q: 90, size: 512 },
        { fps: 15, q: 80, size: 512 },
        { fps: 15, q: 70, size: 512 },
        { fps: 12, q: 65, size: 512 },
        { fps: 12, q: 55, size: 448 },
        { fps: 10, q: 45, size: 384 },
        { fps: 8, q: 35, size: 320 },
      ];
      for (const t of tries) {
        try {
          await ffmpeg([
            "-y", "-i", inp, "-t", String(dur),
            "-vf", stickerVf({ ...t, crop }),
            "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "6",
            "-q:v", String(t.q), "-loop", "0", "-an", "-vsync", "0", out,
          ], 150_000);
          const buf = fs.readFileSync(out);
          if (buf.length > 100) {
            smallest = Math.min(smallest, buf.length);
            if (buf.length <= MAX_STICKER_BYTES) return buf;
          }
        } catch (_) { /* probar el siguiente nivel */ }
      }
      // Último recurso: fotograma estático para no perder el audio de 60 s.
      try {
        await ffmpeg([
          "-y", "-i", inp, "-vframes", "1",
          "-vf", stickerVf({ size: 512, crop, fps: 1 }),
          "-vcodec", "libwebp", "-lossless", "0", "-compression_level", "6",
          "-q:v", "90", "-an", out,
        ], 60_000);
        const one = fs.readFileSync(out);
        if (one.length > 100 && one.length <= MAX_STICKER_BYTES) return one;
      } catch (_) {}
      throw stickerLimitError(smallest === Infinity ? 0 : smallest);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    }
  });
}

/** Construye el contenido del mensaje (sin enviarlo). Exportado para pruebas. */
async function buildAudioStickerContent(sock, { webp, ogg, seconds, isAnimated, mode = "sticker" }) {
  const { prepareWAMessageMedia } = require("@whiskeysockets/baileys");
  const upload = sock.waUploadToServer;
  const sec = Math.max(1, Math.min(MAX_AUDIO_S, Math.round(Number(seconds) || SMUSIC_DEFAULT_S)));
  const [stk, aud] = await Promise.all([
    prepareWAMessageMedia({ sticker: webp }, { upload }),
    prepareWAMessageMedia({ audio: ogg, mimetype: "audio/ogg; codecs=opus", ptt: false, seconds: sec }, { upload }),
  ]);
  const stickerMessage = { ...stk.stickerMessage };
  // Favoritos: debe ser stickerMessage nativo (no nota de voz / no dual).
  // isAnimated + mimetype webp + audioMessage (campo 26) = sound sticker oficial.
  const animated = Boolean(isAnimated ?? stickerMessage.isAnimated);
  stickerMessage.isAnimated = animated;
  stickerMessage.mimetype = stickerMessage.mimetype || "image/webp";
  stickerMessage.stickerSentTs = Date.now();
  stickerMessage.isAvatar = false;
  stickerMessage.isAiSticker = false;
  stickerMessage.isLottie = false;
  if (animated && !stickerMessage.seconds) stickerMessage.seconds = sec;
  const audioMessage = {
    ...aud.audioMessage,
    ptt: false,
    seconds: sec,
    mimetype: "audio/ogg; codecs=opus",
  };
  stickerMessage.audioMessage = audioMessage;
  // Siempre un solo stickerMessage (favoritos). outer solo si se pide a mano.
  if (mode === "outer" || mode === "audioStickerMessage") {
    return { audioStickerMessage: { message: { stickerMessage } } };
  }
  return { stickerMessage };
}

/** Envía UN solo sticker con sonido (se puede añadir a favoritos en la app). */
async function sendAudioSticker(sock, jid, { webp, ogg, seconds, isAnimated, quoted, mode = "sticker" }) {
  const { generateWAMessageFromContent } = require("@whiskeysockets/baileys");
  // Forzar modo sticker (no dual, no nota de voz)
  const safeMode = mode === "outer" || mode === "audioStickerMessage" ? mode : "sticker";
  const content = await buildAudioStickerContent(sock, {
    webp, ogg, seconds, isAnimated, mode: safeMode,
  });
  const msg = generateWAMessageFromContent(jid, content, {
    userJid: sock.user?.id,
    quoted: quoted || undefined,
  });
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
  return msg;
}

module.exports = { imageToStickerWebp, fitMode, videoToStickerWebp, detectBlackBars, stickerVf, stickerScaleFilter, buildStickerAudio, buildAudioStickerContent, sendAudioSticker, fitStickerWebp, withStickerSlot, MAX_AUDIO_S, MAX_AUDIO_STATIC_S, MAX_VISUAL_S, MAX_STICKER_FRAMES, SMUSIC_DEFAULT_S, MAX_STICKER_BYTES, webpAnimInfo, sampleWindows, measureBytesPerFrame, planWebpEncoding, lighterLongSetting, LONG_CLIP_S, FPS_LADDER_LONG, QUALITY_LADDER_LONG, SIZE_LADDER_LONG, __test__ };
