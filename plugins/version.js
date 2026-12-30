/**
 * plugins/version.js — !version / !ver / !botversion
 * Diagnóstico rápido de qué código está corriendo este socket.
 * No expone rutas, claves ni URLs.
 */
const fs = require("fs");
const path = require("path");

const BUILD_TAG = "2026-12-30 · v2.6.227 Escudo";

function readVersion() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")
    );
    return String(pkg.version || "");
  } catch (_) {
    return "";
  }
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

function uptimeText() {
  const s = Math.floor(process.uptime());
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h ${m} min`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}

// v2.6.220 · Modo varios procesos (FLEET_WORKERS): subs y RAM de cada uno.
function fleetText() {
  try {
    const fm = require("../lib/fleetMaster");
    if (!fm.isActive()) return `▸ Procesos: *1* (FLEET_WORKERS=0)\n`;
    const s = fm.fleetSummary();
    const r = fm.memReport ? fm.memReport() : null; // v2.6.221 · total de los 3 procesos
    const lines = s.list.map((x) => `   · worker ${x.id}: *${x.subs}* subs · ${x.rssMb != null ? `${x.rssMb} MB` : "—"}${x.alive ? "" : " (caído)"}`);
    return `▸ Procesos: *${s.workers + 1}* (principal ${s.main.rssMb} MB + ${s.workers} de sub-bots)\n${lines.join("\n")}\n` +
      (r ? `   · RAM total: *${r.totalMb}* / ${r.limitMb} MB (${r.pct.toFixed(0)}%)\n` : "");
  } catch (_) {
    return "";
  }
}

function nodeMem() {
  try {
    const m = process.memoryUsage();
    return `${Math.round(m.rss / 1048576)} MB RSS`;
  } catch (_) {
    return "—";
  }
}

// v2.6.226 · Qué librería de WhatsApp quedó instalada de verdad.
function libText() {
  try {
    const pkg = require("@whiskeysockets/baileys/package.json");
    const ok = pkg.name === "baileys-esdeath";
    return `▸ WhatsApp: *${pkg.name}@${pkg.version}*${ok ? "" : " ⚠️ (falta npm install)"}\n`;
  } catch (_) {
    return "";
  }
}

module.exports = {
  name: ["version", "ver", "botversion"],
  description: "Muestra la versión del código que corre este bot",
  ownerOnly: false,
  async run(ctx) {
    const { sock, reply, usedPrefix, command } = ctx;
    const version = readVersion() || "2.6.227";
    const kind = isSubBotSock(sock) ? "Sub-bot" : "Principal";
    await reply({
      text:
        `❄ *Esdeath* — *${version}*\n` +
        `▸ Build: *${BUILD_TAG}*\n` +
        `▸ Tipo: *${kind}*\n` +
        `▸ Encendido: *${uptimeText()}*\n` +
        `▸ Memoria: *${nodeMem()}*\n` +
        fleetText() +
        libText() +
        `▸ Node: *${process.version}*\n` +
        `▸ IA: FreeLLMAPI → Alyacore → Pollinations\n\n` +
        `> Si otro bot del grupo no responde a *${usedPrefix || "!"}${command}*, ese sigue con código viejo.`,
    });
  },
};
