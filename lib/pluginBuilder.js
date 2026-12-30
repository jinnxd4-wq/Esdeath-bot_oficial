/**
 * lib/pluginBuilder.js (v2.6.18)
 * Añadir cosas nuevas al bot a petición del owner (Jinn), en lenguaje natural.
 *
 * Flujo (lo orquesta lib/aiAgent.js, NUNCA se ejecuta solo):
 *   1) Jinn: "añade un comando !saludo que responda con un saludo de hielo"
 *      → parsePluginRequest() detecta la intención y el nombre.
 *   2) La IA genera el código del plugin con CODEGEN_SYSTEM (formato exacto
 *      del bot: module.exports = { name, ownerOnly, async run(ctx) {...} }).
 *   3) Jinn ve el código y confirma con "sí" / cancela con "no".
 *   4) validateCode(): sintaxis (vm.Script, sin ejecutar nada) + lista de
 *      patrones prohibidos (shell, eval, claves, disco, process...).
 *   5) savePlugin(): copia de seguridad si existía, escribe en
 *      plugins/custom_<nombre>.js, recarga en caliente (loadPlugins, sin
 *      reiniciar) y comprueba que el comando quedó cargado. Si falla, restaura.
 *   6) undoLastChange(): "deshaz el último cambio" restaura la copia o
 *      borra el archivo creado. Cambios en data/plugin-changes.json.
 *
 * Seguridad:
 *  - Solo el owner principal puede pedirlo (lo verifica aiAgent, no este
 *    módulo: aquí no hay acceso al sock ni a quién escribe).
 *  - El código generado NUNCA se guarda sin la confirmación de Jinn.
 *  - El código generado no puede usar require(), shell, eval, process.env,
 *    disco ni variables globales del bot: solo el ctx que recibe run() y
 *    globales seguros (fetch, Math, Date...). Si Jinn quiere algo más
 *    potente, que lo pegue él con !saveplugin (que ya existe).
 *  - Los archivos generados llevan prefijo custom_ para no pisar plugins
 *    del núcleo; modificar un comando existente exige confirmación aparte.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const DEFAULT_PLUGINS_DIR = path.join(__dirname, "..", "plugins");
const DEFAULT_CHANGES_FILE = path.join(__dirname, "..", "data", "plugin-changes.json");
const MAX_CODE_CHARS = 8000;
const MAX_CHANGES = 20;

/** Nombre de comando válido: minúsculas, 2-24 caracteres. */
function sanitizeName(name) {
  const n = String(name || "").toLowerCase().replace(/^!+/, "").replace(/[^a-z0-9_]/g, "");
  return /^[a-z][a-z0-9_]{1,23}$/.test(n) ? n : null;
}

/**
 * Detecta en lenguaje natural la intención de crear/modificar/borrar un
 * comando, o de deshacer el último cambio. Devuelve null si no es eso.
 * kind: create | modify | delete | undo. name: sin prefijo (o null si falta).
 */
