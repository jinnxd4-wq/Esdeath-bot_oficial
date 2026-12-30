// lib/ytVideoDl.js
// Cascada compartida de descarga YouTube (misma que !mp4).
// v2.6.205: Esdeath (1 petición) → Esdeath Permafrost (si el directo falla)
// → [Alyacore solo si ALYACORE_BASE no es Altare] → Salya → Stellar/Evo → OptiShield.
// Orden (v2.6.65, medido en vivo): Esdeath → Alyacore → Salya →
// Stellar/Evogb → OptiShield. Esdeath primero: fue la más rápida y
// fiable (~1 s); Alyacore solo tiene ytmp4v2 sano (ytmp4v3 no convierte,
// ytdlpmp4/ytmp4 saturados, ytmp4downloader retirado por timeout >60 s).
// OptiShield va al final: sus enlaces de YouTube suelen estar atados a la IP de quien
// los generó y devuelven HTTP 403 al bajarlos desde el servidor del bot.

const settings = require("../settings");
const esdeath = require("./esdeath");
const { downloadAndNormalizeVideo } = require("./videoNormalize");
const { hedged } = require("./hedge");
const { pickOptiVideo } = require("./optiPick");
const { buildEvoStellarJobs, EVO_STELLAR_TIMEOUT_MS } = require("./playCandidates");
// v2.6.205 · 15 s de ventaja para Altare (antes 3 s). Variable propia para
// que un API_HEDGE_MS viejo del panel no lo vuelva a bajar.
const HEDGE_MS = Number(process.env.VIDEO_HEDGE_MS) || 15_000;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const ALYACORE_KEY =
  
  settings.apis?.alyacoreYt ||
  "";

// Keys a probar en orden (sin duplicados): YT → general → extras (ALYACORE_KEYS=a,b,c).
// Si una se queda sin saldo (429), se pasa a la siguiente.
const ALYACORE_KEYS = [
  ALYACORE_KEY,
   settings.apis?.alyacore || "",
  ].filter((k, i, a) => k && a.indexOf(k) === i);

// v2.6.65 · ytmp4downloader retirado: timeout >60 s en vivo (el bot
// corta a los 16 s). v2.6.67 · Orden por fiabilidad medida el
// 2026-12-01: ytmp4v2 y ytmp4 dan link y descargan; ytmp4v3 no
// convierte y ytdlpmp4 responde "recargar la página" (fallan rápido).
const _ALYA_BASE = require("./alyacoreDl").API_BASE;
const API_ENDPOINTS = [
  `${_ALYA_BASE}/dl/ytmp4v2`,
  `${_ALYA_BASE}/dl/ytmp4`,
  `${_ALYA_BASE}/dl/ytmp4v3`,
  `${_ALYA_BASE}/dl/ytdlpmp4`,
];

const ENDPOINT_TIMEOUT_MS = 12_000;

function pickDl(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const u = pickDl(item);
      if (u) return u;
    }
    return null;
  }
  return (
    data.dl ||
    data.url ||
    data.download ||
    data.download_url ||
    data.link ||
    data.video ||
    data.mp4 ||
    data.media ||
    null
  );
}

function isWaFriendlyVideoUrl(u) {
  return /tmpfiles\.org|permafrost|catbox|litterbox|uguu|filebin|cloudinary|media\.whatsapp|altare\.global|media\/proxy/i.test(
    String(u || "")
  );
}

