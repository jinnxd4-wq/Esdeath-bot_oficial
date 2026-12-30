// plugins/play.js — v2.6.157 · !play reconstruido desde cero
//
// Decisión de Jinn (2026-12-18): fuera la cadena vieja de candidatos
// (Vercel/Alyacore/Salya/OptiShield/Stellar-Evo, hedge, salud, segunda
// pasada). Sistema nuevo y simple, una sola fuente:
//
//   1) Búsqueda SOLO por ES-DEATH.API (Altare, endpoint definitivo):
//      /api/youtube/search. Si el usuario pega un link/ID de YouTube
//      se salta la búsqueda.
//   2) Audio SOLO por ES-DEATH.API: /api/youtube type=audio
//      upload=true → MP3 en Permafrost ya etiquetado (portada, título,
//      artista y letra con dedicatoria dentro, lyrics_embedded).
//   3) El bot baja ese MP3 a buffer (tope 45 s, validación MP3) y lo
//      envía en UN solo mensaje con tarjeta obligatoria
//      (lib/songSend, v2.6.153: portada en bytes, sin thumbnailUrl).
//   4) Verificación de acuse: se escucha messages.update ANTES de
//      enviar (el acuse puede llegar antes de que sendMessage
//      resuelva) y se exige status>=2 (SERVER_ACK) para ese id.
//      Sin acuse → reintento audio variante alt → documento con
//      tarjeta. Todos los payloads llevan tarjeta.
//   5) Topes duros en cada paso y tope total: audio o error corto,
//      nunca silencio. La reacción nunca bloquea.
//
// !smusic reutiliza fetchSongAudio (misma vía única) para la canción.
//
// v2.6.223 «Descargas firmes»: mensajes claros («muy larga», «servidor
// sin espacio») en vez de «bajó mal»; UN reintento si la API o la
// descarga fallan por 5xx/timeout (sin pausas); audios de más de 25 MB
// van como documento por URL (PLAY_LONG_AS_DOC=0 lo apaga).
const esdeath = require("../lib/esdeath");
const { buildUsageCard, buildErrorCard } = require("../lib/downloadCard");
const {
  buildSongAudioMessage,
  buildSongDocumentMessage,
  fetchLyrics,
  prepareTaggedSong,
} = require("../lib/songSend");

// ── Topes (ms) ──────────────────────────────────────────────────────
const PLAY_DEADLINE_MS = Number(process.env.PLAY_DEADLINE_MS) || 150_000;
const SEARCH_TIMEOUT_MS = 20_000;
const API_TIMEOUT_MS = 75_000;
const DOWNLOAD_TIMEOUT_MS = 45_000;
const TAG_TIMEOUT_MS = 15_000;
const SEND_TIMEOUT_MS = Number(process.env.PLAY_SEND_TIMEOUT_MS) || 60_000;
const ACK_TIMEOUT_MS = Number(process.env.PLAY_ACK_TIMEOUT_MS) || 5_000;
const REACT_TIMEOUT_MS = 10_000;
const REPLY_TIMEOUT_MS = 20_000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MIN_AUDIO_BYTES = 10 * 1024;
const LONG_AS_DOC = process.env.PLAY_LONG_AS_DOC !== "0";

const MSG_GENERIC = "No pude bajar esa canción ahora mismo. Prueba de nuevo en un rato o con otro nombre.";
const MSG_TOO_LONG = "Esa canción/audio es muy larga para enviarla. Prueba con una versión más corta (no mixes ni álbumes completos).";
const MSG_NO_SPACE = "El servidor de descargas está sin espacio ahora mismo. Prueba de nuevo en unos minutos.";

function userError(message, code) {
  const e = new Error(message);
  if (code) e.code = code;
  return e;
}
/** ¿Vale la pena UN reintento? 5xx, timeout o error de red; nunca TOO_LONG. */
function isRetryable(e) {
  if (!e) return false;
  if (e.code === "TOO_LONG" || e.status === 413) return false;
  if (e.code === "TIMEOUT" || e.code === "NO_SPACE" || e.code === "PROCESSING") return true;
  if (Number(e.status) >= 500) return true;
  if (/timeout|fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|HTTP 5\d\d/i.test(String(e.message || ""))) return true;
  return !e.status; // sin status = red/parseo: un intento más
}
/** Mensaje para el usuario según el error de la API. */
function apiUserMessage(e) {
  if (e?.code === "TOO_LONG" || e?.status === 413) return MSG_TOO_LONG;
  if (e?.code === "NO_SPACE" || e?.status === 507 || /sin espacio|no space left/i.test(String(e?.message || ""))) return MSG_NO_SPACE;
  return MSG_GENERIC;
}

