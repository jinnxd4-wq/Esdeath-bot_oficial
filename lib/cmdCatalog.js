/**
 * lib/cmdCatalog.js  (v9)
 * Catálogo de TODOS los comandos del bot, construido automáticamente leyendo el código:
 *
 *  1) El menú de main.js:        ▸ `!warn`, `!advertir` `<mention> [razón]` ➜ Advierte a un usuario.
 *  2) Las reacciones anime:      REACTION_COMMANDS (hug, kiss, slap…) con su texto y si piden @mención.
 *  3) CADA bloque `case "x":` del switch de main.js: uso ("Usa: !x <arg>"), comentario previo,
 *     nombre del handler y REQUISITOS (solo grupos, admin, owner, @mención/mensaje citado, media).
 *  4) Los plugins (plugins/*.js): nombres + comentario de cabecera.
 *  5) Cualquier otro comando que el bot reporte en runtime (global.__esdeathListCommands).
 *
 * Antes solo ~35% de los comandos tenía descripción; la IA no podía elegir bien el resto.
 *
 * Sirve para:
 *  - resolver "esdeath <comando> args" directamente (nombre o alias),
 *  - recuperar los comandos más probables para una frase en lenguaje natural
 *    (con uso y requisitos) y pasárselos a la IA como candidatos,
 *  - sugerir el comando correcto cuando la IA se inventa un nombre.
 */

const fs = require("fs");
const path = require("path");

let CATALOG = null; // [{ name, names:[...], usage, desc, flags, source, tokens:Set }]
let BY_NAME = null; // Map nombre/alias -> entry
let IDF = null;

const STOP = new Set(
  (
    "el la los las un una unos unas de del al a en y o u que se su sus mi mis tu tus te me lo le les con por para " +
    "sin sobre como es son ser esta este esto estos estas ese esa eso ya si no mas muy hay usa usar uso bot " +
    "comando comandos esdeath quiero quieres puedes puedo podrias favor porfa pf oye hey hola ok " +
    "algo cosa cosas aqui ahi grupo chat nos vez dar hacer hace haz hazme dame manda mandame pon ponme " +
    "ver quien quienes cual cuales donde cuando cuanto cuantos"
  ).split(/\s+/)
);