async function fetchEsdeathVideo(videoUrl, { upload = false, timeoutMs } = {}) {
  // v2.6.205 · UNA sola petición a ES-DEATH.API por intento.
  // Antes (v2.6.140/167) se pedían upload:true y upload:false a la vez:
  // dos descargas de YouTube en Altare por cada !mp4. En Altare, upload:false
  // ya corre por dentro el directo (carril Innertube) contra Permafrost y
  // deja Permafrost en caché de fondo, así que basta con una.
  // upload:true (Permafrost) queda como 2.º intento en iterVideoCandidates,
  // y solo se pide si el directo falla o no se pudo enviar.
  const res = await esdeath.esdeathRequest(
    "/api/youtube",
    { url: videoUrl, type: "video", upload },
    timeoutMs || (upload ? 120_000 : 60_000)
  );
  const cdnRes = upload ? res : null;
  const directRes = upload ? null : res;

  const mirrors = [];
  const push = (u) => {
    if (u && /^https?:\/\//i.test(u) && !mirrors.includes(u)) mirrors.push(u);
  };
  for (const res of [cdnRes, directRes]) {
    if (!res) continue;
    if (res.cdn?.url) push(res.cdn.url);
    push(res.url);
    push(res.download_url);
    push(res.downloadUrl);
    push(res.original_url);
    if (typeof pickDl === "function") push(pickDl(res));
  }

  // v2.6.223 · Fuera los links googlevideo: están atados a la IP de Altare
  // y desde el bot dan 403 o bajan lentísimo (diagnóstico 2026-12-30).
  // Preferencia: CDN Permafrost > links directos de scrapers > tmpfiles al final
  for (let i = mirrors.length - 1; i >= 0; i--) {
    if (/googlevideo\.com|\.c\.youtube\.com/i.test(mirrors[i])) mirrors.splice(i, 1);
  }
  mirrors.sort((a, b) => {
    const score = (u) => {
      const x = String(u || "").toLowerCase();
      if (/permafrost/i.test(x)) return 0;
      if (/tmpfiles\.org/i.test(x)) return 9;
      if (/apiapi2\.lat|y2mate|savetube|dlsrv|ytimg/i.test(x)) return 2;
      if (/catbox|litterbox|uguu|filebin/i.test(x)) return 2;
      return 3;
    };
    return score(a) - score(b);
  });

  if (!mirrors.length) {
    throw new Error("Esdeath API no devolvió link de video (solo había link atado a la IP del servidor)");
  }

  // Descartar tmpfiles si hay alternativa
  const nonTmp = mirrors.filter((u) => !/tmpfiles\.org/i.test(u));
  const best = (nonTmp[0] || mirrors[0]);
  const meta = cdnRes || directRes || {};
  return {
    title: meta.title || null,
    thumbnail: meta.thumbnail || null,
    quality: meta.quality || "480p",
    dl: best,
    mirrors: nonTmp.length ? nonTmp.concat(mirrors.filter((u) => /tmpfiles/i.test(u))) : mirrors,
    source: /permafrost/i.test(best)
      ? "ES-DEATH.API (Permafrost)"
      : /tmpfiles/i.test(best)
        ? "ES-DEATH.API (CDN)"
        : "ES-DEATH.API (directo)",
  };
}

/**
 * v2.6.223 · ES-DEATH.API por el CDN (upload:true) con espera inteligente.
 * La API 1.6.3 responde 202 PROCESSING si el video sigue bajando cuando
 * se acerca el corte de Altare (~125 s); la descarga sigue en la API y el
 * siguiente pedido se engancha al mismo trabajo o sale de la caché.
 * Aquí se re-pide hasta agotar el presupuesto (VIDEO_API_BUDGET_MS).
 * TOO_LONG corta sin reintentos. Funciona igual con la API 1.6.2.
 */
const VIDEO_API_BUDGET_MS = Number(process.env.VIDEO_API_BUDGET_MS) || 140_000;
const PROCESSING_RETRY_MS = Number(process.env.VIDEO_PROCESSING_RETRY_MS) || 3_000;
async function fetchEsdeathVideoCdn(videoUrl, { budgetMs = VIDEO_API_BUDGET_MS, request } = {}) {
  const t0 = Date.now();
  const left = () => budgetMs - (Date.now() - t0);
  const call = request || ((timeoutMs) => fetchEsdeathVideo(videoUrl, { upload: true, timeoutMs }));
  let tries = 0;
  while (true) {
    tries++;
    const timeoutMs = Math.max(5_000, Math.min(125_000, left()));
    try {
      return await call(timeoutMs);
    } catch (e) {
      const code = e?.code;
      if (code === "TOO_LONG") throw e;
      if (code === "PROCESSING" && left() > PROCESSING_RETRY_MS + 15_000) {
        console.log(`[ytVideoDl] API sigue procesando (intento ${tries}), vuelvo a pedir`);
        await new Promise((r) => setTimeout(r, PROCESSING_RETRY_MS));
        continue;
      }
      if (code === "PROCESSING") {
        const err = new Error("el video sigue procesándose en el servidor");
        err.code = "PROCESSING";
        throw err;
      }
      throw e;
    }
  }
}

function isTooLong(e) {
  return e?.code === "TOO_LONG" || e?.status === 413;
}

/**
 * Stellarwa / Evogb video (en paralelo). v2.6.65 · Evogb responde en
 * /dl/ytmp4 (~15 s: el timeout sube a 35 s); Stellarwa solo con key
 * real configurada (la por defecto da 401/mantenimiento).
 */
async function fetchEvoStellarVideo(videoUrl) {
  const jobs = buildEvoStellarJobs({
    stellarKey: settings.apis?.stellarwa,
    evoKey: settings.apis?.evogb,
    kind: "video",
  }).map(({ base, path, key, name }) =>
    (async () => {
      const qs = new URLSearchParams({ url: videoUrl, key });
      const res = await fetch(`${base}${path}?${qs}`, {
        headers: { accept: "application/json", "user-agent": BROWSER_UA },
        signal: AbortSignal.timeout(EVO_STELLAR_TIMEOUT_MS),
      });
      const json = JSON.parse(await res.text());
      if (!res.ok || json?.status === false) throw new Error(json?.message || "sin datos");
      const data = json.data || json.result || json;
      const dl = pickDl(data);
      if (!dl) throw new Error("sin link");
      return { title: data.title || null, dl, quality: data.quality || "auto", source: `${name} (${path.split("/").pop()})` };
    })()
  );
  try {
    return await Promise.any(jobs);
  } catch {
    throw new Error("Stellar/Evo video falló");
  }
}

async function fetchOptiShieldYoutube(videoUrl) {
  const { getOptiShield } = require("./optishield");
  const api = await getOptiShield();
  const errors = [];

  // 1) Orquestador youtube-o (varios providers en paralelo)
  try {
    const out = await api.scraper("youtube-o", { url: videoUrl });
    const hit = pickOptiVideo(out);
    if (hit) return { ...hit, source: "OptiShield (youtube-o)" };
    errors.push("youtube-o sin link");
  } catch (e) {
    errors.push(`youtube-o: ${e.message}`);
  }

  // 2) youtubedl oficial (video=1 → MP4)
  try {
    const out = await api.scraper("youtubedl", { url: videoUrl, video: 1 });
    const hit = pickOptiVideo(out);
    if (hit) return { ...hit, source: "OptiShield (youtubedl)" };
    errors.push("youtubedl sin link");
  } catch (e) {
    errors.push(`youtubedl: ${e.message}`);
  }

  throw new Error(errors.join(" | ") || "OptiShield YT falló");
}

const ALYA_BALANCE_RE = /saldo|solicitudes disponibles|rate.?limit|quota|insufficient/i;

/** Un endpoint de Alyacore probando las keys en orden (salta las que no tienen saldo). */
async function alyacoreEndpoint(base, videoUrl) {
  let lastErr = new Error("sin key de Alyacore (define ALYACORE_YT_KEY)");
  for (const key of ALYACORE_KEYS) {
    const qs = new URLSearchParams({ url: videoUrl, key });
    const res = await fetch(`${base}?${qs}`, {
      headers: { accept: "application/json", "user-agent": BROWSER_UA },
      signal: AbortSignal.timeout(ENDPOINT_TIMEOUT_MS),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      lastErr = new Error(`respuesta no-JSON (HTTP ${res.status})`);
      continue;
    }
    if (res.status === 429 || ALYA_BALANCE_RE.test(String(json?.message || ""))) {
      lastErr = new Error("key sin saldo (429)");
      continue; // siguiente key
    }
    if (!res.ok || json?.status === false) throw new Error(json?.message || `HTTP ${res.status}`);
    const data = json.data || json.result || json;
    const dl = pickDl(data);
    if (!dl) throw new Error("sin link");
    try { require("./apiHealth").recordSuccess("alyacore-yt"); } catch {}
    return {
      title: data.title || null,
      thumbnail: data.thumbnail || data.banner || null,
      quality: data.quality || "480p",
      dl,
      source: `${require("./alyacoreDl").apiLabel()} (${base.split("/").pop()})`,
    };
  }
  // v2.6.26 · Si todas las keys YT están sin saldo, avisar a Jinn por PV.
  if (/sin saldo/.test(String(lastErr?.message || ""))) {
    try { require("./apiHealth").recordBalanceError("alyacore-yt", String(lastErr.message)); } catch {}
  }
  throw lastErr;
}

/** Todos los endpoints de Alyacore en paralelo; gana el primero que dé link. */
function fetchAlyacoreVideo(videoUrl) {
  return Promise.any(API_ENDPOINTS.map((base) => alyacoreEndpoint(base, videoUrl))).catch((e) => {
    throw new Error(e?.errors ? [...new Set(e.errors.map((x) => x.message))].slice(0, 3).join(" | ") : e.message);
  });
}

/** v2.6.30 · Salya (respaldo): download_video y luego download_videoV2. */
async function fetchSalyaVideo(videoUrl) {
  const salya = require("./salya");
  let lastErr = null;
  for (const fn of [salya.salyaDownloadVideo, salya.salyaDownloadVideoV2]) {
    try {
      const v = await fn(videoUrl);
      if (!v.fileUrl) throw new Error("sin link");
      return {
        title: v.title || null,
        thumbnail: null,
        quality: v.quality || "360p",
        dl: v.fileUrl,
        source: "Salya",
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Salya falló");
}

/**
 * Orden (v2.6.65): Esdeath → Alyacore → Salya → Stellar/Evogb → OptiShield.
 * Diferencia: si un servidor no responde en HEDGE_MS (o falla) se lanza el siguiente
 * EN PARALELO sin cancelar al anterior. Cada candidato se entrega en cuanto está
 * listo; si el caller envía con el primero, el resto se ignora.
 */
function iterVideoCandidates(videoUrl, opts = {}) {
  // v2.6.223 · ES-DEATH.API SOLO por el CDN (upload:true): el directo
  // (upload:false) podía devolver links googlevideo atados a la IP de
  // Altare. Con la API 1.6.3 los videos largos bajan de calidad para
  // caber y el link dura 24 h. Si la API dice TOO_LONG, la cascada se
  // corta (ninguna otra fuente lo arreglará). NO_SPACE / 5xx → respaldos.
  const starters = [
    {
      name: "Esdeath",
      fn: () => fetchEsdeathVideoCdn(videoUrl, { budgetMs: opts.budgetMs }),
    },
  ];
  if (require("./alyacoreDl").apiLabel() !== "ES-DEATH.API") {
    starters.push({ name: "Alyacore", fn: () => fetchAlyacoreVideo(videoUrl) });
  }
  starters.push(
    { name: "Salya", fn: () => fetchSalyaVideo(videoUrl) },
    { name: "Stellar/Evo", fn: () => fetchEvoStellarVideo(videoUrl) },
    { name: "OptiShield", fn: () => fetchOptiShieldYoutube(videoUrl) },
  );
  return hedged(starters, { hedgeMs: opts.hedgeMs || HEDGE_MS, fatal: isTooLong });
}

/** Promise con límite de tiempo que SÍ limpia su timer (v2.6.205). */
function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, rej) => {
      timer = setTimeout(() => rej(new Error(label || `timeout ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Versión que junta todos los candidatos (compatibilidad; más lenta). */
async function fetchVideoCandidates(videoUrl) {
  const list = [];
  for await (const c of iterVideoCandidates(videoUrl)) list.push(c);
  return list;
}

/** Compat: devuelve el primer candidato (comportamiento anterior). */
async function fetchVideoWithFallback(videoUrl) {
  for await (const c of iterVideoCandidates(videoUrl)) return c;
  throw new Error("Todos los backends fallaron.");
}

/**
 * Descarga + normaliza (480p / fast) — listo para enviar por WhatsApp.
 */
async function downloadYoutubeForWhatsApp(videoUrl, opts = {}) {
  const result = await fetchVideoWithFallback(videoUrl);
  const buffer = await downloadAndNormalizeVideo(result.dl, null, {
    fast: opts.fast !== false,
    quality: opts.quality || 480,
  });
  if (!buffer || buffer.length < 5000) {
    throw new Error("Video descargado vacío o corrupto");
  }
  return {
    buffer,
    title: result.title,
    source: result.source,
    quality: result.quality,
    thumbnail: result.thumbnail,
  };
}

module.exports = {
  fetchEsdeathVideoCdn,
  fetchEsdeathVideo,
  isTooLong,
  fetchVideoWithFallback,
  fetchVideoCandidates,
  iterVideoCandidates,
  downloadYoutubeForWhatsApp,
  pickDl,
  ALYACORE_KEY,
  API_ENDPOINTS,
};
