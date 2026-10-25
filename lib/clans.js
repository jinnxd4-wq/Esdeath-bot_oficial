/**
 * Sistema de clanes básico — Esdeath
 * Crear, unirse, salir, info, top, donar coins al banco del clan.
 */
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(process.cwd(), process.env.DATA_DIR || "data");
const CLANS_FILE = path.join(DATA_DIR, "clans.json");

let _cache = null;
let _writeQ = Promise.resolve();

function load() {
  if (_cache) return _cache;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(CLANS_FILE)) fs.writeFileSync(CLANS_FILE, JSON.stringify({ clans: {}, memberOf: {} }));
    _cache = JSON.parse(fs.readFileSync(CLANS_FILE, "utf8"));
    if (!_cache.clans) _cache.clans = {};
    if (!_cache.memberOf) _cache.memberOf = {};
  } catch {
    _cache = { clans: {}, memberOf: {} };
  }
  return _cache;
}

function save(data) {
  _cache = data;
  _writeQ = _writeQ
    .then(() => fs.promises.writeFile(CLANS_FILE, JSON.stringify(data, null, 2)))
    .catch(() => {});
}

function bare(jid) {
  return String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}

function slug(name) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
}

async function cmdClan(sock, msg, sender, from, args, economy) {
  const sub = String(args[0] || "").toLowerCase();
  const rest = args.slice(1);
  const data = load();
  const me = bare(sender);

  if (!sub || sub === "help" || sub === "ayuda") {
    const p = "!";
    return sock.sendMessage(from, {
      text:
        `⚔️ *Clanes*\n\n` +
        `• *${p}clan crear <nombre>* — Crear (cuesta 5000 coins)\n` +
        `• *${p}clan unirme <nombre>* — Unirse\n` +
        `• *${p}clan salir* — Abandonar\n` +
        `• *${p}clan info [nombre]* — Ver info\n` +
        `• *${p}clan top* — Ranking por banco\n` +
        `• *${p}clan donar <cantidad>* — Donar coins al clan\n` +
        `• *${p}clan miembros* — Lista de miembros\n`,
    }, { quoted: msg });
  }

  if (sub === "crear" || sub === "create") {
    const name = rest.join(" ").trim();
    if (!name || name.length < 3) {
      return sock.sendMessage(from, { text: "❌ Nombre mínimo 3 caracteres.\n*!clan crear <nombre>*" }, { quoted: msg });
    }
    if (data.memberOf[me]) {
      return sock.sendMessage(from, { text: "❌ Ya estás en un clan. Usa *!clan salir* primero." }, { quoted: msg });
    }
    const id = slug(name);
    if (!id || data.clans[id]) {
      return sock.sendMessage(from, { text: "❌ Ese nombre no está disponible." }, { quoted: msg });
    }
    const COST = 5000;
    try {
      const eco = economy.loadEconomy();
      const u = economy.getEcoUser(eco, sender);
      if ((u.wallet || 0) < COST) {
        return sock.sendMessage(from, { text: `❌ Necesitas *${COST} coins* para crear un clan.` }, { quoted: msg });
      }
      u.wallet -= COST;
      economy.saveEconomy(eco);
    } catch {
      return sock.sendMessage(from, { text: "❌ Error de economía." }, { quoted: msg });
    }
    data.clans[id] = {
      id,
      name,
      owner: me,
      members: [me],
      bank: 0,
      createdAt: Date.now(),
      desc: "",
    };
    data.memberOf[me] = id;
    save(data);
    return sock.sendMessage(from, {
      text: `⚔️ Clan *${name}* creado.\nID: \`${id}\`\nCosto: *${COST} coins*\nUsa *!clan donar* para el banco del clan.`,
    }, { quoted: msg });
  }

  if (sub === "unirme" || sub === "join") {
    const name = rest.join(" ").trim();
    const id = slug(name) || name.toLowerCase();
    const clan = data.clans[id] || Object.values(data.clans).find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (!clan) return sock.sendMessage(from, { text: "❌ Clan no encontrado." }, { quoted: msg });
    if (data.memberOf[me]) {
      return sock.sendMessage(from, { text: "❌ Ya estás en un clan." }, { quoted: msg });
    }
    if (clan.members.length >= 30) {
      return sock.sendMessage(from, { text: "❌ Clan lleno (máx. 30)." }, { quoted: msg });
    }
    clan.members.push(me);
    data.memberOf[me] = clan.id;
    save(data);
    return sock.sendMessage(from, { text: `✅ Te uniste a *${clan.name}*.` }, { quoted: msg });
  }

  if (sub === "salir" || sub === "leave") {
    const cid = data.memberOf[me];
    if (!cid || !data.clans[cid]) {
      return sock.sendMessage(from, { text: "❌ No estás en ningún clan." }, { quoted: msg });
    }
    const clan = data.clans[cid];
    if (clan.owner === me && clan.members.length > 1) {
      return sock.sendMessage(from, {
        text: "❌ Eres el líder y hay más miembros. Transfiere el liderazgo o echa a todos primero.\n_(Por ahora: los demás deben salir)_",
      }, { quoted: msg });
    }
    clan.members = clan.members.filter((m) => m !== me);
    delete data.memberOf[me];
    if (clan.members.length === 0) delete data.clans[cid];
    else if (clan.owner === me) clan.owner = clan.members[0];
    save(data);
    return sock.sendMessage(from, { text: `👋 Saliste del clan *${clan.name}*.` }, { quoted: msg });
  }

  if (sub === "info") {
    let clan = null;
    if (rest.length) {
      const id = slug(rest.join(" "));
      clan = data.clans[id] || Object.values(data.clans).find((c) => c.name.toLowerCase() === rest.join(" ").toLowerCase());
    } else {
      const cid = data.memberOf[me];
      clan = cid ? data.clans[cid] : null;
    }
    if (!clan) return sock.sendMessage(from, { text: "❌ No hay clan que mostrar. Únete o indica un nombre." }, { quoted: msg });
    return sock.sendMessage(from, {
      text:
        `⚔️ *${clan.name}*\n` +
        `▸ ID: \`${clan.id}\`\n` +
        `▸ Líder: ${clan.owner}\n` +
        `▸ Miembros: *${clan.members.length}/30*\n` +
        `▸ Banco: *${Number(clan.bank || 0).toLocaleString("es-ES")} coins*\n` +
        (clan.desc ? `▸ Bio: ${clan.desc}\n` : ""),
    }, { quoted: msg });
  }

  if (sub === "miembros" || sub === "members") {
    const cid = data.memberOf[me];
    const clan = cid ? data.clans[cid] : null;
    if (!clan) return sock.sendMessage(from, { text: "❌ No estás en un clan." }, { quoted: msg });
    const list = clan.members.map((m, i) => `${i + 1}. ${m}${m === clan.owner ? " 👑" : ""}`).join("\n");
    return sock.sendMessage(from, { text: `⚔️ *${clan.name}* — miembros\n\n${list}` }, { quoted: msg });
  }

  if (sub === "top") {
    const ranked = Object.values(data.clans)
      .sort((a, b) => (b.bank || 0) - (a.bank || 0))
      .slice(0, 10);
    if (!ranked.length) return sock.sendMessage(from, { text: "No hay clanes aún." }, { quoted: msg });
    const lines = ranked.map((c, i) => `${i + 1}. *${c.name}* — ${Number(c.bank || 0).toLocaleString("es-ES")} coins (${c.members.length} miembros)`);
    return sock.sendMessage(from, { text: `🏆 *Top clanes*\n\n${lines.join("\n")}` }, { quoted: msg });
  }

  if (sub === "donar" || sub === "donate") {
    const amount = parseInt(rest[0], 10);
    if (!Number.isFinite(amount) || amount <= 0) {
      return sock.sendMessage(from, { text: "Uso: *!clan donar <cantidad>*" }, { quoted: msg });
    }
    const cid = data.memberOf[me];
    const clan = cid ? data.clans[cid] : null;
    if (!clan) return sock.sendMessage(from, { text: "❌ No estás en un clan." }, { quoted: msg });
    try {
      const eco = economy.loadEconomy();
      const u = economy.getEcoUser(eco, sender);
      if ((u.wallet || 0) < amount) {
        return sock.sendMessage(from, { text: "❌ No tienes suficientes coins." }, { quoted: msg });
      }
      u.wallet -= amount;
      economy.saveEconomy(eco);
      clan.bank = (clan.bank || 0) + amount;
      save(data);
      return sock.sendMessage(from, {
        text: `✅ Donaste *${amount.toLocaleString("es-ES")} coins* a *${clan.name}*.\nBanco del clan: *${clan.bank.toLocaleString("es-ES")}*`,
      }, { quoted: msg });
    } catch {
      return sock.sendMessage(from, { text: "❌ Error." }, { quoted: msg });
    }
  }

  return sock.sendMessage(from, { text: "Subcomando desconocido. Usa *!clan ayuda*." }, { quoted: msg });
}

module.exports = { cmdClan, load };
