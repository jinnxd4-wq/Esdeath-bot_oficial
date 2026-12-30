// ============================================================
//  WELCOME CARD — estilo "Esdeath" (hielo, azul imperial y dorado)
//  Generador LOCAL: no depende de ninguna API externa.
//
//  - drawCard(ctx, W, H, opts) es dibujo puro sobre un contexto Canvas 2D
//    estándar (funciona igual en @napi-rs/canvas y en un navegador).
//  - buildCard(opts) es el cargador para Node: registra fuentes, descarga
//    el avatar y devuelve un Buffer PNG listo para sock.sendMessage.
//
//  Requiere:  npm i @napi-rs/canvas
// ============================================================

const path = require("path");

const W = 1100;
const H = 560;

const THEMES = {
  welcome: {
    title: "BIENVENIDO",
    subtitle: "Al Imperio de Hielo",
    accent: "#9fe8ff",
    accent2: "#4aa8ff",
    gold: "#e8c872",
    bgA: "#030914",
    bgB: "#0a1f3d",
    bgC: "#155a8a",
    phrase: "La debilidad no tiene lugar aquí.",
  },
  goodbye: {
    title: "DESPEDIDA",
    subtitle: "El frío se queda",
    accent: "#d4c4ff",
    accent2: "#8b7dff",
    gold: "#e0b0b0",
    bgA: "#080612",
    bgB: "#16102c",
    bgC: "#2a2860",
    phrase: "No todos soportan el invierno.",
  },
};

