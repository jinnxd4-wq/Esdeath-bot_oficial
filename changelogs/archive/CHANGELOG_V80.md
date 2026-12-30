# Esdeath v2.6.80

## El crédito de ByteNode viene puesto en el bot

Jinn pidió no tener que tocar el panel para que salga el texto de
patrocinio. Ahora `HOST_CREDIT: "Powered by ByteNode"` viene en el
`config.js` (el mismo en todos los servidores): al desplegar, el
menú muestra «⚡ Powered by ByteNode» en la caja INFO, en la lista
de categorías y al final del menú completo, sin poner ninguna
variable.

Si algún día se quiere ocultar en un servidor concreto, basta la
variable del panel `HOST_CREDIT=off` (también valen `no`, `false`
o `0`): el zip no cambia.

El resto es la v2.6.79 (versión única: Baileys oficial 7.0.0,
config automático estándar, `!report` arreglado).
