# Integración Anime DL (OptiShield) — 2026-11-11

## Cambios

- **Nuevo plugin** `plugins/anime.js`
  - Comandos: `!anime`, `!animeep`, `!animedl`, `!animecap`, `!animesearch`
  - API: `https://optishield.uk/api/scrapers/anime/execute` (TioAnime → MEGA / Mediafire / etc.)
  - Acciones soportadas: `search`, `episodes`, `episode`
  - Cache de búsqueda por chat (10 min) para usar números en vez de slug

- **Catálogo OptiShield** actualizado: scraper `anime` registrado en `lib/vendor/optishield-api/scrapers.js`

## Uso rápido

```
!anime jujutsu
!animeep 1
!animedl jujutsu-kaisen-tv 2
```

## Notas

- Los enlaces son externos (MEGA principal). No se sube el video al chat.
- Calidad no la reporta la API (típicamente 720p–1080p según el fansub).
- Requiere `OPTISHIELD_KEY` / `settings.apis.optishield` configurado (ya lo tienes).