// PRNG determinista: la misma persona/grupo genera la misma nevada
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function snowflake(ctx, x, y, r, rot, alpha, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, r / 9);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, r);
    ctx.moveTo(0, r * 0.55);
    ctx.lineTo(r * 0.22, r * 0.8);
    ctx.moveTo(0, r * 0.55);
    ctx.lineTo(-r * 0.22, r * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

// Cristal de hielo (rombo alargado) para los bordes inferior/superior
function crystal(ctx, x, y, w, h, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.lineTo(x + w, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function hexA(hex, a) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, startSize, family, weight = "") {
  let size = startSize;
  do {
    ctx.font = `${weight} ${size}px ${family}`.trim();
    if (ctx.measureText(text).width <= maxWidth || size <= 14) break;
    size -= 2;
  } while (true);
  return size;
}

function truncate(text, max) {
  const s = String(text || "");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/**
 * Dibuja la tarjeta.
 * opts: { kind: "welcome"|"goodbye", userName, groupName, memberCount,
 *         avatar (Image|Canvas|null), fonts: {title, body, serif} }
 */
function drawCard(ctx, w, h, opts) {
  const kind = opts.kind === "goodbye" ? "goodbye" : "welcome";
  const T = THEMES[kind];
  const fonts = Object.assign(
    { title: "sans-serif", body: "sans-serif", serif: "serif" },
    opts.fonts || {}
  );
  const rand = mulberry32(hashString(`${opts.groupName}|${opts.userName}|${kind}`));
  // Modo vídeo-tarjeta: fondo transparente (el vídeo se compone debajo)
  const transparentBase = Boolean(opts.transparentBase);

  // Máscara de esquinas redondeadas. Se pinta TODO el lienzo navy oscuro y
  // se perfora el roundRect con destination-out; el vídeo solo puede verse
  // dentro de la tarjeta (después el velo viste el lado izquierdo).
  if (transparentBase) {
    ctx.fillStyle = "#04101f";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    roundRect(ctx, 18, 18, w - 36, h - 36, 22);
    ctx.fill();
    ctx.restore();
  }

  // Fondo degradado. En modo "transparentBase" (vídeo-tarjeta) se omite:
  // el vídeo va detrás y el velo horizontal de abajo genera el degradado.
  if (!transparentBase) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, T.bgA);
    bg.addColorStop(0.5, T.bgB);
    bg.addColorStop(1, T.bgC);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  // Imagen de fondo (derecha). Con transparentBase no se dibuja: el vídeo
  // se compone por debajo con ffmpeg y el velo lo integra en el diseño.
  const hasBg = Boolean(opts.background) && !transparentBase;
  if (hasBg) {
    try {
      const iw = opts.background.width;
      const ih = opts.background.height;
      const fx = opts.backgroundFace?.x ?? 0.55;
      const fy = opts.backgroundFace?.y ?? 0.30;
      const sc = (h * 1.38) / ih;
      const dx = w * 0.82 - fx * iw * sc;
      const dy = h * 0.34 - fy * ih * sc;
      ctx.drawImage(opts.background, dx, dy, iw * sc, ih * sc);
    } catch (_) {}
  }

  // Velo horizontal: difumina la imagen/vídeo de fondo hacia la izquierda
  // (donde va el texto) y en modo vídeo además tapa la zona del pad.
  if (hasBg || transparentBase) {
    const veil = ctx.createLinearGradient(0, 0, w, 0);
    veil.addColorStop(0, T.bgA);
    if (transparentBase) {
      // Vídeo-tarjeta: el velo llega OPACO hasta el borde izquierdo del vídeo
      // (~58% del ancho) y funde ancho y suave → borde invisible, sin rectángulo.
      veil.addColorStop(0.58, hexA(T.bgB, 1.0));
      veil.addColorStop(0.62, hexA(T.bgB, 0.92));
      veil.addColorStop(0.72, hexA(T.bgB, 0.55));
      veil.addColorStop(0.85, "rgba(0,0,0,0.12)");
      veil.addColorStop(1, "rgba(0,0,0,0)");
    } else {
      veil.addColorStop(0.38, hexA(T.bgB, 0.92));
      veil.addColorStop(0.58, hexA(T.bgB, 0.55));
      veil.addColorStop(0.78, "rgba(0,0,0,0.15)");
      veil.addColorStop(1, "rgba(0,0,0,0)");
    }
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, w, h);
  }

  // Velo vertical inferior
  const bot = ctx.createLinearGradient(0, h * 0.55, 0, h);
  bot.addColorStop(0, "rgba(0,0,0,0)");
  bot.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = bot;
  ctx.fillRect(0, 0, w, h);

  // Nevada
  for (let i = 0; i < 28; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 3 + rand() * 9;
    snowflake(ctx, x, y, r, rand() * Math.PI, 0.12 + rand() * 0.28, T.accent);
  }

  // Marco exterior cristal
  ctx.strokeStyle = hexA(T.accent, 0.35);
  ctx.lineWidth = 2.5;
  roundRect(ctx, 18, 18, w - 36, h - 36, 22);
  ctx.stroke();
  ctx.strokeStyle = hexA(T.gold, 0.28);
  ctx.lineWidth = 1.2;
  roundRect(ctx, 26, 26, w - 52, h - 52, 18);
  ctx.stroke();

  // Cristales decorativos en esquinas
  crystal(ctx, 40, 40, 18, 36, T.accent, 0.45);
  crystal(ctx, w - 58, 40, 18, 36, T.accent, 0.4);
  crystal(ctx, 40, h - 76, 18, 36, T.gold, 0.35);
  crystal(ctx, w - 58, h - 76, 18, 36, T.gold, 0.35);

  // Avatar
  const avR = 78;
  const avX = 78;
  const avY = 118;
  if (opts.avatar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(opts.avatar, avX, avY, avR * 2, avR * 2);
    ctx.restore();
  } else {
    ctx.fillStyle = hexA(T.accent2, 0.35);
    ctx.beginPath();
    ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e8f6ff";
    ctx.font = `bold 48px ${fonts.title}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const letter = String(opts.userName || "?").trim().charAt(0).toUpperCase() || "?";
    ctx.fillText(letter, avX + avR, avY + avR + 2);
    ctx.textBaseline = "alphabetic";
  }
  // Anillo avatar
  const ring = ctx.createLinearGradient(avX, avY, avX + avR * 2, avY + avR * 2);
  ring.addColorStop(0, T.gold);
  ring.addColorStop(0.5, T.accent);
  ring.addColorStop(1, T.gold);
  ctx.strokeStyle = ring;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(avX + avR, avY + avR, avR + 4, 0, Math.PI * 2);
  ctx.stroke();
  // Halo suave
  ctx.strokeStyle = hexA(T.accent, 0.25);
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(avX + avR, avY + avR, avR + 12, 0, Math.PI * 2);
  ctx.stroke();

  // Zona de texto (izquierda, después del avatar)
  const tx = avX + avR * 2 + 36;
  const maxW = w * 0.48;

  ctx.textAlign = "left";
  // Brand (rombos vectoriales: el glifo ◆ no existe en Poppins y salía tofu)
  ctx.fillStyle = T.gold;
  ctx.font = `600 16px ${fonts.body}`;
  ctx.fillText("ESDEATH", tx + 30, 108);
  const brandW = ctx.measureText("ESDEATH").width;
  for (const dxx of [10, brandW + 40]) {
    ctx.save();
    ctx.translate(tx + dxx, 102);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }

  // Subtítulo tema
  ctx.fillStyle = hexA(T.accent, 0.85);
  ctx.font = `500 15px ${fonts.body}`;
  ctx.fillText(T.subtitle || "", tx, 130);

  // Título grande
  const titleSize = fitText(ctx, T.title, maxW, 68, fonts.title, "bold");
  ctx.font = `bold ${titleSize}px ${fonts.title}`;
  ctx.shadowColor = T.accent;
  ctx.shadowBlur = 28;
  const tg = ctx.createLinearGradient(tx, 140, tx, 140 + titleSize);
  tg.addColorStop(0, "#ffffff");
  tg.addColorStop(1, T.accent);
  ctx.fillStyle = tg;
  ctx.fillText(T.title, tx, 148 + titleSize * 0.85);
  ctx.shadowBlur = 0;

  // Línea dorada
  const lineY = 148 + titleSize + 12;
  const lg = ctx.createLinearGradient(tx, 0, tx + maxW, 0);
  lg.addColorStop(0, T.gold);
  lg.addColorStop(0.7, hexA(T.accent, 0.5));
  lg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.strokeStyle = lg;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(tx, lineY);
  ctx.lineTo(tx + maxW, lineY);
  ctx.stroke();

  // Nombre usuario
  const userName = truncate(opts.userName || "Usuario", 26);
  const nameSize = fitText(ctx, userName, maxW, 46, fonts.serif, "bold");
  ctx.font = `bold ${nameSize}px ${fonts.serif}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(userName, tx, lineY + 22 + nameSize * 0.85);

  // Grupo
  const groupY = lineY + 22 + nameSize + 28;
  const groupName = truncate(opts.groupName || "Grupo", 32);
  const groupLabel = kind === "welcome" ? `Ingreso a  ${groupName}` : `Salida de  ${groupName}`;
  const gSize = fitText(ctx, groupLabel, maxW, 26, fonts.body, "medium");
  ctx.font = `500 ${gSize}px ${fonts.body}`;
  ctx.fillStyle = T.accent;
  ctx.fillText(groupLabel, tx, groupY);

  // Píldoras info
  let pillX = tx;
  const pillY = groupY + 24;
  const pills = [];
  if (opts.memberCount != null && opts.memberCount !== "?") {
    pills.push(kind === "welcome" ? `Rango #${opts.memberCount}` : `${opts.memberCount} restantes`);
  }
  try {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    pills.push(`${hh}:${mm}`);
  } catch (_) {}

  for (const label of pills) {
    ctx.font = `600 17px ${fonts.body}`;
    const pw = ctx.measureText(label).width + 32;
    ctx.fillStyle = "rgba(159,232,255,0.12)";
    roundRect(ctx, pillX, pillY, pw, 36, 18);
    ctx.fill();
    ctx.strokeStyle = hexA(T.gold, 0.75);
    ctx.lineWidth = 1.5;
    roundRect(ctx, pillX, pillY, pw, 36, 18);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, pillX + 16, pillY + 24);
    pillX += pw + 12;
  }

  // Frase inferior
  ctx.font = `italic 300 17px ${fonts.body}`;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.textAlign = "right";
  ctx.fillText(T.phrase || "", w - 56, h - 48);

  // Marca inferior izquierda
  ctx.textAlign = "left";
  ctx.fillStyle = hexA(T.gold, 0.7);
  ctx.font = `500 14px ${fonts.body}`;
  ctx.fillText("Esdeath Bot", 48, h - 44);
}


// ─────────────────────────────────────────────────────────────
//  Cargador para Node
// ─────────────────────────────────────────────────────────────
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
  reg("Poppins-Bold.ttf", "EsdeathTitle");
  reg("Poppins-Medium.ttf", "EsdeathBody");
  reg("Poppins-Light.ttf", "EsdeathBody");
  reg("Lora-Variable.ttf", "EsdeathSerif");
  _fontsReady = true;
}

