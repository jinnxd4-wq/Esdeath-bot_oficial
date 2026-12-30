# Esdeath v2.6.67 — La búsqueda ya no depende del scrape frágil

Fecha: 2026-12-01 · Base: 2.6.66

## El fallo (capturas 18:41, bot en 2.6.66)

- `!play montagem xonada` y `!play rave phonk` → «FALLÓ LA DESCARGA / HTTP 502».
- `!MP4 rave phonk` → «Parse Error: Header overflow» con un volcado JSON de la petición.

## Causa raíz (confirmada en el código)

1. **La búsqueda moría antes de descargar.** `resolveVideoInfo` en
   `plugins/play.js` buscaba con yt-search (scrape a
   youtube.com/results). Desde la IP del servidor, YouTube responde
   con cabeceras que superan el límite de 16 KB del parser HTTP de
   Node → `HPE_HEADER_OVERFLOW`. El único respaldo era
   `salyaSearchYoutube`, y el host de Salya está caído (502): el
   error que llegaba a la tarjeta era ese «HTTP 502» pelado. Las
   APIs de descarga ni se intentaban.
2. **Incluso con URL directa se scrapeaba dos veces** (lookup por
   ID + búsqueda por URL) y podía morir igual en Salya.
3. **!mp4 no tenía respaldo de búsqueda**: el error crudo de
   yt-search (con el JSON de la petición: protocol/host/path) se
   imprimía tal cual en la tarjeta.

## Arreglo

- **Nuevo `lib/ytSearch.js`** — búsqueda unificada para !play, !mp4
  y !ytsearch:
  - **Bypass por URL**: si pegas un enlace de YouTube no se busca
    nada; la URL canónica basta para las APIs de descarga. El
    título/canal/miniatura se enriquecen con oEmbed (best-effort,
    4 s, nunca bloquea ni lanza).
  - **Búsqueda por texto API-primaria** con cobertura (hedge):
    Alyacore `/search/yt` → Esdeath `/api/youtube/search` (POST) →
    scrape endurecido → Evogb → Salya → OptiShield `ytsearch`
    (tope 15 s: en vivo tardó 158 s). Gana la primera fuente con
    resultados usables; todas devuelven el mismo formato
    (id/título/canal/duración/vistas/miniatura).
  - **Scrape endurecido** como respaldo: `https.get` con
    `maxHeaderSize` 128 KB (sube el límite de 16 KB desde código,
    sin flags de arranque), cabeceras de navegador y cookie
    CONSENT/SOCS para evitar la cadena de consentimiento; parsea
    `ytInitialData` buscando `videoRenderer` sin rutas fijas.
  - Si todo cae, el error dice que **falló la búsqueda** y resume
    por fuente; nunca un 502 pelado.
- **Errores saneados** (`sanitizeErrorText` en `lib/downloadCard.js`):
  fuera volcados JSON, URLs con query, tokens largos y ANSI de las
  tarjetas; «Header overflow» se traduce a texto claro. También:
  `getBuffer` ya no mete la URL en el error, `alyacoreDl` etiqueta
  las keys como `key#1` (antes imprimía 12 caracteres de la clave),
  `optiDl` sin JSON en el error, !mp4 resume fallos por fuente con
  `summarizeFailures`, !ytsearch sanea su mensaje.
- **Cadena de video**: Alyacore reordenado por fiabilidad medida
  (ytmp4v2 → ytmp4 → ytmp4v3 → ytdlpmp4).
- **Timeout Stellar/Evogb 35 s → 60 s**: en vivo el audio de Evogb
  tardó >40 s en dar link; con 35 s moría siempre.

## Estado de APIs (verificado en vivo 2026-12-01 ~18:47, link + descarga real)

### Búsqueda

| Proveedor | Estado | Nota |
|---|---|---|
| Alyacore /search/yt | ✅ OK (~2,3 s) | Primaria. Campos: autor/banner |
| Esdeath /api/youtube/search | ✅ OK (POST) | El GET devuelve vacío; se usa POST |
| Scrape endurecido | ✅ OK desde IP limpia | maxHeaderSize 128 KB + CONSENT |
| Evogb /search/yt | ❌ Falla del proveedor | «Hubo un problema al procesar la búsqueda» |
| Salya /search_youtube | ❌ HTTP 502 | Host caído |
| OptiShield ytsearch | ⚠️ OK pero 158 s | Último recurso con tope 15 s |

### Audio (!play)

| Proveedor | Estado |
|---|---|
| Esdeath | ✅ OK (mp3, link ~1 s) |
| Alyacore ytmp3 | ✅ OK (mp3) |
| Alyacore ytmp3v2 / ytdlpmp3 | ⚠️ Proveedor («sin info» / «recargar página»); la 2ª key no está registrada en estos endpoints |
| OptiShield youtube-o / youtubedl | ✅ OK (m4a / mp3) |
| Evogb /dl/ytmp3 | ⚠️ OK pero lento (>40 s; timeout subido a 60 s) |
| Salya | ❌ HTTP 502 (host caído) |

### Video (!mp4)

| Proveedor | Estado |
|---|---|
| Esdeath | ✅ OK (fallo transitorio de sus scrapers en una sonda; reintento OK) |
| Alyacore ytmp4v2 / ytmp4 | ✅ OK (mp4) |
| Alyacore ytmp4v3 / ytdlpmp4 | ⚠️ Proveedor (conversión / recargar página) |
| OptiShield youtube-o / youtubedl | ✅ OK (mp4) |
| Evogb /dl/ytmp4 | ✅ OK (~24 s) |
| Salya | ❌ HTTP 502 (host caído) |

**¿APIs nuevas? No.** Las descargas funcionan con las APIs actuales;
el fallo era la búsqueda. Salya sigue caída (falla rápido y la
cadena lo degrada solo) y una key de Alyacore no está registrada en
los endpoints `dl` secundarios (la principal sí): si algún día
quieres, revisa esa key en tu panel de Alyacore.

## Prueba en vivo (flujo real con sock falso, APIs reales)

| Caso | Resultado | Fuente | Tamaño | Tiempo |
|---|---|---|---|---|
| `!play rave phonk` | ✅ Audio enviado | Esdeath (búsqueda: Alyacore) | 3,62 MB mp3 | 6,2 s |
| `!play <URL>` con scrape caído | ✅ Audio enviado | Esdeath (bypass URL) | 2,96 MB mp3 | 3,2 s |
| `!mp4 rave phonk` | ✅ Video enviado | Esdeath (búsqueda: Alyacore) | mp4 (ftyp:isom) | 1,9 s |

## Tests

- Nuevo `tests/search67.test.js`: **72/72** (normalización por
  proveedor, parser de scrape, headers enormes con servidor local,
  bypass URL, error claro si todo cae, saneado, flujo plugin con
  sock falso).
- `test:plus` y `test:ai` en verde (también desde el zip extraído).

## Despliegue y prueba

1. Sube el zip y reinicia el bot (archivo de inicio: `index.js`).
2. `!version` → debe decir **2.6.67**.
3. `!play rave phonk` → debe sonar (en consola: `[play] búsqueda
   fuente=...` y `[play] OK ... fuente=...`).
4. `!mp4 rave phonk` → debe llegar el video.
5. Prueba también pegando un enlace directo de YouTube en `!play`.
6. Si algo falla, manda las líneas `[play]` / `[mp4]` de la consola:
   ahora el error dice qué fuente falló y por qué.