function parsePluginRequest(text) {
  const t = String(text || "").trim();
  // Nombre de comando: nunca una palabra común ("que", "para", "con"...).
  // OJO: "del" SÍ puede ser nombre (ej. !del para borrar mensajes): solo vale
  // cuando lo que sigue es "que..." / "para..." o nada ("crea el comando del
  // que borre mensajes" / "borra el comando del"). "del grupo" NO es nombre.
  const NAME = "!?((?!(?:que|para|con|de|el|la|los|las|un|una|y|o|se|su|al|igual|igualito|nuevo|nueva|comando|plugin|como|hace|porcentaje)\\b)[a-z0-9_]{2,24})";
  if (/deshaz|deshacer|revierte|anula|devuelve/i.test(t) && /(último|ultimo|el cambio|el plugin|el comando)/i.test(t)) {
    return { kind: "undo", name: null, spec: "" };
  }

  // 0) Nombre explícito al final: "que se llame X", "llamado X", "de nombre X".
  // Aquí X es nombre seguro, incluso "del": "crea un comando q borre mensajes
  // q se llame del". Se quita esa parte del texto y se parsea el resto.
  let forcedName = null;
  let rest = t;
  const named = t.match(/(?:se\s+llame|se\s+llamar[aá]|llamar[aá]|llamado|llamada|ll[aá]malo|ll[aá]mala|de nombre)\s+!?([a-z0-9_]{2,24})\b/i);
  if (named && !/^que$/i.test(named[1])) {
    forcedName = sanitizeName(named[1]);
    rest = (t.slice(0, named.index) + " " + t.slice(named.index + named[0].length)).replace(/\s+/g, " ").trim();
  }

  // Limpia el spec: quita muletillas iniciales ("que", "q", "para que", "haga que"...).
  const cleanSpec = (s) => {
    let out = String(s || "").trim();
    for (let i = 0; i < 4; i++) {
      const n = out.replace(/^(?:que|q|para que|para|haga que|haga)\s+/i, "").trim();
      if (n === out) break;
      out = n;
    }
    out = out.replace(/^(?:esdeath[,\s]*)?(?:crea|crear|haz|hazme|añade|agrega|pon)\s+(?:un\s+|el\s+|la\s+)?(?:nuevo\s+|nueva\s+)?(?:comando|plugin)?\s*/i, "").trim();
    out = out.replace(/^(?:quiero|puedes|por favor)[,\s]+/i, "").trim();
    return out.replace(/\s+q\s*$/i, "").trim().slice(0, 500);
  };

  // "del" como nombre solo vale si después viene "que..." / "para..." o nada.
  const delOk = (after) => {
    const a = String(after || "").trim();
    return !a || /^(?:que|para)\b/i.test(a);
  };

  // v2.6.185 · Modificar un comando existente en lenguaje natural:
  // «haz q el comando speal solo funciona si...» NO es ejecutar !steal,
  // es cambiar su regla. Typos conocidos se corrigen al nombre real.
  if (/^pon\s+(?:el|la)\s+(?:comando|plugin)\s+!?[a-z0-9_]+\s*$/i.test(t)) return null;
  const TYPO = { speal: "steal", stel: "steal", steal_: "steal" };
  const fixName = (n) => TYPO[sanitizeName(n)] || sanitizeName(n);
  let m = rest.match(/(?:haz|hacer|quiero|necesito|pon|deja)?\s*(?:que|q)?\s*(?:el\s+)?comando\s+!?([a-z0-9_]{2,24})\s+(solo\s+(?:funcione|funciona|pueda|debe|se\s+pueda).*|(?:funcione|funciona|debe|puede)\s+solo\b.*)/is)
    || rest.match(/(?:haz|hacer|quiero|necesito)\s+(?:que|q)\s+(?:el\s+)?comando\s+!?([a-z0-9_]{2,24})\b[\s,:-]*(.*)/is);
  if (m && fixName(m[1])) return { kind: "modify", name: fixName(m[1]), spec: cleanSpec(m[2]) };
  m = rest.match(/(?:haz|quiero|necesito)\s+(?:que|q)\s+!?([a-z0-9_]{2,24})\s+(solo\s+.*|no\s+funcione.*|tenga\s+.*|espere\s+.*)/is);
  if (m && fixName(m[1]) && !/^(?:el|la|un|una|se|me|te)$/.test(m[1])) return { kind: "modify", name: fixName(m[1]), spec: cleanSpec(m[2]) };

  // v2.6.184 · Frases naturales: clonar/copiar, borrar «llamado X»,
  // modificar !x, «quiero/puedes crear…», «crea por favor…».
  m = rest.match(/(?:clona|clonar|copia|copiar)\s+(?:el\s+)?(?:comando\s+)?!?([a-z0-9_]{2,24})\b[\s,:-]*(?:como|con el nombre|llamad[oa])?\s*!?([a-z0-9_]{2,24})?\b/is);
  if (m && !/^(?:de|del|el|la)$/i.test(m[1]) && (forcedName || m[2])) return { kind: "create", name: forcedName || sanitizeName(m[2]), spec: `igual que el comando ${sanitizeName(m[1])}` };
  m = t.match(/(?:copia|clon)\s+(?:de|del)\s+(?:el\s+)?(?:comando\s+)?!?([a-z0-9_]{2,24})\b/i);
  if (m && forcedName) return { kind: "create", name: forcedName, spec: `igual que el comando ${sanitizeName(m[1])}` };
  if (forcedName && /(?:elimina|eliminar|borra|borrar|quita|quitar|remueve|remover)\b/i.test(rest) && /\b(?:comando|plugin)\b/i.test(t)) {
    return { kind: "delete", name: forcedName, spec: "" };
  }
  m = rest.match(/(?:desactiva|activa|apaga|enciende|bloquea|desbloquea)\s+(?:el\s+)?(?:comando\s+)?!?([a-z0-9_]{2,24})\b/is);
  if (m && fixName(m[1])) return { kind: "modify", name: fixName(m[1]), spec: /^(?:activa|enciende|desbloquea)/i.test(m[0]) ? "activalo" : "desactivalo" };
  m = rest.match(/(?:quita|elimina|borra)\s+(?:la\s+)?regla\s+(?:del\s+)?(?:comando\s+)?!?([a-z0-9_]{2,24})\b/is);
  if (m && fixName(m[1])) return { kind: "modify", name: fixName(m[1]), spec: "quita la regla" };
  m = rest.match(/(?:cambia|modifica|actualiza|edita|arregla|mejora)\s+!([a-z0-9_]{2,24})\b[\s,:-]*(.*)?/is);
  if (m) return { kind: "modify", name: sanitizeName(m[1]), spec: cleanSpec(m[2]) };
  if (forcedName && /(?:quiero|puedes|necesito|hazme|crea|crear|añade|agrega|pon)\b/i.test(rest) && /\b(?:comando|plugin)\b/i.test(t)
      && !/(?:elimina|borra|quita|remueve|cambia|modifica|actualiza|edita|arregla|mejora)\b/i.test(rest)) {
    const spec = cleanSpec(rest.replace(/^.*?\b(?:comando|plugin)\b/i, ""));
    return { kind: "create", name: forcedName, spec };
  }
  m = rest.match(new RegExp(`(?:elimina|eliminar|borra|borrar|quita|quitar|remueve|remover)\\s+(?:el\\s+)?(?:comando|plugin)\\s+${NAME}`, "i"))
    || rest.match(new RegExp(`(?:elimina|eliminar|borra|borrar|quita|quitar)\\s+!${NAME}`, "i"));
  if (m) {
    const name = sanitizeName(m[1]);
    const after = rest.slice(m.index + m[0].length).trim();
    if (name !== "del" || delOk(after)) return { kind: "delete", name, spec: "" };
  }
  m = rest.match(new RegExp(`(?:cambia|modifica|actualiza|edita|arregla|mejora)\\s+(?:el\\s+)?(?:comando|plugin)\\s+${NAME}\\b[\\s,:-]*(.*)?`, "is"));
  if (m) {
    const name = sanitizeName(m[1]);
    if (name !== "del" || delOk(m[2])) return { kind: "modify", name, spec: cleanSpec(m[2]) };
  }
  m = rest.match(new RegExp(`(?:añade|añadir|agrega|crea|crear|hazme|haz|pon|nuevo)\\s+(?:por\\s+favor\\s+)?(?:(?:un|el|la)\\s+)?(?:nuevo\\s+|nueva\\s+)?(?:comando|plugin)\\s+${NAME}\\b[\\s,:-]*(.*)?`, "is"));
  if (m) {
    const name = forcedName || sanitizeName(m[1]);
    if (name !== "del" || delOk(m[2])) return { kind: "create", name, spec: cleanSpec(m[2]) };
  }
  m = rest.match(/(?:añade|añadir|agrega|crea|crear|hazme|haz|pon)\s+(?:por\s+favor\s+)?(?:(?:un|el|la)\s+)?(?:nuevo\s+|nueva\s+)?(?:comando|plugin)\b[\s,:-]*(.*)?/is);
  if (m) {
    let spec = cleanSpec(m[1]);
    let name = forcedName;
    // v2.6.29 · "si añade el comando el Hola": el nombre viene como
    // "el/la + palabra" tras "comando". Sin esto el nombre quedaba null y la
    // IA preguntaba "¿Cómo se va a llamar?" aunque ya se lo habían dado
    // (mismo fallo que con "del" en v2.6.25). No valen palabras comunes ni
    // "comando/plugin/grupo/bot/chat" como nombre.
    if (!name) {
      const elName = spec.match(/^(?:el|la)\s+((?!(?:que|para|con|de|el|la|los|las|un|una|y|o|se|su|al|grupo|comando|plugin|bot|chat)\b)[a-z0-9_]{2,24})\b[\s,:-]*(.*)?$/is);
      if (elName) {
        name = sanitizeName(elName[1]);
        spec = cleanSpec(elName[2]);
      }
    }
    return { kind: "create", name, spec };
  }
  // v2.6.182 · «El comando se llamará migajeros» (sin verbo crear): antes
  // devolvía null y la IA solo decía «queda establecido» sin crear nada.
  if (forcedName && (/\bcomando\b/i.test(t) || /se\s+llamar[aá]|ll[aá]malo/i.test(t))) {
    return { kind: "create", name: forcedName, spec: cleanSpec(rest.replace(/\b(?:el|la|un|una)?\s*comando\b/i, "").replace(/\besdeath\b/gi, "")) };
  }
  m = rest.match(/(?:añade|añadir|agrega|crea|crear|hazme|haz|pon)\s+!([a-z0-9_]{2,24})\b[\s,:-]*(.*)?/is);
  if (m) return { kind: "create", name: sanitizeName(m[1]), spec: cleanSpec(m[2]) };
  return null;
}

