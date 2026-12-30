# Esdeath v2.6.78

## Detección de RAM/núcleos a prueba de paneles

En Cafirexos se vio un techo de memoria de 3400 MB en un plan de
1 GiB: el límite del contenedor no estaba en la raíz de
`/sys/fs/cgroup` (ahí decía `max`) y el bot cayó a la RAM de la
máquina anfitriona. Con ese techo, memGuard nunca suelta sub-bots
antes de que el host mate el proceso.

- La detección ahora busca el límite en la carpeta cgroup real del
  proceso (según `/proc/self/cgroup`, con sus carpetas padre), en
  cgroup v2 y v1, y toma siempre el límite menor que aplique.
- Si no hay límite duro (`memory.max`), se usa el blando
  (`memory.high` / `memory.soft_limit_in_bytes`), que en algunos
  paneles es el que refleja el plan.
- Los núcleos se detectan igual: cuota `cpu.max` (o v1) en
  cualquier carpeta que aplique, la menor.

El resto es la v2.6.77 (config universal automático) y la v2.6.76
(lista del menú como botón nativo y crédito en la caja INFO).
Mismo zip estándar para cualquier servidor y cualquier potencia:
sin variables en el panel y sin tocar el config.

Tests: `tests/autoTier78.test.js` (nuevo; árboles cgroup falsos
con las formas de los paneles reales).
