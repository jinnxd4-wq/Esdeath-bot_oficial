"use strict";
/**
 * lib/viewOnceCache.js (v2.6.62 · persistente en disco)
 * Guarda los mensajes "ver una vez" EN EL MOMENTO en que llegan al bot.
 *
 * Por qué: cuando alguien responde con !vv a una foto de una sola vista,
 * WhatsApp entrega el mensaje citado SIN url/directPath/mediaKey (solo la
 * miniatura), por eso salía "No valid media URL or directPath present in
 * message". El mensaje ORIGINAL sí trae todo eso cuando llega, así que
 * guardamos:
 *   · el nodo completo (para poder descargarlo luego: videos/audios)
 *   · el buffer de las FOTOS (pequeñas) descargado de inmediato
 *
 * v2.6.62 · La caché vive TAMBIÉN en disco (data/viewonce/): antes era
 * solo memoria (80 ítems / 30 min) y cada reinicio la vaciaba; con 53
 * sub-bots los 80 ítems se expulsaban en minutos y !vv fallaba. Ahora:
 * TTL 2 h, tope 200 ítems / 100 MB, limpieza al arrancar y periódica.
 * La API (remember/get) no cambia. Todo error de disco se traga: esta
 * caché jamás debe tumbar el bot.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MAX_ITEMS = Infinity;                       // máximo de mensajes guardados
const MAX_TOTAL_BYTES = Infinity;   // tope de disco de la caché
const TTL_MS = 24 * 60 * 60 * 1000;           // 2 h
const MAX_EAGER_BYTES = 32 * 1024 * 1024;     // fotos: pre-descarga <= 4 MB
const MAX_EAGER_AV_BYTES = 64 * 1024 * 1024; // v2.6.70 · vídeo/audio: pre-descarga <= 16 MB (el blob view-once puede desaparecer del CDN tras la primera vista)
const PRUNE_INTERVAL_MS = 10 * 60 * 1000;

const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(process.cwd(), process.env.DATA_DIR || "data");
const CACHE_DIR = process.env.ESDEATH_VIEWONCE_DIR || path.join(DATA_DIR, "viewonce");

// id -> { msg, type, buffer, at, hasBuffer, bytes }
const store = new Map();
let totalBytes = 0;

function fileBase(id) {
  return crypto.createHash("sha1").update(String(id)).digest("hex");
}
function jsonPath(id) { return path.join(CACHE_DIR, `${fileBase(id)}.json`); }
function binPath(id) { return path.join(CACHE_DIR, `${fileBase(id)}.bin`); }

function ensureDir() {
  try { fs.mkdirSync(CACHE_DIR, { recursive: true }); } catch (_) {}
}

// ── Serialización del nodo (Buffers y Longs de protobuf) ─────────────
// El mensaje de Baileys trae Buffers (mediaKey, fileSha256…) y Longs
// (fileLength, messageTimestamp). Se marcan para poder revivirlos tal
// cual al leer de disco; un Long revivido como Number basta para
// downloadMediaMessage (los valores caben en un entero seguro).
function isLongLike(v) {
  return v && typeof v === "object" &&
    typeof v.low === "number" && typeof v.high === "number" &&
    typeof v.unsigned === "boolean";
}
function serializeMsg(msg) {
  // OJO: JSON.stringify llama a toJSON() ANTES que al replacer, y
  // Buffer.toJSON() convierte el Buffer en {type:"Buffer",data:[…]}:
  // el replacer ya no ve un Buffer. El valor original está en this[k].
  return JSON.stringify(msg, function (k, v) {
    const orig = this[k];
    if (Buffer.isBuffer(orig)) return { __buf: orig.toString("base64") };
    if (orig instanceof Uint8Array) return { __u8: Buffer.from(orig).toString("base64") };
    if (isLongLike(orig)) return { __long: String(orig.toString()) };
    return v;
  });
}
function reviveMsg(json) {
  return JSON.parse(json, (k, v) => {
    if (v && typeof v === "object") {
      if (typeof v.__buf === "string" && Object.keys(v).length === 1) return Buffer.from(v.__buf, "base64");
      if (typeof v.__u8 === "string" && Object.keys(v).length === 1) return new Uint8Array(Buffer.from(v.__u8, "base64"));
      if (v.type === "Buffer" && Array.isArray(v.data)) return Buffer.from(v.data);
      if (typeof v.__long === "string" && Object.keys(v).length === 1) {
        const n = Number(v.__long);
        return Number.isSafeInteger(n) ? n : v.__long;
      }
    }
    return v;
  });
}

function removeFiles(id) {
  try { fs.unlinkSync(jsonPath(id)); } catch (_) {}
  try { fs.unlinkSync(binPath(id)); } catch (_) {}
}

function dropItem(id) {
  const it = store.get(id);
  if (it) totalBytes -= it.bytes || 0;
  store.delete(id);
  removeFiles(id);
}

function prune() {
  try {
    const now = Date.now();
    for (const [id, it] of store) {
      if (now - it.at > TTL_MS) dropItem(id);
    }
    // Expulsa los más viejos hasta respetar los topes.
    while (store.size > MAX_ITEMS || totalBytes > MAX_TOTAL_BYTES) {
      let oldestId = null, oldestAt = Infinity;
      for (const [id, it] of store) {
        if (it.at < oldestAt) { oldestAt = it.at; oldestId = id; }
      }
      if (!oldestId) break;
      dropItem(oldestId);
    }
  } catch (_) {}
}

// v2.6.220 · Con FLEET_WORKERS>0 dos procesos pueden guardar el mismo
// mensaje: se escribe a un temporal propio (pid) y se renombra (atómico),
// así nunca queda un .json/.bin a medias. Con FLEET_WORKERS=0, igual que antes.
function writeFileSafe(file, data, enc) {
  if (process.env.ESDEATH_FLEET !== "1") return fs.writeFileSync(file, data, enc);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, data, enc);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
}

function persistMeta(id, item) {
  try {
    ensureDir();
    const payload = JSON.stringify({
      id, type: item.type, at: item.at, hasBuffer: Boolean(item.hasBuffer),
      msg: JSON.parse(serializeMsg(item.msg)), cdnUrl: item.cdnUrl || null,
      isViewOnce: Boolean(item.isViewOnce),
    });
    writeFileSafe(jsonPath(id), payload, "utf8");
    item.bytes = Buffer.byteLength(payload, "utf8") + (item.buffer ? item.buffer.length : 0);
  } catch (_) {}
}

function persistBuffer(id, item) {
  try {
    ensureDir();
    writeFileSafe(binPath(id), item.buffer);
    item.hasBuffer = true;
    persistMeta(id, item);
  } catch (_) {}
}

function loadFromDisk(id) {
  try {
    const raw = fs.readFileSync(jsonPath(id), "utf8");
    const data = JSON.parse(raw);
    if (!data || !data.msg) return null;
    const item = {
      msg: reviveMsg(JSON.stringify(data.msg)),
      type: data.type,
      buffer: null,
      at: Number(data.at) || 0,
      hasBuffer: Boolean(data.hasBuffer), cdnUrl: data.cdnUrl || null,
      isViewOnce: Boolean(data.isViewOnce),
      // Sin buffer ni CDN tras un reinicio = la pre-descarga no llegó a
      // hacerse: marcar "failed" para que una re-entrega la reintente.
      eagerState: (data.cdnUrl || data.hasBuffer) ? "done" : "failed",
      bytes: Buffer.byteLength(raw, "utf8"),
    };
    if (item.hasBuffer) {
      try { item.bytes += fs.statSync(binPath(id)).size; } catch (_) { item.hasBuffer = false; }
    }
    return item;
  } catch {
    return null;
  }
}

/** Carga el índice desde disco (al arrancar) y limpia lo vencido. */
function loadIndex() {
  try {
    ensureDir();
    const now = Date.now();
    for (const name of fs.readdirSync(CACHE_DIR)) {
      if (!name.endsWith(".json")) continue;
      try {
        const raw = fs.readFileSync(path.join(CACHE_DIR, name), "utf8");
        const data = JSON.parse(raw);
        const id = data?.id;
        if (!id) continue;
        const item = loadFromDisk(id);
        if (!item) continue;
        if (now - item.at > TTL_MS) { removeFiles(id); continue; }
        store.set(id, item);
        totalBytes += item.bytes || 0;
      } catch (_) {}
    }
    prune();
  } catch (_) {}
}

