// ── economy.js ────────────────────────────────────────────────────────────────
// Sistema de economía para Nightdrive-bot
// Almacenamiento: JSON local en ./data/economy.json

const fs   = require("fs");
const path = require("path");
const settings = require("./settings");

// Usa settings.storage.dataDir (env DATA_DIR) para poder apuntar a un
// Volume persistente en Railway y que la economía no se borre en cada redeploy.
const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(process.cwd(), rawDataDir);
const DATA_PATH = path.join(DATA_DIR, "economy.json");

// ── Helpers de DB ─────────────────────────────────────────────────────────────

// BUG FIX (crítico): antes loadDB()/saveDB() usaban fs.readFileSync/
// writeFileSync — SÍNCRONOS y BLOQUEANTES — en CADA comando de economía,
// reescribiendo el archivo COMPLETO cada vez. A medida que crece
// economy.json (más usuarios), cada escritura tarda más y congela TODO el
// proceso de Node (incluida la conexión de WhatsApp) durante ese lapso. Si
// el bloqueo dura lo suficiente, WhatsApp puede matar la conexión sin que
// llegue el evento "close", dejando el bot "vivo" en consola pero sin
// responder nunca más. Ahora: se lee una sola vez y se cachea en memoria,
// y el guardado es asíncrono y encolado (nunca bloquea el event loop).
let _dbCache = null;
let _writeQueue = Promise.resolve();

function loadDB() {
  if (_dbCache) return _dbCache;
  if (!fs.existsSync(path.dirname(DATA_PATH))) {
    fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  }
  if (!fs.existsSync(DATA_PATH)) {
    fs.writeFileSync(DATA_PATH, JSON.stringify({}));
  }
  try {
    _dbCache = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  } catch {
    _dbCache = {};
  }
  return _dbCache;
}

function saveDB(db) {
  _dbCache = db;
  _writeQueue = _writeQueue
    .then(() => fs.promises.writeFile(DATA_PATH, JSON.stringify(db, null, 2)))
    .catch((err) => console.error("economy.js: error guardando economy.json →", err?.message || err));
}

function getUser(db, userId) {
  if (!db[userId]) {
    db[userId] = {
      wallet:    0,
      bank:      0,
      lastDaily: 0,
      lastWork:  0,
      lastCrime: 0,
      lastSlut:  0,
      lastSteal: 0,
      streak:        0,
      lastMonthly:   0,
      monthlyStreak: 0,
      lastCoffer:    0,
      lastAdventure: 0,
      lastDungeon:   0,
      lastHunt:      0,
      lastFish:      0,
      lastMine:      0,
      lastInvoke:    0,
      lastWeekly:    0,
      health:    100,
      maxHealth: 100,
      // ── Tienda/Inventario ──
      inventory:    {},   // { itemId: cantidad }
      luckyUntil:   0,    // timestamp: mientras esté activo, +% de éxito en exploraciones
      coinBoostUntil: 0,  // timestamp: mientras esté activo, coins x2 en recompensas
      // ── Préstamos / Negocios / Inversión ──
      loan: null,           // { principal, remaining, interestRate, nextDue, installmentsLeft, totalInstallments }
      creditScore: 100,     // 0-100, afecta límite de préstamo
      loansPaid: 0,
      loansDefaulted: 0,
      business: null,       // { type, level, lastCollect, totalEarned }
      lastInvest: 0,
      pendingDuel: null,    // { from, amount, expires }
    };
  }
  const u = db[userId];
  // Migración suave para usuarios antiguos
  if (u.loan === undefined) u.loan = null;
  if (u.creditScore === undefined) u.creditScore = 100;
  if (u.loansPaid === undefined) u.loansPaid = 0;
  if (u.loansDefaulted === undefined) u.loansDefaulted = 0;
  if (u.business === undefined) u.business = null;
  if (u.lastInvest === undefined) u.lastInvest = 0;
  if (u.pendingDuel === undefined) u.pendingDuel = null;
  if (!u.inventory) u.inventory = {};
  return u;
}

function fmt(n) {
  return Number(n).toLocaleString("es");
}

function cooldownLeft(last, seconds) {
  const diff = Math.floor((Date.now() - last) / 1000);
  return diff < seconds ? seconds - diff : 0;
}

