// plugins/alyacorePack.js
// Comandos nuevos con Alyacore (2026-11-25, Ellen):
//   !wallpaper / !wp / !fondo <búsqueda>     → /search/wallpaper
//   !cosplay <búsqueda>                       → /search/cosplaytele
//   !capcut / !cc <link de plantilla>         → /dl/capcut
//   !deezer / !dz <link de track de Deezer>   → /dl/deezer
//   !fbmp3 / !fbaudio <link de Facebook>      → /dl/facebookmp3
const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
const { getBuffer } = require("../lib/getBuffer");
const { toSansBold, FRAME_TOP, FRAME_BOTTOM } = require("../lib/downloadCard");
const { buildSongAudioMessage, fetchLyrics, prepareTaggedSong } = require("../lib/songSend");

const cleanErr = (e) =>
  String(e?.message || e)
    .replace(/^Alyacore[^:]*falló:\s*/i, "")
    .replace(/\S+…\/\w+:\s*/g, "")
    .split(" | ")[0]
    .replace(/\{.*$/, "")
    .trim()
    .slice(0, 160);

const card = (title, lines) =>
  `${FRAME_TOP}\n┊ ❄️ ⌈ ${toSansBold(title)} ⌋\n${lines.map((l) => `┊ ${l}`).join("\n")}\n${FRAME_BOTTOM}`;

const firstUrl = (t) => (String(t || "").match(/https?:\/\/\S+/) || [null])[0];

async function sendImage(sock, from, msg, url, caption) {
  let img = { url };
  try {
    const buf = await getBuffer(url, { timeoutMs: 45_000 });
    if (buf && buf.length > 500) img = buf;
  } catch (_) {}
  return sock.sendMessage(from, { image: img, caption }, { quoted: msg });
}

// ── Wallpaper ──────────────────────────────────────────────────────────────
async function cmdWallpaper({ sock, from, msg, text, usedPrefix, command, react, reply }) {
  if (!text) return reply({ text: card("WALLPAPER", [`✎ Uso: \`${usedPrefix}${command} esdeath\``]) });
  await react("🔍");
  let r;
  for (let i = 0; i < 2 && !r; i++) {
    try { r = await fetchAlyacoreDl("/search/wallpaper", { query: text }, { timeoutMs: 40_000 }); }
    catch (e) { if (i === 1) throw e; await new Promise((s) => setTimeout(s, 1500)); }
  }
  const body = r.json || {};
  let list = body.data ?? body.result ?? body.results ?? [];
  if (list && !Array.isArray(list)) list = list.images || list.results || list.data || [list];
  const urls = list
    .map((x) => (typeof x === "string" ? x : x?.image || x?.url || x?.src || x?.thumbnail || pickDlUrl(x)))
    .filter(Boolean);
  if (!urls.length) { await react("❌"); return reply({ text: `❌ No encontré wallpapers de *${text}*.` }); }
  const pick = urls.sort(() => Math.random() - 0.5).slice(0, 3);
  for (const [i, u] of pick.entries()) {
    await sendImage(sock, from, msg, u, i === 0 ? `🖼️ *Wallpaper* — ${text}` : undefined);
  }
  await react("✅");
}

// ── Cosplay (cosplaytele) ──────────────────────────────────────────────────
async function cmdCosplay({ sock, from, msg, text, args, usedPrefix, command, react, reply }) {
  if (!text) return reply({ text: card("COSPLAY", [`✎ Uso: \`${usedPrefix}${command} esdeath\``, `Opcional: cantidad al final (máx 10), ej. \`${usedPrefix}${command} esdeath 5\``]) });
  let n = 4;
  let q = text;
  if (/^\d+$/.test(args[args.length - 1] || "") && args.length > 1) {
    n = Math.min(10, Math.max(1, parseInt(args[args.length - 1], 10)));
    q = args.slice(0, -1).join(" ");
  }
  await react("🔍");
  const r = await fetchAlyacoreDl("/search/cosplaytele", { query: q }, { timeoutMs: 45_000 });
  const j = r.json || {};
  const imgs = j.results?.images || j.data?.images || [];
  if (!imgs.length) { await react("❌"); return reply({ text: `❌ No encontré cosplays de *${q}*.` }); }
  const pick = imgs.slice(0, n);
  for (const [i, u] of pick.entries()) {
    await sendImage(sock, from, msg, u, i === 0 ? `📸 *${j.title || q}*\n${pick.length}/${j.total_images || imgs.length} fotos` : undefined);
  }
  await react("✅");
}

// ── CapCut ─────────────────────────────────────────────────────────────────
async function cmdCapcut({ sock, from, msg, text, usedPrefix, command, react, reply }) {
  const url = firstUrl(text);
  if (!url || !/capcut/i.test(url)) return reply({ text: card("CAPCUT", [`Envía el link de una plantilla de CapCut.`, `✎ Uso: \`${usedPrefix}${command} https://www.capcut.com/t/...\``]) });
  await react("⏳");
  const r = await fetchAlyacoreDl("/dl/capcut", { url }, { timeoutMs: 90_000 });
  const d = r.data || r.json || {};
  const video = d.video || d.videoUrl || d.video_url || d.originalVideoUrl || d.url || pickDlUrl(d);
  if (!video) throw new Error("CapCut no devolvió video");
  const { downloadAndNormalizeVideo } = require("../lib/videoNormalize");
  const buf = await downloadAndNormalizeVideo(video, "https://www.capcut.com/");
  const cap = [`🎬 *${d.title || "CapCut"}*`, d.author?.name || d.author ? `👤 ${d.author?.name || d.author}` : null, d.usage || d.uses ? `🔁 ${d.usage || d.uses} usos` : null].filter(Boolean).join("\n");
  await sock.sendMessage(from, { video: buf, mimetype: "video/mp4", caption: cap }, { quoted: msg });
  await react("✅");
}

// ── Deezer ─────────────────────────────────────────────────────────────────
async function cmdDeezer({ sock, from, msg, text, usedPrefix, command, react, reply }) {
  const url = firstUrl(text);
  if (!url || !/deezer\.com\/(\w+\/)?track\//i.test(url)) {
    return reply({ text: card("DEEZER", [`Envía el link de una canción de Deezer.`, `✎ Uso: \`${usedPrefix}${command} https://www.deezer.com/track/3135556\``]) });
  }
  await react("⏳");
  const r = await fetchAlyacoreDl("/dl/deezer", { url }, { timeoutMs: 60_000 });
  const t = r.json?.data?.track || r.data?.track || r.data || {};
  const audio = r.json?.data?.download || r.json?.data?.dl || t.download || t.dl || t.preview;
  if (!audio) throw new Error("Deezer no devolvió audio");
  const isPreview = audio === t.preview;
  const mins = t.duration ? `${Math.floor(t.duration / 60)}:${String(t.duration % 60).padStart(2, "0")}` : "?";
  const cover = t.album?.cover_big || t.album?.cover_xl || t.album?.cover_medium;
  const info = [
    `🎵 *${t.title || "Deezer"}*`,
    t.artist?.name ? `👤 ${t.artist.name}` : null,
    t.album?.title ? `💿 ${t.album.title}` : null,
    `⏱️ ${mins}${t.release_date ? ` · 📅 ${t.release_date}` : ""}`,
    isPreview ? `\n_Deezer solo entrega una vista previa de 30 s._` : null,
  ].filter(Boolean).join("\n");
  if (cover) await sendImage(sock, from, msg, cover, info);
  else await reply({ text: info });
  const songMeta = { title: t.title, artist: t.artist?.name, duration: mins, thumbnail: cover, lyrics_embedded: Boolean(r.data?.lyrics_embedded || r.json?.data?.lyrics_embedded || t.lyrics_embedded), sourceUrl: url };
  const lyricsP = fetchLyrics(songMeta).catch(() => null);
  const buf = await getBuffer(audio, { timeoutMs: 60_000 });
  const tagged = await prepareTaggedSong(buf, songMeta, { lyricsP });
  await sock.sendMessage(from, buildSongAudioMessage(tagged.buffer, songMeta), { quoted: msg });
  await react("✅");
}

// ── Facebook MP3 ───────────────────────────────────────────────────────────
async function cmdFbMp3({ sock, from, msg, text, usedPrefix, command, react, reply }) {
  const url = firstUrl(text);
  if (!url || !/facebook\.com|fb\.watch|fb\.com/i.test(url)) return reply({ text: card("FACEBOOK MP3", [`✎ Uso: \`${usedPrefix}${command} <link de Facebook>\``]) });
  await react("⏳");
  const r = await fetchAlyacoreDl("/dl/facebookmp3", { url }, { timeoutMs: 90_000 });
  const d = r.data || r.json || {};
  const audio = d.audio || d.mp3 || d.dl || d.download || d.url || pickDlUrl(d);
  if (!audio) throw new Error("Facebook no devolvió audio");
  const buf = await getBuffer(audio, { timeoutMs: 120_000 });
  await sock.sendMessage(from, buildSongAudioMessage(buf, { title: d.title || "facebook", thumbnail: d.thumbnail || d.cover, sourceUrl: url }), { quoted: msg });
  await react("✅");
}

const ROUTES = {
  wallpaper: cmdWallpaper, wallpapers: cmdWallpaper, wp: cmdWallpaper, fondo: cmdWallpaper,
  cosplay: cmdCosplay,
  capcut: cmdCapcut, cc: cmdCapcut,
  deezer: cmdDeezer, dz: cmdDeezer,
  fbmp3: cmdFbMp3, fbaudio: cmdFbMp3, facebookmp3: cmdFbMp3,
};

module.exports = {
  name: Object.keys(ROUTES),
  category: "descargas",
  desc: "Wallpapers, cosplay, CapCut, Deezer y audio de Facebook (Alyacore)",
  async run(ctx) {
    const { sock, from, msg, args = [], command } = ctx;
    const react = async (e) => { try { await sock.sendMessage(from, { react: { text: e, key: msg.key } }); } catch (_) {} };
    const reply = ctx.reply || ((c) => sock.sendMessage(from, c, { quoted: msg }));
    const text = (ctx.text ?? args.join(" ")).trim();
    const fn = ROUTES[String(command || "").toLowerCase()];
    if (!fn) return;
    try {
      await fn({ ...ctx, args, text, react, reply });
    } catch (e) {
      console.error(`[alyacorePack/${command}]`, e?.message || e);
      await react("❌");
      await reply({ text: `❌ No pude completar *${command}*.\n_${cleanErr(e) || "Error desconocido"}_` });
    }
  },
};
