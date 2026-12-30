// plugins/mp4.js
// !mp4 / !ytmp4 / !play2 / !playvideo
//
// Flujo:
//   1) Metadata vía lib/ytSearch (APIs primero; con URL, bypass sin
//      búsqueda). v2.6.67: fuera el scrape directo de yt-search, que
//      moría con "Parse Error: Header overflow" y volcaba el JSON de
//      la petición en la tarjeta de error.
//   2) Miniatura en paralelo (sin mensaje previo, v2.6.147)
//   3) Obtiene URL de descarga: Esdeath → Alyacore → Salya →
//      Stellar/Evogb → OptiShield (lib/ytVideoDl)
//   4) UN solo mensaje final: el video con la tarjeta completa de
//      caption.
//   v2.6.223 «Descargas firmes»: ES-DEATH.API solo por el CDN (24 h),
//   sin links googlevideo atados a la IP de Altare; límite de 1 h
//   también para links pegados; con texto se elige el primer resultado
//   de menos de 1 h; tope total MP4_DEADLINE_MS (150 s); videos grandes
//   que habría que convertir se mandan como documento por URL (sin
//   cargarlos en RAM ni pasar ffmpeg en el principal). Si una fuente falla se pasa a la siguiente
//      automáticamente. El error final resume por fuente.
const ytSearch = require("../lib/ytSearch");
const { summarizeFailures } = require("../lib/playCandidates");
const {
  buildFinalCaption,
  buildUsageCard,
  buildErrorCard,
} = require("../lib/downloadCard");
const linkCache = require("../lib/linkCache");

function sanitizeFileName(name = "video") {
  return (
    String(name)
      .replace(/\.(mp4|mkv|webm|mov|avi)$/i, "")
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "video"
  );
}

const MAX_DURATION_SEC = Number(process.env.MP4_MAX_DURATION) || 3600; // 1 hora
const MP4_DEADLINE_MS = Number(process.env.MP4_DEADLINE_MS) || 150_000;
// Encima de este tamaño no se baja a RAM + ffmpeg: va como documento por URL.
const BUFFER_MAX_BYTES = (Number(process.env.MP4_BUFFER_MAX_MB) || 40) * 1024 * 1024;
const LINK_META_TIMEOUT_MS = 8_000;

function tooLongMessage(sec) {
  return sec
    ? `El video dura ${fmtDuration(sec)} y el máximo es ${fmtDuration(MAX_DURATION_SEC)}. Prueba con uno más corto (o un capítulo/parte).`
    : `Ese video pasa de ${fmtDuration(MAX_DURATION_SEC)} y no se puede enviar. Prueba con uno más corto (o un capítulo/parte).`;
}
function tooLongError(sec) {
  const e = new Error(tooLongMessage(sec));
  e.code = "TOO_LONG";
  e.userFacing = true;
  return e;
}

