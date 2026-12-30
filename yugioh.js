// ============================================
//        ESDEATH-BOT - SISTEMA YU-GI-OH
//        Colección, sobres, duelos, trades,
//        ranking, polvo, crafting
//        API: YGOPRODeck (gratis)
// ============================================

const fs = require("fs");
const path = require("path");
const settings = require("./settings");
const { logError } = require("./logger");
const db = require("./db");

const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));

const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(__dirname, rawDataDir);
const YGO_FILE = path.join(DATA_DIR, "yugioh.json");

const cardCache = new Map();
const activeDuels = new Map();
const pendingTrades = new Map();
const packCooldown = new Map();
const dropCooldown = new Map();

// ── Config ────────────────────────────────────────────────────────────────────
const PACK_COST = 250;
const PACK_SIZE = 5;
const PACK_COOLDOWN_MS = 45 * 1000;
const DROP_CHANCE = 0.03;
const DROP_COOLDOWN_MS = 20 * 60 * 1000;
const MAX_COLLECTION = 200;
const DUEL_TIMEOUT_MS = 3 * 60 * 1000;
const STARTING_DUST = 50;

const RARITY = {
  common:      { weight: 50, emoji: "⚪", label: "Common",      dust: 5,  sell: 8 },
  rare:        { weight: 25, emoji: "🔵", label: "Rare",        dust: 15, sell: 25 },
  super:       { weight: 12, emoji: "🟣", label: "Super Rare",  dust: 40, sell: 60 },
  ultra:       { weight: 8,  emoji: "🟡", label: "Ultra Rare",  dust: 100, sell: 150 },
  secret:      { weight: 4,  emoji: "💎", label: "Secret Rare", dust: 250, sell: 400 },
  legendary:   { weight: 1,  emoji: "🌟", label: "Legendary",   dust: 600, sell: 900 },
};

const PACKS = {
  starter:  { name: "Sobre Principiante", emoji: "📦", price: 150, size: 3, rates: { common: 70, rare: 25, super: 5, ultra: 0, secret: 0, legendary: 0 } },
  classic:  { name: "Sobre Clásico",      emoji: "🎴", price: 250, size: 5, rates: { common: 50, rare: 28, super: 14, ultra: 6, secret: 1.5, legendary: 0.5 } },
  premium:  { name: "Sobre Premium",      emoji: "✨", price: 600, size: 5, rates: { common: 30, rare: 30, super: 22, ultra: 12, secret: 5, legendary: 1 } },
  legendary:{ name: "Sobre Legendario",   emoji: "🌟", price: 1500, size: 5, rates: { common: 15, rare: 25, super: 25, ultra: 20, secret: 10, legendary: 5 } },
};

// ── DB ────────────────────────────────────────────────────────────────────────
let _dbCache = null;
let _writeQueue = Promise.resolve();

function loadDB() {
  if (_dbCache) return _dbCache;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(YGO_FILE)) fs.writeFileSync(YGO_FILE, JSON.stringify({ users: {} }));
  try { _dbCache = JSON.parse(fs.readFileSync(YGO_FILE, "utf8")); }
  catch { _dbCache = { users: {} }; }
  if (!_dbCache.users) _dbCache.users = {};
  return _dbCache;
}

function saveDB(data) {
  _dbCache = data;
  _writeQueue = _writeQueue.then(() => new Promise((resolve) => {
    fs.writeFile(YGO_FILE, JSON.stringify(data), (err) => {
      if (err) logError("yugioh.saveDB", err);
      resolve();
    });
  })).catch(() => {});
}

function getUser(data, userId) {
  if (!data.users[userId]) {
    data.users[userId] = {
      cards: [],
      dust: STARTING_DUST,
      packsOpened: 0,
      duelsWon: 0,
      duelsLost: 0,
      totalPulled: 0,
      favorite: null,
    };
  }
  const u = data.users[userId];
  if (!Array.isArray(u.cards)) u.cards = [];
  if (typeof u.dust !== "number") u.dust = STARTING_DUST;
  return u;
}

