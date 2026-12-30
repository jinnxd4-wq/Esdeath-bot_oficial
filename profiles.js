// ============================================
//       ESDEATH-BOT - SISTEMA DE PERFILES
// ============================================

const fs = require("fs");
const path = require("path");
const settings = require("./settings");

// Usa settings.storage.dataDir (env DATA_DIR) para poder apuntar a un
// Volume persistente en Railway y que los perfiles no se borren en cada redeploy.
const rawDataDir = settings.storage.dataDir;
const DATA_DIR = path.isAbsolute(rawDataDir) ? rawDataDir : path.join(__dirname, rawDataDir);
const PROFILES_FILE = path.join(DATA_DIR, "profiles.json");

// ── XP por nivel ──────────────────────────────────────────────────────────────
function xpForLevel(level) {
  return Math.floor(100 * Math.pow(1.5, level - 1));
}

function getLevelFromXP(xp) {
  const safeXp = Math.max(0, Number(xp) || 0);
  let level = 1;
  let total = 0; // XP acumulada para alcanzar `level`
  while (total + xpForLevel(level) <= safeXp) {
    total += xpForLevel(level);
    level++;
  }
  // currentXP = progreso dentro del nivel actual (no usar level-1: rompía en nivel 1)
  return { level, currentXP: safeXp - total, needed: xpForLevel(level) };
}

function xpBar(current, needed, length = 10) {
  // BUG FIX: si `current` es negativo o mayor que `needed` (puede pasar por
  // datos de XP inconsistentes, ej. tras algún ajuste manual o un cálculo
  // previo desalineado), "filled" salía fuera de [0, length] y
  // "length - filled" quedaba negativo, lo que rompía String.repeat() con
  // "RangeError: Invalid count value". Se acota filled a ese rango.
  let filled = Math.round((current / needed) * length);
  filled = Math.max(0, Math.min(length, filled));
  return "█".repeat(filled) + "░".repeat(length - filled);
}

// ── Formateo de tiempo (para AFK) ───────────────────────────────────────────────
function formatTiempo(ms) {
  if (typeof ms !== "number" || isNaN(ms)) return "desconocido";
  const h = Math.floor(ms / 3600000);
  const min = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const parts = [];
  if (h) parts.push(`${h} ${h === 1 ? "hora" : "horas"}`);
  if (min) parts.push(`${min} ${min === 1 ? "minuto" : "minutos"}`);
  if (s || (!h && !min)) parts.push(`${s} ${s === 1 ? "segundo" : "segundos"}`);
  return parts.join(" ");
}

// ── Archivo ───────────────────────────────────────────────────────────────────
// BUG FIX (crítico): igual que en economy.js/gacha.js — readFileSync/
// writeFileSync síncronos en cada actualización de perfil (XP, nivel, etc.
// en CADA mensaje) bloqueaban todo el proceso mientras el archivo crecía,
// pudiendo dejar el bot "vivo" en consola pero sin responder nunca más.
// Cache en memoria + escritura asíncrona encolada.
let _profilesCache = null;
let _profilesWriteQueue = Promise.resolve();

function loadProfiles() {
  if (_profilesCache) return _profilesCache;
  try {
    if (!fs.existsSync(path.dirname(PROFILES_FILE))) {
      fs.mkdirSync(path.dirname(PROFILES_FILE), { recursive: true });
    }
    if (!fs.existsSync(PROFILES_FILE)) {
      fs.writeFileSync(PROFILES_FILE, JSON.stringify({ users: {} }, null, 2));
    }
    _profilesCache = JSON.parse(fs.readFileSync(PROFILES_FILE, "utf-8"));
  } catch {
    _profilesCache = { users: {} };
  }
  return _profilesCache;
}

// RENDIMIENTO: se guarda como mucho 1 vez cada 2 s (antes: en CADA mensaje,
// x cada sub-bot del grupo → cientos de JSON.stringify del archivo entero).
const _profilesSaver = require("./lib/debouncedSave").createDebouncedSaver(PROFILES_FILE, { label: "profiles.json" });
function saveProfiles(data) {
  _profilesCache = data;
  _profilesSaver.schedule(data);
}

function getProfileUser(data, userId, groupId) {
  const key = `${userId}:${groupId}`;
  if (!data.users[key]) {
    data.users[key] = {
      userId, groupId,
      xp: 0,
      description: null,
      genre: null,
      birthday: null,
      hobby: null,
      partner: null,     // JID de la pareja
      lastXP: 0,         // cooldown de XP por mensaje
      msgCount: 0,
      afk: null,         // timestamp (ms) desde que está AFK, o null
      afkReason: '',     // motivo del AFK
      lastActiveAt: 0,   // último mensaje visto (v2.6.185, regla !steal)
    };
  }
  return data.users[key];
}

