/**
 * lib/improvements/hook.js
 * Punto de integración central de todas las mejoras v2.
 *
 * Rate-limit y delays humanos DESACTIVADOS a petición del owner.
 * Se mantienen: IA por mención + sistema de niveles/XP.
 */

const leveling = require("../leveling");
const aiMention = require("../aiMention");
const settings = require("../../settings");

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
      });
      if (handled) return true;
    } catch (e) {
      // no bloquear el flujo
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
    const heavy = /^(play|mp3|mp4|tiktok|ig|instagram|fb|roll|gacha|claim|ytmp3|ytmp4)$/i.test(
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
        else if (sock && from) await sock.sendMessage(from, { text }, { quoted: msg });
      } catch (_) {}
    }
  } catch (_) {}
}

module.exports = {
  beforeCommand,
  afterCommand,
};
