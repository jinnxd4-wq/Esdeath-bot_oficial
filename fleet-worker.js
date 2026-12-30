"use strict";
/**
 * fleet-worker.js — v2.6.220 "Tres núcleos" (v2.6.221 "Menos RAM")
 *
 * Proceso hijo que SOLO mantiene las conexiones de un grupo de sub-bots
 * (sockets de Baileys, cifrado Signal, llaves/creds en disco, reconexión,
 * vinculación por código, sondas). NO ejecuta comandos ni toca los datos
 * del bot (economía, gacha, perfiles…): cada mensaje se manda al proceso
 * principal, que corre el MISMO manejador de siempre. Así ningún JSON de
 * data/ lo escriben dos procesos a la vez.
 *
 * Lo arranca lib/fleetMaster.js con child_process.fork (nunca a mano).
 * Si el principal muere, este proceso cierra sus sockets y sale solo
 * (evita dos copias de la misma sesión → 440).
 */

if (typeof process.send !== "function") {
  console.error("fleet-worker.js lo arranca el bot (lib/fleetMaster.js); no se ejecuta a mano.");
  process.exit(1);
}

process.env.ESDEATH_FLEET_WORKER = process.env.ESDEATH_FLEET_WORKER || "1";
process.env.ESDEATH_FLEET = "1";

const fs = require("fs");
const path = require("path");
const { toWire, fromWire, errorToWire, makeError } = require("./lib/fleetWire");
const albumPhotos = require("./lib/albumPhotos"); // v2.6.224

const WORKER_ID = Number(process.env.ESDEATH_FLEET_WORKER) || 1;
const TAG = `[w${WORKER_ID}]`;

// ── Canal con el principal ───────────────────────────────────────────────
let _closing = false;
function post(msg) {
  if (!process.connected) return false;
  try { process.send(msg); return true; } catch (e) {
    if (msg && msg.t !== "log") { try { process.send({ t: "log", level: "warn", text: `${TAG} no se pudo enviar ${msg.t}: ${e?.message || e}` }); } catch (_) {} }
    return false;
  }
}
const wireWarn = (txt) => post({ t: "log", level: "warn", text: `${TAG} ${txt}` });
function log(level, text) { post({ t: "log", level, text: `${TAG} ${text}` }); }

let _reqSeq = 0;
const pending = new Map(); // id -> { resolve, reject }
function request(op, args) {
  return new Promise((resolve, reject) => {
    if (!process.connected) return reject(makeError({ message: "Connection Closed", statusCode: 428 }));
    const id = ++_reqSeq;
    pending.set(id, { resolve, reject });
    if (!post({ t: "req", id, op, args })) {
      pending.delete(id);
      reject(makeError({ message: "Connection Closed", statusCode: 428 }));
    }
  });
}

// ── Motor real de sub-bots (el mismo archivo que usa el modo de 1 proceso) ─
// La bitácora de desconexiones (data/disconnect-log.json) la escribe SOLO el
// principal: aquí cada registro viaja por el canal.
const disconnectLog = require("./lib/disconnectLog");
disconnectLog.record = (entry) => post({ t: "dlog", entry: toWire(entry) });

const engine = require("./subbots-engine");

// Sockets vivos de este proceso: wgen -> { sock, number }. wgen es un número
// global de este worker que identifica CADA socket creado (como la
// generación del motor): el principal crea un objeto "proxy" por wgen.
let _wgenSeq = 0;
const socksByWgen = new Map();
const wgenOf = new WeakMap();
const mainNumber = { value: null };
const premium = new Set();

function bare(id) { return String(id || "").split(":")[0].split("@")[0].replace(/\D/g, ""); }

function stateOf(sock) {
  let ws = null;
  try { ws = require("./lib/waCompat").wsState(sock); } catch (_) {}
  let user = null;
  try { user = sock.user ? toWire(sock.user) : null; } catch (_) {}
  return { user, ws, openAt: sock.__openAt || 0, lastActivity: sock.__lastActivity || 0 };
}
function pushState(sock) {
  const wgen = wgenOf.get(sock);
  if (!wgen) return;
  const rec = socksByWgen.get(wgen);
  post({ t: "state", number: rec?.number, wgen, ...stateOf(sock) });
}

