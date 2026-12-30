// ============================================
//        ESDEATH-BOT - SISTEMA POKÉMON
//        RPG completo: captura, niveles, evo,
//        batallas, equipo, caja, trades, ranking
// ============================================

const fs = require("fs");
const path = require("path");
const settings = require("./settings");
const { logError } = require("./logger");
const db = require("./db");

const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));

const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(__dirname, rawDataDir);
const POKE_FILE = path.join(DATA_DIR, "pokemon.json");

// ── Cachés ────────────────────────────────────────────────────────────────────
const pokeCache = new Map();
const activeSpawns = new Map();   // groupId → spawn
const activeBattles = new Map();  // battleId → battle state
const pendingTrades = new Map();  // userId → trade offer
const huntCooldown = new Map();   // userId → timestamp

// ── Config ────────────────────────────────────────────────────────────────────
const SPAWN_DURATION_MS = 90 * 1000;
const SPAWN_CHANCE = 0.03;                       // antes 0.10 (spam)
const SPAWN_COOLDOWN_MS = 20 * 60 * 1000;        // mínimo entre spawns automáticos por grupo
const lastSpawnAt = new Map();                   // groupId → timestamp
const SHINY_CHANCE = 0.008;
const MAX_PARTY = 6;
const MAX_BOX = 60;
const HUNT_COOLDOWN_MS = 3 * 60 * 1000;
const HUNT_COST = 50;
const BATTLE_TIMEOUT_MS = 3 * 60 * 1000;
const XP_PER_CATCH = 40;
const XP_PER_BATTLE_WIN = 80;
const XP_PER_BATTLE_LOSS = 25;

const BALLS = {
  pokeball:   { name: "Poké Ball",    emoji: "🔴", catchBonus: 1.0, price: 80 },
  greatball:  { name: "Super Ball",   emoji: "🔵", catchBonus: 1.5, price: 220 },
  ultraball:  { name: "Ultra Ball",   emoji: "🟡", catchBonus: 2.2, price: 550 },
  masterball: { name: "Master Ball",  emoji: "🟣", catchBonus: 99,  price: 12000 },
};

const ITEMS = {
  potion:      { name: "Poción",        emoji: "🧪", price: 150,  heal: 40, desc: "Restaura 40 HP en batalla" },
  superpotion: { name: "Superpoción",   emoji: "💊", price: 350,  heal: 80, desc: "Restaura 80 HP en batalla" },
  hyperpotion: { name: "Hiperpoción",   emoji: "🧴", price: 700,  heal: 150, desc: "Restaura 150 HP en batalla" },
  rarecandy:   { name: "Caramelo raro", emoji: "🍬", price: 2000, desc: "Sube 1 nivel a un Pokémon" },
  revive:      { name: "Revivir",       emoji: "💉", price: 600,  desc: "Revive un Pokémon debilitado (50% HP)" },
  maxrevive:   { name: "Máx. Revivir",  emoji: "💖", price: 1400, desc: "Revive con HP completo" },
  firestone:   { name: "Piedra Fuego",  emoji: "🔥", price: 3000, stone: "fire", desc: "Evoluciona Eevee→Flareon, Growlithe, etc." },
  waterstone:  { name: "Piedra Agua",   emoji: "💧", price: 3000, stone: "water", desc: "Evoluciona Eevee→Vaporeon, etc." },
  thunderstone:{ name: "Piedra Trueno", emoji: "⚡", price: 3000, stone: "thunder", desc: "Evoluciona Pikachu, Eevee→Jolteon" },
  leafstone:   { name: "Piedra Hoja",   emoji: "🍃", price: 3000, stone: "leaf", desc: "Evoluciona Eevee→Leafeon (simplificado)" },
  moonstone:   { name: "Piedra Lunar",  emoji: "🌙", price: 3000, stone: "moon", desc: "Evoluciona Clefairy, Nidorina, etc." },
  sunstone:    { name: "Piedra Solar",  emoji: "☀️", price: 3000, stone: "sun", desc: "Evoluciones solares" },
  expshare:    { name: "Repartir Exp",  emoji: "📎", price: 2500, held: true, desc: "El equipo gana +15% XP al capturar" },
  luckyegg:    { name: "Huevo Suerte",  emoji: "🥚", price: 4000, held: true, desc: "El portador gana +50% XP" },
  focusband:   { name: "Cinta Focus",   emoji: "🎀", price: 1800, held: true, desc: "10% de sobrevivir a KO con 1 HP" },
};

// Evoluciones por piedra: monId → { stone, to }
const STONE_EVOS = {
  25: { stone: "thunder", to: 26 },   // Pikachu → Raichu
  133: { stone: "water", to: 134 },   // Eevee → Vaporeon
  // Jolteon / Flareon / Espeon etc. se eligen por piedra distinta
  37: { stone: "fire", to: 38 },     // Vulpix → Ninetales
  58: { stone: "fire", to: 59 },     // Growlithe → Arcanine
  35: { stone: "moon", to: 36 },     // Clefairy → Clefable
  39: { stone: "moon", to: 40 },     // Jigglypuff → Wigglytuff
  44: { stone: "leaf", to: 45 },     // Gloom → Vileplume
  70: { stone: "leaf", to: 71 },     // Weepinbell → Victreebel
  102: { stone: "leaf", to: 103 },   // Exeggcute → Exeggutor
  30: { stone: "moon", to: 31 },     // Nidorina → Nidoqueen
  33: { stone: "moon", to: 34 },     // Nidorino → Nidoking
};

const EEVEE_STONES = {
  fire: 136,    // Flareon
  water: 134,   // Vaporeon
  thunder: 135, // Jolteon
  leaf: 470,    // Leafeon
  sun: 196,     // Espeon (aprox)
  moon: 197,    // Umbreon (aprox)
};

const STARTERS = [
  { id: 1, name: "Bulbasaur", type: "planta" },
  { id: 4, name: "Charmander", type: "fuego" },
  { id: 7, name: "Squirtle", type: "agua" },
  { id: 152, name: "Chikorita", type: "planta" },
  { id: 155, name: "Cyndaquil", type: "fuego" },
  { id: 158, name: "Totodile", type: "agua" },
  { id: 252, name: "Treecko", type: "planta" },
  { id: 255, name: "Torchic", type: "fuego" },
  { id: 258, name: "Mudkip", type: "agua" },
  { id: 387, name: "Turtwig", type: "planta" },
  { id: 390, name: "Chimchar", type: "fuego" },
  { id: 393, name: "Piplup", type: "agua" },
  { id: 495, name: "Snivy", type: "planta" },
  { id: 498, name: "Tepig", type: "fuego" },
  { id: 501, name: "Oshawott", type: "agua" },
  { id: 650, name: "Chespin", type: "planta" },
  { id: 653, name: "Fennekin", type: "fuego" },
  { id: 656, name: "Froakie", type: "agua" },
  { id: 722, name: "Rowlet", type: "planta" },
  { id: 725, name: "Litten", type: "fuego" },
  { id: 728, name: "Popplio", type: "agua" },
  { id: 810, name: "Grookey", type: "planta" },
  { id: 813, name: "Scorbunny", type: "fuego" },
  { id: 816, name: "Sobble", type: "agua" },
];

const NATURES = [
  "Hardy", "Lonely", "Brave", "Adamant", "Naughty",
  "Bold", "Docile", "Relaxed", "Impish", "Lax",
  "Timid", "Hasty", "Serious", "Jolly", "Naive",
  "Modest", "Mild", "Quiet", "Bashful", "Rash",
  "Calm", "Gentle", "Sassy", "Careful", "Quirky",
];

// Multiplicadores de naturaleza (stat → x1.1 / x0.9)
const NATURE_MODS = {
  Lonely:  { atk: 1.1, def: 0.9 },
  Brave:   { atk: 1.1, spe: 0.9 },
  Adamant: { atk: 1.1, spa: 0.9 },
  Naughty: { atk: 1.1, spd: 0.9 },
  Bold:    { def: 1.1, atk: 0.9 },
  Relaxed: { def: 1.1, spe: 0.9 },
  Impish:  { def: 1.1, spa: 0.9 },
  Lax:     { def: 1.1, spd: 0.9 },
  Timid:   { spe: 1.1, atk: 0.9 },
  Hasty:   { spe: 1.1, def: 0.9 },
  Jolly:   { spe: 1.1, spa: 0.9 },
  Naive:   { spe: 1.1, spd: 0.9 },
  Modest:  { spa: 1.1, atk: 0.9 },
  Mild:    { spa: 1.1, def: 0.9 },
  Quiet:   { spa: 1.1, spe: 0.9 },
  Rash:    { spa: 1.1, spd: 0.9 },
  Calm:    { spd: 1.1, atk: 0.9 },
  Gentle:  { spd: 1.1, def: 0.9 },
  Sassy:   { spd: 1.1, spe: 0.9 },
  Careful: { spd: 1.1, spa: 0.9 },
};

// Efectividad de tipos (atacante → [defensores débiles x2], [resistentes x0.5], [inmunes x0])
const TYPE_CHART = {
  normal:   { weak: [], strong: ["rock", "steel"], immune: ["ghost"] },
  fire:     { weak: ["grass", "ice", "bug", "steel"], strong: ["fire", "water", "rock", "dragon"], immune: [] },
  water:    { weak: ["fire", "ground", "rock"], strong: ["water", "grass", "dragon"], immune: [] },
  electric: { weak: ["water", "flying"], strong: ["electric", "grass", "dragon"], immune: ["ground"] },
  grass:    { weak: ["water", "ground", "rock"], strong: ["fire", "grass", "poison", "flying", "bug", "dragon", "steel"], immune: [] },
  ice:      { weak: ["grass", "ground", "flying", "dragon"], strong: ["fire", "water", "ice", "steel"], immune: [] },
  fighting: { weak: ["normal", "ice", "rock", "dark", "steel"], strong: ["poison", "flying", "psychic", "bug", "fairy"], immune: ["ghost"] },
  poison:   { weak: ["grass", "fairy"], strong: ["poison", "ground", "rock", "ghost"], immune: ["steel"] },
  ground:   { weak: ["fire", "electric", "poison", "rock", "steel"], strong: ["grass", "bug"], immune: ["flying"] },
  flying:   { weak: ["grass", "fighting", "bug"], strong: ["electric", "rock", "steel"], immune: [] },
  psychic:  { weak: ["fighting", "poison"], strong: ["psychic", "steel"], immune: ["dark"] },
  bug:      { weak: ["grass", "psychic", "dark"], strong: ["fire", "fighting", "poison", "flying", "ghost", "steel", "fairy"], immune: [] },
  rock:     { weak: ["fire", "ice", "flying", "bug"], strong: ["fighting", "ground", "steel"], immune: [] },
  ghost:    { weak: ["psychic", "ghost"], strong: ["dark"], immune: ["normal"] },
  dragon:   { weak: ["dragon"], strong: ["steel"], immune: ["fairy"] },
  dark:     { weak: ["psychic", "ghost"], strong: ["fighting", "dark", "fairy"], immune: [] },
  steel:    { weak: ["ice", "rock", "fairy"], strong: ["fire", "water", "electric", "steel"], immune: [] },
  fairy:    { weak: ["fighting", "dragon", "dark"], strong: ["fire", "poison", "steel"], immune: [] },
};

const NPC_TRAINERS = [
  { name: "Joven Joey", emoji: "🧢", level: 8, pool: "common", reward: 80 },
  { name: "Entrenadora Lass", emoji: "👗", level: 12, pool: "uncommon", reward: 120 },
  { name: "Montañero", emoji: "🥾", level: 18, pool: "uncommon", reward: 180 },
  { name: "Cazabichos", emoji: "🐛", level: 15, pool: "common", reward: 140 },
  { name: "PokéManiac", emoji: "👓", level: 25, pool: "rare", reward: 280 },
  { name: "Líder Brock", emoji: "🪨", level: 35, pool: "rare", reward: 500 },
  { name: "Líder Misty", emoji: "💧", level: 40, pool: "rare", reward: 600 },
  { name: "Alto Mando", emoji: "🏆", level: 55, pool: "epic", reward: 1000 },
];

const RARITY = {
  common:    { weight: 55,  catchRate: 0.55, emoji: "⚪", label: "Común",      xpMult: 1.0 },
  uncommon:  { weight: 25,  catchRate: 0.40, emoji: "🟢", label: "Poco común", xpMult: 1.2 },
  rare:      { weight: 12,  catchRate: 0.28, emoji: "🔵", label: "Raro",       xpMult: 1.5 },
  epic:      { weight: 5.5, catchRate: 0.16, emoji: "🟣", label: "Épico",      xpMult: 2.0 },
  legendary: { weight: 2,   catchRate: 0.08, emoji: "🟡", label: "Legendario", xpMult: 3.0 },
  mythical:  { weight: 0.5, catchRate: 0.04, emoji: "✨", label: "Mítico",     xpMult: 4.0 },
};