// ── API YGOPRODeck ────────────────────────────────────────────────────────────
async function fetchCardByName(name) {
  const key = `name:${String(name).toLowerCase()}`;
  if (cardCache.has(key)) return cardCache.get(key);
  try {
    const q = encodeURIComponent(name);
    const res = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${q}&num=5&offset=0`, {
      headers: { "User-Agent": "EsdeathBot/2.0" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const card = json?.data?.[0];
    if (!card) return null;
    const entry = normalizeCard(card);
    cardCache.set(key, entry);
    cardCache.set(`id:${entry.id}`, entry);
    return entry;
  } catch (e) {
    logError("yugioh.fetchCardByName", e);
    return null;
  }
}

async function fetchCardById(id) {
  const key = `id:${id}`;
  if (cardCache.has(key)) return cardCache.get(key);
  try {
    const res = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?id=${id}`, {
      headers: { "User-Agent": "EsdeathBot/2.0" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const card = json?.data?.[0];
    if (!card) return null;
    const entry = normalizeCard(card);
    cardCache.set(key, entry);
    return entry;
  } catch (e) {
    logError("yugioh.fetchCardById", e);
    return null;
  }
}

async function fetchRandomCard() {
  try {
    const res = await fetch("https://db.ygoprodeck.com/api/v7/randomcard.php", {
      headers: { "User-Agent": "EsdeathBot/2.0" },
    });
    if (!res.ok) return null;
    const card = await res.json();
    // randomcard.php devuelve el objeto carta directo
    if (!card || !card.id) return null;
    const entry = normalizeCard(card);
    cardCache.set(`id:${entry.id}`, entry);
    return entry;
  } catch (e) {
    logError("yugioh.fetchRandomCard", e);
    return null;
  }
}

function normalizeCard(card) {
  const img = card.card_images?.[0] || {};
  return {
    id: card.id,
    name: card.name,
    type: card.type || "Unknown",
    frameType: card.frameType || "",
    desc: (card.desc || "").slice(0, 400),
    atk: card.atk ?? null,
    def: card.def ?? null,
    level: card.level ?? card.linkval ?? null,
    race: card.race || "",
    attribute: card.attribute || "",
    archetype: card.archetype || "",
    image: img.image_url || img.image_url_cropped || null,
    imageSmall: img.image_url_small || img.image_url || null,
  };
}

function pickRarityFromRates(rates) {
  const entries = Object.entries(rates);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = Math.random() * total;
  for (const [key, w] of entries) {
    roll -= w;
    if (roll <= 0) return key;
  }
  return "common";
}

function assignRarity() {
  return pickRarityFromRates({
    common: RARITY.common.weight,
    rare: RARITY.rare.weight,
    super: RARITY.super.weight,
    ultra: RARITY.ultra.weight,
    secret: RARITY.secret.weight,
    legendary: RARITY.legendary.weight,
  });
}

function toBold(str) {
  const map = {
    A:"𝗔",B:"𝗕",C:"𝗖",D:"𝗗",E:"𝗘",F:"𝗙",G:"𝗚",H:"𝗛",I:"𝗜",J:"𝗝",K:"𝗞",L:"𝗟",M:"𝗠",N:"𝗡",O:"𝗢",P:"𝗣",Q:"𝗤",R:"𝗥",S:"𝗦",T:"𝗧",U:"𝗨",V:"𝗩",W:"𝗪",X:"𝗫",Y:"𝗬",Z:"𝗭",
    a:"𝗮",b:"𝗯",c:"𝗰",d:"𝗱",e:"𝗲",f:"𝗳",g:"𝗴",h:"𝗵",i:"𝗶",j:"𝗷",k:"𝗸",l:"𝗹",m:"𝗺",n:"𝗻",o:"𝗼",p:"𝗽",q:"𝗾",r:"𝗿",s:"𝘀",t:"𝘁",u:"𝘂",v:"𝘃",w:"𝘄",x:"𝘅",y:"𝘆",z:"𝘇",
    0:"𝟬",1:"𝟭",2:"𝟮",3:"𝟯",4:"𝟰",5:"𝟱",6:"𝟲",7:"𝟳",8:"𝟴",9:"𝟵",
  };
  return String(str).split("").map((c) => map[c] || c).join("");
}

function cardLine(c, idx) {
  const r = RARITY[c.rarity] || RARITY.common;
  const atk = c.atk != null ? ` ATK ${c.atk}` : "";
  const def = c.def != null ? ` DEF ${c.def}` : "";
  return `*${idx}.* ${r.emoji} ${c.name}${atk}${def}`;
}

// ── Drop en grupos ────────────────────────────────────────────────────────────
const _dropInFlight = new Set();
async function tryYgoDrop(sock, from, isGroup) {
  if (!isGroup || _dropInFlight.has(from)) return false;
  // Opt-in por grupo: solo hay drops si un admin hizo !ygodrop on (por defecto APAGADO)
  if ((db.getSettings(from) || {}).ygoDrop !== true) return false;
  const now = Date.now();
  if ((dropCooldown.get(from) || 0) + DROP_COOLDOWN_MS > now) return false;
  if (Math.random() > DROP_CHANCE) return false;

  _dropInFlight.add(from);
  let card;
  try { card = await fetchRandomCard(); } finally { _dropInFlight.delete(from); }
  if (!card) return false;
  const rarity = assignRarity();
  dropCooldown.set(from, now);

  const rInfo = RARITY[rarity];
  const caption =
    `🎴 *¡Carta suelta en el grupo!*\n\n` +
    `${rInfo.emoji} *${card.name}*\n` +
    `${card.type}${card.level != null ? ` · Nv.${card.level}` : ""}\n` +
    (card.atk != null ? `ATK ${card.atk} / DEF ${card.def ?? "?"}\n` : "") +
    `Rareza: ${rInfo.label}\n\n` +
    `El primero en usar \`${settings.prefix}ygoclaim\` se la queda (30s).`;

  // Guardar drop temporal en memoria
  activeDuels.set(`drop:${from}`, {
    type: "drop",
    card,
    rarity,
    chat: from,
    expiresAt: now + 30000,
    claimedBy: null,
  });
  setTimeout(() => {
    const d = activeDuels.get(`drop:${from}`);
    if (d && !d.claimedBy) activeDuels.delete(`drop:${from}`);
  }, 32000);

  try {
    if (card.image) await sock.sendMessage(from, { image: { url: card.image }, caption });
    else await sock.sendMessage(from, { text: caption });
  } catch (e) {
    logError("yugioh.tryYgoDrop", e);
  }
  return true;
}

// ── Comandos ──────────────────────────────────────────────────────────────────

async function cmdYgoMenu(sock, msg, from, usedPrefix) {
  const p = usedPrefix || settings.prefix;
  const text =
    `「 🎴 ${toBold("MENÚ YU-GI-OH")} 」\n▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
    `✦ Colecciona cartas, abre sobres, duela e intercambia.\n\n` +

    `*── Sobres y colección ──*\n` +
    `▸ \`${p}yugioh\` / \`${p}ygo\` — Este menú\n` +
    `▸ \`${p}ygopack\` / \`${p}sobre\` \`[tipo]\` — Abrir sobre\n` +
    `▸ \`${p}ygoshop\` — Tienda de sobres\n` +
    `▸ \`${p}cartas\` / \`${p}ygodeck\` \`[página]\` — Tu colección\n` +
    `▸ \`${p}ygoinfo\` \`<nombre>\` — Info + imagen de carta\n` +
    `▸ \`${p}ygoclaim\` — Reclamar carta suelta del grupo\n` +
    `▸ \`${p}ygodrop\` \`on|off\` — Drops automáticos del grupo (admins, apagado por defecto)\n` +
    `▸ \`${p}ygosell\` \`<nº>\` — Vender carta por polvo\n` +
    `▸ \`${p}ygofav\` \`<nº>\` — Marcar favorita\n\n` +

    `*── Combate ──*\n` +
    `▸ \`${p}ygoduel\` \`@user\` — Desafiar a duelo\n` +
    `▸ \`${p}acceptygo\` — Aceptar duelo\n` +
    `▸ \`${p}ygoplay\` \`<nº>\` — Jugar una carta en el duelo\n` +
    `▸ \`${p}ygoforfeit\` — Rendirse\n\n` +

    `*── Social ──*\n` +
    `▸ \`${p}ygotrade\` \`@user <nº>\` — Ofrecer intercambio\n` +
    `▸ \`${p}acceptygotrade\` — Aceptar trade\n` +
    `▸ \`${p}cancelygotrade\` — Cancelar trade\n\n` +

    `*── Perfil ──*\n` +
    `▸ \`${p}ygoprofile\` / \`${p}ygostats\` — Tu perfil\n` +
    `▸ \`${p}ygotop\` — Ranking de duelistas\n\n` +

    `❄──── ⚔ ────❄\n` +
    `💡 Tipos de sobre: \`starter\` \`classic\` \`premium\` \`legendary\`\n` +
    `Las cartas sueltas aparecen solas en grupos.`;

  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdYgoShop(sock, msg, from, usedPrefix) {
  const p = usedPrefix || settings.prefix;
  let text = `「 🛒 ${toBold("YGO SHOP")} 」\n▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n`;
  for (const [key, pack] of Object.entries(PACKS)) {
    text += `${pack.emoji} \`${key}\` — *${pack.name}*\n`;
    text += `   ${pack.price} coins · ${pack.size} cartas\n\n`;
  }
  text += `Usa: \`${p}ygopack <tipo>\`\nEjemplo: \`${p}ygopack classic\``;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdYgoPack(sock, msg, sender, from, args, economy) {
  const packKey = (args[0] || "classic").toLowerCase();
  const pack = PACKS[packKey];
  if (!pack) {
    return sock.sendMessage(from, {
      text: `❌ Sobre inválido.\nDisponibles: ${Object.keys(PACKS).map((k) => `\`${k}\``).join(", ")}\n\`${settings.prefix}ygoshop\``,
    }, { quoted: msg });
  }

  const last = packCooldown.get(sender) || 0;
  if (Date.now() - last < PACK_COOLDOWN_MS) {
    const left = Math.ceil((PACK_COOLDOWN_MS - (Date.now() - last)) / 1000);
    return sock.sendMessage(from, { text: `⏳ Espera *${left}s* entre sobres.` }, { quoted: msg });
  }

  const ecoDb = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoDb, sender);
  const coins = Number(ecoUser.wallet) || 0;
  if (coins < pack.price) {
    return sock.sendMessage(from, { text: `❌ Necesitas *${pack.price}* coins (tienes ${coins}).` }, { quoted: msg });
  }

  ecoUser.wallet = coins - pack.price;
  economy.saveEconomy(ecoDb);
  packCooldown.set(sender, Date.now());

  await sock.sendMessage(from, { text: `${pack.emoji} Abriendo *${pack.name}*...` }, { quoted: msg });

  const data = loadDB();
  const user = getUser(data, sender);
  const pulled = [];

  for (let i = 0; i < pack.size; i++) {
    const card = await fetchRandomCard();
    if (!card) continue;
    const rarity = pickRarityFromRates(pack.rates);
    const entry = {
      uid: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      id: card.id,
      name: card.name,
      type: card.type,
      atk: card.atk,
      def: card.def,
      level: card.level,
      rarity,
      image: card.imageSmall || card.image,
      pulledAt: Date.now(),
    };
    if (user.cards.length < MAX_COLLECTION) {
      user.cards.push(entry);
    } else {
      // colección llena → auto polvo
      user.dust += (RARITY[rarity] || RARITY.common).dust;
    }
    pulled.push(entry);
    user.totalPulled = (user.totalPulled || 0) + 1;
  }

  user.packsOpened = (user.packsOpened || 0) + 1;
  saveDB(data);

  let text = `${pack.emoji} *${pack.name}* — Resultados:\n\n`;
  pulled.forEach((c, i) => {
    const r = RARITY[c.rarity] || RARITY.common;
    text += `${r.emoji} *${c.name}* (${r.label})\n`;
  });
  text += `\n📚 Colección: ${user.cards.length}/${MAX_COLLECTION}\n💨 Polvo: ${user.dust}`;

  // Enviar primera carta con imagen si hay
  const first = pulled[0];
  try {
    if (first?.image) {
      await sock.sendMessage(from, { image: { url: first.image }, caption: text }, { quoted: msg });
    } else {
      await sock.sendMessage(from, { text }, { quoted: msg });
    }
  } catch {
    await sock.sendMessage(from, { text }, { quoted: msg });
  }
}

async function cmdYgoCollection(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  const page = Math.max(1, parseInt(args[0], 10) || 1);
  const perPage = 10;
  const total = user.cards.length;
  const maxPage = Math.max(1, Math.ceil(total / perPage) || 1);
  const start = (page - 1) * perPage;
  const slice = user.cards.slice(start, start + perPage);

  if (!total) {
    return sock.sendMessage(from, {
      text: `📭 No tienes cartas.\nAbre un sobre: \`${settings.prefix}ygopack classic\``,
    }, { quoted: msg });
  }

  let text = `🎴 *Colección de @${sender.split("@")[0]}*\n${total}/${MAX_COLLECTION} · Pág. ${page}/${maxPage}\n💨 Polvo: ${user.dust}\n\n`;
  slice.forEach((c, i) => {
    text += cardLine(c, start + i + 1) + "\n";
  });
  text += `\n\`${settings.prefix}ygoinfo <nº|nombre>\` · \`${settings.prefix}ygosell <nº>\``;
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

async function cmdYgoInfo(sock, msg, sender, from, args) {
  const query = args.join(" ").trim();
  if (!query) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}ygoinfo <nombre o nº de colección>\`` }, { quoted: msg });
  }

  const data = loadDB();
  const user = getUser(data, sender);
  let card = null;
  let owned = null;

  const num = parseInt(query, 10);
  if (!isNaN(num) && num >= 1 && num <= user.cards.length) {
    owned = user.cards[num - 1];
    card = await fetchCardById(owned.id);
  } else {
    card = await fetchCardByName(query);
  }

  if (!card) {
    return sock.sendMessage(from, { text: "❌ Carta no encontrada. Prueba con otro nombre." }, { quoted: msg });
  }

  const rInfo = owned ? (RARITY[owned.rarity] || RARITY.common) : null;
  let text =
    `🎴 *${card.name}*\n` +
    `${card.type}${card.level != null ? ` · Nivel/Link ${card.level}` : ""}\n` +
    (card.attribute ? `Atributo: ${card.attribute}\n` : "") +
    (card.race ? `Tipo: ${card.race}\n` : "") +
    (card.atk != null ? `ATK: *${card.atk}* | DEF: *${card.def ?? "?"}*\n` : "") +
    (card.archetype ? `Arquetipo: ${card.archetype}\n` : "") +
    (rInfo ? `\nTu copia: ${rInfo.emoji} ${rInfo.label}\n` : "") +
    `\n${card.desc || ""}`;

  try {
    if (card.image) await sock.sendMessage(from, { image: { url: card.image }, caption: text.slice(0, 1024) }, { quoted: msg });
    else await sock.sendMessage(from, { text }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text }, { quoted: msg });
  }
}

