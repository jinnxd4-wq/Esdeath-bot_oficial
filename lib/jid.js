// lib/jid.js
// Puerto a CommonJS del lib/jid.js de ELYMAS-bot: funciones puras para
// normalizar y comparar JIDs/LIDs de WhatsApp, en un solo lugar en vez de
// tener la lógica repetida/mezclada dentro de main.js (bareNumber,
// comparaciones manuales con .split("@")[0], etc.).
//
// main.js sigue usando su propio bareNumber() para no arriesgar los ~100
// call-sites existentes en un solo cambio; este módulo es el punto donde
// centralizar nueva lógica de JIDs a partir de ahora (y donde migrar
// gradualmente lo viejo cuando se toque cada zona del código).

// NOTA: el normalizeJid() original de ELYMAS hacía `jid.split(':')[0]`, lo
// cual en un JID real de Baileys ("521234567890:5@s.whatsapp.net", donde el
// sufijo de dispositivo va ANTES del @dominio) se comía el dominio entero
// y dejaba sameJid() comparando mal (o haciendo match entre @lid y
// @s.whatsapp.net solo por tener los mismos dígitos). Aquí se separa
// primero el dominio y solo se pela el ":" de la parte del usuario.
function normalizeJid(jid) {
  if (!jid) return "";
  jid = String(jid).trim();
  const atIndex = jid.indexOf("@");
  if (atIndex === -1) return jid.split(":")[0];
  const user = jid.slice(0, atIndex).split(":")[0];
  const domain = jid.slice(atIndex);
  return `${user}${domain}`;
}

// Extrae solo los dígitos del usuario, ignorando dominio (@s.whatsapp.net /
// @lid / @g.us) y sufijo de dispositivo (:NN). Equivalente a bareNumber()
// en main.js — se expone aquí también para quien use este módulo aislado.
function jidToNumber(jid) {
  if (!jid) return "";
  return String(jid).split("@")[0].split(":")[0].replace(/[^0-9]/g, "");
}

function isJid(jid) {
  return Boolean(jid && jid.includes("@"));
}

function isGroupJid(jid) {
  return Boolean(jid && jid.endsWith("@g.us"));
}

function isLid(jid) {
  return Boolean(jid && jid.endsWith("@lid"));
}

function isUserJid(jid) {
  if (!jid) return false;
  return jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid");
}

// Convierte un número suelto ("521234567890") o un JID ya armado en un JID
// de usuario válido. Si ya trae "@", se devuelve tal cual.
function toJid(value) {
  if (!value) return "";
  value = String(value).trim();
  if (value.includes("@")) return value;
  const number = value.replace(/\D/g, "");
  if (!number) return "";
  return `${number}@s.whatsapp.net`;
}

function getSender(message) {
  if (!message) return "";
  return message.key?.participant || message.participant || message.key?.remoteJid || "";
}

// Compara dos JIDs ignorando el sufijo ":NN" de dispositivo (p. ej.
// "5215512345678:5@s.whatsapp.net" === "5215512345678@s.whatsapp.net").
// Útil para comparar el remitente contra el propio socket sin tener que
// pelar manualmente cada JID en el call-site.
function sameJid(jid1, jid2) {
  if (!jid1 || !jid2) return false;
  return normalizeJid(jid1) === normalizeJid(jid2);
}

module.exports = {
  normalizeJid,
  jidToNumber,
  isJid,
  isGroupJid,
  isLid,
  isUserJid,
  toJid,
  getSender,
  sameJid,
};
