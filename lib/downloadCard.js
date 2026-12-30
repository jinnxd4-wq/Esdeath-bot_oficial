// lib/downloadCard.js
// Estilo unificado "Esdeath" — hielo imperial, marco militar y tipografía
// Sans-Bold. Usado por todos los comandos de descarga y mensajes de error/uso.
//
// Tema visual:
//   • Marcos con bordes de hielo (▛ / ▙ + ❄)
//   • Separadores de escarcha
//   • Encabezados con ⚔ / ❄️ / 🧊
//   • Tipografía toSansBold para títulos importantes

function toSansBold(str) {
  return String(str).replace(/[A-Za-z0-9]/g, (c) => {
    const code = c.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d5d4 + (code - 65));
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d5ee + (code - 97));
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ec + (code - 48));
    return c;
  });
}

const FRAME_TOP    = "▛▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▜";
const FRAME_BOTTOM = "▙▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▟";
const DIVIDER      = "┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄";
const SNOW_LINE    = "❄ ─── ⚔ ─── ❄";
const ICE_SEP      = "┊ ❄️ · · · · · · · · · · ❄️";

function truncate(str, max = 58) {
  const s = String(str ?? "");
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}

/**
 * Sanea un mensaje de error antes de mostrarlo al usuario (v2.6.67).
 * Nunca deja pasar: volcados JSON/objetos de petición (la captura de
 * !mp4 mostraba {"protocol":...,"host":...}), URLs con query, tokens
 * largos (posibles claves) ni códigos ANSI. Los fallos conocidos se
 * traducen a texto claro.
 */