/** Funciones que el principal puede llamar en el socket (incluye las del prototipo). */
function functionKeys(obj) {
  const out = new Set();
  let cur = obj;
  for (let i = 0; cur && cur !== Object.prototype && i < 5; i++) {
    for (const k of Object.getOwnPropertyNames(cur)) {
      if (k === "constructor") continue;
      try {
        const d = Object.getOwnPropertyDescriptor(cur, k);
        if (d && typeof d.value === "function") out.add(k);
      } catch (_) {}
    }
    cur = Object.getPrototypeOf(cur);
  }
  return [...out];
}

// Eventos que SIEMPRE se reenvían (el principal los usa siempre).
// v2.6.221 · messages.upsert ya NO se reenvía siempre al principal: allí solo
// alimentaba una copia duplicada del almacén de mensajes (ver
// lib/fleetMaster.js). Si algo en el principal se suscribe, llega igual ("sub").
const ALWAYS_EVENTS = ["group-participants.update", "groups.update", "connection.update"];

// Nombres (pushName) para la IA del principal: solo ids + nombre, en lotes.
let _namesBuf = [];
let _namesTimer = null;
function queueNames(messages) {
  for (const m of messages || []) {
    if (!m || !m.pushName || m.key?.fromMe) continue;
    const k = m.key || {};
    _namesBuf.push({
      pushName: String(m.pushName).slice(0, 60),
      key: { participant: k.participant, participantPn: k.participantPn, participantAlt: k.participantAlt, remoteJid: k.remoteJid, remoteJidAlt: k.remoteJidAlt },
      __senderPn: m.__senderPn,
    });
  }
  if (_namesBuf.length > 2000) _namesBuf = _namesBuf.slice(-2000);
  if (_namesBuf.length && !_namesTimer) {
    _namesTimer = setTimeout(() => {
      _namesTimer = null;
      const list = _namesBuf;
      _namesBuf = [];
      post({ t: "names", list: toWire(list) });
    }, 2000);
    _namesTimer.unref?.();
  }
}

function forwardEvent(sock, number, name) {
  const wgen = wgenOf.get(sock);
  const rec = socksByWgen.get(wgen);
  if (!rec || rec.forwarded.has(name)) return;
  rec.forwarded.add(name);
  sock.ev.on(name, (payload) => {
    if (!socksByWgen.has(wgen)) return;
    let wire;
    if (name === "connection.update") {
      const { connection, lastDisconnect, receivedPendingNotifications, isNewLogin, qr, reachoutTimeLock } = payload || {};
      // v2.6.227 · El aviso de "cuenta limitada" también llega al principal.
      let rtl;
      if (reachoutTimeLock) {
        const te = reachoutTimeLock.timeEnforcementEnds;
        rtl = { isActive: !!reachoutTimeLock.isActive, enforcementType: reachoutTimeLock.enforcementType || null, timeEnforcementEnds: te ? (te instanceof Date ? te.getTime() : Date.parse(te) || null) : null, esdeathExpired: !!reachoutTimeLock.esdeathExpired, esdeathRestored: !!reachoutTimeLock.esdeathRestored };
      }
      wire = toWire({ connection, lastDisconnect: lastDisconnect ? { error: lastDisconnect.error, date: lastDisconnect.date } : undefined, receivedPendingNotifications, isNewLogin, qr, reachoutTimeLock: rtl }, { onWarn: wireWarn });
    } else {
      wire = toWire(payload, { onWarn: wireWarn, where: name });
    }
    post({ t: "ev", number, wgen, name, payload: wire });
  });
}

function socketCreated(number, sock) {
  const wgen = ++_wgenSeq;
  wgenOf.set(sock, wgen);
  socksByWgen.set(wgen, { sock, number: String(number), forwarded: new Set() });

  // __openAt (marca anti-replay) debe llegar al principal ANTES que los
  // mensajes que se procesan tras abrir: se avisa en el mismo instante.
  let openAt = sock.__openAt;
  try {
    Object.defineProperty(sock, "__openAt", {
      configurable: true,
      enumerable: true,
      get: () => openAt,
      set: (v) => { openAt = v; pushState(sock); },
    });
  } catch (_) {}

  const nested = {};
  try {
    const sr = sock.signalRepository;
    if (sr) {
      nested.signalRepository = functionKeys(sr);
      if (sr.lidMapping) nested["signalRepository.lidMapping"] = functionKeys(sr.lidMapping);
    }
  } catch (_) {}
  try { if (sock.ws) nested.ws = functionKeys(sock.ws).filter((k) => ["close", "terminate"].includes(k)); } catch (_) {}

  post({ t: "sock", number: String(number), wgen, keys: functionKeys(sock), nested, ...stateOf(sock) });

  for (const name of ALWAYS_EVENTS) forwardEvent(sock, number, name);
  sock.ev.on("messages.upsert", ({ messages } = {}) => { if (socksByWgen.has(wgen)) queueNames(messages); });
  sock.ev.on("creds.update", () => pushState(sock));
  sock.ev.on("connection.update", (u) => {
    pushState(sock);
    if (u?.connection === "close") {
      // El socket murió: el principal ya no puede usarlo. Se olvida tras unos
      // segundos (por si queda alguna respuesta en camino).
      setTimeout(() => {
        const rec = socksByWgen.get(wgen);
        if (rec && rec.sock === sock) socksByWgen.delete(wgen);
      }, 10_000).unref?.();
    }
  });
}

