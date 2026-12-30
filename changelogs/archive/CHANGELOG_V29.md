# v2.6.23 — La IA ya puede probar si un comando funciona

## El problema
Jinn le pidió a la IA en un grupo: "!IA puedes revisar si el comando
Akinator funciona?" y la IA contestó que no tenía acceso directo a la
conexión del bot y que no podía ejecutar la prueba real. El usuario
tenía que probarlo a mano.

## El arreglo
Ahora la IA SÍ puede probar comandos, con una prueba en seco:

- **Nueva herramienta `test_command` (para la IA):** ejecuta el comando
  sin enviar nada al chat y le devuelve a la IA si existe, si funcionó,
  qué respondió y por qué falló. Cuando le pidan revisar/comprobar si un
  comando funciona, la IA la usa en vez de decir que no puede.
- **Nuevo `lib/commandTester.js`:** el motor de la prueba. Envuelve el
  socket en un "socket de captura": los mensajes que el comando enviaría
  se guardan sin mandarse a WhatsApp, y las acciones que mutan el grupo
  (expulsar, cambiar nombre…) se bloquean y se registran como intentadas.
  Con timeout (20s) e informe en español.
- **Nuevo comando directo `!probar <comando> [args]`** (alias `!testcmd`,
  `!test`): para que Jinn pruebe cualquier comando él mismo. Ej:
  `!probar akinator`, `!probar play Despacito`. Listado en el menú (IA).
- **Limpieza de partidas:** si la prueba abre un Akinator, se cierra la
  partida al final para que no quede nada colgando.
- **Seguro por diseño:** los comandos de economía/tienda/gacha (daily,
  work, rw, buy, claim…) NO se ejecutan en seco — se deniegan con un
  mensaje claro, porque la prueba les daría recompensas de verdad.
- **Prompt actualizado:** la personalidad de Esdeath ahora dice
  expresamente que SÍ puede probar comandos con test_command y que nunca
  diga que no tiene acceso.

## Akinator
El comando existe (`!akinator` / `!aki`, juego del genio con el módulo
`silent-akinator-pro`, que ya está en package.json). Con esto, la IA ya
puede comprobarlo sola: `!IA revisa si akinator funciona`.

## Tests
- Nuevo `tests/command-tester.test.js`: 63/63 (captura, bloqueo de
  mutaciones, éxito/error/timeout, denylist, herramienta de la IA,
  catálogo y regresiones).
- Suite completa sin regresiones: `test:ai` (169/169, 13/13, 17/17,
  30/30, 54/54, 63 ok) y `test:plus` (37/37, 7/7, 9 ok, 17 ok, 42 ok,
  31 ok).

## Para Jinn
Actualizar el zip en el hosting y reiniciar. Probar: `!probar akinator`
y `!IA revisa si el comando Akinator funciona?` — la IA tiene que
probarlo y contestar con el resultado, no con que no puede.
