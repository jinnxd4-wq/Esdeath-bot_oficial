// plugins/fb.js
// !fb / !facebook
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

const FB_HOST_RE = /facebook\.com|fb\.watch|video\.fb\.com|fb\.com|fb\.gg/i;
// Captura el link completo aunque WhatsApp lo parta en varias líneas/args
const FB_URL_RE =
  /https?:\/\/(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.watch|fb\.com|video\.fb\.com)\/[^\s<>"']+/gi;

function cleanFbUrl(raw) {
  let u = String(raw || "").trim();
  // Quitar puntuación final típica de chats
  u = u.replace(/[.,;:!?)]+$/g, "");
  try {
    const parsed = new URL(u);
    // Parámetros de tracking que a veces rompen scrapers
    for (const p of ["mibextid", "rdid", "share_url", "ref", "refsrc", "_rdr"]) {
      parsed.searchParams.delete(p);
    }
    // Reels: forma canónica
    const reel = parsed.pathname.match(/\/reel\/(\d+)/);
    if (reel) {
      return `https://www.facebook.com/reel/${reel[1]}`;
    }
    const video = parsed.pathname.match(/\/videos\/(\d+)/);
    if (video) {
      return `https://www.facebook.com/watch/?v=${video[1]}`;
    }
    return parsed.toString();
  } catch {
    return u;
  }
}

/** Une args rotos por salto de línea y extrae URLs de Facebook. */
function extractFbUrls(args, fullText) {
  // WhatsApp a veces parte el link en dos args/líneas:
  // "https://www.facebook.com/reel" + "/1599...?mibextid=..."
  let blob = [fullText, ...(args || [])].filter(Boolean).join(" ");
  // Repegar "https://.../reel" + " /123..." → URL continua
  blob = blob.replace(/(https?:\/\/\S+)\s+(\/\S+)/g, "$1$2");
  // También sin espacio raro entre reel y el id
  blob = blob.replace(/(facebook\.com\/reel)\s+(\d+)/gi, "$1/$2");

  const found = [];
  let m;
  const re = new RegExp(FB_URL_RE.source, "gi");
  while ((m = re.exec(blob))) {
    found.push(cleanFbUrl(m[0]));
  }
  // Fallback: args individuales
  if (!found.length) {
    for (const a of args || []) {
      if (FB_HOST_RE.test(a) && /^https?:\/\//i.test(a)) found.push(cleanFbUrl(a));
    }
  }
  // Último recurso: si el primer arg es host FB y el segundo empieza por /
  if (!found.length && args && args.length >= 2 && FB_HOST_RE.test(args[0]) && String(args[1]).startsWith("/")) {
    found.push(cleanFbUrl(String(args[0]).replace(/\/+$/, "") + args[1]));
  }
  return [...new Set(found)];
}

function pickOptiFb(out) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data || typeof data !== "object") return null;
  const info = data.info || data.data || {};
  const videoUrl =
    data.file ||
    data.url ||
    data.downloadUrl ||
    data.video ||
    data.hd ||
    data.sd ||
    info.url ||
    info.file ||
    info.hd ||
    info.sd ||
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

function pickAnyVideoUrl(payload) {
  if (!payload) return null;
  if (typeof payload === "string" && /^https?:\/\//i.test(payload)) return payload;
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const u = pickAnyVideoUrl(item);
      if (u) return u;
    }
    return null;
  }
  if (typeof payload !== "object") return null;
  return (
    pickDlUrl(payload) ||
    payload.hd ||
    payload.sd ||
    payload.video ||
    payload.url ||
    payload.dl ||
    payload.link ||
    payload.download_url ||
    (payload.medias && pickAnyVideoUrl(payload.medias)) ||
    (payload.media && pickAnyVideoUrl(payload.media)) ||
    (payload.result && pickAnyVideoUrl(payload.result)) ||
    (payload.data && pickAnyVideoUrl(payload.data)) ||
    null
  );
}