// ── XP automático por mensajes ────────────────────────────────────────────────
// opts.premium → +50% XP (bots/sub-bots premium)
function addMessageXP(userId, groupId, opts = {}) {
  const data = loadProfiles();
  const user = getProfileUser(data, userId, groupId);
  const now = Date.now();
  const cooldown = opts.premium ? 45 * 1000 : 60 * 1000; // premium: CD más corto
  if (now - user.lastXP < cooldown) return;
  let xpGain = Math.floor(Math.random() * 10) + 5; // 5-15 XP
  if (opts.premium) xpGain = Math.floor(xpGain * 1.5);
  user.xp += xpGain;
  user.lastXP = now;
  user.msgCount = (user.msgCount || 0) + 1;
  saveProfiles(data);
}

// ── Contador de mensajes/comandos por día (!count, !topcount) ────────────────
// Portado de Monkey-D-Luffy-Bot-MD (cmds/economy/contador.js y topcount.js),
// adaptado al almacenamiento de perfiles de esdeath (data.users["userId:groupId"]).
// Guarda un contador por día ("YYYY-MM-DD") en vez de sumar timestamps sueltos,
// así el archivo no crece sin control con el tiempo. A diferencia de
// addMessageXP() (que tiene 1 min de cooldown para no inflar el XP), este
// contador suma en CADA mensaje sin cooldown, porque es solo informativo.
function todayKey() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

// Borra contadores de más de 45 días (los comandos solo miran 30). Antes el
// archivo crecía para siempre con una entrada por usuario por día.
function pruneOldStats(stats) {
  const cutoff = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  for (const k of Object.keys(stats)) if (k < cutoff) delete stats[k];
}

function recordMessageStat(userId, groupId, isCommand) {
  const data = loadProfiles();
  const user = getProfileUser(data, userId, groupId);
  if (!user.stats) user.stats = {};
  const key = todayKey();
  if (!user.stats[key]) {
    user.stats[key] = { msgs: 0, cmds: 0 };
    pruneOldStats(user.stats);
  }
  user.lastActiveAt = Date.now();
  user.stats[key].msgs += 1;
  if (isCommand) user.stats[key].cmds += 1;
  saveProfiles(data);
}

// Marca el mensaje del día como comando (se usa aparte de recordMessageStat
// porque el mensaje ya se contó como "msg" antes de saber si era un comando
// válido — esto solo suma +1 a "cmds" del mismo día, sin volver a sumar msgs).
function recordCommandStat(userId, groupId) {
  const data = loadProfiles();
  const user = getProfileUser(data, userId, groupId);
  if (!user.stats) user.stats = {};
  const key = todayKey();
  if (!user.stats[key]) user.stats[key] = { msgs: 0, cmds: 0 };
  user.stats[key].cmds += 1;
  saveProfiles(data);
}

// Suma de mensajes/comandos de un usuario en un grupo, en los últimos `days` días.
function getMessageStats(userId, groupId, days = 30) {
  const data = loadProfiles();
  const user = getProfileUser(data, userId, groupId);
  const stats = user.stats || {};
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  let totalMsgs = 0, totalCmds = 0;
  for (const [dateKey, d] of Object.entries(stats)) {
    if (new Date(dateKey).getTime() < cutoff) continue;
    totalMsgs += d.msgs || 0;
    totalCmds += d.cmds || 0;
  }
  // v2.6.178 · Coherencia: los comandos también son mensajes. El histórico
  // puede traer cmds > msgs (ver claimStatMessage en main.js); se corrige
  // al leer para que !mensajes nunca muestre imposibles tipo 59/262.
  return { totalMsgs: Math.max(totalMsgs, totalCmds), totalCmds };
}

// Ranking de un grupo por mensajes en los últimos `days` días.
function getMessageRanking(groupId, days = 30) {
  const data = loadProfiles();
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const ranking = [];
  for (const [key, user] of Object.entries(data.users || {})) {
    if (user.groupId !== groupId) continue;
    const stats = user.stats || {};
    let totalMsgs = 0, totalCmds = 0;
    for (const [dateKey, d] of Object.entries(stats)) {
      if (new Date(dateKey).getTime() < cutoff) continue;
      totalMsgs += d.msgs || 0;
      totalCmds += d.cmds || 0;
    }
    totalMsgs = Math.max(totalMsgs, totalCmds); // v2.6.178 · coherencia
    if (totalMsgs > 0) ranking.push({ userId: user.userId, totalMsgs, totalCmds });
  }
  return ranking.sort((a, b) => b.totalMsgs - a.totalMsgs);
}

// ── Comandos ──────────────────────────────────────────────────────────────────

