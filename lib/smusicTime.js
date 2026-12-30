// lib/smusicTime.js · v2.6.200
// Elegir el minuto de la canción en !smusic sin pelear con el formato:
//   !smusic despacito            → opciones numeradas (responde 1-5)
//   !smusic despacito coro       → parte de mayor energía detectada
//   !smusic despacito 1:20       → desde 1:20 (también 1.20, 80s,
//                                  «minuto 1:20», «desde el 1:20», «al 1:20»)
//   !smusic despacito 1:20 5s    → desde 1:20, dura 5 s (defecto 10 s)
//   Sin separadores: todo con espacios («||» por costumbre se limpia)
"use strict";

const { spawn } = require("child_process");
const { ffmpegPath } = require("./ffmpegBin");

const DEFAULT_SECONDS = 600; // completo: se recorta a lo que dure el original
const CHOICE_WAIT_MS = 90_000;

function stripAccents(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** "1:20" | "1.20" | "80" | "80s" → segundos (null si no es tiempo). */
function timeTokenToSeconds(tok) {
  const t = String(tok || "").trim().toLowerCase().replace(/s(?:eg(?:undos?)?)?$/, "");
  let m = t.match(/^(\d{1,3})[:.](\d{1,2})$/);
  if (m) {
    const sec = Number(m[2]);
    if (sec > 59) return null;
    return Number(m[1]) * 60 + sec;
  }
  m = t.match(/^(\d{1,4})$/);
  if (m) return Number(m[1]);
  return null;
}

function formatTime(totalSeconds) {
  const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Parsea los argumentos de !smusic tal como los escribe la gente.
 * Devuelve { query, start (null = no pidió), wantChorus, duration (null) }.
 * Un «Ns» suelto de ≤15 se lee como duración («5s»); de >15, como inicio
 * («80s»). El formato viejo con barras sigue funcionando.
 */
function parseSmusicArgs(raw) {
  const out = { query: "", start: null, wantChorus: false, duration: null };
  const parts = String(raw || "").split("|").map((s) => s.trim());
  let text = parts[0] || "";

  // Tokens tras las barras (formato viejo): | inicio | segundos, | coro, | 8
  for (const tok of parts.slice(1)) {
    if (!tok) continue;
    const low = stripAccents(tok.toLowerCase());
    if (/^(el\s+)?(coro|estribillo)$/.test(low)) { out.wantChorus = true; continue; }
    if (/^\d{1,3}$/.test(tok)) { out.duration = Number(tok); continue; }
    const sec = timeTokenToSeconds(tok);
    if (sec == null) continue;
    if (/s(?:eg(?:undos?)?)?$/i.test(tok) && sec <= 15) out.duration = sec;
    else out.start = sec;
  }

  // Cola del texto libre, en bucle: «despacito 1:20 5s», «despacito coro»…
  for (let i = 0; i < 4; i++) {
    const flat = stripAccents(text.toLowerCase());
    let m;
    if ((m = flat.match(/(?:^|\s)(?:el\s+)?(coro|estribillo)\s*$/))) {
      out.wantChorus = true;
      text = text.slice(0, text.length - m[0].length).trim();
      continue;
    }
    if ((m = flat.match(/(?:^|\s)(?:duracion|por|dura)\s*(\d{1,3})\s*s(?:eg(?:undos?)?)?\s*$/))) {
      out.duration = Number(m[1]);
      text = text.slice(0, text.length - m[0].length).trim();
      continue;
    }
    if ((m = flat.match(/(?:^|\s)(?:desde\s+el|desde|al|a|en|minuto(?:\s+exacto)?|min\.?)\s*(\d{1,3}[:.]\d{1,2}|\d{1,4}\s*s?)\s*$/))) {
      const sec = timeTokenToSeconds(m[1]);
      if (sec != null) {
        out.start = sec;
        text = text.slice(0, text.length - m[0].length).trim();
        continue;
      }
    }
    if ((m = flat.match(/(?:^|\s)(\d{1,3}[:.]\d{2})\s*$/))) {
      const sec = timeTokenToSeconds(m[1]);
      if (sec != null) {
        out.start = sec;
        text = text.slice(0, text.length - m[0].length).trim();
        continue;
      }
    }
    if ((m = flat.match(/(?:^|\s)(\d{1,4})\s*s(?:eg(?:undos?)?)?\s*$/))) {
      const n = Number(m[1]);
      if (n <= 15 && out.duration == null) out.duration = n;
      else if (out.start == null) out.start = n;
      else break;
      text = text.slice(0, text.length - m[0].length).trim();
      continue;
    }
    break;
  }

  out.query = text.replace(/\s+/g, " ").trim();
  return out;
}

/**
 * Opciones numeradas según la duración real: inicio, 0:30, 1:00, mitad y
 * coro. Se descartan las que caen fuera o casi encima de otra.
 */
function buildOptions(duration, chorusStart) {
  const dur = Number(duration) || 0;
  const chorus = chorusStart == null
    ? (dur > 70 ? 50 : Math.max(0, Math.floor(dur / 3)))
    : Math.max(0, Math.round(chorusStart));
  const candidates = [
    { label: "▶️ Inicio", start: 0 },
    { label: "⏩ 0:30", start: 30 },
    { label: "⏩ 1:00", start: 60 },
    { label: "🌓 Mitad", start: dur > 0 ? Math.floor(dur / 2) : 90 },
    { label: "🎤 Coro", start: chorus, chorus: true },
  ];
  const kept = [];
  for (const c of candidates) {
    if (dur > 0 && c.start > Math.max(0, dur - 3)) continue;
    if (kept.some((k) => Math.abs(k.start - c.start) < 8 && !c.chorus)) continue;
    if (c.chorus && kept.some((k) => Math.abs(k.start - c.start) < 3)) {
      // El coro cae encima de otra opción: esa opción ES el coro.
      const near = kept.find((k) => Math.abs(k.start - c.start) < 3);
      near.label = "🎤 Coro";
      near.chorus = true;
      continue;
    }
    kept.push(c);
  }
  return kept.length ? kept : [{ label: "▶️ Inicio", start: 0 }];
}

function optionsText(p, title, options, seconds) {
  const lines = options.map((o, i) => `*${i + 1}.* ${o.label} — desde *${formatTime(o.start)}*`);
  return (
    `🎵 *${title || "Canción"}*\n` +
    `¿Desde qué parte hago el sticker? Responde solo el *número*:\n\n` +
    lines.join("\n") +
    `\n\n_(${seconds >= DEFAULT_SECONDS ? "hasta el final" : `dura ${seconds} s`} · también puedes responder «coro» o un minuto como 1:20)_`
  );
}

/** Respuesta a las opciones: número, «coro», «inicio» o un minuto suelto. */
function parseChoiceReply(body, options) {
  const t = stripAccents(String(body || "").trim().toLowerCase());
  if (!t || t.length > 24) return null;
  if (/^[1-9]$/.test(t)) {
    const idx = Number(t) - 1;
    if (idx < options.length) return { ...options[idx], index: idx };
    return { invalid: true };
  }
  if (/^(el\s+)?(coro|estribillo)$/.test(t)) {
    const c = options.find((o) => o.chorus) || options[options.length - 1];
    return { ...c };
  }
  if (/^(inicio|principio|desde el inicio)$/.test(t)) return { label: "▶️ Inicio", start: 0 };
  if (/^(mitad|la mitad)$/.test(t)) {
    const c = options.find((o) => /Mitad/.test(o.label));
    if (c) return { ...c };
  }
  const m = t.match(/^(?:desde\s+el\s+|desde\s+|al\s+|minuto\s+)?(\d{1,3}[:.]\d{1,2}|\d{2,4}\s*s)$/);
  if (m) {
    const sec = timeTokenToSeconds(m[1]);
    if (sec != null) return { label: `⏩ ${formatTime(sec)}`, start: sec };
  }
  return null;
}

/**
 * Parte de mayor energía (el «coro») decodificando a PCM mono 8 kHz y
 * midiendo RMS en ventanas de 10 s cada 2 s. Barato: una canción de 4 min
 * son ~3,8 MB de PCM. Devuelve { duration, chorusStart } o null si falla.
 */
function detectChorus(buffer, { timeoutMs = 30_000 } = {}) {
  return new Promise((resolve) => {
    if (!Buffer.isBuffer(buffer) || buffer.length < 1000) return resolve(null);
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    let p;
    try {
      p = spawn(ffmpegPath(), [
        "-hide_banner", "-loglevel", "error",
        "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "8000",
        "-f", "s16le", "pipe:1",
      ], { stdio: ["pipe", "pipe", "ignore"] });
    } catch (_) { return finish(null); }
    const chunks = [];
    let total = 0;
    const timer = setTimeout(() => { try { p.kill("SIGKILL"); } catch (_) {} finish(null); }, timeoutMs);
    if (timer.unref) timer.unref();
    p.stdout.on("data", (d) => {
      total += d.length;
      if (total <= 12 * 1024 * 1024) chunks.push(d);
    });
    p.on("error", () => { clearTimeout(timer); finish(null); });
    p.stdin.on("error", () => {});
    p.on("close", () => {
      clearTimeout(timer);
      try {
        const pcm = Buffer.concat(chunks);
        const samples = Math.floor(pcm.length / 2);
        const duration = samples / 8000;
        if (duration < 5) return finish(null);
        const win = 10 * 8000;
        const hop = 2 * 8000;
        const from = duration > 70 ? 10 * 8000 : 0;
        let bestStart = 0;
        let bestRms = -1;
        for (let s = from; s + win <= samples; s += hop) {
          let sum = 0;
          // Muestreo cada 4 muestras: suficiente para energía y 4× más rápido.
          for (let i = s; i < s + win; i += 4) {
            const v = pcm.readInt16LE(i * 2) / 32768;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / (win / 4));
          if (rms > bestRms) { bestRms = rms; bestStart = s / 8000; }
        }
        finish({ duration, chorusStart: Math.round(bestStart) });
      } catch (_) { finish(null); }
    });
    p.stdin.end(buffer);
  });
}

// ── Espera de la respuesta numerada (mismo proceso: principal y sub-bots
// comparten; el dedup multi-bot garantiza una sola respuesta) ──────────
const choices = new Map(); // key -> { options, proceed, expiresAt, timer }

function choiceKey(chat, sender) {
  return `${String(chat || "")}|${String(sender || "").replace(/:[0-9]+@/, "@")}`;
}

function pruneChoices(now = Date.now()) {
  for (const [k, v] of choices) {
    if (v.expiresAt <= now) {
      if (v.timer) clearTimeout(v.timer);
      choices.delete(k);
    }
  }
  while (choices.size > 50) {
    const k = choices.keys().next().value;
    const v = choices.get(k);
    if (v?.timer) clearTimeout(v.timer);
    choices.delete(k);
  }
}

function setChoice(key, entry, { waitMs = CHOICE_WAIT_MS, now = Date.now(), setTimeoutFn = setTimeout } = {}) {
  pruneChoices(now);
  const old = choices.get(key);
  if (old?.timer) clearTimeout(old.timer);
  const e = { ...entry, expiresAt: now + waitMs, timer: null };
  e.timer = setTimeoutFn(() => { if (choices.get(key) === e) choices.delete(key); }, waitMs);
  if (e.timer && typeof e.timer.unref === "function") e.timer.unref();
  choices.set(key, e);
  pruneChoices(now);
  return e;
}

function peekChoice(key, now = Date.now()) {
  const e = choices.get(key);
  if (!e || e.expiresAt <= now) return null;
  return e;
}

function takeChoice(key, now = Date.now()) {
  const e = peekChoice(key, now);
  if (!e) return null;
  choices.delete(key);
  if (e.timer) clearTimeout(e.timer);
  return e;
}

const HELP = (p) =>
  `🔊 *Sticker con sonido*\n\n` +
  `Responde a un *sticker* (o foto, gif o video) y escribe la canción:\n` +
  `› *${p}smusic despacito* → te doy opciones y respondes el *número*\n` +
  `› *${p}smusic despacito coro* → directo al coro\n` +
  `› *${p}smusic despacito 1:20* → desde ese minuto\n\n` +
  `Responde a un *video* sin escribir canción y usa *su propio audio*:\n` +
  `› *${p}smusic*\n\n` +
  `_(usa todo el audio, hasta 10 min · si quieres otro largo: ${p}smusic despacito coro dura 90s · máximo 180 s)_`;

module.exports = {
  DEFAULT_SECONDS,
  CHOICE_WAIT_MS,
  parseSmusicArgs,
  timeTokenToSeconds,
  formatTime,
  buildOptions,
  optionsText,
  parseChoiceReply,
  detectChorus,
  choiceKey,
  setChoice,
  peekChoice,
  takeChoice,
  HELP,
  __test__: { choices, pruneChoices },
};