// Generador: va entregando links de cada backend. Así, si la descarga de uno
// falla (p. ej. HTTP 403 del CDN), el handler prueba el siguiente backend.
async function* fetchFbIter(url) {
  const errors = [];
  let yielded = 0;

  // 1) ES-DEATH.API (apiowo.vercel.app/api/facebook) — prioritario
  try {
    const res = await esdeath.facebookDownload(url);
    // v2.6.178 · La API ya resuelve share/p y puede devolver FOTO
    // (type "images"/"image" + images[]), no solo video.
    const imgs = (Array.isArray(res.images) ? res.images : [])
      .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
    const isImage =
      res.type === "images" || res.type === "image" || imgs.length > 0;
    const videoUrl =
      pickAnyVideoUrl(res) ||
      res.downloadUrl ||
      res.download_url ||
      res.url;
    if (isImage && (imgs.length || videoUrl)) {
      yielded++;
      yield {
        imageUrls: imgs.length ? imgs : [videoUrl],
        title: res.title || null,
        source: "ES-DEATH.API",
      };
    } else if (videoUrl) {
      yielded++;
      yield {
        videoUrl,
        title: res.title || null,
        source: "ES-DEATH.API",
      };
    } else {
      errors.push("ES-DEATH.API: sin link");
    }
  } catch (e) {
    errors.push(`ES-DEATH.API: ${e.message}`);
    console.warn(`[fb] ES-DEATH.API:`, e.message);
  }

  // 2) Alyacore (respaldo, 2 keys en cascada)
  for (const path of ["/dl/facebookv2", "/dl/facebook"]) {
    try {
      const { data, raw } = await fetchAlyacoreDl(path, { url });
      const videoUrl =
        pickAnyVideoUrl(data) ||
        (Array.isArray(data) ? pickAnyVideoUrl(data[0]) : null);
      if (videoUrl) {
        yielded++;
        yield {
          videoUrl,
          title: data?.title || data?.[0]?.title || null,
          source: `${require("../lib/alyacoreDl").apiLabel()}${path.includes("v2") ? "" : "-alt"}`,
        };
        continue;
      }
      errors.push(`${path}: sin link (${String(raw).slice(0, 80)})`);
    } catch (e) {
      errors.push(`${path}: ${e.message}`);
      console.warn(`[fb] Alyacore ${path}:`, e.message);
    }
  }

  // 2b) Salya (respaldo, v2.6.30)
  try {
    const { salyaFacebookVideo } = require("../lib/salya");
    const hit = await salyaFacebookVideo(url);
    if (hit?.videoUrl) {
      yielded++;
      yield { videoUrl: hit.videoUrl, title: hit.title || null, source: "Salya" };
    } else {
      errors.push("Salya: sin link");
    }
  } catch (e) {
    errors.push(`Salya: ${e.message}`);
    console.warn(`[fb] Salya:`, e.message);
  }

  // 3) OptiShield
  try {
    const { getOptiShield } = require("../lib/optishield");
    const api = await getOptiShield();
    for (const name of ["facebook-o", "facebookdl", "facebook"]) {
      try {
        const params = name === "facebookdl" ? { url, format: "video" } : { url };
        const out = await api.scraper(name, params);
        const hit = pickOptiFb(out) || (pickAnyVideoUrl(out) ? { videoUrl: pickAnyVideoUrl(out), title: null, source: `OptiShield (${name})` } : null);
        if (hit?.videoUrl) {
          yielded++;
          yield { ...hit, source: hit.source || `OptiShield (${name})` };
          continue;
        }
        errors.push(`${name}: sin link`);
      } catch (e) {
        errors.push(`${name}: ${e.message}`);
        console.warn(`[fb] OptiShield ${name}:`, e.message);
      }
    }
  } catch (e) {
    errors.push(`OptiShield: ${e.message}`);
    console.warn(`[fb] OptiShield:`, e.message);
  }

  // 4) Stellar / Evogb
  try {
    const settings = require("../settings");
    const bases = [
      { base: "https://api.stellarwa.xyz", key: settings.apis?.stellarwa || "", name: "Stellarwa" },
      { base: "https://api.evogb.org", key: settings.apis?.evogb || "", name: "Evogb" },
    ];
    for (const { base, key, name } of bases) {
      for (const path of ["/dl/facebook", "/dl/fb"]) {
        try {
          const qs = new URLSearchParams({ url, key });
          const res = await fetch(`${base}${path}?${qs}`, {
            headers: { accept: "application/json" },
            signal: AbortSignal.timeout(25_000),
          });
          const json = JSON.parse(await res.text());
          const data = json.data || json.result || json;
          const videoUrl = pickAnyVideoUrl(data);
          if (videoUrl) {
            yielded++;
            yield { videoUrl, title: data.title || null, source: name };
          }
        } catch (e) {
          errors.push(`${name}${path}: ${e.message}`);
        }
      }
    }
  } catch (e) {
    errors.push(`Stellar/Evo: ${e.message}`);
  }

  if (!yielded) {
    const err = new Error("Sin link de Facebook en ningún backend.");
    err.details = errors.slice(0, 6);
    throw err;
  }
}

