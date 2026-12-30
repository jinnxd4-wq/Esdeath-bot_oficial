// ── economy.js ────────────────────────────────────────────────────────────────
// Sistema de economía para Esdeath-bot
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

// RENDIMIENTO: escrituras agrupadas (máx. 1 cada 2 s) en vez de una por cambio.
const _ecoSaver = require("./lib/debouncedSave").createDebouncedSaver(DATA_PATH, { label: "economy.json" });
function saveDB(db) {
  _dbCache = db;
  _ecoSaver.schedule(db);
}

function resolveUserId(db, userId) {
  const aliases = db.__aliases || {};
  return aliases[userId] || userId;
}
function registerAlias(db, alias, canonical) {
  if (!alias || !canonical || alias === canonical) return;
  if (!db.__aliases) db.__aliases = {};
  db.__aliases[alias] = canonical;
  // Fusiona saldo fantasma creado bajo el alias (@lid) en la cuenta real.
  if (db[alias] && db[canonical] && db[alias] !== db[canonical]) {
    db[canonical].wallet = (db[canonical].wallet || 0) + (db[alias].wallet || 0);
    db[canonical].bank = (db[canonical].bank || 0) + (db[alias].bank || 0);
    delete db[alias];
  } else if (db[alias] && !db[canonical]) {
    db[canonical] = db[alias];
    delete db[alias];
  }
}
function getUser(db, userId) {
  userId = resolveUserId(db, userId);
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
      business: null,       // legacy 1 negocio (migrado a businesses[])
      businesses: [],       // [{ type, level, lastCollect, totalEarned }]
      lastInvest: 0,
      pendingDuel: null,    // { from, amount, expires }
      // ── Stats / progresión (v2) ──
      totalEarned: 0,
      totalSpent: 0,
      worksDone: 0,
      dailiesClaimed: 0,
      bestStreak: 0,
      lastJob: null,
    };
  }
  const u = db[userId];
  // Migración suave para usuarios antiguos
  if (u.loan === undefined) u.loan = null;
  if (u.creditScore === undefined) u.creditScore = 100;
  if (u.loansPaid === undefined) u.loansPaid = 0;
  if (u.loansDefaulted === undefined) u.loansDefaulted = 0;
  if (u.business === undefined) u.business = null;
  if (!Array.isArray(u.businesses)) {
    u.businesses = [];
    // Migrar el negocio único antiguo
    if (u.business && u.business.type) {
      u.businesses.push({
        type: u.business.type,
        level: u.business.level || 1,
        lastCollect: u.business.lastCollect || Date.now(),
        totalEarned: u.business.totalEarned || 0,
      });
    }
  }
  if (u.lastInvest === undefined) u.lastInvest = 0;
  if (u.pendingDuel === undefined) u.pendingDuel = null;
  if (!u.inventory) u.inventory = {};
  if (u.totalEarned === undefined) u.totalEarned = 0;
  if (u.totalSpent === undefined) u.totalSpent = 0;
  if (u.worksDone === undefined) u.worksDone = 0;
  if (u.dailiesClaimed === undefined) u.dailiesClaimed = 0;
  if (u.bestStreak === undefined) u.bestStreak = u.streak || 0;
  if (u.lastJob === undefined) u.lastJob = null;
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
  businessMaxSlots: 4,   // slots de negocios (normal: 2)
  businessMaxLevel: 5,   // nivel máximo de mejora de negocio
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

/** Multiplicador de evento global (db.__global). */
function applyGlobalEvent(db, amount) {
  try {
    const g = db && db.__global;
    if (g && g.until > Date.now() && Number(g.rewardMult) > 1) {
      return {
        amount: Math.floor(amount * Number(g.rewardMult)),
        event: true,
        label: g.label || ("x" + g.rewardMult),
        mult: Number(g.rewardMult),
      };
    }
  } catch (_) {}
  return { amount, event: false, label: null, mult: 1 };
}

function creditWallet(user, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return 0;
  user.wallet = (user.wallet || 0) + n;
  user.totalEarned = (user.totalEarned || 0) + n;
  return n;
}

function debitWallet(user, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return 0;
  user.wallet = Math.max(0, (user.wallet || 0) - n);
  user.totalSpent = (user.totalSpent || 0) + n;
  return n;
}

/** Trabajos por rango de experiencia (worksDone). */
const JOB_TIERS = [
  {
    minWorks: 0,
    jobs: [
      { name: "repartidor", min: 80, max: 160 },
      { name: "cajero", min: 90, max: 180 },
      { name: "ayudante de cocina", min: 100, max: 200 },
      { name: "limpiador", min: 70, max: 150 },
    ],
  },
  {
    minWorks: 15,
    jobs: [
      { name: "programador junior", min: 140, max: 260 },
      { name: "mecánico", min: 130, max: 250 },
      { name: "cocinero", min: 120, max: 240 },
      { name: "electricista", min: 150, max: 280 },
    ],
  },
  {
    minWorks: 40,
    jobs: [
      { name: "programador", min: 180, max: 340 },
      { name: "diseñador", min: 170, max: 320 },
      { name: "médico", min: 200, max: 360 },
      { name: "piloto", min: 190, max: 350 },
    ],
  },
  {
    minWorks: 80,
    jobs: [
      { name: "ingeniero senior", min: 240, max: 420 },
      { name: "cirujano", min: 250, max: 450 },
      { name: "arquitecto", min: 230, max: 400 },
      { name: "consultor", min: 260, max: 480 },
    ],
  },
];

function pickJob(user) {
  const works = user.worksDone || 0;
  let tier = JOB_TIERS[0];
  for (const t of JOB_TIERS) {
    if (works >= t.minWorks) tier = t;
  }
  const job = tier.jobs[Math.floor(Math.random() * tier.jobs.length)];
  const pay = Math.floor(Math.random() * (job.max - job.min + 1)) + job.min;
  return { name: job.name, pay, tierMin: tier.minWorks };
}

/** Bonus de racha daily: hitos 7 / 14 / 30. */
function dailyStreakMilestone(streak) {
  if (streak >= 30 && streak % 30 === 0) return { bonus: 2500, label: "🏅 Hito 30 días" };
  if (streak >= 14 && streak % 14 === 0) return { bonus: 1200, label: "🥈 Hito 14 días" };
  if (streak >= 7 && streak % 7 === 0) return { bonus: 600, label: "🥉 Hito 7 días" };
  return { bonus: 0, label: null };
}

/** Comisión en transferencias grandes (sumidero anti-inflación). */
function transferFee(amount) {
  if (amount < 1000) return 0;
  // 1.5% con tope 5000
  return Math.min(5000, Math.floor(amount * 0.015));
}

