/**
 * lib/msgContext.js
 * Lectura robusta de lo que rodea a un mensaje de WhatsApp para el agente de IA:
 *
 *  - contextInfo de CUALQUIER tipo de mensaje (texto, imagen, video, sticker, audio, documento…),
 *    incluso envuelto en ephemeralMessage / viewOnceMessage (grupos con mensajes temporales).
 *  - mensaje citado: tipo (texto/imagen/video/audio/sticker/documento/ubicación/contacto/encuesta),
 *    texto o caption y autor.
 *  - personas mencionadas (sin contar al propio bot).
 *  - nombres: aprende el pushName de quien escribe (ver msgStore.js) para poder decir
 *    "Pedro (+54…)" en vez de un número suelto, y para resolver "etiqueta a Pedro".
 *
 * Antes la IA solo leía el citado cuando el mensaje era extendedTextMessage; si respondías con
 * una foto/sticker/video, o el grupo tenía mensajes temporales, no veía nada. Tampoco sabía
 * quién era cada @mención.
 */

const WRAPPERS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
];

const bare = (x) => String(x || "").split(":")[0].split("@")[0].replace(/\D/g, "");

const normText = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** Quita los envoltorios (mensajes temporales, ver una vez…) hasta llegar al mensaje real. */
function unwrap(message) {
  let m = message || {};
  for (let i = 0; i < 6; i++) {
    let next = null;
    for (const k of WRAPPERS) {
      if (m[k] && m[k].message) {
        next = m[k].message;
        break;
      }
    }
    if (!next) break;
    m = next;
  }
  return m;
}

/** contextInfo del mensaje, sea del tipo que sea. */
function getContextInfo(msg) {
  const inner = unwrap(msg && msg.message);
  for (const v of Object.values(inner)) {
    if (v && typeof v === "object" && v.contextInfo) return v.contextInfo;
  }
  return null;
}

// ── Nombres ───────────────────────────────────────────────────────────────
const NAMES = new Map(); // id (solo dígitos) -> nombre
const NAMES_MAX = 6000;

function rememberName(ids, name) {
  const n = String(name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!n) return;
  for (const id of [].concat(ids)) {
    const b = bare(id);
    if (b.length < 5) continue;
    NAMES.delete(b);
    NAMES.set(b, n);
    if (NAMES.size > NAMES_MAX) NAMES.delete(NAMES.keys().next().value);
  }
}

/** Aprende el pushName de quien escribió (se llama desde msgStore para TODOS los mensajes). */
function rememberFromMessage(msg) {
  try {
    if (!msg || !msg.pushName || (msg.key && msg.key.fromMe)) return;
    const k = msg.key || {};
    const ids = [k.participant, k.participantPn, k.participantAlt, msg.__senderPn];
    if (k.remoteJid && !String(k.remoteJid).endsWith("@g.us")) ids.push(k.remoteJid, k.remoteJidAlt);
    rememberName(ids.filter(Boolean), msg.pushName);
  } catch (_) {}
}

function nameOfId(id) {
  return NAMES.get(bare(id)) || "";
}

/** Ids (dígitos) de personas cuyo nombre contiene el texto dado. */
function findIdsByName(query) {
  const q = normText(query).replace(/^@/, "");
  if (q.length < 2) return [];
  const out = [];
  for (const [id, nm] of NAMES) if (normText(nm).includes(q)) out.push(id);
  return out;
}

// ── Participantes del grupo ───────────────────────────────────────────────
const participantIds = (p) =>
  [p && p.id, p && p.jid, p && p.phoneNumber, p && p.lid, p && p.pn].filter(Boolean).map(bare).filter(Boolean);

function findParticipant(participants, jid) {
  const id = bare(jid);
  if (!id) return null;
  return (participants || []).find((p) => participantIds(p).includes(id)) || null;
}

