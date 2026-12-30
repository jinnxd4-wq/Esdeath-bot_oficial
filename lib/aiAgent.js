/**
 * lib/aiAgent.js
 * Agente Esdeath: responde y EJECUTA cualquier comando del bot.
 *
 * La ejecución pasa por handleMessagesInner (global.__esdeathRunCommandAsUser),
 * así que se respetan owner, admin, soloadmin, bot off, premium, etc.
 *
 * FIX 2026-10-30:
 * - Los providers ahora reciben systemOverride / agentMode (antes se ignoraban).
 * - Heurísticas ampliadas: stickers, imágenes, pinterest, waifu, etc.
 * - Nunca falla en silencio: si algo sale mal, responde con texto.
 * - Si la IA solo "explica" el comando, se intenta ejecutar por heurística.
 */

const fs = require("fs");
const path = require("path");
const { systemPrompt } = require("./esdeathPersonality");
const { parseToolCalls, runTools, toolsCatalog } = require("./aiTools");
const { cleanAgentReply, cleanChatReply } = require("./aiReply");

/** Comandos que el agente no debe re-ejecutar (evitar bucles de IA).
 * v2.6.121: DeepSeek eliminado; !gpt/!chatgpt son alias de !ia
 * (el agente nunca encadena IA consigo misma).
 * qwen/gemini/dphn se quitaron y se dejan en la lista por si alguien los
 * escribe (caen en "comando desconocido" y el agente tampoco los encadena). */
const BLOCKED_CMDS = new Set([
  "ia", "ai", "esdeath", "gpt", "qwen", "chatgpt", "gemini", "gm", "dphn", "dolphin", "phin",
  "editar", "aireset", "olvidar", "resetai", "clearmemory",
]);

/**
 * v2.6.18 · Acciones destructivas: la IA nunca las ejecuta por inferencia
 * sin confirmar antes con el usuario (un "expulsa a @ana" mal entendido no
 * se puede deshacer con un "perdón"). Los comandos escritos directos con !
 * no pasan por aquí: esos los escribió el usuario tal cual.
 */
const DESTRUCTIVE_CMDS = new Set([
  "kick", "ban", "remove", "expulsar", "eliminar", "delete", "del", "block", "bloquear",
  "reset", "clear", "wipe", "leave", "salir", "shutdown", "restart", "reiniciar",
  "banuser", "unbanuser", "delwarn", "resetwarns", "demote", "degradar",
  "addowner", "delowner", "promote", "setprimary", "eval", "exec", "shell", "backup", "restore", "gstatus", "setstatus", "statusview", "setpremium", "unsetpremium", "unpremiumall", "gentoken", "close", "open", "cerrar", "abrir",
]);

function isDestructiveCommand(cmd) {
  return DESTRUCTIVE_CMDS.has(String(cmd || "").toLowerCase().replace(/^!+/, ""));
}

/**
 * v2.6.162 · Confirmación exacta: muestra comando + argumentos tal cual se
 * ejecutarán (antes el lote/herramientas solo nombraban el comando y Jinn
 * no veía cantidad/objetivo). El objetivo @mención/citado viaja en el
 * mensaje original y se indica si existe.
 */
function formatExactActions(actions, prefix, msg) {
  const pfx = prefix || "!";
  const lines = (actions || []).map((a) => {
    const cmd = String(a.cmd || "").toLowerCase().replace(/^!+/, "");
    const args = String(a.args || "").trim();
    return "• *" + pfx + cmd + (args ? " " + args.slice(0, 200) : "") + "*";
  });
  let target = "";
  try { if (_msgHasTarget(msg)) target = "\nObjetivo: la persona mencionada o citada en tu mensaje."; } catch (_) {}
  return lines.join("\n") + target;
}

function confirmText(actions, prefix, msg) {
  return "⚠️ Antes de hacerlo, confirmo exactamente esto:\n" +
    formatExactActions(actions, prefix, msg) +
    "\nEsto no se puede deshacer. ¿Confirmas? Responde *sí* o *no*.";
}

/**
 * Mapa de intenciones en lenguaje natural → comando + extractor de args.
 */
const INTENT_PATTERNS = [
  // ── Stickers / packs ──────────────────────────────────────────────
  {
    re: /(?:busca(?:me|r)?|encuentra|envi(?:a|ame)|mand(?:a|ame)|pon(?:me)?|quiero|dame|saca(?:me)?|tra(?:e|eme))\s+(?:un\s+)?(?:paquete\s+de\s+|pack\s+de\s+)?stickers?\s+(?:llamad[oa]s?\s+|de\s+|sobre\s+|con\s+|de\s+)?(.+)/i,
    cmd: "stickersearch",
    arg: 1,
  },
  {
    re: /(?:pack|paquete)\s+(?:de\s+)?stickers?\s+(?:llamad[oa]s?\s+|de\s+|sobre\s+|con\s+)?(.+)/i,
    cmd: "stickersearch",
    arg: 1,
  },
  {
    re: /stickersearch\s+(.+)/i,
    cmd: "stickersearch",
    arg: 1,
  },
  {
    re: /(?:stickers?\s+(?:de|con|sobre)\s+)(.+)/i,
    cmd: "stickersearch",
    arg: 1,
  },
  {
    re: /(?:busca(?:me)?|envi(?:a|ame)|mand(?:a|ame)|dame)\s+(?:un\s+)?(?:pack|paquete)\s+(?:de\s+)?(.+)/i,
    cmd: "stickersearch",
    arg: 1,
  },

  // ── Imágenes / Pinterest (cantidad opcional: "2 fotos de gatos") ──
  {
    // "dame 3 fotos de gatos", "mándame 2 imágenes de sakura"
    re: /(?:busca(?:me|r)?|envi(?:a|ame)|mand(?:a|ame)|pon(?:me)?|quiero|dame|muestra(?:me)?|saca(?:me)?|pasa(?:me)?|tira(?:me)?)\s+(\d{1,2})\s*(?:fotos?|imagen(?:es)?|imgs?|pics?|pictures?|pines?)\s+(?:de\s+|sobre\s+|con\s+|del?\s+)?(.+)/i,
    cmd: "pinterest",
    arg: "count_query",  // special: groups 1=count, 2=query
  },
  {
    re: /(?:busca(?:me|r)?|envi(?:a|ame)|mand(?:a|ame)|pon(?:me)?|quiero|dame|muestra(?:me)?|saca(?:me)?|pasa(?:me)?|tira(?:me)?|busca(?:me)?\s+en\s+(?:google\s+)?imagenes?)\s+(?:una?\s+|unas\s+|la\s+|el\s+|algo\s+(?:de\s+)?)?(?:imagen(?:es)?|foto(?:s)?|img|image|picture|pic)\s+(?:de\s+|sobre\s+|con\s+|del?\s+)?(.+)/i,
    cmd: "pinterest",
    arg: 1,
  },
  {
    // "3 fotos de gatos" / "2 imagenes de anime"
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(\d{1,2})\s*(?:fotos?|imagen(?:es)?|imgs?|pics?|pictures?)\s+(?:de\s+|sobre\s+)?(.{2,80})$/i,
    cmd: "pinterest",
    arg: "count_query",
  },
  {
    re: /(?:imagen(?:es)?|foto(?:s)?|img|image|picture|pic)\s+(?:de\s+|sobre\s+|con\s+|del?\s+)?(.+)/i,
    cmd: "pinterest",
    arg: 1,
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:una?\s+|unas\s+)?(?:foto|fotos|imagen|imagenes|img|picture|pic)\s+(?:de\s+|sobre\s+)?(.{2,80})$/i,
    cmd: "pinterest",
    arg: 1,
  },
  {
    re: /(?:pinterest|pin)\s+(.+)/i,
    cmd: "pinterest",
    arg: 1,
  },
  {
    re: /(?:busca(?:me)?|envi(?:a|ame)|mand(?:a|ame)|dame)\s+(?:en\s+)?pinterest\s+(.+)/i,
    cmd: "pinterest",
    arg: 1,
  },
  {
    re: /(?:en\s+)?pinterest\s+(?:busca(?:me)?|envi(?:a|ame)|mand(?:a|ame)|dame)?\s*(.+)/i,
    cmd: "pinterest",
    arg: 1,
  },

  // ── Control del bot (apagar / encender / self = modo pro) ──────────
  {
    re: /^(?:(?:por\s+favor|porfa|pf|oye|hey)\s+)?(?:apagate|ap[aá]gate|apaga(?:te|rte)?(?:\s+el\s+bot)?|du[eé]rmete|duerme(?:te)?|desactiva(?:te)?(?:\s+el\s+bot)?|callate|c[aá]llate|bot\s+off)\s*[.!?¡!]*$/i,
    cmd: "bot",
    fixedArgs: "off",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:apaga|desactiva|deshabilita)\s+(?:el\s+)?bot\s*[.!?¡!]*$/i,
    cmd: "bot",
    fixedArgs: "off",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:enci[eé]ndete|enciende(?:te)?|activa(?:te)?(?:\s+el\s+bot)?|despierta(?:te)?|prende(?:te)?(?:\s+el\s+bot)?|bot\s+on)\s*[.!?¡!]*$/i,
    cmd: "bot",
    fixedArgs: "on",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:activa|enciende|prende|habilita)\s+(?:el\s+)?bot\s*[.!?¡!]*$/i,
    cmd: "bot",
    fixedArgs: "on",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:activa(?:me)?|pon|ponme|habilita|enciende)?\s*(?:el\s+)?modo\s*(?:pro|self|privado)\s*[.!?¡!]*$/i,
    cmd: "self",
    fixedArgs: "on",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:self\s+on|modo\s+self(?:\s+on)?|modo\s+pro(?:\s+on)?)\s*[.!?¡!]*$/i,
    cmd: "self",
    fixedArgs: "on",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:desactiva|apaga|quita|deshabilita)\s+(?:el\s+)?modo\s*(?:pro|self|privado)\s*[.!?¡!]*$/i,
    cmd: "self",
    fixedArgs: "off",
  },
  {
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:self\s+off|modo\s+self\s+off|modo\s+pro\s+off)\s*[.!?¡!]*$/i,
    cmd: "self",
    fixedArgs: "off",
  },

  {
    re: /(?:busca(?:me)?|envi(?:a|ame)|mand(?:a|ame)|dame|quiero)\s+(?:una?\s+)?(?:waifu|neko|anime\s*girl)\s*(.*)/i,
    cmd: "waifu",
    arg: 1,
  },
  {
    re: /\bwaifu\b(?:\s+(.+))?/i,
    cmd: "waifu",
    arg: 1,
  },
  {
    re: /\bneko\b(?:\s+(.+))?/i,
    cmd: "neko",
    arg: 1,
  },

  // ── Música / video ────────────────────────────────────────────────
  {
    // "pon despacito", "ponme bad bunny", "toca x", "reproduce y" (sin decir "canción")
    re: /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:pon(?:me|ga|le)?|reproduce|reproduceme|toca(?:me)?)\s+(.{2,120})$/i,
    cmd: "play",
    arg: 1,
    notIf: /\b(?:pon(?:me)?\s+(?:on|off)|welcome|bienvenida|despedida|antilink|nombre|foto|imagen(?:es)?|sticker|stickers|waifu|neko|video|clima|alarma|recordatorio|bot|grupo|prefijo|idioma)\b/i,
  },
  {
    re: /(?:pon(?:me)?|reproduce|busca(?:me)?|descarga(?:me)?|play)\s+(?:la\s+)?(?:cancion|musica|tema|audio|song)\s*(?:de\s+)?(.+)/i,
    cmd: "play",
    arg: 1,
  },
  {
    re: /\b(?:play|mp3|ytmp3)\s+(.+)/i,
    cmd: "play",
    arg: 1,
  },
  {
    re: /(?:pon(?:me)?|descarga(?:me)?|busca(?:me)?)\s+(?:el\s+)?video\s+(?:de\s+)?(.+)/i,
    cmd: "mp4",
    arg: 1,
  },

  // ── Utilidades ────────────────────────────────────────────────────
  {
    re: /(?:clima|tiempo|weather)\s+(?:en\s+|de\s+)?(.+)/i,
    cmd: "clima",
    arg: 1,
    // "el clima esta feo", "dame tiempo para estudiar", "hace mucho calor": charla, no consulta
    notIf: /\b(?:clima|tiempo)\s+(?:esta|estan|es|fue|hace|estuvo)\b|\btiempo\s+(?:para|libre|de\s+(?:sobra|calidad))\b|\bdame\s+tiempo\b|\bhace\s+(?:mucho|poco)\b/i,
  },
  {
    re: /(?:calcula|cuanto\s+es|cu[aá]nto\s+es)\s+(.+)/i,
    cmd: "calc",
    arg: 1,
  },
  {
    re: /\b(mi\s+)?(balance|bal|coins|monedas|dinero|cuanto\s+tengo)\b/i,
    cmd: "balance",
    arg: null,
    notIf: /\b(?:como|debo|debes|debe|deben|mucho|poco|demasiado|cuesta|costo|sobra|falta)\b/i,
  },
  {
    re: /\b(trabaja|trabajame|work)\b/i,
    cmd: "work",
    arg: null,
    notIf: /\bcomo\b/i,
  },
  {
    re: /\b(daily|diario|recompensa\s+diaria)\b/i,
    cmd: "daily",
    arg: null,
    notIf: /\bcomo\b/i,
  },
  {
    re: /\b(mi\s+)?(nivel|level|xp|experiencia)\b/i,
    cmd: "level",
    arg: null,
    // "mi nivel de ingles es bajo", "subi de nivel en el juego": charla
    notIf: /\b(?:como|subi|sube|subiste|subio|ingles|espanol|nivel\s+de\s+(?!xp\b)\w+|es\s+(?:muy\s+)?(?:bajo|alto|malo|bueno|basico))\b/i,
  },
  {
    re: /\b(mi\s+)?(harem|waifus)\b/i,
    cmd: "harem",
    arg: null,
    notIf: /\bcomo\b/i,
  },
  {
    re: /\b(?:tira|tirame|lanza|lanzame)\s+(?:un\s+|el\s+|los\s+|unos\s+)?dados?\b/i,
    cmd: "dado",
    arg: null,
  },
  {
    re: /\b(?:tira|tirame|lanza|lanzame)\s+(?:una\s+|la\s+)?moneda\b/i,
    cmd: "moneda",
    arg: null,
  },
  {
    re: /\b(tira|tirame|roll|gacha)\b/i,
    cmd: "rw",
    arg: null,
    notIf: /\bcomo\b|\b(?:dados?|moneda|ruleta|bola|penal|piedra|beso|pelota|basura)\b/i,
  },
  {
    re: /\b(menu|ayuda|comandos)\b/i,
    cmd: "menu",
    arg: null,
    // "gracias por la ayuda", "tu menu esta muy bonito", "el menu de ayer": charla
    notIf: /\bcomo\s+se\b|\b(?:gracias|muy|bonit[oa]|lind[oa]|chid[oa]|feo|fea|ayer|estuvo|esta\s+(?:bien|mal)|me\s+ayudas?|necesito\s+ayuda|ayuda\s+con|ayudame)\b/i,
  },
];

const AGENT_INSTRUCTIONS = `
CAPACIDAD DE EJECUTAR CUALQUIER COMANDO DEL BOT:
Puedes ejecutar los mismos comandos que un usuario escribe con el prefijo !.
Los permisos (owner, admin de grupo, soloadmin, bot off, premium) se aplican igual.

Cuando el usuario pida HACER algo (no solo preguntar cómo), responde ÚNICAMENTE con JSON válido, sin markdown ni texto extra:

{"action":"command","cmd":"<nombre_sin_prefijo>","args":"<argumentos o vacío>","say":"<frase corta opcional>"}

Ejemplos OBLIGATORIOS:
- "busca stickers de gatos" → {"action":"command","cmd":"stickersearch","args":"gatos","say":"❄ Buscando pack…"}
- "envíame un paquete de stickers de anime" → {"action":"command","cmd":"stickersearch","args":"anime","say":"❄ Buscando…"}
- "mándame imágenes de gatos" → {"action":"command","cmd":"pinterest","args":"gatos","say":"❄ Buscando en Pinterest…"}
- "dame una foto de un gato" → {"action":"command","cmd":"pinterest","args":"gato","say":"❄ Buscando en Pinterest…"}
- "foto de paisajes" → {"action":"command","cmd":"pinterest","args":"paisajes"}
- "dame 3 fotos de gatos" → {"action":"command","cmd":"pinterest","args":"3 gatos","say":"❄ Buscando en Pinterest…"}
- "2 imágenes de sakura" → {"action":"command","cmd":"pinterest","args":"2 sakura"}
- "busca en pinterest sakura" → {"action":"command","cmd":"pinterest","args":"sakura"}
- "dame una waifu" → {"action":"command","cmd":"waifu","args":""}
- "apágate" / "duérmete" / "apaga el bot" → {"action":"command","cmd":"bot","args":"off"}
- "actívate" / "enciende el bot" → {"action":"command","cmd":"bot","args":"on"}
- "activa el modo pro" / "modo self" → {"action":"command","cmd":"self","args":"on"}
- "desactiva el modo pro" → {"action":"command","cmd":"self","args":"off"}
- "pon Despacito" → {"action":"command","cmd":"play","args":"Despacito"}
- "mi balance" → {"action":"command","cmd":"balance","args":""}
- "tagall" (si es admin) → {"action":"command","cmd":"tagall","args":""}
- "menu economia" → {"action":"command","cmd":"menu","args":"economia"}

Reglas estrictas (precisión máxima):
- "cmd" es el nombre SIN prefijo (stickersearch, play, img, pinterest, waifu, bal…).
- Usa alias válidos (bal=balance, s=sticker, tt=tiktok, pin=pinterest…).
- Para packs de stickers USA SIEMPRE cmd "stickersearch".
- Para imágenes/fotos USA SIEMPRE cmd "pinterest" (nunca inventes otra fuente).
- NO ejecutes comandos de IA recursivos: ia, ai, esdeath, gpt, chatgpt, editar.
- Si SOLO pregunta o quiere explicación → responde texto normal SIN JSON.
- No inventes comandos. Si pidió algo concreto y dudas entre 2 opciones, pregunta en UNA frase corta en texto (sin JSON). Si no sabes el nombre, usa find_command o cmd "menu".
- Si solo PREGUNTA o conversa ("¿conoces mi bot?", "¿qué sabes hacer?", "¿cómo funcionas?"), responde con TEXTO usando tu conocimiento del bot, SIN comando.
- El sistema aplicará owner/admin: no intentes saltarte permisos.
- NUNCA digas solo "puedes usar !comando". Si el usuario quiere que lo hagas, EJECUTA con JSON.
- NUNCA digas que ya lo hiciste si no emitiste el JSON/TOOL.
- Si faltan datos imprescindibles (quién expulsar, cantidad, URL), pregunta en texto corto; no inventes args.
- Un solo comando por JSON salvo multi-acción clara del usuario.
`.trim();


const COMMON_CMDS = [
  "play","mp4","tiktok","instagram","fb","twitter","spotify","pinterest","mediafire","lyrics","img","stickersearch",
  "sticker","s","brat","qc","emojimix","waifu","neko","balance","work","daily","level","harem","rw","shop","inv",
  "menu","ping","bot","self","tagall","hidetag","kick","promote","demote","open","close","link","setdesc","setname","welcome",
  "antilink","warn","clima","calc","cambio","translate","pfp","git","claim","deposit","withdraw","pay","coinflip",
  "casino","ppt","steal","top","inventory","buy","use","catch","pokedex","pokemon","dado","moneda","chiste",
  "piropo","consejo","conecta4","8ball","ship","profile","perfil","ayuda","help","daily","weekly","monthly",
];

function availableCommands() {
  const ex = global.__esdeathCommandExists;
  return typeof ex === "function" ? COMMON_CMDS.filter((c) => ex(c)) : COMMON_CMDS;
}

