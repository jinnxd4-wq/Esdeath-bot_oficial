# v2.6.55 — Premium por token (WhatsApp + web), tokens que nunca vencen

## Lo que pidió Jinn
"Que el premium sea por token: que pida un token para activar un bot
premium, que yo, el owner, tenga un comando para generar un token, y que
los tokens nunca tengan fecha de vencimiento". Reparto elegido por Jinn:
el token se canjea **en los dos lados** (WhatsApp y web).

**Cambio de decisión explícito:** en la v2.6.20 el canje público se dejó
desactivado por decisión de Jinn. Este pedido lo reactiva: ahora el canje
está vivo. La base ya existía (`!premiumcode` generaba códigos y
`validatePremiumCode` / `redeemPremiumCode` existían sin llamador); lo que
faltaba era el comando de canje y la web.

## 1. Generar tokens (solo Jinn)
- `!premiumcode` / `!gencode` / `!codigopremium` / `!invitepremium` +
  alias nuevos `!gentoken` / `!creartoken` / `!token` (main.js).
- Nueva firma: `!premiumcode [usos=1] [días_premium=30] [nota]`.
  **Se eliminó `días_código`**: el token nunca vence. Si Jinn pasa 3
  números por costumbre (forma vieja: usos, días_código, días_premium),
  el del medio se ignora y se documenta aquí.
- `días_premium` ahora admite **0 = permanente** (antes 1–365), igual que
  `!prem`. Usos 1–50 (default 1).
- `expiresAt: null` siempre al generar; `generatePremiumCodeToken` ahora
  tiene chequeo de colisión (regenera si el token ya existe).
- El mensaje ya no dice "el canje público está desactivado": ahora dice
  cómo se canjea (`!canjear <token>` en el PV del sub-bot, o pegarlo en la
  web al vincular). El código se sigue mandando dos veces (info + suelto
  para copiar).

## 2. Los tokens nunca vencen
- `validatePremiumCode` ya no rechaza por `expiresAt` (lib/premiumCodes.js).
- Los códigos viejos guardados CON `expiresAt` pasan a ser vigentes para
  siempre automáticamente: no se migra el archivo, solo se ignora el campo.
- `!listcodes` ya no tiene estado ⏰ expirado ni fecha: muestra
  `♾️ sin vencimiento`. Lo que sí tiene duración es el PREMIUM que da el
  token (`premiumDays`; 0 = permanente).
- El watcher de avisos no se toca: los premium permanentes ya se saltan.

## 3. Canjear en WhatsApp — nuevo `!canjear <token>`
- Aliases: `!redeem`, `!activarpremium`, `!usartoken` (main.js).
- Quién: **cualquiera con el token** (el token ES la autorización).
- Flujo, en orden (para no gastar el uso si algo falla):
  1. Sin token → uso (`!canjear XXXX-XXXX`).
  2. Si el comando NO corre en un sub-bot → se rechaza: "se usa en el
     chat con tu sub-bot, no aquí en el principal" (el principal no es un
     sub y no puede ser premium).
  3. Si el sub ya es premium → se avisa y **no se gasta el uso**.
  4. `validatePremiumCode` → errores tal cual (inválido / revocado /
     sin usos).
  5. `markSubBotPremium` (con los días del token, o permanente).
  6. `redeemPremiumCode` (gasta 1 uso; si falla aquí, se revierte el
     premium marcado).
  7. `premiumHistory.record("canjeado", ...)` (acción nueva).
  8. Confirmación con 🔥: días o permanente + pista de `!beneficios`.
- En el mensaje y en el menú se recomienda canjear en el **PV con el
  sub-bot**: en un grupo con varios subs, cada sub atendería el comando
  con su propio socket y podría gastar un uso por sub, además de exponer
  el token a todo el grupo. No se restringe por código, solo se avisa.

## 4. Canjear en la web — campo de token en `/pair`
- `web/views/pair.ejs`: campo "Token premium (opcional)" debajo del
  selector de tipo. Si viene relleno, el tipo se fuerza a premium.
- `web/routes/dashboard.js` POST `/pair`: valida el token con
  `redeemTokenForPairing`; si es válido, gasta 1 uso y el `premiumUntil`
  se calcula de `entry.premiumDays` (0 → `null`, permanente); si es
  inválido → error en el formulario, sin generar código de vinculación.
  No exige cuenta web premium cuando hay token válido.
- `lib/webPanel.js` POST `/api/pair`: acepta también `token` en el body,
  misma validación (400 si es inválido).
- **Borde documentado:** el uso se gasta al generar el código de
  vinculación. Si el usuario nunca vincula el sub con ese código, el uso
  queda gastado igual (gastar al conectar exigiría estado pendiente y es
  más invasivo).
