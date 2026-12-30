# v2.6.34 — El menú dice "Reenviado" y tiene diseño nuevo (2026-11-28)

## Lo que pidió Jinn
Le pasó una captura del menú de Alya (otro bot): el mensaje dice
"Reenviado", trae su imagen, saludo con el nombre, un bloque INFO (bot,
web, tipo, activo, nº de comandos) y la lista organizada. Pidió que el
menú de Esdeath diga reenviado como ese y que el diseño quede más
organizado, bonito, original y único.

## Lo del "Reenviado": con cuidado, por algo que ya pasó antes
El bot YA tenía una función para el look de reenviado,
`nightdriveContextInfo()` (main.js:357): `isForwarded` + metadata de
"canal" (`forwardedNewsletterMessageInfo` + `externalAdReply`). Se probó
aplicarla a TODOS los mensajes y el bot dejó de responder poco después:
WhatsApp probablemente descarta en silencio los mensajes con metadata de
reenvío "falsa" (sin error de Baileys, el mensaje simplemente nunca llega).
Por eso estaba revertida y la función quedó solo como referencia.

Esta versión usa SOLO el reenviado plano, como el de la captura de Alya:
`{ isForwarded: true, forwardingScore: 1 }`, sin metadata de canal y
SOLO en los envíos del menú (9 sitios: home, lista completa, categorías,
sección, error y fallback). Nuevo `lib/menuHome.js` con el contextInfo
congelado (`Object.freeze`) para que nadie le añada metadata por accidente.

⚠️ Si el menú alguna vez deja de llegar, avísame y lo quito: el riesgo
existe aunque sea mucho menor que con la variante de canal.

Además el menú ahora cita el comando del usuario (`quoted: msg`) en todos
sus envíos — como el de Alya, que cita el ".help" — antes solo lo hacían
`!menu cats` y `!menu <categoría>`.

## Diseño nuevo: el menú "home" (original de Esdeath)
El `!menu` ya no escupe la pared gigante de comandos. Ahora manda una
tarjeta compacta con el lenguaje visual propio del bot (cajas `╭ ┌ │ └`,
`▸`, `✧`, sans-bold), no una copia del de Alya:

```
╭─── ❄️ ───────────╮
│  Esdeath
│  El invierno llegó a tu chat
╰──────────────────╯

Buenas noches, @Jinn ❄️
Soy Esdeath, la general del hielo. Esto es lo que puedo hacer por ti:

┌─ ❄️ INFO
│ ❄️ Bot › Esdeath
│ 📡 Canal › (enlace del canal)
│ 🧩 Tipo › Principal / Sub-bot premium
│ 👤 Rol › Owner / Usuario
│ 👨‍💻 Dev › Jinn
│ ⌨️ Prefijo › !
│ 📦 Ver › ^2.6.34
│ ⏱️ Activo › 32 minutos 11 segundos
│ 👥 Viajeros › 128
│ 🔢 Cmds › 1.023
└─────────────────

✦ CATEGORÍAS ✦
💎 ECONOMÍA › `!menu economia` (42)
🎭 JUEGOS › `!menu juegos` (18)
... (las 21 categorías, cada una con su nº real de comandos)

💡 `!menu todo` · la lista completa de comandos
💡 `!menu <categoría>` · solo esa sección
💡 Pregúntame con `!ia` · ej: `!ia pon despacito`

╭─────────────────────╮
│ ❄️ Imperio de Esdeath
│ ♡ Hecho con amor por Jinn
╰─────────────────────╯
```

- Saludo según la hora de verdad: Buenos días (6–12), Buenas tardes
  (12–18), Buenas noches (resto). Antes decía "¿Qué deseas este día /
  esta noche?".
- El nº de comandos por categoría se cuenta del menú completo real
  (`countMenuSections`, en `lib/menuHome.js`), así que nunca queda viejo.
- El banner sigue igual: vídeo aleatorio de Esdeath (assets/menu), banner
  personalizado de `!setbanner`, Pinterest y `menu_banner.jpg` como
  respaldo.
- El lema premium (`!setslogan`) sigue apareciendo en el panel INFO.

## Lo que NO cambió (a propósito)
- El texto completo del menú NO se tocó: `!menu todo` (también `!menu all`
  / `!menu completo` / `!menu lista`) manda la lista clásica entera, y
  `!menu <categoría>` / `!menu cats` funcionan igual que antes (la
  extracción por secciones depende de ese texto).
- Nada de metadata de canal, nada global: el reenviado es solo del menú.

## Tests
- Nuevo `tests/menu.test.js`: **43/43** (contextInfo plano y congelado,
  sin metadata de canal; saludos por hora; tarjeta home completa; conteo
  por sección; cableado en main.js por lectura de fuente). Añadido a
  `test:plus`.
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js` (nuevo), `main.js` (caso `menu`), `package.json`,
`tests/menu.test.js` (nuevo).

## Qué probar tras desplegar
- `!version` debe decir **2.6.34**.
- `!menu`: debe llegar como "Reenviado", citando tu `!menu`, con el
  vídeo/banner y la tarjeta home (saludo + INFO + 21 categorías con nº).
- `!menu todo`: la lista completa clásica, también como reenviado.
- `!menu economia`: solo esa sección, también como reenviado.
- Si el menú NO llega (ni home ni todo), dímelo: quito el reenviado.
