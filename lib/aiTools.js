/**
 * lib/aiTools.js
 * Herramientas que la IA puede usar (inspirado en Ellen v5).
 *
 * La IA responde con marcadores, uno o varios (máx. 8):
 *   <<<TOOL{"name":"run_command","args":{"cmd":"play","args":"Despacito"}}>>>
 *
 * PERMISOS: el nivel se comprueba AQUÍ con el isOwner real del remitente
 * (calculado por main.js), nunca con lo que diga la IA o el usuario.
 *   anyone → cualquiera (los comandos siguen aplicando sus propios permisos)
 *   owner  → solo el owner verificado (isOwner === true)
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { exec } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const MAX_TOOLS = 8;
const TIMEOUT_MS = 25_000;

const TOOL_LEVEL = {
  run_command: "anyone",
  test_command: "anyone",
  list_errors: "owner",
  send_message: "anyone",
  group_meta: "anyone",
  mention: "anyone",
  react: "anyone",
  poll: "anyone",
  get_pfp: "anyone",
  find_command: "anyone",
  group_members: "anyone",
  community_count: "anyone",
  learn_capability: "owner",
  create_order: "owner",
  list_orders: "owner",
  remove_order: "owner",
  group_admin: "admin",
  delete_quoted: "admin",
  group_create: "owner",
  manage_owners: "owner",
  bot_config: "owner",
  read_file: "owner",
  write_file: "owner",
  shell: "owner",
  node_eval: "owner",
};

// ── Seguridad ──────────────────────────────────────────────────────────────
const SHELL_BLOCK =
  /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\*|\.\s*$)|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|\bshutdown\b|\breboot\b|\bhalt\b|>\s*\/dev\/sd|\bchmod\s+-R\s+7?77\s+\//i;
const SECRET_FILE = /(^|\/)(\.env|creds\.json|auth_info[^/]*|config\.js|settings\.js)(\/|$)|node_modules|\.git(\/|$)/i;

function collectSecrets() {
  const out = new Set();
  const SECRETISH = /key|token|secret|pass|api|auth/i;
  // inSecret: el objeto padre ya parece de secretos (ej. settings.apis.*)
  const walk = (o, depth = 0, inSecret = false) => {
    if (!o || depth > 4) return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "string" && v.length >= 8 && (inSecret || SECRETISH.test(k))) out.add(v);
      else if (v && typeof v === "object") walk(v, depth + 1, inSecret || SECRETISH.test(k));
    }
  };
  try { walk(require("../settings")); } catch {}
  try { walk(require("../config")); } catch {}
  return [...out];
}

function scrub(text) {
  let s = String(text == null ? "" : text);
  for (const sec of collectSecrets()) s = s.split(sec).join("[oculto]");
  // v2.6.53 · segunda capa: redacta valores con pinta de clave aunque no
  // estén en settings/config (p. ej. una clave escrita en un plugin o en
  // la salida de un comando). La IA nunca ve un valor de clave.
  return redactSecretAssignments(s);
}

// v2.6.53 — asignación con pinta de secreto:  nombreDeClave = "valor"  o
// "nombreDeClave": "valor". El valor (≥ 8 caracteres) se cambia por
// [oculto]. La guarda inicial evita falsos positivos dentro de otra
// palabra ("monkey" no es "key").
const SECRET_ASSIGN_RE =
  /(^|[^A-Za-z0-9_])((?:api[_-]?key|apikey|secret|password|passwd|token|auth|bearer|session|key)["']?\s*[:=]\s*)(["'`])[^"'`\n]{8,}\3/gi;
function redactSecretAssignments(text) {
  return String(text || "").replace(SECRET_ASSIGN_RE, "$1$2$3[oculto]$3");
}

function safePath(p) {
  const abs = path.resolve(ROOT, String(p || ""));
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return null;
  const rel = path.relative(ROOT, abs).split(path.sep).join("/");
  if (SECRET_FILE.test(rel)) return null;
  return abs;
}

// v2.6.53 — lectura de archivos: main.js pesa ~0.85 MB, así que el tope
// de 2 MB deja margen de sobra y frena lecturas absurdas. .env y sesiones
// siguen vetados también para LEER; config.js/settings.js sí se pueden
// leer (sus valores de claves se redactan en scrub()).
const MAX_READ_BYTES = 2_000_000;
const MAX_READ_LINES = 200;
const READ_BLOCKED =
  /(^|\/)(\.env|creds\.json|auth_info[^/]*)(\/|$)|node_modules|\.git(\/|$)/i;

function safeReadPath(p) {
  const abs = path.resolve(ROOT, String(p || ""));
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return null;
  const rel = path.relative(ROOT, abs).split(path.sep).join("/");
  if (READ_BLOCKED.test(rel)) return null;
  return abs;
}

// ── Parseo de marcadores ───────────────────────────────────────────────────
/** Extrae el objeto JSON con llaves balanceadas (respeta strings y escapes). */
function _extractJsonObject(s, start) {
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) return { end: i + 1, text: s.slice(start, i + 1) };
      }
    }
  }
  return null;
}

