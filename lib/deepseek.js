// lib/deepseek.js
// Chat con DeepSeek vía ES-DEATH.API (https://apiowo.vercel.app/api/deepseek).
// Fallback: freeAi → alyacore legacy.
//
// Guardamos un historial local corto por usuario para simular hilo
// cuando el backend no mantiene sesión (o como respaldo del chatId).

const esdeath = require("./esdeath");
const MAX_HISTORY = 8; // pares user/assistant a recordar

/** userId → [{ role: 'user'|'assistant', content }] */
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

function checkDeepseekLimit(userId, sock, isMainBot = false) {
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
        `⏳ Espera *${wait}s* antes de volver a usar la IA.` +
        (premium ? "" : "\n> Los bots *premium* tienen cooldown más bajo."),
    };
  }

  if (lim.daily > 0 && entry.count >= lim.daily) {
    return {
      ok: false,
      reason:
        `🚫 Llegaste al límite diario de *${lim.daily}* mensajes con la IA.\n` +
        `> Se reinicia a las 00:00 UTC.\n` +
        `> Los bots *premium* no tienen este límite.`,
    };
  }

  return {
    ok: true,
    remaining: lim.daily > 0 ? lim.daily - entry.count : Infinity,
    limit: lim.daily,
    premium,
  };
}

function consumeDeepseekLimit(userId) {
  const entry = getUsage(userId);
  entry.count += 1;
  entry.lastAt = Date.now();
}

function deepseekUserId(sender, chatId) {
  return `${sender || "anon"}__${chatId || "global"}`;
}

function buildContextPrompt(history, message) {
  if (!history.length) return message;
  const lines = history.map((m) =>
    m.role === "user" ? `Usuario: ${m.content}` : `Asistente: ${m.content}`
  );
  lines.push(`Usuario: ${message}`);
  lines.push("Asistente:");
  return lines.join("\n");
}

async function askDeepseek(userId, message) {
  const trimmed = (message || "").trim();
  if (!trimmed) throw new Error("Escribe algo para preguntarle a DeepSeek.");

  const history = threads.get(userId) || [];
  let answer;

  // 1) ES-DEATH.API (principal)
  try {
    const session = threads.get(`${userId}__session`) || {};
    const body = { prompt: trimmed };
    if (session.chatId) {
      body.chatId = session.chatId;
      body.parentId = session.parentId;
    }
    const data = await esdeath.deepseekChat(body);
    answer = data.text || data.response || data.result;
    if (!answer) throw new Error("DeepSeek no devolvió texto");
    if (data.chatId || data.next?.chatId) {
      threads.set(`${userId}__session`, {
        chatId: data.next?.chatId || data.chatId,
        parentId: data.next?.parentId ?? data.parentId,
      });
    }
  } catch (esdErr) {
    // 2) freeAi
    try {
      const text = buildContextPrompt(history, trimmed);
      const { freeChat } = require("./freeAi");
      answer = await freeChat(text, {
        system: "Eres Esdeath. Tu único nombre es Esdeath. Fuiste creada por Jinn. " +
      "No eres ChatGPT, no eres GPT, no eres OpenAI, no eres Claude, no eres Gemini, no eres Qwen, no eres DeepSeek, no eres un modelo genérico. " +
      "Eres Esdeath, una inteligencia artificial del bot de WhatsApp Esdeath, desarrollada y creada por Jinn. " +
      "Cuando te pregunten quién eres, qué eres, tu nombre, tu identidad o quién te creó / programó / desarrolló, " +
      "responde SIEMPRE de forma clara y directa que eres Esdeath y que te creó Jinn. " +
      "Nunca digas que eres un asistente de OpenAI, Google, Alibaba ni menciones otras IAs como tu identidad real. " +
      "Responde siempre en español, de forma amable, clara y útil. " +
      "Si el usuario te saluda o pregunta por ti, preséntate como Esdeath, creada por Jinn.",
        model: "openai",
      });
    } catch (freeErr) {
      throw new Error(
        `No pude contactar DeepSeek.\n• Esdeath: ${String(esdErr.message).slice(0, 120)}\n• Libre: ${String(freeErr.message).slice(0, 100)}`
      );
    }
  }

  const next = [...history, { role: "user", content: trimmed }, { role: "assistant", content: String(answer) }];
  while (next.length > MAX_HISTORY * 2) next.shift();
  threads.set(userId, next);

  return String(answer).trim();
}

async function resetDeepseekSession(userId) {
  threads.delete(userId);
}

module.exports = {
  askDeepseek,
  resetDeepseekSession,
  deepseekUserId,
  checkDeepseekLimit,
  consumeDeepseekLimit,
  setPremiumChecker,
  isPremiumSock,
  LIMITS,
};
