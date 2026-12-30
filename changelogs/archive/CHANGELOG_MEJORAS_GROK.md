# Mejoras aplicadas — pack Grok

## Sistema
- Rate-limit **desactivado** (como estaba originalmente)
- API keys **restauradas** con los valores por defecto originales en `settings.js`

## Personalidad
- Respuestas de **`!8ball`** reescritas con tono Esdeath / Imperio

## Plugins nuevos
| Comando | Archivo | Descripción |
|---------|---------|-------------|
| `!qr` `!qrcode` `!codigoqr` | `plugins/qrgen.js` | Genera imagen QR de texto/URL |
| `!reverso` `!mock` `!clap` `!vapor` `!mayus` `!minus` `!contar` `!elegir` | `plugins/texttools.js` | Efectos de texto y utilidades |
| `!admins` `!linkgp` `!grupoinfo` | `plugins/groupinfo.js` | Info de grupo, admins y enlace |
| `!congelar` `!juicio` `!lealtad` `!imperio` | `plugins/esdeathfun.js` | Diversión temática Esdeath |
| `!confesar` | `plugins/confesar.js` | Confesiones anónimas en grupo |

## Cómo cargar
Los plugins se cargan solos al iniciar. Si el bot ya está en marcha:

```
!reloadplugins
```

## Notas
- `!qr` requiere el paquete `qrcode` (ya está en `package.json`).