async function cmdProfile(sock, msg, sender, from, mentionedJid, gacha, economy) {
  // Mención > responder a un mensaje > uno mismo
  const ctxInfo =
    msg?.message?.extendedTextMessage?.contextInfo ||
    msg?.message?.imageMessage?.contextInfo ||
    msg?.message?.videoMessage?.contextInfo ||
    null;
  // v2.6.99 · !profile sin mención muestra SIEMPRE el perfil de
  // quien lo pide (antes, citar a otro en grupos mostraba el
  // perfil del citado). Para ver el de otro: menciónalo.
  const targetId = mentionedJid || sender;
  const data = loadProfiles();
  const user = getProfileUser(data, targetId, from);
  const { level, currentXP, needed } = getLevelFromXP(user.xp);
  const bar = xpBar(currentXP, needed);
  const tag = `@${targetId.split("@")[0]}`;

  const card = {}; // datos extra para la tarjeta con foto
  // Datos de economía
  let walletInfo = "";
  try {
    const ecoData = economy.loadEconomy();
    const ecoUser = economy.getEcoUser(ecoData, targetId, from);
    walletInfo = `\n💰 *Coins:* ${ecoUser.wallet} | 🏦 Banco: ${ecoUser.bank}`;
    card.coins = ecoUser.wallet; card.bank = ecoUser.bank;
  } catch {}

  // Datos de gacha
  let gachaInfo = "";
  try {
    const gachaData = gacha.loadGacha();
    const gachaUser = gacha.getUser(gachaData, targetId, from);
    const ssrCount = gachaUser.harem.filter(h => h.rarity === "SSR").length;
    gachaInfo = `\n🎴 *Personajes:* ${gachaUser.harem.length} | 🌟 SSR: ${ssrCount}`;
    if (gachaUser.favorito) gachaInfo += `\n💖 *Favorito:* ${gachaUser.favorito}`;
    card.chars = gachaUser.harem.length; card.ssr = ssrCount; card.favorite = gachaUser.favorito || null;
  } catch {}

  // Pareja
  let partnerInfo = "";
  if (user.partner) {
    partnerInfo = `\n💍 *Pareja:* @${user.partner.split("@")[0]}`;
  }

  // Fecha formateada
  let bdayInfo = "";
  if (user.birthday) {
    const [d, m, y] = user.birthday.split("/");
    const months = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    bdayInfo = `\n🎂 *Cumpleaños:* ${d} ${months[parseInt(m) - 1]} ${y}`;
    card.birthday = `${d} ${months[parseInt(m) - 1] || ""}`.trim();
  }

  const genreEmoji = user.genre === "hombre" ? "♂️" : user.genre === "mujer" ? "♀️" : "❓";
  const mentions = [targetId];
  if (user.partner) mentions.push(user.partner);

  const text =
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `🪞 *Perfil de ${tag}*\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `☆ Nivel ⋆ ${level}\n` +
    `☆ XP ⋆ ${currentXP}/${needed}\n` +
    `[${bar}]\n` +
    `☆ Mensajes ⋆ ${user.msgCount || 0}\n` +
    `☆ Género ⋆ ${genreEmoji} ${user.genre || "No establecido"}\n` +
    `${bdayInfo}` +
    `${user.hobby ? `\n☆ Pasatiempo ⋆ ${user.hobby}` : ""}` +
    `${user.description ? `\n☆ Bio ⋆ ${user.description}` : ""}` +
    `${partnerInfo}` +
    `${walletInfo}` +
    `${gachaInfo}\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`;

  // Tarjeta con la FOTO DE PERFIL real del usuario. Si algo falla → solo texto.
  try {
    const { resolveAvatarBuffer } = require("./lib/welcomeCard");
    const { buildProfileCard } = require("./lib/profileCard");
    const avatarBuffer = await resolveAvatarBuffer(sock, [targetId]).catch(() => null);

    // Puesto dentro de ESTE grupo/chat (por XP)
    const inChat = Object.values(data.users)
      .filter((u) => u.groupId === from)
      .sort((a, b) => (b.xp || 0) - (a.xp || 0));
    const pos = inChat.findIndex((u) => u.userId === targetId);

    const number = String(targetId).split("@")[0].split(":")[0];
    const isSelf = targetId === sender;
    const name = (isSelf && msg?.pushName) || user.name || `@${number}`;

    const png = await buildProfileCard({
      avatarBuffer,
      name,
      number: /^\d{6,}$/.test(number) ? number : "",
      bio: user.description || "",
      level, xp: currentXP, xpNeeded: needed, totalXp: user.xp || 0,
      // v2.6.95: en privado no hay «puesto en el grupo» que mostrar.
      rankPos: String(from).endsWith("@g.us") && pos >= 0 ? pos + 1 : null,
      rankTotal: String(from).endsWith("@g.us") ? (inChat.length || null) : null,
      msgs: user.msgCount || 0,
      genre: user.genre ? user.genre.charAt(0).toUpperCase() + user.genre.slice(1) : null,
      hobby: user.hobby || null,
      partner: user.partner ? `@${user.partner.split("@")[0]}` : null,
      ...card,
    });
    // Guardar el nombre visible para cuando otros vean este perfil
    if (isSelf && msg?.pushName && user.name !== msg.pushName) {
      try { user.name = String(msg.pushName).slice(0, 40); saveProfiles(data); } catch (_) {}
    }
    await sock.sendMessage(from, { image: png, caption: text, mentions }, { quoted: msg });
    return;
  } catch (e) {
    try { console.warn("[perfil] tarjeta con foto falló, envío texto:", e?.message || e); } catch (_) {}
  }

  await sock.sendMessage(from, { text, mentions }, { quoted: msg });
}

async function cmdLevel(sock, msg, sender, from, mentionedJid) {
  const targetId = mentionedJid || sender;
  const data = loadProfiles();
  const user = getProfileUser(data, targetId, from);
  const { level, currentXP, needed } = getLevelFromXP(user.xp);
  const bar = xpBar(currentXP, needed);
  const tag = `@${targetId.split("@")[0]}`;

  await sock.sendMessage(from, {
    text:
      `⚡ *Nivel de ${tag}*\n\n` +
      `🏅 Nivel: *${level}*\n` +
      `📊 XP: *${currentXP}/${needed}*\n` +
      `[${bar}]\n` +
      `🌟 XP Total: *${user.xp}*`,
    mentions: [targetId],
  }, { quoted: msg });
}

async function cmdLeaderboard(sock, msg, from, args) {
  const data = loadProfiles();
  const page = parseInt(args[0]) || 1;
  const perPage = 10;

  const groupUsers = Object.values(data.users).filter(u => u.groupId === from || u.userId + ":" + u.groupId === from + ":" + from);
  const allUsers = Object.values(data.users);
  const sorted = allUsers.sort((a, b) => b.xp - a.xp);
  const totalPages = Math.ceil(sorted.length / perPage);
  const slice = sorted.slice((page - 1) * perPage, page * perPage);

  if (!slice.length) {
    await sock.sendMessage(from, { text: `No hay usuarios en el ranking aún.` });
    return;
  }

  let text = `🏆 *Top Usuarios por XP* — Página ${page}/${totalPages || 1}\n\n`;
  slice.forEach((u, i) => {
    const pos = (page - 1) * perPage + i + 1;
    const emoji = pos === 1 ? "🥇" : pos === 2 ? "🥈" : pos === 3 ? "🥉" : `${pos}.`;
    const { level } = getLevelFromXP(u.xp);
    text += `${emoji} @${u.userId.split("@")[0]}\n`;
    text += `   ⚡ Nivel ${level} • 🌟 ${u.xp} XP\n\n`;
  });
  text += `_Usa !lb <página> para navegar_`;

  const mentions = slice.map(u => u.userId);
  await sock.sendMessage(from, { text, mentions }, { quoted: msg });
}

async function cmdSetDescription(sock, msg, sender, from, args) {
  const desc = args.join(" ");
  if (!desc) {
    await sock.sendMessage(from, { text: `Usa: *!setdesc <descripción>*` });
    return;
  }
  if (desc.length > 100) {
    await sock.sendMessage(from, { text: `❌ La descripción no puede tener más de 100 caracteres.` });
    return;
  }
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.description = desc;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Descripción actualizada.` }, { quoted: msg });
}

