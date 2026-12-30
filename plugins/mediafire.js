// plugins/mediafire.js
// !mf / !mediafire / !mfdl
// Orden: ES-DEATH.API → Alyacore (2 keys)
// v2.6.222 · MediaFire completo:
//   • Saca el link aunque venga con más texto, o del mensaje citado.
//   • Cada archivo sale con su tipo real (APK, ZIP, RAR, ISO, PDF, MP3…).
//   • Más de 2 GB (tope de WhatsApp) → tarjeta con nombre, tamaño y link directo.
//   • ≥ 50 MB → aviso "📤 Enviando…" (sin pausas).
//   • Verificación anti-bots de MediaFire / error de envío → mensaje claro + link.
//   • Errores completos a la consola; al usuario, texto corto.
const esdeath = require("../lib/esdeath");
const { toSansBold, FRAME_TOP, FRAME_BOTTOM } = require("../lib/downloadCard");

function logErr(ctx, err) {
  try { require("../logger").logError(ctx, err); } catch { console.error(ctx, err); }
}

const WA_MAX_BYTES = 2 * 1024 ** 3; // WhatsApp: documentos de hasta 2 GB
const NOTICE_BYTES = 50 * 1024 ** 2;

// Sin límite extra: solo el de WhatsApp. MF_MAX_MB (panel) puede bajarlo si algún día hace falta.
function maxBytes() {
  const mb = Number(process.env.MF_MAX_MB);
  if (Number.isFinite(mb) && mb > 0) return Math.min(WA_MAX_BYTES, mb * 1024 ** 2);
  return WA_MAX_BYTES;
}

const MIME_BY_EXT = {
  apk: "application/vnd.android.package-archive",
  apks: "application/octet-stream",
  xapk: "application/octet-stream",
  apkm: "application/octet-stream",
  obb: "application/octet-stream",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  tar: "application/x-tar",
  gz: "application/gzip",
  tgz: "application/gzip",
  bz2: "application/x-bzip2",
  xz: "application/x-xz",
  iso: "application/x-iso9660-image",
  img: "application/octet-stream",
  dmg: "application/x-apple-diskimage",
  exe: "application/vnd.microsoft.portable-executable",
  msi: "application/x-msi",
  jar: "application/java-archive",
  mcpack: "application/zip",
  mcaddon: "application/zip",
  mcworld: "application/zip",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  json: "application/json",
  epub: "application/epub+zip",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  flac: "audio/flac",
  mp4: "video/mp4",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  mov: "video/quicktime",
  webm: "video/webm",
  "3gp": "video/3gpp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  ttf: "font/ttf",
  otf: "font/otf",
};

const MF_URL_RE = /(?:https?:\/\/)?(?:www\.|m\.)?mediafire\.com\/[^\s<>"'`]+/i;

function cleanUrl(u) {
  let s = String(u || "").trim().replace(/[)\]}>.,;:!?*_~]+$/g, "");
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  return s;
}

/** Primer link de MediaFire en cualquiera de los textos (o null). */
function extractMediafireUrl(...sources) {
  for (const src of sources) {
    const m = String(src || "").match(MF_URL_RE);
    if (m) return cleanUrl(m[0]);
  }
  return null;
}

