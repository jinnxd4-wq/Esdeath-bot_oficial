/**
 * plugins/aireset.js
 * !aireset / !olvidar / !resetai / !clearmemory
 * Limpia la memoria de conversación con Esdeath.
 */
const aiMention = require("../lib/aiMention");

module.exports = {
  name: ["aireset", "olvidar", "resetai", "clearmemory"],
  description: "Olvida la conversación reciente con la IA",
  ownerOnly: false,
  async run(ctx) {
    const { from, sender, isOwner, args, reply, react } = ctx;

    // Por defecto: solo este usuario en este chat
    let key = from;
    if (String(from).endsWith("@g.us")) {
      key = `${from}:${String(sender).split("@")[0]}`;
    }

    // Owner: !aireset all → limpia toda la memoria
    if (isOwner && String(args[0] || "").toLowerCase() === "all") {
      try {
        if (typeof aiMention.memory?.clear === "function") aiMention.memory.clear();
        else if (typeof aiMention.clearAll === "function") aiMention.clearAll();
      } catch (_) {}
      try { if (typeof react === "function") await react("❄"); } catch (_) {}
      await reply({ text: "❄ Memoria de IA borrada para *todos* los chats." });
      return;
    }

    try {
      if (typeof aiMention.clearMemory === "function") aiMention.clearMemory(key);
    } catch (_) {}
    try { if (typeof react === "function") await react("❄"); } catch (_) {}
    await reply({ text: "❄ He olvidado nuestra conversación reciente. ¿Empezamos de nuevo?" });
  },
};
