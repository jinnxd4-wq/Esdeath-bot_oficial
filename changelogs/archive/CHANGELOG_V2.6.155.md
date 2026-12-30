# v2.6.155 — !play: seconds explícitos y escalera diagnóstica

Confirmado en vivo: solo falla el audio (video/imagen llegan); WhatsApp
no acusa ni audio con tarjeta ni documento con tarjeta.

Causa sospechosa principal: sin `seconds`, el fork @itsliaaa/baileys
calcula duración y waveform (getAudioData) y mete `waveform` en el
audioMessage aunque `ptt=false`. Ahora se mandan `seconds` explícitos
(duración de la búsqueda o estimación 128k) y el fork no calcula
waveform. `fileName` no existe en AudioMessage (el proto lo descarta).

Escalera con acuse, cada variante quita un sospechoso y el log dice
cuál acusó (`acuse (<variante>) ok`):
1. audio tarjeta (portada en bytes) + seconds
2. audio tarjeta-url (thumbnailUrl grande, sin bytes) + seconds
3. documento tarjeta sin jpegThumbnail
4. audio simple mínimo {audio, mimetype, ptt:false, seconds} sin
   tarjeta: si solo este acusa, la causa es la tarjeta.