// Cadenas de evolución simplificadas: id → { evolvesTo, minLevel }
const EVOLUTIONS = {
  1: { to: 2, lvl: 16 }, 2: { to: 3, lvl: 32 },
  4: { to: 5, lvl: 16 }, 5: { to: 6, lvl: 36 },
  7: { to: 8, lvl: 16 }, 8: { to: 9, lvl: 36 },
  10: { to: 11, lvl: 7 }, 11: { to: 12, lvl: 10 },
  13: { to: 14, lvl: 7 }, 14: { to: 15, lvl: 10 },
  16: { to: 17, lvl: 18 }, 17: { to: 18, lvl: 36 },
  19: { to: 20, lvl: 20 }, 21: { to: 22, lvl: 20 },
  23: { to: 24, lvl: 22 }, 25: { to: 26, lvl: 30 },
  27: { to: 28, lvl: 22 }, 29: { to: 30, lvl: 16 }, 30: { to: 31, lvl: 36 },
  32: { to: 33, lvl: 16 }, 33: { to: 34, lvl: 36 },
  35: { to: 36, lvl: 30 }, 37: { to: 38, lvl: 30 },
  39: { to: 40, lvl: 30 }, 41: { to: 42, lvl: 22 }, 42: { to: 169, lvl: 40 },
  43: { to: 44, lvl: 21 }, 44: { to: 45, lvl: 35 },
  46: { to: 47, lvl: 24 }, 48: { to: 49, lvl: 31 },
  50: { to: 51, lvl: 26 }, 52: { to: 53, lvl: 28 },
  54: { to: 55, lvl: 33 }, 56: { to: 57, lvl: 28 },
  58: { to: 59, lvl: 30 }, 60: { to: 61, lvl: 25 }, 61: { to: 62, lvl: 36 },
  63: { to: 64, lvl: 16 }, 64: { to: 65, lvl: 36 },
  66: { to: 67, lvl: 28 }, 67: { to: 68, lvl: 40 },
  69: { to: 70, lvl: 21 }, 70: { to: 71, lvl: 35 },
  72: { to: 73, lvl: 30 }, 74: { to: 75, lvl: 25 }, 75: { to: 76, lvl: 40 },
  77: { to: 78, lvl: 40 }, 79: { to: 80, lvl: 37 },
  81: { to: 82, lvl: 30 }, 84: { to: 85, lvl: 31 },
  86: { to: 87, lvl: 34 }, 88: { to: 89, lvl: 38 },
  90: { to: 91, lvl: 35 }, 92: { to: 93, lvl: 25 }, 93: { to: 94, lvl: 40 },
  96: { to: 97, lvl: 26 }, 98: { to: 99, lvl: 28 },
  100: { to: 101, lvl: 30 }, 102: { to: 103, lvl: 35 },
  104: { to: 105, lvl: 28 }, 109: { to: 110, lvl: 35 },
  111: { to: 112, lvl: 42 }, 116: { to: 117, lvl: 32 },
  118: { to: 119, lvl: 33 }, 120: { to: 121, lvl: 35 },
  129: { to: 130, lvl: 20 }, 133: { to: 134, lvl: 25 }, // Eevee → Vaporeon (simplificado; otras evo por piedra no implementadas)
  138: { to: 139, lvl: 40 }, 140: { to: 141, lvl: 40 },
  147: { to: 148, lvl: 30 }, 148: { to: 149, lvl: 55 },
  152: { to: 153, lvl: 16 }, 153: { to: 154, lvl: 32 },
  155: { to: 156, lvl: 14 }, 156: { to: 157, lvl: 36 },
  158: { to: 159, lvl: 18 }, 159: { to: 160, lvl: 30 },
  172: { to: 25, lvl: 20 }, 173: { to: 35, lvl: 20 }, 174: { to: 39, lvl: 20 },
  175: { to: 176, lvl: 25 }, 179: { to: 180, lvl: 15 }, 180: { to: 181, lvl: 30 },
  183: { to: 184, lvl: 18 }, 187: { to: 188, lvl: 18 }, 188: { to: 189, lvl: 27 },
  191: { to: 192, lvl: 25 }, 194: { to: 195, lvl: 20 },
  198: { to: 430, lvl: 35 }, 200: { to: 429, lvl: 35 },
  204: { to: 205, lvl: 31 }, 209: { to: 210, lvl: 23 },
  215: { to: 461, lvl: 35 }, 216: { to: 217, lvl: 30 },
  220: { to: 221, lvl: 33 }, 223: { to: 224, lvl: 25 },
  228: { to: 229, lvl: 24 }, 231: { to: 232, lvl: 25 },
  238: { to: 124, lvl: 30 }, 239: { to: 125, lvl: 30 }, 240: { to: 126, lvl: 30 },
  246: { to: 247, lvl: 30 }, 247: { to: 248, lvl: 55 },
  255: { to: 256, lvl: 16 }, 256: { to: 257, lvl: 36 },
  258: { to: 259, lvl: 16 }, 259: { to: 260, lvl: 36 },
  261: { to: 262, lvl: 18 }, 263: { to: 264, lvl: 20 },
  265: { to: 266, lvl: 7 }, 266: { to: 267, lvl: 10 },
  270: { to: 271, lvl: 14 }, 271: { to: 272, lvl: 28 },
  273: { to: 274, lvl: 14 }, 274: { to: 275, lvl: 28 },
  276: { to: 277, lvl: 22 }, 278: { to: 279, lvl: 25 },
  280: { to: 281, lvl: 20 }, 281: { to: 282, lvl: 30 },
  283: { to: 284, lvl: 22 }, 285: { to: 286, lvl: 23 },
  287: { to: 288, lvl: 18 }, 288: { to: 289, lvl: 36 },
  293: { to: 294, lvl: 20 }, 294: { to: 295, lvl: 40 },
  296: { to: 297, lvl: 24 }, 299: { to: 476, lvl: 35 },
  304: { to: 305, lvl: 32 }, 305: { to: 306, lvl: 42 },
  307: { to: 308, lvl: 37 }, 309: { to: 310, lvl: 26 },
  316: { to: 317, lvl: 26 }, 318: { to: 319, lvl: 30 },
  320: { to: 321, lvl: 40 }, 322: { to: 323, lvl: 33 },
  325: { to: 326, lvl: 32 }, 328: { to: 329, lvl: 35 }, 329: { to: 330, lvl: 45 },
  331: { to: 332, lvl: 32 }, 333: { to: 334, lvl: 35 },
  339: { to: 340, lvl: 30 }, 341: { to: 342, lvl: 30 },
  343: { to: 344, lvl: 36 }, 345: { to: 346, lvl: 40 },
  347: { to: 348, lvl: 40 }, 353: { to: 354, lvl: 37 },
  355: { to: 356, lvl: 37 }, 356: { to: 477, lvl: 45 },
  361: { to: 362, lvl: 42 }, 363: { to: 364, lvl: 26 }, 364: { to: 365, lvl: 44 },
  371: { to: 372, lvl: 30 }, 372: { to: 373, lvl: 50 },
  374: { to: 375, lvl: 20 }, 375: { to: 376, lvl: 45 },
  396: { to: 397, lvl: 14 }, 397: { to: 398, lvl: 34 },
  399: { to: 400, lvl: 15 }, 403: { to: 404, lvl: 15 }, 404: { to: 405, lvl: 30 },
  406: { to: 315, lvl: 20 }, 412: { to: 413, lvl: 20 },
  415: { to: 416, lvl: 21 }, 420: { to: 421, lvl: 25 },
  422: { to: 423, lvl: 30 }, 425: { to: 426, lvl: 28 },
  427: { to: 428, lvl: 27 }, 431: { to: 432, lvl: 38 },
  433: { to: 358, lvl: 25 }, 434: { to: 435, lvl: 34 },
  436: { to: 437, lvl: 35 }, 443: { to: 444, lvl: 24 }, 444: { to: 445, lvl: 48 },
  447: { to: 448, lvl: 30 }, 449: { to: 450, lvl: 34 },
  451: { to: 452, lvl: 40 }, 453: { to: 454, lvl: 37 },
  456: { to: 457, lvl: 31 }, 459: { to: 460, lvl: 40 },
  495: { to: 496, lvl: 17 }, 496: { to: 497, lvl: 36 },
  498: { to: 499, lvl: 17 }, 499: { to: 500, lvl: 36 },
  501: { to: 502, lvl: 17 }, 502: { to: 503, lvl: 36 },
  506: { to: 507, lvl: 16 }, 507: { to: 508, lvl: 32 },
  509: { to: 510, lvl: 20 }, 519: { to: 520, lvl: 21 }, 520: { to: 521, lvl: 32 },
  522: { to: 523, lvl: 27 }, 524: { to: 525, lvl: 25 }, 525: { to: 526, lvl: 40 },
  527: { to: 528, lvl: 25 }, 529: { to: 530, lvl: 31 },
  532: { to: 533, lvl: 25 }, 533: { to: 534, lvl: 40 },
  535: { to: 536, lvl: 25 }, 536: { to: 537, lvl: 36 },
  540: { to: 541, lvl: 20 }, 541: { to: 542, lvl: 30 },
  543: { to: 544, lvl: 22 }, 544: { to: 545, lvl: 30 },
  551: { to: 552, lvl: 29 }, 552: { to: 553, lvl: 40 },
  557: { to: 558, lvl: 34 }, 559: { to: 560, lvl: 39 },
  562: { to: 563, lvl: 34 }, 564: { to: 565, lvl: 37 },
  566: { to: 567, lvl: 37 }, 570: { to: 571, lvl: 30 },
  574: { to: 575, lvl: 32 }, 575: { to: 576, lvl: 41 },
  577: { to: 578, lvl: 32 }, 578: { to: 579, lvl: 41 },
  580: { to: 581, lvl: 35 }, 582: { to: 583, lvl: 35 }, 583: { to: 584, lvl: 47 },
  590: { to: 591, lvl: 39 }, 595: { to: 596, lvl: 36 },
  599: { to: 600, lvl: 38 }, 600: { to: 601, lvl: 49 },
  602: { to: 603, lvl: 39 }, 603: { to: 604, lvl: 50 },
  605: { to: 606, lvl: 42 }, 607: { to: 608, lvl: 41 }, 608: { to: 609, lvl: 55 },
  610: { to: 611, lvl: 38 }, 611: { to: 612, lvl: 48 },
  613: { to: 614, lvl: 37 }, 619: { to: 620, lvl: 50 },
  622: { to: 623, lvl: 43 }, 624: { to: 625, lvl: 52 },
  629: { to: 630, lvl: 54 }, 633: { to: 634, lvl: 50 }, 634: { to: 635, lvl: 64 },
  636: { to: 637, lvl: 59 }, 650: { to: 651, lvl: 16 }, 651: { to: 652, lvl: 36 },
  653: { to: 654, lvl: 16 }, 654: { to: 655, lvl: 36 },
  656: { to: 657, lvl: 16 }, 657: { to: 658, lvl: 36 },
  659: { to: 660, lvl: 20 }, 661: { to: 662, lvl: 17 }, 662: { to: 663, lvl: 37 },
  664: { to: 665, lvl: 9 }, 665: { to: 666, lvl: 12 },
  667: { to: 668, lvl: 35 }, 669: { to: 670, lvl: 19 }, 670: { to: 671, lvl: 30 },
  677: { to: 678, lvl: 25 }, 679: { to: 680, lvl: 35 }, 680: { to: 681, lvl: 45 },
  682: { to: 683, lvl: 30 }, 684: { to: 685, lvl: 30 },
  686: { to: 687, lvl: 30 }, 688: { to: 689, lvl: 39 },
  690: { to: 691, lvl: 48 }, 692: { to: 693, lvl: 37 },
  694: { to: 695, lvl: 30 }, 696: { to: 697, lvl: 39 },
  698: { to: 699, lvl: 39 }, 704: { to: 705, lvl: 40 }, 705: { to: 706, lvl: 50 },
  708: { to: 709, lvl: 35 }, 710: { to: 711, lvl: 35 },
  712: { to: 713, lvl: 37 }, 714: { to: 715, lvl: 48 },
  722: { to: 723, lvl: 17 }, 723: { to: 724, lvl: 34 },
  725: { to: 726, lvl: 17 }, 726: { to: 727, lvl: 34 },
  728: { to: 729, lvl: 17 }, 729: { to: 730, lvl: 34 },
  731: { to: 732, lvl: 14 }, 732: { to: 733, lvl: 28 },
  736: { to: 737, lvl: 20 }, 737: { to: 738, lvl: 30 },
  742: { to: 743, lvl: 25 }, 744: { to: 745, lvl: 25 },
  747: { to: 748, lvl: 38 }, 749: { to: 750, lvl: 30 },
  751: { to: 752, lvl: 22 }, 753: { to: 754, lvl: 34 },
  755: { to: 756, lvl: 24 }, 757: { to: 758, lvl: 33 },
  759: { to: 760, lvl: 27 }, 761: { to: 762, lvl: 18 }, 762: { to: 763, lvl: 30 },
  767: { to: 768, lvl: 30 }, 769: { to: 770, lvl: 42 },
  782: { to: 783, lvl: 35 }, 783: { to: 784, lvl: 45 },
  789: { to: 790, lvl: 43 }, 790: { to: 791, lvl: 53 },
  810: { to: 811, lvl: 16 }, 811: { to: 812, lvl: 35 },
  813: { to: 814, lvl: 16 }, 814: { to: 815, lvl: 35 },
  816: { to: 817, lvl: 16 }, 817: { to: 818, lvl: 35 },
  819: { to: 820, lvl: 24 }, 821: { to: 822, lvl: 18 }, 822: { to: 823, lvl: 38 },
  824: { to: 825, lvl: 10 }, 825: { to: 826, lvl: 20 },
  827: { to: 828, lvl: 18 }, 831: { to: 832, lvl: 20 },
  833: { to: 834, lvl: 22 }, 835: { to: 836, lvl: 25 },
  837: { to: 838, lvl: 18 }, 838: { to: 839, lvl: 34 },
  840: { to: 841, lvl: 30 }, 843: { to: 844, lvl: 36 },
  846: { to: 847, lvl: 26 }, 848: { to: 849, lvl: 30 },
  850: { to: 851, lvl: 28 }, 852: { to: 853, lvl: 35 },
  854: { to: 855, lvl: 30 }, 856: { to: 857, lvl: 32 }, 857: { to: 858, lvl: 42 },
  859: { to: 860, lvl: 32 }, 860: { to: 861, lvl: 42 },
  868: { to: 869, lvl: 30 }, 872: { to: 873, lvl: 25 },
  878: { to: 879, lvl: 34 }, 885: { to: 886, lvl: 50 }, 886: { to: 887, lvl: 60 },
  906: { to: 907, lvl: 16 }, 907: { to: 908, lvl: 36 },
  909: { to: 910, lvl: 16 }, 910: { to: 911, lvl: 36 },
  912: { to: 913, lvl: 16 }, 913: { to: 914, lvl: 36 },
  921: { to: 922, lvl: 30 }, 922: { to: 923, lvl: 45 },
  928: { to: 929, lvl: 25 }, 929: { to: 930, lvl: 35 },
  935: { to: 936, lvl: 35 },
};

