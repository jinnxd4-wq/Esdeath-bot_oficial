// lib/freeAi.js
// APIs gratuitas sin key propia.
//
// Texto:   Pollinations text (GET)
// Imagen:  Pollinations flux (generar) + AI Horde img2img (editar)

const TEXT_BASE = "https://text.pollinations.ai";
const IMAGE_BASE = "https://image.pollinations.ai/prompt";
const HORDE_BASE = "https://stablehorde.net/api/v2";
const HORDE_KEY = process.env.AI_HORDE_KEY || "0000000000"; // anónimo gratis

/**
 * Chat de texto gratis (Pollinations).
 */
async function freeChat(prompt, opts = {}) {
  const system = opts.system || "";
  const model = opts.model || "openai";
  const timeoutMs = opts.timeoutMs || 60_000;

  const full =
    (system ? `${system}\n\nUsuario: ${prompt}\nAsistente:` : String(prompt || "").trim());

  if (!full.trim()) throw new Error("Escribe un mensaje.");

  const url =
    `${TEXT_BASE}/${encodeURIComponent(full.slice(0, 3500))}` +
    `?model=${encodeURIComponent(model)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "text/plain, application/json",
        "User-Agent": "EsdeathBot/2.0",
      },
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Pollinations text HTTP ${res.status}: ${text.slice(0, 150)}`);
    }
    const cleaned = String(text || "").trim();
    if (!cleaned) throw new Error("La IA no devolvió texto.");
    if (cleaned.startsWith("{")) {
      try {
        const j = JSON.parse(cleaned);
        const ans = j.text || j.response || j.message || j.content || j.answer;
        if (ans) return String(ans).trim();
      } catch (_) {}
    }
    return cleaned;
  } finally {
    clearTimeout(timer);
  }
}

/** Sube un buffer a un host temporal y devuelve URL pública. */
async function uploadTempImage(buffer, mimetype = "image/jpeg") {
  // 1) uguu.se
  try {
    const form = new FormData();
    form.append(
      "files[]",
      new Blob([buffer], { type: mimetype }),
      `esdeath_${Date.now()}.jpg`
    );
    const res = await fetch("https://uguu.se/upload.php", { method: "POST", body: form });
    if (res.ok) {
      const json = await res.json();
      const url = json?.files?.[0]?.url;
      if (url) return url;
    }
  } catch (_) {}

  // 2) 0x0.st
  const form2 = new FormData();
  form2.append(
    "file",
    new Blob([buffer], { type: mimetype }),
    `esdeath_${Date.now()}.jpg`
  );
  const res2 = await fetch("https://0x0.st", { method: "POST", body: form2 });
  const text2 = (await res2.text()).trim();
  if (res2.ok && /^https?:\/\//i.test(text2)) return text2;
  throw new Error("No pude subir la imagen temporal.");
}

/** Genera imagen con Pollinations (Flux) — sin key. */
async function pollinationsGenerate(prompt, opts = {}) {
  const width = opts.width || 1024;
  const height = opts.height || 1024;
  const seed = Date.now() % 1_000_000;
  const encoded = encodeURIComponent(String(prompt || "").slice(0, 400));
  const url =
    `${IMAGE_BASE}/${encoded}?width=${width}&height=${height}&nologo=true&enhance=true&seed=${seed}&model=flux`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "image/*", "User-Agent": "EsdeathBot/2.0" },
    });
    if (!res.ok) throw new Error(`Pollinations HTTP ${res.status}`);
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html")) {
      throw new Error("Pollinations devolvió HTML en lugar de imagen.");
    }
    return url;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Edición real img2img con AI Horde (key anónima 0000000000).
 * Devuelve URL pública de la imagen resultante.
 */
