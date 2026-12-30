/**
 * lib/commandTester.js — probar comandos en seco (v2.6.24, sin red).
 *
 * Para qué: que la IA pueda COMPROBAR si un comando funciona cuando se lo
 * piden ("revisa si Ping funciona"), en vez de decir que no puede
 * probarlo. También lo usa el comando directo !probar.
 *
 * Cómo: ejecuta el comando con un "sock de captura" — un proxy del socket
 * real que:
 *   - intercepta sendMessage: guarda lo que el comando habría enviado
 *     (texto, imagen, audio, reacción…) SIN mandarlo a WhatsApp,
 *   - bloquea los métodos que mutan el grupo (expulsar, cambiar nombre…):
 *     los registra como "acción intentada" sin ejecutarlos,
 *   - deja pasar las lecturas (groupMetadata, foto de perfil…).
 * Al final devuelve un informe: existe, funcionó, qué respondió, cuánto
 * tardó, o el error exacto.
 *
 * OJO (v2.6.24): main.js TRAGA los errores de los comandos y los manda
 * como mensaje normal ("Ocurrió un error al ejecutar…" / "Error en el
 * plugin: …"). El probador detecta esos mensajes y marca la prueba como
 * FALLIDA, con el detalle y una pista de diagnóstico; si no, diría que
 * "funciona" cuando en realidad explotó.
 *
 * Comandos que mueven dinero o ítems (economía, tienda, gacha) NO se
 * ejecutan en seco: se deniegan con un mensaje claro, porque la prueba
 * les daría recompensas de verdad.
 */

const DRY_RUN_DENYLIST = new Set([
  "work", "daily", "weekly", "monthly", "crime", "rob", "robar",
  "apostar", "bet", "slots", "slot", "blackjack", "bj", "coinflip", "flip",
  "buy", "comprar", "sell", "vender", "pay", "pagar", "transfer", "transferir",
  "rw", "roll", "tirar", "gacha", "claim", "reclamar", "redeem", "canjear",
  "regalar", "gift", "dar", "deposit", "depositar", "withdraw", "retirar",
  "abrirsobre", "sobre",
]);

// Métodos del socket que cambian algo fuera del chat: se bloquean y se registran.
const BLOCKED_SOCK_METHODS = new Set([
  "groupParticipantsUpdate",
  "groupSettingUpdate",
  "groupUpdateSubject",
  "groupUpdateDescription",
  "updateProfilePicture",
  "removeProfilePicture",
  "chatModify",
  "groupAcceptInvite",
  "groupLeave",
  "groupRevokeInvite",
]);

const PREVIEW_MAX = 200;
const FULL_MAX = 800;

/** Mensajes que en realidad son un fallo del comando (main.js traga el error y lo manda como texto).
 * v2.6.33 · Ampliados con los fallos propios más frecuentes ("no se pudo…",
 * "no encontré…", "sin resultados…"): antes un comando que respondía eso se
 * marcaba como "✅ funciona". */
const FAILURE_PATTERNS = [
  { re: /ocurri[oó] un error al ejecutar/i, kind: "switch" },
  { re: /error en el plugin:/i, kind: "plugin" },
  { re: /comando desconocido/i, kind: "unknown" },
  { re: /no est[aá] instalado/i, kind: "missing-module" },
  { re: /no pude conectar con/i, kind: "connect" },
  { re: /no se pudo (descargar|obtener|enviar|procesar|completar|realizar|conectar)/i, kind: "failed" },
  { re: /no (encontr[eé]|hay) (resultados|nada|ning[uú]n)/i, kind: "no-results" },
  { re: /sin resultados/i, kind: "no-results" },
  { re: /(fall[oó]|fallo) al (descargar|obtener|enviar|procesar|buscar)/i, kind: "failed" },
  { re: /int[eé]ntalo (de nuevo|m[aá]s tarde)/i, kind: "failed" },
  { re: /error (al|en) (descargar|obtener|buscar|procesar|enviar)/i, kind: "failed" },
];

/** Clasifica un error en una pista corta para el diagnóstico de la IA. */
function diagnoseHint(error) {
  const e = String(error || "");
  if (/cannot find module|no est[aá] instalado|module_not_found/i.test(e)) {
    return "falta un módulo npm: hay que instalarlo en el panel y reiniciar el bot";
  }
  if (/sin saldo|429|rate.?limit|quota|insufficient/i.test(e)) {
    return "la API se quedó sin saldo o con límite de peticiones";
  }
  if (/sin respuesta|fetch failed|econnrefused|enotfound|etimedout|timeout|network|api.*(ca[ií]da|no responde)/i.test(e)) {
    return "la API no responde (caída, sin red o sin clave)";
  }
  if (/401|403|unauthorized|forbidden|clave.*(inv[aá]lida|incorrecta)|invalid.*key/i.test(e)) {
    return "permisos o clave inválida de la API";
  }
  if (/typeerror|referenceerror|syntaxerror|is not a function|cannot read propert|cannot set propert/i.test(e)) {
    return "error de código (bug) en el comando";
  }
  if (/permiso|no tienes permiso|solo (owner|admin)/i.test(e)) {
    return "falta de permisos para ejecutar el comando";
  }
  return "revisar el código del comando";
}

