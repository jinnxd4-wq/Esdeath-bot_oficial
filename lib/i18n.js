// lib/i18n.js
// Idioma por usuario (!lang en / !lang es).
//
// Cómo funciona:
//  - El idioma de cada usuario se guarda en db (db.getSettings(<jid>).lang).
//  - handleMessages() ejecuta cada mensaje dentro de runAs({lang, ...}) usando
//    AsyncLocalStorage, así cualquier sock.sendMessage() que ocurra mientras se
//    atiende a ese usuario sabe en qué idioma responderle.
//  - El wrapper de sock.sendMessage (applyNightdriveBranding) llama a
//    translateContent(): si el usuario está en inglés, traduce text/caption
//    línea por línea:
//        1) glosario estático (lib/i18n-glossary.js)  → instantáneo
//        2) caché en disco (data/i18n-en.json)         → instantáneo
//        3) Google Translate (mismo servicio gratuito que !translate),
//           con Gemini del bot como respaldo           → solo la primera vez
//  - Todo lo que no se pueda traducir (sin red, timeout, respuesta rara) se
//    envía tal cual en español. Nunca se pierde un mensaje por culpa del idioma.
//  - Comandos, @menciones, URLs, números y `código` se protegen con marcadores
//    para que la traducción no los toque.

const { AsyncLocalStorage } = require("async_hooks");
const fs = require("fs");
const path = require("path");

const settings = require("../settings");
const db = require("../db");

const SUPPORTED = { es: "Español", en: "English" };
const DEFAULT_LANG = "es";
const AI_ENABLED = process.env.I18N_AI !== "false";
const AI_TIMEOUT_MS = Number(process.env.I18N_TIMEOUT_MS) || 8000;
const BATCH_CHARS = 1500; // el texto va en la URL de la API, se mantiene corto
const MAX_CACHE = 6000;
const MAX_LINES_PER_MESSAGE = Number(process.env.I18N_MAX_LINES) || 200;

const store = new AsyncLocalStorage();

// ── Idioma del usuario ───────────────────────────────────────────────────────
function normalizeLang(input) {
  const v = String(input || "").trim().toLowerCase();
  if (["en", "eng", "english", "ingles", "inglés", "inglish"].includes(v)) return "en";
  if (["es", "esp", "spanish", "espanol", "español", "castellano"].includes(v)) return "es";
  return null;
}

function getUserLang(jid) {
  if (!jid) return DEFAULT_LANG;
  const l = (db.getSettings(jid) || {}).lang;
  return SUPPORTED[l] ? l : DEFAULT_LANG;
}

function setUserLang(jid, lang) {
  if (!jid || !SUPPORTED[lang]) return false;
  db.setSettings(jid, "lang", lang);
  return true;
}

// Contexto actual (lo fija handleMessages). null/undefined → español.
function currentLang() {
  return store.getStore()?.lang || DEFAULT_LANG;
}

// Ejecuta fn con un idioma concreto. runAs("es", fn) fuerza español: se usa
// para mensajes automáticos de grupo (spawns, drops) que no son para un
// usuario en particular.
function runAs(lang, fn) {
  return store.run({ lang: SUPPORTED[lang] ? lang : DEFAULT_LANG }, fn);
}

// ── Protección de tokens ─────────────────────────────────────────────────────
// Se enmascara lo que NO debe traducirse. El orden de los marcadores se
// conserva, y se valida que vuelvan todos tras traducir.
const PROTECT_RE = new RegExp(
  [
    "`[^`\\n]*`", //                    `comandos` / `código`
    "https?:\\/\\/\\S+", //             URLs
    "@\\d{5,}", //                      @menciones
    "\\$\\{[^}]*\\}", //                ${plantillas} que hayan quedado
    "\\d+(?:[.,:]\\d+)*", //            números (90, 1.5, 12:30)
  ].join("|"),
  "g"
);

function maskLine(line) {
  const tokens = [];
  const masked = line.replace(PROTECT_RE, (m) => {
    tokens.push(m);
    return `§${tokens.length - 1}§`;
  });
  return { masked, tokens };
}

// Algunos traductores reformatean los marcadores ("§ 0 §"); se normalizan.
function normalizeMarkers(s) {
  return String(s).replace(/§\s*(\d+)\s*§/g, "§$1§");
}