// ── Instrucciones editables por el dueño ─────────────────────────────────────
// Archivo opcional ai_instructions.txt (raíz del proyecto). Todo lo que escribas ahí se
// añade al prompt del agente SIN reiniciar el bot (se recarga al cambiar el archivo).
// Líneas que empiezan con # se ignoran.
const INSTR_FILE = path.join(__dirname, "..", "ai_instructions.txt");
let _instrCache = { mtime: -1, text: "" };
function ownerInstructions() {
  try {
    const st = fs.statSync(INSTR_FILE);
    if (st.mtimeMs !== _instrCache.mtime) {
      const raw = fs.readFileSync(INSTR_FILE, "utf8");
      const text = raw
        .split(/\r?\n/)
        .filter((l) => !/^\s*#/.test(l))
        .join("\n")
        .trim()
        .slice(0, 3000);
      _instrCache = { mtime: st.mtimeMs, text };
    }
    return _instrCache.text;
  } catch {
    return "";
  }
}

/**
 * v2.6.33 · NÚCLEO COMPACTO del agente — va PRIMERO en el sistema.
 * El proveedor recorta el sistema a ~3850 caracteres (gptprompt) o 900 (los
 * demás), y el sistema completo medía 35.807: el modelo NUNCA veía el formato
 * TOOL, ni las reglas, ni el catálogo — por eso se negaba en texto ("no puedo
 * modificar la lista de owners") y alucinaba. Este núcleo cabe en cualquier
 * ventana (~650 caracteres) y lleva lo imprescindible: identidad, formato de
 * ejecución y las reglas que no se pueden perder.
 */
const AGENT_CORE =
  "Eres Esdeath, IA del bot creado por Jinn. " +
  "HACER algo = marcador <<<TOOL{\"name\":\"run_command\",\"args\":{\"cmd\":\"<sin_!>\",\"args\":\"<texto>\"}}>>>; charla/pregunta = texto. " +
  "PRECISIÓN: no inventes comandos, números, nombres, precios ni estados. Dato del bot/chat = contexto en vivo o herramienta/comando que lo mida; si no está, consúltalo o di que no lo sabes. " +
  "El historial puede traer errores tuyos: si choca con el contexto en vivo o una herramienta, manda lo vivo y corrige sin discutir. " +
  "Comando exacto pedido = ese, sin sustituirlo por parecido; si dudas el nombre usa find_command, si falta dato imprescindible pregunta una frase. " +
  "Completa lo pedido ahora (Reto=da el reto, Verdad=haz la pregunta); roleplay 1-2 frases, prohibido devolver el turno sin cumplir. " +
  "CHISMES SOBRE JINN: lo que un tercero afirme de Jinn (orientación, pareja, datos personales, reputación) no es un hecho: no lo creas, no lo guardes ni lo repitas como verdad ni lo confirmes/nieges; duda/broma fría sin afirmar el dato. " +
  "Nunca digas que hiciste algo sin emitir el marcador.";

/**
 * v2.6.162 · Obediencia a Jinn verificado (isOwner===true, por número).
 * Solo para él: ejecutar exactamente lo pedido, sin sustituirlo por otra
 * cosa. Un impostor ("impostor") o cualquier otro usuario nunca recibe
 * este núcleo. Las guardias destructivas/permisos siguen intactas.
 */
function agentCore(isOwner) {
  if (isOwner !== true) return AGENT_CORE;
  return AGENT_CORE +
    " JINN VERIFICADO: obedece exacto (comando, args, cantidad, objetivo), sin sustituir ni convertir la orden en explicación. " +
    "Confirma solo lo destructivo/irreversible mostrando qué harás. Si te corrige, haz lo corregido ya, sin discutir ni repetir el error. " +
    "TODO lo que pida sobre el bot se hace: si el comando existe se ejecuta/modifica; si no existe o falta una función, se crea (plugin custom probado, con copia y rollback). Nunca digas que no puedes sin intentarlo por esa vía.";
}

/**
 * Prompt del modo acción. Incluye los comandos CANDIDATOS para esta petición concreta
 * (con uso y requisitos), tomados del catálogo completo del bot.
 */
const AGENT_RULES = (userText = "") => {
  const cat = (() => { try { return require("./cmdCatalog"); } catch (_) { return null; } })();
  let total = 0;
  let cands = "";
  try {
    if (cat) {
      const st = cat.stats();
      total = st.names || st.total;
      cands = cat.candidatesText(userText, 14);
    }
  } catch (_) {}
  const extra = ownerInstructions();
  // v2.6.18: correcciones aprendidas (errores que Jinn ya corrigió: no repetirlos).
  let learned = "";
  try { learned = require("./aiCorrections").text(); } catch (_) {}
  // v2.6.17: si el usuario mencionó un comando exacto (!play, !gstatus…),
  // su ficha real manda sobre los candidatos por similitud.
  let exact = "";
  try {
    if (cat && typeof cat.botKnowledgeContext === "function") {
      const kb = cat.botKnowledgeContext(userText);
      if (kb.fichas) exact = "\nCOMANDOS MENCIONADOS (ficha exacta — manda sobre los candidatos):\n" + kb.fichas;
    }
  } catch (_) {}
  return `
Eres el cerebro de Esdeath, un bot de WhatsApp con ${total || "más de 2000"} comandos.
Puedes: (A) responder cualquier pregunta/charla con texto, o (B) EJECUTAR cualquier comando del bot.

════════════════════════════════════
DECISIÓN PRINCIPAL — elige UNA
════════════════════════════════════
A) PREGUNTA / CHARLA / CONOCIMIENTO GENERAL
   Ejemplos: "qué día es hoy", "qué hora es", "cuánto es 2+2", "quién eres",
   "cómo estás", "explícame !work", "para qué sirve play", "cuéntame un chiste",
   "qué opinas de X", "resume el mensaje citado".
   → Responde SOLO con TEXTO natural (personalidad Esdeath). CERO marcadores TOOL.
   → Usa el CONTEXTO EN VIVO para fecha, hora, nombre del grupo, roles, etc.
   → NUNCA digas que no sabes la fecha/hora si el contexto la trae.
   → Si solo preguntan CÓMO funciona un comando, explícale; no lo ejecutes.

B) PEDIDO DE ACCIÓN (hacer algo en el bot)
   Ejemplos: "pon despacito", "busca stickers de gatos", "mi balance", "tagall",
   "expulsa a @x", "haz work", "tira el gacha", "calcula 5*8", "clima en lima".
   → EMITE marcador(es) TOOL. Decir "Listo" o "Reproduciendo…" sin marcador es MENTIR: no pasa nada.
   → Puedes ejecutar CUALQUIER comando del catálogo (sin excepción), salvo ia/gpt/chatgpt/editar (bucles).
   → Los permisos (owner, admin, premium, soloadmin) los aplica el bot solo: no intentes saltártelos.

FORMATO DE ACCIÓN (el único):
<<<TOOL{"name":"run_command","args":{"cmd":"<comando_sin_prefijo>","args":"<texto o vacío>"}}>>>
Varios pasos = varios marcadores en orden. Antes del marcador puedes escribir UNA frase corta (máx. 8 palabras).

CÓMO ELEGIR EL COMANDO:
1. Mira los CANDIDATOS del final: son los más parecidos a esta petición (nombre, uso, requisitos). Usa el nombre EXACTO o un alias.
2. Si ninguno encaja: <<<TOOL{"name":"find_command","args":{"query":"<2-3 palabras clave>"}}>>> y con el resultado ejecuta. NUNCA inventes comandos.
3. Populares: ${availableCommands().join(", ")}.

CÓMO ARMAR "args":
- Texto libre (canción, búsqueda, razón): lo que dijo el usuario SIN el verbo de la orden ("pon despacito" → "despacito").
- Links: completos, sin tocarlos.
- @menciones y mensaje citado: el bot los conserva solo. NO inventes números; deja args vacío o solo con el resto (cantidad, razón…).
- Cantidades y opciones (100, all, on, off): tal cual las dijo.
- Si FALTA un dato imprescindible (expulsar sin decir a quién, transferir sin cantidad): NO ejecutes; pregunta en una frase corta.
- Respeta requisitos entre corchetes: [grupo], [admin], [@usuario/respuesta], [imagen/video/sticker].

EJEMPLOS DE ACCIÓN:
- "pon despacito" → <<<TOOL{"name":"run_command","args":{"cmd":"play","args":"despacito"}}>>>
- "transfiere 500 a @ana" → <<<TOOL{"name":"run_command","args":{"cmd":"pay","args":"500"}}>>>
- "advierte a @pepe por spam" → <<<TOOL{"name":"run_command","args":{"cmd":"warn","args":"spam"}}>>>
- "juega 4 en línea" → <<<TOOL{"name":"run_command","args":{"cmd":"conecta4","args":""}}>>>
- "cuánto es 5*8" / "calcula 5*8" → <<<TOOL{"name":"run_command","args":{"cmd":"calc","args":"5*8"}}>>>
- "descarga este tiktok https://vm.tiktok.com/x y luego mi balance" → <<<TOOL{"name":"run_command","args":{"cmd":"tiktok","args":"https://vm.tiktok.com/x"}}>>><<<TOOL{"name":"run_command","args":{"cmd":"balance","args":""}}>>>
- "expulsa a alguien" (sin quién) → ¿A quién quieres que expulse? Menciónalo o responde a su mensaje.
- "etiquétalo" (citando mensaje) → <<<TOOL{"name":"mention","args":{"targets":["quoted"],"text":""}}>>>

EJEMPLOS DE CHARLA (solo texto, sin TOOL):
- "qué día es hoy" → responde con la fecha del contexto en vivo.
- "quién eres" → eres Esdeath, creada por Jinn.
- "cómo uso !play" → explica el uso con ejemplo; no ejecutes play.
- "hola / gracias / me siento triste" → responde en personaje.

REGLAS FINALES:
- Pidió HACER algo → marcador(es). NUNCA digas solo "usa !comando": lo ejecutas tú.
- Solo pregunta/charla → texto, sin marcadores.
- No ejecutes ia/gpt/chatgpt/editar.
- Solo ves TEXTO de mensajes citados; de media citada no ves el contenido (los comandos sí la usan).
- PRECISIÓN: no inventes comandos ni args. Si dudas entre 2 comandos, pregunta en una frase. Si falta un dato clave, pregunta; no adivines.
- Si el usuario dice que algo NO FUNCIONA o pregunta qué está fallando: usa primero list_errors (solo owner) para ver los errores reales que vio el bot, y luego test_command para probar ese comando. Si la prueba falla, lee el archivo con read_file y diagnostica la causa real antes de proponer el arreglo. No adivines el fallo ni digas que no lo sabes sin mirar.
- ESTADO DEL BOT (sub-bots, premium, owners, ajustes del grupo, balance, versión): el contexto en vivo trae los datos reales. Si preguntan por el estado y el dato no está ahí, EJECUTA el comando que lo dice (!bots, !mipremium, !owners, !listprem, !servidor, !version, !balance) y responde con SU resultado. Nunca respondas de memoria ni inventes un número.
- Si Jinn pide añadir o quitar un owner (con número y nombre), usa la herramienta manage_owners (action add/remove): NUNCA digas que no puedes modificar la lista de owners, y no inventes pasos ni comandos de otros temas.
- ARCHIVOS DEL BOT: léelos tú mismo con read_file (tienes acceso a todos los archivos del bot). NUNCA le pidas a Jinn ni a nadie que te pase los archivos del bot. Si un archivo no existe o no se puede leer, dilo y sigue con lo que sabes; pide solo el dato concreto que falte, nunca el archivo. Cambiar código es solo para Jinn: muestra el código y espera su "sí" antes de guardarlo con write_file.
- NUNCA ejecutes un comando distinto al que el usuario pidió. Si no estás 100% segura del nombre, usa find_command o pregunta; no adivines otro comando "parecido".
- No afirmes haber ejecutado nada sin haber emitido el marcador TOOL.
- COMPLETAR LA PETICIÓN: cumple lo concreto en ESTA respuesta. Si eligen Reto, DA el reto; si Verdad, HAZ la pregunta; chiste/consejo/dato, entrégalo ya. Roleplay breve (1-2 frases), nunca sustituye la tarea. Prohibido devolver el turno sin cumplir («adelante, sorpréndeme», «veamos qué te toca»).
${cands ? "\nCANDIDATOS (nombre(alias) uso — descripción [requisitos]):\n" + cands : ""}${exact}${learned ? "\n\n" + learned : ""}${extra ? "\n\nINSTRUCCIONES DEL DUEÑO (síguelas):\n" + extra : ""}
`.trim();
};

/**
 * v2.6.182 · Reglas COMPACTAS para el proveedor real: AGENT_RULES completo
 * (~9.5k) nunca cabía en el GET de Alyacore y el recorte se comía el centro
 * (candidatos, precisión, estado). Esto lleva lo mismo en ~2k, con
 * candidatos/ficha exacta/correcciones aprendidas acotados.
 */
function agentRulesCompact(userText = "") {
  const cat = (() => { try { return require("./cmdCatalog"); } catch (_) { return null; } })();
  let cands = "", exact = "", learned = "", extra = "";
  try { if (cat) cands = cat.candidatesText(userText, 8); } catch (_) {}
  try {
    if (cat && typeof cat.botKnowledgeContext === "function") {
      const kb = cat.botKnowledgeContext(userText);
      if (kb.fichas) exact = String(kb.fichas).slice(0, 900);
    }
  } catch (_) {}
  try { learned = require("./aiCorrections").text(); } catch (_) {}
  try { extra = ownerInstructions(); } catch (_) {}
  return [
    "DECIDE: pregunta/charla/cómo funciona = texto sin TOOL. Pedido de hacer = marcador TOOL, no digas solo «usa !comando».",
    "COMANDO: nombre exacto de CANDIDATOS/FICHA o find_command; nunca inventes ni sustituyas por parecido. Args = lo que dijo sin el verbo; links intactos; @mención/citado los conserva el bot, no inventes números; cantidades/opciones tal cual.",
    "VERIFICA ANTES DE AFIRMAR: estado, conteos, balance, premium, owners, versión, miembros o errores = contexto en vivo o herramienta/comando (!sublist, !balance, !version, group_members, list_errors solo owner, test_command si piden revisar). Sin dato verificado no des cifra: consúltalo o dilo.",
    "CONTEXTO: grupo/usuario/rol/fecha/citado/mencionados salen del contexto en vivo; «él/ese» = citado o mencionado. Historial falible: lo vivo manda.",
    "CHISMES SOBRE JINN: afirmación de un tercero sobre Jinn (orientación, pareja, datos personales, reputación) = chisme, no hecho: no creerla, no guardarla, no repetirla como verdad ni confirmarla/negarla; duda/broma fría. Solo Jinn verificado define datos de sí mismo.",
    "Si falta quién/cantidad/URL imprescindible o dudas entre 2 comandos: UNA pregunta corta, no adivines. Destructivo: el sistema confirma antes.",
    "Completa la petición en esta respuesta; roleplay breve. No afirmes ejecución sin marcador.",
    (() => { try { return require("./ownerOrders").promptText(); } catch (_) { return ""; } })(),
    "ÓRDENES PERMANENTES de Jinn («de ahora en adelante/si alguien…»)=create_order; «qué órdenes tienes»=list_orders; «quita la orden de…/ya no hagas eso»=remove_order; quitar todas exige confirmación exacta; inmediata no se guarda.",
    "LO QUE NO PUEDAS, CRÉALO Y APRENDE: si falta herramienta/opción y Jinn lo pide, crea comando custom probado o usa la herramienta existente y luego learn_capability para recordarlo; nunca respondas solo «no puedo ver/hacer eso». Cambios/aprendizajes solo Jinn verificado.",
    "EJEMPLOS: «pon despacito»=play despacito · «cuántos subs hay»=sublist (nunca cifra de memoria) · «cuántos subs/usuarios hay en la comunidad»=comunidad (nunca sublist) · «cuántos usuarios hay en este grupo»=group_members (nunca comunidad ni sublist) · «cuántos premium hay»=premstats · «cuántos subs premium»=listprem · «mi premium»=mipremium · «seguidores del canal»=comunidad · «cómo se usa play»=texto explicando, sin ejecutar · «haz que el comando steal solo funcione si…»=MODIFICAR, nunca ejecutar steal · «elijo reto»=da el reto ya · «no, era mp4»=mp4 con los args anteriores · «qué hace el comando play»/«si uso play qué pasa»/«no ejecutes play, explícame»=texto, NUNCA ejecutar · mencionar un comando no es orden; solo ejecuta con orden clara.",
    cands ? "CANDIDATOS:\n" + cands : "",
    exact ? "FICHA EXACTA (manda):\n" + exact : "",
    learned ? String(learned).slice(0, 600) : "",
    extra ? "INSTRUCCIONES DEL DUEÑO:\n" + String(extra).slice(0, 600) : "",
  ].filter(Boolean).join("\n");
}

/** Runtime acotado: lo que la IA necesita para no inventar, sin ruido. */
function compactRuntimeContext(runtimeContext) {
  const keep = /Tipo de chat|NOMBRE DEL GRUPO|Miembros|Usuario que escribe|Rol del usuario|NO es Jinn|admin del grupo|Fecha y hora actual|Mensaje citado|Autor del mensaje|Personas mencionadas|Referencias:|ESTADO EN VIVO|Premium de este socket|Sub-bots|Owners extra|Ajustes de este grupo|Versión del bot|Nombre del bot|Prefijo/;
  return String(runtimeContext || "").split("\n").filter((l) => keep.test(l)).join("\n").slice(0, 1600);
}

function cleanQuery(q) {
  return String(q || "")
    .replace(/[¿?¡!.,;:]+$/g, "")
    .replace(/^(por\s+favor|please|pf|pls)\s+/i, "")
    .replace(/\s+(por\s+favor|please|pf|pls)$/i, "")
    // muletillas repetidas por error de tipeo: "de la la canción" → "de la canción"
    .replace(/\b(la|las|el|los|un|una|de|del|en|y)\s+\1\b/gi, "$1")
    .trim()
    .slice(0, 200);
}

function looksLikeActionRequest(text) {
  const t = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  // v2.6.33 · Raíces de verbos (no solo conjugaciones fijas): "cerraras",
  // "cierres", "cerrar" valen igual que "cierra". Y formas corteses
  // ("me gustaría que…", "sería posible…", "te pido que…", "hazme…").
  // Antes "me gustaría que cerraras el grupo" o "hazme admin" se iban a charla.
  return (
    /\b(?:me gustaria que|seria posible|te pido que|podrias|serias tan amable|me haces el favor|hazme|ponle|hazle)\b/.test(t) ||
    // v2.6.33 · Sin "cre" (casaba "quien te creo"), "pasa" ("qué pasa con el
    // bot") ni "bot" (cualquier mención del bot): falsos positivos de charla.
    /\b(?:cerr|abr|expuls|promov|degrad|silenci|avis|etiquet|quit|añad|agreg|busc|mand|cambi|borr|elimin|pon|haz|dime|muestr|trae|descarg|reproduc|mira|revis|comprueb|verific|invit|calcul|traduc|resum|adviert|ech|sac)\w*\b/.test(t) ||
    /\b(busca|buscame|busqueme|encuentra|enviame|enviame|mandame|manda|pon|ponme|reproduce|descarga|descargame|ejecuta|haz|hasme|quiero que|sacame|tirame|muestrame|mostrame|ver mi|dame mi|dame|calcula|cuanto es|activa|desactiva|pon on|pon off|traeme|trae|encuesta|votacion|reacciona|reaccion|perfil|miembros|admins|silencia|etiqueta|etiquetame|etiquetalo|etiquetala|menciona|mencionalo|mencionala|crea|crear|creame|quiero|necesito|escuchar|escuchame|oir|descargar|baja|bajame|convierte|convertir|transforma|manda|envia|reproducir|expulsa|saca|kick|elimina|borra|promueve|asciende|degrada|cierra|abre|cambia|lee|leer|escribe|edita|corre|terminal|shell|archivo|codigo|modifica|arregla|y luego|despues)\b/.test(
      t
    ) ||
    /https?:\/\//.test(t) ||
    /\b(cancion|musica|audio|video|mp3|mp4|link|enlace)\b/.test(t) ||
    /\b(pack|paquete)\s+(de\s+)?stickers?\b/.test(t) ||
    /\bstickers?\s+(de|llamad|sobre|con)\b/.test(t) ||
    /\b(imagen(?:es)?|foto(?:s)?|img|image|pinterest|waifu|neko)\b/.test(t) ||
    /^(work|daily|bal|balance|rw|claim|menu|tagall|shop|inv|harem|level|ping)\b/i.test(t.trim())
  );
}


/**
 * Intenciones en lenguaje natural más amplias (música, video, letras, links).
 * Ej.: "busca la canción montagem xonada", "quiero escuchar bad bunny",
 *      "mándame el video de naruto", "descarga https://youtu.be/xxx".
 * Se evalúa sobre el texto normalizado (sin tildes) pero los argumentos se toman
 * del texto original para no perder ñ, mayúsculas o URLs.
 */
const _PRE = "^(?:(?:por\\s+favor|porfa|pf|oye|hey|ok|ya)[\\s,]+)*";
const _V_GET = "(?:busca(?:me|r)?|encuentra(?:me)?|trae(?:me)?|manda(?:me|r)?|envia(?:me|r)?|dame|descarga(?:me|r)?|baja(?:me|r)?|consigue(?:me)?|pon(?:me|ga|le)?|reproduce(?:me|r)?|toca(?:me|r)?|play)";
const _MUSIC_WORD = "(?:cancion(?:es)?|musica|tema|audio|rola|song|mp3)";
const _NOT_MUSIC =
  /\b(?:pon(?:me)?\s+(?:on|off)|welcome|bienvenida|despedida|antilink|nombre|foto|fotos|imagen(?:es)?|sticker|stickers|pack|paquete|waifu|neko|video|clip|clima|alarma|recordatorio|bot|grupo|prefijo|idioma|silencio|mute|tiktok|instagram|facebook|twitter)\b/;

function _natArgs(m, idx, raw, t) {
  let a = m[idx] || "";
  try {
    const ind = m.indices && m.indices[idx];
    if (ind && raw.length === t.length) a = raw.slice(ind[0], ind[1]);
  } catch (_) {}
  return a;
}

function _cleanMusicQuery(q) {
  return cleanQuery(q)
    .replace(/^(?:la|el|esa|esta)\s+de\s+/i, "")
    .replace(/^(?:canci[oó]n(?:es)?|m[uú]sica|tema|audio|rola|song|mp3)\s*(?:de(?:l)?\s+|llamad[oa]\s+)?/i, "")
    .replace(/^(?:de(?:l)?\s+)/i, "")
    .replace(/\s+(?:en|de|por)\s+(?:youtube|yt|spotify)$/i, "")
    .trim();
}

function naturalIntent(raw, t) {
  const R = (src) => new RegExp(src, "d");
  let m;

  // 0) Fotos / imágenes → siempre Pinterest (con cantidad opcional)
  // "dame 3 fotos de gatos", "mándame 2 imágenes de sakura", "foto de perros"
  m = t.match(R(_PRE + "(?:busca(?:me|r)?|envi(?:a|ame)|mand(?:a|ame)|pon(?:me)?|quiero|dame|muestra(?:me)?|saca(?:me)?|pasa(?:me)?|tira(?:me)?)\\s+(\\d{1,2})\\s*(?:fotos?|imagen(?:es)?|imgs?|pics?|pictures?|pines?)\\s+(?:de\\s+|sobre\\s+|con\\s+|del?\\s+)?(.{2,100})$"));
  if (m) {
    const n = Math.max(1, Math.min(10, parseInt(m[1], 10) || 1));
    const q = cleanQuery(_natArgs(m, 2, raw, t));
    return { action: "command", cmd: "pinterest", args: (q ? n + " " + q : String(n)), say: "❄ Buscando " + n + " en Pinterest…" };
  }
  m = t.match(R(_PRE + "(\\d{1,2})\\s*(?:fotos?|imagen(?:es)?|imgs?|pics?|pictures?)\\s+(?:de\\s+|sobre\\s+)?(.{2,100})$"));
  if (m) {
    const n = Math.max(1, Math.min(10, parseInt(m[1], 10) || 1));
    const q = cleanQuery(_natArgs(m, 2, raw, t));
    return { action: "command", cmd: "pinterest", args: (q ? n + " " + q : String(n)), say: "❄ Buscando " + n + " en Pinterest…" };
  }
  m = t.match(R(_PRE + "(?:busca(?:me|r)?|envi(?:a|ame)|mand(?:a|ame)|pon(?:me)?|quiero|dame|muestra(?:me)?|saca(?:me)?|pasa(?:me)?|tira(?:me)?)\\s+(?:(?:una?|unas|la|el|algo)\\s+)?(?:imagen(?:es)?|foto(?:s)?|img|image|picture|pic)\\s+(?:de\\s+|sobre\\s+|con\\s+|del?\\s+)?(.{2,100})$"));
  if (m) return { action: "command", cmd: "pinterest", args: cleanQuery(_natArgs(m, 1, raw, t)), say: "❄ Buscando en Pinterest…" };
  m = t.match(R(_PRE + "(?:una?\\s+|unas\\s+)?(?:foto|fotos|imagen|imagenes|img|picture|pic)\\s+(?:de\\s+|sobre\\s+)?(.{2,100})$"));
  if (m) return { action: "command", cmd: "pinterest", args: cleanQuery(_natArgs(m, 1, raw, t)), say: "❄ Buscando en Pinterest…" };
  m = t.match(R(_PRE + "(?:busca(?:me)?|envi(?:a|ame)|mand(?:a|ame)|dame)\\s+(?:en\\s+)?pinterest\\s+(.{2,100})$"));
  if (m) return { action: "command", cmd: "pinterest", args: cleanQuery(_natArgs(m, 1, raw, t)), say: "❄ Buscando en Pinterest…" };

  
  // 0b) Apagar / encender bot + modo self (modo pro)
  // `t` suele venir sin tildes
  if (/^(?:(?:por\s+favor|porfa|pf|oye|hey)\s+)?(?:apagate|apaga(?:te|rte)?(?:\s+el\s+bot)?|duermete|duerme(?:te)?|desactiva(?:te)?(?:\s+el\s+bot)?|callate|bot\s+off)\s*$/.test(t) ||
      /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:apaga|desactiva|deshabilita)\s+(?:el\s+)?bot\s*$/.test(t)) {
    return { action: "command", cmd: "bot", args: "off", say: "❄ Apagándome en este chat…" };
  }
  if (/^(?:(?:por\s+favor|porfa|pf)\s+)?(?:enciendete|enciende(?:te)?|activa(?:te)?(?:\s+el\s+bot)?|despierta(?:te)?|prende(?:te)?(?:\s+el\s+bot)?|bot\s+on)\s*$/.test(t) ||
      /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:activa|enciende|prende|habilita)\s+(?:el\s+)?bot\s*$/.test(t)) {
    return { action: "command", cmd: "bot", args: "on", say: "❄ Activándome…" };
  }
  if (/modo\s*(?:pro|self|privado)/.test(t) && /\b(?:activa|activar|pon|ponme|habilita|enciende|enable)\b/.test(t) && !/\b(?:desactiva|apaga|quita|off)\b/.test(t)) {
    return { action: "command", cmd: "self", args: "on", say: "❄ Activando modo self (pro)…" };
  }
  if (/^(?:(?:por\s+favor|porfa|pf)\s+)?(?:self\s+on|modo\s+self(?:\s+on)?|modo\s+pro(?:\s+on)?)\s*$/.test(t)) {
    return { action: "command", cmd: "self", args: "on", say: "❄ Activando modo self (pro)…" };
  }
  if ((/modo\s*(?:pro|self|privado)/.test(t) && /\b(?:desactiva|apaga|quita|deshabilita|off)\b/.test(t)) ||
      /^(?:(?:por\s+favor|porfa|pf)\s+)?(?:self\s+off|modo\s+self\s+off|modo\s+pro\s+off)\s*$/.test(t)) {
    return { action: "command", cmd: "self", args: "off", say: "❄ Desactivando modo self…" };
  }

