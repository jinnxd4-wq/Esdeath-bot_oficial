/**
 * lib/aiIntents.js
 * Intenciones en lenguaje natural que se resuelven LOCALMENTE (sin gastar IA ni fallar por red):
 *   conversión de unidades y divisas, hora por ciudad, horóscopo, traducir, acortar link,
 *   QR, saldo, perfil, tops, juegos, chiste/frase/meme y stickers.
 *
 * extraIntent(texto) → { action:"command", cmd, args, say:"" } | null
 * Se consulta ANTES del filtro de "pregunta informativa" para que órdenes como
 * "como se dice gracias en japones" o "cuanto es 10 km en millas" no se pierdan.
 */

const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const act = (cmd, args = "") => ({ action: "command", cmd, args: String(args || "").trim(), say: "" });

// ── Conjuntos de comandos reales (para no inventar nombres) ─────────────────────────
let _conv = null;
let _extra = null;
function convNames() {
  if (_conv) return _conv;
  try { _conv = new Set(require("../plugins/extraConv").name); } catch (_) { _conv = new Set(); }
  return _conv;
}
function extraNames() {
  if (_extra) return _extra;
  try {
    const N = require("./extraPack").NAMES || [];
    const list = Array.isArray(N) ? N : Object.values(N).flat(Infinity);
    _extra = new Set(list.filter((x) => typeof x === "string"));
  } catch (_) { _extra = new Set(); }
  // Respaldo: nombres declarados por el plugin de diversión (incluye horaX y signos)
  try { for (const n of require("../plugins/extraFun").name || []) _extra.add(n); } catch (_) {}
  return _extra;
}

// ── Unidades ────────────────────────────────────────────────────────────────────────
const UNIT_WORDS = [
  ["kmh", "km/h|kmh|kilometros? por hora"],
  ["mph", "mph|millas? por hora"],
  ["ms", "m/s|metros? por segundo"],
  ["kn", "nudos?"],
  ["km", "kilometros?|kms?"],
  ["cm", "centimetros?|cms?"],
  ["mm", "milimetros?|mms?"],
  ["mi", "millas?|mi"],
  ["yd", "yardas?|yd"],
  ["ft", "pies|pie|ft"],
  ["in", "pulgadas?|pulg"],
  ["m", "metros?|mts?|m"],
  ["kg", "kilogramos?|kilos?|kgs?"],
  ["mg", "miligramos?|mg"],
  ["g", "gramos?|gr|g"],
  ["lb", "libras?|lbs?"],
  ["oz", "onzas?|oz"],
  ["t", "toneladas?"],
  ["ml", "mililitros?|ml"],
  ["gal", "galon(?:es)?|gal"],
  ["cup", "tazas?|cups?"],
  ["l", "litros?|lts?|l"],
  ["tb", "terabytes?|tb"],
  ["gb", "gigabytes?|gigas?|gb"],
  ["mb", "megabytes?|megas?|mb"],
  ["kb", "kilobytes?|kb"],
  ["byte", "bytes?"],
  ["sem", "semanas?"],
  ["min", "minutos?|mins?"],
  ["s", "segundos?|segs?|s"],
  ["h", "horas?|hrs?|h"],
  ["d", "dias?"],
  ["c", "grados? celsius|grados? centigrados?|celsius|centigrados?|°\\s?c|grados? c"],
  ["f", "grados? fahrenheit|grados? farenheit|fahrenheit|farenheit|°\\s?f|grados? f"],
  ["k", "grados? kelvin|kelvin|°\\s?k"],
];
const UNIT_ALT = UNIT_WORDS.map(([, w]) => w).join("|");
const UNIT_RES = UNIT_WORDS.map(([code, w]) => [code, new RegExp("^(?:" + w + ")$")]);

function unitCode(word) {
  const w = norm(word);
  for (const [code, re] of UNIT_RES) if (re.test(w)) return code;
  return null;
}

