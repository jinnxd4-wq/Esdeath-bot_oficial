"use strict";
/**
 * lib/baileysCompat.js — v2.6.219 "Baileys 7.3.1"
 *
 * Adaptador entre los atajos del fork @itsliaaa/baileys (0.5.6, el que usaba
 * el bot hasta la v2.6.218) y el Baileys OFICIAL 7.3.1.
 *
 * El oficial NO entiende algunas formas de sendMessage que el fork sí
 * entendía. Lo peligroso es que varias NO lanzan error: se mandan "vacías"
 * o como texto plano y el código del bot cree que salió bien. Este
 * adaptador las detecta y las convierte a la forma oficial equivalente,
 * ANTES de que lleguen a Baileys. Todo lo demás pasa tal cual (sin copiar,
 * sin esperar, sin límites).
 *
 * v2.6.226 · Con Baileys Esdeath (vendor/baileys-esdeath) estas conversiones
 * ya vienen DENTRO de la librería y el socket llega marcado: aquí no se hace
 * nada dos veces. Sigue sirviendo para los proxys de la flota y como respaldo
 * si se vuelve al Baileys oficial.
 *
 * Formas convertidas (solo si el contenido coincide EXACTO con el atajo):
 *  1. { album: [ {image|video, caption?}, ... ] }        (plugins/pinterest)
 *     → contenedor { album: { expectedImageCount, expectedVideoCount } }
 *       + cada foto con albumParentKey. Sin pausas entre fotos.
 *  2. { text, buttonText, sections, title?, footer? }     (menú, respaldo 1b)
 *     → { interactive: { nativeFlow: single_select } }
 *  3. { text|caption, buttons: [ {buttonId, buttonText:{displayText}} |
 *                                {id, text} ] }           (!probarbotones)
 *     → { interactive: { nativeFlow: quick_reply } }
 *  4. { text, interactiveButtons: [ {name, buttonParamsJson} ] }
 *     → { interactive: { nativeFlow: { buttons } } }
 *  5. { cover, stickers, name?, publisher?, description? } (!stickersearch)
 *     → { stickerPack: { cover, stickers, name, publisher, description } }
 *
 * NUNCA se tocan: album como objeto (forma oficial), stickerPack,
 * interactive, list, replyButtons, ni ningún mensaje normal (texto, imagen,
 * audio, sticker, react, delete, edit, poll, forward, etc.).
 */

const PATCHED = Symbol.for("esdeath.baileysCompat.patched");

function isObj(v) {
  return !!v && typeof v === "object" && !Array.isArray(v) && !Buffer.isBuffer(v);
}

// Claves "oficiales" que, si ya vienen, significan que el mensaje ya está en
// formato 7.3.1: no se convierte nada.
const OFFICIAL_KEYS = ["interactive", "list", "replyButtons", "stickerPack", "buttonsMessage", "templateButtons"];
function hasOfficialKey(c) {
  return OFFICIAL_KEYS.some((k) => k in c);
}

// ── 1. álbum como array ──────────────────────────────────────────────
function isForkAlbum(c) {
  return Array.isArray(c.album) && c.album.length > 0 && c.album.every((it) => isObj(it) && (it.image || it.video));
}

// ── 2. lista atajo { text, buttonText, sections } ─────────────────────
function isForkList(c) {
  return Array.isArray(c.sections) && c.sections.length > 0 && !hasOfficialKey(c) &&
    !("image" in c) && !("video" in c) && !("document" in c);
}
function convertList(c) {
  const sections = c.sections.map((s) => ({
    title: (s && s.title) || "",
    rows: ((s && s.rows) || []).map((r) => ({
      header: (r && r.header) || "",
      title: (r && r.title) || "",
      description: (r && r.description) || "",
      id: (r && (r.id || r.rowId)) || "",
    })),
  }));
  const interactive = {
    body: String(c.text != null ? c.text : c.caption != null ? c.caption : ""),
    nativeFlow: {
      buttons: [
        {
          name: "single_select",
          buttonParamsJson: JSON.stringify({ title: c.buttonText || "Ver", sections }),
        },
      ],
    },
  };
  if (c.footer) interactive.footer = String(c.footer);
  if (c.title) interactive.header = { title: String(c.title) };
  return withCommon(c, { interactive });
}

// ── 3. botones clásicos / atajo { id, text } ──────────────────────────
function isForkButtons(c) {
  return Array.isArray(c.buttons) && c.buttons.length > 0 && !hasOfficialKey(c) &&
    !("image" in c) && !("video" in c) && !("document" in c) &&
    c.buttons.every((b) => isObj(b) && (b.buttonId || b.id) && (b.text || b.buttonText));
}
function buttonLabel(b) {
  if (typeof b.text === "string") return b.text;
  if (typeof b.buttonText === "string") return b.buttonText;
  if (isObj(b.buttonText) && typeof b.buttonText.displayText === "string") return b.buttonText.displayText;
  return "👉🏻";
}
function convertButtons(c) {
  const interactive = {
    body: String(c.text != null ? c.text : c.caption != null ? c.caption : ""),
    nativeFlow: {
      buttons: c.buttons.map((b) => ({
        name: "quick_reply",
        buttonParamsJson: JSON.stringify({ display_text: buttonLabel(b), id: String(b.buttonId || b.id) }),
      })),
    },
  };
  if (c.footer) interactive.footer = String(c.footer);
  if (c.title) interactive.header = { title: String(c.title) };
  return withCommon(c, { interactive });
}