function cbOptions(options) {
  return toWire(options || {}, { onWarn: wireWarn, where: "options" });
}
function cb(name, number, sock, options, extra) {
  post({ t: "cb", name, number: String(number), wgen: sock ? wgenOf.get(sock) || 0 : 0, options: cbOptions(options), extra: extra === undefined ? undefined : toWire(extra) });
}

// ACTIVE_SUBBOTS del worker → espejo exacto en el principal.
{
  const map = engine.ACTIVE_SUBBOTS;
  const origSet = map.set.bind(map);
  const origDelete = map.delete.bind(map);
  map.set = (k, v) => {
    const r = origSet(k, v);
    post({ t: "active", number: String(k), wgen: wgenOf.get(v) || 0, on: true, ...stateOf(v) });
    return r;
  };
  map.delete = (k) => {
    const had = map.get(k);
    const r = origDelete(k);
    if (had) post({ t: "active", number: String(k), wgen: wgenOf.get(had) || 0, on: false });
    return r;
  };
}

// Metadata de grupos: lo que este proceso pide a WhatsApp se comparte con el principal.
try {
  engine._fleetSetMetaHook((jid, metadata) => post({ t: "meta", jid, metadata: toWire(metadata) }));
} catch (_) {}

function initEngine(cfg) {
  mainNumber.value = cfg.mainNumber || null;
  premium.clear();
  for (const n of cfg.premium || []) premium.add(String(n));
  const deps = {
    subBotsFolder: cfg.subBotsFolder,
    browser: cfg.browser,
    getBaileysVersion: () => request("getBaileysVersion", []).then((v) => fromWire(v)).catch(() => undefined),
    handler: async (sock, message, type) => {
      const wgen = wgenOf.get(sock);
      const rec = socksByWgen.get(wgen);
      try {
        await request("handler", { number: rec?.number, wgen, message: toWire(message, { onWarn: wireWarn, where: "message" }), type });
      } catch (e) {
        if (!_closing) log("error", `handler ${rec?.number}: ${e?.message || e}`);
      }
    },
    onLog: (level, text) => post({ t: "log", level, text: `${TAG} ${text}` }),
    getMainBotNumber: () => mainNumber.value,
    isPremium: (n) => premium.has(String(n)),
    onSocketCreated: (number, sock, options) => { socketCreated(number, sock); cb("onSocketCreated", number, sock, options); },
    onConnected: async (number, sock, options) => { pushState(sock); cb("onConnected", number, sock, options); },
    onPairingCode: async (number, code, options) => cb("onPairingCode", number, null, options, { code }),
    onDisconnected: (number, sock, options) => cb("onDisconnected", number, sock, options),
    onSessionConflict: (number, count, info) => cb("onSessionConflict", number, null, {}, { count, info }),
    onLoggedOut: async (number, options) => cb("onLoggedOut", number, null, options),
    onInitFailed: async (number, options) => cb("onInitFailed", number, null, options),
    onGiveUp: async (number, options) => cb("onGiveUp", number, null, options),
    onCleanupTimeout: async (number, options) => cb("onCleanupTimeout", number, null, options),
  };
  if (cfg.registryFile) deps.registryFile = cfg.registryFile;
  if (cfg.pairingBrowser) deps.pairingBrowser = cfg.pairingBrowser;
  if (cfg.pairingFallbackMs != null) deps.pairingFallbackMs = cfg.pairingFallbackMs;
  // Solo pruebas: socket falso (nunca se usa en el bot real).
  if (cfg.fakeSocketModule) deps.makeWASocket = require(cfg.fakeSocketModule).makeWASocket;
  engine.init(deps);
}