function unmaskLine(masked, tokens) {
  return normalizeMarkers(masked).replace(/§(\d+)§/g, (_, i) =>
    tokens[Number(i)] !== undefined ? tokens[Number(i)] : ""
  );
}

function sameMarkers(a, b) {
  const pick = (s) => (normalizeMarkers(s).match(/§\d+§/g) || []).slice().sort().join(",");
  return pick(a) === pick(b);
}

// ── ¿Esta línea parece español? ──────────────────────────────────────────────
const ES_WORDS =
  /\b(el|la|los|las|de|del|que|en|un|una|unos|unas|para|por|con|tu|tus|usa|usar|solo|sólo|no|es|ya|se|al|mi|su|sus|puedes|debes|hay|este|esta|estos|cuesta|grupo|comando|comandos|nombre|tienes|tiene|ahora|aquí|acá|todos|todo|nada|más|muy|como|cómo|cuando|cuándo|sobre|entre|desde|hasta|si|sí|o|y|pero|también|antes|después|activar|activado|desactivado|desactivar|apagado|encendido|usuario|mensaje|mensajes|ver|dar|poner|elige|escribe|espera|intenta|primero|segundo|nivel|puntos|monedas|carta|cartas|equipo|caja)\b/gi;

function looksSpanish(line) {
  if (/[áéíóúñ¿¡]/i.test(line)) return true;
  const hits = (line.match(ES_WORDS) || []).length;
  return hits >= 2;
}

const EN_WORDS =
  /\b(the|is|are|was|were|you|your|and|with|this|that|for|not|have|has|will|can|from|here|there|what|which|who|when|how|please|error|failed|not found|use|used|only|all|new|just|of|to|in|it|on|at|by|an|be|or)\b/gi;

function looksEnglish(line) {
  if (/[áéíóúñ¿¡]/i.test(line)) return false;
  const hits = (line.match(EN_WORDS) || []).length;
  const words = (line.match(/[A-Za-z]{2,}/g) || []).length;
  return hits >= 2 && hits >= words * 0.4;
}

// ¿Vale la pena mandar esta línea a un motor? Sí, salvo que no tenga texto
// real o ya esté claramente en inglés (respuestas de IA, nombres, etc.).
function shouldTranslate(masked) {
  if (!hasLetters(masked)) return false;
  const letters = masked.replace(/§\d+§/g, "").replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ]/g, "");
  if (letters.length < 3) return false;
  if (looksSpanish(masked)) return true;
  return !looksEnglish(masked);
}

function hasLetters(line) {
  return /[A-Za-zÁÉÍÓÚáéíóúÑñ]{2,}/.test(line.replace(/§\d+§/g, ""));
}

// ── Glosario estático ────────────────────────────────────────────────────────
let STATIC = new Map();
function loadGlossary() {
  try {
    const entries = require("./i18n-glossary");
    const map = new Map();
    for (const [es, en] of Object.entries(entries)) {
      const a = maskLine(es).masked;
      const b = maskLine(en).masked;
      if (sameMarkers(a, b)) map.set(a, b);
    }
    STATIC = map;
  } catch (e) {
    STATIC = new Map();
  }
}
loadGlossary();

// ── Caché en disco ───────────────────────────────────────────────────────────
const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(process.cwd(), rawDataDir);
const CACHE_FILE = path.join(DATA_DIR, "i18n-en.json");

let cache = new Map();
try {
  if (fs.existsSync(CACHE_FILE)) {
    const obj = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8") || "{}");
    cache = new Map(Object.entries(obj));
  }
} catch {
  cache = new Map();
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await fs.promises.writeFile(CACHE_FILE, JSON.stringify(Object.fromEntries(cache)));
    } catch (e) {
      console.error("i18n: no se pudo guardar la caché →", e?.message || e);
    }
  }, 5000);
  if (saveTimer.unref) saveTimer.unref();
}

function remember(key, value) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  scheduleSave();
}