async function hordeImg2Img(prompt, imageUrl, opts = {}) {
  // Descargar imagen de referencia
  const imgRes = await fetch(imageUrl, {
    headers: { "User-Agent": "EsdeathBot/2.0" },
    signal: AbortSignal.timeout(25000),
  });
  if (!imgRes.ok) throw new Error(`No pude bajar la imagen de referencia (HTTP ${imgRes.status})`);
  const imgBuf = Buffer.from(await imgRes.arrayBuffer());
  if (imgBuf.length < 100) throw new Error("Imagen de referencia vacía.");
  if (imgBuf.length > 3_500_000) throw new Error("Imagen demasiado grande para editar (máx ~3.5MB).");

  const b64 = imgBuf.toString("base64");
  const width = opts.width && opts.width <= 768 ? opts.width : 512;
  const height = opts.height && opts.height <= 768 ? opts.height : 512;

  const payload = {
    prompt: String(prompt).slice(0, 1000),
    nsfw: false,
    censor_nsfw: true,
    models: ["stable_diffusion", "stable_diffusion_2.1"],
    source_image: b64,
    source_processing: "img2img",
    source_strength: 0.45,
    r2: true,
    shared: false,
    params: {
      width,
      height,
      steps: 25,
      n: 1,
      sampler_name: "k_euler",
      cfg_scale: 7.5,
      denoising_strength: 0.55,
    },
  };

  const submitRes = await fetch(`${HORDE_BASE}/generate/async`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: HORDE_KEY,
      "Client-Agent": "EsdeathBot:2.0:jinn",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const submitText = await submitRes.text();
  let submitJson;
  try {
    submitJson = JSON.parse(submitText);
  } catch {
    throw new Error(`AI Horde no-JSON: ${submitText.slice(0, 150)}`);
  }
  if (!submitRes.ok || !submitJson.id) {
    throw new Error(submitJson.message || submitJson.error || `AI Horde HTTP ${submitRes.status}`);
  }

  const jobId = submitJson.id;
  const maxWaitMs = opts.timeoutMs || 120_000;
  const start = Date.now();

  while (Date.now() - start < maxWaitMs) {
    await new Promise((r) => setTimeout(r, 4000));
    const checkRes = await fetch(`${HORDE_BASE}/generate/check/${jobId}`, {
      headers: { apikey: HORDE_KEY, "Client-Agent": "EsdeathBot:2.0:jinn" },
      signal: AbortSignal.timeout(15000),
    });
    const check = await checkRes.json().catch(() => ({}));
    if (check.faulted) throw new Error("AI Horde: generación fallida.");
    if (!check.done) continue;

    const statusRes = await fetch(`${HORDE_BASE}/generate/status/${jobId}`, {
      headers: { apikey: HORDE_KEY, "Client-Agent": "EsdeathBot:2.0:jinn" },
      signal: AbortSignal.timeout(20000),
    });
    const status = await statusRes.json().catch(() => ({}));
    const gen = (status.generations || [])[0];
    if (!gen) throw new Error("AI Horde no devolvió imagen.");

    // r2:true → gen.img es URL; si no, es base64
    if (typeof gen.img === "string" && /^https?:\/\//i.test(gen.img)) {
      return gen.img;
    }
    if (typeof gen.img === "string" && gen.img.length > 100) {
      const outBuf = Buffer.from(gen.img, "base64");
      return await uploadTempImage(outBuf, "image/webp");
    }
    throw new Error("AI Horde: formato de imagen desconocido.");
  }
  throw new Error("AI Horde: tiempo de espera agotado (cola lenta). Intenta de nuevo.");
}

/** Extrae URL de imagen de la respuesta típica de OptiShield. */
function extractOptiImageUrl(out) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data) return null;
  // Error explícito del scraper
  if (data.error || data.status === false) {
    const msg = data.error || data.message || "error desconocido";
    throw new Error(String(msg).slice(0, 280));
  }
  const url =
    data?.downloadUrl ||
    data?.thumbnail ||
    data?.url ||
    data?.image ||
    data?.file ||
    data?.result?.downloadUrl ||
    data?.result?.thumbnail ||
    (typeof data === "string" && /^https?:\/\//i.test(data) ? data : null);
  return url || null;
}

