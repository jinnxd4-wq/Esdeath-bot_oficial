// plugins/instagram.js
// !ig / !instagram / !reel
//
// Estilo Esdeath + fallback Esdeath API + normalización de video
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

function normalizeIgItems(data) {
  if (Array.isArray(data?.download)) {
    return data.download
      .map((m) => ({
        url: m.url || m.dl || m.link,
        type: m.type === "video" || /\.mp4/i.test(m.url || "") ? "video" : "image",
      }))
      .filter((x) => x.url);
  }
  if (Array.isArray(data?.urls)) {
    return data.urls.map((u) => ({
      url: u,
      type: /\.mp4/i.test(u) ? "video" : "image",
    }));
  }
  if (Array.isArray(data?.images)) {
    return data.images.map((u) => ({ url: u, type: "image" }));
  }
  if (Array.isArray(data)) {
    return data
      .map((m) => ({
        url: pickDlUrl(m) || m.url,
        type: m.type === "video" || /\.mp4/i.test(m.url || m.dl || "") ? "video" : "image",
      }))
      .filter((x) => x.url);
  }
  const single =
    pickDlUrl(data) ||
    data?.url ||
    data?.downloadUrl ||
    data?.download_url ||
    data?.dl ||
    data?.link;
  if (single) {
    const isVid =
      data?.type === "video" || /\.mp4/i.test(single) || Boolean(data?.video);
    return [{ url: single, type: isVid ? "video" : "image" }];
  }
  return [];
}

async function fetchIg(url) {
  // 1) ES-DEATH.API (principal)
  try {
    const res = await esdeath.instagramDownload(url);
    const items = normalizeIgItems(res);
    if (items.length) {
      return { items, title: res.title || null, source: "Esdeath" };
    }
  } catch (e) {
    console.warn(`[ig] Esdeath:`, e.message);
  }

  // 2) Alyacore (fallback)
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/instagram", { url });
    const items = normalizeIgItems(data);
    if (items.length) {
      return { items, title: data?.title || null, source: "Alyacore" };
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
          if (single) {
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
              type: (typeof f === "object" && f.type === "video") || /\.mp4/i.test(f?.url || f || "")
                ? "video"
                : "image",
            }))
            .filter((x) => x.url);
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


module.exports = {
  name: ["ig", "instagram", "reel"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    if (!args.length) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("INSTAGRAM")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa uno o varios enlaces de Instagram.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} <link> [link2...]\`\n` +
          FRAME_BOTTOM,
      });
    }

    const urls = args.filter((a) => IG_REGEX.test(a) || /instagram\.com|instagr\.am/i.test(a));
    if (!urls.length) {
      return reply({
        text: "❄️ El enlace no parece válido. Usa /p/, /reel/ o /tv/ de Instagram.",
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
