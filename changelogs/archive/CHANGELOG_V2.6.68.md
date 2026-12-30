# Esdeath v2.6.68 — El menú en un solo mensaje

Fecha: 2026-12-01 · Base: 2.6.67

## El cambio (petición del dueño)

En la 2.6.66 el menú llegaba como banner + la lista partida en ~5
textos por categoría. Ahora la lista completa llega en **UN solo
mensaje de texto**: banner con la cabecera (caja + INFO) como caption
y, justo después, un único texto con las 21 categorías y el pie
«Imperio de … / Hecho con amor por Jinn».

## Las cifras (medidas ejecutando el menú real)

| Caso | Antes (2.6.66) | Ahora (2.6.68) |
|---|---|---|
| Nombre «Esdeath» | 5 textos (63 244 caracteres en total) | **1 texto de 63 224** |
| Nombre «Denia» | 5 textos (63 242) | **1 texto de 63 222** |
| Nombre de 400 caracteres | 5 textos (64 856) | **1 texto de 64 835** |

Un texto de WhatsApp admite 65 536 caracteres, así que la lista
cabe entera con margen y **sin compactar nada** en los casos
normales: el aspecto clásico queda intacto (cajas por categoría,
▸, ➜, descripciones y la línea en blanco entre comandos).

## Compactación automática (solo si hace falta)

Si un nombre larguísimo o un lema premium empujan el texto sobre el
objetivo de 65 000 caracteres, el bot compacta el formato por
niveles, sin perder ningún comando ni categoría:

1. Fuera la línea en blanco entre comandos (▸).
2. Fuera la línea en blanco antes de cada sección (✧).
3. Fuera las líneas decorativas ┈┈┈ de cada categoría.
4. Fuera las líneas ✦ de presentación de cada categoría.

Solo si ni así cabe (nombres absurdos de miles de caracteres) se
parte por fronteras de categoría como último recurso, y ningún
texto pasa jamás de 65 536. Ejemplo medido: nombre de 800
caracteres → 1 texto de 65 456; nombre de 3000 → 2 textos, todo
llega.

Si el banner falla del todo, cabecera + lista van en ese mismo
único texto (con el aviso al final); solo con nombres absurdos la
cabecera va como texto corto aparte.

## Qué no cambia

- El banner con su cabecera ≤1024 (incluido el respaldo de nombre
  larguísimo), el nombre configurado, el saludo con hora de Cuba,
  el fallback de banner roto y el contador Cmds.
- `!menu cats` y `!menu <categoría>` quedan como estaban.
- La cobertura: el menú sigue anunciando los 2 229 nombres (solo
  `!desmigraoptin` sigue fuera, a propósito).

## Prueba en vivo

1. Despliega el zip y reinicia una vez.
2. `!version` → 2.6.68.
3. `!menu` → banner + **un solo texto** con la lista entera hasta
   SOCKET y el pie.
4. `!menu medidores` y `!menu cats` → como siempre.