const NUM = "(-?\\d+(?:[.,]\\d+)?)";
const CONV_RE = new RegExp(
  "^(?:(?:cuant[oa]s?\\s+(?:es|son|seria|equivale[n]?)|a\\s+cuanto\\s+equivale[n]?|convierte(?:me)?|pasa(?:me)?|transforma(?:me)?|cambia(?:me)?)\\s+)?" +
    NUM + "\\s*((?:" + UNIT_ALT + "))\\s+(?:a|en|to|->)\\s+((?:" + UNIT_ALT + "))\\s*\\??$"
);

function unitConversion(t) {
  const m = t.match(CONV_RE);
  if (!m) return null;
  const a = unitCode(m[2]);
  const b = unitCode(m[3]);
  if (!a || !b || a === b) return null;
  const cmd = a + "2" + b;
  if (!convNames().has(cmd)) return null;
  return act(cmd, m[1].replace(",", "."));
}

// ── Divisas ─────────────────────────────────────────────────────────────────────────
const CUR_WORDS = [
  ["USD", "dolar(?:es)?(?:\\s+americanos?|\\s+estadounidenses?)?|usd"],
  ["EUR", "euros?|eur"],
  ["PEN", "soles?|pen|nuevos soles"],
  ["MXN", "pesos? mexicanos?|mxn"],
  ["COP", "pesos? colombianos?|cop"],
  ["ARS", "pesos? argentinos?|ars"],
  ["CLP", "pesos? chilenos?|clp"],
  ["CUP", "pesos? cubanos?|cup"],
  ["DOP", "pesos? dominicanos?|dop"],
  ["UYU", "pesos? uruguayos?|uyu"],
  ["BRL", "reales? brasilenos?|reales?|brl"],
  ["JPY", "yenes?|yen|jpy"],
  ["GBP", "libras? esterlinas?|gbp"],
  ["CAD", "dolares? canadienses?|cad"],
  ["BOB", "bolivianos?|bob"],
  ["VES", "bolivares?|ves"],
  ["PYG", "guaranies?|pyg"],
  ["GTQ", "quetzales?|gtq"],
  ["CRC", "colones|crc"],
  ["HNL", "lempiras?|hnl"],
  ["NIO", "cordobas?|nio"],
];
// Se prueban primero las frases largas ("dolares canadienses" antes que "dolares")
const CUR_SORTED = [...CUR_WORDS].sort((a, b) => b[1].length - a[1].length);
const CUR_ALT = CUR_SORTED.map(([, w]) => w).join("|");
const CUR_RES = CUR_SORTED.map(([code, w]) => [code, new RegExp("^(?:" + w + ")$")]);

function curCode(word) {
  const w = norm(word);
  for (const [code, re] of CUR_RES) if (re.test(w)) return code;
  return null;
}

const CUR_CONV_RE = new RegExp(
  "^(?:(?:cuant[oa]s?\\s+(?:es|son|equivale[n]?)|a\\s+cuanto\\s+equivale[n]?|convierte(?:me)?|pasa(?:me)?|cambia(?:me)?)\\s+)?" +
    "(?:" + NUM + "\\s*)?((?:" + CUR_ALT + "))\\s+(?:a|en|to)\\s+((?:" + CUR_ALT + "))\\s*\\??$"
);
const CUR_PRICE_RE = new RegExp(
  "^(?:a\\s+cuanto\\s+(?:esta|cotiza|se\\s+cotiza)|cuanto\\s+(?:vale|cuesta|esta)|precio\\s+d(?:el|e\\s+la)|cotizacion\\s+d(?:el|e\\s+la))\\s+(?:el\\s+|la\\s+|los\\s+|las\\s+)?" +
    "((?:" + CUR_ALT + "))\\s+(?:en|a|respecto\\s+a)\\s+((?:" + CUR_ALT + "))\\s*\\??$"
);