// ── Premium (sub-bot) ─────────────────────────────────────────────────────────
// main.js registra un checker con setPremiumChecker(() => isSubBotPremium(sock)).
// Así economy puede aplicar beneficios sin acoplarse al motor de sub-bots.
const PREMIUM = {
  cooldownFactor: 0.4,   // cooldowns al 40% (60% menos tiempo de espera)
  rewardMult: 2,         // ×2 en recompensas de economía
  shopDiscount: 0.2,     // −20% en toda la tienda
  loanInterest: 0.08,    // préstamos al 8% (normal: 12%)
  loanLimitMult: 1.25,   // +25% de límite de crédito
  businessIncomeMult: 1.25, // negocios producen +25%
  businessCapHours: 72,  // acumulación máxima de negocio: 72h (normal: 48h)
  investWinChance: 0.55, // !invertir: prob. de ganancia (normal: 0.45)
  investPartialUntil: 0.92, // !invertir: límite de "recuperación parcial" (normal: 0.85)
  interestDailyRate: 0.015, // !interes: 1.5% diario sobre el banco
  interestMaxDays: 7,    // !interes: días acumulables sin cobrar
  interestBaseCap: 1000000, // !interes: saldo máximo que rinde interés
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
function premiumCdSeconds(baseSeconds, sock) {
  if (!isPremiumSock(sock)) return baseSeconds;
  return Math.max(1, Math.floor(baseSeconds * PREMIUM.cooldownFactor));
}
function applyPremiumReward(amount, sock) {
  if (!isPremiumSock(sock)) return { amount, premium: false };
  return { amount: Math.floor(amount * PREMIUM.rewardMult), premium: true };
}
function premiumTag(sock) {
  return isPremiumSock(sock) ? " 🔥" : "";
}
function premiumMultLabel() {
  return `×${PREMIUM.rewardMult} premium`;
}
// Precio de tienda con descuento premium
function shopPrice(item, sock) {
  if (!isPremiumSock(sock)) return item.price;
  return Math.max(1, Math.floor(item.price * (1 - PREMIUM.shopDiscount)));
}
// Negocios: multiplicador de ingresos y tope de acumulación (horas)
function businessIncomeMult(sock) {
  return isPremiumSock(sock) ? PREMIUM.businessIncomeMult : 1;
}
function businessCapHours(sock) {
  return isPremiumSock(sock) ? PREMIUM.businessCapHours : 48;
}

// Booster de coins (!buy coin_boost): duplica una recompensa mientras esté activo
function applyCoinBoost(user, amount) {
  const boosted = user.coinBoostUntil && user.coinBoostUntil > Date.now();
  return { amount: boosted ? amount * 2 : amount, boosted };
}

function fmtTime(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ── Tienda ────────────────────────────────────────────────────────────────────
const SHOP_ITEMS = {
  potion: {
    id: "potion", name: "🧪 Poción de vida", price: 300,
    desc: "Restaura 50 de salud al usarla (!usar potion).",
    type: "consumable",
  },
  shield: {
    id: "shield", name: "🛡️ Escudo anti-robo", price: 500,
    desc: "Se consume solo la próxima vez que alguien te use !steal contra ti, cancelando el robo.",
    type: "consumable",
  },
  luck_charm: {
    id: "luck_charm", name: "🍀 Amuleto de suerte", price: 800,
    desc: "+15% de probabilidad de éxito en exploraciones (aventura/mazmorra/cazar/pescar/minar) durante 1 hora.",
    type: "buff", buffField: "luckyUntil", durationMs: 3600000,
  },
  coin_boost: {
    id: "coin_boost", name: "⚡ Booster de coins", price: 600,
    desc: "Duplica las coins que ganes en !work, !daily, !crime y exploraciones durante 1 hora.",
    type: "buff", buffField: "coinBoostUntil", durationMs: 3600000,
  },
};

async function cmdShop(sock, from) {
  const prem = isPremiumSock(sock);
  const lines = Object.values(SHOP_ITEMS).map((it) => {
    const priceTxt = prem
      ? `~${fmt(it.price)}~ *${fmt(shopPrice(it, sock))} coins* 🔥`
      : `${fmt(it.price)} coins`;
    return `*${it.name}* — ${priceTxt}\n> ${it.desc}\n> id: \`${it.id}\``;
  });
  await sock.sendMessage(from, {
    text:
      `🛒 *Tienda*\n\n${lines.join("\n\n")}\n\n` +
      (prem ? `🔥 *Descuento premium:* −${Math.round(PREMIUM.shopDiscount * 100)}% en toda la tienda.\n\n` : "") +
      `Uso: *!buy <id> [cantidad]* — Ej: *!buy potion 2*`,
  });
}

async function cmdBuyItem(sock, from, sender, itemIdArg, qtyArg) {
  const item = SHOP_ITEMS[(itemIdArg || "").toLowerCase()];
  if (!item) {
    return sock.sendMessage(from, {
      text: `❌ Ítem no encontrado. Usa *!shop* para ver la lista.`,
    });
  }
  const qty = Math.max(1, parseInt(qtyArg) || 1);
  const unitPrice = shopPrice(item, sock); // −20% si el bot es premium
  const cost = unitPrice * (item.type === "buff" ? 1 : qty); // los buffs no se pueden comprar en cantidad (solo extienden duración)

  const db   = loadDB();
  const user = getUser(db, sender);
  if (user.wallet < cost) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)} coins*\n🛒 Necesitas: *${fmt(cost)} coins*`,
    });
  }

  user.wallet -= cost;
  if (item.type === "buff") {
    const now = Date.now();
    const base = user[item.buffField] > now ? user[item.buffField] : now;
    user[item.buffField] = base + item.durationMs;
  } else {
    user.inventory[item.id] = (user.inventory[item.id] || 0) + qty;
  }
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `✅ Compraste *${item.type === "buff" ? 1 : qty}x ${item.name}* por *${fmt(cost)} coins*.${isPremiumSock(sock) ? " 🔥 _(−" + Math.round(PREMIUM.shopDiscount * 100) + "% premium)_" : ""}\n` +
      `💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdInventory(sock, from, sender, mentionedJid) {
  const target = mentionedJid || sender;
  const db   = loadDB();
  const user = getUser(db, target);
  saveDB(db);

  const entries = Object.entries(user.inventory || {}).filter(([, n]) => n > 0);
  const itemsText = entries.length
    ? entries.map(([id, n]) => `• ${SHOP_ITEMS[id]?.name || id} x${n}`).join("\n")
    : "_Vacío_";

  const now = Date.now();
  const buffs = [];
  if (user.luckyUntil > now) buffs.push(`🍀 Suerte activa (${fmtTime(Math.floor((user.luckyUntil - now) / 1000))})`);
  if (user.coinBoostUntil > now) buffs.push(`⚡ Coins x2 activo (${fmtTime(Math.floor((user.coinBoostUntil - now) / 1000))})`);

  const tag = `@${target.split("@")[0]}`;
  await sock.sendMessage(from, {
    text:
      `🎒 *Inventario de ${tag}*\n\n${itemsText}` +
      (buffs.length ? `\n\n*Efectos activos:*\n${buffs.join("\n")}` : ""),
    mentions: [target],
  });
}

async function cmdUseItem(sock, from, sender, itemIdArg) {
  const id = (itemIdArg || "").toLowerCase();
  const item = SHOP_ITEMS[id];
  if (!item || item.type !== "consumable") {
    return sock.sendMessage(from, { text: `Uso: *!usar <potion|shield>*` });
  }

  const db   = loadDB();
  const user = getUser(db, sender);
  if (!(user.inventory[id] > 0)) {
    return sock.sendMessage(from, { text: `❌ No tienes *${item.name}* en tu inventario.` });
  }

  if (id === "potion") {
    if (user.health >= user.maxHealth) {
      return sock.sendMessage(from, { text: "❤️ Ya tienes la salud al máximo." });
    }
    user.inventory.potion -= 1;
    user.health = Math.min(user.maxHealth, user.health + 50);
    saveDB(db);
    return sock.sendMessage(from, {
      text: `🧪 Usaste una poción. ${healthBar(user.health, user.maxHealth)} *${user.health}/${user.maxHealth}*`,
    });
  }

  if (id === "shield") {
    return sock.sendMessage(from, {
      text: `🛡️ El escudo se activa solo automáticamente la próxima vez que intenten robarte con *!steal*. No hace falta usarlo a mano.`,
    });
  }
}

// ── Comandos ──────────────────────────────────────────────────────────────────
// ── Comandos ──────────────────────────────────────────────────────────────────

async function cmdBalance(sock, from, sender, mentionedJid) {
  const db   = loadDB();
  const target = mentionedJid || sender;
  const user = getUser(db, target);
  saveDB(db);

  const tag = `@${target.split("@")[0]}`;
  await sock.sendMessage(from, {
    text:
      `💰 *Balance de ${tag}*\n\n` +
      `👛 Billetera: *${fmt(user.wallet)} coins*\n` +
      `🏦 Banco:     *${fmt(user.bank)} coins*\n` +
      `📊 Total:     *${fmt(user.wallet + user.bank)} coins*`,
    mentions: [target],
  });
}

async function cmdDaily(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cdSeconds = premiumCdSeconds(86400, sock); // 24h (o 60% si premium)
  const cd   = cooldownLeft(user.lastDaily, cdSeconds);

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Ya reclamaste tu daily. Vuelve en *${fmtTime(cd)}*.`,
    });
  }

  // Racha: si reclama dentro de las 48h siguientes a la última vez, suma racha; si no, se reinicia
  const withinStreak = user.lastDaily && (Date.now() - user.lastDaily) <= 172800000;
  user.streak = withinStreak ? (user.streak || 0) + 1 : 1;

  const base   = Math.floor(Math.random() * 500) + 300; // 300-800
  const bonus  = Math.min((user.streak - 1) * 25, 500); // +25 por día de racha, tope 500
  let { amount: reward, boosted } = applyCoinBoost(user, base + bonus);
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;
  user.wallet   += reward;
  user.lastDaily = Date.now();
  saveDB(db);

  const extras = [
    boosted ? "x2 boost" : null,
    prem.premium ? premiumMultLabel() : null,
  ].filter(Boolean).join(" + ");

  await sock.sendMessage(from, {
    text:
      `🎁 *Daily reclamado!*${premiumTag(sock)}\nRecibiste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""} (base ${fmt(base)} + racha ${fmt(bonus)}).\n` +
      `🔥 Racha: *${user.streak} día${user.streak === 1 ? "" : "s"}*\n` +
      `💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdWork(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastWork, premiumCdSeconds(3600, sock)); // 1h (o 60% premium)

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Ya trabajaste. Descansa *${fmtTime(cd)}* más.`,
    });
  }

  const jobs = [
    "programador", "carpintero", "cocinero", "médico",
    "electricista", "piloto", "diseñador", "mecánico",
  ];
  const job    = jobs[Math.floor(Math.random() * jobs.length)];
  let { amount: reward, boosted } = applyCoinBoost(user, Math.floor(Math.random() * 200) + 100); // 100-300
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;
  user.wallet  += reward;
  user.lastWork = Date.now();
  saveDB(db);

  const extras = [
    boosted ? "x2 boost" : null,
    prem.premium ? premiumMultLabel() : null,
  ].filter(Boolean).join(" + ");

  await sock.sendMessage(from, {
    text: `💼 Trabajaste como *${job}* y ganaste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""}${premiumTag(sock)}.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdCrime(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastCrime, premiumCdSeconds(7200, sock)); // 2h (o 60% premium)

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ La policía te está buscando. Espera *${fmtTime(cd)}*.`,
    });
  }

  const success = Math.random() < 0.65; // 65% éxito
  user.lastCrime = Date.now();

  const crimes = [
    "robaste un banco", "hackeaste una empresa", "vendiste mercancía ilegal",
    "falsificaste billetes", "robaste un auto", "asaltaste una tienda",
  ];
  const fails = [
    "te atrapó la policía", "te delataron", "fallaste el plan",
    "te resbalaste huyendo", "el guardia te vio",
  ];

  if (success) {
    let { amount: reward, boosted } = applyCoinBoost(user, Math.floor(Math.random() * 600) + 200);
    const prem = applyPremiumReward(reward, sock);
    reward = prem.amount;
    user.wallet += reward;
    saveDB(db);
    const crime = crimes[Math.floor(Math.random() * crimes.length)];
    const extras = [
      boosted ? "x2 boost" : null,
      prem.premium ? premiumMultLabel() : null,
    ].filter(Boolean).join(" + ");
    await sock.sendMessage(from, {
      text: `🦹 *Crimen exitoso!*${premiumTag(sock)}\n${crime} y ganaste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""}.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  } else {
    const fine = Math.min(Math.floor(Math.random() * 300) + 100, user.wallet);
    user.wallet = Math.max(0, user.wallet - fine);
    saveDB(db);
    const fail = fails[Math.floor(Math.random() * fails.length)];
    await sock.sendMessage(from, {
      text: `🚔 *Fallaste!*\n${fail} y perdiste *-${fmt(fine)} coins*.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }
}

async function cmdSlut(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastSlut, premiumCdSeconds(3600, sock)); // 1h (o 60% premium)

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Necesitas descansar. Vuelve en *${fmtTime(cd)}*.`,
    });
  }

  const success = Math.random() < 0.75; // 75% éxito
  user.lastSlut  = Date.now();

  if (success) {
    let reward = Math.floor(Math.random() * 400) + 150;
    const prem = applyPremiumReward(reward, sock);
    reward = prem.amount;
    user.wallet += reward;
    saveDB(db);
    await sock.sendMessage(from, {
      text: `💋 Tuviste una *noche productiva* y ganaste *+${fmt(reward)} coins*${prem.premium ? ` (${premiumMultLabel()})` : ""}${premiumTag(sock)}.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  } else {
    const fine = Math.min(Math.floor(Math.random() * 200) + 50, user.wallet);
    user.wallet = Math.max(0, user.wallet - fine);
    saveDB(db);
    await sock.sendMessage(from, {
      text: `😬 No fue tu noche... perdiste *-${fmt(fine)} coins*.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }
}

async function cmdMonthly(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastMonthly, premiumCdSeconds(2592000, sock)); // 30 días (o 60% premium)

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Ya reclamaste tu recompensa mensual. Vuelve en *${fmtTime(cd)}*.`,
    });
  }

  const withinStreak = user.lastMonthly && (Date.now() - user.lastMonthly) <= 2592000000 * 2;
  user.monthlyStreak = withinStreak ? (user.monthlyStreak || 0) + 1 : 1;

  const base   = Math.floor(Math.random() * 4000) + 6000; // 6000-10000
  const bonus  = Math.min((user.monthlyStreak - 1) * 1000, 5000);
  let reward = base + bonus;
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;
  user.wallet    += reward;
  user.lastMonthly = Date.now();
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🗓️ *Recompensa mensual reclamada!*${premiumTag(sock)}\nRecibiste *+${fmt(reward)} coins*${prem.premium ? ` (${premiumMultLabel()})` : ""} (base ${fmt(base)} + racha ${fmt(bonus)}).\n` +
      `🔥 Meses seguidos: *${user.monthlyStreak}*\n` +
      `💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdWeekly(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastWeekly, premiumCdSeconds(604800, sock)); // 7 días (o 60% premium)

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Ya reclamaste tu recompensa semanal. Vuelve en *${fmtTime(cd)}*.`,
    });
  }

  let { amount: reward, boosted } = applyCoinBoost(user, Math.floor(Math.random() * 1500) + 1500); // 1500-3000
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;
  user.wallet    += reward;
  user.lastWeekly = Date.now();
  saveDB(db);

  const extras = [
    boosted ? "x2 boost" : null,
    prem.premium ? premiumMultLabel() : null,
  ].filter(Boolean).join(" + ");

  await sock.sendMessage(from, {
    text:
      `📆 *Recompensa semanal reclamada!*${premiumTag(sock)}\nRecibiste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""}.\n` +
      `💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdCoffer(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastCoffer, premiumCdSeconds(43200, sock)); // 12h (o 60% premium)

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Tu cofre aún no se ha rellenado. Vuelve en *${fmtTime(cd)}*.`,
    });
  }

  const special = Math.random() < 0.1; // 10% cofre especial
  let reward  = special
    ? Math.floor(Math.random() * 2000) + 1500
    : Math.floor(Math.random() * 400) + 150;
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;

  user.wallet    += reward;
  user.lastCoffer = Date.now();
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `${special ? "✨ *¡Cofre especial!*" : "📦 *Cofre reclamado!"}${premiumTag(sock)}\n` +
      `Recibiste *+${fmt(reward)} coins*${prem.premium ? ` (${premiumMultLabel()})` : ""}.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

/** Cofre exclusivo premium: 1 vez cada 20h, recompensa alta fija+variable. */
async function cmdPremiumChest(sock, from, sender, msg) {
  if (!isPremiumSock(sock)) {
    return sock.sendMessage(from, {
      text:
        `🔒 *Cofre Premium* solo en bots/sub-bots *premium* 🔥\n` +
        `Pide al owner principal que active premium en este socket.`,
    }, { quoted: msg });
  }
  const db = loadDB();
  const user = getUser(db, sender);
  const CD = 20 * 60 * 60; // 20 horas
  const left = cooldownLeft(user.lastPremChest, CD);
  if (left > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Tu cofre premium se rellena en *${fmtTime(left)}*.`,
    }, { quoted: msg });
  }
  // 2500–6000 base (ya es premium, no se aplica ×2 otra vez para no inflar de más)
  const reward = Math.floor(Math.random() * 3501) + 2500;
  const jackpot = Math.random() < 0.08;
  const final = jackpot ? reward + 4000 : reward;
  user.wallet = (user.wallet || 0) + final;
  user.lastPremChest = Date.now();
  // Escudo gratis 1 uso si no tiene
  if (!user.inventory) user.inventory = {};
  user.inventory.shield = (user.inventory.shield || 0) + 1;
  saveDB(db);
  await sock.sendMessage(from, {
    text:
      `${jackpot ? "💎 *¡JACKPOT PREMIUM!*" : "🎁 *Cofre Premium abierto!*"} 🔥\n` +
      `Recibiste *+${fmt(final)} coins*\n` +
      `+ 1 🛡️ escudo anti-robo\n` +
      `💰 Billetera: *${fmt(user.wallet)} coins*`,
  }, { quoted: msg });
}