async function cmdYgoClaim(sock, msg, sender, from) {
  const drop = activeDuels.get(`drop:${from}`);
  if (!drop || drop.type !== "drop" || drop.claimedBy || Date.now() > drop.expiresAt) {
    activeDuels.delete(`drop:${from}`);
    return sock.sendMessage(from, { text: "❌ No hay carta suelta para reclamar ahora." }, { quoted: msg });
  }

  drop.claimedBy = sender;
  activeDuels.delete(`drop:${from}`);

  const data = loadDB();
  const user = getUser(data, sender);
  const entry = {
    uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    id: drop.card.id,
    name: drop.card.name,
    type: drop.card.type,
    atk: drop.card.atk,
    def: drop.card.def,
    level: drop.card.level,
    rarity: drop.rarity,
    image: drop.card.imageSmall || drop.card.image,
    pulledAt: Date.now(),
  };

  if (user.cards.length >= MAX_COLLECTION) {
    const dust = (RARITY[drop.rarity] || RARITY.common).dust;
    user.dust += dust;
    saveDB(data);
    return sock.sendMessage(from, {
      text: `🎴 Colección llena. *${drop.card.name}* se convirtió en *${dust}* polvo.\n💨 Polvo: ${user.dust}`,
    }, { quoted: msg });
  }

  user.cards.push(entry);
  user.totalPulled = (user.totalPulled || 0) + 1;
  saveDB(data);

  const r = RARITY[drop.rarity];
  const caption = `🎉 *@${sender.split("@")[0]}* reclamó\n${r.emoji} *${drop.card.name}* (${r.label})`;
  try {
    if (drop.card.image) {
      await sock.sendMessage(from, { image: { url: drop.card.image }, caption, mentions: [sender] }, { quoted: msg });
    } else {
      await sock.sendMessage(from, { text: caption, mentions: [sender] }, { quoted: msg });
    }
  } catch {
    await sock.sendMessage(from, { text: caption, mentions: [sender] }, { quoted: msg });
  }
}

