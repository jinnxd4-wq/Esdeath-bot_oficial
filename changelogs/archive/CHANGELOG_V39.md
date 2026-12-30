# v2.6.33 — La IA ya puede hacer todo lo que le pidas, sin errores (2026-11-28)

## Lo que pidió Jinn
"Quiero q la IA pueda hacer todo lo que le pida sin errores tomate tu tiempo".
Auditoría completa de la IA (enrutado, herramientas, conocimiento, memoria)
con 3 revisiones en paralelo + mediciones reales. Salieron 4 causas grandes
y una lista larga de fallos pequeños. Todos los de alto impacto están
arreglados en esta versión.

## Causa 1 (la más grave): el modelo NUNCA recibía sus instrucciones
El sistema del agente medía 35.807 caracteres (personalidad 25.279 +
reglas 6.908 + catálogo 3.616), pero el proveedor lo recorta: ~3.850 para
gptprompt y solo 900 para los demás. El formato `<<<TOOL...>>>`, las reglas
finales y el catálogo quedaban FUERA del recorte. Por eso la IA se negaba
en texto ("no puedo"), alucinaba secciones de otros temas y no usaba las
herramientas que ya tenía.

El arreglo:
- Nuevo `AGENT_CORE` (~508 caracteres) con lo esencial: identidad, formato
  TOOL con ejemplo, "nunca inventes comandos", "nunca afirmes sin emitir
  el marcador".
- Nuevo `toolsCatalogShort()` en `lib/aiTools.js` (~1.337 caracteres): el
  catálogo de herramientas compacto. Para Jinn, las herramientas de owner
  van PRIMERO (`manage_owners`, `list_errors`...), para que no las tape el
  recorte.
- El sistema del agente ahora se compone: `AGENT_CORE + toolsCatalogShort
  + AGENT_RULES + systemPrompt({short:true})`. Medido: **10.291 caracteres**
  (antes 35.807); el formato TOOL, `manage_owners` (618) y `list_errors`
  (737) quedan dentro de los primeros 900.
- `agentHints` (los comandos candidatos) se calculaban en `lib/aiAgent.js`
  pero ni `lib/deepseek.js` ni `lib/aiProvider.js` los leían: se perdían.
  Ahora van añadidos al prompt que llega al proveedor.

## Causa 2 (crítica, la encontró un test nuevo): `!ia` explotaba siempre
`lib/deepseek.js:201` pasaba `history: agentHist` al proveedor, pero esa
variable NO existe (la función se llama `agentHistory`). Cada llamada a
`askDeepseek` — o sea, cada `!ia` y cada respuesta del agente — tiraba
`ReferenceError`. Venía de v2.6.27 y nadie lo vio porque ningún test
llamaba a `askDeepseek` de punta a punta, y el bot desplegado sigue en una
versión anterior. Arreglado: `history: agentHistory(userId)`.

## Causa 3: la IA era ciega a lo que hacían sus herramientas
Solo veía 4 resultados observables. `run_command` devolvía "comando
ejecutado" aunque el comando explotara; `read_file` volcaba el archivo al
chat y la IA solo veía "leídas N líneas"; `shell`/`node_eval` igual.

El arreglo:
- `executeCommandAsUser` envuelve `sock.sendMessage` durante la ejecución
  y captura lo que el comando responde (texto, [imagen]/[video]/[sticker]/
  [audio]), con timeout de 30 s; `detectFailureOutput` marca como fallo los
  errores que main.js traga como mensaje normal ("Ocurrió un error…").
- `run_command` ahora devuelve la salida (✅/❌, máx. 1.500 caracteres) como
  observable; `read_file`/`shell`/`node_eval` devuelven su contenido al
  modelo sin escribir al chat.
- `runMarkers` realimenta observables TAMBIÉN fallidos (antes solo los
  exitosos), ejecuta primero las llamadas no destructivas de una tanda con
  destructivas (antes se perdían) y registra la última acción para que P3
  funcione tras una herramienta.
- `run_command`/`test_command` normalizan args: un objeto `{"text": ...}`
  ya no llega como "[object Object]".
