// lib/sessionGuard.js — evita la "pelea" entre dos copias con la misma sesión.
//
// Si dos procesos (por ejemplo un deploy viejo que quedó encendido y el nuevo)
// usan la MISMA sesión de WhatsApp, cada vez que uno conecta WhatsApp desconecta
// al otro con "connectionReplaced" (440). Antes el bot volvía a conectar a los
// 3 s (sub-bots) o 20 s (principal) para siempre: las dos copias se turnaban sin
// parar, cada una renovando las llaves de cifrado por su lado. Resultado: unos
// mensajes los descifra una copia y otros la otra → "Esperando mensaje" a ratos,
// y respuestas con código viejo.
//
// Ahora cada reemplazo seguido espera más (20 s → 1 min → 5 min) y, si sigue
// pasando, el bot se pausa 30 min y avisa.
//
// v2.6.51 · El detector solo veía "4 reemplazos en 30 min" y lo trataba como
// prueba de otra copia, pero esos 440 también salen cuando el proceso viejo
// no muere antes de que arranque el nuevo al reiniciar/redeployar (justo lo
// que pasa al reinstalar varias veces seguidas). Cambios:
//  - Ventana de gracia de 60 s tras el arranque (opts.graceMs): los 440 de
//    los primeros segundos son el proceso viejo apagándose, no otra copia.
//  - Evidencia: un reemplazo solo es "fuerte" si el socket llevaba estable
//    > 60 s (opts.strongUptimeMs) o si es una recaída < 120 s tras el
//    anterior (opts.repeatMs, el patrón de dos copias peleando). La pausa
//    de 30 min y el aviso solo se disparan con >= 2 hits fuertes; sin
//    ellos, el 4.º hit espera 5 min sin pausar ni avisar.
//  - El mensaje ya no afirma "otra copia" como hecho: dice lo que se vio
//    (N desconexiones 440 en 30 min) y cómo verificarlo.
//
// v2.6.57 · Backoff escalonado: si el conflicto se repite tras cada pausa,
// la siguiente pausa se alarga (30 → 60 → 120 min, tope 120) en vez de
// ciclar pausas de 30 min todo el día. El reset a los 5 min estables vuelve
// a empezar en 30 min. El aviso (conflictWarning) ya muestra la pausa real
// que se aplicó, no siempre "30 min".

const WINDOW_MS = 30 * 60 * 1000;          // reemplazos contados en los últimos 30 min
const STEPS_MS = [20_000, 60_000, 5 * 60_000];
const PAUSE_MS = 30 * 60 * 1000;
const MAX_PAUSE_MS = 120 * 60 * 1000;      // tope del backoff escalonado
const GRACE_MS = 60 * 1000;                // gracia tras el arranque
const STRONG_UPTIME_MS = 60 * 1000;        // socket estable > 60 s antes del 440
const REPEAT_MS = 120 * 1000;              // recaída < 120 s tras el 440 anterior
const MIN_STRONG_FOR_CONFLICT = 2;         // hits fuertes para pausar + avisar

