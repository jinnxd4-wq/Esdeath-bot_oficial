// lib/videoNormalize.js
// Transcodifica cualquier mp4 a H.264/AAC + faststart antes de mandarlo por
// WhatsApp. Muchos videos re-alojados en CDNs de terceros (VidsSave, y2mate,
// dlsrv, savetube) vienen en códecs que WhatsApp acepta subir pero luego
// rechaza reproducir del lado del receptor ("algo falló con el archivo de
// video"), aunque el archivo esté íntegro y tenga un mp4 válido (caja
// 'ftyp' presente). La única forma confiable de evitarlo que encontramos es
// forzar el códec acá antes de enviarlo, no solo remuxear.
//
// Cambios de esta versión:
//  - Args de ffmpeg LIMPIOS (sin espacios colgados que rompían el comando y
//    hacían que la transcodificación fallara en silencio siempre).
//  - -hide_banner -loglevel error -nostats: menos salida de stderr, evita
//    que execFile mate el proceso por maxBuffer y acelera el transcodo.
//  - Timeout de ffmpeg subido a 180s (clips 480p largos en VPS chicos).
//  - Descarga con UA de navegador, timeout de 90s y 1 reintento automático.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 45_000;
const FFMPEG_TIMEOUT_MS = 180_000;
const MAX_BUFFER_BYTES = 10 * 1024 * 1024; // margen para el stderr de ffmpeg

let ffmpegPath;
try {
  const staticPath = require("ffmpeg-static");
  ffmpegPath = staticPath && fs.existsSync(staticPath) ? staticPath : "ffmpeg";
} catch {
  ffmpegPath = "ffmpeg";
}

function runFfmpeg(args, timeoutMs = FFMPEG_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      ffmpegPath,
      args,
      { timeout: timeoutMs, maxBuffer: MAX_BUFFER_BYTES },
      (error) => {
        if (error) return reject(error);
        resolve();
      }
    );
  });
}


/**
 * Lee los códecs con `ffmpeg -i` (ffmpeg-static no trae ffprobe).
 * ffmpeg sale con error al no tener salida, pero imprime la info en stderr.
 */
function probeCodecs(inputPath) {
  return new Promise((resolve) => {
    execFile(
      ffmpegPath,
      ["-hide_banner", "-i", inputPath],
      { timeout: 20_000, maxBuffer: MAX_BUFFER_BYTES },
      (_err, _stdout, stderr) => {
        const txt = String(stderr || "");
        const v = txt.match(/Video:\s*([a-z0-9_]+)/i);
        const a = txt.match(/Audio:\s*([a-z0-9_]+)/i);
        const pix = txt.match(/Video:[^\n]*?,\s*(yuv\w+|nv12|gbr\w+)/i);
        resolve({
          video: v ? v[1].toLowerCase() : null,
          audio: a ? a[1].toLowerCase() : null,
          pixFmt: pix ? pix[1].toLowerCase() : null,
        });
      }
    );
  });
}

/** WhatsApp solo reproduce bien H.264 (yuv420p) + AAC. VP9/AV1/Opus fallan. */
function isWhatsAppSafe(c) {
  if (!c.video || c.video !== "h264") return false;
  if (c.pixFmt && !c.pixFmt.startsWith("yuv420p")) return false;
  if (c.audio && c.audio !== "aac") return false;
  return true;
}

/**
 * Transcodifica un buffer de video a H.264 baseline + AAC + faststart.
 * Si ffmpeg falla por lo que sea, devuelve el buffer original sin tocar
 * (mejor intentar mandar algo que fallar toda la descarga por esto).
 */
