/**
 * Word chain (cadena de palabras) — minijuego de grupo
 */
const active = new Map(); // chat -> { lastWord, lastUser, used: Set, timeout }

function normalize(w) {
  return String(w || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9áéíóúüñ]/gi, "");
}

async function cmdWordChain(sock, from, msg, args) {
  const sub = String(args[0] || "").toLowerCase();
  if (sub === "stop" || sub === "fin") {
    if (active.has(from)) {
      active.delete(from);
      return sock.sendMessage(from, { text: "🔗 Cadena de palabras *terminada*." }, { quoted: msg });
    }
    return sock.sendMessage(from, { text: "No hay partida activa." }, { quoted: msg });
  }
  if (active.has(from)) {
    return sock.sendMessage(from, { text: "Ya hay una cadena activa. Escribe una palabra o *!cadena stop*." }, { quoted: msg });
  }
  const start = normalize(args[0]) || "esdeath";
  active.set(from, {
    lastWord: start,
    lastUser: null,
    used: new Set([start]),
    startedAt: Date.now(),
  });
  return sock.sendMessage(from, {
    text:
      `🔗 *Cadena de palabras*\n\n` +
      `Palabra inicial: *${start}*\n` +
      `Escribe una palabra que empiece con *${start.slice(-1)}*.\n` +
      `Sin repetir. Cancela: *!cadena stop*`,
  }, { quoted: msg });
}

/** Devuelve true si consumió el mensaje como jugada. */
async function checkWordChain(sock, msg, sender, from, body) {
  const game = active.get(from);
  if (!game) return false;
  const word = normalize(body.trim().split(/\s+/)[0]);
  if (!word || word.length < 2) return false;
  // Ignorar comandos
  if (body.trim().startsWith("!")) return false;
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

module.exports = { cmdWordChain, checkWordChain };
