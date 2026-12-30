# Esdeath v2.6.217 — Grupos grandes más rápidos

1. **Caché de llaves del bot principal:** los sub-bots ya guardaban en memoria las llaves de cifrado; el principal NO, y en cada envío a un grupo leía de disco un archivo por cada dispositivo de cada participante. En grupos grandes eran cientos o miles de lecturas. Ahora van en memoria (10 min).
2. **Una sola caché de grupos:** el bot tenía dos cachés de datos de grupo separadas y la que usa WhatsApp al enviar caducaba a los 5 min; pasado eso volvía a pedir la lista completa de participantes en cada respuesta. Ahora se comparten y para enviar se acepta una copia de hasta 30 min (se actualiza sola cuando alguien entra, sale o lo hacen admin).

Nota: un grupo con más gente siempre tarda un poco más, porque WhatsApp cifra el mensaje para cada dispositivo. Esto quita la lentitud extra del bot, no esa parte.

Incluye v2.6.214–v2.6.216. Acumulativa sobre v2.6.204.
