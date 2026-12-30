/**
 * lib/restartNotice.js — "Ya volví" después de !restart / !setcpu / !setram.
 *
 * Antes de reiniciar se guarda en disco a qué chat avisar. Cuando el bot
 * principal vuelve a conectarse, manda "✅ Bot reiniciado (tardó Xs)" ahí
 * y borra la marca. Si pasan más de 15 min, la marca se ignora.
 */
const fs = require("fs");
const path = require("path");

function file() {
  let dir = "data";
  try { dir = require("../settings").storage.dataDir || dir; } catch (_) {}
  dir = path.isAbsolute(dir) ? dir : path.join(__dirname, "..", dir);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  return path.join(dir, "restart-notice.json");
}

function request(chat, reason = "restart", quotedKey = null) {
  // Avisa al vigilante que es un reinicio pedido (vuelve a prender sin espera).
  try { if (typeof process.send === "function") process.send({ type: "esdeath-restart" }); } catch (_) {}
  try {
    fs.writeFileSync(file(), JSON.stringify({ chat, reason, at: Date.now(), key: quotedKey || null }));
  } catch (_) {}
}

async function consume(sock) {
  let data;
  const f = file();
  try { data = JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return; }
  try { fs.unlinkSync(f); } catch (_) {}
  if (!data?.chat || Date.now() - Number(data.at || 0) > 15 * 60 * 1000) return;
  const secs = Math.max(1, Math.round((Date.now() - data.at) / 1000));
  let extra = "";
  try {
    const c = require("./cpuInfo").getCpuInfo();
    const r = require("./ramTier").getTier();
    extra = `\n> CPU: ${c.cpus} · RAM: ${r.ramGb} GB`;
  } catch (_) {}
  try {
    await sock.sendMessage(data.chat, { text: `✅ *Bot reiniciado* (tardó ${secs}s)${extra}` });
  } catch (_) {}
}

module.exports = { request, consume };
