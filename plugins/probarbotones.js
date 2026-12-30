/**
 * plugins/probarbotones.js — v2.6.89
 * !probarbotones · !testbotones
 *
 * Envía a ESTE chat un mensaje por cada estilo de botón y deja a la vista
 * cuál se pinta en tu WhatsApp. Al TOCAR un botón el bot responde
 * "✅ Toque recibido" con el id y el tipo de mensaje que llegó, así se
 * comprueba también la recepción. "Enviado sin error" NO significa que se
 * vea: lo dice tu pantalla.
 */
module.exports = {
  name: ["probarbotones", "testbotones", "probarbotón"],
  ownerOnly: true,
  async run(ctx) {
    const { sock, from, msg, reply } = ctx;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const results = [];
    const run = async (letter, label, fn) => {
      try { await fn(); results.push(`${letter} · ${label}: enviado sin error`); }
      catch (e) { results.push(`${letter} · ${label}: ❌ ${String(e?.message || e).slice(0, 120)}`); }
      await wait(1500);
    };
    const rows = (l) => [{ title: "Fila 1", description: "prueba", rowId: `probe_${l}_1` }, { title: "Fila 2", description: "prueba", rowId: `probe_${l}_2` }];
    const list = (l, extra = {}) => ({
      text: `${l} · lista`, title: `Prueba ${l}`, footer: "toca el botón y una fila",
      buttonText: `Abrir ${l}`, sections: [{ title: "Sección", rows: rows(l) }], ...extra,
    });

    await reply({ text: "🔘 *Prueba de botones*: te mando 5 mensajes (A–E). Dime cuáles ves como botón y toca uno de cada para comprobar que el toque llega." });

    await run("A", "lista · atajo nativo del fork (lo que usa !menu)", async () => {
      if (typeof global.__esdeathSendList !== "function") throw new Error("sendListMessage no disponible");
      await global.__esdeathSendList(sock, from, list("A"));
    });
    await run("B", "lista · single_select armado a mano (relayMessage + biz)", async () => {
      await global.__esdeathSendList(sock, from, list("B", { forceManual: true }));
    });
    await run("C", "botones rápidos · formato clásico (buttonId)", async () => {
      await sock.sendMessage(from, {
        text: "C · botones clásicos", footer: "toca uno", headerType: 1,
        buttons: [
          { buttonId: "probe_C_1", buttonText: { displayText: "Botón 1" }, type: 1 },
          { buttonId: "probe_C_2", buttonText: { displayText: "Botón 2" }, type: 1 },
        ],
      });
    });
    await run("D", "botones rápidos · nativeFlow quick_reply (interactiveButtons)", async () => {
      await sock.sendMessage(from, {
        text: "D · quick_reply nativo", footer: "toca uno",
        interactiveButtons: [
          { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Botón 1", id: "probe_D_1" }) },
          { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Botón 2", id: "probe_D_2" }) },
        ],
      });
    });
    await run("E", "botones rápidos · atajo { text, id } del fork", async () => {
      await sock.sendMessage(from, {
        text: "E · atajo del fork", footer: "toca uno",
        buttons: [{ text: "Botón 1", id: "probe_E_1" }, { text: "Botón 2", id: "probe_E_2" }],
      });
    });

    await reply({
      text:
        "📋 *Resultado del envío*\n" + results.join("\n") +
        "\n\n👀 Dime qué letras ves como botón (A–E) y si al tocarlas sale *Toque recibido*. " +
        "Con eso dejo el menú en la variante que sí funciona.",
    });
  },
};
