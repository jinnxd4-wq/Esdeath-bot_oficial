const passport = require("passport");
const LocalStrategy = require("passport-local").Strategy;
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const {
  getUserById,
  getUserByEmail,
  getUserByGoogleId,
  createUser,
  updateUser,
  touchLogin,
} = require("../db");

function configurePassport() {
  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser((id, done) => {
    try {
      const user = getUserById(id);
      done(null, user || false);
    } catch (e) {
      done(e);
    }
  });

  passport.use(
    new LocalStrategy(
      { usernameField: "email", passwordField: "password" },
      (email, password, done) => {
        try {
          const user = getUserByEmail(email);
          if (!user) {
            return done(null, false, {
              message: "No existe una cuenta con ese correo. Regístrate primero.",
            });
          }
          if (!user.password_hash) {
            return done(null, false, {
              message: "Esta cuenta se registró con Google. Usa «Continuar con Google».",
            });
          }
          if (!bcrypt.compareSync(password, user.password_hash)) {
            return done(null, false, { message: "Contraseña incorrecta." });
          }
          touchLogin(user.id);
          return done(null, user);
        } catch (e) {
          return done(e);
        }
      }
    )
  );

  const clientID = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  const baseUrl = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

  if (clientID && clientSecret) {
    passport.use(
      new GoogleStrategy(
        {
          clientID,
          clientSecret,
          callbackURL: `${baseUrl}/auth/google/callback`,
        },
        (_accessToken, _refreshToken, profile, done) => {
          try {
            let user = getUserByGoogleId(profile.id);
            if (user) {
              touchLogin(user.id);
              return done(null, user);
            }
            const email = profile.emails?.[0]?.value || null;
            if (email) {
              const byEmail = getUserByEmail(email);
              if (byEmail) {
                updateUser(byEmail.id, {
                  google_id: profile.id,
                  avatar: profile.photos?.[0]?.value || byEmail.avatar || null,
                  name: byEmail.name || profile.displayName || null,
                });
                touchLogin(byEmail.id);
                return done(null, getUserById(byEmail.id));
              }
            }
            user = createUser({
              id: uuidv4(),
              email,
              passwordHash: null,
              name: profile.displayName || email || "Usuario",
              googleId: profile.id,
              avatar: profile.photos?.[0]?.value || null,
            });
            return done(null, user);
          } catch (e) {
            return done(e);
          }
        }
      )
    );
  }
}

module.exports = { configurePassport };
