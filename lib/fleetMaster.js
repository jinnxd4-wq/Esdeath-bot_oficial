"use strict";
/**
 * lib/fleetMaster.js — v2.6.220 "Tres núcleos" (v2.6.221 "Menos RAM": sin copia del almacén de mensajes)
 *
 * Reparte los SOCKETS de los sub-bots entre FLEET_WORKERS procesos hijos
 * (fleet-worker.js). El principal se queda con:
 *   · su propio socket,
 *   · el manejador de mensajes de TODOS (comandos, economía, gacha, IA,
 *     ffmpeg, stickers…), los datos de data/ y el panel web.
 * Así ningún archivo de data/ lo escriben dos procesos, y la lógica
 * "una sola respuesta por mensaje" (__esdeathFleetSentIds, claimPassiveAction,
 * !setprimary, opt-in, !bot) sigue viviendo en un solo proceso, igual que antes.
 *
 * Para main.js cada sub-bot sigue siendo un objeto "sock" con sendMessage,
 * user, ev, ws, __msgStore…: aquí es un PROXY que reenvía cada llamada al
 * proceso que tiene la conexión real.
 *
 * FLEET_WORKERS=0 → no se activa nada (exactamente como v2.6.219).
 */

const fs = require("fs");
const path = require("path");
const { fork } = require("child_process");
const { EventEmitter } = require("events");
const { toWire, fromWire, errorToWire, makeError } = require("./fleetWire");
const albumPhotos = require("./albumPhotos"); // v2.6.224

const MAX_WORKERS = 8;
const HEARTBEAT_TIMEOUT_MS = 90_000;

function workerCount() {
  const raw = process.env.FLEET_WORKERS;
  if (raw == null || String(raw).trim() === "") return 0; // sin config.js (p. ej. pruebas) = 1 proceso
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_WORKERS, n);
}

