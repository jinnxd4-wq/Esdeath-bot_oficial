// plugins/pinterest.js
// Comandos: !pinterest / !pin / !pint
//
// Dual mode: enlace de pin (descarga media) O búsqueda por texto.
// Backend principal: Alyacore → fallback Esdeath / OptiShield
const {
  buildUsageCard,
  buildErrorCard,
  toSansBold,
} = require("../lib/downloadCard");
const esdeath = require("../lib/esdeath");

const { fetchAlyacoreDl, BROWSER_UA } = require("../lib/alyacoreDl");
const MAX_RESULTS = 10;
const MIN_RESULTS = 1;
const DEFAULT_RESULTS = 5; // si no piden cantidad

/**
 * Extrae cantidad y query de textos tipo:
 *   "3 gatos", "gatos 3", "2 fotos de gatos", "gatos x5", "-n 4 sakura"
 * Devuelve { count, query }. count en [1, MAX_RESULTS].
 */
function parseCountQuery(text) {
  let t = String(text || "").trim();
  let count = null;

  // -n 3 / --count 3 / x3 al final o inicio
  let m = t.match(/(?:^|\s)(?:-n\s*|--count\s*|x)(\d{1,2})(?:\s|$)/i);
  if (m) {
    count = parseInt(m[1], 10);
    t = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim();
  }

  // "3 fotos de gatos" / "2 imagenes de X" (el número va con la palabra foto/imagen)
  if (count == null) {
    m = t.match(/^(\d{1,2})\s*(?:fotos?|imagen(?:es)?|imgs?|pics?|pictures?|pines?)\s+(?:de\s+|sobre\s+|con\s+)?(.+)$/i);
    if (m) {
      count = parseInt(m[1], 10);
      t = m[2].trim();
    }
  }

  // "dame 3 de gatos" ya no aplica aquí (solo args del comando)
  // Número al inicio: "3 gatos"
  if (count == null) {
    m = t.match(/^(\d{1,2})\s+(.+)$/);
    if (m && parseInt(m[1], 10) <= MAX_RESULTS) {
      count = parseInt(m[1], 10);
      t = m[2].trim();
    }
  }

  // v2.6.208 · El número AL FINAL ya no se toma como cantidad: "gta 5",
  // "goku ssj 4", "iphone 15" buscaban "gta"/"goku ssj"/"iphone". Para pedir
  // cantidad: número al inicio ("3 gatos") o "gatos x3" / "-n 3 gatos".

  if (count == null || Number.isNaN(count)) count = DEFAULT_RESULTS;
  count = Math.max(MIN_RESULTS, Math.min(MAX_RESULTS, count));
  return { count, query: t };
}

const PIN_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:pinterest\.com\/pin\/|pin\.it\/)[^\s]+/i;

function isPinterestUrl(text) {
  return PIN_URL_REGEX.test(String(text || "").trim());
}

async function fetchAlyacore(path, params = {}, timeoutMs = 45000) {
  const { data, json } = await fetchAlyacoreDl(path, params, { timeoutMs });
  return { data: data || json, raw: json };
}

/**
 * Descarga un pin individual por URL.
 * Devuelve { type: "image"|"video", url, title, author }
 * Nota: ES-DEATH.API expone búsqueda; la descarga por URL usa fallbacks.
 */
async function downloadPinByUrl(pinUrl) {
  // 1) ES-DEATH.API primero (v2.6.123)
  try {
    const r = await esdeath.pinterestPin(pinUrl);
    const mediaUrl = r?.image || r?.url || r?.hd || r?.video || r?.dl;
    if (mediaUrl) {
      const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(mediaUrl) || String(r?.type || "").toLowerCase() === "video";
      return {
        type: isVideo ? "video" : "image",
        url: mediaUrl,
        title: r?.title || null,
        author: r?.username || r?.author || null,
        source: "ES-DEATH.API",
      };
    }
  } catch (e) {
    console.warn("[pin] ES-DEATH.API:", e.message);
  }

  // 2) Alyacore (base propia con ALYACORE_BASE)
  try {
    const { data } = await fetchAlyacore("/dl/pinterestimg", { url: pinUrl });
    const mediaUrl =
      data?.dl || data?.hd || data?.url || data?.image || data?.video || data?.mini || data?.download;
    if (mediaUrl) {
      const typeHint = String(data?.type || "").toLowerCase();
      const isVideo =
        typeHint === "video" ||
        /\.(mp4|webm|mov)(\?|$)/i.test(mediaUrl) ||
        /video/i.test(String(data?.mime || ""));
      return {
        type: isVideo ? "video" : "image",
        url: mediaUrl,
        title: data?.title || null,
        author: data?.username || data?.author || data?.full_name || null,
        source: require("../lib/alyacoreDl").apiLabel(),
      };
    }
  } catch (e) {
    console.warn("[pin] Alyacore:", e.message);
  }

  // 2) OptiShield respaldo
  try {
    const { optiDownloadFirst } = require("../lib/optiDl");
    const hit = await optiDownloadFirst([
      { name: "pinterest-dl", params: { url: pinUrl } },
      { name: "pinterestdl", params: { url: pinUrl } },
    ]);
    const mediaUrl = hit.url;
    const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(mediaUrl) || /video/i.test(mediaUrl);
    return {
      type: isVideo ? "video" : "image",
      url: mediaUrl,
      title: hit.meta.title || null,
      author: hit.meta.author || null,
      source: hit.source || "OptiShield",
    };
  } catch (e) {
    console.warn("[pin] OptiShield:", e.message);
  }

  throw new Error("No se pudo descargar ese pin en ningún backend.");
}

