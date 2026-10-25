const express = require("express");
const passport = require("passport");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { getUserByEmail, createUser } = require("../db");
const { redirectIfAuth } = require("../middleware/auth");

const router = express.Router();

function render(res, view, data = {}) {
  res.render(view, {
    title: "Esdeath",
    user: res.req.user || null,
    error: null,
    success: null,
    googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    ...data,
  });
}

router.get("/register", redirectIfAuth, (req, res) => {
  render(res, "register", { title: "Crear cuenta — Esdeath" });
});

router.post("/register", redirectIfAuth, (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const password2 = String(req.body.password2 || "");
  const name = String(req.body.name || "").trim() || email.split("@")[0];

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return render(res, "register", { error: "Correo inválido.", title: "Crear cuenta — Esdeath" });
  }
  if (password.length < 8) {
    return render(res, "register", {
      error: "La contraseña debe tener al menos 8 caracteres.",
      title: "Crear cuenta — Esdeath",
    });
  }
  if (password !== password2) {
    return render(res, "register", { error: "Las contraseñas no coinciden.", title: "Crear cuenta — Esdeath" });
  }
  if (getUserByEmail(email)) {
    return render(res, "register", {
      error: "Ya existe una cuenta con ese correo. Inicia sesión.",
      title: "Crear cuenta — Esdeath",
    });
  }

  const hash = bcrypt.hashSync(password, 12);
  const user = createUser({
    id: uuidv4(),
    email,
    passwordHash: hash,
    name,
  });

  req.login(user, (err) => {
    if (err) {
      return render(res, "login", {
        success: "Cuenta creada. Ahora inicia sesión.",
        title: "Iniciar sesión — Esdeath",
      });
    }
    return res.redirect("/dashboard");
  });
});

router.get("/login", redirectIfAuth, (req, res) => {
  render(res, "login", {
    title: "Iniciar sesión — Esdeath",
    error: req.query.error || null,
  });
});

router.post("/login", redirectIfAuth, (req, res, next) => {
  passport.authenticate("local", (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      return render(res, "login", {
        title: "Iniciar sesión — Esdeath",
        error: info?.message || "No se pudo iniciar sesión.",
      });
    }
    req.login(user, (e) => {
      if (e) return next(e);
      const nextUrl = req.session.returnTo || "/dashboard";
      delete req.session.returnTo;
      return res.redirect(nextUrl);
    });
  })(req, res, next);
});

router.get("/auth/google", (req, res, next) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.redirect("/login?error=" + encodeURIComponent("Google no está configurado aún."));
  }
  passport.authenticate("google", { scope: ["profile", "email"] })(req, res, next);
});

router.get(
  "/auth/google/callback",
  passport.authenticate("google", {
    failureRedirect: "/login?error=" + encodeURIComponent("No se pudo autenticar con Google."),
  }),
  (req, res) => {
    res.redirect("/dashboard");
  }
);

router.post("/logout", (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy(() => {
      res.redirect("/");
    });
  });
});

router.get("/logout", (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy(() => {
      res.redirect("/");
    });
  });
});

module.exports = router;
