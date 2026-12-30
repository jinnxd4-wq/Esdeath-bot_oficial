# ❄ Esdeath Bot — Changelog v2 (mejoras completas)

Fecha: 2026-10-28  
Autor de mejoras: asistencia Grok + integración en el proyecto de Jinn

---

## Resumen

Se añadieron sistemas de **rate-limit**, **niveles/XP**, **IA por mención con personalidad de Esdeath**, **plugins nuevos**, y se **mejoró el panel web** (stats, cuenta, UI). Todo está cableado en `main.js` y listo al reiniciar.

---

## Nuevos módulos (`lib/`)

### `lib/rateLimit.js`
- Límite de comandos por ventana (anti-spam)
- Cooldown por comando (play, tiktok, gacha…)
- Delay humano aleatorio antes de responder (reduce riesgo de ban)
- Owners pueden saltarse límites

### `lib/leveling.js`
- XP por comando (más XP en descargas/gacha)
- Niveles 1–200 con rangos temáticos de Esdeath
- Ranking global (`!toplevel`)
- Persistencia en `DATA_DIR/leveling.json`

### `lib/aiMention.js`
- Responde cuando te mencionan o escriben a “Esdeath”
- Memoria corta por chat/usuario
- Cadena de providers: Qwen → freeAi → Gemini → Deepseek → ChatGPT
- Fallback local si fallan las APIs
- Personalidad: fría, elegante, General del Imperio

### `lib/improvements/hook.js`
- API única: `beforeCommand` + `afterCommand`
- Integrado en `main.js`

---

## Plugins nuevos (`plugins/`)

| Plugin | Comandos |
|--------|----------|
| `level.js` | `!level` `!nivel` `!xp` `!rank` `!toplevel` `!topxp` |
| `lyrics.js` | `!lyrics` `!letra` `!letras` |
| `currency.js` | `!cambio` `!currency` `!divisa` |
| `calc.js` | `!calc` `!calcular` `!math` |
| `clima.js` | `!clima` `!weather` `!tiempo` |
| `aireset.js` | `!aireset` `!olvidar` `!resetai` |

Los plugins de descarga que faltaban en el extract (`instagram`, `fb`, `mediafire`, `pinterest`) se restauraron.

---

## Panel web

- **Dashboard**: slots, plan, estado bot, RAM, tips de vinculación
- **`/stats`**: uptime, memoria, sub-bots, top niveles
- **`/account`**: datos de cuenta
- CSS ampliado (tips, info-grid, pairing box)
- Detección de bot online vía `global.__esdeathMainOnline`

---

## Integración en `main.js`

1. Carga de `lib/improvements/hook`
2. IA por mención **antes** del return cuando no hay prefijo
3. Rate-limit + delay **antes** del `switch`
4. XP **después** de ejecutar comando
5. Flags `global.__esdeathMainOnline` en open/close

---

## Cómo arrancar

```bash
npm install
npm start
```

Comprueba:
- `!level` → perfil de nivel
- `!clima La Habana`
- `!cambio 100 USD EUR`
- En privado: escribe “hola Esdeath” sin prefijo
- Web: `/dashboard`, `/stats`, `/account`

---

## Recomendaciones de seguridad

1. Mueve **todas** las API keys a variables de entorno (quita defaults en `settings.js`).
2. Define `SESSION_SECRET` y `BOT_API_SECRET` fuertes en el panel.
3. Usa Volume persistente en Railway/Cafirexos (`DATA_DIR`, `AUTH_FOLDER`, `SUB_BOTS_FOLDER`).

---

## Próximos pasos opcionales (no bloqueantes)

- Extraer más cases del switch a plugins (modularización total)
- Rank cards visuales con el XP nuevo (`lib/rankCard.js` ya existe)
- WebSocket en el panel para estado live de cada sub-bot
- Eventos temporales de gacha
- Natural language más agresivo en grupos (config on/off)

---

## Documentación extra

Ver `INTEGRACION_MEJORAS.md` si necesitas re-aplicar el hook en otro fork.
