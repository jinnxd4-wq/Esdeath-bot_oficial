# v2.6.50 — La tarjeta sin lema, saludo en la caja

Jinn: "Quita eso de el invierno llegó a tu chat y usa el encapsulado
para la siguiente frase".

## Cómo queda la tarjeta

Antes:

```
╭─── ❄️ ───────────╮
│  𝗘𝘀𝗱𝗲𝗮𝘁𝗵
│  El invierno llegó a tu chat
╰──────────────────╯

Buenas noches, @5351234567 ❄️
Soy Esdeath, la general del hielo. ...
```

Ahora:

```
╭─── ❄️ ───────────────────────╮
│  𝗘𝘀𝗱𝗲𝗮𝘁𝗵
│  Buenas noches, @5351234567 ❄️
╰──────────────────────────────╯

Soy Esdeath, la general del hielo. ...
```

- El lema "El invierno llegó a tu chat" ya no sale.
- El saludo ("Buenas noches, @usuario ❄️", día/noche según la hora de
  Cuba) va **dentro de la caja**, como en el menú clásico.
- El ancho de la caja se calcula del contenido para que lo encierre de
  verdad: antes el lema se salía de la caja (la caja medía 20 y el lema
  29). Ahora la caja se ajusta al saludo, que es la línea más larga.
- El resto de la tarjeta no cambia (INFO, 21 categorías, pie).

## Archivos

- `lib/menuHome.js`: `buildMenuHome` construye la caja con el nombre y
  el saludo, con ancho dinámico.

## Tests

- `tests/menu.test.js` **106/106** y `tests/menu-runtime.test.js` **OK**:
  la tarjeta ya no trae el lema, el saludo va dentro de la caja (su
  posición es anterior al cierre `╰`), el saludo sigue la hora de Cuba,
  la tarjeta sigue siendo corta (1.438 caracteres).
- Suites verdes: `test:plus` y `test:ai`.

## Despliegue

Como siempre: reemplazar los archivos, reiniciar y comprobar que
`!version` diga **2.6.50** (el panel sigue atascado en la 2.6.42; si dice
otra versión, el zip no reemplazó o el proceso no reinició).
