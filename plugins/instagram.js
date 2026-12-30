// plugins/instagram.js
// !ig / !instagram / !reel
//
// Estilo Esdeath + fallback Esdeath API + normalización de video
//
// FIX (2026-11-22): Alyacore empezó a devolver un placeholder ROTO en
// "dl" (p.ej. "https://snapsave.app&dl=1") para reels nuevos. Esa URL ni
// siquiera parsea como URL válida, pero como existía, fetchIg la daba por
// buena → el bot intentaba enviarla, fallaba, y NUNCA probaba los backends
// 2 (ES-DEATH.API) y 3 (OptiShield), que sí funcionan. Resultado: el
// usuario veía "ERROR IG · No se pudieron procesar los enlaces".
// Solución: validar cada URL antes de aceptarla (isPlausibleMediaUrl) y
// reconocer la clave "file" que usa OptiShield. Además, ahora !ig sin
// args pero RESPONDIENDO (citando) un mensaje con enlace de IG lo procesa.
const esdeath = require("../lib/esdeath");
const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
const { getBuffer } = require("../lib/getBuffer");
const {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
  buildPlatformCaption,
} = require("../lib/downloadCard");

const IG_REGEX = /instagram\.com\/(p|reel|share|tv)\//i;

// ── FIX: hosts que sirven una PÁGINA de descargas, no el archivo ──────────
// (si Alyacore devuelve la home de snapsave/downloadgram como "dl", es un
// placeholder inútil: enviar eso a WhatsApp siempre falla)
const FAKE_MEDIA_HOSTS = new Set([
  "snapsave.app",
  "www.snapsave.app",
  "snapsave.io",
  "www.snapsave.io",
  "downloadgram.org",
  "www.downloadgram.org",
  "fastdl.app",
  "www.fastdl.app",
  "saveinsta.app",
  "www.saveinsta.app",
  "igram.world",
  "igram.io",
  "www.igram.io",
  "instasave.pro",
  "www.instasave.pro",
]);

/**
 * FIX: ¿parece una URL de media descargable?
 * Rechaza placeholders rotos como "https://snapsave.app&dl=1" (new URL
 * lanza porque el hostname contiene "&"), homes de sitios de descargas
 * y rutas .html/.php. Acepta CDNs reales con querystring de token
 * (p.ej. "https://cdn.downloadgram.org/?token=eyJ...").
 */
function isPlausibleMediaUrl(u) {
  if (typeof u !== "string" || !u.trim()) return false;
  let parsed;
  try {
    parsed = new URL(u.trim());
  } catch {
    return false; // "https://snapsave.app&dl=1" → Invalid URL
  }
  if (!/^https?:$/.test(parsed.protocol)) return false;
  const host = parsed.hostname.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host)) return false; // hostname con caracteres raros
  if (FAKE_MEDIA_HOSTS.has(host)) return false; // home de sitio de descargas
  if (/\.(html?|php|aspx?)(\?|$)/i.test(parsed.pathname)) return false; // página web
  // Un archivo tiene path o query; un dominio pelado ("https://host/") no
  if (parsed.pathname === "/" && !parsed.search) return false;
  return true;
}

function normalizeIgItems(data) {
  if (Array.isArray(data?.download)) {
    return data.download
      .map((m) => ({
        url: m.url || m.dl || m.link || m.file,
        type: m.type === "video" || /\.mp4/i.test(m.url || m.file || "") ? "video" : "image",
      }))
      .filter((x) => isPlausibleMediaUrl(x.url)); // FIX: validar
  }
  if (Array.isArray(data?.urls)) {
    return data.urls
      .map((u) => ({
        url: u,
        type: /\.mp4/i.test(u) ? "video" : "image",
      }))
      .filter((x) => isPlausibleMediaUrl(x.url)); // FIX: validar
  }
  if (Array.isArray(data?.images)) {
    return data.images
      .map((u) => ({ url: u, type: "image" }))
      .filter((x) => isPlausibleMediaUrl(x.url)); // FIX: validar
  }
  if (Array.isArray(data)) {
    return data
      .map((m) => ({
        url: pickDlUrl(m) || m.url || m.file,
        type: m.type === "video" || /\.mp4/i.test(m.url || m.dl || m.file || "") ? "video" : "image",
      }))
      .filter((x) => isPlausibleMediaUrl(x.url)); // FIX: validar
  }
  const single =
    pickDlUrl(data) ||
    data?.url ||
    data?.downloadUrl ||
    data?.download_url ||
    data?.dl ||
    data?.file || // FIX: OptiShield devuelve la media en "file"
    data?.link;
  if (isPlausibleMediaUrl(single)) {
    const isVid =
      data?.type === "video" || /\.mp4/i.test(single) || Boolean(data?.video);
    return [{ url: single, type: isVid ? "video" : "image" }];
  }
  return [];
}

