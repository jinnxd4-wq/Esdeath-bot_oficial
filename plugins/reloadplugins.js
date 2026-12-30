/**
 * !reloadplugins / !recargar
 * Owner only: recarga los plugins de /plugins sin reiniciar el bot.
 */
module.exports = {
  // v2.6.205 · sin "reload": ese es el !reload de sesión de sub-bot (main.js) y lo tapaba.
  name: ["reloadplugins", "recargar"],
  ownerOnly: true,
  async run(ctx) {
    const { sock, msg, from, reply } = ctx;
    try {
      // main.js expone loadPlugins vía global si está disponible
      let count = 0;
      if (typeof global.__esdeathLoadPlugins === "function") {
        const res = global.__esdeathLoadPlugins();
        count = res && typeof res.count === "number" ? res.count : (res && res.commands ? res.commands.size : 0);
      } else {
        // Fallback: invalidar cache de plugins y re-require
        const fs = require("fs");
        const path = require("path");
        const dir = path.join(process.cwd(), "plugins");
        const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
        for (const f of files) {
          try {
            const full = path.join(dir, f);
            delete require.cache[require.resolve(full)];
            require(full);
            count++;
          } catch (e) {
            console.warn("[reloadplugins]", f, e?.message || e);
          }
        }
      }
      try {
        const cat = require("../lib/cmdCatalog");
        if (typeof cat.reset === "function") cat.reset();
        if (typeof cat.build === "function") cat.build();
      } catch (_) {}
      let catStats = "";
      try {
        const st = require("../lib/cmdCatalog").stats();
        catStats = `\n📚 Catálogo IA: *${st.total}* comandos indexados`;
      } catch (_) {}
      const text =
        `❄ *Plugins recargados*\n\n` +
        `📦 Comandos de plugin activos: *${count}*` +
        catStats +
        `\n_Los cambios en main.js requieren reinicio completo._`;
      if (typeof reply === "function") await reply({ text });
      else await sock.sendMessage(from, { text }, { quoted: msg });
    } catch (e) {
      const err = `❌ No pude recargar plugins.\n_${String(e?.message || e).slice(0, 150)}_`;
      if (typeof reply === "function") await reply({ text: err });
      else await sock.sendMessage(from, { text: err }, { quoted: msg });
    }
  },
};
