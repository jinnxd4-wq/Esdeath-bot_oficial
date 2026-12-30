// lib/conflictDigest.js — avisos de conflicto de sesión AGREGADOS (v2.6.57).
//
// Problema: cada sub-bot en conflicto mandaba SU propio aviso a Jinn. El
// 2026-11-29 tres subs entraron en conflicto casi a la vez (13:50-14:04) y
// llegaron tres mensajes iguales: parecían tres problemas distintos, pero
// era UNO solo (una segunda copia entera del bot corriendo).
//
// Ahora los conflictos que llegan juntos se juntan en UN solo mensaje: el
// primero abre una ventana de 15 min y el aviso sale 90 s después del
// ÚLTIMO conflicto (con tope en la ventana), así los que llegan en ráfaga
// salen en el mismo mensaje. Con 1 solo conflicto, el mensaje es el aviso
// individual de siempre (lib/sessionGuard.js conflictWarning). Con >= 3
// bots a la vez, el mensaje dice claro que parece una segunda copia entera
// del bot y cómo verificarlo en el panel.
//
// Puro (sin timers ni envíos): el timer y el envío viven en main.js
// (scheduleConflictDigestFlush). La pausa por sub (30 min, con backoff
// escalonado en sessionGuard) no cambia, y el tope de 1 aviso por sub-bot
// cada 2 h sigue en onSessionConflict.
"use strict";

const { conflictWarning } = require("./sessionGuard");

const DIGEST_WINDOW_MS = 15 * 60 * 1000; // conflictos que llegan juntos
const DIGEST_FLUSH_MS = 90 * 1000;       // silencio antes de avisar
const WHOLE_BOT_MIN = 3;                // >= 3 bots a la vez = copia entera

function fmtPause(pauseMs) {
  const m = Math.max(1, Math.round((pauseMs || 30 * 60 * 1000) / 60000));
  return `${m} min`;
}

function buildDigestText(entries, wholeBotMin = WHOLE_BOT_MIN) {
  if (entries.length === 1) {
    const e = entries[0];
    return conflictWarning(e.who, e.count, e.pauseMs);
  }
  const wholeBot = entries.length >= wholeBotMin;
  const lines = entries.map((e) => `• ${e.who} — ${e.count} veces en 30 min (pausado ${fmtPause(e.pauseMs)})`);
  let text =
    `⚠️ *Sesiones en conflicto* (${entries.length} bots a la vez)\n\n` +
    `WhatsApp desconectó varios bots casi a la vez con "sesión reemplazada" (440):\n` +
    lines.join("\n") +
    `\n\nMientras se pisan, las llaves de cifrado se renuevan por dos lados: salen mensajes en "Esperando mensaje" ` +
    `y respuestas con código viejo.\n\n`;
  if (wholeBot) {
    text +=
      `🚨 *Parece que hay una SEGUNDA COPIA ENTERA del bot corriendo.*\n` +
      `Varios bots con la misma sesión a la vez no es cosa de los dueños: es el bot entero duplicado. ` +
      `Cómo verificarlo: en el panel tiene que haber exactamente UN \`node index.js\` y UN \`node /work/index.js\`. ` +
      `Si hay dos de alguno, apaga la copia vieja y reinicia este bot.`;
  } else {
    text +=
      `Los pausé para no seguir peleando. Cómo verificarlo: revisa que no haya 2 procesos node corriendo ` +
      `en el panel y compara !version en ambos bots. Apaga la copia vieja y reinicia este bot.`;
  }
  return text;
}

function createConflictDigest(opts = {}) {
  const windowMs = opts.windowMs ?? DIGEST_WINDOW_MS;
  const flushMs = opts.flushMs ?? DIGEST_FLUSH_MS;
  const wholeBotMin = opts.wholeBotMin ?? WHOLE_BOT_MIN;
  let entries = []; // { who, count, pauseMs, t }
  let firstAt = 0;
  let flushAt = 0;

  return {
    /**
     * Registra un conflicto. Devuelve cuántos hay pendientes y cuándo toca
     * avisar (flushAt): 90 s después del último, con tope en la ventana.
     */
    note(who, count, now = Date.now(), pauseMs) {
      const t = now;
      entries = entries.filter((e) => t - e.t < windowMs);
      if (!entries.length) { firstAt = 0; flushAt = 0; }
      const prev = entries.find((e) => e.who === String(who));
      if (prev) {
        prev.count = Math.max(prev.count, count);
        if (pauseMs != null) prev.pauseMs = pauseMs;
        prev.t = t;
      } else {
        entries.push({ who: String(who), count, pauseMs, t });
      }
      if (!firstAt) firstAt = t;
      flushAt = Math.min(t + flushMs, firstAt + windowMs);
      return { pending: entries.length, flushAt, dueIn: Math.max(0, flushAt - t) };
    },
    /**
     * Saca el texto a mandar (o null si no hay nada pendiente) y limpia.
     * Con 1 entrada es el aviso individual de siempre; con varias, el
     * resumen; con >= 3, el resumen marca copia entera del bot.
     */
    flush(now = Date.now()) {
      if (!entries.length) return null;
      entries = entries.filter((e) => now - e.t < windowMs);
      const list = entries;
      entries = []; firstAt = 0; flushAt = 0;
      if (!list.length) return null;
      return { text: buildDigestText(list, wholeBotMin), count: list.length, wholeBot: list.length >= wholeBotMin };
    },
    pending() { return entries.length; },
    dueIn(now = Date.now()) { return flushAt ? Math.max(0, flushAt - now) : 0; },
  };
}

module.exports = { createConflictDigest, buildDigestText, DIGEST_WINDOW_MS, DIGEST_FLUSH_MS, WHOLE_BOT_MIN };
