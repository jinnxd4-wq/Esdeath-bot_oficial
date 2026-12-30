// lib/hedge.js — cascada de backends "con cobertura" (hedged requests).
//
// Antes: Alyacore → (espera a que falle) → Esdeath → (espera) → OptiShield → Stellar…
// Si el primero tardaba 25 s en dar timeout, el usuario esperaba 25 s antes de que
// siquiera se consultara el segundo.
//
// Ahora: se lanza el 1.º; si en `hedgeMs` no respondió (o ya falló) se lanza el 2.º
// SIN cancelar el 1.º, y así sucesivamente. Se entrega cada resultado en cuanto
// llega (el primero en terminar gana). Si el caller consigue enviar con el primero,
// deja de iterar y los demás resultados se ignoran.
//
// starters: [{ name, fn: () => Promise<candidate> }]
// opts.failures (opcional): array que se rellena con { name, message, index }
// por cada starter que falla (index = orden de lanzamiento), para que el
// caller pueda resumir los fallos por fuente. El error lanzado cuando nada
// se entrega conserva su formato de siempre y además lleva .failures.
async function* hedged(starters, { hedgeMs = 3500, failures: failuresOut, fatal } = {}) {
  // v2.6.223 · fatal(e) → true corta la cascada YA con ese error (p. ej.
  // video demasiado largo: ninguna otra fuente lo va a arreglar).
  let fatalErr = null;
  const errors = [];
  const failures = failuresOut || [];
  const ready = []; // resultados ya listos y sin consumir
  let started = 0;
  let pending = 0;
  let wake = null; // despierta al generador cuando pasa algo
  const notify = () => {
    if (wake) {
      const w = wake;
      wake = null;
      w();
    }
  };

  const launch = () => {
    if (started >= starters.length) return false;
    const index = started;
    const { name, fn } = starters[started++];
    pending++;
    Promise.resolve()
      .then(fn)
      .then(
        (r) => {
          if (r) ready.push(r);
          else {
            errors.push(`${name}: sin resultado`);
            failures.push({ name, message: "sin resultado", index });
          }
        },
        (e) => {
          try { if (!fatalErr && typeof fatal === "function" && fatal(e)) fatalErr = e; } catch {}
          errors.push(`${name}: ${e?.message || e}`);
          failures.push({ name, message: String(e?.message || e), index });
        }
      )
      .finally(() => {
        pending--;
        notify();
      });
    return true;
  };

  launch();
  let yielded = 0;

  while (true) {
    if (fatalErr) throw fatalErr;
    if (ready.length) {
      yielded++;
      yield ready.shift();
      continue;
    }
    // Nada listo: ¿queda alguien en vuelo o por lanzar?
    if (pending === 0) {
      // Todos los lanzados ya terminaron: lanza el siguiente sin esperar el hedge.
      if (!launch()) break;
      continue;
    }
    // Espera a que algo termine, o a que venza el hedge para lanzar el siguiente.
    let timer;
    await new Promise((resolve) => {
      wake = resolve;
      if (started < starters.length) {
        timer = setTimeout(() => {
          wake = null;
          launch();
          resolve();
        }, hedgeMs);
      }
    });
    clearTimeout(timer);
  }

  if (!yielded) {
    const err = new Error(`Todos los backends fallaron.\n${errors.join("\n")}`);
    err.failures = failures;
    throw err;
  }
}

module.exports = { hedged };
