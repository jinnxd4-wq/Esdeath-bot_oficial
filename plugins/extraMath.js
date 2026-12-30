/**
 * plugins/extraMath.js — Mates y utilidades
 * Matemáticas, geometría, hashes, codificadores y generadores (!hipotenusa 3 4, !hashmd5 hola)
 * (Generado por tools/genExtraPlugins.js — la lógica vive en lib/extraPack.js)
 */
module.exports = {
  name: [
    "raizcuadrada", "cuadradode", "cubode", "raizcubica", "potenciade", "factorialde", "fibonaccide", "esprimo",
    "divisoresde", "mcdde", "mcmde", "porcentajede", "aplicardescuento", "calcularpropina", "promediode", "medianade",
    "maximode", "minimode", "sumatoria", "productoria", "hipotenusa", "areacirculo", "perimetrocirculo", "areacuadrado",
    "arearectangulo", "areatriangulo", "volumenesfera", "volumencubo", "volumencilindro", "grados2rad", "rad2grados", "logaritmode",
    "seno", "coseno", "tangente", "aromano", "deromano", "hashmd5", "hashsha1", "hashsha256",
    "hashsha512", "base64codificar", "base64decodificar", "hexcodificar", "hexdecodificar", "urlcodificar", "urldecodificar", "rotatrece",
    "atextomorse", "demorsetexto", "atextobinario", "debinariotexto", "generaruuid", "generarclave", "numeroaleatorio", "colorhex",
    "colorrgb",
  ],
  description: "Matemáticas, geometría, hashes, codificadores y generadores (!hipotenusa 3 4, !hashmd5 hola)",
  ownerOnly: false,
  async run(ctx) {
    return require("../lib/extraPack").run(ctx);
  },
};
