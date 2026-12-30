"use strict";
/**
 * lib/fleetWire.js — v2.6.220 "Tres núcleos"
 *
 * Serialización para pasar objetos de Baileys entre el proceso principal y
 * los procesos de sub-bots (child_process.fork con serialization:"advanced").
 *
 * El canal "advanced" (structured clone de V8) ya conserva Buffer,
 * Uint8Array, Map, Set y Date, pero:
 *   · NO acepta funciones (lanza DataCloneError) → se quitan.
 *   · Pierde el prototipo de las clases: los mensajes de Baileys son
 *     instancias protobuf (proto.Message…) con valores por defecto y
 *     toJSON() en el prototipo, y los int64 son objetos Long → se marcan
 *     y al otro lado se reconstruyen con su clase real.
 *   · Los errores Boom pierden output/statusCode/data → se copian a mano.
 *   · Las referencias circulares se cortan (null).
 */

const TAG_PROTO = "\u0000pt";
const TAG_LONG = "\u0000L";
const TAG_ERR = "\u0000E";
const TAG_MAP = "\u0000M";
const TAG_SET = "\u0000S";
const MAX_DEPTH = 60;

let LongCtor = null;
try { LongCtor = require("long"); LongCtor = LongCtor.default || LongCtor; } catch (_) {}

let _protoRoot = null;
let _protoRootTried = false;
function protoRoot() {
  if (_protoRoot || _protoRootTried) return _protoRoot;
  _protoRootTried = true;
  try { _protoRoot = require("@whiskeysockets/baileys").proto || null; } catch (_) { _protoRoot = null; }
  return _protoRoot;
}
/** Solo para pruebas: inyectar un árbol de clases protobuf falso. */
function _setProtoRoot(root) { _protoRoot = root; _protoRootTried = true; _typeCache.clear(); }