function withDeadline(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
// Timeout de envío = resultado desconocido (pudo llegar tarde).
function withSendTimeout(promise, ms, label) {
  return withDeadline(promise, ms, `${label}: timeout ${Math.round(ms / 1000)}s`).catch((e) => {
    if (/timeout/.test(e.message)) e.code = "SEND_TIMEOUT_UNKNOWN";
    throw e;
  });
}

function extractVideoId(text) {
  const s = String(text || "").trim();
  const m = s.match(
    /(?:youtube\.com\/(?:watch\?[^#\s]*v=|shorts\/|embed\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?[^#\s]*v=)([\w-]{6,})/
  );
  if (m) return m[1];
  return /^[\w-]{11}$/.test(s) ? s : null;
}

// ── Acuse de entrega ────────────────────────────────────────────────
// El listener se adjunta ANTES de enviar y guarda el mejor status por
// id: si el acuse llega mientras sendMessage aún no resuelve, no se
// pierde (en la 153 se escuchaba después y podía vencer en falso).
function createAckWatcher(sock) {
  const seen = new Map(); // id -> status máximo
  const waiters = new Map(); // id -> [resolve]
  const STATUS_NAMES = { ERROR: 0, PENDING: 1, SERVER_ACK: 2, DELIVERY_ACK: 3, READ: 4, PLAYED: 5 };
  const mark = (id, st) => {
    if (!id || !Number.isFinite(st)) return;
    if (st > (seen.get(id) ?? -1)) seen.set(id, st);
    if (st >= 2 && waiters.has(id)) {
      for (const r of waiters.get(id)) r(true);
      waiters.delete(id);
    }
  };
  const parseStatus = (v) =>
    typeof v === "string" ? STATUS_NAMES[v.toUpperCase()] : Number(v);
  // messages.update: {key, update:{status}} (status numérico o texto)
  const onUpdate = (updates) => {
    for (const u of updates || []) {
      mark(u?.key?.id, parseStatus(u?.update?.status ?? u?.status));
    }
  };
  // message-receipt.update: cualquier recibo de ese id = entregado
  const onReceipt = (receipts) => {
    for (const r of receipts || []) {
      const id = r?.key?.id || r?.id;
      if (id) mark(id, 3);
    }
  };
  // messages.upsert: el eco del propio mensaje saliente con status>=2,
  // o cualquier eco con audioMessage propio, confirma que salió.
  const onUpsert = (ev) => {
    for (const m of ev?.messages || []) {
      if (!m?.key?.fromMe) continue;
      const st = parseStatus(m?.status);
      mark(m.key.id, Number.isFinite(st) ? st : 2);
    }
  };
  let attached = false;
  const handlers = [
    ["messages.update", onUpdate],
    ["message-receipt.update", onReceipt],
    ["messages.upsert", onUpsert],
  ];
  try {
    for (const [name, fn] of handlers) sock?.ev?.on?.(name, fn);
    attached = Boolean(sock?.ev?.on);
  } catch {}
  return {
    seenStatus(id) { return seen.get(id) ?? -1; },
    wait(id, ms = ACK_TIMEOUT_MS) {
      if (!attached || !id) return Promise.resolve(false);
      if ((seen.get(id) ?? -1) >= 2) return Promise.resolve(true);
      return new Promise((resolve) => {
        const list = waiters.get(id) || [];
        list.push(resolve);
        waiters.set(id, list);
        setTimeout(() => {
          const l = waiters.get(id);
          if (l) {
            const i = l.indexOf(resolve);
            if (i >= 0) l.splice(i, 1);
            if (!l.length) waiters.delete(id);
          }
          resolve((seen.get(id) ?? -1) >= 2);
        }, ms);
      });
    },
    close() {
      for (const [name, fn] of handlers) {
        try { sock?.ev?.off?.(name, fn); } catch {}
      }
      waiters.clear();
      seen.clear();
    },
  };
}
// Compatibilidad con pruebas de la 153: espera acuse de un id suelto.
function waitForAck(sock, id, ms = ACK_TIMEOUT_MS) {
  const w = createAckWatcher(sock);
  return w.wait(id, ms).finally(() => w.close());
}

// ── Caché de canción ya bajada (repetida → envío directo) ──────────
const CACHE_TTL_MS = 15 * 60_000;
const CACHE_MAX_ITEMS = 8;
const cache = new Map(); // videoId -> { buffer, meta, ts }
function cacheGet(id) {
  const e = id && cache.get(id);
  if (!e) return null;
  if (Date.now() - e.ts > CACHE_TTL_MS) { cache.delete(id); return null; }
  return e;
}
function cacheSet(id, buffer, meta) {
  if (!id || !buffer || buffer.length > MAX_AUDIO_BYTES) return;
  cache.set(id, { buffer, meta, ts: Date.now() });
  while (cache.size > CACHE_MAX_ITEMS) cache.delete(cache.keys().next().value);
}

// ── Dependencias inyectables (pruebas) ──────────────────────────────
let deps = {
  search: (q) => esdeath.youtubeSearch(q),
  dl: (url) => esdeath.youtubeDl(url, "audio", undefined, { upload: true }),
  fetch: (...a) => fetch(...a),
};
function _setDeps(partial) {
  const prev = deps;
  deps = { ...deps, ...(partial || {}) };
  return () => { deps = prev; cache.clear(); };
}

/** Primer resultado de la búsqueda de la API, normalizado. */
function normalizeSearchItem(item) {
  if (!item || typeof item !== "object") return null;
  const url = item.url || item.link || (item.videoId || item.id ? `https://youtu.be/${item.videoId || item.id}` : null);
  const videoId = item.videoId || item.id || extractVideoId(url || "");
  if (!url && !videoId) return null;
  return {
    videoId: videoId || null,
    url: url || `https://youtu.be/${videoId}`,
    title: item.title || null,
    channel: item.channel || item.author || item.artist || null,
    duration: item.duration || item.timestamp || null,
    views: item.views ?? item.viewCount ?? item.view_count ?? null,
    thumbnail: item.thumbnail || item.image || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null),
    source: "ES-DEATH.API",
  };
}

/** Info del video: link directo sin búsqueda; texto solo por la API. */
async function resolveVideoInfo(query) {
  const q = String(query || "").trim();
  const videoId = extractVideoId(q);
  if (videoId) {
    return {
      videoId,
      url: `https://youtu.be/${videoId}`,
      title: null,
      channel: null,
      duration: null,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      source: "URL directa",
    };
  }
  let list;
  try {
    list = await withDeadline(deps.search(q), SEARCH_TIMEOUT_MS, "búsqueda: timeout");
  } catch (e) {
    console.error("[play] búsqueda falló:", e.message);
    throw new Error("No pude buscar esa canción ahora mismo. Prueba de nuevo en un rato.");
  }
  const info = (Array.isArray(list) ? list : []).map(normalizeSearchItem).find(Boolean);
  if (!info) throw new Error(`No encontré resultados para «${q.slice(0, 60)}».`);
  return info;
}

function isMp3(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < MIN_AUDIO_BYTES) return false;
  if (buffer.toString("latin1", 0, 3) === "ID3") return true;
  // Frame sync MPEG audio: 0xFF Ex/Fx
  return buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
}

/**
 * Canción completa por la vía única: info → API (audio etiquetado) →
 * buffer validado. → { buffer, meta } con meta lista para songSend.
 */
async function fetchSong(query, step = () => {}, { allowDoc = false } = {}) {
  const info = await resolveVideoInfo(query);
  step(`búsqueda ok id=${info.videoId || "?"} fuente=${info.source}`);
  const hit = cacheGet(info.videoId);
  if (hit) {
    step("caché ok");
    return { buffer: hit.buffer, meta: hit.meta, info, fromCache: true };
  }

  step("api inicio");
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await withDeadline(deps.dl(info.url), API_TIMEOUT_MS, "api: timeout");
      const link = res?.url || res?.download_url || res?.dl || null;
      if (!link || !/^https?:\/\//i.test(link)) throw userError("API sin link de audio", "NO_LINK");
      break;
    } catch (e) {
      if (/api: timeout/.test(e.message)) e.code = e.code || "TIMEOUT";
      console.error(`[play] API falló (intento ${attempt}):`, e.message);
      if (attempt === 1 && (isRetryable(e) || e.code === "NO_LINK")) {
        step("api reintento");
        continue;
      }
      throw userError(apiUserMessage(e), e.code);
    }
  }
  const dl = res.url || res.download_url || res.dl;
  step("api ok");

  step("descarga inicio");
  let buffer = null;
  let docUrl = null;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await deps.fetch(dl, {
        headers: { "user-agent": "EsdeathBot (WhatsApp)" },
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!r.ok) {
        const he = new Error(`HTTP ${r.status}`);
        he.status = r.status;
        throw he;
      }
      // v2.6.223 · >25 MB: no se carga en RAM; documento por URL o «muy larga».
      const declared = Number(r.headers?.get?.("content-length") || 0);
      if (declared > MAX_AUDIO_BYTES) {
        try { await r.body?.cancel?.(); } catch {}
        if (allowDoc && LONG_AS_DOC) { docUrl = dl; break; }
        throw userError(MSG_TOO_LONG, "TOO_LONG");
      }
      buffer = Buffer.from(await r.arrayBuffer());
      break;
    } catch (e) {
      if (e.code === "TOO_LONG") throw e;
      console.error(`[play] descarga del MP3 falló (intento ${attempt}):`, e.message);
      if (attempt === 1 && isRetryable(e)) { step("descarga reintento"); continue; }
      throw userError(
        Number(e.status) === 404 || Number(e.status) === 410
          ? "El enlace del audio ya no está disponible. Prueba de nuevo."
          : "No pude bajar el audio desde el servidor (tardó demasiado o se cortó). Prueba de nuevo en un rato."
      );
    }
  }
  if (docUrl) {
    step("audio grande: irá como documento por URL");
  } else if (buffer.length > MAX_AUDIO_BYTES) {
    if (!(allowDoc && LONG_AS_DOC) || !isMp3(buffer)) {
      console.error(`[play] audio demasiado grande bytes=${buffer.length}`);
      throw userError(MSG_TOO_LONG, "TOO_LONG");
    }
    step(`audio grande bytes=${buffer.length}: irá como documento`);
  } else if (!isMp3(buffer)) {
    console.error(`[play] audio inválido bytes=${buffer.length}`);
    throw new Error("El archivo que llegó no es un audio válido. Prueba de nuevo en un rato.");
  } else {
    step(`descarga ok bytes=${buffer.length}`);
  }

  const meta = {
    title: res.title || info.title || "Audio",
    artist: res.artist || info.channel || null,
    duration: info.duration || null,
    views: res.views ?? info.views ?? null,
    thumbnail: res.thumbnail || info.thumbnail || null,
    lyrics_embedded: Boolean(res.lyrics_embedded || res.tags_embedded),
    tags_embedded: Boolean(res.tags_embedded),
    sourceUrl: info.url,
    videoId: info.videoId,
  };
  const asDocument = Boolean(docUrl) || (buffer && buffer.length > MAX_AUDIO_BYTES);
  if (buffer) cacheSet(info.videoId, buffer, meta);
  return { buffer, docUrl, asDocument, meta, info, fromCache: false };
}

