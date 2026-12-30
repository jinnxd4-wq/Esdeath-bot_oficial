/**
 * plugins/herramientas.js — Utilidades personales
 *  !timer <1h30m> [texto]   → aviso cuando termine (máx. 12h)
 *  !crono [stop|vuelta]     → cronómetro
 *  !nota <texto> | list | del <n> | clear
 *  !tarea <texto> | ok <n> | del <n> | clear   (!tareas para ver la lista)
 *  !cumple <dd/mm> | del   (!cumples = próximos cumpleaños del chat)
 */
const H = require("../lib/plusHelpers");
const store = require("../lib/plusStore");

const MAX_TIMER_MS = 12 * 3600e3;
const MAX_ACTIVE_TIMERS = 10;
const timers = new Map();   // sender → cantidad de timers activos
const stopwatches = new Map(); // `${from}:${sender}` → { start, laps }

// ───────────── Timer ─────────────
async function timer(ctx) {
  const { sock, from, sender, msg, args, usedPrefix, command, reply } = ctx;
  const ms = H.parseDuration(args[0]);
  if (!ms) return reply({ text: `⏲️ Uso: *${usedPrefix}${command} <tiempo> [mensaje]*\nEj: ${usedPrefix}${command} 25m estudiar\n${usedPrefix}${command} 1h30m sacar la ropa` });
  if (ms < 1000 || ms > MAX_TIMER_MS) return reply({ text: "❌ El tiempo debe estar entre 1 segundo y 12 horas." });
  if ((timers.get(sender) || 0) >= MAX_ACTIVE_TIMERS) return reply({ text: `❌ Ya tienes ${MAX_ACTIVE_TIMERS} timers activos.` });
  const label = args.slice(1).join(" ").trim().slice(0, 120);
  timers.set(sender, (timers.get(sender) || 0) + 1);
  const t = setTimeout(async () => {
    timers.set(sender, Math.max(0, (timers.get(sender) || 1) - 1));
    try {
      await sock.sendMessage(from, {
        text: `⏰ ${H.tag(sender)} ¡se acabó tu timer de *${H.fmtDuration(ms)}*!${label ? `\n📝 ${label}` : ""}`,
        mentions: [sender],
      }, { quoted: msg });
    } catch (_) {}
  }, ms);
  if (t.unref) t.unref();
  return reply({ text: `⏲️ Timer de *${H.fmtDuration(ms)}* iniciado${label ? ` — ${label}` : ""}.\n_(Si el bot se reinicia, se cancela.)_` });
}

// ───────────── Cronómetro ─────────────
async function crono(ctx) {
  const { from, sender, args, reply } = ctx;
  const key = `${from}:${sender}`;
  const sub = String(args[0] || "").toLowerCase();
  const sw = stopwatches.get(key);
  if (!sw) {
    stopwatches.set(key, { start: Date.now(), laps: [] });
    return reply({ text: "⏱️ Cronómetro *iniciado*. Usa *crono vuelta* para marcar y *crono stop* para parar." });
  }
  const now = Date.now();
  if (sub === "vuelta" || sub === "lap") {
    sw.laps.push(now);
    const prev = sw.laps.length > 1 ? sw.laps[sw.laps.length - 2] : sw.start;
    return reply({ text: `🏁 Vuelta ${sw.laps.length}: *${H.fmtDuration(now - prev)}* (total ${H.fmtDuration(now - sw.start)})` });
  }
  if (sub === "stop" || sub === "parar" || sub === "fin") {
    stopwatches.delete(key);
    let text = `⏱️ Tiempo total: *${H.fmtDuration(now - sw.start)}*`;
    if (sw.laps.length) {
      let prev = sw.start;
      text += "\n" + sw.laps.map((t, i) => { const l = `🏁 ${i + 1}: ${H.fmtDuration(t - prev)}`; prev = t; return l; }).join("\n");
    }
    return reply({ text });
  }
  return reply({ text: `⏱️ Va en *${H.fmtDuration(now - sw.start)}* (${sw.laps.length} vuelta(s)). Usa *crono stop* para parar.` });
}

