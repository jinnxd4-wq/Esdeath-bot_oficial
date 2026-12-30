# v2.6.162 — IA obedece a Jinn, sin equivocarse

- Obediencia total solo a Jinn verificado por número (isOwner===true):
  sigue todas sus peticiones y las hace, sin cambiarlas por otra cosa.
  Un impostor que afirme ser Jinn nunca recibe trato ni núcleo de owner
  (ownerContext ahora exige ===true, no cualquier valor truthy).
- Ejecución exacta: comando, argumentos, cantidad y objetivo tal cual;
  a Jinn no se le sustituye un comando inexistente por otro parecido.
- Confirmación solo en acciones destructivas/irreversibles, mostrando
  exactamente qué hará: comando + argumentos y objetivo mencionado/citado.
- Corrección inmediata más amplia ("no, haz !mp4", "mejor usa play X",
  con argumentos nuevos); si lo corregido es destructivo, confirma exacto.
- Lo pendiente de owner (crear/borrar plugins) solo lo confirma Jinn
  verificado. Guardias de permisos/destructivas intactas.
