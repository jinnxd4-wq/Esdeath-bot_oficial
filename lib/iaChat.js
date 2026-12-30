// lib/iaChat.js
// La IA de chat usa lib/aiProvider.js: FreeLLMAPI principal,
// Alyacore de respaldo, Pollinations último respaldo (v2.6.182).
//
// Guardamos un historial local corto por usuario para simular hilo
// cuando el backend no mantiene sesión (o como respaldo del chatId).

const aiProvider = require("./aiProvider");
const { wrapPrompt, systemPrompt } = require("./esdeathPersonality");
const gossipGuard = require("./ownerGossipGuard"); // v2.6.193 anti-chismes sobre Jinn
const fs = require("fs");
const path = require("path");
const MAX_HISTORY = 12; // pares user/assistant a recordar

// v2.6.27 · Memoria persistente: el hilo se guardaba solo en RAM y se perdía
// en cada reinicio/redeploy. Ahora vive en data/ai-threads.json (máx. 100
// hilos, 8 pares cada uno). El archivo se puede borrar para "olvidar todo".
const THREADS_FILE = process.env.AI_THREADS_FILE || path.join(__dirname, "..", "data", "ai-threads.json");
const MAX_THREADS = 200;

/** userId → [{ role: 'user'|'assistant', content }] */
const threads = new Map();
let _threadsLoaded = false;
let _threadsDirty = false;

function loadThreads() {
  if (_threadsLoaded) return;
  _threadsLoaded = true;
  try {
    const raw = JSON.parse(fs.readFileSync(THREADS_FILE, "utf8"));
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw)) {
        if (Array.isArray(v) && v.length) {
          // v2.6.193 · Historial ya contaminado con chismes sobre Jinn:
          // se sanea al cargar y se reescribe limpio en disco.
          const sliced = v.slice(-MAX_HISTORY * 2);
          const clean = gossipGuard.sanitizeHistory(sliced);
          if (clean !== sliced) _threadsDirty = true;
          threads.set(k, clean);
        }
      }
      if (_threadsDirty) saveThreads();
    }
  } catch (_) {}
}

let _saver = null;
function saveThreads() {
  if (!_threadsDirty) return;
  _threadsDirty = false;
  try {
    // v2.6.33 · antes era writeFileSync en CADA mensaje de IA (stringify de
    // hasta 100 hilos en el hilo principal). Ahora se agrupa: como mucho una
    // escritura cada 2 s, y al apagar se vuelca lo pendiente (exit hook).
    if (!_saver) _saver = require("./debouncedSave").createDebouncedSaver(THREADS_FILE, { label: "ai-threads.json" });
    const obj = {};
    for (const [k, v] of [...threads.entries()].slice(-MAX_THREADS)) obj[k] = v;
    _saver.schedule(JSON.stringify(obj, null, 1));
  } catch (_) {}
}

function setThread(userId, next) {
  threads.set(userId, next);
  _threadsDirty = true;
  saveThreads();
}

/** Historial reciente sin marcadores TOOL (para el modo agente). */
function agentHistory(userId, pairs = 4) {
  loadThreads();
  const h = threads.get(userId) || [];
  return gossipGuard.sanitizeHistory(h)
    .filter((m) => m && m.content && !/<<<TOOL|"\s*action"\s*:/.test(String(m.content)))
    .slice(-pairs * 2);
}

/** Guarda la respuesta final del agente para que la recuerde (main.js la llama). */
function recordAssistantReply(userId, text) {
  // v2.6.193 · Si el modelo repitió un chisme sobre Jinn, no se guarda
  // como memoria: se guarda la corrección.
  const t = gossipGuard.guardOutput(String(text || "").trim()).slice(0, 2000);
  if (!t || /<<<TOOL/.test(t)) return false;
  loadThreads();
  const history = threads.get(userId) || [];
  if (history.length && history[history.length - 1].role === "assistant" && history[history.length - 1].content === t) return false;
  const next = [...history, { role: "assistant", content: t }];
  while (next.length > MAX_HISTORY * 2) next.shift();
  setThread(userId, next);
  return true;
}

