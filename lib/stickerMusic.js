"use strict";
/**
 * !smusic — convierte un sticker (estático o animado) en un video corto con música.
 * El video se manda normal (con sonido): en WhatsApp se reproduce solo en el chat,
 * como los "stickers con música" que se ven en otros bots.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { ffmpegPath, ffprobePath } = require("./ffmpegBin");

let withHeavySlot = (fn) => fn();
let ffThreads = 1;
try {
  const cpu = require("./cpuInfo");
  if (cpu.withHeavySlot) withHeavySlot = cpu.withHeavySlot;
  ffThreads = cpu.getCpuInfo().ffmpegThreads || 1;
} catch (_) {}

const SIZE = 512;

function ffmpeg(args, timeoutMs = 90_000) {
  return withHeavySlot(
    () =>
      new Promise((resolve, reject) => {
        const p = spawn(ffmpegPath(), args, { stdio: ["ignore", "ignore", "pipe"] });
        let err = "";
        p.stderr.on("data", (d) => { err = (err + d).slice(-1500); });
        const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch (_) {} }, timeoutMs);
        p.on("error", (e) => { clearTimeout(t); reject(e); });
        p.on("close", (code) => {
          clearTimeout(t);
          code === 0 ? resolve() : reject(new Error("ffmpeg: " + err.split("\n").filter(Boolean).slice(-2).join(" | ")));
        });
      })
  );
}

/** "1:23" | "83" → segundos */
function parseTime(s) {
  if (s == null || s === "") return 0;
  const parts = String(s).trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/**
 * @param {object} o
 * @param {Buffer} o.visual     webp estático/animado, png/jpg o mp4
 * @param {"image"|"video"} o.kind   image = un solo cuadro, video = se repite en bucle
 * @param {Buffer} o.audio      mp3/m4a/ogg
 * @param {number} [o.start]    segundo de la canción donde empieza
 * @param {number} [o.duration] segundos (5-60, por defecto 15)
 * @param {string} [o.bg]       color de fondo para stickers transparentes
 */
async function buildStickerMusicVideo({ visual, kind, audio, start = 0, duration = 15, bg = "white" }) {
  const dur = Math.min(60, Math.max(5, Number(duration) || 15)); // v2.6.85: notas de video hasta 60 s
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smusic-"));
  const vin = path.join(dir, kind === "video" ? "in.mp4" : "in.img");
  const ain = path.join(dir, "in.audio");
  const out = path.join(dir, "out.mp4");
  try {
    // Imagen → PNG primero (ffmpeg no lee bien algunos webp de stickers)
    if (kind !== "video") {
      try {
        const { loadImage, createCanvas } = require("@napi-rs/canvas");
        const im = await loadImage(visual);
        const c = createCanvas(im.width, im.height);
        c.getContext("2d").drawImage(im, 0, 0);
        visual = await c.encode("png");
      } catch (_) {}
    }
    fs.writeFileSync(vin, visual);
    // Sin canción: se usa el audio del propio video (sin repetirlo).
    const ownAudio = !audio && kind === "video";
    if (!audio && !ownAudio) throw new Error("falta el audio");
    if (!ownAudio) fs.writeFileSync(ain, audio);
    const vInput = ownAudio
      ? ["-ss", String(Math.max(0, start)), "-i", vin]
      : kind === "video" ? ["-stream_loop", "-1", "-i", vin] : ["-loop", "1", "-i", vin];
    const fit = `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
    const args = [
      "-y",
      "-f", "lavfi", "-i", `color=c=${bg}:s=${SIZE}x${SIZE}:r=25`,
      ...vInput,
      ...(ownAudio ? [] : ["-ss", String(Math.max(0, start)), "-i", ain]),
      "-filter_complex",
      `[1:v]${fit},format=rgba[s];[0:v][s]overlay=(W-w)/2:(H-h)/2:shortest=${ownAudio ? 1 : 0},format=yuv420p[v]`,
      "-map", "[v]", "-map", ownAudio ? "1:a:0" : "2:a:0",
      "-t", String(dur),
      ...(ownAudio ? ["-shortest"] : []),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-r", "25",
      "-c:a", "aac", "-b:a", "128k", "-ac", "2",
      "-af", `afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, dur - 1)}:d=1`,
      "-movflags", "+faststart",
      "-threads", String(ffThreads),
      out,
    ];
    // Con el audio del video, el fade-out va al final real del clip.
    if (ownAudio) {
      let real = dur;
      try {
        const { execFileSync } = require("child_process");
        const d = parseFloat(execFileSync(ffprobePath(), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vin], { timeout: 15000 }).toString());
        if (d > 0) real = Math.min(dur, Math.max(1, d - Math.max(0, start)));
        const hasA = execFileSync(ffprobePath(), ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", vin], { timeout: 15000 }).toString().trim();
        if (!hasA) throw Object.assign(new Error("NO_AUDIO"), { code: "NO_AUDIO" });
      } catch (e) { if (e.code === "NO_AUDIO") throw e; }
      const i = args.indexOf("-af");
      args[i + 1] = `afade=t=in:d=0.2,afade=t=out:st=${Math.max(0, real - 0.6)}:d=0.6`;
    }
    await ffmpeg(args);
    const buf = fs.readFileSync(out);
    if (!buf || buf.length < 1000) throw new Error("video vacío");
    return buf;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
}

module.exports = { buildStickerMusicVideo, parseTime };
