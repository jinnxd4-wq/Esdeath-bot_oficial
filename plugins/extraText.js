/**
 * plugins/extraText.js — Texto
 * Estilos de texto unicode (!estilobold) y herramientas de texto (!snakecase, !sinvocales...)
 * (Generado por tools/genExtraPlugins.js — la lógica vive en lib/extraPack.js)
 */
module.exports = {
  name: [
    "estilobold", "estiloitalic", "estilobolditalic", "estiloscript", "estiloboldscript", "estilofraktur", "estiloboldfraktur", "estilodoublestruck",
    "estilosans", "estilosansbold", "estilosansitalic", "estilosansbolditalic", "estilomono", "estilocircled", "estilosquared", "estilonegcircled",
    "estilosmallcaps", "estiloflip", "estilofullwidth", "invertirtexto", "espaciartexto", "camelcase", "snakecase", "kebabcase",
    "alternarmayus", "sinvocales", "solovocales", "sinespacios", "sinacentos", "tachartexto", "subrayartexto", "contarpalabras",
    "contarletras", "contarvocales", "contarlineas", "esfpalindromo", "palabraslargas", "repetirtexto", "ordenarpalabras", "mezclarpalabras",
  ],
  description: "Estilos de texto unicode (!estilobold) y herramientas de texto (!snakecase, !sinvocales...)",
  ownerOnly: false,
  async run(ctx) {
    return require("../lib/extraPack").run(ctx);
  },
};