/** Para !smusic: misma vía única. → { buffer, title, url } */
async function fetchSongAudio(query) {
  const { buffer, meta, info } = await withDeadline(
    fetchSong(query),
    90_000,
    "No pude bajar la canción ahora mismo. Prueba de nuevo en un rato o con otro nombre."
  );
  return { buffer, title: meta.title, url: info.url };
}

/**
 * Escalera de envío con tarjeta y acuse:
 * audio → audio alt → documento. Devuelve { id, variant } del primer
 * acuse; si ninguno acusa, lanza error corto (nunca silencio).
 * ctx.guard() se llama antes de cada variante (tope total).
 */
async function sendWithAck({ sock, from, msg, buffer, meta, info, step = () => {}, guard = () => {}, sendTimeoutMs = SEND_TIMEOUT_MS }) {
  // v2.6.158: la tarjeta DE SIEMPRE, como antes de la 145. La tarjeta
  // nunca fue externalAdReply sobre el audio (eso nació en la 145 y
  // WhatsApp lo descarta en silencio): era la vista previa con foto +
  // caption de downloadCard (buildPreviewCaption: título, canal,
  // duración, vistas, link, «Descargando audio…»), enviada en
  // paralelo, y después el audio pelado {audio, mimetype, fileName,
  // ptt:false}, sin contextInfo ni seconds. Eso salía rápido y
  // perfecto. Se restaura exacto; si la foto falla, tarjeta en texto;
  // si todo falla, el audio va igual, sin error detrás.
  const t0 = Date.now();
  const elapsed = () => ((Date.now() - t0) / 1000).toFixed(1);
  guard();
  step(`tarjeta envío inicio destino=${from}`);
  try {
    const { sendPreview } = require("../lib/downloadCard");
    const cardInfo = {
      title: meta?.title || info?.title || "Audio",
      channel: meta?.artist || info?.channel || null,
      duration: meta?.duration || info?.duration || null,
      views: info?.views ?? meta?.views ?? null,
      url: info?.url || meta?.sourceUrl || null,
      thumbnail: meta?.thumbnail || info?.thumbnail || null,
      videoId: meta?.videoId || info?.videoId || null,
    };
    const r = await withSendTimeout(
      sendPreview(sock, from, msg, "audio", cardInfo, { announce: true }),
      sendTimeoutMs,
      "envío tarjeta"
    );
    step(`tarjeta ${r?.sent ? "enviada" : "no enviada"} tiempo=${elapsed()}s`);
  } catch (e) {
    step(`tarjeta falló: ${e.message}`);
  }
  guard();
  step(`envío inicio (audio de siempre) destino=${from}`);
  const { songFileName } = require("../lib/songSend");
  const r = await withSendTimeout(
    sock.sendMessage(from, { audio: buffer, mimetype: "audio/mpeg", fileName: songFileName(meta, "mp3"), ptt: false }, { quoted: msg }),
    sendTimeoutMs,
    "envío audio"
  );
  const id = r?.key?.id || null;
  step(`envío ok (audio de siempre) id=${id || "sin-id"}`);
  step(`entregado variante=tarjeta de siempre + audio tiempo=${elapsed()}s`);
  return { id, variant: "tarjeta de siempre + audio", ack: false };
}

