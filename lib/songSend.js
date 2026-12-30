// lib/songSend.js
// Envío de canciones con metadatos + letra (v2.6.145).
//
// Problema: el audio se enviaba solo con mimetype/fileName/ptt. WhatsApp
// ignora el fileName en la burbuja del chat y muestra el nombre genérico
// «AUD-20261218-WA0102» sin portada. La tarjeta que sí se ve es
// contextInfo.externalAdReply (título, artista y miniatura grande).
//
// Letra: API propia /search/lyrics primero (la misma que usa !lyrics),
// luego LRCLIB (gratis, sin clave) y lyrics.ovh de último respaldo.
// Se busca en paralelo a la descarga y se INCRUSTA en el archivo como
// tag ID3 USLT (con título TIT2, artista TPE1 y portada APIC), nunca
// como mensaje aparte. Si el etiquetado falla, el audio va sin tags.
const { tagMp3, isMp3Buffer, parseId3 } = require("./id3Tag");

const LYRICS_DEDICATION = "Con mucho amor, creado por Jinn ❤️";


/** Quita ruido típico de títulos de YouTube: (Official Video), [Lyrics], HD… */
function cleanSongTitle(raw) {
  let s = String(raw || "").trim();
  s = s
    .replace(/\((?:official\s*)?(?:music\s*)?(?:video|audio|lyric[s]?|visualizer|mv|hd|4k)[^)]*\)/gi, " ")
    .replace(/\[(?:official\s*)?(?:music\s*)?(?:video|audio|lyric[s]?|visualizer|mv|hd|4k)[^\]]*\]/gi, " ")
    .replace(/\b(?:official\s+(?:music\s+)?(?:video|audio)|video\s+oficial|audio\s+oficial|letra|lyrics)\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s\-–—|·]+$/g, "")
    .trim();
  return s || String(raw || "").trim();
}

/** Canal de YouTube → artista: fuera « - Topic», VEVO y «Official». */
function cleanArtist(raw) {
  const s = String(raw || "")
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .replace(/\s+Official$/i, "")
    .trim();
  return s && !/^desconocido$/i.test(s) ? s : "";
}

/**
 * Separa artista/título. Si el título ya trae «Artista - Canción» se
 * respeta; si no, el artista sale del canal/fuente.
 * → { artist, title }
 */
function parseArtistTitle(rawTitle, rawArtist) {
  const cleaned = cleanSongTitle(rawTitle) || "Audio";
  const artistHint = cleanArtist(rawArtist);
  const m = cleaned.match(/^(.{1,60}?)\s+[-–—]\s+(.{1,120})$/);
  if (m) {
    return { artist: cleanArtist(m[1]) || artistHint, title: m[2].trim() };
  }
  return { artist: artistHint, title: cleaned };
}

/** Nombre de archivo seguro: «Artista - Título.mp3» (máx. ~90 chars). */
function songFileName(meta, ext = "mp3") {
  const { artist, title } = parseArtistTitle(meta?.title, meta?.artist);
  const base = (artist ? `${artist} - ${title}` : title)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 90)
    .replace(/[\s.]+$/g, "");
  return `${base || "audio"}.${String(ext || "mp3").replace(/^\./, "")}`;
}