// v2.6.70 · Desenvuelve TODAS las envolturas que puede traer una view-once:
// viewOnce*, ephemeral, deviceSentMessage (enviado por la cuenta desde otro
// dispositivo), editedMessage y protocolMessage.editedMessage (ediciones).
// Antes deviceSent/edited no se desenvolvían y esas view-once nunca se
// guardaban. Devuelve también si se vio un wrapper view-once en el camino.
function unwrapInfo(message) {
  let m = message;
  let sawViewOnceWrapper = false;
  for (let i = 0; i < 8 && m; i++) {
    if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) sawViewOnceWrapper = true;
    const w = m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension ||
      m.ephemeralMessage || m.deviceSentMessage || m.editedMessage ||
      m.documentWithCaptionMessage || m.associatedChildMessage;
    if (w?.message) { m = w.message; continue; }
    if (m.protocolMessage?.editedMessage) { m = m.protocolMessage.editedMessage; continue; }
    break;
  }
  return { real: m, sawViewOnceWrapper };
}

function unwrap(message) {
  return unwrapInfo(message).real;
}

function inspect(msg) {
  const raw = msg?.message;
  if (!raw) return null;
  const { real, sawViewOnceWrapper } = unwrapInfo(raw);
  const type = real?.imageMessage ? "imageMessage" : real?.videoMessage ? "videoMessage" : real?.audioMessage ? "audioMessage" : null;
  if (!type) return null;
  // v2.6.70 · key.isViewOnce (Baileys lo marca en la key) también es señal
  // válida de view-once, aunque el nodo llegue sin flag ni wrapper.
  const isViewOnce = sawViewOnceWrapper || Boolean(real[type]?.viewOnce) || msg?.key?.isViewOnce === true;
  if (!isViewOnce) {
    if (!(real[type]?.mediaKey && (real[type]?.directPath || real[type]?.url))) return null;
  }
  return { real, type, isViewOnce };
}

