// lib/msgStore.js — cache en memoria de mensajes enviados/recibidos.
// Baileys la necesita (opción getMessage) para REENVIAR un mensaje cuando el
// destinatario no pudo descifrarlo ("Esperando mensaje. Esto puede tomar tiempo").
// Sin esto, el reintento falla y el mensaje se queda colgado para siempre.
//
// FIX: antes la clave era `remoteJid|id`. En los reintentos Baileys 7 puede pedir
// el mensaje con el JID en formato @lid mientras que se guardó con el número
// (@s.whatsapp.net), o al revés → getMessage devolvía undefined y el reintento
// moría en silencio (justo el síntoma "solo en algunos chats/grupos").
// Ahora la clave es SOLO el id del mensaje (único por mensaje).
// También se guardan los mensajes enviados con relayMessage (botones/interactivos),
// que antes nunca pasaban por messages.upsert.
// Tope por defecto (bot principal). Los sub-bots usan uno mucho menor (ver subbots-engine.js):
// con 8000 mensajes POR sub-bot, 50 sub-bots podían guardar 400.000 mensajes en RAM.
const DEFAULT_MAX = Math.max(100, Number(process.env.MSGSTORE_MAX) || 3000);
// REFUERZO "Esperando mensaje" (2026-11-25): los reintentos de descifrado
// SIEMPRE piden mensajes que ENVIÓ el bot (el que no pudo descifrar le pide al
// bot que lo reenvíe). Antes los enviados compartían el mismo tope con los
// recibidos: en un grupo movido, 120 mensajes ajenos sacaban de la caché la
// respuesta del bot en segundos y el reintento ya no la encontraba.
// Ahora los enviados van en su propia caché (no la vacían los recibidos) y se
// guardan en disco, así los reintentos funcionan incluso después de reiniciar.
const DEFAULT_SENT_MAX = Math.max(50, Number(process.env.MSGSTORE_SENT_MAX) || 1500);
const PERSIST_MAX_BYTES = 64 * 1024; // no se guarda en disco un mensaje más grande que esto
const fs = require("fs");
const albumPhotos = require("./albumPhotos");

// JSON que conserva Buffer/Uint8Array (claves de medios, etc.).
function _replacer(_k, v) {
  if (v && v.type === "Buffer" && Array.isArray(v.data)) return { __u8: Buffer.from(v.data).toString("base64") };
  if (v instanceof Uint8Array) return { __u8: Buffer.from(v).toString("base64") };
  return v;
}
function _reviver(_k, v) {
  if (v && typeof v === "object" && typeof v.__u8 === "string" && Object.keys(v).length === 1) {
    return new Uint8Array(Buffer.from(v.__u8, "base64"));
  }
  return v;
}