// Pools de spawn (misma estructura compacta del archivo anterior)
const POOL = {
  common: [1,4,7,10,13,16,19,21,23,25,27,29,32,35,37,39,41,43,46,48,50,52,54,56,58,60,63,66,69,72,74,77,79,81,84,86,88,90,92,96,98,100,102,104,109,111,116,118,120,129,133,138,140,147,152,155,158,161,163,165,167,172,173,174,175,179,183,187,191,194,198,200,203,206,209,215,216,220,223,228,231,246,255,258,261,263,265,270,273,276,278,280,283,285,287,293,296,299,304,307,309,316,318,320,322,325,328,331,333,341,343,353,355,361,363,371,374,396,399,403,406,412,415,420,422,425,427,431,434,436,443,447,449,451,453,456,459,495,498,501,504,506,509,519,522,524,527,529,532,535,540,543,551,557,559,562,570,574,577,580,582,590,595,599,602,605,607,610,613,619,622,624,629,633,636,650,653,656,659,661,664,667,669,677,679,682,684,686,688,690,692,694,696,698,704,708,710,712,714,722,725,728,731,736,742,744,747,749,751,753,755,757,759,761,767,769,782,789,810,813,816,819,821,824,827,831,833,835,837,840,843,846,848,850,852,854,856,859,868,872,878,885,906,909,912,915,917,921,924,928,931,935],
  uncommon: [2,5,8,11,14,17,20,22,26,28,30,33,36,38,40,42,44,47,49,51,53,55,57,59,61,64,67,70,73,75,78,80,82,85,87,89,91,93,97,99,101,103,105,106,107,108,110,112,113,114,117,119,121,122,123,124,125,126,127,128,130,131,132,134,135,136,137,139,141,142,143,148,153,156,159,162,164,166,168,169,176,177,178,180,181,182,184,185,186,188,189,190,192,193,195,196,197,199,202,204,205,207,208,210,211,212,213,214,217,218,219,221,222,224,225,226,227,229,230,232,233,234,236,237,241,242,247,256,259,262,264,266,267,268,269,271,272,274,275,277,279,281,284,286,288,291,294,295,297,301,302,303,305,308,310,313,314,315,317,319,321,323,324,326,327,329,332,334,335,336,337,338,339,340,342,344,346,348,349,350,351,352,354,356,357,358,359,360,362,364,367,368,369,372,375,397,400,402,404,407,408,410,413,414,416,417,419,421,423,424,426,428,430,432,435,437,441,444,448,450,452,454,457,460,461,462,463,466,467,468,470,471,472,476,496,499,502,505,507,510,512,514,516,520,523,525,528,533,536,541,544,552,558,560,563,565,567,571,575,578,581,583,591,596,600,603,606,608,611,614,620,623,625,630,634,651,654,657,660,662,665,668,670,678,680,683,685,687,689,691,693,695,697,699,705,709,711,713,715,723,726,729,732,737,743,745,748,750,752,754,756,758,760,762,768,770,783,811,814,817,820,822,825,828,832,834,836,838,841,844,847,849,851,853,855,857,860,869,873,879,886,907,910,913,922,929,936],
  rare: [3,6,9,12,15,18,31,34,45,62,65,68,71,76,94,115,149,154,157,160,181,208,212,214,229,248,254,257,260,282,306,330,334,350,359,373,376,392,395,405,445,448,460,461,462,464,465,468,473,475,477,497,500,503,530,534,542,545,553,571,576,584,609,612,635,652,655,658,663,671,681,700,706,724,727,730,738,760,763,768,770,784,812,815,818,823,826,839,844,858,861,887,908,911,914,923,930,937],
  epic: [144,145,146,150,243,244,245,249,250,377,378,379,380,381,480,481,482,488,638,639,640,641,642,645,772,773,785,786,787,788,800,888,889],
  legendary: [144,145,146,150,243,244,245,249,250,377,378,379,380,381,382,383,384,480,481,482,483,484,485,486,487,488,638,639,640,641,642,643,644,645,646,716,717,718,785,786,787,788,789,790,791,792,800,888,889,890,891,892,1007,1008],
  mythical: [151,251,385,386,489,490,491,492,493,494,647,648,649,719,720,721,801,802,807,808,809,893],
};

// ── DB ────────────────────────────────────────────────────────────────────────
let _dbCache = null;
let _writeQueue = Promise.resolve();

function loadDB() {
  if (_dbCache) return _dbCache;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(POKE_FILE)) fs.writeFileSync(POKE_FILE, JSON.stringify({ users: {} }));
  try { _dbCache = JSON.parse(fs.readFileSync(POKE_FILE, "utf8")); }
  catch { _dbCache = { users: {} }; }
  if (!_dbCache.users) _dbCache.users = {};
  return _dbCache;
}

function saveDB(data) {
  _dbCache = data;
  _writeQueue = _writeQueue.then(() => new Promise((resolve) => {
    fs.writeFile(POKE_FILE, JSON.stringify(data), (err) => {
      if (err) logError("pokemon.saveDB", err);
      resolve();
    });
  })).catch(() => {});
}

function getUser(data, userId) {
  if (!data.users[userId]) {
    data.users[userId] = {
      party: [],
      box: [],
      balls: { pokeball: 5, greatball: 0, ultraball: 0, masterball: 0 },
      items: { potion: 2, superpotion: 0, hyperpotion: 0, rarecandy: 0, revive: 0, maxrevive: 0 },
      selected: 0,
      totalCaught: 0,
      shinyCaught: 0,
      battlesWon: 0,
      battlesLost: 0,
      trainerXp: 0,
      trainerLevel: 1,
      seen: [],
      badges: [],
      starterChosen: false,
      lastDaily: 0,
      wonderTrades: 0,
      npcBeaten: [],
    };
  }
  const u = data.users[userId];
  if (Array.isArray(u.pokemon) && !u.party) {
    u.party = u.pokemon.slice(0, MAX_PARTY);
    u.box = u.pokemon.slice(MAX_PARTY);
    delete u.pokemon;
  }
  if (!Array.isArray(u.party)) u.party = [];
  if (!Array.isArray(u.box)) u.box = [];
  if (!u.balls) u.balls = { pokeball: 5, greatball: 0, ultraball: 0, masterball: 0 };
  if (!u.items) u.items = {};
  for (const k of Object.keys(ITEMS)) if (typeof u.items[k] !== "number") u.items[k] = u.items[k] || 0;
  if (typeof u.selected !== "number") u.selected = 0;
  if (typeof u.trainerXp !== "number") u.trainerXp = 0;
  if (typeof u.trainerLevel !== "number") u.trainerLevel = 1;
  if (!Array.isArray(u.seen)) u.seen = [];
  if (!Array.isArray(u.badges)) u.badges = [];
  if (!Array.isArray(u.npcBeaten)) u.npcBeaten = [];
  return u;
}

function rollIvs() {
  return {
    hp: Math.floor(Math.random() * 32),
    atk: Math.floor(Math.random() * 32),
    def: Math.floor(Math.random() * 32),
    spa: Math.floor(Math.random() * 32),
    spd: Math.floor(Math.random() * 32),
    spe: Math.floor(Math.random() * 32),
  };
}

function ivTotal(ivs) {
  if (!ivs) return 0;
  return (ivs.hp || 0) + (ivs.atk || 0) + (ivs.def || 0) + (ivs.spa || 0) + (ivs.spd || 0) + (ivs.spe || 0);
}

function markSeen(user, id) {
  const sid = String(id);
  if (!user.seen.includes(sid)) user.seen.push(sid);
}

function typeMultiplier(atkTypes, defTypes) {
  let mult = 1;
  const atk = (atkTypes && atkTypes[0]) || "normal";
  const chart = TYPE_CHART[atk] || TYPE_CHART.normal;
  for (const d of defTypes || ["normal"]) {
    if (chart.immune.includes(d)) return 0;
    if (chart.weak.includes(d)) mult *= 2;
    if (chart.strong.includes(d)) mult *= 0.5;
  }
  return mult;
}

function allPokemon(user) {
  return [...(user.party || []), ...(user.box || [])];
}

// ── XP / Niveles ──────────────────────────────────────────────────────────────
function xpForLevel(level) {
  return Math.floor(50 * Math.pow(level, 1.4));
}

function addPokemonXp(mon, amount) {
  mon.xp = (mon.xp || 0) + amount;
  let leveled = false;
  let evolved = null;
  while (mon.level < 100 && mon.xp >= xpForLevel(mon.level + 1)) {
    mon.xp -= xpForLevel(mon.level + 1);
    mon.level++;
    leveled = true;
    // Auto-evolución por nivel
    const evo = EVOLUTIONS[mon.id];
    if (evo && mon.level >= evo.lvl) {
      evolved = { from: mon.displayName, fromId: mon.id };
      mon.id = evo.to;
      // displayName se actualizará al mostrar (fetch)
      evolved.toId = evo.to;
    }
  }
  return { leveled, evolved, level: mon.level };
}

function addTrainerXp(user, amount) {
  user.trainerXp = (user.trainerXp || 0) + amount;
  while (user.trainerLevel < 100 && user.trainerXp >= xpForLevel(user.trainerLevel + 1)) {
    user.trainerXp -= xpForLevel(user.trainerLevel + 1);
    user.trainerLevel++;
  }
}

// Stats en batalla (fórmula con IV + naturaleza)
function calcStat(base, level, iv = 15, natureMod = 1) {
  const raw = Math.floor(((2 * base + iv) * level) / 100) + level + 5;
  return Math.max(1, Math.floor(raw * natureMod));
}

function calcHp(baseHp, level, iv = 15) {
  return Math.floor(((2 * baseHp + iv) * level) / 100) + level + 10;
}

function natureModFor(nature, stat) {
  const mods = NATURE_MODS[nature];
  if (!mods) return 1;
  return mods[stat] || 1;
}

function buildBattleMon(mon, base) {
  const ivs = mon.ivs || { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 };
  const nature = mon.nature || "Hardy";
  return {
    ...mon,
    types: base.types || ["normal"],
    hp: calcHp(base.stats.hp, mon.level, ivs.hp),
    maxHp: calcHp(base.stats.hp, mon.level, ivs.hp),
    atk: calcStat(base.stats.atk, mon.level, ivs.atk, natureModFor(nature, "atk")),
    def: calcStat(base.stats.def, mon.level, ivs.def, natureModFor(nature, "def")),
    spa: calcStat(base.stats.spa, mon.level, ivs.spa, natureModFor(nature, "spa")),
    spd: calcStat(base.stats.spd, mon.level, ivs.spd, natureModFor(nature, "spd")),
    spe: calcStat(base.stats.spe, mon.level, ivs.spe, natureModFor(nature, "spe")),
    displayName: monName(mon),
  };
}

function createMonEntry(poke, rarity, shiny, level) {
  return {
    uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    id: poke.id,
    name: poke.name,
    displayName: poke.displayName,
    rarity: rarity || "common",
    shiny: !!shiny,
    level: level || 1 + Math.floor(Math.random() * 12),
    xp: 0,
    caughtAt: Date.now(),
    nickname: null,
    ivs: rollIvs(),
    nature: NATURES[Math.floor(Math.random() * NATURES.length)],
    heldItem: null,
    types: poke.types || [],
  };
}

// ── PokeAPI ───────────────────────────────────────────────────────────────────
async function fetchPokemon(idOrName) {
  const key = String(idOrName).toLowerCase();
  if (pokeCache.has(key)) return pokeCache.get(key);
  try {
    const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${key}`, {
      headers: { "User-Agent": "EsdeathBot/2.0" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const entry = {
      id: data.id,
      name: data.name,
      displayName: capitalize(data.name),
      types: data.types.map((t) => t.type.name),
      height: data.height,
      weight: data.weight,
      sprite: data.sprites?.other?.["official-artwork"]?.front_default || data.sprites?.front_default || null,
      spriteShiny: data.sprites?.other?.["official-artwork"]?.front_shiny || data.sprites?.front_shiny || null,
      stats: {
        hp: data.stats.find((s) => s.stat.name === "hp")?.base_stat || 50,
        atk: data.stats.find((s) => s.stat.name === "attack")?.base_stat || 50,
        def: data.stats.find((s) => s.stat.name === "defense")?.base_stat || 50,
        spa: data.stats.find((s) => s.stat.name === "special-attack")?.base_stat || 50,
        spd: data.stats.find((s) => s.stat.name === "special-defense")?.base_stat || 50,
        spe: data.stats.find((s) => s.stat.name === "speed")?.base_stat || 50,
      },
    };
    pokeCache.set(key, entry);
    pokeCache.set(String(data.id), entry);
    return entry;
  } catch (e) {
    logError("pokemon.fetchPokemon", e);
    return null;
  }
}

function capitalize(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1).replace(/-/g, " ");
}

function pickRarity() {
  const total = Object.values(RARITY).reduce((s, r) => s + r.weight, 0);
  let roll = Math.random() * total;
  for (const [key, r] of Object.entries(RARITY)) {
    roll -= r.weight;
    if (roll <= 0) return key;
  }
  return "common";
}

function pickFromPool(rarity) {
  const pool = POOL[rarity] || POOL.common;
  return pool[Math.floor(Math.random() * pool.length)] || 25;
}

function toBold(str) {
  const map = {
    A:"𝗔",B:"𝗕",C:"𝗖",D:"𝗗",E:"𝗘",F:"𝗙",G:"𝗚",H:"𝗛",I:"𝗜",J:"𝗝",K:"𝗞",L:"𝗟",M:"𝗠",N:"𝗡",O:"𝗢",P:"𝗣",Q:"𝗤",R:"𝗥",S:"𝗦",T:"𝗧",U:"𝗨",V:"𝗩",W:"𝗪",X:"𝗫",Y:"𝗬",Z:"𝗭",
    a:"𝗮",b:"𝗯",c:"𝗰",d:"𝗱",e:"𝗲",f:"𝗳",g:"𝗴",h:"𝗵",i:"𝗶",j:"𝗷",k:"𝗸",l:"𝗹",m:"𝗺",n:"𝗻",o:"𝗼",p:"𝗽",q:"𝗾",r:"𝗿",s:"𝘀",t:"𝘁",u:"𝘂",v:"𝘃",w:"𝘄",x:"𝘅",y:"𝘆",z:"𝘇",
    0:"𝟬",1:"𝟭",2:"𝟮",3:"𝟯",4:"𝟰",5:"𝟱",6:"𝟲",7:"𝟳",8:"𝟴",9:"𝟵",
  };
  return String(str).split("").map((c) => map[c] || c).join("");
}

function monName(mon) {
  return mon.nickname || mon.displayName || capitalize(mon.name);
}

// ── Spawn ─────────────────────────────────────────────────────────────────────
async function createSpawn(rarity) {
  const id = pickFromPool(rarity || pickRarity());
  const shiny = Math.random() < SHINY_CHANCE;
  const poke = await fetchPokemon(id);
  if (!poke) return null;
  const r = rarity || pickRarity();
  return {
    id: poke.id,
    name: poke.name,
    displayName: poke.displayName,
    rarity: r,
    shiny,
    sprite: shiny && poke.spriteShiny ? poke.spriteShiny : poke.sprite,
    types: poke.types,
    stats: poke.stats,
    expiresAt: Date.now() + SPAWN_DURATION_MS,
    caughtBy: null,
  };
}

const _spawnInFlight = new Set();
async function trySpawn(sock, from, isGroup) {
  if (!isGroup || activeSpawns.has(from) || _spawnInFlight.has(from)) return false;
  // Opt-in por grupo: solo spawnea si un admin hizo !pokespawn on (por defecto APAGADO)
  if ((db.getSettings(from) || {}).pokeSpawn !== true) return false;
  const now = Date.now();
  if ((lastSpawnAt.get(from) || 0) + SPAWN_COOLDOWN_MS > now) return false;
  if (Math.random() > SPAWN_CHANCE) return false;
  _spawnInFlight.add(from);
  let spawn;
  try { spawn = await createSpawn(); } finally { _spawnInFlight.delete(from); }
  if (!spawn || activeSpawns.has(from)) return false;
  lastSpawnAt.set(from, now);
  activeSpawns.set(from, spawn);
  setTimeout(() => {
    const c = activeSpawns.get(from);
    if (c && c.id === spawn.id && !c.caughtBy) activeSpawns.delete(from);
  }, SPAWN_DURATION_MS + 2000);
  await sendSpawnMessage(sock, from, spawn);
  return true;
}

async function sendSpawnMessage(sock, from, spawn, quoted) {
  const rInfo = RARITY[spawn.rarity];
  const shinyTag = spawn.shiny ? " ✨ *¡SHINY!* ✨" : "";
  const typeStr = (spawn.types || []).map((t) => `\`${t}\``).join(" · ");
  const caption =
    `🌿 *¡Un Pokémon salvaje apareció!*${shinyTag}\n\n` +
    `${rInfo.emoji} *${spawn.displayName}*  #${String(spawn.id).padStart(3, "0")}\n` +
    `Tipo: ${typeStr}\nRareza: ${rInfo.emoji} ${rInfo.label}\n\n` +
    `⏱ Tienes *${Math.floor(SPAWN_DURATION_MS / 1000)}s*\n` +
    `Usa \`${settings.prefix}catch ${spawn.name}\``;
  const opts = quoted ? { quoted } : {};
  try {
    if (spawn.sprite) await sock.sendMessage(from, { image: { url: spawn.sprite }, caption }, opts);
    else await sock.sendMessage(from, { text: caption }, opts);
  } catch (e) { logError("pokemon.sendSpawn", e); }
}

