// ============================================
//           NIGHTDRIVE-BOT - BOT DE WHATSAPP
//           Desarrollador: Jinn
//           WhatsApp: 5354185002
// ============================================

// FIX ENOTFOUND (api.waifu.pics, rest.apicausas.xyz, etc.):
// Node 18+ intenta resolver IPv6 (AAAA) primero. En muchos contenedores
// (Pterodactyl, Render, Docker sin salida IPv6 real) eso provoca
// "getaddrinfo ENOTFOUND" en dominios que sí existen y responden bien
// por IPv4. Forzamos que el resolver prefiera IPv4 para evitar esto.
// Debe ir ANTES de cualquier require que haga fetch (por eso está primero).
const dns = require("dns");
try {
  dns.setDefaultResultOrder("ipv4first");
} catch (e) {
  // Node < 18: la API no existe, no pasa nada, se ignora.
}

// ── Auto-install de dependencias (Cafirexos sin terminal) ───────────────
// Si el Start Command es solo "node index.js", igual instalamos lo que falte
// (express, ejs, etc. del panel web) antes de seguir. Solo corre npm install
// cuando falta algún módulo crítico; si ya está todo, no retrasa el arranque.
(function autoInstallDeps() {
  const fs = require("fs");
  const path = require("path");
  const { execSync } = require("child_process");
  const need = ["express", "ejs", "express-session", "passport", "passport-local", "bcryptjs", "cookie-parser", "uuid"];
  const missing = need.filter((m) => {
    try {
      require.resolve(m);
      return false;
    } catch {
      return true;
    }
  });
  if (!missing.length) return;
  console.log("📦 Faltan dependencias:", missing.join(", "));
  console.log("📦 Instalando automáticamente (npm install)...");
  try {
    execSync("npm install --omit=dev", {
      cwd: __dirname,
      stdio: "inherit",
      env: process.env,
      timeout: 10 * 60 * 1000,
    });
    console.log("📦 Dependencias instaladas.");
  } catch (e) {
    console.warn("⚠️  npm install falló:", e.message || e);
    console.warn("   El bot seguirá, pero el panel web puede no abrir.");
  }
})();

// Reporte periódico de memoria en consola: útil para revisar en el panel
// (Pterodactyl, etc.) qué tan cerca del límite está el bot antes de un
// posible crash, sin depender de que aparezca un stack trace.
setInterval(() => {
  const mem = process.memoryUsage();
  console.log(`🧠 Memoria: RSS=${(mem.rss / 1024 / 1024).toFixed(0)}MB, Heap=${(mem.heapUsed / 1024 / 1024).toFixed(0)}/${(mem.heapTotal / 1024 / 1024).toFixed(0)}MB`);
}, 5 * 60 * 1000);

const { startBot } = require("./main");
const settings   = require("./settings");
const { logError } = require("./logger");
const { startKeepAlive } = require("./lib/keepalive");
// Panel web Esdeath (mismo puerto que Cafirexos = SERVER_PORT)
try {
  const { startWebPanel } = require("./lib/webPanel");
  startWebPanel();
} catch (e) {
  console.warn("⚠️  No se pudo arrancar el panel web:", e.message || e);
  // Último recurso: abrir el puerto aunque falle el require
  try {
    const http = require("http");
    const port = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
    http.createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Esdeath: panel con error al cargar. Revisa logs. Puerto " + port);
    }).listen(port, "0.0.0.0", () => console.log("❄ Fallback mínimo en puerto", port));
  } catch (e2) {
    console.warn("⚠️  Tampoco se pudo abrir puerto HTTP:", e2.message || e2);
  }
}

// Keep-alive para ES-DEATH.API (Render free tier duerme tras ~15 min sin
// tráfico). Ping cada 10 min a /api/health mientras este bot esté corriendo.
// (Nota vieja que aplicaba cuando la API vivía en Vercel serverless y esto
// no hacía falta ya no aplica — ahora la API corre en Render.)
startKeepAlive();

console.log("============================================");
console.log(`   🤖 ${settings.bot.name} - Bot de WhatsApp`);
console.log(`   👨‍💻 Desarrollador  : Jinn`);
console.log(`   📞 Contacto       : 5354185002`);
console.log(`   ⚙️  Prefijo        : ${settings.prefix}`);
console.log("============================================\n");

// --- MANEJO DE ERRORES GLOBALES ---
// BUG FIX: antes uncaughtException solo logueaba y dejaba el proceso "vivo".
// Node mismo advierte que seguir corriendo tras una excepción no capturada
// es inseguro — el estado interno de librerías con manejo de eventos (como
// los WebSockets de Baileys, tanto el bot principal como cada sub-bot)
// puede quedar inconsistente sin que nada más lo delate, lo que encaja con
// desconexiones sueltas y random que no dejan rastro claro en los logs.
// Ahora se loguea Y se fuerza un reinicio limpio del proceso completo
// (mismo criterio que ya usa main.js: exit code != 0 para que el panel
// —Pterodactyl, Railway, etc.— lo reinicie solo). Se da un margen de 1s
// para que el log termine de escribirse antes de salir.
process.on("uncaughtException", (err) => {
  logError("uncaughtException", err);
  setTimeout(() => process.exit(1), 1000);
});

process.on("unhandledRejection", (reason) => {
  logError("unhandledRejection", reason);
});

// --- INICIAR BOT ---
startBot().catch((err) => {
  logError("startBot", err);
  process.exit(1);
});
