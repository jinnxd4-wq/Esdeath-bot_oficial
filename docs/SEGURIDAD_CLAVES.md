# Seguridad de claves — v2.6.22 (2026-11-27): claves de vuelta en el código

## Qué cambió
Jinn pidió que las claves volvieran como estaban antes de la v2.6.16,
porque el bot desplegado se quedó sin ninguna (las variables del panel
nunca se pusieron) y dejaron de funcionar la IA y las descargas.

- Las 5 claves están de vuelta en el código como **respaldo**:
  `config.js` (`ESDEATH_API_KEY`, `ALYACORE_KEY`, `ALYACORE_YT_KEY`,
  `PERMAFROST_API_KEY`) y `settings.js` (`apis`: alyacore, alyacoreYt,
  esdeathKey, optishield).
- **El panel sigue mandando**: si defines la variable en el entorno, esa
  gana y el valor del código no la pisa (`config.js` solo rellena lo que
  no viene del panel; `settings.js` hace `process.env.X || <respaldo>`).
- Sin variables, el bot usa las claves del código y todo vuelve a
  funcionar (IA, descargas, `!tourl`, API de Esdeath).

## Ojo: rota las dos personales cuando puedas
El zip viejo (v2.6.14 / v2.6.15) ya llevaba estas claves dentro, y este
zip (v2.6.22) las vuelve a llevar. Rota al menos estas dos, que son
personales:

1. **Esdeath API (owner):** genera una clave nueva en el panel de
   ES-DEATH.API. Cuando la tengas, ponla en `ESDEATH_API_KEY` **en el
   panel** (así no hay que tocar el código: el panel gana).
2. **Permafrost (tu CDN propio):** genera una clave nueva y ponla en
   `PERMAFROST_API_KEY` en el panel.
3. **Alyacore:** son claves compartidas de la comunidad; basta con
   dejarlas como están, no hace falta rotarlas.
4. **OptiShield:** la clave de `settings.js` es la que ya usaba el bot.
5. No compartas este zip en público: lleva las claves dentro. Los zips
   viejos (`esdeath_bot_1_eqw1.zip`, `esdeath_bot_v2.6.15.zip`) siguen
   guardados por decisión de Jinn, no los borres sin que él lo diga.

## Lo que se dejó como estaba (a propósito)
- `apicausas`, `evogb` y `stellarwa` en `settings.js` son claves
  compartidas / de demostración de esos servicios, no personales de Jinn.
