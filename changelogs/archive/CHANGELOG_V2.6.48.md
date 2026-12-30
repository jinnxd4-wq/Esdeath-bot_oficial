# v2.6.48 — Adivina la fruta (!fruta)

Nuevo minijuego con imágenes, a petición de Jinn: "un comando para q salga
la fruta y nosotros la debemos de adivinar".

## El juego

`!fruta` (alias: `!frutas`, `!adivinafruta`, `!guessfruit`) abre una ronda
en el chat; `!frutastop` la cancela. El primero en escribir el nombre exacto
de la fruta gana **200-500 coins** y una victoria en `!juegostats`
("🍇 Adivina la fruta"). 30 segundos por ronda; al acabarse revela la fruta.

Cada ronda sale de una forma distinta (el modo es aleatorio):

1. **Foto (50%)** — una foto real de la fruta, de Wikimedia Commons (URLs
   directas, verificadas una a una con HTTP 200). 20 frutas: manzana,
   plátano, naranja, uva, fresa, piña, mango, sandía, limón, cereza,
   melocotón, pera, kiwi, coco, melón, papaya, aguacate, arándano,
   frambuesa y mandarina.
2. **Pista (25%)** — una adivinanza ("Amarillo, curvo y dulce; es la fruta
   favorita de los monos").
3. **Letras revueltas (25%)** — el nombre desordenado ("A A N Z A M N").

La fruta no se repite dos rondas seguidas en el mismo chat.

## Detalles

- **Respuestas flexibles:** valen los alias y el habla de Cuba — "banana",
  "guineo" y "banano" son plátano; "china" es naranja; "fruta bomba" es
  papaya; "durazno" es melocotón; "frutilla" es fresa. Sin tildes y en
  plural también valen ("manzanas", "pina").
- **La respuesta debe ser el nombre exacto:** "me gusta la manzana" o un
  comando como "!menu" no se tragan; la ronda sigue y el mensaje fluye.
  Un acierto de otra fruta tampoco cierra la ronda (los demás siguen
  intentando).
- **Si la foto no carga, la ronda sigue con pista** (misma fruta, nunca se
  rompe). Se probó primero DuckDuckGo (lo usa !adivinapj) y desde el
  servidor de pruebas devuelve error, por eso la foto viene de Wikimedia
  Commons, que sí responde.
- **Sin choques con otros juegos:** !fruta no arranca si hay un ahorcado o
  un adivinapj activos (se responden con palabras y la respuesta sería
  ambigua). Los juegos numéricos (trivia, adivina, ttt) no chocan.
- Menú: nueva línea en JUEGOS (ahora 11 juegos). `!juegostats` muestra la
  fruta.

## Archivos

- Nuevo `lib/fruitGame.js`: datos puros (20 frutas con foto, pista y
  alias) + normalización, sorteo y letras revueltas. Sin dependencias.
- `games.js`: `cmdFruit`, `cmdFruitStop`, `checkFruitAnswer` (en el checker
  maestro), `FRUIT_REWARD [200, 500]`, etiqueta en `GAME_LABELS`.
- `main.js`: casos `!fruta`/`!frutas`/`!adivinafruta`/`!guessfruit` y
  `!frutastop`/`!fruitstop`; línea del menú en JUEGOS.

## Tests

- Nuevo `tests/fruit.test.js` (195/195): 20 frutas, fotos en Commons, sin
  colisiones de alias, normalización, letras revueltas (nunca sale el
  nombre tal cual, ni con "coco"), sorteos, cableado.
- Nuevo `tests/fruit-runtime.test.js` + `tests/fruit-runtime-child.js`
  (21/21): flujo real con sock y economía falsos — pista, letras, alias,
  acierto con coins (200-500), victoria en juegostats, intento fallido que
  no consume, doble ronda, stop, timeout, y caída de foto a pista.
  El hijo corre con `NODE_PATH=tests/stubs` (stub mínimo de `chess.js`,
  que games.js exige y no hay en node_modules); `tests/stubs/chess.js`
  solo existe para los tests. Se añadió salida explícita porque `logger.js`
  arranca un `setInterval` de 24 h y el proceso no terminaría solo.
- `test:plus` ahora incluye los dos tests nuevos. Suites verdes:
  `test:plus` (incl. menú 103/103) y `test:ai`.

## Despliegue

Como siempre: reemplazar los archivos, reiniciar y comprobar que
`!version` diga **2.6.48** (el panel sigue atascado en la 2.6.42; si dice
otra versión, el zip no reemplazó o el proceso no reinició).