function hashNumber(number) {
  // FNV-1a 32 bits: mismo número → siempre el mismo proceso (estable entre reinicios).
  let h = 0x811c9dc5;
  const s = String(number);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

function connClosedError() {
  return makeError({
    message: "Connection Closed",
    statusCode: 428,
    isBoom: true,
    output: { statusCode: 428, payload: { statusCode: 428, error: "Precondition Required", message: "Connection Closed" } },
  });
}

function delay(ms) { return new Promise((r) => setTimeout(r, ms)); }

let _attached = false;
let _active = false;
let _state = null; // todo el estado del modo flota (solo si está activo)

/**
 * Se llama al final de subbots-engine.js. Solo envuelve init(): la decisión
 * de activar se toma cuando main.js llama init() (config.js ya cargado).
 */
function attach(engine) {
  if (_attached) return;
  _attached = true;
  const origInit = engine.init;
  engine.init = function fleetAwareInit(deps = {}) {
    const r = origInit.call(engine, deps);
    const n = workerCount();
    if (n > 0 && !_active) {
      try { activate(engine, deps, n); }
      catch (e) {
        try { (deps.onLog || (() => {}))("error", `🧩 Flota: no se pudo activar (${e?.message || e}) — se sigue en 1 proceso.`); } catch (_) {}
      }
    }
    return r;
  };
}

function activate(engine, deps, n) {
  const real = { ...engine }; // funciones originales (modo 1 proceso)
  const L = (level, text) => { try { deps.onLog?.(level, text); } catch (_) {} };
  const botDir = path.join(__dirname, "..");
  const dataDir = path.isAbsolute(process.env.DATA_DIR || "")
    ? process.env.DATA_DIR
    : path.join(process.cwd(), process.env.DATA_DIR || "data");

  const st = {
    engine, real, deps, L, n, botDir, dataDir,
    workers: [],
    proxies: new Map(),        // number -> proxy actual
    proxyByKey: new Map(),     // `${idx}:${wgen}` -> proxy
    masterOpts: new Map(),     // number -> options del último init directo (con ownerSock…)
    starting: new Set(),
    removedWhileDown: new Set(),
    baseRssMb: null,
    shuttingDown: false,
  };
  _state = st;
  _active = true;
  process.env.ESDEATH_FLEET = "1"; // escrituras atómicas en viewOnceCache/authBackup (ver allí)

  // ── Reemplazos de la API del motor (mismas firmas que subbots-engine.js) ──
  engine.initializeSubBot = (number, options = {}) => masterInit(st, String(number), options, "init");
  engine.restartSubBot = (number, options = {}) => masterInit(st, String(number), options, "restart");
  engine.stopSubBot = async (number) => {
    number = String(number);
    st.engine.SUBBOT_LAST_ACTIVITY.delete(number);
    const w = workerFor(st, number);
    const had = st.engine.ACTIVE_SUBBOTS.has(number) || st.proxies.has(number);
    try {
      if (w.alive) await w.request("stop", [number]);
    } catch (_) {}
    dropProxy(st, number, { emitClose: true });
    if (!had) L("warn", `⚠️ No hay socket activo para ${number}`);
    return true;
  };
  engine.removeSubBot = (number) => {
    number = String(number);
    st.engine.SUBBOT_LAST_ACTIVITY.delete(number);
    st.masterOpts.delete(number);
    const w = workerFor(st, number);
    dropProxy(st, number, { emitClose: true });
    if (w.alive) {
      // El proceso dueño de la sesión cierra el socket y LUEGO borra la carpeta
      // (nunca el principal mientras otro proceso la está escribiendo).
      w.request("remove", [number]).catch((e) => L("error", `No se pudo eliminar la sesión de ${number}: ${e?.message || e}`));
    } else {
      st.removedWhileDown.add(number);
      try { fs.rmSync(real.createSubBotDirectory(number), { recursive: true, force: true }); }
      catch (e) { L("error", `No se pudo eliminar la sesión de ${number}: ${e?.message || e}`); }
    }
    return true;
  };
  engine.disconnectAllSubBots = () => {
    for (const w of st.workers) if (w.alive) w.request("disconnectAll", []).catch(() => {});
    for (const number of [...st.proxies.keys()]) dropProxy(st, number, { emitClose: true });
    st.engine.ACTIVE_SUBBOTS.clear();
  };
  engine.initializeAllSubBots = (defaultOptions = {}) => masterInitAll(st, defaultOptions);
  engine.memInfo = () => fleetMemInfo(st);
  engine.getSubBotStats = () => {
    const active = st.engine.ACTIVE_SUBBOTS.size;
    const mi = fleetMemInfo(st);
    let perSubMb = null, capacity = null;
    if (st.baseRssMb != null && active >= 3) {
      perSubMb = Math.max(0, (mi.rssMb - st.baseRssMb) / active);
      if (perSubMb >= 0.5) capacity = Math.floor((mi.limitMb * 0.85 - st.baseRssMb) / perSubMb);
    }
    return { active, ...mi, baseRssMb: st.baseRssMb, perSubMb, capacity, shedForRam: 0, fleet: fleetSummary() };
  };
  engine.getFleetStatus = () => {
    const out = [];
    for (const w of st.workers) for (const f of w.stats?.fleet || []) out.push({ ...f, worker: w.idx + 1 });
    return out;
  };
  engine.resumeShedSubBots = async () => null; // nunca se apagan por RAM (igual que v2.6.86+)
  engine.cacheGroupMeta = (jid, metadata) => {
    real.cacheGroupMeta(jid, metadata); // el gancho de abajo lo comparte con los workers
  };
  real._fleetSetMetaHook((jid, metadata) => {
    const wire = toWire(metadata);
    for (const w of st.workers) if (w.alive) w.post({ t: "meta", jid, metadata: wire });
  });
  engine.fleetStatus = fleetSummary;

  for (let i = 0; i < n; i++) st.workers.push(makeWorker(st, i));

  // Apagado: nunca dejar workers vivos sin principal.
  process.on("exit", () => {
    for (const w of st.workers) { try { w.child?.kill("SIGTERM"); } catch (_) {} }
  });
  for (const sig of ["SIGTERM", "SIGINT"]) {
    // Señal de apagado/reinicio: los workers cierran YA sus sockets sin
    // programar reconexiones (así el proceso nuevo nunca choca con ellos).
    process.on(sig, () => {
      st.shuttingDown = true;
      for (const w of st.workers) if (w.alive) w.request("shutdown", []).catch(() => {});
    });
  }

  // Premium y número del principal: los workers los necesitan para
  // "premium primero" y para rechazar un sub con el número del principal.
  setInterval(() => {
    for (const w of st.workers) if (w.alive) { pushPremium(st, w); pushMainNumber(st, w); }
  }, 60_000).unref?.();

  L("info", `🧩 Flota: modo ${n + 1} procesos activado (FLEET_WORKERS=${n}) · principal pid ${process.pid}. Los workers arrancan con el primer sub-bot.`);
}

function fleetSummary() {
  const st = _state;
  if (!st) return null;
  const m = process.memoryUsage();
  let mainSubs = 0; // los subs nunca corren en el principal en este modo
  return {
    workers: st.n,
    main: {
      pid: process.pid,
      rssMb: Math.round(m.rss / 1048576),
      heapMb: Math.round(m.heapUsed / 1048576),
      extMb: Math.round((m.external || 0) / 1048576),
      abMb: Math.round((m.arrayBuffers || 0) / 1048576),
      subs: mainSubs,
    },
    list: st.workers.map((w) => ({
      id: w.idx + 1,
      pid: w.child?.pid || null,
      alive: w.alive,
      subs: w.stats?.active ?? 0,
      slots: w.stats?.slots ?? 0,
      rssMb: w.stats?.rssMb ?? null,
      heapMb: w.stats?.heapMb ?? null,
      extMb: w.stats?.extMb ?? null,
      abMb: w.stats?.abMb ?? null,
      restarts: w.restarts,
    })),
  };
}

function fleetMemInfo(st) {
  let limitMb = 850;
  try { limitMb = require("./memGuard").getMemLimitMb(); } catch {}
  let rssMb = process.memoryUsage().rss / 1048576;
  for (const w of st.workers) if (w.alive && w.stats?.rssMb) rssMb += w.stats.rssMb;
  return { rssMb, limitMb, ratio: rssMb / limitMb };
}

// ── Workers ─────────────────────────────────────────────────────────────
function makeWorker(st, idx) {
  const w = {
    idx,
    child: null,
    alive: false,
    ready: null,          // Promise que resuelve cuando el worker aceptó la config
    pending: new Map(),   // id -> { resolve, reject }
    seq: 0,
    stats: null,
    lastSeen: 0,
    restarts: 0,
    backoff: 0,
    startedAt: 0,
    numbers: new Set(),   // números que el principal le asignó (para re-enviarlos si se cae)
    restartTimer: null,
    started: false,
  };
  w.post = (msg) => {
    if (!w.child || !w.child.connected) return false;
    try { w.child.send(msg); return true; } catch (_) { return false; }
  };
  w.request = (op, args) => new Promise((resolve, reject) => {
    if (!w.alive) return reject(connClosedError());
    const id = ++w.seq;
    w.pending.set(id, { resolve, reject });
    if (!w.post({ t: "req", id, op, args })) { w.pending.delete(id); reject(connClosedError()); }
  });
  w.ensure = () => {
    if (!w.started) { w.started = true; spawnWorker(st, w); }
    return w.ready;
  };
  return w;
}

function killStaleWorker(st, w) {
  // Un worker de una ejecución anterior que siguiera vivo tendría las mismas
  // sesiones abiertas → 440. Se mata ANTES de abrir nada.
  const pidFile = path.join(st.dataDir, `.fleet-worker-${w.idx + 1}.pid`);
  try {
    const pid = Number(fs.readFileSync(pidFile, "utf8").trim());
    if (pid > 1 && pid !== process.pid) {
      let cmd = "";
      try { cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8"); } catch (_) {}
      if (cmd.includes("fleet-worker")) {
        try { process.kill(pid, "SIGKILL"); st.L("warn", `🧩 Flota: worker viejo (pid ${pid}) seguía vivo — cerrado para evitar sesiones dobles.`); } catch (_) {}
        return true;
      }
    }
  } catch (_) {}
  return false;
}

function spawnWorker(st, w) {
  let resolveReady;
  w.ready = new Promise((r) => { resolveReady = r; });
  const killed = killStaleWorker(st, w);
  const start = () => {
    const env = {
      ...process.env,
      ESDEATH_FLEET_WORKER: String(w.idx + 1),
      ESDEATH_FLEET: "1",
      ESDEATH_FLEET_PIDDIR: st.dataDir,
    };
    // El worker NO debe tomar el candado del bot (index.js) ni el vigilante: no los usa.
    let child;
    try {
      child = fork(path.join(st.botDir, "fleet-worker.js"), [], {
        cwd: process.cwd(),            // mismas rutas relativas (auth_info_subbots, data, tmp)
        env,                           // PATH, TMPDIR, UV_THREADPOOL_SIZE, claves… heredados
        serialization: "advanced",
        execArgv: process.execArgv.filter((a) => !/^--inspect/.test(a)),
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      });
    } catch (e) {
      st.L("error", `🧩 Flota: no se pudo crear el worker ${w.idx + 1}: ${e?.message || e}`);
      scheduleRestart(st, w);
      return;
    }
    w.child = child;
    w.alive = true;
    w.startedAt = Date.now();
    w.lastSeen = Date.now();
    child.on("message", (msg) => onWorkerMessage(st, w, msg, resolveReady));
    child.on("exit", (code, signal) => onWorkerExit(st, w, child, code, signal));
    child.on("error", (e) => st.L("error", `🧩 Flota: worker ${w.idx + 1} error: ${e?.message || e}`));
    const cfg = {
      subBotsFolder: path.resolve(st.deps.subBotsFolder || "./auth_info_subbots"),
      browser: st.deps.browser,
      registryFile: st.deps.registryFile,
      pairingBrowser: st.deps.pairingBrowser,
      pairingFallbackMs: st.deps.pairingFallbackMs,
      fakeSocketModule: st.deps.__fleetFakeSocketModule, // solo pruebas
      mainNumber: safe(() => st.deps.getMainBotNumber?.()) || null,
      premium: premiumList(st),
    };
    w.post({ t: "cfg", cfg: toWire(cfg) });
    if (!w._hb) {
      w._hb = setInterval(() => {
        if (w.alive && Date.now() - w.lastSeen > HEARTBEAT_TIMEOUT_MS) {
          st.L("error", `🧩 Flota: worker ${w.idx + 1} sin señales en ${HEARTBEAT_TIMEOUT_MS / 1000}s — se reinicia.`);
          try { w.child?.kill("SIGKILL"); } catch (_) {}
        }
      }, 15_000);
      w._hb.unref?.();
    }
  };
  if (killed) setTimeout(start, 1500); else start();
}

function safe(fn) { try { return fn(); } catch (_) { return undefined; } }

function premiumList(st) {
  const out = [];
  try {
    const folder = st.deps.subBotsFolder || "./auth_info_subbots";
    for (const d of fs.readdirSync(folder)) if (safe(() => st.deps.isPremium?.(d))) out.push(d);
  } catch (_) {}
  return out;
}
function pushPremium(st, w) { w.post({ t: "premium", list: premiumList(st) }); }
function pushMainNumber(st, w) { w.post({ t: "mainNumber", value: safe(() => st.deps.getMainBotNumber?.()) || null }); }

function workerFor(st, number) {
  const w = st.workers[hashNumber(number) % st.n];
  return w;
}

function scheduleRestart(st, w) {
  if (st.shuttingDown || w.restartTimer) return;
  // Backoff: 1 s, 2 s, 4 s… hasta 30 s. Se reinicia a 0 si el worker aguantó 2 min.
  const wait = Math.min(30_000, 1000 * 2 ** Math.min(w.backoff, 5));
  w.backoff++;
  st.L("warn", `🧩 Flota: reiniciando worker ${w.idx + 1} en ${Math.round(wait / 1000)}s…`);
  w.restartTimer = setTimeout(() => {
    w.restartTimer = null;
    w.restarts++;
    spawnWorker(st, w);
    // Volver a conectar los subs que eran suyos, al mismo ritmo que el arranque.
    w.ready.then(async () => {
      const list = [...w.numbers].filter((n) => !st.removedWhileDown.has(n));
      st.removedWhileDown.clear();
      if (list.length) st.L("info", `🧩 Flota: worker ${w.idx + 1} de vuelta — reconectando ${list.length} sub-bot(s).`);
      for (const number of st.real.sortBootNumbers(list)) {
        if (!w.alive || st.shuttingDown) break;
        if (st.engine.ACTIVE_SUBBOTS.has(number) || st.starting.has(number)) continue;
        const credsOk = safe(() => fs.existsSync(path.join(st.deps.subBotsFolder || "./auth_info_subbots", number, "creds.json")));
        if (!credsOk) continue;
        try { await masterInit(st, number, { isCode: false, generatePairingCode: false }, "init", { reconnect: true }); }
        catch (e) { st.L("error", `🧩 Flota: no se pudo reconectar ${number}: ${e?.message || e}`); }
        await delay(2500 + Math.random() * 1500);
      }
    }).catch(() => {});
  }, wait);
  w.restartTimer.unref?.();
}

function onWorkerExit(st, w, child, code, signal) {
  if (w.child !== child) return;
  w.alive = false;
  w.child = null;
  const lived = Date.now() - w.startedAt;
  if (lived > 120_000) w.backoff = 0;
  for (const [, p] of w.pending) { try { p.reject(connClosedError()); } catch (_) {} }
  w.pending.clear();
  // Todos sus sockets murieron con él: avisar a main.js como un cierre normal.
  for (const [number, proxy] of [...st.proxies]) {
    if (proxy.__fleet.worker === w.idx) {
      const opts = st.masterOpts.get(number) || {};
      dropProxy(st, number, { emitClose: true });
      try { st.deps.onDisconnected?.(number, proxy, opts); } catch (_) {}
    }
  }
  w.stats = null;
  if (st.shuttingDown) return;
  st.L("error", `🧩 Flota: worker ${w.idx + 1} terminó (código ${code ?? "-"}${signal ? `, señal ${signal}` : ""}). El principal sigue funcionando.`);
  scheduleRestart(st, w);
}

// ── Proxys: el "sock" de cada sub-bot dentro del principal ──────────────
function makeProxy(st, w, info) {
  const number = String(info.number);
  const wgen = info.wgen;
  const fleet = { worker: w.idx, number, wgen, closed: false };
  const ev = new EventEmitter();
  ev.setMaxListeners(0);
  const subscribe = (name) => {
    if (typeof name !== "string") return;
    if (["group-participants.update", "groups.update", "connection.update"].includes(name)) return; // siempre llegan
    // v2.6.221 · messages.upsert ya no llega siempre: solo si alguien en el
    // principal se suscribe a él en este sub (hoy nadie lo hace).
    if (fleet.subs?.has(name)) return;
    (fleet.subs ||= new Set()).add(name);
    w.post({ t: "sub", wgen, name });
  };
  for (const m of ["on", "addListener", "once", "prependListener", "prependOnceListener"]) {
    const orig = ev[m].bind(ev);
    ev[m] = (name, fn) => { subscribe(name); return orig(name, fn); };
  }

  const call = (p, args) => {
    if (fleet.closed || !w.alive) return Promise.reject(connClosedError());
    return w.request("call", { wgen, path: p, args: toWire(args, { onWarn: (t) => st.L("warn", `🧩 Flota: ${t} (${p})`), where: p }) })
      .then((v) => fromWire(v));
  };

  const ws = new EventEmitter();
  ws.setMaxListeners(0);
  let wsState = info.ws ?? 0;
  Object.defineProperty(ws, "readyState", { enumerable: true, get: () => wsState });
  ws.close = () => { call("ws.close", []).catch(() => {}); };
  ws.terminate = () => { call("ws.terminate", []).catch(() => {}); };
  ws.__setState = (v) => {
    const prev = wsState;
    wsState = v;
    if (v === 3 && prev !== 3) { try { ws.emit("close"); } catch (_) {} }
  };

  const proxy = { ev, ws, user: info.user ? fromWire(info.user) : undefined, __fleet: fleet };
  if (info.openAt) proxy.__openAt = info.openAt;
  if (info.lastActivity) proxy.__lastActivity = info.lastActivity;
  for (const k of info.keys || []) {
    if (k in proxy) continue;
    proxy[k] = (...args) => call(k, args);
  }
  // end(): igual que el original (no lanza aunque ya esté cerrado).
  proxy.end = (...args) => { call("end", args).catch(() => {}); };
  const nested = info.nested || {};
  if (nested.signalRepository || nested["signalRepository.lidMapping"]) {
    const sr = {};
    for (const k of nested.signalRepository || []) sr[k] = (...a) => call(`signalRepository.${k}`, a);
    if (nested["signalRepository.lidMapping"]) {
      sr.lidMapping = {};
      for (const k of nested["signalRepository.lidMapping"]) sr.lidMapping[k] = (...a) => call(`signalRepository.lidMapping.${k}`, a);
    }
    proxy.signalRepository = sr;
  }

  // v2.6.221 · YA NO hay copia del almacén de mensajes en el principal.
  // En v2.6.220 cada sub guardaba aquí OTRA copia de sus últimos 120
  // recibidos + 250 enviados (la misma que ya tiene su worker): con 226 subs
  // eran ~2,5 GB solo en el principal. Ahora main.js le PIDE el mensaje al
  // worker (que tiene la lista completa, sin recortes) solo cuando lo
  // necesita (!sticker sobre una foto citada / un álbum). Los reintentos
  // de descifrado nunca pasaron por aquí: viven en el worker, igual que antes.
  const storeCall = (op, arg) => {
    const empty = op === "msgAlbum" ? null : undefined;
    if (fleet.closed || !w.alive) return Promise.resolve(empty);
    // Tope de 5 s: si el worker no contesta (caído/colgado) el comando sigue
    // como si el mensaje no estuviera guardado, nunca se queda esperando.
    let timer = null;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(empty), 5000); timer.unref?.(); });
    const req = w.request(op, { wgen, arg: toWire(arg) })
      .then((v) => fromWire(v) ?? empty)
      .catch(() => empty);
    return Promise.race([req, timeout]).finally(() => clearTimeout(timer));
  };
  proxy.__msgStore = {
    __remote: true,
    get: (key, opts) => (key?.id ? storeCall("msgGet", opts?.album ? { id: String(key.id), album: true } : { id: String(key.id) }) : Promise.resolve(undefined)),
    // v2.6.224 · El worker manda el álbum sin `media` (se perdía en el canal):
    // aquí se rehace desde cada mensaje para que se puedan bajar las fotos.
    getAlbum: (parentId) => (parentId ? storeCall("msgAlbum", String(parentId)).then((a) => albumPhotos.rehydrateAlbum(a)) : Promise.resolve(null)),
    stats: () => storeCall("msgStats", null),
  };

  proxy.__fleetClose = () => {
    if (fleet.closed) return;
    fleet.closed = true;
    ws.__setState(3);
  };
  proxy.__fleetState = (s) => {
    if (s.user !== undefined && s.user !== null) proxy.user = fromWire(s.user);
    if (s.ws != null) ws.__setState(s.ws);
    if (s.openAt) proxy.__openAt = s.openAt;
    if (s.lastActivity) proxy.__lastActivity = s.lastActivity;
  };
  return proxy;
}

