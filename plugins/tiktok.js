// plugins/tiktok.js
// !tiktok / !tt
//
// Mejorado estilo Esdeath:
//   - Link directo o búsqueda
//   - Flag --mp3 / -mp3
//   - Caption unificado
//   - Backends: Alyacore → Esdeath API → OptiShield
//   - Videos siempre normalizados (H.264/AAC)
const esdeath = require("../lib/esdeath");
const { buildSongAudioMessage, prepareTaggedSong } = require("../lib/songSend");
const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
const { getBuffer } = require("../lib/getBuffer");
const {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
} = require("../lib/downloadCard");

function buildCaption(data, source) {
  const author =
    data.author?.nickname ||
    data.author?.unique_id ||
    data.author ||
    data.author_name ||
    data.nickname ||
    data.username ||
    "Desconocido";
  const title = data.title || data.desc || data.description || "Sin título";
  const duration = data.duration || data.music_info?.duration || "N/A";
  const stats = data.stats || {};
  const likes = stats.likes ?? data.likes ?? 0;
  const comments = stats.comments ?? data.comments ?? 0;
  const views = stats.views ?? stats.plays ?? data.views ?? data.play_count ?? 0;
  const shares = stats.shares ?? data.shares ?? 0;
  const musicTitle =
    data.music?.title || data.music_info?.title || data.music_title || "";
  const musicAuthor =
    data.music?.author || data.music_info?.author || data.music_author || "";
  const id = data.id || data.video_id;
  const unique = data.author?.unique_id || data.unique_id;
  const link =
    id && unique
      ? `https://www.tiktok.com/@${unique}/video/${id}`
      : data.url || "";
  const apiLabel = source || data._source || "ES-DEATH.API";

  return [
    FRAME_TOP,
    `┊ ❄️ ⌈ ${toSansBold("TIKTOK")} ⌋ ⚔`,
    DIVIDER,
    `┊ 📌 *${String(title).slice(0, 60)}*`,
    `┊ 👤 *Autor:* ${author}`,
    `┊ ⏳ *Duración:* ${duration}`,
    `┊ ♡ *Likes:* ${Number(likes).toLocaleString("es-ES")}`,
    `┊ 💬 *Comentarios:* ${Number(comments).toLocaleString("es-ES")}`,
    `┊ 👁 *Vistas:* ${Number(views).toLocaleString("es-ES")}`,
    `┊ ↗ *Shares:* ${Number(shares).toLocaleString("es-ES")}`,
    link ? `┊ 🔗 *Enlace:* ${link}` : null,
    musicTitle
      ? `┊ 🎵 *Audio:* ${musicTitle}${musicAuthor ? " - " + musicAuthor : ""}`
      : null,
    DIVIDER,
    `┊ ⚔️ API › *${apiLabel}*`,
    FRAME_BOTTOM,
  ]
    .filter(Boolean)
    .join("\n");
}

async function downloadByUrlEsdeath(url, isMp3) {
  const type = isMp3 ? "audio" : "video";
  const res = await esdeath.tiktokDownload(url, type);
  const mediaUrl = res.url || res.dl || res.download_url || res.link;
  if (!mediaUrl) throw new Error("Esdeath no devolvió media");
  return {
    data: {
      title: res.title,
      author: res.author,
      duration: res.duration,
      views: res.views,
      cover: res.cover || res.thumbnail,
      thumbnail: res.cover || res.thumbnail,
    },
    mediaUrl,
    source: "ES-DEATH.API",
  };
}

async function downloadByUrlAlyacore(url, isMp3) {
  const path = isMp3 ? "/dl/tiktokmp3" : "/dl/tiktok";
  const { data, raw } = await fetchAlyacoreDl(path, { url });
  const mediaUrl = pickDlUrl(data);
  if (!mediaUrl) {
    throw new Error(`Sin enlace descargable. ${String(raw).slice(0, 150)}`);
  }
  return { data, mediaUrl, source: require("../lib/alyacoreDl").apiLabel() };
}

