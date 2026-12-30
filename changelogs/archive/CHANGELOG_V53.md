# v2.6.47 — El saludo del menú usa la hora de Cuba (2026-11-28)

## Lo que pidió Jinn
"Si pero pq siempre dice día si antes decía día o noche dependiendo":
el menú siempre decía "¿Qué deseas este día?", también de madrugada.

## Causa
El menú calculaba día/noche con la hora del SERVIDOR
(`new Date().getHours()`), que va 4-5 h por delante de Cuba: a las
3 de la mañana en Cuba el servidor ya era de mañana, así que decía
"este día" (y la tarjeta "Buenos días"). El cambio de día/noche
caía a la 1 de la mañana / 1 de la tarde en Cuba, no a las 6.

## Fix
- Nuevo `getHavanaHour()` en `lib/menuHome.js`: la hora en
  `America/Havana` con `Intl.DateTimeFormat` (no depende de la zona
  horaria del servidor ni del panel).
- El menú usa `getHavanaHour()`: de 6:00 a 17:59 "este día", el resto
  "esta noche", en hora de Cuba.

## Tests
- `tests/menu.test.js`: **103/103** (fechas fijas: 08:10 UTC son las
  3 en Cuba; 18:00 UTC es la 1 de la tarde; 23:30 UTC son las 6 y
  media de la tarde; el menú ya no usa `getHours()` del servidor).
- `tests/menu-runtime.test.js`: **OK** (el menú que se envía de
  verdad dice día/noche según la hora de Cuba).
- Suite completa en verde: `test:ai` y `test:plus`.
- Verificado en vivo: 08:42 UTC → 3:42 AM en Cuba ("esta noche").

## Archivos tocados
`lib/menuHome.js` (helper), `main.js` (el menú usa la hora de Cuba),
`package.json`, `tests/menu.test.js`, `tests/menu-runtime.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.47**.
- De madrugada en Cuba el menú dice "¿Qué deseas esta noche?" y de
  día "¿Qué deseas este día?".
- OJO: el despliegue sigue atascado en la 2.6.42 (Jinn reemplaza los
  archivos y la versión no cambia). Hasta que el panel coja la
  2.6.47, el bot seguirá diciendo "este día" de madrugada.