async function cmdCasino(sock, from, sender, amountArg) {
  const amount = parseInt(amountArg);
  if (!amountArg || isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: `Uso: *!casino <cantidad>*` });
  }

  const db   = loadDB();
  const user = getUser(db, sender);
  if (amount > user.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }

  const symbols = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];
  const slots   = [0, 0, 0].map(() => symbols[Math.floor(Math.random() * symbols.length)]);
  const allEqual = slots[0] === slots[1] && slots[1] === slots[2];
  const twoEqual = slots[0] === slots[1] || slots[1] === slots[2] || slots[0] === slots[2];

  let multiplier = 0;
  if (allEqual) multiplier = slots[0] === "💎" ? 10 : slots[0] === "7️⃣" ? 8 : 5;
  else if (twoEqual) multiplier = 1.5;

  const won = multiplier > 0;
  let netChange = 0;
  if (won) {
    netChange = Math.floor(amount * multiplier) - amount;
    user.wallet += netChange;
  } else {
    netChange = -amount;
    user.wallet -= amount;
  }

  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🎰 *[ ${slots.join(" | ")} ]*\n\n` +
      (won
        ? `✅ *¡Ganaste +${fmt(netChange)} coins!* (x${multiplier})`
        : `❌ *Perdiste -${fmt(amount)} coins.*`) +
      `\n💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdPPT(sock, from, sender, choiceArg, amountArg) {
  const opciones = { piedra: "🪨", papel: "📄", tijera: "✂️" };
  const choice = (choiceArg || "").toLowerCase();
  if (!opciones[choice]) {
    return sock.sendMessage(from, { text: `Uso: *!ppt <piedra/papel/tijera> [apuesta]*` });
  }

  const db   = loadDB();
  const user = getUser(db, sender);
  const amount = parseInt(amountArg) || 0;
  if (amount > 0 && amount > user.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins para apostar.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }

  const keys = Object.keys(opciones);
  const botChoice = keys[Math.floor(Math.random() * keys.length)];
  const beats = { piedra: "tijera", papel: "piedra", tijera: "papel" };

  let resultText, won = null;
  if (choice === botChoice) {
    resultText = "🤝 *¡Empate!*";
  } else if (beats[choice] === botChoice) {
    resultText = "✅ *¡Ganaste!*";
    won = true;
  } else {
    resultText = "❌ *Perdiste.*";
    won = false;
  }

  if (amount > 0 && won !== null) {
    user.wallet += won ? amount : -amount;
    saveDB(db);
  }

  await sock.sendMessage(from, {
    text:
      `${opciones[choice]} vs ${opciones[botChoice]}\n\n${resultText}` +
      (amount > 0 ? (won === null ? "" : `\n${won ? "+" : "-"}${fmt(amount)} coins\n💰 Billetera: *${fmt(user.wallet)} coins*`) : ""),
  });
}

async function cmdDeposit(sock, from, sender, amountArg) {
  const db   = loadDB();
  const user = getUser(db, sender);

  if (!amountArg) {
    return sock.sendMessage(from, { text: `Uso: *!deposit [cantidad | all]*` });
  }

  let amount;
  if (amountArg.toLowerCase() === "all") {
    amount = user.wallet;
  } else {
    amount = parseInt(amountArg);
  }

  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }
  if (amount > user.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }

  user.wallet -= amount;
  user.bank   += amount;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🏦 Depositaste *+${fmt(amount)} coins* al banco.\n` +
      `👛 Billetera: *${fmt(user.wallet)} coins*\n` +
      `🏦 Banco:     *${fmt(user.bank)} coins*`,
  });
}

async function cmdWithdraw(sock, from, sender, amountArg) {
  const db   = loadDB();
  const user = getUser(db, sender);

  if (!amountArg) {
    return sock.sendMessage(from, { text: `Uso: *!withdraw [cantidad | all]*` });
  }

  let amount;
  if (amountArg.toLowerCase() === "all") {
    amount = user.bank;
  } else {
    amount = parseInt(amountArg);
  }

  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }
  if (amount > user.bank) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins en el banco.\n🏦 Banco: *${fmt(user.bank)} coins*`,
    });
  }

  user.bank   -= amount;
  user.wallet += amount;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🏦 Retiraste *${fmt(amount)} coins* del banco.\n` +
      `👛 Billetera: *${fmt(user.wallet)} coins*\n` +
      `🏦 Banco:     *${fmt(user.bank)} coins*`,
  });
}

// Comando exclusivo del owner: fija la billetera de alguien (por defecto, el
// propio owner) al monto exacto que elija, sin límites ni descuentos — a
// diferencia de !pay, esto NO sale de la billetera de nadie, se crea/ajusta
// directo. El chequeo de "solo owner" se hace en main.js antes de llamar a
// esta función, así que acá no se repite esa validación.
async function cmdSetCoins(sock, from, sender, mentionedJid, amountArg) {
  const target = mentionedJid || sender;
  const amount = Number(amountArg);

  if (!Number.isFinite(amount) || !Number.isSafeInteger(amount) || amount < 0) {
    return sock.sendMessage(from, {
      text: `Uso: *!setcoins [@usuario] <cantidad>*\n> Ej: *!setcoins 999999* ó *!setcoins @usuario 500*`,
    });
  }

  const db   = loadDB();
  const user = getUser(db, target);
  const before = user.wallet;
  user.wallet = amount;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `👑 *Billetera ajustada por el owner*\n\n` +
      `👤 Usuario: @${target.split("@")[0]}\n` +
      `👛 Antes: *${fmt(before)} coins*\n` +
      `👛 Ahora: *${fmt(user.wallet)} coins*`,
    mentions: [target],
  });
}

/**
 * Reinicia el dinero de un usuario (billetera + banco → 0).
 * No toca inventario, cooldowns ni otros datos.
 * El chequeo de permisos (owner principal / Ashley) se hace en main.js.
 */
async function cmdResetUserMoney(sock, from, sender, mentionedJid) {
  const target = mentionedJid || sender;
  if (!target) {
    return sock.sendMessage(from, {
      text: `Uso: *!resetmoney @usuario*\n> También puedes responder al mensaje del usuario.\n> Sin mención se reinicia tu propio dinero.`,
    });
  }

  const db = loadDB();
  const user = getUser(db, target);
  const beforeWallet = user.wallet || 0;
  const beforeBank = user.bank || 0;
  const beforeTotal = beforeWallet + beforeBank;

  user.wallet = 0;
  user.bank = 0;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `❄️ *Dinero reiniciado por el owner*\n\n` +
      `👤 Usuario: @${String(target).split("@")[0]}\n` +
      `👛 Billetera: *${fmt(beforeWallet)}* → *0*\n` +
      `🏦 Banco:     *${fmt(beforeBank)}* → *0*\n` +
      `📊 Total borrado: *${fmt(beforeTotal)} coins*`,
    mentions: [target],
  });
}

async function cmdGiveCoins(sock, from, sender, mentionedJid, amountArg) {
  if (!mentionedJid) {
    return sock.sendMessage(from, { text: `Uso: *!pay @usuario [cantidad]*` });
  }
  if (mentionedJid === sender) {
    return sock.sendMessage(from, { text: "❌ No puedes darte coins a ti mismo." });
  }

  const amount = parseInt(amountArg);
  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }

  const db     = loadDB();
  const giver  = getUser(db, sender);
  const receiver = getUser(db, mentionedJid);

  if (amount > giver.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(giver.wallet)} coins*`,
    });
  }

  giver.wallet    -= amount;
  receiver.wallet += amount;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `💸 @${sender.split("@")[0]} le dio *${fmt(amount)} coins* a @${mentionedJid.split("@")[0]}.\n` +
      `💰 Tu billetera: *${fmt(giver.wallet)} coins*`,
    mentions: [sender, mentionedJid],
  });
}

