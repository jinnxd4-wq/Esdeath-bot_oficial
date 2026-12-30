/**
 * plugins/juegosplus.js — Minijuegos nuevos (pagan monedas de la economía)
 *  !wordle [palabra|rendirse]       → adivina la palabra de 5 letras en 6 intentos
 *  !buscaminas [facil|medio|dificil] y !bm <fila> <col>
 *  !acertijo · !emojiquiz           → pregunta para todo el chat; responde con !resp <texto>
 *  !pista · !resp <respuesta>
 */
const H = require("../lib/plusHelpers");

// ───────────── Wordle ─────────────
const WORDS = ("ABEJA ABRIR ACERO AGUJA ALBUM AMIGO ANGEL ARBOL ARENA AROMA ARROZ AVION AYUDA BAILE BANCO BARCO BESAR BOLSA BOTAS BRAZO BROMA " +
  "CABRA CALLE CAMPO CANTO CARNE CARTA CASCO CERCA CIELO CINCO CLASE CLAVE COBRE COLOR COMER CORTE CREMA DANZA DEDOS DIETA DISCO DOLOR DUDAR DULCE " +
  "ENERO ENTRE ERROR ESTAR FALDA FELIZ FERIA FLACO FLORA FRESA FRUTA FUEGO GAFAS GALLO GANAR GENTE GLOBO GORRA GRADO GRANO GRITO GRUPO GUAPO HABLA " +
  "HACER HADAS HELAR HIELO HIJOS HONGO HOTEL HUEVO HUMOR IDEAL IGUAL ISLAS JABON JARRA JOVEN JUEGO JUNTO JUSTO LAPIZ LARGO LECHE LEJOS LENTO LETRA " +
  "LIMON LINDO LLAVE LLENO LOBOS LUCES LUCHA MADRE MANGO MANOS MARCA MEJOR MENOS METAL MIEDO MONJE MOTOR MUCHO MUJER MUSEO NADAR NARIZ NIEVE NOCHE " +
  "NORTE NOTAS NUEVO OJALA OLIVA ORDEN OREJA PADRE PAPEL PARED PASTA PATIO PECES PELEA PERLA PIANO PISTA PLATO PLAYA PLAZA POBRE POLLO PRIMO QUESO " +
  "RADIO RAMAS RATON RAYOS REINA RELOJ RISAS ROBOT ROCAS RUEDA RUIDO SALIR SALTO SALUD SALSA SANTO SELVA SIETE SOBRE SUELO SUENO TABLA TARDE TAZAS " +
  "TECHO TENIS TIGRE TIRAR TOCAR TODOS TORRE TORTA TRAJE TRIGO TRUCO TURNO UNICO USADO VAGON VALLE VASOS VELAS VERDE VERSO VIAJE VIDEO VIEJO VINOS " +
  "VIRUS VISTA VOCES VUELO ZORRO ZONAS MUNDO NEGRO PERRO LIBRO SILLA").split(/\s+/);
const WORDLE_TRIES = 6, WORDLE_TTL = 30 * 60e3;
const WORDLE_REWARD = [600, 500, 400, 300, 250, 200];
const wordle = new Map(); // `${from}:${sender}` → { word, guesses, at }

function wordleScore(guess, word) {
  const res = Array(5).fill("⬛");
  const left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === word[i]) res[i] = "🟩";
    else left[word[i]] = (left[word[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === "🟩") continue;
    if (left[guess[i]] > 0) { res[i] = "🟨"; left[guess[i]]--; }
  }
  return res.join("");
}

function payCoins(ctx, amount, extra) {
  const { u, save } = H.ecoOf(ctx);
  u.wallet = (u.wallet || 0) + amount;
  if (extra) { u.rpg = u.rpg || {}; u.rpg[extra] = (u.rpg[extra] || 0) + 1; }
  save();
  return u.wallet;
}

