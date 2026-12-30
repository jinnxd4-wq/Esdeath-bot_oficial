# Esdeath Bot — Changelog v9 (IA que ejecuta cualquier comando)

## Problema encontrado (medido)
- El bot tiene ~994 comandos, pero la IA veía solo **48 en su prompt (5%)** y **65% no tenían descripción**.
- 8 de 29 frases comunes ("juega 4 en línea", "bola 8", "advierte a @pepe", "transfiere 500 a @ana",
  "cásame con @maria"…) ni siquiera llegaban a la IA: una lista fija de verbos decidía y el resto se contestaba como charla.
- "cuánto falta para navidad" ejecutaba el comando `cuanto`; "adivina el personaje" ejecutaba `adivina` (adivinar número).
- Si la IA se inventaba un comando, solo decía "no existe".
- Cuando el proveedor caía al respaldo gratuito (Pollinations), el prompt se recortaba por el final y se perdían los candidatos.

## Cambios
- **`lib/cmdCatalog.js` (reescrito):** el catálogo se construye solo leyendo el código. Por cada comando extrae uso
  ("Usa: !8ball ¿…?"), requisitos ([grupo] [admin] [owner] [@usuario/respuesta] [imagen/video/sticker]),
  comentario y handler; añade las reacciones anime (hug, kiss…) y los plugins. Fusiona alias
  (`conecta4` = c4 / 4enlinea). 993 de 994 comandos resueltos, ~90% con descripción.
- **Búsqueda mejor:** raíces de palabras (juega/jugar/juguemos), sinónimos ES→comando (expulsa→kick,
  apuesta→ruleta, dinero→balance…), palabras pegadas ("bola 8"→8ball, "4 en línea"→4enlinea) y operaciones
  matemáticas → calc.
- **Prompt del agente nuevo (`AGENT_RULES`):** protocolo único de marcadores, reglas para armar `args`
  (menciones, links, cantidades, datos faltantes → preguntar), ejemplos variados y los **14 candidatos** más parecidos
  a cada petición con uso y requisitos. Ya no depende de una lista fija de 45 comandos.
- **Decisión charla/orden (`shouldConsultAgent`):** por señales (verbo de acción, link, @mención, o la frase nombra un
  comando/sinónimo) en vez de una lista de verbos. La charla evidente sigue por el chat normal (con memoria).
- **Comando directo más estricto:** "esdeath <comando> …" solo se ejecuta a ciegas si el resto parece argumentos;
  si es una frase natural decide la IA.
- **Comando inventado → sugerencias** ("¿Quisiste decir !hug, !cazar…?").
- **Respaldo gratuito arreglado:** nuevo `agentShortSystem()` (lib/freeAi.js) usado en aiMention, deepseek, qwen,
  chatgpt y dphn: prompt corto con los candidatos al inicio, sin recortes.
- **`ai_instructions.txt` (nuevo, opcional):** escribe instrucciones propias para la IA (una por línea; `#` = comentario).
  Se recargan solas al guardar, sin reiniciar el bot.

## Archivos
Modificados: lib/cmdCatalog.js, lib/aiAgent.js, lib/freeAi.js, lib/aiMention.js, lib/deepseek.js, lib/qwen.js,
lib/chatgpt.js, lib/dphn.js. Nuevo: ai_instructions.txt. main.js NO se tocó.
