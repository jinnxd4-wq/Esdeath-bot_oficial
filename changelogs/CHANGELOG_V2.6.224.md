# Esdeath v2.6.224 «Álbumes HD» — 2026-12-30

Acumulativa sobre la v2.6.223 «Descargas firmes» (trae todo lo anterior).
Solo un arreglo: **!sticker sobre un álbum de fotos vuelve a hacer un sticker por cada foto.**

## Qué pasaba

1. **Sub-bots (causa comprobada).** Desde la v2.6.221 «Menos RAM», el principal le pide el álbum al
   proceso del sub-bot. Al cruzar el canal entre procesos, el dato de cada foto (`media`) llegaba vacío
   porque era el mismo objeto que ya iba dentro del mensaje, y el serializador corta los objetos repetidos.
   El bot no podía bajar las demás fotos y hacía **1 solo sticker** (el de la foto citada).
2. **Fotos en HD (causa probable).** Con HD activado, WhatsApp manda cada foto dos veces: la normal (la que
   pertenece al álbum) y la HD aparte, envuelta en `associatedChildMessage` y apuntando a su foto normal.
   Si se citaba la HD, el bot no la reconocía como foto (**ningún sticker**, «Envía o responde a una imagen…»)
   o no encontraba el álbum.
3. En un grupo activo, la foto citada de un sub-bot salía rápido de la caché de recibidos (120) y se perdía
   el álbum.

## Arreglos

- `lib/albumPhotos.js`: reconoce la «doble subida» (HD, original, HEVC, AVIF…) y abre `associatedChildMessage`
  y otras envolturas de la Baileys 7.3.1. Una foto nunca cuenta dos veces (normal + HD): se usa la normal
  (los stickers son de 512 px, la HD no suma). Nuevas funciones para pasar el álbum entre procesos sin perder datos.
- `fleet-worker.js` y `lib/fleetMaster.js`: el álbum viaja sin el dato repetido y se rehace al llegar.
- `lib/msgStore.js`: si se cita la HD, devuelve su foto normal (solo para !sticker; los reintentos de
  WhatsApp no cambian). Las fotos de álbum se siguen encontrando 1 h aunque salgan de la caché.
- `main.js`: !sticker salta de la HD a su foto normal, rehace el dato de cada foto si llegó vacío y
  reconoce una foto/vídeo HD citada. Los mensajes que llegan no cambian (la HD no dispara nada dos veces).
- Tope de 10 stickers por álbum, igual que antes. Sin álbum: 1 sticker, como siempre.

## Pruebas (sin WhatsApp real)

- Nuevas pruebas de álbum con mensajes reales de Baileys 7.3.1 y el canal real entre procesos: 41/41.
- Flota con sockets falsos (procesos reales): 51/51, con una prueba nueva del dato de cada foto.
- Las de siempre: stickerAlbum56 19/19, albumPhotos 29/29, ptv70 31/31, descargas 33/33, AFK/premium 27/27,
  MediaFire 27/27, reacciones 23/23 + 10/10, marry 17/17, tidyRoot 27/27, `node --check` en todos los JS.
- Falta probar en vivo: un álbum real (normal y HD) en el principal y en un sub-bot.

## Instalar

Igual que la 223: descomprimir encima, reemplazar todo y reiniciar. No borrar `auth_info*`, `data/`, banners
ni `node_modules`. `!version` → **2026-12-30 · v2.6.224 Álbumes HD**.
