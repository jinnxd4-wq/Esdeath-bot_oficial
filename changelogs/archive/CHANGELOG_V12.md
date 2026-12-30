# Changelog v12 — Panel web (2.3.0)

## Bugs de la IA (mensajes citados y frases normales)
- `!sticker` por mención no veía la imagen citada y "hazlo sticker" no se reconocía.
- Las funciones que leían el mensaje citado solo miraban mensajes de texto (28 lugares): ahora usan un lector común que también entiende fotos con texto, mensajes temporales y "ver una vez".
- Palabras comunes ejecutaban comandos ("dice" → dado, "dime la verdad" → `!verdad`, "gracias por la ayuda" → menú, "te debo dinero" → saldo, "tira un dado" → gacha…).
- Preguntas sobre el bot ("¿conoces mi bot?") devolvían el menú en vez de una respuesta.

## IA — ronda 2 (con banco de pruebas: `npm run test:ai`)
- **Una explicación de la IA ya no ejecuta comandos.** Si respondía «usa !menu para ver todo», el bot lanzaba `!menu` (y con `!ban`, `!work`, `!daily`… igual). Ahora solo se ejecuta si el usuario pidió HACER algo, el comando existe, no es sensible y la respuesta menciona uno solo. Se acabaron comandos inventados como `!gusto` o `!el`.
- **Preguntas informativas y afirmaciones son charla**: «para qué sirve work», «cómo uso play», «la foto que subí está bonita», «mi nivel de inglés es bajo», «voy a dormir», «dame tiempo»…
- **Proveedores de IA**: tiempo máximo por proveedor y disyuntor (tras 3 fallos seguidos se salta 2 min). Un proveedor caído ya no hace esperar a cada mensaje.
- **«Pensando…» diferido**: solo aparece si tarda más de 1,2 s. Los comandos rápidos ya no dejan «Se eliminó este mensaje».
- **Los errores técnicos (proveedores, URLs, códigos HTTP) ya no se muestran en el chat**, solo en el log.
- Nuevo banco `tests/ai-routing.test.js` (133 casos) y `tests/ai-chain.test.js` (13): añade ahí cada fallo nuevo que veas.

## Eliminado: modo auto-VV
- Se quitó por completo el modo oculto que, al escribir el owner «te aamo», reenviaba en secreto al owner las fotos de «ver una vez» que el bot veía en grupos y privados (y avisaba «Modo auto-VV ACTIVADO/DESACTIVADO» desde cada sub-bot).
- Borrado: el estado y el archivo `data/auto-vv-owner.json`, la frase de activación, el reenvío automático y sus ayudantes. El comando manual `!vv` no se tocó.
- Si en tu servidor existe `data/auto-vv-owner.json`, puedes borrarlo: ya nada lo lee.

## Web — seguridad
- `/api/pair` estaba **abierta** si no había `BOT_API_SECRET`: ahora se desactiva sin secreto y compara en tiempo constante.
- Secretos de ejemplo del `.env.example` rechazados; el secreto de sesión ya no tiene un valor fijo conocido.
- Bloqueo por intentos en login/registro/vinculación; hash y comparación bcrypt asíncronos.
- CSRF en todos los POST; logout solo por POST; CSP sin scripts inline; cabeceras de seguridad.
- Mensajes de error/éxito ya no se reflejan desde la URL (suplantación de mensajes).
- Errores de login que no revelan si el correo existe; contraseña mínima razonable.
- Vinculación con Google: exige correo verificado y evita el "pre-secuestro" de cuentas.
- Las vistas ya no reciben `password_hash`; el ranking oculta los números de WhatsApp.
- Base JSON con escritura atómica, `.bak` y recuperación (un JSON roto antes vaciaba la base).
- Sesiones en archivo en lugar de memoria.

## Web — sub-bots
- **Eliminar solo ocultaba el sub-bot**: seguía funcionando y liberaba el cupo (límite saltable). Ahora detiene el socket y borra la sesión.
- Un número no puede vincularse dos veces ni pisar el sub-bot de otra cuenta o uno creado con `!code`.
- El tipo **premium** elegido en la web no tenía efecto en el bot: ahora marca el sub-bot como premium (con la caducidad de la cuenta).
- Estado en vivo + detección automática (adiós "Marcar conectado" manual) y acciones detener/reiniciar.
- Sin motor listo, ya no se generan códigos falsos (solo con `WEB_DEMO=1`).

## Web — contenido y diseño
- Nueva página pública de comandos con búsqueda y categorías.
- Rediseño mobile-first, componentes accesibles, copiar por HTTP, toasts, confirmaciones.
- Nueva página de cuenta: contraseña, sesiones, actividad reciente, eliminar cuenta.
