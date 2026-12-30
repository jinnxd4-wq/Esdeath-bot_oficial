// lib/playCandidates.js — v2.6.64
// Piezas testeables de !play (plugins/play.js queda como capa fina).
// Por decisión del dueño, !play funciona SOLO con APIs (sin yt-dlp local);
// la cadena se refuerza así:
//  · Salud por proveedor: quien falla queda degradado 3 min (va al final
//    de la cascada, pero se sigue intentando); un éxito limpia la marca.
//  · Reintento de cadena: si todo falla por motivos transitorios
//    (5xx/timeout/red/ocupado), UNA segunda pasada tras ~3 s solo con
//    esos proveedores y links frescos.
//  · Link fresco: si la descarga del archivo devuelve 5xx, se re-pide
//    un link nuevo al mismo proveedor y se reintenta la descarga una vez.
//  · summarizeFailures: resumen compacto por fuente para el error final.
"use strict";

/** "Alyacore (ytmp3)" → "Alyacore"; "Stellarwa (ytmp3)" → "Stellarwa". */
function normalizeSourceName(source) {
  return String(source || "fuente").replace(/\s*\([^)]*\)\s*$/, "").trim() || "fuente";
}

// Nombre del starter (proveedor de la cascada) al que pertenece una fuente
// de candidato: Stellarwa y Evogb comparten el starter "Stellar/Evo".
const STARTER_ALIASES = { Stellarwa: "Stellar/Evo", Evogb: "Stellar/Evo" };
function starterNameOf(source) {
  const n = normalizeSourceName(source);
  return STARTER_ALIASES[n] || n;
}

/**
 * ¿El fallo es transitorio (vale la pena reintentar la cadena)?
 * Sí: HTTP 5xx, timeout, error de red, servidor ocupado y respuestas
 * no-JSON (suelen ser la página HTML de un gateway caído).
 * No: 4xx, key no registrada, "sin link" y demás respuestas coherentes
 * de la API (reintentar daría lo mismo).
 */
function isTransientFailure(message) {
  const m = String(message || "");
  const http = m.match(/HTTP (\d{3})/i);
  if (http) {
    const s = Number(http[1]);
    return s >= 500 && s < 600;
  }
  if (/timeout|timed out|tardó|aborted|aborterror/i.test(m)) return true;
  if (/ocupado|busy|rate limit|too many requests/i.test(m)) return true;
  if (/fetch failed|network|ECONN|ENOTFOUND|EAI_AGAIN|socket|terminated/i.test(m)) return true;
  if (/no-JSON|unexpected token|not valid JSON/i.test(m)) return true;
  return false;
}

/** ¿El error de descarga es un HTTP 5xx? (status estructurado o mensaje). */
function isHttp5xx(err) {
  if (Number.isFinite(err?.status)) return err.status >= 500 && err.status < 600;
  const m = String(err?.message || "").match(/HTTP (\d{3})/i);
  return !!m && Number(m[1]) >= 500 && Number(m[1]) < 600;
}

/**
 * Registro de salud por proveedor (solo memoria, sin disco).
 * Un proveedor que falla queda degradado durante demoteMs (def. 3 min):
 * order() lo mueve al final de la cascada, pero se sigue intentando.
 * Un éxito limpia la marca. Reloj inyectable para tests.
 */
function createHealthRegistry({ now = () => Date.now(), demoteMs = 3 * 60_000 } = {}) {
  const failedAt = new Map(); // nombre de starter -> { ts, ms }
  const isDemoted = (name) => {
    const t = failedAt.get(name);
    if (t == null) return false;
    const ts = typeof t === "object" ? t.ts : t;
    const ms = typeof t === "object" && t.ms ? t.ms : demoteMs;
    return now() - ts < ms;
  };
  return {
    // ms opcional: degradación larga para fallos permanentes (sin plan).
    markFailure(name, ms) { if (name) failedAt.set(name, { ts: now(), ms: ms || demoteMs }); },
    markSuccess(name) { if (name) failedAt.delete(name); },
    isDemoted,
    /** Sanos primero (orden original); degradados al final (orden original entre ellos). */
    order(starters) {
      const healthy = [];
      const demoted = [];
      for (const s of starters) (isDemoted(s.name) ? demoted : healthy).push(s);
      return [...healthy, ...demoted];
    },
    _failedAt: failedAt, // solo para tests
  };
}

