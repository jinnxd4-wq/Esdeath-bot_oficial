/**
 * plugins/nsfwExtras.js
 * !hentai · !trap · !ecchi · !nekohentai
 * Respeta el toggle !nsfw del grupo. Fallback local → waifu.pics.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const LOCAL_NSFW_PATH = path.join(__dirname, "..", "assets", "nsfw");

function isNsfwEnabled(ctx) {
  try {
    if (typeof ctx.isNsfwOn === "function") return !!ctx.isNsfwOn();
    if (ctx.groupSettings && "nsfw" in ctx.groupSettings) return !!ctx.groupSettings.nsfw;
  } catch (_) {}
  return !ctx.isGroup;
}

module.exports = {
  name: ["hentai", "trap", "ecchi", "nekohentai"],
  description: "Contenido NSFW (requiere !nsfw on en grupos)",
  ownerOnly: false,
  async run(ctx) {
    const { sock, msg, from, command, reply, react, isGroup } = ctx;

    if (isGroup && !isNsfwEnabled(ctx)) {
      await reply({
        text: "🔞 El NSFW está *desactivado* en este grupo.\nUn admin puede activarlo con *!nsfw on*.",
      });
      return;
    }

    let category = String(command || "").toLowerCase();
    if (category === "nekohentai") category = "neko";

    try {
      if (typeof react === "function") await react("🔞");
    } catch (_) {}

    try {
      // 1. Local
      if (fs.existsSync(LOCAL_NSFW_PATH)) {
        const files = fs
          .readdirSync(LOCAL_NSFW_PATH)
          .filter((f) => f.startsWith(category) && !f.startsWith("."));
        if (files.length > 0) {
          const file = files[Math.floor(Math.random() * files.length)];
          const buf = fs.readFileSync(path.join(LOCAL_NSFW_PATH, file));
          const isVideo = /\.(mp4|webm|gif)$/i.test(file);
          if (isVideo) {
            await sock.sendMessage(
              from,
              { video: buf, caption: `🔞 ${category.toUpperCase()}` },
              { quoted: msg }
            );
            return;
          }
          await sock.sendMessage(
            from,
            { image: buf, caption: `🔞 ${category.toUpperCase()}` },
            { quoted: msg }
          );
          return;
        }
      }

      // 2. waifu.pics
      const res = await axios.get(
        `https://api.waifu.pics/nsfw/${encodeURIComponent(category)}`,
        {
          timeout: 12000,
          validateStatus: (s) => s >= 200 && s < 300,
        }
      );
      const url = res.data?.url;
      if (url && /^https?:\/\//i.test(url)) {
        await sock.sendMessage(
          from,
          { image: { url }, caption: `🔞 ${category.toUpperCase()}` },
          { quoted: msg }
        );
        return;
      }
      throw new Error("No media found");
    } catch (e) {
      console.error(`[nsfwExtras] ${category}:`, String(e?.message || e).slice(0, 120));
      await reply({
        text: "❌ No pude obtener contenido ahora. Prueba de nuevo en un momento.",
      });
    }
  },
};