// ── Comandos ──────────────────────────────────────────────────────────────────

async function cmdPokemonMenu(sock, msg, from, usedPrefix) {
  const p = usedPrefix || settings.prefix;
  const text =
    `「 🔴 ${toBold("MENÚ POKÉMON")} 」\n▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
    `✦ RPG completo: captura, niveles, evoluciones, batallas y más.\n\n` +

    `*── Captura ──*\n` +
    `▸ \`${p}pokemon\` / \`${p}pkm\` — Este menú\n` +
    `▸ \`${p}catch\` / \`${p}capturar\` \`<nombre>\` — Capturar\n` +
    `▸ \`${p}pcatch\` / \`${p}spawn\` — Ver spawn actual\n` +
    `▸ \`${p}pokehunt\` / \`${p}huntpoke\` — Forzar aparición (${HUNT_COST} coins, CD 3min)\n` +
    `▸ \`${p}pokespawn\` \`on|off\` — Apariciones automáticas del grupo (admins)\n\n` +

    `*── Colección ──*\n` +
    `▸ \`${p}pokedex\` / \`${p}pd\` \`[página]\` — Tu equipo\n` +
    `▸ \`${p}box\` / \`${p}pc\` \`[página]\` — Caja de almacenamiento\n` +
    `▸ \`${p}pinfo\` \`<nombre|nº>\` — Info + sprite\n` +
    `▸ \`${p}select\` / \`${p}elegir\` \`<nº>\` — Pokémon principal\n` +
    `▸ \`${p}nickname\` / \`${p}apodo\` \`<nº> <nombre>\` — Poner apodo\n` +
    `▸ \`${p}release\` / \`${p}liberar\` \`<nº>\` — Liberar del equipo\n` +
    `▸ \`${p}depositpoke\` / \`${p}guardarpoke\` \`<nº>\` — Guardar en caja\n` +
    `▸ \`${p}sacarpoke\` / \`${p}withdrawpoke\` \`<nº>\` — Sacar de caja\n\n` +

    `*── Progreso ──*\n` +
    `▸ \`${p}pokeprofile\` / \`${p}trainer\` — Perfil de entrenador\n` +
    `▸ \`${p}evolve\` / \`${p}evolucionar\` \`<nº>\` — Evolucionar si puede\n` +
    `▸ \`${p}useitem\` / \`${p}usaritem\` \`<item> <nº>\` — Usar ítem\n` +
    `▸ \`${p}poketop\` / \`${p}ptop\` — Ranking de entrenadores\n\n` +

    `*── Combate ──*\n` +
    `▸ \`${p}battle\` / \`${p}duelopoke\` \`@user\` — Desafiar a batalla\n` +
    `▸ \`${p}acceptbattle\` / \`${p}aceptarbatalla\` — Aceptar duelo\n` +
    `▸ \`${p}attack\` / \`${p}atacar\` — Atacar en batalla\n` +
    `▸ \`${p}run\` / \`${p}huir\` — Huir del duelo\n\n` +

    `*── Social ──*\n` +
    `▸ \`${p}tradepoke\` / \`${p}intercambiop\` \`@user <nº>\` — Ofrecer *intercambio* (ambos dan un Pokémon; luego \`${p}accepttrade\`)\n` +
    `▸ \`${p}accepttrade\` — Aceptar intercambio pendiente\n` +
    `▸ \`${p}canceltrade\` — Cancelar intercambio\n` +
    `▸ \`${p}regalarpoke\` / \`${p}giftpoke\` / \`${p}darpokemon\` \`@user <nº>\` — *Regalar* un Pokémon de tu equipo (un solo sentido, sin pedir nada). El nº sale de \`${p}pokedex\`. Si el equipo del otro está lleno, va a su caja\n\n` +

    `*── Tienda ──*\n` +
    `▸ \`${p}pokeshop\` / \`${p}pshop\` — Tienda\n` +
    `▸ \`${p}buyball\` \`<tipo> [cant]\` — Comprar balls\n` +
    `▸ \`${p}buyitem\` \`<item> [cant]\` — Comprar ítems\n` +
    `▸ \`${p}balls\` — Ver Pokéballs\n` +
    `▸ \`${p}pokeitems\` — Ver ítems\n\n` +

    `❄──── ⚔ ────❄\n` +
    `💡 Un admin activa las apariciones con \`${p}pokespawn on\`. Usa \`${p}pokehunt\` si tienes prisa.\n` +
    `✨ Hay chance de *Shiny*. Evolucionan al subir de nivel.`;

  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdCatch(sock, msg, sender, from, args, economy) {
  const spawn = activeSpawns.get(from);
  if (!spawn || spawn.caughtBy || Date.now() > spawn.expiresAt) {
    activeSpawns.delete(from);
    return sock.sendMessage(from, { text: "❌ No hay ningún Pokémon salvaje ahora. Usa `" + settings.prefix + "pokehunt` o espera." }, { quoted: msg });
  }

  const nameArg = (args[0] || "").toLowerCase().replace(/\s+/g, "-");
  if (!nameArg) {
    return sock.sendMessage(from, { text: `❌ Escribe el nombre.\nEj: \`${settings.prefix}catch ${spawn.name}\`` }, { quoted: msg });
  }

  const valid = nameArg === spawn.name || nameArg === String(spawn.id) ||
    nameArg === spawn.displayName.toLowerCase().replace(/\s+/g, "-");
  if (!valid) {
    return sock.sendMessage(from, { text: `❌ Nombre incorrecto. Es: *${spawn.displayName}*` }, { quoted: msg });
  }

  const data = loadDB();
  const user = getUser(data, sender);

  if (user.party.length >= MAX_PARTY && user.box.length >= MAX_BOX) {
    return sock.sendMessage(from, { text: `❌ Equipo y caja llenos (${MAX_PARTY}+${MAX_BOX}). Libera o guarda espacio.` }, { quoted: msg });
  }

  let ballKey = null;
  for (const k of ["masterball", "ultraball", "greatball", "pokeball"]) {
    if ((user.balls[k] || 0) > 0) { ballKey = k; break; }
  }
  if (!ballKey) {
    return sock.sendMessage(from, { text: `❌ Sin Pokéballs. Compra en \`${settings.prefix}pokeshop\`.` }, { quoted: msg });
  }

  user.balls[ballKey]--;
  const ball = BALLS[ballKey];
  const rInfo = RARITY[spawn.rarity] || RARITY.common;
  let rate = rInfo.catchRate * ball.catchBonus;
  if (spawn.shiny) rate *= 0.7;
  rate = Math.min(rate, 0.97);

  if (Math.random() >= rate) {
    saveDB(data);
    return sock.sendMessage(from, {
      text: `💨 ¡Se liberó!\nUsaste ${ball.emoji} ${ball.name} (quedan ${user.balls[ballKey]})\n¡Sigue con \`${settings.prefix}catch ${spawn.name}\`!`,
    }, { quoted: msg });
  }

  spawn.caughtBy = sender;
  activeSpawns.delete(from);

  const level = 1 + Math.floor(Math.random() * 12);
  const entry = createMonEntry(
    { id: spawn.id, name: spawn.name, displayName: spawn.displayName, types: spawn.types || [] },
    spawn.rarity,
    spawn.shiny,
    level
  );

  if (user.party.length < MAX_PARTY) user.party.push(entry);
  else user.box.push(entry);

  user.totalCaught = (user.totalCaught || 0) + 1;
  if (entry.shiny) user.shinyCaught = (user.shinyCaught || 0) + 1;
  markSeen(user, entry.id);

  let xpGain = Math.floor(XP_PER_CATCH * (rInfo.xpMult || 1));
  if (user.items.expshare > 0) xpGain = Math.floor(xpGain * 1.15);
  if (entry.heldItem === "luckyegg") xpGain = Math.floor(xpGain * 1.5);
  addPokemonXp(entry, xpGain);
  addTrainerXp(user, Math.floor(xpGain / 2));
  saveDB(data);

  const shinyTag = entry.shiny ? "\n✨ *¡Es SHINY!* ✨" : "";
  const where = user.party.includes(entry) ? "equipo" : "caja";
  const caption =
    `🎉 *¡Lo atrapaste!*${shinyTag}\n\n` +
    `${rInfo.emoji} *${entry.displayName}* #${String(entry.id).padStart(3, "0")}\n` +
    `Rareza: ${rInfo.label} | Nv.${entry.level}\n` +
    `Naturaleza: ${entry.nature} | IVs: ${ivTotal(entry.ivs)}/186\n` +
    `Ball: ${ball.emoji} ${ball.name}\n` +
    `+${xpGain} XP\n\n` +
    `📦 Guardado en: *${where}*\n` +
    `Equipo: ${user.party.length}/${MAX_PARTY} | Caja: ${user.box.length}/${MAX_BOX}`;

  try {
    if (spawn.sprite) await sock.sendMessage(from, { image: { url: spawn.sprite }, caption }, { quoted: msg });
    else await sock.sendMessage(from, { text: caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
  }
}

async function cmdPokeHunt(sock, msg, sender, from, economy) {
  const last = huntCooldown.get(sender) || 0;
  if (Date.now() - last < HUNT_COOLDOWN_MS) {
    const left = Math.ceil((HUNT_COOLDOWN_MS - (Date.now() - last)) / 1000);
    return sock.sendMessage(from, { text: `⏳ Espera *${left}s* para volver a cazar.` }, { quoted: msg });
  }
  if (activeSpawns.has(from)) {
    return sock.sendMessage(from, { text: "❌ Ya hay un Pokémon salvaje aquí. ¡Atrápala primero!" }, { quoted: msg });
  }

  const ecoDb = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoDb, sender);
  const coins = Number(ecoUser.wallet) || 0;
  if (coins < HUNT_COST) {
    return sock.sendMessage(from, { text: `❌ Necesitas *${HUNT_COST}* coins (tienes ${coins}).` }, { quoted: msg });
  }
  ecoUser.wallet = coins - HUNT_COST;
  economy.saveEconomy(ecoDb);
  huntCooldown.set(sender, Date.now());

  const spawn = await createSpawn();
  if (!spawn) return sock.sendMessage(from, { text: "❌ No se pudo generar un Pokémon. Reembolso no automático, avisa al owner." }, { quoted: msg });
  activeSpawns.set(from, spawn);
  setTimeout(() => {
    const c = activeSpawns.get(from);
    if (c && c.id === spawn.id && !c.caughtBy) activeSpawns.delete(from);
  }, SPAWN_DURATION_MS + 2000);

  await sock.sendMessage(from, { text: `🔍 Gastaste *${HUNT_COST}* coins buscando...` }, { quoted: msg });
  await sendSpawnMessage(sock, from, spawn, msg);
}

async function cmdPokedex(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  const page = Math.max(1, parseInt(args[0], 10) || 1);
  const perPage = 8;
  const list = user.party;
  const total = list.length;
  const maxPage = Math.max(1, Math.ceil(total / perPage));
  const start = (page - 1) * perPage;
  const slice = list.slice(start, start + perPage);

  if (!total) {
    return sock.sendMessage(from, { text: `📭 Equipo vacío.\nAtrapa con \`${settings.prefix}catch\` o mira la caja con \`${settings.prefix}box\`.` }, { quoted: msg });
  }

  let text = `📕 *Equipo de @${sender.split("@")[0]}* (${total}/${MAX_PARTY})\nShinies: ${user.shinyCaught || 0} | Página ${page}/${maxPage}\n\n`;
  slice.forEach((p, i) => {
    const idx = start + i + 1;
    const r = RARITY[p.rarity] || RARITY.common;
    const sel = user.selected === start + i ? " ⭐" : "";
    text += `*${idx}.* ${r.emoji} ${monName(p)}${p.shiny ? " ✨" : ""}${sel} — Nv.${p.level}\n`;
  });
  text += `\n\`${settings.prefix}pinfo <nº>\` · \`${settings.prefix}select <nº>\` · \`${settings.prefix}box\``;
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

async function cmdBox(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  const page = Math.max(1, parseInt(args[0], 10) || 1);
  const perPage = 10;
  const list = user.box;
  const total = list.length;
  const maxPage = Math.max(1, Math.ceil(total / perPage) || 1);
  const start = (page - 1) * perPage;
  const slice = list.slice(start, start + perPage);

  if (!total) {
    return sock.sendMessage(from, { text: `📦 Caja vacía (${MAX_BOX} slots).\nUsa \`${settings.prefix}depositpoke <nº>\` para guardar del equipo.` }, { quoted: msg });
  }

  let text = `📦 *Caja PC* de @${sender.split("@")[0]} (${total}/${MAX_BOX}) — Pág. ${page}/${maxPage}\n\n`;
  slice.forEach((p, i) => {
    const idx = start + i + 1;
    const r = RARITY[p.rarity] || RARITY.common;
    text += `*${idx}.* ${r.emoji} ${monName(p)}${p.shiny ? " ✨" : ""} — Nv.${p.level}\n`;
  });
  text += `\n\`${settings.prefix}sacarpoke <nº>\` para mover al equipo.`;
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

async function cmdPinfo(sock, msg, sender, from, args) {
  const query = (args[0] || "").toLowerCase();
  if (!query) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}pinfo <nombre|nº del equipo>\`` }, { quoted: msg });
  }

  const data = loadDB();
  const user = getUser(data, sender);
  let entry = null;
  let fromParty = false;
  const num = parseInt(query, 10);
  if (!isNaN(num) && num >= 1 && num <= user.party.length) {
    entry = user.party[num - 1];
    fromParty = true;
  }

  const poke = await fetchPokemon(entry ? entry.id : query);
  if (!poke) return sock.sendMessage(from, { text: "❌ Pokémon no encontrado." }, { quoted: msg });

  // Actualizar displayName si evolucionó
  if (entry && entry.id === poke.id) entry.displayName = poke.displayName;

  const rInfo = entry ? (RARITY[entry.rarity] || RARITY.common) : null;
  const shiny = entry?.shiny;
  const sprite = shiny && poke.spriteShiny ? poke.spriteShiny : poke.sprite;
  const typeStr = poke.types.map((t) => `\`${t}\``).join(" · ");

  let text =
    `${shiny ? "✨ " : ""}*${poke.displayName}* #${String(poke.id).padStart(3, "0")}\n` +
    `Tipo: ${typeStr}\n` +
    `Altura: ${(poke.height / 10).toFixed(1)}m | Peso: ${(poke.weight / 10).toFixed(1)}kg\n\n` +
    `*Stats base:*\n❤️ ${poke.stats.hp}  ⚔️ ${poke.stats.atk}  🛡️ ${poke.stats.def}\n` +
    `🌀 ${poke.stats.spa}  🧿 ${poke.stats.spd}  💨 ${poke.stats.spe}\n`;

  if (fromParty && entry) {
    const evo = EVOLUTIONS[entry.id];
    const nextXp = xpForLevel(entry.level + 1);
    text +=
      `\n*Tu ejemplar:*\n${rInfo.emoji} ${rInfo.label} | Nv.*${entry.level}*\n` +
      `XP: ${entry.xp || 0}/${nextXp}\n` +
      (entry.nickname ? `Apodo: *${entry.nickname}*\n` : "") +
      (evo ? `Evoluciona a #${evo.to} al nv.${evo.lvl}\n` : "No evoluciona más (o no registrada)\n") +
      `Capturado: ${new Date(entry.caughtAt).toLocaleDateString("es")}`;
  }

  try {
    if (sprite) await sock.sendMessage(from, { image: { url: sprite }, caption: text }, { quoted: msg });
    else await sock.sendMessage(from, { text }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text }, { quoted: msg });
  }
}