async function normalizeVideoBuffer(buffer, { fast = false, quality = 360 } = {}) {
  const tempDir = path.join(os.tmpdir(), "esdeath_video_normalize");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const baseName = `v_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const inputPath = path.join(tempDir, `${baseName}_in`);
  const outputPath = path.join(tempDir, `${baseName}_out.mp4`);
  fs.writeFileSync(inputPath, buffer);
  const q = Number(quality) === 480 ? 480 : 360;
  const maxW = q === 480 ? 854 : 640;
  const maxH = q === 480 ? 480 : 360;
  const maxrate = q === 480 ? "1200k" : "800k";
  const bufsize = q === 480 ? "2400k" : "1600k";
  const crf = q === 480 ? "26" : "28";
  const aBit = q === 480 ? "128k" : "96k";
  try {
    // Ruta rápida: remux SIN re-encode, pero SOLO si ya es H.264 + AAC.
    // (Antes se hacía -c copy siempre, y así se mandaban VP9/AV1/Opus que
    // WhatsApp sube pero luego no reproduce: "algo falló con el archivo".)
    const codecs = await probeCodecs(inputPath);
    console.log(`[videoNormalize] códecs: video=${codecs.video} audio=${codecs.audio} pix=${codecs.pixFmt}`);
    if (isWhatsAppSafe(codecs)) {
      try {
        await runFfmpeg([
          "-hide_banner", "-loglevel", "error", "-nostats", "-y",
          "-i", inputPath,
          "-c", "copy",
          "-movflags", "+faststart",
          outputPath,
        ]);
        const out = fs.readFileSync(outputPath);
        if (out.length > 5000) return out;
      } catch (_) {
        /* si copy falla, sigue a transcode */
      }
    }

    // Transcode a la calidad pedida (360 o 480)
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-nostats",
      "-y",
      "-i", inputPath,
      "-vf", `scale='min(${maxW},iw)':'min(${maxH},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
      "-c:v", "libx264",
      "-profile:v", "baseline",
      "-level", q === 480 ? "3.1" : "3.0",
      "-pix_fmt", "yuv420p",
      "-preset", "ultrafast",
      "-crf", crf,
      "-maxrate", maxrate,
      "-bufsize", bufsize,
      "-c:a", "aac",
      "-b:a", aBit,
      "-ac", "2",
      "-movflags", "+faststart",
      outputPath,
    ]);
    return fs.readFileSync(outputPath);
  } catch (err) {
    console.warn(
      `⚠️ normalizeVideoBuffer: ffmpeg falló (${err.message}), mandando el original sin transcodificar`
    );
    return buffer;
  } finally {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}
  }
}

// ════════════════════════════════════════════════════════════════════
//  MODO DISCO (sin cargar el video en RAM)
//  - probeRemote: lee solo la cabecera de la URL (KB, no el archivo)
//  - downloadToFile: descarga en streaming con tope de bytes
//  - prepareVideoFile: remux/transcode archivo→archivo
// ════════════════════════════════════════════════════════════════════
const { pipeline } = require("stream/promises");
const { Readable, Transform } = require("stream");

const TMP_DIR = path.join(os.tmpdir(), "esdeath_video_normalize");
try { fs.mkdirSync(TMP_DIR, { recursive: true }); } catch {}

// Limpia temporales huérfanos (>1h) por si el proceso se reinició a mitad.
try {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const f of fs.readdirSync(TMP_DIR)) {
    const fp = path.join(TMP_DIR, f);
    try { if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp); } catch {}
  }
} catch {}

// Máximo de transcodificaciones simultáneas (protege CPU/RAM del hosting).
// Se adapta a los CPU del servidor (1 CPU → 1, 3 CPU → 2, 5+ → 4).
const MAX_CONCURRENT_TRANSCODES = (() => {
  try { return require("./cpuInfo").getCpuInfo().heavySlots; } catch (_) { return 2; }
})();
let activeJobs = 0;
const waiters = [];
async function withSlot(fn) {
  if (activeJobs >= MAX_CONCURRENT_TRANSCODES) {
    await new Promise((r) => waiters.push(r));
  }
  activeJobs++;
  try {
    return await fn();
  } finally {
    activeJobs--;
    const next = waiters.shift();
    if (next) next();
  }
}

function parseCodecs(txt) {
  const v = txt.match(/Video:\s*([a-z0-9_]+)/i);
  const a = txt.match(/Audio:\s*([a-z0-9_]+)/i);
  const pix = txt.match(/Video:[^\n]*?,\s*(yuv\w+|nv12|gbr\w+)/i);
  return {
    video: v ? v[1].toLowerCase() : null,
    audio: a ? a[1].toLowerCase() : null,
    pixFmt: pix ? pix[1].toLowerCase() : null,
  };
}

