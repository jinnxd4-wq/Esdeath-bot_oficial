# IA: APIs anteriores eliminadas (2026-11-25)

Se quitaron todas las conexiones de IA:
- ES-DEATH.API: /api/deepseek, /api/qwen, /api/image
- Alyacore: /ai/deepseek (fetchAlyacoreAI)
- Pollinations (texto e imagen), AI Horde, OptiShield IA (generar/editar)

Se conservan (no son IA): ES-DEATH.API para descargas, Alyacore para
descargas/YouTube, OptiShield para gacha/descargas, subida temporal de
imágenes (Permafrost/uguu.se).

Ahora TODO pasa por `lib/aiProvider.js` y se configura en
`settings.js → ai` (o variables AI_* del .env). Mientras esté vacío,
los comandos de IA responden "IA no configurada".
Comandos afectados: !ia/!deepseek, !dpk, !qwen, IA por mención, modo
agente, !imaginar, !editar, !img/!genimg/!editimg.

## Nuevas APIs: Alyacore (2026-11-25)
Texto (!ia, !deepseek, !dpk, !qwen, mención, agente) usa Alyacore con la key
de `settings.apis.alyacore`, en este orden (`settings.ai.alyacoreChain`):
1. `/ai/gptprompt` — principal. `text` = conversación, `prompt` = personalidad.
2. `/ai/gemini` — respaldo (se filtran sus respuestas tipo etiqueta).
3. `/ai/deepseek` — respaldo (al probarlo: "No se pudo crear la sesión").
4. `/ai/grok` — respaldo (al probarlo: HTTP 403 del servicio).
Si uno falla 2 veces seguidas se salta 3 minutos.
Solo GET (POST devuelve HTML). La URL se recorta para no pasar ~7 KB
codificados (desde ~10 KB el servidor da HTTP 414).
Imágenes: estas APIs no generan imágenes; ai.image sigue sin configurar.

## Más APIs de Alyacore (2026-11-25)
IA: cadena ahora `gptprompt → chatgpt → gemini → gpt5 → deepseek → grok`.
`/ai/chatgpt` ignora `prompt`, así que la personalidad va dentro de `text`.
Al probar: `/ai/gpt5` daba HTTP 403. Último respaldo: ES-DEATH.API
`/api/deepseek` (`settings.ai.esdeathFallback`). Al probarla devolvía
`text: ""` (finished:false), así que se salta sola hasta que la arregles.

Nuevo `plugins/alyacorePack.js`:
- `!wallpaper/!wp/!fondo` → /search/wallpaper (al probar: "Error, intente nuevamente")
- `!cosplay <búsqueda> [n]` → /search/cosplaytele ✅
- `!capcut/!cc` → /dl/capcut (al probar: HTTP 500 con 2 plantillas)
- `!deezer/!dz` → /dl/deezer ✅ (solo metadatos + preview de 30 s)
- `!fbmp3/!fbaudio` → /dl/facebookmp3 (al probar: "No se pudo obtener el audio")
Respaldos agregados:
- TikTok: /dl/tiktokv2 si fallan /dl/tiktok o /dl/tiktokmp3 ✅
- `!pinvid <link de Pinterest>` → /dl/pinterestvid (búsqueda sigue con stellarwa)
- `!wiki`: si es.wikipedia falla → /search/wikipedia ✅
Ya estaban integradas: /search/apk, /search/tiktok, /dl/facebook(v2),
/dl/instagram, /dl/mediafire, /dl/tiktok(mp3), /dl/twitter.

## Las 2 keys de Alyacore en todos los comandos (2026-11-25)
Todos los llamados a Alyacore prueban la key general de Alyacore… y, si falla, la key de descargas de Alyacore…
Se corrigieron los que usaban una sola key:
- main.js: fetchAlyacoreDl local (tiktok, facebook, instagram, mediafire,
  spotify, pinterest…) ahora usa la cascada de lib/alyacoreDl.js
- main.js: !removebg y las reacciones anime de /sfw/interaction
- lib/waifuChannel.js: /search/yt y descarga /dl/ytmp4*
- plugins/play.js: audio /dl/ytmp3* (secuencial y en paralelo)
- lib/alyacoreDl.js: si una key da timeout o error de red, pasa directo a la
  otra (antes repetía la misma key con `apikey`, duplicando la espera).

## !version para saber qué copia corre cada bot (2026-11-25)
Nuevo `plugins/version.js`: `!version` / `!ver` responde versión de
`package.json` (2.6.14), build "2026-11-25 · Ellen", tipo Principal/Sub-bot,
tiempo encendido y cadena de IA. El código viejo NO tiene este comando, así
que si un sub-bot no responde a !version sigue con el código viejo: hay que
descomprimir el zip nuevo encima de esa copia y reiniciarla (sin dejar dos
copias con el mismo número a la vez). No expone rutas, claves ni URLs.
Verificado con prueba simulada y `npm run test:plus` (37/37 y 7/7).

## 2026-11-25 · Refuerzo contra "Esperando mensaje"
- **Enviados aparte y en disco** (lib/msgStore.js): los reintentos de descifrado siempre piden mensajes que envió el bot. Antes los mensajes recibidos los sacaban de la caché en segundos (sub-bots: tope 120). Ahora los enviados tienen su propia caché (principal 1500, subs 250, ajustable con MSGSTORE_SENT_MAX / SUBBOT_SENT_MAX) y se guardan en `esdeath-sent-store.json` dentro de la carpeta de la sesión, así los reintentos funcionan también después de reiniciar.
- **Limpieza de sesión más segura** (lib/authCleanup.js): ya no borra `pre-key-*` (pre-keys subidos a WhatsApp; borrarlos hacía que nuevas sesiones no se pudieran descifrar) ni `app-state-sync-*`. Las sesiones y sender-keys se borran solo tras 30 días sin uso (antes 7).
- **Sesión duplicada** (lib/sessionGuard.js): si otra copia usa la misma sesión (440 connectionReplaced), el bot ya no reconecta a los 3 s / 20 s para siempre. Espera 20 s → 1 min → 5 min y luego pausa 30 min, y avisa al owner por privado que hay otra copia encendida.
- Pruebas: tests/session-hardening.test.js (9/9), incluido en `npm run test:plus`.

## 2026-11-25 · Revisión de la IA
- Probada en vivo con Alyacore: chat normal, con personalidad/contexto largo, con historial y !dpk → todas responden (≈2.5–5 s, vía gptprompt).
- !dpk ahora tiene identidad propia (antes contestaba "Soy Stellar, creado por DevZyxlJs").
- Se quita la etiqueta "Esdeath:" que a veces la IA repetía al inicio.
- Formato WhatsApp: **negrita** → *negrita*, ### títulos → *títulos*.