- Para que la web pueda validar/canjear, la lógica de tokens se extrajo
  a **`lib/premiumCodes.js`** (con `_setFile` para tests, mismo patrón
  que `lib/premiumHistory.js`): `load/save`, `generate`, `normalize`,
  `find`, `create`, `validate`, `redeem`, `premiumUntilFor`,
  `redeemTokenForPairing`. main.js ya no define esas funciones (solo las
  requiere). La ruta de datos es la misma que `db.js`
  (`settings.storage.dataDir`, env `DATA_DIR`), así WhatsApp y web leen
  el mismo `premium-invites.json` incluso con volúmenes.

## 5. Menú y conocimiento de la IA
- Sección OWNER (siguen 21 secciones): `!premiumcode`/`!gentoken`
  `[usos] [días]` (Solo Jinn), `!listcodes`/`!codigospremium` (Solo Jinn),
  `!delpremium` `<token>` (Solo Jinn), `!canjear` `<token>` (Cualquiera).
- `!mipremium` ahora menciona el canje con token, no solo `!prem`.
- `lib/botKnowledge.js` y `lib/cmdCatalog.js` actualizados (códigos y
  canje, con sus alias).

## 6. Seguridad
- El token es *bearer*: quien lo tenga lo usa hasta agotar sus usos.
  Mitigaciones: default 1 uso (máx. 50); generar solo Jinn
  (`isPrimaryOwner`); `!listcodes` solo Jinn; revocar con `!delpremium`
  (ya existía); los tokens nunca se muestran en el menú ni en respuestas
  de otros comandos — solo en la respuesta de generar, al chat de Jinn.
- En la web, el intento de canje pasa por los limitadores de `/pair`
  que ya existían (por IP y por usuario), así que no se puede
  adivinar tokens a lo loco.
- `!probar canjear` sigue denegado por el denylist de `commandTester`
  (una prueba en seco no debe gastar un uso real). No se tocó.

## Lo que NO cambió
- `!prem` / `!setpremium` / `!renewprem` / `!listprem` / `!unsetpremium`
  / `!unpremiumall` / `!premhistory` / `!transferprem` / `!esprem` /
  `!premexp` / `!premstats` / `!beneficios` / `!avisarprem` / `!avisarsub`
  siguen igual. El premium que da un token es el mismo premium de siempre
  (economía ×2, gacha, `!cofreprem`, funciones con candado).
- Backoff de sesión duplicada (440) de la v2.6.51, watcher de avisos,
  `!setlimits`, límites de IA/Pinterest: sin tocar.
- El rediseño gráfico de la web y el panel admin web NO son parte de esta
  versión (siguen pendientes de las decisiones de Jinn). Solo se añadió
  el campo de token en `/pair`.

## Tests
- Nuevo `tests/premiumTokens.test.js`: **20/20**. Generar deja
  `expiresAt: null`; validar acepta un token viejo con `expiresAt` ya
  pasada; canjear gasta 1 uso y registra `redeemedBy`; segundo canje de
  un token de 1 uso falla; revocado e inexistente fallan; `premiumDays: 0`
  → permanente; `redeemTokenForPairing` inválido no gasta nada y válido
  gasta 1 uso con `premiumUntil` correcto; los casos `!canjear` /
  `!gentoken` existen y el canje rechaza en el principal; menú OWNER con
  los comandos de tokens y 21 secciones; IA conoce los comandos; la web
  tiene el campo y valida con el lib.
- `npm run test:plus` verde (premiumTokens 20/20 incluido).
- `npm run test:ai` verde (ai-fix33 98/98, ai-safety 81/81).
- `tests/menu-runtime.test.js`: OK.
- No hay tests de Express en el repo (sin node_modules): el núcleo web
  (`redeemTokenForPairing`) se prueba directo en el lib y el cableado
  (`/pair`, `/api/pair`) se comprueba por fuente.

## Cómo probarlo (tras desplegar)
1. `!version` debe decir **2.6.55** (el panel sigue atascado en la
   2.6.42: nada de esto corre hasta resolver el despliegue).
2. En el principal, como Jinn: `!gentoken` (o `!gentoken 1 30`) → sale
   el token con "Vencimiento del token: nunca ♾️". `!listcodes` → el
   token con "♾️ sin vencimiento".
3. En el **PV del sub-bot**: `!canjear <token>` → "¡Premium activado!"
   y `!mipremium` lo confirma. Segundo canje del mismo token de 1 uso
   → falla ("ya no tiene usos disponibles").
4. `!canjear <token>` en el principal → se rechaza (no es un sub).
5. Web: en `/pair`, pega el token en "Token premium (opcional)" y
   vincula: el sub se crea como premium sin necesitar cuenta web premium.
   Con un token malo → error y no se genera código.
6. `!premhistory` muestra el canje con la acción "canjeado". `!delpremium <token>` revoca un token.
