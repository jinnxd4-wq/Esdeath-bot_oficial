// lib/tts.js — texto a voz como nota de voz válida (v2.6.51).
//
// ANTES: !voz/!speak mandaban el MP3 de Google Translate TTS con
// `ptt: true`. Las notas de voz de WhatsApp exigen Opus en contenedor
// OGG (ver lib/audioSticker.js:62-66, que es el único código que sí
// produce notas válidas). Baileys sube el buffer tal cual, sin
// transcodificar: WhatsApp no puede parsear la cabecera Opus y el audio
// llega roto (0:01, "algo falló con el archivo de audio").
//
// AHORA: se valida la respuesta (HTTP ok, content-type audio, tamaño
// mínimo, magic bytes MP3, rechazo de HTML/JSON de error) y se convierte
// MP3 → Opus/OGG con ffmpeg (mismo patrón que buildStickerAudio). Si la
// conversión falla, el fallback es MP3 con `ptt: false` (audio normal,
// que sí reproduce) o solo texto de error. NUNCA se manda MP3 con
// `ptt: true`.
//
// v2.6.71: el idioma de !voz se resuelve contra una lista blanca de
// códigos válidos de Google TTS (parseVozArgs). Antes, cualquier
// palabra de dos letras ("ok", "ya", "me"…) se tomaba como idioma y
// Google respondía HTTP 400. Además, un 400 con idioma válido ≠ es se
// reintenta una vez en español, y el error HTTP lleva un fragmento
// saneado del cuerpo (err.detail) para el log.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const MIN_MP3_BYTES = 1000; // un MP3 de TTS real pesa varios KB
const MIN_OGG_BYTES = 200; // igual que buildStickerAudio

/**
 * Códigos de idioma que Google Translate TTS acepta (tl=). Cualquier
 * otro valor devuelve HTTP 400, así que el primer argumento de !voz
 * solo se trata como idioma si está aquí (o es un alias inequívoco).
 */
const TTS_LANGS = new Set([
  "es", "en", "en-us", "en-gb", "pt", "pt-br", "fr", "de", "it", "ja",
  "ko", "zh-cn", "zh-tw", "ru", "ar", "hi", "nl", "pl", "tr", "sv",
  "da", "fi", "no", "cs", "el", "he", "id", "th", "vi", "uk", "ro",
  "hu", "bg", "hr", "sk", "sl", "sr", "ca", "eu", "gl", "fa", "ur",
  "bn", "ta", "te", "ml", "kn", "mr", "gu", "pa", "fil", "ms", "sw",
  "af", "sq", "am", "az", "be", "bs", "et", "ka", "kk", "km", "ky",
  "lo", "lv", "lt", "mk", "mn", "my", "ne", "ps", "si", "so", "tg",
  "uz", "zu",
]);

/**
 * Alias inequívocos → código válido. Se excluyen a propósito alias que
 * chocan con palabras españolas frecuentes al inicio de una frase
 * ("por"→pt, "sin"→si, "mal"→ml, "pan"→pa, "dan"→da): para los
 * usuarios del bot serían regresiones ("!voz por favor" debe leerse
 * en español, no en portugués).
 */
const TTS_ALIASES = {
  esp: "es", eng: "en", us: "en-us", gb: "en-gb",
  jap: "ja", jpn: "ja", jp: "ja",
  chi: "zh-cn", zho: "zh-cn", zh: "zh-cn", cn: "zh-cn",
  kor: "ko", kr: "ko", rus: "ru", ara: "ar",
  fra: "fr", fre: "fr", deu: "de", ger: "de", ita: "it",
  br: "pt-br", hin: "hi", nld: "nl", dut: "nl", pol: "pl",
  tur: "tr", ukr: "uk", vie: "vi", tha: "th", ind: "id",
  heb: "he", iw: "he", ell: "el", gre: "el", ces: "cs", cze: "cs",
  fin: "fi", swe: "sv", nor: "no", ron: "ro", rum: "ro", hun: "hu",
  bul: "bg", hrv: "hr", slk: "sk", slo: "sk", slv: "sl", srp: "sr",
  eus: "eu", baq: "eu", glg: "gl", fas: "fa", per: "fa", urd: "ur",
  ben: "bn", tam: "ta", tel: "te", kan: "kn", mar: "mr", guj: "gu",
  msa: "ms", swa: "sw", afr: "af", sqi: "sq", alb: "sq", amh: "am",
  aze: "az", bel: "be", bos: "bs", est: "et", kat: "ka", geo: "ka",
  kaz: "kk", khm: "km", kir: "ky", lao: "lo", lav: "lv", lit: "lt",
  mkd: "mk", mac: "mk", mon: "mn", mya: "my", bur: "my", nep: "ne",
  pus: "ps", som: "so", tgk: "tg", uzb: "uz", zul: "zu",
};

