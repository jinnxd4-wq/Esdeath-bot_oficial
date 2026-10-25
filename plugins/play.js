// plugins/play.js
// !play / !playaudio / !mp3 / !ytmp3
//
// Flujo estilo Yuki (rápido):
//   1) Metadata vía yt-search
//   2) Preview foto + caption
//   3) URL de audio (Esdeath → fallbacks)
//   4) Envía audio: { url } directo; si falla → buffer
const yts = require("yt-search");
const esdeath = require("../lib/esdeath");
const settings = require("../settings");
const {
  buildPreviewCaption,
  buildUsageCard,
  buildErrorCard,
} = require("../lib/downloadCard");
const { getBuffer, BROWSER_UA } = require("../lib/getBuffer");

const ALYACORE_KEY = "";
const ALYACORE_AUDIO_ENDPOINTS = [
  "https://api.alyacore.xyz/dl/ytmp3v2",
  "https://api.alyacore.xyz/dl/ytmp3",
  "https://api.alyacore.xyz/dl/ytdlpmp3",
];

const YT_REGEX =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/))([a-zA-Z0-9_-]{11})/;

function extractVideoId(text) {
  const m = String(text || "").match(YT_REGEX);
  return m ? m[1] : null;
}

async function resolveVideoInfo(query) {
  const videoId = extractVideoId(query);
  if (videoId) {
    try {
      const video = await yts({ videoId });
      if (video?.videoId || video?.url) {
        return {
          url: video.url || `https://youtu.be/${videoId}`,
          title: video.title || "Audio",
          channel: video.author?.name || video.author || "Desconocido",
          duration: video.timestamp || video.duration?.timestamp || null,
          views: video.views || 0,
          thumbnail: video.image || video.thumbnail || null,
        };
      }
    } catch (_) {}
  }

  const searchQuery = videoId ? `https://youtu.be/${videoId}` : query;
  const search = await yts(searchQuery);
  let video = null;
  if (videoId) {
    video =
      (search.videos || []).find((v) => v.videoId === videoId) ||
      search.videos?.[0] ||
      search.all?.[0];
  } else {
    video = search.videos?.[0] || search.all?.[0];
  }
  if (!video?.url && !video?.videoId) {
    throw new Error(`Sin resultados para: ${query}`);
  }
  return {
    url: video.url || `https://youtu.be/${video.videoId}`,
    title: video.title || "Audio",
    channel: video.author?.name || video.author || "Desconocido",
    duration: video.timestamp || video.duration?.timestamp || null,
    views: video.views || 0,
    thumbnail: video.image || video.thumbnail || null,
  };
}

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
    data.audio ||
    data.mp3 ||
    data.media ||
    null
  );
}

/** 1) Esdeath API (preferida) — igual que María bot: upload:false, sin CDN. */
async function fetchEsdeathAudio(videoUrl) {
  // upload:false → la API responde rápido; el bot baja el audio a buffer.
  const res = await esdeath.youtubeDl(videoUrl, "audio", undefined, { upload: false });
  const dl = res.url || pickDl(res);
  if (!dl || !/^https?:\/\//i.test(dl)) {
    throw new Error("Esdeath API no devolvió link de audio");
  }
  return {
    title: res.title || null,
    thumbnail: res.thumbnail || null,
    quality: res.quality || "128k",
    format: "mp3",
    dl,
    fileName: res.fileName || null,
    size: res.size_bytes || null,
    source: "Esdeath",
  };
}