async function cmdDelDescription(sock, msg, sender, from) {
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.description = null;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Descripción eliminada.` }, { quoted: msg });
}

async function cmdSetGenre(sock, msg, sender, from, args) {
  const genre = args[0]?.toLowerCase();
  if (!genre || !["hombre", "mujer"].includes(genre)) {
    await sock.sendMessage(from, { text: `Usa: *!setgenre hombre* o *!setgenre mujer*` });
    return;
  }
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.genre = genre;
  saveProfiles(data);
  const emoji = genre === "hombre" ? "♂️" : "♀️";
  await sock.sendMessage(from, { text: `✅ Género establecido como *${genre}* ${emoji}` }, { quoted: msg });
}

async function cmdDelGenre(sock, msg, sender, from) {
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.genre = null;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Género eliminado.` }, { quoted: msg });
}

async function cmdSetBirthday(sock, msg, sender, from, args) {
  const date = args[0];
  if (!date) {
    await sock.sendMessage(from, { text: `Usa: *!setbirth <dia/mes/año>*\nEjemplo: *!setbirth 15/06/2000*` });
    return;
  }
  const parts = date.split("/");
  if (parts.length !== 3 || parts.some(p => isNaN(parseInt(p)))) {
    await sock.sendMessage(from, { text: `❌ Formato incorrecto. Usa: *!setbirth 15/06/2000*` });
    return;
  }
  const [d, m, y] = parts.map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > new Date().getFullYear()) {
    await sock.sendMessage(from, { text: `❌ Fecha inválida.` });
    return;
  }
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.birthday = date;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Cumpleaños establecido: *${date}* 🎂` }, { quoted: msg });
}

async function cmdDelBirthday(sock, msg, sender, from) {
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.birthday = null;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Cumpleaños eliminado.` }, { quoted: msg });
}