function norm(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const SUFFIXES = [
  "aremos", "iremos", "arian", "erian", "ando", "iendo", "yendo", "ados", "idos", "adas", "idas", "ado", "ido", "ada", "ida",
  "amos", "emos", "imos", "aron", "ieron", "aban", "ian", "ion", "ar", "er", "ir", "as", "es", "os", "an", "en", "a", "e", "o", "s",
];

/**
 * Raíz sencilla para emparejar variantes: expulsa/expulsar/expulsion, juega/jugar/juguemos,
 * advierte/advertir/advertencias. Se corta a 5 letras.
 */
function stem(w) {
  w = norm(w).replace(/[^a-z0-9]/g, "");
  if (w.length <= 3) return w;
  if (w.length > 4) {
    for (const s of SUFFIXES) {
      if (w.length - s.length >= 3 && w.endsWith(s)) {
        w = w.slice(0, -s.length);
        break;
      }
    }
  }
  w = w.replace(/ue/g, "u").replace(/gu(?=[ei])/g, "g").replace(/qu(?=[ei])/g, "c").replace(/z/g, "c");
  return w.slice(0, 5);
}

function tokenize(text) {
  return norm(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && w.length > 1 && !STOP.has(w))
    .map(stem);
}

/** Palabras españolas/inglesas que la gente usa y que NO aparecen en el nombre del comando. */
const SYNONYMS = {
  expulsar: "kick", expulsa: "kick", echa: "kick", echar: "kick", saca: "kick", sacar: "kick", bota: "kick", elimina: "kick",
  silenciar: "mute", silencia: "mute", calla: "mute", callar: "mute",
  banear: "ban", bloquea: "block", bloquear: "block",
  ascender: "promote", asciende: "promote", promueve: "promote", degradar: "demote", degrada: "demote",
  apostar: "bet ruleta coinflip", apuesta: "bet ruleta coinflip", ruleta: "ruleta roulette",
  casar: "marry casar", casame: "marry casar", casarme: "marry casar", boda: "marry casar", divorcio: "divorce divorcio",
  transferir: "pay transfer", transfiere: "pay transfer", pagar: "pay transfer", paga: "pay transfer", regalar: "pay gift", enviar: "send",
  recompensa: "daily weekly", diario: "daily", semanal: "weekly", mensual: "monthly",
  trabajar: "work", trabaja: "work", chambear: "work", robar: "rob steal", roba: "rob steal",
  abrazo: "hug", abrazar: "hug", beso: "kiss", besar: "kiss", cachetada: "slap", bofetada: "slap", pegar: "slap", acariciar: "pat",
  llorar: "cry", bailar: "dance", baile: "dance",
  traducir: "translate traducir", traduce: "translate traducir",
  acortar: "shorturl acortar", acorta: "shorturl acortar", link: "link shorturl",
  clima: "clima weather", tiempo: "clima weather", pronostico: "clima weather",
  sticker: "sticker s", stickers: "sticker stickersearch",
  foto: "img pfp", imagen: "img", perfil: "pfp profile",
  musica: "play", cancion: "play", audio: "play", video: "mp4 play2",
  biblia: "menunsfw labiblia menu2", desactivar: "gacha economia nsfw antilink", apagar: "gacha economia nsfw", activar: "gacha economia nsfw antilink", sinopsis: "anime", episodios: "anime", anime: "anime animetop",
  hentai: "nsfwExtras", trap: "nsfwExtras", ecchi: "nsfwExtras", nekohentai: "nsfwExtras",
  ranking: "top rank leaderboard", top: "top rank", nivel: "level", xp: "level",
  tienda: "shop", comprar: "buy shop", vender: "sell", inventario: "inv inventory",
  bienvenida: "welcome", despedida: "bye goodbye", antilink: "antilink",
  advertir: "warn", advierte: "warn", advertencia: "warn warns", advertencias: "warns warn",
  cerrar: "close", cierra: "close", abrir: "open", abre: "open",
  etiquetar: "tagall hidetag", menciona: "tagall hidetag", mencionar: "tagall hidetag",
  ahorcado: "ahorcado hangman", ajedrez: "chess ajedrez", adivina: "adivina",
  matematica: "calc", calcula: "calc", calculadora: "calc",
  frase: "frase quote", chiste: "joke chiste", meme: "meme",
  pokemon: "poke pokemon", carta: "rw gacha", cartas: "rw gacha", personaje: "rw gacha harem", waifu: "waifu rw harem",
  sobre: "abrirsobre sobre", sobres: "abrirsobre sobre",
  dinero: "balance bal coins", plata: "balance bal coins", lana: "balance bal coins", monedas: "balance bal coins", billetera: "balance bal coins",
  moneda: "coinflip flip", cara: "coinflip flip", cruz: "coinflip flip",
  dados: "dado dice", dado: "dado dice",
  suma: "calc", resta: "calc", multiplica: "calc", divide: "calc",
  encuesta: "poll encuesta", votacion: "poll encuesta",
  gif: "togif gif", pareja: "pareja couple ship", novio: "pareja couple", novia: "pareja couple",
  letra: "lyrics letra", letras: "lyrics letra",
  info: "info botinfo ping", estado: "status ping info",
  probar: "probar testcmd test", test: "probar testcmd", testcmd: "probar testcmd",
  // ── Nuevos plugins (Grok pack) ──
  qr: "qr qrcode codigoqr", codigoqr: "qr qrcode", generaqr: "qr qrcode",
  confesar: "confesar confesion anonimo", confesion: "confesar", anonima: "confesar",
  congelar: "congelar freeze ice", freeze: "congelar freeze",
  juicio: "juicio sentencia juzgar", sentencia: "juicio", juzgar: "juicio",
  lealtad: "lealtad juramento", juramento: "lealtad",
  imperio: "imperio rangoimperio empire",
  reverso: "reverso reverse", alreves: "reverso reverse",
  sarcasmo: "mock sarcasmo", mock: "mock sarcasmo",
  aplausos: "clap aplausos",
  aesthetic: "vapor aesthetic vaporwave",
  mayusculas: "mayus uppercase", minusculas: "minus lowercase",
  contar: "contar count chars",
  elegir: "elegir pick elige ruleta",
  admins: "admins listadmins adminlist",
  linkgrupo: "linkgp grouplink link",
  grupoinfo: "grupoinfo infogp groupinfo",
  miembros: "miembros members membercount",
  piropo: "piropo halago", roast: "roast insulto quemar",
  medidor: "inteligente rico lindo sigma rizz aura",
  sigma: "sigma", rizz: "rizz carisma", aura: "aura",
  mahapadma: "mahapadma timestop", decreto: "decreto edict",
  reclutar: "reclutar recruit", arenga: "arenga speech",
  hug2: "hug2 abrazar2", kiss2: "kiss2 besar2",
  mood: "mood vibes humorhoy",
  passwordgen: "password2 genpass",
  fancy: "fancy cursiva script", zalgo: "zalgo glitch",
  smallcaps: "smallcaps minicaps",
  timestamp: "timestamp unix epoch",
  slot: "slotfun tragamonedas",
  powerlevel: "powerlevel nivelpoder",
  destino: "destino fate",
};

/** Lee el cuerpo de un handler y deduce uso/requisitos. */
function analyzeBlock(body, names) {
  const out = { usage: "", flags: {}, handler: "" };
  const ns = names.map((n) => n.toLowerCase());

  const startsWithName = (s) => {
    const w = norm(s).trim().split(/[\s<\[(|*]/)[0].replace(/[^a-z0-9_]/g, "");
    return ns.includes(w);
  };

  // 1) "Usa: *${usedPrefix}8ball ¿voy a ganar?*"
  const usageRes = [
    /(?:Usa|Uso|Use|Ejemplo|Ej)\s*:?\s*\*?`?\$\{(?:usedPrefix|prefix|pfx|p|settings\.prefix)\}([^\n`*"'\\]{1,80})/g,
    /\$\{(?:usedPrefix|prefix|pfx|p|settings\.prefix)\}([a-z0-9_]{2,24}[^\n`*"'\\]{0,70})/g,
  ];
  outer: for (const re of usageRes) {
    let m;
    while ((m = re.exec(body))) {
      const u = m[1].trim().replace(/\s+/g, " ");
      if (u && startsWithName(u)) {
        out.usage = "!" + u.replace(/[*_]+$/g, "").trim();
        break outer;
      }
    }
  }

  // 2) Handler principal: await handleXxxYyy(...)
  // Solo funciones propias (await handleXxx(...)), no `sock.sendMessage(...)`.
  const GENERIC = /^(message|text|reply|media|file|buffer|image|video|audio|card|list|result|response|data|menu|info)$/;
  for (const h of body.matchAll(/await\s+(handle[A-Z][A-Za-z0-9]+|run[A-Z][A-Za-z0-9]+)\s*\(/g)) {
    const words = h[1]
      .replace(/^(handle|run)/, "")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .split(" ")
      .filter((w) => w && !GENERIC.test(w));
    if (words.length) { out.handler = words.join(" "); break; }
  }

  // 3) Requisitos — sobre el cuerpo SIN comentarios: las frases de los
  // comentarios ("El owner conserva además…") marcaban !code como [J] aunque
  // es abierto, e igual !readviewonce. Y owner se divide en dos: solo Jinn
  // (owner principal) y owner del socket (cualquier dueño de sub-bot, como
  // Carlos): antes todo era [J] y Carlos recibía "solo Jinn" para comandos
  // que sí puede usar en su sub-bot.
  const code = String(body || "")
    .split("\n")
    .map((l) => {
      const i = l.indexOf("//");
      if (i < 0) return l;
      const before = l.slice(0, i);
      if (/https?:|:\/\//.test(before)) return l; // URL en la línea: no tocar
      if (/^\s*$/.test(before)) return ""; // línea de solo comentario
      return before; // comentario al final de una línea de código
    })
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const f = out.flags;
  if (/if\s*\(\s*!isGroup\s*\)|solo (?:funciona )?(?:en|para) grupos|only (?:works )?in groups/i.test(code)) f.group = true;
  if (/solo (?:los )?admins?\b|if\s*\(\s*!(?:isAdmin|senderIsAdmin|isGroupAdmin|isSenderAdmin|isAdminUser|senderAdmin)\b/i.test(code)) f.admin = true;
  // Puerta de permiso de owner (no un privilegio extra ni un bypass): solo
  // requirePrimaryOwner(...) o un chequeo negado seguido de una negativa
  // ("solo para owners", "no tienes permiso"). Antes cualquier mención de
  // isOwner/isPrimaryOwner marcaba [J]: !code lo tiene solo para saltarse
  // el cooldown anti-spam y !readviewonce para dar más media a owners —
  // ambos son abiertos y quedaban mal marcados.
  const ownerGate =
    /requirePrimaryOwner\s*\(/i.test(code) ||
    /if\s*\(\s*!(?:isOwner|senderIsOwner|isBotOwner|isPrimaryOwner|isJinn)\b[\s\S]{0,300}?(?:solo (?:para )?(?:owners?|el owner|jinn)|no (?:tienes|puedes)|🚫)/i.test(code);
  if (ownerGate) f.owner = true;
  if (/requireSocketOwner\s*\(/i.test(code) || /!\s*\(?\s*(?:await\s+)?isSocketOwner\s*\(/i.test(code)) f.socket = true;
  if (/getMentionedJid|getQuotedParticipant|mentionedJid|menciona(?:r)? (?:a )?(?:alguien|un usuario|al usuario)|responde al mensaje/i.test(code)) f.target = true;
  if (/imageMessage|videoMessage|stickerMessage|getQuotedMedia|downloadContentFromMessage|downloadMedia|getMediaFromMessage|audioMessage/.test(code)) f.media = true;
  if (/args\[0\]|args\.join|args\.slice|args\.length|getQuotedText/.test(code)) f.args = true;
  if (/\b(?:isNsfw|nsfw)\b/i.test(code)) f.nsfw = true;
  return out;
}

/** Recorre main.js y devuelve Map(nombrePrincipal -> info) de cada bloque `case`. */
function scanSwitch(src) {
  const lines = src.split("\n");
  const labelRe = /case "([a-z0-9_]{2,24})"\s*:/g;
  // Indentación más común de los `case "x":` = switch principal
  const counts = new Map();
  const isLabelLine = (l) => /^\s*case "[a-z0-9_]{2,24}"\s*:/.test(l);
  for (const l of lines) {
    if (!isLabelLine(l)) continue;
    const ind = l.match(/^\s*/)[0].length;
    counts.set(ind, (counts.get(ind) || 0) + 1);
  }
  let mainInd = 6;
  let best = 0;
  for (const [ind, n] of counts) if (n > best) { best = n; mainInd = ind; }

  const groups = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (isLabelLine(l) && l.match(/^\s*/)[0].length === mainInd) {
      const names = [];
      const start = i;
      // etiquetas consecutivas (puede haber varias por línea)
      while (i < lines.length && isLabelLine(lines[i]) && lines[i].match(/^\s*/)[0].length === mainInd) {
        for (const m of lines[i].matchAll(labelRe)) names.push(m[1]);
        i++;
      }
      // cuerpo hasta la siguiente etiqueta de nivel principal (o 140 líneas)
      const bodyStart = i;
      let end = i;
      while (end < lines.length && end - bodyStart < 140) {
        const ll = lines[end];
        if (isLabelLine(ll) && ll.match(/^\s*/)[0].length <= mainInd) break;
        if (/^\s*default\s*:/.test(ll) && ll.match(/^\s*/)[0].length <= mainInd) break;
        end++;
      }
      // La primera línea de la etiqueta puede traer "{" y código en la misma línea
      const body = (lines[bodyStart - 1] || "") + "\n" + lines.slice(bodyStart, end).join("\n");
      // comentario inmediatamente anterior
      let comment = "";
      for (let k = start - 1; k >= Math.max(0, start - 3); k--) {
        const t = lines[k].trim();
        if (!t.startsWith("//")) break;
        const c = t.replace(/^\/\/+\s*/, "").replace(/^[─═━\-=*·•\s]+|[─═━\-=*·•\s]+$/g, "").trim();
        if (c && !/^[A-Z0-9 _/:-]{3,}$/.test(c) && c.length > 6) comment = c + (comment ? " · " + comment : "");
      }
      groups.push({ names, body: body.slice(0, 6000), comment });
      i = end;
    } else {
      i++;
    }
  }
  return groups;
}

/**
 * v2.6.98 · Rango de líneas de un `case` del switch principal de main.js.
 * Misma lógica de detección que scanSwitch, pero devuelve los índices para
 * poder editar el cuerpo. OJO: aquí las etiquetas admiten 1 carácter
 * (`case "p":` tras `case "ping":`): si no, al editar ping se borraría la
 * etiqueta del alias. Devuelve { labelStart, bodyStart, end, names,
 * capped } o null si el comando no está en el switch. `end` es exclusivo
 * (primera línea de la siguiente etiqueta/default). capped=true si el cuerpo
 * llegó al tope de 140 líneas: el límite no es fiable y no se debe editar.
 */
function caseRange(name, mainPath) {
  const n = String(name || "").toLowerCase().replace(/^!+/, "").trim();
  if (!n) return null;
  let src = null;
  try { src = fs.readFileSync(mainPath || path.join(__dirname, "..", "main.js"), "utf8"); } catch { return null; }
  const lines = src.split("\n");
  const isLabelLine = (l) => /^\s*case "[a-z0-9_]{1,24}"\s*:/.test(l);
  const labelRe = /case "([a-z0-9_]{1,24})"\s*:/g;
  const counts = new Map();
  for (const l of lines) {
    if (!isLabelLine(l)) continue;
    const ind = l.match(/^\s*/)[0].length;
    counts.set(ind, (counts.get(ind) || 0) + 1);
  }
  let mainInd = 6;
  let best = 0;
  for (const [ind, cnt] of counts) if (cnt > best) { best = cnt; mainInd = ind; }
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (isLabelLine(l) && l.match(/^\s*/)[0].length === mainInd) {
      const names = [];
      const start = i;
      while (i < lines.length && isLabelLine(lines[i]) && lines[i].match(/^\s*/)[0].length === mainInd) {
        for (const m of lines[i].matchAll(labelRe)) names.push(m[1]);
        i++;
      }
      const bodyStart = i;
      let end = i;
      while (end < lines.length && end - bodyStart < 140) {
        const ll = lines[end];
        if (isLabelLine(ll) && ll.match(/^\s*/)[0].length <= mainInd) break;
        if (/^\s*default\s*:/.test(ll) && ll.match(/^\s*/)[0].length <= mainInd) break;
        end++;
      }
      if (names.includes(n)) {
        return { labelStart: start, bodyStart, end, names, capped: end - bodyStart >= 140 };
      }
      i = end;
    } else {
      i++;
    }
  }
  return null;
}

/** v2.6.98 · Cuerpo de un `case` del switch (para mostrarlo o editarlo). */
function caseBody(name, mainPath) {
  const r = caseRange(name, mainPath);
  if (!r) return null;
  let src = null;
  try { src = fs.readFileSync(mainPath || path.join(__dirname, "..", "main.js"), "utf8"); } catch { return null; }
  return src.split("\n").slice(r.bodyStart, r.end).join("\n");
}

/** REACTION_COMMANDS (hug, kiss…): { aliases:[..], needMention, text:"..." } */
function scanReactions(src) {
  const out = [];
  const start = src.indexOf("const REACTION_COMMANDS = {");
  if (start < 0) return out;
  const end = src.indexOf("const COMMAND_ALIASES", start);
  const chunk = src.slice(start, end > 0 ? end : start + 8000);
  const re = /^\s{2}([a-z0-9_]+):\s*\{([^}\n]*)\}/gm;
  let m;
  while ((m = re.exec(chunk))) {
    const body = m[2];
    const al = (body.match(/aliases:\s*\[([^\]]*)\]/) || [])[1] || "";
    const aliases = [...al.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const need = /needMention:\s*true/.test(body);
    const text = (body.match(/text:\s*"([^"]+)"/) || [])[1] || "";
    out.push({ names: [m[1], ...aliases], need, text });
  }
  return out;
}

/** Plugins: nombres exportados + comentario de cabecera. */
function scanPlugins(dir) {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")); } catch { return out; }
  for (const f of files) {
    const full = path.join(dir, f);
    let s = "";
    try { s = fs.readFileSync(full, "utf8"); } catch { continue; }
    let names = [];
    let desc = "";

    // 1) Preferir el export real (soporta name: Object.keys(...), arrays, etc.)
    let flags = {};
    let usage = "";
    try {
      const resolved = require.resolve(full);
      delete require.cache[resolved];
      const mod = require(resolved);
      if (mod && mod.name != null) {
        names = Array.isArray(mod.name) ? mod.name.map(String) : [String(mod.name)];
      }
      if (mod && typeof mod.description === "string" && mod.description.trim()) {
        desc = mod.description.trim();
      }
      // v2.6.33 · ownerOnly del export (ej. plugins/servidor.js, owners.js):
      // antes no se leía y !servidor/!addowner quedaban sin marca [J].
      if (mod && mod.ownerOnly === true) flags.owner = true;
      if (mod && typeof mod.usage === "string" && mod.usage.trim()) usage = mod.usage.trim();
    } catch (_) {
      // sin deps o error de carga: se parsea el fuente
    }
    // ownerOnly también por fuente (si el require falló arriba).
    if (!flags.owner && /\bownerOnly\s*:\s*true\b/.test(s)) flags.owner = true;

    // 2) Fallback estático: name: ["a","b"] o name: "x"
    if (!names.length) {
      const m = s.match(/name:\s*\[([^\]]+)\]/);
      if (m) names = [...m[1].matchAll(/["']([a-z0-9_]+)["']/gi)].map((x) => x[1]);
      else {
        const m2 = s.match(/name:\s*["']([a-z0-9_]+)["']/i);
        if (m2) names = [m2[1]];
      }
    }

    // 3) Fallback: name: Object.keys({ a:1, b:1, ... })
    if (!names.length) {
      const m3 = s.match(/name:\s*Object\.keys\(\{([\s\S]*?)\}\)/);
      if (m3) {
        names = [...m3[1].matchAll(/\b([a-z][a-z0-9_]*)\s*:/gi)].map((x) => x[1]);
      }
    }

    // 4) Fallback: claves de un mapa tipo const RATES = { cmd: {...}, ... } + name: Object.keys(RATES)
    if (!names.length && /name:\s*Object\.keys\s*\(\s*[A-Za-z_][\w]*\s*\)/.test(s)) {
      const mapMatch = s.match(/const\s+[A-Z][A-Z0-9_]*\s*=\s*\{([\s\S]*?)\n\};/);
      if (mapMatch) {
        names = [...mapMatch[1].matchAll(/^\s*([a-z][a-z0-9_]*)\s*:/gm)].map((x) => x[1]);
      }
    }

    names = [...new Set(names.map((n) => String(n || "").toLowerCase()).filter((n) => /^[a-z][a-z0-9_]{1,32}$/.test(n)))];
    if (!names.length) continue;

    if (!desc) {
      const doc = (s.match(/^\s*\/\*\*?([\s\S]*?)\*\//) || [])[1] || "";
      const first = doc
        .split("\n")
        .map((l) => l.replace(/^\s*\*+\s?/, "").trim())
        .find((l) => l && !/^lib\/|^plugins\//i.test(l) && !/^plugins\//i.test(l));
      // v2.6.33 · También el bloque inicial de comentarios // (ej. plugins/anime.js
      // documenta sus comandos así y quedaba sin descripción).
      let lineComment = "";
      if (!first) {
        const head = s.split("\n").slice(0, 12).map((l) => l.trim());
        const lines = [];
        for (const l of head) {
          if (!l.startsWith("//")) break;
          const c = l.replace(/^\/\/+\s*/, "").trim();
          if (c && !/^(lib|plugins)\//i.test(c) && c.length > 6) lines.push(c);
        }
        lineComment = lines.join(" · ");
      }
      desc = (s.match(/description:\s*["']([^"']{5,160})["']/) || [])[1] || first || lineComment || "";
    }

    out.push({
      names,
      desc: String(desc || "").replace(/\s+/g, " ").slice(0, 160),
      usage,
      flags,
      file: f,
    });
  }
  return out;
}

function flagsText(f) {
  if (!f) return "";
  const t = [];
  if (f.owner) t.push("solo owner");
  if (f.socket) t.push("owner del socket");
  if (f.admin) t.push("admin");
  if (f.group) t.push("grupo");
  if (f.target) t.push("@usuario/respuesta");
  if (f.media) t.push("imagen/video/sticker");
  if (f.nsfw) t.push("nsfw");
  return t.join(" · ");
}

function build() {
  if (CATALOG) return CATALOG;
  const entries = [];
  const seen = new Map();

  const cleanNames = (names) =>
    [...new Set(names.map((n) => norm(n).replace(/[^a-z0-9_]/g, "")).filter((n) => n.length >= 2))];

  const add = (names, usage, desc, extra = {}) => {
    names = cleanNames(names);
    if (!names.length) return;
    // La descripción del menú ya dice el permiso ("Solo Jinn", "solo owner
    // principal", "solo owner", "solo bot principal"): que el catálogo lo
    // refleje aunque el cuerpo del handler use un helper nuevo que el
    // analizador no conozca.
    if (/solo (?:jinn|owner principal|owner|el due[nñ]o|bot principal)|\(jinn\)/i.test(desc || "")) {
      extra.flags = { ...(extra.flags || {}), owner: true };
    }

    // Packs de plugins con muchos alias: registrar nombre a nombre.
    // Evita que un solo choque (ej. "saludar") fusione 100 comandos dentro
    // de una reacción anime y rompa lookup/search de la IA.
    if (extra.source === "plugin" && names.length > 6) {
      for (const n of names) {
        if (seen.has(n)) {
          const e = seen.get(n);
          if (desc && (!e.desc || desc.length > String(e.desc).length || /reacci[oó]n anime/i.test(e.desc || ""))) {
            // no pisar descripciones buenas de menú/switch con genéricos de plugin
            if (!e.desc || /reacci[oó]n anime/i.test(e.desc) || e.source === "runtime") e.desc = desc;
          }
          if (extra.flags) e.flags = { ...(e.flags || {}), ...(extra.flags || {}) };
          continue;
        }
        const e = {
          name: n,
          names: [n],
          usage: usage || "",
          desc: desc || "",
          flags: { ...(extra.flags || {}) },
          hint: extra.hint || "",
          source: "plugin",
        };
        seen.set(n, e);
        entries.push(e);
      }
      return;
    }

    // v2.6.33 · NUNCA robar nombres entre entradas: un case compartido
    // (kicknum/listnum) o un plugin multi-comando (servidor/setcpu/setram)
    // se comporta distinto según el nombre invocado; fusionarlos creaba
    // entradas contradictorias (lookup("setcpu") decía "Estado del servidor",
    // lookup("listnum") decía que expulsa). Si los nombres ya tienen
    // entrada, se ENRIQUECE cada una (uso/flags) y solo los nombres nuevos
    // crean entrada.
    const existing = [...new Set(names.map((n) => seen.get(n)).filter(Boolean))];
    const fresh = names.filter((n) => !seen.has(n));
    if (existing.length) {
      for (const e of existing) {
        if (desc) {
          const better =
            !e.desc ||
            (extra.source === "plugin" && desc.length > (e.desc || "").length) ||
            (extra.source === "plugin" && /medidores|\+\d+|usa `/.test(e.desc || ""));
          if (better) e.desc = desc;
        }
        if (!e.usage && usage) e.usage = usage;
        if (extra.flags) e.flags = { ...(e.flags || {}), ...(extra.flags || {}) };
        if (!e.hint && extra.hint) e.hint = extra.hint;
        if (!e.source || e.source === "runtime") e.source = extra.source || e.source || "";
      }
      if (!fresh.length) return;
      const e = { name: fresh[0], names: fresh, usage: usage || "", desc: desc || "", flags: extra.flags || {}, hint: extra.hint || "", source: extra.source || "" };
      for (const n of fresh) seen.set(n, e);
      entries.push(e);
      return;
    }
    const e = { name: names[0], names, usage: usage || "", desc: desc || "", flags: extra.flags || {}, hint: extra.hint || "", source: extra.source || "" };
    for (const n of names) seen.set(n, e);
    entries.push(e);
  };

  let src = "";
  try { src = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8"); } catch (_) {}

  // 1) Menú de main.js (descripciones escritas a mano: son las mejores)
  try {
    const lineRe = /▸ ((?:\\`\$\{[A-Za-z_.]+\}[^\\`]+\\`[,\s]*)+)([^➜\n]*)➜ ([^\\\n]*)/g;
    let m;
    while ((m = lineRe.exec(src))) {
      const names = [...m[1].matchAll(/\$\{[A-Za-z_.]+\}([^\\`\s]+)\\`/g)].map((x) => x[1]);
      const usage = m[2].replace(/\\`/g, "").replace(/\s+/g, " ").trim();
      add(names, usage, m[3].trim(), { source: "menu" });
    }
  } catch (_) {}

  // 2) Reacciones anime
  try {
    for (const r of scanReactions(src)) {
      const desc = `Reacción anime: ${r.text}${r.need ? " alguien" : ""}`.trim();
      add(r.names, r.need ? "<@usuario>" : "", desc, { flags: r.need ? { target: true } : {}, source: "reaccion" });
    }
  } catch (_) {}

  // 3) Cada `case` del switch: uso, requisitos, comentario, handler
  try {
    for (const g of scanSwitch(src)) {
      const info = analyzeBlock(g.body, g.names);
      const hint = [g.comment, info.handler].filter(Boolean).join(" · ");
      add(g.names, info.usage, g.comment || "", { flags: info.flags, hint, source: "switch" });
    }
  } catch (_) {}

  // 4) Plugins
  try {
    for (const p of scanPlugins(path.join(__dirname, "..", "plugins"))) add(p.names, p.usage || "", p.desc, { flags: p.flags || {}, source: "plugin" });
  } catch (_) {}

  // 5) Lo que el bot reporte en runtime (aliases y demás)
  try {
    const all = typeof global.__esdeathListCommands === "function" ? global.__esdeathListCommands() : [];
    for (const c of all) add([c], "", "", { source: "runtime" });
  } catch (_) {}

  // Descripción de último recurso: handler / nombre
  // v2.6.33 · descripciones a mano para los comandos que ninguna fuente
  // describe (familia premium, economía, stops de juegos…): solo rellenan
  // entradas sin descripción, nunca pisan una que ya exista.
  const DESC_OVERRIDES = {
    prem: "Dar premium a un sub-bot por N días (solo Jinn). Reinicia la fecha desde hoy.",
    setpremium: "Dar premium a un sub-bot por N días (solo Jinn). Reinicia la fecha desde hoy.",
    renewprem: "Renovar premium sumando días al vencimiento actual (solo Jinn).",
    listprem: "Lista de sub-bots premium con días restantes (solo Jinn).",
    premhistory: "Historial de movimientos de premium (solo Jinn).",
    unpremiumall: "Quitar el premium a todos los sub-bots (solo Jinn, exige confirmar).",
    premexp: "Premiums por vencer en ≤7 días, o los días indicados (solo Jinn).",
    porvencer: "Premiums por vencer (solo Jinn).",
    vencen: "Premiums por vencer (solo Jinn).",
    premstats: "Estadísticas de premium: totales, por vencer y vencidos (solo Jinn).",
    estadisticasprem: "Estadísticas de premium (solo Jinn).",
    estadisticaspremium: "Estadísticas de premium (solo Jinn).",
    transferprem: "Mover el premium de un sub-bot a otro (solo Jinn).",
    moverprem: "Mover el premium de un sub-bot a otro (solo Jinn).",
    transferpremium: "Mover el premium de un sub-bot a otro (solo Jinn).",
    esprem: "Consultar si un número es premium y hasta cuándo (solo Jinn).",
    checkprem: "Consultar si un número es premium y hasta cuándo (solo Jinn).",
    checkpremium: "Consultar si un número es premium y hasta cuándo (solo Jinn).",
    beneficios: "Ver qué incluye el premium.",
    beneficiosprem: "Ver qué incluye el premium.",
    avisarprem: "Mandar un mensaje al PV de los dueños de los subs premium (solo Jinn).",
    bcprem: "Mandar un mensaje al PV de los dueños de los subs premium (solo Jinn).",
    difusionprem: "Mandar un mensaje al PV de los dueños de los subs premium (solo Jinn).",
    avisarsub: "Mandar un mensaje al PV de los dueños de los subs normales (solo Jinn).",
    bcsub: "Mandar un mensaje al PV de los dueños de los subs normales (solo Jinn).",
    difusionsub: "Mandar un mensaje al PV de los dueños de los subs normales (solo Jinn).",
    mipremium: "Ver si este socket tiene premium y cuántos días le quedan.",
    premiumstatus: "Ver si este socket tiene premium y cuántos días le quedan.",
    premiumcode: "Generar un token premium (nunca vence; solo Jinn).",
    gentoken: "Generar un token premium (nunca vence; solo Jinn).",
    creartoken: "Generar un token premium (nunca vence; solo Jinn).",
    token: "Generar un token premium (nunca vence; solo Jinn).",
    listpremium: "Lista los tokens premium generados (no confundir con !listprem, que lista sub-bots con premium).",
    listcodes: "Lista los tokens premium generados (solo Jinn).",
    codigospremium: "Lista los tokens premium generados (solo Jinn).",
    delpremium: "Revocar un token premium (solo Jinn).",
    delcode: "Revocar un token premium (solo Jinn).",
    revokepremium: "Revocar un token premium (solo Jinn).",
    canjear: "Activar el premium de este sub-bot con un token.",
    redeem: "Activar el premium de este sub-bot con un token.",
    activarpremium: "Activar el premium de este sub-bot con un token.",
    usartoken: "Activar el premium de este sub-bot con un token.",
    delpremiumbot: "Quitar un sub-bot de la lista premium (solo Jinn).",
    unsetpremium: "Quitar el premium de un sub-bot (solo Jinn).",
    cofreprem: "Abrir el cofre premium diario (solo sub-bots con premium).",
    loan: "Pedir un préstamo de coins (se devuelve con interés).",
    interest: "Cobrar el interés acumulado de tus coins.",
    buyitem: "Comprar un objeto Pokémon en la tienda con coins.",
    pokeitems: "Ver los objetos que llevas en la mochila Pokémon.",
    attack: "Atacar en la batalla Pokémon en curso.",
    canceltrade: "Cancelar un intercambio Pokémon en curso.",
    hbcancel: "Rendirse en una batalla Pokémon en curso.",
    poll: "Crear una encuesta en el grupo.",
    clan: "Ver o gestionar tu clan.",
    rankcard: "Ver tu tarjeta de rango con nivel y XP.",
    remind: "Crear un recordatorio (el bot te avisa cuando toque).",
    setpackprivate: "Poner tu pack de stickers como privado.",
    circle: "Recortar una imagen en forma de círculo para sticker.",
    reto: "Recibir un reto aleatorio.",
    cat: "Foto aleatoria de un gato.",
    dog: "Foto aleatoria de un perro.",
    fox: "Foto aleatoria de un zorro.",
    curiosidad: "Un dato curioso aleatorio.",
    chiste: "Un chiste aleatorio.",
    ecoevent: "Ver el evento económico activo (solo Jinn).",
    ahorcadostop: "Terminar la partida del ahorcado en curso.",
    tttstop: "Terminar la partida de tres en raya en curso.",
    c4stop: "Terminar la partida de conecta 4 en curso.",
    memoriastop: "Terminar la partida de memoria en curso.",
    adivinastop: "Terminar el juego de adivinar el número.",
    adivinapjstop: "Terminar el juego de adivinar el personaje.",
    ajedrezstop: "Terminar la partida de ajedrez en curso.",
    rwx5: "Hacer 5 tiradas de gacha a la vez.",
    rwx10: "Hacer 10 tiradas de gacha a la vez.",
    menuplus: "Ver las novedades y comandos nuevos del bot.",
  };
  for (const e of entries) {
    if (!e.desc) {
      for (const n of e.names) {
        if (DESC_OVERRIDES[n]) { e.desc = DESC_OVERRIDES[n]; break; }
      }
    }
  }
  for (const e of entries) {
    if (!e.desc && e.hint) e.desc = e.hint;
    e.tokens = new Set(tokenize([e.desc, e.usage, e.hint].join(" ")));
  }

  // IDF
  const df = new Map();
  for (const e of entries) {
    for (const t of new Set([...e.tokens, ...e.names.map(stem)])) df.set(t, (df.get(t) || 0) + 1);
  }
  IDF = (t) => Math.log(1 + entries.length / (1 + (df.get(t) || 0)));

  BY_NAME = new Map();
  for (const e of entries) for (const n of e.names) if (!BY_NAME.has(n)) BY_NAME.set(n, e);

  CATALOG = entries;
  return CATALOG;
}