const fs = require("fs");
const AVATAR_DIR = path.join(
  path.isAbsolute(process.env.DATA_DIR || "") ? process.env.DATA_DIR : path.join(process.cwd(), process.env.DATA_DIR || "data"),
  "avatars"
);

function avatarCachePath(jid) {
  const num = String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
  return num ? path.join(AVATAR_DIR, `${num}.jpg`) : null;
}

function saveAvatar(jid, buf) {
  try {
    const p = avatarCachePath(jid);
    if (!p) return;
    fs.mkdirSync(AVATAR_DIR, { recursive: true });
    fs.writeFileSync(p, buf);
  } catch (_) {}
}

function readCachedAvatar(jid) {
  try {
    const p = avatarCachePath(jid);
    if (p && fs.existsSync(p)) return fs.readFileSync(p);
  } catch (_) {}
  return null;
}

async function downloadBuffer(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 200 ? buf : null;
  } catch (_) {
    return null;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Busca la foto REAL del usuario probando varias rutas:
 *  1) todos los JID candidatos (número real y @lid) en "image" y luego "preview"
 *  2) un reintento tras una pausa (a los recién llegados a veces aún no les carga)
 *  3) la copia guardada de una vez anterior (clave para la despedida: al salir
 *     del grupo WhatsApp suele negar la foto)
 * Devuelve un Buffer o null si de verdad no hay foto.
 */
