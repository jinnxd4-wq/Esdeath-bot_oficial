// lib/albumPhotos.js — álbumes de fotos/vídeos de WhatsApp (Baileys).
// v2.6.56 · Tarea D: !sticker sobre un álbum.
//
// Cómo llega un álbum en Baileys (@whiskeysockets/baileys, proto WAProto):
// - Un mensaje contenedor `albumMessage` con expectedImageCount /
//   expectedVideoCount (sin media propio).
// - Cada foto/vídeo como mensaje PROPIO, con
//   message.messageContextInfo.messageAssociation = {
//     associationType: 1 (MEDIA_ALBUM),
//     parentMessageKey: { id: <id del contenedor> },
//     messageIndex: n            // orden dentro del álbum (si viene)
//   }.
// - El contenedor y los hijos llegan en messages.upsert (el contenedor
//   puede llegar antes o después de los hijos; no hay que esperarlo).
// - La asociación vive en messageContextInfo del MENSAJE (no en el
//   contextInfo del media) y puede venir envuelta (viewOnce / ephemeral /
//   documentWithCaption), así que se revisa cada nivel.
// - NO hay id de álbum en el mensaje citado: la forma fiable de reunir
//   las hermanas es buscar por parentMessageKey en el store de mensajes
//   (ver lib/msgStore.js, índice de álbumes). El messageTimestamp NO
//   sirve para agrupar (segundos: dos fotos sueltas en el mismo segundo
//   darían un falso positivo).
"use strict";

const MEDIA_ALBUM = 1;
const ALBUM_MAX_ITEMS = 10; // tope de stickers por álbum en !sticker

// v2.6.224 · + associatedChildMessage (fotos/vídeos HD: WhatsApp manda la
// versión HD envuelta así, ver más abajo) y otras envolturas que la
// Baileys oficial 7.3.1 también abre (editedMessage, deviceSentMessage…).
const WRAPPERS = [
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "ephemeralMessage",
  "documentWithCaptionMessage",
  "associatedChildMessage",
  "editedMessage",
  "deviceSentMessage",
  "groupMentionedMessage",
  "botInvokeMessage",
  "spoilerMessage",
];

// v2.6.224 · «Doble subida» (dual upload): con HD activado el móvil manda
// CADA foto dos veces: la normal (la que lleva la asociación MEDIA_ALBUM al
// álbum) y, aparte, la HD como mensaje propio
//   { associatedChildMessage: { message: { imageMessage } },
//     messageContextInfo: { messageAssociation: {
//       associationType: 10 (HD_IMAGE_DUAL_UPLOAD),
//       parentMessageKey: { id: <id de la foto NORMAL> } } } }
// (proto de Baileys 7.3.1: AssociationType). Esa HD NO trae la asociación
// al álbum: apunta a su foto normal. Si se cita la HD hay que saltar a su
// foto normal para encontrar el álbum, y nunca contarla como foto aparte.
const DUAL_UPLOAD_TYPES = new Set([
  5, "HD_VIDEO_DUAL_UPLOAD",
  10, "HD_IMAGE_DUAL_UPLOAD",
  12, "MOTION_PHOTO",
  19, "HEVC_VIDEO_DUAL_UPLOAD",
  21, "AV1_VIDEO_DUAL_UPLOAD",
  22, "STREAMED_HD_VIDEO_DUAL_UPLOAD",
  23, "ORIGINAL_VIDEO_DUAL_UPLOAD",
  24, "ORIGINAL_IMAGE_DUAL_UPLOAD",
  25, "STREAMED_HEVC_VIDEO_DUAL_UPLOAD",
  26, "AVIF_IMAGE_DUAL_UPLOAD",
]);

function _unwrapOne(content) {
  if (!content || typeof content !== "object") return null;
  for (const w of WRAPPERS) {
    if (content[w]?.message) return content[w].message;
  }
  return null;
}

// Quita las envolturas (viewOnce / ephemeral / ...) y devuelve el contenido real.
function unwrapAlbumContent(content) {
  let cur = content;
  for (let i = 0; i < 5 && cur; i++) {
    const next = _unwrapOne(cur);
    if (!next) break;
    cur = next;
  }
  return cur || null;
}

function _associationAt(content) {
  const assoc = content?.messageContextInfo?.messageAssociation;
  if (!assoc) return null;
  const type = assoc.associationType;
  const isAlbum = type === MEDIA_ALBUM || type === "MEDIA_ALBUM";
  if (!isAlbum) return null;
  const parent = assoc.parentMessageKey;
  const parentId = typeof parent === "string" ? parent : parent?.id;
  if (!parentId) return null;
  const idx = Number.isInteger(assoc.messageIndex) ? assoc.messageIndex : null;
  return { parentId, index: idx };
}

// v2.6.224 · { parentId, type } si el contenido es la «otra versión» (HD,
// original, HEVC…) de una foto/vídeo; null si no. parentId = la normal.
function getDualUploadParent(content) {
  let cur = content;
  for (let i = 0; i < 6 && cur; i++) {
    const assoc = cur?.messageContextInfo?.messageAssociation;
    if (assoc && DUAL_UPLOAD_TYPES.has(assoc.associationType)) {
      const parent = assoc.parentMessageKey;
      const parentId = typeof parent === "string" ? parent : parent?.id;
      if (parentId) return { parentId, type: assoc.associationType };
    }
    const next = _unwrapOne(cur);
    if (!next) break;
    cur = next;
  }
  return null;
}

// { parentId, index } si el contenido pertenece a un álbum; null si no.
function getAlbumAssociation(content) {
  let cur = content;
  for (let i = 0; i < 6 && cur; i++) {
    const hit = _associationAt(cur);
    if (hit) return hit;
    const next = _unwrapOne(cur);
    if (!next) break;
    cur = next;
  }
  return null;
}

