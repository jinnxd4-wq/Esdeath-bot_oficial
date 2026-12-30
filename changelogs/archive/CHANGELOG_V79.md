# Esdeath v2.6.79 — versión única para todos los servidores

Se acabaron las dos líneas. La 2.6.79 es la misma versión en
ByteNode, Cafirexos, OptiShield y cualquier servidor futuro:

- Baileys oficial `@whiskeysockets/baileys` **7.0.0 fijado**
  (el fork `@itsliaaa/baileys` queda retirado; las sesiones usan
  el mismo formato de auth, así que los sub-bots ya vinculados
  reconectan sin re-vincular).
- Config universal automático (v2.6.77/78): núcleos y RAM se
  detectan del contenedor en cualquier panel; el mismo
  `config.js` en todos, arranque limpio y sin variables.
- El crédito de ByteNode ya no va en el config: se pone como
  variable del panel de ByteNode (`HOST_CREDIT=Powered by
  ByteNode`), para que el zip sea idéntico en todas partes.
- Incluye todo lo anterior: lista del menú como botón nativo
  (2.6.76), privado solo-comandos (2.6.75), !play API-only,
  !vv en disco, migración opt-in.
- `!report` arreglado: antes el reporte se enviaba con el socket
  que recibió el comando y WhatsApp respondía «forbidden» si ese
  número no era miembro del grupo de staff (el reporte se
  perdía). Ahora entrega el socket actual o el principal, el
  principal se une al grupo con el código si hace falta, y si ni
  así llega, el reporte se guarda en
  `data/reports-pendientes.jsonl`. Nunca se pierde.

Despliegue por etapas, siempre con respaldo de `auth_info`,
`auth_info_subbots` y `data/` antes de extraer:
1. ByteNode (ya corre esta línea; solo sube de versión).
2. Cafirexos (prueba de migración de sesiones del fork).
3. OptiShield (la flota grande, al final).

Tests: `tests/unified79.test.js` y `tests/report79.test.js` (nuevos).
