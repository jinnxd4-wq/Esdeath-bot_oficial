# v2.6.179
- !music / !spotify sin Alyacore: las claves de Alyacore murieron (key#1 «Key no registrada» 401, key#2 error interno) y el error crudo llegaba al chat. Ahora va solo por la API propia (Altare, /api/spotify): con texto busca y baja la canción ya etiquetada; con link de Spotify resuelve el título y la baja. Respaldo para texto: la cadena de !play (misma API). Error siempre corto, nunca crudo. Tarjeta de !play intacta.
- IA local eliminada: al arrancar se detiene el proceso si seguía vivo y se borran ia/ y plugins/iaexperta.js del servidor (el comando !iaexperta desaparece). Limpieza automática, solo esas rutas; sesiones y data/ intactos.
- Incluye v2.6.178. No instalar la 176.