/**
 * Detecta el tipo real de un buffer de audio por sus magic bytes.
 * Algunas APIs (p. ej. OptiShield youtube-o) devuelven m4a aunque el
 * candidato se etiquete mp3: enviarlo como audio/mpeg puede hacer que
 * WhatsApp lo rechace o lo reproduzca mal.
 */
function sniffAudioType(buffer) {
  const b = buffer;
  if (b && b.length >= 12) {
    if (b.toString("latin1", 4, 8) === "ftyp") return { mimetype: "audio/mp4", ext: "m4a" };
    if (b.toString("latin1", 0, 4) === "OggS") return { mimetype: "audio/ogg", ext: "ogg" };
    if ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) {
      return { mimetype: "audio/mpeg", ext: "mp3" };
    }
  }
  return { mimetype: "audio/mpeg", ext: "mp3" };
}

/**
 * Materializa un candidato a buffer listo para enviar.
 * - Con buffer directo: se usa tal cual, con su mimetype/ext.
 * - Con dl (APIs): se descarga con getBuffer y el mimetype/ext salen
 *   de los magic bytes del buffer (sniffAudioType).
 *   Si la descarga devuelve 5xx y deps.refetch está presente, se pide
 *   UN link fresco al mismo proveedor y se reintenta la descarga una
 *   vez; el candidato efectivo viaja en el resultado (.candidate).
 * deps: { getBuffer?, refetch?: () => Promise<candidate|null> }
 */
async function materializeCandidate(candidate, deps = {}) {
  if (candidate && candidate.buffer) {
    if (candidate.buffer.length < 1000) throw new Error("audio vacío");
    return {
      buffer: candidate.buffer,
      mimetype: candidate.mimetype || "audio/mpeg",
      ext: candidate.ext || "mp3",
      candidate,
    };
  }
  const getBuffer = deps.getBuffer || require("./getBuffer").getBuffer;
  const download = async (c) => {
    const buffer = await getBuffer(c.dl, { timeoutMs: deps.timeoutMs || 120_000 }); // v2.6.151 tope configurable
    if (!buffer || buffer.length < 1000) throw new Error("audio vacío");
    return buffer;
  };
  try {
    const buffer = await download(candidate);
    return { buffer, ...sniffAudioType(buffer), candidate };
  } catch (e) {
    if (!isHttp5xx(e) || typeof deps.refetch !== "function") throw e;
    // El link pudo nacer muerto (CDN 502): un link fresco del mismo
    // proveedor y un solo reintento de descarga.
    const fresh = await deps.refetch();
    if (!fresh || !fresh.dl) throw e;
    const buffer = await download(fresh);
    return { buffer, ...sniffAudioType(buffer), candidate: fresh };
  }
}

/**
 * Recorre los candidatos de una pasada y, si hace falta, reintenta.
 * startPass(onlyNames|null) -> { candidates: AsyncIterable, failures: [] }
 *   (failures es el array que hedge rellena con { name, message, index }).
 * consume(candidate) -> valor si el candidato sirvió; lanza si falló.
 * Si la pasada termina sin éxito y algún proveedor falló por un motivo
 * transitorio, espera retryDelayMs y hace UNA segunda pasada solo con
 * esos proveedores (links frescos). El error final lleva .failures con
 * el motivo de la última pasada de cada proveedor intentado.
 * health (opcional): marca fallos por pasada y limpia al primer éxito.
 */