// ── Motores de traducción ────────────────────────────────────────────────────
// Cada motor recibe items [{ masked, result }] y rellena item.result cuando
// logra traducir. Se prueban en orden; los que fallen pasan al siguiente.
// Todo resultado se valida (mismos marcadores, con letras) antes de aceptarse.
const GOOGLE_URL = "https://translate.googleapis.com/translate_a/single";
const GOOGLE_CONCURRENCY = 5;
let _callSeq = 0;

// Formato de WhatsApp (*negrita*, _cursiva_, ~tachado~): los traductores a veces
// meten espacios dentro ("* Hola *"), y entonces WhatsApp ya no lo aplica.
// Se exige el mismo número de marcas que en el original (si no, se descarta la
// traducción) y se quitan los espacios pegados a las marcas.
function fixFormatting(source, text) {
  let out = text;
  for (const ch of ["*", "_", "~"]) {
    const esc = "\\" + ch;
    const countOf = (s) => (s.match(new RegExp(esc, "g")) || []).length;
    const a = countOf(source);
    const b = countOf(out);
    if (a !== b) return null; // se perdió o se inventó una marca de formato
    if (a > 0 && a % 2 === 0) {
      out = out.replace(new RegExp(esc + "([^" + esc + "\\n]+)" + esc, "g"), (_, x) => ch + x.trim() + ch);
    }
    // Si quedaron más espacios pegados a la marca que en el original (caso de
    // marcas en cantidad impar, donde no se puede reparar con seguridad),
    // es preferible dejar el español antes que mandar un formato roto.
    const adj = (str) => (str.match(new RegExp(esc + "[ \\t]|[ \\t]" + esc, "g")) || []).length;
    if (adj(out) > adj(source)) return null;
  }
  return out;
}

function acceptResult(item, text) {
  let t = normalizeMarkers(String(text || "")).trim();
  if (!t || !sameMarkers(item.masked, t) || !hasLetters(t)) return false;
  t = fixFormatting(item.masked, t);
  if (!t) return false;
  item.result = t;
  return true;
}

// Google Translate (gtx), una petición por línea con concurrencia limitada.
async function googleEngine(items) {
  const pending = items.filter((it) => !it.result);
  let next = 0;
  async function worker() {
    while (next < pending.length) {
      const it = pending[next++];
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        const url = `${GOOGLE_URL}?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(it.masked)}`;
        const res = await globalThis.fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = await res.json();
        const text = (data?.[0] || []).map((chunk) => chunk[0]).join("");
        acceptResult(it, text);
      } catch {
        /* se prueba con el siguiente motor */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(GOOGLE_CONCURRENCY, pending.length) }, worker));
}

function buildGeminiPrompt(items) {
  const lines = items.map((it, i) => `${i + 1}|${it.masked}`).join("\n");
  return (
    "Translate each line below from Spanish to natural English for a WhatsApp bot.\n" +
    "Rules: keep the numbering and the 'N|' prefix; keep every §N§ marker exactly as is; " +
    "keep emojis, symbols, line decorations and *bold*/_italic_ markers; do not translate " +
    "names like Pokémon, Yu-Gi-Oh, Esdeath; do not add explanations. " +
    "Output ONLY the translated lines in the same 'N|text' format.\n\n" +
    lines
  );
}

function parseNumbered(raw, count) {
  const out = new Array(count).fill(null);
  for (const ln of String(raw || "").split(/\r?\n/)) {
    const m = ln.match(/^\s*(\d+)\s*\|\s?(.*)$/);
    if (!m) continue;
    const idx = Number(m[1]) - 1;
    if (idx >= 0 && idx < count) out[idx] = m[2];
  }
  return out;
}

// Gemini (respaldo): lotes cortos porque el texto viaja en la URL de la API.
async function geminiEngine(items) {
  const pending = items.filter((it) => !it.result);
  if (!pending.length) return;
  for (const batch of makeBatches(pending)) {
    const { askGemini, resetGeminiSession } = require("./gemini");
    const uid = `i18n-${Date.now()}-${++_callSeq}`;
    try {
      const raw = await askGemini(uid, buildGeminiPrompt(batch));
      const parsed = parseNumbered(raw, batch.length);
      batch.forEach((it, i) => parsed[i] && acceptResult(it, parsed[i]));
    } catch {
      /* sin respaldo disponible: se queda en español */
    } finally {
      try { await resetGeminiSession(uid); } catch {}
    }
  }
}

