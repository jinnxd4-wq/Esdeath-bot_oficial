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

const W = 1024;
const H = 500;

const THEMES = {
  welcome: {
    title: "BIENVENIDO/A",
    accent: "#9fe8ff",      // hielo brillante
    accent2: "#4aa8ff",
    gold: "#e8c872",
    bgA: "#050d1f",
    bgB: "#0b2547",
    bgC: "#1b4f86",
  },
  goodbye: {
    title: "HASTA PRONTO",
    accent: "#c9d8ff",
    accent2: "#7a8dff",
    gold: "#d9b4b4",
    bgA: "#0a0716",
    bgB: "#1a1436",
    bgC: "#30306b",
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

  // ── Fondo: degradado glacial (base y respaldo si no hay imagen) ──
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, T.bgA);
  bg.addColorStop(0.55, T.bgB);
  bg.addColorStop(1, T.bgC);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // ── Imagen de fondo: el personaje va a la derecha con el rostro a la vista;
  //    a la izquierda se funde con el degradado para que el texto se lea ──
  const hasBg = Boolean(opts.background);
  if (hasBg) {
    const iw = opts.background.width;
    const ih = opts.background.height;
    const fx = opts.backgroundFace?.x ?? 0.55; // centro del rostro dentro de la imagen (0..1)
    const fy = opts.backgroundFace?.y ?? 0.30;
    const sc = (h * 1.35) / ih;                // un poco más alta que la tarjeta
    const dx = w * 0.80 - fx * iw * sc;        // rostro hacia x ≈ 80% del ancho
    const dy = h * 0.36 - fy * ih * sc;        // y ≈ 36% del alto
    ctx.drawImage(opts.background, dx, dy, iw * sc, ih * sc);

    // fundido: opaco a la izquierda (zona de texto) y casi transparente sobre el rostro
    const veil = ctx.createLinearGradient(0, 0, w, 0);
    // opaco hasta cubrir el borde izquierdo de la imagen (sin costura) y luego se aclara
    const edge = Math.max(0, Math.min(0.9, (dx + 40) / w));
    veil.addColorStop(0, hexA(T.bgA, 1));
    veil.addColorStop(edge, hexA(T.bgA, 1));
    veil.addColorStop(Math.min(0.95, edge + 0.08), hexA(T.bgA, 0.9));
    veil.addColorStop(Math.min(0.97, edge + 0.20), hexA(T.bgB, 0.55));
    veil.addColorStop(Math.min(0.99, edge + 0.38), hexA(T.bgB, 0.12));
    veil.addColorStop(1, hexA(T.bgB, 0.18));
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, w, h);

    // tinte glacial suave sobre la parte visible de la imagen
    ctx.fillStyle = hexA(T.bgC, 0.16);
    ctx.fillRect(w * 0.5, 0, w * 0.5, h);

    // viñeta en los bordes
    const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.40)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // Aurora / niebla helada
  const fog = ctx.createRadialGradient(w * 0.28, h * 0.5, 10, w * 0.28, h * 0.5, w * 0.6);
  fog.addColorStop(0, opts.background ? "rgba(159,232,255,0.16)" : "rgba(159,232,255,0.30)");
  fog.addColorStop(1, "rgba(159,232,255,0)");
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, w, h);

  const fog2 = ctx.createRadialGradient(w * 0.95, h * 0.05, 10, w * 0.95, h * 0.05, w * 0.45);
  fog2.addColorStop(0, "rgba(120,160,255,0.25)");
  fog2.addColorStop(1, "rgba(120,160,255,0)");
  ctx.fillStyle = fog2;
  ctx.fillRect(0, 0, w, h);

  // ── Ventisca: partículas y copos ───────────────────────────
  for (let i = 0; i < 90; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.8 + rand() * 2.2;
    ctx.globalAlpha = 0.25 + rand() * 0.55;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 9; i++) {
    snowflake(ctx, rand() * w, rand() * h, 8 + rand() * 20, rand() * Math.PI, 0.18 + rand() * 0.3, T.accent);
  }
  ctx.globalAlpha = 1;

  // ── Cristales de hielo en los bordes ───────────────────────
  for (let x = -20, i = 0; x < w + 20; x += 34, i++) {
    const hh = 22 + ((i * 37) % 46) + rand() * 14;
    crystal(ctx, x, 0, 34, hh, T.accent2, 0.35);
    // espejo abajo
    ctx.save();
    ctx.translate(0, h);
    ctx.scale(1, -1);
    crystal(ctx, x + 17, 0, 34, 18 + ((i * 53) % 40) + rand() * 12, T.accent2, 0.3);
    ctx.restore();
  }

  // ── Marco imperial dorado ──────────────────────────────────
  ctx.strokeStyle = T.gold;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 3;
  roundRect(ctx, 16, 16, w - 32, h - 32, 18);
  ctx.stroke();
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1;
  roundRect(ctx, 26, 26, w - 52, h - 52, 12);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // ── Avatar con anillo de escarcha ──────────────────────────
  const cx = hasBg ? 168 : 230;
  const cy = h / 2;
  const R = hasBg ? 100 : 122;

  // halo
  const halo = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 1.9);
  halo.addColorStop(0, "rgba(159,232,255,0.55)");
  halo.addColorStop(1, "rgba(159,232,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // aro de copos alrededor
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    snowflake(ctx, cx + Math.cos(a) * (R + 26), cy + Math.sin(a) * (R + 26), 7, a, 0.85, "#ffffff");
  }

  // anillo doble
  ctx.lineWidth = 6;
  const ring = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  ring.addColorStop(0, "#ffffff");
  ring.addColorStop(0.5, T.accent);
  ring.addColorStop(1, T.accent2);
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = T.gold;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 14, 0, Math.PI * 2);
  ctx.stroke();

  // foto
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (opts.avatar) {
    const iw = opts.avatar.width;
    const ih = opts.avatar.height;
    const s = Math.max((R * 2) / iw, (R * 2) / ih);
    ctx.drawImage(opts.avatar, cx - (iw * s) / 2, cy - (ih * s) / 2, iw * s, ih * s);
  } else {
    // avatar por defecto: silueta helada
    const g = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
    g.addColorStop(0, "#2a4f86");
    g.addColorStop(1, "#0d2140");
    ctx.fillStyle = g;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.fillStyle = "rgba(200,230,255,0.75)";
    ctx.beginPath();
    ctx.arc(cx, cy - 30, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + 118, 84, 70, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // velo de escarcha sobre la foto
  const frost = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
  frost.addColorStop(0, "rgba(255,255,255,0.10)");
  frost.addColorStop(1, "rgba(120,190,255,0.22)");
  ctx.fillStyle = frost;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.restore();

  // ── Textos ─────────────────────────────────────────────────
  const tx = hasBg ? 318 : 430;
  const maxW = hasBg ? 400 : w - tx - 60;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // sello superior
  ctx.fillStyle = T.gold;
  ctx.font = `500 17px ${fonts.body}`;
  ctx.globalAlpha = 0.95;
  ctx.fillText("✦  IMPERIO DE HIELO  ✦", tx, 132);
  ctx.globalAlpha = 1;

  // título
  const titleSize = fitText(ctx, T.title, maxW, 62, fonts.title, "bold");
  ctx.font = `bold ${titleSize}px ${fonts.title}`;
  ctx.shadowColor = T.accent;
  ctx.shadowBlur = 24;
  const tg = ctx.createLinearGradient(tx, 150, tx, 150 + titleSize);
  tg.addColorStop(0, "#ffffff");
  tg.addColorStop(1, T.accent);
  ctx.fillStyle = tg;
  ctx.fillText(T.title, tx, 150 + titleSize * 0.85);
  ctx.shadowBlur = 0;

  // línea decorativa
  const lineY = 150 + titleSize + 14;
  const lg = ctx.createLinearGradient(tx, 0, tx + maxW, 0);
  lg.addColorStop(0, T.gold);
  lg.addColorStop(1, "rgba(232,200,114,0)");
  ctx.strokeStyle = lg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, lineY);
  ctx.lineTo(tx + maxW, lineY);
  ctx.stroke();

  // nombre de usuario
  const userName = truncate(opts.userName || "Usuario", 28);
  const nameSize = fitText(ctx, userName, maxW, 44, fonts.serif, "bold");
  ctx.font = `bold ${nameSize}px ${fonts.serif}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(userName, tx, lineY + 24 + nameSize * 0.8);

  // grupo
  const groupY = lineY + 24 + nameSize + 30;
  const groupName = truncate(opts.groupName || "Grupo", 34);
  const groupLabel = kind === "welcome" ? `Ahora eres parte de  ${groupName}` : `Abandonó  ${groupName}`;
  const gSize = fitText(ctx, groupLabel, maxW, 24, fonts.body, "medium");
  ctx.font = `500 ${gSize}px ${fonts.body}`;
  ctx.fillStyle = T.accent;
  ctx.fillText(groupLabel, tx, groupY);

  // píldora con contador de miembros
  if (opts.memberCount != null && opts.memberCount !== "?") {
    const label = kind === "welcome" ? `Miembro #${opts.memberCount}` : `Quedamos ${opts.memberCount}`;
    ctx.font = `500 18px ${fonts.body}`;
    const pw = ctx.measureText(label).width + 36;
    const py = groupY + 22;
    ctx.fillStyle = "rgba(159,232,255,0.14)";
    roundRect(ctx, tx, py, pw, 38, 19);
    ctx.fill();
    ctx.strokeStyle = T.gold;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.5;
    roundRect(ctx, tx, py, pw, 38, 19);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, tx + 18, py + 26);
  }

  // frase inferior (original, de estilo)
  ctx.font = `italic 300 16px ${fonts.body}`;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.textAlign = "right";
  ctx.fillText(
    kind === "welcome" ? "Que el frío no apague tu ánimo." : "Que el invierno te sea leve.",
    w - 56,
    h - 44
  );
  ctx.textAlign = "left";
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

const BG_PATH = path.join(__dirname, "..", "assets", "bg", "esdeath.jpg");
let _defaultBgPromise = null;

function loadDefaultBackground() {
  if (!_defaultBgPromise) {
    _defaultBgPromise = (async () => {
      try {
        const { loadImage } = getNapi();
        return await loadImage(fs.readFileSync(BG_PATH));
      } catch (_) {
        return null; // sin imagen → queda el degradado glacial
      }
    })();
  }
  return _defaultBgPromise;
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
  return canvas.toBuffer("image/png");
}

module.exports = { buildCard, drawCard, resolveAvatarBuffer, THEMES, W, H };