const _typeCache = new Map();
function protoClassFor(typeUrl) {
  if (_typeCache.has(typeUrl)) return _typeCache.get(typeUrl);
  let cls = null;
  try {
    const root = protoRoot();
    const name = String(typeUrl).replace(/^.*\//, ""); // "proto.Message.ImageMessage"
    const parts = name.split(".");
    if (root && parts[0] === "proto") {
      let cur = root;
      for (const p of parts.slice(1)) { cur = cur?.[p]; if (!cur) break; }
      if (typeof cur === "function" && cur.prototype) cls = cur;
    }
  } catch (_) { cls = null; }
  _typeCache.set(typeUrl, cls);
  return cls;
}

function isLong(v) {
  return v && typeof v === "object" && typeof v.low === "number" && typeof v.high === "number" &&
    typeof v.unsigned === "boolean" && (v.__isLong__ === true || (LongCtor && v instanceof LongCtor));
}

function looksLikeStreamOrEmitter(v) {
  return typeof v.pipe === "function" || (typeof v.on === "function" && typeof v.emit === "function");
}

let _warned = new Set();
function warnOnce(key, onWarn) {
  if (!onWarn || _warned.has(key)) return;
  _warned.add(key);
  if (_warned.size > 200) _warned = new Set();
  try { onWarn(key); } catch (_) {}
}

/**
 * Copia "lista para el canal" de cualquier valor. No modifica el original.
 * opts.onWarn(texto) avisa (una vez por tipo) de lo que no se pudo pasar.
 */
function toWire(value, opts = {}) {
  const seen = new WeakSet();
  const onWarn = opts.onWarn;
  const walk = (v, depth, where) => {
    if (v === null || v === undefined) return v;
    const t = typeof v;
    if (t === "function") { warnOnce(`función omitida en ${where}`, onWarn); return undefined; }
    if (t === "symbol") return undefined;
    if (t !== "object") return v; // string, number, boolean, bigint
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v; // Buffer/Uint8Array: tal cual
    if (v instanceof Date || v instanceof RegExp) return v;
    if (depth > MAX_DEPTH) { warnOnce(`objeto demasiado profundo en ${where}`, onWarn); return null; }
    if (seen.has(v)) return null; // referencia circular
    if (isLong(v)) return { [TAG_LONG]: [v.low, v.high, Boolean(v.unsigned)] };
    if (v instanceof Error) {
      seen.add(v);
      const e = { message: String(v.message || ""), name: v.name, stack: v.stack };
      for (const k of ["code", "statusCode", "status", "isBoom", "data", "output", "errno", "syscall"]) {
        if (v[k] !== undefined) e[k] = walk(v[k], depth + 1, `${where}.${k}`);
      }
      return { [TAG_ERR]: e };
    }
    if (v instanceof Map) {
      seen.add(v);
      const out = [];
      for (const [k, x] of v) out.push([walk(k, depth + 1, where), walk(x, depth + 1, where)]);
      return { [TAG_MAP]: out };
    }
    if (v instanceof Set) {
      seen.add(v);
      const out = [];
      for (const x of v) out.push(walk(x, depth + 1, where));
      return { [TAG_SET]: out };
    }
    if (looksLikeStreamOrEmitter(v)) { warnOnce(`stream/emisor omitido en ${where}`, onWarn); return null; }
    seen.add(v);
    if (Array.isArray(v)) {
      const out = new Array(v.length);
      for (let i = 0; i < v.length; i++) out[i] = walk(v[i], depth + 1, where);
      return out;
    }
    const out = {};
    const ctor = v.constructor;
    if (ctor && ctor !== Object && typeof ctor.getTypeUrl === "function") {
      try { out[TAG_PROTO] = ctor.getTypeUrl(""); } catch (_) {}
    }
    for (const k of Object.keys(v)) {
      const x = walk(v[k], depth + 1, k);
      if (x !== undefined) out[k] = x;
    }
    return out;
  };
  return walk(value, 0, opts.where || "valor");
}

function makeError(e) {
  const err = new Error(e?.message || "Error");
  if (e?.name) { try { Object.defineProperty(err, "name", { value: e.name, configurable: true, writable: true }); } catch (_) {} }
  for (const k of ["code", "statusCode", "status", "isBoom", "data", "output", "errno", "syscall"]) {
    if (e?.[k] !== undefined) err[k] = e[k];
  }
  if (e?.stack) err.stack = `${err.name}: ${err.message}\n    [proceso de sub-bots] ${String(e.stack).split("\n").slice(1, 4).join("\n")}`;
  return err;
}

/** Inverso de toWire: revive Long, errores, Map/Set y clases protobuf. Modifica in situ. */
// v2.6.221 · Al recibir por el canal IPC, CADA Buffer/Uint8Array del mensaje
// es una "ventana" sobre el bloque COMPLETO que llegó (medido en Node 24:
// una clave de 32 bytes mantenía vivo el bloque entero de 100 KB). Si el
// receptor se guarda solo un trocito (una clave, una miniatura, un mensaje
// citado…), en RAM se quedaba el bloque completo, con todo lo demás que
// viajaba en él. Ahora los trozos pequeños se copian a su propia memoria y
// el bloque grande se puede liberar. Un Buffer que ocupa casi todo el bloque
// (p. ej. la imagen de un envío) no se copia: no ganaría nada.
const COMPACT_RATIO = 0.75;
function compactView(v) {
  try {
    if (!(v instanceof Uint8Array)) return v; // DataView, Int16Array… tal cual (no los usa Baileys)
    const backing = v.buffer ? v.buffer.byteLength : 0;
    if (!backing || v.byteLength >= backing * COMPACT_RATIO) return v;
    if (Buffer.isBuffer(v)) {
      const out = Buffer.allocUnsafeSlow(v.byteLength);
      v.copy(out, 0, 0, v.byteLength);
      return out;
    }
    return new Uint8Array(v); // copia a un ArrayBuffer propio, mismo tipo
  } catch (_) { return v; }
}

function fromWire(value) {
  const walk = (v, depth) => {
    if (v === null || typeof v !== "object") return v;
    if (ArrayBuffer.isView(v)) return compactView(v);
    if (v instanceof ArrayBuffer || v instanceof Date || v instanceof RegExp) return v;
    if (depth > MAX_DEPTH + 2) return v;
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) v[i] = walk(v[i], depth + 1);
      return v;
    }
    if (Object.prototype.hasOwnProperty.call(v, TAG_LONG)) {
      const [low, high, unsigned] = v[TAG_LONG];
      if (LongCtor && typeof LongCtor.fromBits === "function") return LongCtor.fromBits(low, high, unsigned);
      return unsigned ? (high >>> 0) * 4294967296 + (low >>> 0) : high * 4294967296 + (low >>> 0);
    }
    if (Object.prototype.hasOwnProperty.call(v, TAG_ERR)) {
      const e = v[TAG_ERR];
      for (const k of Object.keys(e)) e[k] = walk(e[k], depth + 1);
      return makeError(e);
    }
    if (Object.prototype.hasOwnProperty.call(v, TAG_MAP)) {
      return new Map(v[TAG_MAP].map(([k, x]) => [walk(k, depth + 1), walk(x, depth + 1)]));
    }
    if (Object.prototype.hasOwnProperty.call(v, TAG_SET)) {
      return new Set(v[TAG_SET].map((x) => walk(x, depth + 1)));
    }
    let typeUrl = null;
    if (Object.prototype.hasOwnProperty.call(v, TAG_PROTO)) { typeUrl = v[TAG_PROTO]; delete v[TAG_PROTO]; }
    for (const k of Object.keys(v)) v[k] = walk(v[k], depth + 1);
    if (typeUrl) {
      const cls = protoClassFor(typeUrl);
      if (cls) { try { Object.setPrototypeOf(v, cls.prototype); } catch (_) {} }
    }
    return v;
  };
  return walk(value, 0);
}

function errorToWire(err) {
  return toWire(err instanceof Error ? err : new Error(String(err?.message || err)));
}

module.exports = { toWire, fromWire, compactView, errorToWire, makeError, _setProtoRoot, _tags: { TAG_PROTO, TAG_LONG, TAG_ERR } };