async function downloadByUrlOpti(url, isMp3) {
  const { optiDownloadFirst } = require("../lib/optiDl");
  const format = isMp3 ? "audio" : "video";
  const hit = await optiDownloadFirst([
    { name: "tiktok-o", params: { url } },
    { name: "tiktokdl", params: { url, format } },
  ]);
  let mediaUrl = hit.url;
  if (isMp3) {
    const data = hit.raw?.result?.result || hit.raw?.result || {};
    if (data.audio && /^https?:\/\//i.test(data.audio)) mediaUrl = data.audio;
  }
  return {
    data: {
      title: hit.meta.title,
      author: hit.meta.author,
      cover: hit.meta.thumbnail,
      thumbnail: hit.meta.thumbnail,
      ...(hit.meta.raw || {}),
    },
    mediaUrl,
    source: hit.source,
  };
}

async function downloadByUrl(url, isMp3) {
  // 1) ES-DEATH.API primero (v2.6.122)
  try {
    return await downloadByUrlEsdeath(url, isMp3);
  } catch (e) {
    console.warn(`[tt] ES-DEATH.API falló:`, e.message);
  }
  // v2.6.223 · Si ALYACORE_BASE ya apunta a Altare, «Alyacore» es la misma
  // ES-DEATH.API: preguntarle otra vez solo duplicaba la espera.
  const alyaIsEsdeath = require("../lib/alyacoreDl").apiLabel() === "ES-DEATH.API";
  if (!alyaIsEsdeath) {
    // 2) Alyacore /dl/tiktok (+v2)
    try {
      return await downloadByUrlAlyacore(url, isMp3);
    } catch (e) {
      console.warn(`[tt] Alyacore falló:`, e.message);
    }
    // 2b) Alyacore /dl/tiktokv2
    try {
      return await require("../lib/alyacoreDl").tiktokV2(url, isMp3);
    } catch (e) {
      console.warn(`[tt] Alyacore v2 falló:`, e.message);
    }
  }
  // 1c) Salya (respaldo, v2.6.30): Tiktok_videodl para video, download_audio
  // para audio. Verificado en vivo: videodl devuelve video_url directo.
  try {
    const salya = require("../lib/salya");
    if (isMp3) {
      const a = await salya.salyaDownloadAudio(url);
      return { data: { title: a.title }, mediaUrl: a.fileUrl, source: "Salya" };
    }
    const v = await salya.salyaTiktokVideo(url);
    return { data: { title: v.title }, mediaUrl: v.videoUrl, source: "Salya" };
  } catch (e) {
    console.warn(`[tt] Salya falló:`, e.message);
  }
  // 3) OptiShield
  try {
    return await downloadByUrlOpti(url, isMp3);
  } catch (e) {
    console.warn(`[tt] OptiShield falló:`, e.message);
  }
  throw new Error("Sin media de TikTok en ningún backend.");
}

async function searchTiktok(query) {
  // Cadena compartida con !tts (lib/tiktokSearch.js): API propia primero.
  const { searchTiktokVideos } = require("../lib/tiktokSearch");
  return searchTiktokVideos(query, { count: 10 });
}

module.exports = {
  name: ["tiktok", "tt"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    if (!args.length) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("TIKTOK")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa un enlace o una búsqueda.\n` +
          `┊ ✎ \`${usedPrefix}${command} <link|texto>\`\n` +
          `┊ ✎ \`${usedPrefix}${command} <link> --mp3\` (solo audio)\n` +
          FRAME_BOTTOM,
      });
    }

    const isMp3 = args.includes("--mp3") || args.includes("-mp3");
    const urls = args.filter(
      (a) => a !== "--mp3" && a !== "-mp3" && /tiktok\.com/i.test(a)
    );
    const query = args.filter((a) => a !== "--mp3" && a !== "-mp3").join(" ");

    if (react) await react("⏳");

    try {
      // ── Link directo ────────────────────────────────────────────────────
      if (urls.length) {
        const url = urls[0];
        let downloaded = null;
        try {
          downloaded = await downloadByUrl(url, isMp3);
        } catch (e) {
          // v2.6.30 · Salya: si el link es un slideshow de fotos no hay
          // video que bajar — se mandan las imágenes (máx. 10).
          if (!isMp3) {
            try {
              const { salyaTiktokSlides } = require("../lib/salya");
              const { slides } = await salyaTiktokSlides(url);
              for (let i = 0; i < Math.min(slides.length, 10); i++) {
                await sock.sendMessage(
                  from,
                  { image: { url: slides[i] }, caption: i === 0 ? `🖼️ *TikTok slideshow* · ${slides.length} foto(s)` : undefined },
                  { quoted: msg }
                );
              }
              if (react) await react("✅");
              return;
            } catch (_) {}
          }
          throw e;
        }
        const { data, mediaUrl, source } = downloaded;
        const caption = buildCaption(data, source);
        console.log(`[tt] fuente: ${source}`);

        if (isMp3) {
          // v2.6.147 · Sin foto/tarjeta previa: el audio lleva su
          // tarjeta con portada/título (externalAdReply). Antes salían
          // dos mensajes con los mismos datos.
          const thumb = data.thumbnail || data.cover || data.thumb || null;
          let audioPayload = { url: mediaUrl };
          try {
            const buf = await getBuffer(mediaUrl, { timeoutMs: 90_000 });
            if (buf && buf.length > 1000) audioPayload = buf;
          } catch (_) {}
          const ttMeta = {
            title: data.title || "TikTok",
            artist: data.author || data.author_name || data.nickname,
            thumbnail: thumb,
            lyrics_embedded: Boolean(data.lyrics_embedded || data.tags_embedded || data.music_info?.lyrics_embedded),
            sourceUrl: url,
          };
          const taggedTt = Buffer.isBuffer(audioPayload)
            ? await prepareTaggedSong(audioPayload, ttMeta)
            : null;
          await sock.sendMessage(
            from,
            buildSongAudioMessage(taggedTt ? taggedTt.buffer : audioPayload, ttMeta),
            { quoted: msg }
          );
        } else {
          // 1) Como el bot de María: mandar por URL, que WhatsApp lo baje
          //    directo (evita el 403 de TikTok a IPs de VPS).
          try {
            await sock.sendMessage(
              from,
              { video: { url: mediaUrl }, caption, mimetype: "video/mp4" },
              { quoted: msg }
            );
          } catch (e) {
            console.warn(`[tt] envío por URL falló, se normaliza:`, e.message);
            const buffer = await downloadAndNormalizeVideo(
              mediaUrl,
              "https://www.tiktok.com/"
            );
            await sock.sendMessage(
              from,
              { video: buffer, caption, mimetype: "video/mp4" },
              { quoted: msg }
            );
          }
        }
        if (react) await react("✅");
        return;
      }

      // ── Búsqueda por texto ──────────────────────────────────────────────
      const results = await searchTiktok(query);
      if (!results.length) {
        if (react) await react("❌");
        return reply({
          text: `❄️ No se encontraron resultados para: *${query}*`,
        });
      }

      if (isMp3) {
        const first = results[0];
        const link =
          first.url ||
          first.dl ||
          (first.id && first.author?.unique_id
            ? `https://www.tiktok.com/@${first.author.unique_id}/video/${first.id}`
            : null);
        if (!link) throw new Error("El resultado de búsqueda no trae enlace.");
        const { data, mediaUrl } = await downloadByUrl(link, true);
        const thumb = data.thumbnail || first.thumbnail || first.cover;
        // v2.6.147 · Un solo mensaje: el audio con su tarjeta.
        await sock.sendMessage(
          from,
          buildSongAudioMessage(
            { url: mediaUrl },
            {
              title: data.title || first.title || "TikTok",
              artist: data.author || first.author?.nickname || first.author?.unique_id,
              thumbnail: thumb,
              sourceUrl: link,
            }
          ),
          { quoted: msg }
        );
      } else {
        let enviados = 0;
        for (const item of results.slice(0, 5)) {
          try {
            const mediaUrl = pickDlUrl(item) || item.dl || item.video || item.url;
            if (!mediaUrl || !/\.(mp4|webm)/i.test(mediaUrl) && !/tiktok|cdn/i.test(mediaUrl)) {
              // Si no es link directo de media, intentar descargar el video completo
              const link =
                item.url ||
                (item.id && item.author?.unique_id
                  ? `https://www.tiktok.com/@${item.author.unique_id}/video/${item.id}`
                  : null);
              if (!link) continue;
              const { mediaUrl: mu } = await downloadByUrl(link, false);
              const caption = enviados === 0 ? buildCaption(item) : undefined;
              try {
                await sock.sendMessage(
                  from,
                  { video: { url: mu }, caption, mimetype: "video/mp4" },
                  { quoted: msg }
                );
              } catch (e) {
                console.warn(`[tt search] envío por URL falló, se normaliza:`, e.message);
                const buffer = await downloadAndNormalizeVideo(mu, "https://www.tiktok.com/");
                await sock.sendMessage(
                  from,
                  { video: buffer, caption, mimetype: "video/mp4" },
                  { quoted: msg }
                );
              }
            } else {
              const caption = enviados === 0 ? buildCaption(item) : undefined;
              try {
                await sock.sendMessage(
                  from,
                  { video: { url: mediaUrl }, caption, mimetype: "video/mp4" },
                  { quoted: msg }
                );
              } catch (e) {
                console.warn(`[tt search] envío por URL falló, se normaliza:`, e.message);
                const buffer = await downloadAndNormalizeVideo(
                  mediaUrl,
                  "https://www.tiktok.com/"
                );
                await sock.sendMessage(
                  from,
                  { video: buffer, caption, mimetype: "video/mp4" },
                  { quoted: msg }
                );
              }
            }
            enviados++;
          } catch (e) {
            console.error(`[tt search] item:`, e?.message || e);
          }
        }
        if (!enviados) {
          throw new Error("No se pudieron procesar los resultados de búsqueda.");
        }
      }

      if (react) await react("✅");
    } catch (error) {
      console.error("Error en tiktok:", error);
      if (react) await react("❌");
      await reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ⚠️ ⌈ ${toSansBold("ERROR TIKTOK")} ⌋\n` +
          `${DIVIDER}\n` +
          `┊ ${String(error.message).slice(0, 250)}\n` +
          FRAME_BOTTOM,
      });
    }
  },
};
