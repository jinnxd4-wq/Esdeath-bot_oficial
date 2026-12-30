# Esdeath v2.6.202 — Limpieza y rebrand completo

## Resumen
Revisión general del proyecto: eliminación de restos del nombre antiguo
(Nightdrive), limpieza de duplicados y organización del repositorio.

## Cambios

### Rebrand completo (v2.6.201 → base de esta release)
- Todas las referencias a `nightdrive` / `Nightdrive` / `NIGHTDRIVE`
  sustituidas por `esdeath` / `Esdeath` / `ESDEATH`.
- Funciones, variables, comentarios, package name, README, tests y
  strings de usuario actualizados de forma consistente.
- `Banco Nightdrive` → `Banco Esdeath`, sticker-pack-id, filenames, etc.

### Limpieza estructural
- **Eliminada la carpeta `bot/`** (copia antigua casi idéntica a la raíz:
  ~2 MB y ~52 archivos duplicados que solo generaban confusión).
- **134 changelogs antiguos** movidos a `changelogs/archive/` para dejar
  la raíz limpia. Solo queda este CHANGELOG en la raíz + docs útiles
  (`README`, `WEB.md`, `SEGURIDAD_CLAVES.md`, `YTDLP.md`).
- `.gitignore` ampliado: `web/data/`, `*.bak`, `*.tmp`, IDE, coverage.

### package.json
- Versión `2.6.202`.
- `main` apunta a `index.js` (punto de entrada real).
- `engines.node`: `>=18` (compatible con 18/20/22/24).
- Keywords añadidas para descubrimiento.
- Descripción actualizada.

### Documentación
- README reescrito: instalación clara, estructura real del proyecto,
  requisitos, panel web y comandos principales.

## Qué no se tocó (a propósito)
- Claves de API en `config.js` / `settings.js` (respaldo intencional;
  el panel/env sigue mandando). Ver `SEGURIDAD_CLAVES.md`.
- Dependencia de Baileys (`@itsliaaa/baileys@0.5.6`): migrar a Baileys
  oficial 7.x sería un cambio mayor y requiere pruebas exhaustivas.
- Lógica de negocio, plugins, economía, gacha, IA y sub-bots.

## Notas para el owner
1. Si tenías rutas o scripts que apuntaban a `bot/main.js`, usa la raíz.
2. Rota las claves personales (Esdeath API y Permafrost) cuando puedas
   y ponlas solo en el panel / `.env`.
3. Tras desplegar: `npm install` y `npm start` como siempre.