/** { kind: "file" | "folder" | "unknown", key } */
function classifyMediafireUrl(url) {
  const s = String(url || "");
  if (/mediafire\.com\/folder\//i.test(s)) return { kind: "folder", key: null };
  const m =
    s.match(/mediafire\.com\/(?:file|file_premium|download|view)\/([a-z0-9]+)/i) ||
    s.match(/mediafire\.com\/(?:download\.php)?\?([a-z0-9]{8,})/i);
  if (m) return { kind: "file", key: m[1] };
  return { kind: "unknown", key: null };
}

/** Link normalizado que entiende la API: https://www.mediafire.com/file/<key>[/nombre/file] */
function normalizeMediafireUrl(url) {
  const { kind, key } = classifyMediafireUrl(url);
  if (kind === "file" && key) {
    const m = String(url).match(/mediafire\.com\/(?:file|file_premium|download|view)\/[a-z0-9]+(\/[^?#\s]*)?/i);
    const tail = (m && m[1]) || "";
    return `https://www.mediafire.com/file/${key}${tail}`;
  }
  return String(url).replace(/[?&]action=check\b/i, "");
}

function extOf(name) {
  const m = String(name || "").toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return m ? m[1] : "";
}

function mimeFor(filename, apiMime) {
  const ext = extOf(filename);
  if (ext && MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  const m = String(apiMime || "").split(";")[0].trim().toLowerCase();
  if (m && m !== "application/octet-stream" && /^[a-z]+\/[a-z0-9.+-]+$/.test(m)) return m;
  return "application/octet-stream";
}

function parseSizeBytes(sizeBytes, sizeText) {
  const n = Number(sizeBytes);
  if (Number.isFinite(n) && n > 0) return n;
  const m = String(sizeText || "").replace(",", ".").match(/([\d.]+)\s*(B|KB|MB|GB|TB)\b/i);
  if (!m) return 0;
  const mult = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 }[m[2].toUpperCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

function fmtBytes(b) {
  if (!b) return "?";
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} B`;
}

/** Nombre del archivo: el de la API; si falta, el que trae el link. */
function fileNameFrom(raw, url) {
  let name = String(raw || "").trim();
  if (!name || /^(archivo|file|mediafire file)$/i.test(name)) {
    const m = String(url || "").match(/mediafire\.com\/(?:file|file_premium|download|view)\/[a-z0-9]+\/([^/?#]+)/i);
    if (m && m[1] && m[1] !== "file") {
      try { name = decodeURIComponent(m[1].replace(/\+/g, " ")); } catch { name = m[1]; }
    }
  }
  return (name || "archivo").replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 200);
}

async function tryAlyacore(url) {
  const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
  const { data, json, raw } = await fetchAlyacoreDl("/dl/mediafire", { url }, { timeoutMs: 60_000 });
  const body = data || json || {};
  const dl =
    (typeof pickDlUrl === "function" ? pickDlUrl(body) : null) ||
    body.dl ||
    body.url ||
    body.download ||
    body.download_url ||
    body.link ||
    body.result?.dl ||
    body.result?.url ||
    body.data?.dl ||
    body.data?.url;
  if (!dl) {
    const msg = body.message || body.error || String(raw || "").slice(0, 200);
    throw new Error(msg || "Alyacore MediaFire sin link");
  }
  let source = "Alyacore";
  try { source = require("../lib/alyacoreDl").apiLabel(); } catch {}
  return {
    downloadUrl: dl,
    filename: body.name || body.filename || body.fileName || body.title || body.data?.name || "",
    size: body.size || body.filesize || body.fileSize || body.data?.size || "",
    sizeBytes: body.size_bytes || body.sizeBytes || body.data?.size_bytes || 0,
    mimetype: body.mimetype || body.mime || body.mimeType || "",
    source,
  };
}

async function tryEsdeath(url) {
  const data = await esdeath.mediafireDownload(url);
  const dl = data.downloadUrl || data.download_url || data.url || data.dl;
  if (!dl) throw new Error("ES-DEATH MediaFire sin link");
  return {
    downloadUrl: dl,
    filename: data.filename || data.fileName || data.title || "",
    size: data.size || "",
    sizeBytes: data.size_bytes || data.sizeBytes || 0,
    mimetype: data.mimetype || "",
    source: "ES-DEATH.API",
  };
}

const CHALLENGE_RE = /captcha|challenge|verificaci[oó]n|just a moment|cloudflare|no se pudo obtener el enlace|action=check|HTTP 403/i;

function shortReason(e) {
  return String(e?.message || e || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

function quotedTextOf(msg) {
  try {
    const m = msg?.message || {};
    const ci = m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo || m.videoMessage?.contextInfo || m.documentMessage?.contextInfo;
    const q = ci?.quotedMessage;
    if (!q) return "";
    return q.conversation || q.extendedTextMessage?.text || q.imageMessage?.caption || q.videoMessage?.caption || q.documentMessage?.caption || "";
  } catch { return ""; }
}

module.exports = {
  name: ["mf", "mediafire", "mfdl"],
  category: "descargas",
  desc: "Descarga archivos de MediaFire (APK, ZIP, RAR, ISO, PDF, MP3…) hasta 2 GB",
  _test: { extractMediafireUrl, classifyMediafireUrl, normalizeMediafireUrl, mimeFor, parseSizeBytes, fmtBytes, fileNameFrom, MIME_BY_EXT },
  async run(ctx) {
    const { sock, from, msg, text, args, rawText } = ctx;
    const typed = String(rawText || text || (args || []).join(" ") || "").trim();
    const found = extractMediafireUrl(typed, quotedTextOf(msg));
    if (!found) {
      await sock.sendMessage(
        from,
        { text: typed
          ? "Envía un link válido de MediaFire.\nEjemplo: !mf https://www.mediafire.com/file/xxxx/archivo.apk/file"
          : "Uso: !mf <link de mediafire>\n(o responde con !mf a un mensaje que tenga el link)" },
        { quoted: msg },
      );
      return;
    }

    if (classifyMediafireUrl(found).kind === "folder") {
      await sock.sendMessage(
        from,
        { text: `📂 Ese link es una *carpeta* de MediaFire y solo puedo descargar *archivos sueltos*.\nAbre la carpeta y mándame el link de cada archivo (los que tienen /file/).\n\n🔗 ${found}` },
        { quoted: msg },
      );
      return;
    }

    const url = normalizeMediafireUrl(found);
    await sock.sendMessage(from, { text: "⏳ Resolviendo MediaFire..." }, { quoted: msg });

    const errors = [];
    let result = null;
    try {
      result = await tryEsdeath(url);
    } catch (e) {
      errors.push(`ES-DEATH: ${shortReason(e)}`);
    }
    if (!result) {
      try {
        result = await tryAlyacore(url);
      } catch (e) {
        errors.push(`Alyacore: ${shortReason(e)}`);
      }
    }

    if (!result) {
      logErr(`MediaFire falló (${url}):`, new Error(errors.join(" | ")));
      const challenge = CHALLENGE_RE.test(errors.join("\n"));
      const out = challenge
        ? `❌ No pude sacar ese archivo de MediaFire.\n\n🛡️ MediaFire le puso una *verificación anti-bots* a este archivo (pasa mucho con los archivos muy grandes) y desde el servidor no se puede pasar.\n\n📥 Descárgalo directo desde tu navegador:\n${found}`
        : `❌ No pude sacar ese archivo de MediaFire.\nPuede que el link esté roto, sea privado o lo hayan borrado. Prueba otra vez en un rato o con otro link.\n\n🔗 ${found}`;
      await sock.sendMessage(from, { text: out }, { quoted: msg });
      return;
    }

    const filename = fileNameFrom(result.filename, url);
    const sendName = extOf(filename) ? filename : `${filename}.bin`;
    const mimetype = mimeFor(sendName, result.mimetype);
    const bytes = parseSizeBytes(result.sizeBytes, result.size);
    const sizeLabel = bytes ? fmtBytes(bytes) : (String(result.size || "") || "?");
    const ext = extOf(sendName).toUpperCase();

    const caption =
      `${FRAME_TOP}\n` +
      `📁 *${toSansBold(filename)}*\n` +
      (ext && ext !== "BIN" ? `🗂️ Tipo: ${ext}\n` : "") +
      `📦 Tamaño: ${sizeLabel}\n` +
      `🔌 Fuente: ${result.source}\n` +
      FRAME_BOTTOM;

    const limit = maxBytes();
    if (bytes && bytes > limit) {
      const why = limit >= WA_MAX_BYTES
        ? "WhatsApp no deja mandar archivos de más de 2 GB"
        : `el límite configurado en el panel es ${fmtBytes(limit)} (MF_MAX_MB)`;
      await sock.sendMessage(
        from,
        { text: `${caption}\n⚠️ Es muy pesado para mandarlo por aquí: ${why}.\n📥 Descárgalo directo:\n${found}` },
        { quoted: msg },
      );
      return;
    }

    if (bytes >= NOTICE_BYTES) {
      try {
        await sock.sendMessage(from, { text: `📤 Enviando *${filename}* (${sizeLabel})… los archivos grandes tardan un poco.` }, { quoted: msg });
      } catch {}
    }

    try {
      await sock.sendMessage(
        from,
        { document: { url: result.downloadUrl }, fileName: sendName, mimetype, caption },
        { quoted: msg },
      );
    } catch (e) {
      logErr(`MediaFire: no se pudo enviar ${sendName} (${sizeLabel}):`, e);
      const reason = shortReason(e);
      let why = "falló la subida a WhatsApp";
      if (/timed? ?out|timeout|ETIMEDOUT|aborted/i.test(reason)) why = "la descarga del archivo tardó demasiado";
      else if (/ENOSPC|no space/i.test(reason)) why = "el servidor se quedó sin espacio para preparar el archivo";
      else if (/\b(403|404|410)\b|expired|forbidden|not found/i.test(reason)) why = "el link de descarga de MediaFire caducó o fue rechazado";
      else if (/too large|\b413\b/i.test(reason)) why = "el archivo es demasiado grande para WhatsApp";
      await sock.sendMessage(
        from,
        { text: `${caption}\n⚠️ No pude mandarlo por WhatsApp: ${why}.\n📥 Descárgalo directo:\n${found}` },
        { quoted: msg },
      );
    }
  },
};
