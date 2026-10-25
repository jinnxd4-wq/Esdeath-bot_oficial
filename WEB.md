# Panel web Esdeath (mismo servidor que el bot)

La web corre **en el mismo proceso Node** que el bot. No hace falta dominio de pago.

## URL en Cafirexos

```
http://188.40.64.114:5109
```

(usa el **puerto de tu allocation**, el mismo que muestra el panel: p. ej. `5109`)

Si falla en Chrome normal y solo va en incógnito: borra cookies de ese sitio o prueba la **IP** en lugar del hostname.

## Qué incluye

- Registro / login (correo + contraseña)
- Google OAuth (opcional, variables de entorno)
- Vincular sub-bot normal o premium (código de 8 caracteres)
- Países del mundo, **Cuba (+53) primero**
- `POST /api/pair` y `GET /api/health`

## Variables opcionales (panel Cafirexos → Startup)

```
SESSION_SECRET=cadena-larga-secreta
BOT_API_SECRET=otra-clave
WEB_COOKIE_SECURE=0
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
BASE_URL=http://188.40.64.114:5109
```

Con HTTP por IP deja `WEB_COOKIE_SECURE=0` (si no, la sesión no se guarda).

## Instalación

Tras subir el zip:

```bash
npm install
npm start
```

Se instalan también: `express`, `ejs`, `passport`, `bcryptjs`, etc.

## Memoria

El panel suele sumar **~40–80 MB**. Va en el mismo Node que Baileys.
