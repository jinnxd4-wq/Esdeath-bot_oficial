#!/usr/bin/env node
// tools/verify-baileys.js — v2.6.89 (actualizado v2.6.219 para Baileys 7.3.1)
// Comprueba, contra la librería REAL instalada, que existe todo lo que el bot
// usa de Baileys (exports, métodos del socket, campos proto y claves de
// sendMessage como album / sections / stickers). No envía nada a WhatsApp.
//   uso:  node tools/verify-baileys.js
// Pega la salida completa si algo sale en ✖.
"use strict";
const fs = require("fs");
const path = require("path");

const PKG = "@whiskeysockets/baileys";
let ok = 0, bad = 0, warn = 0;
const pass = (m) => { ok++; console.log("  ✔", m); };
const fail = (m) => { bad++; console.log("  ✖", m); };
const note = (m) => { warn++; console.log("  ⚠", m); };

function walk(dir, out = []) {
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") walk(f, out); }
    else if (/\.(js|cjs|mjs)$/.test(e.name)) out.push(f);
  }
  return out;
}

(async () => {
  let pkgDir, pkgJson, B;
  try {
    pkgJson = require(PKG + "/package.json");
    pkgDir = path.dirname(require.resolve(PKG + "/package.json"));
  } catch (e) { console.log("✖ No está instalado", PKG, "— ejecuta npm install"); process.exit(1); }
  console.log(`📦 ${pkgJson.name}@${pkgJson.version}  (${pkgDir})`);
  try { B = require(PKG); } catch (e) {
    try { B = await import(PKG); } catch (e2) { console.log("✖ No carga:", e2.message); process.exit(1); }
  }
  const pick = (n) => B[n] ?? (B.default && typeof B.default === "object" ? B.default[n] : undefined);

  console.log("\n1) Exports que usa el bot");
  const makeWASocket = typeof B.default === "function" ? B.default : pick("makeWASocket");
  typeof makeWASocket === "function" ? pass("makeWASocket") : fail("makeWASocket");
  for (const n of ["useMultiFileAuthState", "makeCacheableSignalKeyStore", "DisconnectReason",
    "fetchLatestBaileysVersion", "downloadMediaMessage", "downloadContentFromMessage",
    "generateWAMessageFromContent", "prepareWAMessageMedia", "proto", "delay", "initAuthCreds"]) {
    pick(n) !== undefined ? pass(n) : fail(n + " (falta)");
  }
  for (const n of ["handleViewOnce", "useSqliteAuthState", "generateMessageIDV2", "Browsers"]) {
    pick(n) !== undefined ? pass(n + " (opcional)") : note(n + " no existe (el bot lo tolera)");
  }

  console.log("\n2) Campos proto");
  const proto = pick("proto");
  const P = (p) => p.split(".").reduce((o, k) => (o ? o[k] : undefined), proto);
  for (const p of ["Message.InteractiveMessage", "Message.InteractiveMessage.NativeFlowMessage",
    "Message.InteractiveResponseMessage", "Message.AlbumMessage", "Message.StickerPackMessage",
    "Message.ListMessage", "Message.ButtonsMessage", "Message.StickerMessage"]) {
    P(p) ? pass("proto." + p) : fail("proto." + p);
  }
  // El bot no usa la clase ViewOnceMessage (solo el campo viewOnceMessage).
  P("Message.ViewOnceMessage") ? pass("proto.Message.ViewOnceMessage (opcional)") : note("proto.Message.ViewOnceMessage no existe (el bot no la usa)");
  try {
    const f = Object.keys(P("Message")?.fields || {});
    f.includes("audioStickerMessage") ? pass("Message.audioStickerMessage (sticker con sonido)") : note("sin audioStickerMessage: !smusic usará lib/protoPatch.js");
  } catch { /* ignore */ }

  console.log("\n3) Claves de sendMessage soportadas (buscadas en el código de la librería)");
  const src = walk(path.join(pkgDir, "lib")).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  // v2.6.219 · Con 7.3.1 los atajos del fork (album:[...], sections,
  // buttons, interactiveButtons, cover+stickers) los convierte
  // lib/baileysCompat.js a interactive / stickerPack / album oficial.
  const keys = [
    ["interactive (botones/listas 7.3.1)", /buildInteractiveContent|['"]interactive['"]\s+in/],
    ["stickerPack (7.3.1)", /stickerPack/],
    ["album", /['"]album['"]\s+in|\.album\b/],
    ["sections / buttonText (lista)", /\bsections\b[\s\S]{0,400}\bbuttonText\b|\bbuttonText\b[\s\S]{0,400}\bsections\b/],
    ["buttons (botones)", /\bbuttons\b/],
    ["interactiveButtons", /interactiveButtons/],
    ["cover + stickers (sticker pack)", /\bcover\b[\s\S]{0,600}\bstickers\b|prepareStickerPackMessage/],
    ["albumParentKey", /albumParentKey/],
    ["sticker-pack (HKDF/ruta)", /sticker-pack/],
    ["biz node automático", /tag:\s*['"]biz['"]/],
    ["ptv (nota de vídeo)", /\bptv\b/],
    ["viewOnce", /viewOnce/],
  ];
  for (const [name, re] of keys) re.test(src) ? pass(name) : note(`${name}: no aparece en la librería`);

  console.log("\n3b) Adaptador lib/baileysCompat.js (atajos del fork → 7.3.1)");
  try {
    const compat = require(path.join(__dirname, "..", "lib", "baileysCompat"));
    const gen = pick("generateWAMessageContent");
    const samples = [
      ["lista", { text: "t", buttonText: "Ver", sections: [{ title: "s", rows: [{ title: "r", rowId: "x" }] }] }, "interactiveMessage"],
      ["botones", { text: "t", buttons: [{ buttonId: "a", buttonText: { displayText: "A" }, type: 1 }] }, "interactiveMessage"],
      ["interactiveButtons", { text: "t", interactiveButtons: [{ name: "quick_reply", buttonParamsJson: "{\"display_text\":\"A\",\"id\":\"a\"}" }] }, "interactiveMessage"],
    ];
    for (const [name, c, field] of samples) {
      try {
        const out = compat.convertContent(c);
        const m = typeof gen === "function" ? await gen(out, { upload: async () => ({}) }) : null;
        m && m[field] ? pass(`adaptador: ${name} → ${field}`) : (m ? fail(`adaptador: ${name} no generó ${field}`) : note(`adaptador: ${name} convertido (sin generateWAMessageContent para probar)`));
      } catch (e) { fail(`adaptador: ${name} → ${e?.message || e}`); }
    }
  } catch (e) { fail("lib/baileysCompat.js no carga: " + (e?.message || e)); }

  console.log("\n4) Socket (sin conectar a WhatsApp)");
  try {
    const initAuthCreds = pick("initAuthCreds");
    const sock = makeWASocket({
      auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } },
      printQRInTerminal: false,
      logger: { level: "silent", child() { return this; }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} },
    });
    const must = ["sendMessage", "relayMessage", "requestPairingCode", "groupMetadata", "updateMediaMessage",
      "waUploadToServer", "sendPresenceUpdate", "readMessages", "onWhatsApp", "groupParticipantsUpdate",
      "profilePictureUrl", "updateProfilePicture", "sendReceipt", "end", "logout"];
    for (const m of must) typeof sock[m] === "function" ? pass("sock." + m) : fail("sock." + m);
    if (sock.ev?.on) pass("sock.ev.on"); else fail("sock.ev.on");
    try { sock.end(new Error("verify")); } catch {}
    try { sock.ws?.close?.(); } catch {}
  } catch (e) { fail("makeWASocket lanzó error: " + (e?.message || e)); }

  console.log(`\nResultado: ${ok} ✔  ${bad} ✖  ${warn} ⚠`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
