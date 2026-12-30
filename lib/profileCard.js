/**
 * Tarjeta de PERFIL — estilo Esdeath (hielo + dorado).
 * Muestra la foto de perfil REAL del usuario (avatarBuffer) en grande,
 * nombre, bio, nivel + barra de XP, puesto en el grupo y estadísticas.
 * Sin emojis dentro del canvas: @napi-rs/canvas no trae fuente de emojis
 * y saldrían cuadritos.
 */
const path = require("path");

const W = 1000;
const H = 620;
const FONT_DIR = path.join(__dirname, "..", "assets", "fonts");

let _napi = null;
let _fontsReady = false;

function getNapi() {
  if (!_napi) _napi = require("@napi-rs/canvas");
  return _napi;
}

function ensureFonts() {
  if (_fontsReady) return;
  const { GlobalFonts } = getNapi();
  const reg = (file, family) => {
    try { GlobalFonts.registerFromPath(path.join(FONT_DIR, file), family); } catch (_) {}
  };
  reg("Poppins-Bold.ttf", "PfTitle");
  reg("Poppins-Medium.ttf", "PfBody");
  reg("Poppins-Light.ttf", "PfLight");
  reg("Lora-Variable.ttf", "PfSerif");
  _fontsReady = true;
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
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (Math.abs(v) >= 1e4) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return v.toLocaleString("es-ES");
}

/** Recorta texto con "…" para que quepa en maxW. */
function fit(ctx, text, maxW) {
  let t = String(text || "");
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

/** Parte la bio en hasta `maxLines` líneas. */
function wrap(ctx, text, maxW, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? cur + " " + w : w;
    if (ctx.measureText(test).width <= maxW) cur = test;
    else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = fit(ctx, lines[maxLines - 1] + " …", maxW);
  }
  return lines;
}

async function loadAvatarImage(buf, name) {
  const { loadImage, createCanvas } = getNapi();
  if (buf && buf.length > 200) {
    try { return await loadImage(buf); } catch (_) {}
  }
  // Sin foto (privacidad o no tiene): inicial sobre degradado
  const c = createCanvas(400, 400);
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 400, 400);
  g.addColorStop(0, "#1b4f86");
  g.addColorStop(1, "#0b2547");
  x.fillStyle = g;
  x.fillRect(0, 0, 400, 400);
  x.fillStyle = "#9fe8ff";
  x.font = "bold 190px PfTitle";
  x.textAlign = "center";
  x.textBaseline = "middle";
  const letter = (String(name || "").replace(/^@/, "").match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
  x.fillText(letter, 200, 215);
  return c;
}

/**
 * @param {object} o
 * @param {Buffer} [o.avatarBuffer]  foto de perfil real (resolveAvatarBuffer)
 * @param {string} o.name            nombre visible
 * @param {string} o.number          número (sin @)
 * @param {string} [o.bio]
 * @param {number} o.level
 * @param {number} o.xp              XP dentro del nivel
 * @param {number} o.xpNeeded
 * @param {number} [o.totalXp]
 * @param {number} [o.rankPos]       puesto en el grupo (1 = primero)
 * @param {number} [o.rankTotal]
 * @param {number} [o.coins] @param {number} [o.bank]
 * @param {number} [o.chars] @param {number} [o.ssr] @param {number} [o.msgs]
 * @param {string} [o.genre] @param {string} [o.birthday] @param {string} [o.hobby]
 * @param {string} [o.partner]       nombre/número de la pareja
 * @param {string} [o.favorite]
 * @param {boolean} [o.premium]
 * @returns {Promise<Buffer>} PNG
 */