async function resolveAvatarBuffer(sock, jids) {
  const candidates = [];
  const add = (j) => j && !candidates.includes(j) && candidates.push(j);
  for (const j of [].concat(jids || [])) {
    add(j);
    // si es @lid, intentar el número real; si es número, intentar su @lid
    try {
      const map = sock?.signalRepository?.lidMapping;
      if (String(j).endsWith("@lid") && map?.getPNForLID) add(await map.getPNForLID(j));
      if (String(j).endsWith("@s.whatsapp.net") && map?.getLIDForPN) add(await map.getLIDForPN(j));
    } catch (_) {}
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const jid of candidates) {
      for (const type of ["image", "preview"]) {
        try {
          const url = await sock.profilePictureUrl(jid, type);
          if (url) {
            const buf = await downloadBuffer(url);
            if (buf) {
              for (const c of candidates) saveAvatar(c, buf); // guardar para la despedida
              return buf;
            }
          }
        } catch (_) {}
      }
    }
    if (attempt === 0) await sleep(1200);
  }

  for (const jid of candidates) {
    const cached = readCachedAvatar(jid);
    if (cached) return cached;
  }
  return null;
}

const STILL_CANDIDATES = [
  "esdeath-pose.jpg",
  "esdeath-pose-2.jpg",
  "esdeath-from-video.jpg",
  "esdeath.jpg",
];

function listStillBackgrounds() {
  const dir = path.join(__dirname, "..", "assets", "bg");
  const out = [];
  for (const f of STILL_CANDIDATES) {
    const p = path.join(dir, f);
    try { if (fs.existsSync(p)) out.push(p); } catch (_) {}
  }
  return out;
}

const BG_PATH = (() => {
  const list = listStillBackgrounds();
  return list[0] || path.join(__dirname, "..", "assets", "bg", "esdeath.jpg");
})();

