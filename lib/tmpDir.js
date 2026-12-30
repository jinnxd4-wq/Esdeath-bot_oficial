// lib/tmpDir.js — v2.6.89
// Mueve los temporales del bot (ffmpeg, yt-dlp, stickers, el cifrado temporal
// de Baileys al subir vídeos…) del /tmp del contenedor a <bot>/tmp, que vive en
// el volumen grande del bot.
//
// Por qué: el log del 2026-12-05 tenía 756 ENOSPC con 20 GB libres en el
// volumen. Todo lo que fallaba escribía en os.tmpdir() (/tmp), que en
// Pterodactyl/Docker suele ser un tmpfs o una capa pequeña, y diskGuard solo
// miraba el volumen del bot, así que nunca se enteraba.
//
// Se llama una vez al arrancar (index.js), ANTES de cargar main.js, así los
// módulos que calculan su carpeta temporal al cargarse ya usan la nueva.
// Los procesos hijos (ffmpeg, yt-dlp, el hijo del supervisor) heredan TMPDIR.
//   ESDEATH_TMPDIR=off        → no tocar nada (se queda el /tmp del sistema)
//   ESDEATH_TMPDIR=/ruta/abs  → usar esa carpeta
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

function useBotTmpDir() {
  const want = String(process.env.ESDEATH_TMPDIR || "").trim();
  if (/^(0|false|off|no)$/i.test(want)) return { changed: false, dir: os.tmpdir(), reason: "desactivado (ESDEATH_TMPDIR=off)" };
  const dir = want && path.isAbsolute(want) ? want : path.join(__dirname, "..", "tmp");
  try {
    // Sin mkdir recursivo: sobre rutas raras (/proc…) Node puede quedarse colgado
    // en un bucle y el bot no arrancaría. Solo se crea el último nivel.
    if (!fs.existsSync(dir)) {
      if (!fs.existsSync(path.dirname(dir))) throw Object.assign(new Error("la carpeta padre no existe"), { code: "ENOENT" });
      fs.mkdirSync(dir);
    }
    const probe = path.join(dir, `.probe-${process.pid}`);
    fs.writeFileSync(probe, "ok");
    fs.unlinkSync(probe);
  } catch (e) {
    return { changed: false, dir: os.tmpdir(), reason: `no se pudo usar ${dir}: ${e.code || e.message}` };
  }
  const prev = os.tmpdir();
  process.env.TMPDIR = dir;
  process.env.TMP = dir;
  process.env.TEMP = dir;
  return { changed: true, dir, prev };
}

function fsInfo(p) {
  try {
    const st = fs.statfsSync(p);
    const bs = Number(st.bsize) || 0;
    return {
      freeMb: Math.round(((Number(st.bavail) || 0) * bs) / 1048576),
      totalMb: Math.round(((Number(st.blocks) || 0) * bs) / 1048576),
      inodesFree: Number(st.ffree) || 0,
      inodesTotal: Number(st.files) || 0,
    };
  } catch (_) { return null; }
}

/** Una línea con el espacio y los inodos de cada sitio donde el bot escribe. */
function describeSpace(botDir = path.join(__dirname, "..")) {
  const f = (name, p) => {
    const i = fsInfo(p);
    if (!i) return `${name}: ?`;
    const ino = i.inodesTotal ? `, inodos libres ${i.inodesFree}/${i.inodesTotal}` : "";
    return `${name} ${p}: libres ${i.freeMb} MB de ${i.totalMb} MB${ino}`;
  };
  return [f("temporales", os.tmpdir()), f("volumen del bot", botDir)].join(" | ");
}

module.exports = { useBotTmpDir, describeSpace, fsInfo };
