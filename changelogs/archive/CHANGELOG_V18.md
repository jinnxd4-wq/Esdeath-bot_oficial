# V18 — Menú ancho, bienvenida cinematográfica y fix de Instagram

Tres mejoras visuales/de estabilidad. Sin comandos nuevos; sin cambios en la base de datos.

## 🖼️ Menú ancho (`assets/menu/*.mp4`)
**Problema:** los vídeos del menú eran verticales (452x640 / 360x534), así que en WhatsApp
el menú ocupaba la mitad del ancho de la burbuja y se veía estrecho y desbalanceado.

**Solución:** los vídeos se re-encodaron a **16:9 (1280x720)** con estilo cinematográfico:
el clip original centrado a altura completa y, a los lados, una copia ampliada + difuminada
+ oscurecida del propio vídeo (blur-fill). El caption del menú ahora se despliega a todo el
ancho. También se actualizaron las copias de respaldo `assets/bg/esdeath-menu-*.mp4`.

- `assets/menu/menu-1.mp4` → 1280x720 (antes 452x640)
- `assets/menu/menu-2.mp4` → 1280x720 (antes 360x534)

## ❄️ Bienvenida con cámara lenta pro (`lib/welcomeCard.js`)
**Problema:** la vídeo-tarjeta de bienvenida se generaba con 12 fotogramas sueltos a 8 fps
(1.5 s de duración): se veía rápida, entrecortada y poco premium. Además el glifo `◆` de la
marca salía como cuadro tofu (Poppins no lo incluye) y los subtítulos/watermark incrustados
de los clips AMV aparecían dentro de la card.

**Solución — `buildWelcomeVideoCard()` reescrita:**
- **Cámara lenta real:** el vídeo de fondo se reproduce a ~0.57x (`setpts=1.75*PTS`),
  fluido a 24 fps y hasta 8 s por bucle (WhatsApp lo repite con `gifPlayback`).
- **Una sola pasada de ffmpeg:** `drawCard()` pinta una vez el overlay PNG transparente
  (nueva opción `transparentBase`) y ffmpeg compone el vídeo ralentizado debajo, en la misma
  posición que la tarjeta estática (face 0.5/0.35). Antes: 12 renders de canvas + 2 pasadas.
- **Recorte del 20% inferior de la fuente:** elimina la banda de subtítulos y el watermark
  de los clips AMV.
- **Grade sutil:** `eq=contrast=1.06:saturation=1.08` para que el vídeo no se vea lavado.
- **Velo extendido en modo vídeo:** llega opaco hasta el borde izquierdo del clip y funde
  ancho → sin "rectángulo pegado".
- **Esquinas redondeadas reales:** máscara `destination-out` del roundRect del marco; el
  vídeo nunca asoma fuera de la tarjeta.
- **Marca sin tofu:** los `◆` se dibujan ahora como rombos vectoriales.
- La frase inferior se subió 4 px para alejarla del borde.
- La tarjeta **estática** (`buildCard`) conserva su diseño original intacto (verificado
  píxel a píxel); solo hereda los rombos vectoriales y el ajuste de la frase.

Rendimiento: ~1-1.5 s por card y ~250-400 KB por MP4 (antes ~2-4 s y más pesado).
Requiere `ffmpeg` en PATH (ya era dependencia del proyecto; incluido en `nixpacks.toml`).

## 📸 Fix de `!ig` (`plugins/instagram.js`)
**Problema:** Alyacore (backend 1) devolvía a veces una URL falsa tipo
`https://snapsave.app&dl=1`; el plugin solo comprobaba que existiera un campo `url`, la
daba por buena y los backends 2 y 3 nunca se probaban → "⚠️ ERROR IG".

**Solución:**
- Nueva validación `isPlausibleMediaUrl()`: parseo con `new URL()` + lista de bloqueo
  (`snapsave.app`, `downloadgram.org`, `fastdl.app`, …) + rechazo de `.html/.php` y de
  dominios pelados.
- El filtro se aplica en todas las ramas de `normalizeIgItems` y también reconoce
  `data.file` (backend 3 OptiShield) → si un backend devuelve basura, se salta al siguiente.
- Extra: `!ig` citando un mensaje que contenga un enlace de Instagram ahora funciona
  (`extractQuotedIgLinks`).
- Verificado end-to-end con los backends reales (MP4 válido vía ES-DEATH.API).

## 📦 Notas de despliegue
1. Reemplaza el proyecto completo (o solo `lib/welcomeCard.js`, `plugins/instagram.js`
   y la carpeta `assets/menu/` + los 2 mp4 de `assets/bg/` si prefieres parche mínimo).
2. `npm install` y arrancar como siempre (`npm start`). No hay dependencias nuevas.
3. El case `ig` de `main.js` sigue comentado (~línea 14303); el plugin lo atiende.
4. `package.json` → **2.4.0**.