async function fetchIg(url) {
  // 1) ES-DEATH.API primero (v2.6.122)
  try {
    const res = await esdeath.instagramDownload(url);
    const items = normalizeIgItems(res);
    if (items.length) {
      return { items, title: res.title || null, source: "ES-DEATH.API" };
    }
    throw new Error("ES-DEATH sin media");
  } catch (e) {
    console.warn(`[ig] ES-DEATH.API:`, e.message);
  }

  // 2) Alyacore (respaldo; con ALYACORE_BASE propio también es ES-DEATH.API)
  try {
    const { data, raw, via } = await fetchAlyacoreDl("/dl/instagram", { url });
    const items = normalizeIgItems(data);
    if (items.length) {
      return { items, title: data?.title || null, source: via || require("../lib/alyacoreDl").apiLabel() };
    }
    throw new Error(`Sin media. ${String(raw).slice(0, 150)}`);
  } catch (e) {
    console.warn(`[ig] Alyacore:`, e.message);
  }

  // 3) OptiShield respaldo
  try {
    const { pickMediaUrl, pickMeta } = require("../lib/optiDl");
    const { getOptiShield } = require("../lib/optishield");
    const api = await getOptiShield();
    for (const name of ["instagram-o", "igdl", "instashadow"]) {
      try {
        const out = await api.scraper(name, { url });
        const data = out?.result?.result || out?.result || out?.data || out;
        let items = normalizeIgItems(data);
        if (!items.length) {
          const single = pickMediaUrl(out);
          if (single && isPlausibleMediaUrl(single)) {
            items = [{
              url: single,
              type: /\.mp4|video/i.test(single) || data?.type === "video" ? "video" : "image",
            }];
          }
        }
        if (!items.length && Array.isArray(data?.files)) {
          items = data.files
            .map((f) => ({
              url: typeof f === "string" ? f : f.url || f.file,
              type: (typeof f === "object" && f.type === "video") || /\.mp4/i.test(f?.url || f?.file || f || "")
                ? "video"
                : "image",
            }))
            .filter((x) => isPlausibleMediaUrl(x.url));
        }
        if (items.length) {
          const meta = pickMeta(out);
          return { items, title: meta.title, source: `OptiShield (${name})` };
        }
      } catch (e) {
        console.warn(`[ig] OptiShield ${name}:`, e.message);
      }
    }
  } catch (e) {
    console.warn(`[ig] OptiShield:`, e.message);
  }

  throw new Error("Sin media de Instagram en ningún backend.");
}

/** Enlaces de IG dentro del mensaje citado (responder al reel con "!ig") */
function extractQuotedIgLinks(msg) {
  const q = msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!q) return [];
  const qText = String(
    q.conversation ||
      q.extendedTextMessage?.text ||
      q.imageMessage?.caption ||
      q.videoMessage?.caption ||
      ""
  );
  return (qText.match(/https?:\/\/[^\s]+/gi) || []).filter((a) =>
    IG_REGEX.test(a)
  );
}


module.exports = {
  name: ["ig", "instagram", "reel"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    // Enlaces desde los args…
    let urls = args.filter((a) => IG_REGEX.test(a) || /instagram\.com|instagr\.am/i.test(a));

    // …o desde el mensaje citado (FIX: responder al reel con "!ig" a secas)
    if (!urls.length) {
      urls = extractQuotedIgLinks(msg);
    }

    if (!urls.length) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("INSTAGRAM")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa uno o varios enlaces de Instagram\n` +
          `┊ o responde a un mensaje que contenga uno.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} <link> [link2...]\`\n` +
          FRAME_BOTTOM,
      });
    }

    if (react) await react("⏳");

    try {
      let enviados = 0;
      for (const url of urls.slice(0, 8)) {
        try {
          const { items, title, source } = await fetchIg(url);
          console.log(`[ig] fuente: ${source} → ${items.length} items`);

          const caption =
            enviados === 0
              ? buildPlatformCaption("INSTAGRAM", {
                  title: title || "Instagram Download",
                  source,
                })
              : undefined;

          for (const item of items.slice(0, 10)) {
            try {
              if (item.type === "video") {
                const buffer = await downloadAndNormalizeVideo(
                  item.url,
                  "https://www.instagram.com/"
                );
                if (!buffer || buffer.length < 5000) throw new Error("video vacío");
                await sock.sendMessage(
                  from,
                  {
                    video: buffer,
                    caption: enviados === 0 ? caption : undefined,
                    mimetype: "video/mp4",
                    fileName: "instagram.mp4",
                  },
                  { quoted: msg }
                );
              } else {
                // Imagen: preferir buffer para evitar "contenido no disponible"
                let imgPayload = { url: item.url };
                try {
                  const buf = await getBuffer(item.url, { timeoutMs: 45_000 });
                  if (buf && buf.length > 500) imgPayload = buf;
                } catch (_) {}
                await sock.sendMessage(
                  from,
                  {
                    image: imgPayload,
                    caption: enviados === 0 ? caption : undefined,
                  },
                  { quoted: msg }
                );
              }
              enviados++;
            } catch (e) {
              console.error(`[ig] item error:`, e?.message || e);
            }
          }
        } catch (e) {
          console.error(`[ig] error con ${url}:`, e?.message || e);
        }
      }

      if (!enviados) {
        if (react) await react("❌");
        return reply({
          text:
            `${FRAME_TOP}\n` +
            `┊ ⚠️ ⌈ ${toSansBold("ERROR IG")} ⌋\n` +
            `${DIVIDER}\n` +
            `┊ No se pudieron procesar los enlaces.\n` +
            FRAME_BOTTOM,
        });
      }
      if (react) await react("✅");
    } catch (error) {
      console.error("Error en ig:", error);
      if (react) await react("❌");
      await reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ⚠️ ⌈ ${toSansBold("ERROR IG")} ⌋\n` +
          `${DIVIDER}\n` +
          `┊ ${String(error.message).slice(0, 250)}\n` +
          FRAME_BOTTOM,
      });
    }
  },
};
