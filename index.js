// ============================================
//           ESDEATH-BOT - BOT DE WHATSAPP
//           Desarrollador: Jinn
//           WhatsApp: 5354185002
// ============================================

// FIX ENOTFOUND (api.waifu.pics, rest.apicausas.xyz, etc.):
// Node 18+ intenta resolver IPv6 (AAAA) primero. En muchos contenedores
// (Pterodactyl, Render, Docker sin salida IPv6 real) eso provoca
// "getaddrinfo ENOTFOUND" en dominios que sí existen y responden bien
// por IPv4. Forzamos que el resolver prefiera IPv4 para evitar esto.
// Debe ir ANTES de cualquier require que haga fetch (por eso está primero).
require("./config"); // configuración interna (sin .env)

// ── Instancia única (v2.6.51) ─────────────────────────────────────────────
// Si otro `node index.js` de esta misma carpeta ya corre (el panel y el
// supervisor relanzando a la vez, o un redeploy sin matar el proceso viejo),
// el segundo sale limpio sin lanzar otro bot: eso era lo que generaba los
// 440 mutuos y las pausas de 30 min por "sesión duplicada".
// Solo lo toma el proceso lanzador: el hijo (ESDEATH_CHILD) no lo necesita
// porque su padre ya lo tiene. Con SUPERVISOR=off el mismo proceso es el
// bot, así que también lo toma.
if (!process.env.ESDEATH_CHILD) {
  const single = require("./lib/singleInstance");
  const __lock = single.acquireLock();
  if (!__lock.ok) {
    console.log(`❄ Ya hay otra instancia del bot corriendo (PID ${__lock.pid || "?"}). Esta copia se apaga sin lanzar otro bot. Si no hay ningún bot corriendo, borra data/.esdeath.lock y vuelve a intentar.`);
    process.exit(0);
  }
  if (__lock.recovered) console.log(`❄ Lock de instancia anterior huérfano recuperado${__lock.recoveredReason ? ` (${__lock.recoveredReason}${__lock.prevPid ? `, PID anterior ${__lock.prevPid}` : ""})` : ""}.`);
  // v2.6.57 · Candado global: el lock de carpeta no ve una segunda copia
  // en OTRA carpeta (cada despliegue tiene su propio data/.esdeath.lock).
  // El lock global vive en el /tmp del servidor, que comparten todas las
  // copias del mismo contenedor: la segunda no arranca. Si las copias
  // están en servidores distintos, ningún lock local ayuda (ver
  // lib/singleInstance.js). Desactivar: ESDEATH_GLOBAL_LOCK=off.
  let __globalLock = null;
  let __globalLockPath = null;
  if (String(process.env.ESDEATH_GLOBAL_LOCK || "").toLowerCase() !== "off") {
    __globalLockPath = single.defaultGlobalLockPath();
    __globalLock = single.acquireLock(__globalLockPath);
    if (!__globalLock.ok) {
      try { single.releaseLock(); } catch {}
      console.log(`❄ Ya hay otra copia del bot corriendo en este servidor (PID ${__globalLock.pid || "?"}${__globalLock.dir ? `, carpeta ${__globalLock.dir}` : ""}). Esta copia se apaga sin lanzar otro bot. Si no hay ningún bot corriendo, borra ${__globalLockPath} y vuelve a intentar.`);
      process.exit(0);
    }
    if (__globalLock.recovered) console.log(`❄ Lock global de instancia anterior huérfano recuperado${__globalLock.recoveredReason ? ` (${__globalLock.recoveredReason}${__globalLock.prevPid ? `, PID anterior ${__globalLock.prevPid}` : ""})` : ""}.`);
  }
  process.on("exit", () => {
    try { single.releaseLock(); } catch {}
    if (__globalLock && __globalLockPath) { try { single.releaseLock(__globalLockPath); } catch {} }
  });
  // v2.6.222 · Raíz ordenada: changelogs y documentos sueltos → changelogs/ y docs/.
  // Solo el lanzador (los workers nunca pasan por aquí). TIDY_ROOT=0 lo apaga.
  try { require("./lib/tidyRoot").tidyRoot(__dirname); } catch (_) {}
}

// v2.6.89 · Temporales en <bot>/tmp (volumen grande) en vez del /tmp del contenedor,
// que se llenaba aunque el volumen tuviera GB libres (ENOSPC). Ver lib/tmpDir.js.
// Va ANTES de cargar main.js; los procesos hijos heredan TMPDIR.
try {
  const __tmp = require("./lib/tmpDir");
  const __r = __tmp.useBotTmpDir();
  if (!process.env.ESDEATH_CHILD) {
    console.log(__r.changed
      ? `🗂️  Temporales en ${__r.dir} (antes: ${__r.prev})`
      : `🗂️  Temporales se quedan en ${__r.dir} — ${__r.reason}`);
    console.log(`💾 ${__tmp.describeSpace()}`);
  }
} catch (_) {}

