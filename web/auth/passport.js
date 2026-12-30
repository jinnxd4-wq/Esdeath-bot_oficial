/**
 * Configuración de passport para el panel.
 *
 * - Estrategia local (correo + contraseña con bcryptjs). Para evitar el oráculo
 *   de tiempo ("¿existe este correo?"), cuando el usuario no existe se compara
 *   igualmente contra un hash señuelo antes de rechazar.
 * - Google OAuth opcional: solo se activa si hay GOOGLE_CLIENT_ID y
 *   GOOGLE_CLIENT_SECRET y BASE_URL definidos.
 */
const passport = require("passport");
const { Strategy: LocalStrategy } = require("passport-local");
const { Strategy: GoogleStrategy } = require("passport-google-oauth20");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const db = require("../db");
const sec = require("../lib/security");

// Hash señuelo (bcrypt de una cadena fijada): sirve para gastar el mismo
// tiempo cuando el correo NO existe y no revelar si existe o no.
const DECOY_HASH = bcrypt.hashSync("esdeath-decoy-9f2c7a41", 10);

function googleEnabled() {
  return Boolean(sec.cleanSecret(process.env.GOOGLE_CLIENT_ID) && sec.cleanSecret(process.env.GOOGLE_CLIENT_SECRET));
}

function baseUrl() {
  const b = String(process.env.BASE_URL || "").trim().replace(/\/+$/, "");
  return b || null;
}

function configurePassport() {
  passport.use(
    new LocalStrategy(
      { usernameField: "email", passwordField: "password" },
      async (email, password, done) => {
        try {
          const user = db.getUserByEmail(email);
          if (!user || !user.password_hash) {
            await bcrypt.compare(String(password || "").slice(0, 200), DECOY_HASH); // tiempo constante
            return done(null, false);
          }
          const ok = await bcrypt.compare(String(password || "").slice(0, 200), user.password_hash);
          if (!ok) return done(null, false);
          return done(null, { id: user.id });
        } catch (e) {
          return done(e);
        }
      }
    )
  );

  if (googleEnabled() && baseUrl()) {
    try {
      passport.use(
        new GoogleStrategy(
          {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: baseUrl() + "/auth/google/callback",
          },
          (accessToken, refreshToken, profile, done) => {
            try {
              const googleId = profile && profile.id ? String(profile.id) : null;
              if (!googleId) return done(null, false);
              let user = db.getUserByGoogleId(googleId);
              if (!user) {
                const email = profile.emails && profile.emails[0] ? sec.validateEmail(profile.emails[0].value) : null;
                if (email) user = db.getUserByEmail(email);
              }
              if (user) {
                if (!user.google_id) db.updateUser(user.id, { google_id: googleId });
                return done(null, { id: user.id });
              }
              // Crear cuenta nueva a partir del perfil de Google
              const id = "u_" + crypto.randomBytes(12).toString("hex");
              const email = profile.emails && profile.emails[0] ? sec.validateEmail(profile.emails[0].value) : null;
              const name = sec.cleanName(profile.displayName || (email || "").split("@")[0] || "Usuario");
              const created = db.createUser({
                id,
                email,
                passwordHash: null,
                name,
                googleId,
                avatar: profile.photos && profile.photos[0] ? String(profile.photos[0].value).slice(0, 300) : null,
              });
              return done(null, { id: created.id });
            } catch (e) {
              return done(e);
            }
          }
        )
      );
    } catch (e) {
      console.warn("⚠️  [web/passport] Google OAuth no disponible:", e.message);
    }
  }

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser((id, done) => {
    try {
      const user = db.getUserById(id);
      if (!user) return done(null, false);
      done(null, user);
    } catch (e) {
      done(e);
    }
  });

  return { googleEnabled: googleEnabled() && Boolean(baseUrl()) };
}

module.exports = { configurePassport };
