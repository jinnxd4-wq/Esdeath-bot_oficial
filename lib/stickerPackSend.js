// lib/stickerPackSend.js
// Envía un sticker pack instalable SIN depender de sharp/@napi-rs/image.
// Replica la lógica de prepareStickerPackMessage de @whiskeysockets/baileys
// asumiendo que cover + stickers YA son buffers WebP válidos.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest();
}

// --- Cifrado/subida de sticker packs (v2.6.72) ---
// El Baileys oficial 7.0.0 no trae los tipos de media "sticker-pack" ni
// "thumbnail-sticker-pack" en sus mapas HKDF/rutas (el fork sí), así que su
// encryptedStream/waUploadToServer no sirven para packs: generarían claves
// HKDF equivocadas y una URL de subida sin ruta. Aquí se replica el flujo
// estándar de media de WhatsApp con las etiquetas y rutas correctas:
//   HKDF info: "WhatsApp Sticker Pack Keys" / "WhatsApp Sticker Pack Thumbnail Keys"
//   rutas:     /mms/sticker-pack y /mms/thumbnail-sticker-pack
const STICKER_PACK_HKDF_LABEL = "Sticker Pack";
const STICKER_PACK_THUMB_HKDF_LABEL = "Sticker Pack Thumbnail";
const STICKER_PACK_PATH = "/mms/sticker-pack";
const STICKER_PACK_THUMB_PATH = "/mms/thumbnail-sticker-pack";

function mediaKeys(mediaKey, hkdfLabel) {
  const expanded = Buffer.from(
    crypto.hkdfSync("sha256", mediaKey, Buffer.alloc(0), Buffer.from(`WhatsApp ${hkdfLabel} Keys`), 112)
  );
  return {
    iv: expanded.subarray(0, 16),
    cipherKey: expanded.subarray(16, 48),
    macKey: expanded.subarray(48, 80),
  };
}

// Equivalente a encryptedStream de Baileys pero en memoria y con la
// etiqueta HKDF indicada. Devuelve lo mismo que espera el resto del módulo.
function encryptMediaBuffer(buffer, hkdfLabel, mediaKey = crypto.randomBytes(32)) {
  const { iv, cipherKey, macKey } = mediaKeys(mediaKey, hkdfLabel);
  const cipher = crypto.createCipheriv("aes-256-cbc", cipherKey, iv);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const mac = crypto.createHmac("sha256", macKey).update(iv).update(ciphertext).digest().subarray(0, 10);
  const encBuffer = Buffer.concat([ciphertext, mac]);
  return {
    mediaKey,
    encBuffer,
    fileSha256: sha256(buffer),
    fileEncSha256: sha256(encBuffer),
    fileLength: buffer.length,
  };
}