/** Uso diario: key = `${day}__${userId}` → { count, lastAt } */
const usage = new Map();

const LIMITS = {
  // Sin límites (igual que bot principal). Premium mantiene beneficios en economía/gacha.
  normal:  { daily: 0, cooldownMs: 0 },
  premium: { daily: 0, cooldownMs: 0 },
};

let _premiumChecker = null;
function setPremiumChecker(fn) {
  _premiumChecker = typeof fn === "function" ? fn : null;
}
function isPremiumSock(sock) {
  try {
    return Boolean(_premiumChecker && _premiumChecker(sock));
  } catch {
    return false;
  }
}

function dayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getUsage(userId) {
  const key = `${dayKey()}__${userId}`;
  let entry = usage.get(key);
  if (!entry) {
    entry = { count: 0, lastAt: 0 };
    usage.set(key, entry);
  }
  return entry;
}

function checkIaLimit(userId, sock, isMainBot = false) {
  // Sin límites: todos como bot principal.
  return { ok: true, remaining: Infinity, limit: 0, premium: true };

  const premium = isMainBot || isPremiumSock(sock);
  const lim = premium ? LIMITS.premium : LIMITS.normal;
  const entry = getUsage(userId);

  const now = Date.now();
  if (entry.lastAt && now - entry.lastAt < lim.cooldownMs) {
    const wait = Math.ceil((lim.cooldownMs - (now - entry.lastAt)) / 1000);
    return {
      ok: false,
      reason:
        `⏳ Espera *${wait}s* antes de volver a usar la IA.` +
        (premium ? "" : "\n> Los bots *premium* tienen cooldown más bajo."),
    };
  }

  if (lim.daily > 0 && entry.count >= lim.daily) {
    return {
      ok: false,
      reason:
        `🚫 Llegaste al límite diario de *${lim.daily}* mensajes con la IA.\n` +
        `> Se reinicia a las 00:00 UTC.\n` +
        `> Los bots *premium* no tienen este límite.`,
    };
  }

  return {
    ok: true,
    remaining: lim.daily > 0 ? lim.daily - entry.count : Infinity,
    limit: lim.daily,
    premium,
  };
}

function consumeIaLimit(userId) {
  const entry = getUsage(userId);
  entry.count += 1;
  entry.lastAt = Date.now();
}

