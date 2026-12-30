// lib/waifuChannel.js
//
// Envío de imágenes NSFW al canal del bot:
// automático 1× día + comando manual !enviarwaifus.
//
// Nivel: NSFW alto (explicit / borderline) — contenido adulto.
//
// Fuentes (en orden de fallback):
//  1) nekosapi.com v4  (rating=explicit y borderline)
//  2) waifu.pics/nsfw  (waifu, neko, trap, blowjob, etc.)
//  3) waifu.im         (tags NSFW)
//  4) pic.re           (respaldo)

const axios = require("axios");
const cron = require("node-cron");
const fs = require("fs");
const path = require("path");

const DEFAULT_CHANNEL_ID = process.env.WAIFU_CHANNEL_ID || "0029VbELOpwCsU9Q9J898A0C@newsletter";
const CHANNEL_INVITE_CODE = "0029VbELOpwCsU9Q9J898A0C";
// Envíos AUTOMÁTICOS (cron) al canal: DESACTIVADOS por defecto. Solo se activan si
// pones WAIFU_ALLOW_NSFW_SCHEDULE=true. Los comandos manuales (!enviarwaifus,
// !enviarvideos) y el canal propio de cada sub-bot (!setchannel) siguen activos.
const ALLOW_NSFW_SCHEDULE = process.env.WAIFU_ALLOW_NSFW_SCHEDULE === "true";
const MAX_PER_BATCH = 50;
const SEND_DELAY_MIN_MS = 3000;
const SEND_DELAY_MAX_MS = 6000;

// ── Historial de vídeos ya enviados al canal (no repetir) ───────────────────
const SENT_VIDEOS_PATH = path.join(
  process.env.DATA_DIR || path.join(process.cwd(), "data"),
  "channel_sent_videos.json"
);
const MAX_SENT_HISTORY = 2000;

function loadSentVideos() {
  try {
    if (!fs.existsSync(SENT_VIDEOS_PATH)) return { urls: [], ids: [] };
    const raw = JSON.parse(fs.readFileSync(SENT_VIDEOS_PATH, "utf8"));
    return {
      urls: Array.isArray(raw.urls) ? raw.urls : [],
      ids: Array.isArray(raw.ids) ? raw.ids : [],
    };
  } catch {
    return { urls: [], ids: [] };
  }
}

function saveSentVideos(data) {
  try {
    const dir = path.dirname(SENT_VIDEOS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    // Limitar tamaño del historial
    if (data.urls.length > MAX_SENT_HISTORY) {
      data.urls = data.urls.slice(-MAX_SENT_HISTORY);
    }
    if (data.ids.length > MAX_SENT_HISTORY) {
      data.ids = data.ids.slice(-MAX_SENT_HISTORY);
    }
    fs.writeFileSync(SENT_VIDEOS_PATH, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("[channel-video] no se pudo guardar historial:", e?.message || e);
  }
}

/** Normaliza URL/id de YT o TikTok para detectar duplicados. */
function videoIdentity(url) {
  if (!url) return { key: "", id: null };
  const s = String(url).trim();
  let id = null;
  const yt =
    s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/i) ||
    s.match(/^[A-Za-z0-9_-]{11}$/);
  if (yt) id = yt[1] || yt[0];
  const tt = s.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/i) || s.match(/tiktok\.com\/video\/(\d+)/i);
  if (tt) id = `tt:${tt[1]}`;
  const key = id || s.split("?")[0].replace(/\/$/, "").toLowerCase();
  return { key, id };
}

function wasVideoSent(url, sent) {
  const { key, id } = videoIdentity(url);
  if (id && sent.ids.includes(id)) return true;
  if (key && sent.urls.includes(key)) return true;
  return false;
}

function markVideoSent(url, sent) {
  const { key, id } = videoIdentity(url);
  if (id && !sent.ids.includes(id)) sent.ids.push(id);
  if (key && !sent.urls.includes(key)) sent.urls.push(key);
  saveSentVideos(sent);
}



const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// NSFW alto: explicit prioritario + borderline.
const SEXY_RATINGS = [
  "explicit",
  "explicit",
  "explicit",
  "borderline",
  "borderline",
];

// Tags NSFW en waifu.im
const SEXY_WAIFU_IM_TAGS = [
  "waifu",
  "neko",
  "maid",
  "oppai",
  "ass",
  "hentai",
  "oral",
  "paizuri",
  "ecchi",
  "milf",
  "uniform",
  "thighs",
];

