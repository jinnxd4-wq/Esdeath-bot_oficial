# v2.6.154 — !play reconstruido desde cero

- Fuera la cadena vieja de candidatos (Vercel, Alyacore, Salya,
  OptiShield, Stellar/Evo, hedge, salud y segunda pasada).
- Búsqueda y audio SOLO por ES-DEATH.API (Altare, endpoint definitivo):
  `/api/youtube/search` y `/api/youtube` type=audio upload=true, MP3 ya
  etiquetado con portada/título/artista/letra dentro. Link de YouTube
  directo se salta la búsqueda.
- Un solo mensaje con tarjeta obligatoria (songSend v2.6.153).
- Acuse de entrega verificado escuchando `messages.update` desde antes
  de enviar; sin acuse: audio variante alt → documento con tarjeta.
- Topes duros por paso y tope total 150 s: audio o error corto, nunca
  silencio. Caché de canción repetida 15 min.
- `!smusic` usa la misma vía única (`fetchSongAudio`).
- Pruebas: play154 15 PASS, songSend153 7 PASS, songSend145 31 PASS.