function reset() {
  CATALOG = null;
  BY_NAME = null;
  IDF = null;
  INDEX_CACHE = null;
  _sourceFileCache = null;
}

/** ¿Es este nombre/alias un comando conocido? Devuelve la entrada o null. */
function lookup(name) {
  build();
  const n = norm(name).replace(/^!+/, "").replace(/[^a-z0-9_]/g, "").trim();
  return BY_NAME.get(n) || null;
}

/** Comandos que no deben ejecutarse por coincidencia aproximada (destructivos / sensibles). */
const SENSITIVE =
  /^(kick|ban|remove|expulsar|eliminar|delete|del|block|bloquear|banuser|unban|reset|clear|wipe|leave|salir|shutdown|restart|reiniciar|promote|demote|promover|degradar|setprimary|resetprimary|setbot|resetbot|eval|exec|shell|backup|restore|owner|addowner|delowner|gstatus|estadowa|statusview|setstatus|ia|ai|esdeath|gpt|qwen|gemini|dphn)/;

function isSensitive(name) {
  return SENSITIVE.test(String(name || ""));
}

/**
 * Busca los comandos más parecidos a una frase.
 * @returns {Array<{entry, score}>} ordenado de mayor a menor
 */
function search(query, k = 10) {
  build();
  const raw = norm(query).split(/[^a-z0-9]+/).filter(Boolean);
  if (!raw.length) return [];

  // Sinónimos: añade palabras "técnicas" (kick, mute, marry…) a la consulta
  const expanded = [...raw];
  for (const w of raw) if (SYNONYMS[w]) expanded.push(...SYNONYMS[w].split(/\s+/));

  // Operaciones matemáticas ("cuanto es 25 por 4", "12 + 7") → calc
  if (/\d\s*(?:[+\-*/x×÷^]|por|mas|menos|entre|dividido)\s*\d/i.test(norm(query))) expanded.push("calc");
  const q = [...new Set(expanded.filter((w) => w.length > 1 && !STOP.has(w)).map(stem))];
  const rawSet = new Set(expanded);

  // Palabras pegadas: "bola 8" → "bola8", "4 en linea" → "4enlinea"
  const joined = new Set();
  for (let n = 2; n <= 4; n++) {
    for (let i = 0; i + n <= raw.length; i++) joined.add(raw.slice(i, i + n).join(""));
  }

  const out = [];
  for (const e of CATALOG) {
    // nameScore = la frase NOMBRA al comando (o a un sinónimo/alias); descScore = solo comparte palabras
    let nameScore = 0;
    let descScore = 0;
    let joinedHit = false;
    for (const n of e.names) {
      if (rawSet.has(n)) nameScore += 8;
      else if (joined.has(n)) { nameScore += 10; joinedHit = true; }
      else if (n.length >= 4) {
        for (const w of rawSet) {
          if (w.length >= 4 && (w.startsWith(n) || n.startsWith(w))) { nameScore += 2.5; break; }
        }
      }
    }
    const nameStems = new Set(e.names.map(stem));
    for (const t of q) {
      if (nameStems.has(t)) nameScore += 3;
      if (e.tokens.has(t)) descScore += IDF(t);
    }
    let score = nameScore + descScore;
    // más peso si la descripción es escrita a mano (menú) que si es derivada
    if (score > 0 && e.source === "menu") score *= 1.1;
    if (score > 0) out.push({ entry: e, score, nameScore, joinedHit });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, k);
}