async function driveCandidates({
  startPass,
  consume,
  sleep,
  retryDelayMs = 3000,
  passes = 2,
  health = null,
  orderOf = () => 50,
  // v2.6.150 · Presupuesto de reintento: si la primera pasada ya quemó
  // más de esto, no hay segunda pasada. Sin este tope, dos pasadas con
  // fuentes lentas (Evo 60 s) dejaban al usuario >2 min en silencio.
  retryBudgetMs = Infinity,
  now = () => Date.now(),
}) {
  const startedAt = now();
  const doSleep = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const finalByProvider = new Map(); // nombre -> { name, message, index }
  let onlyNames = null;

  for (let pass = 1; pass <= passes; pass++) {
    const { candidates, failures } = startPass(onlyNames);
    const passByProvider = new Map();
    const record = (name, message) => {
      if (!name) return;
      passByProvider.set(name, { name, message: String(message || "falló"), index: orderOf(name) });
    };

    let value;
    let ok = false;
    try {
      for await (const candidate of candidates) {
        try {
          value = await consume(candidate);
          ok = true;
          if (health) health.markSuccess(starterNameOf(candidate.source));
          break;
        } catch (e) {
          record(starterNameOf(candidate.source), e?.message || e);
        }
      }
    } catch (e) {
      // hedge lanzó (ningún starter entregó): sus fallos vienen en
      // e.failures y/o en el array compartido `failures`.
      if (Array.isArray(e?.failures)) {
        for (const f of e.failures) record(f.name || starterNameOf(f.source), f.message);
      }
      if (!passByProvider.size && !(failures && failures.length)) {
        record("descarga", e?.message || e);
      }
    }
    // Fallos de starters anotados por hedge: no pisan un fallo posterior
    // de consume del mismo proveedor (ese es el motivo final).
    for (const f of failures || []) {
      const name = f.name || starterNameOf(f.source);
      if (!passByProvider.has(name)) record(name, f.message);
    }

    if (health) for (const name of passByProvider.keys()) health.markFailure(name);
    if (ok) return value;

    // La última pasada manda para los proveedores intentados en ella.
    for (const [name, f] of passByProvider) finalByProvider.set(name, f);
    if (pass >= passes) break;

    const transient = [...passByProvider.values()]
      .filter((f) => isTransientFailure(f.message))
      .map((f) => f.name);
    if (!transient.length) break;
    if (now() - startedAt > retryBudgetMs) break;
    onlyNames = transient;
    if (retryDelayMs > 0) await doSleep(retryDelayMs);
  }

  const err = new Error("sin candidatos");
  err.failures = [...finalByProvider.values()].sort((a, b) => a.index - b.index);
  throw err;
}

/** Motivo corto (≤40 chars, sin URLs ni volcados) para el resumen de fallos. */
function shortReason(message) {
  const m = String(message || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\{[^{}]*\}/g, " ")
    .replace(/[A-Za-z0-9_-]{24,}/g, "…")
    .replace(/\s+/g, " ")
    .trim();
  const http = m.match(/HTTP (\d{3})/i);
  if (http) return `HTTP ${http[1]}`;
  if (/HPE_HEADER_OVERFLOW|header overflow/i.test(m)) return "búsqueda bloqueada";
  if (/timeout|tardó|timed out|aborted/i.test(m)) return "timeout";
  if (/ocupado|busy|needs to be reloaded|recarg/i.test(m)) return "servidor ocupado";
  if (/no registrada|key no|invalid key|api key/i.test(m)) return "key no registrada";
  if (/sin resultados|no pude buscar|sin resultado/i.test(m)) return "sin resultados";
  if (/sin link|sin audio|no devolvió|sin datos|conversi|info del video/i.test(m)) return "sin link";
  if (/vacío|corrupto/i.test(m)) return "audio vacío";
  if (/no-JSON|JSON|parse error/i.test(m)) return "respuesta inválida";
  if (/fetch failed|network|ECONN|ENOTFOUND|socket/i.test(m)) return "error de red";
  return m.slice(0, 40) || "falló";
}

/**
 * Resumen compacto de fallos por fuente:
 * "Esdeath: HTTP 502 · Alyacore: servidor ocupado · Salya: HTTP 502"
 * failures: [{ source|name, message, index? }] — se ordena por index
 * (orden de la cascada) y se deduplica por fuente. Total ≤ maxLen.
 */
