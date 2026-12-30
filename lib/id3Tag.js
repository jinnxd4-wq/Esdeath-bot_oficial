// lib/id3Tag.js
// Escritor ID3v2.4 mínimo (v2.6.145): TIT2 título, TPE1 artista,
// APIC portada y USLT letra, incrustados en el MP3 ya descargado.
// Sin dependencias nuevas (no había node-id3 en el proyecto) y sin
// tocar el audio: solo se antepone el bloque de tags, quitando el
// ID3v2 anterior si lo había para no duplicar.
// Solo MP3: si el buffer es m4a/ogg se devuelve tal cual (etiquetar
// un contenedor MP4 con ID3 lo corrompería).

function isMp3Buffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length > 100 &&
    ((buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) || // "ID3"
      (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) // frame sync MPEG
  );
}

/** Quita un bloque ID3v2 existente del principio, si lo hay. */
function stripId3v2(buf) {
  if (buf.length >= 10 && buf.toString("latin1", 0, 3) === "ID3") {
    const size =
      ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    const footer = buf[5] & 0x10 ? 10 : 0;
    const total = 10 + size + footer;
    if (total < buf.length) return buf.subarray(total);
  }
  return buf;
}

function synchsafe(n) {
  return Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}

/** Frame ID3v2.4: ID + tamaño synchsafe + flags 0 + payload. */
function frame(id, payload) {
  return Buffer.concat([Buffer.from(id, "latin1"), synchsafe(payload.length), Buffer.from([0, 0]), payload]);
}

/** Frame de texto UTF-8 (encoding 3, válido en v2.4). */
function textFrame(id, text) {
  return frame(id, Buffer.concat([Buffer.from([3]), Buffer.from(String(text), "utf8")]));
}

/** USLT: encoding UTF-8 + idioma + descripción vacía + letra completa. */
function lyricsFrame(lyrics, lang = "spa") {
  return frame(
    "USLT",
    Buffer.concat([
      Buffer.from([3]),
      Buffer.from(lang.slice(0, 3).padEnd(3, " "), "latin1"),
      Buffer.from([0]), // descripción vacía
      Buffer.from(String(lyrics), "utf8"),
    ])
  );
}

/** APIC: encoding 0 + mime + tipo 3 (portada frontal) + descripción vacía + imagen. */
function coverFrame(image, mime = "image/jpeg") {
  return frame(
    "APIC",
    Buffer.concat([
      Buffer.from([0]),
      Buffer.from(mime, "latin1"),
      Buffer.from([0, 3, 0]),
      image,
    ])
  );
}

/**
 * Etiqueta un MP3. tags: { title, artist, album, lyrics, cover, coverMime }
 * Devuelve { buffer, tagged, frames:[ids] }. Si no es MP3 o no hay tags
 * que poner, devuelve el buffer original con tagged:false. Nunca lanza
 * por contenido: ante cualquier duda, audio sin etiquetar.
 */
function tagMp3(buffer, tags = {}) {
  try {
    if (!isMp3Buffer(buffer)) return { buffer, tagged: false, frames: [] };
    const frames = [];
    if (tags.title) frames.push(textFrame("TIT2", tags.title));
    if (tags.artist) frames.push(textFrame("TPE1", tags.artist));
    if (tags.album) frames.push(textFrame("TALB", tags.album));
    if (tags.cover && Buffer.isBuffer(tags.cover) && tags.cover.length > 100) {
      frames.push(coverFrame(tags.cover, tags.coverMime || "image/jpeg"));
    }
    if (tags.lyrics && String(tags.lyrics).trim()) {
      frames.push(lyricsFrame(String(tags.lyrics).trim(), tags.lang || "spa"));
    }
    if (!frames.length) return { buffer, tagged: false, frames: [] };

    const body = Buffer.concat(frames);
    const header = Buffer.concat([
      Buffer.from("ID3", "latin1"),
      Buffer.from([4, 0, 0]), // v2.4.0, sin flags
      synchsafe(body.length),
    ]);
    return {
      buffer: Buffer.concat([header, body, stripId3v2(buffer)]),
      tagged: true,
      frames: frames.map((f) => f.toString("latin1", 0, 4)),
    };
  } catch {
    return { buffer, tagged: false, frames: [] };
  }
}

/**
 * Parser mínimo para verificar tags (pruebas y diagnóstico).
 * → { title, artist, album, lyrics, coverBytes, coverMime } | null
 */
function parseId3(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 10 || buffer.toString("latin1", 0, 3) !== "ID3") {
    return null;
  }
  const size =
    ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f);
  const end = Math.min(buffer.length, 10 + size);
  const out = { title: null, artist: null, album: null, lyrics: null, coverBytes: 0, coverMime: null };
  let off = 10;
  while (off + 10 <= end) {
    const id = buffer.toString("latin1", off, off + 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const fsize =
      ((buffer[off + 4] & 0x7f) << 21) |
      ((buffer[off + 5] & 0x7f) << 14) |
      ((buffer[off + 6] & 0x7f) << 7) |
      (buffer[off + 7] & 0x7f);
    const payload = buffer.subarray(off + 10, Math.min(end, off + 10 + fsize));
    if (id === "TIT2" || id === "TPE1" || id === "TALB") {
      const text = payload.subarray(1).toString("utf8").replace(/\0+$/g, "");
      if (id === "TIT2") out.title = text;
      if (id === "TPE1") out.artist = text;
      if (id === "TALB") out.album = text;
    } else if (id === "USLT") {
      // encoding(1) + idioma(3) + descripción\0 + letra
      const descEnd = payload.indexOf(0, 4);
      out.lyrics = payload.subarray(descEnd + 1).toString("utf8");
    } else if (id === "APIC") {
      const mimeEnd = payload.indexOf(0, 1);
      out.coverMime = payload.subarray(1, mimeEnd).toString("latin1");
      const descEnd = payload.indexOf(0, mimeEnd + 2);
      out.coverBytes = payload.length - (descEnd + 1);
    }
    off += 10 + fsize;
  }
  return out;
}

module.exports = { isMp3Buffer, stripId3v2, tagMp3, parseId3 };
