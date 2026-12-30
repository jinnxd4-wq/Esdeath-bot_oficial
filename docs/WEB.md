# Panel web Esdeath (mismo servidor que el bot)

La web corre **en el mismo proceso Node** que el bot. No hace falta dominio de pago.

```
http://TU_IP:PUERTO      (usa el puerto de tu allocation, p. ej. 5109)
```

## Dos paneles desde v20

| Panel | URL | Qué es |
|---|---|---|
| **Clásico (funcional)** | `/`, `/login`, `/dashboard`, `/stats`, `/account`, `/pair` | Login real (bcrypt, sesiones, CSRF) y acciones reales sobre sub-bots |
| **Rediseñado (v2)** | `/panel/` | Estética hielo nueva: login con vídeo, dashboard, comandos con búsqueda, stats SVG, bottom-nav móvil. **Comandos y estado del bot en vivo**; el resto son vistas de demostración con enlace al panel clásico |

El panel rediseñado vive en `web/public/panel/` (estáticos, cero dependencias, cumple
el CSP). Detalle completo en `web/public/panel/README.md`.

Si falla en Chrome normal y solo va en incógnito: borra cookies de ese sitio o prueba la **IP** en lugar del hostname.

## Qué incluye (v12)

| Área | Novedades |
|---|---|
| **Seguridad** | Contraseñas con bcrypt **asíncrono** (ya no congela el bot), bloqueo por intentos (IP, IP+correo y correo), CSRF en todos los formularios, CSP estricta + cabeceras, sesiones en archivo (sobreviven reinicios), mensajes de login que no revelan si existe el correo, cambio de contraseña, cierre de otras sesiones, historial de actividad y eliminación de cuenta |
| **Sub-bots** | Estado **en vivo** (en línea / desconectado / esperando / caducado), detección automática de la vinculación, **Detener / Iniciar / Reiniciar / Desvincular** reales, cuenta atrás del código |
| **Comandos** | Página pública `/comandos` con búsqueda y categorías, generada desde el catálogo completo del bot (`lib/cmdCatalog`: menú + switch + plugins + reacciones, siempre al día). Sin NSFW. Los comandos de owner se muestran con la insignia "Solo Jinn". También `/comandos.json` (con `total`, `catalogTotal`, `ownerOnly` y `source`) |
| **Diseño** | Mobile-first: menú hamburguesa, botones táctiles, copiar al portapapeles (también por HTTP), avisos tipo toast, confirmaciones, fechas en tu zona horaria, accesible y con `prefers-reduced-motion` |

## Variables de entorno (opcionales)

```
SESSION_SECRET=         # si falta, se genera uno aleatorio en web/data/.session_secret
BOT_API_SECRET=         # SIN valor, /api/pair queda DESACTIVADA (antes quedaba abierta)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
BASE_URL=http://TU_IP:PUERTO
WEB_COOKIE_SECURE=1     # solo con HTTPS. Con HTTP por IP déjalo sin definir (si no, la sesión no se guarda)
TRUST_PROXY=1           # si hay proxy/túnel delante (para ver la IP real)
MAX_SUBBOTS_PER_USER=2
MAX_SUBBOTS_PREMIUM=5
WEB_PAIR_TTL_MS=125000  # cuánto espera el panel a que se vincule un código
```

Los valores de ejemplo del `.env.example` (`cambia_esto…`, `otra_clave…`) se **ignoran** a propósito.

## Rutas

Públicas: `/`, `/comandos`, `/comandos.json`, `/login`, `/register`, `/api/health`
Con sesión: `/dashboard`, `/pair`, `/stats`, `/account`, `/api/subbots/status`
Acciones (POST + CSRF): `/subbots/:id/stop|restart|delete`, `/account/name|password|delete`, `/account/sessions/close-others`, `/logout`
Con secreto: `POST /api/pair` (cabecera `X-Api-Secret`)

## Datos y privacidad

Todo se guarda en `web/data/` (**no lo subas a Git**; ya está en `.gitignore`):
`esdeath.json` (usuarios y sub-bots, con copia `.bak` y recuperación si se corrompe), `sessions.json` y `.session_secret`.

## Límites conocidos

- El registro **no verifica el correo** (no hay SMTP). Para que nadie pueda “reservar” el correo de otra persona, al entrar con Google a una cuenta creada con contraseña se **elimina esa contraseña** y se cierran sus sesiones; puede crear una nueva en *Cuenta*.
- El plan premium de la cuenta web lo asigna el owner (`premium` / `premium_until` en `web/data/esdeath.json`); no hay pasarela de pago.
- Los límites de intentos viven en memoria: se reinician con el bot.

## Instalación

```bash
npm install
npm start
```