/** v2.6.223 · Audio largo: tarjeta de siempre + documento (URL o buffer). */
async function sendLongDocument({ sock, from, msg, buffer, docUrl, meta, info, step = () => {}, guard = () => {} }) {
  guard();
  try {
    const { sendPreview } = require("../lib/downloadCard");
    await withSendTimeout(
      sendPreview(sock, from, msg, "audio", {
        title: meta?.title || info?.title || "Audio",
        channel: meta?.artist || info?.channel || null,
        duration: meta?.duration || info?.duration || null,
        views: info?.views ?? meta?.views ?? null,
        url: info?.url || meta?.sourceUrl || null,
        thumbnail: meta?.thumbnail || info?.thumbnail || null,
        videoId: meta?.videoId || info?.videoId || null,
      }, { announce: true }),
      SEND_TIMEOUT_MS,
      "envío tarjeta"
    );
  } catch (e) {
    step(`tarjeta falló: ${e.message}`);
  }
  guard();
  const { songFileName } = require("../lib/songSend");
  const r = await withSendTimeout(
    sock.sendMessage(
      from,
      {
        document: docUrl ? { url: docUrl } : buffer,
        mimetype: "audio/mpeg",
        fileName: songFileName(meta, "mp3"),
        caption: "📎 Audio largo: va como documento para que llegue completo.",
      },
      { quoted: msg }
    ),
    SEND_TIMEOUT_MS * 2,
    "envío documento"
  );
  step(`documento enviado id=${r?.key?.id || "sin-id"}`);
  return { id: r?.key?.id || null, variant: docUrl ? "documento por URL" : "documento" };
}

