/**
 * plugins/extraConv.js — Conversiones
 * Conversores de unidades (longitud, masa, volumen, datos, velocidad, tiempo, temperatura) y bases numéricas. Uso: !km2mi 10, !c2f 25, !bin2dec 1010
 * (Generado por tools/genExtraPlugins.js — la lógica vive en lib/extraPack.js)
 */
module.exports = {
  name: [
    "m2km", "m2cm", "m2mm", "m2mi", "m2yd", "m2ft", "m2in", "km2m",
    "km2cm", "km2mm", "km2mi", "km2yd", "km2ft", "km2in", "cm2m", "cm2km",
    "cm2mm", "cm2mi", "cm2yd", "cm2ft", "cm2in", "mm2m", "mm2km", "mm2cm",
    "mm2mi", "mm2yd", "mm2ft", "mm2in", "mi2m", "mi2km", "mi2cm", "mi2mm",
    "mi2yd", "mi2ft", "mi2in", "yd2m", "yd2km", "yd2cm", "yd2mm", "yd2mi",
    "yd2ft", "yd2in", "ft2m", "ft2km", "ft2cm", "ft2mm", "ft2mi", "ft2yd",
    "ft2in", "in2m", "in2km", "in2cm", "in2mm", "in2mi", "in2yd", "in2ft",
    "kg2g", "kg2mg", "kg2lb", "kg2oz", "kg2t", "g2kg", "g2mg", "g2lb",
    "g2oz", "g2t", "mg2kg", "mg2g", "mg2lb", "mg2oz", "mg2t", "lb2kg",
    "lb2g", "lb2mg", "lb2oz", "lb2t", "oz2kg", "oz2g", "oz2mg", "oz2lb",
    "oz2t", "t2kg", "t2g", "t2mg", "t2lb", "t2oz", "l2ml", "l2gal",
    "l2qt", "l2pt", "l2cup", "l2floz", "ml2l", "ml2gal", "ml2qt", "ml2pt",
    "ml2cup", "ml2floz", "gal2l", "gal2ml", "gal2qt", "gal2pt", "gal2cup", "gal2floz",
    "qt2l", "qt2ml", "qt2gal", "qt2pt", "qt2cup", "qt2floz", "pt2l", "pt2ml",
    "pt2gal", "pt2qt", "pt2cup", "pt2floz", "cup2l", "cup2ml", "cup2gal", "cup2qt",
    "cup2pt", "cup2floz", "floz2l", "floz2ml", "floz2gal", "floz2qt", "floz2pt", "floz2cup",
    "byte2kb", "byte2mb", "byte2gb", "byte2tb", "kb2byte", "kb2mb", "kb2gb", "kb2tb",
    "mb2byte", "mb2kb", "mb2gb", "mb2tb", "gb2byte", "gb2kb", "gb2mb", "gb2tb",
    "tb2byte", "tb2kb", "tb2mb", "tb2gb", "ms2kmh", "ms2mph", "ms2kn", "kmh2ms",
    "kmh2mph", "kmh2kn", "mph2ms", "mph2kmh", "mph2kn", "kn2ms", "kn2kmh", "kn2mph",
    "s2min", "s2h", "s2d", "s2sem", "min2s", "min2h", "min2d", "min2sem",
    "h2s", "h2min", "h2d", "h2sem", "d2s", "d2min", "d2h", "d2sem",
    "sem2s", "sem2min", "sem2h", "sem2d", "c2f", "f2c", "c2k", "k2c",
    "f2k", "k2f", "bin2oct", "bin2dec", "bin2hex", "oct2bin", "oct2dec", "oct2hex",
    "dec2bin", "dec2oct", "dec2hex", "hex2bin", "hex2oct", "hex2dec",
  ],
  description: "Conversores de unidades (longitud, masa, volumen, datos, velocidad, tiempo, temperatura) y bases numéricas. Uso: !km2mi 10, !c2f 25, !bin2dec 1010",
  ownerOnly: false,
  async run(ctx) {
    return require("../lib/extraPack").run(ctx);
  },
};
