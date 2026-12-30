# V14 — IA: privado, dueño del sub-bot y órdenes naturales

## Arreglos
- **IA en privado:** responde a cualquier texto sin comando (solo charla, sin ejecutar órdenes si no dicen "Esdeath").
  Para ejecutar algo: `!comando` o "Esdeath, pon despacito". Desactivable con `AI_DM_ALWAYS=0`.
- **Dueño del sub-bot:** la IA ya no ignora los mensajes `fromMe` (la cuenta vinculada). En chats con terceros
  hace falta decir "Esdeath"; en el chat contigo mismo responde siempre.
- **Akinator:** `undici` fijado en 6.21.0 (Node 24 trae undici 7 → "maxRedirections is not supported").
  Tras actualizar: borrar `node_modules` y `package-lock.json`, `npm install`, comprobar `npm ls undici`.

## Mejoras de la IA (órdenes en lenguaje natural) — `lib/aiIntents.js`
Se resuelven localmente, sin gastar IA y sin depender de la red:
- Unidades: "cuánto es 10 km en millas", "pasa 15 celsius a fahrenheit" → `km2mi`, `c2f`…
- Divisas: "convierte 100 dólares a soles", "a cuánto está el dólar en soles" → `cambio`.
- Hora por ciudad/país: "qué hora es en Lima / Tokyo / Perú" → `horalima`, `horatokio`…
- Horóscopo, traducir ("traduce hola al inglés", "cómo se dice gracias en japonés"), acortar link, QR.
- Saldo, perfil, top de nivel, ranking de dinero; akinator, ahorcado, piedra-papel-tijera; chiste, frase, meme; stickers.
- Antes "cuánto es 10 km en millas" iba a `calc` y "mi saldo" no ejecutaba nada.
- +34 casos nuevos en `tests/ai-routing.test.js` (166/166).

## Órdenes múltiples
- La IA ejecuta varias órdenes en un solo mensaje, en orden: "dime la hora y cierra el grupo",
  "mi saldo, mi nivel y dime un chiste", "pon despacito y luego cierra el grupo".
- Conectores: y / luego / después / además / también / coma / punto y coma. Máximo 4 órdenes.
- Solo se parte si TODAS las partes son órdenes reconocidas (así "pon shakira y bad bunny" sigue siendo una).
  Si no sale limpio, sigue el flujo normal (IA con herramientas).
- Cada comando valida sus propios permisos (p. ej. `close` exige admin); si uno falla, avisa y sigue con el resto.
- Nuevas órdenes locales: "cierra/abre el grupo" (`close`/`open`) y "qué hora es" (`hora`).
- Nuevo test: `tests/ai-multi.test.js` (incluido en `npm run test:ai`).
