const esdeath = require("../lib/esdeath");
// plugins/twitter.js
// !twitter / !x / !xdl
//
// Mejoras de HuTao (cmds/dl/twitter.js):
//   - Scraper propio vía tweeload (info.tweeload.site) — más fiable
//   - Soporta video (varias calidades) e imágenes
//   - Caption con texto del tweet
//   - Guard anti-doble ejecución por chat (v2.6.205: antes era global para todo el bot)
//
// Nota: se mantiene el enfoque de HuTao (tweeload) porque es el más
// completo para Twitter/X; Alyacore/Evo a veces fallan con X.
const axios = require("axios");
const { toSansBold, FRAME_TOP, FRAME_BOTTOM, DIVIDER } = require("../lib/downloadCard");
const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");

// v2.6.205 · candado por chat (sock + chat): grupos y sub-bots distintos descargan a la vez.
const enviando = new Set();

const _twitterapi = (id) => `https://info.tweeload.site/status/${id}.json`;

// v2.6.225 · Ya no se lee una cabecera «Authorization» de un pastebin ajeno
// (cualquiera que editara ese pastebin controlaba lo que mandaba el bot).
// tweeload se pide sin ella; si la rechaza, el respaldo falla limpio.

async function TwitterDL(url) {
  // 1) ES-DEATH.API (Vercel)
  try {
    const data = await esdeath.twitterDownload(url);
    const media = [];
    for (const m of data.media || []) {
      media.push({ type: m.type || (String(m.url||'').includes('.mp4') ? 'video' : 'photo'), url: m.url });
    }
    if (data.download_url && !media.length) {
      media.push({ type: String(data.download_url).includes('.mp4') ? 'video' : 'photo', url: data.download_url });
    }
    if (media.length || data.text) {
      return {
        status: 'success',
        result: {
          id: data.id,
          text: data.text || '',
          media,
          author: data.author || {},
        },
      };
    }
  } catch (e) {
    /* fallback tweeload */
  }
  const idMatch = String(url).match(/\/([\d]{5,})/);
  if (!idMatch) {
    return {
      status: "error",
      message:
        "No se pudo extraer el ID del tweet. Revisa que el enlace sea correcto.",
    };
  }
  const id = idMatch[1];

  const response = await axios(_twitterapi(id), {
    method: "GET",
    headers: {
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.132 Safari/537.36",
    },
    timeout: 30000,
  });

  if (!response?.data) {
    return { status: "error", message: "Respuesta vacía de la API de Twitter." };
  }
  if (response.data.code !== 200) {
    return {
      status: "error",
      message: "Error al solicitar el tweet a la API.",
    };
  }

  const tweet = response.data.tweet || {};
  const author = {
    id: tweet.author?.id,
    name: tweet.author?.name,
    username: tweet.author?.screen_name,
  };

  let media = [];
  let type = null;

  if (tweet?.media?.videos) {
    type = "video";
    for (const v of tweet.media.videos) {
      const resultVideo = [];
      for (const z of v.video_urls || []) {
        const resolutionMatch = z.url?.match(/([\d ]{2,5}[x][\d ]{2,5})/);
        resultVideo.push({
          bitrate: z.bitrate,
          content_type: z.content_type,
          resolution: resolutionMatch ? resolutionMatch[0] : null,
          url: z.url,
        });
      }
      if (resultVideo.length) {
        media.push({
          type: v.type,
          duration: v.duration,
          thumbnail_url: v.thumbnail_url,
          result: v.type === "video" ? resultVideo : v.url,
        });
      }
    }
  } else if (tweet?.media?.photos) {
    type = "photo";
    for (const v of tweet.media.photos) {
      media.push(v);
    }
  }

  return {
    status: "success",
    result: {
      id: tweet.id,
      caption: tweet.text,
      created_at: tweet.created_at,
      replies: tweet.replies,
      retweets: tweet.retweets,
      likes: tweet.likes,
      url: tweet.url,
      author,
      type,
      media: media.length ? media : null,
    },
  };
}

/** Elige la mejor calidad de video (mayor bitrate). */
function bestVideoUrl(item) {
  if (typeof item?.result === "string") return item.result;
  if (Array.isArray(item?.result) && item.result.length) {
    const sorted = [...item.result].sort(
      (a, b) => (b.bitrate || 0) - (a.bitrate || 0)
    );
    return sorted[0]?.url || null;
  }
  return item?.url || null;
}

