"use strict";
/**
 * Resolución ÚNICA del binario ffmpeg (v2.6.148).
 *
 * Antes main.js usaba ffmpeg-static y las libs (audioSticker,
 * stickerMusic) llamaban "ffmpeg" del sistema: en un servidor sin
 * ffmpeg de sistema la conversión del sticker moría en la lib y el
 * respaldo de main.js también fallaba, enseñando el comando crudo.
 * Ahora se prueban los candidatos una vez (-encoders) y se elige el
 * primero que responde y trae libwebp; si ninguno trae libwebp, el
 * primero que responde; si ninguno responde, "ffmpeg".
 */
const fs = require("fs");
const { execFileSync } = require("child_process");

let cached = null;

function candidates() {
  const list = [];
  try {
    const staticPath = require("ffmpeg-static");
    if (staticPath && fs.existsSync(staticPath)) list.push(staticPath);
  } catch (_) {}
  if (!list.includes("ffmpeg")) list.push("ffmpeg");
  return list;
}

function probe(bin) {
  try {
    const out = execFileSync(bin, ["-hide_banner", "-encoders"], {
      timeout: 8000,
      maxBuffer: 4 * 1024 * 1024,
    }).toString();
    return { ok: true, libwebp: /\blibwebp\b/.test(out) };
  } catch (_) {
    return { ok: false, libwebp: false };
  }
}

function ffmpegPath() {
  if (cached) return cached;
  let firstOk = null;
  for (const bin of candidates()) {
    const p = probe(bin);
    if (p.ok && p.libwebp) { cached = bin; return cached; }
    if (p.ok && !firstOk) firstOk = bin;
  }
  cached = firstOk || "ffmpeg";
  return cached;
}

/** ffmpeg-static no trae ffprobe: siempre el del sistema. */
function ffprobePath() {
  return "ffprobe";
}

module.exports = { ffmpegPath, ffprobePath, candidates };