function currencyConversion(t) {
  let m = t.match(CUR_CONV_RE);
  if (m) {
    const a = curCode(m[2]);
    const b = curCode(m[3]);
    if (a && b && a !== b) return act("cambio", `${m[1] ? m[1].replace(",", ".") : 1} ${a} ${b}`);
  }
  m = t.match(CUR_PRICE_RE);
  if (m) {
    const a = curCode(m[1]);
    const b = curCode(m[2]);
    if (a && b && a !== b) return act("cambio", `1 ${a} ${b}`);
  }
  return null;
}

// ── Hora por ciudad / país ──────────────────────────────────────────────────────────
const CITY_ALIAS = {
  cdmx: "mexico", mexicodf: "mexico", ciudaddemexico: "mexico", df: "mexico",
  nuevayork: "newyork", ny: "newyork", nuevayor: "newyork", eeuu: "newyork", usa: "newyork", estadosunidos: "newyork",
  tokyo: "tokio", japon: "tokio", london: "londres", inglaterra: "londres", reinounido: "londres", uk: "londres",
  moscow: "moscu", rusia: "moscu", beijing: "pekin", china: "pekin", seoul: "seul", corea: "seul", coreadelsur: "seul",
  sydney: "sidney", australia: "sidney", cairo: "elcairo", egipto: "elcairo", havana: "lahabana", habana: "lahabana", cuba: "lahabana",
  saopaulo: "brasilia", sanpablo: "brasilia", brasil: "brasilia", peru: "lima", colombia: "bogota", argentina: "buenosaires",
  chile: "santiago", espana: "madrid", venezuela: "caracas", ecuador: "quito", bolivia: "lapaz", uruguay: "montevideo",
  paraguay: "asuncion", italia: "roma", alemania: "berlin", francia: "paris", portugal: "lisboa", turquia: "estambul",
  india: "mumbai", tailandia: "bangkok", filipinas: "manila", canada: "toronto", sudafrica: "johannesburgo", nigeria: "lagos",
  hawai: "honolulu", alaska: "anchorage", nuevazelanda: "auckland", emiratos: "dubai", puertorico: "sanjuan",
  republicadominicana: "santodomingo", costarica: "sanjose", elsalvador: "sansalvador", honduras: "tegucigalpa",
};
const HORA_RE = /^(?:(?:dime|dame|cual es|me dices)\s+la\s+hora|que\s+horas?\s+(?:es|son)|hora(?:\s+actual)?)\s+(?:en|de)\s+(?:la\s+ciudad\s+de\s+|el\s+pais\s+de\s+)?([a-z ]{2,30}?)\s*\??$/;

function cityTime(t) {
  const m = t.match(HORA_RE);
  if (!m) return null;
  const key0 = m[1].replace(/\s+/g, "");
  const key = CITY_ALIAS[key0] || key0;
  const cmd = "hora" + key;
  if (extraNames().has(cmd)) return act(cmd);
  return null;
}

// ── Horóscopo ───────────────────────────────────────────────────────────────────────
const SIGNS = "aries|tauro|geminis|cancer|leo|virgo|libra|escorpio|escorpion|sagitario|capricornio|acuario|piscis";
const HORO_RE = new RegExp(
  "(?:horoscopo|signo|prediccion)\\s+(?:de\\s+|para\\s+)?(" + SIGNS + ")\\b|mi\\s+(?:horoscopo|signo)\\s+(?:es\\s+|de\\s+)?(" + SIGNS + ")\\b"
);
function horoscope(t) {
  const m = t.match(HORO_RE);
  if (!m) return null;
  let s = m[1] || m[2];
  if (s === "escorpion") s = "escorpio";
  return act("horoscopo", s);
}

// ── Traducción ──────────────────────────────────────────────────────────────────────
const LANGS = {
  ingles: "en", english: "en", frances: "fr", aleman: "de", italiano: "it", portugues: "pt", japones: "ja",
  chino: "zh", coreano: "ko", ruso: "ru", arabe: "ar", espanol: "es", castellano: "es", catalan: "ca",
  hindi: "hi", turco: "tr", holandes: "nl", polaco: "pl", sueco: "sv", griego: "el", latin: "la", hebreo: "he",
};
const langCode = (w) => LANGS[norm(w)] || null;
const W = "[a-záéíóúñA-ZÁÉÍÓÚÑ]+";

