/**
 * lib/esdeathHook.js
 * Punto de integración: IA por mención + sistema de niveles/XP.
 *
 * Rate-limit y cmdLock desactivados a petición del owner.
 */

const leveling = require("./leveling");
const aiMention = require("./aiMention");
const settings = require("../settings");

/**
 * Antes de ejecutar comando (o si no hay comando).
 * @returns {boolean} true = mensaje consumido, no seguir
 */
async function beforeCommand(ctx) {
  const {
    sock,
    msg,
    from,
    sender,
    body,
    command,
    isGroup,
    isOwner,
    botJid,
    botName,
    prefix,
  } = ctx;

  const text = String(body || "").trim();
  const pref = prefix || settings.prefix || "!";

  // ── IA por mención (solo si NO es comando con prefijo) ──
  if (!command && text && !text.startsWith(pref)) {
    try {
      const handled = await aiMention.tryHandle({
        sock,
        msg,
        from,
        sender,
        body: text,
        isGroup: Boolean(isGroup),
        botJid: botJid || sock?.user?.id,
        botName: botName || settings.bot?.name || "Esdeath",
        prefix: pref,
        isOwner,
        upsertType: ctx.upsertType || ctx.type || "notify",
      });
      if (handled) return true;
    } catch (e) {
      try {
        console.error(
          "[esdeathHook] beforeCommand/aiMention error:",
          String(e?.message || e).slice(0, 200)
        );
      } catch (_) {}
      try {
        if (sock && from) {
          await sock.sendMessage(
            from,
            {
              text:
                "❄ Hubo un fallo interno al procesar la mención. Prueba *!ia* o *!menu*.\n_" +
                String(e?.message || e).slice(0, 120) +
                "_",
            },
            { quoted: msg }
          );
        }
      } catch (_) {}
    }
  }

  return false;
}

/**
 * Después de un comando exitoso → XP
 */
async function afterCommand(ctx) {
  const { sock, msg, from, sender, command, reply } = ctx;
  if (!command || !sender) return;

  try {
    const heavy = /^(play|mp3|mp4|tiktok|ig|instagram|fb|roll|gacha|claim|ytmp3|ytmp4|rw)$/i.test(
      command
    );
    const amount = (heavy ? 12 : 7) + Math.floor(Math.random() * 6);
    const result = leveling.addXp(sender, amount);

    if (result.leveledUp) {
      const profile = leveling.getProfile(sender);
      const text =
        `❄ *¡Subiste de nivel!*\n\n` +
        `🎖️ Nivel *${result.level}*\n` +
        `🏅 ${profile.rank}\n` +
        `✨ XP: ${result.xpIntoLevel}/${result.xpNeeded}`;
      try {
        if (typeof reply === "function") await reply({ text });
        else await sock.sendMessage(from, { text }, { quoted: msg });
      } catch {}
    }
  } catch (e) {
    try {
      console.warn("[esdeathHook] afterCommand/XP error:", String(e?.message || e).slice(0, 120));
    } catch (_) {}
  }
}

module.exports = {
  beforeCommand,
  afterCommand,
  leveling,
  aiMention,
};