async function buildProfileCard(o = {}) {
  ensureFonts();
  const { createCanvas } = getNapi();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const gold = "#e8c872";
  const ice = "#9fe8ff";
  const accent = o.premium ? gold : ice;

  // Fondo
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#040b1a");
  bg.addColorStop(0.55, "#0b2547");
  bg.addColorStop(1, "#16467a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const avatar = await loadAvatarImage(o.avatarBuffer, o.name);

  // Foto difuminada de fondo a la izquierda (le da color de la propia foto)
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.filter = "blur(18px)";
  ctx.drawImage(avatar, -80, -80, 620, 780);
  ctx.restore();
  ctx.filter = "none";
  // Velo SUAVE a todo el ancho (antes cortaba en x=460 y se veía una línea)
  const veil = ctx.createLinearGradient(0, 0, W, 0);
  veil.addColorStop(0, "rgba(4,11,26,0.10)");
  veil.addColorStop(0.45, "rgba(6,18,40,0.55)");
  veil.addColorStop(1, "rgba(10,32,64,0.35)");
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  // Copos (puntos suaves)
  for (let i = 0; i < 40; i++) {
    const x = (i * 97) % W;
    const y = (i * 53 + (i % 7) * 31) % H;
    ctx.fillStyle = `rgba(200,240,255,${0.05 + (i % 5) * 0.03})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  // Marco
  ctx.strokeStyle = "rgba(159,232,255,0.30)";
  ctx.lineWidth = 2;
  roundRect(ctx, 18, 18, W - 36, H - 36, 30);
  ctx.stroke();

  // ── Avatar grande ──
  const cx = 210, cy = 215, r = 135;
  const glow = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 1.35);
  glow.addColorStop(0, o.premium ? "rgba(232,200,114,0.45)" : "rgba(159,232,255,0.40)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  // "cover": recorta centrado para no deformar la foto
  const aw = avatar.width, ah = avatar.height;
  const s = Math.max((r * 2) / aw, (r * 2) / ah);
  ctx.drawImage(avatar, cx - (aw * s) / 2, cy - (ah * s) / 2, aw * s, ah * s);
  ctx.restore();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.stroke();

  // Insignia de nivel sobre el avatar
  const bx = cx + r * 0.62, by = cy + r * 0.62;
  ctx.fillStyle = "#071a33";
  ctx.beginPath();
  ctx.arc(bx, by, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${String(o.level || 1).length > 2 ? 22 : 28}px PfTitle`;
  ctx.fillText(String(o.level || 1), bx, by + 2);
  ctx.textBaseline = "alphabetic";

  // Puesto bajo el avatar
  if (o.rankPos) {
    const label = `#${o.rankPos}${o.rankTotal ? ` de ${o.rankTotal}` : ""} en el grupo`;
    ctx.font = "18px PfBody";
    const tw = ctx.measureText(label).width + 36;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    roundRect(ctx, cx - tw / 2, cy + r + 30, tw, 38, 19);
    ctx.fill();
    ctx.fillStyle = o.rankPos <= 3 ? gold : ice;
    ctx.fillText(label, cx, cy + r + 56);
  }

  // ── Columna derecha ──
  const X = 420, RW = W - X - 50;
  ctx.textAlign = "left";

  ctx.fillStyle = "#f2faff";
  ctx.font = "bold 44px PfTitle";
  ctx.fillText(fit(ctx, o.name || "Usuario", RW - (o.premium ? 150 : 0)), X, 100);
  if (o.premium) {
    const nameW = ctx.measureText(fit(ctx, o.name || "Usuario", RW - 150)).width;
    ctx.fillStyle = gold;
    roundRect(ctx, X + nameW + 16, 70, 110, 32, 16);
    ctx.fill();
    ctx.fillStyle = "#1a1200";
    ctx.font = "bold 16px PfBody";
    ctx.fillText("PREMIUM", X + nameW + 33, 92);
  }

  ctx.fillStyle = "rgba(159,232,255,0.75)";
  ctx.font = "18px PfLight";
  ctx.fillText(o.number ? `+${o.number}` : "", X, 130);

  // Bio
  let y = 170;
  ctx.font = "italic 21px PfSerif";
  ctx.fillStyle = "rgba(232,246,255,0.92)";
  const bioLines = wrap(ctx, o.bio ? `“${o.bio}”` : "Sin biografía. Usa !setdesc para añadir una.", RW, 2);
  if (!o.bio) ctx.fillStyle = "rgba(232,246,255,0.45)";
  for (const l of bioLines) { ctx.fillText(l, X, y); y += 30; }

  // Nivel + barra
  y = 255;
  ctx.fillStyle = accent;
  ctx.font = "bold 26px PfTitle";
  ctx.fillText(`Nivel ${o.level || 1}`, X, y);
  ctx.fillStyle = "rgba(207,239,255,0.85)";
  ctx.font = "17px PfLight";
  ctx.textAlign = "right";
  ctx.fillText(`${fmt(o.xp)} / ${fmt(o.xpNeeded)} XP${o.totalXp != null ? `  ·  ${fmt(o.totalXp)} total` : ""}`, X + RW, y);
  ctx.textAlign = "left";

  const barY = y + 16, barH = 22;
  const pct = Math.max(0, Math.min(1, (Number(o.xp) || 0) / Math.max(1, Number(o.xpNeeded) || 100)));
  ctx.fillStyle = "rgba(0,0,0,0.40)";
  roundRect(ctx, X, barY, RW, barH, 11);
  ctx.fill();
  const g = ctx.createLinearGradient(X, 0, X + RW, 0);
  g.addColorStop(0, o.premium ? "#b8892e" : "#3d8fff");
  g.addColorStop(1, o.premium ? gold : ice);
  ctx.fillStyle = g;
  roundRect(ctx, X, barY, Math.max(barH, RW * pct), barH, 11);
  ctx.fill();

  // Datos personales (una línea)
  const info = [
    o.genre && `Género: ${o.genre}`,
    o.birthday && `Cumple: ${o.birthday}`,
    o.hobby && `Hobby: ${o.hobby}`,
  ].filter(Boolean);
  ctx.font = "18px PfBody";
  ctx.fillStyle = "rgba(232,246,255,0.85)";
  if (info.length) ctx.fillText(fit(ctx, info.join("   ·   "), RW), X, barY + 62);
  const extra = [o.partner && `Pareja: ${o.partner}`, o.favorite && `Favorito: ${o.favorite}`].filter(Boolean);
  if (extra.length) {
    ctx.fillStyle = "rgba(255,190,220,0.9)";
    ctx.fillText(fit(ctx, extra.join("   ·   "), RW), X, barY + (info.length ? 92 : 62));
  }

  // Stats
  const stats = [
    { label: "Coins", value: fmt(o.coins) },
    { label: "Banco", value: fmt(o.bank) },
    { label: "Personajes", value: fmt(o.chars) },
    { label: "SSR", value: fmt(o.ssr) },
    { label: "Mensajes", value: fmt(o.msgs) },
  ];
  const sy = 440, gap = 12;
  const cw = (RW - gap * (stats.length - 1)) / stats.length;
  stats.forEach((st, i) => {
    const x = X + i * (cw + gap);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    roundRect(ctx, x, sy, cw, 92, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(159,232,255,0.18)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, sy, cw, 92, 16);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    let fs = 28;
    ctx.font = `bold ${fs}px PfTitle`;
    while (fs > 16 && ctx.measureText(st.value).width > cw - 14) { fs -= 2; ctx.font = `bold ${fs}px PfTitle`; }
    ctx.fillText(fit(ctx, st.value, cw - 12), x + cw / 2, sy + 48);
    ctx.fillStyle = "rgba(159,232,255,0.8)";
    ctx.font = "14px PfLight";
    ctx.fillText(st.label, x + cw / 2, sy + 74);
  });

  // Pie
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(232,200,114,0.75)";
  ctx.font = "15px PfLight";
  ctx.fillText("Esdeath Bot  ·  Hielo y acero", W - 46, H - 40);

  return require("./cpuInfo").encodeCanvas(canvas, "png");
}

module.exports = { buildProfileCard };