async function cmdCoinFlip(sock, from, sender, amountArg, sideArg) {
  if (!amountArg || !sideArg) {
    return sock.sendMessage(from, { text: `Uso: *!coinflip [cantidad] [cara/cruz]*` });
  }

  const side = sideArg.toLowerCase();
  if (!["cara", "cruz"].includes(side)) {
    return sock.sendMessage(from, { text: "❌ Elige *cara* o *cruz*." });
  }

  const amount = parseInt(amountArg);
  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }

  const db   = loadDB();
  const user = getUser(db, sender);

  if (amount > user.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }

  const result = Math.random() < 0.5 ? "cara" : "cruz";
  const won    = result === side;
  const coin   = result === "cara" ? "🪙 CARA" : "🔘 CRUZ";

  if (won) {
    user.wallet += amount;
  } else {
    user.wallet -= amount;
  }
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🪙 *Lanzando moneda...*\n\n` +
      `Resultado: *${coin}*\n` +
      (won
        ? `✅ *Ganaste +${fmt(amount)} coins!*`
        : `❌ *Perdiste -${fmt(amount)} coins.*`) +
      `\n💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdRoulette(sock, from, sender, colorArg, amountArg) {
  if (!colorArg || !amountArg) {
    return sock.sendMessage(from, { text: `Uso: *!roulette [red/black] [cantidad]*` });
  }

  const color = colorArg.toLowerCase();
  if (!["red", "black", "rojo", "negro"].includes(color)) {
    return sock.sendMessage(from, { text: "❌ Elige *red/rojo* o *black/negro*." });
  }

  const amount = parseInt(amountArg);
  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }

  const db   = loadDB();
  const user = getUser(db, sender);

  if (amount > user.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }

  const number = Math.floor(Math.random() * 37); // 0-36
  const resultColor = number === 0 ? "green" : number % 2 === 0 ? "black" : "red";
  const betColor    = ["red", "rojo"].includes(color) ? "red" : "black";
  const won         = resultColor === betColor;
  const emoji       = resultColor === "red" ? "🔴" : resultColor === "black" ? "⚫" : "🟢";

  if (won) {
    user.wallet += amount;
  } else {
    user.wallet -= amount;
  }
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🎰 *Ruleta girando...*\n\n` +
      `Número: *${number}* ${emoji}\n` +
      (won
        ? `✅ *Ganaste +${fmt(amount)} coins!*`
        : `❌ *Perdiste -${fmt(amount)} coins.*`) +
      `\n💰 Billetera: *${fmt(user.wallet)} coins*`,
  });
}

async function cmdSteal(sock, from, sender, mentionedJid) {
  if (!mentionedJid) {
    return sock.sendMessage(from, { text: `Uso: *!steal @usuario*` });
  }
  if (mentionedJid === sender) {
    return sock.sendMessage(from, { text: "❌ No puedes robarte a ti mismo." });
  }

  const db     = loadDB();
  const thief  = getUser(db, sender);
  const cd     = cooldownLeft(thief.lastSteal, 3600); // 1h

  if (cd > 0) {
    return sock.sendMessage(from, {
      text: `⏳ La policía te vigila. Espera *${fmtTime(cd)}*.`,
    });
  }

  const victim = getUser(db, mentionedJid);
  thief.lastSteal = Date.now();

  // Escudo anti-robo (!buy shield): cancela el robo y se consume solo
  if (victim.inventory && victim.inventory.shield > 0) {
    victim.inventory.shield -= 1;
    saveDB(db);
    return sock.sendMessage(from, {
      text: `🛡️ @${mentionedJid.split("@")[0]} tenía un escudo anti-robo activo. ¡El robo fue cancelado!`,
      mentions: [mentionedJid],
    });
  }

  if (victim.wallet <= 0) {
    saveDB(db);
    return sock.sendMessage(from, {
      text: `😅 @${mentionedJid.split("@")[0]} no tiene coins en la billetera.`,
      mentions: [mentionedJid],
    });
  }

  const success = Math.random() < 0.45; // 45% éxito

  if (success) {
    const stolen = Math.floor(victim.wallet * (Math.random() * 0.3 + 0.1)); // 10-40%
    victim.wallet -= stolen;
    thief.wallet  += stolen;
    saveDB(db);
    await sock.sendMessage(from, {
      text:
        `🦹 *Robo exitoso!*\nLe robaste *${fmt(stolen)} coins* a @${mentionedJid.split("@")[0]}.\n` +
        `💰 Billetera: *${fmt(thief.wallet)} coins*`,
      mentions: [mentionedJid],
    });
  } else {
    const fine = Math.min(Math.floor(Math.random() * 300) + 100, thief.wallet);
    thief.wallet = Math.max(0, thief.wallet - fine);
    saveDB(db);
    await sock.sendMessage(from, {
      text:
        `🚔 *Te atraparon robando!*\nPagaste una multa de *${fmt(fine)} coins*.\n` +
        `💰 Billetera: *${fmt(thief.wallet)} coins*`,
      mentions: [mentionedJid],
    });
  }
}

// ── Sistema de salud para minijuegos de exploración ─────────────────────────
function healthBar(health, max = 100, length = 10) {
  const filled = Math.max(0, Math.round((health / max) * length));
  return "❤️".repeat(Math.min(filled, length)) + "🖤".repeat(Math.max(0, length - filled));
}

// Genérico para adventure/dungeon/hunt/fish/mine: requiere salud mínima,
// tiene probabilidad de éxito y, si falla, resta salud (y a veces coins).
async function runExploration(sock, from, sender, {
  field, cooldown, minHealth, healthCost, successRate,
  rewardMin, rewardMax, failHealthLoss, failCoinLoss,
  emoji, verbBig, successLines, failLines,
}) {
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user[field], premiumCdSeconds(cooldown, sock));

  if (cd > 0) {
    return sock.sendMessage(from, { text: `⏳ Debes esperar *${fmtTime(cd)}* antes de volver a *${verbBig}*.` });
  }
  if (user.health < minHealth) {
    return sock.sendMessage(from, {
      text: `💔 Te quedan muy pocas vidas (*${user.health}/${user.maxHealth}*). Usa *!heal* para recuperarte antes de *${verbBig}*.`,
    });
  }

  user[field] = Date.now();
  // El amuleto de suerte (!buy luck_charm) suma +15 puntos porcentuales de éxito mientras esté activo
  const lucky = user.luckyUntil && user.luckyUntil > Date.now();
  const effectiveRate = Math.min(0.95, successRate + (lucky ? 0.15 : 0));
  const success = Math.random() < effectiveRate;

  if (success) {
    let { amount: reward, boosted } = applyCoinBoost(user, Math.floor(Math.random() * (rewardMax - rewardMin + 1)) + rewardMin);
    const prem = applyPremiumReward(reward, sock);
    reward = prem.amount;
    user.wallet += reward;
    user.health = Math.max(0, user.health - healthCost);
    saveDB(db);
    const line = successLines[Math.floor(Math.random() * successLines.length)];
    const extras = [
      boosted ? "x2 boost" : null,
      prem.premium ? premiumMultLabel() : null,
    ].filter(Boolean).join(" + ");
    await sock.sendMessage(from, {
      text:
        `${emoji} *¡Éxito!*${lucky ? " 🍀" : ""}${premiumTag(sock)}\n${line}\nGanaste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""}.\n` +
        `💰 Billetera: *${fmt(user.wallet)} coins*\n❤️ Salud: *${user.health}/${user.maxHealth}*`,
    });
  } else {
    const hpLoss = failHealthLoss;
    const coinLoss = Math.min(failCoinLoss, user.wallet);
    user.health = Math.max(0, user.health - hpLoss);
    user.wallet = Math.max(0, user.wallet - coinLoss);
    saveDB(db);
    const line = failLines[Math.floor(Math.random() * failLines.length)];
    await sock.sendMessage(from, {
      text:
        `💥 *¡Fallaste!*\n${line}\n` +
        (coinLoss > 0 ? `Perdiste *-${fmt(coinLoss)} coins* y ` : "") +
        `*-${hpLoss} de salud*.\n` +
        `💰 Billetera: *${fmt(user.wallet)} coins*\n❤️ Salud: *${user.health}/${user.maxHealth}*`,
    });
  }
}

async function cmdAdventure(sock, from, sender) {
  return runExploration(sock, from, sender, {
    field: "lastAdventure", cooldown: 1800, minHealth: 15, healthCost: 5,
    successRate: 0.7, rewardMin: 200, rewardMax: 600,
    failHealthLoss: 12, failCoinLoss: 0,
    emoji: "🗺️", verbBig: "ir de aventura",
    successLines: [
      "Encontraste un cofre escondido en el bosque.",
      "Ayudaste a un aldeano y te recompensó.",
      "Descubriste ruinas antiguas con tesoros.",
    ],
    failLines: [
      "Te perdiste en el bosque y volviste con las manos vacías.",
      "Una trampa te tomó por sorpresa.",
      "Unos bandidos te emboscaron en el camino.",
    ],
  });
}

async function cmdDungeon(sock, from, sender) {
  return runExploration(sock, from, sender, {
    field: "lastDungeon", cooldown: 3600, minHealth: 30, healthCost: 10,
    successRate: 0.55, rewardMin: 500, rewardMax: 1400,
    failHealthLoss: 25, failCoinLoss: 100,
    emoji: "🏰", verbBig: "explorar mazmorras",
    successLines: [
      "Derrotaste al jefe de la mazmorra y saqueaste su tesoro.",
      "Sobreviviste a las trampas y encontraste oro antiguo.",
      "Limpiaste la mazmorra de monstruos menores.",
    ],
    failLines: [
      "Un monstruo te hirió gravemente y tuviste que huir.",
      "Caíste en una trampa mortal.",
      "El jefe de la mazmorra te venció.",
    ],
  });
}

async function cmdHunt(sock, from, sender) {
  return runExploration(sock, from, sender, {
    field: "lastHunt", cooldown: 1800, minHealth: 15, healthCost: 6,
    successRate: 0.7, rewardMin: 150, rewardMax: 450,
    failHealthLoss: 10, failCoinLoss: 0,
    emoji: "🏹", verbBig: "cazar",
    successLines: [
      "Cazaste un venado y vendiste su carne.",
      "Atrapaste un jabalí salvaje.",
      "Capturaste un ave exótica muy valiosa.",
    ],
    failLines: [
      "El animal escapó antes de que pudieras atacar.",
      "Te atacó la presa y saliste herido.",
      "No encontraste ningún rastro de animales.",
    ],
  });
}

async function cmdFish(sock, from, sender) {
  return runExploration(sock, from, sender, {
    field: "lastFish", cooldown: 900, minHealth: 5, healthCost: 2,
    successRate: 0.8, rewardMin: 80, rewardMax: 300,
    failHealthLoss: 3, failCoinLoss: 0,
    emoji: "🎣", verbBig: "pescar",
    successLines: [
      "Pescaste un pez enorme y lo vendiste bien.",
      "Sacaste varios peces de buena calidad.",
      "Encontraste un cofre hundido mientras pescabas.",
    ],
    failLines: [
      "El pez se escapó del anzuelo.",
      "Pasaste horas sin pescar nada.",
      "Se te rompió la caña de pescar.",
    ],
  });
}

async function cmdMine(sock, from, sender) {
  return runExploration(sock, from, sender, {
    field: "lastMine", cooldown: 2400, minHealth: 25, healthCost: 8,
    successRate: 0.65, rewardMin: 300, rewardMax: 900,
    failHealthLoss: 15, failCoinLoss: 0,
    emoji: "⛏️", verbBig: "minar",
    successLines: [
      "Encontraste una veta de oro en la mina.",
      "Extrajiste varias gemas valiosas.",
      "Hallaste un cargamento de minerales raros.",
    ],
    failLines: [
      "Un derrumbe te obligó a salir corriendo.",
      "Tu pico se rompió a mitad de la excavación.",
      "Excavaste durante horas sin encontrar nada útil.",
    ],
  });
}

async function cmdInvoke(sock, from, sender) {
  const cost = 100;
  const db   = loadDB();
  const user = getUser(db, sender);
  const cd   = cooldownLeft(user.lastInvoke, 5400); // 1.5h

  if (cd > 0) {
    return sock.sendMessage(from, { text: `⏳ El ritual aún se está enfriando. Espera *${fmtTime(cd)}*.` });
  }
  if (user.wallet < cost) {
    return sock.sendMessage(from, { text: `❌ Necesitas al menos *${fmt(cost)} coins* para hacer el ritual.` });
  }

  user.lastInvoke = Date.now();
  user.wallet -= cost;
  const success = Math.random() < 0.5;

  if (success) {
    const reward = Math.floor(Math.random() * 1500) + 500;
    user.wallet += reward;
    saveDB(db);
    await sock.sendMessage(from, {
      text:
        `🕯️ *¡El ritual funcionó!*\nUna entidad misteriosa te recompensó con *+${fmt(reward)} coins*.\n` +
        `💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  } else {
    saveDB(db);
    await sock.sendMessage(from, {
      text:
        `🕯️ *El ritual falló...*\nPerdiste los *${fmt(cost)} coins* que ofrendaste.\n` +
        `💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }
}

async function cmdHeal(sock, from, sender, mentionedJid) {
  const target = mentionedJid || sender;
  const costPerHp = 5;

  const db = loadDB();
  const targetUser = getUser(db, target);
  const payer = getUser(db, sender);

  if (targetUser.health >= targetUser.maxHealth) {
    return sock.sendMessage(from, {
      text: target === sender ? "❤️ Ya tienes la salud al máximo." : "❤️ Esa persona ya tiene la salud al máximo.",
    });
  }

  const missing = targetUser.maxHealth - targetUser.health;
  const maxAffordable = Math.floor(payer.wallet / costPerHp);
  const healAmount = Math.min(missing, maxAffordable);

  if (healAmount <= 0) {
    return sock.sendMessage(from, { text: `❌ No tienes suficientes coins (*${costPerHp} coins* por punto de salud).` });
  }

  const cost = healAmount * costPerHp;
  payer.wallet -= cost;
  targetUser.health += healAmount;
  saveDB(db);

  const tag = `@${target.split("@")[0]}`;
  await sock.sendMessage(from, {
    text:
      `💊 ${target === sender ? "Te curaste" : `Curaste a ${tag}`} *+${healAmount} de salud* por *${fmt(cost)} coins*.\n` +
      `${healthBar(targetUser.health, targetUser.maxHealth)} *${targetUser.health}/${targetUser.maxHealth}*`,
    mentions: target === sender ? [] : [target],
  });
}

// ── Minijuego de matemáticas ─────────────────────────────────────────────────
// Respuestas pendientes en memoria: pendingMath[`${from}:${sender}`] = { answer, reward, timer }
const pendingMath = {};

const MATH_LIMITS   = { facil: 10, medio: 50, dificil: 90, imposible: 100, imposible2: 160 };
const MATH_REWARDS  = { facil: [500, 1000], medio: [1000, 2000], dificil: [2000, 3500], imposible: [3500, 4800], imposible2: [5000, 6500] };

function buildMathProblem(difficulty) {
  const maxLimit = MATH_LIMITS[difficulty] || 30;
  const num1 = Math.floor(Math.random() * maxLimit) + 1;
  const num2 = Math.floor(Math.random() * maxLimit) + 1;
  const operador = ["+", "-", "*"][Math.floor(Math.random() * 3)]; // se evita / para no dar decimales
  let resultado;
  switch (operador) {
    case "+": resultado = num1 + num2; break;
    case "-": resultado = num1 - num2; break;
    case "*": resultado = num1 * num2; break;
  }
  return { texto: `${num1} ${operador} ${num2}`, resultado };
}

async function cmdMath(sock, from, sender, args) {
  const difficulty = (args[0] || "facil").toLowerCase();
  if (!MATH_LIMITS[difficulty]) {
    return sock.sendMessage(from, {
      text: `Uso: *!math <facil/medio/dificil/imposible/imposible2>*`,
    });
  }

  const key = `${from}:${sender}`;
  if (pendingMath[key]) {
    return sock.sendMessage(from, { text: `⚠️ Ya tienes un problema matemático pendiente. ¡Respóndelo primero!` });
  }

  const { texto, resultado } = buildMathProblem(difficulty);
  const [min, max] = MATH_REWARDS[difficulty];
  const reward = Math.floor(Math.random() * (max - min + 1)) + min;

  pendingMath[key] = { answer: resultado, reward };
  const timer = setTimeout(() => {
    if (pendingMath[key]) {
      delete pendingMath[key];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo para responder *${texto}*.` }).catch(() => {});
    }
  }, 30000);
  pendingMath[key].timer = timer;

  await sock.sendMessage(from, {
    text: `🧮 *Resuelve:* \`${texto}\`\nTienes *30 segundos* para responder con el resultado.`,
  });
}