// ── 4. interactiveButtons crudos ──────────────────────────────────────
function isForkInteractiveButtons(c) {
  return Array.isArray(c.interactiveButtons) && c.interactiveButtons.length > 0 && !hasOfficialKey(c) &&
    !("image" in c) && !("video" in c) && !("document" in c) &&
    c.interactiveButtons.every((b) => isObj(b) && typeof b.name === "string");
}
function convertInteractiveButtons(c) {
  const interactive = {
    body: String(c.text != null ? c.text : c.caption != null ? c.caption : ""),
    nativeFlow: {
      buttons: c.interactiveButtons.map((b) => ({
        name: b.name,
        buttonParamsJson: typeof b.buttonParamsJson === "string" ? b.buttonParamsJson : JSON.stringify(b.buttonParamsJson || {}),
      })),
    },
  };
  if (c.footer) interactive.footer = String(c.footer);
  if (c.title) interactive.header = { title: String(c.title) };
  return withCommon(c, { interactive });
}

// ── 5. pack de stickers atajo ─────────────────────────────────────────
function isForkStickerPack(c) {
  return Array.isArray(c.stickers) && c.stickers.length > 0 && "cover" in c && !("stickerPack" in c) &&
    !("sticker" in c) && !("image" in c);
}
function convertStickerPack(c) {
  const stickerPack = {
    name: c.name || "Esdeath",
    publisher: c.publisher || "Esdeath",
    cover: c.cover,
    stickers: c.stickers,
  };
  if (c.description) stickerPack.description = c.description;
  return withCommon(c, { stickerPack });
}

// Conserva menciones y contextInfo (citas, externalAdReply) del original.
function withCommon(src, out) {
  if (Array.isArray(src.mentions)) out.mentions = src.mentions;
  if (isObj(src.contextInfo)) out.contextInfo = src.contextInfo;
  return out;
}

/** Devuelve el contenido convertido, o el MISMO objeto si no hay que tocarlo. */
function convertContent(content) {
  if (!isObj(content)) return content;
  try {
    if (isForkStickerPack(content)) return convertStickerPack(content);
    if (isForkInteractiveButtons(content)) return convertInteractiveButtons(content);
    if (isForkList(content)) return convertList(content);
    if (isForkButtons(content)) return convertButtons(content);
  } catch (_) {
    // Ante cualquier duda, el mensaje sale tal cual (comportamiento previo).
  }
  return content;
}

// v2.6.226 · Pausa entre items de álbum, como itsliaaa (1500 ms). SOLO
// álbumes. ALBUM_ITEM_DELAY_MS=<ms> en el panel la cambia (0 = sin pausa).
// Con Baileys Esdeath el socket real ya lo hace él mismo (y este adaptador no
// se aplica); esto cubre los sub-bots en modo flota (el principal habla con
// un "proxy" del worker) y el Baileys oficial si se vuelve atrás.
function albumItemDelayMs() {
  const v = Number(process.env.ALBUM_ITEM_DELAY_MS);
  return Number.isFinite(v) && v >= 0 ? v : 1500;
}

// Álbum: contenedor + cada media asociada, en orden, con pausa entre items.
async function sendForkAlbum(send, jid, content, options) {
  const items = content.album;
  const expectedImageCount = items.filter((it) => it.image).length;
  const expectedVideoCount = items.filter((it) => !it.image && it.video).length;
  const container = await send(jid, { album: { expectedImageCount, expectedVideoCount } }, options);
  const parentKey = container && container.key;
  if (!parentKey) {
    throw new Error("álbum: Baileys no devolvió la clave del contenedor");
  }
  const childOpts = {};
  if (options && options.ephemeralExpiration) childOpts.ephemeralExpiration = options.ephemeralExpiration;
  const gap = albumItemDelayMs();
  for (let i = 0; i < items.length; i++) {
    if (i > 0 && gap > 0) await new Promise((r) => setTimeout(r, gap));
    await send(jid, { ...items[i], albumParentKey: parentKey }, childOpts);
  }
  return container;
}

/**
 * Envuelve sock.sendMessage UNA sola vez (idempotente). Se llama antes de
 * applyEsdeathBranding, así el texto ya decorado/traducido llega aquí.
 */
function patchSendMessage(sock) {
  if (!sock || typeof sock.sendMessage !== "function") return sock;
  if (sock[PATCHED]) return sock;
  const inner = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, options) => {
    if (isObj(content) && isForkAlbum(content)) {
      return sendForkAlbum(inner, jid, content, options);
    }
    return inner(jid, convertContent(content), options);
  };
  try {
    Object.defineProperty(sock, PATCHED, { value: true, enumerable: false });
  } catch (_) {
    sock[PATCHED] = true;
  }
  return sock;
}

/** Nombre y versión de la librería instalada (para el log de arranque). */
function libraryInfo() {
  try {
    const pkg = require("@whiskeysockets/baileys/package.json");
    return { name: pkg.name || "?", version: pkg.version || "?" };
  } catch (_) {
    return { name: "?", version: "?" };
  }
}

module.exports = {
  patchSendMessage,
  convertContent,
  libraryInfo,
  _test: { isForkAlbum, isForkList, isForkButtons, isForkInteractiveButtons, isForkStickerPack, sendForkAlbum },
};
