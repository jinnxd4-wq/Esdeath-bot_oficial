# V22 — Claves fuera del código (v2.6.16)

- `config.js`, `settings.js`, `lib/esdeath.js`, `lib/alyacoreDl.js`,
  `plugins/play.js`, `main.js` y `gacha.js` ya no llevan ninguna clave
  escrita: todo se lee de variables de entorno (`ESDEATH_API_KEY`,
  `ALYACORE_KEY`, `ALYACORE_YT_KEY`, `PERMAFROST_API_KEY`, `OPTISHIELD_KEY`).
- `config.js` ya no pisa las variables del panel: el entorno gana.
- `.env.example` ya no trae valores reales, solo los nombres de las variables.
- Nuevo `.gitignore` (`.env`, `auth_info/`, `data/`, `node_modules/`).
- Verificado: `node --check` en los archivos tocados y prueba de carga con
  claves de prueba por entorno (llegan a `settings.apis`, a
  `getAlyacoreKeys()` y al cliente de Esdeath); sin entorno, quedan vacías.
- Antes de desplegar: poner las 5 variables en el panel y rotar la clave
  owner de Esdeath y la de Permafrost (ver `SEGURIDAD_CLAVES.md`).
