/**
 * lib/aiCorrections.js (v2.6.18)
 * La IA aprende de sus errores: cada vez que Jinn la corrige ("no, era !mp4")
 * o que un reintento automático acierta con otro comando, se guarda el par
 * (comando equivocado → comando correcto + qué pedía el usuario).
 *
 * En la siguiente petición, AGENT_RULES recibe esas correcciones como texto
 * ("CORRECCIONES APRENDIDAS"), así la IA no repite el mismo error.
 *
 * Persistencia: data/ai-corrections.json (máx. 50 pares, los más usados
 * primero). Sin red, sin API. Solo lo escribe el agente, nunca el usuario
 * en el chat; Jinn puede borrar el archivo para "olvidar" las correcciones.
 */

const fs = require("fs");
const path = require("path");

let FILE = path.join(__dirname, "..", "data", "ai-corrections.json");
let cache = null; // [{ wrong, right, hint, count, updatedAt }]
let cacheMtime = -1;

/** Solo para tests: cambiar el archivo de persistencia. */
function _setFile(p) {
  FILE = p;
  cache = null;
  cacheMtime = -1;
}

function load() {
  try {
    const st = fs.statSync(FILE);
    if (cache && st.mtimeMs === cacheMtime) return cache;
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8"));
    cache = Array.isArray(raw) ? raw.filter((e) => e && e.wrong && e.right) : [];
    cacheMtime = st.mtimeMs;
  } catch (_) {
    cache = [];
    cacheMtime = -1;
  }
  return cache;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(cache, null, 2), "utf8");
    try { cacheMtime = fs.statSync(FILE).mtimeMs; } catch (_) {}
    return true;
  } catch (_) {
    return false;
  }
}

function normCmd(c) {
  return String(c || "").toLowerCase().replace(/^!+/, "").replace(/[^a-z0-9_]/g, "");
}

/**
 * Guarda una corrección. Devuelve true si se guardó.
 * wrong/right: nombres de comando sin prefijo. hint: qué pedía el usuario.
 */
function record(wrong, right, hint) {
  const w = normCmd(wrong);
  const r = normCmd(right);
  if (!w || !r || w === r) return false;
  const list = load();
  const now = Date.now();
  const found = list.find((e) => e.wrong === w && e.right === r);
  if (found) {
    found.count = (found.count || 1) + 1;
    found.updatedAt = now;
    if (hint) found.hint = String(hint).slice(0, 80);
  } else {
    list.unshift({ wrong: w, right: r, hint: String(hint || "").slice(0, 80), count: 1, updatedAt: now });
    if (list.length > 50) list.length = 50;
  }
  // Los más usados / recientes, primero.
  list.sort((a, b) => (b.count || 1) - (a.count || 1) || (b.updatedAt || 0) - (a.updatedAt || 0));
  return save();
}

/** Pares guardados (copia). */
function list() {
  return load().map((e) => ({ ...e }));
}

/** Texto corto para el prompt del agente (vacío si no hay correcciones). */
function text(maxEntries = 8, maxChars = 1200) {
  const list = load().slice(0, maxEntries);
  if (!list.length) return "";
  const lines = list.map((e) => {
    const h = e.hint ? ` (cuando piden "${e.hint}")` : "";
    return `- No uses !${e.wrong}: el comando correcto es !${e.right}${h}${e.count > 1 ? ` [${e.count} veces]` : ""}`;
  });
  let out = "CORRECCIONES APRENDIDAS (errores que ya cometiste y no debes repetir):\n" + lines.join("\n");
  if (out.length > maxChars) out = out.slice(0, maxChars);
  return out;
}

module.exports = { record, list, text, _setFile };