function encodeB64ForUpload(b64) {
  return encodeURIComponent(String(b64).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
}

// Subida MMS equivalente a getWAUploadToServer de Baileys, con la ruta del
// tipo de media indicada (la oficial no conoce las de sticker-pack).
async function uploadMediaBuffer(sock, encBuffer, fileEncSha256, mediaPath, timeoutMs = 120000) {
  if (typeof sock.refreshMediaConn !== "function") {
    throw new Error("El socket no expone refreshMediaConn; no se puede subir el pack.");
  }
  const fileEncSha256B64 = encodeB64ForUpload(fileEncSha256.toString("base64"));
  let uploadInfo = await sock.refreshMediaConn(false);
  const hosts = (uploadInfo.hosts || []).map((h) => h.hostname || h).filter(Boolean);
  let lastErr = null;
  for (const hostname of hosts) {
    try {
      const auth = encodeURIComponent(uploadInfo.auth);
      const url = `https://${hostname}${mediaPath}/${fileEncSha256B64}?auth=${auth}&token=${fileEncSha256B64}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", Origin: "https://web.whatsapp.com" },
        body: encBuffer,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const result = await res.json().catch(() => null);
      if (result && (result.url || result.direct_path)) {
        return { mediaUrl: result.url, directPath: result.direct_path };
      }
      uploadInfo = await sock.refreshMediaConn(true);
      lastErr = new Error(`upload failed, reason: ${JSON.stringify(result)}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Media upload failed on all hosts");
}

function isWebPBuffer(buffer) {
  return (
    Buffer.isBuffer(buffer) &&
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString("ascii") === "RIFF" &&
    buffer.slice(8, 12).toString("ascii") === "WEBP"
  );
}

function isAnimatedWebP(buffer) {
  if (!isWebPBuffer(buffer)) return false;
  // ANIM chunk indica animado
  return buffer.includes(Buffer.from("ANIM")) || buffer.includes(Buffer.from("ANMF"));
}

function createZipBuffer(files) {
  // Preferir adm-zip (ya en dependencies del bot)
  try {
    const AdmZip = require("adm-zip");
    const zip = new AdmZip();
    for (const f of files) {
      zip.addFile(f.name, Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data));
    }
    return zip.toBuffer();
  } catch {
    // Fallback mínimo store-only ZIP (sin compresión)
    return createStoreZip(files);
  }
}

function createStoreZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    (Math.floor(now.getSeconds() / 2) & 0x1f);
  const dosDate =
    (((now.getFullYear() - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0xf) << 5) |
    (now.getDate() & 0x1f);

  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8); // store
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    parts.push(local, data);

    const cen = Buffer.alloc(46 + name.length);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 8);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(dosTime, 12);
    cen.writeUInt16LE(dosDate, 14);
    cen.writeUInt32LE(crc >>> 0, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    name.copy(cen, 46);
    central.push(cen);
    offset += local.length + data.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, centralBuf, end]);
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
    }
  }
  return ~c;
}

/**
 * Envía un pack de stickers instalable.
 * @param {object} sock - socket Baileys
 * @param {string} jid
 * @param {{ cover: Buffer, stickers: Array<{data: Buffer, emojis?: string[]}>, name?: string, publisher?: string, description?: string }} pack
 * @param {{ quoted?: any }} [opts]
 */
