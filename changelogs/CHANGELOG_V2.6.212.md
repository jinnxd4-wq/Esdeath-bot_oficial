# Esdeath v2.6.212 — Web imperial (2026-12-28)

Acumulativa sobre v2.6.204 (incluye de la 205 a la 211).

## Web nueva por completo
- Diseño nuevo de toda la web: hielo, azul marino profundo, acentos cian y toques dorados imperiales. Cristal esmerilado, copos de nieve suaves y animaciones ligeras.
- Si el teléfono tiene "reducir movimiento" activado, las animaciones se apagan solas.
- Pensada primero para Android (412 px) y también se ve bien en PC. Nada se sale de la pantalla.
- **Inicio** convertido en una página de presentación de verdad:
  - portada con el arte de Esdeath;
  - cifras en vivo: comandos, alias, categorías y si el bot está en línea;
  - secciones: IA que ejecuta comandos, sub-bots, gacha/economía, descargas, juegos y moderación;
  - demo de chat con la IA;
  - cómo conseguir un sub-bot en 3 pasos, plan normal y premium;
  - botón para unirse al canal oficial.
- Pie de página con **⚡ Powered by ByteNode Hosting** (enlace de referido ESDEATH), siempre visible.
- **Comandos**: búsqueda instantánea (tecla "/" en PC, Esc para borrar), chips por categoría, insignias (Solo Jinn, Admin, Premium, Grupo), botón Copiar y botón para volver arriba.
- **Login, registro, cuenta, panel, vincular, estadísticas y página de error** rediseñados con el mismo estilo. Formularios más cómodos en el móvil.
- Se arregla el `${p}` que salía tal cual en algunas descripciones de la web (ej. "Cancela con ${p}ahorcadostop"). Ahora sale el prefijo real.
- Sin dependencias nuevas ni CDNs. Las fuentes salen del propio servidor y no hay imágenes nuevas; se reutilizan las que ya estaban.
- No cambia nada del funcionamiento: mismas rutas, formularios, sesiones y CSRF.

## Cifra de comandos unificada
- Antes el !menu decía ~2250 y la web ~750. Las dos cifras eran ciertas, pero parecían contradecirse.
- Ahora el menú y la web muestran las dos de la misma forma: **"750 comandos · 2250 con alias"**. La primera cifra cuenta comandos reales; la segunda, todos los nombres que acepta el bot, alias incluidos.
- Se calcula una sola vez y se guarda en caché. Si algo falla, el menú muestra la cifra de antes.
- Archivo nuevo: lib/cmdCounts.js.

## Archivos
- Nuevo: lib/cmdCounts.js
- Cambiados: main.js (línea del menú), web/routes/public.js, web/lib/commandsCatalog.js, web/public/css/esdeath.css, web/public/js/app.js, todas las vistas de web/views/ (incluidas partials/head y partials/foot), plugins/version.js, package.json, package-lock.json
