// ── games.js ─────────────────────────────────────────────────────────────────
// Minijuegos de Esdeath-bot: ahorcado, tic-tac-toe, adivina el número,
// trivia y adivina el personaje (anime).
//
// Sigue el mismo patrón que economy.js/cmdMath+checkMathAnswer: estado en
// memoria por clave "chat:sender" (o solo "chat" para juegos de todo el
// grupo, como tic-tac-toe), con timeout de auto-cancelación, y un checker
// que se llama desde el listener central de mensajes en main.js ANTES del
// switch de comandos (para que responder con solo texto/letra funcione sin
// prefijo).

const { logError } = require("./logger");
const { Chess } = require("chess.js");
const fruitGame = require("./lib/fruitGame");
const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));

// ── Recompensas ──────────────────────────────────────────────────────────────
const HANGMAN_REWARD = [300, 700];
const GUESSNUMBER_REWARD = [200, 500];
const TRIVIA_REWARD = [250, 600];
const GUESSCHAR_REWARD = [400, 900];
const TTT_REWARD = 500; // solo al ganador
const CHESS_REWARD = 800; // solo al ganador humano (el bot nunca cobra)
const C4_REWARD = 500;
const MEMORY_REWARD = [80, 150];

function randReward([min, max]) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function fmt(n) {
  return Number(n || 0).toLocaleString("es-ES");
}

// ── Guard anti-ambigüedad ────────────────────────────────────────────────────
// !ttt, !adivina y !trivia esperan todos una respuesta de solo dígitos
// (1-9). Si dos de estos corrieran a la vez en el mismo chat, un mensaje
// como "5" sería ambiguo: el checker maestro solo lo consumiría en el
// primero que pruebe, dejando el otro juego "sordo" hasta que expire su
// timeout. Para evitar esa confusión silenciosa, solo se permite UN juego
// "numérico" activo por chat a la vez (el ahorcado y adivina-personaje no
// cuentan: usan letras/palabras, no chocan con estos).
function numericGameActiveIn(from) {
  if (pendingTTT[from]) return "tic-tac-toe";
  if (pendingGuessNumber[from]) return "adivina el número";
  if (pendingTrivia[from]) return "trivia";
  return null;
}

// ── Identidad de jugador (v2.6.106) ───────────────────────────────────────
// En privado, la mención del rival puede guardarse como JID de teléfono
// (@s.whatsapp.net) mientras sus mensajes llegan como @lid (o al revés):
// la comparación exacta `players.includes(sender)` fallaba y el bot le
// respondía a un jugador pero al otro no (caso Nicol en tic-tac-toe).
// Se aceptan los alias del mensaje (__senderPn, participantPn/Alt,
// remoteJidAlt) y el mapeo LID→PN de Baileys.
function normGameJid(jid) {
  return String(jid || "").replace(/:[0-9]+@/, "@");
}

function senderAliasSet(msg, sender) {
  const set = new Set();
  const add = (j) => { if (j) set.add(normGameJid(j)); };
  add(sender);
  add(msg?.__senderPn);
  add(msg?.key?.participantPn);
  add(msg?.key?.participantAlt);
  add(msg?.key?.remoteJidAlt);
  return set;
}

async function isSamePlayer(sock, msg, sender, playerJid) {
  if (!playerJid) return false;
  const aliases = senderAliasSet(msg, sender);
  const p = normGameJid(playerJid);
  if (aliases.has(p)) return true;
  try {
    const map = sock?.signalRepository?.lidMapping;
    if (p.endsWith("@lid")) {
      const pn = await map?.getPNForLID?.(p);
      if (pn && aliases.has(normGameJid(pn))) return true;
    }
    if (normGameJid(sender).endsWith("@lid")) {
      const pn = await map?.getPNForLID?.(normGameJid(sender));
      if (pn && normGameJid(pn) === p) return true;
    }
  } catch {}
  return false;
}

/** Devuelve el JID guardado del jugador que envió el mensaje, o null. */
async function resolveGamePlayer(sock, msg, sender, players) {
  for (const p of players || []) {
    if (p && (await isSamePlayer(sock, msg, sender, p))) return p;
  }
  return null;
}

/**
 * Busca en un mapa de partidas por jugador (clave `${chat}:${jid}`) la del
 * remitente aceptando sus alias @lid/@s.whatsapp.net. Devuelve [clave, estado].
 */
async function findPlayerGame(sock, msg, sender, from, map, getPlayer) {
  const entries = map instanceof Map ? [...map.entries()] : Object.entries(map);
  for (const [key, state] of entries) {
    if (!key.startsWith(`${from}:`)) continue;
    const player = getPlayer(state, key);
    if (player && (await isSamePlayer(sock, msg, sender, player))) return [key, state];
  }
  return [null, null];
}

// ══════════════════════════════════════════════════════════════════════════
// AHORCADO (!ahorcado / !hangman)
// ══════════════════════════════════════════════════════════════════════════
const HANGMAN_WORDS = [
  { word: "GOJO", hint: "Hechicero más fuerte de Jujutsu Kaisen" },
  { word: "PIRATA", hint: "Lo que quiere ser Luffy" },
  { word: "CHAKRA", hint: "Energía que usan los ninjas de Naruto" },
  { word: "TITAN", hint: "Gigante que ataca murallas" },
  { word: "ESPADA", hint: "Arma de Zoro o Kirito" },
  { word: "DEMONIO", hint: "Enemigo de los cazadores en Demon Slayer" },
  { word: "SAIYAN", hint: "Raza guerrera de Dragon Ball" },
  { word: "HECHICERO", hint: "Usuario de energía maldita" },
  { word: "MAZMORRA", hint: "Lugar peligroso lleno de monstruos" },
  { word: "PORTAL", hint: "Puerta a otro mundo" },
  { word: "DRAGON", hint: "Criatura mítica que escupe fuego" },
  { word: "SAMURAI", hint: "Guerrero japonés con katana" },
  { word: "NINJA", hint: "Guerrero sigiloso de las sombras" },
  { word: "ROBOT", hint: "Máquina con inteligencia artificial" },
  { word: "VAMPIRO", hint: "Criatura que bebe sangre" },
];

const HANGMAN_STAGES = [
  "```\n +---+\n |   |\n     |\n     |\n     |\n     |\n=========```",
  "```\n +---+\n |   |\n O   |\n     |\n     |\n     |\n=========```",
  "```\n +---+\n |   |\n O   |\n |   |\n     |\n     |\n=========```",
  "```\n +---+\n |   |\n O   |\n/|   |\n     |\n     |\n=========```",
  "```\n +---+\n |   |\n O   |\n/|\\  |\n     |\n     |\n=========```",
  "```\n +---+\n |   |\n O   |\n/|\\  |\n/    |\n     |\n=========```",
  "```\n +---+\n |   |\n O   |\n/|\\  |\n/ \\  |\n     |\n=========```", // ahorcado completo = pierde
];
const HANGMAN_MAX_FAILS = HANGMAN_STAGES.length - 1;

