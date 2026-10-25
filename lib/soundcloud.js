// lib/soundcloud.js
//
// Portado de Yuta-Okotsu-Bot-MD (plugins/dl/scdl.js + scsearch.js) a
// CommonJS. A diferencia de los demás descargadores de Nightdrive-bot, este
// NO depende de EvoGB/StellarWA/api.alyacore.xyz: obtiene su propio
// client_id público scrapeando soundcloud.com y llama directo a la API v2
// de SoundCloud (api-v2.soundcloud.com), sin API key propia.
//
// Usado por !scdl / !sc (descargar por URL) y !scsearch / !scbuscar (buscar).

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

let cachedClientId = null;
let cacheTime = 0;
const CLIENT_ID_TTL = 60 * 60 * 1000; // 1 hora

async function getClientId() {
  if (cachedClientId && Date.now() - cacheTime < CLIENT_ID_TTL) return cachedClientId;

  const htmlRes = await fetch("https://soundcloud.com", { headers: { "user-agent": UA } });
  const html = await htmlRes.text();

  const scripts = [...html.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);

  for (const script of scripts.slice(-3)) {
    try {
      const jsRes = await fetch(script, { headers: { "user-agent": UA } });
      const js = await jsRes.text();
      const match = js.match(/client_id:"([a-zA-Z0-9]+)"/);
      if (match) {
        cachedClientId = match[1];
        cacheTime = Date.now();
        return cachedClientId;
      }
    } catch {
      // sigue con el siguiente script
    }
  }
  throw new Error("No se pudo obtener el client_id de SoundCloud");
}

function msToTime(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function isSoundcloudUrl(text) {
  return /soundcloud\.com\//i.test(String(text || ""));
}

/** Resuelve una URL de SoundCloud y descarga el audio a Buffer. */
async function soundcloudDownload(url) {
  const clientId = await getClientId();

  const resolveRes = await fetch(
    `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(url.trim())}&client_id=${clientId}`,
    { headers: { "user-agent": UA } },
  );
  if (!resolveRes.ok) throw new Error(`SoundCloud resolve HTTP ${resolveRes.status}`);
  const track = await resolveRes.json();
  if (!track || track.kind !== "track") throw new Error("No se encontró el track en esa URL.");

  const transcodings = track.media?.transcodings || [];
  const mp3 = transcodings.find((t) => t.format?.mime_type === "audio/mpeg" && t.format?.protocol === "progressive");
  if (!mp3) throw new Error("Este track solo tiene stream HLS; no se puede descargar directo.");

  const streamMetaRes = await fetch(`${mp3.url}?client_id=${clientId}`, { headers: { "user-agent": UA } });
  if (!streamMetaRes.ok) throw new Error(`SoundCloud stream HTTP ${streamMetaRes.status}`);
  const streamMeta = await streamMetaRes.json();
  if (!streamMeta?.url) throw new Error("SoundCloud no devolvió una URL de audio.");

  const audioRes = await fetch(streamMeta.url, { headers: { "user-agent": UA } });
  if (!audioRes.ok) throw new Error(`No se pudo descargar el audio (HTTP ${audioRes.status})`);
  const buffer = Buffer.from(await audioRes.arrayBuffer());

  return {
    title: track.title || "SoundCloud",
    artist: track.user?.username || "Desconocido",
    duration: msToTime(track.duration || 0),
    plays: track.playback_count ?? null,
    likes: track.likes_count ?? null,
    thumbnail: track.artwork_url ? track.artwork_url.replace("large", "t500x500") : null,
    buffer,
    mimetype: "audio/mp4",
  };
}

/** Busca tracks por texto y devuelve una lista liviana (sin descargar). */
async function soundcloudSearch(query, limit = 5) {
  const clientId = await getClientId();
  const res = await fetch(
    `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${clientId}&limit=${limit}`,
    { headers: { "user-agent": UA } },
  );
  if (!res.ok) throw new Error(`SoundCloud search HTTP ${res.status}`);
  const data = await res.json();
  const results = data.collection || [];
  if (!results.length) throw new Error("No se encontraron resultados.");

  return results.map((t) => ({
    title: t.title,
    artist: t.user?.username || "Desconocido",
    duration: msToTime(t.duration || 0),
    url: t.permalink_url,
  }));
}

module.exports = { isSoundcloudUrl, soundcloudDownload, soundcloudSearch, getClientId };
