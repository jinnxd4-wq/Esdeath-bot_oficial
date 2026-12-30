/**
 * plugins/servidor.js
 * !servidor            → muestra CPU / RAM que está usando el bot
 * !setcpu <n|auto>     → cambia SERVER_CPUS en config.js y reinicia
 * !setram <n|auto>     → cambia SERVER_RAM_GB en config.js y reinicia
 *
 * Solo owners y solo desde el bot PRINCIPAL (un sub-bot no puede
 * reiniciar el proceso de todos). Añade "norestart" para guardar sin
 * reiniciar: !setcpu 3 norestart
 *
 * El reinicio usa exit(1), igual que !restart: Cafirexos/Pterodactyl lo
 * trata como caída y vuelve a arrancar el bot solo (si el auto-restart
 * del servidor está activado).
 */
const fs = require("fs");
const path = require("path");

const CONFIG_PATH = path.join(__dirname, "..", "config.js");

const KEYS = {
  setcpu: { key: "SERVER_CPUS", label: "CPU", min: 1, max: 32 },
  setcpus: { key: "SERVER_CPUS", label: "CPU", min: 1, max: 32 },
  setram: { key: "SERVER_RAM_GB", label: "RAM (GB)", min: 1, max: 64 },
};

/** Cambia `KEY: "..."` dentro de config.js sin tocar nada más. */
function writeConfigValue(key, value) {
  const src = fs.readFileSync(CONFIG_PATH, "utf8");
  const re = new RegExp(`^(\\s*${key}\\s*:\\s*)(["'])[^"'\\n]*\\2`, "m");
  let out;
  if (re.test(src)) {
    out = src.replace(re, `$1"${value}"`);
  } else {
    // La clave no existe (config.js viejo): se añade al final del objeto CONFIG.
    const end = src.indexOf("\n};");
    if (end === -1) throw new Error("No encontré el bloque CONFIG en config.js");
    out = src.slice(0, end) + `\n  ${key}: "${value}",` + src.slice(end);
  }
  if (out === src) return false;
  fs.writeFileSync(CONFIG_PATH + ".bak", src); // copia por si acaso
  const tmp = CONFIG_PATH + ".tmp";
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, CONFIG_PATH); // escritura atómica
  return true;
}

function readConfigValue(key) {
  try {
    const src = fs.readFileSync(CONFIG_PATH, "utf8");
    const m = src.match(new RegExp(`^\\s*${key}\\s*:\\s*["']([^"'\\n]*)["']`, "m"));
    return m ? m[1] : "";
  } catch (_) { return ""; }
}

function isSubBotSock(sock) {
  try {
    const { ACTIVE_SUBBOTS } = require("../subbots-engine");
    const id = String(sock?.user?.id || "").split(":")[0].split("@")[0];
    for (const [num, s] of ACTIVE_SUBBOTS) {
      if (s === sock || String(num) === id) return true;
    }
  } catch (_) {}
  return false;
}