function sanitizeErrorText(text, maxLen = 200) {
  const original = String(text ?? "");
  if (/HPE_HEADER_OVERFLOW|header overflow/i.test(original)) {
    return "YouTube rechazó la búsqueda (respuesta con cabeceras enormes)";
  }
  let s = original.replace(/\[[0-9;]*m/g, " ");
  // Bloques JSON {…} / […] (varias pasadas por anidamiento)
  for (let i = 0; i < 3; i++) {
    const next = s.replace(/\{[^{}]*\}/g, " ").replace(/\[[^\[\]]*\]/g, " ");
    if (next === s) break;
    s = next;
  }
  // Restos tipo "clave": valor sueltos
  s = s.replace(/"[^"]{1,40}"\s*:\s*("[^"]*"|[\d.]+|true|false|null)/g, " ");
  s = s.replace(/https?:\/\/\S+/gi, " ");
  s = s.replace(/[A-Za-z0-9_-]{24,}/g, "…");
  s = s.replace(/[{}\[\]"\\]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  if (/parse error/i.test(s)) s = s.replace(/parse error:?/i, "error de red:");
  if (/the operation was aborted|aborterror/i.test(s)) s = "la petición tardó demasiado (timeout)";
  if (!s) s = "Error desconocido";
  return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + "…" : s;
}

/**
 * Tarjeta de éxito de descarga (si se necesita texto aparte).
 */
function buildDownloadCard(kind, fields) {
  const isAudio = kind === "audio";
  const headerEmoji = isAudio ? "🎧" : "🎬";
  const headerLabel = isAudio ? "AUDIO LISTO" : "VIDEO LISTO";
  const titleEmoji  = isAudio ? "🎵" : "🎞️";
  const formatEmoji = isAudio ? "💽" : "📼";
  const apiName = fields.apiName || "Esdeath";

  const lines = [
    FRAME_TOP,
    `┊ ${headerEmoji} ⌈ ${toSansBold(headerLabel)} ⌋`,
    DIVIDER,
    `┊ ${titleEmoji} *Título:* ${truncate(fields.title || (isAudio ? "Audio" : "Video"))}`,
  ];

  if (fields.duracionTexto) {
    lines.push(`┊ ⏳ *Duración:* ${fields.duracionTexto}`);
  }
  if (fields.channel) {
    lines.push(`┊ 📡 *Canal:* ${truncate(fields.channel, 40)}`);
  }

  lines.push(
    `┊ ${formatEmoji} *Formato:* ${fields.format || (isAudio ? "mp3" : "mp4")}${fields.quality ? ` (${fields.quality})` : ""}`,
    DIVIDER,
    `┊ ⚔️ *Fuente:* ${toSansBold(apiName)}`,
    FRAME_BOTTOM
  );

  return lines.join("\n");
}

/**
 * Caption de preview (imagen + metadata) — estilo Esdeath.
 * ÚNICO mensaje de información antes de enviar el media.
 * Sin texto intermedio extra: solo esta tarjeta + el media.
 */
function buildPreviewCaption(kind, info, opts = {}) {
  const isAudio = kind === "audio";
  const header = isAudio ? "AUDIO · YOUTUBE" : "VIDEO · YOUTUBE";
  // v2.6.147 · La misma tarjeta sirve de caption FINAL del media
  // (waiting:false): en vez de «Descargando…» lleva la vía usada, y
  // así no hace falta un mensaje previo con los mismos datos.
  const waitMsg = opts.waiting === false
    ? `⚡ vía *${opts.source || "ES-DEATH.API"}*`
    : isAudio
      ? "🎧 *Descargando audio…*"
      : "🎬 *Descargando video…*";

  const vistasNum = Number(info.views);
  const vistas = Number.isFinite(vistasNum) && vistasNum > 0 ? vistasNum.toLocaleString("es-ES") : "—";

  const lines = [
    FRAME_TOP,
    `┊ ❄️ ⌈ ${toSansBold(header)} ⌋ ⚔`,
    DIVIDER,
    `┊ 📌 *${truncate(info.title || (isAudio ? "Audio" : "Video"), 52)}*`,
    `┊ 📡 Canal › ${truncate(info.channel || "Desconocido", 36)}`,
    `┊ ⏳ Duración › ${info.duration || "—"}`,
    `┊ 👁 Vistas › ${vistas}`,
  ];

  if (info.url) {
    lines.push(`┊ 🔗 ${info.url}`);
  }

  lines.push(
    DIVIDER,
    `┊ ${waitMsg}`,
    `┊ ⚔️ ${toSansBold("ESDEATH")} · Imperial Ice`,
    FRAME_BOTTOM
  );

  return lines.join("\n");
}

/**
 * Tarjeta completa como caption del ÚNICO mensaje final (v2.6.147):
 * mismos datos que la antigua vista previa, sin «Descargando…» y con
 * la vía que resolvió la descarga.
 */
function buildFinalCaption(kind, info, source) {
  return buildPreviewCaption(kind, info, { waiting: false, source });
}

/**
 * Caption corto al enviar el media final: indica qué API resolvió la descarga.
 */
function buildSourceCaption(source) {
  const name = String(source || "Esdeath").trim() || "Esdeath";
  return `⚔️ API › *${name}*`;
}

/**
 * Mensaje de uso incorrecto.
 */
function buildUsageCard(kind, { usedPrefix, command }) {
  const isAudio = kind === "audio";
  return [
    FRAME_TOP,
    `┊ ❄️ ⌈ ${toSansBold("FALTA UN DATO")} ⌋ ⚔`,
    DIVIDER,
    `┊ ✦ Falta la ${isAudio ? "canción o el enlace" : "búsqueda o el enlace"}`,
    `┊ ✎ Uso: \`${usedPrefix}${command} <nombre o enlace>\``,
    `┊ ⚔️ ${toSansBold("ESDEATH")}`,
    FRAME_BOTTOM,
  ].join("\n");
}

/**
 * Mensaje cuando no hay link de descarga.
 */
function buildNoLinkCard(kind, { debugSnippet }) {
  const isAudio = kind === "audio";
  return [
    FRAME_TOP,
    `┊ ⚠️ ⌈ ${toSansBold("FALLÓ LA DESCARGA")} ⌋`,
    DIVIDER,
    `┊ ✦ No se pudo obtener el ${isAudio ? "audio" : "video"}.`,
    `┊ Intenta de nuevo en unos segundos.`,
    debugSnippet ? `┊ 🔧 ${sanitizeErrorText(debugSnippet, 180)}` : null,
    FRAME_BOTTOM,
  ].filter(Boolean).join("\n");
}

/**
 * Mensaje de error genérico.
 */
function buildErrorCard(kind, { errorMessage }) {
  const isAudio = kind === "audio";
  return [
    FRAME_TOP,
    `┊ ⚠️ ⌈ ${toSansBold("FALLÓ LA DESCARGA")} ⌋ ⚔`,
    DIVIDER,
    `┊ ✦ No se pudo descargar el ${isAudio ? "audio" : "video"}.`,
    `┊ 📄 ${sanitizeErrorText(errorMessage || "Error desconocido", 200)}`,
    `┊ ⚔️ Prueba de nuevo o con otro enlace.`,
    FRAME_BOTTOM,
  ].join("\n");
}

/**
 * Caption corto para el media final — minimalista (casi vacío).
 * El usuario pidió dejar SOLO el mensaje de la foto como info.
 */
function buildMediaCaption(kind, info) {
  // Sin caption extra: el preview con foto ya tiene toda la info.
  return undefined;
}

/**
 * Caption unificado para TikTok / IG / FB / etc.
 */
function buildPlatformCaption(platform, fields = {}) {
  const title = truncate(fields.title || platform, 55);
  const lines = [
    FRAME_TOP,
    `┊ ❄️ ⌈ ${toSansBold(String(platform).toUpperCase())} ⌋ ⚔`,
    DIVIDER,
    `┊ 📌 *${title}*`,
  ];
  if (fields.author) lines.push(`┊ 👤 ${truncate(fields.author, 40)}`);
  if (fields.duration) lines.push(`┊ ⏳ ${fields.duration}`);
  if (fields.extra) lines.push(`┊ ${fields.extra}`);
  const apiLabel = fields.source || fields.apiName || "Esdeath";
  lines.push(
    DIVIDER,
    `┊ ⚔️ API › *${apiLabel}*`,
    FRAME_BOTTOM
  );
  return lines.join("\n");
}

/**
 * Descarga la miniatura en el propio bot (v2.6.125): enviar la imagen por
 * URL dependía de que Baileys/WhatsApp la bajara y a veces no llegaba
 * («no envía la foto»). Cadena: miniatura de la búsqueda → hqdefault →
 * mqdefault → default de YouTube. Devuelve Buffer JPEG o null.
 */
async function fetchThumbBuffer(info) {
  const idMatch = String(info?.url || "").match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{6,})/);
  const videoId = info?.videoId || (idMatch ? idMatch[1] : null);
  // Más candidatos: maxres → hq → sd → mq → default (algunos videos no tienen maxres)
  const urls = [
    info?.thumbnail,
    info?.thumb,
    info?.image,
    info?.cover,
    videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : null,
    videoId ? `https://i.ytimg.com/vi/${videoId}/sddefault.jpg` : null,
    videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null,
    videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null,
    videoId ? `https://i.ytimg.com/vi/${videoId}/default.jpg` : null,
  ].filter(Boolean);
  for (const url of [...new Set(urls)]) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36",
          Accept: "image/*,*/*",
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      // Aceptar JPEG/PNG/WebP; rechazar placeholders minúsculos de YT (~1-2 KB)
      if (buf.length < 2500) continue;
      const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
      const isPng = buf[0] === 0x89 && buf[1] === 0x50;
      const isWebp = buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
      if (isJpeg || isPng || isWebp || buf.length > 4000) return buf;
    } catch (_) {}
  }
  return null;
}

