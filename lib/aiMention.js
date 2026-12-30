/**
 * lib/aiMention.js
 * Responde cuando el usuario escribe "Esdeath" (u otro nombre del bot)
 * SIN prefijo, o menciona al bot con @.
 * Usa el mismo agente (conocimiento + ejecución de comandos).
 *
 * Mejoras 2026-10-30:
 * - Cooldown más corto + aviso en vez de tragar el mensaje en silencio
 * - Detección y strip del nombre más robustos
 * - Logs claros de cada fallo de provider
 *
 * v2.6.163: la IA de chat es iaChat/aiProvider con Alyacore (v2.6.180).
 * ChatGPT y freeAi de la cadena). askDeepseek ya trae su propio respaldo
 * (Pollinations solo de último respaldo).
 */

const { runEsdeathAgent } = require("./aiAgent");
const settings = require("../settings");

/** Memoria corta por chat+usuario (solo para saludo; el hilo real lo llevan los providers) */
const memory = new Map();

/**
 * Anti-spam: una sola respuesta en curso por bot+chat+usuario.
 * Si el usuario escribe otra vez mientras se piensa, se ignora en silencio
 * (antes mandaba "Un momento, aún estoy respondiendo…").
 * La clave incluye el bot: los sub-bots comparten proceso y antes se
 * bloqueaban entre sí con el mismo cooldown.
 */
const inFlight = new Set();
// v2.6.192 · Semáforo global de IA: sin límite, una ráfaga (grupo
// movido/reconexión) lanzaba decenas de cadenas Alyacore a la vez,
// todas lentas y con el «Pensando…» colgado minutos. Máx. N agentes
// a la vez en todo el proceso; el resto espera con tope y, si no
// entra, recibe un aviso claro en vez de quedar colgado.
const AI_MAX_CONCURRENT = Number(process.env.AI_MAX_CONCURRENT) || 6;
// v2.6.195 · Cola más corta y tope por chat: en un grupo de roleplay
// cada usuario lanzaba su «Pensando…» y todos esperaban en cola con
// el placeholder colgado. Máx. 2 agentes por chat a la vez; el resto
// espera SIN «Pensando…» (solo se manda al obtener hueco) y si la
// cola no avanza en 15 s se descarta con un solo aviso por chat/min.
const AI_QUEUE_WAIT_MS = Number(process.env.AI_QUEUE_WAIT_MS) || 15_000;
const AI_MAX_PER_CHAT = Number(process.env.AI_MAX_PER_CHAT) || 2;
let _aiRunning = 0;
const _aiWaiters = [];
const _aiRunningByChat = new Map();
function _chatRunning(chat) { return chat ? (_aiRunningByChat.get(chat) || 0) : 0; }
function _slotFree(chat) {
  return _aiRunning < AI_MAX_CONCURRENT && (!chat || _chatRunning(chat) < AI_MAX_PER_CHAT);
}
function _takeSlot(chat) {
  _aiRunning++;
  if (chat) _aiRunningByChat.set(chat, _chatRunning(chat) + 1);
}
function acquireAiSlot(waitMs = AI_QUEUE_WAIT_MS, chat = null) {
  if (_slotFree(chat)) { _takeSlot(chat); return Promise.resolve(true); }
  return new Promise((resolve) => {
    const waiter = { resolve, timer: null, chat };
    waiter.timer = setTimeout(() => {
      const i = _aiWaiters.indexOf(waiter);
      if (i >= 0) _aiWaiters.splice(i, 1);
      resolve(false);
    }, waitMs);
    _aiWaiters.push(waiter);
  });
}
function releaseAiSlot(chat = null) {
  _aiRunning = Math.max(0, _aiRunning - 1);
  if (chat) {
    const n = _chatRunning(chat) - 1;
    if (n > 0) _aiRunningByChat.set(chat, n); else _aiRunningByChat.delete(chat);
  }
  // Despierta al primer waiter que quepa (global y por chat).
  for (let i = 0; i < _aiWaiters.length; i++) {
    const w = _aiWaiters[i];
    if (_slotFree(w.chat)) {
      _aiWaiters.splice(i, 1);
      clearTimeout(w.timer);
      _takeSlot(w.chat);
      w.resolve(true);
      return;
    }
  }
}
// v2.6.195 · Un solo aviso de saturación por chat y minuto: una
// ráfaga no debe convertir el aviso en otro spam.
const _saturationNoticeAt = new Map();
function saturationNoticeDue(chat) {
  const now = Date.now();
  if (now - (_saturationNoticeAt.get(chat) || 0) < 60_000) return false;
  _saturationNoticeAt.set(chat, now);
  return true;
}
// v2.6.195 · Dedup por id de mensaje dentro de la IA (defensa en
// profundidad multi-bot: mismo mensaje visto por N sockets = una
// sola respuesta, aunque la ruta de entrada no reclame antes).
const _mentionSeen = require("./messageGuard").createClaim(10 * 60_000);
const THINKING_TEXT = "❄ Pensando…";
const THINK_DELAY_MS = Number(process.env.AI_THINK_DELAY_MS != null ? process.env.AI_THINK_DELAY_MS : 2000);
const COOLDOWN_MS = 0; // compat: exportado, ya no se usa