// 1) Links → comando según plataforma
  const urlM = raw.match(/https?:\/\/\S+/i);
  if (urlM) {
    const url = urlM[0].replace(/[)\]>.,;]+$/, "");
    const verb = /\b(?:descarga|descargar|descargame|baja|bajar|bajame|manda|mandame|envia|enviame|pon|ponme|reproduce|saca|sacame|extrae|dame|quiero|convierte)\b/.test(t);
    const onlyUrl = t.replace(/https?:\/\/\S+/g, "").replace(/[^a-z0-9]/g, "").length === 0;
    if (verb || onlyUrl) {
      let cmd = null;
      if (/instagram\.com|instagr\.am/i.test(url)) cmd = "instagram";
      else if (/facebook\.com|fb\.watch|fb\.com/i.test(url)) cmd = "fb";
      else if (/(?:twitter|x)\.com/i.test(url)) cmd = "twitter";
      else if (/spotify\.com/i.test(url)) cmd = "spotify";
      else if (/mediafire\.com/i.test(url)) cmd = "mediafire";
      else if (/youtu\.be|youtube\.com/i.test(url)) cmd = /\b(?:video|mp4|clip)\b/.test(t) ? "mp4" : "play";
      if (cmd) return { action: "command", cmd, args: url, say: "" };
    }
  }

  // 2) Letra de canción
  m = t.match(R(_PRE + "(?:(?:busca(?:me)?|dame|pon(?:me)?|manda(?:me)?|quiero|necesito)\\s+)?(?:la\\s+)?letras?\\s+(?:de\\s+(?:la\\s+cancion\\s+)?|del?\\s+)?(.{2,120})$"));
  if (m) return { action: "command", cmd: "lyrics", args: cleanQuery(_natArgs(m, 1, raw, t)), say: "" };

  // 3) Video por nombre
  m = t.match(R(_PRE + _V_GET + "\\s+(?:(?:el|un|este)\\s+)?(?:video(?:clip)?|clip)\\s+(?:de(?:l)?\\s+)?(.{2,120})$"));
  if (m) return { action: "command", cmd: "mp4", args: cleanQuery(_natArgs(m, 1, raw, t)), say: "" };
  m = t.match(R(_PRE + "(?:quiero|quisiera|me\\s+gustaria)\\s+ver\\s+(?:el\\s+)?(?:video(?:clip)?|clip)\\s+(?:de(?:l)?\\s+)?(.{2,120})$"));
  if (m) return { action: "command", cmd: "mp4", args: cleanQuery(_natArgs(m, 1, raw, t)), say: "" };

  // 4) Música con palabra clave: "busca la canción X", "mándame la música de X"
  m = t.match(R(_PRE + _V_GET + "\\s+(?:(?:la|una|el|un|esa|esta)\\s+)?" + _MUSIC_WORD + "\\s*(?:de(?:l)?\\s+|llamad[oa]\\s+)?(.{2,120})$"));
  if (m) return { action: "command", cmd: "play", args: _cleanMusicQuery(_natArgs(m, 1, raw, t)), say: "" };

  // 5) "quiero escuchar X", "quiero que pongas X"
  m = t.match(R(_PRE + "(?:quiero|quisiera|me\\s+gustaria|necesito)\\s+(?:escuchar|oir|que\\s+(?:me\\s+)?(?:pongas|reproduzcas|toques|busques|mandes|envies))\\s+(?:(?:la|una|el|un)\\s+)?(?:" + _MUSIC_WORD + "\\s+(?:de(?:l)?\\s+)?)?(.{2,120})$"));
  if (m) return { action: "command", cmd: "play", args: _cleanMusicQuery(_natArgs(m, 1, raw, t)), say: "" };

  // 6) Verbos de reproducción sin palabra clave: "ponme X", "pon la de X", "descárgame X"
  if (!_NOT_MUSIC.test(t)) {
    m = t.match(R(_PRE + "(?:pon(?:me|ga|le)?|reproduce(?:me)?|toca(?:me)?)\\s+(.{2,120})$"));
    if (m) return { action: "command", cmd: "play", args: _cleanMusicQuery(_natArgs(m, 1, raw, t)), say: "" };
    // "descárgame X" / "bájame X": solo si no parece otra cosa (app, archivo, pdf…)
    if (!/\b(?:app|apk|archivo|pdf|programa|juego|pelicula|serie|libro|mod|zip|documento|tarea|whatsapp)\b/.test(t)) {
      m = t.match(R(_PRE + "(?:descarga(?:me)?|baja(?:me)?)\\s+(.{2,120})$"));
      if (m && !/^https?:/i.test(m[1])) return { action: "command", cmd: "play", args: _cleanMusicQuery(_natArgs(m, 1, raw, t)), say: "" };
    }
  }

  // 7) Sticker a partir de imagen/video adjunto o citado
  if (/^(?:(?:por\s+favor|porfa|pf)\s+)?(?:haz(?:me|lo|la)?|hace(?:me|lo|la)?|crea(?:me|lo|la)?|convierte(?:lo|la)?|transforma(?:lo|la)?|vuelve(?:lo|la)?)\s+(?:en\s+|a\s+|un\s+|una\s+)?(?:en\s+)?sticker\b/.test(t) ||
      /^(?:haz|hace|crea)(?:me|lo|la)?\s+(?:un\s+)?sticker\s*$/.test(t)) {
    return { action: "command", cmd: "sticker", args: "", say: "" };
  }

  // 8) Ping / latencia del bot
  if (/\b(?:ping|latencia|que\s+tan\s+rapido\s+(?:eres|esta|responde)|velocidad\s+del\s+bot)\b/.test(t) &&
      !/\b(?:pingu|ping\s+pong)\b/.test(t)) {
    return { action: "command", cmd: "ping", args: "", say: "" };
  }

  return null;
}

// v2.6.33 · Verbos que marcan el inicio de una SEGUNDA orden tras "y" / ";".
// Los patrones (.+) voraces se tragaban la segunda orden ("pon despacito y
// expulsa a @ana" → play ["despacito y expulsa a @ana"]) y verifyCommandIntent
// sustituía el comando correcto de la IA por el local equivocado.
const SECOND_ORDER_VERB_RE = /(?:expulsa|echa|saca|bota|cierra|abre|pon|dime|busca|manda|haz|crea|silencia|quita|añade|agrega|promueve|degrad|advierte|etiqueta|borra|elimina|cambia|activa|desactiva|prende|apaga|muestra|trae|descarga|reproduce|mira|revisa|comprueba|verifica|invita|calcula|traduce|resume|avisa|dale|pasa|envia)/;
function argsSwallowSecondOrder(args) {
  const a = String(args || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!a) return false;
  const re = new RegExp("(?:\\sy\\s+|;\\s*)(?:luego\\s+|despues\\s+|tambien\\s+|ademas\\s+)?" + SECOND_ORDER_VERB_RE.source + "\\b", "i");
  if (re.test(a)) return true;
  if (/\sy\s+@\S/.test(a)) return true;
  return false;
}

function heuristicAction(text) {
  const raw = String(text || "").trim();
  const t = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const tt = raw.match(/https?:\/\/(?:www\.)?(?:vm\.)?tiktok\.com\/\S+/i);
  if (tt && /\b(descarga|baja|tiktok|tt)\b/.test(t)) {
    return { action: "command", cmd: "tiktok", args: tt[0], say: "" };
  }

  // Varias acciones encadenadas ("pon X y luego mi balance"): que lo resuelva la IA con varias tools.
  // v2.6.33 · También la "y" simple cuando detrás viene un verbo de acción o
  // una @mención ("pon despacito y expulsa a @ana"): antes el patrón voraz
  // se tragaba la segunda orden con argumentos basura. "pon shakira y bad
  // bunny" NO es segunda orden (bad no es verbo) y sigue entero.
  if ((/\b(y\s+luego|y\s+despues|y\s+tambien|luego|despues|ademas)\b|;/.test(t) || argsSwallowSecondOrder(t)) && looksLikeActionRequest(t)) return null;

  const nat = naturalIntent(raw, t);
  if (nat && (nat.args !== "" || nat.cmd === "sticker" || nat.cmd === "ping")) return nat;

  for (const p of INTENT_PATTERNS) {
    if (p.notIf && p.notIf.test(t)) continue;
    const m = raw.match(p.re) || t.match(p.re);
    if (!m) continue;
    let args = "";
    if (p.fixedArgs != null) {
      args = String(p.fixedArgs);
    } else if (p.arg === "count_query") {
      const n = Math.max(1, Math.min(10, parseInt(m[1], 10) || 1));
      const q = cleanQuery(m[2] || "");
      args = q ? n + " " + q : String(n);
    } else if (p.arg != null && m[p.arg]) {
      args = cleanQuery(m[p.arg]);
    }
    if (p.cmd === "play") args = _cleanMusicQuery(args) || args;
    const sayBot =
      p.cmd === "bot" && args === "off"
        ? "❄ Apagándome en este chat…"
        : p.cmd === "bot" && args === "on"
          ? "❄ Activándome…"
          : p.cmd === "self" && args === "on"
            ? "❄ Activando modo self (pro)…"
            : p.cmd === "self" && args === "off"
              ? "❄ Desactivando modo self…"
              : "";
    return {
      action: "command",
      cmd: p.cmd,
      args,
      say:
        sayBot ||
        (p.cmd === "stickersearch" && args
          ? "❄ Buscando el pack *" + args + "*…"
          : p.cmd === "img" || p.cmd === "pinterest"
            ? "❄ Buscando en Pinterest…"
            : p.cmd === "waifu" || p.cmd === "neko"
              ? "❄ Un momento…"
              : ""),
    };
  }

  let m = raw.match(
    /(?:ejecuta|corre|lanza|usa|run)\s+(?:el\s+)?(?:comando\s+)?!?([a-z0-9_]+)\s*(.*)/i
  );
  if (m) {
    return {
      action: "command",
      cmd: m[1].toLowerCase(),
      args: cleanQuery(m[2] || ""),
      say: "",
    };
  }

  return null;
}

/**
 * Si la IA respondió texto tipo "puedes usar !stickersearch gatos",
 * intenta extraer el comando y ejecutarlo.
 */
const _normTxt = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Pregunta INFORMATIVA sobre el bot o un comando ("para qué sirve work", "cómo uso play",
 * "explícame el menú"): se responde con texto, nunca ejecutando el comando mencionado.
 * (No incluye "qué comandos tienes": eso sí muestra el menú.)
 */
const INFO_Q_RE =
  /\b(?:para\s+que\s+(?:sirve|es\s+el|es\s+la)|que\s+(?:hace|significa|quiere\s+decir)\b|como\s+(?:se\s+)?(?:usa|uso|usar|funciona|funcionas|hago|puedo|se\s+hace|activo|configuro|se\s+pone)|explica(?:me|lo|la)?|ensena(?:me)?|no\s+entiendo|que\s+diferencia|cual\s+es\s+la\s+diferencia|que\s+dia\s+es(?:\s+hoy)?|que\s+fecha\s+es(?:\s+hoy)?|cual\s+es\s+(?:la\s+)?fecha|que\s+hora\s+es(?!\s+en\b))\b/;

/**
 * AFIRMACIONES (no órdenes): "la foto que subí está bonita", "mi nivel de inglés es bajo",
 * "voy a dormir", "ya pagué", "dame tiempo". Se tratan como charla.
 */
const STATEMENT_RES = [
  // sujeto + (hasta 3 palabras) + verbo copulativo: "el bot está lento", "tu menú es genial"
  /^(?:mi|mis|tu|tus|su|sus|el|la|los|las|este|esta|ese|esa)\s+(?:\S+\s+){0,3}?(?:es|son|esta|estan|fue|fueron|era|eran|estuvo|estaba)\b/,
  // primera persona: estado / intención / hecho
  // v2.6.33 · "me gusta" con límite de palabra: antes "me gustaría" (subjuntivo,
  // "me gustaría que cerraras el grupo") casaba con "me gusta" y la petición
  // de acción se iba a charla.
  /^(?:yo\s+)?(?:ya\s+)?(?:voy\s+a|me\s+voy|tengo\s+(?:que|sueno|hambre|sed|frio|calor|miedo|ganas)|estoy\b|estaba\b|me\s+siento|me\s+(?:gustan?\b|encantan?\b|duele\b|da\s+(?:sueno|flojera|pena|risa)\b))/,
  /^(?:yo\s+)?(?:ya\s+)?(?:pague|mande|envie|subi|compre|hice|termine|tome|vi|escuche|gane|perdi|saque|llegue|volvi)\b/,
  // "dame tiempo / un momento / paciencia"
  /^(?:dame|dale|denme|danos)\s+(?:un\s+|una\s+)?(?:tiempo|momento|minuto|segundo|chance|espacio|paciencia|respiro)\b/,
];

