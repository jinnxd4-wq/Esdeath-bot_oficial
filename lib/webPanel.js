/**
 * Panel web Esdeath — mismo proceso Node que el bot.
 * En Cafirexos/Pterodactyl el puerto público es SERVER_PORT (ej. 5109).
 */
const path = require("path");
const http = require("http");
const premiumCodes = require("./premiumCodes"); // v2.6.55 · canje de tokens en /api/pair

const WEB_ROOT = path.join(__dirname, "..", "web");

function resolvePort(opts = {}) {
  // Orden típico Pterodactyl/Cafirexos: SERVER_PORT es el allocation
  const candidates = [
    opts.port,
    process.env.SERVER_PORT,
    process.env.PORT,
    process.env.WEB_PORT,
    process.env.SERVER_ALLOCATION_PORT,
  ];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0 && n < 65536) return n;
  }
  return 3000;
}

function startFallbackServer(port, reason) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Esdeath</title>
<style>body{font-family:system-ui;background:#071525;color:#e8f4ff;padding:2rem;max-width:520px;margin:auto}
a{color:#9fe8ff}code{background:#0b2547;padding:.2rem .4rem;border-radius:6px}</style></head><body>
<h1>❄ Esdeath — panel</h1>
<p>El puerto <code>${port}</code> está abierto, pero el panel completo no cargó.</p>
<p><strong>Motivo:</strong> ${reason}</p>
<p>En Cafirexos el <strong>Start Command</strong> debe ser:</p>
<pre>npm run boot</pre>
<p>o</p>
<pre>npm start</pre>
<p>(no solo <code>node index.js</code>)</p>
<p>Luego reinicia y vuelve a entrar a <code>http://IP:${port}</code></p>
</body></html>`);
  });
  server.listen(port, "0.0.0.0", () => {
    console.log(`❄️  Panel FALLBACK HTTP en 0.0.0.0:${port} (${reason})`);
  });
  server.on("error", (err) => {
    console.error(`⚠️  No se pudo abrir el puerto ${port}:`, err.message);
  });
  return server;
}

function startWebPanel(opts = {}) {
  const port = resolvePort(opts);

  console.log("────────────────────────────────────────");
  console.log("❄ Panel web — detección de puerto:");
  console.log("  SERVER_PORT =", process.env.SERVER_PORT || "(vacío)");
  console.log("  PORT        =", process.env.PORT || "(vacío)");
  console.log("  WEB_PORT    =", process.env.WEB_PORT || "(vacío)");
  console.log("  → Usando puerto:", port);
  console.log("────────────────────────────────────────");

  let express;
  let session;
  let passport;
  let cookieParser;
  try {
    express = require("express");
    session = require("express-session");
    passport = require("passport");
    cookieParser = require("cookie-parser");
    require("ejs");
    require("bcryptjs");
  } catch (e) {
    console.warn("⚠️  Faltan dependencias del panel:", e.message);
    return startFallbackServer(
      port,
      "Faltan módulos (express/ejs/…). Usa Start Command: npm run boot"
    );
  }

  const { configurePassport } = require(path.join(WEB_ROOT, "auth", "passport"));
  const authRoutes = require(path.join(WEB_ROOT, "routes", "auth"));
  const accountRoutes = require(path.join(WEB_ROOT, "routes", "account"));
  const dashboardRoutes = require(path.join(WEB_ROOT, "routes", "dashboard"));
  const publicRoutes = require(path.join(WEB_ROOT, "routes", "public"));
  const sec = require(path.join(WEB_ROOT, "lib", "security"));
  const { createFileSessionStore } = require(path.join(WEB_ROOT, "lib", "sessionStore"));
  const webDb = require(path.join(WEB_ROOT, "db"));

  const secureCookies = process.env.WEB_COOKIE_SECURE === "1";
  const app = express();
  app.disable("x-powered-by");
  // <time> con la fecha en UTC como respaldo; app.js la muestra en la zona horaria del visitante.
  app.locals.timeTag = (ms) => {
    const n = Number(ms);
    if (!ms || !Number.isFinite(n)) return "—";
    const d = new Date(n);
    return `<time data-ts="${n}" datetime="${d.toISOString()}">${d.toISOString().slice(0, 16).replace("T", " ")} UTC</time>`;
  };
  app.set("view engine", "ejs");
  app.set("views", path.join(WEB_ROOT, "views"));
  // Detrás de un proxy/túnel HTTPS: TRUST_PROXY=1 para que req.ip y las cookies seguras funcionen.
  if (process.env.TRUST_PROXY) {
    const n = Number(process.env.TRUST_PROXY);
    app.set("trust proxy", Number.isFinite(n) && n > 0 ? n : 1);
  }

  app.use(sec.securityHeaders({ secure: secureCookies }));

  // Estáticos ANTES de la sesión: no crean sesiones ni pasan por passport.
  app.use(
    express.static(path.join(WEB_ROOT, "public"), {
      maxAge: "7d",
      setHeaders: (res, file) => {
        if (/\.(css|js)$/.test(file)) res.setHeader("Cache-Control", "public, max-age=3600");
      },
    })
  );

  app.use(express.urlencoded({ extended: false, limit: "20kb" }));
  app.use(express.json({ limit: "20kb" }));
  app.use(cookieParser());

  const sessionStore = createFileSessionStore(session);
  app.use(
    session({
      name: "esdeath.sid",
      secret: sec.getSessionSecret(),
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: true,
        sameSite: "lax",
        secure: secureCookies,
      },
    })
  );

  configurePassport({ sessionStore });
  app.use(passport.initialize());
  app.use(passport.session());

  app.use((req, res, next) => {
    // Las páginas dinámicas no se guardan en caché (contienen datos de cuenta).
    res.setHeader("Cache-Control", "no-store");
    // Nunca se pasa el usuario completo (password_hash) a las vistas.
    res.locals.user = sec.safeUser(req.user);
    res.locals.googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    res.locals.currentPath = req.path;
    next();
  });
  app.use(sec.flashMiddleware);
  app.use(sec.csrfProtection({ exemptPrefixes: ["/api/"] }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "esdeath-web", online: typeof global.__esdeathMainOnline === "boolean" ? global.__esdeathMainOnline : null, ts: Date.now() });
  });

  // API para un panel remoto. ANTES quedaba ABIERTA si no había BOT_API_SECRET:
  // ahora, sin secreto configurado, está desactivada.
  const apiPairLimiter = sec.createLimiter({ windowMs: 10 * 60 * 1000, max: 20 });
  app.post("/api/pair", apiPairLimiter.middleware(), async (req, res) => {
    const secret = sec.cleanSecret(process.env.BOT_API_SECRET);
    if (!secret) {
      return res.status(503).json({ error: "API desactivada: define un BOT_API_SECRET propio en el .env para usarla." });
    }
    if (!sec.safeEqual(req.get("X-Api-Secret") || "", secret)) {
      return res.status(401).json({ error: "No autorizado" });
    }
    const phone = String(req.body.phone || "").replace(/\D/g, "");
    let type = String(req.body.type || "normal") === "premium" ? "premium" : "normal";
    const userId = String(req.body.userId || "api").slice(0, 80);
    let premiumUntil = Number(req.body.premiumUntil) > Date.now() ? Number(req.body.premiumUntil) : null;
    if (!phone || phone.length < 8 || phone.length > 15) {
      return res.status(400).json({ error: "Número inválido" });
    }
    // v2.6.55 · Token premium en el body: se valida y se gasta el uso; el
    // tipo pasa a premium sin necesitar cuenta web premium.
    const token = String(req.body.token || "").trim();
    if (token) {
      const tk = premiumCodes.redeemTokenForPairing(token, `api:${userId}`, phone);
      if (!tk.ok) return res.status(400).json({ error: tk.reason });
      type = "premium";
      premiumUntil = tk.premiumUntil;
    }
    if (typeof global.__esdeathPairHandler !== "function") {
      return res.status(503).json({ error: "Motor de sub-bots aún no listo" });
    }
    try {
      const result = await global.__esdeathPairHandler(phone, type, userId, { premiumUntil });
      if (!result?.ok) return res.status(500).json({ error: result?.error || "Error" });
      return res.json({
        pairingCode: result.pairingCode,
        sessionId: result.sessionId || phone,
        demo: Boolean(result.demo),
      });
    } catch (e) {
      return res.status(500).json({ error: e.message || "Error" });
    }
  });

  app.use(publicRoutes);
  app.use(authRoutes);
  app.use(accountRoutes);
  app.use(dashboardRoutes);

  app.use((req, res) => {
    res.status(404).render("error", {
      title: "404 — Esdeath",
      code: 404,
      message: "Página no encontrada.",
    });
  });

  app.use((err, req, res, _next) => {
    // ID corto para cruzar lo que ve el usuario con la línea del log.
    const errId = require("crypto").randomBytes(4).toString("hex");
    const who = (req.user && req.user.id) || "anon";
    console.error(`[webPanel] #${errId} ${req.method} ${req.originalUrl} user=${who} ua="${String(req.get("user-agent") || "").slice(0, 80)}"`);
    console.error(`[webPanel] #${errId}`, (err && err.stack) || err);
    if (res.headersSent) return;
    try {
      res.status(500).render("error", {
        title: "Error — Esdeath",
        code: 500,
        message: "Algo salió mal en el servidor.",
        errId,
      });
    } catch (renderErr) {
      console.error(`[webPanel] #${errId} además falló la vista de error:`, renderErr && renderErr.message);
      res.status(500).type("text/plain").send(`Error 500 (código ${errId})`);
    }
  });

  // Limpieza de sub-bots borrados/caducados (al arrancar y cada 24 h)
  try { webDb.purgeSubbots(); } catch (_) {}
  const purgeTimer = setInterval(() => { try { webDb.purgeSubbots(); } catch (_) {} }, 24 * 60 * 60 * 1000);
  if (purgeTimer.unref) purgeTimer.unref();

  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`❄️  Panel web Esdeath LISTO → http://0.0.0.0:${port}`);
    console.log(`   Abre en el móvil: http://TU_IP:${port}`);
    if (!sec.cleanSecret(process.env.BOT_API_SECRET)) console.log("   ℹ️  /api/pair desactivada (define un BOT_API_SECRET propio para habilitarla).");
    if (!secureCookies) console.log("   ℹ️  Con HTTPS define WEB_COOKIE_SECURE=1 (y TRUST_PROXY=1 si hay proxy).");
  });

  server.on("error", (err) => {
    console.error(`⚠️  Panel web no pudo escuchar en ${port}:`, err.message);
    if (err.code === "EADDRINUSE") {
      console.error("   Ese puerto ya está en uso por otro proceso.");
    }
  });

  return { app, server, port };
}

