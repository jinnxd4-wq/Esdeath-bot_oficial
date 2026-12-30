// lib/protoPatch.js — Parche de proto para stickers con sonido (v2.6.72).
//
// El Baileys oficial (@whiskeysockets/baileys 7.0.0) no trae en su WAProto
// dos campos que el fork anterior sí traía y que WhatsApp usa para
// los stickers con sonido:
//   - Message.audioStickerMessage      (campo 134, FutureProofMessage)
//   - StickerMessage.audioMessage      (campo 26, AudioMessage)
// Sin ellos, proto.Message.create/encode descarta el audio y !smusic
// mandaría un mensaje vacío; y al recibir, el campo se pierde en el decode.
//
// Este parche envuelve encode/decode de proto.Message y
// proto.Message.StickerMessage para añadir/extraer esos campos a mano.
// Solo actúa si el campo falta en la librería instalada (con el fork era
// no-op). Es idempotente: se puede requerir desde varios sitios.

// Carga perezosa: en tests sin node_modules el módulo debe poder requerirse
// igual (para probar el escáner de campos); el parche solo se aplica si la
// librería está instalada.
let proto = null;
try {
  proto = require("@whiskeysockets/baileys").proto;
} catch {
  proto = null;
}

function hasField(Type, name) {
  try {
    const o = Type.toObject(Type.fromObject({ [name]: {} }));
    return Object.prototype.hasOwnProperty.call(o, name);
  } catch {
    return false;
  }
}

// Lee los campos length-delimited (wire type 2) de un buffer protobuf.
// Devuelve Map<fieldNumber, Buffer[]> con el payload de cada campo.
function scanLengthDelimitedFields(buf) {
  const out = new Map();
  let i = 0;
  const readVarint = () => {
    let v = 0;
    let s = 0;
    while (i < buf.length) {
      const byte = buf[i++];
      v |= (byte & 0x7f) << s;
      if (!(byte & 0x80)) break;
      s += 7;
      if (s > 35) break;
    }
    return v >>> 0;
  };
  while (i < buf.length) {
    const tag = readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (wire === 2) {
      const len = readVarint();
      const payload = buf.subarray(i, i + len);
      i += len;
      if (!out.has(field)) out.set(field, []);
      out.get(field).push(Buffer.from(payload));
    } else if (wire === 0) {
      readVarint();
    } else if (wire === 1) {
      i += 8;
    } else if (wire === 5) {
      i += 4;
    } else {
      break; // wire type desconocido: no seguir escaneando
    }
  }
  return out;
}

function readerBytes(reader) {
  if (!reader) return null;
  if (Buffer.isBuffer(reader) || reader instanceof Uint8Array) return Buffer.from(reader);
  if (reader.buf && Number.isInteger(reader.pos) && Number.isInteger(reader.len)) {
    return Buffer.from(reader.buf.subarray(reader.pos, reader.len));
  }
  return null;
}

function patchType(Type, fieldName, fieldNumber, FieldType) {
  if (!Type || typeof Type.encode !== "function" || typeof Type.decode !== "function") return false;
  if (hasField(Type, fieldName)) return false; // la librería ya lo trae (fork)
  if (Type.__esdeathPatched && Type.__esdeathPatched[fieldName]) return false;

  const origEncode = Type.encode;
  const origDecode = Type.decode;

  Type.encode = function patchedEncode(message, writer) {
    const w = origEncode.call(this, message, writer);
    const value = message && message[fieldName];
    if (value != null) {
      const payload = FieldType.encode(value).finish();
      w.uint32((fieldNumber << 3) | 2).bytes(payload);
    }
    return w;
  };

  Type.decode = function patchedDecode(reader, length, ...rest) {
    const raw = readerBytes(reader);
    const result = origDecode.call(this, reader, length, ...rest);
    if (raw && result && result[fieldName] == null) {
      try {
        const fields = scanLengthDelimitedFields(raw);
        const payloads = fields.get(fieldNumber);
        if (payloads && payloads.length) {
          result[fieldName] = FieldType.decode(payloads[payloads.length - 1]);
        }
      } catch {
        /* campo corrupto: se ignora, el resto del mensaje sigue válido */
      }
    }
    return result;
  };

  Type.__esdeathPatched = { ...(Type.__esdeathPatched || {}), [fieldName]: true };
  return true;
}

let applied = null;
function applyProtoPatch() {
  if (applied) return applied;
  const results = {};
  if (!proto) {
    applied = { audioStickerMessage: false, stickerAudioMessage: false, sinLibreria: true };
    return applied;
  }
  try {
    results.audioStickerMessage = patchType(
      proto.Message,
      "audioStickerMessage",
      134,
      proto.Message.FutureProofMessage
    );
  } catch {
    results.audioStickerMessage = false;
  }
  try {
    results.stickerAudioMessage = patchType(
      proto.Message.StickerMessage,
      "audioMessage",
      26,
      proto.Message.AudioMessage
    );
  } catch {
    results.stickerAudioMessage = false;
  }
  applied = results;
  return applied;
}

applyProtoPatch();

module.exports = { applyProtoPatch, scanLengthDelimitedFields, hasField };
