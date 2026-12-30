# Mejora de precisión de la IA (anti-errores)

Fecha: 2026-11-19

## Objetivo
Reducir al máximo las alucinaciones, comandos inventados, ejecuciones ambiguas
y respuestas que afirman haber hecho algo sin ejecutarlo.

## Cambios

### `lib/esdeathPersonality.js`
- Nueva sección **REGLAS DE PRECISIÓN (OBLIGATORIO)** en el system prompt:
  - No inventar datos del chat (solo CONTEXTO EN VIVO)
  - No inventar comandos, precios, cooldowns ni mecánicas
  - Si duda → honestidad + `!menu` / comando cercano
  - Pregunta vs acción claramente separadas
  - Pedidos ambiguos → **una** pregunta corta (no adivinar)
  - No afirmar ejecución sin haberla hecho
  - Fecha/hora siempre del contexto
- Prompt corto (freeAi / límites bajos) también refuerza “no inventes / si dudas pregunta”.

### `lib/aiAgent.js`
- `AGENT_INSTRUCTIONS` y `AGENT_RULES` más estrictos sobre ambigüedad y no mentir.
- `parseActionFromAi` más robusto:
  - JSON con comillas simples
  - Trailing commas
  - Formato suelto `cmd: play / args: …`
  - Markdown fences y JSON embebido en texto
- `normalizeAction`: si el comando no existe, intenta **auto-corregir** con el catálogo
  cuando hay un candidato claro.
- `executeCommandAsUser`: si el comando no existe y el catálogo devuelve **un solo**
  candidato válido, lo corrige y ejecuta; si no, sugiere opciones (sin inventar).

### `ai_instructions.txt`
- Bloque de precisión alineado con las reglas anteriores (se recarga sin reiniciar).

## Tests
- `npm run test:ai` / tests de routing, multi y chain: **todos correctos**.

## Notas
Ninguna IA externa es 100 % libre de error. Estas capas (prompt + parsing +
validación con catálogo + aclaración) minimizan fallos observables en WhatsApp.