async function wordleCmd(ctx) {
  const { from, sender, args, usedPrefix, command, reply } = ctx;
  const key = `${from}:${sender}`;
  let g = wordle.get(key);
  if (g && Date.now() - g.at > WORDLE_TTL) { wordle.delete(key); g = null; }
  const arg = H.plain(args[0] || "").toUpperCase();

  if (arg === "RENDIRSE" || arg === "RENDIR") {
    if (!g) return reply({ text: "No tienes partida de wordle." });
    wordle.delete(key);
    return reply({ text: `🏳️ Te rendiste. La palabra era *${g.word}*.` });
  }
  if (!g) {
    g = { word: H.pick(WORDS), guesses: [], at: Date.now() };
    wordle.set(key, g);
    if (!arg) return reply({ text: `🔤 *Wordle* — adivina la palabra de 5 letras en ${WORDLE_TRIES} intentos.\n🟩 bien ubicada · 🟨 está en otro lugar · ⬛ no está\n\nEscribe: *${usedPrefix}${command} <palabra>*` });
  }
  if (!arg) {
    return reply({ text: `🔤 *Wordle* — intento ${g.guesses.length + 1}/${WORDLE_TRIES}\n${g.guesses.map((x) => `${wordleScore(x, g.word)} ${x}`).join("\n") || "(sin intentos)"}\n\n*${usedPrefix}${command} <palabra>*` });
  }
  if (arg.length !== 5 || !/^[A-ZÑ]{5}$/.test(arg)) return reply({ text: "❌ Escribe una palabra de *5 letras* (sin números)." });
  if (g.guesses.includes(arg)) return reply({ text: "Ya probaste esa palabra." });
  g.at = Date.now();
  g.guesses.push(arg);
  const board = g.guesses.map((x) => `${wordleScore(x, g.word)} ${x}`).join("\n");
  if (arg === g.word) {
    wordle.delete(key);
    const reward = WORDLE_REWARD[g.guesses.length - 1];
    payCoins(ctx, reward, "wordleWins");
    return reply({ text: `🎉 *¡Correcto!* en ${g.guesses.length}/${WORDLE_TRIES}\n${board}\n💰 +${H.fmt(reward)} monedas` });
  }
  if (g.guesses.length >= WORDLE_TRIES) {
    wordle.delete(key);
    return reply({ text: `😔 Se acabaron los intentos. La palabra era *${g.word}*.\n${board}` });
  }
  return reply({ text: `🔤 Intento ${g.guesses.length}/${WORDLE_TRIES}\n${board}` });
}

// ───────────── Buscaminas ─────────────
const SIZE = 6;
const LEVELS = { facil: { mines: 5, reward: 150 }, medio: { mines: 8, reward: 300 }, dificil: { mines: 11, reward: 500 } };
const KEYCAPS = ["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣"];
const MS_TTL = 20 * 60e3;
const mines = new Map(); // `${from}:${sender}` → partida

function neighbors(r, c) {
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) out.push([nr, nc]);
  }
  return out;
}
function placeMines(g, safeR, safeC) {
  const banned = new Set([`${safeR},${safeC}`, ...neighbors(safeR, safeC).map(([r, c]) => `${r},${c}`)]);
  const cells = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (!banned.has(`${r},${c}`)) cells.push([r, c]);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  g.mine = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  for (const [r, c] of cells.slice(0, g.count)) g.mine[r][c] = true;
  g.num = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) =>
    neighbors(r, c).filter(([a, b]) => g.mine[a][b]).length));
}
function reveal(g, r, c) {
  const stack = [[r, c]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (g.open[a][b]) continue;
    g.open[a][b] = true; g.opened++;
    if (g.num[a][b] === 0) for (const [x, y] of neighbors(a, b)) if (!g.open[x][y] && !g.mine[x][y]) stack.push([x, y]);
  }
}
function renderMines(g, showAll, boom) {
  const head = "▫️" + KEYCAPS.slice(1, SIZE + 1).join("");
  const rows = [];
  for (let r = 0; r < SIZE; r++) {
    let line = KEYCAPS[r + 1];
    for (let c = 0; c < SIZE; c++) {
      if (boom && boom[0] === r && boom[1] === c) line += "💥";
      else if (showAll && g.mine && g.mine[r][c]) line += "💣";
      else if (g.open[r][c]) line += g.num[r][c] === 0 ? "⬜" : KEYCAPS[g.num[r][c]];
      else line += "🟦";
    }
    rows.push(line);
  }
  return [head, ...rows].join("\n");
}
function parseCell(args) {
  const nums = args.join(" ").match(/\d/g);
  if (!nums || nums.length !== 2) return null;
  const r = +nums[0] - 1, c = +nums[1] - 1;
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE ? [r, c] : null;
}