function translation(raw) {
  let m = raw.match(new RegExp("^\\s*(?:por favor\\s+)?traduce(?:me|lo|la)?\\s+(?:esto\\s+|eso\\s+|esta frase\\s+|el siguiente texto\\s+)?(?:al|a|en)\\s+(" + W + ")\\s*[:,\\-–]?\\s*([\\s\\S]*)$", "i"));
  if (m && langCode(m[1])) return act("translate", `${langCode(m[1])} ${m[2]}`);
  m = raw.match(new RegExp("^\\s*(?:por favor\\s+)?traduce(?:me)?\\s+([\\s\\S]+?)\\s+(?:al|a|en)\\s+(" + W + ")\\s*$", "i"));
  if (m && langCode(m[2])) return act("translate", `${langCode(m[2])} ${m[1]}`);
  m = raw.match(new RegExp("^\\s*c[oó]mo\\s+se\\s+dice\\s+([\\s\\S]+?)\\s+en\\s+(" + W + ")\\s*\\??\\s*$", "i"));
  if (m && langCode(m[2])) return act("translate", `${langCode(m[2])} ${m[1]}`);
  return null;
}

// ── Utilidades varias ───────────────────────────────────────────────────────────────
function shortLink(raw) {
  const m = raw.match(/(?:acorta(?:me|lo)?|recorta(?:me)?|shorten)\s+(?:este\s+|el\s+|ese\s+)?(?:link|enlace|url)?\s*(https?:\/\/\S+)/i);
  return m ? act("acortar", m[1].replace(/[)\]>.,;]+$/, "")) : null;
}

function qrCode(raw) {
  const m = raw.match(/^\s*(?:gen[eé]ra(?:me)?|haz(?:me)?|hace(?:me)?|crea(?:me)?|dame|quiero|necesito)\s+(?:un\s+)?(?:c[oó]digo\s+)?qr\s+(?:de\s+|para\s+|con\s+)?([\s\S]{1,300})$/i);
  return m ? act("qr", m[1].trim()) : null;
}

// ── Economía / perfil / tops ────────────────────────────────────────────────────────
function account(t) {
  if (/^(?:(?:ver|muestrame|mostrar|dime|dame|revisa)\s+)?(?:mi\s+)?(?:saldo|balance|billetera|cartera)$/.test(t) ||
      /^cuant[oa]s?\s+(?:dinero|plata|monedas|coins|saldo)\s+(?:tengo|me\s+queda(?:n)?)\??$/.test(t)) {
    return act("balance");
  }
  if (/^(?:(?:ver|muestrame|mostrar|dime|dame|abre)\s+)?mi\s+perfil$/.test(t)) return act("profile");
  if (/^(?:(?:ver|muestrame|dime|dame)\s+)?(?:el\s+)?(?:top|ranking|clasificacion)\s+(?:de\s+)?(?:nivel(?:es)?|xp|experiencia)$/.test(t) ||
      /^quien\s+tiene\s+mas\s+(?:nivel|xp)\??$/.test(t)) {
    return act("toplevel");
  }
  if (/^(?:(?:ver|muestrame|dime|dame)\s+)?(?:el\s+)?(?:top|ranking|clasificacion)\s+(?:de\s+)?(?:dinero|ricos|plata|monedas|economia)$/.test(t) ||
      /^(?:quienes\s+son\s+)?los\s+mas\s+ricos$/.test(t)) {
    return act("ranking");
  }
  return null;
}

