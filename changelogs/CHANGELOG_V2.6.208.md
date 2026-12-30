# Esdeath v2.6.208 — Pinterest preciso (2026-12-28)

`!pin` / `!pinterest` no siempre buscaba lo que se pedía. Tres causas:

1. **El número al final se comía parte de la búsqueda:** `!pin gta 5` buscaba "gta" (y mandaba 5 fotos), `!pin goku ssj 4` buscaba "goku ssj". Ahora el número final es parte de la búsqueda. Para pedir cantidad: `!pin 3 gatos`, `!pin gatos x3` o `!pin -n 3 gatos`.
2. **Bing metía imágenes que no venían a cuento:** se raspaba cualquier miniatura de Pinterest del HTML de Bing (sugerencias, relacionados). Ahora solo se usan los resultados reales de Bing.
3. **El orden mezclaba fuentes:** se ordenaba "pinimg primero" sin importar la fuente, así que fotos sueltas de Bing quedaban delante de los pines que sí coincidían. Ahora van primero los resultados de la búsqueda de Pinterest (ES-DEATH.API) en su orden de relevancia, y Bing solo rellena si faltan. Ya no se repite la misma petición a Altare dos veces.

Acumulativa sobre v2.6.204 (incluye 205, 206 y 207: cupo 320).