/** Cada llamada puede devolver un still distinto (aleatorio). */
async function loadDefaultBackground() {
  try {
    const { loadImage } = getNapi();
    const list = listStillBackgrounds();
    if (!list.length) return null;
    const pick = list[Math.floor(Math.random() * list.length)];
    return await loadImage(fs.readFileSync(pick));
  } catch (_) {
    return null;
  }
}

/** Fondo personalizado (ruta local, URL o Buffer) o el de Esdeath por defecto. */
async function loadBackground(custom) {
  const { loadImage } = getNapi();
  if (custom) {
    try {
      if (Buffer.isBuffer(custom)) {
        return await loadImage(custom);
      }
      if (typeof custom === "string") {
        if (/^https?:\/\//i.test(custom)) {
          const buf = await downloadBuffer(custom);
          if (buf) return await loadImage(buf);
        } else if (fs.existsSync(custom)) {
          return await loadImage(fs.readFileSync(custom));
        }
      }
    } catch (_) {
      // cae al default
    }
  }
  return loadDefaultBackground();
}

async function loadAvatar(bufferOrUrl) {
  if (!bufferOrUrl) return null;
  try {
    const { loadImage } = getNapi();
    const buf = Buffer.isBuffer(bufferOrUrl) ? bufferOrUrl : await downloadBuffer(bufferOrUrl);
    return buf ? await loadImage(buf) : null;
  } catch (_) {
    return null;
  }
}

/**
 * @param {{kind:"welcome"|"goodbye", userName:string, groupName:string,
 *          memberCount?:number|string, avatarUrl?:string, avatarBuffer?:Buffer,
 *          backgroundPath?:string, backgroundBuffer?:Buffer}} opts
 * @returns {Promise<Buffer>} PNG
 */
async function buildCard(opts) {
  const { createCanvas } = getNapi();
  ensureFonts();
  const customBg = opts.backgroundBuffer || opts.backgroundPath || null;
  const [avatar, background] = await Promise.all([
    loadAvatar(opts.avatarBuffer || opts.avatarUrl),
    loadBackground(customBg),
  ]);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  drawCard(ctx, W, H, {
    ...opts,
    avatar,
    background,
    fonts: {
      title: "EsdeathTitle",
      body: "EsdeathBody",
      serif: "EsdeathSerif",
    },
  });
  return require("./cpuInfo").encodeCanvas(canvas, "png");
}

module.exports = { buildCard, drawCard, resolveAvatarBuffer, ensureFonts, getNapi, THEMES, W, H, buildWelcomeVideoCard, listWelcomeVideos, pickWelcomeVideo };

// ─────────────────────────────────────────────────────────────
//  Vídeo-tarjeta: el loop de Esdeath como FONDO de la card
// ─────────────────────────────────────────────────────────────
const { execFile } = require("child_process");
const os = require("os");

const BG_DIR = path.join(__dirname, "..", "assets", "bg");
const VIDEO_CANDIDATES = [
  path.join(BG_DIR, "esdeath-welcome.mp4"),
  path.join(BG_DIR, "esdeath-welcome-2.mp4"),
  path.join(BG_DIR, "esdeath-welcome-loop.mp4"),
];
const VIDEO_SRC = VIDEO_CANDIDATES[0];
const VIDEO_LOOP = path.join(BG_DIR, "esdeath-welcome-loop.mp4");

// ── Cámara lenta cinematográfica ──
// SLOW_FACTOR 1.75 → el vídeo se reproduce a ~0.57x de la velocidad real
// (efecto slow-motion suave). MAX_SECONDS corta el clip para que la card
// no pese demasiado; WhatsApp la repite en bucle (gifPlayback).
const SLOW_FACTOR = 1.75;
const OUT_FPS = 24;
const MAX_SECONDS = 8;

/** Lista de vídeos de fondo disponibles (existen en disco). */
function listWelcomeVideos() {
  const out = [];
  const seen = new Set();
  for (const p of VIDEO_CANDIDATES) {
    try {
      if (fs.existsSync(p)) {
        const key = path.basename(p);
        // no duplicar el loop si ya hay el original
        if (key === "esdeath-welcome-loop.mp4" && out.some((x) => path.basename(x) === "esdeath-welcome.mp4")) {
          continue;
        }
        if (!seen.has(key)) {
          seen.add(key);
          out.push(p);
        }
      }
    } catch (_) {}
  }
  return out;
}

