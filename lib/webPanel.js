/**
 * Panel web Esdeath — mismo proceso Node que el bot.
 * En Cafirexos/Pterodactyl el puerto público es SERVER_PORT (ej. 5109).
 */
const path = require("path");
const http = require("http");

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
  const dashboardRoutes = require(path.join(WEB_ROOT, "routes", "dashboard"));

  const app = express();
  app.set("view engine", "ejs");
  app.set("views", path.join(WEB_ROOT, "views"));

  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    session({
      secret: process.env.SESSION_SECRET || process.env.BOT_API_SECRET || "esdeath-web-secret-change-me",
      resave: false,
      saveUninitialized: false,
      cookie: {
        maxAge: 14 * 24 * 60 * 60 * 1000,
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.WEB_COOKIE_SECURE === "1",
      },
    })
  );

  configurePassport();
  app.use(passport.initialize());
  app.use(passport.session());
  app.use(express.static(path.join(WEB_ROOT, "public")));

  app.use((req, res, next) => {
    res.locals.user = req.user || null;
    res.locals.googleEnabled = Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    );
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "esdeath-web", port, ts: Date.now() });
  });

  app.post("/api/pair", async (req, res) => {
    const secret = process.env.BOT_API_SECRET || "";
    if (secret && req.get("X-Api-Secret") !== secret) {
      return res.status(401).json({ error: "No autorizado" });
    }
    const phone = String(req.body.phone || "").replace(/\D/g, "");
    const type = String(req.body.type || "normal");
    const userId = req.body.userId || "api";
    if (!phone || phone.length < 8) {
      return res.status(400).json({ error: "Número inválido" });
    }
    if (typeof global.__esdeathPairHandler !== "function") {
      return res.status(503).json({ error: "Motor de sub-bots aún no listo" });
    }
    try {
      const result = await global.__esdeathPairHandler(phone, type, userId);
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

  app.get("/", (req, res) => {
    res.render("home", { title: "Esdeath — Sub-bots", user: req.user || null });
  });

  app.use(authRoutes);
  app.use(dashboardRoutes);

  app.use((req, res) => {
    res.status(404).render("error", {
      title: "404 — Esdeath",
      user: req.user || null,
      code: 404,
      message: "Página no encontrada.",
    });
  });

  app.use((err, req, res, _next) => {
    console.error("[webPanel]", err);
    res.status(500).render("error", {
      title: "Error — Esdeath",
      user: req.user || null,
      code: 500,
      message: "Algo salió mal en el servidor.",
    });
  });

  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`❄️  Panel web Esdeath LISTO → http://0.0.0.0:${port}`);
    console.log(`   Abre en el móvil: http://TU_IP:${port}`);
  });

  server.on("error", (err) => {
    console.error(`⚠️  Panel web no pudo escuchar en ${port}:`, err.message);
    if (err.code === "EADDRINUSE") {
      console.error("   Ese puerto ya está en uso por otro proceso.");
    }
  });

  return { app, server, port };
}

function attachPairHandler(subbotsEngine, getOwnerSock) {
  global.__esdeathPairHandler = async (phone, type, userId) => {
    const number = String(phone).replace(/\D/g, "");
    if (!number || number.length < 8) {
      return { ok: false, error: "Número inválido" };
    }
    try {
      const ownerSock = typeof getOwnerSock === "function" ? getOwnerSock() : null;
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
      return { ok: true, pairingCode: result.pairingCode, sessionId: number };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  };
}

module.exports = { startWebPanel, attachPairHandler, resolvePort };
