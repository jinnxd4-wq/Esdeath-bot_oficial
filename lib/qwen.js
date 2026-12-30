// lib/qwen.js
// 2026-11-25 (Ellen): APIs de IA anteriores eliminadas (ES-DEATH.API
// /api/qwen, Pollinations, AI Horde, OptiShield IA). !qwen y la
// generación/edición de imágenes usan ahora lib/aiProvider.js.
// Se conservan los nombres exportados para no tocar main.js.

const { systemPrompt, ownerContext } = require("./esdeathPersonality");
const aiProvider = require("./aiProvider");

const MAX_HISTORY = 8;
/** userId → historial corto [{ role, content }] */
const threads = new Map();

function qwenUserId(sender, chatId) {
  return `${sender || "anon"}__${chatId || "global"}`;
}

async function askQwen(userId, message, opts = {}) {
  const trimmed = (message || "").trim();
  if (!trimmed) throw new Error("Escribe algo para preguntarle a la IA.");
  const sys =
    opts.systemOverride ||
    systemPrompt({ isOwner: opts.isOwner, runtimeContext: opts.runtimeContext, catalogContext: opts.catalogContext, shortCatalogContext: opts.shortCatalogContext });
  const history = opts.agentMode ? [] : threads.get(userId) || [];
  const prompt = !opts.systemOverride && opts.isOwner ? `${ownerContext(opts.isOwner)}\n${trimmed}` : trimmed;
  const r = await aiProvider.chat({ system: sys, history, prompt });
  if (!opts.agentMode) {
    const next = [...history, { role: "user", content: trimmed }, { role: "assistant", content: r.text }];
    while (next.length > MAX_HISTORY * 2) next.shift();
    threads.set(userId, next);
    if (r.thinking) return `🤔 *Pensamiento:*\n${r.thinking}\n\n💬 *Respuesta:*\n${r.text}`;
  }
  return r.text;
}

async function resetQwenSession(userId) {
  threads.delete(userId);
}

async function uploadBufferForQwen(buffer, mimetype) {
  // 0) Permafrost CDN propio (si hay PERMAFROST_API_KEY en config.js)
  try {
    const pf = require("./permafrostCdn");
    if (pf.enabled()) {
      const r = await pf.upload(buffer, mimetype || "image/jpeg", { retention: "1d" });
      if (r?.url) return r.url;
    }
  } catch (_) {}
  const ext = (mimetype || "image/jpeg").split("/")[1]?.split(";")[0] || "jpg";
  const filename = `esdeath_qwen_${Date.now()}.${ext}`;
  try {
    const form = new FormData();
    form.append("files[]", new Blob([buffer], { type: mimetype }), filename);
    const res = await fetch("https://uguu.se/upload.php", { method: "POST", body: form, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.files?.[0]?.url || null;
  } catch (_) {
    return null;
  }
}

/** Convierte un data URI (data:mime;base64,xxxx) en { buffer, mimetype }. */
function dataUriToBuffer(dataUri) {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUri || "");
  if (!match) throw new Error("Imagen de referencia inválida.");
  return { mimetype: match[1], buffer: Buffer.from(match[2], "base64") };
}

/** Acorta strings larguísimos (URLs firmadas de OSS, etc.) dentro de un valor
 * cualquiera, para que el detalle técnico no se gaste todo el presupuesto de
 * caracteres mostrando una sola URL entera. */
/**
 * Genera o edita una imagen con el proveedor de IA configurado.
 * @returns {Promise<{ images: string[], answer?: string, editedFromReference: boolean, hadReferenceImage: boolean, referenceUrl: string|null }>}
 */
async function generateOrEditImage(userId, prompt, imageDataUri, onStep = () => {}) {
  const trimmed = (prompt || "").trim();
  if (!trimmed) throw new Error("Escribe una descripción o instrucción para la imagen.");
  if (!aiProvider.isImageConfigured()) {
    throw new Error("⚠️ La IA de imagen no está configurada todavía. Agrega la nueva API en settings.js → ai.image.");
  }

  let referenceUrl = null;
  if (imageDataUri) {
    const { buffer, mimetype } = dataUriToBuffer(imageDataUri);
    onStep("subiendo tu foto");
    console.log(`[editar] 1/3 subiendo foto (${buffer.length} bytes)`);
    referenceUrl = await uploadBufferForQwen(buffer, mimetype);
    // Sin URL no hay edición: mejor avisar que generar otra imagen distinta.
    if (!referenceUrl) throw new Error("No pude subir tu imagen para editarla. Inténtalo de nuevo en unos minutos.");
  }

  onStep("esperando a la API de imagen");
  console.log(`[editar] 2/3 esperando a la API de imagen (foto: ${referenceUrl || "sin foto"})`);
  const t0 = Date.now();
  let raw;
  try {
    raw = await aiProvider.image({ prompt: trimmed, imageUrl: referenceUrl });
  } catch (e) {
    console.log(`[editar] la API falló a los ${Math.round((Date.now() - t0) / 1000)} s: ${e.message}`);
    throw e;
  }
  console.log(`[editar] 3/3 la API respondió en ${Math.round((Date.now() - t0) / 1000)} s, enviando`);
  // Si la API devuelve base64, se sube para tener una URL (main.js envía { image: { url } }).
  const images = [];
  for (const x of raw) {
    if (x.startsWith("data:")) {
      const { buffer, mimetype } = dataUriToBuffer(x);
      const url = await uploadBufferForQwen(buffer, mimetype);
      if (!url) throw new Error("La imagen se creó, pero no pude subirla. Inténtalo de nuevo.");
      images.push(url);
    } else images.push(x);
  }
  return {
    images,
    answer: referenceUrl ? "✏️ Imagen editada." : "🎨 Imagen generada.",
    editedFromReference: !!imageDataUri,
    hadReferenceImage: !!imageDataUri,
    referenceUrl,
  };
}

module.exports = { askQwen, resetQwenSession, generateOrEditImage, qwenUserId };