/**
 * Resuelve un posible código de idioma a un código válido de Google
 * TTS, o null si no lo es. Normaliza minúsculas y "_" → "-".
 */
function resolveTtsLang(raw) {
  if (typeof raw !== "string") return null;
  const norm = raw.trim().toLowerCase().replace(/_/g, "-");
  if (!norm) return null;
  if (TTS_LANGS.has(norm)) return norm;
  return TTS_ALIASES[norm] || null;
}

/**
 * Parsea los argumentos de !voz: [lang] <texto>.
 * args[0] solo es idioma si resuelve a un código válido y hay más
 * argumentos; en cualquier otro caso todo es texto en español.
 * Así "!voz ok gracias" lee "ok gracias" en español en vez de pedir
 * tl=ok (HTTP 400).
 * @returns {{lang: string, text: string}}
 */
function parseVozArgs(args) {
  const list = Array.isArray(args) ? args : [];
  if (list.length > 1) {
    const lang = resolveTtsLang(list[0]);
    if (lang) return { lang, text: list.slice(1).join(" ") };
  }
  return { lang: "es", text: list.join(" ") };
}

function ffmpeg(args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args]);
    let err = "";
    const t = setTimeout(() => {
      try { p.kill("SIGKILL"); } catch (_) {}
      reject(new Error("ffmpeg tardó demasiado"));
    }, timeoutMs);
    p.stderr.on("data", (d) => { if (err.length < 4000) err += d; });
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (code) => {
      clearTimeout(t);
      code === 0
        ? resolve()
        : reject(new Error(err.trim().split("\n").pop() || `ffmpeg salió con ${code}`));
    });
  });
}

function probeDuration(file) {
  return new Promise((resolve) => {
    const p = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", () => resolve(0));
    p.on("close", () => resolve(parseFloat(out) || 0));
  });
}

/** ¿El buffer parece un MP3? ID3 o sync de frame MPEG (0xFF + 0xE0…). */
function isMp3Buffer(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // "ID3"
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}