// WhatsApp usa *negrita* (un asterisco), no **negrita** ni "### títulos" de Markdown.
function waFormat(text) {
  return String(text || "")
    .replace(/\*\*(.+?)\*\*/gs, "*$1*")
    .replace(/__(.+?)__/gs, "_$1_")
    .replace(/^#{1,6}\s+(.+)$/gm, "*$1*");
}

function iaUserId(sender, chatId) {
  return `${sender || "anon"}__${chatId || "global"}`;
}

async function askIa(userId, message, opts = {}) {
  const trimmed = (message || "").trim();
  if (!trimmed) throw new Error("Escribe algo para preguntarle a la IA.");
  // v2.6.193 · Segunda línea anti-chismes (ruta directa/custom): sin
  // modelo y sin guardar el chisme en el historial.
  if (!opts.systemOverride && !opts.agentMode) {
    const hit = gossipGuard.detect(trimmed, { isOwner: opts.isOwner });
    if (hit) return hit.reply;
  }
  loadThreads();
  const history = threads.get(userId) || [];
  // v2.6.182 · Antes: systemOverride descartaba el contexto en vivo (el
  // agente no veía grupo/usuario/conteos) y el prompt completo (~29k) se
  // recortaba en el GET perdiendo reglas y fichas. Ahora override + runtime
  // al final (cola que sobrevive al recorte) y chat con prompt corto +
  // fichas exactas, que es lo que de verdad llega al modelo.
  const sys = opts.systemOverride
    ? String(opts.systemOverride) + (opts.runtimeContext && !String(opts.systemOverride).includes("CONTEXTO EN VIVO")
        ? "\n\nCONTEXTO EN VIVO (manda sobre el historial):\n" + String(opts.runtimeContext).slice(0, 1600)
        : "")
    : systemPrompt({ isOwner: opts.isOwner, runtimeContext: opts.runtimeContext, shortCatalogContext: opts.shortCatalogContext || opts.catalogContext, short: true });

  // v2.6.27 · En modo agente la IA también recuerda la conversación (antes
  // iba con historial vacío y olvidaba lo que se acababa de hablar). Se pasa
  // solo lo reciente y sin marcadores TOOL. El turno del usuario se anota
  // (sin duplicar) para que el siguiente mensaje tenga contexto.
  // v2.6.33 · agentHints (candidatos de comandos, ≤700 chars) se AÑADEN al
  // prompt que va al proveedor: antes se calculaban en aiAgent y se perdían
  // (askIa/aiProvider nunca los leían), así que el modelo jamás veía
  // los comandos candidatos. Van en textAll, que sí llega.
  const prompt = opts.agentHints
    ? trimmed + "\n\n" + String(opts.agentHints).trim()
    : trimmed;
  const r0 = await aiProvider.chat({
    system: sys,
    history: agentHistory(userId),
    prompt,
    // v2.6.192 · Presupuesto total de la llamada (la cadena reparte
    // Alyacore/FreeLLMAPI/Pollinations dentro de este tope).
    timeoutMs: opts.timeoutMs || 75_000,
  });
  // v2.6.193 · Salida: si el modelo afirmó un dato personal de Jinn
  // venido de un chisme, se sustituye por la corrección (los TOOL no).
  const text = gossipGuard.guardOutput(opts.agentMode ? r0.text : waFormat(r0.text));

  if (opts.agentMode) {
    const lastUser = [...history].reverse().find((m) => m.role === "user");
    if (!lastUser || lastUser.content !== trimmed) {
      const storedUser = opts.isOwner === true ? trimmed : (gossipGuard.containsClaim(trimmed) ? gossipGuard.PLACEHOLDER : trimmed);
      const next = [...history, { role: "user", content: storedUser, ...(opts.isOwner === true ? { owner: true } : {}) }];
      while (next.length > MAX_HISTORY * 2) next.shift();
      setThread(userId, next);
    }
    // La respuesta final del agente la anota main.js con recordAssistantReply
    // (aquí solo llega el JSON crudo de cada ronda, que no va al historial).
    return text;
  }
  const storedUser = opts.isOwner === true ? trimmed : (gossipGuard.containsClaim(trimmed) ? gossipGuard.PLACEHOLDER : trimmed);
  const next = [...history, { role: "user", content: storedUser, ...(opts.isOwner === true ? { owner: true } : {}) }, { role: "assistant", content: text }];
  while (next.length > MAX_HISTORY * 2) next.shift();
  setThread(userId, next);
  return text;
}

async function resetIaSession(userId) {
  loadThreads();
  threads.delete(userId);
  _threadsDirty = true;
  saveThreads();
  // Igual que resetDpkSession: el olvido es inmediato en disco.
  try { _saver && _saver.flushSync(); } catch (_) {}
}

// v2.6.98 · Reset por CHAT (no por usuario): en un privado, Jinn y la otra
// persona compartían el hilo `<otro>__<otro>` y un reset de un solo userId
// dejaba vivo el hilo contaminado. Borra TODOS los hilos de ese chat
// (cualquier remitente), Se usa en !ia reset cuando no es grupo.
function resetIaChat(chatId) {
  loadThreads();
  const suffix = `__${chatId || "global"}`;
  let n = 0;
  for (const k of [...threads.keys()]) {
    if (k === chatId || k.endsWith(suffix)) { threads.delete(k); n++; }
  }
  if (!n) return 0;
  _threadsDirty = true;
  saveThreads();
  try { _saver && _saver.flushSync(); } catch (_) {}
  return n;
}

module.exports = {
  askIa,
  
  
  resetIaSession,
  resetIaChat,
  
  iaUserId,
  checkIaLimit,
  consumeIaLimit,
  setPremiumChecker,
  isPremiumSock,
  recordAssistantReply,
  agentHistory,
  LIMITS,
  // Solo para tests.
  __test: { loadThreads, saveThreads, get threads() { return threads; } },
};
