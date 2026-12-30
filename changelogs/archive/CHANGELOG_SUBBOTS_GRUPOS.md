# Sub-bots apagados por defecto en grupos (2026-11-25, Ellen)

- Todo sub-bot vinculado desde ahora (!code, !serbot, !vincular, !qr o panel
  web) queda con `subGroupMode: "optin"`: no hace NADA en ningún grupo
  (comandos, IA por mención, bienvenidas, alertas) hasta que su dueño escriba
  `!bot on` en ese grupo.
- La activación es por sub-bot y por grupo (`activeGroups` en su config), no
  la bandera compartida `botOff` del grupo. Prenderlo en un grupo no prende
  los otros grupos ni afecta a otros bots.
- `!bot on`: solo el dueño del sub-bot (quien pidió el código, !setowner, el
  propio número vinculado) o el owner global. Otros: silencio.
- `!bot off`: dueño, owner global o admins del grupo.
- `!bot` (estado): solo dueño o admins (evita que respondan todos los subs).
- El !bot de estos sub-bots se procesa antes de !setprimary, así el dueño
  siempre puede prenderlo aunque otro bot sea el primario.
- El bot principal se queda callado ante el !bot on de un dueño de sub-bot.
- `!bot off` de un admin (botOff del grupo) sigue apagando todo el grupo.
- En privado los sub-bots funcionan normal.
- Al conectar, el dueño recibe un aviso explicando todo esto. Si se vinculó
  desde el panel web (sin chat del dueño), el aviso llega al propio número.
- Sub-bots vinculados ANTES de este cambio siguen activos como siempre.