async function cmdYgoSell(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.cards.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}ygosell <nº>\` (1-${user.cards.length || 0})` }, { quoted: msg });
  }
  const card = user.cards.splice(idx - 1, 1)[0];
  const dust = (RARITY[card.rarity] || RARITY.common).sell;
  user.dust += dust;
  if (user.favorite === card.uid) user.favorite = null;
  saveDB(data);
  await sock.sendMessage(from, {
    text: `💨 Vendiste *${card.name}* por *${dust}* polvo.\nPolvo total: *${user.dust}*`,
  }, { quoted: msg });
}

async function cmdYgoFav(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.cards.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}ygofav <nº de colección>\`` }, { quoted: msg });
  }
  user.favorite = user.cards[idx - 1].uid;
  saveDB(data);
  await sock.sendMessage(from, { text: `⭐ Favorita: *${user.cards[idx - 1].name}*` }, { quoted: msg });
}

async function cmdYgoProfile(sock, msg, sender, from, mentionedJid) {
  const target = mentionedJid || sender;
  const data = loadDB();
  const user = getUser(data, target);
  const fav = user.cards.find((c) => c.uid === user.favorite);
  const text =
    `🎴 *Duelista* @${target.split("@")[0]}\n\n` +
    `Cartas: *${user.cards.length}*/${MAX_COLLECTION}\n` +
    `Sobres abiertos: *${user.packsOpened || 0}*\n` +
    `Cartas obtenidas: *${user.totalPulled || 0}*\n` +
    `Duelos: ${user.duelsWon || 0}W / ${user.duelsLost || 0}L\n` +
    `💨 Polvo: *${user.dust}*\n` +
    (fav ? `⭐ Favorita: *${fav.name}*` : "⭐ Sin favorita");
  await sock.sendMessage(from, { text, mentions: [target] }, { quoted: msg });
}

