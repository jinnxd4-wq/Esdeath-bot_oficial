# ❄ Esdeath Bot — Changelog v3

Fecha: 2026-10-30

---

## Activo

### IA por mención (sin prefijo)
- Cooldown 1.2s con aviso (no silencio)
- Detección y strip del nombre más robustos
- Cadena: DeepSeek → Qwen → Gemini → ChatGPT → freeAi
- freeAi con system prompt corto
- Logs de fallos de provider

### Persistencia
- `lib/safeJson.js`: escritura atómica en economy / gacha / db / leveling

### Operación
- `!reloadplugins` / `!reload` / `!recargar` (owner): recarga plugins sin reiniciar
- `!ping` mejorado: latencia, RAM+heap, uptime, plugins, Node

### Hook
- Solo IA por mención + XP (sin rate-limit ni cmdLock)

---

## Retirado a petición
- Rate-limit anti-flood
- Lock de comandos pesados concurrentes
- Backups automáticos (`dataBackup`) y `!backup`
