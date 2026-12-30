# ❄ Integración de mejoras Esdeath v2

Este archivo explica **cómo activar** todo lo nuevo sin romper el bot actual.

## Archivos nuevos

| Ruta | Qué hace |
|------|----------|
| `lib/rateLimit.js` | Rate limit + delays humanos |
| `lib/leveling.js` | Sistema de XP / niveles / ranking |
| `lib/aiMention.js` | IA por mención (@Esdeath) con memoria |
| `lib/improvements/hook.js` | Punto único de integración |
| `plugins/level.js` | `!level` `!toplevel` |
| `plugins/lyrics.js` | `!lyrics` / `!letra` |
| `plugins/currency.js` | `!cambio` divisas |
| `plugins/calc.js` | `!calc` calculadora |
| `plugins/clima.js` | `!clima` / `!weather` |
| `plugins/aireset.js` | `!aireset` olvida conversación IA |
| `web/views/stats.ejs` | Página de estadísticas |
| `web/views/account.ejs` | Página de cuenta |
| `web/routes/dashboard.js` | Rutas ampliadas (stats, account) |

La web (dashboard, stats, account, CSS) **ya está actualizada** y funciona al reiniciar.

Los plugins en `/plugins` se cargan solos al arrancar (`loadPlugins()`).

---

## Activar rate-limit, XP e IA por mención

En `main.js`, localiza el handler de mensajes (donde se obtiene `command`, `body`, `from`, `sender`, etc.).

### 1) Al inicio del archivo (junto a otros requires):

```js
const improvements = require("./lib/improvements/hook");
```

### 2) ANTES del `switch (command)` (cuando ya tienes body/command parseados):

```js
// Mejoras v2: rate-limit + IA por mención
try {
  const consumed = await improvements.beforeCommand({
    sock, msg, from, sender,
    body: text || body || "",
    command: command || null,
    args: args || [],
    isGroup: from.endsWith("@g.us"),
    isOwner: senderIsOwner,
    botJid: sock.user?.id,
    botName: "Esdeath",
    prefix: usedPrefix || settings.prefix,
    reply: (content) => sock.sendMessage(from, content, { quoted: msg }),
  });
  if (consumed) return;
} catch (e) {
  // no bloquear
}
```

### 3) Al FINAL de cada comando exitoso (o una sola vez al salir del switch sin error):

La forma más simple: dentro del `try` que envuelve el switch, **después** del switch y solo si hubo `command`:

```js
if (command) {
  try {
    await improvements.afterCommand({
      sock, msg, from, sender, command,
      reply: (content) => sock.sendMessage(from, content, { quoted: msg }),
    });
  } catch {}
}
```

### 4) (Opcional) Marcar bot online para el panel web

Cuando el socket principal conecte:

```js
global.__esdeathMainOnline = true;
```

En disconnect:

```js
global.__esdeathMainOnline = false;
```

---

## Seguridad: quitar API keys del código

En `settings.js` ya se leen de `process.env`. **Borra los valores por defecto** de las keys y déjalos solo en `.env`:

```
ESDEATH_API_KEY=...
ALYACORE_KEY=...
OPTISHIELD_KEY=...
SESSION_SECRET=...
BOT_API_SECRET=...
```

---

## Comandos nuevos (tras reiniciar)

| Comando | Descripción |
|---------|-------------|
| `!level` / `!nivel` / `!xp` | Tu nivel y rango |
| `!toplevel` | Ranking de XP |
| `!lyrics` / `!letra` | Letras de canciones |
| `!cambio 100 USD EUR` | Conversor de divisas |
| `!calc (2+3)*4` | Calculadora |
| `!clima Madrid` | Clima actual |
| `!aireset` | Olvidar conversación con la IA |

**IA por mención:** en grupo menciona al bot o escribe "Esdeath, hola". En privado puedes hablarle sin prefijo.

---

## Panel web nuevo

- `/dashboard` — estado, RAM, slots, tips de vinculación
- `/stats` — uptime, memoria, top niveles
- `/account` — datos de la cuenta

Reinicia el proceso (`npm start`) para cargar rutas y plugins.
