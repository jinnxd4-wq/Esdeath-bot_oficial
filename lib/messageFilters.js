/**
 * Filtro anti-loop de IDs de mensaje (v2.6.19, sin red).
 *
 * Devuelve true solo para IDs generados por Baileys / otros bots, que deben
 * ignorarse para no crear loops:
 *  - "BAE5…" de 16 caracteres: IDs que Baileys genera al enviar.
 *  - "B24E…" de 20 caracteres: IDs efímeros generados por Baileys.
 *
 * NO se incluye "3EB0…": WhatsApp Web/Desktop genera IDs con ese prefijo
 * para mensajes REALES de usuarios. Descartarlos (como hacía v2.6.18 y
 * anteriores) dejaba al bot mudo para cualquiera que escribiera desde la
 * Web, incluido el dueño de un sub-bot (a él no le funcionaba ningún
 * comando y a todos los demás sí). Los mensajes que el propio bot envía
 * ya se filtran aparte por _esdeathSentIds (ver main.js, fromMe).
 */
function isLoopMessageId(msgId) {
  const id = String(msgId || "");
  if (!id) return false;
  return (
    (id.startsWith("BAE5") && id.length === 16) ||
    (id.startsWith("B24E") && id.length === 20)
  );
}

module.exports = { isLoopMessageId };