const pendingHangman = {}; // key: chat -> { word, hint, guessed:Set, fails, timer }

function renderHangmanWord(word, guessed) {
  return word
    .split("")
    .map((ch) => (guessed.has(ch) ? ch : "_"))
    .join(" ");
}

async function cmdHangman(sock, from, msg) {
  if (pendingHangman[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay un ahorcado en curso en este chat. Usa *!ahorcadostop* para cancelarlo." }, { quoted: msg });
  }

  const pick = HANGMAN_WORDS[Math.floor(Math.random() * HANGMAN_WORDS.length)];
  const word = pick.word.toUpperCase();
  const state = { word, hint: pick.hint, guessed: new Set(), fails: 0 };

  state.timer = setTimeout(() => {
    if (pendingHangman[from]) {
      delete pendingHangman[from];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo. La palabra era *${word}*.` }).catch(() => {});
    }
  }, 3 * 60 * 1000);

  pendingHangman[from] = state;

  await sock.sendMessage(from, {
    text:
      `🎯 *¡AHORCADO!*\n\n` +
      `${HANGMAN_STAGES[0]}\n` +
      `Palabra: \`${renderHangmanWord(word, state.guessed)}\`\n` +
      `💡 Pista: _${pick.hint}_\n\n` +
      `Escribe una *letra* para adivinar, o la *palabra completa*.\n` +
      `⏳ Tienes 3 minutos. Usa *!ahorcadostop* para cancelar.`,
  }, { quoted: msg });
}

async function cmdHangmanStop(sock, from, msg) {
  const state = pendingHangman[from];
  if (!state) {
    return sock.sendMessage(from, { text: "No hay ningún ahorcado activo en este chat." }, { quoted: msg });
  }
  clearTimeout(state.timer);
  delete pendingHangman[from];
  await sock.sendMessage(from, { text: `🛑 Ahorcado cancelado. La palabra era *${state.word}*.` }, { quoted: msg });
}

// Se llama desde el listener central por cada mensaje normal (no-comando).
// Devuelve true si el mensaje fue consumido por el ahorcado en curso.
async function checkHangmanAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingHangman[from];
  if (!state) return false;

  const trimmed = (body || "").trim().toUpperCase();
  if (!trimmed || !/^[A-ZÑ]+$/.test(trimmed)) return false;

  // Palabra completa
  if (trimmed.length > 1) {
    if (trimmed === state.word) {
      clearTimeout(state.timer);
      delete pendingHangman[from];
      const reward = randReward(HANGMAN_REWARD);
      grantCoins(economy, sender, reward);
      recordWin(economy, sender, "hangman");
      await sock.sendMessage(from, {
        text: `🎉 *¡@${sender.split("@")[0]} adivinó la palabra completa!* Era *${state.word}*.\n💰 +${fmt(reward)} coins`,
        mentions: [sender],
      }, { quoted: msg });
      return true;
    }
    // Intento de palabra completa incorrecto: cuenta como 1 fallo, sin cortar el juego para otros.
    state.fails++;
  } else {
    const letter = trimmed;
    if (state.guessed.has(letter)) return true; // ya la habían dicho, ignora silenciosamente
    state.guessed.add(letter);
    if (!state.word.includes(letter)) state.fails++;
  }

  if (state.fails >= HANGMAN_MAX_FAILS) {
    clearTimeout(state.timer);
    delete pendingHangman[from];
    await sock.sendMessage(from, {
      text: `${HANGMAN_STAGES[HANGMAN_MAX_FAILS]}\n💀 *¡Ahorcado!* Nadie logró adivinar. La palabra era *${state.word}*.`,
    }, { quoted: msg });
    return true;
  }

  const revealed = renderHangmanWord(state.word, state.guessed);
  if (!revealed.includes("_")) {
    clearTimeout(state.timer);
    delete pendingHangman[from];
    const reward = randReward(HANGMAN_REWARD);
    grantCoins(economy, sender, reward);
    recordWin(economy, sender, "hangman");
    await sock.sendMessage(from, {
      text: `🎉 *¡@${sender.split("@")[0]} completó la palabra!* Era *${state.word}*.\n💰 +${fmt(reward)} coins`,
      mentions: [sender],
    }, { quoted: msg });
    return true;
  }

  await sock.sendMessage(from, {
    text:
      `${HANGMAN_STAGES[state.fails]}\n` +
      `Palabra: \`${revealed}\`\n` +
      `💡 Pista: _${state.hint}_\n` +
      `❌ Fallos: ${state.fails}/${HANGMAN_MAX_FAILS}`,
  }, { quoted: msg });
  return true;
}

// ══════════════════════════════════════════════════════════════════════════
// TIC-TAC-TOE (!ttt @rival)
// ══════════════════════════════════════════════════════════════════════════
const pendingTTT = {}; // key: chat -> { board:Array(9), players:[p1,p2], turn, timer }

function renderBoard(board) {
  const cell = (i) => (board[i] === null ? String(i + 1) : board[i]);
  return (
    `${cell(0)} │ ${cell(1)} │ ${cell(2)}\n` +
    `──┼───┼──\n` +
    `${cell(3)} │ ${cell(4)} │ ${cell(5)}\n` +
    `──┼───┼──\n` +
    `${cell(6)} │ ${cell(7)} │ ${cell(8)}`
  );
}

const TTT_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function tttWinner(board) {
  for (const [a, b, c] of TTT_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  if (board.every((c) => c !== null)) return "draw";
  return null;
}

async function cmdTTT(sock, from, sender, msg, mentionedJid) {
  if (pendingTTT[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay una partida de tic-tac-toe en curso en este chat." }, { quoted: msg });
  }
  const busyWith = numericGameActiveIn(from);
  if (busyWith) {
    return sock.sendMessage(from, { text: `⚠️ Ya hay una partida de *${busyWith}* en curso en este chat. Espera a que termine.` }, { quoted: msg });
  }
  if (!mentionedJid) {
    return sock.sendMessage(from, { text: "Uso: *!ttt @usuario* — menciona a tu rival." }, { quoted: msg });
  }
  if (await isSamePlayer(sock, msg, sender, mentionedJid)) {
    return sock.sendMessage(from, { text: "No puedes jugar contra ti mismo 😅" }, { quoted: msg });
  }

  const state = {
    board: Array(9).fill(null),
    players: [sender, mentionedJid], // sender = "❌", mentionedJid = "⭕"
    turn: sender,
  };
  state.timer = setTimeout(() => {
    if (pendingTTT[from]) {
      delete pendingTTT[from];
      sock.sendMessage(from, { text: "⌛ Partida de tic-tac-toe cancelada por inactividad." }).catch(() => {});
    }
  }, 5 * 60 * 1000);

  pendingTTT[from] = state;

  await sock.sendMessage(from, {
    text:
      `⭕❌ *¡TIC-TAC-TOE!*\n\n` +
      `${renderBoard(state.board)}\n\n` +
      `❌ @${sender.split("@")[0]}  vs  ⭕ @${mentionedJid.split("@")[0]}\n` +
      `Turno de: ❌ @${sender.split("@")[0]}\n\n` +
      `Responde con el *número* de la casilla (1-9).`,
    mentions: [sender, mentionedJid],
  }, { quoted: msg });
}

async function checkTTTAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingTTT[from];
  if (!state) return false;
  const me = await resolveGamePlayer(sock, msg, sender, state.players);
  if (!me) return false;
  if (state.turn !== me) return false;

  const trimmed = (body || "").trim();
  if (!/^[1-9]$/.test(trimmed)) return false;

  const idx = parseInt(trimmed, 10) - 1;
  if (state.board[idx] !== null) {
    await sock.sendMessage(from, { text: "❌ Esa casilla ya está ocupada." }, { quoted: msg });
    return true;
  }

  const symbol = me === state.players[0] ? "❌" : "⭕";
  state.board[idx] = symbol;

  const winnerSymbol = tttWinner(state.board);
  if (winnerSymbol) {
    clearTimeout(state.timer);
    delete pendingTTT[from];
    if (winnerSymbol === "draw") {
      await sock.sendMessage(from, { text: `${renderBoard(state.board)}\n\n🤝 *¡Empate!*` }, { quoted: msg });
    } else {
      const winnerJid = winnerSymbol === "❌" ? state.players[0] : state.players[1];
      grantCoins(economy, winnerJid, TTT_REWARD);
      recordWin(economy, winnerJid, "ttt");
      await sock.sendMessage(from, {
        text: `${renderBoard(state.board)}\n\n🏆 *¡Ganó @${winnerJid.split("@")[0]}!* 💰 +${fmt(TTT_REWARD)} coins`,
        mentions: [winnerJid],
      }, { quoted: msg });
    }
    return true;
  }

  state.turn = state.players.find((p) => p !== me);
  const turnSymbol = state.turn === state.players[0] ? "❌" : "⭕";
  await sock.sendMessage(from, {
    text: `${renderBoard(state.board)}\n\nTurno de: ${turnSymbol} @${state.turn.split("@")[0]}`,
    mentions: [state.turn],
  }, { quoted: msg });
  return true;
}

async function cmdTTTStop(sock, from, sender, msg) {
  const state = pendingTTT[from];
  if (!state) return sock.sendMessage(from, { text: "No hay ninguna partida de tic-tac-toe activa." }, { quoted: msg });
  if (!(await resolveGamePlayer(sock, msg, sender, state.players))) {
    return sock.sendMessage(from, { text: "Solo los jugadores de la partida pueden cancelarla." }, { quoted: msg });
  }
  clearTimeout(state.timer);
  delete pendingTTT[from];
  await sock.sendMessage(from, { text: "🛑 Partida de tic-tac-toe cancelada." }, { quoted: msg });
}

// ══════════════════════════════════════════════════════════════════════════
// ADIVINA EL NÚMERO (!adivina [max])
// ══════════════════════════════════════════════════════════════════════════
const pendingGuessNumber = {}; // key: chat -> { number, max, attempts, timer }

async function cmdGuessNumber(sock, from, msg, maxArg) {
  if (pendingGuessNumber[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay un número por adivinar en este chat." }, { quoted: msg });
  }
  const busyWith = numericGameActiveIn(from);
  if (busyWith) {
    return sock.sendMessage(from, { text: `⚠️ Ya hay una partida de *${busyWith}* en curso en este chat. Espera a que termine.` }, { quoted: msg });
  }
  let max = parseInt(maxArg, 10);
  if (!Number.isFinite(max) || max < 10) max = 100;
  if (max > 1000) max = 1000;

  const number = Math.floor(Math.random() * max) + 1;
  const state = { number, max, attempts: 0 };
  state.timer = setTimeout(() => {
    if (pendingGuessNumber[from]) {
      delete pendingGuessNumber[from];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo. El número era *${number}*.` }).catch(() => {});
    }
  }, 2 * 60 * 1000);

  pendingGuessNumber[from] = state;

  await sock.sendMessage(from, {
    text:
      `🔢 *¡ADIVINA EL NÚMERO!*\n\n` +
      `Pensé un número entre *1 y ${max}*.\n` +
      `Escribe tu intento (solo el número). ¡Todos en el chat pueden participar!\n` +
      `⏳ Tienes 2 minutos.`,
  }, { quoted: msg });
}

async function checkGuessNumberAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingGuessNumber[from];
  if (!state) return false;

  const trimmed = (body || "").trim();
  if (!/^\d+$/.test(trimmed)) return false;

  const guess = parseInt(trimmed, 10);
  if (guess < 1 || guess > state.max) return false; // fuera de rango: probablemente no es un intento

  state.attempts++;

  if (guess === state.number) {
    clearTimeout(state.timer);
    delete pendingGuessNumber[from];
    const reward = randReward(GUESSNUMBER_REWARD);
    grantCoins(economy, sender, reward);
    recordWin(economy, sender, "guessnumber");
    await sock.sendMessage(from, {
      text: `🎉 *¡@${sender.split("@")[0]} adivinó!* El número era *${state.number}* (en ${state.attempts} intentos totales).\n💰 +${fmt(reward)} coins`,
      mentions: [sender],
    }, { quoted: msg });
    return true;
  }

  // Pista de dirección + "qué tan cerca" según la distancia relativa al rango.
  const direction = guess < state.number ? "📈 Más alto" : "📉 Más bajo";
  const distance = Math.abs(guess - state.number);
  const closeness = distance / state.max; // 0 = exacto, más cerca de 1 = lejísimos
  let heat;
  if (closeness <= 0.02) heat = "🔥🔥🔥 ¡Ardiendo, casi lo tienes!";
  else if (closeness <= 0.05) heat = "🔥🔥 Muy caliente";
  else if (closeness <= 0.1) heat = "🔥 Caliente";
  else if (closeness <= 0.25) heat = "🌤️ Tibio";
  else heat = "🧊 Frío";
  await sock.sendMessage(from, { text: `${direction}\n${heat}` }, { quoted: msg });
  return true;
}

async function cmdGuessNumberStop(sock, from, msg) {
  const state = pendingGuessNumber[from];
  if (!state) return sock.sendMessage(from, { text: "No hay ningún número pendiente en este chat." }, { quoted: msg });
  clearTimeout(state.timer);
  delete pendingGuessNumber[from];
  await sock.sendMessage(from, { text: `🛑 Cancelado. El número era *${state.number}*.` }, { quoted: msg });
}

// ══════════════════════════════════════════════════════════════════════════
// TRIVIA (!trivia) — usa Open Trivia DB (opentdb.com), API pública gratuita
// de preguntas de cultura general, sin contenido para adultos.
// ══════════════════════════════════════════════════════════════════════════
const pendingTrivia = {}; // key: chat -> { answer, options, timer }

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&eacute;/g, "é")
    .replace(/&aacute;/g, "á")
    .replace(/&iacute;/g, "í")
    .replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú")
    .replace(/&ntilde;/g, "ñ")
    .replace(/&Eacute;/g, "É")
    .replace(/&Aacute;/g, "Á")
    .replace(/&Ntilde;/g, "Ñ");
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function fetchTriviaQuestion() {
  // category=31 -> anime & manga. Si falla o no hay resultados, reintenta
  // SIN category (cultura general) — antes el comentario decía que existía
  // este fallback pero el código nunca lo hacía; ahora sí.
  const urls = [
    "https://opentdb.com/api.php?amount=1&category=31&type=multiple",
    "https://opentdb.com/api.php?amount=1&type=multiple",
  ];
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      const json = await res.json();
      const q = json?.results?.[0];
      if (!q) throw new Error("Sin resultados de OpenTDB");
      return {
        question: decodeHtmlEntities(q.question),
        correct: decodeHtmlEntities(q.correct_answer),
        options: shuffle([decodeHtmlEntities(q.correct_answer), ...q.incorrect_answers.map(decodeHtmlEntities)]),
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("OpenTDB no disponible");
}

async function cmdTrivia(sock, from, msg) {
  if (pendingTrivia[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay una trivia en curso en este chat." }, { quoted: msg });
  }
  const busyWith = numericGameActiveIn(from);
  if (busyWith) {
    return sock.sendMessage(from, { text: `⚠️ Ya hay una partida de *${busyWith}* en curso en este chat. Espera a que termine.` }, { quoted: msg });
  }

  let question, correct, options;
  try {
    ({ question, correct, options } = await fetchTriviaQuestion());
  } catch (e) {
    logError("[trivia] Error obteniendo pregunta de OpenTDB (anime y general):", e);
    return sock.sendMessage(from, { text: "❌ No se pudo obtener una pregunta de trivia. Intenta de nuevo en unos segundos." }, { quoted: msg });
  }

  const state = { answer: correct, options };
  state.timer = setTimeout(() => {
    if (pendingTrivia[from]) {
      delete pendingTrivia[from];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo. La respuesta correcta era: *${correct}*.` }).catch(() => {});
    }
  }, 30 * 1000);

  pendingTrivia[from] = state;

  const optionsText = options.map((opt, i) => `${i + 1}️⃣ ${opt}`).join("\n");
  await sock.sendMessage(from, {
    text: `🧠 *¡TRIVIA!*\n\n${question}\n\n${optionsText}\n\n⏳ Responde con el *número* de la opción. Tienes 30 segundos.`,
  }, { quoted: msg });
}

async function checkTriviaAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingTrivia[from];
  if (!state) return false;

  const trimmed = (body || "").trim();
  if (!/^[1-9]$/.test(trimmed)) return false;
  const idx = parseInt(trimmed, 10) - 1;
  if (idx < 0 || idx >= state.options.length) return false;

  clearTimeout(state.timer);
  delete pendingTrivia[from];

  const picked = state.options[idx];
  if (picked === state.answer) {
    const reward = randReward(TRIVIA_REWARD);
    grantCoins(economy, sender, reward);
    recordWin(economy, sender, "trivia");
    await sock.sendMessage(from, {
      text: `✅ *¡Correcto, @${sender.split("@")[0]}!* La respuesta era *${state.answer}*.\n💰 +${fmt(reward)} coins`,
      mentions: [sender],
    }, { quoted: msg });
  } else {
    await sock.sendMessage(from, {
      text: `❌ Incorrecto. La respuesta correcta era: *${state.answer}*.`,
    }, { quoted: msg });
  }
  return true;
}

