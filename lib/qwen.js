// lib/qwen.js
// Integración de Qwen vía la API pública "Ellen" (Next.js en Vercel), que a
// su vez habla con chat.qwen.ai usando una sesión propia (QWEN_SESSION).
//
// Contrato CONFIRMADO leyendo el código fuente real de esa API (route.ts +
// qwen.ts), no adivinado:
//
//   POST /api/qwen
//     body (JSON):
//       { prompt }                                  → chatType se infiere solo ("t2t" si no hay imagen)
//       { prompt, files:[{url}] }                    → si el prompt "suena" a edición, infiere "image_edit"
//       { prompt, chatType, files:[{url}], size }    → forzar el modo a mano (lo que usamos acá)
//       { chatId, parentId, prompt }                 → continuar una conversación ya abierta
//
//   Respuesta (SIEMPRE plana, no hay envoltorio {data:{...}}):
//     {
//       success: true,
//       text: "...",           ← la respuesta de texto (OJO: se llama "text", no "answer")
//       thinking?: "...",
//       images?: [{ url, cdn? }, ...],
//       files?: [...],
//       chatId, parentId, responseId, model, chatType,
//       next: { chatId, parentId }   ← mismo chatId/parentId, por comodidad
//     }
//     En error: { success: false, error: "mensaje" }  (HTTP 401/400/502 según el caso)
//
//   Detalle importante encontrado en el código (qwenChat en qwen.ts):
//     const chatModel = vision && chatType !== 'image_edit' ? imageModel : model
//   Es decir: para chatType "t2i" SÍ usa el modelo de imagen (qwen-image-2.0-pro)
//   por defecto, pero para "image_edit" NO — usa el modelo de chat genérico
//   (qwen3.8-max) salvo que nosotros mandemos `model` explícito en el body.
//   Por eso forzamos `model: "qwen-image-2.0-pro"` en nuestras peticiones de
//   image_edit: sin esto, las ediciones salen débiles/casi sin cambios.

// Migrado a esdeath-api (misma API propia usada para descargas). El
// contrato de /api/qwen es idéntico al de la API Ellen anterior.
const BASE_URL = (process.env.ESDEATH_API_BASE || "https://apiowo.vercel.app").replace(/\/$/, "");
const API_KEY =
  process.env.ESDEATH_API_KEY ||
  "";
const IMAGE_EDIT_MODEL = process.env.ELLEN_QWEN_IMAGE_EDIT_MODEL || "qwen-image-2.0-pro";

const REQUEST_TIMEOUT_MS = 120_000; // generación/edición de imagen puede tardar

/** Guarda { chatId, parentId } por userId para continuar la conversación de !qwen. */
const threads = new Map();

async function rawFetch(body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers = { "Content-Type": "application/json" };
    if (API_KEY) headers["x-api-key"] = API_KEY;
    const res = await fetch(`${BASE_URL}/api/qwen`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await res.text();
    return { res, raw };
  } finally {
    clearTimeout(timer);
  }
}

// Errores que la propia API devuelve (success:false) pero que en la práctica
// son fallos transitorios de su lado (su servidor no pudo contactar a
// chat.qwen.ai en ese instante, timeout, red) — vale la pena reintentar antes
// de darse por vencido. Esto NO incluye rechazos de contenido (data_inspection_failed)
// ni errores de validación (esos no se arreglan reintentando).
const TRANSIENT_ERROR_PATTERNS = [
  /fetch failed/i,
  /timeout/i,
  /ECONNRESET/i,
  /ECONNREFUSED/i,
  /socket hang up/i,
  /error de comunicaci[oó]n con qwen/i,
];

function isTransientError(json) {
  const msg = json?.error || json?.message || "";
  return TRANSIENT_ERROR_PATTERNS.some((re) => re.test(msg));
}