async function buscaminas(ctx) {
  const { from, sender, args, usedPrefix, reply } = ctx;
  const key = `${from}:${sender}`;
  const lvl = LEVELS[String(args[0] || "facil").toLowerCase()];
  if (!lvl) return reply({ text: `Dificultades: *facil*, *medio*, *dificil*.\nEj: *${usedPrefix}buscaminas medio*` });
  const g = { count: lvl.mines, reward: lvl.reward, open: Array.from({ length: SIZE }, () => Array(SIZE).fill(false)), opened: 0, mine: null, num: null, at: Date.now() };
  mines.set(key, g);
  return reply({ text: `💣 *Buscaminas ${SIZE}x${SIZE}* — ${lvl.mines} minas · premio ${H.fmt(lvl.reward)}\n${renderMines(g)}\n\nDestapa con *${usedPrefix}bm <fila> <columna>*\nEj: *${usedPrefix}bm 3 4*` });
}

async function bm(ctx) {
  const { from, sender, args, usedPrefix, reply } = ctx;
  const key = `${from}:${sender}`;
  let g = mines.get(key);
  if (g && Date.now() - g.at > MS_TTL) { mines.delete(key); g = null; }
  if (!g) return reply({ text: `💣 No tienes partida. Empieza con *${usedPrefix}buscaminas*.` });
  if (/^(rendirse|salir)$/i.test(args[0] || "")) { mines.delete(key); return reply({ text: "🏳️ Partida cancelada." }); }
  const cell = parseCell(args);
  if (!cell) return reply({ text: `❌ Indica fila y columna del 1 al ${SIZE}. Ej: *${usedPrefix}bm 3 4*` });
  const [r, c] = cell;
  g.at = Date.now();
  if (g.open[r][c]) return reply({ text: "Esa casilla ya está abierta." });
  if (!g.mine) placeMines(g, r, c);
  if (g.mine[r][c]) {
    mines.delete(key);
    return reply({ text: `💥 *¡BOOM!* Pisaste una mina.\n${renderMines(g, true, [r, c])}` });
  }
  reveal(g, r, c);
  if (g.opened >= SIZE * SIZE - g.count) {
    mines.delete(key);
    payCoins(ctx, g.reward, "bmWins");
    return reply({ text: `🎉 *¡Despejaste el campo!*\n${renderMines(g, true)}\n💰 +${H.fmt(g.reward)} monedas` });
  }
  return reply({ text: `💣 Quedan ${SIZE * SIZE - g.count - g.opened} casillas seguras.\n${renderMines(g)}` });
}