async function cmdYgoTop(sock, msg, from) {
  const data = loadDB();
  const list = Object.entries(data.users || {})
    .map(([id, u]) => ({
      id,
      cards: (u.cards || []).length,
      wins: u.duelsWon || 0,
      packs: u.packsOpened || 0,
    }))
    .sort((a, b) => b.wins - a.wins || b.cards - a.cards || b.packs - a.packs)
    .slice(0, 15);

  if (!list.length) return sock.sendMessage(from, { text: "📭 Aún no hay duelistas." }, { quoted: msg });

  let text = `🏆 *Top Duelistas Yu-Gi-Oh*\n\n`;
  const mentions = [];
  list.forEach((u, i) => {
    text += `${i + 1}. @${u.id.split("@")[0]} — ${u.wins}W · ${u.cards} cartas\n`;
    mentions.push(u.id);
  });
  await sock.sendMessage(from, { text, mentions }, { quoted: msg });
}

// ── Duelos ────────────────────────────────────────────────────────────────────
async function cmdYgoDuel(sock, msg, sender, from, mentionedJid) {
  const target = mentionedJid;
  if (!target || target === sender) {
    return sock.sendMessage(from, { text: `❌ Menciona a un oponente.\n\`${settings.prefix}ygoduel @usuario\`` }, { quoted: msg });
  }

  for (const [, d] of activeDuels) {
    if (d.type === "duel" && d.chat === from && d.status !== "ended" &&
      (d.p1 === sender || d.p2 === sender || d.p1 === target || d.p2 === target)) {
      return sock.sendMessage(from, { text: "❌ Uno de los dos ya está en un duelo." }, { quoted: msg });
    }
  }

  const data = loadDB();
  const u1 = getUser(data, sender);
  const u2 = getUser(data, target);
  if (u1.cards.length < 1) return sock.sendMessage(from, { text: "❌ Necesitas al menos 1 carta." }, { quoted: msg });
  if (u2.cards.length < 1) return sock.sendMessage(from, { text: "❌ El oponente no tiene cartas." }, { quoted: msg });

  const id = `duel:${from}:${Date.now()}`;
  activeDuels.set(id, {
    type: "duel",
    id,
    chat: from,
    p1: sender,
    p2: target,
    status: "pending",
    lp1: 4000,
    lp2: 4000,
    createdAt: Date.now(),
  });
  setTimeout(() => {
    const d = activeDuels.get(id);
    if (d && d.status === "pending") activeDuels.delete(id);
  }, 60000);

  await sock.sendMessage(from, {
    text:
      `⚔️ *@${sender.split("@")[0]}* desafía a *@${target.split("@")[0]}* a un duelo Yu-Gi-Oh!\n\n` +
      `LP iniciales: 4000\n` +
      `@${target.split("@")[0]} → \`${settings.prefix}acceptygo\` (60s)`,
    mentions: [sender, target],
  }, { quoted: msg });
}