/**
 * Búsqueda de pines por texto (multi-fuente, sin duplicados).
 * Devuelve array de { image, title, description, author, likes, created, link, source }
 */
function pinImageKey(url) {
  try {
    const u = String(url || "");
    // pinimg: /originals/xx/yy/zz/hash.ext → hash
    const m = u.match(/pinimg\.com\/(?:originals|736x|474x|236x)\/([a-z0-9/]+)\//i);
    if (m) return m[1].toLowerCase();
    // path sin query
    return u.split("?")[0].replace(/\/\d+x\//, "/").toLowerCase();
  } catch {
    return String(url || "");
  }
}

function dedupePins(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    if (!it?.image || !/^https?:\/\//i.test(it.image)) continue;
    const key = pinImageKey(it.image);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

async function bingImageSearch(query, limit = 20) {
  const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";
  const q = String(query || "").trim();
  if (!q) return [];
  const urls = [
    "https://www.bing.com/images/search?q=" + encodeURIComponent(q) + "&form=HDRSC2&first=1&count=35",
    "https://www.bing.com/images/search?q=" + encodeURIComponent(q + " site:pinterest.com") + "&form=HDRSC2&first=1",
  ];
  const out = [];
  const seen = new Set();
  const push = (u, source) => {
    if (!u || !/^https?:\/\//i.test(u)) return;
    u = String(u).replace(/&quot;.*/i, "").replace(/\\u002f/g, "/").split("&")[0];
    if (!/\.(jpe?g|png|webp)(\?|$)/i.test(u) && !/pinimg\.com/i.test(u)) return;
    const key = pinImageKey(u);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ image: u, title: q, link: null, source });
  };
  for (const url of urls) {
    if (out.length >= limit) break;
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "text/html", "accept-language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      // v2.6.208 · Antes se raspaba CUALQUIER i.pinimg.com del HTML (miniaturas
      // de sugerencias/relacionados que no tienen nada que ver con la
      // búsqueda) y encima se ordenaban primero. Ahora solo las URLs de
      // resultado reales de Bing (mediaurl / murl).
      {
        for (const m of html.matchAll(/mediaurl=([^&]+)/g)) {
          try {
            push(decodeURIComponent(m[1]), "Bing");
          } catch {}
          if (out.length >= limit) break;
        }
      }
      // murl entity
      if (out.length < Math.min(6, limit)) {
        for (const m of html.matchAll(/murl&quot;:&quot;(https:\/\/[^&]+)/g)) {
          try {
            push(decodeURIComponent(m[1].replace(/&quot.*/, "")), "Bing");
          } catch {}
          if (out.length >= limit) break;
        }
      }
    } catch (e) {
      console.warn("[pin search] Bing:", e.message);
    }
  }
  return out;
}

async function searchPinterest(query) {
  const q = String(query || "").trim();
  if (!q) return [];

  const normalize = (items, source) =>
    (Array.isArray(items) ? items : [])
      .map((it) => ({
        source: source || it.source || "Pinterest",
        image: it.image || it.image_small || it.hd || it.url || it.dl || it.mini,
        title: it.title && it.title !== "-" ? it.title : null,
        description: it.description || it.desc || null,
        author: it.full_name || it.username || it.author || null,
        likes: it.likes || it.like || null,
        created: it.created || it.date || null,
        link: it.link || (it.id ? `https://www.pinterest.com/pin/${it.id}/` : null),
      }))
      .filter((x) => x.image && /^https?:\/\//i.test(x.image));

  // v2.6.208 · Orden por relevancia real: primero los resultados de la
  // búsqueda de Pinterest (ES-DEATH.API → su API interna), y Bing solo
  // rellena si faltan. Antes se mezclaban las 3 fuentes y se ordenaba
  // "pinimg primero", así que imágenes sueltas de Bing quedaban delante
  // de los pines que de verdad coincidían con lo pedido.
  const alyBase = String(process.env.ALYACORE_BASE || "");
  const alyIsAltare = /altare\.global/i.test(alyBase) || !alyBase;
  const bingP = bingImageSearch(q, 24).catch(() => []);
  const apiP = (async () => {
    try {
      return normalize(await esdeath.pinterestSearch(q), "ES-DEATH.API");
    } catch (e) {
      console.warn("[pin search] Esdeath:", e.message);
      return [];
    }
  })();
  const alyP = alyIsAltare
    ? Promise.resolve([]) // misma API que ES-DEATH: no repetir la petición
    : (async () => {
        try {
          const { data } = await fetchAlyacore("/search/pinterest", { query: q });
          const items = Array.isArray(data) ? data : data?.items || data?.result || data?.results || [];
          return normalize(items, require("../lib/alyacoreDl").apiLabel());
        } catch (e) {
          console.warn("[pin search] Alyacore:", e.message);
          return [];
        }
      })();
  const [api, aly] = await Promise.all([apiP, alyP]);
  let merged = dedupePins([...api, ...aly]);
  if (merged.length < 12) merged = dedupePins([...merged, ...(await bingP)]);
  return merged;
}

function buildSearchCaption(item, query, index, total) {
  const parts = [
    `ꕥ ꨩ *Pinterest Search* ── \`${query}\``,
    `┊ ${index + 1}/${total}`,
  ];
  if (item.title) parts.push(`𖣣 ✿ *Título ›* ${item.title}`);
  if (item.description) {
    const desc =
      item.description.length > 120
        ? item.description.slice(0, 117) + "…"
        : item.description;
    parts.push(`𖣣 ❀ *Descripción ›* ${desc}`);
  }
  if (item.author) parts.push(`𖣣 ❑ *Autor ›* ${item.author}`);
  if (item.likes) parts.push(`𖣣 ♡ *Likes ›* ${Number(item.likes).toLocaleString("es-ES")}`);
  if (item.created) parts.push(`𖣣 ✤ *Publicado ›* ${item.created}`);
  if (item.link) parts.push(`𖣣 🔗 ${item.link}`);
  parts.push(`⚡ vía *${item.source || "ES-DEATH.API"}*`);
  return parts.join("\n");
}

function buildPinCaption(media, originalUrl) {
  const parts = [`🌸 *Pinterest Pin*`];
  if (media.title) parts.push(`📌 *Título ›* ${media.title}`);
  if (media.author) parts.push(`👤 *Autor ›* ${media.author}`);
  parts.push(`🔗 ${originalUrl}`);
  if (media.source) parts.push(`⚡ vía *${media.source}*`);
  return parts.join("\n");
}

module.exports = {
  name: ["pinterest", "pin", "pint"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const rawText = args.join(" ").trim();

    if (!rawText) {
      return reply({
        text:
          `┊ ❄️ ⌈ ${toSansBold("PINTEREST")} ⌋\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `┊ Ingresa un *término* de búsqueda o un *enlace* de Pinterest.\n` +
          `┊ ✎ Uso:\n` +
          `┊   \`${usedPrefix}${command} aesthetic room\`\n` +
          `┊   \`${usedPrefix}${command} 3 gatos\`  (cantidad 1-${MAX_RESULTS})\n` +
          `┊   \`${usedPrefix}${command} https://pin.it/...\``,
      });
    }

    if (react) await react("🔍");

    try {
      // ── Modo URL: descargar el pin ──────────────────────────────────────
      if (isPinterestUrl(rawText)) {
        const media = await downloadPinByUrl(rawText);
        const caption = buildPinCaption(media, rawText);

        if (media.type === "video") {
          await sock.sendMessage(
            from,
            {
              video: { url: media.url },
              caption,
              mimetype: "video/mp4",
            },
            { quoted: msg }
          );
        } else {
          await sock.sendMessage(
            from,
            { image: { url: media.url }, caption },
            { quoted: msg }
          );
        }

        if (react) await react("✅");
        return;
      }

      // ── Modo búsqueda ───────────────────────────────────────────────────
      // NO mandamos "Buscando..." como mensaje aparte: si algo falla después,
      // quedan globos de "Esperando mensaje" en el chat. Solo reacción 🔍.
      const { count: wantCount, query: text } = parseCountQuery(rawText);
      if (!text) {
        if (react) await react("❌");
        return reply({
          text: `┊ Indica qué buscar. Ej: \`${usedPrefix}${command} 3 gatos\``,
        });
      }
      const results = await searchPinterest(text);
      if (!results.length) {
        if (react) await react("❌");
        return reply({
          text: `❌ No se encontraron resultados para *${text}*\nIntenta con otro término o en inglés.`,
        });
      }

      // Sobremuestreo: si alguna URL falla al bajar, seguimos hasta wantCount
      const pool = results.slice(0, Math.min(results.length, Math.max(wantCount * 3, wantCount + 6)));

      const { getBuffer } = require("../lib/getBuffer");
      const downloaded = [];
      const seenBuf = new Set();
      for (let i = 0; i < pool.length && downloaded.length < wantCount; i++) {
        const item = pool[i];
        try {
          const buf = await getBuffer(item.image, { timeoutMs: 20000 });
          if (!buf || buf.length < 800) continue;
          // Evitar fotos idénticas (mismo tamaño + cabecera)
          const sig = `${buf.length}:${buf[0]}:${buf[10]}:${buf[20]}`;
          if (seenBuf.has(sig)) continue;
          seenBuf.add(sig);
          downloaded.push({ item, buffer: buf });
        } catch (e) {
          console.warn(
            `[pinterest] no se pudo bajar item ${i + 1}:`,
            e?.message || e
          );
        }
      }

      if (!downloaded.length) {
        if (react) await react("❌");
        return reply({
          text: "❌ Encontré resultados pero no pude descargar ninguna imagen. Intenta de nuevo.",
        });
      }

      const albumCaption = [
        `ꕥ ꨩ *Pinterest Search* ── \`${text}\``,
        `┊ ${downloaded.length} resultado${downloaded.length === 1 ? "" : "s"}`,
      ].join("\n");

      // 1 imagen → mensaje simple
      if (downloaded.length === 1) {
        await sock.sendMessage(
          from,
          {
            image: downloaded[0].buffer,
            caption: buildSearchCaption(downloaded[0].item, text, 0, 1),
          },
          { quoted: msg }
        );
        if (react) await react("✅");
        return;
      }

      // 2+ → álbum nativo con buffers (no URLs remotas)
      const albumItems = downloaded.map((d, i) => ({
        image: d.buffer,
        // Caption SOLO en la primera. Poner caption en las demás puede
        // romper el armado del álbum en algunos clientes.
        caption: i === 0 ? albumCaption : undefined,
      }));

      try {
        // v2.6.89 · Con @itsliaaa/baileys el álbum es UN solo sendMessage:
        //   sock.sendMessage(jid, { album: [ {image, caption}, ... ] })
        // y la librería manda el contenedor + cada foto asociada.
        // Si esta versión no entiende esa forma (TypeError, aún no se envió
        // nada) se usa el flujo del Baileys oficial: contenedor albumMessage
        // y cada item con albumParentKey. Cualquier otro error cae a envío
        // individual (más abajo) sin duplicar fotos.
        try {
          await sock.sendMessage(from, { album: albumItems }, { quoted: msg });
        } catch (forkErr) {
          if (!(forkErr instanceof TypeError)) throw forkErr;
          const container = await sock.sendMessage(
            from,
            { album: { expectedImageCount: albumItems.length, expectedVideoCount: 0 } },
            { quoted: msg }
          );
          for (const item of albumItems) {
            await sock.sendMessage(from, { ...item, albumParentKey: container.key });
            await new Promise((r) => setTimeout(r, 1200));
          }
        }
      } catch (albumErr) {
        console.warn(
          "[pinterest] Falló envío como álbum, enviando individualmente:",
          albumErr?.message || albumErr
        );
        let enviadas = 0;
        for (let i = 0; i < downloaded.length; i++) {
          try {
            const { item, buffer } = downloaded[i];
            await sock.sendMessage(
              from,
              {
                image: buffer,
                caption:
                  i === 0
                    ? buildSearchCaption(item, text, i, downloaded.length)
                    : `┊ ${i + 1}/${downloaded.length}${item.title ? ` · ${item.title}` : ""}`,
              },
              i === 0 ? { quoted: msg } : {}
            );
            enviadas++;
          } catch (e) {
            console.error(`[pinterest] error enviando item ${i}:`, e?.message || e);
          }
        }
        if (enviadas === 0) {
          if (react) await react("❌");
          return reply({ text: "❌ No pude enviar ninguna imagen. Intenta de nuevo." });
        }
      }

      if (react) await react("✅");
    } catch (error) {
      console.error(`Error en el comando ${command}:`, error);
      if (react) await react("❌");
      await reply({
        text:
          `┊ ⚠️ ⌈ ${toSansBold("ERROR PINTEREST")} ⌋\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `┊ ${String(error.message || error).slice(0, 300)}`,
      });
    }
  },
};
