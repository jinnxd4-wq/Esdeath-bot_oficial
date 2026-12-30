"use strict";
/**
 * lib/ownerOrders.js · v2.6.196
 * Órdenes permanentes de Jinn: «de ahora en adelante si alguien agota
 * tu paciencia, dale kick», «cada vez que alguien diga X responde Y»…
 * Persisten en data/owner-orders.json (atómico + .bak), sobreviven
 * reinicios y se cumplen solas en cada mensaje, principal y sub-bots.
 *
 * Guardas: solo Jinn verificado crea/lista/pausa/borra (el llamador pasa
 * isOwner===true calculado por número; un impostor no pasa). Nunca kick
 * a Jinn/owners; admins solo si la orden lo dice explícito. Kick/borrar
 * solo donde el bot es admin; si no puede, avisa una vez por orden+grupo.
 * Dedup por id de mensaje entre bots y anti-replay (append/viejo/sin
 * timestamp no dispara). Quitar todas exige confirmación exacta.
 */
const fs = require("fs");
const path = require("path");

const norm = (s) => String(s || "").toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[¿¡]/g, "").replace(/\s+/g, " ").trim();
const bare = (j) => String(j || "").split("@")[0].split(":")[0].replace(/\D/g, "");
const tag = (jid) => "@" + (bare(jid) || String(jid || "").split("@")[0]);

function dataDir() {
  try {
    const settings = require("../settings");
    const raw = settings.storage?.dataDir || "./data";
    return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
  } catch (_) { return path.join(process.cwd(), "data"); }
}

// ── Store persistente ─────────────────────────────────────────────────
function createStore(file) {
  const fp = file || path.join(dataDir(), "owner-orders.json");
  let cache = null;
  function load() {
    if (cache) return cache;
    try {
      const raw = JSON.parse(fs.readFileSync(fp, "utf8") || "{}");
      cache = { orders: Array.isArray(raw.orders) ? raw.orders : [], nextId: Number(raw.nextId) || 1 };
    } catch (_) {
      // Principal corrupto: intentar el .bak antes de empezar de cero.
      try {
        const raw = JSON.parse(fs.readFileSync(fp + ".bak", "utf8") || "{}");
        cache = { orders: Array.isArray(raw.orders) ? raw.orders : [], nextId: Number(raw.nextId) || 1 };
      } catch (_) { cache = { orders: [], nextId: 1 }; }
    }
    return cache;
  }
  function save() {
    const dir = path.dirname(fp);
    fs.mkdirSync(dir, { recursive: true });
    try { if (fs.existsSync(fp)) fs.copyFileSync(fp, fp + ".bak"); } catch (_) {}
    const tmp = fp + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
    fs.renameSync(tmp, fp);
  }
  return {
    file: fp,
    list: () => load().orders.slice(),
    active: () => load().orders.filter((o) => o.active !== false),
    add(order) {
      const d = load();
      order.id = d.nextId++;
      d.orders.push(order);
      save();
      return order;
    },
    update(id, patch) {
      const o = load().orders.find((x) => x.id === id);
      if (!o) return null;
      Object.assign(o, patch);
      save();
      return o;
    },
    remove(id) {
      const d = load();
      const i = d.orders.findIndex((x) => x.id === id);
      if (i < 0) return null;
      const [gone] = d.orders.splice(i, 1);
      save();
      return gone;
    },
    removeAll() {
      const d = load();
      const gone = d.orders.slice();
      d.orders = [];
      save();
      return gone;
    },
    reload() { cache = null; return load().orders.slice(); },
  };
}
let _defaultStore = null;
const defaultStore = () => (_defaultStore || (_defaultStore = createStore()));