/** ¿El buffer es texto/JSON/HTML en vez de audio? (página de error del servidor). */
function looksLikeTextError(buf) {
  if (!buf || !buf.length) return true;
  const head = Buffer.from(buf.subarray(0, 64)).toString("latin1").trimStart();
  return /^[{<\[]/.test(head) || /^(?:error|forbidden|not found|bad gateway)/i.test(head);
}

/**
 * Valida un buffer de audio descargado. Lanza si no es audio usable.
 * @param {Buffer} buf
 * @param {string} contentType
 */
function validateAudioBuffer(buf, contentType) {
  if (!buf || buf.length < MIN_MP3_BYTES) {
    throw new Error(`Audio vacío o demasiado corto (${buf ? buf.length : 0} bytes)`);
  }
  const ct = String(contentType || "").toLowerCase();
  if (ct && !/audio|octet-stream/.test(ct)) {
    throw new Error(`la fuente no devolvió audio (content-type ${ct.split(";")[0]})`);
  }
  if (looksLikeTextError(buf)) {
    throw new Error("la fuente devolvió texto/JSON en vez de audio");
  }
  if (!isMp3Buffer(buf)) {
    throw new Error("el audio descargado no es MP3 válido");
  }
}

/** Fragmento corto y saneado de un cuerpo de error (sin HTML ni saltos). */
function sanitizeErrorFragment(text) {
  return String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/**
 * Error HTTP con mensaje breve para el usuario ("HTTP 400") y el
 * detalle técnico en err.detail (contexto + fragmento del cuerpo),
 * para que el log diga algo más que el status.
 */
async function httpError(res, context) {
  let fragment = "";
  try {
    if (typeof res.text === "function") fragment = sanitizeErrorFragment(await res.text());
  } catch (_) {}
  const err = new Error(`HTTP ${res.status}`);
  err.status = res.status;
  err.detail = [context, fragment].filter(Boolean).join(" · ");
  return err;
}

/** Descarga el MP3 de Google Translate TTS ya validado. */
async function fetchTtsMp3(text, lang = "es", { fetchImpl } = {}) {
  const doFetch = fetchImpl || fetch;
  const chunk = String(text || "").trim().slice(0, 180);
  if (!chunk) throw new Error("Texto vacío");
  // Defensa en profundidad: un tl fuera de la lista blanca da 400.
  const tl = resolveTtsLang(lang) || "es";
  const attempt = (code) =>
    doFetch(
      `https://translate.google.com/translate_tts?ie=UTF-8` +
        `&q=${encodeURIComponent(chunk)}` +
        `&tl=${encodeURIComponent(code)}&client=tw-ob`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Referer: "https://translate.google.com/",
        },
        signal: AbortSignal.timeout(20000),
      }
    );
  let res = await attempt(tl);
  if (!res.ok && res.status === 400 && tl !== "es") {
    // Idioma válido pero rechazado (p. ej. voz retirada): un reintento
    // en español salva la nota de voz en vez de fallar del todo.
    console.warn(`[tts] HTTP 400 con tl=${tl}; reintentando con es`);
    res = await attempt("es");
    if (!res.ok) throw await httpError(res, `tl=${tl}→es`);
  } else if (!res.ok) {
    throw await httpError(res, `tl=${tl}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  validateAudioBuffer(buf, res.headers?.get?.("content-type"));
  return buf;
}

/**
 * Convierte un MP3 a nota de voz Opus/OGG (mono 48 kHz, 64 kbps).
 * @returns {Promise<{ogg: Buffer, seconds: number}>}
 */
async function mp3ToVoiceNote(mp3, { ffmpegImpl, probeImpl } = {}) {
  const runFfmpeg = ffmpegImpl || ffmpeg;
  const runProbe = probeImpl || probeDuration;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-"));
  const inp = path.join(dir, "in.mp3");
  const out = path.join(dir, "out.ogg");
  try {
    fs.writeFileSync(inp, mp3);
    const total = await runProbe(inp);
    const real = total > 0 ? Math.max(0.5, total) : 0;
    await runFfmpeg([
      "-y", "-i", inp,
      "-vn", "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "64k",
      out,
    ]);
    const ogg = fs.readFileSync(out);
    if (ogg.length < MIN_OGG_BYTES) throw new Error("audio vacío tras convertir");
    if (ogg.subarray(0, 4).toString("latin1") !== "OggS") {
      throw new Error("la conversión no produjo OGG válido");
    }
    const seconds = real > 0 ? Math.max(1, Math.round(real)) : 0;
    return { ogg, seconds };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
}

/**
 * Texto → nota de voz lista para enviar.
 * @returns {Promise<{kind: "ogg", ogg: Buffer, seconds: number} | {kind: "mp3", mp3: Buffer, fallback: true}>}
 * - kind "ogg": nota de voz Opus/OGG, enviar con `ptt: true`.
 * - kind "mp3": ffmpeg falló; enviar el MP3 con `ptt: false` (audio
 *   normal, que sí reproduce) o solo texto. NUNCA con `ptt: true`.
 * Lanza si la descarga/validación del TTS falla (en ese caso, texto).
 */
async function textToVoiceNote(text, lang = "es", opts = {}) {
  const mp3 = await fetchTtsMp3(text, lang, opts);
  try {
    const { ogg, seconds } = await mp3ToVoiceNote(mp3, opts);
    return { kind: "ogg", ogg, seconds };
  } catch (e) {
    // ffmpeg no está o falló: el MP3 sigue siendo audio válido, pero
    // como mensaje de audio normal, no como nota de voz.
    return { kind: "mp3", mp3, fallback: true, fallbackError: e?.message || String(e) };
  }
}

module.exports = {
  textToVoiceNote,
  fetchTtsMp3,
  mp3ToVoiceNote,
  validateAudioBuffer,
  isMp3Buffer,
  looksLikeTextError,
  parseVozArgs,
  resolveTtsLang,
  sanitizeErrorFragment,
  TTS_LANGS,
  TTS_ALIASES,
  MIN_MP3_BYTES,
  MIN_OGG_BYTES,
};