/** Línea compacta de un comando para el prompt de la IA. */
function describe(entryOrName) {
  const e = typeof entryOrName === "string" ? lookup(entryOrName) : entryOrName;
  if (!e) return "";
  const alias = e.names.filter((n) => n !== e.name).slice(0, 3).join("/");
  const usage = e.usage ? (e.usage.startsWith("!") ? e.usage : "!" + e.name + " " + e.usage) : "";
  const fl = flagsText(e.flags);
  return (
    `- ${e.name}${alias ? "(" + alias + ")" : ""}` +
    `${usage ? " " + usage : ""}` +
    `${e.desc ? " — " + String(e.desc).slice(0, 110) : ""}` +
    `${fl ? " [" + fl + "]" : ""}`
  );
}

/** Texto compacto con candidatos para pasarle a la IA. */
function candidatesText(query, k = 12) {
  const hits = search(query, k);
  if (!hits.length) return "";
  return hits.map(({ entry }) => describe(entry)).join("\n");
}

/** Ficha completa de un comando (descripción larga + uso + permisos) para la IA. */
function describeFull(entryOrName) {
  const e = typeof entryOrName === "string" ? lookup(entryOrName) : entryOrName;
  if (!e) return "";
  const alias = e.names.filter((n) => n !== e.name).slice(0, 5).join("/");
  const usage = e.usage ? (e.usage.startsWith("!") ? e.usage : "!" + e.name + " " + e.usage) : "";
  const fl = flagsText(e.flags);
  return (
    `- !${e.name}${alias ? " (alias: " + alias + ")" : ""}` +
    `${usage ? " | Uso: " + usage : ""}` +
    `${e.desc ? " | " + String(e.desc).slice(0, 220) : ""}` +
    `${fl ? " | [" + fl + "]" : ""}` +
    `${e.source ? " | fuente: " + e.source : ""}`
  );
}