function summarizeFailures(failures, maxLen = 190) {
  const list = (Array.isArray(failures) ? failures : [])
    .map((f, i) => ({
      source: normalizeSourceName(f?.source || f?.name),
      reason: shortReason(f?.message ?? f?.reason ?? f),
      index: Number.isFinite(f?.index) ? f.index : 1000 + i,
    }))
    .sort((a, b) => a.index - b.index);
  const seen = new Set();
  const parts = [];
  for (const f of list) {
    if (seen.has(f.source)) continue;
    seen.add(f.source);
    parts.push(`${f.source}: ${f.reason}`);
  }
  if (!parts.length) return "sin detalle";
  let out = parts.join(" · ");
  while (out.length > maxLen && parts.length > 1) {
    parts.pop();
    out = parts.join(" · ") + " · …";
  }
  if (out.length > maxLen) out = out.slice(0, Math.max(0, maxLen - 1)).trimEnd() + "…";
  return out;
}

/**
 * Trabajos Stellarwa/Evogb compartidos por !play (audio) y !mp4 (video).
 * Verificado en vivo el 2026-12-01:
 *  · Evogb responde con la key actual pero es lento (15-24 s) y solo
 *    tiene /dl/ytmp3 y /dl/ytmp4 (el resto de paths da 404).
 *  · Stellarwa rechaza la key por defecto ("", 401): solo se
 *    intenta si hay una key real configurada en settings.
 * El timeout importa: con 12 s Evogb siempre moría por timeout aunque
 * la API estuviera sana. v2.6.67 · Sube a 60 s: en vivo (2026-12-01)
 * el audio de Evogb tardó >40 s en dar link (con 35 s moría siempre);
 * va en paralelo con el resto, así que solo alarga el mensaje final
 * cuando todo lo demás también falló.
 */
const EVO_STELLAR_TIMEOUT_MS = 60_000;
const PLACEHOLDER_KEY = "";

function isRealKey(key) {
  const k = String(key || "").trim();
  return k.length > 0 && k !== PLACEHOLDER_KEY;
}

function buildEvoStellarJobs({ stellarKey, evoKey, kind = "audio" } = {}) {
  const jobs = [];
  const evoPaths = kind === "video" ? ["/dl/ytmp4"] : ["/dl/ytmp3"];
  for (const path of evoPaths) {
    jobs.push({ base: "https://api.evogb.org", path, key: evoKey || PLACEHOLDER_KEY, name: "Evogb" });
  }
  if (isRealKey(stellarKey)) {
    const stellarPaths = kind === "video"
      ? ["/dl/ytmp4", "/dl/ytmp4v2", "/download/ytmp4", "/api/ytmp4"]
      : ["/dl/ytmp3", "/dl/ytmp3v2", "/download/ytmp3", "/api/ytmp3"];
    for (const path of stellarPaths) {
      jobs.push({ base: "https://api.stellarwa.xyz", path, key: stellarKey, name: "Stellarwa" });
    }
  }
  return jobs;
}


/**
 * Orden de la cascada: la API propia SIEMPRE primero —antes la salud
 * la mandaba al final tras fallos de Altare y la cadena quemaba
 * tiempo en fuentes caídas—; el resto por salud.
 * v2.6.152: Vercel (misma API, IP no bloqueada por los scrapers,
 * ~1,9 s medido) arranca primero y Altare (Esdeath, PO token/caché)
 * entra a los ~2 s como respaldo; ambos quedan fijos al frente.
 */
function orderStarters(starters, health) {
  const pinned = ["Vercel", "Esdeath"]
    .map((name) => starters.find((s) => s.name === name))
    .filter(Boolean);
  const rest = starters.filter((s) => s.name !== "Vercel" && s.name !== "Esdeath");
  return [...pinned, ...(health ? health.order(rest) : rest)];
}

module.exports = {
  materializeCandidate,
  normalizeSourceName,
  starterNameOf,
  isTransientFailure,
  isHttp5xx,
  createHealthRegistry,
  driveCandidates,
  shortReason,
  summarizeFailures,
  sniffAudioType,
  isRealKey,
  buildEvoStellarJobs,
  EVO_STELLAR_TIMEOUT_MS,
  orderStarters,
};
