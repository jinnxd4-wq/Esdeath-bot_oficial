"use strict";
// lib/optiPick.js — v2.6.65
// Extracción de URLs/meta de respuestas OptiShield. Puro (sin
// dependencias) para poder testearlo sin axios ni settings.
//
// Formas conocidas (verificadas en vivo el 2026-12-01):
//  · Clásica: { result: { url|file|audio|video|... } } o
//    { result: { result: {...} } } / { data: {...} }.
//  · youtubedl: { result: { success, data: { title, thumbnail,
//      selected: { audio|video: URL },
//      available: { audio: [{url,...}], video: [{url,...}] } } } }.
//    La v2.6.64 no leía selected/available: OptiShield devolvía el
//    audio y el bot lo descartaba como "sin URL".

function isUrl(v) {
  return typeof v === "string" && /^https?:\/\//i.test(v);
}

function dig(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const k of keys) {
    if (isUrl(obj[k])) return obj[k];
  }
  return null;
}

const MEDIA_KEYS = ["file", "url", "downloadUrl", "download_url", "dl", "link", "video", "audio", "mp4", "mp3", "media", "file_url"];

/** Busca en selected/available (forma youtubedl). prefer: "audio"|"video"|null. */
function digSelected(obj, prefer = null) {
  if (!obj || typeof obj !== "object") return null;
  const kinds = prefer === "video" ? ["video", "audio"] : ["audio", "video"];
  const sel = obj.selected;
  if (sel && typeof sel === "object") {
    const u = dig(sel, [...kinds, "url", "file", "downloadUrl", "download_url", "dl", "link"]);
    if (u) return u;
  }
  const av = obj.available;
  if (av && typeof av === "object") {
    for (const kind of kinds) {
      const arr = av[kind];
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (isUrl(item)) return item;
        const u = dig(item, ["url", "file", "downloadUrl", "download_url", "dl", "link", "audio", "video"]);
        if (u) return u;
      }
    }
  }
  return null;
}

/** Raíces candidatas de una respuesta OptiShield, en orden de prioridad. */
function rootsOf(out) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data || typeof data !== "object") return [];
  const roots = [data, data.data, data.info, data.data?.info, data.data?.data];
  const seen = new Set();
  return roots.filter((r) => {
    if (!r || typeof r !== "object" || seen.has(r)) return false;
    seen.add(r);
    return true;
  });
}

/**
 * Extrae la mejor URL de media de una respuesta típica de OptiShield.
 * prefer: "audio" | "video" | null (desempata selected/available).
 */
function pickMediaUrl(out, prefer = null) {
  const data = out?.result?.result || out?.result || out?.data || out;
  if (!data) return null;
  if (isUrl(data)) return data;
  for (const r of rootsOf(out)) {
    const u = dig(r, MEDIA_KEYS) || digSelected(r, prefer);
    if (u) return u;
  }
  return null;
}

function pickMeta(out) {
  const roots = rootsOf(out);
  const first = (key) => {
    for (const r of roots) if (r[key]) return r[key];
    return null;
  };
  const data = out?.result?.result || out?.result || out?.data || out || {};
  return {
    title: first("title"),
    thumbnail: first("thumbnail") || first("cover"),
    author: first("author"),
    quality: first("quality"),
    via: first("via"),
    raw: data,
  };
}

/** Extrae link de video de respuestas OptiShield (youtube-o / youtubedl). */
function pickOptiVideo(out) {
  const roots = rootsOf(out);
  let dl = null;
  for (const r of roots) {
    dl = dig(r, ["file", "url", "downloadUrl", "download_url", "video", "mp4", "dl", "link", "media"]) || digSelected(r, "video");
    if (dl) break;
  }
  if (!dl) return null;
  const meta = pickMeta(out);
  return {
    title: meta.title,
    thumbnail: meta.thumbnail,
    quality: meta.quality || "auto",
    dl,
    source: `OptiShield (${meta.via || "youtube"})`,
  };
}

module.exports = { pickMediaUrl, pickMeta, pickOptiVideo, digSelected, rootsOf };
