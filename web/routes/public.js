const express = require("express");
const bridge = require("../lib/botBridge");
const { getCatalog } = require("../lib/commandsCatalog");
const sec = require("../lib/security");

// v2.6.212 · Cifra "con alias" (la misma que muestra el !menu del bot).
function aliasTotal() {
  try { return require("../../lib/cmdCounts").names(); } catch (_) { return 0; }
}

const router = express.Router();
const jsonLimiter = sec.createLimiter({ windowMs: 60 * 1000, max: 30 });

router.get("/", (req, res) => {
  const cat = getCatalog();
  res.render("home", {
    title: "Esdeath — Bot de WhatsApp",
    stats: { commands: cat.total, aliasTotal: aliasTotal(), categories: cat.categories.length, online: bridge.mainOnline() },
  });
});

router.get("/comandos", (req, res) => {
  const cat = getCatalog();
  res.render("commands", {
    title: "Comandos — Esdeath",
    categories: cat.categories,
    total: cat.total,
    aliasTotal: aliasTotal(),
    prefix: String(process.env.BOT_PREFIX || "!").slice(0, 3),
  });
});

router.get("/comandos.json", jsonLimiter.middleware(), (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(getCatalog());
});

module.exports = router;