async function cmdSelect(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Nº válido: 1-${user.party.length || 0}` }, { quoted: msg });
  }
  user.selected = idx - 1;
  saveDB(data);
  const p = user.party[user.selected];
  await sock.sendMessage(from, { text: `⭐ Principal: *${monName(p)}*${p.shiny ? " ✨" : ""} Nv.${p.level}` }, { quoted: msg });
}

async function cmdNickname(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const nick = args.slice(1).join(" ").trim().slice(0, 16);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length || !nick) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}nickname <nº> <apodo>\` (máx 16 caracteres)` }, { quoted: msg });
  }
  user.party[idx - 1].nickname = nick;
  saveDB(data);
  await sock.sendMessage(from, { text: `✏️ Apodo puesto: *${nick}*` }, { quoted: msg });
}

async function cmdRelease(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Nº válido: 1-${user.party.length || 0}` }, { quoted: msg });
  }
  const removed = user.party.splice(idx - 1, 1)[0];
  if (user.selected >= user.party.length) user.selected = Math.max(0, user.party.length - 1);
  saveDB(data);
  await sock.sendMessage(from, { text: `🕊️ Liberaste a *${monName(removed)}*${removed.shiny ? " ✨" : ""}.` }, { quoted: msg });
}

async function cmdDeposit(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Nº del equipo: 1-${user.party.length || 0}` }, { quoted: msg });
  }
  if (user.box.length >= MAX_BOX) {
    return sock.sendMessage(from, { text: `❌ Caja llena (${MAX_BOX}).` }, { quoted: msg });
  }
  if (user.party.length <= 1) {
    return sock.sendMessage(from, { text: "❌ Debes dejar al menos 1 Pokémon en el equipo." }, { quoted: msg });
  }
  const mon = user.party.splice(idx - 1, 1)[0];
  user.box.push(mon);
  if (user.selected >= user.party.length) user.selected = Math.max(0, user.party.length - 1);
  saveDB(data);
  await sock.sendMessage(from, { text: `📦 *${monName(mon)}* guardado en la caja.` }, { quoted: msg });
}

async function cmdWithdrawPoke(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.box.length) {
    return sock.sendMessage(from, { text: `❌ Nº de caja: 1-${user.box.length || 0}` }, { quoted: msg });
  }
  if (user.party.length >= MAX_PARTY) {
    return sock.sendMessage(from, { text: `❌ Equipo lleno (${MAX_PARTY}). Deposita uno primero.` }, { quoted: msg });
  }
  const mon = user.box.splice(idx - 1, 1)[0];
  user.party.push(mon);
  saveDB(data);
  await sock.sendMessage(from, { text: `🎒 *${monName(mon)}* movido al equipo.` }, { quoted: msg });
}

async function cmdEvolve(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}evolve <nº del equipo>\`` }, { quoted: msg });
  }
  const mon = user.party[idx - 1];
  const evo = EVOLUTIONS[mon.id];
  if (!evo) {
    return sock.sendMessage(from, { text: `❌ *${monName(mon)}* no tiene evolución registrada por nivel.` }, { quoted: msg });
  }
  if (mon.level < evo.lvl) {
    return sock.sendMessage(from, { text: `❌ Necesita nivel *${evo.lvl}* (ahora Nv.${mon.level}).` }, { quoted: msg });
  }
  const next = await fetchPokemon(evo.to);
  if (!next) return sock.sendMessage(from, { text: "❌ Error al cargar evolución." }, { quoted: msg });
  const oldName = monName(mon);
  mon.id = next.id;
  mon.name = next.name;
  mon.displayName = next.displayName;
  saveDB(data);
  const sprite = mon.shiny && next.spriteShiny ? next.spriteShiny : next.sprite;
  const caption = `🌟 *¡Evolución!*\n${oldName} → *${next.displayName}*${mon.shiny ? " ✨" : ""}\nNivel ${mon.level}`;
  try {
    if (sprite) await sock.sendMessage(from, { image: { url: sprite }, caption }, { quoted: msg });
    else await sock.sendMessage(from, { text: caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
  }
}

async function cmdUseItem(sock, msg, sender, from, args) {
  const itemKey = (args[0] || "").toLowerCase();
  const idx = parseInt(args[1], 10);
  const data = loadDB();
  const user = getUser(data, sender);

  if (!ITEMS[itemKey] || !idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, {
      text: `❌ Uso: \`${settings.prefix}useitem <item> <nº>\`\nÍtems: ${Object.keys(ITEMS).map((k) => `\`${k}\``).join(", ")}`,
    }, { quoted: msg });
  }
  if ((user.items[itemKey] || 0) < 1) {
    return sock.sendMessage(from, { text: `❌ No tienes ${ITEMS[itemKey].name}. Compra en \`${settings.prefix}pokeshop\`.` }, { quoted: msg });
  }

  const mon = user.party[idx - 1];
  user.items[itemKey]--;

  if (itemKey === "rarecandy") {
    if (mon.level >= 100) {
      user.items[itemKey]++;
      return sock.sendMessage(from, { text: "❌ Ya está al nivel máximo." }, { quoted: msg });
    }
    mon.level++;
    const evo = EVOLUTIONS[mon.id];
    let evoMsg = "";
    if (evo && mon.level >= evo.lvl) {
      const next = await fetchPokemon(evo.to);
      if (next) {
        mon.id = next.id;
        mon.name = next.name;
        mon.displayName = next.displayName;
        evoMsg = `\n🌟 ¡Evolucionó a *${next.displayName}*!`;
      }
    }
    saveDB(data);
    return sock.sendMessage(from, { text: `🍬 *${monName(mon)}* subió a Nv.*${mon.level}*${evoMsg}` }, { quoted: msg });
  }

  // Pociones/revive se usan sobre todo en batalla; fuera dan mensaje informativo
  saveDB(data);
  await sock.sendMessage(from, {
    text: `${ITEMS[itemKey].emoji} Usaste *${ITEMS[itemKey].name}* en *${monName(mon)}*.\n(En batalla restaura HP; fuera del combate queda registrado el consumo.)`,
  }, { quoted: msg });
}

async function cmdPokeshop(sock, msg, from, usedPrefix) {
  const p = usedPrefix || settings.prefix;
  let text = `「 🛒 ${toBold("POKÉ-SHOP")} 」\n▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n*Pokéballs*\n`;
  for (const [key, b] of Object.entries(BALLS)) {
    text += `${b.emoji} \`${key}\` — *${b.price}* coins (x${b.catchBonus})\n`;
  }
  text += `\n*Ítems*\n`;
  for (const [key, it] of Object.entries(ITEMS)) {
    text += `${it.emoji} \`${key}\` — *${it.price}* coins\n   ${it.desc}\n`;
  }
  text += `\n\`${p}buyball <tipo> [cant]\`\n\`${p}buyitem <item> [cant]\``;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdBuyBall(sock, msg, sender, from, args, economy) {
  const type = (args[0] || "").toLowerCase();
  const qty = Math.max(1, Math.min(50, parseInt(args[1], 10) || 1));
  if (!BALLS[type]) {
    return sock.sendMessage(from, { text: `❌ Tipos: ${Object.keys(BALLS).map((k) => `\`${k}\``).join(", ")}` }, { quoted: msg });
  }
  const ball = BALLS[type];
  const total = ball.price * qty;
  const ecoDb = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoDb, sender);
  const coins = Number(ecoUser.wallet) || 0;
  if (coins < total) {
    return sock.sendMessage(from, { text: `❌ Necesitas *${total}* coins (tienes ${coins}).` }, { quoted: msg });
  }
  ecoUser.wallet = coins - total;
  economy.saveEconomy(ecoDb);
  const data = loadDB();
  const user = getUser(data, sender);
  user.balls[type] = (user.balls[type] || 0) + qty;
  saveDB(data);
  await sock.sendMessage(from, { text: `✅ +${qty}x ${ball.emoji} ${ball.name}\n-${total} coins | Total: ${user.balls[type]}` }, { quoted: msg });
}

async function cmdBuyItem(sock, msg, sender, from, args, economy) {
  const type = (args[0] || "").toLowerCase();
  const qty = Math.max(1, Math.min(30, parseInt(args[1], 10) || 1));
  if (!ITEMS[type]) {
    return sock.sendMessage(from, { text: `❌ Ítems: ${Object.keys(ITEMS).map((k) => `\`${k}\``).join(", ")}` }, { quoted: msg });
  }
  const item = ITEMS[type];
  const total = item.price * qty;
  const ecoDb = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoDb, sender);
  const coins = Number(ecoUser.wallet) || 0;
  if (coins < total) {
    return sock.sendMessage(from, { text: `❌ Necesitas *${total}* coins (tienes ${coins}).` }, { quoted: msg });
  }
  ecoUser.wallet = coins - total;
  economy.saveEconomy(ecoDb);
  const data = loadDB();
  const user = getUser(data, sender);
  user.items[type] = (user.items[type] || 0) + qty;
  saveDB(data);
  await sock.sendMessage(from, { text: `✅ +${qty}x ${item.emoji} ${item.name}\n-${total} coins | Total: ${user.items[type]}` }, { quoted: msg });
}

async function cmdBalls(sock, msg, sender, from) {
  const data = loadDB();
  const user = getUser(data, sender);
  let text = `🎒 *Pokéballs*\n\n`;
  for (const [key, b] of Object.entries(BALLS)) text += `${b.emoji} ${b.name}: *${user.balls[key] || 0}*\n`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdPokeItems(sock, msg, sender, from) {
  const data = loadDB();
  const user = getUser(data, sender);
  let text = `🎒 *Ítems*\n\n`;
  for (const [key, it] of Object.entries(ITEMS)) text += `${it.emoji} ${it.name}: *${user.items[key] || 0}*\n`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdPokeProfile(sock, msg, sender, from, mentionedJid) {
  const target = mentionedJid || sender;
  const data = loadDB();
  const user = getUser(data, target);
  const total = allPokemon(user).length;
  const text =
    `🏅 *Entrenador* @${target.split("@")[0]}\n\n` +
    `Nivel entrenador: *${user.trainerLevel}* (${user.trainerXp} XP)\n` +
    `Pokémon totales: *${total}* (equipo ${user.party.length}/${MAX_PARTY}, caja ${user.box.length}/${MAX_BOX})\n` +
    `Capturados: *${user.totalCaught || 0}* | Shinies: *${user.shinyCaught || 0}*\n` +
    `Batallas: ${user.battlesWon || 0}W / ${user.battlesLost || 0}L\n` +
    (user.party[user.selected] ? `Principal: *${monName(user.party[user.selected])}* Nv.${user.party[user.selected].level}` : "Sin principal");
  await sock.sendMessage(from, { text, mentions: [target] }, { quoted: msg });
}

async function cmdPokeTop(sock, msg, from, args) {
  const data = loadDB();
  const list = Object.entries(data.users || {})
    .map(([id, u]) => ({
      id,
      level: u.trainerLevel || 1,
      caught: u.totalCaught || 0,
      shiny: u.shinyCaught || 0,
      wins: u.battlesWon || 0,
    }))
    .sort((a, b) => b.level - a.level || b.caught - a.caught || b.wins - a.wins)
    .slice(0, 15);

  if (!list.length) return sock.sendMessage(from, { text: "📭 Aún no hay entrenadores." }, { quoted: msg });

  let text = `🏆 *Top Entrenadores Pokémon*\n\n`;
  const mentions = [];
  list.forEach((u, i) => {
    text += `${i + 1}. @${u.id.split("@")[0]} — Nv.${u.level} | ${u.caught} capt. | ${u.wins}W\n`;
    mentions.push(u.id);
  });
  await sock.sendMessage(from, { text, mentions }, { quoted: msg });
}

async function cmdCurrentSpawn(sock, msg, from) {
  const spawn = activeSpawns.get(from);
  if (!spawn || spawn.caughtBy || Date.now() > spawn.expiresAt) {
    activeSpawns.delete(from);
    return sock.sendMessage(from, { text: "🌿 No hay Pokémon salvaje ahora." }, { quoted: msg });
  }
  await sendSpawnMessage(sock, from, spawn, msg);
}

// ── Batallas PvP ──────────────────────────────────────────────────────────────
async function cmdBattle(sock, msg, sender, from, args, mentionedJid) {
  const target = mentionedJid;
  if (!target || target === sender) {
    return sock.sendMessage(from, { text: `❌ Menciona a un oponente.\n\`${settings.prefix}battle @usuario\`` }, { quoted: msg });
  }
  // ¿Ya hay batalla en este chat?
  for (const [, b] of activeBattles) {
    if (b.chat === from && (b.p1 === sender || b.p2 === sender || b.p1 === target || b.p2 === target) && b.status !== "ended") {
      return sock.sendMessage(from, { text: "❌ Uno de los dos ya está en una batalla." }, { quoted: msg });
    }
  }

  const data = loadDB();
  const u1 = getUser(data, sender);
  const u2 = getUser(data, target);
  if (!u1.party.length) return sock.sendMessage(from, { text: "❌ No tienes Pokémon en el equipo." }, { quoted: msg });
  if (!u2.party.length) return sock.sendMessage(from, { text: "❌ El oponente no tiene Pokémon." }, { quoted: msg });

  const battleId = `${from}-${Date.now()}`;
  activeBattles.set(battleId, {
    id: battleId,
    chat: from,
    p1: sender,
    p2: target,
    status: "pending",
    turn: null,
    createdAt: Date.now(),
  });
  setTimeout(() => {
    const b = activeBattles.get(battleId);
    if (b && b.status === "pending") activeBattles.delete(battleId);
  }, 60000);

  await sock.sendMessage(from, {
    text:
      `⚔️ *@${sender.split("@")[0]}* desafía a *@${target.split("@")[0]}* a una batalla Pokémon!\n\n` +
      `@${target.split("@")[0]} usa \`${settings.prefix}acceptbattle\` en 60s.`,
    mentions: [sender, target],
  }, { quoted: msg });
}