async function cmdAcceptYgo(sock, msg, sender, from) {
  let duel = null;
  for (const [, d] of activeDuels) {
    if (d.type === "duel" && d.chat === from && d.p2 === sender && d.status === "pending") {
      duel = d;
      break;
    }
  }
  if (!duel) return sock.sendMessage(from, { text: "❌ No tienes un duelo pendiente aquí." }, { quoted: msg });

  duel.status = "active";
  duel.turn = duel.p1;
  duel.expiresAt = Date.now() + DUEL_TIMEOUT_MS;
  setTimeout(() => {
    const d = activeDuels.get(duel.id);
    if (d && d.status === "active") activeDuels.delete(duel.id);
  }, DUEL_TIMEOUT_MS);

  await sock.sendMessage(from, {
    text:
      `⚔️ *¡Duelo iniciado!*\n\n` +
      `🔴 @${duel.p1.split("@")[0]} — LP *${duel.lp1}*\n` +
      `🔵 @${duel.p2.split("@")[0]} — LP *${duel.lp2}*\n\n` +
      `Turno de @${duel.turn.split("@")[0]}\n` +
      `Juega una carta: \`${settings.prefix}ygoplay <nº de tu colección>\`\n` +
      `Rendirse: \`${settings.prefix}ygoforfeit\``,
    mentions: [duel.p1, duel.p2, duel.turn],
  }, { quoted: msg });
}