/** Códecs de una URL remota leyendo solo el principio (no baja el video). */
function probeRemote(url, referer) {
  return new Promise((resolve) => {
    const args = ["-hide_banner", "-user_agent", BROWSER_UA];
    if (referer) args.push("-referer", referer);
    args.push("-i", url);
    execFile(
      ffmpegPath,
      args,
      { timeout: 15_000, maxBuffer: MAX_BUFFER_BYTES },
      (_err, _stdout, stderr) => resolve(parseCodecs(String(stderr || "")))
    );
  });
}

/**
 * Decisión pura del camino rápido (v2.6.141): con la cabecera del archivo
 * (primeros bytes) y los códecs sondeados, dice si el video ya es seguro
 * para WhatsApp tal cual: MP4 real (ftyp), moov antes que mdat (faststart,
 * sin eso muchos clientes lo marcan corrupto), H.264 yuv420p y AAC o sin
 * audio. Cualquier duda -> no seguro y el llamador convierte como siempre.
 */
function decideFastPath(head, codecs) {
  if (!Buffer.isBuffer(head) || head.length < 16) return { safe: false, reason: "cabecera vacía" };
  if (head.subarray(4, 8).toString("latin1") !== "ftyp") return { safe: false, reason: "no es MP4 (sin ftyp)" };
  const moov = head.indexOf("moov");
  const mdat = head.indexOf("mdat");
  if (moov === -1) return { safe: false, reason: "sin moov en la cabecera (sin faststart)" };
  if (mdat !== -1 && mdat < moov) return { safe: false, reason: "mdat antes que moov (sin faststart)" };
  if (!codecs || !codecs.video) return { safe: false, reason: "códecs no detectados" };
  if (codecs.video !== "h264") return { safe: false, reason: `video ${codecs.video} (no h264)` };
  if (codecs.pixFmt && !codecs.pixFmt.startsWith("yuv420p")) return { safe: false, reason: `pix_fmt ${codecs.pixFmt}` };
  if (codecs.audio && codecs.audio !== "aac") return { safe: false, reason: `audio ${codecs.audio} (no aac)` };
  return { safe: true, reason: "h264/aac con faststart" };
}

/**
 * Sondeo ligero de una URL: Range de los primeros 1 MB + ffmpeg -i con
 * timeout corto, en paralelo. No descarga el video entero. Si algo falla
 * o tarda, devuelve safe:false y el llamador usa el camino con conversor.
 */
