"use strict";
/**
 * Utilidades de seguridad del panel web (sin dependencias extra).
 *  - secreto de sesión persistente (nunca un valor fijo conocido)
 *  - cabeceras de seguridad + CSP estricta (sin scripts inline)
 *  - protección CSRF por token de sesión
 *  - limitador de intentos en memoria
 *  - validación de contraseña / correo
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.WEB_DATA_DIR || path.join(__dirname, "..", "data");

// ── Secreto de sesión ───────────────────────────────────────────────────────
const PLACEHOLDER_RE = /^(?:cambia_esto|otra_clave|changeme|change[-_ ]me|tu_|your_|secret$|password$|esdeath-web-secret)/i;

/** Devuelve "" si el valor es vacío o un ejemplo copiado de .env.example (público = inseguro). */
function cleanSecret(v) {
  const s = String(v || "").trim();
  if (!s || PLACEHOLDER_RE.test(s)) return "";
  return s;
}

function getSessionSecret() {
  const raw = String(process.env.SESSION_SECRET || "").trim();
  const env = cleanSecret(raw);
  if (raw && !env) console.warn("⚠️  SESSION_SECRET es un valor de ejemplo: se usará uno aleatorio. Cámbialo en tu .env.");
  if (env.length >= 16) return env;
  if (env) console.warn("⚠️  SESSION_SECRET es muy corto (<16): se usará uno aleatorio persistente.");
  const file = path.join(DATA_DIR, ".session_secret");
  try {
    const s = fs.readFileSync(file, "utf8").trim();
    if (s.length >= 32) return s;
  } catch (_) {}
  const secret = crypto.randomBytes(48).toString("hex");
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, secret, { mode: 0o600 });
  } catch (e) {
    console.warn("⚠️  No se pudo guardar el secreto de sesión:", e.message);
  }
  return secret;
}

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ── Cabeceras ───────────────────────────────────────────────────────────────
function securityHeaders({ secure = false } = {}) {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  return (req, res, next) => {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.removeHeader("X-Powered-By");
    if (secure) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    next();
  };
}

// ── Limitador de intentos ───────────────────────────────────────────────────
function createLimiter({ windowMs, max, message = "Demasiados intentos. Espera un momento." }) {
  const hits = new Map(); // key -> { count, reset }
  const t = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, Math.min(windowMs, 60_000));
  if (t.unref) t.unref();

  const entry = (key) => {
    const now = Date.now();
    let e = hits.get(key);
    if (!e || e.reset <= now) {
      e = { count: 0, reset: now + windowMs };
      hits.set(key, e);
    }
    return e;
  };
  const retryAfter = (e) => Math.max(1, Math.ceil((e.reset - Date.now()) / 1000));

  const api = {
    /** ¿Está bloqueada esta clave? (no suma) */
    blocked(key) {
      const e = hits.get(key);
      if (!e || e.reset <= Date.now()) return 0;
      return e.count >= max ? retryAfter(e) : 0;
    },
    /** Suma un intento. Devuelve segundos de espera si ya superó el límite, o 0. */
    hit(key) {
      const e = entry(key);
      e.count += 1;
      return e.count > max ? retryAfter(e) : 0;
    },
    clear(key) {
      hits.delete(key);
    },
    /** Middleware: cuenta CADA petición por IP (o keyFn). */
    middleware(keyFn) {
      return (req, res, next) => {
        const key = keyFn ? keyFn(req) : req.ip;
        const wait = api.hit(key);
        if (wait) {
          res.setHeader("Retry-After", String(wait));
          if (req.accepts(["html", "json"]) === "json" || req.path.startsWith("/api/")) {
            return res.status(429).json({ error: message, retryAfter: wait });
          }
          return res.status(429).render("error", {
            title: "Demasiadas solicitudes — Esdeath",
            code: 429,
            message: `${message} Intenta de nuevo en ${wait}s.`,
          });
        }
        next();
      };
    },
    message,
  };
  return api;
}