async function cmdYgoPlay(sock, msg, sender, from, args) {
  let duel = null;
  for (const [, d] of activeDuels) {
    if (d.type === "duel" && d.chat === from && d.status === "active" && (d.p1 === sender || d.p2 === sender)) {
      duel = d;
      break;
    }
  }
  if (!duel) return sock.sendMessage(from, { text: "❌ No estás en un duelo activo." }, { quoted: msg });
  if (duel.turn !== sender) return sock.sendMessage(from, { text: "⏳ No es tu turno." }, { quoted: msg });

  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.cards.length) {
    return sock.sendMessage(from, { text: `❌ Indica el nº de carta de tu colección (1-${user.cards.length}).` }, { quoted: msg });
  }

  const card = user.cards[idx - 1];
  const isP1 = duel.p1 === sender;
  // Daño: monstruos usan ATK; magias/trampas daño fijo bajo
  let damage = 500;
  if (card.atk != null && card.atk > 0) {
    damage = Math.floor(card.atk * (0.35 + Math.random() * 0.25));
  } else if (/Spell|Magic/i.test(card.type || "")) {
    damage = 600 + Math.floor(Math.random() * 400);
  } else if (/Trap/i.test(card.type || "")) {
    damage = 400 + Math.floor(Math.random() * 500);
  }
  damage = Math.max(200, Math.min(damage, 2500));

  if (isP1) duel.lp2 = Math.max(0, duel.lp2 - damage);
  else duel.lp1 = Math.max(0, duel.lp1 - damage);

  const r = RARITY[card.rarity] || RARITY.common;
  let text =
    `🎴 *@${sender.split("@")[0]}* juega ${r.emoji} *${card.name}*\n` +
    `💥 Inflige *${damage}* de daño\n\n` +
    `🔴 LP @${duel.p1.split("@")[0]}: *${duel.lp1}*\n` +
    `🔵 LP @${duel.p2.split("@")[0]}: *${duel.lp2}*\n`;

  const loserLp = isP1 ? duel.lp2 : duel.lp1;
  if (loserLp <= 0) {
    duel.status = "ended";
    activeDuels.delete(duel.id);
    const winner = sender;
    const loser = isP1 ? duel.p2 : duel.p1;
    const wUser = getUser(data, winner);
    const lUser = getUser(data, loser);
    wUser.duelsWon = (wUser.duelsWon || 0) + 1;
    lUser.duelsLost = (lUser.duelsLost || 0) + 1;
    wUser.dust += 30;
    saveDB(data);
    text += `\n🏆 *¡@${winner.split("@")[0]} gana el duelo!*\n+30 polvo`;
    await sock.sendMessage(from, { text, mentions: [duel.p1, duel.p2, winner] }, { quoted: msg });
    return;
  }

  duel.turn = isP1 ? duel.p2 : duel.p1;
  text += `\nTurno de @${duel.turn.split("@")[0]} — \`${settings.prefix}ygoplay <nº>\``;
  saveDB(data);
  await sock.sendMessage(from, { text, mentions: [duel.p1, duel.p2, duel.turn] }, { quoted: msg });
}

async function cmdYgoForfeit(sock, msg, sender, from) {
  let duel = null;
  for (const [, d] of activeDuels) {
    if (d.type === "duel" && d.chat === from && d.status === "active" && (d.p1 === sender || d.p2 === sender)) {
      duel = d;
      break;
    }
  }
  if (!duel) return sock.sendMessage(from, { text: "❌ No estás en un duelo." }, { quoted: msg });

  duel.status = "ended";
  activeDuels.delete(duel.id);
  const winner = duel.p1 === sender ? duel.p2 : duel.p1;
  const data = loadDB();
  getUser(data, winner).duelsWon = (getUser(data, winner).duelsWon || 0) + 1;
  getUser(data, sender).duelsLost = (getUser(data, sender).duelsLost || 0) + 1;
  saveDB(data);

  await sock.sendMessage(from, {
    text: `🏳️ *@${sender.split("@")[0]}* se rinde. Gana *@${winner.split("@")[0]}*.`,
    mentions: [sender, winner],
  }, { quoted: msg });
}

