// lib/aiProvider.js
// ÚNICO punto de conexión con APIs de IA (texto e imagen).
// v2.6.182 · Texto con FreeLLMAPI de IA principal (auto/modelos, decisión
// de Jinn 2026-12-22), Alyacore de respaldo (cadena gptprompt → chatgpt →
// gemini → gpt5 → grok, orden por salud reciente) y Pollinations de último
// respaldo sin clave. Si FreeLLMAPI se queda sin saldo/cuota, avisa una
// sola vez por privado a Jinn (lib/freellmapi.js) y responde Alyacore.
// Si todo falla, error con `userMessage` claro (nunca silencio ni crudo).
// v2.6.204 · temperature/max_tokens, respuestas más estables y formato WhatsApp.

const settings = require("../settings");

function cfg() {
  return settings.ai || {};
}

const IA_DOWN_MESSAGE =
  "❄ Mi IA está caída o no responde ahora mismo. Ya reintenté varias veces; " +
  "prueba de nuevo en unos minutos o usa un comando directo (*!menu*).";

function iaDownError(detail) {
  const e = new Error(IA_DOWN_MESSAGE);
  e.code = "AI_UNAVAILABLE";
  e.userMessage = IA_DOWN_MESSAGE;
  e.detail = String(detail || "").slice(0, 300);
  return e;
}

function notConfigured(kind) {
  const e = new Error(
    `⚠️ La IA de ${kind} no está configurada todavía. Agrega la nueva API en settings.js → ai.${kind === "texto" ? "chat" : "image"}.`
  );
  e.code = "AI_NOT_CONFIGURED";
  e.userMessage = "❄ Mi IA no está configurada todavía. Avísale a Jinn o usa un comando directo (*!menu*).";
  return e;
}

function isChatConfigured() {
  const c = cfg().chat || {};
  try { if (require("./freellmapi").isConfigured()) return true; } catch {}
  return Boolean(c.baseUrl) || true; // Alyacore/Pollinations siempre de respaldo
}

function isImageConfigured() {
  const c = cfg().image || {};
  return Boolean(c.baseUrl);
}

async function postJson(url, body, { apiKey, timeoutMs = 60_000, headers = {} } = {}) {
  const h = { "Content-Type": "application/json", ...headers };
  if (apiKey) h.Authorization = `Bearer ${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: h,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await res.text();
  let data = null;
  try { data = JSON.parse(raw); } catch (_) {}
  if (!res.ok) {
    // v2.6.218 · Si el host responde una página HTML (Altare «This app isn't
    // responding», Cloudflare 502…), no se pega el HTML crudo en el chat.
    const txt = String(raw || "");
    if (/^\s*<(!doctype|html)/i.test(txt)) {
      const title = (txt.match(/<title[^>]*>([^<]{1,120})<\/title>/i) || [])[1] || "";
      const why = [502, 503, 504, 524].includes(res.status)
        ? "la API tardó demasiado o no respondió"
        : "la API devolvió una página de error";
      throw new Error(`HTTP ${res.status}: ${why}${title ? ` (${title.trim()})` : ""}`);
    }
    throw new Error(`HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
  return data ?? raw;
}

// ── Alyacore (GET con ?text=&prompt=) ─────────────────────────────────────
// Probado 2026-11-25:
//   /ai/gptprompt → OK. text = mensaje, prompt = instrucciones de sistema
//                   (acepta ~6000 caracteres). Respuesta: { result }.
//   /ai/gemini    → responde, pero a veces devuelve una etiqueta tipo
//                   "Action Execution / Device Control - Other" en vez de
//                   contestar; se filtra. Solo acepta `text`.
//   /ai/grok      → HTTP 403 del servicio (caído).
//   /ai/chatgpt   → OK. Ignora `prompt`, así que la personalidad va dentro
//                   de `text`. Respuesta: { result }.
//   /ai/gpt5      → HTTP 403 del servicio (caído).
// No aceptan POST (devuelven HTML), así que todo va por GET.
// El servidor corta URLs grandes (HTTP 414 desde ~10 KB codificados), así
// que se mide el tamaño YA codificado y se recorta hasta que quepa.
const ALYA_URL_BUDGET = 7000; // caracteres codificados para text + prompt
const encLen = (x) => encodeURIComponent(String(x || "")).length;
function fitEncoded(aly, str, budget) {
  let max = Math.min(String(str || "").length, budget);
  let out = aly.compactForGet(str, max);
  while (max > 200 && encLen(out) > budget) {
    max = Math.floor(max * 0.85);
    out = aly.compactForGet(str, max);
  }
  return out;
}
const _fails = new Map(); // fallos seguidos por endpoint

