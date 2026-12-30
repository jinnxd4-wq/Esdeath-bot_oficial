/**
 * Rutas de autenticación del panel: /login, /register, /logout y Google OAuth.
 *
 * Seguridad:
 *  - Limitadores por IP y por correo (login) y por IP (registro).
 *  - CSRF global (webPanel) en todos los POST.
 *  - Mensajes que no revelan si un correo existe.
 *  - Redirección post-login acotada a rutas internas (sec.safeNext).
 */
const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const passport = require("passport");
const db = require("../db");
const sec = require("../lib/security");
const { requireAuth, redirectIfAuth } = require("../middleware/auth");

const router = express.Router();

const loginIpLimiter = sec.createLimiter({ windowMs: 10 * 60 * 1000, max: 25, message: "Demasiados intentos desde tu red. Espera unos minutos." });
const loginMailLimiter = sec.createLimiter({ windowMs: 10 * 60 * 1000, max: 8, message: "Demasiados intentos para este correo. Espera unos minutos." });
const regLimiter = sec.createLimiter({ windowMs: 60 * 60 * 1000, max: 5, message: "Demasiadas cuentas creadas desde esta red hoy." });

function googleEnabled() {
  return Boolean(
    sec.cleanSecret(process.env.GOOGLE_CLIENT_ID) &&
      sec.cleanSecret(process.env.GOOGLE_CLIENT_SECRET) &&
      String(process.env.BASE_URL || "").trim()
  );
}

// ── Login ───────────────────────────────────────────────────────────────────
router.get("/login", redirectIfAuth(), (req, res) => {
  // Destino tras entrar (lo fijó requireAuth al redirigir): se guarda en sesión
  if (req.query && req.query.next) req.session.nextUrl = sec.safeNext(String(req.query.next));
  res.render("login", { title: "Entrar — Esdeath", error: null, success: null, form: {} });
});

router.post("/login", loginIpLimiter.middleware(), (req, res, next) => {
  const email = sec.validateEmail(req.body.email) || "invalid";
  const wait = loginMailLimiter.blocked(email);
  if (wait) {
    return res.status(429).render("login", {
      title: "Entrar — Esdeath",
      error: `Demasiados intentos para este correo. Inténtalo de nuevo en ${wait}s.`,
      success: null,
      form: { email: String(req.body.email || "").slice(0, 254) },
    });
  }

  passport.authenticate("local", (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      loginMailLimiter.hit(email);
      return res.status(401).render("login", {
        title: "Entrar — Esdeath",
        error: "Correo o contraseña incorrectos.",
        success: null,
        form: { email: String(req.body.email || "").slice(0, 254) },
      });
    }
    req.logIn(user, (err2) => {
      if (err2) return next(err2);
      loginMailLimiter.clear(email);
      try {
        db.touchLogin(user.id);
        db.addUserEvent(user.id, { type: "login", ...sec.clientMeta(req) });
      } catch (_) {}
      const dest = req.session.nextUrl || "/dashboard";
      delete req.session.nextUrl;
      return res.redirect(sec.safeNext(dest));
    });
  })(req, res, next);
});

// ── Registro ────────────────────────────────────────────────────────────────
router.get("/register", redirectIfAuth(), (_req, res) => {
  res.render("register", { title: "Crear cuenta — Esdeath", error: null, form: {} });
});

router.post("/register", regLimiter.middleware(), async (req, res, next) => {
  const form = {
    name: String(req.body.name || "").slice(0, 40),
    email: String(req.body.email || "").slice(0, 254),
  };
  const fail = (error, status = 400) => res.status(status).render("register", { title: "Crear cuenta — Esdeath", error, form });

  const email = sec.validateEmail(req.body.email);
  if (!email) return fail("Escribe un correo válido.");

  const password = String(req.body.password || "");
  const password2 = String(req.body.password2 || "");
  const pwError = sec.validatePassword(password, { email, name: form.name });
  if (pwError) return fail(pwError);
  if (password !== password2) return fail("Las contraseñas no coinciden.");

  if (db.getUserByEmail(email)) {
    return fail("Ese correo ya tiene una cuenta. Inicia sesión o recupera el acceso.", 409);
  }

  try {
    const id = "u_" + crypto.randomBytes(12).toString("hex");
    const passwordHash = await bcrypt.hash(password, 12);
    const user = db.createUser({
      id,
      email,
      passwordHash,
      name: sec.cleanName(form.name, email.split("@")[0]),
    });
    req.logIn({ id: user.id }, (err) => {
      if (err) return next(err);
      try {
        db.addUserEvent(user.id, { type: "register", ...sec.clientMeta(req) });
      } catch (_) {}
      return res.redirect("/dashboard");
    });
  } catch (e) {
    next(e);
  }
});

// ── Salir ───────────────────────────────────────────────────────────────────
router.post("/logout", (req, res, next) => {
  const wasUser = req.user && req.user.id;
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy(() => {
      if (wasUser) {
        // No podemos usar flash: la sesión ya se destruyó. La portada basta.
        return res.redirect("/");
      }
      res.redirect("/");
    });
  });
});

// ── Google OAuth (opcional) ─────────────────────────────────────────────────
if (googleEnabled()) {
  const base = String(process.env.BASE_URL).trim().replace(/\/+$/, "");
  router.get("/auth/google", passport.authenticate("google", { scope: ["profile", "email"] }));
  // Antes, cualquier fallo de Google (código ya usado al recargar o tocar dos
  // veces, código caducado, redirect_uri distinto, Google caído) llegaba al
  // manejador global y el usuario veía "500 Algo salió mal". Ahora se registra
  // y se le devuelve al login con un mensaje claro.
  router.get("/auth/google/callback", (req, res, next) => {
    if (req.query && req.query.error) {
      sec.flash(req, "error", "Cancelaste el inicio de sesión con Google.");
      return res.redirect("/login");
    }
    passport.authenticate("google", (err, user) => {
      if (err) {
        console.error("[web/google] fallo en el callback:", err.name || "", err.message || err, err.oauthError ? JSON.stringify(err.oauthError).slice(0, 300) : "");
        sec.flash(req, "error", "No se pudo completar el inicio de sesión con Google. Inténtalo otra vez.");
        return res.redirect("/login");
      }
      if (!user) {
        sec.flash(req, "error", "Google no devolvió una cuenta válida. Inténtalo otra vez.");
        return res.redirect("/login");
      }
      const dest = sec.safeNext(req.session.nextUrl || "/dashboard");
      req.logIn(user, (err2) => {
        if (err2) return next(err2);
        try {
          db.touchLogin(user.id);
          db.addUserEvent(user.id, { type: "login_google", ...sec.clientMeta(req) });
        } catch (_) {}
        res.redirect(dest);
      });
    })(req, res, next);
  });
}

module.exports = router;