async function cmdSetHobby(sock, msg, sender, from, args) {
  const hobby = args.join(" ");
  if (!hobby) {
    await sock.sendMessage(from, { text: `Usa: *!sethobby <pasatiempo>*\nEjemplo: *!sethobby Ver anime*` });
    return;
  }
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.hobby = hobby;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Pasatiempo establecido: *${hobby}* 🎯` }, { quoted: msg });
}

async function cmdDelHobby(sock, msg, sender, from) {
  const data = loadProfiles();
  const user = getProfileUser(data, sender, from);
  user.hobby = null;
  saveProfiles(data);
  await sock.sendMessage(from, { text: `✅ Pasatiempo eliminado.` }, { quoted: msg });
}

// ── Matrimonio ───────────────────────────────────────────────────────────────
// Propuestas pendientes en memoria (ver cmdMarry, v2.6.221).
const marriageProposals = {};

function spouseWord(genre) {
  return genre === "mujer" ? "Esposa" : genre === "hombre" ? "Esposo" : "Esposx";
}

function marriedWord(genre) {
  return genre === "mujer" ? "casada" : genre === "hombre" ? "casado" : "casadx";
}

// v2.6.221 · !marry arreglado (sobre todo en privado).
// WhatsApp a veces nombra a la MISMA persona de dos formas: con su número
// (@s.whatsapp.net, a veces con sufijo de dispositivo :NN) o con su código
// interno @lid. La propuesta se guardaba con una forma y la respuesta llegaba
// con la otra → la comparación exacta fallaba y el bot hacía OTRA propuesta en
// vez de casarlos. Ahora main.js pasa en `opts` una identidad canónica
// (número real cuando se puede resolver) y TODAS las formas conocidas de cada
// persona; la propuesta se compara por esas identidades.
function _digits(jid) {
  return String(jid || "").split("@")[0].split(":")[0].replace(/[^0-9]/g, "");
}
function _idSet(list) {
  const out = new Set();
  for (const j of list || []) { const d = _digits(j); if (d) out.add(d); }
  return out;
}
function _overlap(a, b) {
  for (const x of a) if (b.has(x)) return true;
  return false;
}
// Propuestas pendientes: marriageProposals[scope] = [{ proposerKey, proposerIds, targetKey, targetIds, timer }]
// scope = el grupo, o "pv" en privados (así ambos lados coinciden aunque el
// chat llegue como @lid en un mensaje y como número en el otro).

async function cmdMarry(sock, msg, sender, from, mentionedJid, opts = {}) {
  if (!mentionedJid) {
    await sock.sendMessage(from, { text: `Usa: *!marry @usuario*` });
    return;
  }
  const isGroup = opts.isGroup != null ? !!opts.isGroup : String(from || "").endsWith("@g.us");
  // Clave de perfil (la misma que usan !profile/XP) y set de identidades.
  const senderKey = opts.senderKey || sender;
  const targetKey = opts.targetKey || mentionedJid;
  const senderIds = _idSet([sender, senderKey, ...(opts.senderAliases || [])]);
  const targetIds = _idSet([mentionedJid, targetKey, ...(opts.targetAliases || [])]);

  if (_overlap(senderIds, targetIds)) {
    const data0 = loadProfiles();
    const self0 = getProfileUser(data0, senderKey, from);
    await sock.sendMessage(from, { text: `❌ No puedes proponerte matrimonio a ti ${marriedWord(self0.genre)}.` });
    return;
  }

  const data = loadProfiles();
  const user = getProfileUser(data, senderKey, from);

  if (user.partner) {
    await sock.sendMessage(from, {
      text: `❌ Ya estás ${marriedWord(user.genre)} con @${user.partner.split("@")[0]}. Usa *!divorce* primero.`,
      mentions: [user.partner],
    });
    return;
  }

  const scope = isGroup ? from : "pv";
  const list = (marriageProposals[scope] = marriageProposals[scope] || []);

  // ¿La persona mencionada ya le había propuesto a quien escribe ahora? → se confirma.
  const idx = list.findIndex((p) => _overlap(p.proposerIds, targetIds) && _overlap(p.targetIds, senderIds));
  // Registro del otro: la clave con la que ESA persona hizo la propuesta
  // (su clave real de perfil), no la forma en que la mencionan ahora.
  const otherKey = idx >= 0 ? list[idx].proposerKey : targetKey;
  const target = getProfileUser(data, otherKey, from);

  if (target.partner) {
    await sock.sendMessage(from, {
      text: `❌ @${otherKey.split("@")[0]} ya está ${marriedWord(target.genre)} con @${target.partner.split("@")[0]}.`,
      mentions: [otherKey, target.partner],
    });
    return;
  }

  if (idx >= 0) {
    const p = list[idx];
    try { clearTimeout(p.timer); } catch (_) {}
    list.splice(idx, 1);
    user.partner = otherKey;
    target.partner = senderKey;
    saveProfiles(data);

    await sock.sendMessage(from, {
      text:
        `✩.･:｡≻───── ⋆♡⋆ ─────.•:｡✩\n` +
        `¡Se han Casado! ฅ^•ﻌ•^ฅ*:･ﾟ✧\n\n` +
        `•.¸♡ ${spouseWord(user.genre)} @${senderKey.split("@")[0]} ♡¸.•\n` +
        `•.¸♡ ${spouseWord(target.genre)} @${otherKey.split("@")[0]} ♡¸.•\n\n` +
        `\`Disfruten de su luna de miel\`\n\n` +
        `✩.･:｡≻───── ⋆♡⋆ ─────.•:｡✩`,
      mentions: [senderKey, otherKey],
    }, { quoted: msg });
    return;
  }

  // Nueva propuesta (reemplaza una anterior del mismo proponente), expira en 2 minutos.
  for (let i = list.length - 1; i >= 0; i--) {
    if (_overlap(list[i].proposerIds, senderIds)) { try { clearTimeout(list[i].timer); } catch (_) {} list.splice(i, 1); }
  }
  const prop = { proposerKey: senderKey, proposerIds: senderIds, targetKey, targetIds };
  prop.timer = setTimeout(() => {
    const l = marriageProposals[scope];
    if (!l) return;
    const i = l.indexOf(prop);
    if (i >= 0) l.splice(i, 1);
    if (!l.length) delete marriageProposals[scope];
  }, Number(opts.expireMs) || 120000);
  if (prop.timer && typeof prop.timer.unref === "function") prop.timer.unref();
  list.push(prop);

  await sock.sendMessage(from, {
    text:
      `♡ @${targetKey.split("@")[0]}, el usuario @${senderKey.split("@")[0]} te ha enviado una propuesta de matrimonio, ¿aceptas? •(=^●ω●^=)•\n\n` +
      `⚘ *Responde con:*\n` +
      `> ● *!marry @${senderKey.split("@")[0]}* para confirmar.\n` +
      `> ● La propuesta expirará en 2 minutos.`,
    mentions: [senderKey, targetKey],
  }, { quoted: msg });
}