function dropProxy(st, number, { emitClose = false } = {}) {
  const proxy = st.proxies.get(number);
  if (st.engine.ACTIVE_SUBBOTS.get(number) === proxy || (proxy && !st.engine.ACTIVE_SUBBOTS.get(number))) {
    st.engine.ACTIVE_SUBBOTS.delete(number);
  }
  if (!proxy) return;
  st.proxies.delete(number);
  st.proxyByKey.delete(`${proxy.__fleet.worker}:${proxy.__fleet.wgen}`);
  if (emitClose) proxy.__fleetClose();
}

function callbackOptions(st, number, wireOpts) {
  const o = fromWire(wireOpts) || {};
  if (o.__fleetDirect) {
    const m = st.masterOpts.get(number) || {};
    if (m.ownerSock) o.ownerSock = m.ownerSock;
    if (m.ownerMsg) o.ownerMsg = m.ownerMsg;
  }
  delete o.__fleetDirect;
  return o;
}

// ── Mensajes que llegan de un worker ────────────────────────────────────
function onWorkerMessage(st, w, msg, resolveReady) {
  if (!msg || typeof msg !== "object") return;
  w.lastSeen = Date.now();
  switch (msg.t) {
    case "hello":
      return;
    case "ready":
      st.L("success", `🧩 Flota: worker ${w.idx + 1} listo (pid ${msg.pid}).`);
      // v2.6.221 · Base = principal + workers recién abiertos (sin subs).
      // Antes solo contaba el principal y la RAM base de los workers se
      // repartía como si fuera "costo por sub".
      if (st.mainBaseRssMb == null) st.mainBaseRssMb = process.memoryUsage().rss / 1048576;
      if (w.baseRssMb == null && Number(msg.rssMb) > 0) w.baseRssMb = Number(msg.rssMb);
      st.baseRssMb = st.mainBaseRssMb + st.workers.reduce((a, x) => a + (x.baseRssMb || 0), 0);
      resolveReady?.();
      return;
    case "res": {
      const p = w.pending.get(msg.id);
      if (!p) return;
      w.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.value);
      else {
        const e = fromWire(msg.error);
        p.reject(e instanceof Error ? e : makeError({ message: String(e?.message || e || "error") }));
      }
      return;
    }
    case "req":
      handleWorkerRequest(st, w, msg);
      return;
    case "log": {
      const lvl = msg.level;
      st.L(lvl === "error" || lvl === "warn" || lvl === "success" ? lvl : "info", String(msg.text || ""));
      return;
    }
    case "names":
      // v2.6.221 · Nombres (pushName) que vieron los subs, para que la IA
      // diga "Pedro (+54…)". Llegan ya resumidos: solo ids + nombre.
      try {
        const mc = require("./msgContext");
        for (const m of msg.list || []) mc.rememberFromMessage(m);
      } catch (_) {}
      return;
    case "dlog":
      // data/disconnect-log.json: un solo escritor (este proceso).
      try { require("./disconnectLog").record(fromWire(msg.entry) || {}); } catch (_) {}
      return;
    case "meta":
      try { st.real._fleetCacheGroupMetaQuiet(msg.jid, fromWire(msg.metadata)); } catch (_) {}
      for (const o of st.workers) if (o !== w && o.alive) o.post({ t: "meta", jid: msg.jid, metadata: msg.metadata });
      return;
    case "stats":
      w.stats = msg;
      try {
        for (const [wgen, wsState, lastActivity] of msg.ws || []) {
          const proxy = st.proxyByKey.get(`${w.idx}:${wgen}`);
          if (proxy) proxy.__fleetState({ ws: wsState, lastActivity });
        }
        for (const [number, ts] of msg.lastActivity || []) {
          const cur = st.engine.SUBBOT_LAST_ACTIVITY.get(number) || 0;
          if (ts > cur) st.engine.SUBBOT_LAST_ACTIVITY.set(number, ts);
        }
      } catch (_) {}
      return;
    case "sock": {
      const number = String(msg.number);
      w.numbers.add(number);
      const old = st.proxies.get(number);
      if (old && old.__fleet.wgen !== msg.wgen) dropProxy(st, number, { emitClose: false });
      const proxy = makeProxy(st, w, msg);
      st.proxies.set(number, proxy);
      st.proxyByKey.set(`${w.idx}:${msg.wgen}`, proxy);
      return;
    }
    case "state": {
      const proxy = st.proxyByKey.get(`${w.idx}:${msg.wgen}`);
      if (proxy) proxy.__fleetState(msg);
      return;
    }
    case "active": {
      const number = String(msg.number);
      const proxy = st.proxyByKey.get(`${w.idx}:${msg.wgen}`);
      if (msg.on) {
        if (proxy) { proxy.__fleetState(msg); st.engine.ACTIVE_SUBBOTS.set(number, proxy); }
      } else if (!proxy || st.engine.ACTIVE_SUBBOTS.get(number) === proxy) {
        st.engine.ACTIVE_SUBBOTS.delete(number);
      }
      return;
    }
    case "ev": {
      const proxy = st.proxyByKey.get(`${w.idx}:${msg.wgen}`);
      const payload = fromWire(msg.payload);
      // Los mismos parches de caché que el motor aplicaba en 1 proceso.
      if (msg.name === "group-participants.update") { try { st.real.patchGroupParticipants(payload); } catch (_) {} }
      if (msg.name === "groups.update") {
        try { for (const u of payload || []) if (u?.id) dropMeta(st, u.id); } catch (_) {}
      }
      if (!proxy) return;
      if (msg.name === "connection.update" && payload?.connection === "close") proxy.__fleetState({ ws: 3 });
      try { proxy.ev.emit(msg.name, payload); } catch (e) { st.L("error", `🧩 Flota: listener ${msg.name} → ${e?.message || e}`); }
      return;
    }
    case "cb":
      runCallback(st, w, msg);
      return;
    default:
  }
}

