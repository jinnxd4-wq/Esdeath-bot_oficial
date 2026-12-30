// Genera plugins/extra*.js con la lista LITERAL de nombres (el catálogo de IA
// lee los nombres del código fuente). Ejecutar: node tools/genExtraPlugins.js
// Omite los nombres que ya existan en main.js / otros plugins.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const { NAMES } = require("../lib/extraPack.js");

const src = fs.readFileSync(path.join(root, "main.js"), "utf8");
const taken = new Set();
for (const m of src.matchAll(/^\s*case "([a-z0-9_]{2,24})"\s*:/gm)) taken.add(m[1]);
const sec = src.slice(src.indexOf("const REACTION_COMMANDS"), src.indexOf("async function fetchPurrbotNsfw"));
for (const m of sec.matchAll(/^\s{2}([a-z0-9_]+):\s+\{ aliases: \[([^\]]*)\]/gm)) {
  taken.add(m[1]);
  for (const a of m[2].matchAll(/"([^"]+)"/g)) taken.add(a[1]);
}
for (const f of fs.readdirSync(path.join(root, "plugins")).filter((f) => f.endsWith(".js") && !/^extra/.test(f))) {
  const s = fs.readFileSync(path.join(root, "plugins", f), "utf8");
  for (const m of s.matchAll(/name:\s*\[([^\]]*)\]/g)) for (const a of m[1].matchAll(/["']([a-z0-9_]+)["']/gi)) taken.add(a[1].toLowerCase());
  for (const m of s.matchAll(/name:\s*["']([a-z0-9_]+)["']/gi)) taken.add(m[1].toLowerCase());
}

const FILES = {
  extraConv: { keys: ["conv", "base"], desc: "Conversores de unidades (longitud, masa, volumen, datos, velocidad, tiempo, temperatura) y bases numéricas. Uso: !km2mi 10, !c2f 25, !bin2dec 1010", title: "Conversiones" },
  extraFun: { keys: ["dice", "zodiac", "time"], desc: "Dados (!d6, !d20), horóscopo diario por signo (!aries) y hora en el mundo (!horatokio)", title: "Dados, horóscopo y hora" },
  extraText: { keys: ["style", "text"], desc: "Estilos de texto unicode (!estilobold) y herramientas de texto (!snakecase, !sinvocales...)", title: "Texto" },
  extraMath: { keys: ["math", "util"], desc: "Matemáticas, geometría, hashes, codificadores y generadores (!hipotenusa 3 4, !hashmd5 hola)", title: "Mates y utilidades" },
};
let total = 0;
for (const [file, cfg] of Object.entries(FILES)) {
  const names = [...new Set(cfg.keys.flatMap((k) => NAMES[k]))].filter((n) => !taken.has(n));
  total += names.length;
  const lines = [];
  for (let i = 0; i < names.length; i += 8) lines.push("    " + names.slice(i, i + 8).map((n) => JSON.stringify(n)).join(", ") + ",");
  const body =
`/**
 * plugins/${file}.js — ${cfg.title}
 * ${cfg.desc}
 * (Generado por tools/genExtraPlugins.js — la lógica vive en lib/extraPack.js)
 */
module.exports = {
  name: [
${lines.join("\n")}
  ],
  description: ${JSON.stringify(cfg.desc.slice(0, 150))},
  ownerOnly: false,
  async run(ctx) {
    return require("../lib/extraPack").run(ctx);
  },
};
`;
  fs.writeFileSync(path.join(root, "plugins", file + ".js"), body);
  console.log(file, names.length);
}
console.log("Comandos extra generados:", total);