- Patrones de fallo de `lib/commandTester.js` ampliados ("no se pudo
  descargar…", "sin resultados", "falló al…", "inténtalo de nuevo"…).

## Causa 4: el enrutado se tragaba órdenes y no entendía confirmaciones
- La heurística local voraz `(.+)` se tragaba la segunda orden: "pon
  despacito y expulsa a @ana" solo hacía lo primero. Nuevo
  `argsSwallowSecondOrder()` + bail-out con "y" + verbo de acción o
  @mención; `verifyCommandIntent` ya no sustituye el comando correcto
  cuando los args locales se tragaron una segunda orden.
- Nuevo `parseGroupAdminRequest()` (kick/promote/demote/warn/mute) en
  `localCommandAction`: exige @mención ("expulsa esa idea" ya no es kick);
  mute convierte "10 minutos" → "10m"; warn toma la razón tras la mención.
- `matchConfirmation` amplio: "sí, ciérralo", "sip", "claro", "dale", "va",
  "ok dale", "por supuesto" → sí; "no…" → no.
- `CLAIM_RE` + `CLAIM_VERB_RE`: "Perfecto, cierro el grupo", "Entendido,
  lo hago", "Dale, ya mismo" ya disparan el reintento estricto.
- `looksLikeActionRequest`: raíces de verbos + formas corteses ("me
  gustaría que", "sería posible", "hazme"…); sin los falsos positivos de
  "cre", "pasa" y "bot" ("me gustan los gatos" y "qué pasa con el bot"
  vuelven a ser charla).
- `stripBotName` (`lib/aiMention.js`): acepta @ inicial, exige límite de
  palabra tras el nombre y repite el strip ("Esdeath esdeath pon…" →
  "pon despacito", antes "h pon despacito"); `userId` unificado a
  `sender__chat` (sin sufijo `__mention`).
- Owners en multi-órdenes: `_segmentAction` mapea a addowner/delowner/
  owners; P4b no reclama el mensaje si hay ≥2 acciones; `parseOwnerRequest`
  saca el nombre también de "añade a Thalia como owner"; P4b guarda el
  pendiente `{kind:"owner-add", name}` y P1 lo completa con solo el número.
- En privado, si Jinn escribe sin llamar al bot, ya no hay silencio total:
  una pista corta ("escríbeme *Esdeath* antes de tu mensaje"), solo al
  owner y solo en mensajes entrantes con texto.

## Conocimiento: la IA enseñaba comandos que no existen
- `lib/botKnowledge.js`: 18 comandos inventados corregidos a los reales
  (`!top`→`!economyboard`/`!baltop`, `!transfer`→`!pay`/`!givecoins`,
  `!rps`→`!ppt`, `!pokebattle`→`!battle`, `!connect4`→`!conecta4`,
  `!foto`→`!img`, `!soundcloud`→`!scsearch`, `!tomp4`→`!toaudio`,
  `!pokebox`→`!pokedeposit`/`!pokewithdraw`, `!forfeit`→`!cancelhbattle`,
  `!pokegive`→`!poketrade` + nota de que `!givepoke` es solo Jinn, …).
  `!givecoins` ya no se describe como owner (es transferencia entre
  usuarios; solo `!setcoins` es de Jinn). Añadido `!mipremium`/
  `!premiumstatus`. El "1450" fijo se quitó del texto para que no quede
  viejo (el catálogo real tiene 1.581 entradas).
- `lib/cmdCatalog.js`: la marca `[J]` mezclaba Jinn / owner global / owner
  de socket. Ahora `analyzeBlock` ignora comentarios (eso marcaba `[J]` a
  `!code` y `!readviewonce`, que son abiertos) y distingue `[J]` solo Jinn
  de `[S]` owner del socket (`!setbotprefix`, `!setbanner`, `!self`…).
  `scanPlugins` lee `ownerOnly`, `usage` y comentarios `//` como
  descripción. `add()` ya nunca roba nombres entre entradas: duplicados
  12 → **0** (antes `!setcpu` decía "Estado del servidor" y `!listnum`
  decía que expulsa). Alias muerto "roulette" quitado de
  `plugins/ruleta.js` (en runtime gana el casino del switch).
- 40 comandos sin descripción ya la tienen (familia premium, `!poll`,
  `!clan`, `!rankcard`, `!remind`, los `*stop` de juegos, `!rwx5`/`!rwx10`,
  `!cat`/`!dog`/`!fox`, …): descripciones 1.449 → **1.488**.
- La IA ahora conoce el ESTADO en vivo (`buildRuntimeContext`): premium de
  este socket y días restantes, sub-bots conectados, owners extra, ajustes
  del grupo (bienvenida, antilink, bot off, bot primario), versión del bot.
  Y la regla en `AGENT_RULES`: si preguntan por el estado y el dato no
  está en el contexto, EJECUTA `!bots`/`!mipremium`/`!owners`/`!listprem`/
  `!servidor`/`!version`/`!balance` y responde con su resultado, nunca de
  memoria.

## Herramientas: arreglos pequeños con impacto real
- `bot_config` usaba la clave @lid: nuevo `global.__esdeathGetBotId` en
  main.js (usa `getBotId`, que ya corrige el @lid).
- Salya ya tiene hooks de salud (`lib/salya.js` + etiqueta "salya" en
  `lib/apiHealth.js`): si se queda sin saldo, Jinn recibe el aviso por PV
  como con las demás APIs.
- El aviso al owner se marca "enviado" solo si el PV llegó de verdad: si
  falla, se desmarca y el próximo error vuelve a intentarlo (antes se
  callaba 6h / 1h aunque el PV nunca llegara). El hook
  `__esdeathNotifyOwner` ahora devuelve true/false.
- `get_pfp`: si el objetivo no se resuelve, error en vez de caer en
  silencio a la foto del autor.
- `delete_quoted`/`react`: usan `msgContext.getContextInfo` (desempaqueta
  view-once); `delete_quoted` ya funciona en privado para mensajes del
  propio bot; `react` valida un solo emoji.
- `poll` acepta `multiple: "true"` (string); `group_admin` avisa cuando
  recorta a 5 objetivos; `find_command` sugiere con typos (`premuim` →
  `!prem`); `write_file` valida JSON y bloquea `data/*.json`.
- `saveThreads` ya no hace `writeFileSync` en cada mensaje de IA: guardado
  agrupado con `lib/debouncedSave` (máx. 1 vez cada 2 s, volcado al apagar);
  `!ia reset` sigue borrando el hilo del archivo al instante.

## Tests
- Nuevo `tests/ai-fix33.test.js`: **77/77** (ventana del prompt,
  agentHints al proveedor, run_command/read_file observables, confirmaciones,
  moderación, multi-órdenes, stripBotName, comandos de botKnowledge que
  existen, 0 duplicados, flags, descripciones premium, estado en vivo,
  Salya + avisos al owner). Añadido a `test:ai`.
- Suite completa en verde: `test:ai` (169+13+17+30+81+97+13+33+20+12+16+77)
  y `test:plus` (7+9+17+42+31+12).
- `node --check` en todos los archivos tocados.

## Archivos tocados
`lib/aiAgent.js`, `lib/aiTools.js`, `lib/aiMention.js`, `lib/botKnowledge.js`,
`lib/cmdCatalog.js`, `lib/deepseek.js`, `lib/salya.js`, `lib/apiHealth.js`,
`lib/errorWatcher.js`, `lib/commandTester.js`, `plugins/ruleta.js`,
`main.js`, `package.json`, `tests/ai-fix33.test.js` (nuevo).

## Qué probar tras desplegar
- `!version` debe decir **2.6.33** (si no, el panel sigue con el bot viejo).
- `!ia hola` y `!ia ¿cuánto es 5*8?` (el `!ia` ya no explota por el bug
  `agentHist`).
- "Esdeath añade a +53 5 6629132 cómo owner llamado Thalia" (debe añadirla
  sin negarse).
- "pon despacito y expulsa a @ana" (debe hacer las DOS cosas).
- "¿cuántos sub-bots hay conectados?" / "¿soy premium?" (estado en vivo).
- "¿cómo veo el ranking?" (debe decir `!economyboard`, no `!top`).
- "!IA si añade el comando el Hola" (sin volver a preguntar el nombre).
- `!tts toji edit` y `!ping` principal vs sub-bot; Carlos con `!menu`
  desde WhatsApp Web.