// ───────────── Acertijos y emoji quiz ─────────────
const RIDDLES = [
  ["Blanca por dentro, verde por fuera. Si quieres que te lo diga, espera.", ["pera"]],
  ["Oro parece, plata no es.", ["platano", "banana", "banano"]],
  ["Tiene agujas y no pincha, tiene números y no suma.", ["reloj"]],
  ["Vuelo sin alas, silbo sin boca, azoto sin manos, y ni se me ve ni se me toca.", ["viento", "el viento"]],
  ["Tengo ciudades sin casas, ríos sin agua y montañas sin árboles.", ["mapa", "un mapa"]],
  ["Cuanto más le quitas, más grande se hace.", ["agujero", "hoyo", "hueco"]],
  ["Es tuyo, pero los demás lo usan más que tú.", ["nombre", "tu nombre"]],
  ["Tiene dientes pero no muerde.", ["peine", "serrucho", "cierre"]],
  ["Siempre sube y nunca baja.", ["edad", "la edad"]],
  ["Corre sin patas y tiene cama pero no duerme.", ["rio", "el rio"]],
  ["Todos pasan por mí, yo no paso por nadie. Todos preguntan por mí, yo no pregunto por nadie.", ["calle", "la calle"]],
  ["En el agua nací y si me meten al agua, muero.", ["sal", "la sal"]],
  ["Mientras más seca, más moja.", ["toalla", "la toalla"]],
  ["Chiquita como un ratón y guarda la casa como un león.", ["llave", "la llave"]],
  ["¿Qué tiene ojos y no puede ver?", ["aguja", "papa", "patata", "dado"]],
  ["¿Qué cosa, cuanto más la lavas, más sucia se pone?", ["agua", "el agua"]],
  ["Se rompe sin tocarlo.", ["silencio", "promesa", "el silencio"]],
  ["Tiene ocho brazos, vive en el mar y tinta puede lanzar.", ["pulpo", "el pulpo"]],
  ["¿Qué sube y baja sin moverse?", ["escalera", "escaleras", "la escalera"]],
  ["Tengo hojas pero no soy árbol, tengo lomo pero no soy animal.", ["libro", "un libro", "el libro"]],
  ["Tiene cuatro patas y no camina.", ["mesa", "silla", "la mesa", "la silla"]],
  ["Dos hermanos que corren y nunca se alcanzan.", ["ruedas", "las ruedas", "llantas"]],
];
const EMOJIS = [
  ["🦁👑", ["el rey leon", "rey leon"]],
  ["🧊👸❄️", ["frozen"]],
  ["🕷️🧍‍♂️", ["spiderman", "spider man", "hombre arana"]],
  ["🦇🃏", ["batman", "el caballero oscuro"]],
  ["🧙‍♂️💍🌋", ["el señor de los anillos", "senor de los anillos", "el hobbit"]],
  ["🐟🔍", ["buscando a nemo", "nemo", "buscando a dory"]],
  ["🏴‍☠️☠️⚓", ["piratas del caribe"]],
  ["🦖🌴", ["jurassic park", "parque jurasico", "jurassic world"]],
  ["🧞‍♂️🪔", ["aladdin", "aladino"]],
  ["🤖❤️🌱", ["wall-e", "wall e", "walle"]],
  ["🍎👸🪞", ["blancanieves"]],
  ["🥷🍥", ["naruto"]],
  ["👒🏴‍☠️🍖", ["one piece"]],
  ["🐉⚽🔮", ["dragon ball", "dragonball", "dragon ball z"]],
  ["📓☠️✍️", ["death note"]],
  ["🚢🧊❤️", ["titanic"]],
  ["⚡👓🧹", ["harry potter"]],
  ["🚀🤠🧸", ["toy story"]],
  ["🐼🥋", ["kung fu panda"]],
  ["🐀👨‍🍳", ["ratatouille"]],
  ["🍄👨‍🔧🐢", ["mario", "super mario", "super mario bros"]],
  ["⛏️🟩🧟", ["minecraft"]],
  ["👻🟡⚪", ["pacman", "pac man", "pac-man"]],
  ["🧛‍♂️🏰", ["dracula", "drácula"]],
];
const QUIZ_TTL = 3 * 60e3, QUIZ_REWARD = { acertijo: 120, emoji: 150 };
const quizzes = new Map(); // chat → { type, q, answers, display, at, hinted }