function resultOf(r) {
  if (!r) return null;
  if (r.pairingCode && r.sock) return { wgen: wgenOf.get(r.sock) || 0, pairingCode: r.pairingCode };
  return { wgen: wgenOf.get(r) || 0 };
}

function resolvePath(obj, dotted) {
  const parts = dotted.split(".");
  let parent = obj;
  for (let i = 0; i < parts.length - 1; i++) parent = parent?.[parts[i]];
  return { parent, fn: parent?.[parts[parts.length - 1]] };
}

async function handleRequest(op, args) {
  switch (op) {
    case "init": {
      const [number, options] = args;
      return resultOf(await engine.initializeSubBot(String(number), fromWire(options) || {}));
    }
    case "restart": {
      const [number, options] = args;
      return resultOf(await engine.restartSubBot(String(number), fromWire(options) || {}));
    }
    case "stop":
      return engine.stopSubBot(String(args[0]));
    case "remove":
      return engine.removeSubBot(String(args[0]));
    case "disconnectAll":
      engine.disconnectAllSubBots();
      return true;
    case "call": {
      const { wgen, path: p, args: callArgs } = args;
      const rec = socksByWgen.get(wgen);
      if (!rec) throw makeError({ message: "Connection Closed", statusCode: 428, output: { statusCode: 428, payload: { statusCode: 428, error: "Precondition Required", message: "Connection Closed" } }, isBoom: true });
      const { parent, fn } = resolvePath(rec.sock, p);
      if (typeof fn !== "function") throw new Error(`${p} no existe en este socket`);
      const out = await fn.apply(parent, fromWire(callArgs) || []);
      return out;
    }
    case "msgGet":
    case "msgAlbum":
    case "msgStats": {
      // v2.6.221 · El principal pide un mensaje guardado (foto citada, álbum).
      const rec = socksByWgen.get(args?.wgen);
      const store = rec?.sock?.__msgStore;
      if (!store) return op === "msgAlbum" ? null : undefined;
      if (op === "msgGet") return store.get({ id: args.arg?.id }, args.arg?.album ? { album: true } : undefined) || undefined;
      // v2.6.224 · Sin `media` repetido: el canal lo dejaba en null y el
      // sub-bot no podía bajar las demás fotos del álbum (1 sticker).
      if (op === "msgAlbum") return albumPhotos.albumForWire(store.getAlbum(args.arg)) || null;
      return store.stats ? store.stats() : null;
    }
    case "status":
      return statusSnapshot();
    case "shutdown":
      await shutdown("pedido del principal", false);
      return true;
    default:
      throw new Error(`operación desconocida: ${op}`);
  }
}

function statusSnapshot() {
  const m = process.memoryUsage();
  let fleet = [];
  try { fleet = engine.getFleetStatus(); } catch (_) {}
  return {
    pid: process.pid,
    rssMb: Math.round(m.rss / 1048576),
    heapMb: Math.round(m.heapUsed / 1048576),
    extMb: Math.round((m.external || 0) / 1048576),
    abMb: Math.round((m.arrayBuffers || 0) / 1048576),
    active: engine.ACTIVE_SUBBOTS.size,
    slots: fleet.length,
    fleet,
    lastActivity: [...engine.SUBBOT_LAST_ACTIVITY.entries()],
  };
}

process.on("message", (msg) => {
  if (!msg || typeof msg !== "object") return;
  switch (msg.t) {
    case "res": {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.value);
      else {
        const e = fromWire(msg.error);
        p.reject(e instanceof Error ? e : makeError({ message: String(e?.message || e || "error") }));
      }
      return;
    }
    case "req": {
      Promise.resolve()
        .then(() => handleRequest(msg.op, msg.args))
        .then((value) => post({ t: "res", id: msg.id, ok: true, value: toWire(value, { onWarn: wireWarn, where: msg.op }) }))
        .catch((err) => post({ t: "res", id: msg.id, ok: false, error: errorToWire(err) }));
      return;
    }
    case "cfg":
      try { initEngine(msg.cfg || {}); post({ t: "ready", pid: process.pid, rssMb: Math.round(process.memoryUsage().rss / 1048576) }); }
      catch (e) { log("error", `no se pudo iniciar el motor: ${e?.message || e}`); process.exit(1); }
      return;
    case "mainNumber":
      mainNumber.value = msg.value || null;
      return;
    case "premium":
      premium.clear();
      for (const n of msg.list || []) premium.add(String(n));
      return;
    case "meta":
      try { engine._fleetCacheGroupMetaQuiet(msg.jid, fromWire(msg.metadata)); } catch (_) {}
      return;
    case "sub": {
      const rec = socksByWgen.get(msg.wgen);
      if (rec) forwardEvent(rec.sock, rec.number, msg.name);
      return;
    }
    default:
  }
});