function dropMeta(st, jid) {
  // groups.update (cambio de nombre/ajustes): el motor de 1 proceso borraba
  // la entrada. patchGroupParticipants con una acción desconocida cae en su
  // rama "groupMetaCache.delete(jid)": mismo efecto sin exportar nada nuevo.
  try { st.real.patchGroupParticipants({ id: jid, action: "__fleet_drop__", participants: [] }); } catch (_) {}
}

function runCallback(st, w, msg) {
  const number = String(msg.number);
  const opts = callbackOptions(st, number, msg.options);
  const proxy = msg.wgen ? st.proxyByKey.get(`${w.idx}:${msg.wgen}`) : st.proxies.get(number);
  const d = st.deps;
  const run = async () => {
    switch (msg.name) {
      case "onSocketCreated":
        if (proxy) return d.onSocketCreated?.(number, proxy, opts);
        return;
      case "onConnected":
        if (proxy) return d.onConnected?.(number, proxy, opts);
        return;
      case "onDisconnected":
        return d.onDisconnected?.(number, proxy || {}, opts);
      case "onSessionConflict": {
        const extra = fromWire(msg.extra) || {};
        return d.onSessionConflict?.(number, extra.count, extra.info);
      }
      case "onLoggedOut":
        dropProxy(st, number, { emitClose: true });
        w.numbers.delete(number);
        return d.onLoggedOut?.(number, opts);
      case "onInitFailed":
        return d.onInitFailed?.(number, opts);
      case "onGiveUp":
        return d.onGiveUp?.(number, opts);
      case "onCleanupTimeout":
        dropProxy(st, number, { emitClose: true });
        w.numbers.delete(number);
        return d.onCleanupTimeout?.(number, opts);
      case "onPairingCode": {
        const extra = fromWire(msg.extra) || {};
        return d.onPairingCode?.(number, extra.code, opts);
      }
      default:
    }
  };
  // onSocketCreated debe correr YA (antes de que llegue cualquier mensaje de
  // ese socket), igual que en 1 proceso: es síncrono en main.js.
  try {
    const r = run();
    if (r && typeof r.catch === "function") r.catch((e) => st.L("error", `${msg.name}(${number}) → ${e?.message || e}`));
  } catch (e) { st.L("error", `${msg.name}(${number}) → ${e?.message || e}`); }
}