async function cmdAcceptBattle(sock, msg, sender, from) {
  let battle = null;
  for (const [, b] of activeBattles) {
    if (b.chat === from && b.p2 === sender && b.status === "pending") { battle = b; break; }
  }
  if (!battle) return sock.sendMessage(from, { text: "❌ No tienes ningún desafío pendiente aquí." }, { quoted: msg });

  const data = loadDB();
  const u1 = getUser(data, battle.p1);
  const u2 = getUser(data, battle.p2);
  const mon1 = u1.party[u1.selected] || u1.party[0];
  const mon2 = u2.party[u2.selected] || u2.party[0];
  if (!mon1 || !mon2) return sock.sendMessage(from, { text: "❌ Falta Pokémon en algún equipo." }, { quoted: msg });

  const base1 = await fetchPokemon(mon1.id);
  const base2 = await fetchPokemon(mon2.id);
  if (!base1 || !base2) return sock.sendMessage(from, { text: "❌ Error cargando stats." }, { quoted: msg });

  battle.status = "active";
  battle.mon1 = buildBattleMon(mon1, base1);
  battle.mon2 = buildBattleMon(mon2, base2);
  battle.turn = battle.mon1.spe >= battle.mon2.spe ? battle.p1 : battle.p2;
  battle.expiresAt = Date.now() + BATTLE_TIMEOUT_MS;

  setTimeout(() => {
    const b = activeBattles.get(battle.id);
    if (b && b.status === "active") {
      activeBattles.delete(battle.id);
    }
  }, BATTLE_TIMEOUT_MS);

  await sock.sendMessage(from, {
    text:
      `⚔️ *¡Batalla iniciada!*\n\n` +
      `🔴 ${battle.mon1.displayName} Nv.${battle.mon1.level} (${battle.mon1.hp}/${battle.mon1.maxHp} HP)\n` +
      `vs\n` +
      `🔵 ${battle.mon2.displayName} Nv.${battle.mon2.level} (${battle.mon2.hp}/${battle.mon2.maxHp} HP)\n\n` +
      `Turno de @${battle.turn.split("@")[0]}\n` +
      `\`${settings.prefix}attack\` para atacar · \`${settings.prefix}run\` para huir`,
    mentions: [battle.p1, battle.p2, battle.turn],
  }, { quoted: msg });
}

async function cmdAttack(sock, msg, sender, from) {
  let battle = null;
  for (const [, b] of activeBattles) {
    if (b.chat === from && b.status === "active" && (b.p1 === sender || b.p2 === sender)) { battle = b; break; }
  }
  if (!battle) return sock.sendMessage(from, { text: "❌ No estás en una batalla activa." }, { quoted: msg });
  if (battle.turn !== sender) {
    return sock.sendMessage(from, { text: "⏳ No es tu turno." }, { quoted: msg });
  }

  const isP1 = battle.p1 === sender;
  const attacker = isP1 ? battle.mon1 : battle.mon2;
  const defender = isP1 ? battle.mon2 : battle.mon1;

  const variance = 0.85 + Math.random() * 0.3;
  const typeMult = typeMultiplier(attacker.types, defender.types);
  let damage = Math.floor(((attacker.atk * 0.65) - (defender.def * 0.22)) * variance * (typeMult || 0.01));
  damage = Math.max(typeMult === 0 ? 0 : 5, damage);
  const crit = Math.random() < 0.1;
  if (crit) damage = Math.floor(damage * 1.5);
  defender.hp = Math.max(0, defender.hp - damage);

  // Focus Band
  if (defender.hp <= 0 && defender.heldItem === "focusband" && Math.random() < 0.1) {
    defender.hp = 1;
  }

  let effText = "";
  if (typeMult === 0) effText = " (¡No afecta!)";
  else if (typeMult >= 2) effText = " (¡Es muy efectivo!)";
  else if (typeMult > 0 && typeMult < 1) effText = " (Poco efectivo...)";

  let text =
    `⚔️ *${attacker.displayName}* ataca a *${defender.displayName}*\n` +
    `💥 ${damage} de daño${crit ? " ¡CRÍTICO!" : ""}${effText}\n` +
    `❤️ ${defender.displayName}: ${defender.hp}/${defender.maxHp} HP\n`;

  if (defender.hp <= 0) {
    battle.status = "ended";
    activeBattles.delete(battle.id);
    const winner = sender;
    const loser = isP1 ? battle.p2 : battle.p1;
    const data = loadDB();
    const wUser = getUser(data, winner);
    const lUser = getUser(data, loser);
    wUser.battlesWon = (wUser.battlesWon || 0) + 1;
    lUser.battlesLost = (lUser.battlesLost || 0) + 1;
    const wMon = wUser.party[wUser.selected] || wUser.party[0];
    if (wMon) {
      const r = addPokemonXp(wMon, XP_PER_BATTLE_WIN);
      addTrainerXp(wUser, XP_PER_BATTLE_WIN);
      text += `\n🏆 *¡@${winner.split("@")[0]} gana!*\n+${XP_PER_BATTLE_WIN} XP`;
      if (r.leveled) text += `\n⬆️ ${monName(wMon)} subió a Nv.${r.level}`;
      if (r.evolved) text += `\n🌟 ¡Evolucionó!`;
    }
    const lMon = lUser.party[lUser.selected] || lUser.party[0];
    if (lMon) {
      addPokemonXp(lMon, XP_PER_BATTLE_LOSS);
      addTrainerXp(lUser, XP_PER_BATTLE_LOSS);
    }
    saveDB(data);
    await sock.sendMessage(from, { text, mentions: [winner, loser] }, { quoted: msg });
    return;
  }

  battle.turn = isP1 ? battle.p2 : battle.p1;
  text += `\nTurno de @${battle.turn.split("@")[0]} — \`${settings.prefix}attack\``;
  await sock.sendMessage(from, { text, mentions: [battle.turn] }, { quoted: msg });
}

async function cmdRun(sock, msg, sender, from) {
  let battle = null;
  for (const [, b] of activeBattles) {
    if (b.chat === from && b.status === "active" && (b.p1 === sender || b.p2 === sender)) { battle = b; break; }
  }
  if (!battle) return sock.sendMessage(from, { text: "❌ No estás en batalla." }, { quoted: msg });
  battle.status = "ended";
  activeBattles.delete(battle.id);
  const other = battle.p1 === sender ? battle.p2 : battle.p1;
  await sock.sendMessage(from, {
    text: `🏃 *@${sender.split("@")[0]}* huyó. Gana *@${other.split("@")[0]}*.`,
    mentions: [sender, other],
  }, { quoted: msg });
}

// ── Intercambios ──────────────────────────────────────────────────────────────
async function cmdTradePoke(sock, msg, sender, from, args, mentionedJid) {
  const target = mentionedJid;
  const idx = parseInt(args.find((a) => /^\d+$/.test(a)) || args[0], 10);
  if (!target || target === sender || !idx) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}tradepoke @user <nº de tu equipo>\`` }, { quoted: msg });
  }
  const data = loadDB();
  const user = getUser(data, sender);
  if (idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Nº inválido (1-${user.party.length}).` }, { quoted: msg });
  }
  if (pendingTrades.has(sender) || pendingTrades.has(target)) {
    return sock.sendMessage(from, { text: "❌ Ya hay un intercambio pendiente con alguno de los dos." }, { quoted: msg });
  }

  const mon = user.party[idx - 1];
  pendingTrades.set(sender, { to: target, monIndex: idx - 1, monUid: mon.uid, chat: from, at: Date.now() });
  pendingTrades.set(target, { from: sender, waiting: true, chat: from, at: Date.now() });
  setTimeout(() => {
    if (pendingTrades.get(sender)?.to === target) {
      pendingTrades.delete(sender);
      pendingTrades.delete(target);
    }
  }, 120000);

  await sock.sendMessage(from, {
    text:
      `🔄 *@${sender.split("@")[0]}* ofrece *${monName(mon)}*${mon.shiny ? " ✨" : ""} Nv.${mon.level} a *@${target.split("@")[0]}*\n\n` +
      `Para aceptar, el receptor debe ofrecer uno suyo:\n` +
      `\`${settings.prefix}tradepoke @${sender.split("@")[0]} <nº>\`\n` +
      `O ambos confirman con el flujo de oferta mutua.\n` +
      `Usa \`${settings.prefix}accepttrade\` si ya hay ofertas cruzadas · \`${settings.prefix}canceltrade\` para cancelar.\n` +
      `(Expira en 2 min)`,
    mentions: [sender, target],
  }, { quoted: msg });
}

// Intercambio simplificado: cuando ambos se ofrecieron mutuamente
async function cmdAcceptTrade(sock, msg, sender, from) {
  const myOffer = pendingTrades.get(sender);
  if (!myOffer || !myOffer.to) {
    // Quizá es el receptor que ya tiene waiting y el otro ofreció
    const wait = pendingTrades.get(sender);
    if (!wait?.from) return sock.sendMessage(from, { text: "❌ No tienes intercambios pendientes." }, { quoted: msg });
  }

  // Buscar oferta cruzada
  const offerA = pendingTrades.get(sender);
  if (!offerA?.to) return sock.sendMessage(from, { text: "❌ Primero ofrece un Pokémon con \`" + settings.prefix + "tradepoke @user <nº>\`.`" }, { quoted: msg });
  const offerB = pendingTrades.get(offerA.to);
  if (!offerB?.to || offerB.to !== sender) {
    return sock.sendMessage(from, { text: "⏳ El otro entrenador aún no ha ofrecido un Pokémon a cambio." }, { quoted: msg });
  }

  const data = loadDB();
  const uA = getUser(data, sender);
  const uB = getUser(data, offerA.to);
  if (offerA.monIndex >= uA.party.length || offerB.monIndex >= uB.party.length) {
    pendingTrades.delete(sender);
    pendingTrades.delete(offerA.to);
    return sock.sendMessage(from, { text: "❌ Uno de los Pokémon ya no está en el equipo." }, { quoted: msg });
  }

  const monA = uA.party[offerA.monIndex];
  const monB = uB.party[offerB.monIndex];
  uA.party[offerA.monIndex] = monB;
  uB.party[offerB.monIndex] = monA;
  saveDB(data);
  pendingTrades.delete(sender);
  pendingTrades.delete(offerA.to);

  await sock.sendMessage(from, {
    text:
      `✅ *Intercambio realizado!*\n` +
      `@${sender.split("@")[0]} recibió *${monName(monB)}*\n` +
      `@${offerA.to.split("@")[0]} recibió *${monName(monA)}*`,
    mentions: [sender, offerA.to],
  }, { quoted: msg });
}

async function cmdCancelTrade(sock, msg, sender, from) {
  const offer = pendingTrades.get(sender);
  if (!offer) return sock.sendMessage(from, { text: "❌ No tienes intercambios pendientes." }, { quoted: msg });
  const other = offer.to || offer.from;
  pendingTrades.delete(sender);
  if (other) pendingTrades.delete(other);
  await sock.sendMessage(from, { text: "🚫 Intercambio cancelado." }, { quoted: msg });
}

/**
 * Regalar un Pokémon (un solo sentido, sin pedir nada a cambio).
 * Uso: !regalarpoke @user <nº del equipo>
 *      !giftpoke @user <nº>
 * Si el equipo del receptor está lleno, va a la caja; si ambos están llenos, se cancela.
 */
