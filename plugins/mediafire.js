// plugins/mediafire.js
// !mf / !mediafire / !mfdl
//
// Estilo Esdeath + descarga a buffer cuando es posible
const { fetchAlyacoreDl, pickDlUrl } = require("../lib/alyacoreDl");
const { getBuffer } = require("../lib/getBuffer");
const {
  toSansBold,
  FRAME_TOP,
  FRAME_BOTTOM,
  DIVIDER,
} = require("../lib/downloadCard");

module.exports = {
  name: ["mf", "mediafire", "mfdl"],
  ownerOnly: false,
  async run({ args, usedPrefix, command, reply, react, sock, from, msg }) {
    const text = args.join(" ").trim();
    if (!text) {
      return reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ❄️ ⌈ ${toSansBold("MEDIAFIRE")} ⌋ ⚔\n` +
          `${DIVIDER}\n` +
          `┊ Ingresa una URL de MediaFire.\n` +
          `┊ ✎ Uso: \`${usedPrefix}${command} <link>\`\n` +
          FRAME_BOTTOM,
      });
    }
    if (!/^https?:\/\/(www\.)?mediafire\.com/i.test(text)) {
      return reply({ text: "❄️ Solo se aceptan enlaces de MediaFire." });
    }

    if (react) await react("⏳");

    try {
      let data = null;
      let dl = null;
      let source = "Alyacore";
      try {
        const res = await fetchAlyacoreDl("/dl/mediafire", { url: text });
        data = res.data;
        dl = pickDlUrl(data) || data?.download;
        source = "Alyacore";
        if (!dl) throw new Error(`Sin link. ${String(res.raw).slice(0, 150)}`);
        console.log("[mf] fuente:", source);
      } catch (e) {
        console.warn("[mf] Alyacore:", e.message);
        try {
          const { optiDownload } = require("../lib/optiDl");
          const hit = await optiDownload("mediafiredl", { url: text });
          dl = hit.url;
          data = hit.meta.raw || {};
          source = hit.source;
          console.log("[mf] fuente:", source);
        } catch (e2) {
          throw new Error(`MediaFire falló. Alyacore: ${e.message} | Opti: ${e2.message}`);
        }
      }
      if (!dl) {
        throw new Error("No se pudo extraer la descarga.");
      }

      const filename =
        data.filename || data.name || data.fileName || data.title || "archivo";
      const filetype = data.filetype || data.mimetype || data.mime || "Desconocido";
      const filesize =
        data.filesize || data.size || data.fileSize || "Desconocido";
      const uploaded = data.uploaded || data.date || data.upload_date || null;
      const mimeType =
        data.mimetype || data.mime || data.mimeType || "application/octet-stream";

      const info = [
        FRAME_TOP,
        `┊ ❄️ ⌈ ${toSansBold("MEDIAFIRE")} ⌋ ⚔`,
        DIVIDER,
        `┊ 📁 *${filename}*`,
        `┊ 📦 Tipo › *${filetype}*`,
        `┊ 📊 Tamaño › *${filesize}*`,
        uploaded ? `┊ 📅 Subido › *${uploaded}*` : null,
        DIVIDER,
        `┊ ⬇️ *Descargando…*`,
        FRAME_BOTTOM,
      ]
        .filter(Boolean)
        .join("\n");

      // Único mensaje de info
      await reply({ text: info });

      const safeName = String(filename).includes(".")
        ? String(filename)
        : `${filename}.bin`;

      // Preferir buffer para que el archivo se pueda abrir
      let docPayload = { url: dl };
      try {
        const buf = await getBuffer(dl, { timeoutMs: 180_000 });
        if (buf && buf.length > 100) docPayload = buf;
      } catch (e) {
        console.warn(`[mf] buffer falló, usando URL:`, e?.message);
      }

      await sock.sendMessage(
        from,
        {
          document: docPayload,
          mimetype: mimeType,
          fileName: safeName,
        },
        { quoted: msg }
      );

      if (react) await react("✅");
    } catch (error) {
      console.error("Error en mediafire:", error);
      if (react) await react("❌");
      await reply({
        text:
          `${FRAME_TOP}\n` +
          `┊ ⚠️ ⌈ ${toSansBold("ERROR MEDIAFIRE")} ⌋\n` +
          `${DIVIDER}\n` +
          `┊ ${String(error.message).slice(0, 280)}\n` +
          FRAME_BOTTOM,
      });
    }
  },
};
