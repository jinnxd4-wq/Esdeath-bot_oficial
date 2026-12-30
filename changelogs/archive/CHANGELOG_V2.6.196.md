# v2.6.196

Órdenes permanentes de Jinn: «de ahora en adelante si alguien agota tu
paciencia, dale kick» se guarda en data/owner-orders.json y Esdeath la
cumple sola en cada mensaje (principal y sub-bots, dedup + anti-replay).

- Crear/listar/pausar/quitar por lenguaje natural y con !ordenes,
  !orden borrar <n>, !orden pausa <n>. Solo Jinn verificado por número.
- Conducta con strikes (insultos/provocaciones a Esdeath/Jinn, defecto
  3, aviso al penúltimo, kick al llegar), spam, links, disparador por
  texto, usuario concreto, grupo concreto/todos/privado.
- Acciones: kick, advertir, borrar mensaje, responder texto, ejecutar
  comando existente, mute con el mecanismo real del grupo.
- Quitar: «quita la orden de…», «ya no hagas eso», «olvida esa orden»
  confirman cuál quitaron; «quita todas las órdenes» exige confirmación
  exacta «sí, quita todas las órdenes».
- Guardas: nunca kick a Jinn/owners; admins solo si la orden lo dice;
  kick/borrar solo donde el bot es admin (avisa una vez si no puede).
- La IA conoce las órdenes activas y tiene create_order/list_orders/
  remove_order. Incluye 194 (FreeLLMAPI primero) y 195 (anti-spam
  «Pensando…»/anti-replay) si se sube la acumulativa desde la 193.