// v2.6.27 · Salud reciente por proveedor: la cadena ya no es de orden fijo
// (siempre gptprompt primero aunque lleve fallando). El proveedor que más
// falla últimamente baja al final; el que respondió bien hace poco sube.
const _health = new Map(); // name → { ok, fail, lastOk, lastFail }
const HEALTH_WINDOW_MS = 10 * 60 * 1000; // fallos de los últimos 10 min

function _healthGet(name) {
  let h = _health.get(name);
  if (!h) { h = { ok: 0, fail: 0, lastOk: 0, lastFail: 0 }; _health.set(name, h); }
  return h;
}

/**
 * Ordena la cadena de proveedores por fiabilidad reciente (pura, testeable).
 * health: Map o objeto { [name]: { ok, fail, lastOk, lastFail } }.
 * Menos fallos recientes primero; a igualdad, el éxito más reciente primero;
 * si no hay datos, manda el orden configurado.
 */
function sortProviders(chain, health) {
  const now = Date.now();
  const get = (name) => {
    if (!health) return { ok: 0, fail: 0, lastOk: 0, lastFail: 0 };
    const h = typeof health.get === "function" ? health.get(name) : health[name];
    return h || { ok: 0, fail: 0, lastOk: 0, lastFail: 0 };
  };
  return [...chain].sort((a, b) => {
    const ha = get(a), hb = get(b);
    const fa = (ha.lastFail && now - ha.lastFail <= HEALTH_WINDOW_MS) ? (ha.fail || 0) : 0;
    const fb = (hb.lastFail && now - hb.lastFail <= HEALTH_WINDOW_MS) ? (hb.fail || 0) : 0;
    if (fa !== fb) return fa - fb;
    if ((ha.lastOk || 0) !== (hb.lastOk || 0)) return (hb.lastOk || 0) - (ha.lastOk || 0);
    return 0; // empate: mantiene el orden configurado (sort estable)
  });
}

function getProviderOrder(chain) {
  return sortProviders(chain, _health);
}

function looksLikeJunk(text) {
  const t = String(text || "").trim();
  if (!t) return true;
  // Etiquetas de clasificación que a veces devuelve /ai/gemini
  if (t.length < 80 && /^[A-Z][\w ]+( \/ [\w ]+)+( - \w+)?$/.test(t)) return true;
  if (/^(error|http \d{3}|bad request|too many requests|rate limit|unauthorized|forbidden)\b/i.test(t)) return true;
  if (/^(as an ai|como (una )?ia|soy (chatgpt|gemini|un modelo de lenguaje))\b/i.test(t)) return true;
  return false;
}

function historyToText(history, prompt) {
  const lines = [];
  for (const m of (history || []).slice(-6)) {
    if (!m?.content) continue;
    lines.push(`${m.role === "assistant" ? "Esdeath" : "Usuario"}: ${String(m.content).slice(0, 500)}`);
  }
  if (lines.length) lines.unshift("[Historial reciente: puede contener errores o datos viejos; el contexto en vivo y las herramientas mandan.]");
  if (!lines.length) return String(prompt || "");
  lines.push(`Usuario: ${prompt}`);
  return lines.join("\n");
}

/** Cabeza+cola: conserva núcleo inicial y contexto final al recortar. */
function headTail(str, max) {
  const t = String(str || "");
  if (t.length <= max) return t;
  const head = Math.floor(max * 0.55);
  return t.slice(0, head) + "\n[…]\n" + t.slice(-(max - head - 5));
}