// Se ejecuta en cada mensaje normal (no comando) para revisar si responde un problema de matemáticas pendiente
async function checkMathAnswer(sock, msg, sender, from, body) {
  const key = `${from}:${sender}`;
  const pending = pendingMath[key];
  if (!pending) return false;

  const trimmed = (body || "").trim();
  if (!/^-?\d+$/.test(trimmed)) return false;

  clearTimeout(pending.timer);
  delete pendingMath[key];

  if (parseInt(trimmed, 10) === pending.answer) {
    const db = loadDB();
    const user = getUser(db, sender);
    user.wallet += pending.reward;
    saveDB(db);
    await sock.sendMessage(from, {
      text: `✅ *¡Correcto!* Ganaste *+${fmt(pending.reward)} coins*.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    }, { quoted: msg });
  } else {
    await sock.sendMessage(from, {
      text: `❌ Respuesta incorrecta. El resultado era *${pending.answer}*.`,
    }, { quoted: msg });
  }
  return true;
}

async function cmdEconomyBoard(sock, from, page = 1, viewerId = null) {
  const db      = loadDB();
  const entries = Object.entries(db)
    .map(([id, u]) => ({
      id,
      wallet: u.wallet || 0,
      bank: u.bank || 0,
      total: (u.wallet || 0) + (u.bank || 0),
    }))
    .sort((a, b) => b.total - a.total);

  const perPage = 10;
  const totalPages = Math.max(1, Math.ceil(entries.length / perPage));
  const pg = Math.min(Math.max(1, page), totalPages);
  const slice = entries.slice((pg - 1) * perPage, pg * perPage);

  if (!slice.length) {
    return sock.sendMessage(from, { text: "📊 No hay datos de economía aún." });
  }

  const medals = ["🥇", "🥈", "🥉"];
  const lines  = slice.map((e, i) => {
    const rank = (pg - 1) * perPage + i + 1;
    const medal = medals[rank - 1] || `*${rank}.*`;
    return `${medal} @${e.id.split("@")[0]} — *${fmt(e.total)}* (👛${fmt(e.wallet)} · 🏦${fmt(e.bank)})`;
  });

  let myRankLine = "";
  if (viewerId) {
    const idx = entries.findIndex((e) => e.id === viewerId);
    if (idx >= 0) {
      myRankLine = `\n\n📍 Tu posición: *#${idx + 1}* de ${entries.length} — *${fmt(entries[idx].total)} coins*`;
    }
  }

  await sock.sendMessage(from, {
    text:
      `🏆 *Ranking de Economía* (Pág. ${pg}/${totalPages})\n` +
      `_Total usuarios: ${entries.length}_\n\n` +
      lines.join("\n") +
      myRankLine +
      `\n\nUsa *!baltop <página>* para ver más.`,
    mentions: slice.map((e) => e.id),
  });
}

async function cmdEconomyInfo(sock, from, sender) {
  const db   = loadDB();
  const user = getUser(db, sender);
  saveDB(db);

  const all = Object.entries(db)
    .map(([id, u]) => ({ id, total: (u.wallet || 0) + (u.bank || 0) }))
    .sort((a, b) => b.total - a.total);
  const rankIdx = all.findIndex((e) => e.id === sender);
  const rankText = rankIdx >= 0 ? `#${rankIdx + 1} de ${all.length}` : "Sin rank";

  const investCdSec = typeof INVEST_CD === "number" ? INVEST_CD : 1800;

  const cdDaily     = cooldownLeft(user.lastDaily,     86400);
  const cdWeekly    = cooldownLeft(user.lastWeekly || 0, 604800);
  const cdWork      = cooldownLeft(user.lastWork,      3600);
  const cdCrime     = cooldownLeft(user.lastCrime,     7200);
  const cdSlut      = cooldownLeft(user.lastSlut,      3600);
  const cdSteal     = cooldownLeft(user.lastSteal,     3600);
  const cdMonthly   = cooldownLeft(user.lastMonthly,   2592000);
  const cdCoffer    = cooldownLeft(user.lastCoffer,    43200);
  const cdAdventure = cooldownLeft(user.lastAdventure, 1800);
  const cdDungeon   = cooldownLeft(user.lastDungeon,   3600);
  const cdHunt      = cooldownLeft(user.lastHunt,      1800);
  const cdFish      = cooldownLeft(user.lastFish,      900);
  const cdMine      = cooldownLeft(user.lastMine,      2400);
  const cdInvoke    = cooldownLeft(user.lastInvoke,    5400);
  const cdInvest    = cooldownLeft(user.lastInvest || 0, investCdSec);

  const cd = (v) => (v > 0 ? `⏳ ${fmtTime(v)}` : "✅ Disponible");

  let bizLine = "Ninguno";
  try {
    if (user.business && typeof BUSINESSES !== "undefined" && BUSINESSES[user.business.type]) {
      const b = BUSINESSES[user.business.type];
      const pending = Math.floor(Math.min((Date.now() - user.business.lastCollect) / 3600000, 48) * b.incomePerHour);
      bizLine = `${b.name} · pendiente *${fmt(pending)}*`;
    }
  } catch (_) {}

  let loanLine = "Ninguno";
  if (user.loan && user.loan.remaining > 0) {
    const dueIn = Math.max(0, Math.floor((user.loan.nextDue - Date.now()) / 1000));
    loanLine = `*${fmt(user.loan.remaining)}* restante · vence en ${fmtTime(dueIn)}${user.loan.overdue ? " ⚠️ mora" : ""}`;
  }

  await sock.sendMessage(from, {
    text:
      `📊 *Info de Economía*\n\n` +
      `👛 Billetera: *${fmt(user.wallet)} coins*\n` +
      `🏦 Banco:     *${fmt(user.bank)} coins*\n` +
      `📈 Total:     *${fmt(user.wallet + user.bank)} coins*\n` +
      `🏆 Ranking:   *${rankText}*\n` +
      `${healthBar(user.health, user.maxHealth)} Salud: *${user.health}/${user.maxHealth}*\n` +
      `🏢 Negocio: ${bizLine}\n` +
      `💳 Préstamo: ${loanLine}\n` +
      `📊 Score crédito: *${user.creditScore ?? 100}/100*\n\n` +
      `⏳ *Cooldowns visibles:*\n` +
      `• Daily:     ${cd(cdDaily)}\n` +
      `• Weekly:    ${cd(cdWeekly)}\n` +
      `• Monthly:   ${cd(cdMonthly)}\n` +
      `• Work:      ${cd(cdWork)}\n` +
      `• Crime:     ${cd(cdCrime)}\n` +
      `• Slut:      ${cd(cdSlut)}\n` +
      `• Steal:     ${cd(cdSteal)}\n` +
      `• Cofre:     ${cd(cdCoffer)}\n` +
      `• Invertir:  ${cd(cdInvest)}\n` +
      `• Aventura:  ${cd(cdAdventure)}\n` +
      `• Mazmorra:  ${cd(cdDungeon)}\n` +
      `• Cazar:     ${cd(cdHunt)}\n` +
      `• Pescar:    ${cd(cdFish)}\n` +
      `• Minar:     ${cd(cdMine)}\n` +
      `• Ritual:    ${cd(cdInvoke)}\n\n` +
      `_También: !waittimes · !cooldowns · !baltop_`,
  });
}

// ── Banco / Préstamos ─────────────────────────────────────────────────────────
// Límite de préstamo según creditScore (0-100). Interés fijo 12%.
// Cuotas: 4 plazos cada 24h. Si no pagas a tiempo, baja creditScore y se marca moroso.

const LOAN_INTEREST = 0.12;
const LOAN_INSTALLMENTS = 4;
const LOAN_INSTALLMENT_HOURS = 24;

function maxLoanAmount(user, sock) {
  const score = Math.max(0, Math.min(100, user.creditScore ?? 100));
  // Base 2000 + hasta 18000 según score → max 20000 (premium: +25%)
  const base = Math.floor(2000 + (score / 100) * 18000);
  return sock && isPremiumSock(sock) ? Math.floor(base * PREMIUM.loanLimitMult) : base;
}

// Interés del préstamo: 12% normal, 8% en bots premium
function loanInterestFor(sock) {
  return sock && isPremiumSock(sock) ? PREMIUM.loanInterest : LOAN_INTEREST;
}

function processOverdueLoan(user) {
  if (!user.loan) return false;
  const now = Date.now();
  if (user.loan.nextDue && now > user.loan.nextDue + 6 * 3600 * 1000) {
    // Más de 6h de retraso en una cuota → penalización
    user.creditScore = Math.max(0, (user.creditScore ?? 100) - 15);
    user.loansDefaulted = (user.loansDefaulted || 0) + 1;
    // Extiende plazo pero marca
    user.loan.nextDue = now + LOAN_INSTALLMENT_HOURS * 3600 * 1000;
    user.loan.overdue = true;
    return true;
  }
  return false;
}

async function cmdBanco(sock, from, sender) {
  const db = loadDB();
  const user = getUser(db, sender);
  processOverdueLoan(user);
  saveDB(db);

  const maxLoan = maxLoanAmount(user, sock);
  let loanText = "_No tienes préstamo activo._";
  if (user.loan) {
    const dueIn = Math.max(0, Math.floor((user.loan.nextDue - Date.now()) / 1000));
    loanText =
      `Principal: *${fmt(user.loan.principal)}*\n` +
      `Restante: *${fmt(user.loan.remaining)}*\n` +
      `Cuotas restantes: *${user.loan.installmentsLeft}/${user.loan.totalInstallments}*\n` +
      `Próxima cuota: *${fmt(Math.ceil(user.loan.remaining / user.loan.installmentsLeft))}* coins\n` +
      `Vence en: *${fmtTime(dueIn)}*` +
      (user.loan.overdue ? "\n⚠️ *EN MORA*" : "");
  }

  await sock.sendMessage(from, {
    text:
      `🏦 *Banco Nightdrive*\n\n` +
      `📊 *Tu historial crediticio*\n` +
      `• Score: *${user.creditScore ?? 100}/100*\n` +
      `• Préstamos pagados: *${user.loansPaid || 0}*\n` +
      `• Impagos: *${user.loansDefaulted || 0}*\n` +
      `• Límite disponible: *${fmt(maxLoan)} coins*\n\n` +
      `📋 *Tu préstamo actual*\n${loanText}\n\n` +
      `📖 *Guía rápida*\n` +
      `• \`${"!"}prestamo <cantidad>\` — Pedir préstamo (interés ${(loanInterestFor(sock) * 100).toFixed(0)}%${isPremiumSock(sock) ? " 🔥" : ""}, 4 cuotas cada 24h)\n` +
      `• \`${"!"}deuda\` — Ver detalle de cuotas\n` +
      `• \`${"!"}pagar <cantidad|all>\` — Pagar cuota o liquidar\n` +
      `• \`${"!"}crediticio\` — Historial completo\n` +
      `• \`${"!"}morosos\` — Ranking de deudores\n\n` +
      `💡 Pagar a tiempo sube tu score y aumenta el límite. Impagos lo bajan.`,
  });
}

async function cmdPrestamo(sock, from, sender, amountArg) {
  const amount = parseInt(String(amountArg || "").replace(/[^0-9]/g, ""), 10);
  if (!amount || amount < 500) {
    return sock.sendMessage(from, {
      text: `❌ Uso: *!prestamo <cantidad>*\nMínimo: *500 coins*\nConsulta tu límite con *!banco*`,
    });
  }

  const db = loadDB();
  const user = getUser(db, sender);
  processOverdueLoan(user);

  if (user.loan && user.loan.remaining > 0) {
    return sock.sendMessage(from, {
      text: `❌ Ya tienes un préstamo activo de *${fmt(user.loan.remaining)} coins*.\nPágalo con *!pagar* antes de pedir otro.`,
    });
  }

  const maxLoan = maxLoanAmount(user, sock);
  if (amount > maxLoan) {
    return sock.sendMessage(from, {
      text: `❌ Tu límite de crédito es *${fmt(maxLoan)} coins* (score ${user.creditScore ?? 100}).\nMejora tu score pagando a tiempo.`,
    });
  }

  const interest = loanInterestFor(sock);
  const total = Math.ceil(amount * (1 + interest));
  const perInstallment = Math.ceil(total / LOAN_INSTALLMENTS);
  const now = Date.now();

  user.loan = {
    principal: amount,
    remaining: total,
    interestRate: interest,
    nextDue: now + LOAN_INSTALLMENT_HOURS * 3600 * 1000,
    installmentsLeft: LOAN_INSTALLMENTS,
    totalInstallments: LOAN_INSTALLMENTS,
    perInstallment,
    overdue: false,
    startedAt: now,
  };
  user.wallet += amount;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `✅ *Préstamo aprobado*\n\n` +
      `💰 Recibiste: *${fmt(amount)} coins*\n` +
      `📈 Interés: *${(interest * 100).toFixed(0)}%*${isPremiumSock(sock) ? " 🔥 _(tasa premium)_" : ""}\n` +
      `💵 Total a devolver: *${fmt(total)} coins*\n` +
      `📅 ${LOAN_INSTALLMENTS} cuotas de ~*${fmt(perInstallment)}* cada ${LOAN_INSTALLMENT_HOURS}h\n` +
      `⏰ Primera cuota en: *${LOAN_INSTALLMENT_HOURS}h*\n\n` +
      `Usa *!pagar <cantidad>* o *!pagar all* para liquidar.`,
  });
}

