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

async function webp2mp4(source) {
  return ezgifConvert(source, "mp4");
}

async function webp2png(source) {
  return ezgifConvert(source, "png");
}

module.exports = { webp2mp4, webp2png, ezgifConvert };
