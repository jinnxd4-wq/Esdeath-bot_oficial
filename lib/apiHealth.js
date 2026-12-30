// lib/apiHealth.js — salud de las APIs con key (saldo agotado) y aviso al owner por PV.
//
// Cuando una API (Alyacore, Alyacore YT, ES-DEATH.API) se queda sin saldo, los
// comandos que la usan empiezan a fallar todos a la vez. Este módulo detecta
// ese error, lo registra en data/api-health.json y avisa a Jinn por privado
// (una vez cada 6h por proveedor mientras siga caído). Cuando la API vuelve
// a responder, avisa de la recuperación.
// El envío por PV usa global.__esdeathNotifyOwner, que main.js define con el
// socket principal (este módulo no tiene socket propio).
"use strict";
const fs = require("fs");
const path = require("path");

const DATA_FILE = process.env.API_HEALTH_FILE || path.join(__dirname, "..", "data", "api-health.json");
const NOTIFY_EVERY_MS = 6 * 60 * 60 * 1000; // avisar como mucho 1 vez cada 6h por proveedor
const MAX_DETAIL = 200;

const LABELS = {
  alyacore: "Alyacore",
  "alyacore-yt": "Alyacore YT",
  esdeath: "ES-DEATH.API",
  optishield: "OptiShield",
  salya: "Salya",
};

const KEY_NAMES = {
  alyacore: "ALYACORE_KEY",
  "alyacore-yt": "ALYACORE_YT_KEY",
  esdeath: "ESDEATH_API_KEY",
  optishield: "OPTISHIELD_KEY",
  salya: "SALYA_API_KEY",
};

function label(provider) {
  return LABELS[provider] || String(provider || "API");
}

/** ¿Este error es "saldo agotado / sin crédito"? (no un simple rate-limit temporal). */
function isBalanceError(text, provider) {
  const t = String(text || "");
  if (/insufficient|saldo|sin cr[eé]dito|out of credit|quota|billing|payment required|402|solicitudes disponibles/i.test(t)) return true;
  // Alyacore devuelve 429 cuando la key no tiene saldo (ver lib/alyacoreDl.js).
  if (provider === "alyacore" || provider === "alyacore-yt") return /(^|\D)429(\D|$)/.test(t);
  return false;
}

let _state = null;

function loadState() {
  if (_state) return _state;
  try {
    _state = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    _state = { providers: {} };
  }
  if (!_state || typeof _state !== "object") _state = { providers: {} };
  if (!_state.providers) _state.providers = {};
  return _state;
}

function saveState() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(_state, null, 2));
  } catch {}
}

/** Solo para tests: olvida el estado en memoria (el archivo queda). */
function reset() {
  _state = null;
}

/** Envía un PV al owner si main.js ya definió el hook con el socket.
 * Devuelve una promesa con true solo si el PV se envió de verdad (v2.6.33:
 * antes se marcaba "avisado" aunque el envío fallara).
 * v2.6.59: el hook recibe el `kind` y filtra (solo saldo y recuperación
 * pasan con OWNER_NOTIFY_BALANCE_ONLY activo); si el aviso se silencia,
 * devuelve false igual que si el envío fallara. */
async function notifyOwner(text, kind) {
  try {
    const fn = global.__esdeathNotifyOwner;
    if (typeof fn === "function") return (await fn(text, kind)) === true;
  } catch {}
  return false;
}

function balanceAlertText(provider, detail) {
  const keyName = KEY_NAMES[provider] || "la clave de la API";
  return (
    `⚠️ *Sin saldo en ${label(provider)}*\n` +
    `La API devolvió: ${String(detail || "").slice(0, MAX_DETAIL)}\n` +
    `La IA y las descargas van a fallar hasta que recargues saldo o cambies la clave (${keyName}).\n` +
    `Si ya lo arreglaste, te aviso cuando vuelva a funcionar.`
  );
}

function recoveredText(provider) {
  return `✅ *${label(provider)} volvió a funcionar*\nLa API respondió bien de nuevo.`;
}

/**
 * Registra un error de saldo de un proveedor. Avisa al owner por PV la
 * primera vez y, mientras siga caído, como mucho una vez cada 6h.
 * @returns {{ notified: boolean, first: boolean, provider: string }}
 */
function recordBalanceError(provider, detail) {
  const p = String(provider || "alyacore");
  const st = loadState();
  const now = Date.now();
  const e = st.providers[p] || (st.providers[p] = {
    down: false, detail: "", firstTs: now, lastTs: 0, count: 0, lastNotifiedAt: 0,
  });
  const first = !e.down;
  e.down = true;
  e.detail = String(detail || "").slice(0, MAX_DETAIL);
  e.lastTs = now;
  e.count += 1;
  const shouldNotify = !e.lastNotifiedAt || now - e.lastNotifiedAt >= NOTIFY_EVERY_MS;
  if (shouldNotify) {
    // v2.6.33 · se marca "avisado" ya (para no re-avisar en 6h), pero si el
    // PV FALLA se desmarca: el próximo error de saldo vuelve a intentarlo
    // en vez de callarse 6h (antes se marcaba aunque el envío fallara).
    e.lastNotifiedAt = now;
    saveState();
    notifyOwner(balanceAlertText(p, e.detail), "balance").then((sent) => {
      if (sent) return;
      const st2 = loadState();
      const e2 = st2.providers[p];
      if (e2) { e2.lastNotifiedAt = 0; saveState(); }
    });
    return { notified: true, first, provider: p };
  }
  saveState();
  return { notified: false, first, provider: p };
}

/**
 * Registra una llamada exitosa. Si el proveedor estaba caído por saldo,
 * lo marca recuperado y avisa al owner. Si no estaba caído, no hace nada
 * (ni toca disco: el estado en memoria ya dice que está bien).
 * @returns {{ recovered: boolean, provider: string } | null}
 */
function recordSuccess(provider) {
  const p = String(provider || "alyacore");
  const st = loadState();
  const e = st.providers[p];
  if (!e || !e.down) return null;
  e.down = false;
  e.recoveredTs = Date.now();
  saveState();
  notifyOwner(recoveredText(p), "recovery");
  return { recovered: true, provider: p };
}

/** Estado de todos los proveedores (para la IA y para depurar). */
function getStatus() {
  const st = loadState();
  return Object.entries(st.providers).map(([provider, e]) => ({
    provider,
    label: label(provider),
    down: !!e.down,
    detail: e.detail || "",
    count: e.count || 0,
    lastTs: e.lastTs || 0,
    lastNotifiedAt: e.lastNotifiedAt || 0,
  }));
}

module.exports = {
  isBalanceError,
  recordBalanceError,
  recordSuccess,
  getStatus,
  notifyOwner,
  balanceAlertText,
  recoveredText,
  label,
  reset,
};