// v2.6.177 · Máx. 3 pre-descargas/subidas a la vez: sin límite de
// mensajes guardados, pero sin disparar decenas de descargas en paralelo
// (RAM/ancho de banda) cuando llegan muchos media de golpe. El resto espera
// en cola, no se descarta.
let _eagerActive = 0;
const _eagerQueue = [];
function eagerSlot(fn) {
  return new Promise((resolve) => {
    const run = () => {
      _eagerActive++;
      Promise.resolve().then(fn).then(resolve, resolve).finally(() => {
        _eagerActive--;
        const next = _eagerQueue.shift();
        if (next) next();
      });
    };
    if (_eagerActive < 3) run(); else _eagerQueue.push(run);
  });
}

/** Llamar con cada mensaje entrante. No lanza errores ni bloquea. */
function remember(sock, msg, downloadMediaMessage, logger) {
  try {
    const info = inspect(msg);
    const id = msg?.key?.id;
    if (!info || !id) return;
    // v2.6.70 · Varios sockets/caminos pueden llamar remember con el mismo
    // mensaje (principal + motor de sub-bots + append + update). Si ya se
    // guardó y la pre-descarga no falló, no repetir trabajo ni descargar
    // dos veces; si la pre-descarga falló, esta llamada reintenta.
    const prev = store.get(id);
    // Reintentar solo si la pre-descarga falló, o si ahora sí se sabe que
    // es ver-una-vez y antes quedó guardado solo el proto.
    const upgrade = Boolean(info.isViewOnce && prev && !prev.isViewOnce && !prev.cdnUrl && !prev.hasBuffer);
    if (prev && prev.eagerState !== "failed" && !upgrade) return;
    if (prev) totalBytes -= prev.bytes || 0;
    const item = { msg, type: info.type, buffer: null, at: prev?.at || Date.now(), hasBuffer: false, bytes: 0, eagerState: "pending", isViewOnce: Boolean(info.isViewOnce), cdnUrl: prev?.cdnUrl || null };
    store.set(id, item);
    persistMeta(id, item);
    totalBytes += item.bytes || 0;
    prune();
    // v2.6.177 · Solo el media VER-UNA-VEZ de verdad se pre-descarga y se
    // sube a Permafrost. inspect() también acepta media normal (rescate
    // para citados "pelados"), pero descargar/subir TODA foto, video y
    // audio de todos los grupos inundaría ByteNode y el CDN en horas.
    // El media normal queda solo como proto (json pequeño, 24 h): si un
    // !vv lo cita, se descarga en ese momento desde el proto guardado.
    if (!info.isViewOnce) { item.eagerState = "proto"; return; }
    // handleViewOnce llama remember() sin descargador: guardar el proto y
    // marcar "failed" para que la entrega normal (con descargador)
    // reintente. Antes eso lanzaba, dejaba el ítem "pending" y la
    // re-entrega se saltaba: la pre-descarga nunca ocurría.
    if (typeof downloadMediaMessage !== "function") { item.eagerState = "failed"; return; }
    const limit = info.type === "imageMessage" ? MAX_EAGER_BYTES : MAX_EAGER_AV_BYTES;
    const size = Number(info.real[info.type]?.fileLength || 0);
    if (size && size > limit) { item.eagerState = "skipped"; return; }
    eagerSlot(async () => {
      let buf = null;
      let lastErr = null;
      for (let i = 0; i < 3 && !buf; i++) {
        try {
          const b = await downloadMediaMessage(msg, "buffer", {}, {
            reuploadRequest: sock?.updateMediaMessage,
            logger,
          });
          if (b && b.length > 100 && b.length <= limit) buf = b;
        } catch (e) { lastErr = e; }
      }
      if (!buf) {
        item.eagerState = "failed";
        if (lastErr) {
          try { console.error(`viewOnceCache: pre-descarga falló (${info.type} ${id}): ${lastErr?.message || lastErr}`); } catch (_) {}
          try { logger?.error?.(`viewOnceCache: pre-descarga falló (${info.type} ${id}): ${lastErr?.message || lastErr}`); } catch (_) {}
        }
        return;
      }
      totalBytes -= item.bytes || 0;
      item.buffer = buf;
      persistBuffer(id, item);
      // Subir a Permafrost (retención 1 día) y borrar el archivo local:
      // en ByteNode solo queda el json con la URL. Si la subida falla, el
      // .bin local se queda como respaldo y !vv lo lee de disco.
      try {
        const pf = require("./permafrostCdn");
        if (pf.enabled()) {
          const mime = info.real[info.type]?.mimetype || "application/octet-stream";
          const up = await pf.upload(buf, mime, { retention: "1d" });
          item.cdnUrl = up.url;
          try { fs.unlinkSync(binPath(id)); } catch (_) {}
          item.hasBuffer = false;
        }
      } catch (_) {}
      // Liberar la RAM siempre: el media vive en Permafrost o en el .bin,
      // nunca retenido en memoria 24 h.
      item.buffer = null;
      persistMeta(id, item);
      totalBytes += item.bytes || 0;
      prune();
      item.eagerState = "done";
    });
  } catch (_) {}
}