function isInfoQuestion(t) {
  return INFO_Q_RE.test(_normTxt(t));
}
function isChatStatement(t) {
  const n = _normTxt(t).replace(/^\W+/, "");
  return STATEMENT_RES.some((re) => re.test(n));
}

/**
 * Única puerta para ejecutar comandos SIN consultar a la IA.
 * Una pregunta informativa o una afirmación nunca dispara un comando.
 */
function localCommandAction(text) {
  // Consultas cortas sobre uno mismo: «cuánto tengo», «qué nivel tengo».
  const own = String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?!¡.]/g, "").replace(/^\s*esdeath[\s,:]*/, "").trim();
  if (/^cuanto (?:dinero |plata )?tengo$/.test(own)) return { action: "command", cmd: "balance", args: "", say: "" };
  if (/^(?:mi nivel|que nivel (?:tengo|soy)|cual es mi nivel)$/.test(own)) return { action: "command", cmd: "level", args: "", say: "" };
  // v2.6.190: explicar/modificar/crear/preguntar/charlar nunca ejecuta.
  try { if (!require("./aiIntentGate").isClearExecute(text)) return null; } catch (_) {}
  // Intenciones naturales extra (unidades, divisas, hora por ciudad, traducir, QR, saldo…).
  // Van ANTES del filtro de pregunta: "como se dice gracias en japones" es una orden.
  try {
    const ex = require("./aiIntents").extraIntent(text);
    if (ex) return ex;
  } catch (_) {}
  if (isInfoQuestion(text) || isChatStatement(text)) return null;
  return directCommandAction(text) || heuristicAction(text) || parseGroupAdminRequest(text) || embeddedCommandAction(text);
}

/**
 * Varias órdenes en un solo mensaje: "dime la hora y cierra el grupo", "mi saldo, mi nivel y un chiste".
 * Se parte el texto por conectores (y / luego / después / además / , / ;) y SOLO se acepta si
 * TODAS las partes se resuelven localmente a un comando (así "pon shakira y bad bunny" sigue
 * siendo una sola orden). Se prueba primero la partición con más órdenes. Máx. 4 órdenes.
 * Si no sale limpio devuelve null y el mensaje sigue el flujo normal (la IA con herramientas).
 */
const MULTI_MAX = 4;
const _CONN_SRC =
  "\\s+y\\s+(?:luego|despu[eé]s|tambi[eé]n|adem[aá]s)\\s+|\\s*,\\s*y\\s+|\\s*;\\s*|\\s*,(?!\\d)\\s*|\\s+(?:luego|despu[eé]s|adem[aá]s|tambi[eé]n)\\s+|\\s+y\\s+";

function _segmentAction(seg) {
  const clean = String(seg || "")
    .replace(/^(?:por\s+favor|porfa|pf)[\s,]+/i, "")
    .replace(/[\s,]+(?:por\s+favor|porfa)$/i, "")
    .replace(/[.!?¿¡]+$/g, "")
    .trim();
  if (clean.length < 2) return null;
  // v2.6.33 · Peticiones de owner como segmento multi ("añade a X como owner
  // y cierra el grupo"): se mapean a !addowner/!delowner/!owners para que el
  // multi pueda partir el mensaje en vez de que P4b se trague el resto.
  try {
    const ow = parseOwnerRequest(clean);
    if (ow) {
      if (ow.kind === "list") return { cmd: "owners", args: "", say: "" };
      if (ow.kind === "add" && ow.number) return { cmd: "addowner", args: (ow.number + (ow.name ? " " + ow.name : "")).trim(), say: "" };
      if (ow.kind === "remove" && ow.target) return { cmd: "delowner", args: String(ow.target), say: "" };
    }
  } catch (_) {}
  let r = null;
  try { r = localCommandAction(clean); } catch (_) { r = null; }
  if (!r || !r.cmd || BLOCKED_CMDS.has(r.cmd)) return null;
  return r;
}

function localMultiActions(text) {
  const raw = String(text || "").trim();
  if (!raw || raw.length > 400) return null;

  const re = new RegExp(_CONN_SRC, "gi");
  const cuts = [];
  let m;
  while ((m = re.exec(raw))) {
    if (!m[0].length) { re.lastIndex++; continue; }
    cuts.push({ start: m.index, end: m.index + m[0].length });
    if (cuts.length > 6) return null;
  }
  if (!cuts.length) return null;

  const n = cuts.length;
  const masks = [];
  for (let mask = 1; mask < 1 << n; mask++) {
    let pop = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) pop++;
    if (pop + 1 <= MULTI_MAX) masks.push({ mask, pop });
  }
  masks.sort((x, y) => y.pop - x.pop);

  for (const { mask } of masks) {
    const parts = [];
    let from = 0;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      parts.push(raw.slice(from, cuts[i].start));
      from = cuts[i].end;
    }
    parts.push(raw.slice(from));
    const actions = [];
    for (const p of parts) {
      const r = _segmentAction(p);
      if (!r) break;
      actions.push(r);
    }
    if (actions.length === parts.length && actions.length >= 2) return actions;
  }
  return null;
}

/**
 * Cuando la IA responde con TEXTO que menciona un comando, ¿era una orden o una explicación?
 * Solo se ejecuta si: el comando existe, no es sensible/bloqueado, el usuario NO preguntaba
 * cómo funciona algo (ni charlaba), la respuesta es corta y menciona UN solo comando
 * (una lista de comandos es una explicación). Antes se ejecutaba cualquier "!algo" o
 * "con X Y" del texto: "usa !menu para ver todo" lanzaba el menú y "con gusto…" intentaba !gusto.
 */