/** Busca en las salidas capturadas un mensaje que en realidad es un fallo. */
function detectFailureOutput(outputs) {
  for (const o of outputs || []) {
    const text = String(o.full || o.preview || "");
    for (const p of FAILURE_PATTERNS) {
      if (!p.re.test(text)) continue;
      let error = text;
      if (p.kind === "switch") {
        const m = text.match(/detalle t[eé]cnico:\s*([\s\S]*)/i);
        error = m ? m[1].trim() : text;
      } else if (p.kind === "plugin") {
        const m = text.match(/error en el plugin:\s*([\s\S]*)/i);
        error = m ? m[1].trim() : text;
      }
      return { error: String(error).slice(0, 500), kind: p.kind };
    }
  }
  return null;
}

function previewArgs(args) {
  try {
    return String(JSON.stringify(args) || "").slice(0, PREVIEW_MAX);
  } catch {
    return "";
  }
}

/** Resume lo que el comando intentó enviar (sin el contenido pesado). */
function describeContent(jid, content = {}) {
  let kind = "mensaje";
  let preview = "";
  if (content.text) {
    kind = "texto";
    preview = content.text;
  } else if (content.react) {
    kind = "reacción";
    preview = String(content.react.text || "");
  } else if (content.poll) {
    kind = "encuesta";
    preview = String(content.poll.name || content.poll.question || "");
  } else if (content.delete) {
    kind = "borrado";
    preview = "borrar un mensaje";
  } else if (content.contacts) {
    kind = "contacto";
    preview = "";
  } else if (content.caption || content.image || content.video || content.audio || content.sticker || content.document) {
    kind = content.image ? "imagen" : content.video ? "video" : content.audio ? "audio" : content.sticker ? "sticker" : content.document ? "documento" : "mensaje";
    preview = String(content.caption || "");
  }
  return {
    kind,
    preview: String(preview || "").slice(0, PREVIEW_MAX),
    // Texto completo (hasta FULL_MAX) para detectar errores tragados por main.js.
    full: kind === "texto" ? String(content.text || "").slice(0, FULL_MAX) : String(preview || "").slice(0, FULL_MAX),
    to: String(jid || ""),
  };
}

/**
 * Envuelve el socket real: los envíos se capturan, las mutaciones se bloquean.
 * @returns {{ sock, capture: { outputs, blocked, paused } }}
 */
