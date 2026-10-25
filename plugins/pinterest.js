// plugins/pinterest.js
// Comandos: !pinterest / !pin / !pint
//
// Dual mode: enlace de pin (descarga media) O búsqueda por texto.
// Backend principal: ES-DEATH.API (https://apiowo.vercel.app)
//   - GET/POST /api/pinterest  → búsqueda por texto
// Fallback: Alyacore / OptiShield
const {
  buildUsageCard,
  buildErrorCard,
  toSansBold,
} = require("../lib/downloadCard");
const esdeath = require("../lib/esdeath");

const API_KEY = "";
const API_BASE = "https://api.alyacore.xyz";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MAX_RESULTS = 10;

const PIN_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:pinterest\.com\/pin\/|pin\.it\/)[^\s]+/i;

function isPinterestUrl(text) {
  return PIN_URL_REGEX.test(String(text || "").trim());
}

async function fetchAlyacore(path, params = {}, timeoutMs = 45000) {
  const qs = new URLSearchParams({ key: API_KEY, ...params });
  const apiUrl = `${API_BASE}${path}?${qs.toString()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl, {
      headers: { accept: "application/json", "user-agent": BROWSER_UA },
      signal: ctrl.signal,
    });
    const raw = await res.text();
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new Error(
        `Respuesta no-JSON de alyacore (${path}): ${raw.slice(0, 200)}`
      );
    }
    if (!res.ok || json?.status === false) {
      throw new Error(
        json?.message ||
          `alyacore (${path}) HTTP ${res.status}: ${raw.slice(0, 200)}`
      );
    }
    return { data: json.data || json.result || json, raw: json };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Descarga un pin individual por URL.
 * Devuelve { type: "image"|"video", url, title, author }
 * Nota: ES-DEATH.API expone búsqueda; la descarga por URL usa fallbacks.
 */
async function downloadPinByUrl(pinUrl) {
  // 1) Alyacore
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
    };
  } catch (e) {
    console.warn("[pin] OptiShield:", e.message);
  }

  throw new Error("No se pudo descargar ese pin en ningún backend.");
}

/**
 * Búsqueda de pines por texto.
 * Devuelve array de { image, title, description, author, likes, created, link }
 */
async function searchPinterest(query) {
  // 1) ES-DEATH.API (principal)
  try {
    const items = await esdeath.pinterestSearch(query);
    if (Array.isArray(items) && items.length) {
      return items
        .map((it) => ({
          image: it.image || it.image_small || it.hd || it.url || it.dl || it.mini,
          title: it.title && it.title !== "-" ? it.title : null,
          description: it.description || it.desc || null,
          author: it.full_name || it.username || it.author || null,
          likes: it.likes || it.like || null,
          created: it.created || it.date || null,
          link:
            it.link ||
            (it.id ? `https://www.pinterest.com/pin/${it.id}/` : null),
        }))
        .filter((x) => x.image);
    }
  } catch (e) {
    console.warn("[pin search] Esdeath:", e.message);
  }

  // 2) Alyacore fallback
  try {
    const { data } = await fetchAlyacore("/search/pinterest", { query });
    const items = Array.isArray(data)
      ? data
      : data?.items || data?.result || data?.results || [];

    if (Array.isArray(items) && items.length) {
      return items
        .map((it) => ({
          image: it.hd || it.image || it.mini || it.url || it.dl,
          title: it.title && it.title !== "-" ? it.title : null,
          description: it.description || it.desc || null,
          author: it.full_name || it.username || it.author || null,
          likes: it.likes || it.like || null,
          created: it.created || it.date || null,
          link:
            it.link ||
            (it.id ? `https://www.pinterest.com/pin/${it.id}/` : null),
        }))
        .filter((x) => x.image);
    }
  } catch (e) {
    console.warn("[pin search] Alyacore:", e.message);
  }

  return [];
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
  return parts.join("\n");
}

function buildPinCaption(media, originalUrl) {
  const parts = [`🌸 *Pinterest Pin*`];
  if (media.title) parts.push(`📌 *Título ›* ${media.title}`);
  if (media.author) parts.push(`👤 *Autor ›* ${media.author}`);
  parts.push(`🔗 ${originalUrl}`);
  return parts.join("\n");
}

module.exports = {
  name: ["pinterest", "pin", "pint"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const text = args.join(" ").trim();

    if (!text) {
      return reply({
        text:
          `┊ ❄️ ⌈ ${toSansBold("PINTEREST")} ⌋\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `┊ Ingresa un *término* de búsqueda o un *enlace* de Pinterest.\n` +
          `┊ ✎ Uso:\n` +
          `┊   \`${usedPrefix}${command} aesthetic room\`\n` +
          `┊   \`${usedPrefix}${command} https://pin.it/...\``,
      });
    }

    if (react) await react("🔍");

    try {
      // ── Modo URL: descargar el pin ──────────────────────────────────────
      if (isPinterestUrl(text)) {
        const media = await downloadPinByUrl(text);
        const caption = buildPinCaption(media, text);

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
      await reply({ text: `🔍 Buscando *"${text}"* en Pinterest...` });

      const results = await searchPinterest(text);
      if (!results.length) {
        if (react) await react("❌");
        return reply({
          text: `❌ No se encontraron resultados para *${text}*\nIntenta con otro término o en inglés.`,
        });
      }

      const selected = results.slice(0, MAX_RESULTS);
      let enviadas = 0;

      for (let i = 0; i < selected.length; i++) {
        try {
          const item = selected[i];
          const caption = buildSearchCaption(item, text, i, selected.length);
          await sock.sendMessage(
            from,
            {
              image: { url: item.image },
              // Solo el primero lleva quoted + caption completo;
              // el resto solo caption corto para no spamear.
              caption: i === 0 ? caption : `┊ ${i + 1}/${selected.length}${item.title ? ` · ${item.title}` : ""}`,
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
