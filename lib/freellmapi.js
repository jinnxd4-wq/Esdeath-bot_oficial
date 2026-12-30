// lib/freellmapi.js
// v2.6.182 · FreeLLMAPI vuelve como IA principal del bot (decisión de Jinn
// 2026-12-22): cliente OpenAI-compatible contra su FreeLLMAPI remota.
// Alyacore queda de respaldo y Pollinations de último respaldo
// (ver lib/aiProvider.js). La clave unificada NUNCA va en el código ni se
// muestra: viene en config.js del bot (sin variable del panel).
// Si faltara, este cliente se salta y la IA cae a Alyacore sin romper nada.
//
// Aviso de saldo v2.6.199: UNA vez por episodio real (estado persistente
// en data/freellm-balance-alert.json, releído de disco en cada decisión y
// escrito atómicamente: lo comparten principal, sub-bots y reinicios).
// El episodio solo se cierra tras recuperación SOSTENIDA (3 respuestas de
// chat seguidas y ≥10 min desde el aviso); un éxito suelto entre 429 o el
// sondeo /models NO lo cierra. Si sigue caído, reavisa como mucho cada 6 h.
// Sin spam.
//
// Gestión v2.6.201 (Jinn: «Hazla lo mejor posible»): la IA del bot ya no
// prueba los modelos a ciegas en orden fijo. Ahora lleva salud persistente
// por modelo en data/freellm-health.json (éxitos, fallos 429/5xx/timeout,
// latencia media, último éxito/fallo, compartida principal+sub-bots y
// escritura atómica), enfría cada modelo tras un 429 con backoff según
// Retry-After, ordena dinámicamente (modelos grandes con herramientas y
// contexto suficiente primero; dentro del nivel, el más sano y rápido),
// reparte el presupuesto de 40 s según la latencia histórica cortando
// rápido a los lentos, y tiene circuit breaker: si FreeLLMAPI falla
// entero varias veces seguidas se salta directo a Alyacore un rato corto
// y luego re-sondea con una petición real, sin hacer esperar a cada
// usuario. Logs [freellm] por intento. Sin tocar panel ni claves.
"use strict";
const fs = require("fs");
const path = require("path");

