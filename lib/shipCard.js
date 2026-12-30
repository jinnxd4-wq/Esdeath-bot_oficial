// ============================================================
//  SHIP CARD — imagen local para el comando !ship
//  Dos fotos de perfil (círculos), corazón en el centro y una
//  barra de progreso con el porcentaje. Sin APIs externas.
//  Requiere: @napi-rs/canvas (ya incluido en package.json)
// ============================================================

const { ensureFonts, getNapi } = require("./welcomeCard");

const W = 1024;
const H = 520;

function hexA(hex, a) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Corazón centrado en (cx, cy) con ancho aproximado `s`
function heartPath(ctx, cx, cy, s) {
  const t = s / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + t * 0.9);
  ctx.bezierCurveTo(cx - t * 1.5, cy - t * 0.05, cx - t * 0.95, cy - t * 1.15, cx, cy - t * 0.4);
  ctx.bezierCurveTo(cx + t * 0.95, cy - t * 1.15, cx + t * 1.5, cy - t * 0.05, cx, cy + t * 0.9);
  ctx.closePath();
}

// Corazón roto: grieta en zigzag encima
function heartCrack(ctx, cx, cy, s) {
  const t = s / 2;
  ctx.beginPath();
  ctx.moveTo(cx - t * 0.05, cy - t * 0.45);
  ctx.lineTo(cx + t * 0.22, cy - t * 0.1);
  ctx.lineTo(cx - t * 0.2, cy + t * 0.12);
  ctx.lineTo(cx + t * 0.1, cy + t * 0.45);
  ctx.lineTo(cx - t * 0.02, cy + t * 0.85);
}

function tier(rate) {
  if (rate >= 90) return { label: "Almas gemelas", a: "#ff7eb3", b: "#ff2e7e" };
  if (rate >= 70) return { label: "Hay mucha química", a: "#ff8fb8", b: "#ff4d94" };
  if (rate >= 50) return { label: "Podría funcionar", a: "#ffa3c2", b: "#ff6fa5" };
  if (rate >= 25) return { label: "Se ve complicado", a: "#c9a0dc", b: "#9d6bd1" };
  return { label: "Mejor como amigos", a: "#9db4d6", b: "#6d86b5" };
}

function drawAvatar(ctx, img, cx, cy, r, accent, fonts) {
  // aro exterior brillante
  ctx.save();
  ctx.shadowColor = hexA(accent, 0.9);
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    const iw = img.width || r * 2;
    const ih = img.height || r * 2;
    const side = Math.min(iw, ih);
    ctx.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
  } else {
    // silueta por defecto cuando no hay foto
    const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    g.addColorStop(0, "#2a4a7a");
    g.addColorStop(1, "#0f2342");
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "rgba(180,210,255,0.55)";
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.2, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.78, r * 0.7, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // borde interior fino
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.stroke();
}

/**
 * Dibujo puro sobre un contexto Canvas 2D.
 * opts: { rate:number(0-100), avatar1, avatar2, fonts:{title,body} }
 */
function drawShip(ctx, w, h, opts) {
  const rate = Math.max(0, Math.min(100, Math.round(opts.rate)));
  const fonts = opts.fonts || { title: "sans-serif", body: "sans-serif" };
  const t = tier(rate);

  // Fondo (hielo imperial)
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#050d1f");
  bg.addColorStop(0.55, "#0b2547");
  bg.addColorStop(1, "#1b4f86");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Resplandor central tintado según el porcentaje
  const glow = ctx.createRadialGradient(w / 2, 250, 20, w / 2, 250, 420);
  glow.addColorStop(0, hexA(t.b, 0.28));
  glow.addColorStop(1, hexA(t.b, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Nieve determinista
  let seed = 1234 + rate * 7;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 60; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, 1 + rnd() * 2.6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(220,240,255,${0.15 + rnd() * 0.45})`;
    ctx.fill();
  }

  // Marco
  roundRect(ctx, 14, 14, w - 28, h - 28, 28);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(159,232,255,0.45)";
  ctx.stroke();

  // Título
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e8f6ff";
  ctx.font = `700 34px ${fonts.title}`;
  ctx.shadowColor = "rgba(74,168,255,0.8)";
  ctx.shadowBlur = 14;
  ctx.fillText("CALCULADORA DE AMOR", w / 2, 62);
  ctx.shadowBlur = 0;

  // Avatares
  const r = 112;
  const cy = 235;
  drawAvatar(ctx, opts.avatar1, 215, cy, r, "#9fe8ff", fonts);
  drawAvatar(ctx, opts.avatar2, w - 215, cy, r, "#ffb3d1", fonts);

  // Corazón central
  const hs = 128;
  ctx.save();
  ctx.shadowColor = hexA(t.b, 0.95);
  ctx.shadowBlur = 30;
  heartPath(ctx, w / 2, cy, hs);
  const hg = ctx.createLinearGradient(w / 2, cy - hs / 2, w / 2, cy + hs / 2);
  hg.addColorStop(0, t.a);
  hg.addColorStop(1, t.b);
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.restore();
  heartPath(ctx, w / 2, cy, hs);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.stroke();
  if (rate < 25) {
    heartCrack(ctx, w / 2, cy, hs);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#0b1b36";
    ctx.stroke();
  }

  // Barra de progreso
  const bx = 112;
  const bw = w - 224;
  const by = 400;
  const bh = 46;
  roundRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fillStyle = "rgba(5,13,31,0.75)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(159,232,255,0.55)";
  ctx.stroke();

  const fillW = Math.max(rate > 0 ? bh : 0, (bw * rate) / 100);
  if (fillW > 0) {
    ctx.save();
    roundRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.clip();
    const fg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    fg.addColorStop(0, t.a);
    fg.addColorStop(1, t.b);
    ctx.fillStyle = fg;
    roundRect(ctx, bx, by, fillW, bh, bh / 2);
    ctx.fill();
    // brillo superior
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    roundRect(ctx, bx + 4, by + 4, Math.max(0, fillW - 8), bh * 0.38, bh * 0.19);
    ctx.fill();
    ctx.restore();
  }

  // Porcentaje dentro de la barra
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 28px ${fonts.title}`;
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 6;
  ctx.fillText(`${rate}%`, bx + bw / 2, by + bh / 2 + 1);
  ctx.shadowBlur = 0;

  // Veredicto
  ctx.fillStyle = "rgba(232,246,255,0.9)";
  ctx.font = `500 22px ${fonts.body}`;
  ctx.fillText(t.label, w / 2, by + bh + 36);
}

/**
 * @param {{rate:number, avatar1?:Buffer, avatar2?:Buffer}} opts
 * @returns {Promise<Buffer>} PNG
 */
async function buildShipCard(opts) {
  const { createCanvas, loadImage } = getNapi();
  ensureFonts();
  const load = async (b) => {
    if (!b) return null;
    try { return await loadImage(b); } catch (_) { return null; }
  };
  const [avatar1, avatar2] = await Promise.all([load(opts.avatar1), load(opts.avatar2)]);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  drawShip(ctx, W, H, {
    rate: opts.rate,
    avatar1,
    avatar2,
    fonts: { title: "EsdeathTitle", body: "EsdeathBody" },
  });
  return require("./cpuInfo").encodeCanvas(canvas, "png");
}

module.exports = { buildShipCard, drawShip, W, H };