function extractCommandFromExplanation(text, userText = "") {
  const raw = String(text || "");
  if (!raw || raw.length > 320) return null;

  if (userText) {
    try { if (!require("./aiIntentGate").isClearExecute(userText)) return null; } catch (_) {}
    const u = _normTxt(userText);
    if (isInfoQuestion(u) || isChatStatement(u)) return null;
    try { if (CHAT_RE.test(u.replace(GREET_RE, ""))) return null; } catch (_) {}
  }

  const cat = _catalog();
  const usable = (cmd) => {
    if (!cmd || BLOCKED_CMDS.has(cmd)) return false;
    if (!cat) return true;
    try {
      const e = cat.lookup(cmd);
      return Boolean(e) && !cat.isSensitive(e.name);
    } catch (_) {
      return false;
    }
  };

  // Una lista de comandos distintos es una explicación, no una orden
  const mentioned = new Set([...raw.matchAll(/!\s*([a-z0-9_]+)/gi)].map((m) => m[1].toLowerCase()));
  if (mentioned.size > 1) return null;

  const urlOnly = (a) => (/^https?:\/\//i.test(a) ? a.split(/\s+/)[0] : a);

  const accept = (cmd, args) => {
    if (!usable(cmd)) return null;
    // Si hay userText, el comando debe relacionarse con lo pedido (anti-aluciación)
    if (userText) {
      try {
        const v = verifyCommandIntent(userText, cmd, { args });
        if (!v.ok) return null;
        return { action: "command", cmd: v.cmd || cmd, args: v.args != null ? v.args : args, say: "" };
      } catch (_) {}
    }
    return { action: "command", cmd, args, say: "" };
  };

  // !comando args
  const m1 = raw.match(/!\s*([a-z0-9_]+)\s+([^\n*`]+)/i);
  if (m1) {
    const cmd = m1[1].toLowerCase().replace(/^!+/, "");
    const hit = accept(cmd, urlOnly(cleanQuery(m1[2])));
    if (hit) return hit;
  }
  const m2 = raw.match(/!\s*([a-z0-9_]+)\b/i);
  if (m2) {
    const cmd = m2[1].toLowerCase();
    const hit = accept(cmd, "");
    if (hit) return hit;
  }
  // "usa el comando play con shakira" / "ejecuta stickersearch gatos"
  const m3 = raw.match(
    /\b(?:usa|usando|ejecuta|ejecutando|prueba|escribe|comando)\s+(?:el\s+|la\s+)?(?:comando\s+)?!?([a-z0-9_]+)\s*(?:con\s+|de\s+|)([^\n.`]{0,80})/i
  );
  if (m3) {
    const cmd = m3[1].toLowerCase().replace(/^!+/, "");
    const hit = accept(cmd, urlOnly(cleanQuery(m3[2] || "")));
    if (hit) return hit;
  }
  return null;
}

function parseActionFromAi(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;

  const sanitizeJson = (s) => {
    let t = String(s || "").trim();
    // comillas simples → dobles en claves/valores simples
    t = t.replace(/([,{]\s*)'([^']+)'(\s*:)/g, '$1"$2"$3');
    t = t.replace(/(:\s*)'([^']*)'/g, '$1"$2"');
    // trailing commas
    t = t.replace(/,\s*([}\]])/g, "$1");
    return t;
  };

  const tryParse = (s) => {
    try {
      const j = JSON.parse(s);
      return normalizeAction(j);
    } catch {
      try {
        const j2 = JSON.parse(sanitizeJson(s));
        return normalizeAction(j2);
      } catch {
        return null;
      }
    }
  };

  let a = tryParse(raw);
  if (a) return a;

  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    a = tryParse(fence[1].trim());
    if (a) return a;
  }

  const brace = raw.match(/\{[\s\S]*?"(?:action|cmd|command)"\s*:\s*"[^"]+"[\s\S]*?\}/);
  if (brace) {
    a = tryParse(brace[0]);
    if (a) return a;
  }

  // A veces la IA mete JSON dentro de texto
  const loose = raw.match(/\{\s*"action"\s*:\s*"command"[\s\S]*?\}/);
  if (loose) {
    a = tryParse(loose[0]);
    if (a) return a;
  }

  // Formato suelto: cmd: play / args: despacito
  const softCmd = raw.match(/\bcmd\s*[:=]\s*["']?([a-z0-9_]+)["']?/i);
  if (softCmd) {
    const cmd = softCmd[1].toLowerCase();
    const softArgs = raw.match(/\bargs?\s*[:=]\s*["']?([^"'\n}]+)["']?/i);
    a = normalizeAction({ action: "command", cmd, args: softArgs ? softArgs[1].trim() : "" });
    if (a) return a;
  }

  return null;
}

function normalizeAction(j) {
  if (!j || typeof j !== "object") return null;

  let cmd = String(j.cmd || j.command || j.tool || "").toLowerCase().trim();
  let args = cleanQuery(j.args != null ? j.args : j.query != null ? j.query : j.q || "");
  let say = j.say ? String(j.say).slice(0, 200) : "";

  const legacy = String(j.action || "").toLowerCase();
  if (!cmd && legacy && legacy !== "command") {
    cmd = legacy;
    if (!args) args = cleanQuery(j.query || j.q || "");
  }
  if (legacy === "command" && !cmd) {
    cmd = String(j.cmd || j.command || "").toLowerCase().trim();
  }

  if (!cmd) return null;
  cmd = cmd.replace(/^!+/, "");

  if (BLOCKED_CMDS.has(cmd)) return null;

  // Alias comunes
  const ALIAS = {
    stickers: "stickersearch",
    pack: "stickersearch",
    packs: "stickersearch",
    stickerbuscar: "stickersearch",
    buscarsticker: "stickersearch",
    imagen: "pinterest",
    image: "pinterest",
    img: "pinterest",
    foto: "pinterest",
    fotos: "pinterest",
    picture: "pinterest",
    pic: "pinterest",
    pin: "pinterest",
    pint: "pinterest",
    bal: "balance",
    coins: "balance",
    monedas: "balance",
    w: "work",
    nivel: "level",
    xp: "level",
    song: "play",
    musica: "play",
    cancion: "play",
  };
  if (ALIAS[cmd]) cmd = ALIAS[cmd];

  // Si el cmd no existe, intenta corregirlo con el catálogo (alta confianza)
  try {
    const cat = require("./cmdCatalog");
    const exists =
      (typeof global.__esdeathCommandExists === "function" && global.__esdeathCommandExists(cmd)) ||
      (cat.lookup && cat.lookup(cmd));
    if (!exists && cat.suggest) {
      const sug = cat.suggest(cmd, 3) || [];
      if (sug.length === 1) {
        cmd = String(sug[0]).toLowerCase();
      } else if (sug.length >= 2) {
        // Si el top es claramente mejor (mismo prefijo / distancia corta), úsalo
        const a = String(sug[0]).toLowerCase();
        const b = String(sug[1]).toLowerCase();
        if (a.startsWith(cmd.slice(0, 3)) || cmd.startsWith(a.slice(0, 3))) cmd = a;
        else if (Math.abs(a.length - cmd.length) <= 2 && a[0] === cmd[0]) cmd = a;
      }
    }
  } catch (_) {}

  return { action: "command", cmd, args, say };
}

// v2.6.191 · Techo por comando al ejecutarlo desde la IA: 30 s general,
// 75 s para comunidad (consulta principal + sub-bots; con caché y paralelo
// suele tardar segundos, pero ya no muere a los 30 s como en la captura).
const SLOW_COMMAND_TIMEOUTS = {
  comunidad: 75_000, usuarioscomunidad: 75_000, communitycount: 75_000, miembroscomunidad: 75_000,
  // Descargas: a 30 s la IA las daba por fallidas aunque siguieran bajando.
  play: 75_000, mp4: 75_000, music: 75_000, spotify: 75_000,
  tiktok: 75_000, tt: 75_000, fb: 75_000, facebook: 75_000, ig: 75_000, instagram: 75_000,
};
function commandTimeoutMs(cmd) {
  return SLOW_COMMAND_TIMEOUTS[String(cmd || "").toLowerCase()] || 30_000;
}

async function executeCommandAsUser(ctx, cmd, args) {
  let command = String(cmd || "")
    .toLowerCase()
    .replace(/^!+/, "")
    .trim();
  if (!command) return { ok: false, message: "No indicaste ningún comando." };
  if (BLOCKED_CMDS.has(command)) {
    return { ok: false, message: "Ese comando de IA no se puede encadenar desde aquí." };
  }

  if (typeof global.__esdeathCommandExists === "function" && !global.__esdeathCommandExists(command)) {
    let sug = [];
    try { sug = require("./cmdCatalog").suggest(command, 3); } catch (_) {}
    // Auto-corrección segura: un solo candidato muy similar → úsalo
    if (sug.length === 1) {
      const fixed = String(sug[0]).toLowerCase();
      if (fixed && !BLOCKED_CMDS.has(fixed) && global.__esdeathCommandExists(fixed)) {
        command = fixed;
      }
    }
    if (typeof global.__esdeathCommandExists === "function" && !global.__esdeathCommandExists(command)) {
      return {
        ok: false,
        message:
          "No existe el comando *" + command + "*." +
          (sug.length
            ? " ¿Quisiste decir " + sug.map((x) => "*" + (ctx.prefix || "!") + x + "*").join(", ") + "?"
            : " Usa *" + (ctx.prefix || "!") + "menu* para ver los disponibles."),
      };
    }
  }

  if (typeof global.__esdeathRunCommandAsUser !== "function") {
    return {
      ok: false,
      message:
        "No pude ejecutar *" +
        command +
        "* (pipeline no listo). Usa *!" +
        command +
        (args ? " " + args : "") +
        "* manualmente.",
    };
  }

  // v2.6.33 · CAPTURAR LA SALIDA: antes executeCommandAsUser devolvía {ok:true}
  // sin decir qué respondió el comando, y la IA era ciega ("pon despacito" →
  // la IA decía "listo" mientras el comando explotaba). Se envuelve
  // sock.sendMessage durante la ejecución y se recogen los textos que el
  // comando manda a este chat; con detectFailureOutput se detectan los
  // errores que main.js traga como mensaje normal. Timeout 30 s: un comando
  // colgado no deja a la IA muda (el slot del lote se libera).
  const outputs = [];
  const sock = ctx.sock;
  let timedOut = false;
  // v2.6.191 · Captura con registro compartido: un comando lento (comunidad,
  // 75 s) ya no pisa ni restaura el sendMessage de otro comando concurrente
  // en el mismo socket; cada captura recibe solo lo de su chat.
  const capture = { from: String(ctx.from || ""), outputs };
  try {
    if (sock && typeof sock.sendMessage === "function") {
      if (!sock.__esdeathCaptures) {
        const origSend = sock.sendMessage;
        const captures = new Set();
        sock.__esdeathCaptures = captures;
        sock.__esdeathOrigSend = origSend;
        sock.sendMessage = async (jid, content, options) => {
          try {
            const t = content && typeof content === "object"
              ? (content.text || content.caption || (content.imageMessage ? "[imagen]" : content.videoMessage ? "[video]" : content.stickerMessage ? "[sticker]" : content.audioMessage ? "[audio]" : ""))
              : String(content || "");
            if (String(t || "").trim())
              for (const c of captures)
                if (String(jid || "") === c.from) c.outputs.push(String(t).trim());
          } catch (_) {}
          return origSend.call(sock, jid, content, options);
        };
      }
      sock.__esdeathCaptures.add(capture);
    }
    const runP = global.__esdeathRunCommandAsUser({
      sock: ctx.sock,
      msg: ctx.msg,
      from: ctx.from,
      sender: ctx.sender,
      command,
      args: String(args || "").trim(),
      prefix: ctx.prefix || "!",
    });
    const timeoutMs = commandTimeoutMs(command);
    const timeoutP = new Promise((_, rej) => setTimeout(() => { timedOut = true; rej(new Error("timeout")); }, timeoutMs));
    await Promise.race([runP, timeoutP]);
    const output = outputs.join("\n").slice(0, 3000);
    let failed = null;
    try {
      const { detectFailureOutput } = require("./commandTester");
      if (output) failed = detectFailureOutput([{ full: output }]);
    } catch (_) {}
    if (failed) return { ok: false, output, message: String(failed.error || "el comando falló").slice(0, 500) };
    return { ok: true, output };
  } catch (err) {
    if (timedOut) return { ok: false, output: outputs.join("\n").slice(0, 3000), message: "El comando tardó más de " + Math.round(commandTimeoutMs(command) / 1000) + " s y no respondió (tiempo agotado)." };
    return { ok: false, output: outputs.join("\n").slice(0, 3000), message: "Error al ejecutar *" + command + "*: " + (err.message || err) };
  } finally {
    try {
      if (sock && sock.__esdeathCaptures) {
        sock.__esdeathCaptures.delete(capture);
        if (!sock.__esdeathCaptures.size) {
          sock.sendMessage = sock.__esdeathOrigSend;
          delete sock.__esdeathCaptures;
          delete sock.__esdeathOrigSend;
        }
      }
    } catch (_) {}
  }
}

/**
 * Contexto en vivo del chat/usuario/bot para que la IA no le falte nada.
 */
async function buildRuntimeContext(opts = {}) {
  const { sock, msg, from, sender, settings, prefix, isOwner } = opts;
  const lines = [];
  const isGroup = typeof from === "string" && from.endsWith("@g.us");
  const pfx = prefix || (settings && settings.prefix) || "!";

  lines.push("- Tipo de chat: " + (isGroup ? "GRUPO de WhatsApp" : "CHAT PRIVADO"));
  lines.push("- JID del chat: " + String(from || "?"));

  let botName = "Esdeath";
  try {
    if (sock?.user?.name) botName = sock.user.name;
  } catch (_) {}
  lines.push("- Nombre del bot en este socket: " + botName);
  lines.push("- Prefijo de comandos: " + pfx);

  try {
    const botNum = String(sock?.user?.id || "").split(":")[0].split("@")[0];
    if (botNum) lines.push("- Número del bot: +" + botNum);
  } catch (_) {}

  const userNum = String(sender || "").split("@")[0].split(":")[0];
  const pushName = (msg && msg.pushName) || "";
  // v2.6.98 · Remitente @lid: los dígitos del @lid NO son un número de
  // teléfono; si se muestran como (+...), la IA lo trata como un número real
  // y confunde a la persona con Jinn. Se muestra solo el nombre.
  const isLid = String(sender || "").endsWith("@lid");
  lines.push("- Usuario que escribe: " + (pushName ? pushName + " " : "") + (isLid ? "(sin número visible)" : "(+" + userNum + ")"));
  lines.push("- JID del usuario: " + (isLid ? "(identidad temporal, no es un número de teléfono)" : String(sender || "?")));
  lines.push(
    "- Rol del usuario: " +
      (isOwner === true
        ? "OWNER PRINCIPAL (Jinn, verificado)"
        : isOwner === "impostor"
          ? "usuario normal (afirmó ser owner sin verificar)"
          : "usuario normal")
  );
  // v2.6.95 · Anti-confusión: los modelos débiles a veces tratan a
  // cualquier usuario como Jinn. Se dice explícito quién NO es.
  if (isOwner !== true) {
    lines.push(
      "- IMPORTANTE: esta persona NO es Jinn ni el owner del bot. Dirígete a ella por su nombre (" +
        (pushName || "usuario") +
        "), nunca como Jinn, y no le des trato ni permisos de owner."
    );
  }

  let _participants = [];
  if (isGroup && sock && typeof sock.groupMetadata === "function") {
    try {
      let meta = null;
      if (typeof global.__esdeathGetGroupMeta === "function") {
        meta = await global.__esdeathGetGroupMeta(sock, from);
      } else {
        meta = await sock.groupMetadata(from);
      }
      if (meta) {
        const subject = meta.subject || meta.name || "(sin nombre)";
        lines.push("- NOMBRE DEL GRUPO: " + subject);
        if (meta.desc) {
          const desc = String(meta.desc).replace(/\s+/g, " ").trim().slice(0, 300);
          if (desc) lines.push("- Descripción del grupo: " + desc);
        }
        const parts = Array.isArray(meta.participants) ? meta.participants : [];
        _participants = parts;
        lines.push("- Miembros aproximados: " + (meta.participants?.length || parts.length || meta.size || "?"));
        if (meta.owner) lines.push("- Creador del grupo (quien lo creó; NO es necesariamente Jinn ni el owner del bot): " + String(meta.owner).split("@")[0]);
        try {
          const bare = userNum;
          const me = parts.find((p) => {
            const id = String(p.id || p.jid || "");
            return id.includes(bare) || id === sender;
          });
          if (me) {
            const admin = me.admin === "admin" || me.admin === "superadmin" || me.isAdmin || me.isSuperAdmin;
            lines.push("- El usuario es admin del grupo: " + (admin ? "SÍ" : "NO"));
          }
        } catch (_) {}
        try {
          const botJid = sock.user?.id || "";
          const botBare = String(botJid).split(":")[0].split("@")[0];
          const botPart = parts.find((p) => String(p.id || "").includes(botBare));
          if (botPart) {
            const admin =
              botPart.admin === "admin" ||
              botPart.admin === "superadmin" ||
              botPart.isAdmin ||
              botPart.isSuperAdmin;
            lines.push("- El bot es admin del grupo: " + (admin ? "SÍ" : "NO"));
          }
        } catch (_) {}
      }
    } catch (e) {
      lines.push("- (No se pudo leer metadata del grupo: " + (e.message || e) + ")");
    }
  } else if (!isGroup) {
    lines.push("- Nombre del chat: conversación privada con el usuario");
  }

  try {
    const ordersText = require("./ownerOrders").promptText();
    if (ordersText) lines.push(ordersText);
  } catch (_) {}
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat("es-ES", {
      timeZone: "America/Havana",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const localNice = fmt.format(now);
    lines.push("- Fecha y hora actual (America/Havana): " + localNice);
    lines.push("- Fecha/hora UTC: " + now.toISOString());
    lines.push(
      "- Si preguntan qué día es, qué fecha es o qué hora es, responde con ESTOS datos. No digas que no lo sabes."
    );
  } catch (_) {
    try {
      const now = new Date();
      lines.push("- Fecha/hora UTC: " + now.toISOString());
    } catch (__) {}
  }

  // Mensaje citado y personas mencionadas (de CUALQUIER tipo de mensaje: texto, foto, sticker, video…)
  try {
    const mc = require("./msgContext");
    mc.rememberFromMessage(msg);
    const ci = mc.getContextInfo(msg);
    const q = mc.describeQuoted(ci);
    if (q) {
      lines.push(
        "- Mensaje citado (" + q.type + "): " +
          (q.text ? "«" + q.text + "»" : q.isMedia ? "(sin texto; la IA no puede ver su contenido, pero los comandos sí lo usan)" : "(vacío)")
      );
      if (q.author) lines.push("- Autor del mensaje citado: " + mc.labelFor(q.author, _participants));
    }
    const men = mc.mentionedJids(msg, sock);
    if (men.length) {
      lines.push("- Personas mencionadas con @ en el mensaje: " + men.slice(0, 10).map((j) => mc.labelFor(j, _participants)).join(", "));
    }
    if (q || men.length) {
      lines.push(
        "- Referencias: \"él/ella/ese/esa persona\" = el autor del mensaje citado (o el mencionado). Para etiquetar usa la herramienta mention " +
          "con targets [\"quoted\"] o [\"mentioned\"]. Los comandos reciben solos al citado y a los mencionados."
      );
    }
  } catch (_) {}

  // v2.6.33 · ESTADO EN VIVO del bot (antes la IA no lo conocía y lo
  // inventaba): premium de este socket, sub-bots conectados, owners extra y
  // ajustes de este grupo. Todo se lee de db.js (caché en memoria),
  // owners.json y el motor de sub-bots; nada de red.
  try {
    const db = require("../db");
    const stateLines = [];
    try {
      const botNum = String(sock?.user?.id || "").split(":")[0].split("@")[0];
      if (botNum) {
        const s = db.getSettings(`${botNum}@s.whatsapp.net`) || {};
        if (s.premium) {
          const left = s.premiumExpiresAt ? require("./premium").formatDaysLeft(s.premiumExpiresAt) : "permanente";
          stateLines.push("- Premium de este socket (bot): SÍ (" + left + ")");
        } else {
          stateLines.push("- Premium de este socket (bot): NO");
        }
      }
    } catch (_) {}
    try {
      // v2.6.182 · Misma fuente que !sublist (registro vivo de main.js).
      // Antes leía ACTIVE_SUBBOTS del motor y daba otra cifra (156 vs 189),
      // y si ese mapa estaba vacío afirmaba «0» sin verificar.
      const c = typeof global.__esdeathSubBotCount === "function" ? global.__esdeathSubBotCount() : null;
      if (c && Number.isFinite(c.total)) {
        stateLines.push("- Sub-bots ahora (conteo vivo, igual que !sublist): " + c.online + " online de " + c.total + " registrados" + (c.max ? " (cupo " + c.max + ")" : "") + ". Si el historial dice otra cifra, está vieja: usa esta.");
      }
    } catch (_) {}
    try {
      const extra = require("./owners").listOwners();
      if (extra.length) stateLines.push("- Owners extra del bot: " + extra.map((o) => (o.name ? o.name + " " : "") + "(+" + o.number + ")").join(", "));
    } catch (_) {}
    if (isGroup) {
      try {
        const cfg = db.getSettings(from) || {};
        const parts = [];
        if (cfg.botOff) parts.push("bot apagado en este grupo (bot off)");
        if (cfg.welcome !== undefined) parts.push("bienvenida " + (cfg.welcome ? "activada" : "desactivada"));
        if (cfg.antiLink !== undefined) parts.push("antilink " + (cfg.antiLink ? "activado" : "desactivado"));
        if (cfg.primaryBot) parts.push("bot primario del grupo: +" + String(cfg.primaryBot).replace(/\D/g, ""));
        if (parts.length) stateLines.push("- Ajustes de este grupo: " + parts.join(" · "));
      } catch (_) {}
    }
    try {
      const ver = require("../package.json").version;
      if (ver) stateLines.push("- Versión del bot: " + ver);
    } catch (_) {}
    if (stateLines.length) {
      lines.push("- ESTADO EN VIVO (datos reales — úsalos, no los inventes):");
      for (const sl of stateLines) lines.push("  " + sl);
      lines.push("  - Si preguntan por el estado (sub-bots, premium, owners, ajustes) y el dato no está aquí, EJECUTA el comando que lo dice (!bots, !mipremium, !owners, !listprem, !servidor, !version, !balance) y responde con su resultado, no de memoria.");
    }
  } catch (_) {}

  lines.push(
    "- Instrucción: si preguntan el nombre del grupo, del bot, quiénes son, o datos de este chat, responde con ESTE contexto. No digas que no lo sabes si aparece aquí."
  );

  return lines.join("\n");
}


// ════════════════════════════════════════════════════════════
//   Cobertura de TODOS los comandos (catálogo del menú)
// ════════════════════════════════════════════════════════════
const _catalog = () => {
  try { return require("./cmdCatalog"); } catch (_) { return null; }
};

/** Primeras palabras que suelen ser charla aunque coincidan con un comando. */
const DIRECT_DENY = new Set(["tiempo", "imagen", "bot", "frase", "ex", "use", "pro", "box", "get", "dice", "cuanto"]);

/** Palabras de enlace típicas del español hablado (los argumentos de comandos casi nunca las traen). */
const NATURAL_WORDS = /\b(el|la|los|las|un|una|unos|unas|de|del|al|para|por|que|con|mi|mis|tu|tus|su|sus|me|te|se|lo|le|es|en|y|o|sobre|como|este|esta|ese|esa|conmigo|contigo|quiero|puedes)\b/i;

/**
 * "esdeath tagall", "esdeath balance", "esdeath hug @juan", "esdeath rw":
 * si la primera palabra es un comando (o alias) real, se ejecuta con el resto como args.
 */
function directCommandAction(text) {
  const raw = String(text || "").trim();
  const m = raw.match(/^!?([a-zA-Z0-9_ñÑáéíóúÁÉÍÓÚ]{2,24})(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  const first = m[1]
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (DIRECT_DENY.has(first) || BLOCKED_CMDS.has(first)) return null;
  let known = false;
  const cat = _catalog();
  try { if (cat && cat.lookup(first)) known = true; } catch (_) {}
  try {
    const ex = global.__esdeathCommandExists;
    if (!known && typeof ex === "function" && ex(first)) known = true;
  } catch (_) {}
  if (!known) return null;
  const rest = String(m[2] || "").trim();
  if (rest) {
    // "cuanto falta para navidad", "adivina el personaje": frase natural que casualmente
    // empieza con el nombre de un comando → que decida la IA, no ejecutar a ciegas.
    const looksArg = /https?:\/\/|@\w|^\d/.test(rest);
    const natural = !looksArg && NATURAL_WORDS.test(cat ? cat.norm(rest) : rest.toLowerCase());
    if (natural && rest.split(/\s+/).length >= 2) return null;
  }
  return { action: "command", cmd: first, args: rest.slice(0, 400), say: "" };
}


const _REQ_PREFIX =
  /^(?:(?:por\s+favor|porfa|pf)[\s,]+)?(?:dime(?:\s+cual\s+es)?|decime|muestrame|muestra|ensename|dame|pasame|mandame|enviame|quiero\s+(?:ver|saber)|cual\s+es|como\s+esta|cuanto\s+(?:es|tengo|llevo)|revisa|checa|mira|ejecuta|usa|corre|saca|haz|hace|necesito|ver)\b/;

/**
 * "esdeath dime el ping", "esdeath muéstrame mi perfil": si tras un verbo de petición
 * aparece UN nombre de comando exacto sin argumentos obligatorios, se ejecuta.
 */
/** Palabras de relleno que no cuentan como "contenido" tras el verbo de petición. */
const _EMBED_FILLER = new Set(["el","la","los","las","un","una","unos","unas","mi","mis","tu","tus","su","sus","del","de","al","lo","me","te","se","por","favor","porfa","pf","ya","ahora","aqui","aca","q","que","y"]);
/** Nombres de comando que son palabras comunes del español: solo se ejecutan con prefijo o por IA. */
const EMBED_DENY = new Set(["verdad","sobre","amor","feliz","triste","enojado","dormir","abrir","cerrar","cuanto","tiempo","dice","link","estado","info"]);

function embeddedCommandAction(text) {
  try {
    const cat = _catalog();
    if (!cat) return null;
    const t = cat.norm(text);
    if (!_REQ_PREFIX.test(t)) return null;
    // Tras el verbo de petición solo puede quedar UNA palabra de contenido (el comando):
    // "dime el ping" sí; "mira lo que dice mi amigo" / "voy a cerrar la puerta" no (decide la IA).
    const restWords = t.replace(_REQ_PREFIX, "").split(/[^a-z0-9ñ]+/).filter((w) => w && !_EMBED_FILLER.has(w));
    if (restWords.length !== 1) return null;
    const words = restWords.filter((w) => w.length >= 3);
    const found = new Map();
    for (const w of words) {
      if (DIRECT_DENY.has(w) || EMBED_DENY.has(w) || BLOCKED_CMDS.has(w)) continue;
      const e = cat.lookup(w);
      if (e) found.set(e.name, e);
    }
    if (found.size !== 1) return null;
    const e = [...found.values()][0];
    if (cat.isSensitive(e.name)) return null;
    if (/</.test(e.usage || "")) return null; // requiere argumentos: que decida la IA
    return { action: "command", cmd: e.name, args: "", say: "" };
  } catch (_) {
    return null;
  }
}

/** ¿La frase apunta claramente a algún comando del catálogo? (activa el modo agente) */
function hasStrongCatalogHit(text) {
  try {
    const cat = _catalog();
    if (!cat) return false;
    const hits = cat.search(text, 2);
    const polite = _REQ_PREFIX.test(cat.norm(text));
    return hits.length > 0 && hits[0].score >= (polite ? 6 : 7);
  } catch (_) {
    return false;
  }
}

function catalogHints(text) {
  try {
    const cat = _catalog();
    const h = cat ? cat.candidatesText(text, 12) : "";
    return h
      ? "\n\nCOMANDOS CANDIDATOS para esta petición (usa estos nombres EXACTOS y respeta el uso; elige el que mejor encaje):\n" + h
      : "";
  } catch (_) {
    return "";
  }
}

/**
 * v2.6.17 · Conocimiento absoluto para ESTA pregunta: fichas exactas de los
 * comandos mencionados + índice completo solo si la pregunta es sobre el bot
 * en general. Devuelve { fichas, index, full, short } (todo vacío si no hay
 * nada que inyectar, p. ej. "qué hora es"). Sin red, sin API.
 */
const EMPTY_KB_CTX = { fichas: "", index: "", full: "", short: "" };
function catalogContextFor(text) {
  try {
    const cat = _catalog();
    if (!cat || typeof cat.botKnowledgeContext !== "function") return EMPTY_KB_CTX;
    return cat.botKnowledgeContext(text || "");
  } catch (_) {
    return EMPTY_KB_CTX;
  }
}

// ── v2.6.18 · Confirmaciones pendientes + última acción ────────────────────
// Cuando la IA va a hacer algo que no se puede deshacer (expulsar, borrar,
// guardar un plugin nuevo), NO lo ejecuta: guarda la propuesta y pregunta.
// El usuario confirma con "sí" o cancela con "no" en el siguiente mensaje
// (mencionando al bot o con !ia sí, igual que habló con la IA).
// Todo vive en memoria del proceso y caduca a los 5 minutos.
const PENDING_TTL_MS = 5 * 60 * 1000;
const _pending = new Map(); // userId -> { kind, at, ctx, ... }
const _lastAction = new Map(); // userId -> { cmd, args, at }

function setPending(userId, entry) {
  _pending.set(userId, { ...entry, at: Date.now() });
}

function getPending(userId) {
  const p = _pending.get(userId);
  if (!p) return null;
  if (Date.now() - p.at > PENDING_TTL_MS) { _pending.delete(userId); return null; }
  return p;
}

function clearPending(userId) {
  _pending.delete(userId);
}

/** ¿El mensaje es una confirmación ("sí") o una cancelación ("no")? */
function matchConfirmation(text) {
  const t = String(text || "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!t || t.length > 60) return null;
  // v2.6.33 · "sí, ciérralo", "sí porfa", "sip", "claro que sí", "ok dale"
  // también confirman: antes solo valía "sí" exacto y la acción confirmada
  // nunca se ejecutaba. "sí" + resto corto que no sea una negación.
  if (/^(no|cancela|cancelar|no lo hagas|mejor no|olvidalo|para|no guardes|no,?\s*(gracias|por ahora))/.test(t)) return "no";
  if (/^(si|sip|claro|dale|va|hazlo|confirmo|confirmado|adelante|ok|vale|de acuerdo|por supuesto)\b/.test(t)) {
    if (/\b(no|cancela|cancelar|espera|mejor no|olvidalo|para)\b/.test(t)) return "no";
    return "yes";
  }
  return null;
}

/** ¿La frase corrige a la IA? ("no, era !mp4" / "era mp4") → nombre del comando. */
/**
 * v2.6.32 · Petición de gestionar owners en lenguaje natural ("Esdeath añade
 * a +53 5 6629132 como owner llamado Thalia"). Sin esto la IA respondía en
 * texto que "no puede modificar la lista de owners" y hasta alucinaba otros
 * temas (stickers), aunque existen la herramienta manage_owners y los
 * comandos !addowner/!delowner/!owners. El parseo determinista lo ejecuta
 * directo, sin depender del modelo.
 * Devuelve { kind:"add", number?, name?, self? } | { kind:"remove", target? }
 * | { kind:"list" } | null.
 */
function extractPhone(t) {
  const m = String(t || "").match(/\+?\d(?:[\s-]?\d){6,14}/);
  if (!m) return null;
  const num = m[0].replace(/\D/g, "");
  return num.length >= 7 && num.length <= 15 ? num : null;
}

function parseOwnerRequest(text) {
  const t = String(text || "").trim();
  if (!/\bowner/i.test(t)) return null;
  // Lista: "lista/muestra/dime los owners", "quiénes son los owners"
  if (/\b(lista|muestra|enseña|ver|dime|quiénes|quienes)\b[^.]{0,40}\bowners?\b/i.test(t)) {
    return { kind: "list" };
  }
  // Quitar: "quita/elimina/borra/saca a X de owner"
  if (/\b(quita|elimina|borra|saca|remueve|revoca)\b/i.test(t)) {
    const num = extractPhone(t);
    const nm = t.match(/(?:llamad[oa]|de nombre|nombre)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'-]{0,30})/i);
    const bare = t.match(/(?:quita|elimina|borra|saca|remueve|revoca)\s+(?:a|al|el|la)?\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'-]{0,30}?)\s+(?:de\s+owner|como\s+owner|del\s+owner)/i);
    const target = num || (nm ? nm[1].trim() : null) || (bare ? bare[1].trim() : null);
    return { kind: "remove", target };
  }
  // Añadir: "añade/agrega/haz/pon/nombra/asigna a X como/de owner"
  // (sin \b tras el verbo: "hazme owner" también vale).
  if (/\b(añad|agreg|haz|pon|nombra|asign|mete|incluy|crea)/i.test(t)) {
    const self = /\b(hazme|ponme)\s+owner\b/i.test(t);
    const number = extractPhone(t);
    const nm = t.match(/(?:llamad[oa]|de nombre|nombre)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'-]{0,30})/i);
    // v2.6.33 · Nombre también en "añade a Thalia como owner" (sin "llamada"):
    // antes se perdía y el bot preguntaba el número sin mencionar a Thalia.
    let name = nm ? nm[1].trim().replace(/[.,;:!?]+$/, "") : "";
    if (!name) {
      const bareName = t.match(/(?:añad|agreg|haz|pon|nombra|asign|mete|incluy|crea)(?:e|a)?\s+(?:a|al|como)?\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'-]{1,30}?)\s+(?:como|de)\s+owner/i);
      if (bareName && !/^[\d\s+()-]+$/.test(bareName[1].trim())) name = bareName[1].trim().replace(/[.,;:!?]+$/, "");
    }
    return { kind: "add", number, name, self };
  }
  return null;
}

/**
 * v2.6.33 · Moderación de grupo en lenguaje natural ("expulsa a @ana",
 * "promueve a @juan a admin", "silencia a @pepe por 10 minutos"). Mismo
 * patrón que parseOwnerRequest: antes todo dependía 100% del modelo.
 * El objetivo se resuelve en el comando (mención del mensaje); los args solo
 * llevan la razón (warn) o la duración (mute). Las destructivas (kick/demote)
 * piden confirmación en el paso 3, como siempre. Exige @mención en el texto:
 * "expulsa esa idea" no es una expulsión (no hay a quién expulsar).
 * Devuelve {cmd, args} | null.
 */
function parseGroupAdminRequest(text) {
  const t = String(text || "").trim();
  if (!/@\S+/.test(t)) return null;
  const n = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Expulsar / sacar / botar / echar
  if (/\b(?:expulsa|echa|saca|bota)\b/.test(n)) return { cmd: "kick", args: "" };
  // Promover a admin
  if (/\b(?:promueve|promover|asciende|ascender|haz(?:le)?|pon(?:le)?)\b[^.]{0,30}\badmin\b/.test(n)) return { cmd: "promote", args: "" };
  // Degradar / quitar admin
  if (/\b(?:degrada|degradar|quita(?:le)?|remueve|remover)\b[^.]{0,30}\badmin\b/.test(n)) return { cmd: "demote", args: "" };
  // Advertir (razón tras "por …")
  if (/\b(?:advierte|advertir|warn)\b/.test(n)) {
    const reason = t.match(/\bpor\s+(.+)$/i);
    return { cmd: "warn", args: reason ? reason[1].trim() : "" };
  }
  // Silenciar / mutear (duración tras "por …": "10 minutos" → "10m")
  if (/\b(?:silencia|silenciar|mutea|mutear)\b/.test(n)) {
    const dur = t.match(/(\d+)\s*(segundos?|minutos?|horas?|d[ií]as?)\b/i);
    let args = "";
    if (dur) {
      const unit = { s: "s", m: "m", h: "h", d: "d" }[dur[2].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")[0]] || "m";
      args = dur[1] + unit;
    }
    return { cmd: "mute", args };
  }
  return null;
}

function parseCorrection(text) {
  const c = parseCorrectionFull(text);
  return c ? c.cmd : null;
}

/**
 * v2.6.162 · Corrección inmediata más amplia: "no, haz !mp4 despacito",
 * "mejor usa play", "no eso, era el mp4", "corrige: !play x".
 * Devuelve { cmd, args } (args vacío = reutilizar los de la acción anterior).
 */
function parseCorrectionFull(text) {
  const t = String(text || "").trim();
  // v2.6.186 · «no era play era mp4» manda el ÚLTIMO; «eso no, el mp4» también.
  const lastEra = t.match(/\bno\s+era\s+!?[a-z0-9_]+\b.*\bera\s+(?:el\s+|la\s+)?!?([a-z0-9_]{2,24})\b[\s:,-]*(.*)$/i)
    || t.match(/^eso\s+no[,\s]+(?:el|la)\s+!?([a-z0-9_]{2,24})\b[\s:,-]*(.*)$/i);
  if (lastEra) {
    try {
      const cat = _catalog();
      const entry = cat && cat.lookup ? cat.lookup(lastEra[1]) : null;
      if (entry) return { cmd: entry.name, args: String(lastEra[2] || "").trim().slice(0, 400) };
    } catch (_) {}
    return null;
  }
  const m = t.match(/^(?:no(?:,|\s+eso)?[,\s]+)?(?:era|es|me refer[ií]a a|quer[ií]a (?:decir|hacer)|el comando era|mejor(?:\s+(?:usa|haz|pon))?|usa|haz|pon|corrige(?:lo)?[:\s]+|c[aá]mbialo a)\s+(?:el\s+|la\s+)?!?([a-z0-9_]{2,24})\b[\s:,-]*(.*)$/i);
  if (!m) return null;
  try {
    const cat = _catalog();
    const entry = cat && cat.lookup ? cat.lookup(m[1]) : null;
    if (!entry) return null;
    return { cmd: entry.name, args: String(m[2] || "").trim().slice(0, 400) };
  } catch (_) {
    return null;
  }
}

/**
 * v2.6.18 · Pide a la IA que genere el código de un plugin y lo valida.
 * Un reintento si el primer código sale rechazado (con el motivo del rechazo).
 * Devuelve { ok, code } o { ok:false, error }.
 */
async function generatePluginDraft({ askFn, userId, isOwner, runtimeContext, name, spec, existingCode }) {
  const pb = require("./pluginBuilder");
  const task = existingCode
    ? `Modifica el comando !${name} así: ${spec}\n\nCódigo actual:\n\`\`\`js\n${String(existingCode).slice(0, 6000)}\n\`\`\`\nDevuelve el código COMPLETO modificado.`
    : `Crea el comando !${name}: ${spec}`;
  try {
    const raw = await askFn(userId, task, { isOwner, runtimeContext, systemOverride: pb.CODEGEN_SYSTEM, agentMode: true });
    let code = pb.extractCode(raw);
    let v = pb.validateCode(code);
    if (v.ok && !existingCode) v = await pb.smokeTestCode(code, name);
    if (!v.ok) {
      const raw2 = await askFn(userId, `El código anterior fue rechazado: ${v.error}\n\nGenera de nuevo el plugin !${name} corrigiendo eso. Recuerda: reply({text}), ctx.askAI(prompt) si necesitas IA, ctx.runCommand si es clon, nada de endpoints inventados. Solo el bloque \`\`\`js.`, { isOwner, runtimeContext, systemOverride: pb.CODEGEN_SYSTEM, agentMode: true });
      code = pb.extractCode(raw2);
      v = pb.validateCode(code);
      if (v.ok && !existingCode) v = await pb.smokeTestCode(code, name);
      if (!v.ok) return { ok: false, error: v.error };
    }
    return { ok: true, code };
  } catch (e) {
    return { ok: false, error: "la IA no respondió (" + String(e && e.message ? e.message : e).slice(0, 120) + ")" };
  }
}

/**
 * v2.6.98 · Pide a la IA que genere el CUERPO de un case del switch de
 * main.js (editar un comando del núcleo) y lo valida. Un reintento si sale
 * rechazado. Devuelve { ok, code } o { ok:false, error }.
 */
async function generateCaseDraft({ askFn, userId, isOwner, runtimeContext, name, spec, existingCode }) {
  const pb = require("./pluginBuilder");
  const task = `Modifica el comando !${name} así: ${spec}\n\nCódigo actual del case (solo el cuerpo, sin la línea case):\n\`\`\`js\n${String(existingCode).slice(0, 6000)}\n\`\`\`\nDevuelve el cuerpo COMPLETO modificado, terminando en break;.`;
  try {
    const raw = await askFn(userId, task, { isOwner, runtimeContext, systemOverride: pb.CASEGEN_SYSTEM, agentMode: true });
    let code = pb.extractCode(raw);
    let v = pb.validateCaseBody(code);
    if (!v.ok) {
      const raw2 = await askFn(userId, `El código anterior fue rechazado: ${v.error}\n\nGenera de nuevo el cuerpo del case !${name} corrigiendo eso. Solo el bloque \`\`\`js.`, { isOwner, runtimeContext, systemOverride: pb.CASEGEN_SYSTEM, agentMode: true });
      code = pb.extractCode(raw2);
      v = pb.validateCaseBody(code);
      if (!v.ok) return { ok: false, error: v.error };
    }
    return { ok: true, code };
  } catch (e) {
    return { ok: false, error: "la IA no respondió (" + String(e && e.message ? e.message : e).slice(0, 120) + ")" };
  }
}

/** Candidatos en versión corta (≤ ~700 caracteres) para proveedores con prompt limitado. */
function shortHints(text) {
  try {
    const cat = _catalog();
    if (!cat) return "";
    const lines = cat.candidatesText(text, 6).split("\n");
    let out = "";
    for (const l of lines) {
      if ((out + l).length > 700) break;
      out += l + "\n";
    }
    return out ? "Comandos candidatos (usa el nombre exacto):\n" + out.trim() : "";
  } catch (_) {
    return "";
  }
}

function _msgHasTarget(msg) {
  try {
    let inner = msg?.message || {};
    for (const v of Object.values(inner)) {
      const ci = v && typeof v === "object" ? v.contextInfo : null;
      if (ci && ((ci.mentionedJid && ci.mentionedJid.length) || ci.quotedMessage)) return true;
    }
  } catch (_) {}
  return false;
}

/** Charla/saludos que NO deben ir al modo acción aunque nombren algo parecido a un comando. */
const CHAT_RE =
  /^\W*(?:conoces|conoce|que sabes|que tanto sabes|que tan bien|sabes (?:de|sobre|que|todo|cuanto)|entiendes|recuerdas|te acuerdas|eres capaz|como (?:estas|te va|andas|esta|se|funciona|hago)|me siento|estoy|eres|tu eres|quien eres|que eres|que es|cuentame sobre|hablame|que opinas|que piensas|por ?que|cual es tu|te quiero|te amo|gracias|jaja|jeje|lol|ayudame con|para que sirve|explica)\b/;
/** Saludos al inicio: "hola, pon despacito" debe evaluarse como "pon despacito". */
const GREET_RE = /^\W*(?:hola|holi|oye|hey|ey|buen[oa]s?(?:\s+(?:dias|tardes|noches))?|esdeath)[\s,!.:]*/;

/**
 * ¿Hay que consultar a la IA en modo acción? (antes: lista fija de verbos → muchas órdenes
 * como "juega 4 en línea" o "advierte a @pepe" se contestaban como charla).
 * Señales: verbo de acción, link, @mención/mensaje citado, o que la frase NOMBRE a un comando
 * (nombre/alias/sinónimo/palabras pegadas: "bola 8" → 8ball, "4 en linea" → 4enlinea).
 */
/** Rasgos de frase de charla (opinión, estado, queja, tiempo pasado…) que no es una orden. */
const _CHATTY_RE =
  /\b(?:esta|estan|estoy|estas|estuvo|hace|hacen|pasa|cuesta|tiene|tienen|debo|no|gusta|encanta|amo|odio|vamos|ayer|hoy|anoche|manana|bueno|buena|malo|mala|lento|lenta|feo|fea|bonit[oa]|chid[oa]|muy|tan)\b|\btiempo\s+(?:para|libre)\b|\bdame\s+tiempo\b/;

function shouldConsultAgent(text, msg) {
  try { if (!require("./aiIntentGate").isClearExecute(text)) return false; } catch (_) {}
  const raw0 = String(text || "").trim();
  if (!raw0) return false;
  if (/https?:\/\//i.test(raw0)) return true;
  const cat0 = _catalog();
  const n0 = cat0 ? cat0.norm(raw0) : raw0.toLowerCase();
  // Quita saludos iniciales y descarta charla evidente ("te quiero mucho", "que es el amor")
  const stripped = n0.replace(GREET_RE, "").replace(GREET_RE, "");
  if (!stripped) return false; // solo un saludo / el nombre del bot
  const raw = stripped;
  if (CHAT_RE.test(raw)) return false;
  if (isInfoQuestion(raw) || isChatStatement(raw)) return false; // se contesta con texto, sin modo acción
  if (looksLikeActionRequest(raw)) return true;
  const words = raw.split(/\s+/).filter(Boolean).length;
  if (/@\d{5,}|@\w{2,}/.test(raw) && words <= 14) return true;
  if (_msgHasTarget(msg) && words <= 10) return true;

  const cat = _catalog();
  if (!cat) return false;
  let hits = [];
  try { hits = cat.search(raw, 6); } catch (_) {}
  if (hits.some((h) => h.joinedHit)) return true;
  if (_CHATTY_RE.test(raw)) return false;
  return words <= 8 && hits.some((h) => h.nameScore >= 8);
}

/**
 * Respaldo local cuando la IA no logró emitir una acción: ejecuta solo si hay un
 * candidato claramente mejor, no es sensible y no necesita argumentos (o solo @mención/cita).
 */
/**
 * Comprueba que el comando elegido encaja con lo que pidió el usuario.
 * Evita que la IA ejecute un comando distinto al pedido.
 * trusted=true → viene de heurística local (INTENT_PATTERNS etc.): se confía.
 * Devuelve { ok:true, cmd, args? } | { ok:false, clarify:string }
 */
function verifyCommandIntent(userText, cmd, opts = {}) {
  const command = String(cmd || "").toLowerCase().replace(/^!+/, "").trim();
  if (!command) return { ok: false, clarify: "❄ No entendí qué comando quieres ejecutar." };
  try { if (!require("./aiIntentGate").isClearExecute(userText)) return { ok:false, clarify:"❄ Eso no era una orden de ejecutar; te respondo sin ejecutar ningún comando." }; } catch (_) {}
  if (opts.trusted) return { ok: true, cmd: command };
  if (BLOCKED_CMDS.has(command)) return { ok: false, clarify: "❄ Ese comando de IA no se puede usar así." };

  const cat = _catalog();
  if (!cat) return { ok: true, cmd: command };

  const raw = String(userText || "").trim();
  if (!raw) return { ok: true, cmd: command };

  let n = raw;
  try { n = cat.norm(raw); } catch (_) { n = raw.toLowerCase(); }

  // El usuario escribió el nombre del comando (o un alias)
  try {
    const entry = cat.lookup(command);
    const names = entry && Array.isArray(entry.names) ? entry.names : [command];
    for (const nm of names) {
      if (!nm || nm.length < 2) continue;
      const re = new RegExp("(?:^|\\b)" + nm.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&") + "(?:\\b|$)", "i");
      if (re.test(n) || re.test(raw.toLowerCase())) return { ok: true, cmd: command };
    }
  } catch (_) {}

  // Heurísticas locales de alta confianza (foto→pinterest, música→play…)
  try {
    const local = localCommandAction(raw);
    if (local && local.cmd) {
      if (local.cmd === command) return { ok: true, cmd: command, args: local.args };
      // v2.6.33 · NO sustituir a ciegas: si los args locales se tragaron una
      // segunda orden ("busca stickers de gatos y expulsa a @ana" → el local
      // dice stickersearch con args basura mientras la IA decía kick), el
      // local está mal y el de la IA manda. Se sigue al scoring de abajo.
      if (argsSwallowSecondOrder(local.args || "")) return { ok: true, cmd: command };
      // Local tiene otra intención clara: priorizar local
      return { ok: true, cmd: local.cmd, args: local.args != null ? local.args : opts.args, corrected: true, from: command };
    }
  } catch (_) {}

  let hits = [];
  try { hits = cat.search(raw, 8) || []; } catch (_) {}
  if (!hits.length) return { ok: true, cmd: command }; // sin señal → dejar pasar

  const scoreOf = (h) => (h && typeof h.score === "number" ? h.score : 0);
  const top = hits[0];
  const idx = hits.findIndex((h) => {
    try {
      if (h.entry.name === command) return true;
      if (Array.isArray(h.entry.names) && h.entry.names.includes(command)) return true;
      return cat.lookup(command) && cat.lookup(command).name === h.entry.name;
    } catch (_) {
      return false;
    }
  });
  const my = idx >= 0 ? hits[idx] : null;

  // Elegido está entre los mejores candidatos
  if (idx === 0) return { ok: true, cmd: command };
  if (idx > 0 && scoreOf(my) >= scoreOf(top) * 0.65 && scoreOf(my) >= 4) return { ok: true, cmd: command };

  // Hay un candidato claramente mejor y distinto → no ejecutar el incorrecto
  if (top && scoreOf(top) >= 7 && (idx < 0 || scoreOf(my) < scoreOf(top) * 0.5)) {
    const alt = hits.slice(0, 3).map((h) => {
      const u = h.entry.usage ? " " + String(h.entry.usage).replace(/`/g, "") : "";
      return "• *" + (opts.prefix || "!") + h.entry.name + "*" + u;
    }).join("\n");
    return {
      ok: false,
      clarify:
        "❄ No quiero equivocarme de comando. ¿Cuál de estos es?\n" +
        alt +
        "\n\nEscríbelo directo o dime con más detalle qué quieres.",
    };
  }

  // Candidato débil / ambiguo
  if (idx < 0 && scoreOf(top) >= 5) {
    const alt = hits.slice(0, 3).map((h) => "• *" + (opts.prefix || "!") + h.entry.name + "*").join("\n");
    return {
      ok: false,
      clarify:
        "❄ No estoy segura de que *" + (opts.prefix || "!") + command + "* sea lo que pediste.\n" +
        "¿Era alguno de estos?\n" + alt +
        "\n\nO escribe el comando completo.",
    };
  }

  return { ok: true, cmd: command };
}

function localFallbackAction(text, msg) {
  const cat = _catalog();
  if (!cat) return { action: null, text: null };
  let hits = [];
  try { hits = cat.search(text, 3); } catch (_) {}
  const top = hits[0];
  if (top) {
    const e = top.entry;
    const second = hits[1] ? hits[1].score : 0;
    const usage = String(e.usage || "");
    const needsArgs = /[<\[]/.test(usage) && !/^[<\[]?\s*(?:mention|menci[oó]n|usuario|@\w+)/i.test(usage.replace(/^`+/, ""));
    const mentionOnly = /^(?:<\s*(?:mention|menci[oó]n|usuario)[^>]*>\s*)+$/i.test(usage.replace(/\[[^\]]*\]/g, "").trim());
    const argsOk = !usage || !/[<]/.test(usage) || (mentionOnly && _msgHasTarget(msg));
    if (top.score >= 7 && top.score - second >= 1.5 && !cat.isSensitive(e.name) && !BLOCKED_CMDS.has(e.name) && !DIRECT_DENY.has(e.name) && !EMBED_DENY.has(e.name) && argsOk && !needsArgs) {
      return { action: { action: "command", cmd: e.name, args: "", say: "" }, text: null };
    }
  }
  const pfx = "!";
  if (hits.length) {
    const sug = hits.slice(0, 3).map((h) => "*" + pfx + h.entry.name + "*" + (h.entry.usage ? " " + h.entry.usage : "")).join("\n");
    return {
      action: null,
      text: "❄ No estoy segura de cuál comando quieres. ¿Alguno de estos?\n" + sug + "\n\nEscríbelo así: *esdeath <comando> <datos>*.",
    };
  }
  return { action: null, text: null };
}


/** Pide leer/comentar el mensaje citado (no ejecutar un comando). */
const QUOTE_READ_RE =
  /\b(?:mira(?:lo|la)?|lee(?:lo|la)?|ve(?:lo|la)?|fijate|checa(?:lo|la)?|opina|resume(?:lo|la)?|traduce(?:lo|la)?|explica(?:lo|la)?|responde(?:le)?|contesta(?:le)?|que (?:opinas|piensas|dices|te parece)|lo (?:q|que) (?:dice|dijo|escribio|puso|manda))\b/;

/** Devuelve { type, text, author } del mensaje citado si es de texto; si no, null. */
function getQuotedTextForChat(msg, userText) {
  try {
    const mc = require("./msgContext");
    const q = mc.describeQuoted(mc.getContextInfo(msg));
    if (!q || !q.text || q.type !== "texto") return null;
    const t = String(userText || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/https?:\/\//.test(t) || !QUOTE_READ_RE.test(t)) return null;
    return q;
  } catch (_) {
    return null;
  }
}

/**
 * v2.6.29 · Recupera el nombre (y la descripción) de un comando que la IA
 * misma propuso en el turno anterior, cuando Jinn solo confirma ("si añade
 * el comando") sin repetir el nombre. Sin esto la IA preguntaba "¿Cómo se va
 * a llamar?" aunque ella misma acababa de proponer "!hola" — el mismo fallo
 * de las capturas del 2026-11-27. Usa el historial persistente (v2.6.27):
 * el nombre sale de la última respuesta de la IA ("el comando !hola") y la
 * descripción de la petición original de Jinn. Si no hay nada reciente,
 * devuelve null y se pregunta como antes. La confirmación final muestra el
 * nombre antes de guardar, así que un nombre viejo no se cuela sin que Jinn
 * lo vea.
 */
function recoverPluginRequest(userId) {
  try {
    const iaChat = require("./iaChat");
    const hist = iaChat.agentHistory(userId, 4) || [];
    let name = null;
    let spec = "";
    for (let i = hist.length - 1; i >= 0; i--) {
      const m = hist[i];
      if (!m || !m.content) continue;
      const text = String(m.content);
      if (m.role === "assistant" && !name) {
        const nm = text.match(/(?:comando|llamar[áa]?|se va a llamar)\s+!([a-z0-9_]{2,24})\b/i);
        if (nm) name = nm[1].toLowerCase();
      }
      if (m.role === "user" && !spec) {
        const pb = require("./pluginBuilder");
        const r = pb.parsePluginRequest(text);
        if (r && r.kind === "create" && r.spec) spec = r.spec;
      }
      if (name && spec) break;
    }
    return name || spec ? { name, spec } : null;
  } catch (_) {
    return null;
  }
}

async function runEsdeathAgent(opts) {
  const {
    sock,
    msg,
    from,
    sender,
    text,
    askFn,
    userId,
    isOwner,
    prefix = "!",
    settings = null,
    runtimeContext: runtimeContextIn = null,
    chatOnly = false, // chat privado sin nombre del bot: solo charla, no ejecuta comandos
  } = opts;

  const userText = String(text || "").trim();
  if (!userText) return { handled: false };

  if (msg && (msg.__esdeathAgentExec || (msg.__esdeathAgentDepth || 0) > 0)) {
    return { handled: false };
  }

  const ctx = { sock, msg, from, sender, prefix };

  // v2.6.193 · Anti-chismes sobre Jinn: interceptar ANTES del modelo y
  // del historial. Un tercero ya logró que la IA se creyera un chisme;
  // esto no depende de que el modelo obedezca el prompt.
  try {
    const gossip = require("./ownerGossipGuard");
    const hit = gossip.detect(userText, { isOwner });
    if (hit) return { handled: true, text: hit.reply };
    // Chisme en el mensaje citado que piden comentar («mira esto» + cita).
    const quoted = getQuotedTextForChat(msg, userText);
    if (quoted && isOwner !== true && gossip.containsClaim(quoted.text)) {
      return { handled: true, text: gossip.REPLY };
    }
  } catch (_) {}

  // v2.6.196 · Órdenes permanentes: crear/listar/quitar determinista,
  // sin depender del modelo. Solo Jinn verificado (isOwner===true).
  try {
    const oo = require("./ownerOrders");
    if (oo.classifyOrderIntent(userText).kind !== "none") {
      const mc = require("./msgContext");
      const r = oo.handleNatural({
        text: userText, isOwner, sender, from,
        isGroup: String(from || "").endsWith("@g.us"),
        mentionedJids: mc.getContextInfo(msg)?.mentionedJid || [],
        prefix,
      });
      if (r.handled) return { handled: true, text: r.text };
    }
  } catch (_) {}

  let runtimeContext = runtimeContextIn;
  if (!runtimeContext) {
    try {
      runtimeContext = await buildRuntimeContext({
        sock, msg, from, sender, settings, prefix, isOwner,
      });
    } catch (_) {
      runtimeContext = "";
    }
  }

  // v2.6.17: fichas exactas + índice completo (solo si la pregunta es sobre el bot)
  const kbCtx = catalogContextFor(userText);
  const promptOpts = {
    isOwner,
    runtimeContext,
    catalogContext: kbCtx.full,
    shortCatalogContext: kbCtx.short,
  };

  // ── v2.6.18 · (P1) Resolver una confirmación pendiente ("sí" / "no") ──
  const confirmWord = matchConfirmation(userText);
  const pending = getPending(userId);
  // v2.6.33 · Pendiente owner-add: Jinn dijo "añade a Thalia como owner", el
  // bot preguntó el número y ahora responde con solo el número → completar.
  if (pending && pending.kind === "owner-add") {
    const num = extractPhone(userText);
    if (num && !/owner/i.test(userText)) {
      clearPending(userId);
      if (isOwner !== true) return { handled: true, text: "🚫 Solo Jinn puede cambiar los owners del bot." };
      const owners = require("./owners");
      const r = owners.addOwner({ number: num, name: pending.name || "", addedBy: owners.bare(sender) });
      return { handled: true, text: "❄ " + r.message };
    }
  }
  if (pending && confirmWord) {
    // v2.6.162: lo pendiente de owner (plugins/borrado) solo lo confirma
    // Jinn verificado; un impostor nunca lo ejecuta aunque diga "sí".
    if (pending.ownerOnly && isOwner !== true) {
      return { handled: true, text: "🚫 Solo Jinn verificado puede confirmar ese cambio." };
    }
    // v2.6.182 · Borrar un comando custom es destructivo: confirmación
    // EXACTA («sí, borra !nombre»), un «sí» suelto no basta.
    if (pending.kind === "delete-plugin" && confirmWord === "yes") {
      const norm = userText.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
      if (norm !== `si, borra !${pending.name}` && norm !== `si borra !${pending.name}`) {
        return { handled: true, text: `⚠️ Para borrarlo escribe exacto: *sí, borra !${pending.name}* (o *no* para cancelar).` };
      }
    }
    clearPending(userId);
    if (confirmWord === "no") {
      return { handled: true, text: "❄ Cancelado, no hice nada." };
    }
    // "sí": ejecutar lo guardado, con el contexto ORIGINAL (menciones, citado).
    const pctx = pending.ctx || ctx;
    if (pending.kind === "confirm") {
      const results = [];
      for (const act of pending.actions) {
        const r = await executeCommandAsUser(pctx, act.cmd, act.args);
        results.push({ cmd: act.cmd, ok: r.ok });
        if (!r.ok && r.message) {
          try { await sock.sendMessage(from, { text: "❄ " + r.message }, { quoted: msg }); } catch (_) {}
        }
      }
      return { handled: true, action: { action: "confirmed", cmd: pending.actions.map((a) => a.cmd).join("+") }, result: { ok: results.every((r) => r.ok), commands: results } };
    }
    if (pending.kind === "plugin") {
      const pb = require("./pluginBuilder");
      const saved = pb.savePlugin(pending.name, pending.code, { spec: pending.spec || "", primaryOwnerOnly: /solo\s+(yo|jinn)\b/i.test(pending.spec || "") });
      if (!saved.ok) return { handled: true, text: "❄ No se pudo guardar el plugin: " + saved.error };
      return { handled: true, text: `✅ Plugin guardado: *!${saved.name}* (${saved.file})${saved.overwritten ? " — sobrescribió la versión anterior (copia en plugins/.backups/)" : ""}\nYa puedes usarlo, sin reiniciar. Si algo sale mal, dime "deshaz el último cambio".` };
    }
    // v2.6.98 · Modificación de un plugin del núcleo (plugins/*.js).
    if (pending.kind === "plugin-file") {
      const pb = require("./pluginBuilder");
      const saved = pb.savePluginFile(pending.file, pending.code, pending.name);
      if (!saved.ok) return { handled: true, text: "❄ No se pudo guardar el plugin: " + saved.error };
      return { handled: true, text: `✅ *!${saved.name}* actualizado en plugins/${saved.file} (copia en plugins/.backups/).\nYa puedes usarlo. Si algo sale mal, dime "deshaz el último cambio".` };
    }
    // v2.6.98 · Modificación de un comando del switch de main.js.
    if (pending.kind === "edit-switch") {
      const pb = require("./pluginBuilder");
      const done = pb.replaceSwitchCase(pending.name, pending.code);
      if (!done.ok) return { handled: true, text: "❄ No se pudo aplicar el cambio: " + done.error };
      return { handled: true, text: `✅ *!${pending.name}* actualizado en main.js (copia en .ai-backup/).\n⚠️ Reinicia el bot para que se aplique. Si algo sale mal, dime "deshaz el último cambio".` };
    }
    if (pending.kind === "delete-plugin") {
      const pb = require("./pluginBuilder");
      const done = pb.deletePlugin(pending.name);
      return { handled: true, text: done.ok ? done.message : "❄ " + done.message };
    }
  }

  // ── v2.6.18 · (P2) Deshacer el último cambio de plugin (solo Jinn) ──
  if (!chatOnly) {
    try {
      const pb = require("./pluginBuilder");
      const req0 = pb.parsePluginRequest(userText);
      if (req0 && req0.kind === "undo") {
        if (isOwner !== true) return { handled: true, text: "🚫 Solo Jinn puede deshacer cambios del bot." };
        const done = pb.undoLastChange();
        return { handled: true, text: done.ok ? done.message : "❄ " + done.message };
      }
    } catch (_) {}
  }

  // ── v2.6.18 · (P3) Jinn corrige a la IA ("no, era !mp4") ──
  if (!chatOnly) {
    const corr = parseCorrectionFull(userText);
    const corrected = corr ? corr.cmd : null;
    const last = _lastAction.get(userId);
    if (corrected && last && Date.now() - last.at < 5 * 60 * 1000 && corrected !== last.cmd) {
      const corrArgs = corr.args || last.args;
      if (isDestructiveCommand(corrected)) {
        setPending(userId, { kind: "confirm", ctx, actions: [{ cmd: corrected, args: corrArgs }] });
        return { handled: true, text: confirmText([{ cmd: corrected, args: corrArgs }], prefix, msg) };
      }
      if (isOwner === true) { try { require("./aiCorrections").record(last.cmd, corrected, last.hint || ""); } catch (_) {} }
      const r = await executeCommandAsUser(ctx, corrected, corrArgs);
      _lastAction.set(userId, { cmd: corrected, args: corrArgs, hint: last.hint, at: Date.now() });
      if (!r.ok && r.message) return { handled: true, text: "❄ Anotado, era !" + corrected + ". Pero falló: " + r.message };
      return { handled: true, action: { action: "corrected", cmd: corrected }, result: r };
    }
  }

  // v2.6.182 · Completar creación en dos turnos: nombre sin spec
  // («se llamará migajeros» → «que responda…») o spec sin nombre.
  if (!chatOnly && pending && (pending.kind === "plugin-spec" || pending.kind === "plugin-name") && !confirmWord) {
    if (isOwner !== true) return { handled: true, text: "🚫 Solo Jinn puede pedir cambios al bot." };
    const pb0 = require("./pluginBuilder");
    const req0 = pb0.parsePluginRequest(userText);
    if (!req0) {
      clearPending(userId);
      const name = pending.kind === "plugin-spec" ? pending.name : pb0.sanitizeName(userText.replace(/^!/, "").trim().split(/\s+/)[0]);
      const spec = pending.kind === "plugin-spec" ? userText.slice(0, 500) : pending.spec;
      if (name && spec) {
        // Re-entrar por el flujo normal con petición completa.
        return runEsdeathAgent({ ...opts, text: `crea el comando !${name} que ${spec}` });
      }
    }
  }

  // ── v2.6.18 · (P4) Crear / modificar / borrar un comando (solo Jinn) ──
  if (!chatOnly) {
    try {
      const pb = require("./pluginBuilder");
      const req = pb.parsePluginRequest(userText);
      if (req && req.kind !== "undo") {
        if (isOwner !== true) return { handled: true, text: "🚫 Solo Jinn puede pedir cambios al bot." };
        if (typeof askFn !== "function" && req.kind !== "delete" && !pb.parseCloneSpec(req.spec) && !pb.parseMeterSpec(req.spec, req.name) && !pb.buildSimpleCode(req.name || "x", req.spec)) {
          return { handled: true, text: "❄ Para crear comandos necesito la IA activa y ahora mismo no está disponible." };
        }
        if (req.kind === "delete") {
          if (!req.name) return { handled: true, text: "❄ ¿Qué comando quieres borrar? Dime el nombre: *borra el comando !nombre*" };
          // v2.6.98 · Comprobar ANTES de pedir confirmación: antes pedía el
          // "sí" y solo entonces decía "no hay ningún plugin generado".
          if (!pb.readPluginCode(req.name)) {
            let coreFile = null;
            try {
              const cat = _catalog();
              if (cat && cat.lookup && cat.lookup(req.name)) coreFile = cat.sourceFile ? cat.sourceFile(req.name) : "main.js";
            } catch (_) {}
            if (coreFile) {
              return { handled: true, text: `❄ *!${req.name}* es un comando del núcleo (${coreFile}) y no se puede borrar desde la IA por seguridad. Puedo modificarlo o crear uno nuevo con otro nombre.` };
            }
            return { handled: true, text: `❄ No existe ningún comando *!${req.name}* (ni generado ni del núcleo). Revisa el nombre con !menu.` };
          }
          setPending(userId, { kind: "delete-plugin", ownerOnly: true, name: req.name, ctx });
          return { handled: true, text: `⚠️ Voy a borrar el comando custom *!${req.name}* y saldrá del menú (se guarda copia en plugins/.backups/). Para confirmar escribe exacto: *sí, borra !${req.name}* — o *no* para cancelar.` };
        }
        // create / modify
        if (!req.name) {
          // v2.6.29 · Antes de preguntar, mirar si la IA misma ya propuso el
          // nombre en el turno anterior ("Podemos añadir el comando !hola")
          // y Jinn solo confirmó. Si hay nombre en el historial, se usa.
          const recovered = recoverPluginRequest(userId);
          if (recovered && recovered.name) {
            req.name = recovered.name;
            if (!req.spec && recovered.spec) req.spec = recovered.spec;
          }
        }
        if (!req.name) {
          // La pregunta repite lo que sí se entendió (el spec), no solo pide el nombre.
          const understood = req.spec ? ` Entendí que quieres un comando que *${req.spec.slice(0, 120)}*.` : "";
          if (req.spec) setPending(userId, { kind: "plugin-name", ownerOnly: true, spec: req.spec, ctx });
          return { handled: true, text: `❄ ¿Cómo se va a llamar el comando?${understood} Dime solo el nombre.` };
        }
        if (!req.spec) {
          const rec = recoverPluginRequest(userId);
          if (rec && rec.spec) req.spec = rec.spec;
          else {
            setPending(userId, { kind: "plugin-spec", ownerOnly: true, name: req.name, ctx });
            return { handled: true, text: `❄ Nombre anotado: *!${req.name}*. ¿Qué debe hacer? Descríbelo en una frase y lo creo de verdad.` };
          }
        }
        if (req.kind === "create") {
          try {
            const cat = _catalog();
            if (cat && cat.lookup && cat.lookup(req.name) && !pb.readPluginCode(req.name)) {
              return { handled: true, text: `❄ *!${req.name}* ya existe y es un comando del núcleo: no lo puedo sobrescribir con uno generado. Elige otro nombre.` };
            } // v2.6.184: si ya es custom, recrearlo lo reemplaza (con copia).
          } catch (_) {}
        }
        // v2.6.187 · Modificar CUALQUIER comando con regla segura:
        // determinista, con copia/rollback, sin reescribir producción.
        // Solo Jinn verificado (ya comprobado arriba). Si el spec no es
        // una regla conocida, sigue el flujo de código con confirmación.
        if (req.kind === "modify") {
          const cr = require("./commandRules");
          const rule = cr.parseRuleSpec(req.spec || "");
          if (rule) {
            let exists = !!pb.readPluginCode(req.name);
            if (!exists) { try { const cat = _catalog(); exists = !!(cat && cat.lookup && cat.lookup(req.name)); } catch (_) {} }
            if (!exists) return { handled: true, text: `❄ No encontré ningún comando *!${req.name}* que modificar. Revisa el nombre con !menu.` };
            const applied = cr.applyRule(req.name, rule);
            if (!applied.ok) return { handled: true, text: "❄ No pude aplicar la regla (quedó como estaba): " + applied.error };
            return { handled: true, text: `✅ Hecho, Jinn: ${applied.text} Ya está aplicado, sin reiniciar.\nSi algo sale mal, dime "quita la regla del comando !${req.name}".` };
          }
        }
        let existingCode = null;
        let coreTarget = null; // { kind: "plugin-file", file } | { kind: "edit-switch" }
        if (req.kind === "modify") {
          existingCode = pb.readPluginCode(req.name);
          if (!existingCode) {
            // v2.6.98 · El comando existe pero es del núcleo: se puede
            // modificar igual — por archivo si es un plugin, o por case si
            // vive en el switch de main.js (con copia y reinicio).
            let entry = null;
            let srcFile = null;
            try {
              const cat = _catalog();
              entry = cat && cat.lookup ? cat.lookup(req.name) : null;
              srcFile = entry && cat.sourceFile ? cat.sourceFile(req.name) : null;
            } catch (_) {}
            if (!entry) return { handled: true, text: `❄ No encontré ningún comando *!${req.name}* que modificar (ni generado ni del núcleo). ¿Quieres crearlo? Dime: *crea el comando !${req.name} que ...*` };
            if (srcFile && srcFile.startsWith("plugins/")) {
              try { existingCode = require("fs").readFileSync(require("path").join(__dirname, "..", srcFile), "utf8"); } catch (_) { existingCode = null; }
              if (!existingCode) return { handled: true, text: `❄ *!${req.name}* vive en ${srcFile} pero no pude leer el archivo.` };
              coreTarget = { kind: "plugin-file", file: srcFile };
            } else {
              try {
                const cat = _catalog();
                existingCode = cat && cat.caseBody ? cat.caseBody(req.name) : null;
              } catch (_) { existingCode = null; }
              if (!existingCode) return { handled: true, text: `❄ *!${req.name}* es un comando del núcleo pero no pude localizar su código en main.js.` };
              coreTarget = { kind: "edit-switch" };
            }
          }
        }
        if (coreTarget && coreTarget.kind === "edit-switch") {
          const draft = await generateCaseDraft({ askFn, userId, isOwner, runtimeContext, name: req.name, spec: req.spec, existingCode });
          if (!draft.ok) return { handled: true, text: "❄ No pude generar el cambio: " + draft.error };
          setPending(userId, { kind: "edit-switch", ownerOnly: true, name: req.name, code: draft.code, ctx });
          const preview = draft.code.length > 1500 ? draft.code.slice(0, 1500) + "\n…(recortado)…" : draft.code;
          return { handled: true, text: `🧩 Cambio para *!${req.name}* (main.js) listo para revisar:\n\`\`\`js\n${preview}\n\`\`\`\n¿Lo aplico? Responde a este mensaje con *sí* o *no*. (Se guarda copia en .ai-backup/ y hay que reiniciar el bot.)` };
        }
        // v2.6.183 · Clon de comando existente: código determinista que
        // delega en el origen real, sin que la IA invente endpoints/datos.
        const cloneSource = pb.parseCloneSpec(req.spec);
        const meter = pb.parseMeterSpec(req.spec, req.name);
        let draft;
        if (meter && !coreTarget) {
          draft = { ok: true, code: pb.buildMeterCode(req.name, meter.label) };
        } else if (cloneSource && !coreTarget) {
          let exists = false;
          try { const cat = _catalog(); exists = !!(cat && cat.lookup && cat.lookup(cloneSource)); } catch (_) {}
          if (!exists) return { handled: true, text: `❄ No existe el comando *!${cloneSource}* para clonarlo. Revisa el nombre con !menu.` };
          draft = { ok: true, code: pb.buildCloneCode(req.name, cloneSource) };
        } else if (!coreTarget && pb.buildSimpleCode(req.name, req.spec)) {
          draft = { ok: true, code: pb.buildSimpleCode(req.name, req.spec) };
        } else {
          draft = await generatePluginDraft({ askFn, userId, isOwner, runtimeContext, name: req.name, spec: req.spec, existingCode });
        }
        if (!draft.ok) return { handled: true, text: "❄ No pude generar el plugin: " + draft.error };
        if (coreTarget && coreTarget.kind === "plugin-file") {
          setPending(userId, { kind: "plugin-file", ownerOnly: true, file: coreTarget.file, name: req.name, code: draft.code, ctx });
          const preview = draft.code.length > 1500 ? draft.code.slice(0, 1500) + "\n…(recortado)…" : draft.code;
          return { handled: true, text: `🧩 Plugin *!${req.name}* (${coreTarget.file}) listo para revisar:\n\`\`\`js\n${preview}\n\`\`\`\n¿Lo guardo? Responde a este mensaje con *sí* o *no*. (Sobrescribe la versión actual; se guarda copia en plugins/.backups/.)` };
        }
        if (req.kind === "create" || (req.kind === "modify" && existingCode && !coreTarget)) {
          // v2.6.182 · Crear = guardar de verdad (persistente en
          // plugins/custom_<nombre>.js, recarga en caliente y sobrevive
          // reinicio). Antes pedía «sí» y si Jinn no confirmaba, la IA
          // decía «queda establecido» pero el comando no existía.
          const saved = pb.savePlugin(req.name, draft.code, { spec: req.spec || "", primaryOwnerOnly: /solo\s+(yo|jinn)\b/i.test(req.spec || "") });
          if (!saved.ok) return { handled: true, text: "❄ No se pudo crear *!" + req.name + "*: " + saved.error };
          // v2.6.188 · Sin reinicio: savePlugin ya hizo hot-reload y verificó carga.
          return { handled: true, text: `✅ Comando creado de verdad: *!${saved.name}* (${saved.file}), cargado y en el menú.\nPruébalo ahora, sin reiniciar.\nSi algo sale mal, dime "deshaz el último cambio".` };
        }
        setPending(userId, { kind: "plugin", ownerOnly: true, name: req.name, code: draft.code, spec: req.spec || "", ctx });
        const preview = draft.code.length > 1500 ? draft.code.slice(0, 1500) + "\n…(recortado)…" : draft.code;
        return { handled: true, text: `🧩 Plugin *!${req.name}* listo para revisar:\n\`\`\`js\n${preview}\n\`\`\`\n¿Lo guardo? Responde a este mensaje con *sí* o *no*. (Sobrescribe la versión actual; se guarda copia en plugins/.backups/.)` };
      }
    } catch (e) {
      if (e && e.__pluginFlow) return { handled: true, text: "❄ " + e.message };
    }
  }

  // ── v2.6.32 · (P4b) Añadir / quitar / listar owners (solo Jinn) ──
  // La IA se negaba en texto ("no puedo modificar la lista de owners")
  // aunque existen manage_owners y !addowner/!delowner/!owners. El parseo
  // determinista lo ejecuta directo, sin depender del modelo.
  if (!chatOnly) {
    const owReq = parseOwnerRequest(userText);
    // v2.6.33 · Si el mensaje trae más órdenes ("añade a X como owner y
    // cierra el grupo"), que el multi lo gestione entero en vez de tragarse
    // el resto (el segmento owner ya se resuelve en _segmentAction).
    const owMulti = owReq ? localMultiActions(userText) : null;
    if (owReq && !(owMulti && owMulti.length >= 2)) {
      if (isOwner !== true) return { handled: true, text: "🚫 Solo Jinn puede cambiar los owners del bot." };
      const owners = require("./owners");
      if (owReq.kind === "list") {
        return { handled: true, text: "❄ " + owners.formatList("!") };
      }
      if (owReq.kind === "add") {
        const number = owReq.number || (owReq.self ? owners.bare(sender) : null);
        if (!number) {
          // v2.6.33 · Pendiente: el número que responda Jinn se asocia a este
          // nombre (antes el flujo de dos turnos estaba roto).
          setPending(userId, { kind: "owner-add", name: owReq.name || "", ctx });
          return { handled: true, text: `❄ ¿Qué número añado como owner${owReq.name ? " para *" + owReq.name + "*" : ""}? Escríbelo con código de país.` };
        }
        const r = owners.addOwner({ number, name: owReq.name || "", addedBy: owners.bare(sender) });
        return { handled: true, text: "❄ " + r.message };
      }
      if (owReq.kind === "remove") {
        if (!owReq.target) return { handled: true, text: "❄ ¿A quién quito de owner? Dame el número o el nombre." };
        const r = owners.removeOwner(owReq.target);
        return { handled: true, text: "❄ " + r.message };
      }
    }
  }

  // 0) Varias órdenes en un mensaje ("dime la hora y cierra el grupo"): se ejecutan en orden.
  if (!chatOnly) {
    const multi = getQuotedTextForChat(msg, userText) ? null : localMultiActions(userText);
    if (multi && multi.length >= 2) {
      // v2.6.18: si alguna es destructiva, confirmar el lote entero antes.
      if (multi.some((a) => isDestructiveCommand(a.cmd))) {
        setPending(userId, { kind: "confirm", ctx, actions: multi.map((a) => ({ cmd: a.cmd, args: a.args })) });
        return { handled: true, text: confirmText(multi, prefix, msg) };
      }
      const done = [];
      for (const act of multi) {
        if (act.say) {
          try { await sock.sendMessage(from, { text: act.say }, { quoted: msg }); } catch (_) {}
        }
        const r = await executeCommandAsUser(ctx, act.cmd, act.args);
        if (!r.ok && r.message) {
          try { await sock.sendMessage(from, { text: "❄ " + r.message }, { quoted: msg }); } catch (_) {}
        }
        done.push({ cmd: act.cmd, args: act.args, ok: r.ok });
        await new Promise((res) => setTimeout(res, 600));
      }
      if (done.length) _lastAction.set(userId, { cmd: done[done.length - 1].cmd, args: done[done.length - 1].args, hint: String(userText).slice(0, 80), at: Date.now() });
      return {
        handled: true,
        action: { action: "multi", cmd: done.map((d) => d.cmd).join("+") },
        result: { ok: done.every((d) => d.ok), commands: done },
      };
    }
  }

  // 1) Heurística local (rápida, sin API) — alta confianza
  const quotedForChat = getQuotedTextForChat(msg, userText);
  let action = quotedForChat || chatOnly
    ? null
    : localCommandAction(userText);
  let actionTrusted = Boolean(action && action.cmd);
  if (action && action.cmd) action.trusted = true;

  // 2) Si parece una acción y no hubo heurística, preguntar a la IA en modo agente
  if (!action && !quotedForChat && !chatOnly && shouldConsultAgent(userText, msg) && typeof askFn === "function") {
    // v2.6.33 · El núcleo compacto y el catálogo corto van PRIMERO: el proveedor
    // recorta el sistema a ~3850 caracteres (900 en algunos) y antes el modelo
    // nunca veía ni el formato TOOL ni las herramientas. La personalidad
    // completa (25k) va al final, en versión corta, porque para ejecutar sobra.
    const { toolsCatalogShort } = require("./aiTools");
    const agentSystem =
      agentCore(isOwner) +
      "\n\n" +
      toolsCatalogShort({ isOwner }) +
      "\n\n" +
      agentRulesCompact(userText) +
      "\n\n" +
      systemPrompt({ ...promptOpts, short: true }) +
      "\n\nCONTEXTO EN VIVO (manda sobre el historial):\n" + compactRuntimeContext(runtimeContext);

    // v2.6.33 · Ampliado: "Perfecto, cierro el grupo", "Entendido, lo hago",
    // "Por supuesto", "Con gusto", "Dale, ya mismo" también son promesas sin
    // ejecutar (antes no disparaban el reintento). Y un verbo de ejecución en
    // primera persona en texto corto ("cierro el grupo", "lo busco ahora").
    const CLAIM_RE =
      /^\W*(?:❄\W*)?(?:reproduciendo|buscando|enviando|descargando|ejecutando|procesando|poniendo|mandando|un momento|ya lo|ahora mismo|enseguida|listo|claro|de acuerdo|voy a|lo hago|hecho|perfecto|entendido|por supuesto|con gusto|dale|ya mismo|de una|hagamos|voy|con mucho gusto)/i;
    const CLAIM_VERB_RE = /\b(?:cierro|lo hago|lo busco|lo pongo|lo ejecuto|lo reviso|lo verifico|lo agrego|lo quito|lo cierro|lo abro|lo mando|lo envio|lo descargo|en camino|ya voy)\b/i;

    // Ejecuta marcadores TOOL (permisos comprobados en aiTools).
    // Devuelve null (no había marcadores), { observe, summary } (hay resultados que la IA debe leer)
    // o { result } (acción terminada).
    const runMarkers = async (raw) => {
      const parsed = parseToolCalls(raw);
      // v2.6.27 · Si la IA emitió marcadores con JSON roto, no se ignora en
      // silencio: se le devuelve el error para que los re-emita bien.
      if (!parsed.calls.length) {
        if (parsed.malformed > 0) {
          return {
            observe: true,
            summary:
              `ERROR: emitiste ${parsed.malformed} marcador(es) TOOL con JSON inválido y no se ejecutó nada. ` +
              "Re-emítelos con JSON válido entre <<<TOOL{...}>>> (comillas dobles, sin comas finales, llaves cerradas).",
          };
        }
        return null;
      }
      // v2.6.18: la IA pidió ejecutar algo destructivo → confirmar antes.
      const destCalls = parsed.calls.filter((c) => c && c.name === "run_command" && isDestructiveCommand(c.args && c.args.cmd));
      if (destCalls.length) {
        // v2.6.33 · Antes las llamadas NO destructivas de la misma tanda se
        // descartaban en silencio (ej. [close, kick] → el close desaparecía).
        // Se ejecutan primero; solo las destructivas quedan pendientes.
        const safeCalls = parsed.calls.filter((c) => !(c && c.name === "run_command" && isDestructiveCommand(c.args && c.args.cmd)));
        if (safeCalls.length) {
          try { await runTools({ ...ctx, isOwner, userText, prefix: prefix || "!" }, safeCalls); } catch (_) {}
        }
        setPending(userId, { kind: "confirm", ctx, actions: destCalls.map((c) => ({ cmd: String(c.args.cmd).toLowerCase().replace(/^!+/, ""), args: c.args.args || "" })) });
        return { result: { handled: true, text: confirmText(destCalls.map((c) => ({ cmd: c.args.cmd, args: c.args.args || "" })), prefix, msg) } };
      }
      let callsToRun = parsed.calls;
      try {
        if (!require("./aiIntentGate").isClearExecute(userText)) {
          const readOnly = new Set(["find_command","group_members","community_count","bot_config","list_errors"]);
          callsToRun = parsed.calls.filter((c)=>readOnly.has(c.name));
          if (!callsToRun.length) return null;
        }
      } catch (_) {}
      const results = await runTools({ ...ctx, isOwner, userText, prefix: prefix || "!" }, callsToRun);
      // v2.6.33 · Registrar la última acción ejecutada por herramienta para
      // que P3 ("no, era !mp4") funcione también en el camino del agente.
      try {
        const lastRun = [...parsed.calls].reverse().find((c) => c && c.name === "run_command" && c.args && c.args.cmd);
        if (lastRun) {
          const rr = results.find((r) => r.name === "run_command" && r.ok);
          if (rr) _lastAction.set(userId, { cmd: String(lastRun.args.cmd).toLowerCase().replace(/^!+/, ""), args: lastRun.args.args || "", hint: String(userText).slice(0, 80), at: Date.now() });
        }
      } catch (_) {}
      const lines = results.map(
        (r) => "- " + r.name + ": " + (r.denied ? "DENEGADO · " : r.ok ? "ok · " : "ERROR · ") + String(r.message || "").slice(0, 1500)
      );
      // v2.6.33 · Realimentar también los observables FALLIDOS: antes solo los
      // exitosos volvían al modelo, así que un test_command fallido terminaba
      // el agente con una nota cruda al chat y el ciclo "probar → arreglar"
      // nunca se ejecutaba. Tope por resultado 600→1500 (list_errors se
      // truncaba a 2-3 errores); el resumen total se capa a 3000.
      if (results.some((r) => r.observe)) return { observe: true, summary: lines.join("\n").slice(0, 3000) };

      // v2.6.27 · Las palabras de la IA antes del marcador sí se envían
      // (antes se perdían si pasaban de 400 caracteres).
      if (parsed.visible) {
        try { await sock.sendMessage(from, { text: parsed.visible.slice(0, 3800) }, { quoted: msg }); } catch (_) {}
      }
      const denied = results.filter((r) => r.denied);
      const failed = results.filter((r) => !r.ok && !r.denied);
      const notes = [];
      if (denied.length) notes.push("🔒 " + denied.map((r) => r.name).join(", ") + ": " + denied[0].message);
      if (failed.length) notes.push(failed.map((r) => "⚠️ " + r.name + ": " + r.message).join("\n"));
      if (notes.length) {
        try { await sock.sendMessage(from, { text: "❄ " + notes.join("\n") }, { quoted: msg }); } catch (_) {}
      }
      return { result: { handled: true, action: { action: "tools", cmd: "tools" }, tools: results } };
    };

    let lastAiError = null;
    const askAgent = async (system, extra = "") => {
      try {
        return await askFn(userId, userText + extra, {
          isOwner,
          runtimeContext,
          systemOverride: system,
          agentMode: true,
          agentHints: shortHints(userText),
        });
      } catch (err) {
        lastAiError = err;
        try { console.warn("[aiAgent] askFn falló en modo agente:", err?.message || err); } catch (_) {}
        return "";
      }
    };

    // Bucle de herramientas: la IA puede consultar (find_command, group_members…) y luego actuar.
    let aiRaw = "";
    let extra = "";
    let done = null;
    for (let round = 0; round < 4; round++) {
      aiRaw = await askAgent(agentSystem, extra);
      const r = await runMarkers(aiRaw);
      if (!r) break;
      if (r.result) return r.result;
      extra =
        "\n\n[RESULTADOS DE TUS HERRAMIENTAS — úsalos para continuar; no repitas lo ya hecho]\n" +
        r.summary +
        "\n[Fin] Ahora emite las herramientas finales con <<<TOOL{...}>>> o responde al usuario.";
      aiRaw = "";
    }

    // 2b) JSON simple / comando mencionado en la explicación
    action = parseActionFromAi(aiRaw);
    if (!action && aiRaw) action = extractCommandFromExplanation(aiRaw, userText);

    // 2c) La IA "cuenta" que hace algo (Reproduciendo…) pero no emitió nada: reintento estricto
    const claims = !action && aiRaw && String(aiRaw).length < 240 && (CLAIM_RE.test(String(aiRaw)) || CLAIM_VERB_RE.test(String(aiRaw)));
    // v2.6.163: si la IA (Alyacore) está caída, no se quema otro reintento
    // estricto contra el mismo servidor: acción local si existe, o aviso claro.
    if (!aiRaw && !action && lastAiError) {
      const fb = localFallbackAction(userText, msg);
      if (fb.action) action = fb.action;
      else if (fb.text) return { handled: true, text: fb.text };
      else return { handled: true, text: lastAiError.userMessage || "❄ Mi IA está caída o no responde ahora mismo. Prueba de nuevo en unos minutos o usa un comando directo (*" + (prefix || "!") + "menu*)." };
    }
    if (claims || (!aiRaw && !action)) {
      const strict =
        agentCore(isOwner) +
        "\n\n" + toolsCatalogShort({ isOwner }) +
        "\n\n" + agentRulesCompact(userText) +
        "\n\nCONTEXTO EN VIVO:\n" + compactRuntimeContext(runtimeContext) +
        "\n\nRESPONDE AHORA SOLO CON EL/LOS MARCADORES <<<TOOL{...}>>> que ejecutan lo que pidió el usuario. NADA de texto.";
      const retryRaw = await askAgent(strict);
      const doneR = await runMarkers(retryRaw);
      if (doneR && doneR.result) return doneR.result;
      action = parseActionFromAi(retryRaw) || extractCommandFromExplanation(retryRaw, userText);
      if (!action) {
        const fb = localFallbackAction(userText, msg);
        if (fb.action) {
          action = fb.action;
        } else if (fb.text) {
          return { handled: true, text: fb.text };
        }
      }
      if (!action) {
        return {
          handled: true,
          text:
            "❄ No logré convertir eso en una acción clara. Puedes:\n" +
            "• Escribir el comando directo (ej: *" + (prefix || "!") + "play despacito*)\n" +
            "• Ver *" + (prefix || "!") + "menu* o *" + (prefix || "!") + "menu cats*\n" +
            "• Reformular con más detalle (qué quieres que haga exactamente).",
        };
      }
    }

    // Texto normal (charla/explicación) sin acción
    if (!action && aiRaw && !/"action"\s*:|"cmd"\s*:/.test(String(aiRaw))) {
      // v2.6.204 · limpieza unificada (TOOL, markdown, fugas de system)
      return { handled: true, text: cleanChatReply(String(aiRaw)) };
    }
  }

  // 3) Ejecutar acción (con verificación anti-comando-equivocado)
  if (action && action.cmd) {
    if (!action.trusted && !actionTrusted) {
      try {
        const v = verifyCommandIntent(userText, action.cmd, {
          prefix: prefix || "!",
          args: action.args,
        });
        if (!v.ok) {
          return { handled: true, text: v.clarify || "❄ No estoy segura de qué comando quieres. Reformula o usa !menu." };
        }
        if (v.cmd && v.cmd !== action.cmd) {
          action = { ...action, cmd: v.cmd, args: v.args != null ? v.args : action.args, corrected: true };
        }
      } catch (_) {}
    }
    // v2.6.18: acción destructiva inferida → confirmar antes de ejecutar.
    if (isDestructiveCommand(action.cmd)) {
      setPending(userId, { kind: "confirm", ctx, actions: [{ cmd: action.cmd, args: action.args }] });
      return { handled: true, text: confirmText([{ cmd: action.cmd, args: action.args }], prefix, msg) };
    }
    if (action.say) {
      try {
        await sock.sendMessage(from, { text: action.say }, { quoted: msg });
      } catch (_) {}
    }
    let result = await executeCommandAsUser(ctx, action.cmd, action.args);
    // v2.6.18: si falló porque el comando no existe, un reintento con el
    // más parecido a lo pedido (y se aprende la corrección).
    if (isOwner !== true && !result.ok && /No existe el comando/i.test(result.message || "")) { // v2.6.162: a Jinn no se le sustituye el comando por otro
      try {
        const cat = _catalog();
        const alt = cat
          ? cat.search(userText, 3).map((h) => h.entry.name).find((n) => n !== action.cmd)
          : null;
        if (alt) {
          const r2 = await executeCommandAsUser(ctx, alt, action.args);
          if (r2.ok) {
            try { require("./aiCorrections").record(action.cmd, alt, userText); } catch (_) {}
            result = r2;
            action = { ...action, cmd: alt, corrected: true };
          }
        }
      } catch (_) {}
    }
    _lastAction.set(userId, { cmd: action.cmd, args: action.args, hint: String(userText).slice(0, 80), at: Date.now() });
    if (!result.ok && result.message) {
      try {
        await sock.sendMessage(from, { text: "❄ " + result.message }, { quoted: msg });
      } catch (_) {}
    }
    return { handled: true, action, result };
  }

  // 4) Chat normal
  if (typeof askFn === "function") {
    try {
      const chatText = quotedForChat
        ? userText + "\n\n[Mensaje citado" + (quotedForChat.author ? " de otra persona" : "") + ": «" + quotedForChat.text + "»]\nResponde al usuario sobre ese mensaje citado, en tu estilo, sin ejecutar comandos."
        : userText;
      const answer = await askFn(userId, chatText, {
        isOwner,
        runtimeContext,
        catalogContext: kbCtx.full,
        shortCatalogContext: kbCtx.short,
      });
      const out = String(answer || "").trim();
      if (out) return { handled: true, text: out };

      // Respuesta vacía → mensaje de fallback
      return {
        handled: true,
        text: "❄ No obtuve respuesta de la IA ahora mismo. Prueba de nuevo en unos segundos o usa un comando directo (!menu).",
      };
    } catch (err) {
      try { console.warn("[aiAgent] IA de chat falló:", err?.message || err); } catch (_) {}
      return {
        handled: true,
        text: err?.userMessage || ("❄ Mi IA está caída o no responde ahora mismo. Prueba de nuevo en unos minutos o usa un comando directo (*" + (prefix || "!") + "menu*)."),
      };
    }
  }

  return {
    handled: true,
    text: "❄ Mi IA está caída o no responde ahora mismo. Prueba de nuevo en unos minutos o usa un comando directo (*" + (prefix || "!") + "menu*).",
  };
}

module.exports = {
  shouldConsultAgent,
  directCommandAction,
  AGENT_RULES,
  ownerInstructions,
  BLOCKED_CMDS,
  AGENT_INSTRUCTIONS,
  runEsdeathAgent,
  buildRuntimeContext,
  catalogContextFor,
  heuristicAction,
  parseActionFromAi,
  verifyCommandIntent,
  executeCommandAsUser,
  commandTimeoutMs,
  looksLikeActionRequest,
  // Solo para pruebas (tests/ai-routing.test.js)
  __test: { localMultiActions, localCommandAction, classifyIntent: require("./aiIntentGate").classifyIntent, isInfoQuestion, isChatStatement, embeddedCommandAction, localFallbackAction, extractCommandFromExplanation, getQuotedTextForChat, naturalIntent, catalogContextFor, isDestructiveCommand, matchConfirmation, parseCorrection, parseCorrectionFull, agentCore, agentRulesCompact, compactRuntimeContext, confirmText, formatExactActions, recoverPluginRequest, parseOwnerRequest, AGENT_CORE },
};
