/**
 * lib/supervisor.js — Mantiene el bot vivo SIN depender del panel.
 *
 * Problema: !restart, memGuard, los errores graves y badSession hacen
 * process.exit(1) esperando que Cafirexos/Pterodactyl vuelva a prender el
 * bot. Si el auto-reinicio del servidor está apagado (o el panel toma el
 * exit como "detenido"), el bot se queda APAGADO.
 *
 * Solución: index.js arranca este pequeño proceso "vigilante" que lanza el
 * bot como proceso hijo. Si el bot se cierra por lo que sea, el vigilante
 * lo vuelve a lanzar en 1–2 segundos. El contenedor nunca se apaga.
 *
 * - Botón STOP del panel (SIGTERM/SIGINT): se reenvía al bot, se espera a
 *   que guarde todo y se apaga de verdad (no se relanza).
 * - Si el bot se cae en bucle (se cae a los pocos segundos de arrancar
 *   muchas veces), espera cada vez más (hasta 60 s) para no quemar CPU.
 * - Desactivar: SUPERVISOR: "off" en config.js.
 */
const { fork } = require("child_process");

function runSupervisor(entryFile) {
  let child = null;
  let stopping = false;
  let quickCrashes = 0;
  let startedAt = 0;
  let intentional = false; // !restart / !setcpu: reinicio pedido, no es caída

  const start = () => {
    startedAt = Date.now();
    child = fork(entryFile, process.argv.slice(2), {
      env: { ...process.env, ESDEATH_CHILD: "1" },
      stdio: ["inherit", "inherit", "inherit", "ipc"],
      execArgv: process.execArgv,
    });
    child.on("message", (m) => { if (m && m.type === "esdeath-restart") intentional = true; });
    child.on("exit", (code, signal) => {
      child = null;
      if (stopping) {
        console.log("❄ Vigilante: bot detenido. Hasta luego.");
        process.exit(0);
        return;
      }
      const lived = Date.now() - startedAt;
      let wait;
      if (intentional) {
        wait = 1000;
        quickCrashes = 0;
        console.log("♻️  Vigilante: reinicio pedido por comando, prendiendo de nuevo...");
      } else {
        quickCrashes = lived < 30_000 ? quickCrashes + 1 : 0;
        wait = quickCrashes <= 1 ? 1500 : Math.min(60_000, 2000 * 2 ** (quickCrashes - 1));
        console.log(
          `♻️  Vigilante: el bot se cerró (código ${code ?? "-"}${signal ? `, señal ${signal}` : ""}). ` +
            `Lo vuelvo a prender en ${(wait / 1000).toFixed(1)}s...`
        );
      }
      intentional = false;
      setTimeout(start, wait);
    });
  };

  const stop = (sig) => {
    if (stopping) return;
    stopping = true;
    console.log(`❄ Vigilante: ${sig} recibido, apagando el bot...`);
    if (!child) return process.exit(0);
    try { child.kill(sig); } catch (_) {}
    // Si no cierra en 15 s, se fuerza.
    setTimeout(() => { try { child && child.kill("SIGKILL"); } catch (_) {} process.exit(0); }, 15_000).unref();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGHUP", () => stop("SIGHUP"));

  console.log("❄ Vigilante activo: si el bot se cierra, lo vuelvo a prender solo.");
  start();
}

module.exports = { runSupervisor };