// "image" | "video" | null (según el media que trae el contenido).
function albumItemKind(content) {
  const inner = unwrapAlbumContent(content);
  if (inner?.imageMessage) return "image";
  if (inner?.videoMessage || inner?.ptvMessage) return "video"; // v2.6.70 · nota de vídeo = vídeo
  return null;
}

function isAlbumItem(content) {
  return !!albumItemKind(content) && !!getAlbumAssociation(content);
}

// { kind, media } del contenido, o null si no trae foto/vídeo.
function getAlbumMedia(content) {
  const inner = unwrapAlbumContent(content);
  if (inner?.imageMessage) return { kind: "image", media: inner.imageMessage };
  if (inner?.videoMessage) return { kind: "video", media: inner.videoMessage, isPtv: false };
  // v2.6.70 · PTV: se marca el origen para descargar como ptvMessage.
  if (inner?.ptvMessage) return { kind: "video", media: inner.ptvMessage, isPtv: true };
  return null;
}

// Reúne y ordena los hijos de un álbum.
// entries: [{ key, message, messageTimestamp, index?, seq? }] (del store).
// Orden: messageIndex del álbum si viene; si no, timestamp y orden de llegada.
// Sin duplicados (por id de mensaje) y sin hijos de otro álbum.
function collectAlbumItems(entries, parentId) {
  const seen = new Set();
  const items = [];
  // v2.6.224 · Si una versión HD/original también trae la asociación al
  // álbum (otras apps/clientes), se salta cuando su foto normal ya está:
  // nunca dos stickers de la misma foto.
  const ids = new Set();
  for (const e of entries || []) if (e?.key?.id) ids.add(e.key.id);
  for (const e of entries || []) {
    if (!e?.key?.id || seen.has(e.key.id)) continue;
    const dual = getDualUploadParent(e.message);
    if (dual && ids.has(dual.parentId)) continue;
    const assoc = getAlbumAssociation(e.message);
    if (!assoc || assoc.parentId !== parentId) continue;
    const media = getAlbumMedia(e.message);
    if (!media) continue;
    seen.add(e.key.id);
    items.push({
      key: e.key,
      message: e.message,
      messageTimestamp: Number(e.messageTimestamp) || 0,
      index: e.index ?? assoc.index ?? null,
      seq: e.seq ?? 0,
      kind: media.kind,
      media: media.media,
      isPtv: Boolean(media.isPtv),
    });
  }
  items.sort((a, b) => {
    const ia = a.index ?? Infinity;
    const ib = b.index ?? Infinity;
    if (ia !== ib) return ia - ib;
    if (a.messageTimestamp !== b.messageTimestamp) return a.messageTimestamp - b.messageTimestamp;
    return a.seq - b.seq;
  });
  // v2.6.224 · Mismo messageIndex dos veces = la misma foto en dos versiones
  // (normal + HD con la asociación copiada): se queda la normal (la primera
  // que no sea «doble subida»; los stickers son de 512 px, la HD no suma).
  const byIndex = new Map();
  const out = [];
  for (const it of items) {
    if (it.index == null) { out.push(it); continue; }
    const prev = byIndex.get(it.index);
    if (!prev) { byIndex.set(it.index, it); out.push(it); continue; }
    if (getDualUploadParent(prev.message) && !getDualUploadParent(it.message)) {
      out[out.indexOf(prev)] = it;
      byIndex.set(it.index, it);
    }
  }
  return out;
}

// Corta la lista al tope: { items, total, truncated }.
function capAlbumItems(items, max = ALBUM_MAX_ITEMS) {
  const list = Array.isArray(items) ? items : [];
  return { items: list.slice(0, max), total: list.length, truncated: list.length > max };
}

// v2.6.224 · Media de un item de álbum aunque haya perdido `media` (p. ej.
// al cruzar el canal entre procesos): se saca otra vez de item.message.
function itemMedia(item) {
  if (item?.media) return { kind: item.kind, media: item.media, isPtv: Boolean(item.isPtv) };
  const m = item?.message ? getAlbumMedia(item.message) : null;
  return m ? { kind: m.kind, media: m.media, isPtv: Boolean(m.isPtv) } : null;
}

// v2.6.224 · Lo que el canal entre procesos necesita: SIN `media` (es el
// mismo objeto que vive dentro de `message`; el serializador corta los
// objetos repetidos y lo dejaba en null → las hermanas no se bajaban y el
// sub-bot hacía 1 sticker). El receptor lo rehace con rehydrateAlbum().
function albumForWire(album) {
  if (!album || !Array.isArray(album.items)) return album || null;
  return {
    ...album,
    items: album.items.map((it) => ({
      key: it.key, message: it.message, messageTimestamp: it.messageTimestamp,
      index: it.index, seq: it.seq, kind: it.kind, isPtv: it.isPtv,
    })),
  };
}
function rehydrateAlbum(album) {
  if (!album || !Array.isArray(album.items)) return album || null;
  const items = [];
  for (const it of album.items) {
    const m = itemMedia(it);
    if (!m) continue;
    items.push({ ...it, kind: m.kind, media: m.media, isPtv: m.isPtv });
  }
  return { ...album, items };
}

module.exports = {
  MEDIA_ALBUM,
  DUAL_UPLOAD_TYPES,
  getDualUploadParent,
  itemMedia,
  albumForWire,
  rehydrateAlbum,
  ALBUM_MAX_ITEMS,
  unwrapAlbumContent,
  getAlbumAssociation,
  albumItemKind,
  isAlbumItem,
  getAlbumMedia,
  collectAlbumItems,
  capAlbumItems,
};
