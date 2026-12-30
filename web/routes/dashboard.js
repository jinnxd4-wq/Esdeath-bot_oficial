const express = require("express");
const { v4: uuidv4 } = require("uuid");
const { requireAuth } = require("../middleware/auth");
const db = require("../db");
const bridge = require("../lib/botBridge");
const premiumCodes = require("../../lib/premiumCodes"); // v2.6.55 · canje de tokens en /pair
const sec = require("../lib/security");
const { listCountries, normalizePhone } = require("../lib/countries");

const router = express.Router();

const pairUserLimiter = sec.createLimiter({ windowMs: 10 * 60 * 1000, max: 4, message: "Has pedido demasiados códigos." });
const pairIpLimiter = sec.createLimiter({ windowMs: 10 * 60 * 1000, max: 12, message: "Demasiados códigos desde tu red." });
const actionLimiter = sec.createLimiter({ windowMs: 60 * 1000, max: 20 });
const busy = new Set(); // evita dobles clics sobre el mismo sub-bot

function maxSlots(user) {
  return isPremium(user)
    ? Number(process.env.MAX_SUBBOTS_PREMIUM || 5)
    : Number(process.env.MAX_SUBBOTS_PER_USER || 2);
}
const isPremium = (u) => db.isPremiumUser(u);

function memInfo() {
  try {
    const m = process.memoryUsage();
    return { memRss: `${Math.round(m.rss / 1024 / 1024)} MB`, memHeap: `${Math.round(m.heapUsed / 1024 / 1024)} MB` };
  } catch {
    return { memRss: "—", memHeap: "—" };
  }
}

function uptimeHuman() {
  const s = Math.floor(process.uptime());
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s % 60}s`;
}

/** Fila de la base → modelo de vista con estado en vivo (y sincroniza la base). */
function viewModel(row) {
  const st = bridge.syncRow(row, db);
  return {
    id: row.id,
    phone: row.phone,
    type: row.type,
    created_at: row.created_at,
    connected_at: row.connected_at,
    st,
    // acciones válidas según el estado real
    canStop: st.key === "online",
    canRestart: (st.key === "offline" || st.key === "unknown") && bridge.hasSavedSession(row.phone),
    canStart: st.key === "offline" && bridge.available(),
  };
}

async function requestPairingFromBot(phone, type, userId, extra) {
  if (typeof global.__esdeathPairHandler === "function") {
    try {
      return await global.__esdeathPairHandler(phone, type, userId, extra);
    } catch (e) {
      return { ok: false, error: e.message || "Error generando código" };
    }
  }
  const base = (process.env.BOT_API_URL || "").replace(/\/$/, "");
  if (!base) {
    if (process.env.WEB_DEMO === "1") {
      const demo = Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
      return { ok: true, pairingCode: demo, demo: true };
    }
    return { ok: false, error: "El bot todavía está iniciando. Inténtalo de nuevo en unos segundos." };
  }
  try {
    const res = await fetch(`${base}/api/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Secret": process.env.BOT_API_SECRET || "" },
      body: JSON.stringify({ phone, type, userId, premiumUntil: extra && extra.premiumUntil }),
      signal: AbortSignal.timeout(25000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || `Error del bot (${res.status})` };
    return { ok: true, pairingCode: data.pairingCode, sessionId: data.sessionId };
  } catch (e) {
    return { ok: false, error: e.message || "No se pudo contactar al bot" };
  }
}

// ── Panel ───────────────────────────────────────────────────────────────────
router.get("/dashboard", requireAuth, (req, res) => {
  const bots = db.listVisibleSubbots(req.user.id).map(viewModel);
  res.render("dashboard", {
    title: "Panel — Esdeath",
    user: sec.safeUser(req.user),
    bots,
    slots: maxSlots(req.user),
    used: db.countSubbots(req.user.id),
    premium: isPremium(req.user),
    botOnline: bridge.mainOnline(),
    engine: bridge.available(),
    memRss: memInfo().memRss,
  });
});