function createMsgStore(opts = {}) {
  const MAX = Math.max(50, Number(opts.max) || DEFAULT_MAX);
  const SENT_MAX = Math.max(50, Number(opts.sentMax) || DEFAULT_SENT_MAX);
  const persistFile = opts.persistFile || null;
  const map = new Map();
  const sent = new Map(); // id -> message enviado por el bot

  // ── Índice de álbumes (v2.6.56 · !sticker sobre álbum) ─────────────
  // parentId (id del mensaje contenedor albumMessage) -> { items, counts }.
  // Solo se indexan los hijos (foto/vídeo con asociación MEDIA_ALBUM) y
  // el contenedor (expectedImageCount/expectedVideoCount). Acotado: los
  // álbumes se usan minutos después de llegar; un grupo viejo no sirve.
  const albumGroups = new Map();
  const ALBUM_GROUP_MAX = 100; // grupos recordados
  const ALBUM_ITEMS_MAX = 30; // fotos/vídeos por álbum (WhatsApp permite 30)
  const ALBUM_GROUP_TTL_MS = 60 * 60 * 1000; // 1 h sin actualizar
  let albumSeq = 0;
  // v2.6.224 · id de la versión HD/original de una foto -> id de su foto
  // normal (la que tiene la asociación al álbum). Acotado.
  const dualParents = new Map();
  const DUAL_MAX = 600;
  const trackAlbumMessage = (msg) => {
    try {
      const content = msg?.message;
      if (!content || !msg?.key?.id) return;
      const now = Date.now();
      const dual = albumPhotos.getDualUploadParent(content);
      if (dual && dual.parentId !== msg.key.id) {
        dualParents.delete(msg.key.id);
        dualParents.set(msg.key.id, dual.parentId);
        if (dualParents.size > DUAL_MAX) dualParents.delete(dualParents.keys().next().value);
      }
      const container = content.albumMessage;
      if (container) {
        const g = albumGroups.get(msg.key.id) || { items: new Map(), updatedAt: now };
        if (Number.isInteger(container.expectedImageCount)) g.expectedImageCount = container.expectedImageCount;
        if (Number.isInteger(container.expectedVideoCount)) g.expectedVideoCount = container.expectedVideoCount;
        g.updatedAt = now;
        albumGroups.set(msg.key.id, g);
      }
      const assoc = albumPhotos.getAlbumAssociation(content);
      if (!assoc) return;
      if (!albumPhotos.albumItemKind(content)) return;
      const g = albumGroups.get(assoc.parentId) || { items: new Map(), updatedAt: now };
      if (!g.items.has(msg.key.id) && g.items.size < ALBUM_ITEMS_MAX) {
        g.items.set(msg.key.id, {
          key: msg.key,
          message: content,
          messageTimestamp: msg.messageTimestamp,
          index: assoc.index,
          seq: ++albumSeq,
        });
      }
      g.updatedAt = now;
      albumGroups.set(assoc.parentId, g);
      // Poda: grupos viejos y, si hay demasiados, los menos recientes.
      for (const [pid, grp] of albumGroups) {
        if (now - grp.updatedAt > ALBUM_GROUP_TTL_MS) albumGroups.delete(pid);
      }
      while (albumGroups.size > ALBUM_GROUP_MAX) {
        let oldestId = null;
        let oldestTs = Infinity;
        for (const [pid, grp] of albumGroups) {
          if (grp.updatedAt < oldestTs) { oldestTs = grp.updatedAt; oldestId = pid; }
        }
        if (!oldestId) break;
        albumGroups.delete(oldestId);
      }
    } catch (_) {}
  };
  const put = (id, message) => {
    if (!id || !message) return;
    map.delete(id);
    map.set(id, message);
    if (map.size > MAX) map.delete(map.keys().next().value);
  };

  let saveTimer = null;
  let saveInFlight = false;
  let saveQueued = false;
  // v2.6.31 · Serialización INCREMENTAL: antes buildPayload() re-serializaba
  // los 1500 enviados de una vez cada 5 s (medido: 14–39 ms seguidos en el
  // hilo principal, solo el bot principal persiste en disco — los subs no).
  // Ahora cada mensaje se serializa UNA vez al guardarse (mediana 0,005 ms,
  // repartida en el tiempo) y el payload se arma uniendo los textos ya
  // serializados. buildPayload() pasa de ~15–40 ms a ~1–2 ms por guardado.
  const sentJson = new Map(); // id -> JSON del mensaje (ya serializado)
  const buildPayload = () => {
    const parts = [];
    for (const [id, j] of sentJson) parts.push(`[${JSON.stringify(id)},${JSON.stringify(j)}]`);
    return `{"v":1,"items":[${parts.join(",")}]}`;
  };
  // Guardado periódico (cada 5 s si hubo envíos): ASÍNCRONO para no congelar
  // el bucle de eventos. v2.6.28: antes era writeFileSync + renameSync y
  // SOLO el principal persiste en disco (los subs son memoria) — en un disco
  // lento eso frenaba cada respuesta del principal. El flush() sigue síncrono.
  const saveNow = () => {
    saveTimer = null;
    if (!persistFile) return;
    if (saveInFlight) { saveQueued = true; return; }
    let payload;
    try { payload = buildPayload(); } catch (_) { return; }
    saveInFlight = true;
    const tmp = persistFile + ".tmp";
    fs.writeFile(tmp, payload, (err) => {
      if (err) {
        saveInFlight = false;
        if (saveQueued) { saveQueued = false; saveNow(); }
        return;
      }
      fs.rename(tmp, persistFile, () => {
        saveInFlight = false;
        if (saveQueued) { saveQueued = false; saveNow(); }
      });
    });
  };
  // Guardado inmediato y síncrono (apagado/reinicio): el proceso puede salir
  // justo después, así que aquí sí se espera al disco.
  const flushSync = () => {
    saveTimer = null;
    if (!persistFile) return;
    try {
      const tmp = persistFile + ".tmp";
      fs.writeFileSync(tmp, buildPayload());
      fs.renameSync(tmp, persistFile);
    } catch (_) {}
  };
  const scheduleSave = () => {
    if (!persistFile || saveTimer) return;
    saveTimer = setTimeout(saveNow, 5000);
    saveTimer.unref?.();
  };
  const putSent = (id, message) => {
    if (!id || !message) return;
    sent.delete(id);
    sent.set(id, message);
    // Serializar aquí (una vez, barato) y no en cada guardado. El delete
    // previo mantiene sentJson en el mismo orden que sent (Map.set sobre
    // una clave existente no la mueve al final).
    sentJson.delete(id);
    try {
      const j = JSON.stringify(message, _replacer);
      if (j.length <= PERSIST_MAX_BYTES) sentJson.set(id, j);
    } catch (_) {}
    if (sent.size > SENT_MAX) {
      const oldest = sent.keys().next().value;
      sent.delete(oldest);
      sentJson.delete(oldest);
    }
    scheduleSave();
  };

  // Cargar lo guardado (enviados antes del reinicio).
  if (persistFile) {
    try {
      const raw = JSON.parse(fs.readFileSync(persistFile, "utf8"));
      for (const [id, j] of (raw?.items || []).slice(-SENT_MAX)) {
        try { sent.set(id, JSON.parse(j, _reviver)); sentJson.set(id, j); } catch (_) {}
      }
    } catch (_) {}
  }

  return {
    add(msg) {
      if (!msg?.key?.id || !msg.message) return;
      if (msg.key.fromMe) putSent(msg.key.id, msg.message);
      else put(msg.key.id, msg.message);
      trackAlbumMessage(msg);
      // Aprende "quién es quién" para que la IA pueda decir "Pedro (+54…)" y resolver "etiqueta a Pedro".
      // v2.6.220 · En un proceso de sub-bots no hace falta: la IA vive en el
      // principal, que aprende de su copia (lib/fleetMaster.js).
      if (!process.env.ESDEATH_FLEET_WORKER) { try { require("./msgContext").rememberFromMessage(msg); } catch (_) {} }
    },
    addRaw(id, message) {
      // relayMessage = siempre un mensaje que envía el bot
      putSent(id, message);
    },
    // opts.album (v2.6.224, solo !sticker): si el id es la versión HD de una
    // foto, devuelve la foto NORMAL (la que lleva la asociación al álbum).
    // Sin opts.album no cambia nada (Baileys usa get() para reintentos).
    get(key, opts) {
      if (!key?.id) return undefined;
      if (opts?.album) {
        const pid = dualParents.get(key.id);
        if (pid && pid !== key.id) {
          const parent = this.get({ id: pid });
          if (parent) return parent;
        }
      }
      const hit = sent.get(key.id) || map.get(key.id);
      if (hit) return hit;
      // v2.6.224 · Una foto de álbum que ya salió de la caché de recibidos
      // (en un sub son solo los últimos 120: en un grupo activo se van en
      // minutos) sigue en el índice de álbumes (1 h): se devuelve de ahí,
      // con su messageContextInfo, para que !sticker encuentre el álbum.
      for (const g of albumGroups.values()) {
        const it = g.items.get(key.id);
        if (it) return it.message;
      }
      return undefined;
    },
    // v2.6.224 · id de la foto normal de una versión HD (o null).
    dualParentOf(id) {
      return (id && dualParents.get(id)) || null;
    },
    // Álbum al que pertenece parentId (id del contenedor albumMessage):
    // { parentId, items: [{ key, message, kind, media, ... }] en orden,
    //   expectedTotal, total } o null si no se conoce ese álbum.
    // total = nº de fotos/vídeos del álbum (el declarado por el contenedor
    // si llegó, si no los reunidos); items = solo los que siguen en RAM.
    getAlbum(parentId) {
      if (!parentId) return null;
      const g = albumGroups.get(parentId);
      if (!g) return null;
      const items = albumPhotos.collectAlbumItems([...g.items.values()], parentId);
      const expected =
        (Number.isInteger(g.expectedImageCount) ? g.expectedImageCount : 0) +
        (Number.isInteger(g.expectedVideoCount) ? g.expectedVideoCount : 0);
      return {
        parentId,
        items,
        expectedTotal: expected || null,
        total: Math.max(items.length, expected || 0),
      };
    },
    flush: flushSync,
    stats: () => ({ received: map.size, sent: sent.size, albums: albumGroups.size, hdPairs: dualParents.size }),
    bind(sock) {
      sock.ev.on("messages.upsert", ({ messages }) => {
        for (const m of messages || []) this.add(m);
      });
      // Mensajes enviados con relayMessage (no emiten messages.upsert).
      if (typeof sock.relayMessage === "function" && !sock.__relayStoreWrapped) {
        sock.__relayStoreWrapped = true;
        const orig = sock.relayMessage.bind(sock);
        sock.relayMessage = (jid, message, opts = {}) => {
          try { if (opts?.messageId) this.addRaw(opts.messageId, message); } catch {}
          return orig(jid, message, opts);
        };
      }
      sock.__msgStore = this;
    },
  };
}

// Contador de reintentos compatible con la interfaz de NodeCache que usa Baileys.
function createRetryCache(ttlMs = 10 * 60 * 1000, maxEntries = 5000) {
  const m = new Map();
  return {
    get: (k) => {
      const e = m.get(k);
      if (!e) return undefined;
      if (e.exp < Date.now()) { m.delete(k); return undefined; }
      return e.v;
    },
    set: (k, v) => { m.set(k, { v, exp: Date.now() + ttlMs }); if (m.size > maxEntries) m.delete(m.keys().next().value); },
    del: (k) => { m.delete(k); },
    flushAll: () => m.clear(),
  };
}

// v2.6.60 · La caché de grupos de este archivo fue ELIMINADA: era código
// muerto (exportada pero nadie la llamaba en todo el repo; verificado con
// grep). La metadata de grupos para el envío vive en la caché compartida de
// subbots-engine.js (getGroupMetaShared / cachedGroupMetadataFn) y para los
// permisos en getGroupMetadataCached (main.js).

module.exports = { createMsgStore, createRetryCache };