module.exports = {
  fetchSongAudio,
  _sendLongDocument: sendLongDocument,
  _isRetryable: isRetryable,
  _apiUserMessage: apiUserMessage,
  resolveVideoInfo,
  _fetchSong: fetchSong,
  _sendWithAck: sendWithAck,
  _createAckWatcher: createAckWatcher,
  _waitForAck: waitForAck,
  _withDeadline: withDeadline,
  _withSendTimeout: withSendTimeout,
  _setDeps,
  _PLAY_DEADLINE_MS: PLAY_DEADLINE_MS,
  _PLAY_SEND_TIMEOUT_MS: SEND_TIMEOUT_MS,
  _PLAY_ACK_TIMEOUT_MS: ACK_TIMEOUT_MS,
  name: ["play", "playaudio", "mp3", "ytmp3"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const query = args.join(" ").trim();
    if (!query) {
      return reply({ text: buildUsageCard("audio", { usedPrefix, command }) });
    }
    const T0 = Date.now();
    const step = (l) => console.log(`[play] paso=${l} t=${((Date.now() - T0) / 1000).toFixed(1)}s`);
    const reactSafe = (emoji) => {
      if (!react) return;
      withDeadline(Promise.resolve().then(() => react(emoji)), REACT_TIMEOUT_MS, "reacción: timeout")
        .catch((e) => console.warn(`[play] reacción ${emoji} falló:`, e.message));
    };
    step(`inicio query="${query.slice(0, 60)}"`);
    reactSafe("🎧");

    let settled = false;
    const guard = () => { if (settled) throw new Error("play cancelado por timeout"); };

    const execute = async () => {
      const song = await fetchSong(query, step, { allowDoc: true });
      const { buffer, meta, info } = song;
      if (song.asDocument) {
        const { variant } = await sendLongDocument({
          sock, from, msg, buffer, docUrl: song.docUrl, meta, info, step, guard,
        });
        step(`OK variante=${variant} tiempo_total=${((Date.now() - T0) / 1000).toFixed(1)}s`);
        reactSafe("✅");
        return;
      }
      // La API ya etiqueta; prepareTaggedSong no re-etiqueta y trae la
      // portada en bytes para la tarjeta. Si la API no etiquetó, pone
      // ID3 con letra buscada en paralelo. Tope propio: si vence, el
      // audio va igual (tarjeta sin portada en bytes).
      step("etiquetado inicio");
      const tagged = await Promise.race([
        prepareTaggedSong(buffer, meta, {
          fetchImpl: deps.fetch,
          skipCover: Boolean(meta.lyrics_embedded || meta.tags_embedded),
          lyricsP: meta.lyrics_embedded ? null : fetchLyrics(meta).catch(() => null),
        }),
        new Promise((r) => setTimeout(() => r({ buffer, coverBuffer: null }), TAG_TIMEOUT_MS)),
      ]);
      step(`etiquetado fin tagged=${Boolean(tagged.tagged)}`);
      const sendMeta = { ...meta, coverBuffer: tagged.coverBuffer || null };
      const { variant } = await sendWithAck({
        sock, from, msg, buffer: tagged.buffer, meta: sendMeta, info, step, guard,
      });
      step(`OK variante=${variant} tiempo_total=${((Date.now() - T0) / 1000).toFixed(1)}s`);
      reactSafe("✅");
    };

    try {
      await withDeadline(
        execute(),
        PLAY_DEADLINE_MS,
        "La descarga tardó demasiado y la cancelé. Prueba de nuevo en un rato."
      );
    } catch (error) {
      settled = true;
      step(`error: ${error.message}`);
      console.error(`Error en ${command}:`, error);
      try {
        await withDeadline(
          reply({ text: buildErrorCard("audio", { errorMessage: error.message }) }),
          REPLY_TIMEOUT_MS,
          "aviso de error: timeout"
        );
        step("aviso de error enviado");
      } catch (e) {
        console.error("[play] no se pudo enviar el aviso de error:", e.message);
      }
      reactSafe("❌");
    } finally {
      settled = true;
    }
  },
};