let ENGINES = [googleEngine, geminiEngine];

// Para pruebas: reemplaza los motores (o restaura los de fábrica sin args).
function setEngines(list) {
  ENGINES = Array.isArray(list) && list.length ? list : [googleEngine, geminiEngine];
}

async function translateBatch(items) {
  for (const engine of ENGINES) {
    await engine(items);
    // Punto único de validación y caché: ningún resultado entra sin pasar por aquí.
    for (const it of items) {
      if (!it.result || it.cached) continue;
      if (acceptResult(it, it.result)) {
        remember(it.masked, it.result);
        it.cached = true;
      } else {
        it.result = null;
      }
    }
    if (items.every((it) => it.result)) break;
  }
}

function makeBatches(items) {
  const batches = [];
  let cur = [];
  let size = 0;
  for (const it of items) {
    if (cur.length && size + it.masked.length > BATCH_CHARS) {
      batches.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(it);
    size += it.masked.length + 8;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

// ── Traducción de un texto completo ──────────────────────────────────────────
async function translateText(text) {
  if (typeof text !== "string" || !text.trim()) return text;

  const lines = text.split("\n");
  const parsed = lines.map((line) => {
    const { masked, tokens } = maskLine(line);
    return { line, masked, tokens, result: null, needs: false };
  });

  for (const p of parsed) {
    if (!hasLetters(p.masked)) continue;
    // Glosario y caché primero: son líneas ya conocidas, aunque sean cortas.
    const hit = STATIC.get(p.masked) || cache.get(p.masked);
    if (hit) p.result = hit;
    else if (shouldTranslate(p.masked)) p.needs = true; // solo se consulta a un motor si hay texto que traducir
  }

  // Tope por mensaje: evita lanzar cientos de peticiones de golpe. Lo que
  // quede fuera sale en español (y se completa en mensajes siguientes).
  // El tope cuenta líneas DISTINTAS: las repetidas comparten una sola petición.
  const admitted = new Set();
  for (const p of parsed) {
    if (!p.needs) continue;
    if (admitted.has(p.masked)) continue;
    if (admitted.size >= MAX_LINES_PER_MESSAGE) p.needs = false;
    else admitted.add(p.masked);
  }
  const missing = parsed.filter((p) => p.needs);
  if (missing.length && AI_ENABLED) {
    // Misma línea repetida → una sola petición.
    const unique = [];
    const seen = new Map();
    for (const p of missing) {
      if (!seen.has(p.masked)) {
        const it = { masked: p.masked, result: null };
        seen.set(p.masked, it);
        unique.push(it);
      }
    }
    const jobs = makeBatches(unique).map((b) => translateBatch(b).catch(() => {}));
    await Promise.race([
      Promise.all(jobs),
      new Promise((resolve) => {
        const t = setTimeout(resolve, AI_TIMEOUT_MS);
        if (t.unref) t.unref();
      }),
    ]);
    for (const p of missing) {
      const it = seen.get(p.masked);
      p.result = it?.result || cache.get(p.masked) || null;
    }
  }

  return parsed
    .map((p) => (p.result ? unmaskLine(p.result, p.tokens) : p.line))
    .join("\n");
}

// ── Integración con sock.sendMessage ────────────────────────────────────────
async function translateContent(content) {
  try {
    if (currentLang() !== "en") return content;
    if (!content || typeof content !== "object") return content;
    if (typeof content.text === "string") {
      return { ...content, text: await translateText(content.text) };
    }
    if (typeof content.caption === "string") {
      return { ...content, caption: await translateText(content.caption) };
    }
  } catch (e) {
    console.error("i18n: fallo traduciendo, se envía en español →", e?.message || e);
  }
  return content;
}

module.exports = {
  SUPPORTED,
  DEFAULT_LANG,
  normalizeLang,
  getUserLang,
  setUserLang,
  currentLang,
  runAs,
  translateText,
  translateContent,
  setEngines,
  // expuestos para pruebas
  _maskLine: maskLine,
  _looksSpanish: looksSpanish,
  _shouldTranslate: (l) => shouldTranslate(maskLine(l).masked),
  _clearCache: () => cache.clear(),
};