// ── v2.6.17 · Conocimiento absoluto de la IA ──────────────────────────────
// La IA NO puede llevar los 1450 comandos con descripción en cada mensaje
// (serían ~30k tokens por respuesta). En su lugar, el catálogo le inyecta
// solo lo que necesita para ESTA pregunta, generado siempre desde el código:
//   1) FICHAS EXACTAS de los comandos mencionados (por !nombre o por nombre
//      en una pregunta sobre el bot): descripción real + uso + permisos.
//   2) ÍNDICE COMPLETO compacto (nombres por sistema + marcas [J]/[A]/[G])
//      solo cuando la pregunta es sobre el bot en general (listas, "qué
//      comandos hay", un comando mencionado que NO existe...).
// Todo se genera de lib/cmdCatalog.js: nunca se edita a mano, así que cuando
// Jinn agrega un comando, la IA lo conoce sin tocar ningún texto.

/** Sistema al que pertenece un comando (heurística por nombre/descripción). */
const INDEX_GROUPS = [
  ["💎 Economía", /(coin|balance|\bbal\b|work|daily|weekly|monthly|shop|tienda|buy|sell|\binv\b|pay|transfer|banco|bank|deposit|withdraw|prestamo|deuda|duelo|apuesta|bet|ruleta|coinflip|slot|robar|crime|minar|cofre|aventura|mazmorra|cazar|pescar|curar|usar|cobrar|invertir|interes|econom)/],
  ["🐾 Pokémon", /pokemon|pokedex|pcatch|pokecenter|pokedaily|nationaldex|wondertrade|evolve|\biv\b|^(poke|pika)/],
  ["🃏 Gacha / Cartas", /gacha|\brw\b|harem|waifu|claim|yugioh|abrirsobre|sobre|carta/],
  ["🎮 Juegos", /juego|conecta4|memoria|ajedrez|chess|ahorcado|adivina|trivia|quiz|dado|dados|\bmath\b|\bcalc\b|pareja|ship|destino|mood|slotfun/],
  ["👥 Grupo / Admin", /kick|ban|warn|mute|promote|demote|admin|grupo|group|welcome|bye|antilink|tagall|hidetag|linkgp|close|open|encuesta|poll|anuncio/],
  ["🎨 Stickers / Media", /sticker|togif|\bimg\b|pfp|meme|fancy|zalgo|smallcaps|mayus|minus|reverso|sarcasmo|mock|clap|aesthetic|vapor/],
  ["⬇️ Descargas / Música", /play|mp4|tiktok|lyrics|letra|musica|cancion|audio|video|descarg|\byt\b|instagram|facebook|twitter|spotify|soundcloud/],
  ["🤖 IA / Utilidades", /\bia\b|gpt|chatgpt|qwen|gemini|traduc|translate|clima|weather|\bqr\b|timestamp|password|contar|elegir|shorturl|acortar/],
  ["🌸 Anime / Reacciones", /reacci|hug|kiss|slap|pat|cry|dance|anime|neko/],
  ["👑 Owner / Sub-bots / Estados", /owner|jinn|subbot|code|gstatus|estadowa|statusview|setstatus|setbot|setprimary|premium|backup|restore|shutdown|restart|eval|exec|disk|disco|espacio/],
];

