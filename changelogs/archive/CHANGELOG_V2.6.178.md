# v2.6.178
- !fb: soporta publicaciones con foto (la API resuelve share/p y devuelve type images); error corto y claro, sin errores crudos de yt-dlp en el chat.
- !mensajes/!topcount: contador coherente. Claim propio del contador (antes el claim pasivo se consumía en sockets que salían por botOff/fromMe y el mensaje no se contaba, pero el comando sí: 59 mensajes vs 262 comandos). Histórico corregido al leer: mensajes = max(mensajes, comandos).
- Incluye v2.6.177 (!vv solo ver-una-vez real a Permafrost, !pay @lid). No instalar la 176.