// ── CSRF ────────────────────────────────────────────────────────────────────
// El token se crea de forma perezosa: solo las páginas con formularios llaman a csrf().
function csrfProtection({ exemptPrefixes = ["/api/"] } = {}) {
  return (req, res, next) => {
    const ensure = () => {
      if (!req.session) return "";
      if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString("base64url");
      return req.session.csrf;
    };
    res.locals.csrf = ensure; // en las vistas: <%= csrf() %>

    const m = req.method;
    if (m === "GET" || m === "HEAD" || m === "OPTIONS") return next();
    if (exemptPrefixes.some((p) => req.path.startsWith(p))) return next();

    const sent = (req.body && req.body._csrf) || req.get("x-csrf-token") || "";
    const real = req.session && req.session.csrf;
    if (!real || !sent || !safeEqual(sent, real)) {
      return res.status(403).render("error", {
        title: "Sesión caducada — Esdeath",
        code: 403,
        message: "Tu sesión de seguridad caducó. Recarga la página e inténtalo de nuevo.",
      });
    }
    next();
  };
}

// ── Validaciones ────────────────────────────────────────────────────────────
const COMMON_PASSWORDS = new Set([
  "12345678", "123456789", "1234567890", "password", "password1", "contraseña", "contrasena",
  "qwertyui", "qwerty123", "iloveyou", "11111111", "00000000", "abc12345", "admin123",
  "whatsapp", "esdeath123", "esdeathbot", "12341234", "87654321", "passw0rd", "letmein1",
]);

function validatePassword(password, { email = "", name = "" } = {}) {
  const pw = String(password || "");
  if (pw.length < 8) return "La contraseña debe tener al menos 8 caracteres.";
  if (Buffer.byteLength(pw, "utf8") > 72) return "La contraseña es demasiado larga (máximo 72 bytes).";
  const low = pw.toLowerCase();
  if (COMMON_PASSWORDS.has(low)) return "Esa contraseña es demasiado común. Elige otra.";
  const local = String(email).split("@")[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return "La contraseña no puede contener tu correo.";
  const nm = String(name).trim().toLowerCase();
  if (nm.length >= 4 && low === nm) return "La contraseña no puede ser tu nombre.";
  if (/^(.)\1+$/.test(pw)) return "La contraseña no puede ser un solo carácter repetido.";
  return null;
}

function validateEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e || e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return null;
  return e;
}

function cleanName(name, fallback = "Usuario") {
  const n = String(name || "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 40);
  return n || fallback;
}

/** Solo campos públicos: nunca password_hash en las vistas. */
function safeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar: u.avatar,
    premium: u.premium,
    premium_until: u.premium_until,
    created_at: u.created_at,
    last_login: u.last_login,
    hasPassword: Boolean(u.password_hash),
    hasGoogle: Boolean(u.google_id),
  };
}

/** Mensaje de un solo uso (en sesión): evita reflejar texto arbitrario desde la URL. */
function flash(req, type, text) {
  if (req.session) req.session.flash = { type, text: String(text).slice(0, 300) };
}

function flashMiddleware(req, res, next) {
  res.locals.flash = null;
  if (req.session && req.session.flash) {
    res.locals.flash = req.session.flash;
    delete req.session.flash;
  }
  next();
}

/** Redirección segura tras login: solo rutas internas. */
function safeNext(url, fallback = "/dashboard") {
  const u = String(url || "");
  if (!u.startsWith("/") || u.startsWith("//") || u.startsWith("/\\") || /[\r\n]/.test(u)) return fallback;
  return u;
}

function clientMeta(req) {
  return {
    ip: String(req.ip || "").replace(/^::ffff:/, ""),
    ua: String(req.get("user-agent") || "").slice(0, 160),
  };
}

module.exports = {
  getSessionSecret,
  cleanSecret,
  safeEqual,
  securityHeaders,
  createLimiter,
  csrfProtection,
  validatePassword,
  validateEmail,
  cleanName,
  safeUser,
  clientMeta,
  flash,
  flashMiddleware,
  safeNext,
};