async function cmdDeuda(sock, from, sender) {
  const db = loadDB();
  const user = getUser(db, sender);
  processOverdueLoan(user);
  saveDB(db);

  if (!user.loan || user.loan.remaining <= 0) {
    return sock.sendMessage(from, { text: "✅ No tienes deudas activas. 🎉" });
  }

  const dueIn = Math.max(0, Math.floor((user.loan.nextDue - Date.now()) / 1000));
  const cuota = Math.ceil(user.loan.remaining / user.loan.installmentsLeft);

  await sock.sendMessage(from, {
    text:
      `📋 *Detalle de tu deuda*\n\n` +
      `• Principal original: *${fmt(user.loan.principal)}*\n` +
      `• Restante total: *${fmt(user.loan.remaining)}*\n` +
      `• Cuotas restantes: *${user.loan.installmentsLeft}*\n` +
      `• Próxima cuota sugerida: *${fmt(cuota)}*\n` +
      `• Vence en: *${fmtTime(dueIn)}*` +
      (user.loan.overdue ? "\n\n⚠️ *Estás en mora.* Paga pronto para no bajar más tu score." : "") +
      `\n\nPaga con *!pagar ${cuota}* o *!pagar all*`,
  });
}

async function cmdPagar(sock, from, sender, amountArg) {
  const db = loadDB();
  const user = getUser(db, sender);
  processOverdueLoan(user);

  if (!user.loan || user.loan.remaining <= 0) {
    return sock.sendMessage(from, { text: "✅ No tienes deudas que pagar." });
  }

  let payAmount;
  const arg = String(amountArg || "").toLowerCase();
  if (arg === "all" || arg === "todo") {
    payAmount = user.loan.remaining;
  } else {
    payAmount = parseInt(String(amountArg || "").replace(/[^0-9]/g, ""), 10);
  }

  if (!payAmount || payAmount < 1) {
    return sock.sendMessage(from, {
      text: `Uso: *!pagar <cantidad|all>*\nRestante: *${fmt(user.loan.remaining)}*`,
    });
  }

  payAmount = Math.min(payAmount, user.loan.remaining);

  if (user.wallet < payAmount) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)}*\nNecesitas: *${fmt(payAmount)}*`,
    });
  }

  user.wallet -= payAmount;
  user.loan.remaining -= payAmount;

  // Contar cuotas pagadas
  const cuotaRef = user.loan.perInstallment || Math.ceil(user.loan.remaining / Math.max(1, user.loan.installmentsLeft));
  if (payAmount >= cuotaRef || user.loan.remaining === 0) {
    user.loan.installmentsLeft = Math.max(0, user.loan.installmentsLeft - 1);
    user.loan.nextDue = Date.now() + LOAN_INSTALLMENT_HOURS * 3600 * 1000;
    user.loan.overdue = false;
  }

  let msg;
  if (user.loan.remaining <= 0) {
    user.loan = null;
    user.loansPaid = (user.loansPaid || 0) + 1;
    user.creditScore = Math.min(100, (user.creditScore ?? 100) + 10);
    msg =
      `🎉 *¡Deuda liquidada!*\n` +
      `Pagaste *${fmt(payAmount)} coins*.\n` +
      `📈 Score crediticio: *${user.creditScore}/100* (+10)\n` +
      `💰 Billetera: *${fmt(user.wallet)}*`;
  } else {
    msg =
      `✅ Pagaste *${fmt(payAmount)} coins*.\n` +
      `Restante: *${fmt(user.loan.remaining)}*\n` +
      `Cuotas restantes: *${user.loan.installmentsLeft}*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*`;
  }

  saveDB(db);
  await sock.sendMessage(from, { text: msg });
}

async function cmdCrediticio(sock, from, sender) {
  const db = loadDB();
  const user = getUser(db, sender);
  processOverdueLoan(user);
  saveDB(db);

  const maxLoan = maxLoanAmount(user, sock);
  await sock.sendMessage(from, {
    text:
      `📊 *Historial crediticio*\n\n` +
      `• Score: *${user.creditScore ?? 100}/100*\n` +
      `• Límite de préstamo: *${fmt(maxLoan)} coins*\n` +
      `• Préstamos pagados: *${user.loansPaid || 0}*\n` +
      `• Impagos registrados: *${user.loansDefaulted || 0}*\n` +
      `• Préstamo activo: *${user.loan && user.loan.remaining > 0 ? fmt(user.loan.remaining) + " coins" : "Ninguno"}*\n\n` +
      `💡 Score alto = más crédito. Paga a tiempo.`,
  });
}

async function cmdMorosos(sock, from) {
  const db = loadDB();
  const debtors = Object.entries(db)
    .filter(([, u]) => u.loan && u.loan.remaining > 0)
    .map(([id, u]) => ({ id, remaining: u.loan.remaining, overdue: !!u.loan.overdue, score: u.creditScore ?? 100 }))
    .sort((a, b) => b.remaining - a.remaining)
    .slice(0, 15);

  if (!debtors.length) {
    return sock.sendMessage(from, { text: "✅ No hay deudores registrados. El banco está limpio." });
  }

  const lines = debtors.map((d, i) => {
    const tag = `@${d.id.split("@")[0]}`;
    return `${i + 1}. ${tag} — *${fmt(d.remaining)}*${d.overdue ? " ⚠️ mora" : ""} (score ${d.score})`;
  });

  await sock.sendMessage(from, {
    text: `🏴 *Morosos del banco*\n\n${lines.join("\n")}`,
    mentions: debtors.map((d) => d.id),
  });
}

// ── Negocios (ingreso pasivo) ─────────────────────────────────────────────────
const BUSINESSES = {
  1: {
    id: 1,
    name: "🛒 Tienda de barrio",
    cost: 5000,
    incomePerHour: 80,
    desc: "Genera ~80 coins/hora. Ideal para empezar.",
  },
  2: {
    id: 2,
    name: "☕ Cafetería",
    cost: 15000,
    incomePerHour: 220,
    desc: "Genera ~220 coins/hora.",
  },
  3: {
    id: 3,
    name: "🏭 Fábrica",
    cost: 40000,
    incomePerHour: 550,
    desc: "Genera ~550 coins/hora. Alto rendimiento.",
  },
};

async function cmdNegocio(sock, from, sender, typeArg) {
  const db = loadDB();
  const user = getUser(db, sender);

  if (!typeArg) {
    // Mostrar lista / estado
    let status = "_No tienes negocio. Compra uno con !negocio 1|2|3_";
    if (user.business) {
      const b = BUSINESSES[user.business.type];
      const elapsedH = Math.min((Date.now() - user.business.lastCollect) / 3600000, businessCapHours(sock));
      const pending = Math.floor(elapsedH * (b?.incomePerHour || 0) * businessIncomeMult(sock));
      status =
        `*${b?.name || "Negocio"}*${isPremiumSock(sock) ? " 🔥" : ""}\n` +
        `Pendiente de cobrar: *${fmt(pending)} coins*\n` +
        (isPremiumSock(sock)
          ? `> Premium: +${Math.round((PREMIUM.businessIncomeMult - 1) * 100)}% de ingresos y hasta ${PREMIUM.businessCapHours}h acumulables.\n`
          : "") +
        `Total histórico: *${fmt(user.business.totalEarned || 0)}*\n` +
        `Usa *!cobrar* para retirar.`;
    }
    const list = Object.values(BUSINESSES)
      .map((b) => `*${b.id}.* ${b.name} — ${fmt(b.cost)} coins\n> ${b.desc}`)
      .join("\n\n");
    return sock.sendMessage(from, {
      text: `🏢 *Negocios*\n\n📋 *Tu negocio*\n${status}\n\n🛒 *Disponibles*\n${list}\n\nCompra: *!negocio 1* (o 2 / 3)`,
    });
  }

  const type = parseInt(typeArg, 10);
  const biz = BUSINESSES[type];
  if (!biz) {
    return sock.sendMessage(from, { text: "❌ Elige *1*, *2* o *3*. Usa *!negocio* para ver la lista." });
  }

  if (user.business) {
    return sock.sendMessage(from, {
      text: `❌ Ya tienes un negocio (*${BUSINESSES[user.business.type]?.name}*).\nCobra con *!cobrar*. (Por ahora solo 1 negocio a la vez)`,
    });
  }

  if (user.wallet < biz.cost) {
    return sock.sendMessage(from, {
      text: `❌ Necesitas *${fmt(biz.cost)} coins*. Tienes *${fmt(user.wallet)}*.`,
    });
  }

  user.wallet -= biz.cost;
  user.business = {
    type: biz.id,
    level: 1,
    lastCollect: Date.now(),
    totalEarned: 0,
  };
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `✅ Compraste *${biz.name}* por *${fmt(biz.cost)} coins*.\n` +
      `Genera ~*${fmt(biz.incomePerHour)} coins/hora*.\n` +
      `Usa *!cobrar* cuando quieras retirar las ganancias.\n` +
      `💰 Billetera: *${fmt(user.wallet)}*`,
  });
}

async function cmdCobrar(sock, from, sender) {
  const db = loadDB();
  const user = getUser(db, sender);

  if (!user.business) {
    return sock.sendMessage(from, {
      text: "❌ No tienes negocio. Compra uno con *!negocio 1|2|3*.",
    });
  }

  const biz = BUSINESSES[user.business.type];
  if (!biz) {
    user.business = null;
    saveDB(db);
    return sock.sendMessage(from, { text: "❌ Negocio inválido. Se eliminó. Compra de nuevo." });
  }

  const elapsedMs = Date.now() - user.business.lastCollect;
  const elapsedH = elapsedMs / 3600000;
  // Cap a 48h de acumulación para evitar AFK infinito (premium: 72h y +25% de ingresos)
  const cappedH = Math.min(elapsedH, businessCapHours(sock));
  const earned = Math.floor(cappedH * biz.incomePerHour * businessIncomeMult(sock));

  if (earned < 1) {
    const waitSecs = Math.ceil((3600000 - (elapsedMs % 3600000)) / 1000);
    return sock.sendMessage(from, {
      text: `⏳ Aún no hay suficiente para cobrar.\nPróxima hora de producción en ~*${fmtTime(waitSecs)}*.`,
    });
  }

  user.wallet += earned;
  user.business.totalEarned = (user.business.totalEarned || 0) + earned;
  user.business.lastCollect = Date.now();
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `💵 *Cobrado de ${biz.name}*${premiumTag(sock)}\n` +
      `+ *${fmt(earned)} coins* (${cappedH.toFixed(1)}h de producción)\n` +
      `📈 Total histórico del negocio: *${fmt(user.business.totalEarned)}*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*`,
  });
}

// ── Invertir ──────────────────────────────────────────────────────────────────
const INVEST_CD = 30 * 60; // 30 min

async function cmdInvertir(sock, from, sender, amountArg) {
  const amount = parseInt(String(amountArg || "").replace(/[^0-9]/g, ""), 10);
  if (!amount || amount < 100) {
    return sock.sendMessage(from, {
      text: `Uso: *!invertir <cantidad>*\nMínimo: *100 coins*\nPuedes ganar o perder (riesgo/recompensa). CD: 30 min.`,
    });
  }

  const db = loadDB();
  const user = getUser(db, sender);

  const left = cooldownLeft(user.lastInvest || 0, premiumCdSeconds(INVEST_CD, sock));
  if (left > 0) {
    return sock.sendMessage(from, {
      text: `⏳ Espera *${fmtTime(left)}* para volver a invertir.`,
    });
  }

  if (user.wallet < amount) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins. Billetera: *${fmt(user.wallet)}*`,
    });
  }

  user.wallet -= amount;
  user.lastInvest = Date.now();

  // Normal: 45% ganar 1.3x-2.0x, 40% recuperar parcial 0.4x-0.9x, 15% perder casi todo
  // Premium: 55% ganar 1.4x-2.2x, 37% recuperar parcial 0.5x-1.0x, 8% mal negocio (recupera 20-35%)
  const prem = isPremiumSock(sock);
  const winCut = prem ? PREMIUM.investWinChance : 0.45;
  const partialCut = prem ? PREMIUM.investPartialUntil : 0.85;
  const roll = Math.random();
  let resultAmount = 0;
  let outcome = "";

  if (roll < winCut) {
    const mult = (prem ? 1.4 : 1.3) + Math.random() * (prem ? 0.8 : 0.7);
    resultAmount = Math.floor(amount * mult);
    outcome = `📈 *¡Inversión exitosa!* Recuperaste *${fmt(resultAmount)}* (${mult.toFixed(2)}x)`;
  } else if (roll < partialCut) {
    const mult = (prem ? 0.5 : 0.4) + Math.random() * 0.5;
    resultAmount = Math.floor(amount * mult);
    outcome = `📉 Inversión regular. Recuperaste *${fmt(resultAmount)}* (${mult.toFixed(2)}x)`;
  } else {
    resultAmount = Math.floor(amount * ((prem ? 0.2 : 0.05) + Math.random() * 0.15));
    outcome = `💥 *Mal negocio...* Solo recuperaste *${fmt(resultAmount)}*`;
  }

  user.wallet += resultAmount;
  saveDB(db);

  const net = resultAmount - amount;
  await sock.sendMessage(from, {
    text:
      `${outcome}\n` +
      `${net >= 0 ? "Ganancia" : "Pérdida"}: *${net >= 0 ? "+" : ""}${fmt(net)}*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*` +
      premiumTag(sock),
  });
}

