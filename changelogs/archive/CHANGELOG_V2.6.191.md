# v2.6.191

- Comunidad sin timeout: principal + sub-bots en paralelo (16 a la vez), límite 8 s por socket, techo global 45 s con conteo parcial honesto y caché 10 min (vencida responde ya y actualiza en segundo plano).
- Aviso «Pensando… contando la comunidad» si tarda; techo IA comunidad 75 s por comando y 120 s total (descargas también 75 s; resto 30 s).
- Confusiones: «subs en la comunidad» = comunidad, «subs» = sublist, «subs online» = sublist, «premium hay» = premstats, «subs premium» = listprem, «mi premium» = mipremium, «seguidores del canal» = comunidad.
- Captura de salida IA segura con comandos concurrentes en el mismo socket.
- Pruebas: community191 + community189 + intent190 52/52 + examen186 70/70 + examen187 26/26 + hotreload188 14/14.
