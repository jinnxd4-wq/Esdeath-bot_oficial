# Panel rediseñado Esdeath (`/panel/`)

Rediseño completo del panel web (estética hielo / Emperatriz de Hielo), servido por
el propio bot desde esta carpeta (`web/public/panel/`).

**URL:** `http://TU_IP:PUERTO/panel/`

No requiere build ni dependencias: todo el CSS/JS es local y funciona sin internet.

## Páginas

| Ruta (relativa a `/panel/`) | Descripción | Datos |
|---|---|---|
| `index.html` | Login/registro con hero de Esdeath (vídeo de fondo) | Demo (enlace al login real) |
| `dashboard.html` | Estado del bot, stats y actividad | **Estado real** vía `/api/health`; sub-bots reales si hay sesión |
| `comandos.html` | Lista pública de comandos con búsqueda y filtros | **Reales** vía `/comandos.json` (generado desde `main.js`) |
| `subbots.html` | Gestión de sub-bots (demo) | Demostración |
| `stats.html` | Gráficas SVG (demo) | Demostración |
| `account.html` | Cuenta y seguridad (demo) | Demostración |

Las páginas con datos de demostración llevan un banner que enlaza al **panel clásico**
(las vistas EJS originales en `/dashboard`, `/stats`, `/account`), donde viven el login
real (bcrypt + sesiones + CSRF) y las acciones sobre sub-bots.

## Qué es real y qué es demo

- **Real:** estado online del bot (`/api/health`, público), catálogo completo de
  comandos (`/comandos.json`, público, se regenera solo cuando cambia `main.js`) y,
  si ya iniciaste sesión en el panel clásico, el conteo de tus sub-bots
  (`/api/subbots/status` usa la cookie de sesión same-origin).
- **Demo:** activity feed, gráficas de stats, gestión de sub-bots y cuenta.
  Para conectarlas hace falta exponer más endpoints JSON con CSRF; el panel clásico
  ya cubre esas funciones.

## Notas técnicas

- Montado sin tocar ninguna ruta: `express.static(web/public)` ya sirve esta carpeta.
- Cumple el CSP del bot (`script-src 'self'`, sin scripts inline; `media-src 'self'`
  para el vídeo del login).
- Modo claro/oscuro con persistencia, bottom-nav móvil, gráficas SVG que se redibujan
  al rotar, `prefers-reduced-motion` respetado.
- Los iconos SVG viven en `js/app.js` (`ICONS`).
- Para previsualizar sin el bot: `python3 -m http.server 8080` dentro de esta carpeta
  (las páginas caerán solas a datos de demostración).