/** "Pedro (+54911…) [admin]" para mostrar a la IA. */
function labelFor(jid, participants) {
  const p = findParticipant(participants, jid);
  const ids = [bare(jid), ...(p ? participantIds(p) : [])];
  let name = (p && (p.name || p.notify || p.pushName || p.verifiedName)) || "";
  if (!name) for (const id of ids) if ((name = nameOfId(id))) break;

  // Número real: si el JID es @lid, busca el número en el participante
  let phone = "";
  const rawJid = String(jid || "");
  if (rawJid.endsWith("@s.whatsapp.net")) phone = bare(rawJid);
  if (!phone && p) {
    const pn = [p.phoneNumber, p.pn, p.jid, p.id].filter(Boolean).find((x) => String(x).endsWith("@s.whatsapp.net"));
    if (pn) phone = bare(pn);
  }
  if (!phone && /^\d{7,15}$/.test(bare(jid)) && !rawJid.endsWith("@lid")) phone = bare(jid);

  const admin = p && (p.admin === "admin" || p.admin === "superadmin" || p.isAdmin || p.isSuperAdmin);
  const who = phone ? `(+${phone})` : `(id ${bare(jid).slice(-6) || "?"})`;
  return `${name ? name + " " : ""}${who}${admin ? " [admin]" : ""}`;
}

// ── Mensaje citado ────────────────────────────────────────────────────────
const clean = (t, max) =>
  String(t || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/**
 * { type, text, author } del mensaje citado, o null si no hay.
 * type: texto | imagen | video | gif | audio | nota de voz | sticker | documento | ubicación | contacto | encuesta | mensaje
 */
function describeQuoted(ci, maxChars = 600) {
  const q = ci && ci.quotedMessage;
  if (!q) return null;
  const m = unwrap(q);
  let type = "mensaje";
  let text = "";

  if (m.conversation) { type = "texto"; text = m.conversation; }
  else if (m.extendedTextMessage) { type = "texto"; text = m.extendedTextMessage.text || ""; }
  else if (m.imageMessage) { type = "imagen"; text = m.imageMessage.caption || ""; }
  else if (m.videoMessage) { type = m.videoMessage.gifPlayback ? "gif" : "video"; text = m.videoMessage.caption || ""; }
  else if (m.ptvMessage) { type = "video"; text = m.ptvMessage.caption || ""; } // v2.6.70 · nota de vídeo circular = vídeo
  else if (m.audioMessage) { type = m.audioMessage.ptt ? "nota de voz" : "audio"; }
  else if (m.stickerMessage) { type = "sticker"; }
  else if (m.documentMessage) {
    type = "documento";
    text = [m.documentMessage.fileName, m.documentMessage.caption].filter(Boolean).join(" · ");
  }
  else if (m.locationMessage || m.liveLocationMessage) {
    type = "ubicación";
    const l = m.locationMessage || m.liveLocationMessage;
    text = l.name || l.address || "";
  }
  else if (m.contactMessage) { type = "contacto"; text = m.contactMessage.displayName || ""; }
  else if (m.pollCreationMessage || m.pollCreationMessageV2 || m.pollCreationMessageV3) {
    const p = m.pollCreationMessage || m.pollCreationMessageV2 || m.pollCreationMessageV3;
    type = "encuesta";
    text = [p.name, (p.options || []).map((o) => o.optionName).filter(Boolean).join(" / ")].filter(Boolean).join(": ");
  }
  else if (m.listResponseMessage) { type = "texto"; text = m.listResponseMessage.title || ""; }
  else if (m.buttonsResponseMessage) { type = "texto"; text = m.buttonsResponseMessage.selectedDisplayText || ""; }
  else if (m.templateButtonReplyMessage) { type = "texto"; text = m.templateButtonReplyMessage.selectedDisplayText || ""; }

  return {
    type,
    text: clean(text, maxChars),
    author: ci.participant || "",
    isMedia: ["imagen", "video", "gif", "audio", "nota de voz", "sticker", "documento"].includes(type),
  };
}

// ── Menciones ─────────────────────────────────────────────────────────────
/** JIDs mencionados con @ en el mensaje, sin contar al propio bot. */
function mentionedJids(msg, sock) {
  const ci = getContextInfo(msg);
  const list = (ci && ci.mentionedJid) || [];
  const botIds = [sock && sock.user && sock.user.id, sock && sock.user && sock.user.lid].filter(Boolean).map(bare);
  return [...new Set(list)].filter((j) => !botIds.includes(bare(j)));
}

module.exports = {
  bare,
  normText,
  unwrap,
  getContextInfo,
  describeQuoted,
  mentionedJids,
  participantIds,
  findParticipant,
  labelFor,
  rememberName,
  rememberFromMessage,
  nameOfId,
  findIdsByName,
};
