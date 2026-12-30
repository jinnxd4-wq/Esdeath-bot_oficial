/**
 * plugins/lyrics.js
 * !lyrics / !letra / !letras <canción o artista - título>
 * v2.6.205 · Único !lyrics del bot (se quitó el case del switch que lo tapaba).
 * Orden: ES-DEATH.API (Altare) → LRCLIB → lyrics.ovh, todo con timeout.
 */
const axios = require("axios");

module.exports = {
  name: ["lyrics", "letra", "letras", "lyric"],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, react, usedPrefix, command } = ctx;
    const q = args.join(" ").trim();
    if (!q) {
      await reply({
        text: `❄ Uso: *${usedPrefix}${command} <artista - canción>*\nEj: *${usedPrefix}lyrics Adele - Hello*`,
      });
      return;
    }

    await react("🔍");
    try {
      // API pública simple (lyrics.ovh)
      let artist = "";
      let title = q;
      if (q.includes(" - ")) {
        const parts = q.split(" - ");
        artist = parts[0].trim();
        title = parts.slice(1).join(" - ").trim();
      } else if (q.includes(" by ")) {
        const parts = q.split(/ by /i);
        title = parts[0].trim();
        artist = (parts[1] || "").trim();
      }

      let lyricText = null;
      let via = null;
      // 1) ES-DEATH.API primero (v2.6.123): /search/lyrics (LRCLIB/Genius)
      try {
        const { fetchAlyacoreDl } = require("../lib/alyacoreDl");
        const { data, via: viaA } = await fetchAlyacoreDl("/search/lyrics", { query: q }, { timeoutMs: 30_000 });
        const txt = data?.lyrics || data?.letra || data?.text || data?.plainLyrics || null;
        if (txt) {
          lyricText = txt;
          via = viaA;
          if (data?.title) title = data.title;
          if (data?.artist) artist = data.artist;
        }
      } catch {}
      // 2) LRCLIB directo (lo que hacía el !lyrics viejo del switch), con timeout (v2.6.205)
      if (!lyricText) {
        try {
          const { data: list } = await axios.get(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { timeout: 15_000 });
          const hit = Array.isArray(list) ? list.find((x) => x && (x.plainLyrics || x.syncedLyrics)) || list[0] : null;
          if (hit) {
            let txt = hit.plainLyrics || "";
            if (!txt && hit.syncedLyrics) txt = String(hit.syncedLyrics).replace(/^\[[^\]]*\]\s?/gm, "");
            if (!txt && hit.id) {
              const { data: det } = await axios.get(`https://lrclib.net/api/get/${hit.id}`, { timeout: 15_000 });
              txt = det?.plainLyrics || String(det?.syncedLyrics || "").replace(/^\[[^\]]*\]\s?/gm, "");
            }
            if (txt) {
              lyricText = txt;
              via = "LRCLIB";
              title = hit.trackName || title;
              artist = hit.artistName || artist;
            }
          }
        } catch {}
      }
      if (!lyricText && artist && title) {
        try {
          const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
          const { data } = await axios.get(url, { timeout: 12_000 });
          if (data?.lyrics) { lyricText = data.lyrics; via = "lyrics.ovh"; }
        } catch {}
      }

      // Fallback: búsqueda genérica en lyrics.ovh suggest no siempre funciona;
      // intentamos parsear "titulo artista"
      if (!lyricText && !artist) {
        const words = q.split(/\s+/);
        if (words.length >= 2) {
          const tryArtist = words[0];
          const tryTitle = words.slice(1).join(" ");
          try {
            const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(tryArtist)}/${encodeURIComponent(tryTitle)}`;
            const { data } = await axios.get(url, { timeout: 12_000 });
            if (data?.lyrics) {
              lyricText = data.lyrics;
              via = "lyrics.ovh";
              artist = tryArtist;
              title = tryTitle;
            }
          } catch {}
        }
      }

      if (!lyricText) {
        await reply({
          text:
            `❄ No encontré la letra de *${q}*.\n` +
            `Prueba con formato: *artista - canción*`,
        });
        return;
      }

      // WhatsApp límite práctico de texto
      let body = lyricText.replace(/\r/g, "").trim();
      if (body.length > 3500) body = body.slice(0, 3490) + "\n\n…";

      await reply({
        text: `❄ *${title}*${artist ? ` — ${artist}` : ""}\n\n${body}` + (via ? `\n\n⚡ vía *${via}*` : ""),
      });
    } catch (e) {
      await reply({ text: `❄ Error buscando letra: ${String(e.message || e).slice(0, 200)}` });
    }
  },
};
