# v2.6.39 — El nombre del canal igual que en la foto (2026-11-28)

## Lo que preguntó Jinn
"Si pero sale así igual q en la foto?" — si el menú sale igual que el de
Alya en la captura.

## El ajuste
- El nombre del canal ahora lleva el sufijo igual que en la foto:
  `❄️ ᜊ Esdeath ᜊ ⚔️ • Channel ◇` (antes solo `❄️ ᜊ Esdeath ᜊ ⚔️`).
  WhatsApp muestra ese nombre tal cual debajo de "Reenviado": el "◇" al
  final de la captura de Alya prueba que todo el texto (incluido
  "• Channel") es el nombre que manda el bot, no algo que añada
  WhatsApp. Si saliera duplicado ("• Channel • Channel"), se quita el
  sufijo.

## Qué sale igual que en la foto
- "Reenviado" arriba, con el nombre del canal en verde debajo.
- El mensaje cita el comando del usuario (`.help` → `!menu`).
- Banner arriba, y abajo de él: nombre del bot + AI Assistant,
  POWERED BY + creador, y la web.
- Saludo con el nombre, panel INFO (BOT / WEB / TIPO / ACTIVO / CMDS…)
  y la lista de comandos debajo.

## Qué sale distinto (a propósito, es Esdeath no Alya)
- El banner de Esdeath es un VÍDEO animado (menu-1.mp4 / menu-2.mp4 en
  bucle), no una imagen fija como la de Alya. Si el vídeo falla, sale la
  imagen `menu_banner.jpg`.
- El saludo y el INFO tienen los datos de Esdeath (el INFO trae más
  filas: canal, rol, dev, prefijo, versión, viajeros…).
- La lista es la completa de Esdeath: 21 categorías y ~1833 comandos,
  no la compacta de Alya.

## Tests
- `tests/menu.test.js`: **62/62** (el nombre del canal con el sufijo).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js`, `package.json`, `tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.39**.
- `!menu` LO PRIMERO: tiene que llegar y verse como en la foto. Si NO
  llega, avísame enseguida y quito la metadata de canal.