function groupFor(entry) {
  // Los comandos solo-Jinn van siempre a su grupo, aunque su descripción
  // mencione "grupo" (ej. !gstatus: "si se usa en un grupo...").
  // v2.6.33 · Igual los de owner del socket (setbotprefix, setbanner…).
  if (entry.flags?.owner || entry.flags?.socket) return "👑 Owner / Sub-bots / Estados";
  const hay = norm([entry.name, entry.desc, entry.usage, entry.hint].join(" "));
  for (const [name, re] of INDEX_GROUPS) if (re.test(hay)) return name;
  return "✨ Otros";
}

let INDEX_CACHE = null;

/** Índice compacto de TODOS los comandos, agrupado por sistema. Cacheado. */
function catalogIndexText() {
  if (INDEX_CACHE) return INDEX_CACHE;
  build();
  const groups = new Map(INDEX_GROUPS.map(([n]) => [n, []]));
  groups.set("✨ Otros", []);
  for (const e of CATALOG) groups.get(groupFor(e)).push(e);
  const flagMark = (f) => (f?.owner ? "[J]" : "") + (f?.socket ? "[S]" : "") + (f?.admin ? "[A]" : "") + (f?.group ? "[G]" : "");
  // v2.6.66: el índice lista TODOS los nombres (las fichas agrupan familias y
  // alias; imprimir solo el nombre principal escondía ~1500 comandos a la IA).
  const totalNames = BY_NAME ? BY_NAME.size : CATALOG.length;
  const lines = [
    `ÍNDICE COMPLETO DE COMANDOS — generado automáticamente desde el código (lib/cmdCatalog.js). Total: ${totalNames} nombres de comando en ${CATALOG.length} fichas.`,
    "[J]=solo Jinn (owner principal)  [S]=owner del socket (dueño del sub-bot)  [A]=solo admins  [G]=solo en grupos. Si un comando no está aquí, NO existe: no lo inventes, sugiere el más parecido o !menu.",
  ];
  for (const [name, list] of groups) {
    if (!list.length) continue;
    const names = list
      .flatMap((e) => e.names.map((n, i) => "!" + n + (i === 0 ? flagMark(e.flags) : "")))
      .sort();
    // Líneas de ~10 comandos para que la IA lo lea por bloques.
    for (let i = 0; i < names.length; i += 10) {
      lines.push(`${i === 0 ? name + " (" + names.length + "): " : "  "}${names.slice(i, i + 10).join(" ")}`);
    }
  }
  INDEX_CACHE = lines.join("\n");
  return INDEX_CACHE;
}

