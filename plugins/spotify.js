// plugins/spotify.js
// !spotify / !music
//
// Estilo Esdeath + fallback Esdeath API
// Único mensaje de info = cover + caption, luego solo el audio
const esdeath = require("../lib/esdeath");
const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
const { getBuffer } = require("../lib/getBuffer");
const {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
} = require("../lib/downloadCard");

const SPOTIFY_TRACK = /open\.spotify\.com\/track\//i;

async function fetchSpotify(query) {
  // 1) Alyacore (URL de track)
  if (SPOTIFY_TRACK.test(query)) {
    try {
      const { data } = await fetchAlyacoreDl("/dl/spotify", { url: query });
      const audioUrl = pickDlUrl(data);
      if (audioUrl) {
        return {
          songInfo: data,
          audioUrl,
          trackUrl: query,
          source: "Alyacore",
        };
      }
    } catch (e) {
      console.warn(`[spotify] Alyacore:`, e.message);
    }
    try {
      const { data } = await fetchAlyacoreDl("/dl/spotifyv2", { url: query });
      const audioUrl = pickDlUrl(data);
      if (audioUrl) {
        return {
          songInfo: data,
          audioUrl,
          trackUrl: query,
          source: "Alyacore-v2",
        };
      }
    } catch (e) {
      console.warn(`[spotify] Alyacore v2:`, e.message);
    }
  }

  // 2) OptiShield respaldo
  if (SPOTIFY_TRACK.test(query)) {
    try {
      const { optiDownloadFirst } = require("../lib/optiDl");
      const hit = await optiDownloadFirst([
        { name: "spotify-o", params: { url: query } },
        { name: "spotifydl", params: { url: query } },
        { name: "spotifydl2", params: { url: query } },
      ]);
      return {
        songInfo: hit.meta.raw || { title: hit.meta.title, thumbnail: hit.meta.thumbnail },
        audioUrl: hit.url,
        trackUrl: query,
        source: hit.source,
      };
    } catch (e) {
      console.warn(`[spotify] OptiShield:`, e.message);
    }
  }

  if (SPOTIFY_TRACK.test(query)) {
    try {
      const res = await esdeath.spotifyDownload(query);
      const audioUrl = res.url || res.dl || res.download_url;
      if (audioUrl) {
        return {
          songInfo: res,
          audioUrl,
          trackUrl: query,
          source: "Esdeath",
        };
      }
    } catch (e) {
      console.warn(`[spotify] Esdeath:`, e.message);
    }
  }

  let songInfo = null;
  let audioUrl = null;
  let trackUrl = query;

  if (SPOTIFY_TRACK.test(query)) {
    try {
      const { data } = await fetchAlyacoreDl("/dl/spotify", { url: query });
      songInfo = data;
      audioUrl = pickDlUrl(data);
    } catch (_) {}
    if (!audioUrl) {
      const { data } = await fetchAlyacoreDl("/dl/spotifyplay", { query });
      songInfo = data;
      audioUrl = pickDlUrl(data);
    }
  } else {
    const { data, raw } = await fetchAlyacoreDl("/dl/spotifyplay", { query });
    songInfo = data;
    audioUrl = pickDlUrl(data);
    if (!audioUrl) {
      throw new Error(`No se encontró audio. ${String(raw).slice(0, 200)}`);
    }
    trackUrl = data.url || data.link || query;
  }

  if (!audioUrl) throw new Error("No se pudo obtener el enlace de audio.");
  return { songInfo, audioUrl, trackUrl, source: "Alyacore" };
}

module.exports = {
  name: ["spotify", "music"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const query = args.join(" ").trim();
    if (!query) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("SPOTIFY")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa un nombre o enlace de Spotify.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} <nombre o link>\`\n` +
          FRAME_BOTTOM,
      });
    }

    if (react) await react("🎵");

    try {
      const { songInfo, audioUrl, trackUrl, source } = await fetchSpotify(query);
      console.log(`[spotify] fuente: ${source}`);

      const title = songInfo?.title || songInfo?.name || "Canción de Spotify";
      const artist = songInfo?.artist || songInfo?.author || "Desconocido";
      const album = songInfo?.album || "";
      const publish = songInfo?.publish || songInfo?.year || songInfo?.date || "";
      const duration =
        !songInfo?.duration || String(songInfo.duration).includes("NaN")
          ? ""
          : songInfo.duration;
      const cover =
        songInfo?.image ||
        songInfo?.cover ||
        songInfo?.coverHd ||
        songInfo?.thumbnail ||
        null;

      const caption = [
        FRAME_TOP,
        `┊ ❄️ ⌈ ${toSansBold("SPOTIFY")} ⌋ ⚔`,
        DIVIDER,
        `┊ 🎵 *${title}*`,
        `┊ 🎤 Artista › ${artist}`,
        album ? `┊ 💿 Álbum › ${album}` : null,
        publish ? `┊ 📅 Fecha › ${publish}` : null,
        duration ? `┊ ⏳ Duración › ${duration}` : null,
        trackUrl ? `┊ 🔗 ${trackUrl}` : null,
        DIVIDER,
        `┊ 🎧 *Descargando audio…*`,
        `┊ ⚔️ API › *${source || "Esdeath"}*`,
        FRAME_BOTTOM,
      ]
        .filter(Boolean)
        .join("\n");

      // Único mensaje de info (cover + caption)
      if (cover) {
        try {
          await sock.sendMessage(
            from,
            { image: { url: cover }, caption },
            { quoted: msg }
          );
        } catch (_) {
          // Si el cover falla, no mandamos texto extra; seguimos al audio
        }
      }

      // Buffer para que se reproduzca siempre
      let audioPayload = { url: audioUrl };
      try {
        const buf = await getBuffer(audioUrl, { timeoutMs: 90_000 });
        if (buf && buf.length > 1000) audioPayload = buf;
      } catch (e) {
        console.warn(`[spotify] buffer falló, usando URL:`, e?.message);
      }

      await sock.sendMessage(
        from,
        {
          audio: audioPayload,
          mimetype: "audio/mpeg",
          fileName: `${artist} - ${title}.mp3`.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80),
          ptt: false,
        },
        { quoted: msg }
      );

      if (react) await react("✅");
    } catch (error) {
      console.error("Error en spotify:", error);
      if (react) await react("❌");
      await reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ⚠️ ⌈ ${toSansBold("ERROR SPOTIFY")} ⌋\n` +
          `${DIVIDER}\n` +
          `┊ ${String(error.message).slice(0, 250)}\n` +
          FRAME_BOTTOM,
      });
    }
  },
};
