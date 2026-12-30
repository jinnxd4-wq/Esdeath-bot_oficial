# v2.6.32 — La IA ya añade owners cuando Jinn se lo pide (2026-11-28)

## Lo que reportó Jinn
Le pidió a la IA en privado: "Esdeath añade a +53 5 6629132 cómo owner
llamado Thalia". La IA se negó en texto ("No puedo modificar directamente
la lista de owners desde esta conversación") y, peor, alucinó una sección
entera de "1. Buscar stickers" que nada tenía que ver.

## La causa
La infraestructura ya existía: la herramienta `manage_owners` (lib/aiTools.js),
`lib/owners.js` (owners extra en `data/owners.json`) y los comandos
`!addowner` / `!delowner` / `!owners`. Pero la decisión de usarlos quedaba en
manos del modelo, y el modelo eligió negarse en texto en vez de ejecutar.
(El `!setowner` es otra cosa: cambia el owner de UN socket; "añade como
owner" añade un owner extra global, que vale para todos los sockets.)

## El arreglo: parseo determinista, sin depender del modelo
- Nuevo `parseOwnerRequest()` en `lib/aiAgent.js` + bloque P4b en
  `runEsdeathAgent` (antes de consultar al agente), igual que se hizo con
  "del" y con "el Hola":
  - "añade/agrega/haz/pon a +53 5 6629132 como owner llamado Thalia" →
    `owners.addOwner({ number: "5356629132", name: "Thalia", addedBy: Jinn })`
    y responde "❄ owner añadido: Thalia (+5356629132)".
  - "quita/elimina a Thalia de owner" → `removeOwner` por nombre o número.
  - "lista/muestra los owners" → lista completa (principal + extras).
  - "hazme/ponme owner" → usa el número de quien escribe.
  - Sin número → pregunta por el número, no inventa nada.
  - "quién es el owner del bot" sigue siendo una pregunta, no una acción.
- Solo Jinn (owner principal verificado): cualquier otro recibe
  "🚫 Solo Jinn puede cambiar los owners del bot." El owner principal
  nunca se puede añadir ni quitar desde aquí (lo protege `lib/owners.js`).
- Además, línea nueva en las REGLAS FINALES del prompt del agente: si Jinn
  pide añadir/quitar un owner, usar `manage_owners` y NUNCA decir que no
  puede (por si el parseo no reconoce alguna variante de frase).

## Tests
- `tests/ai-safety.test.js`: 67 → 81. Nuevos: 10 casos del parser (el
  mensaje exacto de Jinn, variantes, pregunta que NO es acción) + round-trip
  real de `owners.js` en un tmp (añadir → es owner → duplicado rechazado →
  quitar por nombre → quitar inexistente da error amable).
- Verificación de punta a punta con `runEsdeathAgent` y stubs: Jinn añade a
  Thalia y queda guardada en `owners.json`; un no-owner es rechazado;
  quitar por nombre funciona.
- Suite completa verde (`test:ai` + `test:plus`).

## Para desplegar
Reemplazar archivos, reiniciar por completo, comprobar `!version` = 2.6.32
y probar en privado: "Esdeath añade a +53 5 6629132 como owner llamado
Thalia" → debe responder que la añadió. (Ojo: Thalia solo quedará añadida
cuando se pruebe contra el bot DESPLEGADO; la prueba de aquí no tocó el
bot real.)