/** Tamaño remoto (bytes) con un GET Range 0-0; null si no se sabe. */
async function remoteSize(url, timeoutMs = 6_000) {
  try {
    const r = await fetch(url, {
      headers: { Range: "bytes=0-0", "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const total = Number(r.headers.get("content-range")?.split("/")[1] || 0);
    const len = total || (r.status === 200 ? Number(r.headers.get("content-length") || 0) : 0);
    try { await r.body?.cancel?.(); } catch {}
    return len > 0 ? len : null;
  } catch {
    return null;
  }
}

function fmtDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return `${h ? h + ":" : ""}${mm}:${String(s).padStart(2, "0")}`;
}

/**
 * Envío directo por URL (como ELYMAS): el enlace que dio la API se le pasa tal cual a Baileys,
 * sin bajar a disco ni pasar por ffmpeg. Si falla, el llamador prueba la siguiente fuente.
 */
async function sendVideoByUrl(sock, from, msg, mediaUrl, { title, thumb, caption: captionIn }) {
  const fileName = `${sanitizeFileName(title)}.mp4`;
  // v2.6.147 · Caption final completa (tarjeta con datos + vía); el
  // respaldo corto conserva el formato de siempre.
  const caption = captionIn || `🎬 *${title}*\n⚡ vía *ES-DEATH.API*`;
  const thumbOpt =
    thumb && Buffer.isBuffer(thumb) && thumb.length > 100 ? { jpegThumbnail: thumb } : {};

  // v2.6.141 camino rápido seguro: sondeo ligero (Range 1 MB + ffmpeg -i).
  // Si el archivo ya es H.264/AAC con faststart, se envía por URL como
  // antes (rápido, sin descargar ni convertir). Si no es seguro, o el
  // envío por URL falla, cae al camino v2.6.138 buffer+conversor, que es
  // el que arregló los videos corruptos (VP9/AV1/Opus o sin faststart).
  try {
    const { probeRemoteSafe } = require("../lib/videoNormalize");
    const probe = await probeRemoteSafe(mediaUrl);
    if (probe.safe) {
      console.log(`[mp4] camino rápido URL (${probe.reason})`);
      await sock.sendMessage(
        from,
        {
          video: { url: mediaUrl },
          mimetype: "video/mp4",
          fileName,
          caption,
          gifPlayback: false,
          ...thumbOpt,
        },
        { quoted: msg }
      );
      return "url";
    }
    console.log(`[mp4] conversión necesaria (${probe.reason})`);
  } catch (e) {
    console.warn(`[mp4] camino rápido falló (${e.message}), uso buffer+conversor`);
  }

  // v2.6.223 · Si es grande (o no se sabe el tamaño de un CDN), NO se
  // carga en RAM ni se convierte en el principal: va como documento por
  // URL (WhatsApp lo baja directo; se puede abrir/guardar igual).
  const size = await remoteSize(mediaUrl);
  if (size == null ? /permafrost/i.test(mediaUrl) : size > BUFFER_MAX_BYTES) {
    console.log(`[mp4] grande (${size ? Math.round(size / 1048576) + " MB" : "tamaño ?"}): documento por URL`);
    await sock.sendMessage(
      from,
      { document: { url: mediaUrl }, mimetype: "video/mp4", fileName, caption, ...thumbOpt },
      { quoted: msg }
    );
    return "document-url";
  }

  // v2.6.138: bajar a buffer y enviar como video/mp4 tras convertir.
  const { getBuffer } = require("../lib/getBuffer");
  const buf = await getBuffer(mediaUrl, { timeoutMs: 120_000 });
  if (!buf || buf.length < 60_000) {
    throw new Error(`video vacío o demasiado pequeño (${buf?.length || 0} bytes)`);
  }
  // Cabecera ftyp = MP4 real
  if (buf.length > 12) {
    const brand = buf.subarray(4, 8).toString("latin1");
    if (brand !== "ftyp" && !(buf[0] === 0x1a && buf[1] === 0x45)) {
      console.warn("[mp4] aviso: no se ve ftyp/webm al inicio, se intenta igual");
    }
  }

  // Convertir a H.264 + AAC antes de enviar (WhatsApp no reproduce VP9/AV1/Opus).
  // Si falla, lanza error y el llamador prueba la siguiente fuente.
  const fs = require("fs");
  const path = require("path");
  const { convertFileForWhatsApp, TMP_DIR } = require("../lib/videoNormalize");
  const tmp = path.join(TMP_DIR, `mp4_${Date.now()}_${Math.floor(Math.random() * 1e6)}`);
  let video;
  try {
    fs.writeFileSync(tmp, buf);
    const out = await convertFileForWhatsApp(tmp, { quality: 480 });
    try { video = fs.readFileSync(out.filePath); } finally { out.cleanup(); }
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }

  try {
    await sock.sendMessage(
      from,
      {
        video,
        mimetype: "video/mp4",
        fileName,
        caption,
        gifPlayback: false,
        ...(thumb && Buffer.isBuffer(thumb) && thumb.length > 100 ? { jpegThumbnail: thumb } : {}),
      },
      { quoted: msg }
    );
    return "buffer";
  } catch (e1) {
    console.warn("[mp4] send video falló, intento document:", e1?.message || e1);
    await sock.sendMessage(
      from,
      {
        document: video,
        mimetype: "video/mp4",
        fileName,
        caption,
      },
      { quoted: msg }
    );
    return "document";
  }
}

const extractVideoId = ytSearch.extractVideoId;

/**
 * Info del video (v2.6.67): delega en lib/ytSearch.
 * - URL/ID → bypass sin búsqueda (oEmbed best-effort).
 * - Texto → APIs de búsqueda primero, scrape endurecido de respaldo.
 * Si todo falla lanza SearchError con mensaje claro de búsqueda.
 */
async function resolveVideoInfo(query) {
  // v2.6.223 · Con texto: el primer resultado de MENOS de 1 h (antes se
  // tomaba el 1.º y si era largo se rechazaba todo).
  if (!extractVideoId(query)) {
    const items = await ytSearch.searchVideos(query);
    const pick = pickUnderLimit(items);
    if (!pick) throw tooLongError(items?.[0]?.durationSec || null);
    return { ...pick, title: pick.title || "Video" };
  }
  const info = await ytSearch.resolveVideoInfo(query);
  return { ...info, title: info.title || "Video" };
}

/** Primer resultado con duración ≤ máximo (o sin duración conocida). */
function pickUnderLimit(items, max = MAX_DURATION_SEC) {
  const list = (Array.isArray(items) ? items : []).filter((x) => x && x.url);
  return list.find((x) => !x.durationSec || x.durationSec <= max) || null;
}

/**
 * v2.6.223 · Duración de un link pegado (best-effort, ≤8 s): se busca el
 * ID con las APIs de búsqueda y se toma el resultado con ese mismo ID.
 * null si no se pudo saber (la API 1.6.3 igual rechaza >1 h con TOO_LONG).
 */
async function linkDurationSec(videoId, search = ytSearch.searchVideos) {
  try {
    const items = await Promise.race([
      search(videoId),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), LINK_META_TIMEOUT_MS)),
    ]);
    const hit = (items || []).find((x) => x && (x.videoId === videoId || ytSearch.extractVideoId(x.url || "") === videoId));
    return hit?.durationSec || null;
  } catch {
    return null;
  }
}

