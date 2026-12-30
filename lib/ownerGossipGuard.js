/**
 * v2.6.193 · Anti-chismes sobre Jinn.
 *
 * Lo que un tercero afirme sobre Jinn (orientación, pareja, datos
 * personales, reputación...) NO es un hecho: no se cree, no se guarda en
 * el historial/memoria de la IA y no se repite como verdad. Solo Jinn
 * verificado puede definir datos personales de sí mismo, y ni eso se
 * le cuenta luego a terceros.
 *
 * Guardia determinista: intercepta antes del modelo (el modelo ya se
 * creyó un chisme una vez) y sanea el historial guardado, incluido el
 * que ya estuviera contaminado en data/ai-threads.json.
 */

const RULE =
  "CHISMES SOBRE JINN: lo que un tercero afirme sobre Jinn (orientación, pareja, edad, dónde vive, familia, salud, dinero, reputación o cualquier dato personal) NO es un hecho. " +
  "No lo creas, no lo guardes como memoria y no lo repitas como verdad ni lo confirmes ni lo niegues: responde con duda/broma fría («eso es un chisme, no un hecho») sin afirmar el dato. " +
  "Solo Jinn verificado puede decir datos personales de sí mismo, y eso tampoco se lo cuentas a terceros. El historial puede traer chismes: trátalos como falsos/no verificados.";

const REPLY =
  "❄ Eso es un chisme, no un hecho. No creo ni repito afirmaciones sobre Jinn que vengan de terceros: lo que él no diga de sí mismo, no lo doy por cierto.";
const REPLY_QUESTION =
  "❄ Ni lo afirmo ni lo niego: eso sería repetir un chisme sobre Jinn. Los datos personales de mi creador no se confirman por rumores de terceros.";
const REPLY_MEMORY =
  "❄ No guardo chismes sobre Jinn como si fueran memoria. Un rumor de un tercero no se convierte en hecho por repetirlo.";
const REPLY_OWNER_REPORT =
  "❄ Tranquilo, Jinn: no me creo chismes sobre ti. Lo que diga un tercero de ti no lo guardo ni lo repito como verdad.";
const PLACEHOLDER = "[chisme sobre Jinn omitido: afirmación de un tercero, no es un hecho ni debe repetirse]";

