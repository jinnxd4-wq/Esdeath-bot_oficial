// v2.6.149 · El modo oculto auto-VV («te aamo») se eliminó del código hace
// tiempo, pero en servidores viejos puede quedar su estado guardado en data/.
// Esta limpieza borra ese resto al arrancar para que nada pueda reactivarlo.
// El comando explícito !vv/!revelar no se toca.
const fs = require("fs");
const path = require("path");

const STATE_FILES = ["auto-vv-owner.json", "autoVV.json", "auto-vv.json"];
const STATE_KEYS = ["autoVv", "autoVV", "auto_vv", "autoViewOnce", "teAamo"];

function cleanupLegacyState(baseDir = process.cwd()) {
  const removed = [];
  const dataDir = path.join(baseDir, "data");
  for (const name of STATE_FILES) {
    const file = path.join(dataDir, name);
    try {
      if (fs.existsSync(file)) { fs.unlinkSync(file); removed.push(name); }
    } catch (_) {}
  }
  // Claves sueltas dentro de settings persistidos, si alguna versión las dejó.
  for (const name of ["botSettings.json", "settings.json"]) {
    const file = path.join(dataDir, name);
    try {
      if (!fs.existsSync(file)) continue;
      const json = JSON.parse(fs.readFileSync(file, "utf8"));
      let changed = false;
      const scrub = (obj) => {
        if (!obj || typeof obj !== "object") return;
        for (const key of Object.keys(obj)) {
          if (STATE_KEYS.includes(key)) { delete obj[key]; changed = true; }
          else scrub(obj[key]);
        }
      };
      scrub(json);
      if (changed) { fs.writeFileSync(file, JSON.stringify(json, null, 2)); removed.push(name + ":claves"); }
    } catch (_) {}
  }
  return removed;
}

module.exports = { cleanupLegacyState, STATE_FILES, STATE_KEYS };
