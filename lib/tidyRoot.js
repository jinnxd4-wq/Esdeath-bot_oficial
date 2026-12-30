"use strict";
// v2.6.222 · Raíz ordenada.
// Las actualizaciones por zip no pueden borrar archivos del servidor, así que
// los changelogs y documentos viejos se quedaban sueltos en la raíz del bot.
// Al arrancar (solo el proceso principal, nunca los workers) se mueven:
//   CHANGELOG_*.md, CAMBIOS_LUCY.md                  → changelogs/
//   INTEGRACION_MEJORAS.md, SEGURIDAD_CLAVES.md,
//   WEB.md, YTDLP.md                                 → docs/
// Reglas (nunca se pierde nada):
//   · Si changelogs/archive/ ya tiene ese archivo idéntico → se borra la copia de la raíz.
//   · Si archive/ tiene uno con ese nombre pero distinto → la versión de la raíz
//     se guarda en archive/ como NOMBRE.raiz.md (o .raiz-2.md, …).
//   · Si el destino ya tiene el archivo idéntico → se borra la copia de la raíz.
//   · Si el destino tiene uno distinto → la raíz se guarda al lado con sufijo .raiz.
// Solo toca .md con esos nombres exactos: jamás .js/.json/.txt, sesiones ni data/.
// Desactivar: TIDY_ROOT=0 (o off/false).
const fs = require("fs");
const path = require("path");

const CHANGELOG_RE = /^(CHANGELOG_[A-Za-z0-9_.\-]+\.md|CAMBIOS_LUCY\.md)$/;
const DOCS = new Set(["INTEGRACION_MEJORAS.md", "SEGURIDAD_CLAVES.md", "WEB.md", "YTDLP.md"]);

function destFor(name) {
  if (CHANGELOG_RE.test(name)) return "changelogs";
  if (DOCS.has(name)) return "docs";
  return null;
}

function sameContent(a, b) {
  try {
    const sa = fs.statSync(a), sb = fs.statSync(b);
    if (sa.size !== sb.size) return false;
    return fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch { return false; }
}

function freeName(dir, name) {
  const ext = path.extname(name), base = name.slice(0, -ext.length);
  for (let i = 1; i < 1000; i++) {
    const cand = path.join(dir, `${base}.raiz${i === 1 ? "" : `-${i}`}${ext}`);
    if (!fs.existsSync(cand)) return cand;
  }
  return path.join(dir, `${base}.raiz-${Date.now()}${ext}`);
}

function moveFile(src, dst) {
  try { fs.renameSync(src, dst); return; } catch (e) {
    if (e && e.code !== "EXDEV" && e.code !== "EPERM") throw e;
  }
  fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
  if (!sameContent(src, dst)) throw new Error("copia incompleta");
  fs.unlinkSync(src);
}

// Devuelve { moved, removed, kept, errors } sin lanzar nunca.
function tidyRoot(root, opts = {}) {
  const res = { moved: 0, removed: 0, kept: 0, errors: 0, skipped: false };
  const env = String((opts.env || process.env).TIDY_ROOT ?? "").trim().toLowerCase();
  if (env === "0" || env === "off" || env === "false" || env === "no") { res.skipped = true; return res; }
  let names;
  try { names = fs.readdirSync(root); } catch { res.errors++; return res; }
  const archive = path.join(root, "changelogs", "archive");
  for (const name of names) {
    const sub = destFor(name);
    if (!sub) continue;
    const src = path.join(root, name);
    try {
      if (!fs.lstatSync(src).isFile()) continue;
      // 1) Ya archivado (changelogs/archive/) → nunca duplicar.
      const inArchive = path.join(archive, name);
      if (fs.existsSync(inArchive)) {
        if (sameContent(src, inArchive)) { fs.unlinkSync(src); res.removed++; }
        else { moveFile(src, freeName(archive, name)); res.kept++; }
        continue;
      }
      // 2) Destino normal.
      const dir = path.join(root, sub);
      fs.mkdirSync(dir, { recursive: true });
      const dst = path.join(dir, name);
      if (fs.existsSync(dst)) {
        if (sameContent(src, dst)) { fs.unlinkSync(src); res.removed++; }
        else {
          // La de la raíz es la más reciente: queda como principal y la otra con sufijo.
          const srcNewer = fs.statSync(src).mtimeMs >= fs.statSync(dst).mtimeMs;
          if (srcNewer) { moveFile(dst, freeName(dir, name)); moveFile(src, dst); }
          else moveFile(src, freeName(dir, name));
          res.kept++;
        }
      } else { moveFile(src, dst); res.moved++; }
    } catch (e) {
      res.errors++;
      if (opts.log !== false) { try { console.log(`🧹 No pude mover ${name}: ${e?.message || e}`); } catch {} }
    }
  }
  const n = res.moved + res.removed + res.kept;
  if (n && opts.log !== false) {
    try { console.log(`🧹 Raíz ordenada: ${n} documento${n === 1 ? "" : "s"} movido${n === 1 ? "" : "s"} a changelogs/ y docs/`); } catch {}
  }
  return res;
}

module.exports = { tidyRoot, destFor };