async function cmdGiftPoke(sock, msg, sender, from, args, mentionedJid) {
  const target = mentionedJid;
  const idx = parseInt(args.find((a) => /^\d+$/.test(String(a))) || args[0], 10);

  if (!target || target === sender) {
    return sock.sendMessage(from, {
      text:
        `🎁 *Regalar Pokémon*\n\n` +
        `Uso: \`${settings.prefix}regalarpoke @usuario <nº>\`\n` +
        `El número es la posición en *tu equipo* (\`${settings.prefix}pokedex\`).\n\n` +
        `Ej: \`${settings.prefix}regalarpoke @juan 2\``,
    }, { quoted: msg });
  }

  if (!idx || idx < 1) {
    return sock.sendMessage(from, {
      text: `❌ Indica el nº del Pokémon de tu equipo.\nEj: \`${settings.prefix}regalarpoke @user 1\``,
    }, { quoted: msg });
  }

  const data = loadDB();
  const giver = getUser(data, sender);
  const receiver = getUser(data, target);

  if (idx > giver.party.length) {
    return sock.sendMessage(from, {
      text: `❌ Solo tienes *${giver.party.length}* Pokémon en el equipo (1-${giver.party.length || 0}).\nMira con \`${settings.prefix}pokedex\`.`,
    }, { quoted: msg });
  }

  if (receiver.party.length >= MAX_PARTY && receiver.box.length >= MAX_BOX) {
    return sock.sendMessage(from, {
      text: `❌ @${String(target).split("@")[0]} tiene el equipo y la caja *llenos*. No puede recibir más.`,
      mentions: [target],
    }, { quoted: msg });
  }

  const mon = giver.party.splice(idx - 1, 1)[0];
  if (giver.selected >= giver.party.length) {
    giver.selected = Math.max(0, giver.party.length - 1);
  }

  let where = "equipo";
  if (receiver.party.length < MAX_PARTY) {
    receiver.party.push(mon);
  } else {
    receiver.box.push(mon);
    where = "caja";
  }

  saveDB(data);

  await sock.sendMessage(from, {
    text:
      `🎁 *Pokémon regalado!*\n\n` +
      `@${String(sender).split("@")[0]} le regaló *${monName(mon)}*` +
      `${mon.shiny ? " ✨" : ""} (Nv.${mon.level || "?"}) a @${String(target).split("@")[0]}\n` +
      `📦 Guardado en su *${where}*.`,
    mentions: [sender, target],
  }, { quoted: msg });
}

// ── Nuevos comandos (starter, dex, daily, wonder, NPC, etc.) ──────────────────

async function cmdStarter(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  if (user.starterChosen && user.party.length + user.box.length > 0) {
    return sock.sendMessage(from, { text: "❌ Ya elegiste tu inicial." }, { quoted: msg });
  }
  const choice = (args[0] || "").toLowerCase();
  const found = STARTERS.find((s) => s.name.toLowerCase() === choice || String(s.id) === choice);
  if (!found) {
    let list = STARTERS.map((s) => `• ${s.name} (\`${s.id}\`) — ${s.type}`).join("\n");
    return sock.sendMessage(from, {
      text: `🌱 *Elige tu Pokémon inicial:*\n\n${list}\n\n\`${settings.prefix}starter <nombre>\`\nEj: \`${settings.prefix}starter Charmander\``,
    }, { quoted: msg });
  }
  const poke = await fetchPokemon(found.id);
  if (!poke) return sock.sendMessage(from, { text: "❌ Error cargando el inicial." }, { quoted: msg });
  const entry = createMonEntry(poke, "rare", false, 5);
  user.party.push(entry);
  user.starterChosen = true;
  user.totalCaught = (user.totalCaught || 0) + 1;
  markSeen(user, entry.id);
  user.selected = 0;
  saveDB(data);
  const caption = `🎉 ¡Elegiste a *${poke.displayName}*!\nNv.5 · Naturaleza ${entry.nature}\nIVs: ${ivTotal(entry.ivs)}/186\n\n¡Que comience tu aventura!`;
  try {
    if (poke.sprite) await sock.sendMessage(from, { image: { url: poke.sprite }, caption }, { quoted: msg });
    else await sock.sendMessage(from, { text: caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
  }
}

async function cmdNationalDex(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  const caughtIds = new Set(allPokemon(user).map((p) => String(p.id)));
  const seen = new Set([...(user.seen || []), ...caughtIds]);
  const page = Math.max(1, parseInt(args[0], 10) || 1);
  const perPage = 20;
  const maxId = 1025;
  const start = (page - 1) * perPage + 1;
  const end = Math.min(maxId, start + perPage - 1);
  let text = `📒 *Pokédex Nacional* @${sender.split("@")[0]}\nVistos: ${seen.size} | Capturados: ${caughtIds.size}\nPág. ${page}\n\n`;
  for (let id = start; id <= end; id++) {
    const c = caughtIds.has(String(id));
    const s = seen.has(String(id));
    text += c ? `✅ #${id} ` : s ? `👁️ #${id} ` : `⬛ #${id} `;
    if ((id - start + 1) % 5 === 0) text += "\n";
  }
  text += `\n\n✅ capturado · 👁️ visto · ⬛ desconocido`;
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

async function cmdPokeDaily(sock, msg, sender, from, economy) {
  const data = loadDB();
  const user = getUser(data, sender);
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  if (user.lastDaily && now - user.lastDaily < dayMs) {
    const left = Math.ceil((dayMs - (now - user.lastDaily)) / 3600000);
    return sock.sendMessage(from, { text: `⏳ Daily Pokémon disponible en ~${left}h.` }, { quoted: msg });
  }
  user.lastDaily = now;
  user.balls.pokeball = (user.balls.pokeball || 0) + 3;
  user.items.potion = (user.items.potion || 0) + 1;
  const coinsReward = 100 + Math.floor(Math.random() * 100);
  const ecoDb = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoDb, sender);
  ecoUser.wallet = (Number(ecoUser.wallet) || 0) + coinsReward;
  economy.saveEconomy(ecoDb);
  addTrainerXp(user, 30);
  saveDB(data);
  await sock.sendMessage(from, {
    text: `🎁 *Daily Pokémon!*\n+3 🔴 Poké Balls\n+1 🧪 Poción\n+${coinsReward} coins\n+30 XP entrenador`,
  }, { quoted: msg });
}

async function cmdPokeCenter(sock, msg, sender, from) {
  const data = loadDB();
  const user = getUser(data, sender);
  if (!user.party.length) return sock.sendMessage(from, { text: "❌ No tienes equipo que curar." }, { quoted: msg });
  // En este sistema el HP solo existe en batalla; el centro da un buff simbólico + item gratis ocasional
  user.items.potion = (user.items.potion || 0) + 1;
  saveDB(data);
  await sock.sendMessage(from, {
    text: `🏥 *Centro Pokémon*\nTu equipo está en perfectas condiciones.\n+1 🧪 Poción de cortesía.\n¡Vuelve pronto!`,
  }, { quoted: msg });
}

async function cmdWonderTrade(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}wondertrade <nº del equipo>\`` }, { quoted: msg });
  }
  if (user.party.length <= 1) {
    return sock.sendMessage(from, { text: "❌ Necesitas al menos 2 Pokémon (uno se intercambia)." }, { quoted: msg });
  }
  const given = user.party.splice(idx - 1, 1)[0];
  // Generar uno aleatorio de rareza similar o peor
  const rarities = ["common", "uncommon", "rare", "epic"];
  const rarity = rarities[Math.floor(Math.random() * rarities.length)];
  const id = pickFromPool(rarity);
  const poke = await fetchPokemon(id);
  if (!poke) {
    user.party.push(given);
    saveDB(data);
    return sock.sendMessage(from, { text: "❌ Falló el wonder trade. Se devolvió tu Pokémon." }, { quoted: msg });
  }
  const received = createMonEntry(poke, rarity, Math.random() < SHINY_CHANCE, given.level);
  user.party.push(received);
  user.wonderTrades = (user.wonderTrades || 0) + 1;
  markSeen(user, received.id);
  if (user.selected >= user.party.length) user.selected = 0;
  saveDB(data);
  const caption =
    `🌍 *Wonder Trade!*\nEnviaste: *${monName(given)}*\nRecibiste: *${received.displayName}*${received.shiny ? " ✨" : ""}\n` +
    `Nv.${received.level} · ${received.nature} · IVs ${ivTotal(received.ivs)}/186`;
  try {
    if (poke.sprite) await sock.sendMessage(from, { image: { url: received.shiny && poke.spriteShiny ? poke.spriteShiny : poke.sprite }, caption }, { quoted: msg });
    else await sock.sendMessage(from, { text: caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
  }
}

async function cmdMassRelease(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  const rarityFilter = (args[0] || "").toLowerCase();
  if (!["common", "uncommon", "rare"].includes(rarityFilter)) {
    return sock.sendMessage(from, {
      text: `❌ Uso: \`${settings.prefix}massrelease <common|uncommon|rare>\`\nLibera del *equipo* todos los de esa rareza (excepto el principal).`,
    }, { quoted: msg });
  }
  const keepUid = user.party[user.selected]?.uid;
  const before = user.party.length;
  user.party = user.party.filter((p, i) => p.rarity !== rarityFilter || p.uid === keepUid);
  const removed = before - user.party.length;
  if (user.selected >= user.party.length) user.selected = Math.max(0, user.party.length - 1);
  saveDB(data);
  await sock.sendMessage(from, { text: `🕊️ Liberaste *${removed}* Pokémon (${rarityFilter}).` }, { quoted: msg });
}

async function cmdPokeSearch(sock, msg, sender, from, args) {
  const q = args.join(" ").toLowerCase();
  if (!q) return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}pokesearch <nombre|shiny|rareza>\`` }, { quoted: msg });
  const data = loadDB();
  const user = getUser(data, sender);
  const all = allPokemon(user);
  const results = all.filter((p) => {
    if (q === "shiny") return p.shiny;
    if (RARITY[q]) return p.rarity === q;
    return (p.displayName || p.name || "").toLowerCase().includes(q) || (p.nickname || "").toLowerCase().includes(q);
  }).slice(0, 15);
  if (!results.length) return sock.sendMessage(from, { text: "🔍 Sin resultados." }, { quoted: msg });
  let text = `🔍 *Resultados* (${results.length})\n\n`;
  results.forEach((p, i) => {
    const r = RARITY[p.rarity] || RARITY.common;
    text += `${i + 1}. ${r.emoji} ${monName(p)}${p.shiny ? " ✨" : ""} Nv.${p.level}\n`;
  });
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdCompare(sock, msg, sender, from, args) {
  const a = parseInt(args[0], 10);
  const b = parseInt(args[1], 10);
  const data = loadDB();
  const user = getUser(data, sender);
  if (!a || !b || a < 1 || b < 1 || a > user.party.length || b > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}compare <nº> <nº>\` del equipo` }, { quoted: msg });
  }
  const p1 = user.party[a - 1];
  const p2 = user.party[b - 1];
  const text =
    `⚖️ *Comparar*\n\n` +
    `*${monName(p1)}* vs *${monName(p2)}*\n` +
    `Nivel: ${p1.level} — ${p2.level}\n` +
    `IVs: ${ivTotal(p1.ivs)} — ${ivTotal(p2.ivs)}\n` +
    `Naturaleza: ${p1.nature || "?"} — ${p2.nature || "?"}\n` +
    `Rareza: ${p1.rarity} — ${p2.rarity}\n` +
    `Shiny: ${p1.shiny ? "Sí" : "No"} — ${p2.shiny ? "Sí" : "No"}`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdHoldItem(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const itemKey = (args[1] || "").toLowerCase();
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}holditem <nº> <item|none>\`` }, { quoted: msg });
  }
  const mon = user.party[idx - 1];
  if (itemKey === "none" || itemKey === "quitar") {
    mon.heldItem = null;
    saveDB(data);
    return sock.sendMessage(from, { text: `📎 Quitaste el objeto a *${monName(mon)}*.` }, { quoted: msg });
  }
  if (!ITEMS[itemKey]?.held) {
    return sock.sendMessage(from, { text: `❌ Ítems equipables: \`expshare\`, \`luckyegg\`, \`focusband\` o \`none\`.` }, { quoted: msg });
  }
  if ((user.items[itemKey] || 0) < 1) {
    return sock.sendMessage(from, { text: `❌ No tienes ${ITEMS[itemKey].name}.` }, { quoted: msg });
  }
  user.items[itemKey]--;
  mon.heldItem = itemKey;
  saveDB(data);
  await sock.sendMessage(from, { text: `${ITEMS[itemKey].emoji} *${monName(mon)}* equipó *${ITEMS[itemKey].name}*.` }, { quoted: msg });
}

