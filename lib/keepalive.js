// lib/keepalive.js
// Ping periódico a /api/health de ES-DEATH.API para mantenerla despierta.
// Si el nuevo hosting (optishield.uk) no la duerme por inactividad, este
// ping queda inofensivo — solo revisar si conviene desactivarlo.
//
// No usa nada del bot en sí (Baileys, etc.), solo hace fetch a una URL fija
// cada cierto tiempo — literalmente "un bot dentro del bot" que solo toca
// timbre para mantener el servidor despierto.

const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));

const DEFAULT_URL = process.env.ESDEATH_API_BASE
  ? `${String(process.env.ESDEATH_API_BASE).replace(/\/$/, "")}/api/health`
  : "https://apiowo.vercel.app/api/health";
const DEFAULT_INTERVAL_MS = 10 * 60 * 1000; // 10 min

function startKeepAlive(opts = {}) {
  const url = opts.url || process.env.ESDEATH_API_KEEPALIVE_URL || DEFAULT_URL;
  const intervalMs = opts.intervalMs || DEFAULT_INTERVAL_MS;

  if (!url) return null;

  // v2.6.205 · Altare no duerme las apps: el ping no hace falta ahí.
  // Solo se mantiene si pones ESDEATH_API_KEEPALIVE_URL o KEEPALIVE=on.
  const forced = !!process.env.ESDEATH_API_KEEPALIVE_URL || /^(1|on|true|si|sí)$/i.test(String(process.env.KEEPALIVE || ""));
  if (!opts.url && !forced && /altare/i.test(url)) {
    console.log("🏓 keepalive: desactivado (ES-DEATH.API está en Altare, no se duerme)");
    return null;
  }

  // v2.6.205 · /api/health ahora pide API key: se manda la owner key.
  const apiKey = process.env.ESDEATH_API_KEY || (() => {
    try { return require("../settings").apis?.esdeathKey || ""; } catch { return ""; }
  })();
  const headers = apiKey ? { "x-api-key": apiKey } : {};

  const ping = async () => {
    const started = Date.now();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20_000);
      const res = await fetch(url, { signal: ctrl.signal, headers });
      clearTimeout(timer);
      const ms = Date.now() - started;
      if (res.ok) {
        console.log(`🏓 keepalive: ${url} → ${res.status} (${ms}ms)`);
      } else {
        console.warn(`🏓 keepalive: ${url} → HTTP ${res.status} (${ms}ms)`);
      }
    } catch (e) {
      console.warn(`🏓 keepalive: fallo pingueando ${url} — ${e.message}`);
    }
  };

  // Ping inicial a los 30s de arrancar (deja que el bot termine de conectar
  // primero), y luego cada `intervalMs`.
  const initialTimer = setTimeout(ping, 30_000);
  const interval = setInterval(ping, intervalMs);

  return () => {
    clearTimeout(initialTimer);
    clearInterval(interval);
  };
}

module.exports = { startKeepAlive };