function normalize(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Nombres y alias con los que se puede invocar al bot. */
function botNameList(botName) {
  const base = normalize(botName || settings.bot?.name || "Esdeath");
  const list = [
    "esdeath",
    "esdeat",
    "esdeaz",
    "esdeah",
    "esdeatth",
    "esdeathbot",
    "bot esdeath",
    "es death",
    base,
  ];
  if (base && base !== "esdeath") list.push(base);
  return [...new Set(list.map(normalize).filter((n) => n && n.length >= 3))];
}

/**
 * Extrae mentionedJid de distintos tipos de mensaje (texto, imagen con caption, etc.).
 */
function extractMentions(msg) {
  const m = msg?.message;
  if (!m) return [];
  const ctx =
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo ||
    m.documentMessage?.contextInfo ||
    m.buttonsResponseMessage?.contextInfo ||
    m.listResponseMessage?.contextInfo ||
    m.templateButtonReplyMessage?.contextInfo ||
    null;
  const list = ctx?.mentionedJid;
  return Array.isArray(list) ? list : [];
}

/**
 * ¿El mensaje se dirige a Esdeath / al bot?
 */
function isBotMentioned(text, opts = {}) {
  const raw = String(text || "").trim();
  if (!raw) return false;

  const t = normalize(raw);

  // @mención al JID del bot
  const mentions = extractMentions(opts.msg);
  const botJid = String(opts.botJid || "");
  const botBare = botJid.split(":")[0].split("@")[0];
  if (botBare && mentions.length) {
    for (const j of mentions) {
      const bare = String(j).split(":")[0].split("@")[0];
      if (bare && bare === botBare) return true;
    }
  }

  const names = botNameList(opts.botName);

  // Empieza por el nombre: "Esdeath hola", "esdeath, busca stickers"
  for (const n of names) {
    const reStart = new RegExp("^\\s*" + escapeRe(n) + "(?:\\b|\\s|[,.:;¿?¡!]|$)");
    if (reStart.test(t)) return true;
  }

  // Vocativo en medio/final: "oye esdeath", "hola esdeath qué haces", "gracias esdeath"
  for (const n of names) {
    const reWord = new RegExp(
      "(?:^|[\\s,.:;¿?¡!\"'([\\{])" + escapeRe(n) + "(?:$|[\\s,.:;¿?¡!\"')\\]}])"
    );
    if (reWord.test(t)) return true;
  }

  // Frases típicas sin el nombre exacto al inicio: "hey bot", "oye bot"
  if (
    /(?:^|\s)(?:oye|hey|hola|buenas|eh)\s+(?:el\s+)?bot(?:\s|$|[,.:;¿?¡!])/i.test(t) &&
    /esdeath|bot/i.test(t)
  ) {
    return true;
  }

  return false;
}

/**
 * v2.6.98 · Respuesta de confirmación a un mensaje del bot: "sí" / "no" /
 * "dale" / "ok" respondiendo (citando) a un mensaje del bot. Antes un "sí"
 * solo no activaba la IA (isBotMentioned solo mira @menciones y el nombre),
 * así que las confirmaciones pendientes (guardar/borrar un plugin) se
 * quedaban esperando y caducaban a los 5 minutos: Jinn decía "sí" y no
 * pasaba nada. Solo vale si el mensaje cita un mensaje del bot
 * (participant == bot) o cita el texto de una confirmación del bot
 * ("¿Lo guardo?", "¿Confirmas?"), y el texto es solo una confirmación.
 */
const CONFIRM_REPLY_WORDS = /^(si|sip|claro|dale|va|hazlo|confirmo|confirmado|adelante|ok|vale|de acuerdo|por supuesto|no|cancela|cancelar|no lo hagas|mejor no|olvidalo)\b/;
function quotedTextOf(ci) {
  try {
    const qm = ci && ci.quotedMessage;
    if (!qm) return "";
    if (typeof qm.conversation === "string") return qm.conversation;
    if (qm.extendedTextMessage && typeof qm.extendedTextMessage.text === "string") return qm.extendedTextMessage.text;
    if (qm.imageMessage && typeof qm.imageMessage.caption === "string") return qm.imageMessage.caption;
    if (qm.videoMessage && typeof qm.videoMessage.caption === "string") return qm.videoMessage.caption;
    return "";
  } catch (_) { return ""; }
}
function isConfirmReply(msg, text, botJid) {
  try {
    const raw = String(text || "").trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!raw || raw.length > 60) return false;
    if (!CONFIRM_REPLY_WORDS.test(raw)) return false;
    const inner = msg?.message || {};
    for (const v of Object.values(inner)) {
      const ci = v && typeof v === "object" ? v.contextInfo : null;
      if (!ci || !ci.quotedMessage) continue;
      const qp = String(ci.participant || "");
      const botBare = String(botJid || "").split(":")[0].split("@")[0];
      if (botBare && qp && qp.split(":")[0].split("@")[0] === botBare) return true;
      // Respaldo: el citado es el texto de una confirmación del bot.
      const qt = quotedTextOf(ci);
      if (/¿lo guardo\?|¿confirmas\?|responde a este mensaje con/i.test(qt)) return true;
    }
    return false;
  } catch (_) { return false; }
}