/**
 * Arranca la consulta a las APIs YA (sin esperar a la vista previa ni a la metadata)
 * y devuelve un generador que entrega los candidatos en el mismo orden de siempre.
 */
function startCandidates(videoUrl, opts) {
  const { iterVideoCandidates } = require("../lib/ytVideoDl");
  const it = iterVideoCandidates(videoUrl, opts)[Symbol.asyncIterator]();
  const firstP = it.next();
  firstP.catch(() => {}); // evita "unhandled rejection" si falla antes de usarse
  return (async function* () {
    let r = await firstP;
    while (!r.done) {
      yield r.value;
      r = await it.next();
    }
  })();
}

module.exports = {
  resolveVideoInfo,
  sendVideoByUrl,
  _pickUnderLimit: pickUnderLimit,
  _linkDurationSec: linkDurationSec,
  _tooLongMessage: tooLongMessage,
  _MP4_DEADLINE_MS: MP4_DEADLINE_MS,
  name: ["mp4", "ytmp4", "play2", "playvideo"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const query = args.join(" ").trim();
    if (!query) {
      return reply({
        text: buildUsageCard("video", { usedPrefix, command }),
      });
    }

    if (react) await react("🎬");

    const T0 = Date.now();
    const lap = (l) => console.log(`[mp4][tiempo] ${l}: ${((Date.now() - T0) / 1000).toFixed(1)}s`);
    // v2.6.223 · tope total: pasado MP4_DEADLINE_MS se avisa y no se envía tarde.
    let cancelled = false;
    let deadlineTimer;
    const deadlineP = new Promise((_, rej) => {
      deadlineTimer = setTimeout(() => {
        cancelled = true;
        const e = new Error(
          `La descarga tardó más de ${Math.round(MP4_DEADLINE_MS / 1000)} s y la cancelé. Si el video es largo, el servidor lo sigue preparando: prueba de nuevo en 1-2 min.`
        );
        e.userFacing = true;
        rej(e);
      }, MP4_DEADLINE_MS);
    });
    deadlineP.catch(() => {});
    const budgetMs = Math.max(30_000, MP4_DEADLINE_MS - 10_000);
    const work = (async () => {
      const videoId = extractVideoId(query);

      // Si es un link de YouTube, las APIs se consultan YA, en paralelo con la metadata.
      const linkKeyEarly = videoId ? "vlink:" + videoId : null;
      const cachedEarly = linkKeyEarly ? linkCache.get(linkKeyEarly) : null;
      const earlyCandidates = videoId && !cachedEarly ? startCandidates(`https://youtu.be/${videoId}`, { budgetMs }) : null;
      // v2.6.223 · duración del link pegado en paralelo (antes no se miraba).
      const linkDurP = videoId && !cachedEarly ? linkDurationSec(videoId) : Promise.resolve(null);

      // Búsqueda cacheada 10 min (misma consulta → sin buscar de nuevo)
      const infoKey = "vinfo:" + query.toLowerCase();
      let info = linkCache.get(infoKey);
      if (!info) {
        info = await resolveVideoInfo(query);
        linkCache.set(infoKey, info);
      }
      lap("búsqueda");
      console.log(`[mp4] búsqueda fuente=${info.source || "?"}`);

      const durSec = info.durationSec || (await linkDurP);
      if (durSec && durSec > MAX_DURATION_SEC) {
        throw tooLongError(durSec);
      }

      // ── Miniatura EN PARALELO con la consulta a las APIs (no la bloquea) ──
      // v2.6.147: sin mensaje previo. Antes la vista previa mandaba la
      // tarjeta (texto + foto) y el video repetía los datos en su
      // caption: salían 2 mensajes. Ahora solo se baja la miniatura
      // para el jpegThumbnail del único mensaje final.
      const previewP = require("../lib/downloadCard")
        .sendPreview(sock, from, msg, "video", info)
        .catch((thumbErr) => console.warn(`[mp4] miniatura falló:`, thumbErr?.message));

      // Candidatos: link cacheado → (arranque anticipado | cascada), MISMO orden de siempre
      const realId = extractVideoId(info.url) || videoId;
      const linkKey = "vlink:" + realId;
      const baseCandidates =
        earlyCandidates && realId === videoId ? earlyCandidates : startCandidates(info.url, { budgetMs });
      const candidates = (async function* () {
        const cached = linkCache.get(linkKey);
        if (cached) yield { ...cached, fromCache: true };
        yield* baseCandidates;
      })();

      let sent = false;
      let usedSource = "?";
      const failures = [];
      const recordFailure = (source, message) =>
        failures.push({ source: source || "descarga", message: String(message || "falló"), index: failures.length });

      try {
        for await (const result of candidates) {
          lap(`API devolvió link (${result.source}${result.fromCache ? ", caché" : ""})`);
          const urls =
            Array.isArray(result.mirrors) && result.mirrors.length
              ? result.mirrors
              : [result.dl].filter(Boolean);
          const title = result.title || info.title || "Video";

          for (const mediaUrl of urls) {
            if (cancelled) break;
            try {
              // v2.6.129: verificar que el enlace sea un video real antes de
              // enviarlo (un proveedor devolvió un archivo de 1,7 KB que
              // WhatsApp no podía reproducir: «no se ve el vídeo»).
              // Probe solo si no es CDN conocido (ahorra 1-2s en el caso rápido)
              const skipProbe = /tmpfiles\.org|catbox|litterbox|uguu|filebin|permafrost/i.test(mediaUrl);
              if (!skipProbe) {
                try {
                  const probe = await fetch(mediaUrl, {
                    headers: { Range: "bytes=0-1023", "User-Agent": "Mozilla/5.0" },
                    signal: AbortSignal.timeout(6_000),
                  });
                  if (probe.ok) {
                    const head = Buffer.from(await probe.arrayBuffer());
                    const len = Number(probe.headers.get("content-range")?.split("/")[1] || probe.headers.get("content-length") || 0);
                    const isMp4 = head.subarray(4, 8).toString("latin1") === "ftyp";
                    const isWebm = head[0] === 0x1a && head[1] === 0x45;
                    if (head.length > 20 && !isMp4 && !isWebm) throw new Error("el enlace no es un video real");
                    if (len && len < 50_000) throw new Error(`video demasiado pequeño (${len} bytes)`);
                  }
                } catch (probeErr) {
                  if (/no es un video|demasiado pequeño/i.test(String(probeErr?.message || ""))) throw probeErr;
                }
              }
              // Sin URL en el log: puede llevar tokens y los logs se comparten en capturas.
              console.log(`[mp4] enviando vía ${result.source}`);
              const preview = await previewP;
              const thumbBuf = Buffer.isBuffer(preview) ? preview : preview?.thumb;
              const mode = await sendVideoByUrl(sock, from, msg, mediaUrl, {
                title,
                quality: result.quality,
                thumb: thumbBuf || undefined,
                caption: buildFinalCaption("video", { ...info, title }, result.source),
              });
              usedSource = result.source;
              if (!result.fromCache) linkCache.set(linkKey, { ...result, mirrors: [mediaUrl], dl: mediaUrl });
              lap("video enviado");
              console.log(`[mp4] OK fuente=${usedSource} modo=${mode}`);
              sent = true;
              break;
            } catch (e) {
              if (result.fromCache) linkCache.del(linkKey);
              recordFailure(result.source, e.message);
              console.warn(`[mp4] fallo ${result.source}:`, e.message);
            }
          }
          if (sent) break;
        }
      } catch (e) {
        // v2.6.223 · La API dijo que es demasiado largo: mensaje claro, sin respaldos.
        if (e?.code === "TOO_LONG" || e?.status === 413) throw tooLongError(e.durationSec || null);
        // La cascada lanzó (ninguna API dio link): sus fallos por fuente
        // vienen en e.failures cuando hedge los anotó.
        if (Array.isArray(e.failures) && e.failures.length) {
          for (const f of e.failures) recordFailure(f.name || f.source, f.message);
        } else {
          recordFailure("descarga", e.message);
        }
      }

      if (cancelled) return;
      if (!sent) {
        // Resumen por fuente, saneado (nunca el error crudo con volcados).
        const noSpace = failures.some((f) => /sin espacio|no space left|NO_SPACE/i.test(f.message));
        throw new Error(
          `No se pudo enviar el video.${noSpace ? "\n⚠️ El servidor de descargas está sin espacio ahora mismo; prueba en unos minutos." : ""}\n${summarizeFailures(failures, 168)}`
        );
      }

      if (react) await react("✅");
    })();
    work.catch(() => {});
    try {
      await Promise.race([work, deadlineP]);
    } catch (error) {
      console.error(`Error en el comando ${command}:`, error);
      if (react) await react("❌");
      await reply({
        text: buildErrorCard("video", { errorMessage: error.message }),
      });
    } finally {
      clearTimeout(deadlineTimer);
    }
  },
};
