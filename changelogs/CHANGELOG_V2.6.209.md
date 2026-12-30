# Esdeath v2.6.209 — Editar sin duplicados (2026-12-28)

Acumulativa sobre v2.6.204 (incluye 205, 206, 207 y 208).

- !editar / !genimg: la imagen ya no sale dos veces. La API devuelve la misma URL en `images` e `image_url` y el bot la contaba dos veces; ahora se quitan los repetidos.
- !editar: un solo texto en el mensaje ("🪄 Imagen editada") en vez de dos.
- Funciona con la API 1.6.2 (motor FLUX.2 de tu FreeLLMAPI).