async function probeRemoteSafe(url, { timeoutMs = 10_000, headBytes = 1024 * 1024 } = {}) {
  try {
    const headP = (async () => {
      const res = await fetch(url, {
        headers: { "User-Agent": BROWSER_UA, Range: `bytes=0-${headBytes - 1}` },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      while (total < headBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        total += value.length;
      }
      try { await reader.cancel(); } catch {}
      return Buffer.concat(chunks).subarray(0, headBytes);
    })();
    const codecsP = new Promise((resolve) => {
      execFile(
        ffmpegPath,
        ["-hide_banner", "-user_agent", BROWSER_UA, "-i", url],
        { timeout: timeoutMs, maxBuffer: MAX_BUFFER_BYTES },
        (_err, _stdout, stderr) => resolve(parseCodecs(String(stderr || "")))
      );
    });
    const [head, codecs] = await Promise.all([headP, codecsP]);
    return { ...decideFastPath(head, codecs), codecs, headBytes: head.length };
  } catch (e) {
    return { safe: false, reason: `sondeo falló: ${e.message}` };
  }
}

/** Descarga en streaming a disco. Corta si supera maxBytes. */
async function downloadToFile(url, destPath, { maxBytes = 150 * 1024 * 1024, referer, timeoutMs = 180_000 } = {}) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "video/mp4,video/*;q=0.9,*/*;q=0.5",
      Referer: referer || "https://www.youtube.com/",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`archivo demasiado grande (${Math.round(declared / 1048576)} MB)`);
  }
  let total = 0;
  let first = null;
  const guard = new Transform({
    transform(chunk, _enc, cb) {
      if (!first) first = chunk.slice(0, 80);
      total += chunk.length;
      if (total > maxBytes) return cb(new Error("archivo supera el tope permitido"));
      cb(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body), guard, fs.createWriteStream(destPath));
  if (total < 1000) throw new Error(`archivo demasiado pequeño (${total} bytes)`);
  if (looksLikeHtmlOrJson(first)) throw new Error("respuesta no-video (HTML/JSON)");
  return total;
}

/**
 * URL → archivo MP4 listo para WhatsApp (H.264 + AAC + faststart), todo en disco.
 * Devuelve { filePath, size, mode, cleanup }. Llamar cleanup() tras enviar.
 */
async function prepareVideoFile(url, { quality = 480, maxBytes, referer, downloadTimeoutMs, ffmpegTimeoutMs } = {}) {
  const base = `v_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const inputPath = path.join(TMP_DIR, `${base}_in`);
  const outputPath = path.join(TMP_DIR, `${base}_out.mp4`);
  const cleanup = () => {
    for (const f of [inputPath, outputPath]) { try { fs.unlinkSync(f); } catch {} }
  };
  try {
    await downloadToFile(url, inputPath, { maxBytes, referer, timeoutMs: downloadTimeoutMs });
    const codecs = parseCodecs(await new Promise((resolve) =>
      execFile(ffmpegPath, ["-hide_banner", "-i", inputPath],
        { timeout: 20_000, maxBuffer: MAX_BUFFER_BYTES },
        (_e, _o, stderr) => resolve(String(stderr || "")))
    ));
    console.log(`[videoNormalize] disco: video=${codecs.video} audio=${codecs.audio} pix=${codecs.pixFmt}`);

    const q = Number(quality) === 360 ? 360 : 480;
    const maxW = q === 480 ? 854 : 640;
    const maxH = q === 480 ? 480 : 360;

    let mode;
    await withSlot(async () => {
      if (isWhatsAppSafe(codecs)) {
        try {
          await runFfmpeg(["-hide_banner","-loglevel","error","-nostats","-y",
            "-i", inputPath, "-c", "copy", "-movflags", "+faststart", outputPath], ffmpegTimeoutMs);
          mode = "remux";
          return;
        } catch (_) { /* cae a transcode */ }
      }
      await runFfmpeg(["-hide_banner","-loglevel","error","-nostats","-y",
        "-i", inputPath,
        "-vf", `scale='min(${maxW},iw)':'min(${maxH},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
        "-c:v","libx264","-profile:v","baseline","-level", q === 480 ? "3.1" : "3.0",
        "-pix_fmt","yuv420p","-preset","ultrafast","-crf", q === 480 ? "26" : "28",
        "-maxrate", q === 480 ? "1200k" : "800k", "-bufsize", q === 480 ? "2400k" : "1600k",
        "-c:a","aac","-b:a", q === 480 ? "128k" : "96k","-ac","2",
        "-movflags","+faststart", outputPath], ffmpegTimeoutMs);
      mode = "transcode";
    });

    try { fs.unlinkSync(inputPath); } catch {}
    const size = fs.statSync(outputPath).size;
    if (size < 5000) throw new Error("resultado vacío o corrupto");
    return { filePath: outputPath, size, mode, cleanup };
  } catch (e) {
    cleanup();
    throw e;
  }
}

/**
 * Archivo local → MP4 compatible con WhatsApp (archivo → archivo, sin RAM).
 * Si ya es H.264+AAC solo remuxea; si no, transcodifica.
 * Devuelve { filePath, size, mode, cleanup }. cleanup() borra SOLO el resultado.
 */
