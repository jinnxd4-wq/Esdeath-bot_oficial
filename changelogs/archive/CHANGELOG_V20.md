# V20 — Panel web funcional + rediseñado en el zip, regresa !gpt

Sobre V19 (IA solo DeepSeek, !sublist renovado). Versión → **2.6.0**.

## 🔧 Panel clásico: reconstruido (antes no arrancaba)
**Problema:** faltaban 4 archivos del panel (`web/auth/passport.js`,
`web/routes/auth.js`, `web/lib/sessionStore.js`, `web/middleware/auth.js`):
`index.js` atrapaba el MODULE_NOT_FOUND y el puerto quedaba con un fallback de
texto. El panel EJS **nunca llegó a arrancar** desde este source.

**Reconstruidos respetando los contratos existentes** (vistas, `db.js`,
`security.js` y rutas ya presentes):
- `web/middleware/auth.js` — `requireAuth` (401 JSON para `/api/*`, redirect a
  `/login?next=` para páginas) + `redirectIfAuth`.
- `web/lib/sessionStore.js` — sesiones en `web/data/sessions.json` (atómico,
  expiran solas) con `countByUser()` / `destroyByUser()` que usa `/account`.
- `web/auth/passport.js` — estrategia local correo+contraseña (bcrypt, con hash
  señuelo para no revelar por tiempo si un correo existe) y Google OAuth opcional
  (solo con GOOGLE_CLIENT_ID/SECRET + BASE_URL).
- `web/routes/auth.js` — `/login`, `/register`, `/logout` (+ OAuth): limitadores
  por IP y por correo, CSRF global, mensajes genéricos, redirección post-login
  acotada (`safeNext`), eventos de seguridad en el historial de cuenta.
- `web/lib/security.js`: `DATA_DIR` ahora respeta `WEB_DATA_DIR` (igual que db).

**Verificado arrancando el panel real**: registro → dashboard → `/api/subbots/status`
con sesión → logout → redirect a login → sesiones persistidas en disco (17/17).

## 🌐 Panel rediseñado servido por el bot (`/panel/`)
- El rediseño completo del panel (estética hielo: login con vídeo de Esdeath,
  dashboard, comandos, sub-bots, stats SVG, cuenta; modo claro/oscuro; bottom-nav
  móvil; cero dependencias) ahora **viaja dentro del bot** en `web/public/panel/`
  y se sirve solo en `http://TU_IP:PUERTO/panel/` — sin tocar ninguna ruta del
  panel clásico.
- **Datos reales ya conectados:**
  - `comandos.html` carga el catálogo REAL desde `/comandos.json` (público,
    generado en vivo desde `main.js`): categorías, uso, badges Admin/Premium,
    **alias visibles** ("también: !gpt · !chatgpt") y búsqueda sobre los comandos
    verdaderos del bot. Chip "En vivo desde el bot" / "Datos de demostración".
  - `dashboard.html` consulta `/api/health` (público): badge En línea /
    Desconectado real. Con sesión abierta, la tarjeta de sub-bots se actualiza
    con `/api/subbots/status`.
- **Páginas aún con datos de ejemplo** (sub-bots, stats, cuenta) llevan un banner
  discreto "Vista de demostración" con enlace al panel clásico (ahora funcional),
  donde están las acciones reales. El login del panel nuevo enlaza al
  "Acceso clásico".
- Cumple el CSP del bot (sin scripts inline; `media-src 'self'` para el vídeo).
- Documentación: `WEB.md` (tabla "Dos paneles") y `web/public/panel/README.md`.

## 🧠 Regresa `!gpt` (alias de DeepSeek)
- `!gpt` / `!chatgpt` vuelven a funcionar: **misma IA DeepSeek** con personalidad
  de Esdeath (ES-DEATH.API + respaldo Alyacore). Nada de Gemini ni OpenAI: es un
  alias puro del case `deepseek`.
- `!gpt reset` también olvida la conversación; ayuda adaptada según cómo lo invoques.
- Menú, `lib/cmdCatalog.js` (página `/comandos` — gpt aparece como alias),
  `lib/botKnowledge.js`, `lib/aiAgent.js` (bloqueado para el agente, evita bucles)
  y `ai_instructions.txt` actualizados. Las reglas de identidad se mantienen:
  Esdeath nunca dice ser GPT.
- Siguen eliminados `!qwen`, `!gemini` y `!phin` (Dolphin) — la única IA de chat
  es DeepSeek; Qwen solo se conserva para imágenes (`!imaginar`, `!editar`…).

## Verificación
- `node --check` en todos los archivos tocados.
- Tests del bot: `ai-chain` 13/13 · `ai-multi` 17/17 · `ai-routing` 169/169 ·
  `plus` 37/37 · `subbots-ram` 7/7 · verificación `!gpt` 10/10.
- Panel real arrancado (Express + passport + sesiones): 17/17 — registro, login
  fallido genérico, dashboard, API con sesión, comandos.json (357), panel nuevo
  con datos en vivo, alias de gpt visible, logout, persistencia.
- Panel servido con el CSP exacto del bot: 16/16 — `/panel/` carga, chip
  "En vivo desde el bot", búsqueda "gpt", badge real, banners demo, consola limpia.