async function cmdUseStone(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10);
  const stoneKey = (args[1] || "").toLowerCase().replace("stone", "") + (args[1]?.includes("stone") ? "stone" : "");
  // normalize: firestone, waterstone, etc.
  let stone = (args[1] || "").toLowerCase();
  if (!stone.endsWith("stone") && ["fire", "water", "thunder", "leaf", "moon", "sun"].includes(stone)) {
    stone = stone + "stone";
  }
  const data = loadDB();
  const user = getUser(data, sender);
  if (!idx || idx < 1 || idx > user.party.length || !ITEMS[stone]?.stone) {
    return sock.sendMessage(from, {
      text: `❌ Uso: \`${settings.prefix}usestone <nº> <firestone|waterstone|thunderstone|leafstone|moonstone|sunstone>\``,
    }, { quoted: msg });
  }
  if ((user.items[stone] || 0) < 1) {
    return sock.sendMessage(from, { text: `❌ No tienes ${ITEMS[stone].name}.` }, { quoted: msg });
  }
  const mon = user.party[idx - 1];
  let toId = null;
  if (mon.id === 133 && EEVEE_STONES[ITEMS[stone].stone]) {
    toId = EEVEE_STONES[ITEMS[stone].stone];
  } else if (STONE_EVOS[mon.id] && STONE_EVOS[mon.id].stone === ITEMS[stone].stone) {
    toId = STONE_EVOS[mon.id].to;
  }
  if (!toId) {
    return sock.sendMessage(from, { text: `❌ *${monName(mon)}* no evoluciona con ${ITEMS[stone].name}.` }, { quoted: msg });
  }
  const next = await fetchPokemon(toId);
  if (!next) return sock.sendMessage(from, { text: "❌ Error al evolucionar." }, { quoted: msg });
  user.items[stone]--;
  const old = monName(mon);
  mon.id = next.id;
  mon.name = next.name;
  mon.displayName = next.displayName;
  mon.types = next.types;
  markSeen(user, next.id);
  saveDB(data);
  const sprite = mon.shiny && next.spriteShiny ? next.spriteShiny : next.sprite;
  const caption = `🌟 *¡Evolución por piedra!*\n${old} → *${next.displayName}*${mon.shiny ? " ✨" : ""}`;
  try {
    if (sprite) await sock.sendMessage(from, { image: { url: sprite }, caption }, { quoted: msg });
    else await sock.sendMessage(from, { text: caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
  }
}

async function cmdNpcBattle(sock, msg, sender, from, args) {
  const data = loadDB();
  const user = getUser(data, sender);
  if (!user.party.length) return sock.sendMessage(from, { text: "❌ Necesitas un Pokémon en el equipo." }, { quoted: msg });

  const npcIdx = Math.min(NPC_TRAINERS.length - 1, Math.max(0, (parseInt(args[0], 10) || 1) - 1));
  const npc = NPC_TRAINERS[npcIdx];
  if (user.npcBeaten.includes(npc.name) && npcIdx < NPC_TRAINERS.length - 1) {
    // puede repetir pero menos reward
  }

  const myMon = user.party[user.selected] || user.party[0];
  const myBase = await fetchPokemon(myMon.id);
  const foeId = pickFromPool(npc.pool);
  const foeBase = await fetchPokemon(foeId);
  if (!myBase || !foeBase) return sock.sendMessage(from, { text: "❌ Error cargando combate." }, { quoted: msg });

  const me = buildBattleMon(myMon, myBase);
  const foeLevel = npc.level + Math.floor(Math.random() * 5) - 2;
  const foe = buildBattleMon(
    { level: Math.max(1, foeLevel), nature: "Hardy", ivs: rollIvs(), displayName: foeBase.displayName, name: foeBase.name, id: foeBase.id },
    foeBase
  );

  // Simulación rápida por turnos hasta KO
  let log = `⚔️ vs ${npc.emoji} *${npc.name}*\n${me.displayName} Nv.${me.level} vs ${foe.displayName} Nv.${foe.level}\n\n`;
  let turn = 0;
  while (me.hp > 0 && foe.hp > 0 && turn < 30) {
    turn++;
    const first = me.spe >= foe.spe ? me : foe;
    const second = first === me ? foe : me;
    for (const atk of [first, second]) {
      if (atk.hp <= 0) continue;
      const def = atk === me ? foe : me;
      const mult = typeMultiplier(atk.types, def.types);
      let dmg = Math.floor(((atk.atk * 0.6) - (def.def * 0.2)) * (0.9 + Math.random() * 0.2) * (mult || 0.01));
      dmg = Math.max(mult === 0 ? 0 : 3, dmg);
      def.hp = Math.max(0, def.hp - dmg);
      if (def.hp <= 0) break;
    }
  }

  const won = foe.hp <= 0 && me.hp > 0;
  if (won) {
    user.battlesWon = (user.battlesWon || 0) + 1;
    if (!user.npcBeaten.includes(npc.name)) user.npcBeaten.push(npc.name);
    const xp = Math.floor(XP_PER_BATTLE_WIN * 0.8 + npc.level);
    addPokemonXp(myMon, xp);
    addTrainerXp(user, Math.floor(xp / 2));
    // badge for leaders
    if (npc.name.includes("Líder") && !user.badges.includes(npc.name)) {
      user.badges.push(npc.name);
      log += `🏅 ¡Medalla obtenida: *${npc.name}*!\n`;
    }
    const ecoDb = require("./economy");
    // reward coins via economy if available
    try {
      const economy = require("./economy");
      const ecoDb2 = economy.loadEconomy();
      const ecoUser = economy.getEcoUser(ecoDb2, sender);
      ecoUser.wallet = (Number(ecoUser.wallet) || 0) + npc.reward;
      economy.saveEconomy(ecoDb2);
      log += `🏆 *¡Ganaste!*\n+${xp} XP · +${npc.reward} coins`;
    } catch {
      log += `🏆 *¡Ganaste!*\n+${xp} XP`;
    }
  } else {
    user.battlesLost = (user.battlesLost || 0) + 1;
    addPokemonXp(myMon, XP_PER_BATTLE_LOSS);
    log += `💀 *Perdiste...* +${XP_PER_BATTLE_LOSS} XP\nPrueba \`${settings.prefix}npctrainer ${npcIdx + 2}\` cuando seas más fuerte.`;
  }
  saveDB(data);
  await sock.sendMessage(from, { text: log }, { quoted: msg });
}

async function cmdBadges(sock, msg, sender, from) {
  const data = loadDB();
  const user = getUser(data, sender);
  const badges = user.badges || [];
  const text = badges.length
    ? `🏅 *Medallas de @${sender.split("@")[0]}*\n\n${badges.map((b) => `• ${b}`).join("\n")}`
    : `🏅 Aún no tienes medallas.\nDerrota líderes con \`${settings.prefix}npctrainer\`.`;
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

async function cmdIvs(sock, msg, sender, from, args) {
  const idx = parseInt(args[0], 10) || (getUser(loadDB(), sender).selected + 1);
  const data = loadDB();
  const user = getUser(data, sender);
  if (idx < 1 || idx > user.party.length) {
    return sock.sendMessage(from, { text: `❌ Uso: \`${settings.prefix}ivs <nº del equipo>\`` }, { quoted: msg });
  }
  const mon = user.party[idx - 1];
  const ivs = mon.ivs || rollIvs();
  if (!mon.ivs) { mon.ivs = ivs; saveDB(data); }
  const total = ivTotal(ivs);
  const stars = total >= 170 ? "🌟🌟🌟" : total >= 140 ? "🌟🌟" : total >= 100 ? "🌟" : "";
  await sock.sendMessage(from, {
    text:
      `📊 *IVs de ${monName(mon)}* ${stars}\n\n` +
      `HP: ${ivs.hp}/31\nAtk: ${ivs.atk}/31 · Def: ${ivs.def}/31\n` +
      `SpA: ${ivs.spa}/31 · SpD: ${ivs.spd}/31\nSpe: ${ivs.spe}/31\n\n` +
      `Total: *${total}/186*\nNaturaleza: *${mon.nature || "Hardy"}*`,
  }, { quoted: msg });
}

// Actualizar menú completo
async function cmdPokemonMenuFull(sock, msg, from, usedPrefix) {
  return cmdPokemonMenu(sock, msg, from, usedPrefix);
}

// Parche del menú original
const _origMenu = cmdPokemonMenu;
// Reescribimos el cuerpo del menú añadiendo las nuevas secciones al exportar un wrapper

async function cmdPokemonMenuExpanded(sock, msg, from, usedPrefix) {
  const p = usedPrefix || settings.prefix;
  const text =
    `「 🔴 ${toBold("MENÚ POKÉMON")} 」\n▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n` +
    `✦ RPG completo: captura, IVs, piedras, medallas, NPC y más.\n\n` +

    `*── Inicio ──*\n` +
    `▸ \`${p}starter\` \`<nombre>\` — Elegir inicial\n` +
    `▸ \`${p}pokedaily\` — Recompensa diaria\n` +
    `▸ \`${p}pokecenter\` — Centro Pokémon\n\n` +

    `*── Captura ──*\n` +
    `▸ \`${p}catch\` / \`${p}capturar\` \`<nombre>\`\n` +
    `▸ \`${p}pokehunt\` — Forzar spawn\n` +
    `▸ \`${p}pcatch\` — Spawn actual\n\n` +

    `*── Colección ──*\n` +
    `▸ \`${p}pokedex\` · \`${p}box\` · \`${p}nationaldex\`\n` +
    `▸ \`${p}pinfo\` · \`${p}ivs\` · \`${p}compare\`\n` +
    `▸ \`${p}select\` · \`${p}nickname\` · \`${p}release\`\n` +
    `▸ \`${p}depositpoke\` · \`${p}sacarpoke\`\n` +
    `▸ \`${p}pokesearch\` · \`${p}massrelease\`\n` +
    `▸ \`${p}wondertrade\` \`<nº>\`\n\n` +

    `*── Progreso ──*\n` +
    `▸ \`${p}evolve\` · \`${p}usestone\` \`<nº> <piedra>\`\n` +
    `▸ \`${p}useitem\` · \`${p}holditem\` \`<nº> <item>\`\n` +
    `▸ \`${p}pokeprofile\` · \`${p}poketop\` · \`${p}badges\`\n\n` +

    `*── Combate ──*\n` +
    `▸ \`${p}battle\` \`@user\` · \`${p}acceptbattle\` · \`${p}attack\` · \`${p}run\`\n` +
    `▸ \`${p}npctrainer\` \`[nº]\` — Pelear vs NPC / líderes\n\n` +

    `*── Tienda / Social ──*\n` +
    `▸ \`${p}pokeshop\` · \`${p}buyball\` · \`${p}buyitem\`\n` +
    `▸ \`${p}tradepoke\` · \`${p}accepttrade\` · \`${p}canceltrade\` — Intercambio mutuo\n` +
    `▸ \`${p}regalarpoke\` / \`${p}giftpoke\` / \`${p}darpokemon\` \`@user <nº>\` — *Regalar* un Pokémon de tu equipo (sin pedir nada a cambio). Nº = posición en \`${p}pokedex\`. Si su equipo está lleno, va a la caja\n\n` +

    `❄──── ⚔ ────❄\n` +
    `IVs · Naturalezas · Tipos · Piedras · Medallas · Wonder Trade`;

  await sock.sendMessage(from, { text }, { quoted: msg });
}

// ── Exports ───────────────────────────────────────────────────────────────────
/**
 * Owner (Jinn/Ashley): añadir un Pokémon concreto al equipo/caja.
 * Uso: !givepoke <nombre|id> [nivel] [shiny]
 * Ej: !givepoke meowth 50
 *     !givepoke mewtwo 70 shiny
 */
async function cmdGivePoke(sock, msg, sender, from, args) {
  if (!args.length) {
    return sock.sendMessage(from, {
      text:
        `🎁 *Dar Pokémon* _(Jinn / Ashley)_\n\n` +
        `Uso: \`!givepoke <nombre|id> [nivel] [shiny]\`\n\n` +
        `Ejemplos:\n` +
        `• \`!givepoke meowth\`\n` +
        `• \`!givepoke meowth 50\`\n` +
        `• \`!givepoke mewtwo 70 shiny\`\n` +
        `• \`!givepoke 25 30\` (Pikachu nv.30)`,
    }, { quoted: msg });
  }

  let shiny = false;
  let level = 25;
  const nameParts = [];
  for (const a of args) {
    const low = String(a).toLowerCase();
    if (low === "shiny" || low === "variocolor") {
      shiny = true;
      continue;
    }
    if (/^\d+$/.test(low) && nameParts.length > 0) {
      level = Math.max(1, Math.min(100, parseInt(low, 10)));
      continue;
    }
    // primer número solo puede ser id del pokémon
    nameParts.push(a);
  }

  // Si el único token es un id numérico
  let query = nameParts.join(" ").trim() || args[0];
  // nivel puede venir como segundo arg si el primero es el nombre
  if (args.length >= 2 && /^\d+$/.test(args[1]) && !/^\d+$/.test(args[0])) {
    level = Math.max(1, Math.min(100, parseInt(args[1], 10)));
  }
  if (args.some((a) => /^(shiny|variocolor)$/i.test(a))) shiny = true;

  // Normalizar nombre (meowto → meowth no; usuario escribió meowth o id)
  query = String(query).toLowerCase().replace(/\s+/g, "-");

  const poke = await fetchPokemon(query);
  if (!poke) {
    return sock.sendMessage(from, {
      text: `❌ No encontré *${query}* en PokéAPI.\nPrueba el nombre en inglés (ej: \`meowth\`, \`pikachu\`, \`mewtwo\`).`,
    }, { quoted: msg });
  }

  const data = loadDB();
  const user = getUser(data, sender);
  const entry = createMonEntry(poke, "legendary", shiny, level);
  // IVs altos de regalo owner
  entry.ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
  entry.nature = entry.nature || "Hardy";

  if (user.party.length < MAX_PARTY) {
    user.party.push(entry);
  } else if (user.box.length < MAX_BOX) {
    user.box.push(entry);
  } else {
    return sock.sendMessage(from, { text: "❌ Equipo y caja llenos. Libera o mueve algo primero." }, { quoted: msg });
  }

  user.totalCaught = (user.totalCaught || 0) + 1;
  if (shiny) user.shinyCaught = (user.shinyCaught || 0) + 1;
  markSeen(user, poke.id);
  saveDB(data);

  const where = user.party.some((p) => p.uid === entry.uid) ? "equipo" : "caja";
  const sprite = shiny && poke.spriteShiny ? poke.spriteShiny : poke.sprite;
  const caption =
    `🎁 *Pokémon otorgado*\n\n` +
    `${shiny ? "✨ " : ""}*${poke.displayName}* #${String(poke.id).padStart(3, "0")}\n` +
    `Nv.${level} · IVs 186/186 (perfectos)\n` +
    `Naturaleza: ${entry.nature}\n` +
    `📦 En: *${where}*`;

  try {
    if (sprite) await sock.sendMessage(from, { image: { url: sprite }, caption }, { quoted: msg });
    else await sock.sendMessage(from, { text: caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: caption }, { quoted: msg });
  }
}

module.exports = {
  cmdPokemonMenu: cmdPokemonMenuExpanded,
  cmdCatch,
  cmdPokeHunt,
  cmdPokedex,
  cmdBox,
  cmdPinfo,
  cmdSelect,
  cmdNickname,
  cmdRelease,
  cmdDeposit,
  cmdWithdrawPoke,
  cmdEvolve,
  cmdUseItem,
  cmdPokeshop,
  cmdBuyBall,
  cmdBuyItem,
  cmdBalls,
  cmdPokeItems,
  cmdPokeProfile,
  cmdPokeTop,
  cmdCurrentSpawn,
  cmdBattle,
  cmdAcceptBattle,
  cmdAttack,
  cmdRun,
  cmdTradePoke,
  cmdAcceptTrade,
  cmdCancelTrade,
  cmdGiftPoke,
  // nuevos
  cmdStarter,
  cmdNationalDex,
  cmdPokeDaily,
  cmdPokeCenter,
  cmdWonderTrade,
  cmdMassRelease,
  cmdPokeSearch,
  cmdCompare,
  cmdHoldItem,
  cmdUseStone,
  cmdNpcBattle,
  cmdBadges,
  cmdIvs,
  cmdGivePoke,
  trySpawn,
  loadDB,
  getUser,
};
