# Esdeath v2.6.215 — AFK sin subs metiches

**1. Subs respondiendo además del primario (AFK y demás automáticos):** lo automático (avisos de AFK, "dejaste de estar AFK", etc.) lo tomaba el primer bot que veía el mensaje, aunque no fuera el primario. Ahora, si el grupo tiene bot primario (`!setprimary`), solo el primario lo hace.

**2. El AFK se quitaba solo al mencionar a alguien AFK:** los sub-bots son números de usuarios. Si el sub de Fulano respondía algo (por ejemplo el aviso "está AFK"), los demás bots veían ese mensaje como si Fulano hubiera escrito y le quitaban el AFK. Ahora los bots ignoran los mensajes que manda cualquier bot de la flota.

Incluye v2.6.214 (`!bot` solo para su sub). Acumulativa sobre v2.6.204.
