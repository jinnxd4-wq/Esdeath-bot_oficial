/**
 * plugins/extraFun.js — Dados, horóscopo y hora
 * Dados (!d6, !d20), horóscopo diario por signo (!aries) y hora en el mundo (!horatokio)
 * (Generado por tools/genExtraPlugins.js — la lógica vive en lib/extraPack.js)
 */
module.exports = {
  name: [
    "d4", "d6", "d8", "d10", "d12", "d20", "d100", "aries",
    "tauro", "geminis", "cancer", "leo", "virgo", "libra", "escorpio", "sagitario",
    "capricornio", "acuario", "piscis", "horamadrid", "horamexico", "horabogota", "horalima", "horasantiago",
    "horabuenosaires", "horacaracas", "horalapaz", "horamontevideo", "horaquito", "horalahabana", "horapanama", "horasanjose",
    "horaguatemala", "horategucigalpa", "horamanagua", "horasansalvador", "horasantodomingo", "horasanjuan", "horaasuncion", "horabrasilia",
    "horanewyork", "horachicago", "horadenver", "horalosangeles", "horatoronto", "horavancouver", "horalondres", "horaparis",
    "horaberlin", "horaroma", "horalisboa", "horamoscu", "horaestambul", "horadubai", "horamumbai", "horabangkok",
    "horapekin", "horatokio", "horaseul", "horamanila", "horasidney", "horaauckland", "horaelcairo", "horalagos",
    "horajohannesburgo", "horahonolulu", "horaanchorage",
  ],
  description: "Dados (!d6, !d20), horóscopo diario por signo (!aries) y hora en el mundo (!horatokio)",
  ownerOnly: false,
  async run(ctx) {
    return require("../lib/extraPack").run(ctx);
  },
};
