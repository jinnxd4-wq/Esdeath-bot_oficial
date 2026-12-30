// lib/alyacoreDl.js — helper compartido de Alyacore con cascada de keys
// Usado por plugins (/plugins) y por main.js (vía re-export / patrones similares).
//
// Problema frecuente: una key (p.ej. la key de descargas de Alyacore) se queda sin saldo (HTTP 429
// rate_limit_balance) y todos los comandos de descarga/AI caen juntos.
// Solución: probar varias keys en orden hasta que una responda bien.
const { getBuffer, BROWSER_UA } = require("./getBuffer");

let _settings;
try {
  _settings = require("../settings");
} catch (_) {
  _settings = {};
}

// v2.6.111 · Base configurable: con ALYACORE_BASE (o settings.apis.alyacoreBase)
// el bot usa la API propia de Jinn en vez de Alyacore, sin tocar código.
const API_BASE = String(
  process.env.ALYACORE_BASE || _settings.apis?.alyacoreBase || "https://esdeath-api.go.altare.global" // v2.6.205
).replace(/\/$/, "");

/** Nombre visible de la API según la base: la propia si apunta a Altare/Vercel. */
function apiLabel() {
  return /altare|apiowo/i.test(API_BASE) ? "ES-DEATH.API" : "Alyacore";
}

/** Etiqueta de key para errores SIN material de la clave (v2.6.67). */
const keyLabel = (i) => `key#${i + 1}`;

