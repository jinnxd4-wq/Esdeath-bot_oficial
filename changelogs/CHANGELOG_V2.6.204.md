# Esdeath v2.6.204 — IA mejorada

## Personalidad y estilo
- Reglas de estilo **WhatsApp** en el system prompt: `*negrita*`, sin `**` ni `###`, respuestas más cortas en charla.
- Emojis con moderación (1–3).
- Anti-alucinación reforzada: no inventar comandos ni estados del chat.

## Memoria de conversación
- Historial ampliado: **12 pares** por usuario (antes 8).
- Hasta **150 hilos** persistentes (antes 100).
- Historial del agente limpia restos de marcadores `<<<TOOL>>>` y recorta mensajes largos.

## Respuestas más limpias
- Nuevo módulo `lib/aiReply.js`:
  - `waFormat` — Markdown → formato WhatsApp
  - `cleanChatReply` — quita fugas de system, TOOL y roles
  - `stripToolsFromHistoryText` — historial limpio
- Aplicado en `!ia` / agente y en `deepseek.js`.

## Modelos y muestreo
- FreeLLMAPI y endpoint OpenAI-compatible envían:
  - `temperature: 0.7` (configurable con `AI_TEMPERATURE`)
  - `max_tokens: 1024` (configurable con `AI_MAX_TOKENS`)
  - `top_p: 0.9`
- Documentado en `settings.js`.

## Qué no cambió
- Cadena FreeLLMAPI → Alyacore → Pollinations
- Circuit breaker y salud por modelo (v2.6.201)
- Baileys y el resto del bot

Tras desplegar: `npm start` y prueba `!ia hola` / `!version`.