// ───────────── Listas por usuario (notas / tareas) ─────────────
function listCommand(file, title, emoji, kind) {
  return async (ctx) => {
    const { sender, args, rawText, usedPrefix, command, reply } = ctx;
    const data = store.load(file, {});
    const mine = data[sender] || (data[sender] = []);
    const sub = String(args[0] || "").toLowerCase();
    const rest = args.slice(1).join(" ").trim();
    // v2.6.62 · la nota/tarea conserva los saltos de línea del texto crudo.
    const rawAll = String(rawText ?? args.join(" ")).trim();
    const rawRest = rawAll.replace(/^\S+\s*/, "");
    const show = () => mine.length
      ? `${emoji} *${title}* (${mine.length}):\n` + mine.map((x, i) => `${i + 1}. ${kind === "task" ? (x.done ? "✅" : "⬜") + " " : ""}${x.text}`).join("\n")
      : `${emoji} No tienes ${title.toLowerCase()}. Añade una con *${usedPrefix}${command} <texto>*`;

    if (!args.length || ["list", "lista", "ver"].includes(sub)) return reply({ text: show() });

    if (["del", "borrar", "rm", "quitar"].includes(sub)) {
      const n = parseInt(rest, 10);
      if (!n || n < 1 || n > mine.length) return reply({ text: `❌ Número inválido. Usa *${usedPrefix}${command} del <n>*` });
      const [gone] = mine.splice(n - 1, 1);
      store.save(file);
      return reply({ text: `🗑️ Borrada: ${gone.text}` });
    }
    if (sub === "clear" || sub === "limpiar") {
      const n = mine.length;
      data[sender] = [];
      store.save(file);
      return reply({ text: `🧹 Se borraron ${n} elemento(s).` });
    }
    if (kind === "task" && ["ok", "hecho", "listo", "done"].includes(sub)) {
      const n = parseInt(rest, 10);
      if (!n || n < 1 || n > mine.length) return reply({ text: `❌ Número inválido. Usa *${usedPrefix}${command} ok <n>*` });
      mine[n - 1].done = !mine[n - 1].done;
      store.save(file);
      return reply({ text: show() });
    }
    const text = (["add", "agregar", "+"].includes(sub) ? rawRest : rawAll).trim();
    if (!text) return reply({ text: `Escribe el texto. Ej: *${usedPrefix}${command} comprar pan*` });
    if (text.length > 300) return reply({ text: "❌ Máximo 300 caracteres." });
    if (mine.length >= 50) return reply({ text: "❌ Límite de 50 elementos. Borra alguno primero." });
    mine.push(kind === "task" ? { text, done: false } : { text, at: Date.now() });
    store.save(file);
    return reply({ text: `✅ Guardado (#${mine.length}).` });
  };
}
const nota = listCommand("notas.json", "Notas", "📝", "note");
const tarea = listCommand("tareas.json", "Tareas", "📋", "task");

// ───────────── Cumpleaños ─────────────
function parseDM(text) {
  const m = String(text || "").trim().match(/^(\d{1,2})[\/\-.](\d{1,2})$/);
  if (!m) return null;
  const d = +m[1], mo = +m[2];
  const dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (mo < 1 || mo > 12 || d < 1 || d > dim[mo - 1]) return null;
  return { d, m: mo };
}
function daysUntil(d, m, now = new Date()) {
  const y = now.getFullYear();
  const today = new Date(y, now.getMonth(), now.getDate());
  let next = new Date(y, m - 1, d);
  if (next < today) next = new Date(y + 1, m - 1, d);
  return Math.round((next - today) / 864e5);
}

async function cumple(ctx) {
  const { from, sender, args, usedPrefix, command, reply } = ctx;
  const data = store.load("cumples.json", {});
  const chat = data[from] || (data[from] = {});
  const sub = String(args[0] || "").toLowerCase();
  if (["del", "borrar", "quitar"].includes(sub)) {
    delete chat[sender];
    store.save("cumples.json");
    return reply({ text: "🗑️ Tu cumpleaños fue borrado de este chat." });
  }
  if (!args.length) {
    const b = chat[sender];
    return reply({ text: b ? `🎂 Tu cumpleaños: *${b.d}/${b.m}* (faltan ${daysUntil(b.d, b.m)} día(s)).` : `🎂 Registra el tuyo: *${usedPrefix}${command} 15/03*` });
  }
  const dm = parseDM(args[0]);
  if (!dm) return reply({ text: `❌ Fecha inválida. Usa día/mes, ej: *${usedPrefix}${command} 15/03*` });
  chat[sender] = dm;
  store.save("cumples.json");
  return reply({ text: `🎂 Guardado: *${dm.d}/${dm.m}* (faltan ${daysUntil(dm.d, dm.m)} día(s)).` });
}

async function cumples(ctx) {
  const { sock, from, msg, reply } = ctx;
  const chat = (store.load("cumples.json", {}))[from] || {};
  const rows = Object.entries(chat)
    .map(([jid, b]) => ({ jid, ...b, left: daysUntil(b.d, b.m) }))
    .sort((a, b) => a.left - b.left).slice(0, 10);
  if (!rows.length) return reply({ text: `🎂 Nadie ha registrado su cumpleaños aquí. Usa *${ctx.usedPrefix}cumple 15/03*` });
  const text = "🎂 *Próximos cumpleaños*\n" + rows.map((r) =>
    `• ${H.tag(r.jid)} — ${r.d}/${r.m} ${r.left === 0 ? "🎉 *¡HOY!*" : `(en ${r.left} día${r.left === 1 ? "" : "s"})`}`).join("\n");
  return sock.sendMessage(from, { text, mentions: rows.map((r) => r.jid) }, { quoted: msg });
}

const HANDLERS = {
  timer, temporizador: timer,
  crono, cronometro: crono,
  nota, notas: nota,
  tarea, tareas: tarea,
  cumple, cumpleanos: cumple,
  cumples,
};

module.exports = {
  name: Object.keys(HANDLERS),
  ownerOnly: false,
  _test: { parseDM, daysUntil },
  async run(ctx) {
    const h = HANDLERS[String(ctx.command || "").toLowerCase()];
    if (h) await h(ctx);
  },
};
