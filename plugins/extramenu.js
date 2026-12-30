/**
 * plugins/extramenu.js — Menú de los comandos extra (pack 2000)
 * !menuextra / !comandosextra: lista las categorías nuevas con ejemplos.
 */
module.exports = {
  name: ["menuextra", "comandosextra"],
  description: "Menú de los comandos extra: conversores, bases, dados, horóscopo, hora mundial, estilos de texto, mates y utilidades",
  ownerOnly: false,
  async run(ctx) {
    const p = ctx.usedPrefix || "!";
    const text =
      `❄ *Comandos extra de Esdeath*\n\n` +
      `🔄 *Conversores* (198): ${p}km2mi 10 · ${p}kg2lb 70 · ${p}l2gal 5 · ${p}gb2mb 2 · ${p}kmh2mph 100 · ${p}h2min 3 · ${p}c2f 25 · ${p}bin2dec 1010 · ${p}hex2bin ff\n\n` +
      `🎲 *Dados:* ${p}d4 ${p}d6 ${p}d8 ${p}d10 ${p}d12 ${p}d20 ${p}d100 (opcional: cantidad, ej. ${p}d6 3)\n\n` +
      `♈ *Horóscopo:* ${p}aries ${p}tauro ${p}geminis ${p}cancer ${p}leo ${p}virgo ${p}libra ${p}escorpio ${p}sagitario ${p}capricornio ${p}acuario ${p}piscis\n\n` +
      `🕒 *Hora mundial* (48 ciudades): ${p}horatokio · ${p}horamadrid · ${p}horamexico · ${p}horalahabana · ${p}horanewyork…\n\n` +
      `🔤 *Estilos de texto* (19): ${p}estilobold ${p}estiloscript ${p}estilomono ${p}estiloflip ${p}estilocircled ${p}estilosmallcaps…\n` +
      `✂️ *Herramientas de texto* (21): ${p}snakecase ${p}camelcase ${p}sinvocales ${p}contarpalabras ${p}invertirtexto ${p}esfpalindromo…\n\n` +
      `🧮 *Mates y geometría* (37): ${p}hipotenusa 3 4 · ${p}areacirculo 5 · ${p}factorialde 10 · ${p}mcmde 12 18 · ${p}aromano 2026 · ${p}promediode 4 8 15\n\n` +
      `🛠️ *Utilidades* (20): ${p}hashmd5 hola · ${p}base64codificar hola · ${p}atextomorse sos · ${p}generaruuid · ${p}generarclave 20 · ${p}colorhex #ff8800\n\n` +
      `_Escribe el comando sin argumentos para ver cómo se usa._`;
    return ctx.reply({ text });
  },
};