// ── Trades ────────────────────────────────────────────────────────────────────
async function cmdYgoTrade(sock, msg, sender, from, args, mentionedJid) {
  const target = mentionedJid;
  const idx = parseInt(args.find((a) => /^\d+$/.test(a)) || "0", 10);
  if (!target || target === sender || !idx) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}ygotrade @user <nº de tu carta>\`` }, { quoted: msg });
  }

  const data = loadDB();
  const user = getUser(data, sender);
  if (idx < 1 || idx > user.cards.length) {
    return sock.sendMessage(from, { text: `❌ Nº inválido (1-${user.cards.length}).` }, { quoted: msg });
  }
  if (pendingTrades.has(sender) || pendingTrades.has(target)) {
    return sock.sendMessage(from, { text: "❌ Ya hay un trade pendiente." }, { quoted: msg });
  }

  const card = user.cards[idx - 1];
  pendingTrades.set(sender, { to: target, cardIndex: idx - 1, cardUid: card.uid, chat: from, at: Date.now() });
  pendingTrades.set(target, { from: sender, waiting: true, chat: from, at: Date.now() });
  setTimeout(() => {
    if (pendingTrades.get(sender)?.to === target) {
      pendingTrades.delete(sender);
      pendingTrades.delete(target);
    }
  }, 120000);

  const r = RARITY[card.rarity] || RARITY.common;
  await sock.sendMessage(from, {
    text:
      `🔄 *@${sender.split("@")[0]}* ofrece ${r.emoji} *${card.name}* a *@${target.split("@")[0]}*\n\n` +
      `El otro debe ofrecer con:\n\`${settings.prefix}ygotrade @${sender.split("@")[0]} <nº>\`\n` +
      `Luego \`${settings.prefix}acceptygotrade\` · \`${settings.prefix}cancelygotrade\`\n(2 min)`,
    mentions: [sender, target],
  }, { quoted: msg });
}

async function cmdAcceptYgoTrade(sock, msg, sender, from) {
  const offerA = pendingTrades.get(sender);
  if (!offerA?.to) {
    return sock.sendMessage(from, { text: `❌ Primero ofrece una carta con \`${settings.prefix}ygotrade @user <nº>\`.` }, { quoted: msg });
  }
  const offerB = pendingTrades.get(offerA.to);
  if (!offerB?.to || offerB.to !== sender) {
    return sock.sendMessage(from, { text: "⏳ El otro duelista aún no ha ofrecido carta a cambio." }, { quoted: msg });
  }

  const data = loadDB();
  const uA = getUser(data, sender);
  const uB = getUser(data, offerA.to);
  if (offerA.cardIndex >= uA.cards.length || offerB.cardIndex >= uB.cards.length) {
    pendingTrades.delete(sender);
    pendingTrades.delete(offerA.to);
    return sock.sendMessage(from, { text: "❌ Una de las cartas ya no está en la colección." }, { quoted: msg });
  }

  const cardA = uA.cards[offerA.cardIndex];
  const cardB = uB.cards[offerB.cardIndex];
  uA.cards[offerA.cardIndex] = cardB;
  uB.cards[offerB.cardIndex] = cardA;
  saveDB(data);
  pendingTrades.delete(sender);
  pendingTrades.delete(offerA.to);

  await sock.sendMessage(from, {
    text:
      `✅ *Intercambio Yu-Gi-Oh realizado!*\n` +
      `@${sender.split("@")[0]} recibió *${cardB.name}*\n` +
      `@${offerA.to.split("@")[0]} recibió *${cardA.name}*`,
    mentions: [sender, offerA.to],
  }, { quoted: msg });
}

async function cmdCancelYgoTrade(sock, msg, sender) {
  const offer = pendingTrades.get(sender);
  if (!offer) return sock.sendMessage(sender, { text: "❌ No tienes trades pendientes." });
  // msg.from may be group
  const other = offer.to || offer.from;
  pendingTrades.delete(sender);
  if (other) pendingTrades.delete(other);
  return true;
}

async function cmdCancelYgoTradeMsg(sock, msg, sender, from) {
  const offer = pendingTrades.get(sender);
  if (!offer) return sock.sendMessage(from, { text: "❌ No tienes trades pendientes." }, { quoted: msg });
  const other = offer.to || offer.from;
  pendingTrades.delete(sender);
  if (other) pendingTrades.delete(other);
  await sock.sendMessage(from, { text: "🚫 Trade cancelado." }, { quoted: msg });
}

module.exports = {
  cmdYgoMenu,
  cmdYgoShop,
  cmdYgoPack,
  cmdYgoCollection,
  cmdYgoInfo,
  cmdYgoClaim,
  cmdYgoSell,
  cmdYgoFav,
  cmdYgoProfile,
  cmdYgoTop,
  cmdYgoDuel,
  cmdAcceptYgo,
  cmdYgoPlay,
  cmdYgoForfeit,
  cmdYgoTrade,
  cmdAcceptYgoTrade,
  cmdCancelYgoTradeMsg,
  tryYgoDrop,
  loadDB,
  getUser,
};
