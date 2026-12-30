"use strict";
/**
 * lib/extraPack.js — lógica de los comandos extra (pack 2000).
 * Todo funciona offline, sin APIs externas.
 * Los plugins plugins/extra*.js solo declaran los nombres y delegan aquí.
 */
const crypto = require("crypto");

// ───────────────────────── helpers ─────────────────────────
const num = (s) => {
  const n = Number(String(s ?? "").trim().replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const fmt = (n) => {
  if (!Number.isFinite(n)) return String(n);
  const a = Math.abs(n);
  if (a !== 0 && (a >= 1e12 || a < 1e-6)) return n.toExponential(4);
  return String(Number(n.toPrecision(10)));
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const seeded = (seed) => {
  const h = crypto.createHash("md5").update(String(seed)).digest();
  let i = 0;
  return (n) => h[i++ % h.length] % n;
};

// ───────────────────────── 1) conversiones de unidades ─────────────────────────
const UNIT_GROUPS = {
  longitud: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 },
  masa: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.028349523125, t: 1000 },
  volumen: { l: 1, ml: 0.001, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, floz: 0.0295735295625 },
  datos: { byte: 1, kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 },
  velocidad: { ms: 1, kmh: 1 / 3.6, mph: 0.44704, kn: 0.514444444 },
  tiempo: { s: 1, min: 60, h: 3600, d: 86400, sem: 604800 },
};
const TEMP = {
  c2f: (c) => (c * 9) / 5 + 32,
  f2c: (f) => ((f - 32) * 5) / 9,
  c2k: (c) => c + 273.15,
  k2c: (k) => k - 273.15,
  f2k: (f) => ((f - 32) * 5) / 9 + 273.15,
  k2f: (k) => ((k - 273.15) * 9) / 5 + 32,
};
const TEMP_LABEL = { c: "°C", f: "°F", k: "K" };

const CONV_NAMES = [];
const CONV_TABLE = {}; // nombre -> { from, to, group }
for (const [group, units] of Object.entries(UNIT_GROUPS)) {
  const keys = Object.keys(units);
  for (const a of keys) for (const b of keys) {
    if (a === b) continue;
    const name = `${a}2${b}`;
    CONV_NAMES.push(name);
    CONV_TABLE[name] = { a, b, f: units[a] / units[b], group };
  }
}
for (const t of Object.keys(TEMP)) CONV_NAMES.push(t);

function doConvert(cmd, args) {
  const v = num(args[0]);
  if (Number.isNaN(v)) return `Uso: *!${cmd} <número>*\nEjemplo: *!${cmd} 10*`;
  if (TEMP[cmd]) {
    const [from, to] = cmd.split("2");
    return `🌡️ *${fmt(v)} ${TEMP_LABEL[from]}* = *${fmt(TEMP[cmd](v))} ${TEMP_LABEL[to]}*`;
  }
  const c = CONV_TABLE[cmd];
  return `🔄 *${fmt(v)} ${c.a}* = *${fmt(v * c.f)} ${c.b}*`;
}

// ───────────────────────── 2) cambio de base numérica ─────────────────────────
const BASES = { bin: 2, oct: 8, dec: 10, hex: 16 };
const BASE_DIGITS = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
const BASE_NAMES = [];
for (const a of Object.keys(BASES)) for (const b of Object.keys(BASES)) {
  if (a !== b) BASE_NAMES.push(`${a}2${b}`);
}
function doBase(cmd, args) {
  const [from, to] = cmd.split("2");
  let s = String(args[0] || "").trim().replace(/^0[xbo]/i, "");
  if (!s || !BASE_DIGITS[BASES[from]].test(s)) {
    return `Uso: *!${cmd} <número en ${from}>*\nEjemplo: *!${cmd} ${from === "bin" ? "1010" : from === "hex" ? "ff" : from === "oct" ? "17" : "255"}*`;
  }
  let n;
  if (BASES[from] === 10) n = BigInt(s);
  else n = BigInt((BASES[from] === 2 ? "0b" : BASES[from] === 8 ? "0o" : "0x") + s);
  return `🔢 ${from.toUpperCase()} *${s}* → ${to.toUpperCase()} *${n.toString(BASES[to]).toUpperCase()}*`;
}

// ───────────────────────── 3) dados ─────────────────────────
const DICE = [4, 6, 8, 10, 12, 20, 100];
const DICE_NAMES = DICE.map((n) => `d${n}`);
function doDice(cmd, args) {
  const sides = Number(cmd.slice(1));
  const count = Math.min(20, Math.max(1, Math.floor(num(args[0])) || 1));
  const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
  const total = rolls.reduce((x, y) => x + y, 0);
  return `🎲 *${count}d${sides}*: ${rolls.join(", ")}${count > 1 ? `\n➕ Total: *${total}*` : ""}`;
}

// ───────────────────────── 4) horóscopo por signo ─────────────────────────
const SIGNS = {
  aries: ["Aries", "♈", "21 mar – 19 abr"],
  tauro: ["Tauro", "♉", "20 abr – 20 may"],
  geminis: ["Géminis", "♊", "21 may – 20 jun"],
  cancer: ["Cáncer", "♋", "21 jun – 22 jul"],
  leo: ["Leo", "♌", "23 jul – 22 ago"],
  virgo: ["Virgo", "♍", "23 ago – 22 sep"],
  libra: ["Libra", "♎", "23 sep – 22 oct"],
  escorpio: ["Escorpio", "♏", "23 oct – 21 nov"],
  sagitario: ["Sagitario", "♐", "22 nov – 21 dic"],
  capricornio: ["Capricornio", "♑", "22 dic – 19 ene"],
  acuario: ["Acuario", "♒", "20 ene – 18 feb"],
  piscis: ["Piscis", "♓", "19 feb – 20 mar"],
};
const SIGN_NAMES = Object.keys(SIGNS);
const H_AMOR = ["Una conversación sincera acerca a alguien especial.", "Hoy conviene escuchar más de lo que hablas.", "Un gesto pequeño vale más que mil promesas.", "Alguien del pasado podría escribirte.", "Es buen día para aclarar un malentendido.", "Tu carisma está en lo más alto.", "No fuerces lo que no fluye solo.", "El cariño llega por donde menos lo esperas."];
const H_DINERO = ["Evita compras impulsivas hoy.", "Una oportunidad extra podría aparecer.", "Revisa tus gastos fijos, hay ahorro escondido.", "Buen momento para planear a largo plazo.", "Un pago pendiente se resuelve pronto.", "Invierte en algo que mejore tus habilidades.", "Cuidado con prestar dinero sin acuerdo claro.", "Tu constancia empieza a dar frutos."];
const H_SALUD = ["Descansa más; tu cuerpo lo agradecerá.", "Toma más agua y estira las piernas.", "Un paseo corto despejará tu mente.", "Cuida tu postura frente a la pantalla.", "Hoy tu energía está por encima del promedio.", "Respira hondo antes de decidir.", "No te saltes comidas por andar de prisa.", "Desconectarte un rato te hará bien."];
const H_CONSEJO = ["Cierra un pendiente antes de abrir otro.", "Di que no sin culpa cuando haga falta.", "Confía en tu primera intuición.", "Pide ayuda: no tienes que poder con todo.", "Haz hoy lo que tu yo de mañana te agradecerá.", "Rodéate de quien suma.", "Prueba algo nuevo, aunque sea pequeño.", "La paciencia hoy será tu mejor aliada."];
const H_COLOR = ["rojo", "azul", "verde", "amarillo", "violeta", "blanco", "negro", "naranja", "turquesa", "plateado"];
function doZodiac(cmd) {
  const [name, emo, range] = SIGNS[cmd];
  const today = new Date().toISOString().slice(0, 10);
  const r = seeded(`${today}:${cmd}`);
  return (
    `${emo} *Horóscopo de ${name}* (${range})\n` +
    `📅 ${today}\n\n` +
    `💘 *Amor:* ${H_AMOR[r(H_AMOR.length)]}\n` +
    `💰 *Dinero:* ${H_DINERO[r(H_DINERO.length)]}\n` +
    `🩺 *Salud:* ${H_SALUD[r(H_SALUD.length)]}\n` +
    `💡 *Consejo:* ${H_CONSEJO[r(H_CONSEJO.length)]}\n\n` +
    `🍀 Número de la suerte: *${1 + r(99)}*\n` +
    `🎨 Color del día: *${H_COLOR[r(H_COLOR.length)]}*`
  );
}

// ───────────────────────── 5) hora en el mundo ─────────────────────────
const ZONES = {
  madrid: "Europe/Madrid", mexico: "America/Mexico_City", bogota: "America/Bogota", lima: "America/Lima",
  santiago: "America/Santiago", buenosaires: "America/Argentina/Buenos_Aires", caracas: "America/Caracas",
  lapaz: "America/La_Paz", montevideo: "America/Montevideo", quito: "America/Guayaquil", lahabana: "America/Havana",
  panama: "America/Panama", sanjose: "America/Costa_Rica", guatemala: "America/Guatemala",
  tegucigalpa: "America/Tegucigalpa", managua: "America/Managua", sansalvador: "America/El_Salvador",
  santodomingo: "America/Santo_Domingo", sanjuan: "America/Puerto_Rico", asuncion: "America/Asuncion",
  brasilia: "America/Sao_Paulo", newyork: "America/New_York", chicago: "America/Chicago", denver: "America/Denver",
  losangeles: "America/Los_Angeles", toronto: "America/Toronto", vancouver: "America/Vancouver",
  londres: "Europe/London", paris: "Europe/Paris", berlin: "Europe/Berlin", roma: "Europe/Rome",
  lisboa: "Europe/Lisbon", moscu: "Europe/Moscow", estambul: "Europe/Istanbul", dubai: "Asia/Dubai",
  mumbai: "Asia/Kolkata", bangkok: "Asia/Bangkok", pekin: "Asia/Shanghai", tokio: "Asia/Tokyo", seul: "Asia/Seoul",
  manila: "Asia/Manila", sidney: "Australia/Sydney", auckland: "Pacific/Auckland", elcairo: "Africa/Cairo",
  lagos: "Africa/Lagos", johannesburgo: "Africa/Johannesburg", honolulu: "Pacific/Honolulu", anchorage: "America/Anchorage",
};
const TIME_NAMES = Object.keys(ZONES).map((c) => `hora${c}`);
function doTime(cmd) {
  const city = cmd.slice(4);
  const tz = ZONES[city];
  const now = new Date();
  const f = new Intl.DateTimeFormat("es-ES", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  return `🕒 *Hora en ${city}*\n${f.format(now)}\n🌐 ${tz}`;
}

// ───────────────────────── 6) estilos de texto (unicode) ─────────────────────────
const UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LO = "abcdefghijklmnopqrstuvwxyz";
const DG = "0123456789";
function offsetMap(upStart, loStart, dgStart, exceptions = {}) {
  const m = {};
  for (let i = 0; i < 26; i++) {
    if (upStart != null) m[UP[i]] = String.fromCodePoint(upStart + i);
    if (loStart != null) m[LO[i]] = String.fromCodePoint(loStart + i);
  }
  if (dgStart != null) for (let i = 0; i < 10; i++) m[DG[i]] = String.fromCodePoint(dgStart + i);
  return Object.assign(m, exceptions);
}
function strMap(upper, lower) {
  const m = {};
  [...upper].forEach((c, i) => (m[UP[i]] = c));
  [...lower].forEach((c, i) => (m[LO[i]] = c));
  return m;
}
const STYLES = {
  bold: offsetMap(0x1d400, 0x1d41a, 0x1d7ce),
  italic: offsetMap(0x1d434, 0x1d44e, null, { h: "ℎ" }),
  bolditalic: offsetMap(0x1d468, 0x1d482, null),
  script: offsetMap(0x1d49c, 0x1d4b6, null, { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" }),
  boldscript: offsetMap(0x1d4d0, 0x1d4ea, null),
  fraktur: offsetMap(0x1d504, 0x1d51e, null, { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" }),
  boldfraktur: offsetMap(0x1d56c, 0x1d586, null),
  doublestruck: offsetMap(0x1d538, 0x1d552, 0x1d7d8, { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }),
  sans: offsetMap(0x1d5a0, 0x1d5ba, 0x1d7e2),
  sansbold: offsetMap(0x1d5d4, 0x1d5ee, 0x1d7ec),
  sansitalic: offsetMap(0x1d608, 0x1d622, null),
  sansbolditalic: offsetMap(0x1d63c, 0x1d656, null),
  mono: offsetMap(0x1d670, 0x1d68a, 0x1d7f6),
  circled: Object.assign(offsetMap(0x24b6, 0x24d0, null), { 0: "⓪", 1: "①", 2: "②", 3: "③", 4: "④", 5: "⑤", 6: "⑥", 7: "⑦", 8: "⑧", 9: "⑨" }),
  squared: Object.assign(offsetMap(0x1f130, null, null), Object.fromEntries([...LO].map((c, i) => [c, String.fromCodePoint(0x1f130 + i)]))),
  negcircled: Object.assign(offsetMap(0x1f150, null, null), Object.fromEntries([...LO].map((c, i) => [c, String.fromCodePoint(0x1f150 + i)]))),
  smallcaps: Object.assign(strMap("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ", "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ")),
  flip: strMap("∀ᗺƆᗡƎℲ⅁HIſ⋊˥WNOԀΌᴚS⊥∩ΛMX⅄Z", "ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz"),
};
const fullwidth = (s) => [...s].map((c) => { const k = c.codePointAt(0); return k >= 0x21 && k <= 0x7e ? String.fromCodePoint(k + 0xfee0) : c === " " ? "\u3000" : c; }).join("");
const STYLE_KEYS = [...Object.keys(STYLES), "fullwidth"];
const STYLE_NAMES = STYLE_KEYS.map((k) => `estilo${k}`);
function styleText(key, text) {
  if (key === "fullwidth") return fullwidth(text);
  const map = STYLES[key];
  const chars = [...text];
  const out = chars.map((c) => map[c] ?? map[c.toUpperCase()] ?? c);
  return (key === "flip" ? out.reverse() : out).join("");
}

// ───────────────────────── 7) transformaciones de texto ─────────────────────────
const words = (s) => String(s).split(/[\s_\-]+/).filter(Boolean);
const TEXT_OPS = {
  invertirtexto: (s) => [...s].reverse().join(""),
  espaciartexto: (s) => [...s].join(" "),
  camelcase: (s) => words(s).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join(""),
  snakecase: (s) => words(s).map((w) => w.toLowerCase()).join("_"),
  kebabcase: (s) => words(s).map((w) => w.toLowerCase()).join("-"),
  titlecase: (s) => words(s).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" "),
  alternarmayus: (s) => [...s].map((c, i) => (i % 2 ? c.toLowerCase() : c.toUpperCase())).join(""),
  sinvocales: (s) => s.replace(/[aeiouáéíóúü]/gi, ""),
  solovocales: (s) => (s.match(/[aeiouáéíóúü]/gi) || []).join(""),
  sinespacios: (s) => s.replace(/\s+/g, ""),
  sinacentos: (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  tachartexto: (s) => [...s].map((c) => (c === " " ? c : c + "\u0336")).join(""),
  subrayartexto: (s) => [...s].map((c) => (c === " " ? c : c + "\u0332")).join(""),
  contarpalabras: (s) => `📝 Palabras: *${words(s.replace(/[_-]/g, "a")).length}*`,
  contarletras: (s) => `🔤 Letras (sin espacios): *${s.replace(/\s+/g, "").length}*\n🔠 Caracteres totales: *${[...s].length}*`,
  contarvocales: (s) => `🅰️ Vocales: *${(s.match(/[aeiouáéíóúü]/gi) || []).length}*`,
  contarlineas: (s) => `📄 Líneas: *${s.split(/\r?\n/).length}*`,
  esfpalindromo: (s) => { const t = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, ""); return t && t === [...t].reverse().join("") ? "✅ Sí es un palíndromo." : "❌ No es un palíndromo."; },
  palabraslargas: (s) => { const w = words(s); return w.length ? `📏 Palabra más larga: *${w.reduce((a, b) => (b.length > a.length ? b : a))}*` : "Escribe un texto."; },
  repetirtexto: (s) => { const m = s.match(/^(\d{1,2})\s+([\s\S]+)$/); return m ? Array(Math.min(Number(m[1]), 20)).fill(m[2]).join(" ") : null; },
  ordenarpalabras: (s) => words(s).sort((a, b) => a.localeCompare(b, "es")).join(" "),
  mezclarpalabras: (s) => { const w = words(s); for (let i = w.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; } return w.join(" "); },
};
const TEXT_NAMES = Object.keys(TEXT_OPS);
function doText(cmd, text) {
  if (!text) return `Uso: *!${cmd} <texto>*`;
  const r = TEXT_OPS[cmd](text);
  if (r == null) return cmd === "repetirtexto" ? "Uso: *!repetirtexto <veces> <texto>*\nEjemplo: *!repetirtexto 3 hola*" : `Uso: *!${cmd} <texto>*`;
  return r;
}

// ───────────────────────── 8) matemáticas ─────────────────────────
const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
const toRoman = (n) => ROMAN.reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, "");
const fromRoman = (s) => { const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let t = 0; for (let i = 0; i < s.length; i++) { const a = v[s[i]], b = v[s[i + 1]] || 0; t += a < b ? -a : a; } return t; };
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const isPrime = (n) => { if (n < 2 || !Number.isInteger(n)) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
const nums = (a) => a.map(num);
const ok = (a) => a.length > 0 && a.every(Number.isFinite);
const MATH = {
  raizcuadrada: { n: 1, f: ([x]) => (x < 0 ? "No existe raíz real de un negativo." : `√${fmt(x)} = *${fmt(Math.sqrt(x))}*`) },
  cuadradode: { n: 1, f: ([x]) => `${fmt(x)}² = *${fmt(x * x)}*` },
  cubode: { n: 1, f: ([x]) => `${fmt(x)}³ = *${fmt(x ** 3)}*` },
  raizcubica: { n: 1, f: ([x]) => `∛${fmt(x)} = *${fmt(Math.cbrt(x))}*` },
  potenciade: { n: 2, f: ([a, b]) => `${fmt(a)}^${fmt(b)} = *${fmt(a ** b)}*` },
  factorialde: { n: 1, f: ([x]) => { if (!Number.isInteger(x) || x < 0 || x > 170) return "Usa un entero entre 0 y 170."; let r = 1n; for (let i = 2n; i <= BigInt(x); i++) r *= i; return `${x}! = *${r}*`; } },
  fibonaccide: { n: 1, f: ([x]) => { if (!Number.isInteger(x) || x < 0 || x > 1000) return "Usa un entero entre 0 y 1000."; let a = 0n, b = 1n; for (let i = 0; i < x; i++) [a, b] = [b, a + b]; return `Fibonacci(${x}) = *${a}*`; } },
  esprimo: { n: 1, f: ([x]) => (isPrime(x) ? `✅ *${x}* es primo.` : `❌ *${x}* no es primo.`) },
  divisoresde: { n: 1, f: ([x]) => { if (!Number.isInteger(x) || x < 1 || x > 1e9) return "Usa un entero entre 1 y 1.000.000.000."; const d = []; for (let i = 1; i * i <= x; i++) if (x % i === 0) { d.push(i); if (i !== x / i) d.push(x / i); } d.sort((a, b) => a - b); return `Divisores de ${x} (${d.length}): ${d.slice(0, 60).join(", ")}${d.length > 60 ? "…" : ""}`; } },
  mcdde: { n: 2, f: ([a, b]) => `MCD(${fmt(a)}, ${fmt(b)}) = *${gcd(a, b)}*` },
  mcmde: { n: 2, f: ([a, b]) => `MCM(${fmt(a)}, ${fmt(b)}) = *${Math.abs(a * b) / (gcd(a, b) || 1)}*` },
  porcentajede: { n: 2, f: ([p, x]) => `${fmt(p)}% de ${fmt(x)} = *${fmt((p / 100) * x)}*` },
  aplicardescuento: { n: 2, f: ([x, p]) => `💸 Precio: ${fmt(x)} − ${fmt(p)}% = *${fmt(x * (1 - p / 100))}* (ahorras ${fmt((x * p) / 100)})` },
  calcularpropina: { n: 2, f: ([x, p]) => `🍽️ Cuenta ${fmt(x)} + propina ${fmt(p)}% (${fmt((x * p) / 100)}) = *${fmt(x * (1 + p / 100))}*` },
  promediode: { n: 0, f: (a) => `Promedio: *${fmt(a.reduce((x, y) => x + y, 0) / a.length)}*` },
  medianade: { n: 0, f: (a) => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return `Mediana: *${fmt(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2)}*`; } },
  maximode: { n: 0, f: (a) => `Máximo: *${fmt(Math.max(...a))}*` },
  minimode: { n: 0, f: (a) => `Mínimo: *${fmt(Math.min(...a))}*` },
  sumatoria: { n: 0, f: (a) => `Suma: *${fmt(a.reduce((x, y) => x + y, 0))}*` },
  productoria: { n: 0, f: (a) => `Producto: *${fmt(a.reduce((x, y) => x * y, 1))}*` },
  hipotenusa: { n: 2, f: ([a, b]) => `Hipotenusa = √(${fmt(a)}² + ${fmt(b)}²) = *${fmt(Math.hypot(a, b))}*` },
  areacirculo: { n: 1, f: ([r]) => `⭕ Área del círculo (r=${fmt(r)}) = *${fmt(Math.PI * r * r)}*` },
  perimetrocirculo: { n: 1, f: ([r]) => `⭕ Perímetro del círculo (r=${fmt(r)}) = *${fmt(2 * Math.PI * r)}*` },
  areacuadrado: { n: 1, f: ([l]) => `⬜ Área del cuadrado (lado=${fmt(l)}) = *${fmt(l * l)}*` },
  arearectangulo: { n: 2, f: ([b, h]) => `▭ Área del rectángulo = *${fmt(b * h)}*` },
  areatriangulo: { n: 2, f: ([b, h]) => `🔺 Área del triángulo = *${fmt((b * h) / 2)}*` },
  volumenesfera: { n: 1, f: ([r]) => `🔮 Volumen de la esfera (r=${fmt(r)}) = *${fmt((4 / 3) * Math.PI * r ** 3)}*` },
  volumencubo: { n: 1, f: ([l]) => `🧊 Volumen del cubo (lado=${fmt(l)}) = *${fmt(l ** 3)}*` },
  volumencilindro: { n: 2, f: ([r, h]) => `🥫 Volumen del cilindro = *${fmt(Math.PI * r * r * h)}*` },
  grados2rad: { n: 1, f: ([g]) => `${fmt(g)}° = *${fmt((g * Math.PI) / 180)} rad*` },
  rad2grados: { n: 1, f: ([r]) => `${fmt(r)} rad = *${fmt((r * 180) / Math.PI)}°*` },
  logaritmode: { n: 1, f: ([x]) => (x <= 0 ? "Usa un número mayor que 0." : `log₁₀(${fmt(x)}) = *${fmt(Math.log10(x))}*\nln(${fmt(x)}) = *${fmt(Math.log(x))}*`) },
  seno: { n: 1, f: ([g]) => `sen(${fmt(g)}°) = *${fmt(Math.sin((g * Math.PI) / 180))}*` },
  coseno: { n: 1, f: ([g]) => `cos(${fmt(g)}°) = *${fmt(Math.cos((g * Math.PI) / 180))}*` },
  tangente: { n: 1, f: ([g]) => `tan(${fmt(g)}°) = *${fmt(Math.tan((g * Math.PI) / 180))}*` },
};
const MATH_NAMES = Object.keys(MATH);
function doMath(cmd, args) {
  const spec = MATH[cmd];
  const a = nums(args);
  if (!ok(a) || (spec.n && a.length < spec.n)) {
    return spec.n ? `Uso: *!${cmd}* seguido de ${spec.n} número${spec.n > 1 ? "s" : ""}.\nEjemplo: *!${cmd} ${Array.from({ length: spec.n }, (_, i) => i + 3).join(" ")}*` : `Uso: *!${cmd} 4 8 15 16*`;
  }
  return spec.f(spec.n ? a.slice(0, spec.n) : a);
}
function doRoman(cmd, args) {
  const raw = String(args[0] || "").trim();
  if (cmd === "aromano") {
    const n = Math.floor(num(raw));
    if (!(n >= 1 && n <= 3999)) return "Uso: *!aromano <1-3999>*";
    return `🏛️ ${n} = *${toRoman(n)}*`;
  }
  if (!/^[IVXLCDM]+$/i.test(raw)) return "Uso: *!deromano <XIV>*";
  const up = raw.toUpperCase();
  const n = fromRoman(up);
  return toRoman(n) === up ? `🏛️ ${up} = *${n}*` : "Número romano no válido.";
}

// ───────────────────────── 9) codificación / hash / utilidades ─────────────────────────
const MORSE = { a: ".-", b: "-...", c: "-.-.", d: "-..", e: ".", f: "..-.", g: "--.", h: "....", i: "..", j: ".---", k: "-.-", l: ".-..", m: "--", n: "-.", o: "---", p: ".--.", q: "--.-", r: ".-.", s: "...", t: "-", u: "..-", v: "...-", w: ".--", x: "-..-", y: "-.--", z: "--..", 0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----." };
const MORSE_INV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const hash = (alg) => (s) => crypto.createHash(alg).update(s).digest("hex");
const UTIL = {
  hashmd5: { t: true, f: hash("md5") },
  hashsha1: { t: true, f: hash("sha1") },
  hashsha256: { t: true, f: hash("sha256") },
  hashsha512: { t: true, f: hash("sha512") },
  base64codificar: { t: true, f: (s) => Buffer.from(s, "utf8").toString("base64") },
  base64decodificar: { t: true, f: (s) => { const r = Buffer.from(s, "base64").toString("utf8"); return /^[\x00-\x08\x0e-\x1f]/.test(r) || !r ? "Base64 no válido." : r; } },
  hexcodificar: { t: true, f: (s) => Buffer.from(s, "utf8").toString("hex") },
  hexdecodificar: { t: true, f: (s) => (/^([0-9a-f]{2})+$/i.test(s.replace(/\s/g, "")) ? Buffer.from(s.replace(/\s/g, ""), "hex").toString("utf8") : "Hex no válido.") },
  urlcodificar: { t: true, f: (s) => encodeURIComponent(s) },
  urldecodificar: { t: true, f: (s) => { try { return decodeURIComponent(s); } catch { return "URL codificada no válida."; } } },
  rotatrece: { t: true, f: (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= "Z" ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26)) },
  atextomorse: { t: true, f: (s) => [...s.toLowerCase()].map((c) => (c === " " ? "/" : MORSE[c] || "")).filter(Boolean).join(" ") },
  demorsetexto: { t: true, f: (s) => s.trim().split(/\s+/).map((c) => (c === "/" ? " " : MORSE_INV[c] || "?")).join("") },
  atextobinario: { t: true, f: (s) => [...Buffer.from(s, "utf8")].map((b) => b.toString(2).padStart(8, "0")).join(" ") },
  debinariotexto: { t: true, f: (s) => (/^[01\s]+$/.test(s) ? Buffer.from(s.trim().split(/\s+/).map((b) => parseInt(b, 2))).toString("utf8") : "Binario no válido.") },
  generaruuid: { t: false, f: () => crypto.randomUUID() },
  generarclave: { t: false, f: (s) => { const n = Math.min(64, Math.max(6, Math.floor(num(s)) || 16)); const set = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*?"; return Array.from(crypto.randomBytes(n), (b) => set[b % set.length]).join(""); } },
  numeroaleatorio: { t: false, f: (s) => { const [a, b] = s.split(/\s+/).map(num); const lo = Number.isFinite(a) ? Math.min(a, Number.isFinite(b) ? b : 100) : 1; const hi = Number.isFinite(a) ? Math.max(a, Number.isFinite(b) ? b : 100) : 100; return `🎯 *${Math.floor(Math.random() * (Math.floor(hi) - Math.ceil(lo) + 1)) + Math.ceil(lo)}* (entre ${Math.ceil(lo)} y ${Math.floor(hi)})`; } },
  colorhex: { t: false, f: (s) => { const m = String(s).trim().replace(/^#/, ""); if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(m)) return "Uso: *!colorhex #ff8800*"; const h = m.length === 3 ? [...m].map((c) => c + c).join("") : m; const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); return `🎨 *#${h.toUpperCase()}*\nRGB: ${r}, ${g}, ${b}`; } },
  colorrgb: { t: false, f: (s) => { const v = s.split(/[\s,]+/).map(num); if (v.length < 3 || v.slice(0, 3).some((x) => !(x >= 0 && x <= 255))) return "Uso: *!colorrgb 255 136 0*"; return `🎨 RGB ${v.slice(0, 3).join(", ")} = *#${v.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase()}*`; } },
};
const UTIL_NAMES = Object.keys(UTIL);
function doUtil(cmd, args, text) {
  const u = UTIL[cmd];
  if (u.t && !text) return `Uso: *!${cmd} <texto>*`;
  return u.f(text);
}

// ───────────────────────── despachador ─────────────────────────
const NAMES = {
  conv: CONV_NAMES,
  base: BASE_NAMES,
  dice: DICE_NAMES,
  zodiac: SIGN_NAMES,
  time: TIME_NAMES,
  style: STYLE_NAMES,
  text: TEXT_NAMES,
  math: [...MATH_NAMES, "aromano", "deromano"],
  util: UTIL_NAMES,
};

function run(ctx) {
  const cmd = String(ctx.command || "").toLowerCase();
  const args = ctx.args || [];
  const text = (ctx.text != null ? ctx.text : args.join(" ")).trim();
  let out;
  if (CONV_TABLE[cmd] || TEMP[cmd]) out = doConvert(cmd, args);
  else if (BASE_NAMES.includes(cmd)) out = doBase(cmd, args);
  else if (DICE_NAMES.includes(cmd)) out = doDice(cmd, args);
  else if (SIGNS[cmd]) out = doZodiac(cmd);
  else if (ZONES[cmd.slice(4)] && cmd.startsWith("hora")) out = doTime(cmd);
  else if (cmd.startsWith("estilo") && STYLE_KEYS.includes(cmd.slice(6))) out = text ? styleText(cmd.slice(6), text) : `Uso: *!${cmd} <texto>*`;
  else if (TEXT_OPS[cmd]) out = doText(cmd, text);
  else if (cmd === "aromano" || cmd === "deromano") out = doRoman(cmd, args);
  else if (MATH[cmd]) out = doMath(cmd, args);
  else if (UTIL[cmd]) out = doUtil(cmd, args, text);
  else return false;
  return ctx.reply({ text: String(out) });
}

module.exports = { run, NAMES };