// Categorías waifu.pics NSFW
const WAIFU_PICS_NSFW = [
  "waifu",
  "neko",
  "trap",
  "blowjob",
  "nudes",
];

let resolvedChannelId = process.env.WAIFU_CHANNEL_ID || null;

async function resolveChannelId(sock) {
  if (resolvedChannelId) return resolvedChannelId;
  try {
    const info = await sock.newsletterMetadata("invite", CHANNEL_INVITE_CODE);
    if (info?.id) {
      resolvedChannelId = info.id;
      return resolvedChannelId;
    }
  } catch (error) {
    console.warn(`⚠️ No se pudo resolver el JID del canal: ${error.message}`);
  }
  resolvedChannelId = DEFAULT_CHANNEL_ID;
  return resolvedChannelId;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Intento 1: nekosapi.com — explicit / borderline
 */
async function getFromNekosApi() {
  const rating = SEXY_RATINGS[Math.floor(Math.random() * SEXY_RATINGS.length)];
  const response = await axios.get("https://api.nekosapi.com/v4/images/random", {
    params: { rating, limit: 1 },
    timeout: 12000,
    headers: { Accept: "application/json", "User-Agent": BROWSER_UA },
  });
  const data = response.data;
  const item = Array.isArray(data) ? data[0] : data;
  const url = item?.url || item?.image_url || item?.file;
  if (!url) throw new Error("nekosapi sin url");
  return url;
}

/**
 * Intento extra: waifu.pics NSFW
 */
async function getFromWaifuPicsNsfw() {
  const cat = WAIFU_PICS_NSFW[Math.floor(Math.random() * WAIFU_PICS_NSFW.length)];
  const response = await axios.get(`https://api.waifu.pics/nsfw/${cat}`, {
    timeout: 12000,
    headers: { Accept: "application/json", "User-Agent": BROWSER_UA },
  });
  const url = response.data?.url;
  if (!url) throw new Error(`waifu.pics/nsfw/${cat} sin url`);
  return url;
}

/**
 * Intento 2: pic.re — imagen aleatoria directa (puede variar de nivel)
 */
async function getFromPicRe() {
  const response = await axios.get("https://pic.re/image", {
    responseType: "arraybuffer",
    timeout: 15000,
    maxRedirects: 5,
    headers: { "User-Agent": BROWSER_UA },
    validateStatus: (s) => s >= 200 && s < 400,
  });
  if (!response.data || response.data.byteLength < 1000) {
    throw new Error("pic.re respuesta vacía");
  }
  return { __buffer: Buffer.from(response.data), __source: "pic.re" };
}

/**
 * Intento 3: waifu.im con tags suaves (is_nsfw true pero categorías no hardcore)
 */
async function getFromWaifuIm() {
  const tag = SEXY_WAIFU_IM_TAGS[Math.floor(Math.random() * SEXY_WAIFU_IM_TAGS.length)];
  const response = await axios.get("https://api.waifu.im/search", {
    params: { included_tags: tag, is_nsfw: true },
    timeout: 12000,
    headers: {
      Accept: "application/json",
      "User-Agent": BROWSER_UA,
    },
  });
  const images = response.data?.images;
  if (!images?.length) throw new Error("waifu.im sin imágenes");
  return images[0].url;
}

/**
 * Obtiene UNA imagen NSFW (explicit prioritario) con fallbacks.
 */
async function getSexyImage() {
  const errors = [];

  try {
    const url = await getFromNekosApi();
    console.log(`🔥 nekosapi (nsfw) → ${String(url).slice(0, 80)}...`);
    return url;
  } catch (e) {
    errors.push(`nekosapi: ${e.message}`);
  }

  try {
    const url = await getFromWaifuPicsNsfw();
    console.log(`🔥 waifu.pics nsfw → ${String(url).slice(0, 80)}...`);
    return url;
  } catch (e) {
    errors.push(`waifu.pics: ${e.message}`);
  }

  try {
    const url = await getFromWaifuIm();
    console.log(`🔥 waifu.im (nsfw) → ${String(url).slice(0, 80)}...`);
    return url;
  } catch (e) {
    errors.push(`waifu.im: ${e.message}`);
  }

  try {
    const response = await axios.get("https://nekos.life/api/v2/img/nsfw_neko", { timeout: 10000 });
    const url = response.data?.url;
    if (url) {
      console.log(`🔥 nekos.life (nsfw) → ${String(url).slice(0, 80)}...`);
      return url;
    }
  } catch (e) {
    errors.push(`nekos.life: ${e.message}`);
  }

  try {
    const result = await getFromPicRe();
    console.log(`🔥 pic.re → buffer ${(result.__buffer.length / 1024).toFixed(0)} KB`);
    return result;
  } catch (e) {
    errors.push(`pic.re: ${e.message}`);
  }

  throw new Error(`Todas las APIs NSFW fallaron → ${errors.join(" | ")}`);
}

async function collectSexyImages(needed) {
  const images = [];
  let attempts = 0;
  const maxAttempts = needed * 4;

  while (images.length < needed && attempts < maxAttempts) {
    attempts++;
    try {
      const item = await getSexyImage();
      if (typeof item === "string") {
        if (!images.includes(item)) {
          images.push(item);
          console.log(`Imagen ${images.length}/${needed} obtenida`);
        }
      } else if (item && item.__buffer) {
        images.push(item);
        console.log(`Imagen ${images.length}/${needed} obtenida (buffer)`);
      }
    } catch (error) {
      console.error(`Error obteniendo imagen: ${error.message}`);
    }
    if (images.length < needed) await sleep(350);
  }

  return images;
}

async function enviarMultiplesWaifus(sock, cantidad = 10, esNSFW = true, channelId = null) {
  if (!sock) {
    throw new Error("No hay socket de WhatsApp disponible");
  }
  if (!sock.user?.id) {
    throw new Error("El bot no está conectado (sin sesión activa)");
  }

  const total = Math.max(1, Math.min(MAX_PER_BATCH, Number(cantidad) || 10));
  // Forzar re-resolución si no hay channelId explícito y el cache podría estar mal
  if (!channelId) resolvedChannelId = process.env.WAIFU_CHANNEL_ID || resolvedChannelId;
  const targetChannelId = channelId || (await resolveChannelId(sock));

  // esNSFW se mantiene por compatibilidad con main.js / schedule;
  // el contenido real es "sexy" (suggestive/borderline), no hardcore.
  console.log(`📸 Enviando ${total} waifu(s) 🔥 sexy al canal ${targetChannelId}...`);

  const images = await collectSexyImages(total);

  if (!images.length) {
    throw new Error("No se pudieron obtener imágenes sexy de las APIs (nekosapi / pic.re / waifu.im)");
  }

  let enviadas = 0;
  let lastError = null;

  for (let i = 0; i < images.length; i++) {
    try {
      let buffer;
      if (typeof images[i] === "string") {
        const imageRes = await axios.get(images[i], {
          responseType: "arraybuffer",
          timeout: 25000,
          headers: { "User-Agent": BROWSER_UA },
        });
        buffer = Buffer.from(imageRes.data);
      } else {
        buffer = images[i].__buffer;
      }

      if (!buffer || buffer.length < 500) {
        throw new Error("buffer de imagen vacío o demasiado pequeño");
      }

      await sock.sendMessage(targetChannelId, {
        image: buffer,
        caption: `🔥 NSFW ${i + 1}/${images.length} · Esdeath`,
      });

      enviadas++;
      console.log(`✅ Waifu ${i + 1}/${images.length} enviada.`);
    } catch (error) {
      lastError = error;
      const detail = error?.output?.statusCode || error?.message || String(error);
      console.error(`❌ Error en waifu ${i + 1}: ${detail}`);
    }

    if (i < images.length - 1) {
      const delay =
        Math.floor(Math.random() * (SEND_DELAY_MAX_MS - SEND_DELAY_MIN_MS)) + SEND_DELAY_MIN_MS;
      await sleep(delay);
    }
  }

  console.log(`✅ Envío completado: ${enviadas}/${images.length} waifus.`);

  if (enviadas === 0) {
    const hint =
      "Comprueba que el bot principal sea admin del canal y que WAIFU_CHANNEL_ID sea correcto.";
    throw new Error(
      (lastError?.message || "No se pudo enviar ninguna imagen") + ` — ${hint}`
    );
  }

  return enviadas;
}

// Referencia mutable al socket principal. Se actualiza en cada conexión
// (startWaifuSchedule). El cron NUNCA debe capturar el sock de la primera
// apertura: tras un reconnect de Baileys ese objeto queda muerto y el
// envío programado falla en silencio.
let _mainSock = null;
let scheduled = false;
let _cronWaifus = null;
let _cronVideos = null;

function setMainSock(sock) {
  if (sock) _mainSock = sock;
}

function isSockAlive(sock) {
  if (!sock) return false;
  if (!sock.user?.id) return false;
  try {
    if (sock.ws?.readyState != null && sock.ws.readyState !== 1) return false;
  } catch {
    /* ignore */
  }
  return true;
}

// Horarios diarios (TZ America/Mexico_City), configurables por env:
//   WAIFU_CRON   default "0 12 * * *"  → 12:00  (waifus / imágenes)
//   VIDEO_CRON   default "0 21 * * *"  → 21:00  (vídeos / GIFs animados)
//   WAIFU_DAILY_COUNT  default 8
//   VIDEO_DAILY_COUNT  default 1
const WAIFU_CRON = process.env.WAIFU_CRON || "0 12 * * *";
const VIDEO_CRON = process.env.VIDEO_CRON || "0 21 * * *";
const WAIFU_DAILY_COUNT = Math.max(1, Math.min(20, Number(process.env.WAIFU_DAILY_COUNT) || 8));
const VIDEO_DAILY_COUNT = Math.max(1, Math.min(15, Number(process.env.VIDEO_DAILY_COUNT) || 1));

// Categorías de nekos.best / waifu.pics que suelen devolver GIF o clips cortos
const GIF_NEKOS_BEST = ["neko", "waifu", "husbando", "kitsune", "lurk", "stare", "think", "thumbsup", "wave"];
const GIF_WAIFU_PICS = ["dance", "wink", "wave", "smile", "pat", "hug", "kiss", "cry", "happy", "bully"];

// ── Temática: Dalomanga (YouTube, canal de memes) ───────────────────────────
const DALOMANGA_CHANNEL = process.env.DALOMANGA_CHANNEL || "dalomanga";
const VIDEO_QUERIES = [
  "dalomanga meme",
  "dalomanga memes",
  "dalomanga short",
  "dalomanga shorts",
  "dalomanga meme corto",
  "\"dalomanga\" meme",
  "dalomanga humor",
  "dalomanga viral",
  "dalomanga youtube",
  "dalomanga",
];

const TIKTOK_QUERIES = [
  "dalomanga",
  "dalomanga meme",
  "dalomanga memes",
];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Parsea duración tipo "0:45", "45", "1:02" a segundos. */
function parseDurationSeconds(raw) {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const s = String(raw).trim();
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(":").map((x) => Number(x));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

/** True si parece Short (≤ 90s) o desconocido (lo aceptamos). */
function isShortEnough(durationRaw) {
  const sec = parseDurationSeconds(durationRaw);
  if (sec == null) return true;
  return sec > 0 && sec <= 90;
}

/**
 * Busca un vídeo/Short de YouTube del canal Dalomanga (memes).
 * Devuelve { url, title, source }.
 */
async function searchYoutubeShort() {
  const settings = require("../settings");
  const errors = [];

  /** Solo canal/autor Dalomanga real — NUNCA aceptar otros resultados. */
  const isDaloAuthor = (author) => {
    const a = String(author || "").toLowerCase().replace(/\s+/g, "");
    return (
      a.includes("dalomanga") ||
      a === "dalo manga" ||
      a.includes("@dalomanga")
    );
  };
  const isDaloTitle = (title) => {
    const t = String(title || "").toLowerCase();
    return t.includes("dalomanga") || (t.includes("dalo") && t.includes("manga"));
  };
  const isDaloVideo = (v) => isDaloAuthor(v.author) || isDaloTitle(v.title);

  const BROWSER_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

  async function searchVideos(query) {
    const out = [];
    const pushList = (list) => {
      for (const v of list || []) {
        const url =
          v.url ||
          v.link ||
          (v.videoId ? `https://youtu.be/${v.videoId}` : null) ||
          (v.id ? `https://youtu.be/${v.id}` : null);
        if (!url) continue;
        out.push({
          url,
          title: v.title || v.titulo || "",
          author: v.author?.name || v.author || v.autor || v.channel || "",
          videoId: v.videoId || v.id || null,
          duration: v.timestamp || v.duration || v.duracion || null,
        });
      }
    };

    try {
      // Cascada de las 2 keys de Alyacore
      const { json } = await require("./alyacoreDl").fetchAlyacoreDl("/search/yt", { query }, { timeoutMs: 15_000 });
      const list = json?.result || json?.data || json?.videos || (Array.isArray(json) ? json : []);
      pushList(Array.isArray(list) ? list : []);
      if (out.length) return out;
    } catch (e) {
      errors.push(`alyacore: ${e?.message || e}`);
    }

    for (const base of ["https://api.stellarwa.xyz", "https://api.evogb.org"]) {
      try {
        const key = settings.apis?.stellarwa || settings.apis?.evogb || "";
        const res = await fetch(
          `${base}/search/yt?query=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`,
          { headers: { Accept: "application/json", "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(15_000) }
        );
        const raw = await res.text();
        let json;
        try { json = JSON.parse(raw); } catch { throw new Error("no-JSON"); }
        const list = json?.result || json?.data || json?.videos || [];
        pushList(Array.isArray(list) ? list : []);
        if (out.length) return out;
      } catch (e) {
        errors.push(`${base}: ${e?.message || e}`);
      }
    }

    try {
      const yts = require("yt-search");
      const r = await yts(query);
      pushList(r?.videos || []);
      if (out.length) return out;
    } catch (e) {
      errors.push(`yt-search: ${e?.message || e}`);
    }

    return out;
  }

  // Queries que apuntan al canal; el filtro isDaloVideo es obligatorio después
  const queries = [
    "dalomanga",
    "@dalomanga",
    "dalomanga shorts",
    "dalomanga meme",
    "channel dalomanga",
  ];

  for (const query of queries) {
    try {
      const videos = await searchVideos(query);
      // SOLO vídeos con autor o título Dalomanga — sin fallback a “cualquier resultado”
      let pool = videos.filter(isDaloVideo);
      // Preferir autor del canal sobre solo título
      const byAuthor = pool.filter((v) => isDaloAuthor(v.author));
      if (byAuthor.length) pool = byAuthor;

      const shortPool = pool.filter((v) => isShortEnough(v.duration));
      if (shortPool.length) pool = shortPool;
      if (!pool.length) {
        console.warn(`[channel-video] query "${query}": ${videos.length} resultados, 0 Dalomanga`);
        continue;
      }

      const v = pool[Math.floor(Math.random() * Math.min(pool.length, 15))];
      console.log(`[channel-video] OK Dalomanga: "${v.title}" · ${v.author} · ${v.url}`);
      return {
        url: v.url,
        title: v.title || "Dalomanga",
        source: "YouTube · Dalomanga",
        query,
        videoId: v.videoId || null,
        author: v.author || null,
      };
    } catch (e) {
      errors.push(`${query}: ${e?.message || e}`);
    }
  }

  throw new Error(
    `Sin vídeos del canal Dalomanga (filtro estricto). ${errors.slice(0, 3).join(" | ") || ""}`
  );
}

/**
 * Busca un vídeo de TikTok (misma temática).
 */
async function searchTiktokVideo() {
  const esdeath = require("./esdeath");
  const query = pick(TIKTOK_QUERIES);
  const res = await esdeath.tiktokSearch(query);
  const items = res.items || res.results || res.videos || [];
  if (!Array.isArray(items) || !items.length) {
    throw new Error(`TikTok sin resultados para: ${query}`);
  }
  const shuffled = [...items].sort(() => Math.random() - 0.5);
  for (const it of shuffled.slice(0, 10)) {
    const id = it.id || it.video_id;
    const unique = it.author?.unique_id || it.unique_id || it.author?.id;
    const link =
      it.url ||
      it.link ||
      (id && unique ? `https://www.tiktok.com/@${unique}/video/${id}` : null) ||
      (id ? `https://www.tiktok.com/video/${id}` : null);
    if (!link) continue;
    const title = it.title || it.desc || it.description || `TikTok · ${query}`;
    const dur = it.duration || it.music_info?.duration;
    if (dur != null && !isShortEnough(dur) && Number(dur) > 90) continue;
    return { url: link, title: String(title).slice(0, 80), source: "TikTok", query };
  }
  throw new Error(`TikTok sin links usables (${query})`);
}

/**
 * Elige aleatoriamente TikTok o YouTube y obtiene un short de la temática.
 */
async function pickThemedShort() {
  // Solo YouTube · canal Dalomanga (sin TikTok ni vídeos genéricos).
  try {
    return await searchYoutubeShort();
  } catch (e) {
    console.warn(`[channel-video] youtube falló:`, e?.message || e);
    throw new Error(`Sin vídeo Dalomanga: ${e?.message || e}`);
  }
}

function pickDownloadUrl(data) {
  if (!data || typeof data !== "object") return null;
  return (
    data.url ||
    data.dl ||
    data.download_url ||
    data.download ||
    data.link ||
    data.video ||
    data.media ||
    data.result?.url ||
    data.result?.dl ||
    data.data?.url ||
    data.data?.dl ||
    null
  );
}

/**
 * Descarga YouTube vía Alyacore / Stellarwa / Evogb (respaldo si esdeath /api/youtube falla).
 */
async function downloadYoutubeViaFallbacks(videoUrl) {
  const settings = require("../settings");
  const { downloadAndNormalizeVideo } = require("./videoNormalize");
  const BROWSER_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
  const alyacoreKeys = require("./alyacoreDl").getAlyacoreKeys(); // las 2 keys
  const _alyaBase = require("./alyacoreDl").API_BASE;
  const endpoints = [
    `${_alyaBase}/dl/ytmp4v2`,
    `${_alyaBase}/dl/ytmp4v3`,
    `${_alyaBase}/dl/ytmp4`,
    `${_alyaBase}/dl/ytdlpmp4`,
  ];
  const errors = [];

  // Alyacore en paralelo: el primero que devuelva link válido gana
  try {
    const raced = await Promise.any(
      endpoints.map(async (endpoint) => {
        let lastErr;
        for (const alyacoreKey of alyacoreKeys) {
          try {
            const qs = new URLSearchParams({ url: videoUrl, apikey: alyacoreKey, key: alyacoreKey });
            const res = await axios.get(`${endpoint}?${qs}`, {
              timeout: 16000,
              headers: { Accept: "application/json", "User-Agent": BROWSER_UA },
              validateStatus: () => true,
            });
            const json = typeof res.data === "object" ? res.data : null;
            if (!json) throw new Error("no-JSON");
            if (json.status === false) throw new Error(json.message || "status false");
            const data = json.data || json.result || json;
            const dl = pickDownloadUrl(data);
            if (!dl) throw new Error("sin link");
            return { dl, data, endpoint };
          } catch (e) { lastErr = e; }
        }
        throw lastErr || new Error("sin link");
      })
    );
    const buffer = await downloadAndNormalizeVideo(raced.dl, null, { fast: true, quality: 480 });
    return {
      buffer,
      title: raced.data.title || null,
      source: `Alyacore (${raced.endpoint.split("/").pop()})`,
    };
  } catch (e) {
    const msg = e?.errors ? e.errors.map((x) => x.message).slice(0, 3).join(" | ") : e.message;
    errors.push(`Alyacore race: ${msg}`);
  }

  const stellarBases = [
    { base: "https://api.stellarwa.xyz", key: settings.apis?.stellarwa || "", name: "Stellarwa" },
    { base: "https://api.evogb.org", key: settings.apis?.evogb || "", name: "Evogb" },
  ];
  for (const { base, key, name } of stellarBases) {
    for (const path of ["/dl/ytmp4", "/dl/ytmp4v2", "/download/ytmp4"]) {
      try {
        const qs = new URLSearchParams({ url: videoUrl, key });
        const res = await axios.get(`${base}${path}?${qs}`, {
          timeout: 40000,
          headers: { Accept: "application/json", "User-Agent": BROWSER_UA },
          validateStatus: () => true,
        });
        const json = typeof res.data === "object" ? res.data : null;
        if (!json || json.status === false) continue;
        const data = json.data || json.result || json;
        const dl = pickDownloadUrl(data);
        if (!dl) continue;
        const buffer = await downloadAndNormalizeVideo(dl, null, { fast: true, quality: 480 });
        return { buffer, title: data.title || null, source: `${name}` };
      } catch (e) {
        errors.push(`${name}${path}: ${e.message}`);
      }
    }
  }

  throw new Error(`YT fallbacks: ${errors.slice(0, 4).join(" | ")}`);
}

/**
 * Descarga el vídeo (buffer) listo para WhatsApp.
 * TikTok → esdeath; YouTube → esdeath + Alyacore/Stellarwa/Evogb.
 */
async function downloadThemedVideo(meta) {
  const esdeath = require("./esdeath");
  const { downloadAndNormalizeVideo } = require("./videoNormalize");
  const { downloadYoutubeForWhatsApp } = require("./ytVideoDl");
  const errors = [];

  // ── TikTok ──
  if (meta.source === "TikTok" || /tiktok\.com/i.test(meta.url || "")) {
    try {
      // 1) Alyacore (principal) → 2) Esdeath API
      let res = null;
      let dl = null;
      try {
        const { fetchAlyacoreDl, pickDlUrl } = require("./alyacoreDl");
        const { data } = await fetchAlyacoreDl("/dl/tiktok", { url: meta.url }, { timeoutMs: 20_000 });
        dl = pickDlUrl(data);
        if (dl) res = { title: data?.title || null };
      } catch (_) {}
      if (!dl) {
        res = await esdeath.tiktokDownload(meta.url, "video");
        dl = pickDownloadUrl(res);
      }
      if (!dl) throw new Error("TikTok sin link de descarga");
      const buffer = await downloadAndNormalizeVideo(dl, "https://www.tiktok.com/", {
        fast: true,
        quality: 480,
      });
      return {
        buffer,
        title: res.title || meta.title,
        source: "TikTok",
        url: meta.url,
      };
    } catch (e) {
      errors.push(`tt-dl: ${String(e.message || e).slice(0, 120)}`);
    }
  }

  // ── YouTube: MISMA cascada que el comando !mp4 ──
  if (
    /YouTube/i.test(meta.source || "") ||
    /youtu(\.be|be\.com)/i.test(meta.url || "")
  ) {
    try {
      const fb = await downloadYoutubeForWhatsApp(meta.url, {
        fast: true,
        quality: 480,
      });
      // Conservar título/URL del short elegido (no mezclar con otro resultado)
      return {
        buffer: fb.buffer,
        title: meta.title || fb.title,
        source: fb.source || "YouTube",
        url: meta.url,
      };
    } catch (e) {
      errors.push(`yt-mp4-system: ${String(e.message || e).slice(0, 220)}`);
    }
  }

  throw new Error(errors.join(" | ") || "Sin método de descarga");
}

/**
 * Envía varios Shorts (TikTok / YouTube) al canal — Optimus / Transformers / factos.
 * NO son GIFs: vídeo real (sin gifPlayback).
 */
async function enviarMultiplesVideos(sock, cantidad = 1, channelId = null) {
  if (!sock) throw new Error("No hay socket de WhatsApp disponible");
  if (!sock.user?.id) throw new Error("El bot no está conectado (sin sesión activa)");

  const total = Math.max(1, Math.min(MAX_PER_BATCH, Number(cantidad) || 5));
  if (!channelId) resolvedChannelId = process.env.WAIFU_CHANNEL_ID || resolvedChannelId;
  const targetChannelId = channelId || (await resolveChannelId(sock));

  console.log(`🎬 Enviando ${total} vídeo(s) Dalomanga (memes) → ${targetChannelId}`);

  let enviadas = 0;
  let lastError = null;
  const sentHistory = loadSentVideos();
  const usedThisRun = new Set();

  for (let i = 0; i < total; i++) {
    try {
      let buffer = null;
      let title = null;
      let source = null;
      let meta = null;
      let lastDlErr = null;

      // Hasta 12 intentos evitando vídeos ya enviados (historial persistente)
      for (let attempt = 0; attempt < 12; attempt++) {
        let candidate = null;
        for (let s = 0; s < 5; s++) {
          try {
            candidate = await pickThemedShort();
            if (!candidate?.url) {
              candidate = null;
              continue;
            }
            if (usedThisRun.has(candidate.url) || wasVideoSent(candidate.url, sentHistory)) {
              candidate = null;
              continue;
            }
            break;
          } catch (e) {
            lastDlErr = e;
            candidate = null;
          }
        }
        if (!candidate) continue;
        usedThisRun.add(candidate.url);
        meta = candidate;
        console.log(`[channel-video] intento ${attempt + 1}: ${meta.source} | ${meta.title} | ${meta.url}`);
        try {
          const dl = await downloadThemedVideo(meta);
          if (dl.buffer && dl.buffer.length >= 5000) {
            buffer = dl.buffer;
            title = dl.title;
            source = dl.source;
            break;
          }
          lastDlErr = new Error("vídeo vacío o muy pequeño");
        } catch (e) {
          lastDlErr = e;
          console.warn(`[channel-video] descarga falló:`, e?.message || e);
        }
      }

      if (!buffer) {
        throw lastDlErr || new Error("No se pudo descargar ningún short");
      }
      if (!meta) throw new Error("No se encontró un short nuevo");

      const caption =
        `▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜\n` +
        `┊ ❄️ ⌈ *DALOMANGA · MEMES* ⌋ ⚔\n` +
        `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
        `┊ 📌 *${String(title || meta.title).slice(0, 60)}*\n` +
        `┊ 📡 ${source} Short\n` +
        `┊ 🔗 ${meta.url}\n` +
        `┊ ⚔️ *Esdeath*\n` +
        `▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟`;

      await sock.sendMessage(targetChannelId, {
        video: buffer,
        mimetype: "video/mp4",
        caption,
        // Sin gifPlayback: es vídeo real (Short), no GIF
      });

      markVideoSent(meta.url, sentHistory);
      enviadas++;
      console.log(`✅ Short ${enviadas}/${total} enviado (${source}) — guardado en historial`);
    } catch (error) {
      lastError = error;
      console.error(`❌ Error Short ${i + 1}:`, error?.message || error);
    }

    if (i < total - 1) {
      const delay =
        Math.floor(Math.random() * (SEND_DELAY_MAX_MS - SEND_DELAY_MIN_MS)) +
        SEND_DELAY_MIN_MS +
        2000;
      await sleep(delay);
    }
  }

  console.log(`✅ Shorts completados: ${enviadas}/${total}`);

  if (enviadas === 0) {
    throw new Error(
      (lastError?.message || "No se pudo enviar ningún short") +
        " — revisa Esdeath API / canal."
    );
  }
  return enviadas;
}

/**
 * Registra (una sola vez) los crons diarios:
 *  - Waifus (imágenes) 1 vez al día
 *  - Vídeos/GIFs      1 vez al día en otro horario
 * Seguro llamar en cada "connection === open" del bot principal.
 */
function startWaifuSchedule(sock) {
  setMainSock(sock);

  if (!ALLOW_NSFW_SCHEDULE) {
    if (!scheduled) {
      console.log("📅 Envíos automáticos al canal desactivados (activar con WAIFU_ALLOW_NSFW_SCHEDULE=true)");
    }
    scheduled = true;
    return;
  }

  if (scheduled) {
    console.log("📅 Schedule de canal: socket actualizado (crons ya activos)");
    return;
  }
  scheduled = true;

  const tz = "America/Mexico_City";

  // ── Waifus (imágenes) — 1 vez al día ──
  _cronWaifus = cron.schedule(
    WAIFU_CRON,
    async () => {
      const active = _mainSock;
      console.log("⏰ Envío programado DIARIO de waifus...");
      if (!isSockAlive(active)) {
        console.error("❌ Waifus cancelado: bot principal desconectado.");
        return;
      }
      try {
        const n = await enviarMultiplesWaifus(active, WAIFU_DAILY_COUNT, true);
        console.log(`✅ Waifus diarias OK: ${n}`);
      } catch (error) {
        console.error("❌ Waifus diarias fallaron:", error?.message || error);
      }
    },
    { timezone: tz }
  );

  // ── Vídeos / GIFs — 1 vez al día, horario distinto ──
  _cronVideos = cron.schedule(
    VIDEO_CRON,
    async () => {
      const active = _mainSock;
      console.log("⏰ Envío programado DIARIO de vídeos/GIFs...");
      if (!isSockAlive(active)) {
        console.error("❌ Vídeos cancelado: bot principal desconectado.");
        return;
      }
      try {
        const n = await enviarMultiplesVideos(active, VIDEO_DAILY_COUNT);
        console.log(`✅ Vídeos diarios OK: ${n}`);
      } catch (error) {
        console.error("❌ Vídeos diarios fallaron:", error?.message || error);
      }
    },
    { timezone: tz }
  );

  console.log(
    `📅 Canal programado (TZ ${tz}) → ${DEFAULT_CHANNEL_ID}\n` +
      `   • Waifus  : cron "${WAIFU_CRON}" × ${WAIFU_DAILY_COUNT} imgs\n` +
      `   • Vídeos  : cron "${VIDEO_CRON}" × ${VIDEO_DAILY_COUNT} short`
  );
}

module.exports = {
  enviarMultiplesWaifus,
  enviarMultiplesVideos,
  startWaifuSchedule,
  setMainSock,
  DEFAULT_CHANNEL_ID,
  WAIFU_CRON,
  VIDEO_CRON,
};
