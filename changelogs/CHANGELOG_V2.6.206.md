# Esdeath v2.6.206 — Audios automáticos

Incluye todo lo de la v2.6.205 (Altare primero + limpieza).

## Audios por palabra clave (como el bot de referencia de Jinn)
- Si alguien escribe una palabra clave (sin comando), el bot responde citando con su audio. Ejemplos: *xd*, *jajaja*, *chamba*, *grupo muerto*, *se fue la luz*.
- La lista está en `audios.json` (raíz del bot): 32 audios y 74 palabras. Para agregar uno, edita el archivo. Se recarga solo en unos 5 s, sin reiniciar.
- Formato: `{ "keywords": ["palabra", "otra frase"], "link": "https://..." }`.
  - `.mp4`: se manda como vídeo.
  - `.ogg` / `.opus` (o `"ptt": true`): se manda como nota de voz.
  - Lo demás (`.mpeg`/`.mp3`): se manda como audio normal.
- Gana la frase más larga («chamba digital» antes que «chamba»).
- Mejora sobre la referencia: busca la palabra completa, no un trozo.
  - «vete» ya no salta con «veterinario», ni «ban» con «banana», ni «seria» con «seriamente».
  - Se aceptan las letras alargadas («xddd», «sueltameee»), las risas largas («jajajajaja») y las tildes («bienvenidó»).
- Sin esperas ni límites, igual que la referencia.
- Un solo bot responde por mensaje, aunque haya varios sub-bots en el grupo. Respeta `!bot off`, `!setprimary` y el opt-in de sub-bots.
- No responde a lo que escribe la propia cuenta del bot ni a otros bots, y no salta si el mensaje es un comando o llama a la IA.

## Comandos nuevos (`plugins/audios.js`)
- `!audios on` / `!audios off` (alias `!audio`): enciende o apaga los audios en el chat. En grupos solo admins/owners; en privado, cada quien su chat.
  - Grupos: encendidos por defecto. Privado: apagados por defecto (como la referencia).
- `!audios`: muestra el estado.
- `!menuaudios` (alias `!menuaudio`, `!listaaudios`, `!audioslista`, `!menuadios`): lista de palabras.
- `!audios reload`: recarga `audios.json` a mano (owners).
- Añadidos al menú de grupo; la IA los ve en su catálogo.

## Archivos
- Nuevos: `lib/audios.js`, `plugins/audios.js`, `audios.json`.
- Cambiados: `main.js` (hook en mensajes sin prefijo + 2 líneas de menú), `plugins/version.js`, `package.json`, `package-lock.json`.