/** Prompt de sistema para que la IA genere el código del plugin. */
const CODEGEN_SYSTEM = [
  "Eres la programadora del bot de WhatsApp Esdeath (Node.js, CommonJS). Genera el código de UN plugin a partir de lo que pide el owner.",
  "Responde SOLO con el código dentro de un bloque ```js ... ```. Nada de explicaciones fuera del bloque.",
  "",
  "FORMATO EXACTO (no lo cambies):",
  "module.exports = {",
  "  name: [\"saludo\", \"hola2\"], // primer nombre = el pedido; alias opcionales",
  "  description: \"...\", // obligatoria, frase corta para el menú",
  "  ownerOnly: false,",
  "  primaryOwnerOnly: false, // true SOLO si pide que lo use únicamente Jinn",
  "  async run(ctx) {",
  "    const { args, text, reply, react, usedPrefix, command, isGroup, isOwner } = ctx;",
  "    await reply({ text: \"...\" });",
  "  },",
  "};",
  "",
  "Lo que ctx trae (ÚSALO, no inventes otra API):",
  "- args: array de palabras tras el comando. text: todo el texto tras el comando.",
  "- reply({ text }): responde en el chat. react(\"❄\"): reacciona al mensaje.",
  "- usedPrefix: prefijo (!). command: nombre con el que lo llamaron.",
  "- isGroup: true en grupos. isOwner: true si es el owner. getTarget(): JID mencionado o citado.",
  "- ctx.askAI(prompt): IA del bot ya conectada (Alyacore → FreeLLMAPI respaldo). Si el comando necesita IA/dato inteligente, ÚSALA y responde su texto; PROHIBIDO fetch a Alyacore/FreeLLMAPI/OpenAI/Pollinations o inventar endpoints/claves.",
  "- ctx.runCommand(\"origen\", ctx): ejecuta un comando existente (clones). reply SIEMPRE objeto: await reply({ text: \"...\" }).",
  "- isAdmin(): async, true si quien escribe es admin. isBotAdmin(): true si el bot es admin.",
  "- sock, msg, from, sender: también están en ctx. Para BORRAR un mensaje (comando tipo !del): el usuario responde al mensaje a borrar; saca stanzaId y participant del contextInfo de msg y usa await sock.sendMessage(from, { delete: { remoteJid: from, fromMe: false, id: stanzaId, participant } }). Para borrar un mensaje del propio bot: await sock.sendMessage(from, { delete: msg.key }). Si no hay mensaje citado, explica que hay que responder al mensaje y escribir el comando.",
  "",
  "REGLAS DURAS (si las rompes, el código se rechaza):",
  "- PROHIBIDO: require(), import(), child_process, exec, spawn, eval, new Function, process.*, global.*, globalThis, constructor, __proto__, setInterval, bucles infinitos, fetch a direcciones internas/locales, __dirname, __filename, fs, disco, claves o tokens.",
  "- Puedes usar fetch (global) para APIs públicas, Math, Date, JSON, arrays y strings.",
  "- NUNCA inventes endpoints ni pidas un dato a una IA si el comando origen es local (ej. medidores !inteligente/!rico son porcentaje local, sin IA). Si piden clon de un comando existente, usa await ctx.runCommand(\"origen\", ctx).",
  "- Respuestas SIEMPRE en español, estilo Esdeath (fría y elegante, ❄ con moderación).",
  "- Sin bucles infinitos ni esperas largas. Máximo 8000 caracteres de código.",
  "- El nombre del comando es el que pide el owner; no lo cambies. description: una frase corta.",
  "- Si lo que pide no se puede hacer solo con esto (necesita disco, shell, claves o librerías nuevas), genera igualmente lo más cercano y pon al inicio del run: await reply({ text: \"❄ Esto necesita que Jinn lo complete a mano: ...\" }); y explica qué falta en ese mismo mensaje.",
].join("\n");

/**
 * v2.6.98 · Prompt para generar el CUERPO de un `case` del switch de main.js
 * (editar un comando del núcleo que vive en main.js). El formato es distinto
 * al de un plugin: solo sentencias, sin case ni module.exports, terminando
 * en break;. Las variables listadas son las que existen en ese punto del
 * switch; si el modelo usa otra, el comando fallaría al ejecutarse.
 */
const CASEGEN_SYSTEM = [
  "Eres la programadora del bot de WhatsApp Esdeath (Node.js, CommonJS). Modifica el cuerpo de UN case del switch principal de main.js.",
  "Responde SOLO con el código dentro de un bloque ```js ... ```. Nada de explicaciones fuera del bloque.",
  "",
  "FORMATO EXACTO (no lo cambies):",
  "- Solo las SENTENCIAS del cuerpo del case. SIN la línea `case \"nombre\":`, SIN `module.exports`, SIN `async run(ctx)`.",
  "- Termina SIEMPRE en `break;` (si no, el comando se cae al siguiente case).",
  "- Variables disponibles en ese punto (ÚSALAS, no inventes otras): sock, msg, from, sender, args, text, body, isGroup, senderIsOwner, settings, economy, usedPrefix, command.",
  "- Para responder: await sock.sendMessage(from, { text: \"...\" }, { quoted: msg });",
  "- Para reaccionar: await reactToMessage(sock, msg, \"✅\");",
  "- El objetivo (mencionado o citado) es getMentionedJid(msg) || getQuotedParticipant(msg).",
  "- PROHIBIDO: require(), import(), child_process, exec, spawn, eval, new Function, process.*, global.*, globalThis, constructor, __proto__, setInterval, bucles infinitos, fetch a direcciones internas/locales, __dirname, __filename, fs, disco, claves o tokens.",
  "",
  "Ejemplo de cuerpo válido:",
  "```js",
  "await sock.sendMessage(from, { text: \"pong 🏓\" }, { quoted: msg });",
  "break;",
  "```",
].join("\n");

