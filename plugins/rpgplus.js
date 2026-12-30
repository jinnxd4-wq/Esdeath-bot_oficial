/**
 * plugins/rpgplus.js — Economía / RPG extra (usa la misma economía del bot)
 *  Mascotas : !adoptar <especie> [nombre] · !mimascota · !darcomida · !paseomascota
 *             !renombrar <nombre> · !soltarmascota confirmar · !topmascotas
 *  Aventura : !expedicion [corta|media|larga] · !cobrarexp
 *  Casino   : !blackjack <apuesta> | pedir | plantarse | doblar   (!veintiuna)
 *  Lotería  : !loteria [comprar <n>] [sortear]
 *  Logros   : !logros
 */
const H = require("../lib/plusHelpers");
const store = require("../lib/plusStore");

const SPECIES = {
  conejo: { e: "🐰", price: 600,   mult: 0.9 },
  perro:  { e: "🐶", price: 800,   mult: 1.0 },
  gato:   { e: "🐱", price: 800,   mult: 1.0 },
  zorro:  { e: "🦊", price: 2000,  mult: 1.3 },
  lobo:   { e: "🐺", price: 4500,  mult: 1.6 },
  dragon: { e: "🐲", price: 12000, mult: 2.2 },
};
const EXPEDITIONS = {
  corta: { ms: 30 * 60e3, min: 180,  max: 340,  xp: 40,  label: "30 min" },
  media: { ms: 2 * 3600e3, min: 700,  max: 1200,  xp: 120, label: "2 h" },
  larga: { ms: 6 * 3600e3, min: 2400, max: 3800, xp: 350, label: "6 h" },
};
const WALK_COOLDOWN = 60 * 60e3;
const BJ_MIN = 50, BJ_MAX = 100000, BJ_TTL = 5 * 60e3;
const LOTTERY_PRICE = 100, LOTTERY_MAX_TICKETS = 20, LOTTERY_DURATION = 24 * 3600e3;

const rpgOf = (u) => (u.rpg || (u.rpg = {}));
const xpNeeded = (lvl) => 100 * lvl;
const speciesList = () => Object.entries(SPECIES).map(([k, v]) => `${v.e} ${k} — ${H.fmt(v.price)}`).join("\n");

function hungerOf(p, now = Date.now()) {
  return Math.min(100, Math.floor(((now - (p.fedAt || now)) / 3600e3) * 4));
}
function addPetXp(p, xp) {
  p.xp = (p.xp || 0) + xp;
  let up = 0;
  while (p.xp >= xpNeeded(p.level)) { p.xp -= xpNeeded(p.level); p.level += 1; up += 1; }
  return up;
}
const petBonus = (p) => Math.min(4.5, (SPECIES[p.species]?.mult || 1) * (1 + 0.08 * (p.level - 1)));
const boosted = (u, amount) => (u.coinBoostUntil && u.coinBoostUntil > Date.now() ? amount * 2 : amount);

function bar(value, max, len = 10) {
  const n = Math.max(0, Math.min(len, Math.round((value / max) * len)));
  return "█".repeat(n) + "░".repeat(len - n);
}

