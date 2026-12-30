/**
 * plugins/probar.js — probar un comando en seco (v2.6.23)
 * !probar <comando> [args] · !testcmd · !test
 *
 * Ejecuta el comando SIN enviar nada al chat y reporta si existe,
 * si funcionó, qué respondió y por qué falló. La IA lo usa igual
 * con su herramienta test_command.
 */
module.exports = {
  name: ["probar", "testcmd", "test"],
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, usedPrefix, command, sock, msg, from, sender } = ctx;
    const target = String(args[0] || "").toLowerCase().replace(/^!+/, "").trim();
    if (!target) {
      await reply({
        text:
          `🔍 *Probar un comando*\n\n` +
          `Uso: *${usedPrefix}${command} <comando> [args]*\n` +
          `Ej: *${usedPrefix}probar ping*\n` +
          `Ej: *${usedPrefix}probar play Despacito*\n\n` +
          `Lo ejecuta en seco: nada se envía al chat y las acciones de grupo quedan bloqueadas.`,
      });
      return;
    }
    if (typeof global.__esdeathTestCommand !== "function") {
      await reply({ text: "❌ La prueba de comandos no está disponible en este bot." });
      return;
    }
    await reply({ text: `🔍 Probando *!${target}*…` });
    try {
      const r = await global.__esdeathTestCommand({
        sock,
        msg,
        from,
        sender,
        command: target,
        args: args.slice(1).join(" "),
        prefix: usedPrefix,
        timeoutMs: 20000,
      });
      let out = r.summary || "Sin resultado.";
      if (!r.ok && !r.denied && r.exists) {
        out += `\n\n💡 Pídele a la IA que lo arregle: *${usedPrefix}IA arregla el comando ${target}*`;
      }
      await reply({ text: out });
    } catch (e) {
      await reply({ text: `❌ No pude probar *!${target}*: ${String(e?.message || e).slice(0, 200)}` });
    }
  },
};