/**
 * Quita el nombre del bot del mensaje para dejar la pregunta/orden.
 */
function stripBotName(text, botName) {
  let t = String(text || "").trim();
  if (!t) return "";

  const names = botNameList(botName);
  // Ordenar por longitud desc para que "esdeathbot" se quite antes que "esdeath"
  names.sort((a, b) => b.length - a.length);

  for (const n of names) {
    // Inicio: "Esdeath, hola" / "esdeath hola" / "Esdeath:" / "@Esdeath pon…"
    // v2.6.33 · Se acepta @ inicial (la forma más común de invocar en grupos)
    // y se exige límite de palabra tras el nombre: antes el alias "esdeat"
    // (prefijo de "esdeath") se comía 6 letras del segundo "esdeath" y
    // "Esdeath esdeath pon…" llegaba a la IA como "h pon despacito".
    const reStart = new RegExp(
      "^\\s*@?" + escapeRe(n) + "(?=\\s|[,.:;\\-–—!?¿¡]|$)" + "\\s*[,.:;\\-–—!?¿¡]*\\s*",
      "i"
    );
    // v2.6.33 · Repetir: "Esdeath esdeath pon…" quita los dos nombres, no
    // solo el primero (antes quedaba uno y el alias corrupto se comía el resto).
    while (reStart.test(t)) t = t.replace(reStart, "");

    // "oye/hey/hola/buenas/eh + nombre"
    const reVocative = new RegExp(
      "(?:^|\\s)(?:oye|hey|hola|buenas|eh|ola|buenos\\s+dias|buenas\\s+tardes|buenas\\s+noches)\\s+@?" +
        escapeRe(n) +
        "(?=\\s|[,.:;!?¿¡]|$)" +
        "\\s*[,.:;!?¿¡]*\\s*",
      "i"
    );
    t = t.replace(reVocative, " ");

    // Nombre suelto en medio/final (solo si queda texto suficiente alrededor)
    const reMid = new RegExp(
      "\\s+" + escapeRe(n) + "(?=\\s*[,.:;!?¿¡]*\\s*$)",
      "i"
    );
    t = t.replace(reMid, "");
  }

  // Limpiar restos de "oye/hey" huérfanos al inicio tras quitar el nombre
  t = t.replace(
    /^(?:oye|hey|hola|buenas|eh|ola)\s*[,.:;!?¿¡]*\s*/i,
    ""
  );

  return t.replace(/\s+/g, " ").trim();
}

function clearMemory(userKey) {
  if (userKey) memory.delete(userKey);
  else memory.clear();
}

