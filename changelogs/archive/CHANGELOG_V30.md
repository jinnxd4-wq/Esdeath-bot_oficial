# v2.6.24 — La IA prueba comandos y si fallan, los arregla

## El problema
La v2.6.23 dejó a la IA probando comandos, pero con dos huecos:
1. Cuando un comando explotaba, main.js tragaba el error y lo mandaba como
   mensaje normal ("Ocurrió un error al ejecutar…" / "Error en el
   plugin: …"), así que la prueba decía "funciona" cuando en realidad
   había fallado.
2. Si la prueba fallaba, la IA no tenía un camino para arreglarlo: solo
   reportaba el fallo.

## El arreglo
- **El probador ya detecta los errores tragados** (`lib/commandTester.js`):
  detecta los mensajes de error de main.js ("Ocurrió un error…", "Error
  en el plugin:", "módulo no instalado", "no pude conectar…") y marca la
  prueba como FALLIDA con el error real. También incluye el detalle
  completo del error y una pista de diagnóstico (sin saldo, falta un
  módulo npm, API caída, bug de código, clave inválida…).
- **Origen del comando** (`lib/cmdCatalog.js`, nuevo `sourceFile()`):
  la prueba dice en qué archivo vive el comando (`plugins/play.js`,
  `main.js`…), para que la IA sepa qué leer.
- **Ciclo completo en la IA** (prompt + herramienta `test_command`):
  si la prueba falla, la IA lee el archivo, diagnostica la causa, propone
  el arreglo y —si Jinn le pidió arreglarlo ("arréglalo", "revísalo y
  arréglalo si falla")— lo aplica directo; si solo le pidió revisar,
  espera el "sí" de Jinn antes de tocar código. Después vuelve a probar
  con test_command para verificar que quedó y reporta qué fallaba, qué
  cambió y si la nueva prueba pasa. Si el fallo no es de código (API
  caída, sin saldo, falta un módulo), dice exactamente qué hace falta en
  vez de inventar un arreglo. Solo Jinn puede aprobar cambios de código.
- **`write_file` ahora recarga plugins en caliente:** al editar un archivo
  de `plugins/`, la IA recarga los plugins sin reiniciar (antes solo
  limpiaba la caché y el arreglo no se aplicaba hasta reiniciar). Los
  cambios en `main.js`/`lib/` siguen necesitando reinicio, y la IA lo dice.
- **`!probar` ahora orienta:** si la prueba falla, añade "Pídele a la IA
  que lo arregle: *!IA arregla el comando X*".

## Tests
- `tests/command-tester.test.js` ampliado: 97/97 (detección de errores
  tragados, pistas, detalle, origen, instrucciones de arreglo según
  owner/no-owner, recarga de plugins con write_file, ciclo en el prompt).
- Suite completa sin regresiones: `test:ai` (169/169, 13/13, 17/17,
  30/30, 54/54, 97 ok) y `test:plus` (37/37, 7/7, 9 ok, 17 ok, 42 ok,
  31 ok).

## Para Jinn
Actualizar el zip en el hosting y reiniciar. Probar el ciclo entero:
`!IA revisa el comando play y arréglalo si falla` — la IA prueba, y si
algo falla, diagnostica, lo arregla y vuelve a probar para confirmar.
