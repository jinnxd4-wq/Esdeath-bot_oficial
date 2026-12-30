/**
 * Word chain (cadena de palabras) — minijuego de grupo
 *
 * v2.6.144 · Arreglo reporte de Orlando: «#cadena stop no funciona y el
 * juego se queda activado». Causas: el prefijo del bot es «!» (configurable
 * por bot), así que «#cadena stop» nunca llegaba al switch de comandos; y
 * checkWordChain corre ANTES del despacho de comandos y solo ignoraba «!»,
 * así que se tragaba el mensaje como jugada inválida. Ahora:
 *  - stop/parar/detener/fin/terminar/cancelar funciona con !, # o sin
 *    prefijo («cadena stop»), desde el propio handler del juego.
 *  - Cualquier mensaje que parezca comando (!, #, ., /) no se consume
 *    como jugada.
 *  - Puede parar quien inició la partida, un admin del grupo o el owner;
 *    si un usuario normal lo intenta, se le responde por qué (antes,
 *    silencio o error de jugada).
 *  - Se guarda quién inició (startedBy) y se limpia estado y timer.
 */
const active = new Map(); // chat -> { lastWord, lastUser, used:Set, startedBy, startedAt, timeout }

const STOP_WORDS = new Set(["stop", "parar", "detener", "fin", "terminar", "cancelar", "salir"]);
const STOP_RE = /^[!#.\/]?\s*(?:cadena|wordchain|palabras)\s+(stop|parar|detener|fin|terminar|cancelar|salir)\b/i;

function normalize(w) {
  return String(w || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9áéíóúüñ]/gi, "");
}

function clearGame(from) {
  const game = active.get(from);
  if (game && game.timeout) clearTimeout(game.timeout);
  active.delete(from);
  return game;
}

async function canStop(game, sender, opts) {
  if (!sender) return true; // llamadas internas/legado sin remitente
  if (game && game.startedBy && sender === game.startedBy) return true;
  if (opts && opts.isOwner) return true;
  if (opts && typeof opts.isAdmin === "function") {
    try { if (await opts.isAdmin()) return true; } catch (_) {}
  }
  // Partidas viejas sin startedBy (de antes de la 144): cualquiera para,
  // para que ninguna partida quede atascada.
  if (game && !game.startedBy) return true;
  return false;
}

async function tryStop(sock, from, msg, sender, opts) {
  const game = active.get(from);
  if (!game) {
    await sock.sendMessage(from, { text: "🔗 No hay partida de cadena activa en este grupo." }, { quoted: msg });
    return true;
  }
  if (!(await canStop(game, sender, opts))) {
    await sock.sendMessage(from, {
      text: "🔗 Solo puede terminar la cadena quien la inició, un admin del grupo o el owner. Pídele a un admin que escriba *!cadena stop*.",
    }, { quoted: msg });
    return true;
  }
  const total = game.used ? game.used.size : 0;
  clearGame(from);
  await sock.sendMessage(from, {
    text: `🔗 Cadena de palabras *terminada*. Se jugaron *${total}* palabras.`,
  }, { quoted: msg });
  return true;
}

async function cmdWordChain(sock, from, msg, args, sender, opts) {
  const sub = String(args[0] || "").toLowerCase();
  if (STOP_WORDS.has(sub)) {
    return tryStop(sock, from, msg, sender, opts);
  }
  if (active.has(from)) {
    return sock.sendMessage(from, { text: "Ya hay una cadena activa. Escribe una palabra o *!cadena stop* para terminarla." }, { quoted: msg });
  }
  const start = normalize(args[0]) || "esdeath";
  active.set(from, {
    lastWord: start,
    lastUser: null,
    used: new Set([start]),
    startedBy: sender || null,
    startedAt: Date.now(),
    timeout: null,
  });
  return sock.sendMessage(from, {
    text:
      `🔗 *Cadena de palabras*\n\n` +
      `Palabra inicial: *${start}*\n` +
      `Escribe una palabra que empiece con *${start.slice(-1)}*.\n` +
      `Sin repetir. Cancela: *!cadena stop*`,
  }, { quoted: msg });
}

/** Devuelve true si consumió el mensaje como jugada (o como stop). */
async function checkWordChain(sock, msg, sender, from, body, opts) {
  const text = String(body || "").trim();
  // Stop con cualquier prefijo (o sin él), aunque el prefijo del bot sea
  // otro: es el arreglo del «#cadena stop» de Orlando. Solo responde el
  // socket que debe responder en el grupo (opts.canRespond, primario).
  if (STOP_RE.test(text)) {
    if (opts && opts.canRespond === false) return false;
    if (!active.has(from)) return false; // sin partida: que siga su curso
    return tryStop(sock, from, msg, sender, opts);
  }
  const game = active.get(from);
  if (!game) return false;
  // Ignorar comandos de cualquier prefijo conocido: nunca son jugada.
  if (/^[!#.\/]/.test(text)) return false;
  const word = normalize(text.split(/\s+/)[0]);
  if (!word || word.length < 2) return false;
  if (sender === game.lastUser) {
    await sock.sendMessage(from, { text: "⏳ Espera a que juegue otra persona." }, { quoted: msg });
    return true;
  }
  const need = game.lastWord.slice(-1);
  if (!word.startsWith(need)) {
    await sock.sendMessage(from, {
      text: `❌ Debe empezar con *${need}* (última: *${game.lastWord}*).`,
    }, { quoted: msg });
    return true;
  }
  if (game.used.has(word)) {
    await sock.sendMessage(from, { text: "❌ Esa palabra ya se usó." }, { quoted: msg });
    return true;
  }
  game.used.add(word);
  game.lastWord = word;
  game.lastUser = sender;
  await sock.sendMessage(from, {
    text: `✅ *${word}*\nSiguiente letra: *${word.slice(-1)}* · ${game.used.size} palabras`,
  }, { quoted: msg });
  return true;
}

module.exports = { cmdWordChain, checkWordChain, _active: active, _clearGame: clearGame, STOP_WORDS };
