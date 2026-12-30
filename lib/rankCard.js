/**
 * Rank / Profile card — estilo Esdeath (hielo + dorado)
 * Genera PNG local con @napi-rs/canvas.
 */
const path = require("path");
const fs = require("fs");

const W = 900;
const H = 420;

let _napi = null;
let _fontsReady = false;
const FONT_DIR = path.join(__dirname, "..", "assets", "fonts");

function getNapi() {
  if (_napi) return _napi;
  _napi = require("@napi-rs/canvas");
  return _napi;
}

function ensureFonts() {
  if (_fontsReady) return;
  const { GlobalFonts } = getNapi();
  const reg = (file, family) => {
    try {
      GlobalFonts.registerFromPath(path.join(FONT_DIR, file), family);
    } catch (_) {}
  };
  reg("Poppins-Bold.ttf", "RankTitle");
  reg("Poppins-Medium.ttf", "RankBody");
  reg("Poppins-Light.ttf", "RankLight");
  _fontsReady = true;
}

async function loadAvatar(sock, jid) {
  const { loadImage } = getNapi();
  try {
    const url = await sock.profilePictureUrl(jid, "image").catch(() => null);
    if (url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 200) return await loadImage(buf);
      }
    }
  } catch (_) {}
  // Avatar placeholder
  const { createCanvas } = getNapi();
  const c = createCanvas(200, 200);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#1a3a5c";
  ctx.fillRect(0, 0, 200, 200);
  ctx.fillStyle = "#9fe8ff";
  ctx.font = "bold 80px RankTitle";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const letter = String(jid || "?").replace(/\D/g, "").slice(-2) || "?";
  ctx.fillText(letter, 100, 105);
  return c;
}

/**
 * @param {object} opts
 * @param {string} opts.name
 * @param {number} opts.level
 * @param {number} opts.xp
 * @param {number} opts.xpNeeded
 * @param {number} opts.coins
 * @param {number} opts.bank
 * @param {number} opts.chars
 * @param {number} opts.ssr
 * @param {number} opts.msgs
 * @param {boolean} opts.premium
 * @param {import('@whiskeysockets/baileys').WASocket} opts.sock
 * @param {string} opts.jid
 */
async function buildRankCard(opts) {
  ensureFonts();
  const { createCanvas } = getNapi();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Fondo degradado hielo
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#050d1f");
  bg.addColorStop(0.5, "#0b2547");
  bg.addColorStop(1, "#1b4f86");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Panel cristal
  ctx.fillStyle = "rgba(15, 40, 80, 0.55)";
  roundRect(ctx, 24, 24, W - 48, H - 48, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(159, 232, 255, 0.35)";
  ctx.lineWidth = 2;
  roundRect(ctx, 24, 24, W - 48, H - 48, 28);
  ctx.stroke();

  // Avatar circular
  const avatar = await loadAvatar(opts.sock, opts.jid);
  const ax = 80;
  const ay = 90;
  const ar = 70;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax + ar, ay + ar, ar, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(avatar, ax, ay, ar * 2, ar * 2);
  ctx.restore();
  // Anillo
  ctx.strokeStyle = opts.premium ? "#e8c872" : "#9fe8ff";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(ax + ar, ay + ar, ar + 3, 0, Math.PI * 2);
  ctx.stroke();

  // Nombre + badge
  ctx.textAlign = "left";
  ctx.fillStyle = "#e8f6ff";
  ctx.font = "bold 36px RankTitle";
  const name = String(opts.name || "Usuario").slice(0, 22);
  ctx.fillText(name, 250, 100);
  if (opts.premium) {
    ctx.fillStyle = "#e8c872";
    ctx.font = "bold 20px RankBody";
    ctx.fillText("🔥 PREMIUM", 250, 132);
  }

  // Nivel
  ctx.fillStyle = "#9fe8ff";
  ctx.font = "bold 28px RankTitle";
  ctx.fillText(`Nivel ${opts.level || 1}`, 250, 175);

  // Barra XP
  const barX = 250;
  const barY = 195;
  const barW = 580;
  const barH = 22;
  const pct = Math.max(0, Math.min(1, (opts.xp || 0) / Math.max(1, opts.xpNeeded || 100)));
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, barX, barY, barW, barH, 11);
  ctx.fill();
  const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  g.addColorStop(0, "#4aa8ff");
  g.addColorStop(1, "#9fe8ff");
  ctx.fillStyle = g;
  roundRect(ctx, barX, barY, Math.max(8, barW * pct), barH, 11);
  ctx.fill();
  ctx.fillStyle = "#cfefff";
  ctx.font = "16px RankLight";
  ctx.fillText(`${opts.xp || 0} / ${opts.xpNeeded || 100} XP`, barX, barY + 42);

  // Stats grid
  const stats = [
    { label: "Coins", value: fmt(opts.coins || 0), icon: "💰" },
    { label: "Banco", value: fmt(opts.bank || 0), icon: "🏦" },
    { label: "Chars", value: String(opts.chars || 0), icon: "🎴" },
    { label: "SSR", value: String(opts.ssr || 0), icon: "🌟" },
    { label: "Msgs", value: fmt(opts.msgs || 0), icon: "💬" },
  ];
  const startX = 60;
  const startY = 300;
  const cellW = 160;
  stats.forEach((s, i) => {
    const x = startX + i * cellW;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, x, startY, cellW - 12, 70, 14);
    ctx.fill();
    ctx.fillStyle = "#9fe8ff";
    ctx.font = "14px RankLight";
    ctx.fillText(`${s.icon} ${s.label}`, x + 14, startY + 28);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px RankBody";
    ctx.fillText(s.value, x + 14, startY + 55);
  });

  // Footer
  ctx.fillStyle = "rgba(232, 200, 114, 0.7)";
  ctx.font = "14px RankLight";
  ctx.textAlign = "right";
  ctx.fillText("Esdeath Bot", W - 40, H - 36);

  return require("./cpuInfo").encodeCanvas(canvas, "png");
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fmt(n) {
  try {
    return Number(n).toLocaleString("es-ES");
  } catch {
    return String(n);
  }
}

module.exports = { buildRankCard };