// ───────────── Mascotas ─────────────
async function adoptar(ctx) {
  const { args, usedPrefix, command, reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const rpg = rpgOf(u);
  if (rpg.pet) return reply({ text: `🐾 Ya tienes a *${rpg.pet.name}*. Usa *${usedPrefix}mimascota* o *${usedPrefix}soltarmascota confirmar*.` });
  const key = String(args[0] || "").toLowerCase().replace("dragón", "dragon");
  const sp = SPECIES[key];
  if (!sp) return reply({ text: `🐾 *Adopta una mascota:*\n${speciesList()}\n\nUso: *${usedPrefix}${command} <especie> [nombre]*` });
  if ((u.wallet || 0) < sp.price) return reply({ text: `❌ Necesitas *${H.fmt(sp.price)}* monedas en la cartera (tienes ${H.fmt(u.wallet)}).` });
  const name = (args.slice(1).join(" ").trim() || key[0].toUpperCase() + key.slice(1)).slice(0, 20);
  u.wallet -= sp.price;
  rpg.pet = { species: key, name, level: 1, xp: 0, fedAt: Date.now(), adoptedAt: Date.now() };
  save();
  return reply({ text: `${sp.e} ¡Adoptaste a *${name}* por ${H.fmt(sp.price)} monedas!\nCuídalo con *${usedPrefix}darcomida* y *${usedPrefix}paseomascota*.` });
}

async function mascota(ctx) {
  const { usedPrefix, reply } = ctx;
  const { u } = H.ecoOf(ctx);
  const p = rpgOf(u).pet;
  if (!p) return reply({ text: `🐾 No tienes mascota. Mira las opciones con *${usedPrefix}adoptar*.` });
  const sp = SPECIES[p.species];
  const hunger = hungerOf(p);
  const walkLeft = Math.max(0, (rpgOf(u).lastWalk || 0) + WALK_COOLDOWN - Date.now());
  const mood = hunger >= 70 ? "😫 hambrienta" : hunger >= 35 ? "😐 con apetito" : "😄 feliz";
  return reply({
    text:
      `${sp.e} *${p.name}* (${p.species})\n` +
      `🎖️ Nivel *${p.level}*  ${bar(p.xp, xpNeeded(p.level))} ${p.xp}/${xpNeeded(p.level)} XP\n` +
      `🍖 Hambre: ${bar(hunger, 100)} ${hunger}%  ${mood}\n` +
      `💰 Bonus de recompensas: x${petBonus(p).toFixed(2)}\n` +
      `🦮 Paseo: ${walkLeft ? `en ${H.fmtDuration(walkLeft)}` : "¡listo!"}`,
  });
}

async function alimentar(ctx) {
  const { usedPrefix, reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const p = rpgOf(u).pet;
  if (!p) return reply({ text: `🐾 No tienes mascota. Usa *${usedPrefix}adoptar*.` });
  const hunger = hungerOf(p);
  if (hunger < 10) return reply({ text: `🍖 *${p.name}* no tiene hambre ahora (${hunger}%).` });
  const cost = 25 + 5 * p.level;
  if ((u.wallet || 0) < cost) return reply({ text: `❌ La comida cuesta *${H.fmt(cost)}* monedas.` });
  u.wallet -= cost;
  p.fedAt = Date.now();
  const ups = addPetXp(p, 15);
  save();
  return reply({ text: `🍖 Alimentaste a *${p.name}* por ${H.fmt(cost)} monedas. +15 XP${ups ? `\n🎉 ¡Subió al nivel *${p.level}*!` : ""}` });
}

async function pasear(ctx) {
  const { usedPrefix, reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const rpg = rpgOf(u), p = rpg.pet;
  if (!p) return reply({ text: `🐾 No tienes mascota. Usa *${usedPrefix}adoptar*.` });
  const left = (rpg.lastWalk || 0) + WALK_COOLDOWN - Date.now();
  if (left > 0) return reply({ text: `🦮 *${p.name}* está cansado. Vuelve en *${H.fmtDuration(left)}*.` });
  if (hungerOf(p) >= 70) return reply({ text: `😫 *${p.name}* tiene demasiada hambre para pasear. Usa *${usedPrefix}darcomida*.` });
  const gain = Math.round(boosted(u, H.rand(100, 260) * petBonus(p)));
  u.wallet = (u.wallet || 0) + gain;
  rpg.lastWalk = Date.now();
  const ups = addPetXp(p, 25);
  save();
  return reply({ text: `🦮 Paseaste con *${p.name}* y encontraron *${H.fmt(gain)}* monedas 💰\n+25 XP${ups ? `\n🎉 ¡Subió al nivel *${p.level}*!` : ""}` });
}

async function renombrar(ctx) {
  const { args, usedPrefix, command, reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const p = rpgOf(u).pet;
  if (!p) return reply({ text: "🐾 No tienes mascota." });
  const name = args.join(" ").trim().slice(0, 20);
  if (!name) return reply({ text: `Uso: *${usedPrefix}${command} <nombre>*` });
  p.name = name; save();
  return reply({ text: `✏️ Ahora se llama *${name}*.` });
}

async function soltarmascota(ctx) {
  const { args, usedPrefix, command, reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const rpg = rpgOf(u);
  if (!rpg.pet) return reply({ text: "🐾 No tienes mascota." });
  if (String(args[0] || "").toLowerCase() !== "confirmar") return reply({ text: `⚠️ Perderás a *${rpg.pet.name}* (nivel ${rpg.pet.level}) sin reembolso.\nConfirma con *${usedPrefix}${command} confirmar*.` });
  const n = rpg.pet.name; rpg.pet = null; rpg.exp = null; save();
  return reply({ text: `👋 Dejaste ir a *${n}*.` });
}

async function topmascotas(ctx) {
  const { sock, from, msg } = ctx;
  const economy = H.getEconomy(ctx);
  const db = economy.loadEconomy();
  const rows = Object.entries(db).filter(([, u]) => u && u.rpg && u.rpg.pet)
    .map(([jid, u]) => ({ jid, ...u.rpg.pet })).sort((a, b) => b.level - a.level || b.xp - a.xp).slice(0, 10);
  if (!rows.length) return ctx.reply({ text: "🐾 Aún nadie tiene mascota." });
  const text = "🏆 *Top mascotas*\n" + rows.map((r, i) =>
    `${i + 1}. ${SPECIES[r.species].e} *${r.name}* — nivel ${r.level} (${H.tag(r.jid)})`).join("\n");
  return sock.sendMessage(from, { text, mentions: rows.map((r) => r.jid) }, { quoted: msg });
}

// ───────────── Expediciones ─────────────
async function expedicion(ctx) {
  const { args, usedPrefix, command, reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const rpg = rpgOf(u), p = rpg.pet;
  if (!p) return reply({ text: `🐾 Necesitas una mascota para explorar. Usa *${usedPrefix}adoptar*.` });
  const type = String(args[0] || "").toLowerCase();
  if (rpg.exp) {
    const left = rpg.exp.endsAt - Date.now();
    return reply({ text: left > 0
      ? `🧭 *${p.name}* sigue explorando (${rpg.exp.type}). Vuelve en *${H.fmtDuration(left)}*.`
      : `🧭 *${p.name}* ya volvió. Cobra con *${usedPrefix}cobrarexp*.` });
  }
  const ex = EXPEDITIONS[type];
  if (!ex) {
    return reply({ text: "🧭 *Expediciones* (tu mascota trae monedas y XP):\n" +
      Object.entries(EXPEDITIONS).map(([k, v]) => `• *${k}* — ${v.label} · ${H.fmt(v.min)}-${H.fmt(v.max)} monedas`).join("\n") +
      `\n\nUso: *${usedPrefix}${command} <corta|media|larga>*` });
  }
  if (hungerOf(p) >= 60) return reply({ text: `😫 *${p.name}* tiene mucha hambre para explorar. Usa *${usedPrefix}darcomida*.` });
  rpg.exp = { type, endsAt: Date.now() + ex.ms };
  save();
  return reply({ text: `🧭 *${p.name}* salió de expedición *${type}* (${ex.label}). Cobra con *${usedPrefix}cobrarexp*.` });
}

async function cobrarexp(ctx) {
  const { reply } = ctx;
  const { u, save } = H.ecoOf(ctx);
  const rpg = rpgOf(u), p = rpg.pet;
  if (!p || !rpg.exp) return reply({ text: `🧭 No hay ninguna expedición en curso. Usa *${ctx.usedPrefix}expedicion*.` });
  const left = rpg.exp.endsAt - Date.now();
  if (left > 0) return reply({ text: `🧭 *${p.name}* aún no vuelve. Faltan *${H.fmtDuration(left)}*.` });
  const ex = EXPEDITIONS[rpg.exp.type];
  const failed = Math.random() < 0.1;
  let gain = Math.round(boosted(u, H.rand(ex.min, ex.max) * petBonus(p)));
  if (failed) gain = Math.round(gain / 2);
  u.wallet = (u.wallet || 0) + gain;
  const ups = addPetXp(p, failed ? Math.round(ex.xp / 2) : ex.xp);
  rpg.exp = null;
  rpg.expDone = (rpg.expDone || 0) + 1;
  save();
  return reply({ text: `${failed ? "😬 La expedición tuvo problemas..." : "🎒 ¡Expedición exitosa!"}\n💰 +${H.fmt(gain)} monedas\n✨ +${failed ? Math.round(ex.xp / 2) : ex.xp} XP${ups ? `\n🎉 *${p.name}* subió al nivel *${p.level}*` : ""}` });
}

// ───────────── Blackjack ─────────────
const games = new Map(); // `${from}:${sender}` → partida
const SUITS = ["♠️", "♥️", "♦️", "♣️"], RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function newDeck() {
  const d = [];
  for (const s of SUITS) for (const r of RANKS) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
function handValue(hand) {
  let total = 0, aces = 0;
  for (const c of hand) {
    if (c.r === "A") { aces++; total += 11; }
    else if ("JQK".includes(c.r)) total += 10;
    else total += Number(c.r);
  }
  while (total > 21 && aces) { total -= 10; aces--; }
  return total;
}
const isBlackjack = (hand) => hand.length === 2 && handValue(hand) === 21;
const showHand = (hand) => hand.map((c) => `${c.r}${c.s}`).join(" ");

function bjBoard(g, hideDealer) {
  return `🃏 *Blackjack* — apuesta ${H.fmt(g.bet)}\n` +
    `Tú: ${showHand(g.player)} = *${handValue(g.player)}*\n` +
    `Crupier: ${hideDealer ? `${g.dealer[0].r}${g.dealer[0].s} ❓` : `${showHand(g.dealer)} = *${handValue(g.dealer)}*`}`;
}

/** Resuelve la partida: paga y devuelve el texto final. */
function bjFinish(ctx, g, key) {
  while (handValue(g.dealer) < 17) g.dealer.push(g.deck.pop());
  const p = handValue(g.player), d = handValue(g.dealer);
  let payout = 0, result;
  if (p > 21) result = "💥 Te pasaste. Pierdes la apuesta.";
  else if (isBlackjack(g.player) && !isBlackjack(g.dealer)) { payout = Math.floor(g.bet * 2.5); result = "🎉 ¡*BLACKJACK*! Pago 3:2."; }
  else if (d > 21 || p > d) { payout = g.bet * 2; result = "🎉 ¡Ganaste!"; }
  else if (p === d) { payout = g.bet; result = "🤝 Empate. Recuperas tu apuesta."; }
  else result = "😔 El crupier gana.";
  const { u, save } = H.ecoOf(ctx);
  if (payout) u.wallet = (u.wallet || 0) + payout;
  if (payout > g.bet) rpgOf(u).bjWins = (rpgOf(u).bjWins || 0) + 1;
  save();
  games.delete(key);
  const net = payout - g.bet;
  return `${bjBoard(g, false)}\n\n${result}\n${net > 0 ? `💰 +${H.fmt(net)}` : net < 0 ? `💸 -${H.fmt(-net)}` : "💰 ±0"} · Cartera: ${H.fmt(u.wallet)}`;
}

async function blackjack(ctx) {
  const { from, sender, args, usedPrefix, command, reply } = ctx;
  const key = `${from}:${sender}`;
  let g = games.get(key);
  if (g && Date.now() - g.at > BJ_TTL) {
    games.delete(key); g = null;
    await reply({ text: "⌛ Tu partida anterior expiró y perdiste la apuesta." });
  }
  const sub = String(args[0] || "").toLowerCase();
  const act = { pedir: "hit", hit: "hit", carta: "hit", h: "hit", plantarse: "stand", quedarme: "stand", stand: "stand", s: "stand", doblar: "double", double: "double", d: "double" }[sub];

  if (act) {
    if (!g) return reply({ text: `🃏 No tienes partida. Empieza con *${usedPrefix}${command} <apuesta>*.` });
    g.at = Date.now();
    if (act === "hit") {
      g.player.push(g.deck.pop()); g.first = false;
      if (handValue(g.player) >= 21) return reply({ text: bjFinish(ctx, g, key) });
    } else if (act === "double") {
      if (!g.first) return reply({ text: "❌ Solo puedes doblar en tu primera jugada." });
      const { u, save } = H.ecoOf(ctx);
      if ((u.wallet || 0) < g.bet) return reply({ text: "❌ No tienes monedas suficientes para doblar." });
      u.wallet -= g.bet; save(); g.bet *= 2;
      g.player.push(g.deck.pop());
      return reply({ text: bjFinish(ctx, g, key) });
    } else {
      return reply({ text: bjFinish(ctx, g, key) });
    }
    return reply({ text: `${bjBoard(g, true)}\n\n*${usedPrefix}${command} pedir* · *plantarse*` });
  }

  if (g) return reply({ text: `${bjBoard(g, true)}\n\nTienes una partida activa: *${usedPrefix}${command} pedir* · *plantarse*${g.first ? " · *doblar*" : ""}` });
  const bet = parseInt(sub, 10);
  if (!bet || bet < BJ_MIN || bet > BJ_MAX) return reply({ text: `🃏 *Blackjack*\nUso: *${usedPrefix}${command} <apuesta>* (${H.fmt(BJ_MIN)}-${H.fmt(BJ_MAX)})\nLuego: *pedir* · *plantarse* · *doblar*\nBlackjack paga 3:2.` });
  const { u, save } = H.ecoOf(ctx);
  if ((u.wallet || 0) < bet) return reply({ text: `❌ No tienes tanto en la cartera (${H.fmt(u.wallet)}).` });
  u.wallet -= bet; save();
  const deck = newDeck();
  g = { bet, deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], at: Date.now(), first: true };
  games.set(key, g);
  if (isBlackjack(g.player) || isBlackjack(g.dealer)) return reply({ text: bjFinish(ctx, g, key) });
  return reply({ text: `${bjBoard(g, true)}\n\n*${usedPrefix}${command} pedir* · *plantarse* · *doblar*` });
}

// ───────────── Lotería ─────────────
const lotteryTimers = new Map();

function drawLottery(chatId, economy) {
  const data = store.load("loteria.json", {});
  const r = data[chatId];
  if (!r || !r.endsAt || r.endsAt > Date.now()) return null;
  const entries = Object.entries(r.tickets || {});
  delete data[chatId];
  store.save("loteria.json");
  if (!entries.length) return null;
  const total = entries.reduce((s, [, n]) => s + n, 0);
  let roll = Math.random() * total, winner = entries[0][0];
  for (const [jid, n] of entries) { roll -= n; if (roll <= 0) { winner = jid; break; } }
  const prize = Math.floor(r.pot * 0.9);
  const db = economy.loadEconomy();
  const u = economy.getEcoUser(db, winner);
  u.wallet = (u.wallet || 0) + prize;
  rpgOf(u).lotteryWins = (rpgOf(u).lotteryWins || 0) + 1;
  economy.saveEconomy(db);
  return { winner, prize, pot: r.pot, players: entries.length, total };
}
const lotteryText = (w) =>
  `🎟️ *¡Lotería cerrada!*\n🏆 Ganador: ${H.tag(w.winner)}\n💰 Premio: *${H.fmt(w.prize)}* monedas (bote ${H.fmt(w.pot)}, 10% de comisión)\n👥 ${w.players} jugador(es), ${w.total} boleto(s)`;

async function loteria(ctx) {
  const { sock, from, sender, args, usedPrefix, command, reply } = ctx;
  if (!H.isGroupJid(from)) return reply({ text: "❌ La lotería funciona en grupos." });
  const economy = H.getEconomy(ctx);
  const done = drawLottery(from, economy);
  if (done) await sock.sendMessage(from, { text: lotteryText(done), mentions: [done.winner] });

  const data = store.load("loteria.json", {});
  const sub = String(args[0] || "").toLowerCase();

  if (["comprar", "buy", "boleto", "boletos"].includes(sub)) {
    const n = Math.max(1, parseInt(args[1], 10) || 1);
    const r = data[from] || (data[from] = { endsAt: 0, pot: 0, tickets: {} });
    const have = r.tickets[sender] || 0;
    if (have + n > LOTTERY_MAX_TICKETS) return reply({ text: `❌ Máximo ${LOTTERY_MAX_TICKETS} boletos por persona (tienes ${have}).` });
    const { u, save } = H.ecoOf(ctx);
    const cost = n * LOTTERY_PRICE;
    if ((u.wallet || 0) < cost) return reply({ text: `❌ ${n} boleto(s) cuestan *${H.fmt(cost)}* monedas.` });
    u.wallet -= cost; save();
    r.tickets[sender] = have + n;
    r.pot += cost;
    if (!r.endsAt) r.endsAt = Date.now() + LOTTERY_DURATION;
    store.save("loteria.json");
    if (!lotteryTimers.has(from) || r.endsAt - Date.now() > 0) {
      clearTimeout(lotteryTimers.get(from));
      const t = setTimeout(async () => {
        lotteryTimers.delete(from);
        try { const w = drawLottery(from, economy); if (w) await sock.sendMessage(from, { text: lotteryText(w), mentions: [w.winner] }); } catch (_) {}
      }, Math.min(2 ** 31 - 1, r.endsAt - Date.now() + 500));
      if (t.unref) t.unref();
      lotteryTimers.set(from, t);
    }
    return reply({ text: `🎟️ Compraste *${n}* boleto(s) por ${H.fmt(cost)}. Tienes ${r.tickets[sender]} · Bote: *${H.fmt(r.pot)}*\nCierra en ${H.fmtDuration(r.endsAt - Date.now())}.` });
  }

  if (sub === "sortear") {
    if (!(await H.adminOnly(ctx))) return;
    const r = data[from];
    if (!r || !Object.keys(r.tickets || {}).length) return reply({ text: "🎟️ No hay boletos vendidos." });
    r.endsAt = Date.now() - 1; store.save("loteria.json");
    const w = drawLottery(from, economy);
    return sock.sendMessage(from, { text: lotteryText(w), mentions: [w.winner] });
  }

  const r = data[from];
  if (!r || !Object.keys(r.tickets || {}).length) {
    return reply({ text: `🎟️ *Lotería del grupo*\nNo hay ronda activa.\nBoleto: ${H.fmt(LOTTERY_PRICE)} monedas · dura 24 h desde el primer boleto.\nCompra con *${usedPrefix}${command} comprar <n>*` });
  }
  const players = Object.keys(r.tickets).length;
  return reply({ text: `🎟️ *Lotería del grupo*\n💰 Bote: *${H.fmt(r.pot)}* · 👥 ${players} jugador(es)\n🎫 Tus boletos: ${r.tickets[sender] || 0}\n⏳ Cierra en ${H.fmtDuration(r.endsAt - Date.now())}\nCompra con *${usedPrefix}${command} comprar <n>*` });
}

// ───────────── Logros ─────────────
const ACHIEVEMENTS = [
  { id: "rico1",  name: "Ahorrador",        desc: "Tener 10,000 monedas",          reward: 200,  ok: (u) => (u.wallet || 0) + (u.bank || 0) >= 1e4 },
  { id: "rico2",  name: "Adinerado",        desc: "Tener 100,000 monedas",         reward: 1000, ok: (u) => (u.wallet || 0) + (u.bank || 0) >= 1e5 },
  { id: "rico3",  name: "Millonario",       desc: "Tener 1,000,000 monedas",       reward: 5000, ok: (u) => (u.wallet || 0) + (u.bank || 0) >= 1e6 },
  { id: "racha7", name: "Constante",        desc: "Racha diaria de 7",             reward: 500,  ok: (u) => (u.streak || 0) >= 7 },
  { id: "racha30", name: "Imparable",       desc: "Racha diaria de 30",            reward: 3000, ok: (u) => (u.streak || 0) >= 30 },
  { id: "pet",    name: "Mejor amigo",      desc: "Adoptar una mascota",           reward: 300,  ok: (u) => Boolean(u.rpg?.pet) },
  { id: "pet5",   name: "Entrenador",       desc: "Mascota nivel 5",               reward: 600,  ok: (u) => (u.rpg?.pet?.level || 0) >= 5 },
  { id: "pet10",  name: "Maestro de bestias", desc: "Mascota nivel 10",            reward: 1500, ok: (u) => (u.rpg?.pet?.level || 0) >= 10 },
  { id: "exp10",  name: "Explorador",       desc: "10 expediciones completadas",   reward: 800,  ok: (u) => (u.rpg?.expDone || 0) >= 10 },
  { id: "bj10",   name: "As del casino",    desc: "Ganar 10 partidas de blackjack", reward: 800, ok: (u) => (u.rpg?.bjWins || 0) >= 10 },
  { id: "lot",    name: "Suertudo",         desc: "Ganar la lotería",              reward: 500,  ok: (u) => (u.rpg?.lotteryWins || 0) >= 1 },
  { id: "wordle5", name: "Palabrero",       desc: "Ganar 5 partidas de wordle",    reward: 600,  ok: (u) => (u.rpg?.wordleWins || 0) >= 5 },
  { id: "bm3",    name: "Desactivador",     desc: "Ganar 3 de buscaminas",         reward: 600,  ok: (u) => (u.rpg?.bmWins || 0) >= 3 },
];

async function logros(ctx) {
  const { u, save } = H.ecoOf(ctx);
  const rpg = rpgOf(u);
  rpg.ach = rpg.ach || {};
  let bonus = 0; const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (!rpg.ach[a.id] && a.ok(u)) { rpg.ach[a.id] = Date.now(); bonus += a.reward; fresh.push(a); }
  }
  if (bonus) { u.wallet = (u.wallet || 0) + bonus; save(); }
  const total = ACHIEVEMENTS.filter((a) => rpg.ach[a.id]).length;
  let text = `🏅 *Logros* (${total}/${ACHIEVEMENTS.length})\n` +
    ACHIEVEMENTS.map((a) => `${rpg.ach[a.id] ? "✅" : "🔒"} *${a.name}* — ${a.desc} (${H.fmt(a.reward)})`).join("\n");
  if (fresh.length) text += `\n\n🎉 ¡Desbloqueaste ${fresh.map((a) => `*${a.name}*`).join(", ")}! +${H.fmt(bonus)} monedas`;
  return ctx.reply({ text });
}

const HANDLERS = {
  adoptar, mimascota: mascota, mipet: mascota,
  darcomida: alimentar, alimentarpet: alimentar,
  paseomascota: pasear, paseopet: pasear,
  renombrar, soltarmascota, topmascotas,
  expedicion, cobrarexp,
  blackjack, veintiuna: blackjack,
  loteria,
  logros,
};

module.exports = {
  name: Object.keys(HANDLERS),
  ownerOnly: false,
  _test: { handValue, isBlackjack, hungerOf, addPetXp, drawLottery, games, ACHIEVEMENTS },
  async run(ctx) {
    const h = HANDLERS[String(ctx.command || "").toLowerCase()];
    if (h) await h(ctx);
  },
};