async function convertFileForWhatsApp(inputPath, { quality = 480 } = {}) {
  const outputPath = `${inputPath}_wa.mp4`;
  const cleanup = () => { try { fs.unlinkSync(outputPath); } catch {} };
  try {
    const codecs = parseCodecs(await new Promise((resolve) =>
      execFile(ffmpegPath, ["-hide_banner", "-i", inputPath],
        { timeout: 20_000, maxBuffer: MAX_BUFFER_BYTES },
        (_e, _o, stderr) => resolve(String(stderr || "")))
    ));
    console.log(`[videoNormalize] archivo: video=${codecs.video} audio=${codecs.audio} pix=${codecs.pixFmt}`);
    const q = Number(quality) === 360 ? 360 : 480;
    const maxW = q === 480 ? 854 : 640;
    const maxH = q === 480 ? 480 : 360;
    let mode;
    await withSlot(async () => {
      if (isWhatsAppSafe(codecs)) {
        try {
          await runFfmpeg(["-hide_banner","-loglevel","error","-nostats","-y",
            "-i", inputPath, "-c", "copy", "-movflags", "+faststart", outputPath]);
          mode = "remux";
          return;
        } catch (_) { /* cae a transcode */ }
      }
      await runFfmpeg(["-hide_banner","-loglevel","error","-nostats","-y",
        "-i", inputPath,
        "-vf", `scale='min(${maxW},iw)':'min(${maxH},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
        "-c:v","libx264","-profile:v","baseline","-level", q === 480 ? "3.1" : "3.0",
        "-pix_fmt","yuv420p","-preset","ultrafast","-crf", q === 480 ? "26" : "28",
        "-maxrate", q === 480 ? "1200k" : "800k", "-bufsize", q === 480 ? "2400k" : "1600k",
        "-c:a","aac","-b:a", q === 480 ? "128k" : "96k","-ac","2",
        "-movflags","+faststart", outputPath]);
      mode = "transcode";
    });
    const size = fs.statSync(outputPath).size;
    if (size < 5000) throw new Error("resultado vacío o corrupto");
    return { filePath: outputPath, size, mode, cleanup };
  } catch (e) {
    cleanup();
    throw e;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function looksLikeVideo(buffer) {
  if (!buffer || buffer.length < 32) return false;
  const head = buffer.slice(0, 64);
  if (head.includes("ftyp")) return true;
  // WebM
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return true;
  }
  if (buffer.length > 1000 && buffer.slice(0, 512).includes("ftyp")) return true;
  return false;
}

function looksLikeHtmlOrJson(buffer) {
  if (!buffer || !buffer.length) return true;
  const start = buffer.slice(0, 80).toString("utf8").trim().toLowerCase();
  return (
    start.startsWith("<!doctype") ||
    start.startsWith("<html") ||
    start.startsWith("{") ||
    start.startsWith("[") ||
    start.startsWith("error") ||
    start.includes("access denied") ||
    start.includes("forbidden")
  );
}

/**
 * Descarga el buffer de video con UA de navegador, redirects y reintentos.
 */
async function fetchVideoBuffer(url, referer) {
  const headers = {
    "User-Agent": BROWSER_UA,
    Accept: "video/mp4,video/*;q=0.9,*/*;q=0.5",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    ...(referer ? { Referer: referer } : { Referer: "https://www.youtube.com/" }),
  };
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      if (looksLikeHtmlOrJson(buffer)) {
        throw new Error(`respuesta no-video (${buffer.length} bytes)`);
      }
      if (buffer.length < 1000) {
        throw new Error(`archivo demasiado pequeño (${buffer.length} bytes)`);
      }
      return buffer;
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await sleep(1200 * attempt);
    }
  }
  throw new Error(
    `No se pudo descargar el video (${lastErr?.message || "error"}) desde el enlace.`
  );
}

/**
 * Descarga una o varias URLs, valida y transcodifica.
 * `url` puede ser string o array de mirrors.
 */
async function downloadAndNormalizeVideo(url, referer, opts = {}) {
  const urls = Array.isArray(url) ? url.filter(Boolean) : [url];
  let lastErr;
  let buffer;

  for (const u of urls) {
    try {
      buffer = await fetchVideoBuffer(u, referer);
      if (!looksLikeVideo(buffer) && buffer.length < 8000) {
        throw new Error(`no parece video válido (${buffer.length} bytes)`);
      }
      if (!looksLikeVideo(buffer) && buffer.length >= 8000) {
        console.warn(
          `[videoNormalize] sin firma ftyp (${buffer.length} bytes), se intenta igual`
        );
      }
      break;
    } catch (e) {
      lastErr = e;
      buffer = null;
      console.warn(
        `[videoNormalize] fallo bajando ${String(u).slice(0, 70)}:`,
        e.message
      );
    }
  }

  if (!buffer) {
    throw new Error(
      lastErr?.message || "No se pudo obtener un archivo de video descargable."
    );
  }

  return normalizeVideoBuffer(buffer, {
    fast: !!opts.fast,
    quality: opts.quality || 360,
  });
}

module.exports = {
  downloadAndNormalizeVideo,
  normalizeVideoBuffer,
  fetchVideoBuffer,
  looksLikeVideo,
  probeCodecs,
  isWhatsAppSafe,
  probeRemote,
  probeRemoteSafe,
  decideFastPath,
  downloadToFile,
  prepareVideoFile,
  convertFileForWhatsApp,
  looksLikeHtmlOrJson,
  TMP_DIR,
};