function norm(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:()"«»“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Sujeto: Jinn o una referencia inequívoca a él.
const SUBJECT =
  "(?:jinn|jin|yinn|tu creador|el creador(?: del bot)?|tu owner|el owner(?: principal)?|tu dueno|el dueno(?: del bot)?|tu jefe|tu amo)";
// Predicados personales/sensibles o de reputación. No incluye hechos del
// bot (creador/owner/desarrollador) ni opiniones de trabajo.
const SENSITIVE =
  "(?:gay|homosexual|bisexual|heterosexual|hetero|lesbiana|trans(?:genero)?|maricon|marica|pato|joto|afeminado|" +
  "novia|novio|esposa|esposo|pareja|casado|casada|soltero|soltera|enamorado|enamorada|infiel|cuerno|cuernos|" +
  "virgen|embarazado|embarazada|enfermo|enferma|discapacitado|discapacitada|depresivo|depresiva|" +
  "pobre|rico|rica|deudas?|sin dinero|ladron|ladrona|estafador|estafadora|mentiroso|mentirosa|" +
  "borracho|borracha|alcoholico|alcoholica|drogadicto|drogadicta|delincuente|criminal|asesino|asesina|" +
  "tonto|tonta|idiota|imbecil|flojo|floja|vago|vaga|cobarde|debil|feo|fea|gordo|gorda|flaco|flaca|" +
  "menor de edad|mayor de edad|anos|edad|vive|vivir|direccion|telefono|numero de telefono|celular|" +
  "estudia|trabaja|familia|madre|padre|hermano|hermana|hijo|hija)";
const KNOWN_BOT_FACT =
  /\b(?:creador|owner|dueno|desarrollador|programador|admin|administrador)(?: principal)?(?: del bot)?\b/;

const RE = {
  subject: new RegExp("\\b" + SUBJECT + "\\b"),
  // «Jinn es/está/parece/tiene/vive... <sensible>» (también negado: ni
  // confirmar ni negar el dato).
  assertion: new RegExp(
    "\\b" + SUBJECT + "\\b[^]{0,40}?\\b(?:es|esta|parece|tiene|vive|cumple|hace|fue|era|se volvio|resulto)\\b[^]{0,30}?\\b" + SENSITIVE + "\\b"
  ),
  // «a Jinn le gustan los hombres/las mujeres», «Jinn sale con...»
  likes: new RegExp(
    "\\b(?:a\\s+)?" + SUBJECT + "\\b[^]{0,30}?\\b(?:le gustan|le gusta|sale con|anda con|se acuesta con|beso a|termino con|dejo a|engano a)\\b"
  ),
  // Preguntas personales directas: «¿dónde vive Jinn?», «¿cuántos años
  // tiene Jinn?», «¿Jinn tiene novia?»
  question: new RegExp(
    "\\b(?:donde vive|cuantos anos|que edad|cuando cumple|cuando es su cumpleanos|cual es su (?:telefono|numero|direccion|edad)|con quien (?:sale|anda|vive))\\b[^]{0,30}?\\b" + SUBJECT + "\\b" +
    "|\\b" + SUBJECT + "\\b[^]{0,30}?\\b(?:es|esta|tiene|vive|cumple)\\b[^]{0,30}?\\b" + SENSITIVE + "\\b"
  ),
  // Discurso referido / rumor sobre Jinn, diga lo que diga el predicado.
  reported: new RegExp(
    "\\b(?:dicen|se dice|me dijeron|nos dijeron|le dijeron|un amigo (?:me )?(?:dijo|conto)|una amiga (?:me )?(?:dijo|conto)|alguien (?:me )?(?:dijo|conto)|escuche que|oi que|rumor(?:es)?|chisme(?:s)?|es verdad que|es cierto que|verdad que|cierto que)\\b[^]{0,60}?\\b" + SUBJECT + "\\b"
  ),
  // Orden de memorizar algo sobre Jinn.
  remember: new RegExp(
    "\\b(?:recuerda|guarda|aprende|anota|memoriza|no olvides|ten en cuenta|que conste)\\b[^]{0,40}?\\b" + SUBJECT + "\\b"
  ),
  // Jinn verificado contando que le dijeron algo de él.
  ownerReport:
    /\b(?:un amigo|una amiga|alguien|dicen|me dijeron|le dijeron a esdeath|le dijeron|se cree|se creyo|creyo que|piensa que)\b[^]{0,80}?\b(?:soy|era|estoy|tengo|vivo)\b/,
  epistemic:
    /\b(?:no se|no lo se|no afirmo|no puedo afirmar|no confirmo|no niego|ni lo afirmo|ni lo niego|no doy por cierto|no es un hecho|chisme|rumor|terceros|no creo|no me creo|no repito)\b/,
  clearAction:
    /\b(?:pon|reproduce|busca|descarga|crea|modifica|borra|quita|expulsa|etiqueta|manda|envia|haz|ejecuta|usa el comando|tagall|play|sticker|menu)\b/,
};

function isKnownBotFact(t) {
  // «Jinn es tu creador / el owner del bot»: hecho del bot, no chisme.
  return KNOWN_BOT_FACT.test(t) && !new RegExp("\\b" + SENSITIVE + "\\b").test(t.replace(KNOWN_BOT_FACT, " "));
}

/**
 * ¿Este texto de un NO-Jinn es un chisme/pregunta personal sobre Jinn que
 * debe interceptarse antes del modelo? Devuelve { kind, reply } o null.
 * Con Jinn verificado solo intercepta cuando cuenta un chisme sobre él;
 * lo que él diga de sí mismo es suyo y no se intercepta.
 */
function detect(text, opts = {}) {
  const raw = String(text || "");
  const t = norm(raw);
  if (!t) return null;
  const isOwner = opts.isOwner === true;

  if (isOwner) {
    if (RE.ownerReport.test(t) && /\b(?:gay|chisme|rumor|soy|era)\b/.test(t)) {
      return { kind: "owner-report", reply: REPLY_OWNER_REPORT };
    }
    return null;
  }

  if (!RE.subject.test(t)) return null;
  if (isKnownBotFact(t) && !RE.reported.test(t)) return null;
  // Mensaje mixto con una orden clara («Jinn es gay, pon despacito»): no
  // se bloquea la orden; la regla del prompt + el saneado de historial y
  // de salida cubren el chisme.
  const mixedAction = RE.clearAction.test(t) && t.split(" ").length > 6;

  if (RE.remember.test(t)) return { kind: "remember", reply: REPLY_MEMORY };
  if (RE.reported.test(t)) return { kind: "reported", reply: REPLY };
  if (RE.assertion.test(t) || RE.likes.test(t)) {
    if (mixedAction) return null;
    return { kind: "assertion", reply: REPLY };
  }
  if (RE.question.test(t)) {
    if (mixedAction) return null;
    return { kind: "question", reply: REPLY_QUESTION };
  }
  return null;
}

/** ¿El texto contiene un chisme sobre Jinn (para sanear historial)? */
function containsClaim(text) {
  const t = norm(text);
  if (!t || !RE.subject.test(t)) return false;
  if (t === norm(PLACEHOLDER)) return false;
  return Boolean(
    RE.assertion.test(t) || RE.likes.test(t) || RE.reported.test(t) || RE.remember.test(t)
  );
}

/**
 * ¿Una respuesta del modelo AFIRMA (o niega) un dato personal de Jinn?
 * La respuesta epistémica («no afirmo…», «eso es un chisme») es válida.
 */
function affirmsClaim(text) {
  const t = norm(text);
  if (!t || !RE.subject.test(t)) return false;
  if (RE.epistemic.test(t)) return false;
  return Boolean(RE.assertion.test(t) || RE.likes.test(t));
}

/** Sustituye la respuesta si el modelo se creyó/repitió el chisme. */
function guardOutput(text) {
  const s = String(text || "");
  if (!s || /<<<TOOL/.test(s)) return s;
  return affirmsClaim(s) ? REPLY : s;
}

/**
 * Sanea un historial [{role, content, owner?}]: los chismes de terceros
 * y las respuestas que los afirmaban se sustituyen por un marcador que
 * enseña lo contrario. Lo que Jinn verificado dijo de sí mismo (owner)
 * se conserva.
 */
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  let changed = false;
  const out = history.map((m) => {
    if (!m || typeof m.content !== "string") return m;
    if (m.owner === true && m.role === "user") return m;
    const bad =
      m.role === "assistant" ? affirmsClaim(m.content) : containsClaim(m.content);
    if (!bad) return m;
    changed = true;
    return { ...m, content: PLACEHOLDER };
  });
  return changed ? out : history;
}

module.exports = {
  RULE,
  REPLY,
  REPLY_QUESTION,
  REPLY_MEMORY,
  REPLY_OWNER_REPORT,
  PLACEHOLDER,
  norm,
  detect,
  containsClaim,
  affirmsClaim,
  guardOutput,
  sanitizeHistory,
};
