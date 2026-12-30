// plugins/spotify.js — v2.6.179
// !spotify / !music
//
// Sin Alyacore (2026-12-21: key#1 «Key no registrada» 401 y key#2
// error interno; el error crudo llegaba al chat). Vía única:
//   1) ES-DEATH.API propia (Altare) /api/spotify: con link de track
//      resuelve el título y baja la canción; con texto busca y baja
//      (songByQuery, audio ya etiquetado con portada y letra).
//   2) Respaldo solo para texto: la cadena de !play (misma API,
//      /api/youtube/search + /api/youtube audio etiquetado).
// Error siempre corto, nunca el error crudo de la API.
// Envío igual que antes: tarjeta cover + caption y luego el audio.
// La tarjeta de !play no se toca.
const esdeath = require("../lib/esdeath");
const { buildSongAudioMessage, fetchLyrics, prepareTaggedSong } = require("../lib/songSend");
const { getBuffer } = require("../lib/getBuffer");
const {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
} = require("../lib/downloadCard");

const SPOTIFY_TRACK = /open\.spotify\.com\/track\//i;
const MUSIC_DEADLINE_MS = Number(process.env.MUSIC_DEADLINE_MS) || 150_000;
const ERROR_CORTO =
  "No pude bajar esa canción ahora mismo. Prueba con otro nombre o en un rato.";

// Dependencias inyectables (pruebas)
let deps = {
  spotify: (q) => esdeath.spotifyDownload(q),
  fetchSong: (q) => require("./play")._fetchSong(q),
  getBuffer: (url, opts) => getBuffer(url, opts),
};
function _setDeps(partial) {
  const prev = deps;
  deps = { ...deps, ...(partial || {}) };
  return () => { deps = prev; };
}

/**
 * Canción por la API propia. → { songInfo, audioUrl, buffer, trackUrl, source }
 * buffer solo viene del respaldo !play (ya bajado y validado).
 */
async function fetchMusic(query) {
  const q = String(query || "").trim();
  // 1) ES-DEATH.API /api/spotify (link o texto)
  try {
    const res = await deps.spotify(q);
    const audioUrl = res?.url || res?.dl || res?.download_url || null;
    if (audioUrl && /^https?:\/\//i.test(audioUrl)) {
      return {
        songInfo: res,
        audioUrl,
        buffer: null,
        trackUrl: SPOTIFY_TRACK.test(q) ? q : res?.sourceUrl || res?.link || null,
        source: "ES-DEATH.API",
      };
    }
    console.warn("[music] ES-DEATH.API sin link de audio");
  } catch (e) {
    console.warn("[music] ES-DEATH.API falló:", e?.message);
  }

  // 2) Respaldo texto: cadena de !play (misma API propia)
  if (!SPOTIFY_TRACK.test(q)) {
    try {
      const { buffer, meta, info } = await deps.fetchSong(q);
      if (buffer?.length) {
        return {
          songInfo: meta,
          audioUrl: null,
          buffer,
          trackUrl: info?.url || meta?.sourceUrl || null,
          source: "ES-DEATH.API",
        };
      }
    } catch (e) {
      console.warn("[music] respaldo !play falló:", e?.message);
    }
  }

  throw new Error(ERROR_CORTO);
}

module.exports = {
  name: ["spotify", "music"],
  ownerOnly: false,
  _fetchMusic: fetchMusic,
  _setDeps,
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

    if (react) { try { await react("🎵"); } catch {} }
    const step = (l) => console.log(`[music] ${l}`);

    try {
      let deadlineTimer;
      const { songInfo, audioUrl, buffer, trackUrl, source } = await Promise.race([
        fetchMusic(query),
        new Promise((_, rej) => {
          deadlineTimer = setTimeout(() => rej(new Error(ERROR_CORTO)), MUSIC_DEADLINE_MS);
        }),
      ]).finally(() => clearTimeout(deadlineTimer));
      step(`fuente=${source} buffer=${buffer ? buffer.length : 0}`);
      // Letra en paralelo a la descarga del audio
      const lyricsP = fetchLyrics({
        title: songInfo?.title || songInfo?.name,
        artist: songInfo?.artist || songInfo?.author,
      }).catch(() => null);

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
        `┊ ⚔️ API › *${source || "ES-DEATH.API"}*`,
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
      let audioPayload = buffer || { url: audioUrl };
      if (!buffer) {
        try {
          const buf = await deps.getBuffer(audioUrl, { timeoutMs: 90_000 });
          if (buf && buf.length > 1000) audioPayload = buf;
        } catch (e) {
          console.warn(`[music] buffer falló, usando URL:`, e?.message);
        }
      }

      const songMeta = { title, artist, duration, album, thumbnail: cover, lyrics_embedded: Boolean(songInfo?.lyrics_embedded || songInfo?.tags_embedded), sourceUrl: trackUrl };
      const tagged = Buffer.isBuffer(audioPayload)
        ? await prepareTaggedSong(audioPayload, songMeta, { lyricsP })
        : null;
      await sock.sendMessage(
        from,
        buildSongAudioMessage(tagged ? tagged.buffer : audioPayload, songMeta),
        { quoted: msg }
      );
      step("audio enviado");

      if (react) { try { await react("✅"); } catch {} }
    } catch (error) {
      // Solo a consola el detalle; al usuario, error corto siempre.
      console.error("[music] error:", error?.message || error);
      if (react) { try { await react("❌"); } catch {} }
      await reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ⚠️ ⌈ ${toSansBold("ERROR SPOTIFY")} ⌋\n` +
          `${DIVIDER}\n` +
          `┊ ${ERROR_CORTO}\n` +
          FRAME_BOTTOM,
      });
    }
  },
};
