// lib/dphn.js
//
// Chat con Dolphin (dphn.ai) vía esdeath-api (/api/dphn). Las cookies se
// configuran del lado del servidor (DPHN_COOKIES en esdeath-api) — el bot
// no manda ninguna cookie.
//
// Contrato:
//   POST /api/dphn { prompt | messages, model?, template? }
//   → { success, text, model, template, messages }
//
// A diferencia de DeepSeek/Qwen, esta API NO maneja el hilo con un chatId:
// hay que reenviar el historial completo (`messages`, incluyendo las
// respuestas previas del asistente) en cada request. Por eso acá se guarda
// el arreglo `messages` completo por userId en vez de un chatId/parentId.
//
// Límites (mismos que DeepSeek / !ia):
//   - Sub-bot normal: 40 mensajes/día + cooldown 20s
//   - Premium / bot principal: ilimitado + cooldown 5s

const esdeath = require("./esdeath");

const MAX_HISTORY_MESSAGES = 20; // evita mandar un historial infinito

/** Guarda el historial de mensajes por userId para continuar la conversación de !dphn / !p. */
const threads = new Map();

/** Uso diario: key = `${day}__${userId}` → { count, lastAt } */
const usage = new Map();

const LIMITS = {
  // Sin límites (igual que bot principal). Premium mantiene beneficios en economía/gacha.
  normal:  { daily: 0, cooldownMs: 0 },
  premium: { daily: 0, cooldownMs: 0 },
};

let _premiumChecker = null;
function setPremiumChecker(fn) {
  _premiumChecker = typeof fn === "function" ? fn : null;
}
function isPremiumSock(sock) {
  try {
    return Boolean(_premiumChecker && _premiumChecker(sock));
  } catch {
    return false;
  }
}

function dayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getUsage(userId) {
  const key = `${dayKey()}__${userId}`;
  let entry = usage.get(key);
  if (!entry) {
    entry = { count: 0, lastAt: 0 };
    usage.set(key, entry);
  }
  return entry;
}

/**
 * Comprueba si el usuario puede usar Dolphin en este socket.
 * Mismos números que DeepSeek.
 */
function checkDphnLimit(userId, sock, isMainBot = false) {
  // Sin límites: todos como bot principal.
  return { ok: true, remaining: Infinity, limit: 0, premium: true };

  const premium = isMainBot || isPremiumSock(sock);
  const lim = premium ? LIMITS.premium : LIMITS.normal;
  const entry = getUsage(userId);

  const now = Date.now();
  if (entry.lastAt && now - entry.lastAt < lim.cooldownMs) {
    const wait = Math.ceil((lim.cooldownMs - (now - entry.lastAt)) / 1000);
    return {
      ok: false,
      reason:
        `⏳ Espera *${wait}s* antes de volver a usar Dolphin.` +
        (premium ? "" : "\n> Los bots *premium* tienen cooldown más bajo."),
    };
  }

  if (lim.daily > 0 && entry.count >= lim.daily) {
    return {
      ok: false,
      reason:
        `🚫 Límite diario de Dolphin alcanzado (*${lim.daily}* mensajes).\n` +
        `> En un bot *premium* es *ilimitado*.\n> O espera a mañana.`,
    };
  }

  return {
    ok: true,
    remaining: lim.daily > 0 ? lim.daily - entry.count : Infinity,
    limit: lim.daily > 0 ? lim.daily : 0,
    premium,
  };
}

function consumeDphnLimit(userId) {
  const entry = getUsage(userId);
  entry.count += 1;
  entry.lastAt = Date.now();
}

/** Genera un userId estable por chat+remitente (aísla el hilo de conversación). */
function dphnUserId(sender, chatId) {
  return `${sender || "anon"}__${chatId || "global"}`;
}

/**
 * Chatea con Dolphin, continuando el hilo previo de ese userId si existe.
 * @param {string} userId - Identificador de sesión (ver dphnUserId).
 * @param {string} message - Pregunta/mensaje del usuario.
 * @param {{ template?: string, model?: string }} [opts]
 * @returns {Promise<string>} Respuesta de texto.
 */
async function askDphn(userId, message, opts = {}) {
  const trimmed = (message || "").trim();
  if (!trimmed) throw new Error("Escribe algo para preguntarle a Dolphin.");

  const history = threads.get(userId) || [];
  const messages = [...history, { role: "user", content: trimmed }];

  let answer;
  try {
    const body = { messages };
    if (opts.template) body.template = opts.template;
    if (opts.model) body.model = opts.model;
    const data = await esdeath.dphnChat(body);
    answer = data.text;
    if (!answer) throw new Error("Dolphin no devolvió texto en la respuesta.");
  } catch (_) {
    const { freeChat } = require("./freeAi");
    const ctx = messages
      .slice(-6)
      .map((m) => `${m.role === "user" ? "Usuario" : "Asistente"}: ${m.content}`)
      .join("\n");
    answer = await freeChat(ctx, {
      system:
        "Eres Esdeath. Tu único nombre es Esdeath. Fuiste creada por Jinn. " +
        "No eres Dolphin, no eres ChatGPT, no eres GPT, no eres OpenAI, no eres Claude, no eres Gemini, no eres Qwen, no eres DeepSeek, no eres un modelo genérico. " +
        "Eres Esdeath, una inteligencia artificial del bot de WhatsApp Esdeath, desarrollada y creada por Jinn. " +
        "Cuando te pregunten quién eres, qué eres, tu nombre, tu identidad o quién te creó / programó / desarrolló, " +
        "responde SIEMPRE de forma clara y directa que eres Esdeath y que te creó Jinn. " +
        "Nunca digas que eres un asistente de OpenAI, Google, Alibaba ni menciones otras IAs como tu identidad real. " +
        "Responde siempre en español, de forma amable, clara y útil. " +
        "Si el usuario te saluda o pregunta por ti, preséntate como Esdeath, creada por Jinn.",
      model: "openai",
    });
  }

  const updatedHistory = [...messages, { role: "assistant", content: answer }].slice(-MAX_HISTORY_MESSAGES);
  threads.set(userId, updatedHistory);

  return String(answer).trim();
}

/** "Resetea" la conversación: olvida el historial guardado. */
async function resetDphnSession(userId) {
  threads.delete(userId);
}

module.exports = {
  askDphn,
  resetDphnSession,
  dphnUserId,
  checkDphnLimit,
  consumeDphnLimit,
  setPremiumChecker,
  isPremiumSock,
  LIMITS,
};
