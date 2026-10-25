const express = require("express");
const { v4: uuidv4 } = require("uuid");
const { requireAuth } = require("../middleware/auth");
const {
  listSubbots,
  countSubbots,
  createSubbot,
  updateSubbotStatus,
  getSubbot,
  isPremiumUser,
} = require("../db");
const { listCountries, normalizePhone } = require("../lib/countries");

const router = express.Router();

function maxSlots(user) {
  const prem = isPremiumUser(user);
  const n = prem
    ? Number(process.env.MAX_SUBBOTS_PREMIUM || 5)
    : Number(process.env.MAX_SUBBOTS_PER_USER || 2);
  return n;
}

async function requestPairingFromBot(phone, type, userId) {
  // Mismo proceso: el bot inyecta el generador real
  if (typeof global.__esdeathPairHandler === "function") {
    try {
      return await global.__esdeathPairHandler(phone, type, userId);
    } catch (e) {
      return { ok: false, error: e.message || "Error generando código" };
    }
  }
  const base = (process.env.BOT_API_URL || "").replace(/\/$/, "");
  if (!base) {
    // Modo demo: código ficticio
    const demo = Array.from({ length: 8 }, () =>
      "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]
    ).join("");
    return { ok: true, pairingCode: demo, demo: true };
  }
  try {
    const res = await fetch(`${base}/api/pair`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Secret": process.env.BOT_API_SECRET || "",
      },
      body: JSON.stringify({ phone, type, userId }),
      signal: AbortSignal.timeout(25000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data.error || `Error del bot (${res.status})` };
    }
    return { ok: true, pairingCode: data.pairingCode, sessionId: data.sessionId };
  } catch (e) {
    return { ok: false, error: e.message || "No se pudo contactar al bot" };
  }
}

router.get("/dashboard", requireAuth, (req, res) => {
  const bots = listSubbots(req.user.id);
  const slots = maxSlots(req.user);
  const used = countSubbots(req.user.id);
  res.render("dashboard", {
    title: "Panel — Esdeath",
    user: req.user,
    bots,
    slots,
    used,
    premium: isPremiumUser(req.user),
    error: req.query.error || null,
    success: req.query.success || null,
  });
});

router.get("/pair", requireAuth, (req, res) => {
  const slots = maxSlots(req.user);
  const used = countSubbots(req.user.id);
  res.render("pair", {
    title: "Vincular sub-bot — Esdeath",
    user: req.user,
    slots,
    used,
    premium: isPremiumUser(req.user),
    error: null,
    pairing: null,
    countries: listCountries(),
  });
});

router.post("/pair", requireAuth, async (req, res) => {
  const slots = maxSlots(req.user);
  const used = countSubbots(req.user.id);
  let type = String(req.body.type || "normal").toLowerCase();
  if (type !== "premium") type = "normal";

  const renderErr = (error) =>
    res.render("pair", {
      title: "Vincular sub-bot — Esdeath",
      user: req.user,
      slots,
      used,
      premium: isPremiumUser(req.user),
      error,
      pairing: null,
      countries: listCountries(),
    });

  if (used >= slots) {
    return renderErr(`Has alcanzado el límite de sub-bots (${slots}).`);
  }

  // País + número local (recomendado) o pegar número completo
  const normalized = normalizePhone({
    countryIso: req.body.country || "CU",
    national: req.body.national || "",
    full: req.body.phone || "",
  });
  if (!normalized.ok) {
    return renderErr(normalized.error);
  }
  const phone = normalized.phone;

  if (type === "premium" && !isPremiumUser(req.user)) {
    return renderErr("Tu cuenta no tiene premium. Elige Normal o adquiere premium.");
  }

  const result = await requestPairingFromBot(phone, type, req.user.id);
  if (!result.ok) {
    return renderErr(result.error || "No se pudo generar el código.");
  }

  const sub = createSubbot({
    id: uuidv4(),
    userId: req.user.id,
    phone,
    type,
  });

  const formatted =
    String(result.pairingCode || "")
      .replace(/[^A-Za-z0-9]/g, "")
      .match(/.{1,4}/g)
      ?.join("-") || result.pairingCode;

  res.render("pair", {
    title: "Código de vinculación — Esdeath",
    user: req.user,
    slots,
    used: used + 1,
    premium: isPremiumUser(req.user),
    error: null,
    pairing: {
      code: formatted,
      phone,
      type,
      subId: sub.id,
      demo: Boolean(result.demo),
    },
  });
});

router.post("/pair/:id/connected", requireAuth, (req, res) => {
  const sub = getSubbot(req.params.id);
  if (!sub || sub.user_id !== req.user.id) {
    return res.redirect("/dashboard?error=" + encodeURIComponent("Sub-bot no encontrado."));
  }
  updateSubbotStatus(sub.id, "connected");
  res.redirect("/dashboard?success=" + encodeURIComponent("Sub-bot marcado como conectado."));
});

router.post("/pair/:id/delete", requireAuth, (req, res) => {
  const sub = getSubbot(req.params.id);
  if (!sub || sub.user_id !== req.user.id) {
    return res.redirect("/dashboard?error=" + encodeURIComponent("Sub-bot no encontrado."));
  }
  updateSubbotStatus(sub.id, "deleted");
  res.redirect("/dashboard?success=" + encodeURIComponent("Sub-bot eliminado de tu lista."));
});

module.exports = router;
