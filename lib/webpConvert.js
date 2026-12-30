// lib/webpConvert.js
// Conversión webp → mp4 / png vía ezgif.com (mismo método que YukiBot-MD).
// No depende de codecs webp de ffmpeg en el servidor.

const FormData = require("form-data");

function extractInputs(html) {
  const obj = {};
  const re = /<input[^>]*name=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const name = m[1];
    const tag = m[0];
    const v = tag.match(/value=["']([^"']*)["']/i);
    obj[name] = v ? v[1] : "";
  }
  return obj;
}

/**
 * @param {Buffer|string} source - Buffer del webp o URL
 * @param {"mp4"|"png"} target
 * @returns {Promise<Buffer>}
 */
async function ezgifConvert(source, target) {
  const path = target === "mp4" ? "webp-to-mp4" : "webp-to-png";
  const isUrl = typeof source === "string" && /^https?:\/\//i.test(source);

  const form = new FormData();
  form.append("new-image-url", isUrl ? source : "");
  if (!isUrl) {
    form.append("new-image", source, {
      filename: "image.webp",
      contentType: "image/webp",
    });
  }

  const res = await fetch(`https://ezgif.com/${path}`, {
    method: "POST",
    body: form,
    headers: form.getHeaders(),
    signal: AbortSignal.timeout(60_000),
  });
  const html = await res.text();
  const obj = extractInputs(html);
  if (!obj.file) {
    throw new Error(`ezgif: no se obtuvo token de archivo (${path})`);
  }

  const form2 = new FormData();
  for (const [k, v] of Object.entries(obj)) {
    form2.append(k, v);
  }

  const res2 = await fetch(`https://ezgif.com/${path}/${obj.file}`, {
    method: "POST",
    body: form2,
    headers: form2.getHeaders(),
    signal: AbortSignal.timeout(90_000),
  });
  const html2 = await res2.text();

  let mediaPath = null;
  if (target === "mp4") {
    const m =
      html2.match(/<source[^>]+src=["']([^"']+)["']/i) ||
      html2.match(/outfile[^>]*>[\s\S]*?<source[^>]+src=["']([^"']+)/i);
    mediaPath = m?.[1] || null;
  } else {
    const m =
      html2.match(/<img[^>]+src=["']([^"']*\/tmp\/[^"']+)["']/i) ||
      html2.match(/outfile[^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)/i);
    mediaPath = m?.[1] || null;
  }
  if (!mediaPath) {
    throw new Error(`ezgif: no se encontró salida ${target}`);
  }

  const mediaUrl = new URL(mediaPath, res2.url).toString();
  const mediaRes = await fetch(mediaUrl, { signal: AbortSignal.timeout(60_000) });
  if (!mediaRes.ok) throw new Error(`ezgif download HTTP ${mediaRes.status}`);
  const ab = await mediaRes.arrayBuffer();
  const buf = Buffer.from(ab);
  if (buf.length < 50) throw new Error(`ezgif: archivo ${target} vacío`);
  return buf;
}

// ── Conversión LOCAL con sharp (sin internet) ───────────────────────────
// El ffmpeg de ffmpeg-static NO sabe leer webp animados (por eso fallaba
// "Command failed: …ffmpeg -y -i …wmp4_…"). sharp (libwebp) sí: saca los
// cuadros en crudo y se los pasamos a ffmpeg como rawvideo.
function getFfmpegBin() {
  try {
    const p = require("ffmpeg-static");
    if (p && require("fs").existsSync(p)) return p;
  } catch (_) {}
  return "ffmpeg";
}

function toBufferSource(source) {
  if (Buffer.isBuffer(source)) return Promise.resolve(source);
  return fetch(source, { signal: AbortSignal.timeout(60_000) })
    .then((r) => r.arrayBuffer()).then((ab) => Buffer.from(ab));
}

async function localWebp2mp4(source, { maxSeconds = 15 } = {}) {
  const sharp = require("sharp");
  const { spawn } = require("child_process");
  const buf = await toBufferSource(source);
  const meta = await sharp(buf, { animated: true }).metadata();
  const pages = Math.max(1, meta.pages || 1);
  const width = meta.width;
  const pageH = meta.pageHeight || meta.height;
  const delays = Array.isArray(meta.delay) && meta.delay.length ? meta.delay : [100];
  const avgDelay = delays.reduce((a, b) => a + (b > 10 ? b : 100), 0) / delays.length;
  const fps = Math.min(30, Math.max(1, 1000 / avgDelay));
  // Fondo blanco (el mp4 no tiene transparencia)
  const { data } = await sharp(buf, { animated: true, limitInputPixels: false })
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const frameBytes = width * pageH * 3;
  const nFrames = Math.min(pages, Math.floor(data.length / frameBytes));
  if (!nFrames) throw new Error("sharp: sin cuadros");
  const loops = pages === 1 ? Math.ceil(fps * 2) : 1; // imagen fija → 2 s
  const os = require("os"), path = require("path"), fs = require("fs");
  const out = path.join(os.tmpdir(), `w2m_${Date.now()}_${Math.floor(Math.random() * 1e5)}.mp4`);
  await new Promise((resolve, reject) => {
    const p = spawn(getFfmpegBin(), [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${pageH}`, "-r", fps.toFixed(3), "-i", "pipe:0",
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-movflags", "+faststart",
      "-t", String(maxSeconds), "-an", out,
    ]);
    let err = "";
    const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch (_) {} reject(new Error("ffmpeg tardó demasiado")); }, 90_000);
    p.stderr.on("data", (d) => { if (err.length < 3000) err += d; });
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (c) => { clearTimeout(t); c === 0 ? resolve() : reject(new Error(err.trim().split("\n").pop() || `ffmpeg ${c}`)); });
    p.stdin.on("error", () => {});
    (async () => {
      for (let l = 0; l < loops; l++) {
        for (let i = 0; i < nFrames; i++) {
          const ok = p.stdin.write(data.subarray(i * frameBytes, (i + 1) * frameBytes));
          if (!ok) await new Promise((r) => p.stdin.once("drain", r));
        }
      }
      p.stdin.end();
    })().catch(() => {});
  });
  try {
    const mp4 = fs.readFileSync(out);
    if (mp4.length < 200) throw new Error("mp4 vacío");
    return mp4;
  } finally { try { fs.unlinkSync(out); } catch (_) {} }
}

async function localWebp2png(source) {
  const sharp = require("sharp");
  const buf = await toBufferSource(source);
  return sharp(buf, { animated: false }).png().toBuffer(); // primer cuadro
}

// Primero local (rápido y sin depender de ezgif); si falla, ezgif.
async function webp2mp4(source) {
  try { return await localWebp2mp4(source); }
  catch (eLocal) {
    try { return await ezgifConvert(source, "mp4"); }
    catch (eEz) { throw new Error(`local: ${eLocal.message} · ezgif: ${eEz.message}`); }
  }
}

async function webp2png(source) {
  try { return await localWebp2png(source); }
  catch (eLocal) {
    try { return await ezgifConvert(source, "png"); }
    catch (eEz) { throw new Error(`local: ${eLocal.message} · ezgif: ${eEz.message}`); }
  }
}

module.exports = { webp2mp4, webp2png, ezgifConvert, localWebp2mp4, localWebp2png };
