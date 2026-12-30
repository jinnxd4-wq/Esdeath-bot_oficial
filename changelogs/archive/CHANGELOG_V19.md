# V19 — IA solo DeepSeek y !sublist renovado

Sobre V18 (menú ancho, bienvenida cinematográfica, fix de Instagram). Versión → **2.5.0**.

## 🔮 IA: solo DeepSeek
- **Eliminados** los comandos de chat `!gpt`, `!qwen` / `!chatgpt`, `!gemini` / `!gm` y
  `!phin` / `!dphn` / `!dolphin`, junto con sus librerías (`lib/gemini.js`,
  `lib/chatgpt.js`, `lib/dphn.js`, borradas).
- **Queda un único motor**: DeepSeek.
  - `!ia` / `!ai` / `!esdeath` — Esdeath con agente (ejecuta comandos). El alias `!esdeath`
    antes abría Qwen; ahora apunta a la IA principal.
  - `!deepseek` — chat directo.
  - `!dpk` — solo tu API (apiowo.vercel.app), sin respaldos.
- Cadena de la mención (@Esdeath / "Esdeath, …"): antes DeepSeek → Qwen → Gemini →
  ChatGPT → freeAi; ahora **solo DeepSeek** (`lib/aiMention.js`).
- `lib/deepseek.js`: respaldos limpiados — si tu API falla se prueba ÚNICAMENTE
  Alyacore `/ai/deepseek` (antes probaba `/ai/grok`, `/ai/gpt`, `/ai/openai` y
  `/ai/gemini`, y de último freeAi/Pollinations con modelo OpenAI). Si ambos caen,
  el error lista los dos backends.
- Traducciones (`lib/i18n.js`): el respaldo con Gemini se quitó; queda Google Translate
  (glosario + caché + Google; si falla, la línea sale en español).
- Menú, `lib/botKnowledge.js`, `lib/aiAgent.js`, `lib/cmdCatalog.js`,
  `lib/esdeathPersonality.js`, `ai_instructions.txt` y `README.md` actualizados.
  Las reglas de identidad se mantienen: Esdeath nunca dice ser GPT/Qwen/Gemini.
- **No afecta a las imágenes**: `!imaginar`, `!editar`, `!stickerai` y las
  transformaciones siguen usando Qwen/OptiShield (`lib/qwen.js` se conserva para eso).

## ❄️ !sublist renovado (`main.js` + `lib/sublistCard.js` + `subbots-engine.js`)
- **Nuevos datos por sub-bot**: tiempo conectado (`connectedAt`, se registra en
  `onConnected`) y última actividad (`SUBBOT_LAST_ACTIVITY`, ahora exportado del engine).
  En el reporte: `⏱ conectado › 3h 20m · 💤 activo hace 12m`.
- **Tarjeta nueva**: avatar con la inicial de cada sub-bot, barra lateral de estado
  (verde/ámbar), píldora premium dorada, uptime + inactividad en cada fila, contador
  de **activos en la última hora**, marca **"Actualizado dd/mm hh:mm"** y estado vacío
  más claro.
- **Orden nuevo**: online → premium → el más recientemente activo (antes: por número).
- **Menciones reales**: los `@número` del reporte ahora llegan con `mentions`, así
  WhatsApp los resalta.
- **Caption seguro**: si el reporte no cabe en el caption de la imagen (~900), se corta
  en el último salto de línea completo, nunca a media palabra.
- Reacción ❄ al ejecutar el comando.

## Verificación
- `node --check` en todos los archivos tocados; `main.js` carga completo sin arrancar.
- Tests: `ai-chain` 13/13 · `ai-multi` 17/17 · `ai-routing` 169/169 · `plus` 37/37 ·
  `subbots-ram` 7/7 · flujo DeepSeek-only 7/7 · tarjeta sublist 11/11 (render real) ·
  vídeo-tarjeta de bienvenida OK en los 3 fondos (regresión V18).