// ── Vigilante: mantiene el bot vivo aunque el panel no lo reinicie ──────
// Este proceso solo vigila; el bot real corre como proceso hijo y, si se
// cierra (!restart, memGuard, error grave), se vuelve a lanzar solo.
// Desactivar con SUPERVISOR: "off" en config.js.
if (!process.env.ESDEATH_CHILD && String(process.env.SUPERVISOR || "").toLowerCase() !== "off") {
  require("./lib/supervisor").runSupervisor(__filename);
  return; // el resto de index.js corre solo en el proceso hijo
}
// Detecta los CPU del servidor y ajusta los hilos de trabajo ANTES de que
// se use el disco o el cifrado (si no, Node ya fijó 4 hilos y no cambia).
try {
  const cpu = require("./lib/cpuInfo").applyThreadPool();
  console.log(`⚙️  CPU: ${cpu.cpus} (${cpu.source}${cpu.hostCpus !== cpu.cpus ? `, la máquina muestra ${cpu.hostCpus}` : ""}) → ${process.env.UV_THREADPOOL_SIZE} hilos de trabajo, ${cpu.heavySlots} vídeo(s)/ffmpeg a la vez`);
} catch (_) {}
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
  // v2.6.88: si la versión instalada de Baileys no es la fijada en
  // package.json (p. ej. tras actualizar el bot), reinstalar también.
  try {
    const spec = String(require("./package.json").dependencies["@whiskeysockets/baileys"] || "");
    let want = (spec.match(/@(\d+\.\d+\.\d+[^"]*)$/) || [])[1];
    // v2.6.226 · Baileys Esdeath viene DENTRO del bot (vendor/baileys-esdeath,
    // "file:" en package.json). Si lo instalado no es esa versión (p. ej. aún
    // está el oficial 7.3.1), se corre npm install una vez y queda enlazado.
    // v2.6.227 · Baileys Esdeath se instala desde el repo de GitHub de Jinn
    // (jinnxd4-wq/baileys-esdeath); la versión esperada va en "esdeathBaileys".
    if (!want) want = require("./package.json").esdeathBaileys;
    if (!want && spec.startsWith("file:")) {
      try { want = require("./" + spec.slice(5).replace(/^\.\//, "") + "/package.json").version; } catch (_) {}
    }
    const have = require("@whiskeysockets/baileys/package.json").version;
    if (want && have !== want) need.push("@whiskeysockets/baileys@" + want);
  } catch { need.push("@whiskeysockets/baileys"); }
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
    // v2.6.219 · Olvidar el package.json de Baileys leído ANTES de instalar,
    // para que el log de arranque muestre la versión nueva y no la vieja.
    try { delete require.cache[require.resolve("@whiskeysockets/baileys/package.json")]; } catch (_) {}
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

const { startBot, gracefulShutdown } = require("./main");
const { startMemGuard } = require("./lib/memGuard");
const settings   = require("./settings");
try { require("./lib/sessionAudit").logAudit(settings); } catch (_) {} // v2.6.226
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

// Keep-alive para ES-DEATH.API. v2.6.205: la API vive en Altare (no duerme),
// así que el ping queda apagado salvo KEEPALIVE=on o ESDEATH_API_KEEPALIVE_URL;
// cuando corre, manda la owner key (/api/health pide key).
startKeepAlive();
startMemGuard((why) => {
  console.warn(`♻️  memGuard: reinicio preventivo (${why})`);
  gracefulShutdown("memGuard", 1);
});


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
// v2.6.89: errores transitorios de red/socket ya no reinician el proceso entero
// (y con él a todos los sub-bots); ver lib/crashGuard.js. Los demás se guardan
// en data/last-crash.json y el bot avisa al owner del motivo al volver.
require("./lib/crashGuard").install({ logError });

process.on("unhandledRejection", (reason) => {
  // v2.6.227 · Envíos frenados por el escudo (cuenta limitada por WhatsApp):
  // no es un error del bot; se cuenta en silencio (logger.js los trata como ruido).
  if (reason && reason.code === "ESDEATH_TIMELOCK") { try { logError("escudo", reason); } catch (_) {} return; }
  // v2.6.89: con el disco lleno llegaron 47 en un día; una sola línea por minuto.
  try {
    const cg = require("./lib/crashGuard");
    if (cg.isDiskFull(reason)) { cg.onDiskFull(reason); return; }
  } catch (_) {}
  logError("unhandledRejection", reason);
});

// --- INICIAR BOT ---
startBot().catch((err) => {
  logError("startBot", err);
  process.exit(1);
});