async function cmdDivorce(sock, msg, sender, from, opts = {}) {
  const data = loadProfiles();
  const senderKey = opts.senderKey || sender;
  const user = getProfileUser(data, senderKey, from);

  if (!user.partner) {
    await sock.sendMessage(from, { text: `❌ No estás ${marriedWord(user.genre)} con nadie.` });
    return;
  }

  const exPartner = user.partner;
  const myIds = _idSet([sender, senderKey, ...(opts.senderAliases || [])]);
  const partnerIds = _idSet([exPartner, ...(opts.partnerAliases || [])]);
  user.partner = null;
  // v2.6.221 · Limpia la pareja en el registro del otro aunque esté guardado
  // con otra forma de su número (@lid / número / sufijo de dispositivo).
  const partnerUser = getProfileUser(data, exPartner, from);
  partnerUser.partner = null;
  for (const u of Object.values(data.users || {})) {
    if (!u || u.groupId !== from || !u.partner) continue;
    if (!_overlap(_idSet([u.userId]), partnerIds)) continue;
    if (_overlap(_idSet([u.partner]), myIds)) u.partner = null;
  }
  saveProfiles(data);

  await sock.sendMessage(from, {
    text:
      `💔 *@${senderKey.split("@")[0]}* se divorció de *@${exPartner.split("@")[0]}*.\n\n` +
      `_Fin de una historia..._ 😢`,
    mentions: [senderKey, exPartner],
  }, { quoted: msg });
}

// v2.6.222 · AFK mejorado:
//  - Avisa CADA vez que otro mensaje menciona o cita a alguien AFK (antes
//    había un silencio de 60 s por persona y por chat).
//  - Todas las menciones del mensaje, no solo la primera; si hay varios
//    AFK sale un solo aviso con todos.
//  - Reconoce a la persona aunque WhatsApp la mande como @lid, número o con
//    sufijo de dispositivo (:12@).
//  - Mandar !afk otra vez estando AFK solo cambia el motivo (antes decía
//    "dejaste de estar AFK" y lo volvía a poner).
//  - Anti-flood mínimo: si la MISMA persona cita/menciona al MISMO AFK más
//    de 3 veces en 10 s, se salta el aviso (solo spam real).
// Sigue: un solo aviso por mensaje entre todos los bots (claim por id) y
// solo el bot primario del grupo cuando hay uno (eso lo decide main.js).
const AFK_FLOOD_WINDOW_MS = 10_000;
const AFK_FLOOD_MAX = 3;
const __afkFlood = new Map(); // `${from}|${senderBare}|${targetBare}` -> [timestamps]

