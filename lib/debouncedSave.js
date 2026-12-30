/**
 * lib/debouncedSave.js
 * Junta muchas escrituras seguidas del mismo JSON en UNA sola.
 *
 * Antes: cada mensaje de grupo (x cada sub-bot que estaba en ese grupo)
 * hacía JSON.stringify() del archivo COMPLETO de perfiles/economía/gacha
 * y lo encolaba para escribir. Con 50+ sub-bots eso era cientos de
 * stringify por segundo bloqueando el proceso → todos los bots lentos.
 * Ahora: se guarda como mucho una vez cada `delayMs` (2 s por defecto)
 * con el último estado, y al apagar se vuelca lo pendiente.
 */
const { writeAtomic, writeAtomicSync } = require("./safeJson");

const DEFAULT_DELAY = Math.max(250, Number(process.env.SAVE_DEBOUNCE_MS) || 2000);
const savers = new Set();
let exitHookInstalled = false;

function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  // "exit" corre en process.exit() (gracefulShutdown lo llama) y al terminar
  // normalmente. Solo se permite código síncrono aquí.
  process.on("exit", () => {
    for (const s of savers) {
      try { s.flushSync(); } catch (_) {}
    }
  });
}

/**
 * @param {string} filePath
 * @param {{ delayMs?: number, label?: string }} [opts]
 */
function createDebouncedSaver(filePath, opts = {}) {
  const delayMs = opts.delayMs || DEFAULT_DELAY;
  const label = opts.label || filePath;
  let pending = null; // último objeto a guardar
  let timer = null;

  const flush = () => {
    timer = null;
    if (pending == null) return Promise.resolve();
    const data = pending;
    pending = null;
    return writeAtomic(filePath, data).catch((e) =>
      console.error(`[save] ${label}:`, e?.message || e)
    );
  };

  const saver = {
    /** Marca para guardar; escribe como mucho 1 vez cada delayMs. */
    schedule(data) {
      pending = data;
      if (!timer) {
        timer = setTimeout(flush, delayMs);
        if (typeof timer.unref === "function") timer.unref();
      }
    },
    /** Escribe ya (async). */
    flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      return flush();
    },
    /** Escribe ya (sync) — solo para el apagado. */
    flushSync() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (pending == null) return;
      const data = pending;
      pending = null;
      writeAtomicSync(filePath, data);
    },
  };
  savers.add(saver);
  installExitHook();
  return saver;
}

module.exports = { createDebouncedSaver };
