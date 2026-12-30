const express = require("express");
const bcrypt = require("bcryptjs");
const { requireAuth } = require("../middleware/auth");
const db = require("../db");
const bridge = require("../lib/botBridge");
const sec = require("../lib/security");

const router = express.Router();
const pwLimiter = sec.createLimiter({ windowMs: 15 * 60 * 1000, max: 6 });

router.get("/account", requireAuth, (req, res) => {
  const u = req.user;
  res.render("account", {
    title: "Cuenta — Esdeath",
    user: sec.safeUser(u),
    premium: db.isPremiumUser(u),
    sessions: (req.sessionStore && req.sessionStore.countByUser && req.sessionStore.countByUser(u.id)) || 1,
    events: u.events || [],
    subbots: db.countSubbots(u.id),
    error: null,
  });
});

router.post("/account/name", requireAuth, (req, res) => {
  const name = sec.cleanName(req.body.name, req.user.name || "Usuario");
  db.updateUser(req.user.id, { name });
  sec.flash(req, "ok", "Nombre actualizado.");
  res.redirect("/account");
});

router.post("/account/password", requireAuth, async (req, res, next) => {
  try {
    const u = req.user;
    const wait = pwLimiter.blocked(u.id);
    if (wait) {
      sec.flash(req, "error", `Demasiados intentos. Espera ${Math.ceil(wait / 60)} min.`);
      return res.redirect("/account");
    }
    const current = String(req.body.current || "");
    const next1 = String(req.body.password || "");
    const next2 = String(req.body.password2 || "");

    if (u.password_hash) {
      const ok = await bcrypt.compare(current.slice(0, 200), u.password_hash);
      if (!ok) {
        pwLimiter.hit(u.id);
        sec.flash(req, "error", "La contraseña actual no es correcta.");
        return res.redirect("/account");
      }
      if (current === next1) {
        sec.flash(req, "error", "La nueva contraseña debe ser distinta de la actual.");
        return res.redirect("/account");
      }
    }
    const err = sec.validatePassword(next1, { email: u.email, name: u.name });
    if (err) {
      sec.flash(req, "error", err);
      return res.redirect("/account");
    }
    if (next1 !== next2) {
      sec.flash(req, "error", "Las contraseñas nuevas no coinciden.");
      return res.redirect("/account");
    }

    const hash = await bcrypt.hash(next1, 12);
    db.updateUser(u.id, { password_hash: hash, password_changed_at: Date.now() });
    db.addUserEvent(u.id, { type: "password", ...sec.clientMeta(req) });
    const closed = req.sessionStore && req.sessionStore.destroyByUser ? req.sessionStore.destroyByUser(u.id, req.sessionID) : 0;
    pwLimiter.clear(u.id);
    sec.flash(req, "ok", closed ? `Contraseña guardada. Se cerraron ${closed} sesión(es) en otros dispositivos.` : "Contraseña guardada.");
    res.redirect("/account");
  } catch (e) {
    next(e);
  }
});

router.post("/account/sessions/close-others", requireAuth, (req, res) => {
  const n = req.sessionStore && req.sessionStore.destroyByUser ? req.sessionStore.destroyByUser(req.user.id, req.sessionID) : 0;
  db.addUserEvent(req.user.id, { type: "close-sessions", ...sec.clientMeta(req) });
  sec.flash(req, "ok", n ? `Se cerraron ${n} sesión(es) en otros dispositivos.` : "No había otras sesiones abiertas.");
  res.redirect("/account");
});

router.post("/account/delete", requireAuth, async (req, res, next) => {
  try {
    const u = req.user;
    if (String(req.body.confirm || "").trim().toUpperCase() !== "ELIMINAR") {
      sec.flash(req, "error", "Escribe ELIMINAR para confirmar.");
      return res.redirect("/account");
    }
    if (u.password_hash) {
      const wait = pwLimiter.blocked(u.id);
      if (wait) {
        sec.flash(req, "error", `Demasiados intentos. Espera ${Math.ceil(wait / 60)} min.`);
        return res.redirect("/account");
      }
      const ok = await bcrypt.compare(String(req.body.current || "").slice(0, 200), u.password_hash);
      if (!ok) {
        pwLimiter.hit(u.id);
        sec.flash(req, "error", "Contraseña incorrecta.");
        return res.redirect("/account");
      }
    }
    const rows = db.deleteUser(u.id); // devuelve los sub-bots que estaban activos
    for (const r of rows) {
      try { await bridge.unlink(r.phone); } catch (_) {}
    }
    if (req.sessionStore && req.sessionStore.destroyByUser) req.sessionStore.destroyByUser(u.id);
    req.logout((err) => {
      if (err) return next(err);
      req.session.destroy(() => res.redirect("/"));
    });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
