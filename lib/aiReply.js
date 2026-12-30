/**
 * lib/aiReply.js — post-proceso unificado de respuestas de IA para WhatsApp.
 * Limpia Markdown ajeno, marcadores TOOL filtrados y fugas de system prompt.
 */
"use strict";

const TOOL_RE = /<<<\s*TOOL\s*\{[\s\S]*?\}\s*>>>/gi;
const SYSTEM_LEAK_RE =
  /\[Instrucciones de sistema[\s\S]*?\[Fin de instrucciones\]/gi;
const ROLE_LEAK_RE = /^(?:System|Assistant|User|Esdeath)\s*:\s*/gim;

/**
 * Convierte Markdown típico de LLMs al formato de WhatsApp.
 * WhatsApp: *negrita* _cursiva_ ~tachado~ ```mono```
 */
function waFormat(text) {
  let t = String(text || "");
  // **bold** / __bold__ → *bold*
  t = t.replace(/\*\*(.+?)\*\*/gs, "*$1*");
  t = t.replace(/__(.+?)__/gs, "_$1_");
  // ### títulos → *título*
  t = t.replace(/^#{1,6}\s+(.+)$/gm, "*$1*");
  // Listas con "- " al inicio de línea: dejar; quitar bullets raros
  t = t.replace(/^\s*[\*\+]\s+/gm, "• ");
  // Enlaces [texto](url) → texto (url)
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 ($2)");
  // Código inline `x` se deja (WhatsApp lo tolera)
  return t;
}

/**
 * Limpia una respuesta de chat (no agente) antes de enviarla al usuario.
 */
function cleanChatReply(text, { maxLen = 4000 } = {}) {
  let t = String(text || "");
  t = t.replace(SYSTEM_LEAK_RE, "");
  t = t.replace(TOOL_RE, "");
  t = t.replace(ROLE_LEAK_RE, "");
  // Quitar líneas vacías excesivas
  t = t.replace(/\n{3,}/g, "\n\n").trim();
  t = waFormat(t);
  if (maxLen > 0 && t.length > maxLen) {
    t = t.slice(0, maxLen - 1).trimEnd() + "…";
  }
  return t;
}

/**
 * Limpia texto del agente: deja TOOL markers intactos para el parser,
 * pero recorta basura alrededor si hace falta.
 */
function cleanAgentReply(text) {
  let t = String(text || "");
  t = t.replace(SYSTEM_LEAK_RE, "");
  t = t.replace(ROLE_LEAK_RE, "");
  return t.trim();
}

/**
 * Quita marcadores TOOL del historial (para no contaminar el siguiente turno).
 */
function stripToolsFromHistoryText(text) {
  return String(text || "")
    .replace(TOOL_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

module.exports = {
  waFormat,
  cleanChatReply,
  cleanAgentReply,
  stripToolsFromHistoryText,
  TOOL_RE,
};
