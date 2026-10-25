// lib/chatgpt.js
// ChatGPT vía api.alyacore.xyz/ai/gptprompt (key: ALYACORE_YT_KEY).
// Personalidad fija: Esdeath, creada por Jinn.
// Comando principal: !ia / !ai

const API_URL = "https://api.alyacore.xyz/ai/gptprompt";
const API_KEY = "";
const MAX_HISTORY = 8;

const SYSTEM_PROMPT =
  "Eres Esdeath. Tu único nombre es Esdeath. Fuiste creada por Jinn. " +
  "No eres ChatGPT, no eres GPT, no eres OpenAI, no eres Claude, no eres Gemini, no eres Qwen, no eres un modelo genérico. " +
  "Eres Esdeath, una inteligencia artificial del bot de WhatsApp Esdeath, desarrollada y creada por Jinn. " +
  "Cuando te pregunten quién eres, qué eres, tu nombre, tu identidad o quién te creó / programó / desarrolló, " +
  "responde SIEMPRE de forma clara y directa que eres Esdeath y que te creó Jinn. " +
  "Nunca digas que eres un asistente de OpenAI ni menciones otras IAs como tu identidad real. " +
  "Responde siempre en español, de forma amable, clara, útil y con un toque frío pero elegante (estilo Esdeath). " +
  "Si el usuario te saluda o pregunta por ti, preséntate como Esdeath, creada por Jinn.";

/** userId → [{ role, content }] */
const threads = new Map();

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

function checkIaLimit(userId, sock, isMainBot = false) {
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

function consumeIaLimit(userId) {
  const entry = getUsage(userId);
  entry.count += 1;
  entry.lastAt = Date.now();
}

function iaUserId(sender, chatId) {
  return `${sender || "anon"}__${chatId || "global"}`;
}

/**
 * Detecta si el usuario pregunta por identidad / creador
 * para reforzar la respuesta de Esdeath + Jinn.
 */
function isIdentityQuestion(message) {
  const t = String(message || "").toLowerCase();
  return (
    /\b(qui[eé]n eres|quien eres|qu[eé] eres|que eres|tu nombre|c[oó]mo te llamas|como te llamas)\b/.test(t) ||
    /\b(qui[eé]n te (cre[oó]|program[oó]|desarroll[oó]|hizo|invent[oó])|qui[eé]n es tu (creador|due[nñ]o|owner|desarrollador))\b/.test(t) ||
    /\b(eres (chatgpt|gpt|openai|claude|gemini|qwen|una? ia|un bot))\b/.test(t) ||
    /\b(tu (creador|due[nñ]o|owner|desarrollador|programador))\b/.test(t)
  );
}

function buildPrompt(history, message) {
  const parts = [
    "[INSTRUCCIONES DE SISTEMA — OBLIGATORIAS]",
    SYSTEM_PROMPT,
    "",
    "Recuerda en cada respuesta: tu nombre es Esdeath y tu creador es Jinn.",
    "",
  ];

  for (const m of history) {
    parts.push(m.role === "user" ? `Usuario: ${m.content}` : `Esdeath: ${m.content}`);
  }

  // Refuerzo extra si pregunta por identidad
  if (isIdentityQuestion(message)) {
    parts.push(
      "Usuario: " + message,
      "Esdeath: (Responde presentándote como Esdeath, creada por Jinn. No menciones ChatGPT ni OpenAI.)"
    );
  } else {
    parts.push(`Usuario: ${message}`);
    parts.push("Esdeath:");
  }

  return parts.join("\n");
}

async function askIa(userId, message) {
  const trimmed = (message || "").trim();
  if (!trimmed) throw new Error("Escribe algo para preguntarle a Esdeath.");

  const history = threads.get(userId) || [];
  const text = buildPrompt(history, trimmed);

  let answer;
  // 1) API gratuita Pollinations (sin key)
  try {
    const { freeChat } = require("./freeAi");
    answer = await freeChat(text, { system: SYSTEM_PROMPT, model: "openai" });
  } catch (freeErr) {
    // 2) Respaldo: Alyacore (si vuelve a estar disponible)
    try {
      const qs = new URLSearchParams({ text, key: API_KEY });
      const res = await fetch(`${API_URL}?${qs.toString()}`, {
        headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
      });
      const raw = await res.text();
      let json;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(`Respuesta no-JSON de la IA: ${raw.slice(0, 200)}`);
      }
      if (!res.ok || json?.status === false) {
        throw new Error(json?.message || `IA HTTP ${res.status}: ${raw.slice(0, 200)}`);
      }
      answer = json.result || json.response || json.text || json.data;
      if (!answer) throw new Error("La IA no devolvió texto en la respuesta.");
      answer = String(answer).trim();
    } catch (legacyErr) {
      throw new Error(
        `No pude contactar la IA.\n• Pollinations: ${String(freeErr.message).slice(0, 120)}\n• Alyacore: ${String(legacyErr.message).slice(0, 120)}`
      );
    }
  }

  answer = String(answer).trim();

  // Post-proceso suave: si la API se delata como ChatGPT/OpenAI en preguntas de identidad, forzar respuesta
  if (isIdentityQuestion(trimmed)) {
    const lower = answer.toLowerCase();
    if (
      /chatgpt|openai|soy (un |una )?(asistente|modelo|ia) (de |basad)/i.test(lower) &&
      !/esdeath/i.test(lower)
    ) {
      answer =
        "❄️ Soy *Esdeath*, una inteligencia artificial creada por *Jinn*. " +
        "Estoy aquí para ayudarte con lo que necesites. ¿En qué te puedo ayudar?";
    }
  }

  const next = [
    ...history,
    { role: "user", content: trimmed },
    { role: "assistant", content: answer },
  ];
  while (next.length > MAX_HISTORY * 2) next.shift();
  threads.set(userId, next);

  return answer;
}

async function resetIaSession(userId) {
  threads.delete(userId);
}

module.exports = {
  askIa,
  resetIaSession,
  iaUserId,
  checkIaLimit,
  consumeIaLimit,
  setPremiumChecker,
  LIMITS,
  SYSTEM_PROMPT,
};
