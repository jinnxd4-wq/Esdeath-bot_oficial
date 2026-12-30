# Esdeath v2.6.77

## Núcleos y RAM automáticos: un solo config para todos los servidores

Ya no hay que configurar cada servidor a mano. La detección de
núcleos y RAM del contenedor (cgroup) ya existía, pero el
`config.js` fijaba `SERVER_RAM_GB`/`SERVER_CPUS`/`MAX_SUBBOTS` y la
pisaba, y el tier de RAM topaba en 3 GB (techo 2550 MB).

- `config.js` universal: `SERVER_RAM_GB`, `MEM_LIMIT_MB`,
  `MAX_SUBBOTS` y `SERVER_CPUS` vacíos = automático. El mismo
  archivo sirve en ByteNode, OptiShield, Cafirexos y Elysian.
- Techo de memoria de memGuard: 83% de la RAM detectada
  (1 GB → 850 MB, 3 GB → 2550 MB, 4 GB → 3400 MB, 4500 MiB → 3735 MB).
- Límite de sub-bots automático: los que caben en ese techo a
  ~24 MB por sub, máximo 60 por núcleo y 300 en total
  (ByteNode 120 · OptiShield 97 · Cafirexos 27 · Elysian 27).
  Solo frena vinculaciones nuevas; los sub-bots ya vinculados
  siguen corriendo.
- Fijar un valor a mano sigue siendo posible: la variable del
  panel (o el config) manda sobre la detección.
- El log de arranque sigue diciendo qué se detectó y por qué vía
  (`CPU: 2 (contenedor)`, `Límite de sub-bots: 120 (RAM 4.4 GB,
  detectada 4.39 GB vía cgroup)`).

Incluye el arreglo de la v2.6.76 (lista del menú como botón nativo
`single_select` y crédito de hosting en la caja INFO).

Tests: `tests/autoTier77.test.js` (nuevo, simula el contenedor de
cada servidor).