function handleWorkerRequest(st, w, msg) {
  const reply = (ok, value) => w.post(ok ? { t: "res", id: msg.id, ok: true, value: toWire(value) } : { t: "res", id: msg.id, ok: false, error: errorToWire(value) });
  const go = async () => {
    switch (msg.op) {
      case "handler": {
        const { number, wgen, message, type } = msg.args || {};
        const proxy = st.proxyByKey.get(`${w.idx}:${wgen}`);
        if (!proxy) return null; // socket ya reemplazado: igual que \"!live()\"
        try { st.engine.touchSubBotActivity(number); proxy.__lastActivity = Date.now(); } catch (_) {}
        await st.deps.handler(proxy, fromWire(message), type);
        return null;
      }
      case "getBaileysVersion":
        return st.deps.getBaileysVersion ? await st.deps.getBaileysVersion() : undefined;
      default:
        throw new Error(`operación desconocida: ${msg.op}`);
    }
  };
  go().then((v) => reply(true, v), (e) => reply(false, e));
}

// ── init / restart de un sub-bot (misma semántica que el motor) ──────────
async function masterInit(st, number, options, op, { reconnect = false } = {}) {
  if (st.starting.has(number)) {
    st.L("warn", `⏳ Subbot ${number}: ya se está iniciando, se ignora este segundo intento en paralelo.`);
    return null;
  }
  st.starting.add(number);
  try {
    const w = workerFor(st, number);
    await w.ensure();
    if (!w.alive) throw new Error(`worker ${w.idx + 1} no disponible`);
    st.removedWhileDown.delete(number);
    w.numbers.add(number);
    if (!reconnect) st.masterOpts.set(number, options || {});
    const { ownerSock, ownerMsg, ...rest } = options || {};
    const wireOpts = toWire({ ...rest, __fleetDirect: !reconnect }, { onWarn: (t) => st.L("warn", `🧩 Flota: ${t} (options)`) });
    pushPremium(st, w);
    pushMainNumber(st, w);
    const res = await w.request(op, [number, wireOpts]);
    if (!res) return null;
    const proxy = st.proxyByKey.get(`${w.idx}:${res.wgen}`) || st.proxies.get(number) || null;
    if (!proxy) return null;
    return res.pairingCode ? { sock: proxy, pairingCode: res.pairingCode } : proxy;
  } catch (e) {
    st.L("error", `❌ Subbot ${number}: ${e?.message || e}`);
    return null;
  } finally {
    st.starting.delete(number);
  }
}