function statusText(prefix) {
  const cpu = require("../lib/cpuInfo").getCpuInfo();
  let ram = null;
  try { ram = require("../lib/ramTier").getTier(); } catch (_) {}
  let limitMb = null;
  try { limitMb = require("../lib/memGuard").getMemLimitMb(); } catch (_) {}
  let subs = 0;
  try { subs = require("../subbots-engine").ACTIVE_SUBBOTS.size; } catch (_) {}
  const rss = Math.round(process.memoryUsage().rss / 1048576);
  const upH = (process.uptime() / 3600).toFixed(1);
  const cfgCpu = readConfigValue("SERVER_CPUS");
  const cfgRam = readConfigValue("SERVER_RAM_GB");
  return (
    `❄ *Servidor*\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `▸ CPU en uso: *${cpu.cpus}* (${cpu.source})\n` +
    `▸ Hilos de trabajo: *${process.env.UV_THREADPOOL_SIZE || 4}* · vídeos a la vez: *${cpu.heavySlots}*\n` +
    (ram ? `▸ RAM: *${ram.ramGb} GB* (${ram.source}) · límite: *${limitMb || ram.memLimitMb} MB*\n` : "") +
    (() => {
      // v2.6.221 · En modo 3 procesos: TOTAL + cada proceso (antes solo el principal).
      try {
        const fm = require("../lib/fleetMaster");
        const r = fm.isActive() ? fm.memReport() : null;
        if (r) {
          return `▸ RAM usada ahora (total): *${r.totalMb} MB* de ${r.limitMb} MB (${r.pct.toFixed(0)}%)\n` +
            r.procs.map((p) => `   · ${p.name}: *${p.rssMb != null ? p.rssMb : "—"} MB*` +
              (p.name === "principal" ? "" : ` · ${p.subs} subs`) +
              (p.heapMb != null ? ` _(heap ${p.heapMb} · buffers ${p.abMb != null ? p.abMb : "—"})_` : "") +
              (p.alive ? "" : " (caído)")).join("\n") + "\n";
        }
      } catch (_) {}
      return `▸ RAM usada ahora: *${rss} MB*\n`;
    })() +
    `▸ Sub-bots conectados: *${subs}*\n` +
    (() => { try { const fm = require("../lib/fleetMaster"); return fm.isActive() ? `▸ Procesos: ${fm.statusLine()}\n` : ""; } catch (_) { return ""; } })() +
    `▸ Encendido hace: *${upH} h*\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `config.js → SERVER_CPUS: "${cfgCpu}" · SERVER_RAM_GB: "${cfgRam}"\n\n` +
    `Cambiar:\n` +
    `• *${prefix}setcpu 3*  (o *auto*)\n` +
    `• *${prefix}setram 3*  (o *auto*)\n` +
    `> Se reinicia solo. Agrega *norestart* para solo guardar.`
  );
}

module.exports = {
  name: ["servidor", "server", "setcpu", "setcpus", "setram"],
  description: "Ver y cambiar CPU/RAM del servidor (owner)",
  ownerOnly: true,
  async run(ctx) {
    const { sock, args, reply, react, usedPrefix, command } = ctx;
    const prefix = usedPrefix || "!";
    const cmd = String(command || "").toLowerCase();

    if (cmd === "servidor" || cmd === "server") {
      await reply({ text: statusText(prefix) });
      return;
    }

    if (isSubBotSock(sock)) {
      await reply({ text: "⚠️ Esto solo se puede cambiar desde el bot *principal* (reinicia todo el servidor)." });
      return;
    }

    const def = KEYS[cmd];
    const raw = String(args[0] || "").trim().toLowerCase();
    const noRestart = args.some((a) => /^no-?restart|^sin-?reiniciar/i.test(String(a)));

    if (!raw) {
      await reply({ text: `Uso: *${prefix}${cmd} 3* o *${prefix}${cmd} auto*\n> Actual en config.js: "${readConfigValue(def.key)}"` });
      return;
    }

    let value;
    if (raw === "auto" || raw === "0") {
      value = "";
    } else {
      const n = Number(raw.replace(",", "."));
      if (!Number.isFinite(n) || n < def.min || n > def.max) {
        await reply({ text: `❌ Valor inválido. Usa un número de ${def.min} a ${def.max}, o *auto*.` });
        return;
      }
      value = String(cmd === "setram" ? n : Math.round(n));
    }

    let changed;
    try {
      changed = writeConfigValue(def.key, value);
    } catch (e) {
      await reply({ text: `❌ No pude guardar config.js: ${String(e?.message || e).slice(0, 200)}` });
      return;
    }

    const shown = value === "" ? "automático" : value;
    if (!changed) {
      await reply({ text: `ℹ️ ${def.label} ya estaba en *${shown}*. No hace falta reiniciar.` });
      return;
    }

    if (noRestart) {
      await react("✅");
      await reply({ text: `✅ ${def.label} guardado: *${shown}*.\n> Se aplicará en el próximo reinicio (*${prefix}restart*).` });
      return;
    }

    await react("♻️");
    await reply({ text: `✅ ${def.label} guardado: *${shown}*.\n♻️ Reiniciando el bot para aplicarlo...\n> Cuando vuelva, revisa con *${prefix}servidor*.` });
    try { require("../lib/restartNotice").request(ctx.from, cmd); } catch (_) {}
    setTimeout(() => {
      try {
        const main = require("../main");
        if (typeof main.gracefulShutdown === "function") return main.gracefulShutdown(`${cmd}`, 1);
      } catch (_) {}
      process.exit(1);
    }, 1500);
  },
};