/**
 * Edición con scrapers OptiShield (edita → photoeditorai → magic-eraser).
 */
async function optishieldEdita(prompt, imageUrl) {
  const { getOptiShield } = require("./optishield");
  const api = await getOptiShield();
  const attempts = [
    { name: "edita", params: { image: imageUrl, prompt: String(prompt).slice(0, 500), fastestFirst: true } },
    { name: "photoeditorai", params: { image: imageUrl, prompt: String(prompt).slice(0, 500) } },
    { name: "magic-eraser", params: { image: imageUrl, prompt: String(prompt).slice(0, 500) } },
  ];
  const errors = [];
  for (const a of attempts) {
    try {
      const out = await api.scraper(a.name, a.params);
      const url = extractOptiImageUrl(out);
      if (url) return url;
      errors.push(`${a.name}: sin URL`);
    } catch (e) {
      errors.push(`${a.name}: ${String(e.message).slice(0, 120)}`);
    }
  }
  throw new Error(errors.join(" · "));
}

/**
 * Generación OptiShield (ai-image → text2img → nano-banana).
 */
async function optishieldAiImage(prompt, opts = {}) {
  const { getOptiShield } = require("./optishield");
  const api = await getOptiShield();
  const attempts = [
    {
      name: "ai-image",
      params: {
        prompt: String(prompt).slice(0, 500),
        width: opts.width || 512,
        height: opts.height || 768,
        ...(opts.reference ? { reference: opts.reference } : {}),
      },
    },
    { name: "text2img", params: { prompt: String(prompt).slice(0, 500) } },
    { name: "nano-banana", params: { prompt: String(prompt).slice(0, 500) } },
  ];
  const errors = [];
  for (const a of attempts) {
    try {
      const out = await api.scraper(a.name, a.params);
      const url = extractOptiImageUrl(out);
      if (url) return url;
      errors.push(`${a.name}: sin URL`);
    } catch (e) {
      errors.push(`${a.name}: ${String(e.message).slice(0, 120)}`);
    }
  }
  throw new Error(errors.join(" · "));
}

/**
 * Genera o edita una imagen.
 * OptiShield primero; si falla (créditos/motores), respaldo AI Horde / Pollinations.
 *
 * @returns {Promise<string>} URL de la imagen
 */
async function freeImage(prompt, opts = {}) {
  const trimmed = String(prompt || "").trim();
  if (!trimmed) throw new Error("Escribe una descripción o instrucción.");
  const errors = [];

  if (opts.imageUrl) {
    // EDICIÓN
    try {
      return await optishieldEdita(trimmed, opts.imageUrl);
    } catch (e) {
      errors.push(`OptiShield: ${String(e.message).slice(0, 160)}`);
    }
    try {
      return await hordeImg2Img(trimmed, opts.imageUrl, opts);
    } catch (e) {
      errors.push(`AI Horde: ${String(e.message).slice(0, 120)}`);
    }
    try {
      return await pollinationsGenerate(
        `${trimmed}, high quality anime style, detailed`,
        opts
      );
    } catch (e) {
      errors.push(`Pollinations: ${String(e.message).slice(0, 120)}`);
    }
    throw new Error(`Edición falló.\n• ${errors.join("\n• ")}`);
  }

  // GENERACIÓN
  try {
    return await optishieldAiImage(trimmed, opts);
  } catch (e) {
    errors.push(`OptiShield: ${String(e.message).slice(0, 160)}`);
  }
  try {
    return await pollinationsGenerate(trimmed, opts);
  } catch (e) {
    errors.push(`Pollinations: ${String(e.message).slice(0, 120)}`);
  }
  throw new Error(`Generación falló.\n• ${errors.join("\n• ")}`);
}

module.exports = {
  freeChat,
  freeImage,
  pollinationsGenerate,
  hordeImg2Img,
  optishieldEdita,
  optishieldAiImage,
};