// ── Juegos y diversión ──────────────────────────────────────────────────────────────
const PLAY_V = "(?:jugar|juega|jugamos|juguemos|vamos\\s+a\\s+jugar|quiero\\s+jugar|quiero\\s+probar|iniciar|inicia|empieza|empezar)";
function funStuff(t) {
  if (new RegExp("^" + PLAY_V + "\\s+(?:a\\s+|al\\s+)?(?:el\\s+)?ahorcado$").test(t)) return act("ahorcado");
  if (new RegExp("^" + PLAY_V + "\\s+(?:a\\s+|al\\s+)?(?:piedra[, ]+papel(?:\\s+o)?\\s+tijeras?|ppt)$").test(t)) return act("ppt");
  if (/^(?:cuentame|cuenta|dime|dame|mandame|quiero|ponme|echame)\s+(?:un\s+|otro\s+)chiste(?:\s+\w+){0,2}$/.test(t) || /^(?:un|otro)\s+chiste$/.test(t)) return act("chiste");
  if (/^(?:(?:dame|dime|mandame|quiero|ponme)\s+)?una\s+frase(?:\s+\w+){0,3}$/.test(t)) return act("frase");
  if (/^(?:(?:dame|dime|mandame|envia(?:me)?|quiero|ponme)\s+)?(?:un|otro)\s+meme$/.test(t)) return act("meme");
  return null;
}

// ── Grupo (abrir/cerrar) y hora simple ──────────────────────────────────────────────
// Los comandos close/open comprueban solos que quien pide sea admin y que el bot sea admin.
function groupControl(t) {
  const PRE = "(?:(?:por\\s+favor|porfa|pf)\\s+)?";
  if (new RegExp("^" + PRE + "(?:cierra|cerrar|cierralo|cierren|cerremos)\\s+(?:el\\s+|este\\s+)?grupo$").test(t)) return act("close");
  if (new RegExp("^" + PRE + "(?:abre|abrir|abrelo|abran|abramos)\\s+(?:el\\s+|este\\s+)?grupo$").test(t)) return act("open");
  return null;
}
function plainTime(t) {
  if (/^(?:(?:dime|dame|me\s+dices)\s+la\s+hora|que\s+hora\s+es|la\s+hora)$/.test(t)) return act("hora");
  return null;
}

// ── Stickers (formas que faltaban) ──────────────────────────────────────────────────
function stickers(t) {
  if (/^(?:(?:por\s+favor|porfa)\s+)?(?:quiero|dame|necesito)\s+(?:un\s+)?sticker$/.test(t)) return act("sticker");
  if (/^(?:convierte|transforma|vuelve|pasa)(?:me)?\s+(?:esto|eso|la\s+foto|la\s+imagen|el\s+video|el\s+gif)\s+(?:en|a)\s+(?:un\s+)?sticker$/.test(t)) return act("sticker");
  return null;
}


