# Esdeath v2.6.201 — La IA gestiona FreeLLMAPI lo mejor posible

Jinn: «¿La IA gestiona bien ya la IA de freellapi?» → «Hazla lo mejor
posible». Sin tocar panel ni claves, sin crear/borrar claves.

## Qué gestiona ahora que antes no

- **Salud persistente por modelo** en `data/freellm-health.json`
  (éxitos, fallos 429/5xx/timeout, latencia media, último éxito/fallo),
  compartida principal + sub-bots, escritura atómica, sobrevive reinicios.
- **Enfriamiento tras 429** por modelo con backoff (60 s, 120 s, …,
  techo 30 min) según `Retry-After` si viene, también si el proveedor lo
  dice en el texto («comes back in about 4 hours»). En enfriamiento no
  se reintenta; si todos lo están, sondeo real solo al que vuelve antes.
- **Orden dinámico**: modelos grandes con herramientas/contexto primero
  (ruta `auto`), dentro del nivel el más sano y rápido; degradar a un
  modelo menor solo si el grande está en enfriamiento o fallando, y
  queda en log.
- **Presupuesto de tiempo**: los 40 s de FreeLLMAPI se reparten según la
  latencia histórica de cada modelo (6–20 s por intento), corte rápido
  a los lentos con alternativas, techo total 75 s intacto
  (FreeLLMAPI → Alyacore → Pollinations).
- **Circuit breaker**: 3 fallos enteros seguidos → pausa corta
  (2 min, duplicando hasta 10) saltando directo a Alyacore sin hacer
  esperar a cada usuario; al vencer, re-sondeo con una petición real
  a un solo modelo.
- **`!freellm`** (owner) muestra en español: último modelo que
  respondió, salud por modelo, enfriamientos y a qué hora vuelven,
  pausa del breaker. Sin claves.
- **Logs `[freellm]`** por intento: modelo, ok/fallo, ms y motivo.
- Aviso único de cuota de la 199 intacto.

## Archivos

- `lib/freellmapi.js`: gestión completa.
- `plugins/freellm.js`: estado con salud.
- `lib/botKnowledge.js`: catálogo IA.
- `tests/freellm201.test.js` (reloj falso) + asserts de versión.

Acumulativa desde la 193 (incluye 194–201). Sin tocar `data/` ni sesiones.
