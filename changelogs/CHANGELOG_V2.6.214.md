# Esdeath v2.6.214 — !bot solo para su sub

**Problema:** en grupos con muchos sub-bots, cuando el owner (Jinn) o un admin escribía `!bot`, `!bot on` o `!bot off`, respondían TODOS los subs y se prendían/apagaban todos, aunque no fueran el primario. Pasaba porque el owner global contaba como dueño de cada sub.

**Ahora cada sub-bot solo hace caso a:**
- Su dueño real (quien lo vinculó o el puesto con !setowner).
- Quien lo mencione (`!bot off @sub`) o responda a un mensaje suyo con `!bot ...`.

**Un `!bot` a secas** del owner o de un admin es para el bot principal/primario: los subs se quedan callados y no cambian.

Para manejar un sub concreto: `!bot off @numero-del-sub` o responde a un mensaje de ese sub con `!bot off` / `!bot on`.

Acumulativa sobre v2.6.204 (incluye todo hasta v2.6.213).