function createCaptureSock(sock) {
  const capture = { outputs: [], blocked: [], paused: false };
  const proxy = new Proxy(sock, {
    get(target, prop, receiver) {
      if (prop === "sendMessage") {
        return async (jid, content = {}, options = {}) => {
          if (!capture.paused) {
            capture.outputs.push(describeContent(jid, content, options));
          }
          const n = capture.outputs.length + capture.blocked.length + 1;
          return { key: { remoteJid: String(jid || ""), id: "test-" + n, fromMe: true } };
        };
      }
      if (typeof prop === "string" && BLOCKED_SOCK_METHODS.has(prop)) {
        return async (...args) => {
          if (!capture.paused) {
            capture.blocked.push({ method: prop, preview: previewArgs(args) });
          }
          return { status: "200" };
        };
      }
      const v = Reflect.get(target, prop, receiver);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
  return { sock: proxy, capture };
}

/** Resumen en español del informe, listo para mandar al chat. */
function buildSummary(r) {
  const p = "!";
  if (r.denied) {
    return (
      `⚠️ *${p}${r.command}* existe, pero no se puede probar en seco porque ` +
      `mueve dinero o ítems (economía, tienda o gacha). Está registrado y su código carga bien; ` +
      `para comprobarlo, úsalo normal con *${p}${r.command}*.`
    );
  }
  if (!r.exists) {
    return (
      `❌ No existe el comando *${p}${r.command}*.` +
      (r.suggestion ? ` ¿Quisiste decir *${p}${r.suggestion}*?` : ` Usa *${p}menu* para ver los disponibles.`)
    );
  }
  if (r.timedOut) {
    return (
      `⏳ *${p}${r.command}* no respondió en ${Math.round((r.timeoutMs || 20000) / 1000)}s. ` +
      `Puede estar lento o esperando algo (por ejemplo, una respuesta del usuario).`
    );
  }
  if (!r.ok) {
    const hint = r.hint || diagnoseHint(r.error);
    const src = r.source ? ` Código: ${r.source}.` : "";
    return `❌ *${p}${r.command}* falló: ${r.error || "error desconocido"}. Pista: ${hint}.${src}`;
  }
  const n = r.outputs.length;
  let what;
  if (n === 0) {
    what = "se ejecutó sin errores y no envió ningún mensaje";
  } else {
    const shown =
      [...r.outputs].reverse().find((o) => o.kind === "texto" && o.preview) ||
      [...r.outputs].reverse().find((o) => o.preview) ||
      r.outputs[0];
    what =
      `respondió con ${n} mensaje${n > 1 ? "s" : ""}` +
      (shown && shown.preview ? ` (${shown.kind}: “${shown.preview}”)` : shown ? ` (${shown.kind})` : "");
  }
  const blocked = r.blocked.length
    ? ` Además intentó ${r.blocked.length} acción${r.blocked.length > 1 ? "es" : ""} de grupo (${r.blocked.map((b) => b.method).join(", ")}), bloqueada${r.blocked.length > 1 ? "s" : ""} en la prueba.`
    : "";
  return `✅ *${p}${r.command}* funciona: ${what} (${r.ms}ms).${blocked}`;
}

/**
 * Ejecuta un comando en seco y devuelve el informe.
 * @param {object} o
 * @param {string} o.command - nombre del comando (sin prefijo)
 * @param {string} [o.args]
 * @param {object} o.sock - socket real (se envuelve en captura)
 * @param {number} [o.timeoutMs=20000]
 * @param {function} o.run - (captureSock) => Promise; ejecuta el comando con ese socket
 * @param {string} [o.suggestion] - sugerencia si el comando no existe
 * @param {string} [o.source] - archivo donde vive el comando (para el diagnóstico)
 */
async function testCommand({ command, args = "", sock, timeoutMs = 20000, run, suggestion, source }) {
  const cmd = String(command || "").toLowerCase().replace(/^!+/, "").trim();
  const started = Date.now();
  const base = { command: cmd, args: String(args || ""), ms: 0, timeoutMs, outputs: [], blocked: [], source: source || null };

  if (!cmd) {
    const r = { ...base, ok: false, exists: false, error: "No indicaste ningún comando." };
    return { ...r, summary: "❌ No indicaste ningún comando." };
  }
  if (DRY_RUN_DENYLIST.has(cmd)) {
    const r = { ...base, ok: false, exists: true, denied: true, error: "Comando con efectos en datos: no se prueba en seco." };
    return { ...r, summary: buildSummary(r) };
  }
  if (typeof run !== "function") {
    const r = { ...base, ok: false, exists: true, error: "Probador no listo (sin ejecutor)." };
    return { ...r, summary: buildSummary(r) };
  }

  const { sock: captureSock, capture } = createCaptureSock(sock);
  let timedOut = false;
  let error = null;
  let errorDetail = null;
  try {
    await Promise.race([
      run(captureSock),
      new Promise((_, rej) =>
        setTimeout(() => {
          timedOut = true;
          rej(new Error("timeout"));
        }, timeoutMs)
      ),
    ]);
  } catch (e) {
    if (!timedOut) {
      error = e;
      // Detalle completo (mensaje + primeras líneas del stack) para diagnosticar.
      const stack = String(e?.stack || e?.message || e).split("\n").slice(0, 6).join("\n");
      errorDetail = stack.slice(0, FULL_MAX);
    }
  }
  const ms = Date.now() - started;

  // v2.6.24 · main.js traga los errores y los manda como mensaje normal:
  // si alguna salida es en realidad un fallo, la prueba NO pasó.
  let failedOutput = null;
  if (!timedOut && !error) {
    failedOutput = detectFailureOutput(capture.outputs);
    if (failedOutput) {
      error = new Error(failedOutput.error);
      errorDetail = String(failedOutput.error).slice(0, FULL_MAX);
    }
  }

  const errText = timedOut ? null : error ? String(error.message || error).slice(0, 300) : null;
  const r = {
    ...base,
    ok: !timedOut && !error,
    exists: true,
    ms,
    timedOut,
    outputs: capture.outputs,
    blocked: capture.blocked,
    error: errText,
    errorDetail,
    hint: errText ? diagnoseHint(errText) : null,
    capture,
    captureSock,
  };
  return { ...r, summary: buildSummary(r) };
}

module.exports = {
  DRY_RUN_DENYLIST,
  BLOCKED_SOCK_METHODS,
  createCaptureSock,
  describeContent,
  buildSummary,
  testCommand,
  detectFailureOutput,
  diagnoseHint,
};