/** 2) Alyacore multi-endpoint. */
async function fetchAlyacoreAudio(videoUrl) {
  const errors = [];
  for (const base of ALYACORE_AUDIO_ENDPOINTS) {
    try {
      const qs = new URLSearchParams({ url: videoUrl, key: ALYACORE_KEY });
      const apiUrl = `${base}?${qs.toString()}`;
      const res = await fetch(apiUrl, {
        headers: { accept: "application/json", "user-agent": BROWSER_UA },
        signal: AbortSignal.timeout(45_000),
      });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`no-JSON: ${text.slice(0, 120)}`);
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
        quality: data.quality || "128k",
        format: data.format || "mp3",
        dl,
        source: `Alyacore (${base.split("/").pop()})`,
      };
    } catch (e) {
      errors.push(`${base.split("/").pop()}: ${e.message}`);
      console.warn(`[play] Alyacore ${base.split("/").pop()} falló:`, e.message);
    }
  }
  throw new Error(`Alyacore audio: ${errors.slice(0, 2).join(" | ")}`);
}

/** 3) Stellarwa / Evogb como respaldo terciario. */
async function fetchEvoStellarAudio(videoUrl) {
  const bases = [
    { base: "https://api.stellarwa.xyz", key: settings.apis?.stellarwa || "", name: "Stellarwa" },
    { base: "https://api.evogb.org", key: settings.apis?.evogb || "", name: "Evogb" },
  ];
  const paths = ["/dl/ytmp3", "/dl/ytmp3v2", "/download/ytmp3", "/api/ytmp3"];
  const errors = [];

  for (const { base, key, name } of bases) {
    for (const path of paths) {
      try {
        const qs = new URLSearchParams({ url: videoUrl, key });
        const apiUrl = `${base}${path}?${qs.toString()}`;
        const res = await fetch(apiUrl, {
          headers: { accept: "application/json", "user-agent": BROWSER_UA },
          signal: AbortSignal.timeout(30_000),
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
          thumbnail: data.thumbnail || null,
          quality: data.quality || "128k",
          format: "mp3",
          dl,
          source: `${name} (${path.split("/").pop()})`,
        };
      } catch (e) {
        errors.push(`${name}${path}: ${e.message}`);
      }
    }
  }
  throw new Error(`Stellar/Evo audio falló`);
}

/** Cascada completa de backends. */
async function fetchAudioWithFallback(videoUrl) {
  const errors = [];

  // 1) ES-DEATH.API (principal)
  try {
    return await Promise.race([
      fetchEsdeathAudio(videoUrl),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout 45s")), 45_000)),
    ]);
  } catch (e) {
    errors.push(`Esdeath: ${e.message}`);
  }

  // 2) Alyacore en paralelo (fallback)
  try {
    const raced = await Promise.any(
      ALYACORE_AUDIO_ENDPOINTS.map(async (base) => {
        const qs = new URLSearchParams({ url: videoUrl, key: ALYACORE_KEY });
        const res = await fetch(`${base}?${qs}`, {
          headers: { accept: "application/json", "user-agent": BROWSER_UA },
          signal: AbortSignal.timeout(18_000),
        });
        const text = await res.text();
        let json;
        try { json = JSON.parse(text); } catch { throw new Error("no-JSON"); }
        if (!res.ok || json?.status === false) throw new Error(json?.message || `HTTP ${res.status}`);
        const data = json.data || json.result || json;
        const dl = pickDl(data);
        if (!dl) throw new Error("sin link");
        return {
          title: data.title || null,
          thumbnail: data.thumbnail || data.banner || null,
          quality: data.quality || "128k",
          format: data.format || "mp3",
          dl,
          source: `Alyacore (${base.split("/").pop()})`,
        };
      })
    );
    if (raced?.dl) return raced;
  } catch (e) {
    errors.push(`Alyacore: ${e?.errors ? e.errors.map((x) => x.message).join(" | ") : e.message}`);
  }

  // 3) OptiShield respaldo
  try {
    const { optiDownloadFirst } = require("../lib/optiDl");
    const hit = await optiDownloadFirst([
      { name: "youtubedl", params: { url: videoUrl, video: 0 } },
      { name: "youtube-o", params: { url: videoUrl } },
    ]);
    const audioUrl =
      hit.raw?.result?.audio ||
      hit.raw?.result?.result?.audio ||
      hit.url;
    if (audioUrl && /^https?:\/\//i.test(audioUrl)) {
      return {
        title: hit.meta.title,
        thumbnail: hit.meta.thumbnail,
        quality: hit.meta.quality || "128k",
        format: "mp3",
        dl: audioUrl,
        source: hit.source,
      };
    }
    errors.push("OptiShield sin audio");
  } catch (e) {
    errors.push(`OptiShield: ${e.message}`);
  }

  // 4) Stellar / Evogb
  try {
    return await fetchEvoStellarAudio(videoUrl);
  } catch (e) {
    errors.push(`Stellar/Evo: ${e.message}`);
  }

  throw new Error(`Todos los backends fallaron.\n${errors.join("\n")}`);
}

module.exports = {
  name: ["play", "playaudio", "mp3", "ytmp3"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const query = args.join(" ").trim();
    if (!query) {
      return reply({ text: buildUsageCard("audio", { usedPrefix, command }) });
    }
    if (react) await react("🎧");

    const T0 = Date.now();
    const lap = (l) => console.log(`[play][tiempo] ${l}: ${((Date.now() - T0) / 1000).toFixed(1)}s`);
    try {
      const info = await resolveVideoInfo(query);
      lap("búsqueda yt-search");

      // ── ÚNICO mensaje de información: foto + caption Esdeath ──
      // No se envía ningún texto intermedio ni caption en el audio.
      if (info.thumbnail) {
        try {
          await sock.sendMessage(
            from,
            {
              image: { url: info.thumbnail },
              caption: buildPreviewCaption("audio", info),
            },
            { quoted: msg }
          );
        } catch (thumbErr) {
          // Si la miniatura falla (CDN bloqueado), no mandamos texto extra:
          // seguimos directo a la descarga.
          console.warn(`[play] thumbnail falló:`, thumbErr?.message);
        }
      }

      lap("preview enviado");
      const result = await fetchAudioWithFallback(info.url);
      lap(`API devolvió link (${result.source})`);
      const title = result.title || info.title || "Audio";
      const fileName = `${String(title)
        .replace(/[\\/:*?"<>|]/g, "_")
        .slice(0, 80)}.mp3`;
      const mediaUrl = result.dl;
      console.log(`[play] fuente: ${result.source} → enviando audio por URL`);

      let sent = false;

      const sendBuffer = async () => {
        const audioBuffer = await getBuffer(mediaUrl, { timeoutMs: 120_000 });
        if (!audioBuffer || audioBuffer.length < 1000) {
          throw new Error("El archivo de audio descargado está vacío o corrupto.");
        }
        await sock.sendMessage(
          from,
          { audio: audioBuffer, mimetype: "audio/mpeg", fileName, ptt: false },
          { quoted: msg }
        );
        console.log(`[play] OK modo=buffer fuente=${result.source}`);
      };

      const sendUrl = async () => {
        await sock.sendMessage(
          from,
          { audio: { url: mediaUrl }, mimetype: "audio/mpeg", fileName, ptt: false },
          { quoted: msg }
        );
        console.log(`[play] OK modo=url fuente=${result.source}`);
      };

      // Esdeath (estilo María): buffer directo, la URL puede estar atada a la IP de la API.
      // Otras fuentes: URL primero y buffer de respaldo.
      const order = result.source === "Esdeath" ? [sendBuffer, sendUrl] : [sendUrl, sendBuffer];
      let lastErr;
      for (const fn of order) {
        try {
          await fn();
          sent = true;
          break;
        } catch (e) {
          lastErr = e;
          console.warn(`[play] envío falló:`, e.message);
        }
      }
      if (!sent) throw lastErr || new Error("No se pudo enviar el audio");
      lap("audio enviado");

      if (react) await react("✅");
    } catch (error) {
      console.error(`Error en ${command}:`, error);
      if (react) await react("❌");
      await reply({
        text: buildErrorCard("audio", { errorMessage: error.message }),
      });
    }
  },
};