/**
 * Conecta el panel con el motor de sub-bots (mismo proceso).
 * extra.markPremium(num, meta): marca el sub-bot como premium en el bot
 * (antes el tipo «premium» elegido en la web NO tenía ningún efecto en el bot).
 */
function attachPairHandler(subbotsEngine, getOwnerSock, extra = {}) {
  global.__esdeathSubbots = {
    engine: subbotsEngine,
    getOwnerSock,
    markPremium: typeof extra.markPremium === "function" ? extra.markPremium : null,
  };

  global.__esdeathPairHandler = async (phone, type, userId, opts = {}) => {
    const number = String(phone).replace(/\D/g, "");
    if (!number || number.length < 8) {
      return { ok: false, error: "Número inválido" };
    }
    try {
      const ownerSock = typeof getOwnerSock === "function" ? getOwnerSock() : null;
      // Nuevo sub-bot: apagado en todos los grupos hasta que su dueño use !bot on
      try { if (typeof global.__esdeathMarkSubOptIn === "function") global.__esdeathMarkSubOptIn(number); } catch (_) {}
      const result = await subbotsEngine.initializeSubBot(number, {
        generatePairingCode: true,
        isCode: true,
        ownerSock: ownerSock || undefined,
        subbotOwner: String(userId || number),
        fromWeb: true,
        webType: type || "normal",
      });
      if (!result) {
        return { ok: false, error: "No se pudo iniciar el sub-bot (¿ya existe o está arrancando?)" };
      }
      if (!result.pairingCode) {
        return {
          ok: false,
          error: "El sub-bot arrancó pero no devolvió código (quizá ya estaba registrado).",
        };
      }
      if (type === "premium" && typeof extra.markPremium === "function") {
        try {
          extra.markPremium(number, { premiumExpiresAt: (opts && opts.premiumUntil) || null, linkedBy: "web" });
        } catch (_) {}
      }
      return { ok: true, pairingCode: result.pairingCode, sessionId: number };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  };
}

module.exports = { startWebPanel, attachPairHandler, resolvePort };