function afkBare(jid) {
  return String(jid || "").split("@")[0].split(":")[0].replace(/[^0-9a-zA-Z]/g, "");
}

function afkFloodAllow(key, now = Date.now()) {
  if (__afkFlood.size > 3000) {
    for (const [k, arr] of __afkFlood) if (!arr.length || now - arr[arr.length - 1] > AFK_FLOOD_WINDOW_MS) __afkFlood.delete(k);
  }
  const arr = (__afkFlood.get(key) || []).filter((t) => now - t < AFK_FLOOD_WINDOW_MS);
  arr.push(now);
  __afkFlood.set(key, arr);
  return arr.length <= AFK_FLOOD_MAX;
}

function cleanAfkReason(args) {
  const r = (Array.isArray(args) ? args.join(" ") : String(args || "")).replace(/\s+/g, " ").trim().slice(0, 200);
  return r || "Sin especificar";
}

// Registros AFK activos de este chat (cualquier forma de ID).
function afkRecordsIn(data, from) {
  const out = [];
  for (const u of Object.values(data.users || {})) {
    if (!u || u.groupId !== from) continue;
    if (typeof u.afk === "number" && u.afk > 0) out.push(u);
  }
  return out;
}

async function aliasBares(resolve, jid) {
  const set = new Set([afkBare(jid)]);
  if (typeof resolve === "function" && jid) {
    try {
      const r = await resolve(jid);
      for (const a of [r?.canon, ...(r?.aliases || [])]) if (a) set.add(afkBare(a));
    } catch (_) {}
  }
  set.delete("");
  return set;
}