/** ¿La pregunta es sobre el bot / sus comandos? */
function isBotKnowledgeQuestion(text) {
  const t = norm(text);
  if (/![a-z0-9_]{2,}/.test(t)) return true;
  return /(comando|menu|que (puedes|hace|hacen|sabes|tienes|hay)|como (funciona|uso|se usa|hago|activo|pongo)|para que sirve|explica|dime (los|todos|que)|lista de|todos los comandos|que comandos|cuantos comandos|que es|que son|que sabes|para que es|como se)/.test(t);
}

/** ¿La pregunta necesita el índice completo (lista general, no un comando concreto)? */
function needsCatalogIndex(text) {
  const t = norm(text);
  // Mencionó un comando que NO existe: la IA necesita el índice para comprobarlo.
  for (const m of t.matchAll(/!([a-z0-9_]{2,32})/g)) {
    if (!lookup(m[1])) return true;
  }
  return /(todos los comandos|que comandos|lista (de )?comandos|que (puedes|sabes) hacer|que sabes hacer|cuantos comandos|menu cats|todas las (categorias|funciones)|que funciones|que tiene el bot|que trae el bot)/.test(t);
}

/** Comandos mencionados en el texto (por !nombre o por nombre en pregunta sobre el bot). */
function mentionedCommands(text, max = 8) {
  build();
  const out = [];
  const seen = new Set();
  const push = (e) => {
    if (e && !seen.has(e.name) && out.length < max) { seen.add(e.name); out.push(e); }
  };
  const t = norm(text);
  for (const m of t.matchAll(/!([a-z0-9_]{2,32})/g)) push(lookup(m[1]));
  if (isBotKnowledgeQuestion(text)) {
    for (const w of t.split(/[^a-z0-9_]+/)) {
      if (w.length >= 3) push(lookup(w));
    }
  }
  return out;
}