async function sendStickerPack(sock, jid, pack, opts = {}) {
  const baileys = require("@whiskeysockets/baileys");
  const {
    generateWAMessageFromContent,
    proto,
    generateMessageIDV2,
  } = baileys;

  const stickers = pack.stickers || [];
  if (!stickers.length) throw new Error("Pack vacío");
  if (stickers.length > 60) throw new Error("Máximo 60 stickers por pack");
  if (!pack.cover) throw new Error("Falta cover del pack");

  const name = String(pack.name || "Esdeath Stickers").slice(0, 64);
  const publisher = String(pack.publisher || "Esdeath Bot").slice(0, 64);
  const description = String(pack.description || "Esdeath").slice(0, 128);
  const packId =
    (typeof generateMessageIDV2 === "function" && generateMessageIDV2()) ||
    `esdeath${Date.now().toString(36)}`;

  const stickerData = [];
  const stickerMetadata = [];

  for (let i = 0; i < stickers.length; i++) {
    const item = stickers[i];
    let buf = item.data || item;
    if (!Buffer.isBuffer(buf)) {
      if (buf?.url && fs.existsSync(buf.url)) {
        buf = fs.readFileSync(buf.url);
      } else {
        throw new Error(`Sticker ${i} no es Buffer WebP`);
      }
    }
    if (!isWebPBuffer(buf)) {
      throw new Error(`Sticker ${i} no es WebP válido`);
    }
    if (buf.length > 1024 * 1024) {
      throw new Error(`Sticker ${i} supera 1MB`);
    }
    const hash = sha256(buf)
      .toString("base64")
      .replace(/\//g, "-");
    const fileName = `${hash}.webp`;
    stickerData.push({ name: fileName, data: buf });
    stickerMetadata.push({
      fileName,
      mimetype: "image/webp",
      isAnimated: isAnimatedWebP(buf),
      isLottie: false,
      emojis: item.emojis || ["✨"],
      accessibilityLabel: item.accessibilityLabel || "‎",
    });
  }

  let coverBuf = pack.cover;
  if (!Buffer.isBuffer(coverBuf)) {
    if (coverBuf?.url && fs.existsSync(coverBuf.url)) {
      coverBuf = fs.readFileSync(coverBuf.url);
    } else {
      coverBuf = stickerData[0].data;
    }
  }
  if (!isWebPBuffer(coverBuf)) {
    coverBuf = stickerData[0].data;
  }

  const trayIconFileName = `${packId}.webp`;
  stickerData.push({ name: trayIconFileName, data: coverBuf });

  const zipBuffer = createZipBuffer(stickerData);

  // Upload del zip cifrado. v2.6.72: cifrado/subida locales con las
  // etiquetas HKDF y rutas de sticker-pack (la oficial 7.0.0 no las trae).
  const stickerPackUpload = encryptMediaBuffer(zipBuffer, STICKER_PACK_HKDF_LABEL);

  const stickerPackUploadResult = await uploadMediaBuffer(
    sock,
    stickerPackUpload.encBuffer,
    stickerPackUpload.fileEncSha256,
    STICKER_PACK_PATH,
    120000
  );

  const mediaKeyTimestamp = Math.floor(Date.now() / 1000);
  const stickerPackMessage = {
    name,
    publisher,
    stickerPackId: packId,
    packDescription: description,
    stickerPackOrigin: 2, // USER_CREATED
    stickerPackSize: zipBuffer.length,
    stickers: stickerMetadata,
    fileSha256: stickerPackUpload.fileSha256,
    fileEncSha256: stickerPackUpload.fileEncSha256,
    mediaKey: stickerPackUpload.mediaKey,
    directPath: stickerPackUploadResult.directPath,
    fileLength: stickerPackUpload.fileLength,
    mediaKeyTimestamp,
    trayIconFileName,
  };

  // Thumbnail opcional: si no hay sharp, se omite (Baileys también lo tolera).
  try {
    let thumbJpeg = null;
    try {
      const sharp = require("sharp");
      thumbJpeg = await sharp(coverBuf).resize(252, 252).jpeg().toBuffer();
    } catch {
      try {
        const { createCanvas, loadImage } = require("@napi-rs/canvas");
        // WebP puede no cargar en canvas; si falla, sin thumb
        const img = await loadImage(coverBuf);
        const canvas = createCanvas(252, 252);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, 252, 252);
        thumbJpeg = canvas.toBuffer("image/jpeg");
      } catch {
        thumbJpeg = null;
      }
    }
    if (thumbJpeg && thumbJpeg.length) {
      // La miniatura se cifra con la MISMA mediaKey del pack (etiqueta HKDF
      // de thumbnail), como hacía el fork con su opción mediaKey.
      const thumbUpload = encryptMediaBuffer(
        thumbJpeg,
        STICKER_PACK_THUMB_HKDF_LABEL,
        stickerPackUpload.mediaKey
      );
      const thumbResult = await uploadMediaBuffer(
        sock,
        thumbUpload.encBuffer,
        thumbUpload.fileEncSha256,
        STICKER_PACK_THUMB_PATH,
        60000
      );
      Object.assign(stickerPackMessage, {
        thumbnailDirectPath: thumbResult.directPath,
        thumbnailSha256: thumbUpload.fileSha256,
        thumbnailEncSha256: thumbUpload.fileEncSha256,
        thumbnailHeight: 252,
        thumbnailWidth: 252,
        imageDataHash: sha256(thumbJpeg).toString("base64"),
      });
    }
  } catch (e) {
    // thumbnail opcional
  }

  const fullMsg = generateWAMessageFromContent(
    jid,
    { stickerPackMessage },
    {
      userJid: sock.user?.id,
      quoted: opts.quoted,
      messageId: typeof generateMessageIDV2 === "function" ? generateMessageIDV2() : undefined,
    }
  );

  await sock.relayMessage(jid, fullMsg.message, { messageId: fullMsg.key.id });
  return fullMsg;
}

module.exports = {
  sendStickerPack,
  isWebPBuffer,
  isAnimatedWebP,
  // Exportados para tests (v2.6.72)
  encryptMediaBuffer,
  mediaKeys,
  STICKER_PACK_HKDF_LABEL,
  STICKER_PACK_THUMB_HKDF_LABEL,
  STICKER_PACK_PATH,
  STICKER_PACK_THUMB_PATH,
};