/** Fragmento corto y saneado de una respuesta cruda para errores. */
function shortRaw(raw) {
  return String(raw || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[{}\[\]"]/g, " ")
    .replace(/[A-Za-z0-9_-]{24,}/g, "…")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/**
 * Lista de keys a probar (sin duplicados).
 * Orden: general (ALYACORE_KEY) → YT/descargas (ALYACORE_YT_KEY)
 * + cualquier extra en ALYACORE_KEYS (separadas por coma).
 */
function getAlyacoreKeys() {
  // Variables de entorno / settings. Si la base es Altare/ES-DEATH.API,
  // también metemos ESDEATH_API_KEY (owner) para que /ai/* no falle por key.
  const extra = String(process.env.ALYACORE_KEYS || "").split(",").map(s => s.trim()).filter(Boolean);
  const list = [
    process.env.ALYACORE_KEY || _settings.apis?.alyacore || "",
    process.env.ALYACORE_YT_KEY || _settings.apis?.alyacoreYt || "",
    ...extra,
  ];
  if (/altare|apiowo|esdeath/i.test(API_BASE)) {
    const owner =
      process.env.ESDEATH_API_KEY ||
      _settings.apis?.esdeathKey ||
      "";
    if (owner) list.unshift(owner); // owner primero en Altare
  }
  return list.filter((k, i, arr) => k && arr.indexOf(k) === i);
}

/** GET con cascada de keys (helper para main/plugins que armaban URL a mano) */
async function fetchAlyacoreUrl(path, params = {}, { timeoutMs = 60000 } = {}) {
  return fetchAlyacoreDl(path, params, { timeoutMs });
}

/** Key "principal" (compat con código viejo que lee API_KEY). */
const API_KEY = getAlyacoreKeys()[0] || "";

function isBalanceOrRateLimit(res, json, raw) {
  if (res && res.status === 429) return true;
  if (json && (json.code === 429 || json.type === "rate_limit_balance")) return true;
  const msg = String(json?.message || raw || "");
  return /saldo|solicitudes disponibles|rate.?limit|quota|insufficient/i.test(msg);
}

/**
 * GET a un endpoint de Alyacore con cascada de keys.
 * Prueba param `key` (convención descargas) y, si hace falta, `apikey`.
 * @returns {{ data: any, json: any, raw: string, keyUsed: string }}
 */
async function fetchAlyacoreDl(path, params = {}, { timeoutMs = 60000 } = {}) {
  const keys = getAlyacoreKeys();
  const errors = [];

  for (let ki = 0; ki < keys.length; ki++) { const key = keys[ki];
    // Algunos endpoints usan `key`, otros `apikey` — probamos ambos si el primero falla por param.
    for (const keyParam of ["key", "apikey"]) {
      const qs = new URLSearchParams({ [keyParam]: key, ...params });
      // No duplicar si params ya traía key/apikey
      if (params.key && keyParam === "apikey") continue;
      if (params.apikey && keyParam === "key") continue;

      const apiUrl = `${API_BASE}${path}?${qs.toString()}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(apiUrl, {
          headers: {
            accept: "application/json",
            "user-agent": BROWSER_UA,
            // Altare/ES-DEATH.API también acepta x-api-key
            ...(key ? { "x-api-key": key } : {}),
          },
          signal: ctrl.signal,
        });
        const raw = await res.text();
        let json;
        try {
          json = JSON.parse(raw);
        } catch {
          errors.push(`${keyLabel(ki)}/${keyParam}: no-JSON ${shortRaw(raw)}`);
          continue;
        }

        if (isBalanceOrRateLimit(res, json, raw)) {
          errors.push(`${keyLabel(ki)}: sin saldo (429)`);
          break; // siguiente key (no tiene sentido probar apikey con la misma key agotada)
        }

        if (!res.ok || json?.status === false || json?.success === false) {
          errors.push(
            `${keyLabel(ki)}/${keyParam}: ${json?.message || `HTTP ${res.status}`} ${shortRaw(raw)}`
          );
          // Si el error es de parámetro, prueba el otro nombre de key; si no, siguiente key
          const msg = String(json?.message || "").toLowerCase();
          if (/apikey|api key|parameter|parámetro|missing|falta/.test(msg)) {
            continue;
          }
          break;
        }

        try { require("./apiHealth").recordSuccess("alyacore"); } catch {}
        return {
          json,
          raw,
          data: json.data ?? json.result ?? json.resultados ?? json,
          keyUsed: key,
          via: apiLabel(),
        };
      } catch (e) {
        errors.push(`${keyLabel(ki)}/${keyParam}: ${e?.message || e}`);
        // Error de red o timeout: pasa directo a la otra key
        clearTimeout(timer);
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const detail = errors.slice(0, 5).join(" | ") || "sin respuesta";
  if (/sin saldo|429/.test(detail)) {
    try { require("./apiHealth").recordBalanceError("alyacore", detail); } catch {}
    throw new Error(
      `Alyacore sin saldo en todas las keys. Recarga o define ALYACORE_KEY / ALYACORE_YT_KEY en .env.\n🔧 ${detail}`
    );
  }
  throw new Error(`${apiLabel()} (${path}) falló: ${detail}`);
}

/**
 * POST JSON a Alyacore con cascada de keys (body con key y apikey).
 */
async function fetchAlyacorePost(path, params = {}, { timeoutMs = 60000 } = {}) {
  const keys = getAlyacoreKeys();
  const errors = [];

  for (let ki = 0; ki < keys.length; ki++) { const key = keys[ki];
    const apiUrl = `${API_BASE}${path}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const body = { key, apikey: key, ...params };
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          "user-agent": BROWSER_UA,
          ...(key ? { "x-api-key": key } : {}), // v2.6.205 · Altare
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const raw = await res.text();
      let json;
      try {
        json = JSON.parse(raw);
      } catch {
        errors.push(`${keyLabel(ki)}: no-JSON ${shortRaw(raw)}`);
        continue;
      }
      if (isBalanceOrRateLimit(res, json, raw)) {
        errors.push(`${keyLabel(ki)}: sin saldo (429)`);
        continue;
      }
      if (!res.ok || json?.status === false || json?.success === false) {
        errors.push(
          `${keyLabel(ki)}: ${json?.message || `HTTP ${res.status}`} ${shortRaw(raw)}`
        );
        continue;
      }
      try { require("./apiHealth").recordSuccess("alyacore"); } catch {}
      return {
        json,
        raw,
        data: json.data ?? json.result ?? json.resultados ?? json,
        keyUsed: key,
      };
    } catch (e) {
      errors.push(`${keyLabel(ki)}: ${e?.message || e}`);
    } finally {
      clearTimeout(timer);
    }
  }

  const detail = errors.slice(0, 5).join(" | ") || "sin respuesta";
  if (/sin saldo|429/.test(detail)) {
    try { require("./apiHealth").recordBalanceError("alyacore", detail); } catch {}
  }
  throw new Error(
    /sin saldo|429/.test(detail)
      ? `Alyacore sin saldo (POST). ${detail}`
      : `Alyacore POST (${path}) falló: ${detail}`
  );
}

/** Extrae el primer link de descarga de un objeto de respuesta Alyacore. */
function pickDlUrl(data) {
  if (!data || typeof data !== "object") return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const u = pickDlUrl(item);
      if (u) return u;
    }
    return null;
  }
  return (
    data.dl ||
    data.url ||
    data.download ||
    data.download_url ||
    data.link ||
    data.video ||
    data.audio ||
    data.mp3 ||
    data.media ||
    data.hd ||
    null
  );
}

/**
 * Descarga un video a Buffer (útil cuando WhatsApp rechaza URL directa).
 */
async function downloadVideoBuffer(url, referer) {
  return getBuffer(url, {
    timeoutMs: 180_000,
    headers: referer ? { Referer: referer } : undefined,
  });
}


// ── Pausa automática (circuit breaker) ─────────────────────────────────────
// Si Alyacore falla para un uso concreto (p. ej. IA sin saldo), se salta unos
// minutos para no sumar su espera a cada respuesta cuando va de PRIMERO.
const _breaker = new Map();
function alyacoreBreakerOpen(name) {
  const t = _breaker.get(name);
  return !!t && Date.now() < t;
}
function alyacoreBreakerTrip(name, ms = 5 * 60_000) {
  _breaker.set(name, Date.now() + ms);
}
function alyacoreBreakerReset(name) {
  _breaker.delete(name);
}

/**
 * Recorta un prompt largo para un GET (límite de URL) conservando el INICIO
 * (personalidad) y, sobre todo, el FINAL (historial + mensaje del usuario).
 * Antes se hacía text.slice(0, 1500): se perdía justo el mensaje del usuario
 * y la IA contestaba "tu mensaje se cortó al final…".
 */
function compactForGet(text, max = 1500) {
  const t = String(text || "");
  if (t.length <= max) return t;
  const marker = "\n[…]\n";
  const headLen = Math.floor((max - marker.length) * 0.35);
  const tailLen = max - marker.length - headLen;
  let head = t.slice(0, headLen);
  let tail = t.slice(-tailLen);
  // No partir pares surrogate (emojis)
  const hl = head.charCodeAt(head.length - 1);
  if (hl >= 0xd800 && hl <= 0xdbff) head = head.slice(0, -1);
  const tl = tail.charCodeAt(0);
  if (tl >= 0xdc00 && tl <= 0xdfff) tail = tail.slice(1);
  return head + marker + tail;
}

// 2026-11-25 (Ellen): fetchAlyacoreAI() eliminado (IA de Alyacore quitada).


/**
 * TikTok v2 (/dl/tiktokv2) — respaldo de /dl/tiktok y /dl/tiktokmp3.
 * Devuelve { data, mediaUrl } con el mismo formato que usa el resto del bot.
 */
async function tiktokV2(url, isMp3 = false) {
  const { json } = await fetchAlyacoreDl("/dl/tiktokv2", { url }, { timeoutMs: 60_000 });
  const list = Array.isArray(json?.data) ? json.data : [];
  const pick = (t) => list.find((x) => x?.type === t)?.url;
  const mediaUrl = isMp3
    ? json?.music_info?.url
    : pick("nowatermark_hd") || pick("nowatermark") || pick("watermark") || list[0]?.url;
  if (!mediaUrl) throw new Error("tiktokv2 sin enlace");
  const a = json?.author || {};
  const data = {
    title: json?.title || "",
    author: a.nickname || a.unique_id || a.username || (typeof a === "string" ? a : "") || "Desconocido",
    views: json?.stats?.views || json?.stats?.play || json?.stats?.play_count || 0,
    cover: json?.cover || null,
    duration: json?.duration,
  };
  return { data, mediaUrl, source: `${apiLabel()} v2` };
}

module.exports = {
  apiLabel,
  tiktokV2,
  compactForGet,
  alyacoreBreakerOpen,
  alyacoreBreakerTrip,
  alyacoreBreakerReset,
  API_KEY,
  API_BASE,
  getAlyacoreKeys,
  isBalanceOrRateLimit,
  fetchAlyacoreDl,
  fetchAlyacoreUrl,
  fetchAlyacorePost,
  pickDlUrl,
  downloadVideoBuffer,
  BROWSER_UA,
};
