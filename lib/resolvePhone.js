/**
 * lib/resolvePhone.js (v2.6.21)
 * Resolver el número de teléfono real de un objetivo (@mención o mensaje
 * citado) en grupos, donde WhatsApp a menudo manda @lid en vez del número.
 *
 * El bug (v2.6.20 y anteriores): resolveTargetPhone() en main.js, al no
 * poder resolver un @lid, devolvía los dígitos del @lid como si fueran un
 * número de teléfono. !setpremium (y !prem, !unsetpremium, etc.) entonces
 * "funcionaba" — decía 🔥 número premium — pero el premium quedaba
 * otorgado a un número fantasma que no es nadie, y el usuario real no
 * recibía nada. Por eso responder a un mensaje para dar premium no servía.
 *
 * Reglas nuevas:
 *  - @s.whatsapp.net → el número tal cual (comportamiento de siempre).
 *  - @lid → se busca el número real en los participantes del grupo
 *    (id/jid/lid/phoneNumber/pn) y, si ahí no hay número, en el mapa
 *    LID→PN de Baileys (signalRepository.lidMapping.getPNForLID).
 *  - Si no se puede resolver, se devuelve "" (NO los dígitos del @lid):
 *    el comando muestra el aviso y no otorga nada a un fantasma.
 * Todo puro y sin red: el llamador pasa participants y lidToPn ya resueltos.
 */

function bare(jid) {
  return String(jid || "").split("@")[0].split(":")[0].replace(/[^0-9]/g, "");
}

/** ¿Este JID trae un número de teléfono real? (no un @lid). */
function isPhoneJid(jid) {
  return String(jid || "").endsWith("@s.whatsapp.net");
}

/**
 * Número real de un participante del grupo, o "".
 * Prefiere phoneNumber/pn; si solo hay JIDs, usa el que sea @s.whatsapp.net.
 */
function pickPhoneFromParticipant(p) {
  if (!p || typeof p !== "object") return "";
  for (const key of ["phoneNumber", "pn", "jid", "id"]) {
    const v = p[key];
    if (v && isPhoneJid(v)) return bare(v);
  }
  return "";
}

/** Ids (solo dígitos) por los que se puede identificar a un participante. */
function participantIds(p) {
  if (!p || typeof p !== "object") return [];
  return [p.id, p.jid, p.lid, p.phoneNumber, p.pn]
    .filter(Boolean)
    .map(bare)
    .filter((n) => n && n.length >= 7);
}

/**
 * Resuelve el teléfono real de rawJid.
 * participants: array de participantes del grupo (o null).
 * lidToPn: objeto { <dígitos lid>: <teléfono o JID> } o null.
 * Devuelve el número (solo dígitos) o "" si no se pudo resolver.
 */
function resolvePhoneFromJid(rawJid, participants, lidToPn) {
  const raw = String(rawJid || "");
  if (!raw) return "";
  // Número directo: no hay nada que resolver.
  if (isPhoneJid(raw)) return bare(raw);
  if (!raw.endsWith("@lid")) return bare(raw);

  const target = bare(raw);
  if (!target) return "";
  // 1) Participantes del grupo (metadata).
  const list = Array.isArray(participants) ? participants : [];
  for (const p of list) {
    if (!participantIds(p).includes(target)) continue;
    const phone = pickPhoneFromParticipant(p);
    if (phone) return phone;
  }
  // 2) Mapa LID→PN de Baileys.
  if (lidToPn && typeof lidToPn === "object") {
    const pn = lidToPn[target] || lidToPn[raw] || "";
    if (pn) {
      const digits = bare(pn);
      // El mapa devuelve el número real; si devolviera el mismo @lid, no vale.
      if (digits && digits !== target) return digits;
    }
  }
  // 3) Sin resolver: "" (nunca devolver los dígitos del @lid).
  return "";
}

/**
 * Normaliza un PN (JID o dígitos, con o sin sufijo de dispositivo) a
 * "<dígitos>@s.whatsapp.net", o "" si no parece un número real.
 * Lo devuelve getPNForLID de Baileys y también viene en los campos Alt.
 */
function normalizePnJid(value) {
  const digits = bare(value);
  if (!digits || digits.length < 7) return "";
  if (String(value || "").endsWith("@lid")) return "";
  return `${digits}@s.whatsapp.net`;
}

/**
 * Número real (JID @s.whatsapp.net) que WhatsApp adjunta en la clave del
 * mensaje cuando el remitente llega como @lid (v2.6.73):
 *  - privado: remoteJid es el @lid y remoteJidAlt trae el número real;
 *  - grupo: participantPn / participantAlt traen el número real.
 * Devuelve "" si la clave no trae ningún número real (el llamador puede
 * caer entonces al mapa LID→PN de Baileys, getPNForLID).
 */
function pickAltPnJid(key, isGroup) {
  if (!key || typeof key !== "object") return "";
  const candidates = isGroup
    ? [key.participantPn, key.participantAlt]
    : [key.remoteJidAlt];
  for (const c of candidates) {
    if (c && isPhoneJid(c)) return normalizePnJid(c);
  }
  return "";
}

module.exports = { bare, isPhoneJid, pickPhoneFromParticipant, participantIds, resolvePhoneFromJid, normalizePnJid, pickAltPnJid };