// ── Interés del banco (beneficio premium) ─────────────────────────────────────
// Rinde PREMIUM.interestDailyRate por día sobre el saldo del banco, acumulable
// hasta PREMIUM.interestMaxDays días sin cobrar. Anti-trampa: el interés se
// calcula sobre el MENOR entre el saldo actual y el saldo con el que quedaste
// en el último cobro, así depositar justo antes de cobrar no rinde nada.
async function cmdInteres(sock, from, sender) {
  const pct = (PREMIUM.interestDailyRate * 100).toFixed(1).replace(/\.0$/, "");
  if (!isPremiumSock(sock)) {
    return sock.sendMessage(from, {
      text:
        `🔒 *Interés bancario* es un beneficio *premium*.\n` +
        `> En un bot premium tu banco rinde *${pct}% diario* (acumulable hasta ${PREMIUM.interestMaxDays} días).`,
    });
  }

  const DAY = 86400000;
  const db   = loadDB();
  const user = getUser(db, sender);
  const now  = Date.now();

  // Primera vez: se activa el ciclo (sin esto, se podría cobrar "retroactivo" desde 1970)
  if (!user.lastInterest || user.interestBank === undefined) {
    user.lastInterest = now;
    user.interestBank = user.bank;
    saveDB(db);
    return sock.sendMessage(from, {
      text:
        `🏦 *Interés bancario activado* 🔥\n` +
        `Tu banco ahora rinde *${pct}% diario*. Vuelve en *24h* con *!interes* para cobrar.\n` +
        `> Se calcula sobre el saldo que ya tengas guardado; depositar justo antes de cobrar no cuenta.`,
    });
  }

  const sinceMs = now - user.lastInterest;
  if (sinceMs < DAY) {
    return sock.sendMessage(from, {
      text: `⏳ Tu interés se acumula por días completos. Faltan *${fmtTime(Math.ceil((DAY - sinceMs) / 1000))}* para el próximo cobro.`,
    });
  }

  const days = Math.min(Math.floor(sinceMs / DAY), PREMIUM.interestMaxDays);
  const base = Math.min(user.bank, user.interestBank, PREMIUM.interestBaseCap);
  // Si pasó más del máximo acumulable se reinicia el ciclo; si no, se avanza solo los días pagados
  user.lastInterest = sinceMs / DAY > PREMIUM.interestMaxDays ? now : user.lastInterest + days * DAY;

  if (base < 100) {
    user.interestBank = user.bank;
    saveDB(db);
    return sock.sendMessage(from, {
      text:
        `🏦 Necesitas al menos *100 coins* guardados en el banco desde el ciclo anterior para generar interés.\n` +
        `> Deposita con *!deposit* y vuelve en 24h. Ya registré tu saldo actual (*${fmt(user.bank)}*).`,
    });
  }

  const interest = Math.floor(base * PREMIUM.interestDailyRate * days);
  user.bank += interest;
  user.interestBank = user.bank;
  saveDB(db);

  const nextIn = Math.max(0, Math.ceil((user.lastInterest + DAY - now) / 1000));
  await sock.sendMessage(from, {
    text:
      `🏦 *Interés cobrado!* 🔥\n` +
      `+ *${fmt(interest)} coins* (${pct}% × ${days} día${days === 1 ? "" : "s"} sobre ${fmt(base)})\n` +
      `🏦 Banco: *${fmt(user.bank)} coins*\n` +
      `⏳ Próximo cobro en ~*${fmtTime(nextIn)}*`,
  });
}