/**
 * Vista previa (v2.6.147): por defecto ya NO manda ningún mensaje.
 * Antes enviaba la tarjeta en texto Y la foto con la misma tarjeta, y
 * después el media repetía la info en su caption: 2-3 mensajes con
 * los mismos datos («por qué a veces salen 2»). Ahora solo baja la
 * miniatura en paralelo para usarla como jpegThumbnail del mensaje
 * final, cuya caption lleva la tarjeta completa (buildFinalCaption).
 * Con { announce: true } manda UN solo aviso (foto si se pudo bajar,
 * si no texto), nunca ambos.
 * → { thumb, sent, caption }
 */
async function sendPreview(sock, from, msg, kind, info, opts = {}) {
  const caption = buildPreviewCaption(kind, info);
  const thumb = await fetchThumbBuffer(info).catch(() => null);
  if (opts.announce !== true) return { thumb, sent: false, caption };

  if (thumb) {
    try {
      await sock.sendMessage(from, { image: thumb, caption }, { quoted: msg });
      console.log(`[preview] foto enviada (${thumb.length} bytes)`);
      return { thumb, sent: true, caption };
    } catch (e) {
      console.warn(`[preview] foto buffer falló: ${String(e?.message || e).slice(0, 140)}`);
    }
  }
  if (info?.thumbnail) {
    try {
      await sock.sendMessage(from, { image: { url: info.thumbnail }, caption }, { quoted: msg });
      console.log(`[preview] foto por URL enviada`);
      return { thumb, sent: true, caption };
    } catch (e) {
      console.warn(`[preview] foto URL falló: ${String(e?.message || e).slice(0, 140)}`);
    }
  }
  try {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
    console.log(`[preview] tarjeta en texto enviada`);
    return { thumb, sent: true, caption };
  } catch (e) {
    console.warn(`[preview] texto falló: ${String(e?.message || e).slice(0, 140)}`);
    return { thumb, sent: false, caption };
  }
}

module.exports = {
  fetchThumbBuffer,
  sendPreview,
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
  SNOW_LINE,
  ICE_SEP,
  truncate,
  sanitizeErrorText,
  buildDownloadCard,
  buildPreviewCaption,
  buildFinalCaption,
  buildSourceCaption,
  buildUsageCard,
  buildNoLinkCard,
  buildErrorCard,
  buildMediaCaption,
  buildPlatformCaption,
};