const DEFAULT_BASE = "https://esdeath-freellmapi.jinnxd4.workers.dev/v1";
const DEFAULT_MODELS = ["auto", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const ALERT_FILE =
  process.env.FREELLMAPI_ALERT_FILE ||
  path.join(__dirname, "..", "data", "freellm-balance-alert.json");
const HEALTH_FILE =
  process.env.FREELLMAPI_HEALTH_FILE ||
  path.join(__dirname, "..", "data", "freellm-health.json");
const REWARN_MS = 6 * 60 * 60 * 1000; // reaviso si sigue caído: 1 vez/6 h
const RECOVERY_SUCCESSES = 3; // respuestas de chat seguidas para cerrar episodio
const RECOVERY_MIN_MS = 10 * 60 * 1000; // y al menos 10 min desde el aviso

// v2.6.201 · Parámetros de gestión.
const COOLDOWN_BASE_MS = 60_000; // primer 429 sin Retry-After: 1 min
const COOLDOWN_MAX_MS = 30 * 60_000; // techo del enfriamiento por modelo
const BREAKER_FAILS = 3; // fallos enteros seguidos para abrir el breaker
const BREAKER_BASE_MS = 2 * 60_000; // pausa inicial saltando a Alyacore
const BREAKER_MAX_MS = 10 * 60_000;
const ATTEMPT_MIN_MS = 6_000; // intento mínimo útil
const ATTEMPT_MAX_MS = 20_000; // ningún modelo se come todo el presupuesto

// Reloj inyectable para tests (producción: Date.now).
let _nowFn = () => Date.now();
function nowMs() { return _nowFn(); }
function _setNow(fn) { _nowFn = typeof fn === "function" ? fn : () => Date.now(); }

function settingsAi() {
  try { return require("../settings").ai || {}; } catch { return {}; }
}

function enabled() {
  return !/^(0|false|no|off)$/i.test(String(process.env.FREELLMAPI_ENABLED || "").trim());
}

function baseUrl() {
  const ai = settingsAi();
  const raw =
    process.env.FREELLMAPI_BASE_URL ||
    ai.freellm?.baseUrl ||
    ai.freellmapi?.baseUrl ||
    DEFAULT_BASE;
  return String(raw).replace(/\/+$/, "");
}

function apiKey() {
  const ai = settingsAi();
  return String(
    process.env.FREELLMAPI_API_KEY ||
    process.env.FREELLMAPI_KEY ||
    ai.freellm?.apiKey ||
    ai.freellmapi?.apiKey ||
    ""
  ).trim();
}

function models() {
  const ai = settingsAi();
  const fromEnv = String(process.env.FREELLMAPI_MODELS || "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const fromSettings = ai.freellm?.models || ai.freellmapi?.models;
  const list = fromEnv.length ? fromEnv
    : Array.isArray(fromSettings) && fromSettings.length ? fromSettings
    : DEFAULT_MODELS;
  return [...new Set(list.map(String))];
}

function isConfigured() {
  return enabled() && Boolean(apiKey());
}

/** ¿El error es cuota/saldo agotado (no un fallo temporal cualquiera)? */
function isBalanceError(status, text) {
  const t = String(text || "");
  if (status === 402) return true;
  if (/insufficient|saldo|sin cr[eé]dito|out of credit|no credit|quota|billing|payment required|exhausted|limit exceeded/i.test(t)) return true;
  // 429 de FreeLLMAPI = proveedores/cuotas agotadas en ese momento.
  if (status === 429) return true;
  return false;
}

/**
 * v2.6.201 · Cuánto esperar tras un 429: cabecera Retry-After (segundos o
 * fecha HTTP) o el texto del proveedor («the first comes back in about
 * 4 hours»). Devuelve ms o null si no viene nada usable.
 */
function parseRetryAfterMs(headers, text, now = nowMs()) {
  try {
    const raw = headers && typeof headers.get === "function" ? headers.get("retry-after") : null;
    if (raw != null && String(raw).trim() !== "") {
      const secs = Number(raw);
      if (Number.isFinite(secs) && secs >= 0) return Math.round(secs * 1000);
      const when = Date.parse(String(raw));
      if (Number.isFinite(when)) return Math.max(0, when - now);
    }
  } catch {}
  const t = String(text || "");
  const m = t.match(/(?:comes back|back|retry|vuelve|espera|wait)[^0-9]{0,40}(\d+(?:\.\d+)?)\s*(hours?|horas?|minutes?|mins?|minutos?|seconds?|secs?|segundos?)/i)
    || t.match(/(\d+(?:\.\d+)?)\s*(hours?|horas?|minutes?|mins?|minutos?|seconds?|secs?|segundos?)[^a-z]{0,20}(?:back|retry|vuelve)/i);
  if (m) {
    const n = parseFloat(m[1]);
    const unit = m[2].toLowerCase();
    const mult = /^(h|hora)/.test(unit) ? 3600_000 : /^(m|min)/.test(unit) ? 60_000 : 1000;
    return Math.round(n * mult);
  }
  return null;
}

// ── Salud persistente por modelo (v2.6.201) ──────────────────────────────
// data/freellm-health.json, releído en cada decisión y escrito atómico:
// principal, sub-bots y reinicios comparten la misma salud.
function emptyModelHealth() {
  return {
    ok: 0, fail: 0, fail429: 0, fail5xx: 0, failTimeout: 0, failOther: 0,
    emaMs: 0, lastOkAt: 0, lastFailAt: 0, lastError: "",
    cooldownUntil: 0, cooldownStreak: 0, failStreak: 0,
  };
}

function loadHealth() {
  try {
    const st = JSON.parse(fs.readFileSync(HEALTH_FILE, "utf8"));
    if (st && typeof st === "object") {
      st.models = st.models && typeof st.models === "object" ? st.models : {};
      st.breaker = st.breaker && typeof st.breaker === "object" ? st.breaker : {};
      return st;
    }
  } catch {}
  return { models: {}, breaker: {}, lastModel: "", lastOkAt: 0 };
}

function saveHealth(st) {
  try {
    fs.mkdirSync(path.dirname(HEALTH_FILE), { recursive: true });
    const tmp = `${HEALTH_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(st, null, 2));
    fs.renameSync(tmp, HEALTH_FILE);
    return true;
  } catch { return false; }
}

function modelHealth(st, name) {
  if (!st.models[name]) st.models[name] = emptyModelHealth();
  return { ...emptyModelHealth(), ...st.models[name] };
}

/**
 * Nivel del modelo: 0 = ruta grande (auto, contexto y herramientas),
 * 1 = grande, 2 = medio, 3 = ligero/menor contexto. Solo se degrada de
 * nivel si el nivel mejor está en enfriamiento o fallando, y queda en log.
 */
function modelTier(name) {
  const n = String(name || "").toLowerCase();
  if (n === "auto") return 0;
  if (/(lite|mini|small|nano|tiny|[-_/](7|8|9)b\b)/.test(n)) return 3;
  if (/(pro|max|large|opus|sonnet|ultra|[-_/](32|70|72|120|405)b\b|gpt-5|gemini-3)/.test(n)) return 1;
  return 2;
}

/** Puntuación de salud dentro del nivel: menor = probar antes. */
function healthScore(h, now) {
  let score = 0;
  // Fallos recientes pesan mucho; los viejos se olvidan.
  if (h.lastFailAt && now - h.lastFailAt < 10 * 60_000) score += (h.failStreak || 0) * 1000;
  else if (h.lastFailAt && now - h.lastFailAt < 60 * 60_000) score += (h.failStreak || 0) * 200;
  // Latencia histórica: un modelo sano pero lento va detrás de uno rápido.
  if (h.emaMs) score += Math.min(900, h.emaMs / 20);
  // Sin datos: detrás de un modelo ya probado sano, delante de uno fallando.
  if (!h.ok && !h.fail) score += 100;
  return score;
}

/**
 * Plan de intentos (puro, testeable): orden dinámico + presupuesto por
 * intento según latencia histórica, sin pasar el presupuesto total.
 * Los modelos en enfriamiento se saltan; si TODOS lo están, se prueba
 * solo el que vuelve antes (una petición real barata de sondeo).
 */
function planAttempts(list, health, budgetMs, now = nowMs()) {
  const st = health || { models: {} };
  const entries = list.map((name, idx) => {
    const h = modelHealth(st, name);
    return { name, idx, h, tier: modelTier(name), cooling: h.cooldownUntil > now };
  });
  const ready = entries.filter((e) => !e.cooling);
  const cooling = entries.filter((e) => e.cooling);
  let chosen;
  let probeOnly = false;
  if (ready.length) {
    chosen = [...ready].sort((a, b) =>
      a.tier - b.tier ||
      healthScore(a.h, now) - healthScore(b.h, now) ||
      a.idx - b.idx);
  } else if (cooling.length) {
    chosen = [[...cooling].sort((a, b) => a.h.cooldownUntil - b.h.cooldownUntil)[0]];
    probeOnly = true;
  } else {
    chosen = [];
  }
  // Presupuesto: cada intento espera según su latencia histórica
  // (2,5× la media, entre 6 y 20 s), dejando sitio a los siguientes.
  let remaining = Math.max(0, budgetMs || 0);
  const plan = chosen.map((e, i) => {
    const leftAfter = chosen.length - i - 1;
    const reserve = leftAfter * ATTEMPT_MIN_MS;
    let want = e.h.emaMs ? Math.round(e.h.emaMs * 2.5) : ATTEMPT_MAX_MS;
    want = Math.max(ATTEMPT_MIN_MS, Math.min(ATTEMPT_MAX_MS, want));
    // Modelo históricamente lento con alternativas sanas: corte rápido.
    if (e.h.emaMs > 15_000 && leftAfter > 0) want = Math.min(want, 10_000);
    const timeoutMs = Math.max(0, Math.min(want, remaining - reserve));
    const finalMs = timeoutMs >= 3_000 ? timeoutMs : Math.min(want, remaining);
    remaining -= finalMs;
    return { model: e.name, tier: e.tier, timeoutMs: finalMs, cooling: e.cooling, probeOnly };
  }).filter((p) => p.timeoutMs >= 1_000);
  return { plan, skippedCooling: cooling.map((e) => ({ model: e.name, cooldownUntil: e.h.cooldownUntil })), probeOnly };
}

function recordAttempt(model, { ok, ms, status, balance, timeout, retryAfterMs, error } = {}, now = nowMs()) {
  const st = loadHealth();
  const h = modelHealth(st, model);
  if (ok) {
    h.ok += 1;
    h.failStreak = 0;
    h.cooldownStreak = 0;
    h.cooldownUntil = 0;
    h.lastOkAt = now;
    h.lastError = "";
    if (ms > 0) h.emaMs = h.emaMs ? Math.round(h.emaMs * 0.6 + ms * 0.4) : Math.round(ms);
    st.lastModel = model;
    st.lastOkAt = now;
    // Éxito real: breaker cerrado y contador a cero.
    st.breaker = { consecFullFails: 0, openUntil: 0, opens: 0 };
  } else {
    h.fail += 1;
    h.failStreak = (h.failStreak || 0) + 1;
    h.lastFailAt = now;
    h.lastError = String(error || "").slice(0, 160);
    if (status === 429 || balance) {
      h.fail429 += 1;
      h.cooldownStreak = (h.cooldownStreak || 0) + 1;
      const backoff = Math.min(COOLDOWN_MAX_MS, COOLDOWN_BASE_MS * 2 ** (h.cooldownStreak - 1));
      const wait = Math.min(COOLDOWN_MAX_MS, Math.max(backoff, retryAfterMs || 0));
      h.cooldownUntil = now + wait;
    } else if (timeout) {
      h.failTimeout += 1;
      if (ms > 0) h.emaMs = h.emaMs ? Math.round(h.emaMs * 0.6 + ms * 0.4) : Math.round(ms);
    } else if (status >= 500) {
      h.fail5xx += 1;
      // 5xx repetido: enfriamiento corto para no martillar al proveedor.
      if (h.failStreak >= 2) h.cooldownUntil = now + Math.min(COOLDOWN_MAX_MS, COOLDOWN_BASE_MS * h.failStreak);
    } else {
      h.failOther += 1;
    }
  }
  st.models[model] = h;
  saveHealth(st);
  return h;
}

/** Fallo entero de FreeLLMAPI: alimenta el circuit breaker. */
function recordFullFailure(now = nowMs()) {
  const st = loadHealth();
  const b = st.breaker || {};
  b.consecFullFails = (b.consecFullFails || 0) + 1;
  if (b.consecFullFails >= BREAKER_FAILS) {
    b.opens = (b.opens || 0) + 1;
    const pause = Math.min(BREAKER_MAX_MS, BREAKER_BASE_MS * 2 ** (b.opens - 1));
    b.openUntil = now + pause;
    console.warn(`[freellm] circuit breaker abierto ${Math.round(pause / 1000)}s tras ${b.consecFullFails} fallos enteros seguidos; directo a Alyacore y re-sondeo al vencer`);
  }
  st.breaker = b;
  saveHealth(st);
  return b;
}

function breakerState(now = nowMs()) {
  const b = loadHealth().breaker || {};
  return {
    open: (b.openUntil || 0) > now,
    openUntil: b.openUntil || 0,
    consecFullFails: b.consecFullFails || 0,
  };
}

/** Resumen útil para !freellm, sin claves. */
function healthSummary(now = nowMs()) {
  const st = loadHealth();
  const list = models();
  const rows = list.map((name) => {
    const h = modelHealth(st, name);
    return {
      model: name, tier: modelTier(name), ok: h.ok, fail: h.fail,
      fail429: h.fail429, fail5xx: h.fail5xx, failTimeout: h.failTimeout,
      emaMs: h.emaMs || 0, lastOkAt: h.lastOkAt || 0, lastFailAt: h.lastFailAt || 0,
      cooldownUntil: h.cooldownUntil || 0, cooling: (h.cooldownUntil || 0) > now,
      lastError: h.lastError || "",
    };
  });
  return {
    lastModel: st.lastModel || "",
    lastOkAt: st.lastOkAt || 0,
    breaker: breakerState(now),
    models: rows,
  };
}

// ── Aviso privado único por episodio ─────────────────────────────────────
// v2.6.199 · Causa del spam visto en vivo (3 avisos iguales en 13 min):
// recordSuccess() cerraba el episodio con UN solo éxito —y status() lo
// llamaba al responder el sondeo /models, que no gasta cuota de chat—,
// así que el siguiente 429 abría "otro episodio" y reavisaba. Además el
// estado se cacheaba en memoria sin releer disco. Ahora: estado releído
// siempre, escritura atómica, reclamo persistente antes de enviar y
// cierre solo con recuperación sostenida de chat.
let _alertInFlight = null;

function loadAlertState() {
  try {
    const st = JSON.parse(fs.readFileSync(ALERT_FILE, "utf8"));
    return st && typeof st === "object" ? st : {};
  } catch { return {}; }
}

function saveAlertState(st) {
  try {
    fs.mkdirSync(path.dirname(ALERT_FILE), { recursive: true });
    const tmp = `${ALERT_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(st, null, 2));
    fs.renameSync(tmp, ALERT_FILE);
    return true;
  } catch { return false; }
}

/**
 * Avisa a Jinn por privado una sola vez por episodio de saldo agotado
 * (reaviso como mucho cada 6 h si sigue caído). El reclamo se persiste
 * ANTES de enviar: principal, sub-bots y reinicios comparten el mismo
 * archivo y no duplican. Si el envío falla, se libera el reclamo.
 */
async function notifyBalanceOnce(detail, now = nowMs()) {
  if (_alertInFlight) return _alertInFlight;
  _alertInFlight = (async () => {
    const st = loadAlertState();
    if (st.alerted && now - (st.alertedAt || 0) < REWARN_MS) {
      return { notified: false, reason: "ya-avisado" };
    }
    const claimAt = now;
    st.alerted = true;
    st.alertedAt = claimAt;
    st.successStreak = 0;
    saveAlertState(st);
    let sent = false;
    try {
      const { notifyOwner } = require("./apiHealth");
      sent = await notifyOwner(
        "⚠️ *Sin saldo/cuota en FreeLLMAPI*\n" +
        "La IA principal del bot se quedó sin cuota; mientras tanto responde Alyacore de respaldo.\n" +
        `Detalle: ${String(detail || "cuota agotada").slice(0, 160)}\n` +
        "Te aviso una sola vez por este episodio.",
        "balance"
      );
    } catch {}
    if (!sent) {
      const cur = loadAlertState();
      if (cur.alertedAt === claimAt) { cur.alerted = false; cur.alertedAt = 0; saveAlertState(cur); }
    }
    return { notified: sent, reason: sent ? "enviado" : "envio-fallo" };
  })();
  try { return await _alertInFlight; } finally { _alertInFlight = null; }
}

/**
 * Una respuesta de CHAT buena. Solo cierra el episodio con recuperación
 * sostenida: 3 seguidas y ≥10 min desde el aviso. Un éxito suelto entre
 * 429 (ruta auto con claves que van y vienen) no rearma el aviso.
 */
function recordSuccess(now = nowMs()) {
  const st = loadAlertState();
  if (st.alerted) {
    st.successStreak = (st.successStreak || 0) + 1;
    if (st.successStreak >= RECOVERY_SUCCESSES && now - (st.alertedAt || 0) >= RECOVERY_MIN_MS) {
      st.alerted = false;
      st.alertedAt = 0;
      st.successStreak = 0;
      st.recoveredAt = now;
    }
    saveAlertState(st);
  }
  _last.ok = true;
  _last.lastOkAt = now;
  _last.lastError = "";
}

/** Un 429/cuota rompe la racha de recuperación. */
function recordBalanceFailure() {
  const st = loadAlertState();
  if (st.alerted && st.successStreak) { st.successStreak = 0; saveAlertState(st); }
}

// ── Estado en memoria para !freellm / !version ───────────────────────────
const _last = { ok: null, model: "", lastOkAt: 0, lastErrorAt: 0, lastError: "", balanceDown: false };

function lastStatus() {
  const sum = healthSummary();
  return {
    ..._last,
    model: _last.model || sum.lastModel,
    lastOkAt: _last.lastOkAt || sum.lastOkAt,
    alerted: Boolean(loadAlertState().alerted),
    health: sum,
  };
}

async function postChat(model, messages, timeoutMs) {
  const res = await fetch(`${baseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey()}`,
    },
    body: JSON.stringify({
      model,
      messages,
      // v2.6.204 · personalidad más estable y respuestas acotadas a WhatsApp
      temperature: (() => { try { return Number(require("../settings").ai?.temperature) || 0.7; } catch { return 0.7; } })(),
      max_tokens: (() => { try { return Number(require("../settings").ai?.max_tokens) || 1024; } catch { return 1024; } })(),
      top_p: 0.9,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await res.text();
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  if (!res.ok) {
    const detail = String(data?.error?.message || raw || "").slice(0, 200);
    const e = new Error(`FreeLLMAPI HTTP ${res.status}: ${detail}`);
    e.status = res.status;
    e.balance = isBalanceError(res.status, detail);
    e.retryAfterMs = parseRetryAfterMs(res.headers, detail);
    throw e;
  }
  return data;
}

/**
 * Chat por FreeLLMAPI v2.6.201: orden dinámico por nivel y salud,
 * enfriamiento tras 429, presupuesto repartido por latencia histórica y
 * circuit breaker. Devuelve null si no está configurado o si todos
 * fallan (el llamador sigue con Alyacore). Nunca lanza por saldo: avisa
 * una vez y devuelve null.
 */
async function chat({ system, history = [], prompt, timeoutMs } = {}) {
  if (!isConfigured()) return null;
  const messages = [];
  if (system) messages.push({ role: "system", content: String(system) });
  for (const m of history || []) {
    if (m?.content) messages.push({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content) });
  }
  messages.push({ role: "user", content: String(prompt || "") });

  const budget = timeoutMs || 25_000;
  const start = nowMs();
  const deadline = start + budget;

  // Circuit breaker: abierto = directo a Alyacore sin hacer esperar.
  const br = breakerState(start);
  if (br.open) {
    console.warn(`[freellm] breaker abierto hasta ${new Date(br.openUntil).toISOString()}; salto a Alyacore sin esperar`);
    return null;
  }
  const halfOpenProbe = br.consecFullFails >= BREAKER_FAILS; // venció la pausa: esta petición real es el re-sondeo

  const list = models();
  const { plan, skippedCooling, probeOnly } = planAttempts(list, loadHealth(), budget, start);
  for (const s of skippedCooling) {
    if (!plan.some((p) => p.model === s.model)) {
      console.warn(`[freellm] ${s.model} en enfriamiento hasta ${new Date(s.cooldownUntil).toISOString()}; lo salto`);
    }
  }
  if (!plan.length) {
    console.warn("[freellm] sin modelos disponibles dentro del presupuesto; paso a Alyacore");
    recordFullFailure();
    return null;
  }
  const bestTier = Math.min(...list.map(modelTier));
  if (plan[0].tier > bestTier) {
    console.warn(`[freellm] degradando a modelo de nivel ${plan[0].tier} (${plan[0].model}): el nivel ${bestTier} está en enfriamiento o fallando`);
  }
  if (probeOnly) console.warn(`[freellm] todos en enfriamiento; sondeo real con ${plan[0].model} (el que vuelve antes)`);
  if (halfOpenProbe) console.warn("[freellm] re-sondeo tras pausa del breaker con petición real");

  const errors = [];
  let balanceError = null;
  // En re-sondeo solo se prueba el mejor modelo: barato y decisivo.
  const attempts = halfOpenProbe ? plan.slice(0, 1) : plan;
  let degradedLogged = plan[0].tier > bestTier;
  for (const attempt of attempts) {
    if (attempt.tier > bestTier && !degradedLogged) {
      console.warn(`[freellm] degradando a modelo de nivel ${attempt.tier} (${attempt.model}): el nivel ${bestTier} falló o está en enfriamiento`);
      degradedLogged = true;
    }
    const remaining = deadline - nowMs();
    if (remaining < 1_000) { errors.push("presupuesto FreeLLMAPI agotado"); break; }
    const waitMs = Math.min(attempt.timeoutMs, remaining);
    const t0 = nowMs();
    try {
      const data = await postChat(attempt.model, messages, waitMs);
      const ms = nowMs() - t0;
      const text = data?.choices?.[0]?.message?.content || data?.text || data?.response || "";
      if (!String(text).trim()) throw new Error("respuesta sin texto");
      console.log(`[freellm] ${attempt.model} ok ${ms}ms`);
      _last.model = attempt.model;
      _last.balanceDown = false;
      recordAttempt(attempt.model, { ok: true, ms });
      recordSuccess();
      return {
        text: String(text).trim(),
        thinking: data?.choices?.[0]?.message?.reasoning_content || "",
        tokens: data?.usage?.total_tokens ?? null,
        provider: "freellmapi",
        model: attempt.model,
      };
    } catch (e) {
      const ms = nowMs() - t0;
      const isTimeout = e?.name === "TimeoutError" || e?.name === "AbortError" || /timed? ?out|aborted/i.test(String(e?.message || ""));
      const motivo = e?.balance ? "cuota/429" : isTimeout ? "timeout" : e?.status ? `HTTP ${e.status}` : String(e?.message || e).slice(0, 80);
      console.warn(`[freellm] ${attempt.model} fallo ${ms}ms motivo=${motivo}`);
      errors.push(`${attempt.model}: ${String(e?.message || e).slice(0, 140)}`);
      _last.ok = false;
      _last.lastErrorAt = nowMs();
      _last.lastError = String(e?.message || e).slice(0, 200);
      const h = recordAttempt(attempt.model, {
        ok: false, ms, status: e?.status, balance: e?.balance,
        timeout: isTimeout, retryAfterMs: e?.retryAfterMs, error: e?.message,
      });
      if (e?.balance) {
        _last.balanceDown = true;
        balanceError = e;
        recordBalanceFailure();
        console.warn(`[freellm] ${attempt.model} en enfriamiento hasta ${new Date(h.cooldownUntil).toISOString()}`);
        // Un 429 no condena a los demás modelos: se prueban los
        // siguientes dentro del mismo presupuesto antes de Alyacore.
        continue;
      }
    }
  }
  recordFullFailure();
  if (balanceError) notifyBalanceOnce(balanceError.message).catch(() => {});
  console.warn(`[freellm] sin respuesta: ${errors.join(" | ").slice(0, 240)}`);
  return null;
}

/** Estado para !freellm: configuración + salud + sondeo ligero. */
async function status({ probe = true } = {}) {
  const out = {
    configured: isConfigured(),
    enabled: enabled(),
    baseUrl: baseUrl(),
    modelsConfigured: models(),
    models: null,
    healthy: null,
    last: lastStatus(),
    health: healthSummary(),
  };
  if (!out.configured || !probe) return out;
  try {
    const res = await fetch(`${baseUrl()}/models`, {
      headers: { Authorization: `Bearer ${apiKey()}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      out.healthy = false;
      out.lastError = `HTTP ${res.status}`;
      if (isBalanceError(res.status, await res.text().catch(() => ""))) {
        out.balanceDown = true;
        notifyBalanceOnce(`HTTP ${res.status} al consultar modelos`).catch(() => {});
      }
      return out;
    }
    const data = await res.json().catch(() => null);
    out.models = Array.isArray(data?.data) ? data.data.length : null;
    out.healthy = true;
    // v2.6.199 · /models responde sin gastar cuota de chat: NO cierra
    // el episodio de saldo ni rearma el aviso.
  } catch (e) {
    out.healthy = false;
    out.lastError = String(e?.message || e).slice(0, 160);
  }
  return out;
}

module.exports = {
  chat,
  status,
  lastStatus,
  isConfigured,
  isBalanceError,
  notifyBalanceOnce,
  recordSuccess,
  recordBalanceFailure,
  loadAlertState,
  // v2.6.201 · gestión
  loadHealth,
  healthSummary,
  planAttempts,
  modelTier,
  parseRetryAfterMs,
  recordAttempt,
  recordFullFailure,
  breakerState,
  _setNow,
  REWARN_MS, RECOVERY_SUCCESSES, RECOVERY_MIN_MS,
  COOLDOWN_BASE_MS, COOLDOWN_MAX_MS, BREAKER_FAILS, BREAKER_BASE_MS, BREAKER_MAX_MS,
  baseUrl,
  models,
  // Compatibilidad con el stub anterior:
  start() { return isConfigured(); },
  installed() { return true; },
  isReady() { return isConfigured(); },
  getKey() { return apiKey() ? "***" : ""; },
};