function createConflictGuard(opts = {}) {
  const windowMs = opts.windowMs || WINDOW_MS;
  const steps = opts.stepsMs || STEPS_MS;
  const pauseMs = opts.pauseMs || PAUSE_MS;
  const maxPauseMs = opts.maxPauseMs || MAX_PAUSE_MS;
  // v2.6.57 · Escalera de pausas: 30 → 60 → 120 min (tope). Si se pasa
  // pauseStepsMs explícito, manda eso.
  const pauseSteps = opts.pauseStepsMs || [pauseMs, pauseMs * 2, pauseMs * 4].map((ms) => Math.min(ms, maxPauseMs));
  const graceMs = opts.graceMs ?? GRACE_MS;
  const strongUptimeMs = opts.strongUptimeMs || STRONG_UPTIME_MS;
  const repeatMs = opts.repeatMs || REPEAT_MS;
  const minStrong = opts.minStrongForConflict ?? MIN_STRONG_FOR_CONFLICT;
  const startedAt = opts.startedAt ?? Date.now();
  const hits = new Map(); // id -> [{ t, strong }]
  const pauses = new Map(); // id -> nº de pausas seguidas por conflicto

  return {
    /**
     * Registra un connectionReplaced y dice cuánto esperar antes de reconectar.
     * @param {string} id
     * @param {number} [now]
     * @param {{ uptimeMs?: number }} [evidence] — cuánto llevaba conectado el
     *   socket antes de que lo reemplazaran (Date.now() - bootTime en el call-site).
     */
    noteReplaced(id, now = Date.now(), evidence = {}) {
      const key = String(id);
      // Ventana de gracia: los 440 justo tras arrancar son el proceso viejo
      // que aún no murió, no otra copia. No cuentan (ni para el conteo ni
      // para la pausa). Los timestamps anteriores al arranque (relojes de
      // tests) no entran en gracia.
      if (now >= startedAt && now - startedAt < graceMs) {
        return { count: 0, strongCount: 0, delayMs: steps[0], conflict: false, grace: true };
      }
      const list = (hits.get(key) || []).filter((h) => now - h.t < windowMs);
      const uptimeMs = evidence.uptimeMs;
      const prev = list[list.length - 1];
      const strong =
        (typeof uptimeMs === "number" && uptimeMs > strongUptimeMs) ||
        (prev != null && now - prev.t < repeatMs);
      list.push({ t: now, strong });
      hits.set(key, list);
      const count = list.length;
      const strongCount = list.filter((h) => h.strong).length;
      if (count > steps.length) {
        if (strongCount >= minStrong) {
          // v2.6.57 · La pausa se alarga si el conflicto se repite tras
          // cada pausa (30 → 60 → 120 min, tope 120). El primer conflicto
          // sigue siendo 30 min, como siempre.
          const level = Math.min(pauses.get(key) || 0, pauseSteps.length - 1);
          const nextPauseMs = pauseSteps[level];
          pauses.set(key, (pauses.get(key) || 0) + 1);
          return { count, strongCount, delayMs: nextPauseMs, conflict: true, pauseLevel: level, pauseMs: nextPauseMs };
        }
        // Muchos 440 pero sin evidencia de otra copia: se espera lo máximo
        // del escalado, sin pausar ni avisar.
        return { count, strongCount, delayMs: steps[steps.length - 1], conflict: false };
      }
      return { count, strongCount, delayMs: steps[count - 1], conflict: false };
    },
    /** Conexión estable un rato: se olvidan los reemplazos (y la escalera de pausas) de ese id. */
    reset(id) { hits.delete(String(id)); pauses.delete(String(id)); },
    count(id, now = Date.now()) {
      return (hits.get(String(id)) || []).filter((h) => now - h.t < windowMs).length;
    },
    strongCount(id, now = Date.now()) {
      return (hits.get(String(id)) || []).filter((h) => now - h.t < windowMs && h.strong).length;
    },
  };
}

function conflictWarning(who, count, pauseMs = PAUSE_MS) {
  // v2.6.57 · La pausa que se muestra es la real (con backoff escalonado
  // puede ser 30, 60 o 120 min); por defecto 30 min, como siempre.
  const pauseMin = Math.max(1, Math.round(pauseMs / 60000));
  return (
    `⚠️ *Sesión en conflicto* (${who})\n\n` +
    `WhatsApp desconectó este bot ${count} veces en 30 min con "sesión reemplazada" (440). ` +
    `Eso pasa cuando *otra copia* usa la misma sesión, pero también cuando el proceso viejo no muere ` +
    `antes de que arranque el nuevo al reiniciar o redeployar.\n\n` +
    `Mientras se pisan, las llaves de cifrado se renuevan por dos lados: salen mensajes en "Esperando mensaje" ` +
    `y respuestas con código viejo.\n\n` +
    `Lo pausé ${pauseMin} min para no seguir peleando. Cómo verificarlo: revisa que no haya 2 procesos node corriendo ` +
    `en el panel y compara !version en ambos bots. Apaga la copia vieja y reinicia este bot.`
  );
}

module.exports = { createConflictGuard, conflictWarning };