/** Estado en vivo para el sondeo del panel (cada pocos segundos). */
router.get("/api/subbots/status", requireAuth, (req, res) => {
  res.set("Cache-Control", "no-store");
  const bots = db.listVisibleSubbots(req.user.id).map((r) => {
    const v = viewModel(r);
    return { id: v.id, key: v.st.key, label: v.st.label, tone: v.st.tone, secondsLeft: v.st.secondsLeft || 0, canStop: v.canStop, canRestart: v.canRestart };
  });
  res.json({ ok: true, botOnline: bridge.mainOnline(), used: db.countSubbots(req.user.id), bots, ts: Date.now() });
});

router.get("/stats", requireAuth, (req, res) => {
  const bots = db.listVisibleSubbots(req.user.id).map(viewModel);
  const mem = memInfo();
  let levelTop = [];
  try {
    // Privacidad: el ranking trae números de WhatsApp reales; se muestran solo los últimos 4 dígitos.
    levelTop = require("../../lib/leveling").leaderboard(10).map((u) => {
      const d = String((u && u.id) || "").replace(/\D/g, "");
      return { ...u, id: d ? `••••${d.slice(-4)}` : "••••" };
    });
  } catch {}
  res.render("stats", {
    title: "Estadísticas — Esdeath",
    user: sec.safeUser(req.user),
    slots: maxSlots(req.user),
    used: db.countSubbots(req.user.id),
    premium: isPremium(req.user),
    activeBots: bots.filter((b) => b.st.key === "online").length,
    pendingBots: bots.filter((b) => b.st.key === "pending").length,
    botOnline: bridge.mainOnline(),
    processUptime: uptimeHuman(),
    memRss: mem.memRss,
    memHeap: mem.memHeap,
    levelTop,
  });
});

// ── Vincular ────────────────────────────────────────────────────────────────
function pairView(req, extra = {}) {
  return {
    title: "Vincular sub-bot — Esdeath",
    user: sec.safeUser(req.user),
    slots: maxSlots(req.user),
    used: db.countSubbots(req.user.id),
    premium: isPremium(req.user),
    error: null,
    pairing: null,
    countries: listCountries(),
    ttl: Math.max(30, Math.round(bridge.PENDING_TTL_MS / 1000) - 5),
    form: {},
    ...extra,
  };
}

router.get("/pair", requireAuth, (req, res) => res.render("pair", pairView(req)));

router.post("/pair", requireAuth, pairIpLimiter.middleware(), async (req, res, next) => {
  // Express 4 no captura errores de funciones async: sin este try la petición
  // se quedaba colgada y el error salía como unhandledRejection.
  try {
  const form = { country: String(req.body.country || "CU").slice(0, 3), national: String(req.body.national || "").slice(0, 20), type: req.body.type === "premium" ? "premium" : "normal", token: String(req.body.token || "").trim().slice(0, 32) };
  const renderErr = (error, status = 400) => res.status(status).render("pair", pairView(req, { error, form }));

  // Solo cuentan los códigos que de verdad se piden al bot: equivocarse al teclear el número no bloquea.
  const wait = pairUserLimiter.blocked(req.user.id);
  if (wait) {
    res.setHeader("Retry-After", String(wait));
    return renderErr(`Has pedido demasiados códigos. Espera ${Math.ceil(wait / 60)} min antes de intentarlo otra vez.`, 429);
  }

  let type = form.type;
  const slots = maxSlots(req.user);

  // Limpia filas pendientes caducadas antes de contar el cupo
  db.listVisibleSubbots(req.user.id).forEach((r) => bridge.syncRow(r, db));
  if (db.countSubbots(req.user.id) >= slots) return renderErr(`Has alcanzado el límite de sub-bots (${slots}).`);

  const normalized = normalizePhone({ countryIso: form.country, national: form.national, full: req.body.phone || "" });
  if (!normalized.ok) return renderErr(normalized.error);
  const phone = normalized.phone;

  if (type === "premium" && !isPremium(req.user) && !form.token) {
    return renderErr("Tu cuenta no tiene premium. Elige Normal o adquiere premium.");
  }

  // Un número no puede vincularse dos veces ni pisar un sub-bot ajeno
  const existing = db.findActiveSubbotByPhone(phone);
  if (existing && bridge.syncRow(existing, db).key !== "expired") {
    return renderErr(existing.user_id === req.user.id
      ? "Ese número ya está en tu lista. Usa los controles del panel."
      : "Ese número ya está vinculado a otra cuenta.");
  }
  if (bridge.isOnline(phone) || bridge.hasSavedSession(phone)) {
    return renderErr("Ese número ya tiene un sub-bot activo en este bot. Quítalo desde WhatsApp (!logout) o usa otro número.");
  }

  let premiumUntil = type === "premium" && req.user.premium_until ? Number(req.user.premium_until) : null;
  if (form.token) {
    // v2.6.55 · Token premium: se valida y se gasta el uso al generar el
    // código de vinculación (si el usuario nunca vincula el sub con ese
    // código, el uso queda gastado igual). El tipo pasa a premium.
    const tk = premiumCodes.redeemTokenForPairing(form.token, `web:${req.user.id}`, phone);
    if (!tk.ok) return renderErr(tk.reason);
    type = "premium";
    premiumUntil = tk.premiumUntil;
  }
  pairUserLimiter.hit(req.user.id);
  const result = await requestPairingFromBot(phone, type, req.user.id, { premiumUntil });
  if (!result.ok) return renderErr(result.error || "No se pudo generar el código.", 502);

  const sub = db.createSubbot({ id: uuidv4(), userId: req.user.id, phone, type });
  db.addUserEvent(req.user.id, { type: "pair", ...sec.clientMeta(req) });

  const formatted =
    String(result.pairingCode || "").replace(/[^A-Za-z0-9]/g, "").match(/.{1,4}/g)?.join("-") || result.pairingCode;

  res.render("pair", pairView(req, {
    title: "Código de vinculación — Esdeath",
    pairing: { code: formatted, raw: String(formatted).replace(/-/g, ""), phone, type, subId: sub.id, demo: Boolean(result.demo) },
  }));
  } catch (e) {
    next(e);
  }
});

