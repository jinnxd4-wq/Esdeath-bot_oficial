# Esdeath v2.6.75 — silencio total en privado (opción A)

Sustituye a la 2.6.74 entregada hoy: Jinn eligió la opción **A**.

En privado, un texto sin comando y sin llamar al bot ya no recibe
ninguna respuesta. La pista «Para hablar conmigo en privado…» de la
v2.6.33 se eliminó del todo (la 2.6.74 la limitaba a una vez cada
12 h; Jinn prefirió que no salga nunca).

En privado solo responde a:

- Comandos con prefijo (`!menu`, `!ping`, …)
- La IA cuando la llaman: «Esdeath …» o `!ia …`

Se mantiene todo lo demás de la 2.6.74: un prefijo solo («!», «/»)
queda en silencio, «Comando desconocido» solo con prefijo real y
palabra de comando, y en modo noprefix las palabras normales no
reciben ese aviso. En grupos no cambia nada.

## Pruebas en vivo (tras desplegar)

1. `!version` debe decir **2.6.75**.
2. En privado: «Xd», «Ahora veo», «hola» → silencio, sin pista.
3. En privado: «!» y «/» solos → silencio.
4. «!xyz» → «Comando desconocido».
5. «Esdeath hola» → la IA responde; `!ping` y `!menu` normales.

## Tests

- `tests/dm75.test.js` (38 checks: parseo, desconocido y enrutado
  completo con sock falso sobre las entradas de las capturas de
  Jinn; comprueba además que la pista ya no existe en main.js).
- Suites completas `test:plus` y `test:ai` en verde, verificadas
  desde el zip extraído.