// ── Duelo con apuesta ─────────────────────────────────────────────────────────
const duelQueue = new Map(); // key: chatId+targetId → { challenger, amount, expires }

async function cmdDuelo(sock, from, sender, mentionedJid, amountArg) {
  const target = mentionedJid;
  if (!target || target === sender) {
    return sock.sendMessage(from, {
      text: `Uso: *!duelo @usuario <cantidad>*\nEl rival acepta con *!aceptarduelo*`,
    });
  }

  const amount = parseInt(String(amountArg || "").replace(/[^0-9]/g, ""), 10);
  if (!amount || amount < 50) {
    return sock.sendMessage(from, { text: "❌ Apuesta mínima: *50 coins*." });
  }

  const db = loadDB();
  const challenger = getUser(db, sender);
  const rival = getUser(db, target);

  if (challenger.wallet < amount) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins. Billetera: *${fmt(challenger.wallet)}*`,
    });
  }
  if (rival.wallet < amount) {
    return sock.sendMessage(from, {
      text: `❌ El rival no tiene suficientes coins para cubrir la apuesta.`,
    });
  }

  const key = `${from}:${target}`;
  duelQueue.set(key, {
    challenger: sender,
    target,
    amount,
    expires: Date.now() + 60 * 1000,
  });

  // También guardar en el user por si acaso
  rival.pendingDuel = { from: sender, amount, expires: Date.now() + 60 * 1000, chat: from };
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `⚔️ *Duelo de coins*\n\n` +
      `@${sender.split("@")[0]} reta a @${target.split("@")[0]}\n` +
      `Apuesta: *${fmt(amount)} coins*\n\n` +
      `@${target.split("@")[0]} tiene *60 segundos* para aceptar con:\n` +
      `*!aceptarduelo*`,
    mentions: [sender, target],
  });
}

async function cmdAceptarDuelo(sock, from, sender) {
  const key = `${from}:${sender}`;
  let duel = duelQueue.get(key);

  // Fallback: buscar en pendingDuel del user
  const db = loadDB();
  const user = getUser(db, sender);
  if (!duel && user.pendingDuel && user.pendingDuel.expires > Date.now()) {
    duel = {
      challenger: user.pendingDuel.from,
      target: sender,
      amount: user.pendingDuel.amount,
      expires: user.pendingDuel.expires,
    };
  }

  if (!duel || duel.expires < Date.now()) {
    duelQueue.delete(key);
    if (user.pendingDuel) {
      user.pendingDuel = null;
      saveDB(db);
    }
    return sock.sendMessage(from, {
      text: "❌ No tienes ningún duelo pendiente o ya expiró.",
    });
  }

  const challenger = getUser(db, duel.challenger);
  const rival = getUser(db, sender);
  const amount = duel.amount;

  if (challenger.wallet < amount || rival.wallet < amount) {
    duelQueue.delete(key);
    rival.pendingDuel = null;
    saveDB(db);
    return sock.sendMessage(from, {
      text: "❌ Alguien ya no tiene suficientes coins. Duelo cancelado.",
    });
  }

  // 50/50
  const challengerWins = Math.random() < 0.5;
  const winner = challengerWins ? duel.challenger : sender;
  const loser = challengerWins ? sender : duel.challenger;

  const wUser = getUser(db, winner);
  const lUser = getUser(db, loser);
  wUser.wallet += amount;
  lUser.wallet -= amount;

  rival.pendingDuel = null;
  duelQueue.delete(key);
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `⚔️ *Resultado del duelo*\n\n` +
      `🏆 Ganador: @${winner.split("@")[0]} (+${fmt(amount)})\n` +
      `💀 Perdedor: @${loser.split("@")[0]} (-${fmt(amount)})\n\n` +
      `💰 @${winner.split("@")[0]}: *${fmt(wUser.wallet)}*\n` +
      `💰 @${loser.split("@")[0]}: *${fmt(lUser.wallet)}*`,
    mentions: [winner, loser],
  });
}

module.exports = {
  cmdBalance,
  cmdDaily,
  cmdWork,
  cmdCrime,
  cmdSlut,
  cmdDeposit,
  cmdWithdraw,
  cmdGiveCoins,
  cmdSetCoins,
  cmdResetUserMoney,
  cmdCoinFlip,
  cmdRoulette,
  cmdSteal,
  cmdEconomyBoard,
  cmdEconomyInfo,
  // Nuevos minijuegos
  cmdMonthly,
  cmdCoffer,
  cmdPremiumChest,
  cmdCasino,
  cmdPPT,
  cmdAdventure,
  cmdDungeon,
  cmdHunt,
  cmdFish,
  cmdMine,
  cmdInvoke,
  cmdHeal,
  cmdMath,
  checkMathAnswer,
  // Tienda/Inventario
  cmdShop,
  cmdBuyItem,
  cmdInventory,
  cmdUseItem,
  // Semanal
  cmdWeekly,
  // Banco / préstamos / negocios / invertir / duelo
  cmdBanco,
  cmdPrestamo,
  cmdDeuda,
  cmdPagar,
  cmdCrediticio,
  cmdMorosos,
  cmdNegocio,
  cmdCobrar,
  cmdInvertir,
  cmdInteres,
  cmdDuelo,
  cmdAceptarDuelo,
  // Internos usados por gacha y profiles
  loadEconomy,
  getEcoUser,
  saveEconomy,
  resetEconomy,
  // Premium (main.js registra el checker)
  setPremiumChecker,
  isPremiumSock,
  PREMIUM,
};

// ── Exports adicionales para uso interno (gacha, profiles) ────────────────────
// BUG FIX: gacha.js y profiles.js llaman economy.loadEconomy() y economy.getEcoUser()
// pero economy.js no los exportaba con esos nombres

/**
 * Reinicia toda la economía (wallets, banks, inventario, cooldowns).
 * Devuelve cuántos usuarios había.
 */
function resetEconomy() {
  const prev = loadDB();
  const count = Object.keys(prev || {}).length;
  _dbCache = {};
  saveDB(_dbCache);
  return { usersCleared: count };
}

function loadEconomy() {
  return loadDB();
}

function getEcoUser(db, userId) {
  return getUser(db, userId);
}

function saveEconomy(db) {
  saveDB(db);
}
