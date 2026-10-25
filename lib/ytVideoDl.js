// lib/ytVideoDl.js
// Cascada compartida de descarga YouTube (misma que !mp4).
// Alyacore en paralelo → Stellar/Evogb → Esdeath (último).

const settings = require("../settings");
const esdeath = require("./esdeath");
const { downloadAndNormalizeVideo } = require("./videoNormalize");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const ALYACORE_KEY =
  process.env.ALYACORE_YT_KEY ||
  settings.apis?.alyacoreYt ||
  "";

const API_ENDPOINTS = [
  "https://api.alyacore.xyz/dl/ytmp4v2",
  "https://api.alyacore.xyz/dl/ytmp4v3",
  "https://api.alyacore.xyz/dl/ytmp4downloader",
  "https://api.alyacore.xyz/dl/ytdlpmp4",
  "https://api.alyacore.xyz/dl/ytmp4",
];

const ENDPOINT_TIMEOUT_MS = 16_000;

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

async function fetchEsdeathVideo(videoUrl) {
  // Igual que María bot: sin calidad forzada y upload:false (respuesta rápida).
  const res = await esdeath.youtubeDl(videoUrl, "video", undefined, { upload: false });
  // Varios mirrors del mismo resultado: el downloader prueba en orden.
  const mirrors = [];
  const push = (u) => {
    if (u && /^https?:\/\//i.test(u) && !mirrors.includes(u)) mirrors.push(u);
  };
  if (res.cdn && res.cdn.success && res.cdn.url) push(res.cdn.url);
  push(res.url);
  push(res.download_url);
  push(res.downloadUrl);
  push(pickDl(res));

  if (!mirrors.length) {
    throw new Error("Esdeath API no devolvió link de video");
  }
  return {
    title: res.title || null,
    thumbnail: res.thumbnail || null,
    quality: res.quality || "480p",
    dl: mirrors[0],
    mirrors,
    source: res.cdn?.success ? "Esdeath (CDN)" : "Esdeath",
  };
}

async function fetchEvoStellarVideo(videoUrl) {
  const bases = [
    { base: "https://api.stellarwa.xyz", key: settings.apis?.stellarwa || "", name: "Stellarwa" },
    { base: "https://api.evogb.org", key: settings.apis?.evogb || "", name: "Evogb" },
  ];
  const paths = ["/dl/ytmp4", "/dl/ytmp4v2", "/download/ytmp4", "/api/ytmp4"];
  for (const { base, key, name } of bases) {
    for (const path of paths) {
      try {
        const qs = new URLSearchParams({ url: videoUrl, key });
        const res = await fetch(`${base}${path}?${qs}`, {
          headers: { accept: "application/json", "user-agent": BROWSER_UA },
          signal: AbortSignal.timeout(20_000),
        });
        const text = await res.text();
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          continue;
        }
        if (!res.ok || json?.status === false) continue;
        const data = json.data || json.result || json;
        const dl = pickDl(data);
        if (!dl) continue;
        return {
          title: data.title || null,
          dl,
          quality: data.quality || "auto",
          source: `${name} (${path.split("/").pop()})`,
        };
      } catch (_) {}
    }
  }
  throw new Error("Stellar/Evo video falló");
}

/** Extrae link de video de respuestas OptiShield (youtube-o / youtubedl). */
function pickOptiVideo(out) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data || typeof data !== "object") return null;
  const info = data.info || data.data || {};
  const dl =
    data.file ||
    data.url ||
    data.downloadUrl ||
    data.video ||
    data.mp4 ||
    info.file ||
    info.url ||
    pickDl(data) ||
    pickDl(info);
  if (!dl || typeof dl !== "string" || !/^https?:\/\//i.test(dl)) return null;
  return {
    title: data.title || info.title || null,
    thumbnail: data.thumbnail || info.thumbnail || null,
    quality: data.quality || info.quality || "auto",
    dl,
    source: `OptiShield (${data.via || info.via || "youtube"})`,
  };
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

/**
 * Versión PEREZOSA (rápida): entrega cada candidato en cuanto está listo.
 * Si el caller logra enviar con el primero, los demás servidores NI SE CONSULTAN.
 * Orden: Esdeath → Alyacore → OptiShield → Stellar/Evogb.
 */
async function* iterVideoCandidates(videoUrl) {
  let yielded = 0;
  const errors = [];

  // 1) ES-DEATH.API
  try {
    const hit = await Promise.race([
      fetchEsdeathVideo(videoUrl),
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("timeout 45s")), 45_000)
      ),
    ]);
    if (hit?.dl) { yielded++; yield hit; }
  } catch (e) {
    errors.push(`Esdeath: ${e.message}`);
  }

  // 2) Alyacore
  try {
    const raced = await Promise.any(
      API_ENDPOINTS.map(async (base) => {
        const qs = new URLSearchParams({ url: videoUrl, key: ALYACORE_KEY });
        const res = await fetch(`${base}?${qs}`, {
          headers: { accept: "application/json", "user-agent": BROWSER_UA },
          signal: AbortSignal.timeout(ENDPOINT_TIMEOUT_MS),
        });
        const text = await res.text();
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error("no-JSON");
        }
        if (!res.ok || json?.status === false) {
          throw new Error(json?.message || `HTTP ${res.status}`);
        }
        const data = json.data || json.result || json;
        const dl = pickDl(data);
        if (!dl) throw new Error("sin link");
        return {
          title: data.title || null,
          thumbnail: data.thumbnail || data.banner || null,
          quality: data.quality || "480p",
          dl,
          source: `Alyacore (${base.split("/").pop()})`,
        };
      })
    );
    if (raced?.dl) { yielded++; yield raced; }
  } catch (e) {
    const msg = e?.errors
      ? e.errors.map((x) => x.message).slice(0, 3).join(" | ")
      : e.message;
    errors.push(`Alyacore: ${msg}`);
  }

  // 3) OptiShield
  try {
    const hit = await fetchOptiShieldYoutube(videoUrl);
    if (hit?.dl) { yielded++; yield hit; }
  } catch (e) {
    errors.push(`OptiShield: ${e.message}`);
  }

  // 4) Stellar/Evogb
  try {
    const hit = await fetchEvoStellarVideo(videoUrl);
    if (hit?.dl) { yielded++; yield hit; }
  } catch (e) {
    errors.push(`Stellar/Evo: ${e.message}`);
  }

  if (!yielded) {
    throw new Error(`Todos los backends fallaron.\n${errors.join("\n")}`);
  }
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
  fetchVideoWithFallback,
  fetchVideoCandidates,
  iterVideoCandidates,
  downloadYoutubeForWhatsApp,
  pickDl,
  ALYACORE_KEY,
  API_ENDPOINTS,
};