async function chatAlyacore({ system, history, prompt, timeoutMs, budgetMs }) {
  const aly = require("./alyacoreDl");
  const chain = getProviderOrder(cfg().alyacoreChain || ["gptprompt", "chatgpt", "gemini", "gpt5", "grok", "deepseek", "gpt", "openai"]);
  const textAll = fitEncoded(aly, historyToText(history, prompt), Math.floor(ALYA_URL_BUDGET * 0.45));
  const sys = system ? fitEncoded(aly, String(system), ALYA_URL_BUDGET - encLen(textAll)) : "";
  const errors = [];

  // v2.6.192 · Presupuesto total Alyacore: antes eran 8 endpoints en
  // serie × 25 s = hasta 200 s con el «Pensando…» colgado. Ahora cada
  // endpoint espera máx. 15 s y la cadena entera máx. budgetMs (40 s
  // por defecto); agotado el presupuesto se pasa al respaldo.
  const deadline = Date.now() + (budgetMs || 40_000);
  for (const name of chain) {
    const remaining = deadline - Date.now();
    if (remaining < 3_000) { errors.push("presupuesto Alyacore agotado"); break; }
    const breaker = `ai-${name}`;
    if (aly.alyacoreBreakerOpen(breaker)) { errors.push(`${name}: en pausa`); continue; }
    // Solo gptprompt acepta instrucciones aparte (chatgpt recibe `prompt`
    // pero lo ignora: contesta "soy ChatGPT"); al resto se le antepone
    // una versión corta de la personalidad dentro del texto.
    const params = name === "gptprompt"
      ? (sys ? { text: textAll, prompt: sys } : { text: textAll })
      : { text: fitEncoded(aly, sys ? `${headTail(sys, 900)}\n\n${textAll}` : textAll, ALYA_URL_BUDGET) };
    try {
      const r = await aly.fetchAlyacoreDl(`/ai/${name}`, params, {
        timeoutMs: Math.min(timeoutMs || 15_000, Math.max(3_000, deadline - Date.now())),
      });
      const j = r.json || {};
      const text = j.result ?? j.response ?? j.answer ?? j.data?.result ?? j.data?.response ?? (typeof j.data === "string" ? j.data : null);
      if (looksLikeJunk(text)) throw new Error("respuesta vacía o inválida");
      aly.alyacoreBreakerReset(breaker);
      _fails.delete(name);
      // v2.6.27 · Anotar salud: este proveedor respondió bien ahora.
      { const h = _healthGet(name); h.ok += 1; h.fail = 0; h.lastOk = Date.now(); }
      // El historial va como "Usuario:/Esdeath:" y a veces la IA repite la etiqueta.
      const clean = String(text).trim().replace(/^(?:\*{0,2}Esdeath\*{0,2}\s*:\s*)+/i, "").trim() || String(text).trim();
      return { text: clean, thinking: "", tokens: null, provider: name };
    } catch (e) {
      errors.push(`${name}: ${String(e?.message || e).replace(/(key|apikey)=[^&\s]+/gi, "$1=***").slice(0, 120)}`);
      // v2.6.27 · Anotar salud: este proveedor falló ahora (baja en el orden).
      { const h = _healthGet(name); h.fail += 1; h.lastFail = Date.now(); }
      // Se salta 3 min solo tras 2 fallos seguidos (un fallo suelto no lo pausa).
      const n = (_fails.get(name) || 0) + 1;
      _fails.set(name, n);
      if (n >= 2) { aly.alyacoreBreakerTrip(breaker, 3 * 60_000); _fails.delete(name); }
    }
  }
  throw new Error(`No pude contactar la IA.\n• ${errors.join("\n• ")}`);
}