async function masterInitAll(st, defaultOptions = {}) {
  const folder = st.deps.subBotsFolder || "./auth_info_subbots";
  if (!fs.existsSync(folder)) return;
  const numbers = st.real.sortBootNumbers(fs.readdirSync(folder).filter((dir) => fs.existsSync(path.join(folder, dir, "creds.json"))));
  // Workers primero (en paralelo) para medir su RAM base antes de cargar subs.
  await Promise.all(st.workers.map((w) => w.ensure()));
  const counts = st.workers.map(() => 0);
  for (const n of numbers) counts[hashNumber(n) % st.n]++;
  st.L("info", `🧩 Flota: ${numbers.length} sub-bot(s) guardados → ${counts.map((c, i) => `worker ${i + 1}: ${c}`).join(" · ")}`);
  const { ownerSock, ownerMsg, ...keep } = defaultOptions || {};
  const bootGate = Number(process.env.SUBBOT_BOOT_RAM_RATIO) || 0.88;
  let skipped = 0;
  const skippedNumbers = [];
  for (const number of numbers) {
    if (st.engine.ACTIVE_SUBBOTS.has(number)) continue;
    // Mismo freno de RAM que en 1 proceso, pero con la RAM de los 3 procesos sumada.
    if (fleetMemInfo(st).ratio > bootGate) { skipped++; skippedNumbers.push(number); continue; }
    try {
      st.L("info", `🔄 Iniciando subbot: ${number} (worker ${(hashNumber(number) % st.n) + 1})`);
      await masterInit(st, number, { ...defaultOptions, generatePairingCode: false }, "init");
    } catch (error) {
      st.L("error", `No se pudo recargar sub-bot ${number} → ${error?.message || error}`);
    }
    await delay(2500 + Math.random() * 1500);
  }
  logDistribution(st);
  if (skipped) {
    st.L("warn", `⚠️ ${skipped} sub-bot(s) NO se cargaron: la RAM superó el ${Math.round(bootGate * 100)}% del límite. Sus sesiones siguen guardadas. Sube la RAM o libera sub-bots inactivos.`);
    const retryMs = Number(process.env.SUBBOT_BOOT_RETRY_MS) || 60_000;
    setTimeout(async () => {
      for (const number of st.real.sortBootNumbers(skippedNumbers)) {
        if (st.engine.ACTIVE_SUBBOTS.has(number)) continue;
        if (fleetMemInfo(st).ratio > bootGate) continue;
        try {
          st.L("info", `🔄 Segundo pase: iniciando subbot ${number}`);
          await masterInit(st, number, { ...keep, generatePairingCode: false }, "init");
        } catch (error) {
          st.L("error", `No se pudo recargar sub-bot ${number} en el segundo pase → ${error?.message || error}`);
        }
        await delay(2500 + Math.random() * 1500);
      }
      logDistribution(st);
    }, retryMs).unref?.();
  }
}

