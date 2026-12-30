"use strict";
/**
 * lib/cmdCounts.js — v2.6.212 · Cifras de comandos unificadas.
 *
 * Antes el menú decía ~2250 (cada nombre y alias por separado, reacciones
 * NSFW incluidas) y la web ~750 (cada comando una vez, alias agrupados, sin
 * NSFW). Las dos cifras eran correctas pero parecían contradecirse. Ahora
 * menú y web muestran LAS DOS, igual: "750 comandos · 2250 con alias".
 *
 * - grouped(): comandos reales = total del catálogo público de la web
 *   (web/lib/commandsCatalog, que ya cachea por mtime). Cache propia 10 min.
 * - names(): todos los nombres que el bot acepta (alias incluidos). Lo fija
 *   main.js al arrancar en global.__esdeathTotalNames (TOTAL_COMMANDS_COUNT).
 * Nunca lanza: si algo falla devuelve 0 y quien llama muestra lo que tenga.
 */
let _grouped = 0;
let _at = 0;
const TTL = 10 * 60 * 1000;

function grouped() {
  if (_grouped && Date.now() - _at < TTL) return _grouped;
  try {
    const { getCatalog } = require("../web/lib/commandsCatalog");
    const t = Number(getCatalog().total) || 0;
    if (t > 0) { _grouped = t; _at = Date.now(); }
  } catch (_) {}
  return _grouped;
}

function names() {
  const n = Number(global.__esdeathTotalNames) || 0;
  return n > 0 ? n : 0;
}

/** Texto corto para el menú: "750 comandos · 2250 con alias". */
function label(fallbackNames) {
  const g = grouped();
  const n = Math.max(names(), Number(fallbackNames) || 0);
  if (g && n > g) return `${g} comandos · ${n} con alias`;
  if (g) return `${g} comandos`;
  if (n) return `${n} con alias`;
  return "—";
}

module.exports = { grouped, names, label };
