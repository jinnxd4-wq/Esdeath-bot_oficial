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
function buildPreviewCaption(kind, info) {
  const isAudio = kind === "audio";
  const header = isAudio ? "AUDIO · YOUTUBE" : "VIDEO · YOUTUBE";
  const waitMsg = isAudio
    ? "🎧 *Descargando audio…*"
    : "🎬 *Descargando video…*";

  const vistas = Number(info.views || 0).toLocaleString("es-ES");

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
    debugSnippet ? `┊ 🔧 ${truncate(debugSnippet, 180)}` : null,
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
    `┊ 📄 ${truncate(errorMessage || "Error desconocido", 200)}`,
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

module.exports = {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
  SNOW_LINE,
  ICE_SEP,
  truncate,
  buildDownloadCard,
  buildPreviewCaption,
  buildSourceCaption,
  buildUsageCard,
  buildNoLinkCard,
  buildErrorCard,
  buildMediaCaption,
  buildPlatformCaption,
};