/** Tiempo máximo por proveedor y disyuntor (configurables por .env). */
const PROVIDER_TIMEOUT_MS = Number(process.env.AI_PROVIDER_TIMEOUT_MS) || 60_000; // v2.6.192: la cadena ya trae presupuestos por proveedor
const FREEAI_TIMEOUT_MS = Number(process.env.AI_FREEAI_TIMEOUT_MS) || 45_000;
const BREAKER_FAILS = Number(process.env.AI_BREAKER_FAILS) || 3;
const BREAKER_MS = Number(process.env.AI_BREAKER_MS) || 2 * 60_000;
/** label -> { fails, until } */
const providerHealth = new Map();

function markProviderFailure(label) {
  const h = providerHealth.get(label) || { fails: 0, until: 0 };
  h.fails += 1;
  if (h.fails >= BREAKER_FAILS) h.until = Date.now() + BREAKER_MS;
  providerHealth.set(label, h);
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`tiempo agotado (${ms >= 1000 ? Math.round(ms / 1000) + "s" : ms + " ms"})`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Cadena de providers para la mención.
 * Cada askFn respeta (userId, message, opts) con systemOverride / agentMode.
 * Un solo motor (iaChat → aiProvider: cadena Alyacore);
 * la estructura de cadena se mantiene para tests (stub de provider).
 */
function buildAskChain() {
  const providers = [];

  const tryLoad = (label, loader) => {
    try {
      const fn = loader();
      if (typeof fn === "function") providers.push({ label, fn });
    } catch (e) {
      try {
        console.warn(`[aiMention] provider ${label} no disponible:`, e?.message || e);
      } catch (_) {}
    }
  };

  tryLoad("ia", () => require("./iaChat").askIa);

  return providers;
}

/**
 * askFn unificado: prueba providers en orden hasta que uno responda.
 */
function createChainedAskFn(chainOverride) {
  const chain = chainOverride || buildAskChain();
  if (!chain.length) return null;

  return async function chainedAsk(userId, message, opts = {}) {
    const errors = [];
    // Los proveedores que fallaron varias veces seguidas se saltan un rato (disyuntor):
    // antes CADA mensaje esperaba primero al proveedor caído. Si TODOS están en pausa, se prueban igual.
    const now = Date.now();
    const live = chain.filter((p) => ((providerHealth.get(p.label) || {}).until || 0) <= now);
    const order = live.length ? live : chain;
    if (live.length && live.length < chain.length) {
      try {
        const paused = chain.filter((p) => !live.includes(p)).map((p) => p.label).join(", ");
        console.warn(`[aiMention] proveedores en pausa (fallos seguidos): ${paused}`);
      } catch (_) {}
    }
    for (const { label, fn } of order) {
      try {
        const answer = await withTimeout(
          Promise.resolve().then(() => fn(userId, message, opts)),
          label === "freeAi" ? FREEAI_TIMEOUT_MS : PROVIDER_TIMEOUT_MS
        );
        const out = String(answer || "").trim();
        if (out) {
          providerHealth.delete(label); // respondió: borra su historial de fallos
          if (errors.length) {
            try {
              console.warn(
                `[aiMention] OK con ${label} tras fallos: ${errors.map((e) => e.label).join(" → ")}`
              );
            } catch (_) {}
          }
          return out;
        }
        errors.push({ label, err: "respuesta vacía" });
        markProviderFailure(label);
      } catch (err) {
        const msg = String(err?.message || err).slice(0, 180);
        errors.push({ label, err: msg });
        markProviderFailure(label);
        try {
          console.warn(`[aiMention] provider ${label} falló: ${msg}`);
        } catch (_) {}
      }
    }

    const detail = errors.map((e) => `${e.label}: ${e.err}`).join(" | ");
    throw new Error(
      errors.length
        ? `Ningún proveedor de IA respondió. ${detail}`
        : "No hay proveedores de IA disponibles."
    );
  };
}

function senderKeyOf(ctx) {
  // Identidad estable: número real si llegó como @lid (antes el mismo
  // usuario alternaba lid/número y cada identidad lanzaba su propio
  // «Pensando…»).
  const raw = String(ctx?.msg?.__senderPn || ctx?.sender || "anon");
  return raw.split(":")[0].split("@")[0] || "anon";
}

/** ¿Este mensaje activa la IA y es fresco? (sin efectos secundarios) */
function mentionPrecheck(ctx) {
  const text = String(ctx?.body || "").trim();
  if (!text || ctx?.msg?.__esdeathAgentExec) return false;
  const verdict = require("./messageGuard").replayVerdict(ctx.msg, {
    type: ctx.upsertType || "notify",
    openAt: ctx.sock?.__openAt || 0,
  });
  if (!verdict.execute) return false;
  const name = ctx.botName || settings.bot?.name || "Esdeath";
  const mentioned = isBotMentioned(text, { botName: name, botJid: ctx.botJid, msg: ctx.msg }) ||
    isConfirmReply(ctx.msg, text, ctx.botJid);
  if (!ctx.alwaysReply && !mentioned) return false;
  if (ctx.alwaysReply && !mentioned && !/[\p{L}\p{N}]/u.test(text)) return false;
  return true;
}

/**
 * @returns {Promise<boolean>} true si consumió el mensaje
 */
async function handleOnce(ctx) {
  const {
    sock,
    msg,
    from,
    sender,
    body,
    botJid,
    botName,
    prefix,
    isOwner,
    settings: settingsOverride,
    alwaysReply,
  } = ctx;

  const text = String(body || "").trim();
  if (!text) return false;
  if (msg?.__esdeathAgentExec) return false;

  // v2.6.116 · Guardia IA anti-cola: al reconectar, WhatsApp entrega los
  // mensajes que llegaron con el bot caído. La IA no responde mensajes de
  // antes de esta conexión ni con más de 120 s (los comandos tienen su
  // propia guardia en main.js; esto es defensa en profundidad en la IA).
  {
    // v2.6.192 · Mismo veredicto anti-replay que comandos (45 s y
    // marca de reconexión). Sin timestamp se deja pasar aquí porque
    // el handler principal ya lo descartó; esto es segunda línea.
    // v2.6.195 · Sin timestamp o type append también se descarta
    // aquí (antes sin ts pasaba y el type se forzaba a "notify").
    const verdict = require("./messageGuard").replayVerdict(msg, {
      type: ctx.upsertType || "notify",
      openAt: sock?.__openAt || 0,
    });
    if (!verdict.execute) return false;
  }

  const name = botName || settings.bot?.name || "Esdeath";
  // alwaysReply: chat privado → responde aunque no digan el nombre del bot.
  // v2.6.98 · Una confirmación respondiendo a un mensaje del bot ("sí" a la
  // vista previa de un plugin) también activa la IA: si no, la confirmación
  // pendiente nunca se ejecutaba.
  const mentioned = isBotMentioned(text, { botName: name, botJid, msg }) || isConfirmReply(msg, text, botJid);
  if (!alwaysReply && !mentioned) return false;
  // Privado sin nombre → solo charla (los comandos siguen con "!" o diciendo "Esdeath, …").
  const chatOnly = Boolean(alwaysReply && !mentioned);
  // v2.6.108 · Un signo suelto («!», «?», «…») no es conversación: silencio.
  if (chatOnly && !/[\p{L}\p{N}]/u.test(text)) return false;

  // Una sola respuesta en curso por bot+chat+usuario (silencioso si ya hay una)
  // v2.6.192 · Clave SIN bot: una sola IA en curso por chat+usuario
  // entre TODOS los bots del grupo (antes cada sub-bot lanzaba la
  // suya y salían varios «Pensando…» para la misma persona).
  const key = `${from}__${senderKeyOf(ctx)}`;

  // Mensaje "Pensando…": solo si la respuesta tarda más de THINK_DELAY_MS. Antes se mandaba SIEMPRE
  // y se borraba al ejecutar un comando, dejando "Se eliminó este mensaje" en el chat.
  // Al terminar se EDITA con la respuesta de la IA (si no hay texto, o la edición falla, se borra / se envía nuevo).
  // v2.6.191 · Pregunta de comunidad: aviso específico y techo total mayor
  // (120 s); el resto sigue en 90 s. El «Pensando…» ya avisa que tarda.
  const isCommunityCount = /comunidad/.test(normalize(text)) &&
    /\b(subs?|usuarios?|miembros?|seguidores?|cuantos?|cuantas?)\b/.test(normalize(text));
  const thinkingText = isCommunityCount
    ? "❄ Pensando… contando la comunidad, puede tardar un poco."
    : THINKING_TEXT;
  let thinkingKey = null;
  let thinkTimer = null;
  let thinkSend = null;
  // v2.6.195 · El «Pensando…» solo se arma al obtener hueco de IA:
  // quien espera en cola no deja placeholder colgado en el chat.
  const armThinking = () => {
    if (thinkTimer || thinkSend || thinkingKey) return;
    thinkTimer = setTimeout(() => {
      thinkTimer = null;
      thinkSend = Promise.resolve()
        .then(() => sock.sendMessage(from, { text: thinkingText }, { quoted: msg }))
        .then((sent) => { thinkingKey = sent?.key || null; })
        .catch(() => {});
    }, THINK_DELAY_MS);
  };
  // v2.6.192 · Ningún envío puede colgar el placeholder para siempre:
  // editar/borrar/enviar llevan tope de 10 s (un socket reconectando
  // dejaba el «Pensando…» eterno esperando el sendMessage).
  const SEND_TIMEOUT_MS = Number(process.env.AI_SEND_TIMEOUT_MS) || 10_000;
  const sendBounded = (content, opts) =>
    withTimeout(Promise.resolve().then(() => sock.sendMessage(from, content, opts)), SEND_TIMEOUT_MS);
  /** Cancela el temporizador o espera a que termine el envío en curso. */
  const settleThinking = async () => {
    if (thinkTimer) { clearTimeout(thinkTimer); thinkTimer = null; }
    if (thinkSend) {
      try { await withTimeout(thinkSend, SEND_TIMEOUT_MS); } catch (_) {}
      thinkSend = null;
    }
  };
  const clearThinking = async () => {
    await settleThinking();
    if (!thinkingKey) return;
    try { await sendBounded({ delete: thinkingKey }); } catch (_) {}
    thinkingKey = null;
  };
  /** Edita el "Pensando…" con el texto final. Si falla o se cuelga, borra y envía uno nuevo. */
  const replyOrEdit = async (out) => {
    await settleThinking();
    if (thinkingKey) {
      try {
        // Clave completa del mensaje propio: sin fromMe/remoteJid la
        // edición fallaba en silencio y el «Pensando…» quedaba fijo.
        const editKey = { ...thinkingKey, remoteJid: from, fromMe: true };
        await sendBounded({ text: out, edit: editKey });
        thinkingKey = null;
        return;
      } catch (e) {
        try { console.warn("[aiMention] edición del Pensando falló:", String(e?.message || e).slice(0, 120)); } catch (_) {}
      }
      try { await sendBounded({ delete: thinkingKey }); } catch (_) {}
      thinkingKey = null;
    }
    await sendBounded({ text: out }, { quoted: msg });
  };

  let question = stripBotName(text, name);
  // Si solo dijeron el nombre
  if (!question || question.length < 1) {
    question =
      "Hola, te mencionaron solo por tu nombre. Saluda en corto como Esdeath y ofrece ayuda (menciona que pueden usar !menu o seguir hablándote).";
  }

  const pref = prefix || settings.prefix || "!";
  const cfg = settingsOverride || settings;

  // Owner check ligero
  let ownerFlag = isOwner;
  if (ownerFlag === undefined) {
    try {
      const { claimsToBeOwner } = require("./esdeathPersonality");
      ownerFlag = claimsToBeOwner(question) ? "impostor" : false;
    } catch {
      ownerFlag = false;
    }
  }

  try {
    const askFn = createChainedAskFn();
    // v2.6.33 · userId UNIFICADO con la ruta !ia (sender__chat): antes la
    // mención usaba sender__chat__mention y se partían confirmaciones,
    // correcciones e historial entre las dos formas de invocar.
    const userId = `${sender || "anon"}__${from || "chat"}`;

    // v2.6.116 · Techo total de la IA: si el agente tarda más de 90 s
    // (proveedores caídos encadenando timeouts), se responde con un aviso
    // claro en vez de dejar el «Pensando…» colgado. La respuesta tardía
    // del agente se descarta para no duplicar mensajes.
    const AI_TOTAL_TIMEOUT_MS = Number(process.env.AI_TOTAL_TIMEOUT_MS) || (isCommunityCount ? 120_000 : 75_000); // v2.6.192: 90→75, la cadena ya corta antes
    // v2.6.195 · El techo total incluye la espera en cola (antes
    // cola 25 s + agente 75 s = «Pensando…» de hasta 100 s).
    const _deadline = Date.now() + AI_TOTAL_TIMEOUT_MS;
    const _slot = await acquireAiSlot(
      Math.max(0, Math.min(AI_QUEUE_WAIT_MS, _deadline - Date.now())), from);
    if (!_slot) {
      // Sin «Pensando…» enviado: un aviso por chat/min y el resto
      // en silencio, para no cambiar un spam por otro.
      if (saturationNoticeDue(from)) {
        await replyOrEdit("❄ Estoy atendiendo a mucha gente ahora mismo. Prueba de nuevo en unos segundos.");
      }
      return true;
    }
    armThinking();
    let _aiTimedOut = false;
    let result;
    try {
      result = await Promise.race([
      runEsdeathAgent({
        sock,
        msg,
        from,
        sender,
        text: question,
        userId,
        isOwner: ownerFlag,
        prefix: pref,
        settings: cfg,
        askFn,
        chatOnly,
      }).catch((e) => { if (_aiTimedOut) return null; throw e; }),
      new Promise((resolve) => setTimeout(() => {
        _aiTimedOut = true;
        resolve({ text: "⏳ Mi IA tardó demasiado en responder. Inténtalo de nuevo en un momento o usa un comando directo (*" + (pref || "!") + "menu*)." });
      }, Math.max(0, _deadline - Date.now()))),
      ]);
    } finally {
      releaseAiSlot(from);
    }

    if (result && result.text) {
      const out =
        String(result.text).length > 3800
          ? String(result.text).slice(0, 3800) + "…"
          : String(result.text);
      await replyOrEdit(out);
    } else if (result && result.handled && result.action) {
      // Solo ejecutó comando: el pipeline ya envió la respuesta
      await clearThinking();
    } else if (result && result.handled && !result.text && !result.action) {
      await replyOrEdit("❄ Estoy aquí. Dime qué necesitas o usa *!menu*.");
    } else {
      // El agente no reclamó el mensaje: fallback mínimo
      await replyOrEdit("❄ Te escucho. ¿Qué necesitas? También puedes usar *!menu*.");
    }
    return true;
  } catch (err) {
    const detail = String(err?.message || err).slice(0, 200);
    try {
      console.error("[aiMention] tryHandle error:", detail);
    } catch (_) {}
    try {
      // El detalle técnico (nombres de proveedores, URLs, códigos HTTP) va SOLO al log, nunca al chat.
      await replyOrEdit(
        err?.userMessage ||
        "❄ No pude responder ahora mismo. Prueba de nuevo en unos segundos o usa un comando directo (*" +
          (pref || "!") + "menu*)."
      );
    } catch (_) {}
    return true;
  }
}

/**
 * v2.6.195 · Un solo «Pensando…» por chat+usuario con coalescencia:
 * si el usuario sigue escribiendo (roleplay rápido) mientras la IA
 * responde, NO sale otro placeholder por mensaje: se guarda solo el
 * ÚLTIMO mensaje y se procesa al terminar, si aún es fresco (<30 s
 * por el veredicto anti-replay). Antes cada mensaje tras editar el
 * anterior lanzaba otro «Pensando…» y en grupo se acumulaban.
 */
const _pendingByUser = new Map();
async function tryHandle(ctx) {
  if (!mentionPrecheck(ctx)) return false;
  const msgId = ctx.msg?.key?.id;
  if (msgId && !_mentionSeen(`${ctx.from}|${msgId}`)) return true; // multi-bot: ya lo atiende otro socket
  const key = `${ctx.from}__${senderKeyOf(ctx)}`;
  if (inFlight.has(key)) {
    _pendingByUser.set(key, ctx); // coalesce: solo el último
    return true;
  }
  inFlight.add(key);
  try {
    let current = ctx;
    for (;;) {
      await handleOnce(current);
      const next = _pendingByUser.get(key);
      _pendingByUser.delete(key);
      if (!next || !mentionPrecheck(next)) break;
      current = next;
    }
  } finally {
    inFlight.delete(key);
    _pendingByUser.delete(key);
  }
  return true;
}

module.exports = {
  tryHandle,
  clearMemory,
  isBotMentioned,
  isConfirmReply,
  stripBotName,
  memory,
  PERSONALITY: "",
  // exportados para tests / depuración
  buildAskChain,
  createChainedAskFn,
  COOLDOWN_MS,
  __test: { providerHealth, markProviderFailure, acquireAiSlot, releaseAiSlot, aiStats: () => ({ running: _aiRunning, waiting: _aiWaiters.length }) },
};
