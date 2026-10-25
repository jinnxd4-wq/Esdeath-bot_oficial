// plugins/fb.js
// !fb / !facebook
//
// Estilo Esdeath + fallbacks + normalización H.264 para que se vea siempre
const esdeath = require("../lib/esdeath");
const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
const {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
  buildPlatformCaption,
} = require("../lib/downloadCard");

const FB_REGEX = /facebook\.com|fb\.watch|video\.fb\.com|fb\.com/i;

function pickOptiFb(out) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data || typeof data !== "object") return null;
  const info = data.info || data.data || {};
  const videoUrl =
    data.file ||
    data.url ||
    data.downloadUrl ||
    data.video ||
    info.url ||
    info.file ||
    pickDlUrl(data) ||
    pickDlUrl(info);
  if (!videoUrl || typeof videoUrl !== "string" || !/^https?:\/\//i.test(videoUrl)) {
    return null;
  }
  return {
    videoUrl,
    title: data.title || info.title || null,
    source: `OptiShield (${data.via || info.via || "facebook"})`,
  };
}

async function fetchFb(url) {
  // 1) ES-DEATH.API (principal)
  try {
    const res = await esdeath.facebookDownload(url);
    const videoUrl = res.url || res.dl || res.download_url || res.link;
    if (videoUrl) {
      return { videoUrl, title: res.title || null, source: "Esdeath" };
    }
  } catch (e) {
    console.warn(`[fb] Esdeath:`, e.message);
  }

  // 2) Alyacore (fallback)
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/facebookv2", { url });
    const videoUrl =
      pickDlUrl(data) || (Array.isArray(data) ? pickDlUrl(data[0]) : null);
    if (videoUrl) {
      return { videoUrl, title: data?.title || null, source: "Alyacore" };
    }
    throw new Error(`Sin link. ${String(raw).slice(0, 120)}`);
  } catch (e) {
    console.warn(`[fb] Alyacore v2:`, e.message);
  }
  try {
    const { data, raw } = await fetchAlyacoreDl("/dl/facebook", { url });
    const videoUrl =
      pickDlUrl(data) || (Array.isArray(data) ? pickDlUrl(data[0]) : null);
    if (videoUrl) {
      return { videoUrl, title: data?.title || null, source: "Alyacore-alt" };
    }
  } catch (e) {
    console.warn(`[fb] Alyacore:`, e.message);
  }

  // 3) OptiShield respaldo
  try {
    const { getOptiShield } = require("../lib/optishield");
    const api = await getOptiShield();
    for (const name of ["facebook-o", "facebookdl"]) {
      try {
        const out = await api.scraper(name, name === "facebookdl" ? { url, format: "video" } : { url });
        const hit = pickOptiFb(out);
        if (hit) return { ...hit, source: `OptiShield (${name})` };
      } catch (e) {
        console.warn(`[fb] OptiShield ${name}:`, e.message);
      }
    }
  } catch (e) {
    console.warn(`[fb] OptiShield:`, e.message);
  }

  throw new Error("Sin link de Facebook en ningún backend.");
}

module.exports = {
  name: ["fb", "facebook"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    if (!args.length) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("FACEBOOK")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa uno o varios enlaces de Facebook.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} <link> [link2...]\`\n` +
          FRAME_BOTTOM,
      });
    }

    const urls = args.filter((a) => FB_REGEX.test(a));
    if (!urls.length) {
      return reply({ text: "❄️ Por favor, envía un link de Facebook válido." });
    }

    if (react) await react("⏳");

    try {
      let enviados = 0;
      for (const url of urls.slice(0, 5)) {
        try {
          const T0 = Date.now();
          const lap = (l) => console.log(`[fb][tiempo] ${l}: ${((Date.now() - T0) / 1000).toFixed(1)}s`);
          const { videoUrl, title, source } = await fetchFb(url);
          lap(`API devolvió link (${source})`);
          console.log(`[fb] fuente: ${source}`);
          const caption =
            enviados === 0
              ? buildPlatformCaption("FACEBOOK", {
                  title: title || "Facebook Download",
                  source,
                })
              : undefined;

          // 1) Como el bot de María: mandar por URL (WhatsApp lo descarga
          //    directo, es más rápido y evita bloqueos a la IP del servidor).
          try {
            await sock.sendMessage(
              from,
              {
                video: { url: videoUrl },
                caption,
                mimetype: "video/mp4",
                fileName: "fb.mp4",
              },
              { quoted: msg }
            );
            lap("video enviado (url)");
          } catch (e) {
            console.warn(`[fb] envío por URL falló:`, e.message);

            // 2) Como el bot de María: descarga simple (sin ffmpeg) y
            //    manda el buffer tal cual. Mucho más rápido que normalizar.
            try {
              const { getBuffer } = require("../lib/getBuffer");
              const buf = await getBuffer(videoUrl, {
                timeoutMs: 60_000,
                headers: { "User-Agent": "Mozilla/5.0" },
              });
              if (!buf || buf.length < 5000) throw new Error("buffer vacío/pequeño");
              await sock.sendMessage(
                from,
                { video: buf, caption, mimetype: "video/mp4", fileName: "fb.mp4" },
                { quoted: msg }
              );
              lap("video enviado (buffer simple)");
            } catch (e2) {
              console.warn(`[fb] buffer simple falló, se normaliza:`, e2.message);
              // 3) Último recurso: normalizar con ffmpeg (lento, pero arregla
              //    videos con códecs que WhatsApp no reproduce bien).
              const buffer = await downloadAndNormalizeVideo(
                videoUrl,
                "https://www.facebook.com/"
              );
              if (!buffer || buffer.length < 5000) {
                throw new Error("Video vacío o inválido");
              }
              await sock.sendMessage(
                from,
                {
                  video: buffer,
                  caption,
                  mimetype: "video/mp4",
                  fileName: "fb.mp4",
                },
                { quoted: msg }
              );
              lap("video enviado (buffer, normalizado)");
            }
          }
          enviados++;
        } catch (e) {
          console.error(`[fb] error con ${url}:`, e?.message || e);
        }
      }

      if (!enviados) {
        if (react) await react("❌");
        return reply({
          text:
            `${FRAME_TOP}\n` +
            `┊ ⚠️ ⌈ ${toSansBold("ERROR FB")} ⌋\n` +
            `${DIVIDER}\n` +
            `┊ No se pudieron procesar los enlaces.\n` +
            FRAME_BOTTOM,
        });
      }
      if (react) await react("✅");
    } catch (error) {
      console.error("Error en fb:", error);
      if (react) await react("❌");
      await reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ⚠️ ⌈ ${toSansBold("ERROR FB")} ⌋\n` +
          `${DIVIDER}\n` +
          `┊ ${String(error.message).slice(0, 250)}\n` +
          FRAME_BOTTOM,
      });
    }
  },
};