/**
 * Contexto de conocimiento para ESTA pregunta. Devuelve:
 *  fichas — ficha exacta de cada comando mencionado (siempre, es barato)
 *  index  — índice completo, solo si la pregunta lo necesita
 *  full   — fichas + índice (para el prompt completo)
 *  short  — solo fichas (para el prompt corto)
 */
function botKnowledgeContext(text) {
  const entries = mentionedCommands(text);
  // v2.6.98 · Si la pregunta es sobre el bot pero no nombra ningún comando
  // ("cómo se hace un sticker", "comando para silenciar"), las fichas
  // quedaban vacías y la IA adivinaba. Se añaden los mejores resultados de
  // la búsqueda por palabras clave (máx. 8 fichas en total).
  if (entries.length < 8) {
    try {
      if (isBotKnowledgeQuestion(text)) {
        const hits = search(text, 4) || [];
        for (const h of hits) {
          const e = h && h.entry;
          if (e && !entries.some((x) => x.name === e.name)) entries.push(e);
          if (entries.length >= 8) break;
        }
      }
    } catch (_) {}
  }
  const fichas = entries.length
    ? "FICHAS EXACTAS DE LOS COMANDOS MENCIONADOS (fuente de verdad — usa estos datos, no inventes nada):\n" +
      entries.map(describeFull).join("\n")
    : "";
  const index = needsCatalogIndex(text) ? catalogIndexText() : "";
  return {
    fichas,
    index,
    full: [fichas, index].filter(Boolean).join("\n\n"),
    short: fichas,
  };
}

/** Nombres parecidos a uno inventado ("¿quisiste decir…?"). */
function suggest(name, k = 3) {
  build();
  const n = norm(name).replace(/[^a-z0-9_]/g, "");
  if (!n) return [];
  const scored = [];
  for (const e of CATALOG) {
    let best = 0;
    for (const x of e.names) {
      if (x === n) { best = 100; break; }
      if (x.startsWith(n) || n.startsWith(x)) best = Math.max(best, 5 + Math.min(x.length, n.length) / 4);
      else if (x.includes(n) || n.includes(x)) best = Math.max(best, 3);
      else {
        // letras en común en orden (distancia barata)
        const d = editDistance(x, n);
        if (d <= 2 && Math.max(x.length, n.length) >= 4) best = Math.max(best, 4 - d);
      }
    }
    if (best > 0) scored.push({ e, best });
  }
  scored.sort((a, b) => b.best - a.best);
  return scored.slice(0, k).map((s) => s.e.name);
}

function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 9;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[m][n];
}

function stats() {
  build();
  const withDesc = CATALOG.filter((e) => e.desc).length;
  const withUsage = CATALOG.filter((e) => e.usage).length;
  // v2.6.66: las fichas agrupan familias (p. ej. 16 conversores en una), así
  // que "total" (fichas) ya no dice cuántos comandos conoce la IA: "names"
  // cuenta los nombres/alias distintos resolubles.
  return { total: CATALOG.length, names: BY_NAME ? BY_NAME.size : 0, withDesc, withUsage };
}

/** Archivo donde vive un comando (v2.6.24, para diagnosticar fallos de la prueba). */
let _sourceFileCache = null;
function sourceFile(name) {
  const n = String(name || "").toLowerCase().replace(/^!+/, "").trim();
  if (!n) return null;
  const e = lookup(n);
  if (!e) return null;
  if (e.source === "switch" || e.source === "reaccion") return "main.js";
  if (!_sourceFileCache) {
    _sourceFileCache = new Map();
    try {
      for (const p of scanPlugins(path.join(__dirname, "..", "plugins"))) {
        for (const nm of p.names) if (!_sourceFileCache.has(nm)) _sourceFileCache.set(nm, "plugins/" + p.file);
      }
    } catch {}
  }
  return _sourceFileCache.get(n) || (e.source === "plugin" ? "plugins/ (archivo no localizado)" : "main.js");
}

module.exports = { build, reset, lookup, search, describe, describeFull, candidatesText, suggest, stats, isSensitive, tokenize, norm, stem, flagsText, catalogIndexText, mentionedCommands, isBotKnowledgeQuestion, needsCatalogIndex, botKnowledgeContext, groupFor, sourceFile, caseRange, caseBody };
