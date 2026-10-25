// plugins/mp4.js
// !mp4 / !ytmp4 / !play2 / !playvideo
//
// Flujo estilo Yuki (rápido/estable):
//   1) Metadata vía yt-search
//   2) Preview foto + caption
//   3) Obtiene URL de descarga (Esdeath → fallbacks)
//   4) Envía video: { url } directo a Baileys (WhatsApp baja el archivo)
//   5) Si falla → document: { url } → último recurso buffer+ffmpeg
const yts = require("yt-search");
const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
const {
  buildPreviewCaption,
  buildUsageCard,
  buildErrorCard,
} = require("../lib/downloadCard");
const { fetchVideoWithFallback } = require("../lib/ytVideoDl");

function sanitizeFileName(name = "video") {
  return (
    String(name)
      .replace(/\.(mp4|mkv|webm|mov|avi)$/i, "")
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "video"
  );
}

const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // >50 MB → documento (como María bot)

/** Tamaño remoto: HEAD y, si no hay, Range 0-0. */
async function getRemoteFileSize(url) {
  const UA = { "user-agent": "Mozilla/5.0" };
  try {
    const head = await fetch(url, { method: "HEAD", headers: UA, signal: AbortSignal.timeout(8000) });
    const n = Number(head.headers.get("content-length"));
    if (Number.isFinite(n) && n > 0) return n;
  } catch (_) {}
  try {
    const r = await fetch(url, { headers: { ...UA, range: "bytes=0-0" }, signal: AbortSignal.timeout(8000) });
    const m = r.headers.get("content-range")?.match(/\/(\d+)$/);
    if (m) return Number(m[1]);
  } catch (_) {}
  return null;
}

/** Envía video por URL (Yuki-style). Fallback document → buffer. */
async function sendVideoByUrl(sock, from, msg, mediaUrl, { title, source, quality }) {
  const fileName = `${sanitizeFileName(title)}.mp4`;
  const caption = undefined; // sin "API › Esdeath" pegado al video
  const mimetype = "video/mp4";

  // 0) >50 MB → documento directo (como María bot)
  const size = await getRemoteFileSize(mediaUrl);
  if (size && size > MAX_VIDEO_BYTES) {
    await sock.sendMessage(
      from,
      { document: { url: mediaUrl }, mimetype, fileName, caption },
      { quoted: msg }
    );
    return "document-url(>50MB)";
  }

  // 1) video por URL (Baileys descarga)
  try {
    await sock.sendMessage(
      from,
      { video: { url: mediaUrl }, mimetype, fileName, caption },
      { quoted: msg }
    );
    return "url";
  } catch (e) {
    console.warn(`[mp4] video:{url} falló:`, e.message);
  }

  // 2) documento por URL
  try {
    await sock.sendMessage(
      from,
      { document: { url: mediaUrl }, mimetype, fileName, caption },
      { quoted: msg }
    );
    return "document-url";
  } catch (e) {
    console.warn(`[mp4] document:{url} falló:`, e.message);
  }

  // 3) último recurso: bajar + normalizar + buffer
  const buffer = await downloadAndNormalizeVideo(mediaUrl, null, {
    fast: true,
    quality: quality || 480,
  });
  if (!buffer || buffer.length < 5000) {
    throw new Error("No se pudo enviar el video (URL y buffer fallaron)");
  }
  await sock.sendMessage(
    from,
    { video: buffer, mimetype, fileName, caption },
    { quoted: msg }
  );
  return "buffer";
}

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
          title: video.title || "Video",
          channel: video.author?.name || video.author || "Desconocido",
          duration: video.timestamp || video.duration?.timestamp || null,
          views: video.views || 0,
          thumbnail: video.image || video.thumbnail || null,
        };
      }
    } catch (_) {}
    // Si yt-search falla con ID, igual devolvemos URL usable
    return {
      url: `https://youtu.be/${videoId}`,
      title: "Video",
      channel: "Desconocido",
      duration: null,
      views: 0,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    };
  }

  const search = await yts(query);
  const videoInfo = search.videos?.[0] || search.all?.[0];
  if (!videoInfo?.url && !videoInfo?.videoId) {
    throw new Error(`Sin resultados para: ${query}`);
  }
  return {
    url: videoInfo.url || `https://youtu.be/${videoInfo.videoId}`,
    title: videoInfo.title || "Video",
    channel: videoInfo.author?.name || videoInfo.author || "Desconocido",
    duration: videoInfo.timestamp || videoInfo.duration?.timestamp || null,
    views: videoInfo.views || 0,
    thumbnail: videoInfo.image || videoInfo.thumbnail || null,
  };
}

module.exports = {
  name: ["mp4", "ytmp4", "play2", "playvideo"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const query = args.join(" ").trim();
    if (!query) {
      return reply({
        text: buildUsageCard("video", { usedPrefix, command }),
      });
    }

    if (react) await react("🎬");

    const T0 = Date.now();
    const lap = (l) => console.log(`[mp4][tiempo] ${l}: ${((Date.now() - T0) / 1000).toFixed(1)}s`);
    try {
      const info = await resolveVideoInfo(query);
      lap("búsqueda yt-search");

      // ── ÚNICO mensaje de información: foto + caption Esdeath ──
      if (info.thumbnail) {
        try {
          await sock.sendMessage(
            from,
            {
              image: { url: info.thumbnail },
              caption: buildPreviewCaption("video", info),
            },
            { quoted: msg }
          );
        } catch (thumbErr) {
          console.warn(`[mp4] thumbnail falló:`, thumbErr?.message);
        }
      }

      lap("preview enviado");
      // Candidatos en modo perezoso: se envía con el primero que responda
      // (Esdeath) y solo se consulta el siguiente servidor si el envío falla.
      const { iterVideoCandidates } = require("../lib/ytVideoDl");
      const candidates = iterVideoCandidates(info.url);

      let sent = false;
      let usedSource = "?";
      const dlErrors = [];

      for await (const result of candidates) {
        lap(`API devolvió link (${result.source})`);
        const urls =
          Array.isArray(result.mirrors) && result.mirrors.length
            ? result.mirrors
            : [result.dl].filter(Boolean);
        const title = result.title || info.title || "Video";

        for (const mediaUrl of urls) {
          try {
            console.log(
              `[mp4] enviando vía ${result.source}: ${String(mediaUrl).slice(0, 70)}…`
            );
            const mode = await sendVideoByUrl(sock, from, msg, mediaUrl, {
              title,
              source: result.source,
              quality: result.quality,
            });
            usedSource = result.source;
            lap("video enviado");
            console.log(`[mp4] OK fuente=${usedSource} modo=${mode}`);
            sent = true;
            break;
          } catch (e) {
            dlErrors.push(`${result.source}: ${e.message}`);
            console.warn(`[mp4] fallo ${result.source}:`, e.message);
          }
        }
        if (sent) break;
      }

      if (!sent) {
        throw new Error(
          `No se pudo enviar el video.\n${dlErrors.slice(0, 4).join("\n")}`
        );
      }

      if (react) await react("✅");
    } catch (error) {
      console.error(`Error en el comando ${command}:`, error);
      if (react) await react("❌");
      await reply({
        text: buildErrorCard("video", { errorMessage: error.message }),
      });
    }
  },
};