async function apiRequest(body, attempt = 1) {
  let res, raw;
  try {
    ({ res, raw } = await rawFetch(body));
  } catch (networkError) {
    // Cold start / hiccup puntual de nuestra propia conexión: un reintento.
    await new Promise((r) => setTimeout(r, 3000));
    ({ res, raw } = await rawFetch(body));
  }

  let json;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(`Respuesta no-JSON de la API: ${raw.slice(0, 300)}`);
  }

  if (!res.ok || json?.success === false) {
    if (isTransientError(json) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 2500 * attempt));
      return apiRequest(body, attempt + 1);
    }
    const errMsg = json?.error || json?.message || `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return json;
}

/** Genera un userId estable por chat+remitente (aísla el hilo de conversación). */
function qwenUserId(sender, chatId) {
  return `${sender || "anon"}__${chatId || "global"}`;
}

/**
 * Chatea con Qwen, continuando el hilo previo de ese userId si existe.
 * @param {string} userId - Identificador de sesión (ver qwenUserId).
 * @param {string} message - Pregunta/mensaje del usuario.
 * @returns {Promise<string>} Respuesta (incluye el "pensamiento" si la API lo devuelve).
 */
async function askQwen(userId, message) {
  const trimmed = (message || "").trim();
  if (!trimmed) throw new Error("Escribe algo para preguntarle a Qwen.");

  // 1) API Qwen/OptiShield (si está viva)
  try {
    const thread = threads.get(userId);
    const body = { prompt: trimmed, chatType: "t2t" };
    if (thread?.chatId) body.chatId = thread.chatId;
    if (thread?.parentId) body.parentId = thread.parentId;

    const data = await apiRequest(body);
    const answer = data.text;
    if (answer) {
      if (data.chatId) {
        threads.set(userId, { chatId: data.chatId, parentId: data.parentId ?? null });
      }
      if (data.thinking) {
        return `🤔 *Pensamiento:*\n${data.thinking}\n\n💬 *Respuesta:*\n${answer}`;
      }
      return String(answer);
    }
  } catch (_) {
    // continúa al fallback gratuito
  }

  // 2) Fallback gratuito Pollinations
  const { freeChat } = require("./freeAi");
  return freeChat(trimmed, {
    system: "Eres Esdeath. Tu único nombre es Esdeath. Fuiste creada por Jinn. " +
      "No eres ChatGPT, no eres GPT, no eres OpenAI, no eres Claude, no eres Gemini, no eres Qwen, no eres DeepSeek, no eres un modelo genérico. " +
      "Eres Esdeath, una inteligencia artificial del bot de WhatsApp Esdeath, desarrollada y creada por Jinn. " +
      "Cuando te pregunten quién eres, qué eres, tu nombre, tu identidad o quién te creó / programó / desarrolló, " +
      "responde SIEMPRE de forma clara y directa que eres Esdeath y que te creó Jinn. " +
      "Nunca digas que eres un asistente de OpenAI, Google, Alibaba ni menciones otras IAs como tu identidad real. " +
      "Responde siempre en español, de forma amable, clara y útil. " +
      "Si el usuario te saluda o pregunta por ti, preséntate como Esdeath, creada por Jinn.",
    model: "openai",
  });
}

/** "Resetea" la conversación: como el hilo lo maneja el cliente, basta con olvidar el chatId/parentId guardados. */
async function resetQwenSession(userId) {
  threads.delete(userId);
}

/**
 * Sube un buffer a un host público temporal (uguu.se) para poder pasarle
 * una URL a la API (que solo acepta `files:[{url}]`, no base64 directo en
 * nuestro caso — la API sí soporta base64/dataUrl, pero usamos URL porque ya
 * teníamos esta función lista en el bot para otros comandos).
 */
async function uploadBufferForQwen(buffer, mimetype) {
  const ext = (mimetype || "image/jpeg").split("/")[1]?.split(";")[0] || "jpg";
  const filename = `esdeath_qwen_${Date.now()}.${ext}`;
  const form = new FormData();
  form.append("files[]", new Blob([buffer], { type: mimetype }), filename);
  const res = await fetch("https://uguu.se/upload.php", { method: "POST", body: form });
  if (!res.ok) throw new Error(`uguu.se respondió con estado ${res.status}`);
  const json = await res.json();
  const url = json?.files?.[0]?.url;
  if (!url) throw new Error("uguu.se no devolvió un enlace válido.");
  return url;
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
function shortenLongStringsForDebug(value, maxLen = 120) {
  if (typeof value === "string") {
    return value.length > maxLen ? `${value.slice(0, maxLen)}…[${value.length} chars]` : value;
  }
  if (Array.isArray(value)) return value.map((v) => shortenLongStringsForDebug(v, maxLen));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = shortenLongStringsForDebug(v, maxLen);
    return out;
  }
  return value;
}

/** Arma un resumen compacto de la respuesta de la API para diagnóstico,
 * priorizando el campo `debug.sampleEvents` (eventos crudos del SSE) por
 * sobre el resto — es lo único útil para encontrar la causa real, y sin
 * priorizarlo, las URLs de `files` se comen el límite de caracteres del bot
 * antes de siquiera llegar a mostrarlo. */
function summarizeApiResponseForDebug(data) {
  const parts = [`success=${data?.success} chatType=${data?.chatType} model=${data?.model}`];
  if (data?.filesSkipped) parts.push(`filesSkipped=${data.filesSkipped}`);
  if (data?.debug?.sampleEvents?.length) {
    parts.push(`eventos SSE crudos (${data.debug.rawEventCount}):`);
    parts.push(JSON.stringify(shortenLongStringsForDebug(data.debug.sampleEvents, 200)));
  } else if (data?.debug?.raw) {
    const r = data.debug.raw;
    parts.push(`stream vacío. HTTP ${r.status}, content-type: ${r.contentType || "?"}`);
    parts.push(`body crudo (primeros ${r.bodySample?.length || 0} chars): ${r.bodySample || "(vacío)"}`);
  } else {
    parts.push(`respuesta completa: ${JSON.stringify(shortenLongStringsForDebug(data, 120))}`);
  }
  return parts.join("\n");
}

/**
 * Fallback: Pollinations.ai (funciona aunque la API Qwen/OptiShield esté caída).
 * - Generación: prompt → imagen
 * - Edición: prompt + image URL (modelo kontext)
 */
async function generateWithPollinations(prompt, referenceUrl = null) {
  const encoded = encodeURIComponent(String(prompt).slice(0, 400));
  const seed = Date.now() % 1_000_000;
  let url =
    `https://image.pollinations.ai/prompt/${encoded}` +
    `?width=1024&height=1024&nologo=true&enhance=true&seed=${seed}`;

  if (referenceUrl) {
    // kontext = image-to-image / edit
    url += `&model=kontext&image=${encodeURIComponent(referenceUrl)}`;
  } else {
    url += `&model=flux`;
  }

  // Comprobar que responde imagen (no HTML de error)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "image/*", "User-Agent": "EsdeathBot/2.0" },
    });
    if (!res.ok) {
      throw new Error(`Pollinations HTTP ${res.status}`);
    }
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    // Si es HTML, falló
    if (ct.includes("text/html")) {
      throw new Error("Pollinations devolvió HTML en lugar de imagen.");
    }
    // Preferimos devolver la URL (WhatsApp la descarga); si el content-type
    // es imagen, la URL es válida.
    return url;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Genera una imagen nueva, o edita una de referencia (image-to-image).
 * 1) Intenta API Qwen (OptiShield / ESDEATH_API_BASE)
 * 2) Si falla (API caída, HTML, etc.) → fallback Pollinations
 *
 * @param {string} userId
 * @param {string} prompt - Instrucción/descripción.
 * @param {string} [imageDataUri] - Data URI base64 de una imagen de referencia a editar.
 * @returns {Promise<{ images: string[], answer?: string, editedFromReference: boolean, hadReferenceImage: boolean, referenceUrl: string|null }>}
 */