module.exports = {
  name: ["twitter", "x", "xdl"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const text = args.join(" ").trim();
    if (!text) {
      return reply({
        text:
          `┊ ❄️ ⌈ ${toSansBold("TWITTER / X")} ⌋\n` +
          `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
          `┊ Ingresa un enlace de Twitter/X.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} https://x.com/.../status/...\``,
      });
    }
    if (!/twitter\.com|x\.com/i.test(text)) {
      return reply({ text: "Envía un link válido de Twitter/X." });
    }
    const lockKey = `${sock?.user?.id || "main"}|${from || "?"}`;
    if (enviando.has(lockKey)) {
      return reply({ text: "⏳ Ya hay una descarga de Twitter en curso en este chat, espera..." });
    }

    enviando.add(lockKey);
    if (react) await react("🕒");

    try {
      // 1) ES-DEATH.API primero (v2.6.123)
      try {
        const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
        const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
        let data = null;
        let via = "ES-DEATH.API";
        try {
          const res = await esdeath.twitterDownload(text);
          const dl = res.downloadUrl || res.download_url || res.url || res.video || pickDlUrl(res) || res.media?.[0]?.url;
          if (!dl) throw new Error("ES-DEATH sin link");
          data = { ...res, url: dl };
        } catch (e0) {
          const r = await fetchAlyacoreDl("/dl/twitter", { url: text });
          data = r.data; via = r.via;
        }
        const mediaUrl = pickDlUrl(data) || data?.video || data?.hd;
        if (mediaUrl) {
          const isVideo = /\.mp4|video|twimg/i.test(mediaUrl);
          if (isVideo) {
            try {
              const buffer = await downloadAndNormalizeVideo(mediaUrl, "https://twitter.com/");
              await sock.sendMessage(from, {
                video: buffer,
                caption: (data?.title || data?.caption || "🐦 *Twitter/X Video*") + `\n⚡ vía *${via}*`,
                mimetype: "video/mp4",
              }, { quoted: msg });
            } catch (_) {
              await sock.sendMessage(from, {
                video: { url: mediaUrl },
                caption: (data?.title || "🐦 *Twitter/X Video*") + `\n⚡ vía *${via}*`,
              }, { quoted: msg });
            }
          } else {
            await sock.sendMessage(from, {
              image: { url: mediaUrl },
              caption: data?.title || "🐦 *Twitter/X Imagen*",
            }, { quoted: msg });
          }
          if (react) await react("✅");
          return;
        }
      } catch (alyErr) {
        console.warn("[twitter] Alyacore:", alyErr.message);
      }

      // 2) OptiShield
      try {
        const { optiDownloadFirst } = require("../lib/optiDl");
        const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
        const hit = await optiDownloadFirst([
          { name: "twitter-o", params: { url: text } },
          { name: "twitterdl", params: { url: text, format: "video" } },
        ]);
        const mediaUrl = hit.url;
        const isVideo = /\.mp4|video|twimg\.com\/amplify_video|video\.twimg/i.test(mediaUrl);
        if (isVideo) {
          try {
            const buffer = await downloadAndNormalizeVideo(mediaUrl, "https://twitter.com/");
            await sock.sendMessage(from, {
              video: buffer,
              caption: hit.meta.title || "🐦 *Twitter/X Video*",
              mimetype: "video/mp4",
            }, { quoted: msg });
          } catch (_) {
            await sock.sendMessage(from, {
              video: { url: mediaUrl },
              caption: hit.meta.title || "🐦 *Twitter/X Video*",
            }, { quoted: msg });
          }
        } else {
          await sock.sendMessage(from, {
            image: { url: mediaUrl },
            caption: hit.meta.title || "🐦 *Twitter/X Imagen*",
          }, { quoted: msg });
        }
        if (react) await react("✅");
        return;
      } catch (optiErr) {
        console.warn("[twitter] OptiShield:", optiErr.message);
      }

      const res = await TwitterDL(text);
      if (!res || res.status !== "success") {
        throw new Error(res?.message || "Error al procesar la URL de Twitter.");
      }

      const type = res.result?.type;
      const caption =
        res.result?.caption ||
        (type === "video" ? "🐦 *Twitter/X Video*" : "🐦 *Twitter/X Imagen*");
      const media = res.result?.media || [];

      if (type === "video") {
        let enviados = 0;
        for (const item of media) {
          const videoUrl = bestVideoUrl(item);
          if (!videoUrl) continue;
          try {
            const buffer = await downloadAndNormalizeVideo(
              videoUrl,
              "https://twitter.com/"
            );
            await sock.sendMessage(
              from,
              {
                video: buffer,
                caption: enviados === 0 ? caption : undefined,
                mimetype: "video/mp4",
              },
              { quoted: msg }
            );
            enviados++;
          } catch (e) {
            // Fallback: enviar por URL directa
            await sock.sendMessage(
              from,
              {
                video: { url: videoUrl },
                caption: enviados === 0 ? caption : undefined,
              },
              { quoted: msg }
            );
            enviados++;
          }
        }
        if (!enviados) throw new Error("No se encontró video descargable.");
      } else if (type === "photo") {
        let enviados = 0;
        for (const item of media) {
          const imageUrl = item?.url || item?.result;
          if (!imageUrl) continue;
          await sock.sendMessage(
            from,
            {
              image: { url: imageUrl },
              caption: enviados === 0 ? caption : undefined,
            },
            { quoted: msg }
          );
          enviados++;
        }
        if (!enviados) throw new Error("No se encontró imagen descargable.");
      } else {
        throw new Error("Tipo de contenido no soportado o sin media.");
      }

      if (react) await react("✅");
    } catch (error) {
      console.error("Error en twitter:", error);
      if (react) await react("❌");
      await reply({
        text: `${FRAME_TOP}\n┊ ⚠️ ⌈ ${toSansBold("ERROR X")} ⌋\n${DIVIDER}\n┊ ${String(error.message || error).slice(0, 250)}\n${FRAME_BOTTOM}`,
      });
    } finally {
      enviando.delete(lockKey);
    }
  },
};
