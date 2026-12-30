# v2.6.22 — Claves de vuelta en el código (como antes)

## El problema
Tras la v2.6.16 el bot ya no llevaba claves en el código: había que
ponerlas en el panel del hosting. Como nunca se pusieron, el bot
desplegado se quedó sin ninguna y dejaron de funcionar la IA ("Alyacore
falló: sin respuesta" en los 3 proveedores) y las descargas ("Sin media
de TikTok en ningún backend", porque Alyacore, Esdeath API y OptiShield
fallaban los tres por falta de clave).

## El arreglo (a petición de Jinn)
Las 5 claves vuelven a estar en el código, con los mismos valores que
tenían antes:
- `config.js`: `ESDEATH_API_KEY`, `ALYACORE_KEY`, `ALYACORE_YT_KEY`,
  `PERMAFROST_API_KEY`.
- `settings.js` (`apis`): alyacore, alyacoreYt, esdeathKey, optishield.

Pero con una mejora respecto a como estaban antes: son un **respaldo**,
no un pisotón. Si el panel define la variable, el panel gana
(`config.js` solo rellena lo que no viene del entorno;
`settings.js` hace `process.env.X || <respaldo>`). Así, cuando Jinn
rote una clave, basta con poner la nueva en el panel, sin tocar el
código. Verificado: sin variables las 5 resuelven; con variable puesta,
gana el panel.

## Advertencia (lee SEGURIDAD_CLAVES.md)
Este zip vuelve a llevar las claves dentro: **no lo compartas en
público**. Y rota las dos personales cuando puedas (Esdeath API owner y
Permafrost), porque ya se vieron en zips anteriores; las de Alyacore son
compartidas y no hace falta rotarlas.

## Tests
- Suite completa sin regresiones: `test:ai` (169/169, 13/13, 17/17,
  30/30, 54/54) y `test:plus` (37/37, 7/7, 9 ok, 17 ok, 42 ok, 31 ok).
- Verificación extra: con entorno vacío las 5 claves resuelven y
  Permafrost queda habilitado; con variable de panel puesta, gana el
  panel.

## Para Jinn
Actualizar el zip en el hosting y reiniciar. Probar: `!IA Hola` (la IA
tiene que responder), `!tt` con un link de TikTok y `!tourl`. Ya no hace
falta poner las 5 variables en el panel para que funcione.