/** Elige un vídeo al azar (o el forzado por opts.videoPath / opts.videoIndex). */
function pickWelcomeVideo(opts = {}) {
  const list = listWelcomeVideos();
  if (!list.length) return null;
  if (opts.videoPath && fs.existsSync(opts.videoPath)) return opts.videoPath;
  if (typeof opts.videoIndex === "number" && list[opts.videoIndex]) {
    return list[opts.videoIndex];
  }
  return list[Math.floor(Math.random() * list.length)];
}

function runFfmpeg(args, timeoutMs = 45000) {
  // Se adapta a los CPU: como mucho N ffmpeg a la vez y cada uno con los
  // hilos que tocan, para no ahogar el núcleo que atiende WhatsApp.
  const { withHeavySlot, getCpuInfo } = require("./cpuInfo");
  const t = String(getCpuInfo().ffmpegThreads);
  const outIdx = args.length - 1; // la salida va al final
  const finalArgs = args.includes("-threads") ? args : [...args.slice(0, outIdx), "-threads", t, args[outIdx]];
  return withHeavySlot(() => runFfmpegNow(finalArgs, timeoutMs));
}

function runFfmpegNow(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = execFile("ffmpeg", args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error(err.message || "ffmpeg failed");
        e.stderr = stderr;
        reject(e);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

/** Lee width/height del vídeo fuente con ffprobe. */
function runFfprobeVideoSize(file) {
  return new Promise((resolve, reject) => {
    execFile(
      "ffprobe",
      [
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height",
        "-of", "csv=p=0",
        file,
      ],
      { timeout: 15000, maxBuffer: 1 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        const m = String(stdout || "").trim().match(/(\d+)\s*,\s*(\d+)/);
        if (!m) return reject(new Error("No se pudieron leer las dimensiones del vídeo"));
        resolve({ width: parseInt(m[1], 10), height: parseInt(m[2], 10) });
      }
    );
  });
}

/**
 * Genera un MP4 "tarjeta viva" pro: el vídeo de Esdeath de fondo en
 * CÁMARA LENTA (suave, 24 fps) y la UI de la card (velo, marco, avatar,
 * textos, nevada) compuesta encima en una sola pasada de ffmpeg.
 *
 * Antes: 12 fotogramas sueltos a 8 fps (1.5 s) — rápido y entrecortado.
 * Ahora: slow-motion real (≈0.57x), fluido, hasta 8 s por bucle.
 *
 * Cómo: drawCard() pinta una sola vez el overlay PNG transparente
 * (transparentBase: sin degradado de fondo; el velo izquierdo lo tapa),
 * y ffmpeg pone el vídeo ralentizado debajo en la misma posición que
 * usaba el fotograma estático (face 0.5/0.35).
 * @returns {Promise<Buffer>}
 */
async function buildWelcomeVideoCard(opts) {
  const { createCanvas } = getNapi();
  ensureFonts();

  const srcVideo = pickWelcomeVideo(opts);
  if (!srcVideo) {
    throw new Error("No hay vídeo de fondo en assets/bg/");
  }
  try { console.log("[welcomeCard] vídeo fondo:", path.basename(srcVideo)); } catch (_) {}

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "esdeath-wcard-"));
  const overlayPng = path.join(tmpDir, "overlay.png");
  const outMp4 = path.join(tmpDir, "welcome-card.mp4");

  try {
    // 1) Overlay PNG: todo el diseño de la card MENOS el fondo (vídeo).
    const avatar = await loadAvatar(opts.avatarBuffer || opts.avatarUrl);
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    drawCard(ctx, W, H, {
      ...opts,
      avatar,
      background: null,
      transparentBase: true,
      fonts: {
        title: "EsdeathTitle",
        body: "EsdeathBody",
        serif: "EsdeathSerif",
      },
    });
    fs.writeFileSync(overlayPng, await require("./cpuInfo").encodeCanvas(canvas, "png"));

    // 2) Geometría del vídeo: idéntica a la del fotograma estático
    //    (face 0.5/0.35 → el personaje queda a la derecha, bajo el velo),
    //    pero recortando antes el 20% inferior de la fuente (banda de
    //    subtítulos/watermark de los clips AMV).
    const { width: vw, height: vh } = await runFfprobeVideoSize(srcVideo);
    const CROP_KEEP = 0.8;
    const vhEff = Math.max(2, Math.round(vh * CROP_KEEP));
    const fx = 0.5;
    const fy = 0.35;
    const sc = (H * 1.38) / vhEff;
    const even = (n) => Math.max(2, Math.round(n) & ~1); // par, para yuv420p
    // El pad SIEMPRE hacia arriba: si queda corto, el offset x del vídeo
    // se vuelve inválido y ffmpeg lo centra en vez de respetarlo.
    const evenUp = (n) => Math.max(2, Math.ceil(n / 2) * 2);
    const dw = even(vw * sc);
    const dh = even(vhEff * sc);
    const dx = Math.round(W * 0.82 - fx * vw * sc);
    const dy = Math.round(H * 0.34 - fy * vhEff * sc);

    // 3) Filtro: ralentizar + escalar + colocar + componer la card encima.
    //    El vídeo se padea en un lienzo mayor y se recorta la vista EXACTA
    //    de la card (cropX/cropY): así el vídeo sangra por arriba/abajo
    //    igual que en la versión estática, sin bordes duros visibles.
    //    Si la geometría no encaja (vídeo muy ancho), el vídeo cubre todo el
    //    lienzo (modo cover) y el velo lo integra igualmente al diseño.
    let filter;
    if (dx + dw >= W * 0.5) {
      const px = Math.max(0, dx);        // posición del vídeo en el pad
      const py = Math.max(0, dy);
      const cropX = px - dx;             // origen del recorte = vista de la card
      const cropY = py - dy;
      const padW = evenUp(Math.max(px + dw, cropX + W));
      const padH = evenUp(Math.max(py + dh, cropY + H));
      filter =
        `[0:v]setpts=${SLOW_FACTOR}*PTS,fps=${OUT_FPS},crop=iw:${vhEff}:0:0,` +
        `scale=${dw}:${dh},eq=contrast=1.06:saturation=1.08,` +
        `pad=${padW}:${padH}:${px}:${py}:color=0x0a1f3d,crop=${W}:${H}:${cropX}:${cropY}[bg];` +
        `[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]`;
    } else {
      filter =
        `[0:v]setpts=${SLOW_FACTOR}*PTS,fps=${OUT_FPS},crop=iw:${vhEff}:0:0,` +
        `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},` +
        `eq=contrast=1.06:saturation=1.08[bg];` +
        `[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]`;
    }

    await runFfmpeg(
      [
        "-y",
        "-i", srcVideo,
        "-i", overlayPng,
        "-filter_complex", filter,
        "-map", "[v]",
        "-t", String(MAX_SECONDS),
        "-an",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "25",
        "-movflags", "+faststart",
        outMp4,
      ],
      120000
    );

    const out = fs.readFileSync(outMp4);
    if (!out || out.length < 5000) throw new Error("El mp4 de la card quedó vacío");
    return out;
  } finally {
    try {
      for (const f of fs.readdirSync(tmpDir)) {
        try { fs.unlinkSync(path.join(tmpDir, f)); } catch (_) {}
      }
      fs.rmdirSync(tmpDir);
    } catch (_) {}
  }
}

module.exports.buildWelcomeVideoCard = buildWelcomeVideoCard;
module.exports.VIDEO_SRC = VIDEO_SRC;
module.exports.VIDEO_LOOP = VIDEO_LOOP;
module.exports.listWelcomeVideos = listWelcomeVideos;
module.exports.pickWelcomeVideo = pickWelcomeVideo;
module.exports.SLOW_FACTOR = SLOW_FACTOR;