/** Saca el código de la respuesta de la IA (bloque ```js o texto directo). */
function extractCode(text) {
  const t = String(text || "");
  const fenced = t.match(/```(?:js|javascript)?\s*\n([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const idx = t.indexOf("module.exports");
  if (idx >= 0) return t.slice(idx).trim();
  return t.trim();
}

// Patrones prohibidos en código generado (la IA no debe poder escapar del plugin).
const FORBIDDEN = [
  [/require\s*\(/, "require()"],
  [/child_process/, "child_process"],
  [/\bexec\s*\(/, "exec()"],
  [/\bspawn\s*\(/, "spawn"],
  [/\beval\s*\(/, "eval()"],
  [/new\s+Function/, "new Function"],
  [/process\s*\./, "process.*"],
  [/global\s*\./, "global.*"],
  [/__dirname|__filename/, "__dirname/__filename"],
  [/\bfs\s*\./, "fs.*"],
  [/readFile|writeFile|appendFile|unlinkSync|mkdirSync/, "acceso a disco"],
  [/\.env|API_KEY|api[_-]?key|token\s*=/i, "claves/tokens"],
  [/\bglobalThis\b/, "globalThis"],
  [/\bimport\s*\(/, "import()"],
  [/\.\s*constructor\b|\[\s*["']constructor["']\s*\]/, "constructor"],
  [/__proto__|\.\s*prototype\b/, "__proto__/prototype"],
  [/\bsetInterval\s*\(/, "setInterval"],
  [/\bwhile\s*\(\s*true\s*\)|\bfor\s*\(\s*;\s*;\s*\)/, "bucle infinito"],
  [/\bReflect\s*\.|\bProxy\s*\(/, "Reflect/Proxy"],
  [/\bBuffer\s*\./, "Buffer.*"],
  [/alyacore|freellmapi|workers\.dev\/v1|api\.openai\.com|pollinations/i, "endpoint de IA directo (usa ctx.askAI)"],
  [/(?:https?:\/\/)?(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[::1\]|[a-z0-9-]+\.local\b)/i, "fetch a dirección interna/local"],
];


/** Nombres declarados en el primer name: del module.exports (sin ejecutar). */
function declaredNames(code) {
  const c = String(code || "");
  const start = c.indexOf("module.exports");
  const tail = start >= 0 ? c.slice(start) : c;
  const arr = tail.match(/\bname\s*:\s*\[([^\]]*)\]/);
  let raw = [];
  if (arr) raw = [...arr[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
  else {
    const one = tail.match(/\bname\s*:\s*["'`]([^"'`]+)["'`]/);
    if (one) raw = [one[1]];
  }
  return [...new Set(raw.map((n) => sanitizeName(n)).filter(Boolean))];
}
function rawDeclaredNames(code) {
  const c = String(code || "");
  const start = c.indexOf("module.exports");
  const tail = start >= 0 ? c.slice(start) : c;
  const arr = tail.match(/\bname\s*:\s*\[([^\]]*)\]/);
  if (arr) return [...arr[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => sanitizeName(m[1]));
  const one = tail.match(/\bname\s*:\s*["'`]([^"'`]+)["'`]/);
  return one ? [sanitizeName(one[1])] : [];
}
function declaredDescription(code) {
  const c = String(code || "");
  const start = c.indexOf("module.exports");
  const tail = start >= 0 ? c.slice(start) : c;
  const m = tail.match(/\bdescription\s*:\s*(["'`])((?:\\.|(?!\1)[\s\S])*)\1/);
  return m ? m[2].replace(/\s+/g, " ").trim() : "";
}
function cleanDescription(text, fallback) {
  const d = String(text || "").replace(/[`\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  return d || String(fallback || "Comando personalizado creado por la IA.").slice(0, 140);
}
/**
 * Normaliza el plugin sin ejecutarlo: nombre pedido primero, alias válidos
 * conservados (sin colisión con reserved), descripción garantizada y
 * primaryOwnerOnly si se pide. Solo toca el primer name:/description: tras
 * module.exports, no un name: anidado posterior.
 */
function normalizeCode(code, clean, opts = {}) {
  const reserved = new Set((opts.reserved || []).map((n) => String(n).toLowerCase()));
  const declared = rawDeclaredNames(code);
  // El primer nombre declarado era el principal generado: si no es el pedido, no se conserva como alias.
  const aliasPool = declared[0] === clean ? declared.slice(1) : declared.slice(1);
  const aliases = aliasPool.filter((n) => n !== clean && !reserved.has(n)).slice(0, 7);
  const names = [clean, ...aliases];
  const description = cleanDescription(declaredDescription(code), opts.description || opts.spec);
  let out = String(code).trim();
  const start = out.indexOf("module.exports");
  const head = start >= 0 ? out.slice(0, start) : "";
  let tail = start >= 0 ? out.slice(start) : out;
  const nameJson = `name: ${JSON.stringify(names)}`;
  if (/\bname\s*:\s*\[[^\]]*\]/.test(tail)) tail = tail.replace(/\bname\s*:\s*\[[^\]]*\]/, nameJson);
  else if (/\bname\s*:\s*["'`][^"'`]*["'`]/.test(tail)) tail = tail.replace(/\bname\s*:\s*["'`][^"'`]*["'`]/, nameJson);
  else tail = tail.replace(/module\.exports\s*=\s*\{/, `module.exports = { ${nameJson},`);
  const descJson = `description: ${JSON.stringify(description)}`;
  if (/\bdescription\s*:\s*(["'`])(?:\\.|(?!\1)[\s\S])*\1/.test(tail)) {
    tail = tail.replace(/\bdescription\s*:\s*(["'`])(?:\\.|(?!\1)[\s\S])*\1/, descJson);
  } else {
    tail = tail.replace(/module\.exports\s*=\s*\{/, `module.exports = { ${descJson},`);
  }
  if (opts.primaryOwnerOnly === true || /\bprimaryOwnerOnly\s*:\s*true\b/.test(tail)) {
    if (/\bprimaryOwnerOnly\s*:\s*(?:true|false)\b/.test(tail)) tail = tail.replace(/\bprimaryOwnerOnly\s*:\s*(?:true|false)\b/, "primaryOwnerOnly: true");
    else tail = tail.replace(/module\.exports\s*=\s*\{/, "module.exports = { primaryOwnerOnly: true,");
  }
  return { code: head + tail, names, aliases, description };
}
function reservedNames(opts = {}, exclude = []) {
  let list = Array.isArray(opts.reserved) ? opts.reserved : null;
  if (!list) {
    try {
      if (typeof global.__esdeathListCommands === "function") list = global.__esdeathListCommands();
    } catch (_) {}
  }
  const ex = new Set(exclude.map((n) => String(n).toLowerCase()));
  return (list || []).map((n) => String(n).toLowerCase()).filter((n) => !ex.has(n));
}
/** Archivo que registró un nombre, o null; undefined si no se puede comprobar. */
function loadedFileFor(name) {
  try {
    if (typeof global.__esdeathPluginFileFor === "function") return global.__esdeathPluginFileFor(name) || null;
  } catch (_) {}
  return undefined;
}
function verifyLoaded(names, fileName) {
  for (const n of names) {
    const f = loadedFileFor(n);
    if (f !== undefined) {
      if (f !== fileName) return false;
    } else if (isLoaded(n) === false) return false;
  }
  return true;
}

/** Valida el código sin ejecutarlo. Devuelve { ok, error? }. */
function validateCode(code) {
  const c = String(code || "");
  if (!c) return { ok: false, error: "Código vacío." };
  if (c.length > MAX_CODE_CHARS) return { ok: false, error: `Código demasiado largo (${c.length} caracteres, máx. ${MAX_CODE_CHARS}).` };
  if (!/module\.exports\s*=/.test(c)) return { ok: false, error: "Falta module.exports = {...}." };
  if (!/async\s+run\s*\(/.test(c)) return { ok: false, error: "Falta async run(ctx) {...}." };
  for (const [re, label] of FORBIDDEN) {
    if (re.test(c)) return { ok: false, error: `Patrón prohibido en código generado: ${label}.` };
  }
  try {
    new vm.Script(c, { filename: "plugin-generado.js" });
  } catch (e) {
    return { ok: false, error: "Error de sintaxis: " + String(e.message || e).slice(0, 200) };
  }
  return { ok: true };
}

function changesPath(changesFile) {
  return changesFile || DEFAULT_CHANGES_FILE;
}

function loadChanges(changesFile) {
  try {
    const raw = JSON.parse(fs.readFileSync(changesPath(changesFile), "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

function saveChanges(list, changesFile) {
  try {
    const f = changesPath(changesFile);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(list.slice(0, MAX_CHANGES), null, 2), "utf8");
    return true;
  } catch (_) {
    return false;
  }
}

function recordChange(entry, changesFile) {
  const list = loadChanges(changesFile);
  list.unshift({ ...entry, at: Date.now() });
  saveChanges(list, changesFile);
}

function reloadPlugins() {
  try {
    if (typeof global.__esdeathLoadPlugins === "function") global.__esdeathLoadPlugins();
    return true;
  } catch (_) {
    return false;
  }
}

function isLoaded(name) {
  try {
    if (typeof global.__esdeathListCommands !== "function") return null; // sin bot: no se puede comprobar
    return global.__esdeathListCommands().map((n) => String(n).toLowerCase()).includes(String(name).toLowerCase());
  } catch (_) {
    return null;
  }
}

function findExistingFile(name, pluginsDir) {
  const dir = pluginsDir || DEFAULT_PLUGINS_DIR;
  try {
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
      if (f === `custom_${name}.js`) return path.join(dir, f);
    }
  } catch (_) {}
  return null;
}


/** v2.6.183 · Prueba de ejecución real antes de guardar: corre run(ctx)
 * con ctx falso completo. Si explota, no responde nada o tarda >5s, el
 * código se rechaza y la IA lo regenera (antes se guardaba sin probar y
 * cualquier comando creado fallaba en WhatsApp). */
async function smokeTestCode(code, name) {
  const sent = [];
  const sandbox = { module: { exports: {} }, exports: {}, console, setTimeout, clearTimeout,
    fetch: (...a) => fetch(a[0], { ...(a[1] || {}), signal: AbortSignal.timeout(4000) }) };
  sandbox.exports = sandbox.module.exports;
  try { vm.createContext(sandbox); new vm.Script(String(code)).runInContext(sandbox, { timeout: 2000 }); }
  catch (e) { return { ok: false, error: "no carga: " + String(e.message || e).slice(0, 200) }; }
  const plugin = sandbox.module.exports;
  if (!plugin || typeof plugin.run !== "function") return { ok: false, error: "falta run(ctx)" };
  const sender = "1234567890@s.whatsapp.net", from = "123456789-987654321@g.us";
  const ctx = { sock: { sendMessage: async (j, c) => { sent.push(c); return {}; }, user: { id: "0@s.whatsapp.net" } },
    msg: { key: { remoteJid: from, participant: sender, id: "SMOKE" }, message: { extendedTextMessage: { text: "!" + name + " prueba", contextInfo: { mentionedJid: [sender], participant: sender, stanzaId: "SMOKE", quotedMessage: { conversation: "prueba" } } } } },
    from, sender, args: ["prueba"], text: "prueba", rawText: "prueba", body: "!" + name + " prueba",
    usedPrefix: "!", prefix: "!", command: name, isGroup: true, isOwner: true, isPrimaryOwner: true,
    settings: {}, economy: {},
    reply: async (c) => { sent.push(typeof c === "string" ? { text: c } : c); },
    react: async () => {}, getTarget: () => sender, isAdmin: async () => true, isBotAdmin: () => true,
    askAI: async () => "Respuesta de prueba de la IA.",
    runCommand: async () => { sent.push({ text: "__clone_ok__" }); return true; } };
  try {
    await Promise.race([plugin.run(ctx), new Promise((_, rej) => setTimeout(() => rej(new Error("tardó más de 5s en responder")), 5000))]);
  } catch (e) { return { ok: false, error: "falla al ejecutarse: " + String(e.message || e).slice(0, 200) }; }
  if (!sent.length) return { ok: false, error: "se ejecutó pero no respondió nada" };
  return { ok: true };
}

/**
 * Guarda un plugin generado (tras la confirmación de Jinn).
 * opts: { pluginsDir, changesFile } (para tests).
 * Devuelve { ok, file, name, backup?, overwritten?, error? }.
 */
function savePlugin(name, code, opts = {}) {
  const clean = sanitizeName(name);
  if (!clean) return { ok: false, error: "Nombre de comando no válido." };
  const v = validateCode(code);
  if (!v.ok) return { ok: false, error: v.error };
  const dir = opts.pluginsDir || DEFAULT_PLUGINS_DIR;
  const changesFile = opts.changesFile;
  const existing = findExistingFile(clean, dir);
  const fileName = existing ? path.basename(existing) : `custom_${clean}.js`;
  const target = path.join(dir, fileName);
  // No pisar núcleo: si el nombre ya existe y no es este custom, se rechaza.
  let ownNames = [];
  if (existing) { try { ownNames = declaredNames(fs.readFileSync(existing, "utf8")); } catch (_) {} }
  const reserved = reservedNames(opts, [clean, ...ownNames]);
  if (!existing && reservedNames(opts, ownNames).includes(clean)) {
    return { ok: false, error: `!${clean} ya existe en el núcleo u otro plugin; elige otro nombre.` };
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(dir, ".backups"), { recursive: true });
    let backup = null;
    if (fs.existsSync(target)) {
      backup = path.join(dir, ".backups", `${fileName}.${Date.now()}.js`);
      fs.copyFileSync(target, backup);
    }
    const norm = normalizeCode(code, clean, { ...opts, reserved });
    const v2 = validateCode(norm.code);
    if (!v2.ok) return { ok: false, error: v2.error };
    fs.writeFileSync(target, norm.code + "\n", "utf8");
    reloadPlugins();
    if (!verifyLoaded(norm.names, fileName)) {
      if (backup) fs.copyFileSync(backup, target);
      else { try { fs.unlinkSync(target); } catch (_) {} }
      reloadPlugins();
      return { ok: false, error: "El plugin se guardó pero no cargó desde su archivo (¿error al requerirlo o nombre en conflicto?). Se restauró el anterior." };
    }
    recordChange({ kind: "save", name: clean, file: fileName, backup: backup ? path.basename(backup) : null }, changesFile);
    return { ok: true, file: fileName, name: clean, aliases: norm.aliases, description: norm.description, backup: backup ? path.basename(backup) : null, overwritten: Boolean(backup) };
  } catch (e) {
    return { ok: false, error: "Error guardando el plugin: " + String(e.message || e).slice(0, 200) };
  }
}

/**
 * !saveplugin de Jinn: mismo camino seguro que la IA. El nombre pedido se
 * fuerza a plugins/custom_<nombre>.js (nunca pisa un plugin del núcleo),
 * el código se valida igual, con copia previa y verificación de carga real.
 */
function saveManualPlugin(requested, code, opts = {}) {
  const base = String(requested || "").replace(/\.js$/i, "").replace(/^custom_/i, "");
  const clean = sanitizeName(base);
  if (!clean) return { ok: false, error: "Nombre no válido: usa letras/números, 2-24 caracteres (ej. !saveplugin saludo)." };
  return savePlugin(clean, code, opts);
}

/**
 * v2.6.98 · Guarda código en un archivo de plugin EXISTENTE del núcleo
 * (plugins/foo.js, no custom_). Misma seguridad que savePlugin: valida,
 * copia de seguridad, recarga en caliente y comprueba que quedó cargado.
 * `file` puede ser "plugins/foo.js" o ruta absoluta. Devuelve como savePlugin.
 */
function savePluginFile(file, code, name, opts = {}) {
  const clean = sanitizeName(name);
  if (!clean) return { ok: false, error: "Nombre de comando no válido." };
  const v = validateCode(code);
  if (!v.ok) return { ok: false, error: v.error };
  const root = opts.root ? path.resolve(opts.root) : path.join(__dirname, "..");
  const target = path.isAbsolute(file) ? file : path.join(root, file);
  if (!target.endsWith(".js") || !target.startsWith(path.join(root, "plugins") + path.sep)) {
    return { ok: false, error: "Solo se pueden editar archivos de plugins/." };
  }
  if (!fs.existsSync(target)) return { ok: false, error: "El archivo ya no existe: " + file };
  const dir = path.dirname(target);
  const fileName = path.basename(target);
  try {
    fs.mkdirSync(path.join(dir, ".backups"), { recursive: true });
    const backup = path.join(dir, ".backups", `${fileName}.${Date.now()}.js`);
    fs.copyFileSync(target, backup);
    let ownNames = [];
    try { ownNames = declaredNames(fs.readFileSync(target, "utf8")); } catch (_) {}
    const norm = normalizeCode(code, clean, { ...opts, reserved: reservedNames(opts, [clean, ...ownNames]) });
    const v2 = validateCode(norm.code);
    if (!v2.ok) return { ok: false, error: v2.error };
    fs.writeFileSync(target, norm.code + "\n", "utf8");
    reloadPlugins();
    if (!verifyLoaded(norm.names, fileName)) {
      fs.copyFileSync(backup, target);
      reloadPlugins();
      return { ok: false, error: "El plugin se guardó pero no cargó desde su archivo. Se restauró el anterior." };
    }
    recordChange({ kind: "save", name: clean, file: fileName, backup: path.basename(backup) }, opts.changesFile);
    return { ok: true, file: fileName, name: clean, aliases: norm.aliases, description: norm.description, backup: path.basename(backup), overwritten: true };
  } catch (e) {
    return { ok: false, error: "Error guardando el plugin: " + String(e.message || e).slice(0, 200) };
  }
}

/** v2.6.98 · Valida el cuerpo de un `case` (sin module.exports ni run). */
function validateCaseBody(code) {
  const c = String(code || "");
  if (!c) return { ok: false, error: "Código vacío." };
  if (c.length > MAX_CODE_CHARS) return { ok: false, error: `Código demasiado largo (${c.length} caracteres, máx. ${MAX_CODE_CHARS}).` };
  for (const [re, label] of FORBIDDEN) {
    if (re.test(c)) return { ok: false, error: `Patrón prohibido en código generado: ${label}.` };
  }
  try {
    new vm.Script(`async function __t(){ switch(1){ case "__x":\n${c}\n } }`, { filename: "case-generado.js" });
  } catch (e) {
    return { ok: false, error: "Error de sintaxis: " + String(e.message || e).slice(0, 200) };
  }
  return { ok: true };
}

const DEFAULT_MAIN_PATH = path.join(__dirname, "..", "main.js");
const AI_BACKUP_DIR = path.join(__dirname, "..", ".ai-backup");

/**
 * v2.6.98 · Reemplaza el cuerpo de un `case` del switch principal de main.js
 * (editar un comando del núcleo que vive en main.js). Seguridad:
 *  - localiza el case con el catálogo (mismo parser que las fichas);
 *    si el cuerpo llegó al tope de 140 líneas, se niega (límite no fiable).
 *  - el cuerpo nuevo debe terminar en break; (o return;) y pasar la
 *    validación de patrones prohibidos + sintaxis.
 *  - se valida el archivo COMPLETO antes de escribir; copia en .ai-backup/.
 *  - NO reinicia el bot: main.js solo se aplica al reiniciar (lo dice el
 *    mensaje de confirmación). Devuelve { ok, file, backup?, error? }.
 */
function replaceSwitchCase(name, newBody, opts = {}) {
  const clean = sanitizeName(name);
  if (!clean) return { ok: false, error: "Nombre de comando no válido." };
  const body = String(newBody || "").trim();
  if (!body) return { ok: false, error: "El código nuevo está vacío." };
  const v = validateCaseBody(body);
  if (!v.ok) return { ok: false, error: v.error };
  const tail = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").trim();
  if (!/break\s*;\s*$/.test(tail) && !/return\b[^;]*;\s*$/.test(tail)) {
    return { ok: false, error: "El código nuevo debe terminar en break; (o return;)." };
  }
  const mainPath = opts.mainPath || DEFAULT_MAIN_PATH;
  const cat = require("./cmdCatalog");
  if (typeof cat.caseRange !== "function") return { ok: false, error: "El catálogo no sabe localizar el comando." };
  const range = cat.caseRange(clean, mainPath);
  if (!range) return { ok: false, error: `No encontré el comando !${clean} en el switch de main.js.` };
  if (range.capped) return { ok: false, error: `El comando !${clean} es demasiado largo para editarlo así (más de 140 líneas).` };
  let src;
  try { src = fs.readFileSync(mainPath, "utf8"); }
  catch (e) { return { ok: false, error: "No pude leer main.js: " + String(e.message || e).slice(0, 120) }; }
  const lines = src.split("\n");
  // El cuerpo suele terminar con la llave que cierra el bloque del case
  // (`}` sola en su línea): esa llave NO se reemplaza, se conserva.
  let replaceEnd = range.end;
  if (replaceEnd > range.bodyStart && lines[replaceEnd - 1].trim() === "}") replaceEnd--;
  const next = [...lines.slice(0, range.bodyStart), ...body.split("\n"), ...lines.slice(replaceEnd)];
  const nextSrc = next.join("\n");
  try { new vm.Script(nextSrc, { filename: "main.js" }); }
  catch (e) { return { ok: false, error: "El cambio rompería main.js (sintaxis): " + String(e.message || e).slice(0, 200) }; }
  try {
    const backupDir = opts.backupDir
      ? (path.isAbsolute(opts.backupDir) ? opts.backupDir : path.join(__dirname, "..", opts.backupDir))
      : AI_BACKUP_DIR;
    fs.mkdirSync(backupDir, { recursive: true });
    const backupName = `main.js.${Date.now()}.js`;
    fs.copyFileSync(mainPath, path.join(backupDir, backupName));
    fs.writeFileSync(mainPath, nextSrc, "utf8");
    recordChange({ kind: "edit-switch", name: clean, file: "main.js", backup: backupName, backupDir: opts.backupDir || ".ai-backup" }, opts.changesFile);
    return { ok: true, file: "main.js", backup: backupName };
  } catch (e) {
    return { ok: false, error: "Error escribiendo main.js: " + String(e.message || e).slice(0, 200) };
  }
}

/**
 * Deshace el último cambio registrado: restaura la copia o borra el creado.
 * Devuelve { ok, message }.
 */
function undoLastChange(opts = {}) {
  const dir = opts.pluginsDir || DEFAULT_PLUGINS_DIR;
  const changesFile = opts.changesFile;
  const list = loadChanges(changesFile);
  const last = list[0];
  if (!last) return { ok: false, message: "No hay cambios de plugins que deshacer." };
  try {
    // v2.6.98 · Edición del switch de main.js: la copia vive en .ai-backup/.
    if (last.kind === "edit-switch") {
      const bdir = last.backupDir
        ? (path.isAbsolute(last.backupDir) ? last.backupDir : path.join(__dirname, "..", last.backupDir))
        : path.join(__dirname, "..", ".ai-backup");
      const mainPath = opts.mainPath || path.join(__dirname, "..", "main.js");
      if (last.backup && fs.existsSync(path.join(bdir, last.backup))) {
        fs.copyFileSync(path.join(bdir, last.backup), mainPath);
        list.shift();
        saveChanges(list, changesFile);
        return { ok: true, message: `✅ Restaurado main.js a su versión anterior (se había editado !${last.name}). Reinicia el bot para aplicar el cambio.` };
      }
      return { ok: false, message: "El último cambio fue editar main.js y no hay copia para restaurarlo. Revisa .ai-backup/." };
    }
    const target = path.join(dir, last.file);
    if (last.kind === "delete") {
      // Borrado con copia: restaurar desde .backups/.
      if (last.backup && fs.existsSync(path.join(dir, ".backups", last.backup))) {
        fs.copyFileSync(path.join(dir, ".backups", last.backup), target);
        list.shift();
        saveChanges(list, changesFile);
        reloadPlugins();
        return { ok: true, message: `✅ Restaurado ${last.file} (se había borrado).` };
      }
      return { ok: false, message: `El último cambio fue borrar ${last.file} y no hay copia para restaurarlo. Revisa plugins/.backups/.` };
    }
    if (last.backup) {
      fs.copyFileSync(path.join(dir, ".backups", last.backup), target);
    } else {
      try { fs.unlinkSync(target); } catch (_) {}
    }
    list.shift();
    saveChanges(list, changesFile);
    reloadPlugins();
    return { ok: true, message: last.backup ? `✅ Restaurado ${last.file} a su versión anterior.` : `✅ Eliminado ${last.file} (era nuevo, no había versión anterior).` };
  } catch (e) {
    return { ok: false, message: "Error deshaciendo el cambio: " + String(e.message || e).slice(0, 200) };
  }
}

/**
 * Borra un plugin generado (custom_). Con copia de seguridad.
 * Devuelve { ok, message }.
 */
function deletePlugin(name, opts = {}) {
  const clean = sanitizeName(name);
  if (!clean) return { ok: false, message: "Nombre de comando no válido." };
  const dir = opts.pluginsDir || DEFAULT_PLUGINS_DIR;
  const target = findExistingFile(clean, dir);
  if (!target) return { ok: false, message: `No hay ningún plugin generado con el nombre !${clean}.` };
  if (!path.basename(target).startsWith("custom_")) {
    return { ok: false, message: `!${clean} es un plugin del núcleo, no uno generado. No lo borro por seguridad; bórralo tú a mano si de verdad quieres.` };
  }
  try {
    fs.mkdirSync(path.join(dir, ".backups"), { recursive: true });
    const backup = path.join(dir, ".backups", `${path.basename(target)}.${Date.now()}.js`);
    let goneNames = [clean];
    try { goneNames = [...new Set([clean, ...declaredNames(fs.readFileSync(target, "utf8"))])]; } catch (_) {}
    fs.copyFileSync(target, backup);
    fs.unlinkSync(target);
    reloadPlugins();
    const still = goneNames.filter((n) => loadedFileFor(n) === path.basename(target));
    if (still.length) {
      // Rollback en caliente: restaurar archivo y registro, sin reiniciar.
      try { fs.copyFileSync(backup, target); } catch (_) {}
      reloadPlugins();
      return { ok: false, message: `No se pudo quitar !${clean} del registro en caliente (${still.map((n) => "!" + n).join(", ")}); se restauró como estaba, sin reiniciar.` };
    }
    recordChange({ kind: "delete", name: clean, file: path.basename(target), backup: path.basename(backup) }, opts.changesFile);
    return { ok: true, message: `✅ Plugin !${clean} borrado y fuera del menú, sin reiniciar (copia en plugins/.backups/).` };
  } catch (e) {
    return { ok: false, message: "Error borrando el plugin: " + String(e.message || e).slice(0, 200) };
  }
}


/** v2.6.184 · Clon: «como hace el comando X», «igual q hace el X»,
 * «funcione como el X», «igualito al X». Nunca verbos («hace») como nombre. */
const CLONE_STOP = new Set(["hace","hacer","haga","funciona","funcione","funcionar","muestra","muestre","mostrar","da","dar","responde","responda","comando","plugin","porcentaje","igual","como","que","el","la","los","las","un","una","de","del","al","a","q"]);
function parseCloneSpec(spec) {
  const t = String(spec || "").toLowerCase();
  const patterns = [
    /(?:como|igual(?:ito)?\s+(?:que|q|a)|lo mismo que|exactamente\s+como)\s+(?:hace|funciona|muestra|responde)?\s*(?:el\s+|la\s+)?(?:comando\s+|plugin\s+)?!([a-z0-9_]{2,24})\b/,
    /(?:como|igual(?:ito)?\s+(?:que|q|a)|lo mismo que|exactamente\s+como)\s+(?:hace|funciona|muestra|responde)\s+(?:el\s+|la\s+)?(?:comando\s+|plugin\s+)?([a-z0-9_]{2,24})\b/,
    /(?:igual(?:ito)?\s+(?:que|q|a|al)|lo mismo que|clon(?:a|es)?\s+(?:de|del)?|copia\s+(?:de|del)?|como)\s+(?:el\s+|la\s+)?(?:comando\s+|plugin\s+)([a-z0-9_]{2,24})\b/,
    /(?:igual(?:ito)?\s+(?:que|q|a|al)|lo mismo que|clon(?:a|es)?\s+(?:de|del)?|copia\s+(?:de|del)?)\s+(?:el\s+|la\s+)?!?([a-z0-9_]{2,24})\b/,
    /\bcomo\s+!([a-z0-9_]{2,24})\b/,
    /\bcomo\s+(?:el\s+|la\s+)([a-z0-9_]{2,24})\s*$/,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m && !CLONE_STOP.has(m[1])) return sanitizeName(m[1]);
  }
  return null;
}
/** Medidor local: «porcentaje de puto», «mida el % de suerte». */
function parseMeterSpec(spec, name) {
  const t = String(spec || "");
  if (!/porcentaje|%|medidor|mida|medir/i.test(t)) return null;
  const m = t.match(/(?:porcentaje|%)\s+(?:de\s+)?([a-záéíóúñ0-9_ ]{2,30}?)(?:\s+como\b|\s+igual\b|$)/i)
    || t.match(/(?:mida|medir|muestre|mostrar)\s+(?:el\s+)?(?:porcentaje\s+)?(?:de\s+)?([a-záéíóúñ0-9_ ]{2,30}?)(?:\s+como\b|\s+igual\b|$)/i);
  let label = m ? m[1].trim().replace(/\s+/g, " ") : "";
  if (!label || /^(?:porcentaje|el|la)$/i.test(label) || /\b(?:igual|como|hace|comando)\b/i.test(label)) label = String(name || "medidor");
  if (label.length > 30) label = label.slice(0, 30).trim();
  return { label };
}
function buildMeterCode(name, label) {
  const clean = sanitizeName(name); if (!clean) return null;
  const lab = String(label || clean).slice(0, 30);
  return [
    "module.exports = {",
    `  name: [${JSON.stringify(clean)}],`,
    `  description: ${JSON.stringify("Medidor de porcentaje de " + lab)},`,
    "  ownerOnly: false,",
    "  primaryOwnerOnly: false,",
    "  async run(ctx) {",
    "    const pct = Math.floor(Math.random() * 101);",
    "    const filled = Math.round(pct / 10);",
    "    const bar = \"█\".repeat(filled) + \"░\".repeat(10 - filled) + \" \" + pct + \"%\";",
    "    let target = ctx.sender;",
    "    try { if (typeof ctx.getTarget === \"function\") target = ctx.getTarget() || target; } catch (_) {}",
    "    const bare = String(target || \"\").split(\"@\")[0];",
    `    await ctx.reply({ text: "🧠 *Medidor del Imperio*\\n@" + bare + " es *" + pct + "%* " + ${JSON.stringify(lab)} + "\\n" + bar, mentions: target ? [target] : [] });`,
    "  },",
    "};",
  ].join("\n");
}
/** Simples deterministas: dado, moneda, respuesta fija. */
function buildSimpleCode(name, spec) {
  const clean = sanitizeName(name); const t = String(spec || "");
  if (!clean) return null;
  let body = null, desc = "";
  if (/\bdado\b|tire un dado|tira un dado/i.test(t)) { desc = "Tira un dado"; body = "const n = 1 + Math.floor(Math.random() * 6); await ctx.reply({ text: \"🎲 Salió el *\" + n + \"*\" });"; }
  else if (/\bmoneda\b|cara o cruz/i.test(t)) { desc = "Cara o cruz"; body = "await ctx.reply({ text: Math.random() < 0.5 ? \"🪙 *Cara*\" : \"🪙 *Cruz*\" });"; }
  else {
    const m = t.match(/(?:responda|responder|diga|decir|responde)\s+(.+)$/i);
    if (m && m[1].trim().length <= 200 && !/porcentaje|como hace|igual/i.test(m[1])) {
      const txt = m[1].trim().replace(/^["“]|["”]$/g, "");
      desc = "Responde: " + txt.slice(0, 40);
      body = `await ctx.reply({ text: ${JSON.stringify(txt)} });`;
    }
  }
  if (!body) return null;
  return ["module.exports = {", `  name: [${JSON.stringify(clean)}],`, `  description: ${JSON.stringify(desc)},`,
    "  ownerOnly: false,", "  primaryOwnerOnly: false,", "  async run(ctx) {", "    " + body, "  },", "};"].join("\n");
}
/** Código determinista de clon: delega en el comando origen real. */
function buildCloneCode(name, source) {
  const clean = sanitizeName(name), src = sanitizeName(source);
  if (!clean || !src || clean === src) return null;
  return [
    "module.exports = {",
    `  name: [${JSON.stringify(clean)}],`,
    `  description: ${JSON.stringify("Clon de !" + src)},`,
    "  ownerOnly: false,",
    "  primaryOwnerOnly: false,",
    "  async run(ctx) {",
    `    const ok = ctx && typeof ctx.runCommand === "function" ? await ctx.runCommand(${JSON.stringify(src)}, ctx) : false;`,
    `    if (!ok) await ctx.reply({ text: ${JSON.stringify("❄ No pude ejecutar !" + src + " desde este clon.")} });`,
    "  },",
    "};",
  ].join("\n");
}

/** Lee el código actual de un plugin generado (para modificarlo). */
function readPluginCode(name, pluginsDir) {
  const clean = sanitizeName(name);
  if (!clean) return null;
  const f = findExistingFile(clean, pluginsDir || DEFAULT_PLUGINS_DIR);
  if (!f) return null;
  try {
    return fs.readFileSync(f, "utf8");
  } catch (_) {
    return null;
  }
}

module.exports = {
  sanitizeName,
  parsePluginRequest,
  extractCode,
  validateCode,
  validateCaseBody,
  savePlugin,
  saveManualPlugin,
  savePluginFile,
  declaredNames,
  declaredDescription,
  normalizeCode,
  replaceSwitchCase,
  undoLastChange,
  deletePlugin,
  readPluginCode,
  parseCloneSpec,
  parseMeterSpec,
  buildMeterCode,
  buildSimpleCode,
  smokeTestCode,
  buildCloneCode,
  findExistingFile,
  CODEGEN_SYSTEM,
  CASEGEN_SYSTEM,
};