/** Fallback de texto sin clave (cuando Alyacore falla). */
async function chatTextFallback({ system, history = [], prompt, timeoutMs } = {}) {
  const user = String(prompt || "").trim();
  if (!user) return null;
  const sys = headTail(system, 700);
  const hist = (history || [])
    .slice(-4)
    .map((m) => `${m.role === "assistant" ? "Asistente" : "Usuario"}: ${String(m.content || "").slice(0, 200)}`)
    .join("\n");
  const full = [sys && `Sistema: ${sys}`, hist, `Usuario: ${user}`, "Asistente:"].filter(Boolean).join("\n");
  // Pollinations text (sin API key)
  const url = "https://text.pollinations.ai/" + encodeURIComponent(headTail(full, 1500));
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), Math.min(timeoutMs || 30_000, 35_000));
  try {
    const res = await fetch(url, {
      headers: { accept: "text/plain", "user-agent": "EsdeathBot/2.6.130" },
      signal: ctrl.signal,
    });
    const text = (await res.text()).trim();
    if (!res.ok || !text || text.length < 1) return null;
    if (looksLikeJunk(text)) return null;
    const clean = text.replace(/^(?:\*{0,2}Esdeath\*{0,2}\s*:\s*)+/i, "").trim() || text;
    return { text: clean.slice(0, 4000), thinking: "", tokens: null, provider: "pollinations" };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Chat de texto v2.6.194: FreeLLMAPI principal (decisión de Jinn
 * 2026-12-22: Alyacore de primero no le sirve) → Alyacore respaldo →
 * Pollinations último respaldo. Si todo falla, error claro.
 */
async function chat({ system, history = [], prompt, timeoutMs } = {}) {
  if (!(cfg().chat || {}).baseUrl) {
    // v2.6.194 · Presupuesto total repartido: FreeLLMAPI 40 s →
    // Alyacore 25 s → Pollinations 10 s (techo total 75 s).
    const totalBudget = timeoutMs || 75_000;
    const t0 = Date.now();
    const left = () => Math.max(0, totalBudget - (Date.now() - t0));
    try {
      const fl = require("./freellmapi");
      const r = await fl.chat({ system, history, prompt, timeoutMs: Math.min(40_000, left()) });
      if (r) return r;
      console.warn("[ia] FreeLLMAPI sin respuesta, paso a Alyacore de respaldo");
    } catch (e) {
      console.warn(`[ia] FreeLLMAPI error: ${String(e?.message || e).slice(0, 200)}`);
    }
    if (left() > 3_000) {
      try {
        return await chatAlyacore({ system, history, prompt, budgetMs: Math.min(25_000, left()) });
      } catch (alyErr) {
        console.warn(`[ia] Alyacore sin respuesta: ${String(alyErr?.message || alyErr).slice(0, 200)}`);
      }
    }
    if (left() > 2_000) {
      try {
        const fb = await chatTextFallback({ system, history, prompt, timeoutMs: Math.min(12_000, left()) });
        if (fb) return fb;
      } catch (_) {}
    }
    throw iaDownError("FreeLLMAPI y Alyacore no respondieron");
  }
  if (!isChatConfigured()) throw notConfigured("texto");
  const c = cfg().chat;
  const messages = [];
  if (system) messages.push({ role: "system", content: String(system) });
  for (const m of history) if (m?.content) messages.push({ role: m.role, content: String(m.content) });
  messages.push({ role: "user", content: String(prompt || "") });
  const data = await postJson(
    c.baseUrl,
    {
      model: c.model,
      messages,
      temperature: Number(c.temperature) || 0.7,
      max_tokens: Number(c.max_tokens) || 1024,
    },
    { apiKey: c.apiKey, timeoutMs: timeoutMs || c.timeoutMs || 60_000 }
  );
  const text =
    (typeof data === "string" ? data : null) ||
    data?.choices?.[0]?.message?.content ||
    data?.text || data?.response || data?.result || data?.answer;
  if (!text) throw new Error("La API de IA respondió sin texto");
  return {
    text: String(text).trim(),
    thinking: data?.choices?.[0]?.message?.reasoning_content || data?.thinking || "",
    tokens: data?.usage?.total_tokens ?? null,
  };
}

/**
 * Generar o editar imagen.
 * @param {object} p
 * @param {string} p.prompt
 * @param {string} [p.imageUrl]  URL pública de la imagen a editar (si es edición)
 * @returns {Promise<string[]>} URLs (o data URIs) de las imágenes resultantes
 */
async function image({ prompt, imageUrl, width, height, timeoutMs } = {}) {
  if (!isImageConfigured()) throw notConfigured("imagen");
  const c = cfg().image;
  const body = { model: c.model, prompt: String(prompt || "") };
  if (imageUrl) body.image = imageUrl;
  if (width && height) body.size = `${width}x${height}`;
  const data = await postJson(c.baseUrl, body, {
    apiKey: c.apiKey,
    // La API corre los motores en carrera con total máximo 150 s;
    // el bot espera 180 s para no cortar antes que ella (antes 120 s
    // y !editar moría por timeout con la cola de Kontext).
    timeoutMs: timeoutMs || Math.max(c.timeoutMs || 0, 180_000),
  });
  const out = [];
  const push = (x) => { if (typeof x === "string" && x) out.push(x); };
  for (const d of data?.data || []) {
    push(d?.url);
    if (d?.b64_json) out.push(`data:image/png;base64,${d.b64_json}`);
  }
  for (const im of data?.images || []) push(typeof im === "string" ? im : im?.url);
  push(data?.url); push(data?.image_url); push(data?.image);
  if (!out.length) throw new Error("La API de imagen no devolvió ninguna imagen");
  // v2.6.209: la API manda la misma URL en `images` y en `image_url`;
  // sin esto el bot enviaba la imagen dos veces.
  return [...new Set(out)];
}

module.exports = {
  chatTextFallback, chat, chatAlyacore, image, headTail, historyToText, isChatConfigured, isImageConfigured, sortProviders, getProviderOrder, IA_DOWN_MESSAGE };