function logDistribution(st) {
  const s = fleetSummary();
  if (!s) return;
  st.L("info", `🧩 Flota: principal pid ${s.main.pid} ${s.main.rssMb} MB · ` + s.list.map((x) => `worker ${x.id}: ${x.subs} subs${x.rssMb != null ? ` ${x.rssMb} MB` : ""}${x.alive ? "" : " (caído)"}`).join(" · "));
}

/**
 * v2.6.221 · RAM de verdad en modo flota: TOTAL de los procesos contra el
 * límite, más el desglose (principal / w1 / w2…). null si está apagado.
 */
function memReport() {
  const st = _state;
  const s = fleetSummary();
  if (!st || !s) return null;
  const mi = fleetMemInfo(st);
  const procs = [{ name: "principal", rssMb: s.main.rssMb, heapMb: s.main.heapMb, extMb: s.main.extMb, abMb: s.main.abMb, subs: 0, alive: true }]
    .concat(s.list.map((x) => ({ name: `w${x.id}`, rssMb: x.rssMb, heapMb: x.heapMb, extMb: x.extMb, abMb: x.abMb, subs: x.subs, alive: x.alive })));
  return {
    totalMb: Math.round(mi.rssMb),
    limitMb: mi.limitMb,
    pct: mi.limitMb > 0 ? Math.min(100, (mi.rssMb / mi.limitMb) * 100) : 0,
    procs,
  };
}

/** Línea corta para !version / !servidor / memGuard. null si el modo flota está apagado. */
function statusLine() {
  const s = fleetSummary();
  if (!s) return null;
  const total = s.main.rssMb + s.list.reduce((a, x) => a + (x.rssMb || 0), 0);
  return `principal ${s.main.rssMb} MB · ` + s.list.map((x) => `w${x.id}: ${x.subs} subs ${x.rssMb != null ? `${x.rssMb} MB` : "—"}${x.alive ? "" : " (caído)"}`).join(" · ") + ` · total ${total} MB`;
}

// v2.6.222 · Al quitar/dar premium se avisa YA a los workers (antes
// esperaban el empuje de cada 60 s). Sin flota activa no hace nada.
function refreshPremium() {
  const st = _state;
  if (!st) return false;
  for (const w of st.workers) if (w.alive) safe(() => pushPremium(st, w));
  return true;
}

module.exports = {
  attach,
  refreshPremium,
  isActive: () => _active,
  statusLine,
  fleetSummary,
  memReport,
  _hashNumber: hashNumber,
  _workerCount: workerCount,
};