/** Portada: la de la cadena o, con ID de YouTube, la miniatura oficial. */
function songThumbnail(meta) {
  if (meta?.thumbnail && /^https?:\/\//i.test(meta.thumbnail)) return meta.thumbnail;
  const id =
    meta?.videoId ||
    String(meta?.sourceUrl || meta?.url || "").match(
      /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/
    )?.[1];
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

/**
 * contextInfo con la tarjeta de la canción: es lo que hace que WhatsApp
 * muestre portada + título en vez de «AUD-…» pelado.
 */
/** sourceUrl de la tarjeta: solo YouTube válido. Una URL de CDN/audio
 *  (Permafrost, tmpfiles, googlevideo) en sourceUrl puede hacer que
 *  WhatsApp descarte el mensaje en silencio (v2.6.152). */
function youtubeSourceUrl(meta) {
  const raw = meta?.sourceUrl || meta?.url || "";
  const m = String(raw).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (m) return `https://youtu.be/${m[1]}`;
  const id = meta?.videoId;
  return id && /^[\w-]{6,}$/.test(id) ? `https://youtu.be/${id}` : null;
}

/** Duración a segundos: "3:33", 213, "213" o estimación 128k. */
function parseDurationSeconds(meta, buffer) {
  const d = meta?.duration;
  if (typeof d === "number" && d > 0) return Math.round(d);
  const m = String(d || "").trim().match(/^(?:(\d+):)?([0-5]?\d):([0-5]\d)$/);
  if (m) return (+(m[1]||0))*3600 + (+m[2])*60 + (+m[3]);
  if (/^\d+$/.test(String(d||"").trim())) return +String(d).trim();
  if (Buffer.isBuffer(buffer) && buffer.length > 10000) return Math.max(1, Math.round(buffer.length*8/128000));
  return null;
}

function buildSongContextInfo(meta, { variant = "main" } = {}) {
  const { artist, title } = parseArtistTitle(meta?.title, meta?.artist);
  const thumb = songThumbnail(meta);
  const cover = meta?.coverBuffer || meta?.thumbnailBuffer;
  const bodyParts = [artist, meta?.duration ? `⏳ ${meta.duration}` : null].filter(Boolean);
  const sourceUrl = youtubeSourceUrl(meta);
  return {
    externalAdReply: {
      title: title.slice(0, 80),
      body: (bodyParts.join(" · ") || "Esdeath · Música").slice(0, 80),
      // Miniatura en bytes como la tarjeta de marca de main.js, que sí
      // se entrega. v2.6.153: sin thumbnailUrl y sin portada grande,
      // igual que la marca; la mezcla bytes+URL+large sobre un
      // audioMessage es la diferencia frente a todo lo que sí llega.
      ...((variant === "url" || variant === "classic") && thumb
        ? { thumbnailUrl: thumb }
        : Buffer.isBuffer(cover) && cover.length > 100 ? { thumbnail: cover } : {}),
      mediaType: 1,
      renderLargerThumbnail: variant === "url" || variant === "classic",
      showAdAttribution: false,
      ...(variant !== "alt" && sourceUrl ? { sourceUrl } : {}),
    },
  };
}

/**
 * Payload de audio listo para sock.sendMessage: buffer o {url}, mimetype,
 * fileName «Artista - Título.ext» y la tarjeta con portada.
 */
function buildSongAudioMessage(audio, meta, { mimetype = "audio/mpeg", ext = "mp3", variant = "main" } = {}) {
  // v2.6.155: seconds explícitos. Sin seconds, el fork calcula duración
  // Y waveform (getAudioData) y mete waveform aunque ptt=false; un
  // waveform en audio no-ptt es sospechoso de descarte silencioso.
  // Con seconds, el fork no calcula waveform. Variante "simple": el
  // payload mínimo que funciona en otros bots, sin tarjeta ni fileName
  // (fileName ni existe en AudioMessage: el proto lo descarta).
  const seconds = parseDurationSeconds(meta, Buffer.isBuffer(audio) ? audio : null);
  if (variant === "classic") {
    // v2.6.156: payload EXACTO de la tarjeta original (v2.6.145), el
    // que Jinn dice que antes salía rápido: thumbnailUrl grande,
    // mediaType 1, sourceUrl YouTube, fileName y SIN seconds (el fork
    // calcula duración/waveform como antes). Las variantes con seconds
    // + tarjeta no acusaron en vivo; el simple con seconds sí llegó.
    return {
      audio, mimetype, fileName: songFileName(meta, ext), ptt: false,
      contextInfo: buildSongContextInfo(meta, { variant: "classic" }),
    };
  }
  if (variant === "simple") {
    return { audio, mimetype, ptt: false, ...(seconds ? { seconds } : {}) };
  }
  return {
    audio,
    mimetype,
    fileName: songFileName(meta, ext),
    ptt: false,
    ...(seconds ? { seconds } : {}),
    // v2.6.153: fuera jpegThumbnail de nivel superior. Ese campo es de
    // image/video/document; en audioMessage no existe en el proto y
    // Baileys lo serializa como campo desconocido. La portada va solo
    // en externalAdReply.thumbnail, como la tarjeta de marca.
    contextInfo: buildSongContextInfo(meta, { variant }),
  };
}

/**
 * Respaldo v2.6.153 si WhatsApp no confirma el audio: el mismo MP3
 * como documento, que sí admite jpegThumbnail + caption, manteniendo
 * la tarjeta externalAdReply. Se reproduce igual desde el chat.
 */
function buildSongDocumentMessage(audio, meta, { mimetype = "audio/mpeg", ext = "mp3", jpegThumbnail = true } = {}) {
  const cover = meta?.coverBuffer || meta?.thumbnailBuffer;
  const { artist, title } = parseArtistTitle(meta?.title, meta?.artist);
  return {
    document: audio,
    mimetype,
    fileName: songFileName(meta, ext),
    caption: `🎵 *${title}*${artist ? `\n👤 ${artist}` : ""}`,
    ...(jpegThumbnail && Buffer.isBuffer(cover) && cover.length > 100 ? { jpegThumbnail: cover } : {}),
    contextInfo: buildSongContextInfo(meta, { variant: "alt" }),
  };
}

/** Portada reducida para la tarjeta: JPEG ≤320px, como una miniatura real. */
async function shrinkCover(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length <= 100) return buffer || null;
  try {
    const sharp = require("sharp");
    const out = await sharp(buffer, { failOn: "none" })
      .rotate()
      .resize(320, 320, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 70 })
      .toBuffer();
    return out.length > 100 ? out : buffer;
  } catch {
    return buffer;
  }
}

