# v2.6.27 — Mejora completa de la IA (2026-11-27)

## Lo que pidió Jinn
"Mejora la IA completa todo lo q puedas". Auditoría previa del sistema de IA
y paquete de 5 mejoras reales, todas probadas. Lo que NO se tocó (ya estaba
bien): contexto en vivo (fecha/hora, grupo, roles, citado, menciones),
conocimiento del bot (catálogo + fichas), correcciones aprendidas, ciclo
probar→arreglar, avisos de errores/saldo (v2.6.26).

## A) Memoria persistente + memoria en modo agente (lib/deepseek.js)
- **Antes:** el historial vivía solo en RAM (Map) y se perdía en cada
  reinicio/redeploy. Además, en modo agente (`!IA` con acciones) la IA iba
  con historial **vacío**: olvidaba lo que se acababa de hablar en ese chat.
- **Ahora:** hilos en `data/ai-threads.json` (máx. 100 hilos, 8 pares cada
  uno; borrar el archivo = olvidar todo). `!ia reset` borra también del
  archivo. En modo agente la IA recibe las últimas 4 parejas (sin JSON de
  herramientas) y anota el turno del usuario (sin duplicar); main.js anota
  la respuesta final con `recordAssistantReply()`. El JSON crudo de las
  rondas de herramientas nunca ensucia el historial.

## B) parseToolCalls robusto (lib/aiTools.js)
- **Antes:** regex no-greedy `\{[\s\S]*?\}` que se rompía con un `}` dentro
  del texto, objetos anidados, comillas simples o comas finales; el marcador
  roto se ignoraba **en silencio** y la acción del usuario no pasaba.
- **Ahora:** escáner de llaves balanceadas (respeta strings y escapes) +
  reparación de JSON (comas finales, claves sin comillas, comillas simples).
  Devuelve `malformed` (nº de marcadores rotos); `runMarkers` en aiAgent lo
  convierte en error visible para la IA, que re-emite el marcador bien en
  vez de quedarse callada.

## C) Proveedores ordenados por fiabilidad (lib/aiProvider.js)
- **Antes:** cadena de orden fijo (siempre gptprompt primero, aunque llevara
  fallando) + breaker de 3 min tras 2 fallos.
- **Ahora:** salud reciente por proveedor (éxitos/fallos con hora). La cadena
  se ordena en cada llamada: menos fallos recientes primero, éxito más
  reciente primero; fallos de hace más de 10 min no cuentan. `sortProviders`
  es pura y testeable. El breaker sigue igual.

## D) No perder las palabras de la IA (lib/aiAgent.js)
- **Antes:** en `runMarkers`, el texto de la IA antes del marcador TOOL solo
  se enviaba si tenía menos de 400 caracteres; si era más largo, se perdía.
- **Ahora:** se envía siempre (recortado a 3800, límite de WhatsApp).

## E) list_errors en las reglas del agente (lib/aiAgent.js)
- AGENT_RULES ahora dice: si el usuario dice que algo NO FUNCIONA o pregunta
  qué está fallando, usa primero `list_errors` (solo owner) y luego
  `test_command`. No adivinar el fallo ni decir que no lo sabe sin mirar.

## Tests
- Nuevo `tests/ai-improve.test.js` **20/20**: parseToolCalls (simple, `}`
  en texto, anidado, coma final, comillas simples, claves sin comillas,
  sin cerrar, sin marcador, varios), sortProviders (sin datos, con fallos,
  fallos viejos), AGENT_RULES menciona list_errors, memoria persistente
  (proceso hijo escribe → este proceso lee; sin duplicados; sin JSON TOOL;
  reset persiste el olvido).
- Suite completa en verde: test:ai 169/169, 13/13, 17/17, 30/30, 62/62, 97 ok,
  13 ok, 33 ok, 20 ok; test:plus 37/37, 7/7, 9 ok, 17 ok, 42 ok, 31 ok.
  `node --check` OK en main.js y todos los lib tocados.

## Para Jinn
Desplegar el zip. Notarás: la IA recuerda la conversación aunque reinicies
el bot, entiende mejor los seguimientos ("y ahora el segundo?"), falla menos
cuando un proveedor anda mal (prueba primero el que mejor responde) y ya no
se queda callada cuando su respuesta venía con el formato roto.