// ── Acciones sobre un sub-bot (POST + CSRF) ─────────────────────────────────
function own(req, res) {
  const row = db.getSubbot(req.params.id);
  if (!row || row.user_id !== req.user.id || row.status === "deleted") {
    sec.flash(req, "error", "Sub-bot no encontrado.");
    res.redirect("/dashboard");
    return null;
  }
  return row;
}

function action(name, fn) {
  router.post(`/subbots/:id/${name}`, requireAuth, actionLimiter.middleware((r) => `${r.user && r.user.id}`), async (req, res) => {
    const row = own(req, res);
    if (!row) return;
    if (busy.has(row.id)) {
      sec.flash(req, "info", "Esa acción ya está en curso…");
      return res.redirect("/dashboard");
    }
    busy.add(row.id);
    try {
      await fn(req, row);
    } catch (e) {
      sec.flash(req, "error", e.message || "No se pudo completar la acción.");
    } finally {
      busy.delete(row.id);
    }
    res.redirect("/dashboard");
  });
}

action("stop", async (req, row) => {
  const r = await bridge.stop(row.phone);
  sec.flash(req, r.ok ? "ok" : "error", r.ok ? `Sub-bot +${row.phone} detenido.` : r.error);
});
action("restart", async (req, row) => {
  const r = await bridge.restart(row);
  sec.flash(req, r.ok ? "ok" : "error", r.ok ? `Reiniciando +${row.phone}… tardará unos segundos.` : r.error);
});
action("delete", async (req, row) => {
  await bridge.unlink(row.phone); // detiene el socket y borra la sesión guardada
  db.updateSubbotStatus(row.id, "deleted");
  db.addUserEvent(req.user.id, { type: "unlink", ...sec.clientMeta(req) });
  sec.flash(req, "ok", `Sub-bot +${row.phone} desvinculado.`);
});

// Compatibilidad con los formularios antiguos
router.post("/pair/:id/delete", requireAuth, (req, res) => res.redirect(307, `/subbots/${encodeURIComponent(req.params.id)}/delete`));
router.post("/pair/:id/connected", requireAuth, (req, res) => {
  const row = own(req, res);
  if (!row) return;
  if (bridge.available()) {
    sec.flash(req, "info", "El estado se detecta automáticamente; no hace falta marcarlo.");
  } else {
    db.updateSubbotStatus(row.id, "connected");
    sec.flash(req, "ok", "Sub-bot marcado como conectado.");
  }
  res.redirect("/dashboard");
});

module.exports = router;