// ══════════════════════════════════════════════════════════════════════════
// ADIVINA LA FRUTA (!fruta) — sale una foto real de la fruta (Wikimedia
// Commons), una pista o las letras revueltas; el primero en escribir el
// nombre gana coins. El modo es aleatorio en cada ronda (foto 50%).
// Si la foto no carga, la ronda sigue con pista (mismo fruto, nunca se
// rompe). La respuesta debe ser EXACTAMENTE el nombre (ver findFruit en
// lib/fruitGame.js): un mensaje normal nunca se traga por accidente.
// ══════════════════════════════════════════════════════════════════════════
const FRUIT_REWARD = [200, 500];
const FRUIT_TIMEOUT_MS = 30 * 1000;
const pendingFruit = {}; // key: chat -> { fruit, mode, timer }
const lastFruitByChat = {}; // key: chat -> nombre (para no repetir fruta seguida)

async function fetchFruitImage(url) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (EsdeathBot)" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) return null;
    return buf;
  } catch {
    return null;
  }
}

// opts es solo para tests: { fruitName, mode, timeoutMs }.
async function cmdFruit(sock, from, msg, opts = {}) {
  if (pendingFruit[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay una fruta por adivinar en este chat. Usa *!frutastop* para cancelarla." }, { quoted: msg });
  }
  // La fruta se responde con palabras, como el ahorcado y adivinapj: si uno
  // de esos ya está activo, la respuesta sería ambigua.
  if (pendingHangman[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay una partida de *ahorcado* en curso en este chat. Espera a que termine." }, { quoted: msg });
  }
  if (pendingGuessChar[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay un personaje por adivinar en este chat. Espera a que termine." }, { quoted: msg });
  }

  const fruit = opts.fruitName
    ? (fruitGame.FRUITS.find((f) => f.name === opts.fruitName) || fruitGame.pickFruit(lastFruitByChat[from]))
    : fruitGame.pickFruit(lastFruitByChat[from]);
  let mode = opts.mode || fruitGame.pickMode();
  if (!fruitGame.FRUIT_MODES.includes(mode)) mode = "pista";

  const state = { fruit, mode };
  state.timer = setTimeout(() => {
    if (pendingFruit[from]) {
      delete pendingFruit[from];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo. La fruta era *${fruitGame.fruitDisplay(fruit)}*.` }).catch(() => {});
    }
  }, opts.timeoutMs || FRUIT_TIMEOUT_MS);
  pendingFruit[from] = state;
  lastFruitByChat[from] = fruit.name;

  const footer = `\n\nEscribe el *nombre de la fruta* para ganar. ⏳ Tienes 30 segundos. Usa *!frutastop* para cancelar.`;
  if (mode === "imagen") {
    const img = await fetchFruitImage(fruit.image);
    if (img) {
      await sock.sendMessage(from, {
        image: img,
        caption: `🍇 *¡ADIVINA LA FRUTA!*\n\n¿Qué fruta es esta?${footer}`,
      }, { quoted: msg });
      return;
    }
    // La foto no cargó: la ronda sigue con pista (mismo fruto, nunca se rompe).
    mode = "pista";
    state.mode = "pista";
  }
  if (mode === "pista") {
    await sock.sendMessage(from, {
      text: `🍇 *¡ADIVINA LA FRUTA!*\n\n💡 Pista: _${fruit.clue}_\n\n¿Qué fruta es?${footer}`,
    }, { quoted: msg });
    return;
  }
  // letras
  await sock.sendMessage(from, {
    text: `🍇 *¡ADIVINA LA FRUTA!*\n\n🔤 Letras revueltas: \`${fruitGame.scrambleWord(fruit.name)}\`\n\nOrdénalas y dime qué fruta es.${footer}`,
  }, { quoted: msg });
}

async function cmdFruitStop(sock, from, msg) {
  const state = pendingFruit[from];
  if (!state) {
    return sock.sendMessage(from, { text: "No hay ninguna fruta por adivinar en este chat." }, { quoted: msg });
  }
  clearTimeout(state.timer);
  delete pendingFruit[from];
  await sock.sendMessage(from, { text: `🛑 Fruta cancelada. Era *${fruitGame.fruitDisplay(state.fruit)}*.` }, { quoted: msg });
}

// Devuelve true solo si el mensaje es el nombre EXACTO de la fruta de la
// ronda (sin tildes, plural tolerante). Un acierto de otra fruta o un
// mensaje normal NO se consume: la ronda sigue y el mensaje fluye.
async function checkFruitAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingFruit[from];
  if (!state) return false;
  const guess = fruitGame.findFruit(body);
  if (!guess || guess.name !== state.fruit.name) return false;

  clearTimeout(state.timer);
  delete pendingFruit[from];

  const reward = randReward(FRUIT_REWARD);
  grantCoins(economy, sender, reward);
  recordWin(economy, sender, "fruta");
  await sock.sendMessage(from, {
    text: `✅ *¡Correcto, @${sender.split("@")[0]}!* La fruta era *${fruitGame.fruitDisplay(state.fruit)}*.\n💰 +${fmt(reward)} coins`,
    mentions: [sender],
  }, { quoted: msg });
  return true;
}

// ══════════════════════════════════════════════════════════════════════════
// ADIVINA EL PERSONAJE (!adivinapj) — reusa la misma base de personajes y
// el mismo buscador de imágenes (AniList → Jikan → DuckDuckGo) del gacha,
// para no depender de fuentes NSFW ni duplicar contenido.
// ══════════════════════════════════════════════════════════════════════════
const pendingGuessChar = {}; // key: chat -> { name, timer }

async function cmdGuessChar(sock, from, msg, gacha) {
  if (pendingGuessChar[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay un personaje por adivinar en este chat." }, { quoted: msg });
  }

  const char = gacha.rollCharacterForGuessGame();
  if (!char) {
    return sock.sendMessage(from, { text: "❌ No se pudo iniciar el juego (sin personajes disponibles)." }, { quoted: msg });
  }

  let imageBuffer = null;
  try {
    const imgUrl = await gacha.fetchCharImage(char.name, char.series);
    if (imgUrl) {
      const imgRes = await fetch(imgUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (imgRes.ok) imageBuffer = Buffer.from(await imgRes.arrayBuffer());
    }
  } catch (e) {
    logError("[adivinapj] Error obteniendo imagen del personaje:", e);
  }

  if (!imageBuffer) {
    return sock.sendMessage(from, { text: "❌ No se encontró imagen para iniciar el juego. Intenta de nuevo." }, { quoted: msg });
  }

  const state = { name: char.name.toLowerCase(), displayName: char.name, series: char.series };
  state.timer = setTimeout(() => {
    if (pendingGuessChar[from]) {
      delete pendingGuessChar[from];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo. Era *${char.name}* (${char.series}).` }).catch(() => {});
    }
  }, 60 * 1000);

  pendingGuessChar[from] = state;

  await sock.sendMessage(from, {
    image: imageBuffer,
    caption: `🖼️ *¿QUIÉN ES ESTE PERSONAJE?*\n\nEscribe su nombre en el chat.\n⏳ Tienes 60 segundos.`,
  }, { quoted: msg });
}

async function checkGuessCharAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingGuessChar[from];
  if (!state) return false;
  if (!body || body.trim().length < 2) return false;

  const guess = body.trim().toLowerCase();
  // Coincidencia por palabra completa (nombre completo, o cualquiera de sus
  // "palabras" individuales, ej. "Jinwoo" para "Sung Jinwoo") — NO por
  // substring arbitrario, para que escribir 2-3 letras sueltas no cuente
  // como acierto por casualidad.
  const nameWords = state.name.split(/\s+/);
  const isMatch = guess === state.name || nameWords.includes(guess);
  if (!isMatch) return false;

  clearTimeout(state.timer);
  delete pendingGuessChar[from];

  const reward = randReward(GUESSCHAR_REWARD);
  grantCoins(economy, sender, reward);
  recordWin(economy, sender, "guesschar");
  await sock.sendMessage(from, {
    text: `🎉 *¡@${sender.split("@")[0]} adivinó!* Era *${state.displayName}* de _${state.series}_.\n💰 +${fmt(reward)} coins`,
    mentions: [sender],
  }, { quoted: msg });
  return true;
}

async function cmdGuessCharStop(sock, from, msg) {
  const state = pendingGuessChar[from];
  if (!state) return sock.sendMessage(from, { text: "No hay ningún personaje pendiente en este chat." }, { quoted: msg });
  clearTimeout(state.timer);
  delete pendingGuessChar[from];
  await sock.sendMessage(from, { text: `🛑 Cancelado. Era *${state.displayName}* (${state.series}).` }, { quoted: msg });
}

// ══════════════════════════════════════════════════════════════════════════
// AJEDREZ (!ajedrez [@rival]) — usa chess.js para validar movimientos y
// detectar jaque mate/tablas/ahogado. Si no mencionas a nadie, juegas contra
// un "bot" que elige al azar entre las jugadas legales (no es un motor de
// verdad, solo para partidas casuales sin rival humano).
// ══════════════════════════════════════════════════════════════════════════
const pendingChess = {}; // key: chat -> { chess, players:[whiteJid, blackJidOrNull], vsBot, timer }
const CHESS_TIMEOUT_MS = 10 * 60 * 1000; // 10 min de inactividad

const CHESS_PIECES_WHITE = { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", k: "♔" };
const CHESS_PIECES_BLACK = { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" };

// Filtro rápido de "esto parece una jugada de ajedrez" — evita que cualquier
// mensaje normal del chat (mientras hay partida activa) se interprete como
// intento de jugada por error.
const CHESS_MOVE_REGEX = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?[+#]?)$/i;

function renderChessBoard(chess) {
  const board = chess.board(); // fila 0 = rank 8 ... fila 7 = rank 1
  const lines = board.map((row, i) => {
    const rankNum = 8 - i;
    const cells = row
      .map((sq) => (sq ? (sq.color === "w" ? CHESS_PIECES_WHITE[sq.type] : CHESS_PIECES_BLACK[sq.type]) : "·"))
      .join(" ");
    return `${rankNum} ${cells}`;
  });
  lines.push("  a b c d e f g h");
  return "```\n" + lines.join("\n") + "\n```";
}

// players[0] = blancas, players[1] = negras (null si es el bot)
function chessTurnJid(state) {
  return state.chess.turn() === "w" ? state.players[0] : state.players[1];
}

function scheduleChessTimeout(sock, from, state) {
  state.timer = setTimeout(() => {
    if (pendingChess[from]) {
      delete pendingChess[from];
      sock.sendMessage(from, { text: "⌛ Partida de ajedrez cancelada por inactividad." }).catch(() => {});
    }
  }, CHESS_TIMEOUT_MS);
}

// Determina si la partida terminó tras la última jugada aplicada y, de ser
// jaque mate, quién ganó (JID o null si ganó/perdió el bot).
function evaluateChessEnd(state) {
  const { chess } = state;
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    const loserColor = chess.turn(); // a quien le toca mover está en jaque mate
    const winnerJid = loserColor === "w" ? state.players[1] : state.players[0];
    return { type: "checkmate", winnerJid };
  }
  if (chess.isStalemate()) return { type: "stalemate" };
  if (chess.isThreefoldRepetition()) return { type: "repetition" };
  if (chess.isInsufficientMaterial()) return { type: "material" };
  if (chess.isDraw()) return { type: "draw" };
  return { type: "over" };
}

async function finishChessGame(sock, from, msg, state, economy) {
  const end = evaluateChessEnd(state);
  const mentions = [];
  let resultText;

  if (end?.type === "checkmate") {
    if (end.winnerJid) {
      mentions.push(end.winnerJid);
      grantCoins(economy, end.winnerJid, CHESS_REWARD);
      recordWin(economy, end.winnerJid, "chess");
      resultText = `🏆 *¡Jaque mate! Ganó @${end.winnerJid.split("@")[0]}!*\n💰 +${fmt(CHESS_REWARD)} coins`;
    } else {
      resultText = "🤖 *¡Jaque mate! Ganó el Bot.* Suerte para la próxima 😅";
    }
  } else if (end?.type === "stalemate") {
    resultText = "🤝 *¡Tablas por ahogado (stalemate)!*";
  } else if (end?.type === "repetition") {
    resultText = "🤝 *¡Tablas por triple repetición!*";
  } else if (end?.type === "material") {
    resultText = "🤝 *¡Tablas por material insuficiente!*";
  } else {
    resultText = "🤝 *¡Tablas!*";
  }

  await sock.sendMessage(from, {
    text: `${renderChessBoard(state.chess)}\n\n${resultText}`,
    mentions,
  }, { quoted: msg });
}

async function cmdChess(sock, from, sender, msg, mentionedJid) {
  if (pendingChess[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay una partida de ajedrez en curso en este chat. Usa *!ajedrezstop* para cancelarla." }, { quoted: msg });
  }
  if (await isSamePlayer(sock, msg, sender, mentionedJid)) {
    return sock.sendMessage(from, { text: "No puedes jugar contra ti mismo 😅" }, { quoted: msg });
  }

  const vsBot = !mentionedJid;
  const state = {
    chess: new Chess(),
    players: [sender, mentionedJid || null],
    vsBot,
  };
  scheduleChessTimeout(sock, from, state);
  pendingChess[from] = state;

  const rivalText = vsBot ? "🤖 el Bot" : `@${mentionedJid.split("@")[0]}`;
  await sock.sendMessage(from, {
    text:
      `♟️ *¡AJEDREZ!*\n\n` +
      `${renderChessBoard(state.chess)}\n\n` +
      `⚪ @${sender.split("@")[0]}  vs  ⚫ ${rivalText}\n` +
      `Turno de: ⚪ @${sender.split("@")[0]}\n\n` +
      `Escribe tu jugada en notación algebraica (ej: *e4*, *Nf3*, *exd5*, *O-O*).\n` +
      `⏳ Se cancela sola tras 10 min de inactividad. Usa *!ajedrezstop* para cancelarla antes.`,
    mentions: vsBot ? [sender] : [sender, mentionedJid],
  }, { quoted: msg });
}

async function checkChessAnswer(sock, msg, sender, from, body, economy) {
  const state = pendingChess[from];
  if (!state) return false;
  const me = await resolveGamePlayer(sock, msg, sender, state.players);
  if (!me) return false;

  const trimmed = (body || "").trim();
  if (!trimmed || !CHESS_MOVE_REGEX.test(trimmed)) return false;

  // No es su turno: se ignora en silencio (podría ser charla normal del chat).
  if (chessTurnJid(state) !== me) return false;

  let moveResult = null;
  try {
    moveResult = state.chess.move(trimmed);
  } catch {
    moveResult = null;
  }
  if (!moveResult) {
    await sock.sendMessage(from, { text: "❌ Jugada inválida. Revisa la notación (ej: *e4*, *Nf3*, *O-O*)." }, { quoted: msg });
    return true;
  }

  clearTimeout(state.timer);

  if (state.chess.isGameOver()) {
    delete pendingChess[from];
    await finishChessGame(sock, from, msg, state, economy);
    return true;
  }

  // ── Turno del bot (solo en partidas 1 vs bot) ──
  if (state.vsBot) {
    const legalMoves = state.chess.moves();
    const botMove = legalMoves.length > 0 ? legalMoves[Math.floor(Math.random() * legalMoves.length)] : null;
    if (botMove) state.chess.move(botMove);

    if (state.chess.isGameOver()) {
      delete pendingChess[from];
      await finishChessGame(sock, from, msg, state, economy);
      return true;
    }

    scheduleChessTimeout(sock, from, state);
    await sock.sendMessage(from, {
      text: `${renderChessBoard(state.chess)}\n\n🤖 El bot jugó *${botMove}*.\n\nTu turno, @${sender.split("@")[0]}.`,
      mentions: [sender],
    }, { quoted: msg });
    return true;
  }

  // ── Partida 1 vs 1: pasa el turno ──
  scheduleChessTimeout(sock, from, state);
  const nextTurnJid = chessTurnJid(state);
  const turnSymbol = state.chess.turn() === "w" ? "⚪" : "⚫";
  await sock.sendMessage(from, {
    text: `${renderChessBoard(state.chess)}\n\nTurno de: ${turnSymbol} @${nextTurnJid.split("@")[0]}`,
    mentions: [nextTurnJid],
  }, { quoted: msg });
  return true;
}

async function cmdChessStop(sock, from, sender, msg) {
  const state = pendingChess[from];
  if (!state) return sock.sendMessage(from, { text: "No hay ninguna partida de ajedrez activa en este chat." }, { quoted: msg });
  if (!(await resolveGamePlayer(sock, msg, sender, state.players))) {
    return sock.sendMessage(from, { text: "Solo los jugadores de la partida pueden cancelarla." }, { quoted: msg });
  }
  clearTimeout(state.timer);
  delete pendingChess[from];
  await sock.sendMessage(from, { text: "🛑 Partida de ajedrez cancelada." }, { quoted: msg });
}


// Usa los nombres que economy.js SÍ exporta (loadEconomy/getEcoUser/saveEconomy,
// los mismos que usan gacha.js y profiles.js), no los internos loadDB/getUser/saveDB.
function grantCoins(economy, userId, amount) {
  try {
    const db = economy.loadEconomy();
    const user = economy.getEcoUser(db, userId);
    user.wallet += amount;
    economy.saveEconomy(db);
  } catch (e) {
    logError("[games] Error otorgando coins:", e);
  }
}


// ══════════════════════════════════════════════════════════════════════════
// CONECTA 4 (!conecta4 / !c4 / !4enlinea @rival)
// ══════════════════════════════════════════════════════════════════════════
const pendingC4 = {};

function emptyC4Board() {
  return Array.from({ length: 6 }, () => Array(7).fill(null));
}

function renderC4(board) {
  const cells = { null: "⚪", p1: "🔴", p2: "🟡" };
  const rows = board.map((row) => row.map((c) => cells[c] || "⚪").join("")).join("\n");
  return `${rows}\n1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣`;
}

function c4Drop(board, col, player) {
  for (let r = 5; r >= 0; r--) {
    if (board[r][col] == null) {
      board[r][col] = player;
      return r;
    }
  }
  return -1;
}

function c4Winner(board) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      const p = board[r][c];
      if (!p) continue;
      for (const [dr, dc] of dirs) {
        let ok = true;
        for (let k = 1; k < 4; k++) {
          const rr = r + dr * k;
          const cc = c + dc * k;
          if (rr < 0 || rr >= 6 || cc < 0 || cc >= 7 || board[rr][cc] !== p) {
            ok = false;
            break;
          }
        }
        if (ok) return p;
      }
    }
  }
  if (board.every((row) => row.every((c) => c != null))) return "draw";
  return null;
}

async function cmdConnect4(sock, from, sender, msg, mentionedJid) {
  if (pendingC4[from] || pendingTTT[from]) {
    return sock.sendMessage(from, { text: "⚠️ Ya hay una partida activa en este chat. Usa *!c4stop* o *!tttstop*." }, { quoted: msg });
  }
  if (!mentionedJid || (await isSamePlayer(sock, msg, sender, mentionedJid))) {
    return sock.sendMessage(from, { text: "Uso: *!conecta4 @usuario* — menciona a tu rival." }, { quoted: msg });
  }
  const board = emptyC4Board();
  const state = {
    board,
    p1: sender,
    p2: mentionedJid,
    turn: sender,
    timer: setTimeout(() => {
      delete pendingC4[from];
      sock.sendMessage(from, { text: "⏰ Conecta 4 cancelado por inactividad." }).catch(() => {});
    }, 5 * 60 * 1000),
  };
  pendingC4[from] = state;
  await sock.sendMessage(from, {
    text:
      `🔴🟡 *CONECTA 4*\n` +
      `@${sender.split("@")[0]} (🔴) vs @${mentionedJid.split("@")[0]} (🟡)\n\n` +
      `${renderC4(board)}\n\n` +
      `Turno de @${sender.split("@")[0]} — escribe un número *1-7* (columna).`,
    mentions: [sender, mentionedJid],
  }, { quoted: msg });
}

async function checkConnect4Answer(sock, msg, sender, from, body, economy) {
  const state = pendingC4[from];
  if (!state) return false;
  const me = await resolveGamePlayer(sock, msg, sender, [state.p1, state.p2]);
  if (!me) return false;
  if (me !== state.turn) {
    await sock.sendMessage(from, { text: "⏳ No es tu turno." }, { quoted: msg });
    return true;
  }
  const col = parseInt(String(body).trim(), 10);
  if (!Number.isInteger(col) || col < 1 || col > 7) return false;
  const row = c4Drop(state.board, col - 1, me === state.p1 ? "p1" : "p2");
  if (row < 0) {
    await sock.sendMessage(from, { text: "❌ Esa columna está llena. Elige otra." }, { quoted: msg });
    return true;
  }
  clearTimeout(state.timer);
  const result = c4Winner(state.board);
  if (result === "p1" || result === "p2") {
    const winnerJid = result === "p1" ? state.p1 : state.p2;
    delete pendingC4[from];
    grantCoins(economy, winnerJid, C4_REWARD);
    recordWin(economy, winnerJid, "conecta4");
    await sock.sendMessage(from, {
      text:
        `${renderC4(state.board)}\n\n` +
        `🏆 *¡4 en línea!* Ganó @${winnerJid.split("@")[0]} 💰 +${fmt(C4_REWARD)} coins`,
      mentions: [winnerJid],
    }, { quoted: msg });
    return true;
  }
  if (result === "draw") {
    delete pendingC4[from];
    await sock.sendMessage(from, { text: `${renderC4(state.board)}\n\n🤝 Empate.` }, { quoted: msg });
    return true;
  }
  state.turn = me === state.p1 ? state.p2 : state.p1;
  state.timer = setTimeout(() => {
    delete pendingC4[from];
    sock.sendMessage(from, { text: "⏰ Conecta 4 cancelado por inactividad." }).catch(() => {});
  }, 5 * 60 * 1000);
  await sock.sendMessage(from, {
    text:
      `${renderC4(state.board)}\n\n` +
      `Turno de @${state.turn.split("@")[0]} — columna *1-7*.`,
    mentions: [state.turn],
  }, { quoted: msg });
  return true;
}

async function cmdConnect4Stop(sock, from, sender, msg) {
  const state = pendingC4[from];
  if (!state) {
    return sock.sendMessage(from, { text: "No hay Conecta 4 activo." }, { quoted: msg });
  }
  if (!(await resolveGamePlayer(sock, msg, sender, [state.p1, state.p2]))) {
    return sock.sendMessage(from, { text: "Solo los jugadores pueden cancelar." }, { quoted: msg });
  }
  clearTimeout(state.timer);
  delete pendingC4[from];
  await sock.sendMessage(from, { text: "🛑 Conecta 4 cancelado." }, { quoted: msg });
}

// ══════════════════════════════════════════════════════════════════════════
// MEMORIA (!memoria) — 4 pares, escribe dos números
// ══════════════════════════════════════════════════════════════════════════
const pendingMemory = {};
const MEMORY_EMOJIS = ["🍎", "🍌", "🍇", "🍉", "🍓", "🍑", "🥝", "🍍"];

function shuffleMem(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function renderMemory(cards, revealed, matched) {
  return cards
    .map((emoji, i) => {
      if (matched.has(i) || revealed.includes(i)) return emoji;
      return "`" + String(i + 1).padStart(2, "0") + "`";
    })
    .reduce((rows, cell, i) => {
      const r = Math.floor(i / 4);
      if (!rows[r]) rows[r] = [];
      rows[r].push(cell);
      return rows;
    }, [])
    .map((row) => row.join("  "))
    .join("\n");
}

async function cmdMemory(sock, from, sender, msg) {
  const key = `${from}:${sender}`;
  const [, existing] = await findPlayerGame(sock, msg, sender, from, pendingMemory, (s) => s.player);
  if (existing) {
    return sock.sendMessage(from, { text: "Ya tienes una memoria activa. Usa *!memoriastop*." }, { quoted: msg });
  }
  const pairs = shuffleMem(MEMORY_EMOJIS).slice(0, 4);
  const cards = shuffleMem([...pairs, ...pairs]);
  const state = {
    player: sender,
    cards,
    matched: new Set(),
    moves: 0,
    timer: setTimeout(() => {
      delete pendingMemory[key];
      sock.sendMessage(from, { text: "⏰ Memoria cancelada por inactividad." }).catch(() => {});
    }, 5 * 60 * 1000),
  };
  pendingMemory[key] = state;
  await sock.sendMessage(from, {
    text:
      `🧠 *MEMORIA*\n` +
      `Hay *4 pares*. Escribe dos números (ej: *3 7*) para voltear.\n\n` +
      `${renderMemory(cards, [], state.matched)}\n\n` +
      `*!memoriastop* para cancelar.`,
  }, { quoted: msg });
}

async function checkMemoryAnswer(sock, msg, sender, from, body, economy) {
  const [key, state] = await findPlayerGame(sock, msg, sender, from, pendingMemory, (s) => s.player);
  if (!state) return false;
  const parts = String(body).trim().split(/\s+/);
  if (parts.length !== 2) return false;
  const a = parseInt(parts[0], 10);
  const b = parseInt(parts[1], 10);
  if (!Number.isInteger(a) || !Number.isInteger(b)) return false;
  if (a < 1 || a > 8 || b < 1 || b > 8 || a === b) {
    await sock.sendMessage(from, { text: "Elige dos números distintos entre *1* y *8*." }, { quoted: msg });
    return true;
  }
  const i = a - 1;
  const j = b - 1;
  if (state.matched.has(i) || state.matched.has(j)) {
    await sock.sendMessage(from, { text: "Esa carta ya está emparejada." }, { quoted: msg });
    return true;
  }
  clearTimeout(state.timer);
  state.moves++;
  const match = state.cards[i] === state.cards[j];
  if (match) {
    state.matched.add(i);
    state.matched.add(j);
  }
  const boardText = renderMemory(state.cards, [i, j], state.matched);
  if (state.matched.size === 8) {
    delete pendingMemory[key];
    const reward = randReward(MEMORY_REWARD);
    grantCoins(economy, sender, reward);
    recordWin(economy, sender, "memoria");
    await sock.sendMessage(from, {
      text:
        `${boardText}\n\n` +
        `🎉 *¡Completado!* en ${state.moves} movimientos.\n` +
        `💰 +${fmt(reward)} coins`,
    }, { quoted: msg });
    return true;
  }
  state.timer = setTimeout(() => {
    delete pendingMemory[key];
    sock.sendMessage(from, { text: "⏰ Memoria cancelada por inactividad." }).catch(() => {});
  }, 5 * 60 * 1000);
  await sock.sendMessage(from, {
    text:
      `${boardText}\n\n` +
      (match ? `✅ ¡Par encontrado!` : `❌ No coinciden.`) +
      `\nMovimientos: ${state.moves}. Sigue con *dos números*.`,
  }, { quoted: msg });
  return true;
}

async function cmdMemoryStop(sock, from, sender, msg) {
  const [key, state] = await findPlayerGame(sock, msg, sender, from, pendingMemory, (s) => s.player);
  if (!state) {
    return sock.sendMessage(from, { text: "No tienes memoria activa." }, { quoted: msg });
  }
  clearTimeout(state.timer);
  delete pendingMemory[key];
  await sock.sendMessage(from, { text: "🛑 Memoria cancelada." }, { quoted: msg });
}


// Nombres bonitos por juego, usados en !juegostats. La key interna
// (ej. "hangman") es la que se guarda en user.gameWins, así que renombrar
// aquí NO rompe los datos ya guardados.
const GAME_LABELS = {
  hangman: "🎯 Ahorcado",
  ttt: "⭕❌ Tic-tac-toe",
  guessnumber: "🔢 Adivina el número",
  trivia: "🧠 Trivia",
  guesschar: "🖼️ Adivina el personaje",
  chess: "♟️ Ajedrez",
  conecta4: "🔴🟡 Conecta 4",
  memoria: "🃏 Memoria",
  fruta: "🍇 Adivina la fruta",
};
const GAME_KEYS = Object.keys(GAME_LABELS);

// Registra una victoria en economy.json (user.gameWins[gameKey]++) para que
// !juegostats pueda mostrar un resumen. No otorga coins (eso lo hace
// grantCoins por separado); si falla, no debe tumbar el juego.
function recordWin(economy, userId, gameKey) {
  try {
    const db = economy.loadEconomy();
    const user = economy.getEcoUser(db, userId);
    if (!user.gameWins) user.gameWins = {};
    user.gameWins[gameKey] = (user.gameWins[gameKey] || 0) + 1;
    economy.saveEconomy(db);
  } catch (e) {
    logError("[games] Error registrando victoria:", e);
  }
}

async function cmdGameStats(sock, from, sender, msg, mentionedJid, economy) {
  const targetJid = mentionedJid || sender;
  let wins = {};
  try {
    const db = economy.loadEconomy();
    const user = economy.getEcoUser(db, targetJid);
    wins = user.gameWins || {};
  } catch (e) {
    logError("[games] Error leyendo estadísticas:", e);
    return sock.sendMessage(from, { text: "❌ No se pudieron leer las estadísticas." }, { quoted: msg });
  }

  const total = GAME_KEYS.reduce((sum, k) => sum + (wins[k] || 0), 0);
  const lines = GAME_KEYS.map((k) => `▸ ${GAME_LABELS[k]}: *${wins[k] || 0}*`).join("\n");

  await sock.sendMessage(from, {
    text:
      `🏆 *ESTADÍSTICAS DE JUEGOS*\n` +
      `👤 @${targetJid.split("@")[0]}\n\n` +
      `${lines}\n\n` +
      `Total de victorias: *${total}*`,
    mentions: [targetJid],
  }, { quoted: msg });
}

// Checker maestro: se llama UNA vez desde main.js con el mensaje entrante y
// prueba cada juego pendiente en orden. Devuelve true si algún juego
// consumió el mensaje (para que main.js no siga procesándolo como comando).
async function checkGameAnswers(sock, msg, sender, from, body, economy) {
  if (await checkHangmanAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkTTTAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkGuessNumberAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkTriviaAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkGuessCharAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkFruitAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkChessAnswer(sock, msg, sender, from, body, economy)) return true;
  if (await checkConnect4Answer(sock, msg, sender, from, body, economy)) return true;
  if (await checkMemoryAnswer(sock, msg, sender, from, body, economy)) return true;
  return false;
}

module.exports = {
  cmdHangman, cmdHangmanStop,
  cmdTTT, cmdTTTStop,
  cmdGuessNumber, cmdGuessNumberStop,
  cmdTrivia,
  cmdFruit, cmdFruitStop,
  cmdGuessChar, cmdGuessCharStop,
  cmdChess, cmdChessStop,
  cmdConnect4, cmdConnect4Stop,
  cmdMemory, cmdMemoryStop,
  cmdGameStats,
  checkGameAnswers,
};