// ── Letra ────────────────────────────────────────────────────────────────────

/** Letra sincronizada LRC → texto plano (fuera los [mm:ss.xx]). */
function stripLrc(synced) {
  return String(synced || "")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*)+/, "").trimEnd())
    .filter((l, i, a) => l.trim() || (i > 0 && a[i - 1].trim()))
    .join("\n")
    .trim();
}

function pickPlainLyrics(data) {
  if (!data) return null;
  const plain = data.plainLyrics || data.lyrics || data.letra || data.text || null;
  if (plain && String(plain).trim()) return String(plain).trim();
  if (data.syncedLyrics) {
    const stripped = stripLrc(data.syncedLyrics);
    if (stripped) return stripped;
  }
  return null;
}

async function fetchJson(fetchImpl, url, timeoutMs = 12_000) {
  const res = await fetchImpl(url, {
    headers: { accept: "application/json", "user-agent": "EsdeathBot (WhatsApp)" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Busca la letra: API propia → LRCLIB get → LRCLIB search → lyrics.ovh.
 * deps inyectables para pruebas: { fetchImpl, fetchOwn }.
 * → { text, title, artist, via } | null (nunca lanza)
 */
async function fetchLyrics(meta, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const { artist, title } = parseArtistTitle(meta?.title, meta?.artist);
  const query = [artist, title].filter(Boolean).join(" - ") || title;
  if (!title || title === "Audio") return null;

  // 1) API propia (ES-DEATH.API /search/lyrics, la misma de !lyrics)
  try {
    const fetchOwn =
      deps.fetchOwn ||
      (async (q) => {
        const { fetchAlyacoreDl } = require("./alyacoreDl");
        return fetchAlyacoreDl("/search/lyrics", { query: q }, { timeoutMs: 15_000 });
      });
    const { data, via } = await fetchOwn(query);
    const text = pickPlainLyrics(data);
    if (text) {
      return { text, title: data?.title || title, artist: data?.artist || artist, via: via || "ES-DEATH.API" };
    }
  } catch {}

  // 2) LRCLIB exacto (gratis, sin clave)
  if (artist) {
    try {
      const qs = new URLSearchParams({ artist_name: artist, track_name: title });
      const data = await fetchJson(fetchImpl, `https://lrclib.net/api/get?${qs}`);
      const text = pickPlainLyrics(data);
      if (text) return { text, title: data.trackName || title, artist: data.artistName || artist, via: "LRCLIB" };
    } catch {}
  }

  // 3) LRCLIB búsqueda
  try {
    const qs = new URLSearchParams({ q: query });
    const list = await fetchJson(fetchImpl, `https://lrclib.net/api/search?${qs}`);
    if (Array.isArray(list)) {
      for (const item of list.slice(0, 5)) {
        const text = pickPlainLyrics(item);
        if (text) return { text, title: item.trackName || title, artist: item.artistName || artist, via: "LRCLIB" };
      }
    }
  } catch {}

  // 4) lyrics.ovh (respaldo histórico de !lyrics)
  if (artist) {
    try {
      const data = await fetchJson(
        fetchImpl,
        `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`
      );
      const text = pickPlainLyrics(data);
      if (text) return { text, title, artist, via: "lyrics.ovh" };
    } catch {}
  }

  return null;
}

/** Descarga la portada y valida que sea JPEG/PNG de verdad. */
async function fetchCover(meta, fetchImpl) {
  const url = songThumbnail(meta);
  if (!url) return null;
  try {
    const res = await fetchImpl(url, {
      headers: { "user-agent": "EsdeathBot (WhatsApp)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8) return { buffer: buf, mime: "image/jpeg" };
    if (buf.toString("latin1", 1, 4) === "PNG") return { buffer: buf, mime: "image/png" };
    return null;
  } catch {
    return null;
  }
}

/**
 * Incrusta título/artista/portada/letra (ID3) en el buffer ya descargado.
 * La letra llega como promesa buscada en paralelo a la descarga; se le da
 * una gracia corta (graceMs) para no retrasar el envío: si no llegó, el
 * archivo va con título/artista/portada y sin USLT. Solo MP3: m4a/ogg
 * viajan sin etiquetar (ID3 los corrompería). Nunca lanza.
 * → { buffer, tagged, frames, hasLyrics, hasCover }
 */
async function prepareTaggedSong(buffer, meta, opts = {}) {
  const untouched = { buffer, tagged: false, frames: [], hasLyrics: false, hasCover: false };
  try {
    if (!isMp3Buffer(buffer)) return untouched;
    // v2.6.146 · La API ya entrega el MP3 etiquetado (lyrics_embedded):
    // no re-etiquetar, solo la tarjeta externalAdReply al enviar. También
    // se detecta por la dedicatoria en el USLT si el flag se perdió.
    const existing = parseId3(buffer);
    if (
      meta?.lyrics_embedded || meta?.tags_embedded || meta?.lyricsEmbedded ||
      existing?.lyrics?.startsWith(LYRICS_DEDICATION)
    ) {
      console.log("[song] ya etiquetado por la API, sin re-etiquetar");
      // v2.6.157: skipCover evita bajar la portada solo para la
      // tarjeta (la clásica usa thumbnailUrl); el MP3 ya la lleva
      // dentro (APIC). Envío más rápido.
      const cover = opts.skipCover ? null : await fetchCover(meta, opts.fetchImpl || fetch).catch(() => null);
      return {
        buffer,
        tagged: true,
        alreadyTagged: true,
        coverBuffer: await shrinkCover(cover?.buffer),
        frames: ["TIT2", "TPE1", "APIC", "USLT"],
        hasLyrics: Boolean(existing?.lyrics && existing.lyrics.length > LYRICS_DEDICATION.length + 2),
        hasCover: (existing?.coverBytes || 0) > 0,
      };
    }
    const fetchImpl = opts.fetchImpl || fetch;
    const graceMs = opts.graceMs ?? 6_000;
    const { artist, title } = parseArtistTitle(meta?.title, meta?.artist);

    const lyricsP = opts.lyricsP
      ? Promise.race([
          Promise.resolve(opts.lyricsP).catch(() => null),
          new Promise((r) => setTimeout(() => r(null), graceMs)),
        ])
      : Promise.resolve(opts.lyrics || null);
    const coverP = opts.skipCover
      ? Promise.resolve(null)
      : opts.coverBuffer
        ? Promise.resolve({ buffer: opts.coverBuffer, mime: opts.coverMime || "image/jpeg" })
        : fetchCover(meta, fetchImpl);

    const [found, cover] = await Promise.all([lyricsP, coverP]);
    const rawLyrics = typeof found === "string" ? found : found?.text || null;
    // Dedicatoria de Jinn al principio del USLT, con o sin letra.
    const lyricsText = rawLyrics
      ? `${LYRICS_DEDICATION}\n\n${rawLyrics.trim()}`
      : LYRICS_DEDICATION;

    const out = tagMp3(buffer, {
      title,
      artist,
      album: meta?.album,
      lyrics: lyricsText,
      cover: cover?.buffer,
      coverMime: cover?.mime,
    });
    if (out.tagged) {
      console.log(
        `[song] ID3 incrustado: ${out.frames.join("+")}${lyricsText ? ` (letra ${lyricsText.length} chars)` : " (sin letra)"}`
      );
    }
    return {
      buffer: out.buffer,
      coverBuffer: await shrinkCover(cover?.buffer),
      tagged: out.tagged,
      frames: out.frames,
      hasLyrics: Boolean(rawLyrics && out.frames.includes("USLT")),
      hasCover: out.frames.includes("APIC"),
    };
  } catch (e) {
    console.warn(`[song] etiquetado falló, audio sin tags:`, e?.message || e);
    return untouched;
  }
}

module.exports = {
  cleanSongTitle,
  cleanArtist,
  parseArtistTitle,
  songFileName,
  songThumbnail,
  buildSongContextInfo,
  parseDurationSeconds,
  youtubeSourceUrl,
  buildSongAudioMessage,
  buildSongDocumentMessage,
  shrinkCover,
  stripLrc,
  fetchLyrics,
  prepareTaggedSong,
  LYRICS_DEDICATION,
};
