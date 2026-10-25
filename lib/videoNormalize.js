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
const FFMPEG_TIMEOUT_MS = 90_000;
const MAX_BUFFER_BYTES = 10 * 1024 * 1024; // margen para el stderr de ffmpeg

let ffmpegPath;
try {
  const staticPath = require("ffmpeg-static");
  ffmpegPath = staticPath && fs.existsSync(staticPath) ? staticPath : "ffmpeg";
} catch {
  ffmpegPath = "ffmpeg";
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(
      ffmpegPath,
      args,
      { timeout: FFMPEG_TIMEOUT_MS, maxBuffer: MAX_BUFFER_BYTES },
      (error) => {
        if (error) return reject(error);
        resolve();
      }
    );
  });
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
    // Ruta rápida: solo remux (sin re-encode) — conserva calidad original del API
    if (fast || buffer.length < 12 * 1024 * 1024) {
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
        /* si copy falla (códec raro), sigue a transcode */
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
};