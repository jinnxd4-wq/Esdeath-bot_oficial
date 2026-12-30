// plugins/aiImage.js
// !img / !genimg / !iaimg / !editarimg — crear o editar imágenes
// 2026-11-25 (Ellen): ya no usa ES-DEATH.API; usa lib/aiProvider.js.
const aiProvider = require("../lib/aiProvider");

async function fetchImageBuffer(url) {
  const m = /^data:[^;]+;base64,(.+)$/s.exec(url || "");
  if (m) return Buffer.from(m[1], "base64");
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    Referer: "https://www.google.com/",
  };
  if (/pollinations\.ai/i.test(url)) headers.Referer = "https://pollinations.ai/";
  if (/googleusercontent\.com|gg-dl/i.test(url)) {
    headers.Referer = "https://gemini.google.com/";
  }

  const res = await fetch(url, {
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`No se pudo descargar la imagen (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500) throw new Error("Imagen vacía");
  return buf;
}

module.exports = {
  // v2.6.205 · sin "img": !img/!imagen es la búsqueda de imágenes del switch (main.js).
  name: ["genimg", "iaimg", "editarimg", "imgia", "editimg"],
  category: "ia",
  desc: "Genera o edita imágenes con IA",
  async run(ctx) {
    const { sock, from, msg, text, command, args, rawText, reply } = ctx;
    const prompt = String(rawText ?? text ?? args?.join?.(" ") ?? "").trim();
    if (!prompt) {
      await sock.sendMessage(
        from,
        {
          text:
            "🎨 *IA Imagen*\n\n" +
            "• Crear: `!img un gato astronauta`\n" +
            "• Editar: responde a una foto con `!editarimg ponle gafas`\n" +
            "  (o incluye URL: `!editarimg ponle gafas https://...)`\n",
        },
        { quoted: msg },
      );
      return;
    }

    let imageUrl = null;
    const urlMatch = prompt.match(/https?:\/\/\S+/);
    if (urlMatch) imageUrl = urlMatch[0].replace(/[)>.,]+$/, "");

    const isEditCmd = /editar|editimg/i.test(String(command || ""));

    await sock.sendMessage(
      from,
      { text: isEditCmd || imageUrl ? "✏️ Editando imagen..." : "🎨 Generando imagen..." },
      { quoted: msg },
    );

    try {
      const cleanPrompt = prompt.replace(/https?:\/\/\S+/g, "").trim() || prompt;
      // Preferir flux en edición sin URL pública (más fiable para WhatsApp)
      const engine = imageUrl ? "auto" : isEditCmd ? "flux" : "auto";
      const candidates = await aiProvider.image({
        prompt: isEditCmd ? `${cleanPrompt}. Photo edit: ${cleanPrompt}` : cleanPrompt,
        imageUrl: imageUrl || undefined,
        width: 768,
        height: 768,
      });
      const data = { source: "IA" };
      void engine;

      let sent = false;
      let lastErr = null;
      for (const url of candidates) {
        if (!url || typeof url !== "string") continue;
        try {
          const buffer = await fetchImageBuffer(url);
          await sock.sendMessage(
            from,
            {
              image: buffer,
              caption: `✅ *${data.source || "IA"}*\n${cleanPrompt.slice(0, 200)}`,
            },
            { quoted: msg },
          );
          sent = true;
          break;
        } catch (e) {
          lastErr = e;
        }
      }

      if (!sent) {
        if (candidates[0]) {
          await sock.sendMessage(
            from,
            {
              text:
                `⚠️ No pude adjuntar la imagen (el host bloquea la descarga).\n` +
                `Ábrela aquí:\n${candidates[0]}`,
            },
            { quoted: msg },
          );
          return;
        }
        throw lastErr || new Error("La API no devolvió imagen");
      }
    } catch (e) {
      await sock.sendMessage(
        from,
        { text: `❌ IA imagen: ${e.message || e}` },
        { quoted: msg },
      );
    }
  },
};