module.exports = {
  name: ["fb", "facebook"],
  ownerOnly: false,
  async run(ctx) {
    const { args, usedPrefix, command, reply, react, sock, from, msg, text } = ctx;
    const fullText = text || args.join(" ");

    if (!args.length) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("FACEBOOK")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa uno o varios enlaces de Facebook.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} <link>\`\n` +
          `┊ Soporta reels, watch y posts.\n` +
          FRAME_BOTTOM,
      });
    }

    const urls = extractFbUrls(args, fullText);
    if (!urls.length) {
      return reply({
        text:
          "❄️ No detecté un link de Facebook válido.\n" +
          "Asegúrate de pegar el enlace completo en una sola línea.\n" +
          `Ej: \`${usedPrefix}${command} https://www.facebook.com/reel/123456\``,
      });
    }

    if (react) await react("⏳");

    try {
      let enviados = 0;
      const failNotes = [];

      for (const url of urls.slice(0, 5)) {
        try {
          const T0 = Date.now();
          const lap = (l) => console.log(`[fb][tiempo] ${l}: ${((Date.now() - T0) / 1000).toFixed(1)}s`);
          console.log(`[fb] procesando: ${url}`);
          const seen = new Set();
          const dlErrors = [];
          let sent = false;
          for await (const cand of fetchFbIter(url)) {
          const candKey = cand.videoUrl || cand.imageUrls?.[0];
          if (!candKey || seen.has(candKey)) continue;
          seen.add(candKey);
          const { videoUrl, imageUrls, title, source } = cand;
          try {
          // v2.6.178 · Publicación con foto(s): se envía como imagen.
          if (imageUrls?.length) {
            lap(`API devolvió foto (${source})`);
            for (const [i, img] of imageUrls.slice(0, 5).entries()) {
              await sock.sendMessage(
                from,
                {
                  image: { url: img },
                  caption:
                    enviados === 0 && i === 0
                      ? buildPlatformCaption("FACEBOOK", {
                          title: title || "Facebook",
                          source,
                        })
                      : undefined,
                },
                { quoted: msg }
              );
            }
            lap("foto enviada");
            sent = true;
            break;
          }
          lap(`API devolvió link (${source})`);
          console.log(`[fb] fuente: ${source} → ${String(videoUrl).slice(0, 80)}`);

          const caption =
            enviados === 0
              ? buildPlatformCaption("FACEBOOK", {
                  title: title || "Facebook Download",
                  source,
                })
              : undefined;

          // 1) URL directa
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
            // 2) Buffer simple
            try {
              const { getBuffer } = require("../lib/getBuffer");
              const buf = await getBuffer(videoUrl, {
                timeoutMs: 90_000,
                headers: {
                  "User-Agent": "Mozilla/5.0",
                  Referer: "https://www.facebook.com/",
                },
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
          sent = true;
          break;
          } catch (candErr) {
            dlErrors.push(`${source}: ${String(candErr?.message || candErr).slice(0, 80)}`);
            console.warn(`[fb] ${source} falló (${candErr?.message}); pruebo otro backend…`);
          }
          }
          if (!sent) {
            const err = new Error("Ningún backend pudo entregar el video.");
            err.details = dlErrors.length ? dlErrors : undefined;
            throw err;
          }
          enviados++;
        } catch (e) {
          console.error(`[fb] error con ${url}:`, e?.message || e, e?.details || "");
          // v2.6.178 · Al usuario solo la causa clara; el detalle técnico
          // (yt-dlp, backends) queda en consola, no en el chat.
          const raw = `${e?.message || ""} ${(e?.details || []).join(" ")}`;
          failNotes.push(
            /no video|sin video|solo.*foto|photo/i.test(raw)
              ? "Esa publicación no trae video descargable."
              : /privad|log ?in|sesión|checkpoint/i.test(raw)
                ? "Esa publicación es privada o pide sesión."
                : "Facebook no dejó descargar esa publicación."
          );
        }
      }

      if (!enviados) {
        if (react) await react("❌");
        return reply({
          text:
            `${FRAME_TOP}\n` +
            `┊ ⚠️ ⌈ ${toSansBold("ERROR FB")} ⌋\n` +
            `${DIVIDER}\n` +
            `┊ ${[...new Set(failNotes)].slice(0, 3).join("\n┊ ") || "No se pudieron procesar los enlaces."}\n` +
            `┊ Prueba con otro enlace o revisa que sea público.\n` +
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