function startQuiz(type) {
  const pool = type === "emoji" ? EMOJIS : RIDDLES;
  const [q, answers] = H.pick(pool);
  return { type, q, answers: answers.map(H.plain), display: answers[0], at: Date.now(), hinted: false };
}

async function acertijo(ctx) {
  const { from, usedPrefix, reply } = ctx;
  const cur = quizzes.get(from);
  if (cur && Date.now() - cur.at < QUIZ_TTL) return reply({ text: `🧩 Ya hay un reto activo:\n\n${cur.q}\n\nResponde con *${usedPrefix}resp <respuesta>* (o *${usedPrefix}pista*).` });
  const q = startQuiz("acertijo");
  quizzes.set(from, q);
  return reply({ text: `🧩 *Acertijo* (${QUIZ_TTL / 60e3} min · ${QUIZ_REWARD.acertijo} monedas)\n\n${q.q}\n\nResponde con *${usedPrefix}resp <respuesta>* · pista: *${usedPrefix}pista*` });
}
async function emojiquiz(ctx) {
  const { from, usedPrefix, reply } = ctx;
  const cur = quizzes.get(from);
  if (cur && Date.now() - cur.at < QUIZ_TTL) return reply({ text: `🧩 Ya hay un reto activo:\n\n${cur.q}\n\nResponde con *${usedPrefix}resp <respuesta>*.` });
  const q = startQuiz("emoji");
  quizzes.set(from, q);
  return reply({ text: `🎬 *Emoji quiz* — ¿qué película, serie o juego es?\n\n${q.q}\n\n(${QUIZ_TTL / 60e3} min · ${QUIZ_REWARD.emoji} monedas) Responde con *${usedPrefix}resp <respuesta>*` });
}
async function pista(ctx) {
  const q = quizzes.get(ctx.from);
  if (!q || Date.now() - q.at > QUIZ_TTL) return ctx.reply({ text: `No hay ningún reto activo. Usa *${ctx.usedPrefix}acertijo* o *${ctx.usedPrefix}emojiquiz*.` });
  q.hinted = true;
  const d = q.display;
  return ctx.reply({ text: `💡 Empieza con *${d[0].toUpperCase()}* y tiene ${d.replace(/\s+/g, "").length} letras. (La pista reduce el premio a la mitad.)` });
}
async function resp(ctx) {
  const { from, sender, args, msg, sock, usedPrefix, reply } = ctx;
  const q = quizzes.get(from);
  if (!q || Date.now() - q.at > QUIZ_TTL) {
    quizzes.delete(from);
    return reply({ text: `No hay ningún reto activo. Usa *${usedPrefix}acertijo* o *${usedPrefix}emojiquiz*.` });
  }
  const guess = H.plain(args.join(" "));
  if (!guess) return reply({ text: `Escribe tu respuesta: *${usedPrefix}resp <respuesta>*` });
  if (!q.answers.includes(guess)) return reply({ text: "❌ No es esa. ¡Sigue intentando!" });
  quizzes.delete(from);
  const reward = Math.floor(QUIZ_REWARD[q.type] / (q.hinted ? 2 : 1));
  payCoins(ctx, reward);
  return sock.sendMessage(from, { text: `✅ ¡${H.tag(sender)} acertó! Era *${q.display}*\n💰 +${H.fmt(reward)} monedas`, mentions: [sender] }, { quoted: msg });
}

const HANDLERS = {
  wordle: wordleCmd,
  buscaminas, minas: buscaminas, bm,
  acertijo, adivinanza: acertijo,
  emojiquiz,
  pista,
  resp, respuesta: resp,
};

module.exports = {
  name: Object.keys(HANDLERS),
  ownerOnly: false,
  _test: { wordleScore, WORDS, placeMines, reveal, renderMines, parseCell, startQuiz, quizzes, wordle, mines, RIDDLES, EMOJIS, SIZE },
  async run(ctx) {
    const h = HANDLERS[String(ctx.command || "").toLowerCase()];
    if (h) await h(ctx);
  },
};