// Estado cada 10 s: RAM, subs, estado WS de cada socket (y latido para el vigilante del principal).
setInterval(() => {
  const s = statusSnapshot();
  const ws = [];
  for (const [wgen, rec] of socksByWgen) {
    let st = null;
    try { st = require("./lib/waCompat").wsState(rec.sock); } catch (_) {}
    ws.push([wgen, st, rec.sock.__lastActivity || 0]);
  }
  post({ t: "stats", ...s, ws });
}, 10_000).unref?.();

// ── Salida limpia: nunca dejar sockets vivos sin principal (440) ─────────
let _shutdownPromise = null;
function shutdown(why, exit = true) {
  if (!_shutdownPromise) _shutdownPromise = doShutdown(why);
  return exit ? _shutdownPromise.then(() => process.exit(0)) : _shutdownPromise;
}
async function doShutdown(why) {
  _closing = true;
  try { log("warn", `cerrando sub-bots de este proceso (${why})`); } catch (_) {}
  const socks = [...socksByWgen.values()].map((r) => r.sock);
  try { engine.disconnectAllSubBots(); } catch (_) {}
  const closed = socks.map((s) => new Promise((resolve) => {
    try {
      const ws = s.ws;
      const st = require("./lib/waCompat").wsState(s);
      if (!ws || st === 3 || st === null) return resolve();
      const done = () => resolve();
      if (typeof ws.once === "function") ws.once("close", done); else resolve();
    } catch (_) { resolve(); }
  }));
  await Promise.race([Promise.all(closed), new Promise((r) => setTimeout(r, 4000))]);
}

process.on("disconnect", () => { shutdown("el principal se cerró").catch(() => process.exit(0)); });
process.on("SIGTERM", () => { shutdown("SIGTERM").catch(() => process.exit(0)); });
process.on("SIGINT", () => { shutdown("SIGINT").catch(() => process.exit(0)); });
// Si el principal desaparece sin cerrar el canal (no debería), salir igual.
const _ppid = process.ppid;
setInterval(() => { if (process.ppid !== _ppid) shutdown("principal perdido").catch(() => process.exit(0)); }, 5000).unref?.();

const TRANSIENT_RE = /ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|socket hang up|Connection (Closed|Terminated|Lost|Failure)|Timed Out|Stream Errored|WebSocket|rate-overlimit|fetch failed|AbortError|operation was aborted|ENOSPC/i;
// v2.6.227 · Envíos frenados por el escudo (cuenta limitada): una línea por minuto como mucho.
let _tlQuietAt = 0, _tlQuiet = 0;
process.on("unhandledRejection", (r) => {
  if (r && r.code === "ESDEATH_TIMELOCK") {
    _tlQuiet++;
    if (Date.now() - _tlQuietAt > 60_000) { _tlQuietAt = Date.now(); log("info", `🛡️ ${_tlQuiet} envío(s) frenados: cuenta limitada por WhatsApp`); _tlQuiet = 0; }
    return;
  }
  log("warn", `promesa rechazada sin capturar: ${r?.message || r}`);
});
process.on("uncaughtException", (e) => {
  const msg = String(e?.message || e);
  if (TRANSIENT_RE.test(msg) || TRANSIENT_RE.test(String(e?.code || ""))) { log("warn", `error transitorio: ${msg}`); return; }
  log("error", `error fatal: ${msg}\n${String(e?.stack || "").split("\n").slice(1, 5).join("\n")}`);
  // El principal reinicia este proceso; los sockets mueren con él (sin 440).
  setTimeout(() => process.exit(1), 300);
});

// Archivo pid: si un principal nuevo arranca y encuentra un worker viejo vivo, lo mata.
try {
  const dataDir = process.env.ESDEATH_FLEET_PIDDIR;
  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, `.fleet-worker-${WORKER_ID}.pid`), String(process.pid));
  }
} catch (_) {}

post({ t: "hello", pid: process.pid, id: WORKER_ID });