/** Intenta parsear el JSON del marcador, reparando errores típicos de la IA. */
function _parseToolJson(text) {
  const tries = [String(text)];
  // 1) comas finales antes de } o ]
  tries.push(String(text).replace(/,\s*([}\]])/g, "$1"));
  // 2) claves sin comillas: {cmd: "x"} → {"cmd": "x"}
  tries.push(String(text).replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3'));
  // 3) comillas simples en vez de dobles (solo si no hay dobles en el texto)
  if (!/"/.test(text)) tries.push(String(text).replace(/'([^'\\]*)'/g, '"$1"'));
  for (const t of tries) {
    try {
      const j = JSON.parse(t);
      if (j && typeof j === "object") return j;
    } catch (_) {}
  }
  return null;
}

function parseToolCalls(text) {
  const raw = String(text || "");
  const calls = [];
  const spans = []; // [inicio, fin] de cada marcador (para quitarlo del texto visible)
  let malformed = 0;
  const re = /<<<\s*TOOL/g;
  let m;
  while ((m = re.exec(raw)) && calls.length < MAX_TOOLS) {
    const braceIdx = raw.indexOf("{", m.index);
    if (braceIdx === -1) { malformed++; break; }
    const obj = _extractJsonObject(raw, braceIdx);
    if (!obj) { malformed++; break; }
    let end = obj.end;
    const close = raw.slice(end).match(/^\s*>>>/);
    if (close) end += close[0].length;
    spans.push([m.index, end]);
    const j = _parseToolJson(obj.text);
    if (j && j.name) calls.push({ name: String(j.name).toLowerCase().trim(), args: j.args || {} });
    else malformed++;
    re.lastIndex = end;
  }
  let visible = raw;
  for (let i = spans.length - 1; i >= 0; i--) visible = visible.slice(0, spans[i][0]) + visible.slice(spans[i][1]);
  return { calls, visible: visible.trim(), malformed };
}

// ── Utilidades ─────────────────────────────────────────────────────────────
async function isGroupAdminInfo(ctx) {
  const info = { isGroup: false, subject: "", desc: "", members: 0, participants: [] };
  if (!ctx.from || !String(ctx.from).endsWith("@g.us")) return info;
  info.isGroup = true;
  try {
    const meta =
      typeof global.__esdeathGetGroupMeta === "function"
        ? await global.__esdeathGetGroupMeta(ctx.sock, ctx.from)
        : await ctx.sock.groupMetadata(ctx.from);
    if (meta) {
      info.subject = meta.subject || "";
      info.desc = meta.desc || "";
      info.participants = Array.isArray(meta.participants) ? meta.participants : [];
      info.members = info.participants.length;
    }
  } catch {}
  return info;
}

const reply = (ctx, text) =>
  ctx.sock.sendMessage(ctx.from, { text: String(text).slice(0, 3800) }, { quoted: ctx.msg });

const codeBlock = (s) => "```\n" + String(s).slice(0, 3500) + "\n```";


// ── Helpers de grupo / administración ──────────────────────────────────────
const bareId = (x) => String(x || "").split(":")[0].split("@")[0].replace(/\D/g, "");

function participantIds(p) {
  return [p.id, p.jid, p.phoneNumber, p.lid, p.pn].filter(Boolean).map(bareId).filter(Boolean);
}
const pIsAdmin = (p) => p.admin === "admin" || p.admin === "superadmin" || p.isAdmin === true || p.isSuperAdmin === true;

/** Estado real de admin del remitente y del bot en el grupo actual. */
async function adminState(ctx) {
  const g = await isGroupAdminInfo(ctx);
  const st = { isGroup: g.isGroup, participants: g.participants, senderAdmin: false, botAdmin: false, meta: g };
  if (!g.isGroup) return st;
  const senderIds = [ctx.sender, ctx.msg?.key?.participant, ctx.msg?.key?.participantPn, ctx.msg?.__senderPn].filter(Boolean).map(bareId);
  const botIds = [ctx.sock?.user?.id, ctx.sock?.user?.lid].filter(Boolean).map(bareId);
  for (const p of g.participants) {
    const ids = participantIds(p);
    if (ids.some((i) => senderIds.includes(i))) st.senderAdmin = pIsAdmin(p) || st.senderAdmin;
    if (ids.some((i) => botIds.includes(i))) st.botAdmin = pIsAdmin(p) || st.botAdmin;
  }
  return st;
}

/** Resuelve objetivos: "quoted", "mentioned", "sender", números o nombres → JIDs válidos en el grupo. */
async function resolveTargets(ctx, targets) {
  const mc = require("./msgContext");
  const ci = mc.getContextInfo(ctx.msg) || {};
  const botIds = [ctx.sock?.user?.id, ctx.sock?.user?.lid].filter(Boolean).map(bareId);
  const out = new Set();
  const g = await isGroupAdminInfo(ctx);
  const byNumber = (d) => {
    const hit = g.participants.find((p) => participantIds(p).includes(d));
    return hit ? hit.id || hit.jid : d + "@s.whatsapp.net";
  };
  for (const t of Array.isArray(targets) ? targets : targets ? [targets] : []) {
    const v = String(t || "").trim().toLowerCase();
    if (v === "quoted" || v === "citado" || v === "reply") { if (ci.participant) out.add(ci.participant); continue; }
    if (v === "mentioned" || v === "mencionado" || v === "mencionados") {
      for (const j of ci.mentionedJid || []) if (!botIds.includes(bareId(j))) out.add(j);
      continue;
    }
    if (v === "sender" || v === "yo") { out.add(ctx.sender); continue; }
    const d = bareId(v);
    if (d.length >= 7 && d.length <= 15) { out.add(byNumber(d)); continue; }
    if (v.length >= 2) {
      // 1) nombre en los datos del grupo (sin tildes, "pedro" encuentra "Pedro López")
      const q = mc.normText(v).replace(/^@/, "");
      let hit = g.participants.find((p) => mc.normText(p.name || p.notify || p.pushName || "").includes(q));
      // 2) nombres aprendidos de los mensajes (pushName) → buscar a esa persona entre los participantes
      if (!hit) {
        for (const id of mc.findIdsByName(q)) {
          hit = g.participants.find((p) => participantIds(p).includes(id));
          if (hit) break;
        }
      }
      if (hit) out.add(hit.id || hit.jid);
    }
  }
  return [...out].filter((j) => !botIds.includes(bareId(j)));
}

const MAIN_OWNER_BARE = () => { try { return bareId(require("../settings").bot.ownerNumber); } catch { return ""; } };

const GROUP_CREATE_LOG = [];

// ── Tools ──────────────────────────────────────────────────────────────────
const TOOLS = {
  async run_command(ctx, a) {
    const { executeCommandAsUser, verifyCommandIntent } = require("./aiAgent");
    let cmd = a.cmd || a.command;
    // v2.6.33 · Normalizar args: si el modelo emite {"text": "hola"} en vez de
    // un string, antes el comando recibía literalmente "[object Object]".
    let args = a.args;
    if (args != null && typeof args === "object") {
      args = args.text ?? args.message ?? args.query ?? args.value ?? JSON.stringify(args);
    }
    if (typeof args === "number") args = String(args);
    // Evitar ejecutar un comando que no coincide con lo que pidió el usuario
    if (ctx && ctx.userText && typeof verifyCommandIntent === "function") {
      try {
        const v = verifyCommandIntent(ctx.userText, cmd, {
          prefix: ctx.prefix || "!",
          args,
        });
        if (!v.ok) {
          return {
            ok: false,
            observe: true,
            message:
              (v.clarify || "comando dudoso") +
              " — no ejecuté nada. Pregunta al usuario o usa find_command.",
          };
        }
        if (v.cmd) cmd = v.cmd;
        if (v.args != null) args = v.args;
      } catch (_) {}
    }
    const r = await executeCommandAsUser(ctx, cmd, args);
    // v2.6.33 · run_command OBSERVABLE: antes devolvía solo "comando ejecutado"
    // y la IA nunca veía ni la salida ni el error (afirmaba éxito con el
    // comando explotado). Con salida o fallo, el modelo lo ve y reacciona.
    const out = (r.output || "").trim();
    if (!r.ok) {
      return { ok: false, observe: true, message: out ? `❌ !${cmd} falló:\n${out.slice(0, 1500)}` : (r.message || "falló") };
    }
    if (out) {
      return { ok: true, observe: true, message: `✅ !${cmd} respondió:\n${out.slice(0, 1500)}` };
    }
    return { ok: true, message: "comando ejecutado" };
  },

  // v2.6.23 · Probar un comando EN SECO: lo ejecuta sin enviar nada al chat
  // y devuelve si existe, si funcionó, qué respondió y por qué falló.
  // Para "revisa si X funciona" — NUNCA decir que no se puede probar.
  async test_command(ctx, a) {
    const cmd = String(a.cmd || a.command || "").toLowerCase().replace(/^!+/, "").trim();
    // v2.6.33 · Igual que run_command: args como objeto → texto (no "[object Object]").
    let args = a.args;
    if (args != null && typeof args === "object") {
      args = args.text ?? args.message ?? args.query ?? args.value ?? JSON.stringify(args);
    }
    args = String(args || "");
    if (!cmd) return { ok: false, message: "falta cmd" };

    // Validación nueva: bloquear comandos destructivos sin confirmación explícita
    const destructiveCmds = new Set([
      "kick", "ban", "remove", "expulsar", "eliminar", "delete", "del", "block", "bloquear",
      "reset", "clear", "wipe", "leave", "salir", "shutdown", "restart", "reiniciar",
      "banuser", "unbanuser", "delwarn", "resetwarns", "demote", "degradar",
      "addowner", "delowner", "promote", "setprimary", "eval", "exec", "shell", "backup", "restore",
      "gstatus", "setstatus", "statusview", "setpremium", "unsetpremium", "unpremiumall",
      "gentoken", "close", "open", "cerrar", "abrir"
    ]);
    const destructive = destructiveCmds.has(cmd);
    if (destructive) {
      return { ok: false, message: "⚠️ El comando !" + cmd + " es destructivo. La IA nunca lo ejecuta sin confirmación explícita del usuario. Usa !" + cmd + " directamente si quieres ejecutarlo, o pídele a Jinn que lo autorice." };
    }

    if (typeof global.__esdeathTestCommand !== "function") {
      return { ok: false, message: "la prueba de comandos no está disponible en este bot (actualiza a v2.6.23 o más)" };
    }
    const r = await global.__esdeathTestCommand({
      sock: ctx.sock,
      msg: ctx.msg,
      from: ctx.from,
      sender: ctx.sender,
      command: cmd,
      args,
      prefix: ctx.prefix || "!",
      timeoutMs: 20000,
    });
    let msg = scrub(r.summary || (r.ok ? "funciona" : "falló"));
    if (!r.ok && !r.denied) {
      if (r.errorDetail) msg += "\nDetalle: " + scrub(String(r.errorDetail).slice(0, 800));
      if (r.source) msg += "\nCódigo: " + r.source;
      msg += ctx.isOwner === true
        ? "\nPara arreglarlo: lee el archivo con read_file, diagnostica la causa, propón el arreglo a Jinn y espera su sí (o ve directo si ya te dijo que lo arregles); aplícalo con write_file (los plugins se recargan solos; main.js y lib necesitan reiniciar el bot) y vuelve a probar con test_command para verificar que quedó."
        : "\nSolo Jinn puede aprobar arreglos de código: explica el fallo y dile que él puede pedirte que lo arregles.";
    }
    return { ok: !!r.ok, observe: true, message: msg };
  },

  async list_errors(ctx, a) {
    let text = "";
    try {
      text = require("./errorWatcher").formatForAI();
    } catch (e) {
      return { ok: false, message: "no pude leer el registro de errores: " + String(e?.message || e).slice(0, 120) };
    }
    return { ok: true, observe: true, message: scrub(text) };
  },

  async send_message(ctx, a) {
    const text = String(a.text || a.message || "").trim();
    if (!text) return { ok: false, message: "falta text" };
    await reply(ctx, text);
    return { ok: true, message: "enviado" };
  },

  async group_meta(ctx) {
    const g = await isGroupAdminInfo(ctx);
    if (!g.isGroup) return { ok: false, message: "esto no es un grupo" };
    const out =
      `*${g.subject || "(sin nombre)"}*\n` +
      (g.desc ? `${String(g.desc).slice(0, 500)}\n` : "") +
      `Miembros: ${g.members}`;
    await reply(ctx, out);
    return { ok: true, message: out };
  },

  // ── Observación (no escriben al chat; el agente recibe el resultado) ──────
  async find_command(ctx, a) {
    const q = String(a.query || a.q || "").toLowerCase().trim();
    if (!q) return { ok: false, message: "falta query" };
    const all = typeof global.__esdeathListCommands === "function" ? global.__esdeathListCommands() : [];
    // Búsqueda exacta/contains en nombres de comandos (case-insensitive)
    const hits = all.filter((c) => c.toLowerCase().includes(q)).slice(0, 40);
    // También por descripción completa usando el catálogo
    let byDesc = "";
    try { byDesc = require("./cmdCatalog").candidatesText(q, 8); } catch (_) {}
    // Tolerancia a typos: busca sugerencias si no hay hits directos
    let sug = "";
    if (!hits.length && !byDesc) {
      try {
        const s = require("./cmdCatalog").suggest(q, 5) || [];
        if (s.length) sug = "¿quisiste decir: " + s.map((x) => "!" + (typeof x === "string" ? x : x.name || x)).join(", ") + "?";
      } catch (_) {}
    }
    // Búsqueda difusa adicional si aún no hay resultados
    let fuzzy = "";
    if (!hits.length && !byDesc && !sug) {
      try {
        const fuzzyS = require("./cmdCatalog").suggest(q, 10) || [];
        if (fuzzyS.length) {
          fuzzy = "¿Búsqueda flexible: " + fuzzyS.map((x) => "!" + (typeof x === "string" ? x : x.name || x)).join(", ") + "?";
        }
      } catch (_) {}
    }
    // Mensaje de resultado: combinamos todas las fuentes
    const parts = [];
    if (hits.length) parts.push("comandos que coinciden: " + hits.join(", "));
    if (byDesc) parts.push((hits.length ? "\n" : "") + "por descripción:\n" + byDesc);
    if (sug) parts.push((hits.length || byDesc ? "\n" : "") + sug);
    if (fuzzy) parts.push("\n" + fuzzy);
    const msg = parts.length > 0 ? parts.join("") : "ningún comando contiene '" + q + "'";
    return { ok: true, observe: true, message: msg };
  },

  async group_members(ctx) {
    const st = await adminState(ctx);
    if (!st.isGroup) return { ok: false, message: "esto no es un grupo" };
    const rows = st.participants.slice(0, 60).map((p) => {
      const num = participantIds(p).find((i) => i.length <= 15) || bareId(p.id);
      return `${p.name || p.notify || "?"} (${num})${pIsAdmin(p) ? " [admin]" : ""}`;
    });
    return { ok: true, observe: true, message: `miembros (${st.participants.length}, mostrando ${rows.length}): ` + rows.join("; ") + ` | el bot es admin: ${st.botAdmin ? "sí" : "no"}` };
  },

  async community_count(ctx) {
    const {communityCount,formatCommunityCount,hasFreshCache}=require("./communityCount");
    const countP=communityCount(ctx);
    if(!hasFreshCache()){
      let done=false;countP.then(()=>{done=true;},()=>{done=true;});
      await new Promise((res)=>setTimeout(res,1500));
      if(!done)await reply(ctx,"❄ Pensando… contando la comunidad, puede tardar un poco.").catch(()=>{});
    }
    const r=await countP; const text=formatCommunityCount(r);
    await reply(ctx,text);
    return {ok:true,observe:true,message:text+"\nNo confundas participantes únicos con seguidores: son cifras distintas."};
  },
  async learn_capability(ctx,a) {
    const learner=require("./capabilityLearner");
    const action=String(a.action||"learn").toLowerCase();
    const r=action==="forget"||action==="olvidar" ? learner.forget({phrase:a.phrase,isOwner:ctx.isOwner===true})
      : action==="list"||action==="lista" ? {ok:true,message:learner.listText()}
      : learner.learn({phrase:a.phrase,cmd:a.cmd||a.command,args:a.args||"",isOwner:ctx.isOwner===true});
    if(r.ok) await reply(ctx,r.message);
    return {ok:r.ok,observe:true,message:r.message};
  },

  // v2.6.196 · Órdenes permanentes de Jinn (solo owner verificado).
  async create_order(ctx, a) {
    const oo = require("./ownerOrders");
    const text = String(a.text || a.order || a.orden || "").trim();
    if (!text) return { ok: false, message: "falta text con la orden exacta de Jinn" };
    const mc = require("./msgContext");
    const r = oo.handleNatural({
      text: /de ahora en adelante|siempre|cada vez que|si alguien/i.test(text) ? text : "de ahora en adelante " + text,
      isOwner: ctx.isOwner === true, sender: ctx.sender, from: ctx.from,
      isGroup: String(ctx.from || "").endsWith("@g.us"),
      mentionedJids: mc.getContextInfo(ctx.msg)?.mentionedJid || [],
      prefix: ctx.prefix || "!",
    });
    if (r.handled && r.text) await reply(ctx, r.text);
    return { ok: Boolean(r.order), observe: true, message: r.text || "no se creó la orden" };
  },
  async list_orders(ctx) {
    const oo = require("./ownerOrders");
    const text = oo.formatList(oo.defaultStore().list(), ctx.prefix || "!");
    await reply(ctx, text);
    return { ok: true, observe: true, message: text };
  },
  async remove_order(ctx, a) {
    const oo = require("./ownerOrders");
    let text;
    if (a.all === true || String(a.all).toLowerCase() === "true") {
      text = a.confirm ? "sí, quita todas las órdenes" : "quita todas las órdenes";
    } else if (a.index || a.n) text = `quita la orden ${a.index || a.n}`;
    else if (a.query || a.text) text = `quita la orden de ${a.query || a.text}`;
    else text = "ya no hagas eso";
    const r = oo.handleNatural({
      text, isOwner: ctx.isOwner === true, sender: ctx.sender, from: ctx.from,
      isGroup: String(ctx.from || "").endsWith("@g.us"), mentionedJids: [],
      prefix: ctx.prefix || "!",
    });
    if (r.handled && r.text) await reply(ctx, r.text);
    return { ok: r.handled, observe: true, message: r.text || "no se quitó ninguna orden" };
  },

  // ── Administración de grupo (solo admins del grupo u owner; el bot debe ser admin) ──
  async group_admin(ctx, a) {
    const st = await adminState(ctx);
    if (!st.isGroup) return { ok: false, message: "esto solo funciona en grupos" };
    if (!st.botAdmin) return { ok: false, message: "el bot no es admin de este grupo" };
    const action = String(a.action || "").toLowerCase().trim();
    const sock = ctx.sock, gid = ctx.from;
    const isOwner = ctx.isOwner === true;

    if (action === "open" || action === "close") {
      await sock.groupSettingUpdate(gid, action === "close" ? "announcement" : "not_announcement");
      await reply(ctx, action === "close" ? "🔒 Grupo cerrado (solo admins escriben)." : "🔓 Grupo abierto.");
      return { ok: true, message: action };
    }
    if (action === "subject" || action === "name") {
      const v = String(a.value || "").trim().slice(0, 25);
      if (v.length < 2) return { ok: false, message: "falta el nuevo nombre" };
      await sock.groupUpdateSubject(gid, v);
      return { ok: true, message: "nombre cambiado" };
    }
    if (action === "desc" || action === "description") {
      const v = String(a.value || "").trim().slice(0, 500);
      await sock.groupUpdateDescription(gid, v);
      return { ok: true, message: "descripción actualizada" };
    }
    if (action === "link") {
      const code = await sock.groupInviteCode(gid);
      await reply(ctx, "https://chat.whatsapp.com/" + code);
      return { ok: true, message: "link enviado" };
    }
    if (action === "revoke_link") {
      await sock.groupRevokeInvite(gid);
      await reply(ctx, "♻️ Link del grupo restablecido.");
      return { ok: true, message: "link revocado" };
    }
    if (action === "kick" || action === "promote" || action === "demote") {
      const allTargets = await resolveTargets(ctx, a.targets || a.target);
      const targets = allTargets.slice(0, 5);
      if (!targets.length) return { ok: false, message: "no sé a quién (cita su mensaje, @menciónalo o da su número)" };
      const truncatedNote = allTargets.length > 5 ? ` (solo procesé 5 de ${allTargets.length}; repite con los demás)` : "";
      const mainOwner = MAIN_OWNER_BARE();
      const blocked = [], allowed = [];
      for (const j of targets) {
        const part = st.participants.find((p) => participantIds(p).includes(bareId(j)));
        if (!part) { blocked.push("esa persona no está en el grupo"); continue; }
        const targetIsAdmin = pIsAdmin(part);
        const isMainOwner = mainOwner && participantIds(part || { id: j }).includes(mainOwner);
        if (isMainOwner) { blocked.push("el owner del bot está protegido"); continue; }
        if ((action === "kick" || action === "demote") && targetIsAdmin && !isOwner) { blocked.push("solo el owner puede " + action + " a un admin"); continue; }
        if (part?.admin === "superadmin" && action !== "promote") { blocked.push("no se puede tocar al creador del grupo"); continue; }
        allowed.push(j);
      }
      if (!allowed.length) return { ok: false, message: blocked[0] || "objetivo no válido" };
      await sock.groupParticipantsUpdate(gid, allowed, action === "kick" ? "remove" : action);
      const label = { kick: "expulsado/s", promote: "ascendido/s a admin", demote: "degradado/s" }[action];
      await sock.sendMessage(gid, { text: `✅ ${allowed.map((j) => "@" + bareId(j)).join(" ")} ${label}.`, mentions: allowed }, { quoted: ctx.msg });
      return { ok: true, message: `${action} ${allowed.length}` + (blocked.length ? ` (omitidos: ${blocked.join(", ")})` : "") + truncatedNote };
    }
    return { ok: false, message: "acción desconocida: " + action + " (open, close, subject, desc, link, revoke_link, kick, promote, demote)" };
  },

  async delete_quoted(ctx) {
    const mc = require("./msgContext");
    const ci = mc.getContextInfo(ctx.msg) || {};
    if (!ci.stanzaId) return { ok: false, message: "responde al mensaje que quieres borrar" };
    const st = await adminState(ctx);
    const botNum = String(ctx.sock?.user?.id || "").split(":")[0].split("@")[0].replace(/\D/g, "");
    const quotedIsBot = ci.fromMe === true || (ci.participant && String(ci.participant).replace(/\D/g, "") === botNum);
    if (st.isGroup) {
      if (!st.botAdmin) return { ok: false, message: "el bot no es admin de este grupo" };
    } else if (!quotedIsBot) {
      return { ok: false, message: "en privado solo puedo borrar mis propios mensajes" };
    }
    await ctx.sock.sendMessage(ctx.from, { delete: { remoteJid: ctx.from, fromMe: quotedIsBot, id: ci.stanzaId, participant: ci.participant } });
    return { ok: true, message: "mensaje borrado" };
  },

  // ── Utilidades abiertas a todos ───────────────────────────────────────────
  async react(ctx, a) {
    const emoji = String(a.emoji || a.text || "").trim();
    // v2.6.33 · un solo emoji: nada de texto ni varios emojis juntos
    const pics = [...emoji.matchAll(/\p{Extended_Pictographic}/gu)].length;
    const rest = emoji.replace(/\p{Extended_Pictographic}/gu, "").replace(/[\uFE0F\u200D]/g, "").trim();
    if (!emoji || pics !== 1 || rest) return { ok: false, message: "falta un solo emoji (ej. ❤️)" };
    let key = ctx.msg?.key;
    if (String(a.to || "").toLowerCase() === "quoted") {
      const ci = require("./msgContext").getContextInfo(ctx.msg) || {};
      if (ci.stanzaId) {
        key = { remoteJid: ctx.from, id: ci.stanzaId, participant: ci.participant, fromMe: false };
      }
    }
    await ctx.sock.sendMessage(ctx.from, { react: { text: emoji, key } });
    return { ok: true, message: "reacción enviada" };
  },

  async poll(ctx, a) {
    const name = String(a.question || a.name || "").trim().slice(0, 100);
    const values = (Array.isArray(a.options) ? a.options : []).map((o) => String(o).trim().slice(0, 60)).filter(Boolean).slice(0, 12);
    if (!name || values.length < 2) return { ok: false, message: "faltan pregunta y al menos 2 opciones" };
    await ctx.sock.sendMessage(ctx.from, { poll: { name, values, selectableCount: (a.multiple === true || a.multiple === 1 || String(a.multiple || "").toLowerCase() === "true" || String(a.multiple || "").toLowerCase() === "si" || String(a.multiple || "").toLowerCase() === "sí") ? values.length : 1 } });
    return { ok: true, message: "encuesta enviada" };
  },

  async get_pfp(ctx, a) {
    // v2.6.33 · si pidieron un objetivo explícito y no se resolvió, NO caer
    // en silencio a la foto del autor: eso es justo lo que NO pidió.
    const asked = a.targets || a.target;
    const targets = await resolveTargets(ctx, asked || ["quoted"]);
    if (asked && !targets.length) return { ok: false, message: "no encontré a esa persona (cita su mensaje, @menciónala o da su número)" };
    const jid = targets[0] || ctx.sender;
    let url;
    try { url = await ctx.sock.profilePictureUrl(jid, "image"); } catch {}
    if (!url) return { ok: false, message: "esa persona no tiene foto de perfil visible" };
    await ctx.sock.sendMessage(ctx.from, { image: { url }, caption: "@" + bareId(jid), mentions: [jid] }, { quoted: ctx.msg });
    return { ok: true, message: "foto enviada" };
  },

  async mention(ctx, a) {
    const mc = require("./msgContext");
    const raw = Array.isArray(a.targets) ? a.targets : a.target ? [a.target] : [];
    // alias en español/inglés
    const targets = raw.map((t) => {
      const v = String(t || "").trim().toLowerCase();
      if (["me", "yo", "usuario", "sender", "remitente"].includes(v)) return "sender";
      if (["quoted", "citado", "reply", "respondido"].includes(v)) return "quoted";
      if (["mentioned", "mencionado", "mencionados", "mencionadas"].includes(v)) return "mentioned";
      return t;
    });
    // sin objetivos explícitos → el autor del mensaje citado, o los mencionados con @
    if (a.from_quoted === true || !targets.length) {
      const ci = mc.getContextInfo(ctx.msg) || {};
      if (ci.participant) targets.push("quoted");
      else if (mc.mentionedJids(ctx.msg, ctx.sock).length) targets.push("mentioned");
    }

    const jids = await resolveTargets(ctx, targets);
    if (!jids.length) {
      return { ok: false, message: "no encontré a quién etiquetar (cita su mensaje, menciónalo con @, da su número o di su nombre tal como aparece en el grupo)" };
    }

    const mentions = jids.slice(0, 20);
    let text = String(a.text || a.message || "").trim();
    const tags = mentions.map((j) => "@" + mc.bare(j)).join(" ");
    text = text ? (text.includes("@") ? text : `${tags} ${text}`) : tags;
    await ctx.sock.sendMessage(ctx.from, { text: text.slice(0, 1500), mentions }, { quoted: ctx.msg });
    return { ok: true, message: `etiquetados ${mentions.length}` };
  },

  async group_create(ctx, a) {
    // Límites anti-ban: 1 cada 10 min, máx. 5 al día, máx. 5 participantes
    const now = Date.now();
    GROUP_CREATE_LOG.splice(0, GROUP_CREATE_LOG.length, ...GROUP_CREATE_LOG.filter((t) => now - t < 24 * 3600 * 1000));
    if (GROUP_CREATE_LOG.length >= 5) return { ok: false, message: "límite diario de grupos creados (5) para evitar baneo" };
    const last = GROUP_CREATE_LOG[GROUP_CREATE_LOG.length - 1];
    if (last && now - last < 10 * 60 * 1000) return { ok: false, message: "espera 10 min entre grupos para evitar baneo" };

    const name = String(a.name || a.subject || "").replace(/\s+/g, " ").trim().slice(0, 25);
    if (name.length < 2) return { ok: false, message: "falta el nombre del grupo" };
    if (typeof ctx.sock.groupCreate !== "function") return { ok: false, message: "este socket no soporta crear grupos" };

    const digits = (x) => String(x || "").split("@")[0].split(":")[0].replace(/\D/g, "");
    // El owner va primero: así entra siempre aunque se recorte la lista a 5
    let ownerNum = "";
    try { ownerNum = digits(require("../settings").bot.ownerNumber); } catch {}
    const parts = new Set();
    if (ownerNum) parts.add(ownerNum + "@s.whatsapp.net");
    for (const t of Array.isArray(a.participants) ? a.participants : []) {
      const d = digits(t);
      if (d.length >= 7 && d.length <= 15) parts.add(d + "@s.whatsapp.net");
    }
    const finalParts = [...parts].slice(0, 5);
    if (!finalParts.length) return { ok: false, message: "no hay participantes válidos" };

    const info = await ctx.sock.groupCreate(name, finalParts);
    GROUP_CREATE_LOG.push(Date.now());
    let link = "";
    try {
      const code = await ctx.sock.groupInviteCode(info.id);
      if (code) link = "https://chat.whatsapp.com/" + code;
    } catch {}
    await reply(ctx, `✅ Grupo *${name}* creado (${finalParts.length} participante/s).${link ? "\n" + link : ""}`);
    return { ok: true, message: "grupo creado " + info.id };
  },

  async read_file(ctx, a) {
    // v2.6.53 · usa safeReadPath (no safePath): config.js/settings.js se
    // pueden LEER — sus claves se redactan en scrub() — pero .env y las
    // sesiones siguen vetadas. Tope de tamaño y de líneas sanos.
    const abs = safeReadPath(a.path);
    if (!abs) return { ok: false, message: "ruta no permitida" };
    let st;
    try { st = fs.statSync(abs); } catch (_) { return { ok: false, message: "no existe" }; }
    if (!st.isFile()) return { ok: false, message: "no es un archivo" };
    if (st.size > MAX_READ_BYTES) return { ok: false, message: `archivo demasiado grande (${Math.round(st.size / 1024)} KB, máx. 2048 KB)` };
    const raw = fs.readFileSync(abs, "utf8");
    if (raw.includes("\0")) return { ok: false, message: "archivo binario, no se puede leer como texto" };
    // La redacción va ANTES de cortar: si un valor secreto quedara partido
    // por el tope de 3000 caracteres, un trozo podría filtrarse.
    const txt = scrub(raw);
    const from = Math.max(1, Number(a.from) || 1);
    const lines = txt.split("\n").slice(from - 1, from - 1 + Math.min(Math.max(1, Number(a.lines) || 80), MAX_READ_LINES));
    // v2.6.33 · OBSERVABLE: antes volcaba el contenido al chat y la IA solo
    // veía "leídas N líneas" — el paso 1 del ciclo "probar → arreglar" era
    // imposible. Ahora el contenido (truncado) va al modelo, no al chat.
    const content = lines.join("\n").slice(0, 3000);
    return { ok: true, observe: true, message: `Contenido de ${path.relative(ROOT, abs)} (líneas ${from}-${from + lines.length - 1}):\n${content}` };
  },

  async write_file(ctx, a) {
    const abs = safePath(a.path);
    if (!abs) return { ok: false, message: "ruta no permitida" };
    // v2.6.33 · los datos en vivo de data/*.json los gestiona el bot; la IA
    // no los edita a mano (un JSON mal escrito rompería el arranque).
    const rel = path.relative(ROOT, abs).split(path.sep).join("/");
    if (rel.startsWith("data/") && abs.endsWith(".json")) return { ok: false, message: "no edito archivos data/*.json (datos del bot en vivo)" };
    const code = typeof a.code === "string" ? a.code : typeof a.content === "string" ? a.content : null;
    if (code == null) return { ok: false, message: "falta code" };
    if (abs.endsWith(".json")) {
      try { JSON.parse(code); } catch (e) {
        return { ok: false, message: "JSON inválido, no se escribió: " + e.message };
      }
    }
    if (abs.endsWith(".js")) {
      try {
        new vm.Script(code, { filename: abs }); // solo compila, no ejecuta
      } catch (e) {
        return { ok: false, message: "error de sintaxis, no se escribió: " + e.message };
      }
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (fs.existsSync(abs)) fs.copyFileSync(abs, abs + ".ai-backup");
    fs.writeFileSync(abs, code, "utf8");
    // Plugins: recarga en caliente si el bot lo soporta (v2.6.24: así un
    // arreglo de la IA a un plugin se aplica sin reiniciar).
    try { delete require.cache[require.resolve(abs)]; } catch {}
    let reloaded = false;
    if (/[/\\]plugins[/\\][^/\\]+\.js$/.test(abs) && typeof global.__esdeathLoadPlugins === "function") {
      try { global.__esdeathLoadPlugins(); reloaded = true; } catch {}
    }
    await reply(ctx, `✅ Escrito *${path.relative(ROOT, abs)}* (backup: .ai-backup). ${reloaded ? "Plugin recargado en caliente." : "Reinicia el bot para aplicar cambios en archivos principales."}`);
    return { ok: true, message: "escrito" + (reloaded ? " (recargado)" : "") };
  },

  async shell(ctx, a) {
    const cmd = String(a.cmd || a.command || "").trim();
    if (!cmd) return { ok: false, message: "falta cmd" };
    if (SHELL_BLOCK.test(cmd)) return { ok: false, message: "comando peligroso bloqueado" };
    if (/\.env|creds\.json|auth_info|settings\.js|config\.js/i.test(cmd) && /cat|head|tail|less|more|type|print|cp|base64/i.test(cmd))
      return { ok: false, message: "lectura de secretos bloqueada" };
    return new Promise((resolve) => {
      exec(cmd, { cwd: ROOT, timeout: TIMEOUT_MS, maxBuffer: 512 * 1024 }, async (err, stdout, stderr) => {
        const out = scrub((stdout || stderr || (err && err.message) || "(sin salida)").slice(0, 3500));
        // v2.6.33 · OBSERVABLE: la salida va al modelo (antes solo al chat y la
        // IA no podía usar ls/grep/npm para decidir el siguiente paso).
        resolve({ ok: !err, observe: true, message: out.slice(0, 3000) });
      });
    });
  },

  async node_eval(ctx, a) {
    const code = String(a.code || "").trim();
    if (!code) return { ok: false, message: "falta code" };
    if (/\bprocess\.(exit|kill)\b|child_process|creds\.json|auth_info/i.test(code))
      return { ok: false, message: "código bloqueado (APIs peligrosas)" };
    const logs = [];
    const fakeConsole = { log: (...x) => logs.push(x.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" ")) };
    fakeConsole.info = fakeConsole.warn = fakeConsole.error = fakeConsole.log;
    const send = (content, opts) => ctx.sock.sendMessage(ctx.from, content, opts || { quoted: ctx.msg });
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFunction("sock", "msg", "from", "sender", "reply", "send", "console", `"use strict";\n${code}`);
    try {
      const result = await Promise.race([
        fn(ctx.sock, ctx.msg, ctx.from, ctx.sender, (t) => reply(ctx, t), send, fakeConsole),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout 25s")), TIMEOUT_MS)),
      ]);
      const out = scrub(
        [logs.join("\n"), result !== undefined ? (typeof result === "string" ? result : JSON.stringify(result, null, 2)) : ""]
          .filter(Boolean)
          .join("\n")
          .slice(0, 3500) || "(ok, sin salida)"
      );
      // v2.6.33 · OBSERVABLE: igual que shell — el resultado va al modelo.
      return { ok: true, observe: true, message: out.slice(0, 3000) };
    } catch (e) {
      return { ok: false, message: scrub(e.message || e).slice(0, 500) };
    }
  },

  /**
   * Gestionar owners extra del bot (solo owner principal verificado).
   * action: "list" | "add" | "remove"
   * number: teléfono (requerido en add; opcional en remove si hay name)
   * name: etiqueta opcional (ej. "REX")
   */
  async manage_owners(ctx, a) {
    const owners = require("./owners");
    const action = String(a.action || a.op || "list").toLowerCase().trim();
    if (action === "list" || action === "ls" || action === "ver") {
      const text = owners.formatList("!");
      await reply(ctx, "❄ " + text).catch(() => {});
      return { ok: true, message: text };
    }
    if (action === "add" || action === "agregar" || action === "añadir") {
      let number = String(a.number || a.num || a.phone || "").trim();
      const name = String(a.name || a.label || a.alias || "").trim();
      // Si no hay número, intentar desde mención/cita del mensaje del usuario
      if (!number || bareId(number).length < 7) {
        try {
          const resolved = await resolveTargets(ctx, ["mentioned", "quoted"]);
          if (resolved && resolved.length) number = resolved[0];
        } catch (_) {}
      }
      const num = owners.bare(number);
      if (!num || num.length < 7) {
        return {
          ok: false,
          message:
            "falta el número de WhatsApp del nuevo owner. Pide el número (con código de país) o que lo mencione/@cite.",
        };
      }
      const addedBy = owners.bare(ctx.sender);
      const r = owners.addOwner({ number: num, name, addedBy });
      if (r.ok) {
        const label = r.owner?.name ? `${r.owner.name} (+${r.owner.number})` : `+${r.owner?.number || num}`;
        await reply(ctx, `❄ Owner añadido: *${label}*`).catch(() => {});
      }
      return { ok: r.ok, message: r.message };
    }
    if (action === "remove" || action === "del" || action === "delete" || action === "quitar" || action === "eliminar") {
      const target = String(a.number || a.num || a.name || a.target || a.who || "").trim();
      if (!target) {
        return { ok: false, message: "indica número o nombre del owner a quitar" };
      }
      const r = owners.removeOwner(target);
      if (r.ok) {
        await reply(ctx, `❄ ${r.message}`).catch(() => {});
      }
      return { ok: r.ok, message: r.message };
    }
    return {
      ok: false,
      message: 'action debe ser "list", "add" o "remove"',
    };
  },

  /**
   * Cambiar config básica del socket actual (solo owner principal).
   * action: "prefix" | "name" | "get"
   */
  async bot_config(ctx, a) {
    const action = String(a.action || a.key || "get").toLowerCase().trim();
    const value = a.value != null ? String(a.value).trim() : "";
    let botId = null;
    try {
      if (typeof global.__esdeathGetBotId === "function") botId = global.__esdeathGetBotId(ctx.sock);
      else botId = String(ctx.sock?.user?.id || "").split(":")[0];
    } catch (_) {
      botId = String(ctx.sock?.user?.id || "").split(":")[0];
    }
    if (!botId) return { ok: false, message: "no pude identificar el socket" };
    const db = require("../db");
    const cfg = db.getSettings(botId) || {};
    if (action === "get" || action === "status" || action === "ver") {
      const msg =
        `Prefijo: ${cfg.prefix || "(default)"}\n` +
        `Nombre custom: ${cfg.name || cfg.botName || "(default)"}\n` +
        `Owner socket: ${cfg.owner || "(ninguno extra)"}`;
      await reply(ctx, "❄ Config de este socket:\n" + msg).catch(() => {});
      return { ok: true, message: msg };
    }
    if (action === "prefix" || action === "setprefix") {
      if (!value) return { ok: false, message: "falta value (ej. ! o noprefix o reset)" };
      if (value.toLowerCase() === "reset") {
        db.setSettings(botId, "prefix", "");
        await reply(ctx, "❄ Prefijo restablecido al predeterminado.").catch(() => {});
        return { ok: true, message: "prefijo restablecido" };
      }
      db.setSettings(botId, "prefix", value);
      await reply(ctx, `❄ Prefijo de este socket: *${value}*`).catch(() => {});
      return { ok: true, message: "prefijo = " + value };
    }
    if (action === "name" || action === "setname" || action === "botname") {
      if (!value) return { ok: false, message: "falta value (nombre del bot)" };
      db.setSettings(botId, "name", value.slice(0, 40));
      await reply(ctx, `❄ Nombre de este socket: *${value.slice(0, 40)}*`).catch(() => {});
      return { ok: true, message: "nombre = " + value.slice(0, 40) };
    }
    return { ok: false, message: 'action debe ser "get", "prefix" o "name"' };
  },
};

async function levelOk(level, ctx) {
  if (level === "anyone") return true;
  if (level === "owner") return ctx.isOwner === true; // "impostor" y false quedan fuera
  if (level === "admin") {
    if (ctx.isOwner === true) return true;
    try { return (await adminState(ctx)).senderAdmin === true; } catch { return false; }
  }
  return false;
}

async function runTools(ctx, calls) {
  const results = [];
  for (const call of (calls || []).slice(0, MAX_TOOLS)) {
    const name = call.name;
    const level = TOOL_LEVEL[name];
    if (!level || !TOOLS[name]) {
      results.push({ name, ok: false, message: `tool desconocida: ${name}` });
      continue;
    }
    if (!(await levelOk(level, ctx))) {
      try { console.warn(`[aiTools] denegada ${name} a ${ctx.sender}`); } catch {}
      results.push({ name, ok: false, denied: true, message: level === "admin" ? "solo los admins del grupo (o el owner) pueden usar esto" : "solo el owner puede usar esto" });
      continue;
    }
    try {
      results.push({ name, ...(await TOOLS[name](ctx, call.args || {})) });
    } catch (e) {
      results.push({ name, ok: false, message: String(e && e.message ? e.message : e).slice(0, 300) });
    }
  }
  return results;
}

/** Catálogo COMPACTO para el prompt del agente (v2.6.33): el proveedor recorta
 * el sistema a ~3850 caracteres (gptprompt) o 900 (los demás), así que el
 * catálogo completo (3616) no cabía junto a las reglas. Esta versión entra. */
function toolsCatalogShort({ isOwner } = {}) {
  const head = "HERRAMIENTAS (<<<TOOL{\"name\":\"...\",\"args\":{...}}>>>, máx. 8):";
  const general = [
    "- run_command {cmd,args} → ejecuta CUALQUIER comando del bot. Los permisos se aplican solos.",
    "- test_command {cmd,args} → PRUEBA un comando en seco: te dice si existe, si funcionó, qué respondió y por qué falló. Úsalo cuando pidan revisar/verificar un comando.",
    "- find_command {query} → busca el comando exacto por palabra (si no sabes el nombre).",
    "- group_meta {} · group_members {} → datos y miembros del grupo (te devuelven el resultado).",
    "- community_count {} → usuarios/participantes únicos de la comunidad/grupos; nunca digas que no puedes verlos, úsala.",
    "- send_message {text} → envía un texto al chat.",
    "- react {emoji,to?:\"quoted\"} · poll {question,options:[...]} · get_pfp {target?} · mention {targets:[\"quoted\"|\"mentioned\"|\"sender\"|número|nombre],text?}",
    "- group_admin {action:\"open|close|subject|desc|link|revoke_link|kick|promote|demote\",targets?} · delete_quoted {} → borrar el mensaje citado.",
  ];
  if (isOwner === true) {
    // v2.6.33 · Las herramientas de owner van PRIMERO: el proveedor recorta
    // el sistema y manage_owners/list_errors quedaban fuera de la ventana.
    // v2.6.53 · read_file/write_file van ANTES que manage_owners: medido,
    // quedaban en el índice 928/1000 del sistema y los proveedores que no
    // son gptprompt recortan a 900 — la IA no los veía y pedía los archivos.
    const owner = [
      "SOLO OWNER (Jinn):",
      "- read_file {path,from?,lines?} → lee un archivo del bot.",
      "- write_file {path,code} → cambia archivos (Jinn, con su sí).",
      "- manage_owners {action:\"list|add|remove\",number?,name?} → owners. NUNCA digas que no puedes.",
      "- list_errors {} → errores reales + APIs sin saldo.",
      "- learn_capability {action:\"learn|forget|list\",phrase,cmd,args?} → si falta una opción y ya existe/creaste el comando probado, apréndela para próximas veces.",
      "- create_order {text} · list_orders {} · remove_order {index?|query?|all?} → órdenes permanentes de Jinn («si alguien agota tu paciencia, kick»); quitar todas exige su confirmación exacta.",
      "- bot_config {action:\"get|prefix|name\",value?} · group_create {name,participants?} (máx. 5).",
      "- shell {cmd} (25s) · node_eval {code}.",
    ];
    return [head, ...owner, ...general].join("\n");
  }
  return [head, ...general, "Herramientas de owner (manage_owners, bot_config, shell, archivos, eval): NO disponibles para este usuario."].join("\n");
}

/** Catálogo para el prompt: el owner ve más herramientas que el resto. */
function toolsCatalog({ isOwner } = {}) {
  const l = [
    "HERRAMIENTAS (puedes usar UNA O VARIAS en la misma respuesta, máx. 8, en orden):",
    'Formato: <<<TOOL{"name":"...","args":{...}}>>>',
    '- run_command {cmd, args} → ejecuta CUALQUIER comando del bot (play, img, sticker, kick, tagall, work, daily, rw, calc, warn…). Sin excepción salvo ia/gpt/qwen. Los permisos de cada comando se aplican solos.',
    '- test_command {cmd, args} → PRUEBA un comando EN SECO: lo ejecuta sin enviar nada al chat y te dice si existe, si funcionó, qué respondió y por qué falló. Úsalo SIEMPRE que te pidan revisar, comprobar o verificar si un comando funciona (ej. "revisa si Ping funciona"). NUNCA digas que no puedes probarlo ni que no tienes acceso: SÍ puedes, con esta herramienta.',
    '- send_message {text} → envía un texto al chat',
    "- group_meta {} → nombre, descripción y miembros del grupo",
    "- find_command {query} → busca comandos del bot por palabra (usa esto si no sabes el nombre exacto). Te devuelve el resultado y puedes seguir.",
    "- group_members {} → lista miembros/admins del grupo (para saber a quién se refiere). Te devuelve el resultado.",
    "- community_count {} → cuenta participantes únicos comunidad/grupos y seguidores solo si WhatsApp los devuelve; úsala ante cuántos usuarios tiene la comunidad.",
    '- react {emoji, to?:"quoted"} · poll {question, options:[...]} · get_pfp {target?} → reaccionar, crear encuesta, enviar foto de perfil',
    '- mention {targets:["quoted" | "mentioned" | "sender" | número | nombre], text?} → etiqueta (@) a una o varias personas. "quoted" = autor del mensaje al que respondió el usuario; "mentioned" = los que el usuario @mencionó; nombre = tal como se ve en el grupo.',
  ];
  l.push(
    "ADMIN (solo si el usuario es admin del grupo u owner; el bot debe ser admin; se comprueba solo):",
    '- group_admin {action:"open|close|subject|desc|link|revoke_link|kick|promote|demote", value?, targets?:["quoted"|"mentioned"|número]}',
    "- delete_quoted {} → borra el mensaje al que respondió el usuario",
    "NUNCA añadas gente a grupos (riesgo de baneo)."
  );
  if (isOwner === true) {
    l.push(
      "SOLO OWNER PRINCIPAL (verificado — Jinn):",
      '- manage_owners {action:"list"|"add"|"remove", number?, name?} → lista / añade / quita owners extra del bot. Para add hace falta el número de WhatsApp (código de país). name es etiqueta opcional (ej. "REX").',
      '- create_order {text} · list_orders {} · remove_order {index?|query?|all?,confirm?} → órdenes permanentes de Jinn que se cumplen solas («de ahora en adelante si alguien agota tu paciencia, dale kick»). Solo Jinn verificado; quitar todas exige que él escriba la confirmación exacta.',
      '- bot_config {action:"get"|"prefix"|"name", value?} → ver o cambiar prefijo/nombre de este socket.',
      "- group_create {name, participants?:[números]} → crea un grupo nuevo (máx. 5 personas, tú siempre entra; devuelve el link). Límite anti-baneo: 1 cada 10 min.",
      "- read_file {path, from?, lines?} → lee un archivo del proyecto (tú mismo; nunca pidas los archivos al usuario)",
      "- list_errors {} → ERRORES que el bot vio: comandos que explotaron (con conteo y pista) + APIs sin saldo. Úsala cuando Jinn pregunte qué está fallando, qué errores hay o por qué algo no funciona. Solo tú (owner) la ves.",
      "- write_file {path, code} → escribe/reemplaza un archivo (hace backup .ai-backup; valida sintaxis .js; solo Jinn, con su sí)",
      "- shell {cmd} → comando de terminal (25s)",
      "- node_eval {code} → JS con sock, msg, from, sender, reply(text), send(content), console",
      'Ejemplo: "agrega un owner llamado REX con el número 5354..." → <<<TOOL{"name":"manage_owners","args":{"action":"add","number":"5354...","name":"REX"}}>>>',
      'Ejemplo: "quita al owner REX" → <<<TOOL{"name":"manage_owners","args":{"action":"remove","name":"REX"}}>>>',
      'Ejemplo: "lista los owners" → <<<TOOL{"name":"manage_owners","args":{"action":"list"}}>>>'
    );
  } else {
    l.push("Herramientas de owner (manage_owners, bot_config, shell, archivos, eval): NO disponibles para este usuario; si las pide, dile que solo el owner principal (Jinn) puede.");
  }
  l.push(
    "Ejemplo encadenado: 'pon Despacito y luego dame mi balance' →",
    '<<<TOOL{"name":"run_command","args":{"cmd":"play","args":"Despacito"}}>>>',
    '<<<TOOL{"name":"run_command","args":{"cmd":"balance","args":""}}>>>',
    "Ejemplo probar: 'revisa si Ping funciona' →",
    '<<<TOOL{"name":"test_command","args":{"cmd":"ping","args":""}}>>>',
    "Puedes añadir texto corto fuera de los marcadores. Si solo preguntan/charlan, responde texto normal sin marcadores."
  );
  return l.join("\n");
}

module.exports = { parseToolCalls, runTools, toolsCatalog, toolsCatalogShort, TOOL_LEVEL, scrub, safePath, MAX_TOOLS };