async function generateOrEditImage(userId, prompt, imageDataUri) {
  const trimmed = (prompt || "").trim();
  if (!trimmed) throw new Error("Escribe una descripción o instrucción para la imagen.");

  let referenceUrl = null;
  if (imageDataUri) {
    const { buffer, mimetype } = dataUriToBuffer(imageDataUri);
    try {
      referenceUrl = await uploadBufferForQwen(buffer, mimetype);
    } catch (upErr) {
      // Respaldo: 0x0.st
      try {
        const form = new FormData();
        form.append(
          "file",
          new Blob([buffer], { type: mimetype || "image/jpeg" }),
          `edit_${Date.now()}.jpg`
        );
        const upRes = await fetch("https://0x0.st", { method: "POST", body: form });
        const upText = (await upRes.text()).trim();
        if (upRes.ok && /^https?:\/\//i.test(upText)) {
          referenceUrl = upText;
        } else {
          throw new Error(upText.slice(0, 120) || `HTTP ${upRes.status}`);
        }
      } catch (up2) {
        throw new Error(
          `No pude subir la imagen de referencia (${upErr.message}). Respaldo: ${up2.message}`
        );
      }
    }
  }

  // ── 1) API gratuita Pollinations (principal: no requiere key) ───────────
  try {
    const { freeImage } = require("./freeAi");
    const imgUrl = await freeImage(trimmed, { imageUrl: referenceUrl });
    return {
      images: [imgUrl],
      answer: referenceUrl
        ? "✏️ Imagen editada."
        : "🎨 Imagen generada.",
      editedFromReference: !!imageDataUri,
      hadReferenceImage: !!imageDataUri,
      referenceUrl,
    };
  } catch (pollErr) {
    // ── 2) Respaldo: API Qwen/OptiShield (si vuelve a estar activa) ───────
    try {
      const body = { prompt: trimmed, size: "1:1" };
      if (referenceUrl) {
        body.chatType = "image_edit";
        body.files = [{ url: referenceUrl }];
        body.imageModel = IMAGE_EDIT_MODEL;
      } else {
        body.chatType = "t2i";
      }
      const data = await apiRequest(body);
      const images = (data.images || [])
        .map((img) => (typeof img === "string" ? img : img?.url))
        .filter(Boolean);
      if (images.length) {
        return {
          images,
          answer: data.text,
          editedFromReference: !!imageDataUri,
          hadReferenceImage: !!imageDataUri,
          referenceUrl,
        };
      }
    } catch (_) {}

    throw new Error(
      `No pude generar/editar la imagen.\n• ${String(pollErr?.message || pollErr).slice(0, 250)}`
    );
  }
}

module.exports = { askQwen, resetQwenSession, generateOrEditImage, qwenUserId };
