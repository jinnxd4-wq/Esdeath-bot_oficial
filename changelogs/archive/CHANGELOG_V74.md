# Esdeath v2.6.74 — en privado ya no responde a cualquier cosa

Jinn mandó dos capturas (2026-12-02): en privado, «Xd» y «Ahora veo»
recibían la pista «Para hablar conmigo en privado…» (tres seguidas en
un chat), y un «!» o un «/» solos caían en «Comando desconocido».

## Causas

1. La pista de la v2.6.33 salía con CADA texto del owner sin comando
   y sin decir «Esdeath», sin ningún límite.
2. Un prefijo sin comando dejaba `command` vacío y el caso por
   defecto respondía «Comando desconocido» siempre. En modo noprefix
   (prefijo `""`) pasaba con cualquier palabra normal, aunque el
   comentario del código decía que no debía responder a mensajes
   normales.

## Arreglo (lib/dmRouting.js, nuevo)

- Prefijo solo («!», «/», «!   ») → silencio: no es un intento de
  comando.
- «Comando desconocido» solo con prefijo real y palabra de comando
  (`!xyz` sigue avisando). En noprefix, una palabra desconocida es
  chat normal y queda en silencio; los comandos conocidos (cases y
  plugins, incluido `esdeath`) funcionan como siempre.
- La pista de privado se manda como máximo una vez por bot+chat
  cada 12 h; el resto de textos sin llamar al bot quedan en
  silencio. La IA con «Esdeath …» / `!ia` no cambia, y en grupos no
  cambia nada.

El parseo de comandos se movió a `parseCommand()` en
`lib/dmRouting.js` con el mismo comportamiento de siempre (incluido
el doble espacio de la v2.6.51: `!use  potion` → `use [potion]`).

## Pruebas en vivo (tras desplegar)

1. `!version` debe decir **2.6.74**.
2. En privado: escribe «Xd» → como máximo una pista; escribe
   «Ahora veo» y otro texto → silencio.
3. En privado: «!» y «/» solos → silencio.
4. «!xyz» → «Comando desconocido» (ese aviso se queda).
5. «Esdeath hola» → la IA responde como siempre; `!ping` y `!menu`
   normales.

## Tests

- Nuevo `tests/dm74.test.js` (41 checks: parseo, puerta de la pista
  y enrutado completo con sock falso sobre las entradas exactas de
  las capturas; en `test:plus`).
- `tests/use-item.test.js`: el chequeo del parseo sigue al código a
  `lib/dmRouting.js` y verifica el doble espacio ejecutando
  `parseCommand`.
- Suites completas `test:plus` y `test:ai` en verde, verificadas
  desde el zip extraído.
