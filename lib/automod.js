// lib/automod.js — Antispam + filtro de palabras prohibidas (por grupo)
//
// Se llama desde main.js (justo después del anti-link) para cada mensaje de
// grupo. La configuración vive en db.js, igual que anti-link:
//   antiSpam (bool) · spamMax (mensajes) · spamWindowSec (segundos)
//   antiBadWords (bool) · badWords (array de palabras/frases)
"use strict";

const DEFAULT_MAX = 6;
const DEFAULT_WINDOW_SEC = 8;
const STRIKE_RESET_MS = 2 * 60 * 1000;
const MAX_STRIKES = 3;

const _hits = new Map(); // `${grupo}:${usuario}` → { times, strikes, lastStrike }

/** Minúsculas, sin tildes y con "leet" básico (4=a, 3=e, 0=o, 1=i, 5=s, arroba=a, dolar=s). */
function norm(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e")
    .replace(/4/g, "a").replace(/5/g, "s").replace(/@/g, "a").replace(/\$/g, "s");
}

const collapse = (s) => s.replace(/(.)\1+/g, "$1");
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Devuelve la primera palabra prohibida encontrada en `text` (o null). */
function matchBadWord(text, list) {
  if (!text || !Array.isArray(list) || !list.length) return null;
  const nt = norm(text);
  const nt2 = collapse(nt);
  for (const w of list) {
    const nw = norm(w).trim();
    if (!nw) continue;
    for (const [hay, needle] of [[nt, nw], [nt2, collapse(nw)]]) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRe(needle)}([^a-z0-9]|$)`);
      if (re.test(hay)) return String(w);
    }
  }
  return null;
}

/**
 * Registra un mensaje de `key`. Si supera `max` mensajes en `windowMs`
 * devuelve el nº de strike (1, 2, 3...) y reinicia la ventana; si no, 0.
 */
function spamHit(key, now, max = DEFAULT_MAX, windowMs = DEFAULT_WINDOW_SEC * 1000) {
  let h = _hits.get(key);
  if (!h) {
    h = { times: [], strikes: 0, lastStrike: 0 };
    _hits.set(key, h);
    if (_hits.size > 5000) {
      for (const [k, v] of _hits) {
        if (now - Math.max(v.lastStrike, v.times[v.times.length - 1] || 0) > STRIKE_RESET_MS) _hits.delete(k);
      }
    }
  }
  h.times.push(now);
  while (h.times.length && now - h.times[0] > windowMs) h.times.shift();
  if (h.times.length > max) {
    h.times = [];
    if (now - h.lastStrike > STRIKE_RESET_MS) h.strikes = 0;
    h.strikes += 1;
    h.lastStrike = now;
    return h.strikes;
  }
  return 0;
}

function resetSpam(key) { _hits.delete(key); }

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || lo));
const tag = (jid) => `@${String(jid).split("@")[0].split(":")[0]}`;

/**
 * @returns {Promise<boolean>} true si el mensaje fue consumido (no seguir).
 */
async function onMessage({ sock, msg, from, sender, body, db, isExempt, isBotAdmin }) {
  const cfg = (db.getSettings(from) || {});
  if (!cfg.antiSpam && !cfg.antiBadWords) return false;

  // 1) Palabras prohibidas
  if (cfg.antiBadWords && body && Array.isArray(cfg.badWords) && cfg.badWords.length) {
    const hit = matchBadWord(body, cfg.badWords);
    if (hit && !(await isExempt())) {
      if (await isBotAdmin().catch(() => false)) {
        try { await sock.sendMessage(from, { delete: msg.key }); } catch (_) {}
        await sock.sendMessage(from, {
          text: `🚫 ${tag(sender)}, ese lenguaje no está permitido en este grupo.`,
          mentions: [sender],
        });
        return true;
      }
    }
  }

  // 2) Antispam / flood
  if (cfg.antiSpam) {
    const max = clamp(cfg.spamMax || DEFAULT_MAX, 3, 30);
    const windowMs = clamp(cfg.spamWindowSec || DEFAULT_WINDOW_SEC, 3, 60) * 1000;
    const key = `${from}:${sender}`;
    const strikes = spamHit(key, Date.now(), max, windowMs);
    if (strikes && !(await isExempt())) {
      const botAdmin = await isBotAdmin().catch(() => false);
      if (botAdmin) { try { await sock.sendMessage(from, { delete: msg.key }); } catch (_) {} }
      if (strikes >= MAX_STRIKES && botAdmin) {
        resetSpam(key);
        try {
          await sock.sendMessage(from, {
            text: `⛔ ${tag(sender)} fue expulsado por spam (${MAX_STRIKES}/${MAX_STRIKES}).`,
            mentions: [sender],
          });
          await sock.groupParticipantsUpdate(from, [sender], "remove");
        } catch (_) {}
      } else {
        await sock.sendMessage(from, {
          text: `⚠️ ${tag(sender)} estás enviando mensajes muy rápido (*${strikes}/${MAX_STRIKES}*). ` +
                (botAdmin ? "Al tercer aviso serás expulsado." : "Baja el ritmo, por favor."),
          mentions: [sender],
        });
      }
      return true;
    }
  }
  return false;
}

module.exports = {
  onMessage, matchBadWord, spamHit, resetSpam, norm,
  DEFAULT_MAX, DEFAULT_WINDOW_SEC, MAX_STRIKES,
};