/** Título de riqueza según patrimonio (wallet+bank). */
function wealthRank(total) {
  const t = Number(total) || 0;
  if (t >= 5_000_000) return { title: "Emperatriz del Imperio", emoji: "👑" };
  if (t >= 1_000_000) return { title: "General de Hielo", emoji: "❄️" };
  if (t >= 250_000) return { title: "Comandante", emoji: "⚔️" };
  if (t >= 50_000) return { title: "Oficial", emoji: "🛡️" };
  if (t >= 10_000) return { title: "Soldado", emoji: "🗡️" };
  if (t >= 1_000) return { title: "Recluta", emoji: "🧊" };
  return { title: "Civil", emoji: "👤" };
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
  mega_shield: {
    id: "mega_shield", name: "🛡️🛡️ Mega escudo", price: 1400,
    desc: "Cancela los próximos 3 robos (!steal). Se gasta 1 por intento fallido del ladrón.",
    type: "consumable",
  },
  luck_charm: {
    id: "luck_charm", name: "🍀 Amuleto de suerte", price: 800,
    desc: "+15% de probabilidad de éxito en exploraciones durante 1 hora.",
    type: "buff", buffField: "luckyUntil", durationMs: 3600000,
  },
  luck_charm_plus: {
    id: "luck_charm_plus", name: "🍀 Amuleto de suerte+", price: 1800,
    desc: "+15% éxito en exploraciones durante 3 horas.",
    type: "buff", buffField: "luckyUntil", durationMs: 10800000,
  },
  coin_boost: {
    id: "coin_boost", name: "⚡ Booster de coins", price: 600,
    desc: "Duplica las coins de !work, !daily, !crime y exploraciones durante 1 hora.",
    type: "buff", buffField: "coinBoostUntil", durationMs: 3600000,
  },
  coin_boost_plus: {
    id: "coin_boost_plus", name: "⚡ Booster de coins+", price: 1500,
    desc: "Duplica recompensas de economía durante 3 horas.",
    type: "buff", buffField: "coinBoostUntil", durationMs: 10800000,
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

  debitWallet(user, cost);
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

// v2.6.51 · Alias en español para !usar (el "Uso:" que veían los usuarios
// venía de escribir el nombre en español: "pocion" no existía como ítem).
const USE_ALIASES = {
  pocion: "potion",
  "poción": "potion",
  escudo: "shield",
  megaescudo: "mega_shield",
  "mega-escudo": "mega_shield",
};

async function cmdUseItem(sock, from, sender, itemIdArg) {
  const raw = (itemIdArg || "").trim().toLowerCase();
  const id = USE_ALIASES[raw] || raw;
  const item = SHOP_ITEMS[id];
  if (!item || item.type !== "consumable") {
    return sock.sendMessage(from, { text: `Uso: *!usar <potion|shield|mega_shield>*\n\nÍtems usables: 🧪 potion (pocion), 🛡️ shield (escudo), 🛡️🛡️ mega_shield (megaescudo).` });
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

  // v2.6.51 · Antes no había rama para mega_shield: el comando terminaba
  // en silencio, sin mensaje y sin gastar nada. Como el escudo, se activa
  // solo cuando intentan robarte (economy.js:1178-1182 lo gasta 1 por
  // intento); usarlo a mano NO lo gasta, solo confirma que está activo.
  if (id === "mega_shield") {
    return sock.sendMessage(from, {
      text: `🛡️🛡️ El mega escudo ya está activo: cancela solo los próximos robos con *!steal* (se gasta 1 por intento). Tienes *${user.inventory.mega_shield}*. No hace falta usarlo a mano.`,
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
  let eventLine = "";
  try {
    const g = db.__global;
    if (g && g.until > Date.now() && Number(g.rewardMult) > 1) {
      const left = Math.max(0, Math.floor((g.until - Date.now()) / 1000));
      eventLine = `\n🎉 Evento: *${g.label || ("x" + g.rewardMult)}* · queda ${fmtTime(left)}`;
    }
  } catch (_) {}

  const total = (user.wallet || 0) + (user.bank || 0);
  const rank = wealthRank(total);
  const jobLine = user.lastJob ? `\n┊ Último trabajo › *${user.lastJob}*` : "";

  await sock.sendMessage(from, {
    text:
      `╔══ ❄ *ECONOMÍA* ══╗\n` +
      `┊ 💰 Balance de ${tag}\n` +
      `┊ ${rank.emoji} Rango › *${rank.title}*\n` +
      `╟──────────────\n` +
      `┊ 👛 Billetera › *${fmt(user.wallet)}*\n` +
      `┊ 🏦 Banco › *${fmt(user.bank)}*\n` +
      `┊ 📊 Patrimonio › *${fmt(total)}*\n` +
      `╟──────────────\n` +
      `┊ 📈 Ganado › *${fmt(user.totalEarned || 0)}*\n` +
      `┊ 📉 Gastado › *${fmt(user.totalSpent || 0)}*\n` +
      `┊ 💼 Trabajos › *${user.worksDone || 0}*\n` +
      `┊ 🔥 Racha › *${user.streak || 0}* (mejor *${user.bestStreak || 0}*)` +
      jobLine +
      eventLine +
      `\n╚══ ❄ ══════════╝`,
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
  const mile   = dailyStreakMilestone(user.streak);
  let { amount: reward, boosted } = applyCoinBoost(user, base + bonus + mile.bonus);
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;
  const glo = applyGlobalEvent(db, reward);
  reward = glo.amount;
  creditWallet(user, reward);
  user.lastDaily = Date.now();
  user.dailiesClaimed = (user.dailiesClaimed || 0) + 1;
  if ((user.streak || 0) > (user.bestStreak || 0)) user.bestStreak = user.streak;
  saveDB(db);

  const extras = [
    boosted ? "x2 boost" : null,
    prem.premium ? premiumMultLabel() : null,
    glo.event ? ("evento " + glo.label) : null,
    mile.bonus ? mile.label : null,
  ].filter(Boolean).join(" + ");

  await sock.sendMessage(from, {
    text:
      `🎁 *Daily reclamado!*${premiumTag(sock)}\nRecibiste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""} (base ${fmt(base)} + racha ${fmt(bonus)}${mile.bonus ? ` + hito ${fmt(mile.bonus)}` : ""}).\n` +
      `🔥 Racha: *${user.streak} día${user.streak === 1 ? "" : "s"}* · Mejor: *${user.bestStreak || user.streak}*\n` +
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

  const picked = pickJob(user);
  let { amount: reward, boosted } = applyCoinBoost(user, picked.pay);
  const prem = applyPremiumReward(reward, sock);
  reward = prem.amount;
  const glo = applyGlobalEvent(db, reward);
  reward = glo.amount;
  creditWallet(user, reward);
  user.lastWork = Date.now();
  user.worksDone = (user.worksDone || 0) + 1;
  user.lastJob = picked.name;
  saveDB(db);

  const nextTier = JOB_TIERS.find((t) => t.minWorks > (user.worksDone || 0));
  const progress = nextTier
    ? ` · Próximo rango en *${nextTier.minWorks - user.worksDone}* trabajos`
    : " · Rango máximo";

  const extras = [
    boosted ? "x2 boost" : null,
    prem.premium ? premiumMultLabel() : null,
    glo.event ? ("evento " + glo.label) : null,
  ].filter(Boolean).join(" + ");

  await sock.sendMessage(from, {
    text:
      `💼 Trabajaste como *${picked.name}* y ganaste *+${fmt(reward)} coins*${extras ? ` (${extras})` : ""}${premiumTag(sock)}.\n` +
      `📊 Trabajos hechos: *${user.worksDone}*${progress}\n` +
      `💰 Billetera: *${fmt(user.wallet)} coins*`,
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
    const glo = applyGlobalEvent(db, reward);
    reward = glo.amount;
    creditWallet(user, reward);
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
  const amount = parseAmount(amountArg, getUser(loadDB(), sender).wallet);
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
  const amount = parseAmount(amountArg, user.wallet) || 0;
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

// Cantidades como las escribe la gente: 500, 1.000, 1k, 2.5m, all/todo, mitad.
function parseAmount(raw, max = 0) {
  const t = String(raw ?? "").trim().toLowerCase();
  if (t === "all" || t === "todo") return Math.floor(max);
  if (t === "mitad" || t === "half") return Math.floor(max / 2);
  const unit = t.match(/^(\d+(?:[.,]\d+)?)\s*([km])$/);
  if (unit) return Math.floor(Number(unit[1].replace(",", ".")) * (unit[2] === "k" ? 1e3 : 1e6));
  if (/^\d{1,3}([.,]\d{3})+$/.test(t) || /^\d+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
  return NaN;
}

async function cmdDeposit(sock, from, sender, amountArg) {
  const db   = loadDB();
  const user = getUser(db, sender);

  if (!amountArg) {
    return sock.sendMessage(from, { text: `Uso: *!deposit [cantidad | all]*` });
  }

  const amount = parseAmount(amountArg, user.wallet);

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

  const amount = parseAmount(amountArg, user.bank);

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

async function cmdGiveCoins(sock, from, sender, mentionedJid, amountArg, aliases = {}) {
  if (!mentionedJid) {
    return sock.sendMessage(from, { text: `Uso: *!pay @usuario [cantidad]* o cita su mensaje + *!pay [cantidad]*` });
  }
  if (mentionedJid === sender) {
    return sock.sendMessage(from, { text: "❌ No puedes darte coins a ti mismo." });
  }

  // En !pay, «all» descuenta también la comisión.
  const wallet = getUser(loadDB(), sender).wallet || 0;
  let amount = parseAmount(amountArg, wallet);
  while (/^(all|todo)$/i.test(String(amountArg)) && amount > 0 && amount + transferFee(amount) > wallet) {
    amount = wallet - transferFee(amount);
  }
  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }

  const db     = loadDB();
  registerAlias(db, aliases.senderAlias, sender);
  registerAlias(db, aliases.targetAlias, mentionedJid);
  const giver  = getUser(db, sender);
  const receiver = getUser(db, mentionedJid);

  const fee = transferFee(amount);
  const totalDebit = amount + fee;
  if (totalDebit > giver.wallet) {
    return sock.sendMessage(from, {
      text:
        `❌ No tienes suficientes coins.` +
        (fee ? `\n(Transferencia *${fmt(amount)}* + comisión *${fmt(fee)}* = *${fmt(totalDebit)}*)` : "") +
        `\n💰 Billetera: *${fmt(giver.wallet)} coins*`,
    });
  }

  debitWallet(giver, totalDebit);
  creditWallet(receiver, amount);
  // la comisión se destruye (anti-inflación)
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `💸 @${sender.split("@")[0]} le dio *${fmt(amount)} coins* a @${mentionedJid.split("@")[0]}.` +
      (fee ? `\n📉 Comisión del banco: *${fmt(fee)} coins* (1.5% en envíos ≥1000, tope 5000)` : "") +
      `\n💰 Tu billetera: *${fmt(giver.wallet)} coins*`,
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

  const db   = loadDB();
  const user = getUser(db, sender);
  const amount = parseAmount(amountArg, user.wallet);
  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }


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

// ── Ruleta europea (v2.6.144, reporte de Two_Time: «sale el 0 muy seguido») ──
// Auditoría: el RNG ya era uniforme 0-36 (Math.floor(Math.random()*37)),
// o sea el 0 salía 1/37 ≈ 2,7% como en la ruleta real; no había peso
// extra. Lo que sí estaba mal era el color: se pintaba por paridad
// (par=negro, impar=rojo), que no coincide con la ruleta real. Ahora
// colores reales, y se puede apostar a más cosas que rojo/negro:
// par/impar, bajo/alto, docenas, columnas, verde y número exacto.
// Pagos estándar: sencillas 1:1, docenas/columnas 2:1, número 35:1.
// Con 0 pierden todas las apuestas sencillas, como en la ruleta real.
const ROULETTE_RED = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);

function rouletteColor(number) {
  if (number === 0) return "green";
  return ROULETTE_RED.has(number) ? "red" : "black";
}

function spinRoulette() {
  return Math.floor(Math.random() * 37); // 0-36 uniforme, 0 = 1/37
}

// Devuelve { label, profit } si la apuesta es válida (profit = multiplicador
// de ganancia neta), o null si la opción no existe. won se calcula aparte.
function parseRouletteBet(raw) {
  const bet = String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const simple = {
    red: ["rojo 🔴", (n) => rouletteColor(n) === "red"],
    rojo: ["rojo 🔴", (n) => rouletteColor(n) === "red"],
    black: ["negro ⚫", (n) => rouletteColor(n) === "black"],
    negro: ["negro ⚫", (n) => rouletteColor(n) === "black"],
    par: ["par", (n) => n !== 0 && n % 2 === 0],
    even: ["par", (n) => n !== 0 && n % 2 === 0],
    impar: ["impar", (n) => n % 2 === 1],
    odd: ["impar", (n) => n % 2 === 1],
    bajo: ["bajo (1-18)", (n) => n >= 1 && n <= 18],
    low: ["bajo (1-18)", (n) => n >= 1 && n <= 18],
    alto: ["alto (19-36)", (n) => n >= 19 && n <= 36],
    high: ["alto (19-36)", (n) => n >= 19 && n <= 36],
  };
  if (simple[bet]) return { label: simple[bet][0], profit: 1, wins: simple[bet][1] };
  const dozen = bet.match(/^(?:docena|dozen)([123])$/);
  if (dozen) {
    const d = Number(dozen[1]);
    return { label: `docena ${d}`, profit: 2, wins: (n) => n >= (d - 1) * 12 + 1 && n <= d * 12 };
  }
  const column = bet.match(/^(?:columna|column)([123])$/);
  if (column) {
    const c = Number(column[1]);
    return { label: `columna ${c}`, profit: 2, wins: (n) => n !== 0 && ((n - 1) % 3) + 1 === c };
  }
  if (bet === "verde" || bet === "green" || bet === "0") {
    return { label: "verde 0 🟢", profit: 35, wins: (n) => n === 0 };
  }
  if (/^\d{1,2}$/.test(bet)) {
    const target = Number(bet);
    if (target >= 0 && target <= 36) {
      return { label: `número ${target}`, profit: 35, wins: (n) => n === target };
    }
  }
  return null;
}

async function cmdRoulette(sock, from, sender, betArg, amountArg) {
  // Acepta «!roulette rojo 500» y también «!roulette 500 rojo».
  let betRaw = betArg;
  let amountRaw = amountArg;
  if (betArg !== undefined && amountArg !== undefined &&
      parseAmount(betArg) > 36 && parseRouletteBet(amountArg)) {
    betRaw = amountArg;
    amountRaw = betArg;
  }
  const bet = parseRouletteBet(betRaw);
  if (!bet || amountRaw === undefined) {
    return sock.sendMessage(from, {
      text:
        `🎰 *Ruleta europea* (0-36, el 0 🟢 sale 1 de cada 37)\n\n` +
        `Uso: *!roulette <apuesta> <cantidad>*\n` +
        `• Sencillas (pagan 1:1): *rojo, negro, par, impar, bajo, alto*\n` +
        `• *docena1|docena2|docena3*, *columna1|columna2|columna3* (pagan 2:1)\n` +
        `• *verde* o un número *0-36* (pagan 35:1)\n` +
        `Ej: *!roulette rojo 500* · *!roulette 17 100*`,
    });
  }

  const db   = loadDB();
  const user = getUser(db, sender);
  const amount = parseAmount(amountRaw, user.wallet);
  if (isNaN(amount) || amount <= 0) {
    return sock.sendMessage(from, { text: "❌ Cantidad inválida." });
  }


  if (amount > user.wallet) {
    return sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    });
  }

  const number = spinRoulette();
  const color  = rouletteColor(number);
  const emoji  = color === "red" ? "🔴" : color === "black" ? "⚫" : "🟢";
  const won    = bet.wins(number);
  const delta  = won ? amount * bet.profit : -amount;

  user.wallet += delta;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `🎰 *Ruleta girando...*\n\n` +
      `Apuesta: *${bet.label}* (${fmt(amount)} coins)\n` +
      `Número: *${number}* ${emoji}\n` +
      (won
        ? `✅ *Ganaste +${fmt(delta)} coins!*`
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

  // v2.6.185 · Regla de Jinn: !steal solo si el objetivo lleva más de
  // 20 min desconectado/inactivo (AFK o sin mensajes). No consume
  // cooldown ni escudo si se bloquea aquí.
  try {
    const inact = require("./profiles").getInactivity(mentionedJid, from);
    if (!inact.known || inact.inactiveMs <= 20 * 60 * 1000) {
      const mins = inact.known ? Math.floor(inact.inactiveMs / 60000) : null;
      return sock.sendMessage(from, {
        text: `❄ No puedes robar a @${mentionedJid.split("@")[0]}: solo se puede si lleva más de *20 minutos* desconectado${mins === null ? " y no consta su inactividad" : ` (lleva ${mins} min inactivo)`}.`,
        mentions: [mentionedJid],
      });
    }
  } catch (_) {}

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

  // Escudo / mega escudo anti-robo
  if (victim.inventory) {
    if (victim.inventory.mega_shield > 0) {
      victim.inventory.mega_shield -= 1;
      saveDB(db);
      return sock.sendMessage(from, {
        text: `🛡️🛡️ @${mentionedJid.split("@")[0]} tenía un *mega escudo*. ¡Robo cancelado! (quedan *${victim.inventory.mega_shield}*)`,
        mentions: [mentionedJid],
      });
    }
    if (victim.inventory.shield > 0) {
      victim.inventory.shield -= 1;
      saveDB(db);
      return sock.sendMessage(from, {
        text: `🛡️ @${mentionedJid.split("@")[0]} tenía un escudo anti-robo activo. ¡El robo fue cancelado!`,
        mentions: [mentionedJid],
      });
    }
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
// v2.6.163 · Cálculos más difíciles y recompensa según dificultad:
// operaciones combinadas, paréntesis, divisiones exactas, cuadrados,
// raíces perfectas, porcentajes y ecuaciones. Respuesta siempre entera.
// Más dificultad = más coins y más tiempo para responder.
const pendingMath = {};

const MATH_REWARDS = {
  facil:      [600, 1200],
  medio:      [1500, 3000],
  dificil:    [3200, 5800],
  imposible:  [6000, 9500],
  imposible2: [10000, 16000],
};
const MATH_TIME_MS = { facil: 30000, medio: 45000, dificil: 60000, imposible: 75000, imposible2: 90000 };
const MATH_LABEL = { facil: "Fácil", medio: "Medio", dificil: "Difícil", imposible: "Imposible", imposible2: "Imposible 2" };

function normalizeMathDifficulty(raw) {
  const d = String(raw || "facil").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s_-]/g, "");
  if (d === "imposible2" || d === "imposibleii") return "imposible2";
  return MATH_REWARDS[d] ? d : null;
}

function buildMathProblem(difficulty, rand = Math.random) {
  const ri = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  let texto, resultado;
  switch (difficulty) {
    case "medio": {
      // Paréntesis y dos operaciones: (a + b) × c · a × b + c × d · (a − b) × c
      const kind = ri(0, 2);
      if (kind === 0) { const a = ri(12, 89), b = ri(11, 79), c = ri(3, 12); texto = `(${a} + ${b}) × ${c}`; resultado = (a + b) * c; }
      else if (kind === 1) { const a = ri(13, 49), b = ri(6, 19), c = ri(12, 39), d = ri(4, 15); texto = `${a} × ${b} + ${c} × ${d}`; resultado = a * b + c * d; }
      else { const a = ri(60, 199), b = ri(11, 59), c = ri(4, 16); texto = `(${a} − ${b}) × ${c}`; resultado = (a - b) * c; }
      break;
    }
    case "dificil": {
      // Cuadrados, raíz perfecta, porcentaje y división exacta combinados.
      const kind = ri(0, 3);
      if (kind === 0) { const a = ri(12, 39), b = ri(15, 99), c = ri(3, 14); texto = `${a}² + ${b} × ${c}`; resultado = a * a + b * c; }
      else if (kind === 1) { const r = ri(12, 45), a = ri(21, 99), b = ri(4, 18); texto = `√${r * r} × ${a} − ${b}`; resultado = r * a - b; }
      else if (kind === 2) { const p = pick([15, 20, 25, 30, 40, 60, 75]), base = ri(8, 60) * 20, c = ri(35, 480); texto = `${p}% de ${base} + ${c}`; resultado = (p / 100) * base + c; }
      else { const d = ri(6, 24), q = ri(25, 180), c = ri(30, 390); texto = `${d * q} ÷ ${d} + ${c}`; resultado = q + c; }
      break;
    }
    case "imposible": {
      // Tres términos con potencias/división exacta y ecuaciones.
      const kind = ri(0, 3);
      if (kind === 0) { const a = ri(15, 49), b = ri(21, 89), c = ri(6, 19), d = ri(40, 390); texto = `${a}² − ${b} × ${c} + ${d}`; resultado = a * a - b * c + d; }
      else if (kind === 1) { const d = ri(7, 29), q = ri(40, 260), a = ri(13, 69), b = ri(5, 17); texto = `(${d * q} ÷ ${d} + ${a}) × ${b}`; resultado = (q + a) * b; }
      else if (kind === 2) { const x = ri(35, 480), a = ri(120, 900); texto = `Si x + ${a} = ${x + a}, ¿cuánto vale x × 3?`; resultado = x * 3; }
      else { const r = ri(15, 60), a = ri(11, 35), p = pick([10, 20, 25, 50]), base = ri(10, 80) * 20; texto = `√${r * r} × ${a} + ${p}% de ${base}`; resultado = r * a + (p / 100) * base; }
      break;
    }
    case "imposible2": {
      // Combinado duro: potencias, factorial pequeño, ecuaciones ax + b = c.
      const kind = ri(0, 3);
      if (kind === 0) { const a = ri(18, 65), b = ri(31, 129), c = ri(7, 23), d = ri(90, 890); texto = `${a}² + ${b} × ${c} − ${d}`; resultado = a * a + b * c - d; }
      else if (kind === 1) { const x = ri(24, 260), a = ri(4, 19), b = ri(35, 480); texto = `Si ${a}x + ${b} = ${a * x + b}, ¿cuánto vale x?`; resultado = x; }
      else if (kind === 2) { const n = pick([5, 6, 7]), fact = [120, 720, 5040][n - 5], a = ri(25, 180), b = ri(6, 21); texto = `${n}! + ${a} × ${b}`; resultado = fact + a * b; }
      else { const d = ri(8, 36), q = ri(60, 420), r = ri(16, 70), c = ri(120, 990); texto = `(${d * q} ÷ ${d} − √${r * r}) × 4 + ${c}`; resultado = (q - r) * 4 + c; }
      break;
    }
    default: { // facil: dos operaciones con números de dos cifras
      const kind = ri(0, 2);
      if (kind === 0) { const a = ri(25, 199), b = ri(18, 149), c = ri(9, 99); texto = `${a} + ${b} − ${c}`; resultado = a + b - c; }
      else if (kind === 1) { const a = ri(6, 29), b = ri(4, 19), c = ri(15, 180); texto = `${a} × ${b} + ${c}`; resultado = a * b + c; }
      else { const d = ri(3, 15), q = ri(9, 60), c = ri(12, 140); texto = `${d * q} ÷ ${d} + ${c}`; resultado = q + c; }
    }
  }
  return { texto, resultado };
}

async function cmdMath(sock, from, sender, args) {
  const difficulty = normalizeMathDifficulty(args[0]);
  if (!difficulty) {
    return sock.sendMessage(from, {
      text:
        `🧮 *Cálculos por dificultad* (más difícil, más coins):\n` +
        Object.keys(MATH_REWARDS).map((d) => `• *!math ${d}* — ${fmt(MATH_REWARDS[d][0])}–${fmt(MATH_REWARDS[d][1])} coins · ${MATH_TIME_MS[d] / 1000}s`).join("\n"),
    });
  }

  const key = `${from}:${sender}`;
  if (pendingMath[key]) {
    return sock.sendMessage(from, { text: `⚠️ Ya tienes un cálculo pendiente. ¡Respóndelo primero!` });
  }

  const { texto, resultado } = buildMathProblem(difficulty);
  const [min, max] = MATH_REWARDS[difficulty];
  const reward = Math.floor(Math.random() * (max - min + 1)) + min;
  const timeMs = MATH_TIME_MS[difficulty];

  pendingMath[key] = { answer: resultado, reward, difficulty };
  const timer = setTimeout(() => {
    if (pendingMath[key]) {
      delete pendingMath[key];
      sock.sendMessage(from, { text: `⌛ Se acabó el tiempo para responder *${texto}*. Era *${fmt(resultado)}*.` }).catch(() => {});
    }
  }, timeMs);
  pendingMath[key].timer = timer;

  await sock.sendMessage(from, {
    text: `🧮 *Cálculo ${MATH_LABEL[difficulty]}:* \`${texto}\`\n💰 Premio: *${fmt(reward)} coins* · ⏱️ Tienes *${timeMs / 1000} segundos*. Responde solo con el resultado.`,
  });
}

// Se ejecuta en cada mensaje normal (no comando) para revisar si responde un cálculo pendiente
async function checkMathAnswer(sock, msg, sender, from, body) {
  const key = `${from}:${sender}`;
  const pending = pendingMath[key];
  if (!pending) return false;

  let trimmed = String(body || "").trim().replace(/\s/g, "");
  if (/^-?\d{1,3}(\.\d{3})+$/.test(trimmed)) trimmed = trimmed.replace(/\./g, ""); // 1.000 = mil
  else trimmed = trimmed.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return false;

  clearTimeout(pending.timer);
  delete pendingMath[key];

  if (Number(trimmed) === pending.answer) {
    const db = loadDB();
    const user = getUser(db, sender);
    user.wallet += pending.reward;
    saveDB(db);
    await sock.sendMessage(from, {
      text: `✅ *¡Correcto!* (${MATH_LABEL[pending.difficulty] || pending.difficulty}) Ganaste *+${fmt(pending.reward)} coins*.\n💰 Billetera: *${fmt(user.wallet)} coins*`,
    }, { quoted: msg });
  } else {
    await sock.sendMessage(from, {
      text: `❌ Respuesta incorrecta. El resultado era *${fmt(pending.answer)}*.`,
    }, { quoted: msg });
  }
  return true;
}

async function cmdEconomyBoard(sock, from, page = 1, viewerId = null) {
  const db      = loadDB();
  const entries = Object.entries(db)
    .filter(([id]) => !id.startsWith("__"))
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
    const wr = wealthRank(e.total);
    return `${medal} @${e.id.split("@")[0]}\n┊ ${wr.emoji} *${wr.title}* · *${fmt(e.total)}*\n┊ 👛 ${fmt(e.wallet)} · 🏦 ${fmt(e.bank)}`;
  });

  let myRankLine = "";
  if (viewerId) {
    const idx = entries.findIndex((e) => e.id === viewerId);
    if (idx >= 0) {
      const wr = wealthRank(entries[idx].total);
      myRankLine = `\n\n┊ 📍 Tú › *#${idx + 1}* / ${entries.length} · ${wr.emoji} *${wr.title}*\n┊ Patrimonio › *${fmt(entries[idx].total)}*`;
    }
  }

  await sock.sendMessage(from, {
    text:
      `╔══ ❄ *RANKING IMPERIAL* ══╗\n` +
      `┊ 🏆 Economía · pág. *${pg}/${totalPages}*\n` +
      `┊ 👥 Cuentas › *${entries.length}*\n` +
      `╟──────────────\n` +
      lines.join("\n┊\n") +
      myRankLine +
      `\n╚══ ❄ ══════════╝\n` +
      `┊ _!baltop <página>_`,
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

  const cdDaily     = cooldownLeft(user.lastDaily,     premiumCdSeconds(86400, sock));
  const cdWeekly    = cooldownLeft(user.lastWeekly || 0, premiumCdSeconds(604800, sock));
  const cdWork      = cooldownLeft(user.lastWork,      premiumCdSeconds(3600, sock));
  const cdCrime     = cooldownLeft(user.lastCrime,     premiumCdSeconds(7200, sock));
  const cdSlut      = cooldownLeft(user.lastSlut,      premiumCdSeconds(3600, sock));
  const cdSteal     = cooldownLeft(user.lastSteal,     3600);
  const cdMonthly   = cooldownLeft(user.lastMonthly,   premiumCdSeconds(2592000, sock));
  const cdCoffer    = cooldownLeft(user.lastCoffer,    premiumCdSeconds(43200, sock));
  const cdAdventure = cooldownLeft(user.lastAdventure, premiumCdSeconds(1800, sock));
  const cdDungeon   = cooldownLeft(user.lastDungeon,   premiumCdSeconds(3600, sock));
  const cdHunt      = cooldownLeft(user.lastHunt,      premiumCdSeconds(1800, sock));
  const cdFish      = cooldownLeft(user.lastFish,      premiumCdSeconds(900, sock));
  const cdMine      = cooldownLeft(user.lastMine,      premiumCdSeconds(2400, sock));
  const cdInvoke    = cooldownLeft(user.lastInvoke,    5400);
  const cdInvest    = cooldownLeft(user.lastInvest || 0, investCdSec);

  const cd = (v) => (v > 0 ? `⏳ ${fmtTime(v)}` : "✅ Disponible");

  let bizLine = "Ninguno";
  try {
    const _bizList = Array.isArray(user.businesses) ? user.businesses : (user.business ? [user.business] : []);
    if (_bizList.length && typeof BUSINESSES !== "undefined") {
      let pending = 0;
      for (const ub of _bizList) {
        const b = BUSINESSES[ub.type];
        if (!b) continue;
        const lv = ub.level || 1;
        const iph = Math.floor((b.incomePerHour || 0) * Math.pow(1.18, lv - 1));
        pending += Math.floor(Math.min((Date.now() - (ub.lastCollect || Date.now())) / 3600000, 48) * iph);
      }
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
      `📈 Histórico ganado: *${fmt(user.totalEarned || 0)}* · gastado: *${fmt(user.totalSpent || 0)}*\n` +
      `💼 Trabajos: *${user.worksDone || 0}* · Daily reclamados: *${user.dailiesClaimed || 0}*\n` +
      `🔥 Racha: *${user.streak || 0}* · Mejor: *${user.bestStreak || 0}*\n` +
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
      `🏦 *Banco Esdeath*\n\n` +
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
  const amount = parseAmount(amountArg, 0);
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
    payAmount = parseAmount(amountArg, user.wallet);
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
    incomePerHour: 90,
    desc: "Genera ~90 coins/hora. Ideal para empezar.",
  },
  2: {
    id: 2,
    name: "☕ Cafetería",
    cost: 15000,
    incomePerHour: 250,
    desc: "Genera ~250 coins/hora.",
  },
  3: {
    id: 3,
    name: "🏭 Fábrica",
    cost: 40000,
    incomePerHour: 600,
    desc: "Genera ~600 coins/hora. Alto rendimiento.",
  },
  4: {
    id: 4,
    name: "💻 Startup tech",
    cost: 100000,
    incomePerHour: 1400,
    desc: "Genera ~1400 coins/hora. Escalable.",
  },
  5: {
    id: 5,
    name: "🎰 Casino online",
    cost: 250000,
    incomePerHour: 3200,
    desc: "Genera ~3200 coins/hora. Solo para tiburones.",
  },
  6: {
    id: 6,
    name: "🏨 Hotel de lujo",
    cost: 600000,
    incomePerHour: 7000,
    desc: "Genera ~7000 coins/hora.",
  },
  7: {
    id: 7,
    name: "🎬 Estudio de anime",
    cost: 1500000,
    incomePerHour: 16000,
    desc: "Genera ~16000 coins/hora.",
  },
  8: {
    id: 8,
    name: "✈️ Aerolínea",
    cost: 4000000,
    incomePerHour: 39000,
    desc: "Genera ~39000 coins/hora.",
  },
  9: {
    id: 9,
    name: "🏰 Castillo de hielo",
    cost: 10000000,
    incomePerHour: 90000,
    desc: "Genera ~90000 coins/hora.",
  },
  10: {
    id: 10,
    name: "🚀 Agencia espacial",
    cost: 25000000,
    incomePerHour: 200000,
    desc: "Genera ~200000 coins/hora.",
  },
};

const MAX_BUSINESS_LEVEL = 10;
const BUSINESS_SELL_RATE = 0.65; // 65% del costo al vender
function maxBusinessSlots(sock) {
  return isPremiumSock(sock) ? (PREMIUM.businessMaxSlots || 4) : 2;
}
function bizIncomePerHour(bizDef, level) {
  const lv = Math.max(1, Math.min(MAX_BUSINESS_LEVEL, Number(level) || 1));
  // +18% por nivel (nivel 1 = base)
  return Math.floor((bizDef.incomePerHour || 0) * Math.pow(1.18, lv - 1));
}
function bizUpgradeCost(bizDef, level) {
  const lv = Math.max(1, Number(level) || 1);
  if (lv >= MAX_BUSINESS_LEVEL) return null;
  return Math.floor(bizDef.cost * 0.35 * lv);
}
function ensureBusinesses(user) {
  if (!Array.isArray(user.businesses)) {
    user.businesses = [];
    if (user.business && user.business.type) {
      user.businesses.push({
        type: user.business.type,
        level: user.business.level || 1,
        lastCollect: user.business.lastCollect || Date.now(),
        totalEarned: user.business.totalEarned || 0,
      });
    }
  }
  return user.businesses;
}
function pendingBizCoins(biz, sock) {
  const def = BUSINESSES[biz.type];
  if (!def) return 0;
  const elapsedH = Math.min(
    (Date.now() - (biz.lastCollect || Date.now())) / 3600000,
    businessCapHours(sock)
  );
  return Math.floor(elapsedH * bizIncomePerHour(def, biz.level) * businessIncomeMult(sock));
}

async function cmdNegocio(sock, from, sender, typeArg) {
  const db = loadDB();
  const user = getUser(db, sender);
  const list = ensureBusinesses(user);
  const slots = maxBusinessSlots(sock);

  if (!typeArg) {
    let status;
    if (!list.length) {
      status = `_No tienes negocios. Compra con !negocio 1-${Object.keys(BUSINESSES).length}_\nSlots: *0/${slots}*${isPremiumSock(sock) ? " 🔥" : ""}`;
    } else {
      status = list
        .map((b, i) => {
          const def = BUSINESSES[b.type];
          const pending = pendingBizCoins(b, sock);
          const iph = bizIncomePerHour(def || {}, b.level);
          return (
            `*#${i + 1}* ${def?.name || "Negocio"} · Nv.${b.level || 1}\n` +
            `> ${fmt(iph)}/h · pendiente *${fmt(pending)}* · hist. ${fmt(b.totalEarned || 0)}`
          );
        })
        .join("\n\n");
      status += `\n\nSlots: *${list.length}/${slots}*${isPremiumSock(sock) ? " 🔥 premium" : ""}`;
    }
    const catalog = Object.values(BUSINESSES)
      .map((b) => {
        const owned = list.some((x) => Number(x.type) === b.id);
        return `*${b.id}.* ${b.name} — ${fmt(b.cost)} coins${owned ? " ✅" : ""}\n> ${b.desc}`;
      })
      .join("\n\n");
    return sock.sendMessage(from, {
      text:
        `🏢 *Negocios*\n\n` +
        `📋 *Tus negocios*\n${status}\n\n` +
        `🛒 *Catálogo*\n${catalog}\n\n` +
        `▸ Comprar: *!negocio <1-${Object.keys(BUSINESSES).length}>*\n` +
        `▸ Cobrar todo: *!cobrar*\n` +
        `▸ Cobrar uno: *!cobrar <nº>*\n` +
        `▸ Vender: *!vendernegocio <nº>* (recuperas ${Math.round(BUSINESS_SELL_RATE * 100)}%)\n` +
        `▸ Mejorar: *!mejorarnegocio <nº>*\n` +
        (isPremiumSock(sock) ? "" : `> Premium: hasta *4* negocios y +25% ingresos.`),
    });
  }

  const type = parseInt(typeArg, 10);
  const biz = BUSINESSES[type];
  if (!biz) {
    return sock.sendMessage(from, {
      text: `❌ Elige un número del *1* al *${Object.keys(BUSINESSES).length}*. Usa *!negocio* para ver la lista.`,
    });
  }

  if (list.length >= slots) {
    return sock.sendMessage(from, {
      text:
        `❌ Llenaste tus slots (*${list.length}/${slots}*).\n` +
        `Vende uno con *!vendernegocio <nº>*` +
        (isPremiumSock(sock) ? "" : " o activa *premium* (hasta 4)."),
    });
  }

  if (list.some((b) => Number(b.type) === biz.id)) {
    return sock.sendMessage(from, {
      text: `❌ Ya tienes *${biz.name}*. Mejóralo con *!mejorarnegocio* o compra otro tipo.`,
    });
  }

  if (user.wallet < biz.cost) {
    return sock.sendMessage(from, {
      text: `❌ Necesitas *${fmt(biz.cost)} coins*. Tienes *${fmt(user.wallet)}*.`,
    });
  }

  user.wallet -= biz.cost;
  user.totalSpent = (user.totalSpent || 0) + biz.cost;
  list.push({
    type: biz.id,
    level: 1,
    lastCollect: Date.now(),
    totalEarned: 0,
  });
  // Mantener legacy en sync (primer negocio) por perfiles antiguos
  user.business = list[0] ? { ...list[0] } : null;
  saveDB(db);

  await sock.sendMessage(from, {
    text:
      `✅ Compraste *${biz.name}*\n` +
      `💸 −${fmt(biz.cost)} coins\n` +
      `📈 Produce *${fmt(bizIncomePerHour(biz, 1))} coins/hora*\n` +
      `Slots: *${list.length}/${slots}*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*\n` +
      `Usa *!cobrar* para retirar ganancias.`,
  });
}

async function cmdCobrar(sock, from, sender, whichArg) {
  const db = loadDB();
  const user = getUser(db, sender);
  const list = ensureBusinesses(user);

  if (!list.length) {
    return sock.sendMessage(from, {
      text: "❌ No tienes negocios. Mira la lista con *!negocio*.",
    });
  }

  // Cobrar uno concreto
  if (whichArg) {
    const idx = parseInt(whichArg, 10) - 1;
    if (Number.isNaN(idx) || idx < 0 || idx >= list.length) {
      return sock.sendMessage(from, {
        text: `❌ Usa *!cobrar <1-${list.length}>* según el nº de *!negocio*.`,
      });
    }
    const biz = list[idx];
    const def = BUSINESSES[biz.type];
    if (!def) {
      list.splice(idx, 1);
      saveDB(db);
      return sock.sendMessage(from, { text: "❌ Negocio inválido, se eliminó." });
    }
    const earned = pendingBizCoins(biz, sock);
    if (earned < 1) {
      const waitMs = 3600000 - ((Date.now() - biz.lastCollect) % 3600000);
      const waitSecs = Math.max(1, Math.ceil(waitMs / 1000));
      return sock.sendMessage(from, {
        text: `⏳ *${def.name}* aún no generó coins.\nPrueba en ~*${fmtTime(waitSecs)}*.`,
      });
    }
    user.wallet += earned;
    user.totalEarned = (user.totalEarned || 0) + earned;
    biz.totalEarned = (biz.totalEarned || 0) + earned;
    biz.lastCollect = Date.now();
    user.business = list[0] ? { ...list[0] } : null;
    saveDB(db);
    return sock.sendMessage(from, {
      text:
        `💵 *Cobrado de ${def.name}* (Nv.${biz.level || 1})${premiumTag(sock)}\n` +
        `+ *${fmt(earned)} coins*\n` +
        `📈 Histórico: *${fmt(biz.totalEarned)}*\n` +
        `💰 Billetera: *${fmt(user.wallet)}*`,
    });
  }

  // Cobrar todos
  let total = 0;
  const lines = [];
  for (const biz of list) {
    const def = BUSINESSES[biz.type];
    if (!def) continue;
    const earned = pendingBizCoins(biz, sock);
    if (earned < 1) continue;
    total += earned;
    biz.totalEarned = (biz.totalEarned || 0) + earned;
    biz.lastCollect = Date.now();
    lines.push(`• ${def.name}: +${fmt(earned)}`);
  }
  if (total < 1) {
    return sock.sendMessage(from, {
      text: "⏳ Ningún negocio tiene coins pendientes todavía. Vuelve más tarde.",
    });
  }
  user.wallet += total;
  user.totalEarned = (user.totalEarned || 0) + total;
  user.business = list[0] ? { ...list[0] } : null;
  saveDB(db);
  await sock.sendMessage(from, {
    text:
      `💵 *Cobrado de todos los negocios*${premiumTag(sock)}\n` +
      lines.join("\n") +
      `\n\n✅ Total: *+${fmt(total)} coins*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*`,
  });
}

async function cmdVenderNegocio(sock, from, sender, whichArg) {
  const db = loadDB();
  const user = getUser(db, sender);
  const list = ensureBusinesses(user);
  if (!list.length) {
    return sock.sendMessage(from, { text: "❌ No tienes negocios para vender." });
  }
  const idx = parseInt(whichArg, 10) - 1;
  if (Number.isNaN(idx) || idx < 0 || idx >= list.length) {
    const hint = list
      .map((b, i) => `*${i + 1}.* ${BUSINESSES[b.type]?.name || "Negocio"}`)
      .join("\n");
    return sock.sendMessage(from, {
      text: `Uso: *!vendernegocio <nº>*\n\nTus negocios:\n${hint}\n\nRecuperas *${Math.round(BUSINESS_SELL_RATE * 100)}%* del costo base.`,
    });
  }
  const biz = list[idx];
  const def = BUSINESSES[biz.type];
  // Cobrar pendiente antes de vender
  const pending = pendingBizCoins(biz, sock);
  const refund = Math.floor((def?.cost || 0) * BUSINESS_SELL_RATE);
  const totalGain = refund + pending;
  user.wallet += totalGain;
  if (pending) user.totalEarned = (user.totalEarned || 0) + pending;
  list.splice(idx, 1);
  user.business = list[0] ? { ...list[0] } : null;
  saveDB(db);
  await sock.sendMessage(from, {
    text:
      `🏪 *Vendiste ${def?.name || "negocio"}*\n` +
      `💵 Reembolso: *+${fmt(refund)}* (${Math.round(BUSINESS_SELL_RATE * 100)}%)\n` +
      (pending ? `📈 Ganancias pendientes: *+${fmt(pending)}*\n` : "") +
      `✅ Total recibido: *+${fmt(totalGain)}*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*\n` +
      `Slots libres: *${maxBusinessSlots(sock) - list.length}*`,
  });
}

async function cmdMejorarNegocio(sock, from, sender, whichArg) {
  const db = loadDB();
  const user = getUser(db, sender);
  const list = ensureBusinesses(user);
  if (!list.length) {
    return sock.sendMessage(from, { text: "❌ No tienes negocios. Compra con *!negocio*." });
  }
  const idx = parseInt(whichArg, 10) - 1;
  if (Number.isNaN(idx) || idx < 0 || idx >= list.length) {
    const hint = list
      .map((b, i) => {
        const def = BUSINESSES[b.type];
        const cost = bizUpgradeCost(def || {}, b.level || 1);
        return `*${i + 1}.* ${def?.name || "Negocio"} Nv.${b.level || 1}` +
          (cost == null ? " (máx)" : ` → mejorar ${fmt(cost)}`);
      })
      .join("\n");
    return sock.sendMessage(from, {
      text: `Uso: *!mejorarnegocio <nº>*\n\n${hint}\n\nCada nivel sube la producción ~*+18%* (máx. Nv.${MAX_BUSINESS_LEVEL}).`,
    });
  }
  const biz = list[idx];
  const def = BUSINESSES[biz.type];
  if (!def) {
    return sock.sendMessage(from, { text: "❌ Negocio inválido." });
  }
  const level = biz.level || 1;
  if (level >= MAX_BUSINESS_LEVEL) {
    return sock.sendMessage(from, { text: `✅ *${def.name}* ya está al nivel máximo (${MAX_BUSINESS_LEVEL}).` });
  }
  const cost = bizUpgradeCost(def, level);
  if (user.wallet < cost) {
    return sock.sendMessage(from, {
      text: `❌ Mejorar cuesta *${fmt(cost)}*. Tienes *${fmt(user.wallet)}*.`,
    });
  }
  user.wallet -= cost;
  user.totalSpent = (user.totalSpent || 0) + cost;
  biz.level = level + 1;
  user.business = list[0] ? { ...list[0] } : null;
  saveDB(db);
  await sock.sendMessage(from, {
    text:
      `⬆️ *${def.name}* → Nv.*${biz.level}*\n` +
      `💸 −${fmt(cost)}\n` +
      `📈 Nueva producción: *${fmt(bizIncomePerHour(def, biz.level))} coins/hora*\n` +
      `💰 Billetera: *${fmt(user.wallet)}*`,
  });
}

// ── Invertir ──────────────────────────────────────────────────────────────────
const INVEST_CD = 30 * 60; // 30 min

async function cmdInvertir(sock, from, sender, amountArg) {
  const amount = parseAmount(amountArg, getUser(loadDB(), sender).wallet);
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

  const amount = parseAmount(amountArg, getUser(loadDB(), sender).wallet);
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


/**
 * Evento global de economía (solo owner vía main.js).
 * Uso interno: cmdEcoEvent(sock, from, sender, ["2", "2h", "Fin de semana"])
 * mult horas etiqueta
 */
async function cmdEcoEvent(sock, from, sender, args) {
  const db = loadDB();
  const a0 = (args[0] || "").toLowerCase();
  if (a0 === "off" || a0 === "stop" || a0 === "clear") {
    db.__global = null;
    saveDB(db);
    return sock.sendMessage(from, { text: "🎉 Evento de economía *desactivado*." });
  }
  if (a0 === "status" || a0 === "info" || !a0) {
    const g = db.__global;
    if (!g || !(g.until > Date.now())) {
      return sock.sendMessage(from, { text: "🎉 No hay evento de economía activo.\nUso owner: *!ecoevent <mult> <duración> [nombre]*\nEj: *!ecoevent 2 3h Finde*" });
    }
    const left = Math.max(0, Math.floor((g.until - Date.now()) / 1000));
    return sock.sendMessage(from, {
      text: `🎉 *Evento activo:* ${g.label || ("x" + g.rewardMult)}\nMultiplicador: *x${g.rewardMult}*\nTiempo restante: *${fmtTime(left)}*`,
    });
  }
  const mult = parseFloat(args[0]);
  if (!(mult > 1) || mult > 5) {
    return sock.sendMessage(from, { text: "❌ Multiplicador inválido (usa entre 1.1 y 5). Ej: *!ecoevent 2 2h*" });
  }
  const durRaw = String(args[1] || "1h").toLowerCase();
  let ms = 3600000;
  const dm = durRaw.match(/^(\d+(?:\.\d+)?)\s*(h|m|d)?$/);
  if (dm) {
    const n = parseFloat(dm[1]);
    const u = dm[2] || "h";
    ms = u === "m" ? n * 60000 : u === "d" ? n * 86400000 : n * 3600000;
  }
  ms = Math.min(ms, 7 * 86400000); // máx 7 días
  const label = args.slice(2).join(" ").trim() || (`x${mult} evento`);
  db.__global = { rewardMult: mult, until: Date.now() + ms, label };
  saveDB(db);
  await sock.sendMessage(from, {
    text: `🎉 *Evento de economía activado!*\nMultiplicador: *x${mult}*\nDuración: *${fmtTime(Math.floor(ms / 1000))}*\nNombre: *${label}*\n\nAplica a daily, work, crime y más recompensas.`,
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
  spinRoulette,
  rouletteColor,
  parseRouletteBet,
  cmdSteal,
  cmdEconomyBoard,
  cmdEconomyInfo,
  cmdEcoEvent,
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
  buildMathProblem,
  normalizeMathDifficulty,
  MATH_REWARDS,
  MATH_TIME_MS,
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
  cmdVenderNegocio,
  cmdMejorarNegocio,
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