function get(id) {
  if (!id) return null;
  try {
    let it = store.get(id);
    if (!it) {
      it = loadFromDisk(id);
      if (!it) return null;
      store.set(id, it);
      totalBytes += it.bytes || 0;
    }
    if (Date.now() - it.at > TTL_MS) { dropItem(id); return null; }
    if (!it.buffer && it.hasBuffer) {
      try {
        const buf = fs.readFileSync(binPath(id));
        if (buf && buf.length > 100) it.buffer = buf;
      } catch (_) {}
    }
    return it;
  } catch {
    return null;
  }
}

// v2.6.220 · Los procesos de sub-bots solo GUARDAN (el principal lee del
// disco con get()): no cargan el índice entero en su RAM.
if (!process.env.ESDEATH_FLEET_WORKER) loadIndex();
const _pruneTimer = setInterval(prune, PRUNE_INTERVAL_MS);
_pruneTimer.unref?.();

module.exports = {
  remember, get,
  // v2.6.70 · inspect/unwrap reutilizables (p. ej. !vv con el proto del msgStore)
  inspect, unwrap,
  // Para tests (v2.6.62)
  _test: { fileBase, jsonPath, binPath, serializeMsg, reviveMsg, prune, loadIndex, store, CACHE_DIR, MAX_ITEMS, MAX_TOTAL_BYTES, TTL_MS, MAX_EAGER_BYTES, MAX_EAGER_AV_BYTES },
};