async function cmdAfk(sock, msg, sender, from, args, opts = {}) {
  const data = loadProfiles();
  const reason = cleanAfkReason(args);
  // ¿Ya estaba AFK (en cualquier forma de su ID)? Entonces solo se
  // actualiza el motivo y se conserva desde cuándo está ausente.
  const mine = await aliasBares(opts.resolve, sender);
  const prev = afkRecordsIn(data, from).filter((u) => mine.has(afkBare(u.userId)));
  // Si ya estaba AFK se actualiza ese mismo registro (no se crea otro
  // con otra forma del ID).
  const user = prev[0] || getProfileUser(data, sender, from);
  const since = prev.reduce((m, u) => Math.min(m, u.afk), Infinity);
  const already = Number.isFinite(since);
  user.afk = already ? since : Date.now();
  user.afkReason = reason;
  for (const u of prev) if (u !== user) { u.afk = null; u.afkReason = ""; }
  saveProfiles(data);
  const tag = `@${sender.split("@")[0]}`;
  const text = already
    ? `💤 *${tag}* sigue AFK.\n> ○ Nuevo motivo » *${reason}*\n> ○ Ausente desde hace » *${formatTiempo(Date.now() - user.afk)}*`
    : `💤 *${tag}* estará AFK.\n> ○ Motivo » *${reason}*\n> _Si alguien te menciona o te cita, aviso que no estás._`;
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

// Se ejecuta en CADA mensaje (como addMessageXP):
// 1) Si el que envía estaba AFK, lo quita del modo AFK y le da recompensa en coins.
// 2) Si el mensaje menciona o cita a alguien que está AFK, avisa que está ausente.
// mentioned: string o lista de JIDs mencionados. opts.resolve(jid) →
// { canon, aliases } (main.js resolveUserIdentity). opts.isAfkCommand →
// el mensaje es el propio !afk (no se quita el AFK). opts.ignoreJids →
// IDs de bots (no se avisa por citar al bot).
const __afkMsgClaim = require("./lib/messageGuard").createClaim(10 * 60_000);

async function checkAfk(sock, msg, sender, from, mentioned, quotedSender, economy, opts = {}) {
  if (msg?.key?.id && !__afkMsgClaim(`${from}|${msg.key.id}`)) return;
  const data = loadProfiles();
  let afkHere = afkRecordsIn(data, from);
  if (!afkHere.length) return; // lo normal: nadie AFK en este chat → nada que hacer

  // Alias de cada registro AFK (pueden estar guardados como @lid o número).
  const recBares = new Map();
  for (const u of afkHere) recBares.set(u, await aliasBares(opts.resolve, u.userId));
  const matches = (bares) => afkHere.filter((u) => [...recBares.get(u)].some((b) => bares.has(b)));

  // 1) El que escribe vuelve.
  const senderBares = await aliasBares(opts.resolve, sender);
  if (!opts.isAfkCommand) {
    const back = matches(senderBares);
    if (back.length) {
      const since = back.reduce((m, u) => Math.min(m, u.afk), Infinity);
      const ms = Date.now() - since;
      const minutos = Math.floor(ms / 60000);
      const horas = Math.floor(ms / 3600000);
      let coins = minutos * 8;
      const bonos = Math.floor(horas / 3);
      for (let i = 0; i < bonos; i++) {
        coins += Math.floor(Math.random() * (1500 - 300 + 1)) + 300;
      }
      let recompensa = "";
      if (coins > 0 && economy) {
        try {
          const ecoData = economy.loadEconomy();
          const ecoUser = economy.getEcoUser(ecoData, sender);
          ecoUser.wallet = (ecoUser.wallet || 0) + coins;
          economy.saveEconomy(ecoData);
          recompensa = `\n> ○ Recompensa » *${coins} coins*`;
        } catch { /* economía no disponible, se ignora la recompensa */ }
      }
      for (const u of back) { u.afk = null; u.afkReason = ""; }
      saveProfiles(data);
      afkHere = afkHere.filter((u) => !back.includes(u));
      const tag = `@${sender.split("@")[0]}`;
      await sock.sendMessage(from, {
        text: `👋 *${tag}* dejaste de estar AFK.\n> ○ Tiempo inactivo » *${formatTiempo(ms)}*${recompensa}`,
        mentions: [sender],
      }, { quoted: msg });
    }
  }
  if (!afkHere.length) return;

  // 2) Menciones (todas) + mensaje citado.
  const list = [...(Array.isArray(mentioned) ? mentioned : [mentioned]), quotedSender].filter(Boolean);
  const ignore = new Set((opts.ignoreJids || []).map(afkBare).filter(Boolean));
  const senderKey = afkBare(sender);
  const found = new Map(); // registro AFK -> jid con el que se le mencionó
  for (const jid of [...new Set(list)]) {
    const bares = await aliasBares(opts.resolve, jid);
    if ([...bares].some((b) => senderBares.has(b) || ignore.has(b))) continue;
    for (const u of matches(bares)) if (!found.has(u)) found.set(u, jid);
  }
  if (!found.size) return;

  const lines = [];
  const mentions = [];
  const now = Date.now();
  for (const [u, jid] of found) {
    const tBare = afkBare(u.userId);
    if (!afkFloodAllow(`${from}|${senderKey}|${tBare}`, now)) continue;
    const tagJid = String(u.userId || jid);
    mentions.push(tagJid);
    lines.push(
      `💤 *@${tagJid.split("@")[0]}* está AFK.\n` +
      `> ○ Motivo » *${u.afkReason || "Sin especificar"}*\n` +
      `> ○ Tiempo inactivo » *${formatTiempo(now - u.afk)}*`
    );
  }
  if (!lines.length) return;
  await sock.sendMessage(from, { text: lines.join("\n\n"), mentions }, { quoted: msg });
}

// v2.6.185 · Inactividad de un usuario para la regla de !steal:
// AFK manda (inactivo desde que se puso AFK); si no, último mensaje
// visto en cualquier grupo (lastActiveAt, o lastXP histórico).
// Devuelve { known, inactiveMs, afk } — known=false si no hay dato.
function getInactivity(userId, groupId) {
  const data = loadProfiles();
  const bare = String(userId || "").split("@")[0].split(":")[0];
  let last = 0, afk = 0;
  for (const u of Object.values(data.users || {})) {
    const ub = String(u.userId || "").split("@")[0].split(":")[0];
    if (ub !== bare) continue;
    last = Math.max(last, u.lastActiveAt || 0, u.lastXP || 0);
    if (typeof u.afk === "number" && u.afk > 0) afk = Math.max(afk, u.afk);
  }
  if (afk) return { known: true, inactiveMs: Date.now() - afk, afk: true };
  if (last) return { known: true, inactiveMs: Date.now() - last, afk: false };
  return { known: false, inactiveMs: 0, afk: false };
}

module.exports = {
  getInactivity,
  cmdProfile, cmdLevel, cmdLeaderboard,
  cmdSetDescription, cmdDelDescription,
  cmdSetGenre, cmdDelGenre,
  cmdSetBirthday, cmdDelBirthday,
  cmdSetHobby, cmdDelHobby,
  cmdMarry, cmdDivorce,
  cmdAfk, checkAfk,
  addMessageXP, loadProfiles, getProfileUser, getLevelFromXP, xpForLevel,
  recordMessageStat, recordCommandStat, getMessageStats, getMessageRanking,
};