// ── v2.6.186 · Router determinista por grupos (examen amplio de frases) ──
// Lo que se puede decidir sin modelo NO va al modelo: conteos, versión,
// reto/verdad, menú, perfil, tagall, robar, pagar, conecta4. Así la IA
// (Alyacore/FreeLLMAPI) solo razona lo abierto y no inventa cifras.
function deterministic(t) {
  // v2.6.191 · «subs» + comunidad = comunidad (captura de Jinn: «cuántos
  // subs hay en la comunidad en total» ejecutó sublist 30/220). La
  // comunidad manda sobre «subs»; «subs» a secas sigue siendo sublist.
  if (/\bcomunidad\b/.test(t) &&
      (/\b(?:subs?|sub-?bots?|usuarios?|miembros?|personas?|seguidores?|gente)\b/.test(t) ||
       /^(?:cuantos?|cuantas?)\b/.test(t))) return act("comunidad");
  // v2.6.191 · Confusiones parecidas auditadas: canal/premium/online.
  if (/\bcanal\b/.test(t) && /\bseguidores?\b/.test(t)) return act("comunidad");
  if (/\bmi\s+premium\b/.test(t) || /\bsoy\s+premium\b/.test(t) ||
      /cuantos?\s+dias?\s+(?:de\s+)?premium\s+me\s+quedan/.test(t)) return act("mipremium");
  if (/\bpremium\b/.test(t) && /\b(?:subs?|sub-?bots?)\b/.test(t)) return act("listprem");
  if (/^(?:cuantos?|cuantas?)\s+(?:usuarios?\s+)?premium\b/.test(t) ||
      /^(?:dime|muestrame|ver)\s+(?:los\s+)?premium$/.test(t)) return act("premstats");
  if (/^(?:cuantos?|cuantas?)\s+(?:sub-?bots?|subs?|subbots?)\b/.test(t) ||
      /^(?:dime|muestrame|ver|lista(?:me)?)\s+(?:los\s+)?(?:sub-?bots?|subs?)\b/.test(t) ||
      /^(?:sub-?bots?|subs?)\s+(?:conectados?|online|activos?)\??$/.test(t) ||
      /^(?:cuantos?|cuantas?)\s+(?:subs?|sub-?bots?)\s+(?:estan\s+|hay\s+)?(?:online|conectados?|activos?)\b/.test(t)) return act("sublist");
  if (/cuantos?\s+(?:usuarios?|miembros?|personas?|seguidores?)\s+(?:tiene|hay en|de)\s+(?:la\s+)?comunidad/.test(t) ||
      /^(?:usuarios?|miembros?)\s+(?:de\s+)?(?:la\s+)?comunidad\??$/.test(t)) return act("comunidad");
  if (/^(?:que|cual)\s+(?:es\s+)?(?:tu\s+|la\s+)?version\b/.test(t) ||
      /^(?:dime|muestrame)\s+(?:tu\s+|la\s+)?version$/.test(t) || /^version\??$/.test(t)) return act("version");
  if (/^(?:elijo|quiero|dame|ponme|toca)\s+(?:el\s+)?reto$/.test(t) || /^reto$/.test(t)) return act("reto");
  if (/^(?:elijo|quiero|dame|ponme|toca)\s+(?:la\s+)?verdad$/.test(t)) return act("verdad");
  if (/^(?:pon|muestrame|muestra|abre|dame|ver|quiero ver)\s+(?:el\s+)?menu$/.test(t)) return act("menu");
  if (/^(?:quiero\s+ver|ver|muestrame|muestra|dime|dame|abre)\s+mi\s+perfil$/.test(t)) return act("profile");
  if (/^(?:etiqueta|menciona|taggea)\s+a\s+todos$/.test(t) || /^todos\s+etiquetados$/.test(t)) return act("tagall");
  if (/^(?:roba(?:le)?|robar)\s+(?:a\s+)?.+/.test(t)) return act("steal");
  let m = t.match(/^(?:transfiere|paga(?:le)?|dale|envia(?:le)?|manda(?:le)?)\s+(\d[\d.,]*)\s+(?:coins?\s+)?a\s+.+/);
  if (m) return act("pay", m[1].replace(/[.,]/g, ""));
  if (new RegExp("^" + PLAY_V + "\\s+(?:a\\s+|al\\s+)?(?:el\\s+)?conecta\\s*4$").test(t) ||
      /^conecta\s*4$/.test(t)) return act("conecta4");
  return null;
}

/**
 * @param {string} text  mensaje del usuario (ya sin el nombre del bot)
 */
function extraIntent(text) {
  const raw = String(text || "").trim();
  if (!raw || raw.length > 600) return null;
  const t = norm(raw).replace(/[¿¡!]+/g, "").replace(/\s*[.]+$/, "");

  return (
    (()=>{try{return require("./capabilityLearner").match(raw);}catch{return null;}})() ||
    deterministic(t) ||
    unitConversion(t) ||
    currencyConversion(t) ||
    cityTime(t) ||
    horoscope(t) ||
    translation(raw) ||
    shortLink(raw) ||
    qrCode(raw) ||
    account(t) ||
    funStuff(t) ||
    groupControl(t) ||
    plainTime(t) ||
    stickers(t) ||
    null
  );
}

module.exports = { extraIntent, __test: { unitConversion, currencyConversion, cityTime, horoscope, translation } };