// ── Parseo de la orden en lenguaje natural ────────────────────────────
const NUM_WORDS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  primera: 1, segunda: 2, tercera: 3, cuarta: 4, quinta: 5 };
function parseThreshold(t, fallback) {
  let m = t.match(/\b(\d{1,2})\s*(?:veces|avisos?|strikes?)\b/) || t.match(/\ba la\s+(\d{1,2})(?:a|ra|ta)?\b/);
  if (m) return Math.min(10, Math.max(1, Number(m[1])));
  m = t.match(new RegExp("\\b(" + Object.keys(NUM_WORDS).join("|") + ")\\s+(?:veces|avisos?)\\b"))
    || t.match(new RegExp("\\ba la\\s+(" + Object.keys(NUM_WORDS).join("|") + ")\\b"));
  if (m) return NUM_WORDS[m[1]];
  if (/\b(?:a la primera|de una|inmediatamente|sin avisar|directo)\b/.test(t) && /\b(?:kick|expuls|echa|saca|bota|borra|silencia)/.test(t)) return 1;
  return fallback;
}
function quotedText(raw) {
  const m = String(raw || "").match(/[«"“]([^»"”]{1,300})[»"”]/) || String(raw || "").match(/'([^']{1,300})'/);
  return m ? m[1].trim() : "";
}
function parseAction(raw, t) {
  if (/\b(?:dale\s+)?kick\b|\bexpuls\w*\b|\becha(?:lo|la|le)?\b|\bsaca(?:lo|la|le)?\b|\bbota(?:lo|la|le)?\b|\bfuera del grupo\b/.test(t))
    return { kind: "kick" };
  let m = t.match(/\bsilencia(?:lo|la|le)?\b[^.]*?\b(\d{1,4})\s*(segundos?|minutos?|horas?|dias?|s|m|h|d)\b/)
    || t.match(/\bmute\b[^.]*?\b(\d{1,4})\s*(s|m|h|d)\b/);
  if (/\bsilencia\w*\b|\bmute\b/.test(t)) {
    const mult = { s: 1e3, segundo: 1e3, segundos: 1e3, m: 6e4, minuto: 6e4, minutos: 6e4, h: 36e5, hora: 36e5, horas: 36e5, d: 864e5, dia: 864e5, dias: 864e5 };
    return { kind: "mute", muteMs: m ? Number(m[1]) * (mult[m[2]] || 6e4) : 10 * 6e4 };
  }
  if (/\bborra(?:le)?\s+(?:el|ese|su)?\s*mensaje\b|\belimina(?:le)?\s+(?:el|ese|su)?\s*mensaje\b/.test(t))
    return { kind: "delete" };
  m = t.match(/\b(?:ejecuta|usa|corre|lanza)\s+(?:el\s+)?comando\s+!?([a-z0-9_]{2,24})\b/)
    || String(raw || "").match(/(?:ejecuta|usa|corre)\s+!([a-z0-9_]{2,24})\b/i);
  if (m) return { kind: "command", cmd: m[1].toLowerCase(), args: "" };
  if (/\b(?:responde(?:le)?|contesta(?:le)?|di(?:le)?|dile)\b/.test(t)) {
    // La respuesta es lo citado DESPUÉS de responde/di (lo citado antes
    // suele ser el disparador: dice «hola» responde «buenas»).
    const rawS = String(raw || "");
    const idx = rawS.toLowerCase().search(/responde|contesta|dile|di\s/);
    const q = quotedText(idx >= 0 ? rawS.slice(idx) : rawS) || quotedText(rawS);
    if (q) return { kind: "reply", text: q };
    const m2 = String(raw || "").match(/\b(?:responde(?:le)?|contesta(?:le)?|dile)\s+(?:con\s+)?(.{2,200})$/i);
    if (m2) return { kind: "reply", text: m2[1].trim().replace(/[.!]+$/, "") };
  }
  if (/\badviert\w*\b|\bavisa(?:le)?\b|\bwarn\b/.test(t)) return { kind: "warn", text: quotedText(raw) };
  return null;
}
function parseTrigger(raw, t, ctx) {
  const targetNumber = (ctx.mentionedJids || []).map(bare).find((n) => n.length >= 7)
    || (t.match(/@(\d{7,15})\b/) || [])[1] || "";
  const conduct = /\bagota\w*\s+(?:tu|su|la)\s+paciencia\b|\binsult\w*\b|\bprovoc\w*\b|\bfalta\w*\s+(?:el\s+)?respeto\b|\bte\s+(?:molesta|fastidia|jode)\b|\bse\s+mete\s+contigo\b|\bhabla\s+mal\s+de\s+(?:ti|jinn|esdeath)\b/.test(t);
  if (conduct) return { kind: "conduct", conduct: "insult", threshold: parseThreshold(t, 3), targetNumber };
  if (/\bspam\b|\bflood\b|\bmuchos mensajes seguidos\b|\bllena el grupo\b/.test(t))
    return { kind: "spam", threshold: parseThreshold(t, 1), targetNumber };
  if (/\b(?:manda|envia|pone|pasa|comparte)\w*\s+(?:un\s+)?(?:link|links|enlace|enlaces)\b|\bmanda\s+links?\b/.test(t))
    return { kind: "links", threshold: parseThreshold(t, 1), targetNumber };
  // Disparador por texto: si alguien dice X / cada vez que digan X
  let kw = "";
  const q = quotedText(raw);
  const diceM = t.match(/\b(?:dice|digan|diga|escribe|escriban|pone|pongan|manda|manden)\s+(.+?)(?:,?\s+(?:responde|contesta|dale|expulsa|echa|saca|borra|silencia|advierte|ejecuta|usa|dile)\b|$)/);
  if (/\b(?:dice|digan|diga|escribe|escriban)\b/.test(t) && (q || diceM)) {
    kw = q || (diceM ? diceM[1].replace(/^(?:la palabra|el texto|esto)\s+/, "").trim() : "");
    if (kw && kw.length <= 80) return { kind: "keyword", keyword: kw, threshold: parseThreshold(t, 1), targetNumber };
  }
  if (targetNumber && /\b(?:si|cuando|cada vez que)\b/.test(t))
    return { kind: "user", threshold: parseThreshold(t, 1), targetNumber };
  if (/\b(?:si alguien|cuando alguien|cada vez que alguien|si un usuario|si cualquiera)\b/.test(t))
    return { kind: "conduct", conduct: "insult", threshold: parseThreshold(t, 3), targetNumber };
  return null;
}
function parseScope(t, ctx) {
  if (/\ben todos los grupos\b|\ben cualquier grupo\b|\ben cada grupo\b/.test(t)) return { type: "all_groups" };
  if (/\ben privado\b|\bpor privado\b|\ben los privados\b/.test(t)) return { type: "private" };
  if (/\ben este grupo\b|\baqui en el grupo\b|\bsolo aqui\b/.test(t))
    return ctx.isGroup && ctx.from ? { type: "group", groupJid: ctx.from } : { type: "all_groups" };
  if (ctx.isGroup && ctx.from) return { type: "group", groupJid: ctx.from };
  return { type: "all_groups" };
}
const ACTION_LABEL = { kick: "darle kick", mute: "silenciarlo", delete: "borrar su mensaje", reply: "responderle", warn: "advertirle", command: "ejecutar un comando", none: "cumplirla como instrucción" };
function summarize(o) {
  const tr = o.trigger || {};
  const who = tr.targetNumber ? `si @${tr.targetNumber}` : "si alguien";
  let cond;
  if (tr.kind === "conduct") cond = `${who} te insulta/provoca o agota tu paciencia ${tr.threshold} ${tr.threshold === 1 ? "vez" : "veces"}`;
  else if (tr.kind === "spam") cond = `${who} hace spam${tr.threshold > 1 ? ` ${tr.threshold} veces` : ""}`;
  else if (tr.kind === "links") cond = `${who} manda links${tr.threshold > 1 ? ` ${tr.threshold} veces` : ""}`;
  else if (tr.kind === "keyword") cond = `${who} dice «${tr.keyword}»`;
  else if (tr.kind === "user") cond = `${who} escribe`;
  else cond = `orden permanente: ${o.text}`;
  const act = o.action?.kind === "reply" ? `responder «${o.action.text}»`
    : o.action?.kind === "command" ? `ejecutar !${o.action.cmd}`
    : o.action?.kind === "mute" ? `silenciarlo ${Math.round((o.action.muteMs || 600000) / 60000)} min`
    : (ACTION_LABEL[o.action?.kind] || "cumplirla");
  const scope = o.scope?.type === "group" ? "en este grupo" : o.scope?.type === "private" ? "en privado" : "en todos los grupos";
  return `${cond} → ${act} (${scope}${o.includeAdmins ? ", también admins" : ""})`;
}
/** Texto natural de Jinn → orden estructurada (o instrucción libre). */
function parseOrder(raw, ctx = {}) {
  const text = String(raw || "").trim().slice(0, 500);
  const t = norm(text);
  const trigger = parseTrigger(text, t, ctx);
  const action = parseAction(text, t);
  const order = {
    text,
    active: true,
    createdAt: new Date().toISOString(),
    createdBy: bare(ctx.sender),
    scope: parseScope(t, ctx),
    includeAdmins: /\b(?:aunque sea admin|incluso (?:a )?(?:los )?admins?|tambien a (?:los )?admins?|sea admin o no)\b/.test(t),
    trigger: trigger || { kind: "instruction", threshold: 1, targetNumber: "" },
    action: action || { kind: "none" },
  };
  order.summary = summarize(order);
  return order;
}

// ── Intención sobre órdenes (crear/listar/quitar/pausar) ──────────────
const REMOVE_ALL_EXACT = "si, quita todas las ordenes";
function classifyOrderIntent(raw) {
  const t = norm(raw).replace(/^(?:esdeath|oye|hey|hola)[\s,!.:]+/, "");
  if (!t) return { kind: "none" };
  if (t.replace(/[.!]+$/, "") === REMOVE_ALL_EXACT) return { kind: "remove_all_confirmed" };
  // Hipotético/pregunta sobre el mecanismo: no crear ni quitar nada.
  if (/^(?:que pasaria|que pasa si|si te pidiera|si te digo que|en caso de que te|puedes|podrias|se puede|como (?:hago|funciona|quito|creo)|para que sirve)/.test(t)
    && !/\bque ordenes (?:tienes|hay)\b/.test(t)) return { kind: "none", hypothetical: true };
  if (/\b(?:que|cuantas|cuales)\s+ordenes\s+(?:tienes|hay|activas|guardadas)\b/.test(t)
    || /^(?:lista|muestra|dime)\s+(?:las\s+)?ordenes\b/.test(t)
    || /\bordenes\s+activas\b/.test(t)) return { kind: "list" };
  if (/\b(?:quita|borra|elimina|olvida|desactiva|apaga)\w*\s+(?:todas\s+)?(?:las\s+)?ordenes\b/.test(t)
    || /\bquita\s+todo\s+eso\b/.test(t)) return { kind: "remove_all" };
  let m = t.match(/\b(?:quita|borra|elimina|olvida|desactiva|pausa|reanuda|activa)\w*\s+(?:la\s+)?orden\s+(?:numero\s+|#)?(\d{1,3})\b/);
  if (m) return { kind: /pausa|desactiva/.test(t) ? "pause" : /reanuda|activa/.test(t) ? "resume" : "remove", index: Number(m[1]) };
  if (/\b(?:quita|borra|elimina|olvida)\w*\s+(?:la\s+)?orden\s+de\b/.test(t)
    || /\b(?:quita|borra|elimina|olvida)\w*\s+esa\s+orden\b/.test(t)) {
    const q = /\besa\s+orden\b/.test(t) ? "" : t.replace(/^.*?\borden\s+(?:de\s+)?/, "").trim();
    return { kind: "remove", query: q };
  }
  if (/^(?:ya\s+)?no\s+hagas\s+eso\b/.test(t) || /\bolvida\s+eso\b/.test(t) || /\bdeja\s+de\s+hacer\s+eso\b/.test(t))
    return { kind: "remove_last" };
  m = t.match(/\b(?:pausa|desactiva)\w*\s+(?:la\s+)?orden\b/);
  if (m) return { kind: "pause", query: t.replace(/^.*?\borden\s+(?:de\s+)?/, "").trim() };
  // Crear: marcadores de permanencia o condicional con acción.
  const permanent = /\b(?:de ahora en adelante|a partir de ahora|siempre|cada vez que|recuerda (?:esta orden|que debes|que tienes que)|nueva orden|te doy una orden|orden permanente|quiero que de ahora|desde ahora)\b/.test(t);
  const conditional = /\b(?:si alguien|si un usuario|si cualquiera|cuando alguien|si te|si me|si @?\d|si el|si la)\b/.test(t)
    && /\b(?:kick|expuls\w*|echa|saca|bota|borra|silencia|adviert\w*|responde|contesta|ejecuta|agota\w*\s+(?:tu|su|la)\s+paciencia)\b/.test(t);
  const remember = /\brecuerda\b/.test(t) && /\b(?:si|cuando|siempre|cada vez|debes|tienes que)\b/.test(t);
  if (permanent || conditional || remember) return { kind: "create" };
  return { kind: "none" };
}
function formatList(orders, prefix = "!") {
  if (!orders.length) return "❄ No tengo ninguna orden permanente guardada, Jinn.";
  const lines = orders.map((o, i) => `${i + 1}. ${o.active === false ? "⏸ " : ""}${o.summary || o.text}`);
  return `❄ *Órdenes permanentes (${orders.length}):*\n` + lines.join("\n")
    + `\n\nQuitar: *${prefix}orden borrar <n>* · Pausar: *${prefix}orden pausa <n>*`;
}
function findByQuery(orders, query) {
  const q = norm(query);
  if (!q) return null;
  const words = q.split(" ").filter((w) => w.length > 3 && !["orden", "para", "cuando", "alguien", "hagas", "hacer"].includes(w));
  let best = null, bestScore = 0;
  for (const o of orders) {
    const hay = norm((o.summary || "") + " " + (o.text || ""));
    let score = words.filter((w) => hay.includes(w)).length;
    if (/kick|expuls/.test(q) && o.action?.kind === "kick") score += 2;
    if (/paciencia|insult/.test(q) && o.trigger?.kind === "conduct") score += 2;
    if (/spam/.test(q) && o.trigger?.kind === "spam") score += 2;
    if (/link|enlace/.test(q) && o.trigger?.kind === "links") score += 2;
    if (score > bestScore) { bestScore = score; best = o; }
  }
  return bestScore > 0 ? best : null;
}

// Confirmaciones pendientes de «quita todas» por remitente+chat.
const _pendingRemoveAll = new Map();
/**
 * Maneja lenguaje natural sobre órdenes. Solo actúa si isOwner===true
 * (Jinn verificado por número). Devuelve {handled, text} o {handled:false}.
 */
function handleNatural({ text, isOwner, sender, from, isGroup, mentionedJids, prefix = "!", store }) {
  const intent = classifyOrderIntent(text);
  if (intent.kind === "none") return { handled: false };
  const st = store || defaultStore();
  if (isOwner !== true) {
    return { handled: true, text: "🚫 Solo Jinn verificado me da órdenes permanentes. Tú no puedes crearlas ni quitarlas." };
  }
  const key = bare(sender) + "|" + String(from || "");
  if (intent.kind === "remove_all_confirmed") {
    const pend = _pendingRemoveAll.get(key);
    if (!pend || Date.now() - pend > 5 * 60_000) {
      return { handled: true, text: "❄ No hay un «quita todas» pendiente de confirmar, Jinn." };
    }
    _pendingRemoveAll.delete(key);
    const gone = st.removeAll();
    console.log(`[owner-order] Jinn quitó TODAS las órdenes (${gone.length})`);
    return { handled: true, text: `✅ Quité todas las órdenes permanentes (${gone.length}):\n` + gone.map((o) => `• ${o.summary || o.text}`).join("\n") };
  }
  if (intent.kind === "list") return { handled: true, text: formatList(st.list(), prefix) };
  if (intent.kind === "remove_all") {
    const orders = st.list();
    if (!orders.length) return { handled: true, text: "❄ No tengo órdenes guardadas que quitar, Jinn." };
    _pendingRemoveAll.set(key, Date.now());
    return { handled: true, text: `⚠️ Eso quita las ${orders.length} órdenes permanentes:\n`
      + orders.map((o, i) => `${i + 1}. ${o.summary || o.text}`).join("\n")
      + `\n\nPara confirmar escribe exacto: *sí, quita todas las órdenes*` };
  }
  if (intent.kind === "remove" || intent.kind === "remove_last" || intent.kind === "pause" || intent.kind === "resume") {
    const orders = st.list();
    let target = null;
    if (intent.index) target = orders[intent.index - 1] || null;
    else if (intent.kind === "remove_last" || !intent.query) target = [...orders].reverse().find((o) => o.active !== false) || orders[orders.length - 1] || null;
    else target = findByQuery(orders, intent.query);
    if (!target) return { handled: true, text: "❄ No encontré esa orden, Jinn.\n" + formatList(orders, prefix) };
    if (intent.kind === "pause" || intent.kind === "resume") {
      st.update(target.id, { active: intent.kind === "resume" });
      console.log(`[owner-order] orden #${target.id} ${intent.kind === "pause" ? "pausada" : "reanudada"} por Jinn`);
      return { handled: true, text: `${intent.kind === "pause" ? "⏸ Pausé" : "▶️ Reanudé"} la orden: ${target.summary || target.text}` };
    }
    const gone = st.remove(target.id);
    console.log(`[owner-order] orden #${gone.id} quitada por Jinn: ${gone.summary || gone.text}`);
    return { handled: true, text: `✅ Quité la orden: ${gone.summary || gone.text}\nYa no la cumplo.` };
  }
  if (intent.kind === "create") {
    const order = parseOrder(text, { sender, from, isGroup, mentionedJids });
    st.add(order);
    console.log(`[owner-order] orden #${order.id} creada por Jinn: ${order.summary}`);
    return { handled: true, order, text: `❄ Orden guardada y activa, Jinn. La cumplo definitivamente:\n*${order.summary}*\n\nVerla: *${prefix}ordenes* · Quitarla: dime «quita la orden de…» o *${prefix}orden borrar <n>*` };
  }
  return { handled: false };
}
/** Comandos deterministas !ordenes / !orden borrar|pausa|reanudar <n>. */
function handleCommand({ command, args, isOwner, prefix = "!", store }) {
  const cmd = String(command || "").toLowerCase();
  if (!["ordenes", "orden", "orders"].includes(cmd)) return { handled: false };
  const st = store || defaultStore();
  if (isOwner !== true) return { handled: true, text: "🚫 Las órdenes permanentes solo las maneja Jinn verificado." };
  const orders = st.list();
  if (cmd === "ordenes" || cmd === "orders" || !args?.length) return { handled: true, text: formatList(orders, prefix) };
  const sub = norm(args[0]);
  const n = Number(args[1]);
  const target = Number.isInteger(n) ? orders[n - 1] : null;
  if (!target) return { handled: true, text: `❄ Uso: *${prefix}orden borrar <n>* · *${prefix}orden pausa <n>* · *${prefix}orden reanudar <n>*\n` + formatList(orders, prefix) };
  if (["borrar", "quita", "quitar", "eliminar", "delete", "remove"].includes(sub)) {
    const gone = st.remove(target.id);
    console.log(`[owner-order] orden #${gone.id} quitada por Jinn (!orden): ${gone.summary || gone.text}`);
    return { handled: true, text: `✅ Quité la orden ${n}: ${gone.summary || gone.text}` };
  }
  if (["pausa", "pausar", "desactiva", "desactivar"].includes(sub)) {
    st.update(target.id, { active: false });
    return { handled: true, text: `⏸ Pausé la orden ${n}: ${target.summary || target.text}` };
  }
  if (["reanudar", "reanuda", "activa", "activar"].includes(sub)) {
    st.update(target.id, { active: true });
    return { handled: true, text: `▶️ Reanudé la orden ${n}: ${target.summary || target.text}` };
  }
  return { handled: true, text: formatList(orders, prefix) };
}

// ── Detección de conducta ─────────────────────────────────────────────
const INSULT_STRONG = /\b(?:puta|puto|mierda|idiota|imbecil|estupido|estupida|pendejo|pendeja|cabron|cabrona|hijo de puta|hdp|maricon|zorra|perra|maldito|maldita|asco|basura|inutil|tarado|tarada|gilipollas|capullo|jodete|vete a la mierda|chingada|verga|coño|carajo|culero|culera|mamon|mamona|huevon|huevona|malparido|malparida|gonorrea|hijueputa|chinga tu madre|puto amo)\b/;
const INSULT_MILD = /\b(?:tonto|tonta|bobo|boba|feo|fea|mala|malo|odi\w*|calla(?:te)?|callese|no sirves|no vales|eres un desastre|que asco|pesada|pesado|molesta|molesto|insoportable)\b/;
function mentionsEsdeathOrJinn(t, mentionedJids, ownerNumber) {
  if (/\b(?:esdeath|jinn)\b/.test(t)) return true;
  const owner = bare(ownerNumber);
  return owner && (mentionedJids || []).map(bare).includes(owner);
}
function insultHeuristic(body, { mentionedJids, ownerNumber } = {}) {
  const t = norm(body);
  if (!t) return { hit: false, probable: false };
  const directed = mentionsEsdeathOrJinn(t, mentionedJids, ownerNumber);
  const strong = INSULT_STRONG.test(t);
  const mild = INSULT_MILD.test(t);
  // Insulto fuerte dirigido (o con «tu/eres» cerca) cuenta; insulto
  // suelto en charla ajena no: no queremos kick por decir «qué mierda
  // de día» sin meterse con Esdeath/Jinn.
  const secondPerson = /\b(?:tu|eres|te|ti|contigo|callate|jodete)\b/.test(t);
  return {
    hit: Boolean(strong && (directed || secondPerson)),
    probable: Boolean(directed && (strong || mild)) || Boolean(strong && !directed),
    directed,
  };
}

// ── Evaluación por mensaje ────────────────────────────────────────────
const _claim = require("./messageGuard").createClaim(10 * 60_000);
const _strikes = new Map();      // orden|grupo|usuario → {count,lastAt}
const _cooldown = new Map();     // orden|grupo|usuario → ts última acción
const _burst = new Map();        // grupo|usuario → [ts]
const _noAdminNotice = new Map();// orden|grupo → ts
const _classifierBudget = [];    // ts de llamadas IA (máx 6/min)
const STRIKE_RESET_MS = 30 * 60_000;
const ACTION_COOLDOWN_MS = 60_000;

function burstHit(key, now, max = 6, windowMs = 10_000) {
  let arr = _burst.get(key) || [];
  arr = arr.filter((x) => now - x <= windowMs);
  arr.push(now);
  _burst.set(key, arr);
  if (_burst.size > 5000) for (const [k, v] of _burst) if (!v.length || now - v[v.length - 1] > 120_000) _burst.delete(k);
  if (arr.length > max) { _burst.set(key, []); return true; }
  return false;
}
async function classifyWithBudget(classifyInsult, body) {
  if (typeof classifyInsult !== "function") return null;
  const now = Date.now();
  while (_classifierBudget.length && now - _classifierBudget[0] > 60_000) _classifierBudget.shift();
  if (_classifierBudget.length >= 6) return null;
  _classifierBudget.push(now);
  try {
    return await Promise.race([
      classifyInsult(body),
      new Promise((res) => setTimeout(() => res(null), 8_000)),
    ]);
  } catch (_) { return null; }
}
/**
 * Evalúa las órdenes activas contra un mensaje entrante.
 * deps: {sock,msg,from,sender,body,isGroup,mentionedJids,ownerNumber,
 *  isOwnerTarget(sender)->bool, isSenderAdmin()->Promise<bool>,
 *  isBotAdmin()->Promise<bool>, runCommand(cmd,args)->Promise,
 *  muteUser(ms)->Promise, classifyInsult(body)->Promise<bool|null>,
 *  type, openAt, now, store, log}
 * Devuelve {acted, actions:[...]}. No bloquea el flujo normal salvo
 * cuando una acción consume el mensaje (kick/delete): acted=true.
 */
async function evaluateMessage(deps) {
  const { sock, msg, from, sender, body, isGroup } = deps;
  const now = deps.now || Date.now();
  const log = deps.log || console.log;
  const st = deps.store || defaultStore();
  const orders = st.active();
  if (!orders.length || !body && !isGroup) return { acted: false, actions: [] };
  // Anti-replay 195: append/viejo/sin timestamp no dispara órdenes.
  if (msg && !msg.__esdeathAgentExec) {
    const verdict = require("./messageGuard").replayVerdict(msg, {
      type: deps.type || "notify", openAt: deps.openAt || 0, nowMs: now,
    });
    if (!verdict.execute) return { acted: false, actions: [], replay: verdict.reason };
  }
  // Dedup multi-bot: el mismo mensaje visto por N sockets actúa una vez.
  const msgId = msg?.key?.id;
  if (msgId && !_claim(`owner-order|${from}|${msgId}`, now)) return { acted: false, actions: [], dedup: true };

  const senderBare = bare(sender);
  const t = norm(body);
  const actions = [];
  let consumed = false;
  // Ráfaga para spam (una sola vez por mensaje, no por orden).
  const isBurst = isGroup ? burstHit(`${from}|${sender}`, now) : false;
  let insultVerdict = null; // se calcula una vez si hace falta

  for (const order of orders) {
    const scope = order.scope || { type: "all_groups" };
    if (scope.type === "group" && from !== scope.groupJid) continue;
    if (scope.type === "all_groups" && !isGroup) continue;
    if (scope.type === "private" && isGroup) continue;
    const tr = order.trigger || {};
    if (tr.kind === "instruction") continue; // vive en el prompt de la IA
    if (tr.targetNumber && senderBare !== tr.targetNumber) continue;
    // Nunca contra Jinn/owners.
    if (senderBare && senderBare === bare(deps.ownerNumber)) continue;
    if (typeof deps.isOwnerTarget === "function" && deps.isOwnerTarget(sender)) continue;

    let hit = false;
    if (tr.kind === "conduct") {
      const h = insultHeuristic(body, deps);
      if (h.hit) hit = true;
      else if (h.probable) {
        if (insultVerdict === null) insultVerdict = await classifyWithBudget(deps.classifyInsult, body);
        hit = insultVerdict === true;
      }
    } else if (tr.kind === "spam") hit = isBurst;
    else if (tr.kind === "links") hit = /https?:\/\/|chat\.whatsapp\.com\/|www\./i.test(String(body || ""));
    else if (tr.kind === "keyword") hit = Boolean(tr.keyword) && t.includes(norm(tr.keyword));
    else if (tr.kind === "user") hit = Boolean(body);
    if (!hit) continue;

    // Admins protegidos salvo orden explícita.
    if (isGroup && !order.includeAdmins && typeof deps.isSenderAdmin === "function") {
      try { if (await deps.isSenderAdmin()) continue; } catch (_) {}
    }
    const key = `${order.id}|${from}|${sender}`;
    const prev = _strikes.get(key);
    const count = prev && now - prev.lastAt <= STRIKE_RESET_MS ? prev.count + 1 : 1;
    _strikes.set(key, { count, lastAt: now });
    const threshold = Math.max(1, Number(tr.threshold) || 1);
    log(`[owner-order] orden #${order.id} disparo ${count}/${threshold} de ${sender} en ${from} (${tr.kind}→${order.action?.kind})`);
    actions.push({ orderId: order.id, count, threshold, action: order.action?.kind });

    if (count < threshold) {
      if (count === threshold - 1 && order.action?.kind === "kick") {
        try {
          await sock.sendMessage(from, {
            text: `⚠️ ${tag(sender)}, última advertencia (${count}/${threshold}). Orden de Jinn: si sigues, te expulso.`,
            mentions: [sender],
          }, { quoted: msg });
        } catch (_) {}
      }
      continue;
    }
    // Llegó al límite: cooldown anti-bucle por orden+usuario.
    const lastAction = _cooldown.get(key) || 0;
    if (now - lastAction < ACTION_COOLDOWN_MS) continue;
    _cooldown.set(key, now);
    _strikes.delete(key);
    const act = order.action || { kind: "warn" };
    try {
      if (act.kind === "kick" || act.kind === "delete" || act.kind === "mute") {
        const botAdmin = isGroup && typeof deps.isBotAdmin === "function"
          ? await deps.isBotAdmin().catch(() => false) : false;
        if (isGroup && !botAdmin) {
          const nk = `${order.id}|${from}`;
          if (now - (_noAdminNotice.get(nk) || 0) > 6 * 3600_000) {
            _noAdminNotice.set(nk, now);
            await sock.sendMessage(from, {
              text: `❄ Jinn, tu orden «${order.summary}» se disparó pero no soy admin en este grupo y no pude cumplirla.`,
            }).catch(() => {});
          }
          log(`[owner-order] orden #${order.id} sin admin en ${from}: no se pudo ${act.kind}`);
          continue;
        }
      }
      if (act.kind === "kick") {
        await sock.sendMessage(from, {
          text: `⛔ ${tag(sender)} fue expulsado. Orden permanente de Jinn: ${order.summary}`,
          mentions: [sender],
        }).catch(() => {});
        await sock.groupParticipantsUpdate(from, [sender], "remove");
        consumed = true;
      } else if (act.kind === "delete") {
        await sock.sendMessage(from, { delete: msg.key });
        consumed = true;
      } else if (act.kind === "mute") {
        if (typeof deps.muteUser === "function") await deps.muteUser(act.muteMs || 600_000);
        await sock.sendMessage(from, {
          text: `🔇 ${tag(sender)} silenciado ${Math.round((act.muteMs || 600_000) / 60000)} min. Orden de Jinn.`,
          mentions: [sender],
        }).catch(() => {});
        consumed = true;
      } else if (act.kind === "reply") {
        await sock.sendMessage(from, { text: String(act.text || "").slice(0, 1000), mentions: [sender] }, { quoted: msg });
      } else if (act.kind === "command") {
        if (typeof deps.runCommand === "function") await deps.runCommand(act.cmd, act.args || "");
      } else { // warn
        await sock.sendMessage(from, {
          text: act.text ? String(act.text).slice(0, 1000) : `⚠️ ${tag(sender)}, orden de Jinn: ${order.summary}`,
          mentions: [sender],
        }, { quoted: msg });
      }
      log(`[owner-order] orden #${order.id} acción ${act.kind} ejecutada sobre ${sender} en ${from}`);
    } catch (e) {
      log(`[owner-order] orden #${order.id} acción ${act.kind} falló: ${String(e?.message || e).slice(0, 160)}`);
    }
  }
  return { acted: consumed, actions };
}
/** Lista corta para el prompt de la IA (órdenes activas). */
function promptText(store) {
  const orders = (store || defaultStore()).active();
  if (!orders.length) return "";
  return "ÓRDENES PERMANENTES DE JINN activas (cúmplelas; solo Jinn las crea/quita):\n"
    + orders.slice(0, 8).map((o, i) => `${i + 1}. ${String(o.summary || o.text).slice(0, 140)}`).join("\n");
}
function _resetRuntimeForTests() {
  _strikes.clear(); _cooldown.clear(); _burst.clear(); _noAdminNotice.clear();
  _pendingRemoveAll.clear(); _classifierBudget.length = 0;
}
module.exports = {
  createStore, defaultStore, parseOrder, classifyOrderIntent, handleNatural,
  handleCommand, evaluateMessage, formatList, promptText, insultHeuristic,
  summarize, norm, _resetRuntimeForTests,
};
