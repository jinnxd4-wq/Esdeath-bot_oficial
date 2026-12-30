/**
 * plugins/esdeathpack.js — más comandos temáticos del Imperio / Esdeath
 */
function bare(j) {
  return String(j || "").split("@")[0];
}
function getTarget(msg, sender) {
  try {
    const ctx =
      msg?.message?.extendedTextMessage?.contextInfo ||
      msg?.message?.imageMessage?.contextInfo ||
      {};
    if (ctx?.mentionedJid?.[0]) return ctx.mentionedJid[0];
    if (ctx?.participant) return ctx.participant;
  } catch (_) {}
  return sender;
}
function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}

const QUOTES = [
  "La fuerza lo es todo. Los débiles solo pueden humillarse ante ella.",
  "Me gusta cuando los enemigos se resisten… se pone interesante.",
  "El peligro es lo que hace que la vida valga la pena.",
  "Si odias el dolor, hazte más fuerte.",
  "Solo los fuertes merecen vivir.",
  "Congelaré todo lo que se interponga en mi camino.",
  "La batalla es el mayor placer que existe.",
  "No necesito camaradas. Solo subordinados útiles.",
];
const ORDERS = [
  "Fortalece tu cuerpo y tu mente.",
  "Elimina la debilidad de tu entorno.",
  "Demuestra resultados, no excusas.",
  "Obedece… o congélate intentando rebelarte.",
  "Sube de rango o desaparece en el anonimato.",
];
const RANKS_FLAVOR = [
  "Recluta tembloroso",
  "Soldado de hielo",
  "Oficial implacable",
  "General temido",
  "Ejecutor del norte",
  "Sombra de Esdeath",
  "Candidato al trono helado",
];

module.exports = {
  description: "Roleplay Imperio: decreto, mahapadma, reclutar, arenga, medallas",
  name: [
    "citaesdeath", "quoteice", "fraseshielo",
    "ordenimperio", "order", "mandato",
    "saludoimperio", "hail", "saludoesdeath",
    "desafio", "challengeice", "retarimperio",
    "ejecutar", "execute", "ajusticiar",
    "perdon", "mercy", "clemencia",
    "promocion", "promoteice", "ascensoice",
    "degradacion", "demoteice",
    "entrenamiento", "train", "drill",
    "campo", "battlefield", "batallaflavor",
    "trono", "throne",
    "generalato", "generales",
    "mahapadma", "timestop",
    "rumor", "rumores",
    "lealtadcheck", "loyalty",
    "enemigo", "enemy",
    "aliado", "ally",
    "espionaje", "spy",
    "reclutar", "recruit",
    "medalla", "medal",
    "honores", "honors",
    "castigo", "punish",
    "recompensaice", "rewardice",
    "himno", "anthem",
    "bandera", "flag",
    "mapa", "mapice",
    "cuartel", "barracks",
    "patrulla", "patrol",
    "guardia", "guard",
    "centinela", "sentinel",
    "vanguardia", "vanguard",
    "retaguardia", "rearguard",
    "estrategia", "strategy",
    "tacticas", "tactics",
    "sitio", "siege",
    "invasión", "invasion",
    "conquista", "conquest",
    "dominion", // v2.6.225: sin «dominio» (info de dominio web)
    "tirania", "tyranny",
    "justiciaice", "justiceice",
    "leyimperial", "imperiallaw",
    "decreto", "decree",
    "edicto", "edict",
    "proclamacion", "proclamation",
    "discurso", "speech",
    "arenga", "rally",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { command, msg, sender, reply, react, args, rawText } = ctx;
    const cmd = String(command || "").toLowerCase();
    const target = getTarget(msg, sender);

    const send = async (t, mentions) => {
      await react("❄");
      await reply(mentions ? { text: t, mentions } : { text: t });
    };

    if (["citaesdeath", "quoteice", "fraseshielo"].includes(cmd)) {
      return send(`❄️ *Esdeath*\n«${pick(QUOTES)}»`);
    }
    if (["ordenimperio", "order", "mandato"].includes(cmd)) {
      return send(`⚔️ *Orden del día*\n${pick(ORDERS)}`);
    }
    if (["saludoimperio", "hail", "saludoesdeath"].includes(cmd)) {
      return send(`👑 ¡Gloria al Imperio! ¡Gloria a Esdeath!\n@${bare(sender)} saluda con respeto.`, [sender]);
    }
    if (["desafio", "challengeice", "retarimperio"].includes(cmd)) {
      return send(
        `⚔️ @${bare(sender)} desafía a @${bare(target)} en nombre del Imperio.\nQue gane el más fuerte.`,
        [sender, target]
      );
    }
    if (["ejecutar", "execute", "ajusticiar"].includes(cmd)) {
      return send(`❄️ *Ejecución simbólica*\n@${bare(target)} ha sido congelado y quebrado.\n_Fin del juicio._`, [target]);
    }
    if (["perdon", "mercy", "clemencia"].includes(cmd)) {
      return send(`🕊️ Esdeath concede clemencia (por ahora) a @${bare(target)}.`, [target]);
    }
    if (["promocion", "promoteice", "ascensoice"].includes(cmd)) {
      return send(`🎖️ @${bare(target)} asciende a: *${pick(RANKS_FLAVOR)}*`, [target]);
    }
    if (["degradacion", "demoteice"].includes(cmd)) {
      return send(`📉 @${bare(target)} es degradado a *Recluta tembloroso*.`, [target]);
    }
    if (["entrenamiento", "train", "drill"].includes(cmd)) {
      return send(`🏋️ Entrenamiento imperial en curso.\n100 flexiones, 10 km bajo nieve. Sin excusas.`);
    }
    if (["campo", "battlefield", "batallaflavor"].includes(cmd)) {
      return send(`🗺️ El campo de batalla espera.\nSolo uno volverá caminando.`);
    }
    if (["trono", "throne"].includes(cmd)) {
      return send(`👑 El trono de hielo no se hereda: se conquista.`);
    }
    if (["generalato", "generales"].includes(cmd)) {
      return send(`⚔️ Los Generales del Imperio no fallan.\nSi fallan… ya no son Generales.`);
    }
    if (["mahapadma", "timestop"].includes(cmd)) {
      return send(`❄️ *Mahapadma*\nEl tiempo se detiene.\nSolo Esdeath se mueve.`);
    }
    if (["rumor", "rumores"].includes(cmd)) {
      return send(`📰 Rumor: *${pick([
        "un traidor se oculta en este grupo",
        "un General visitará el chat pronto",
        "el RNG está maldito hoy",
        "alguien será promovido… o congelado",
      ])}*`);
    }
    if (["lealtadcheck", "loyalty"].includes(cmd)) {
      const pct = Math.floor(Math.random() * 101);
      return send(`👑 Lealtad de @${bare(target)} al Imperio: *${pct}%*`, [target]);
    }
    if (["enemigo", "enemy"].includes(cmd)) {
      return send(`🗡️ @${bare(target)} ha sido marcado como *enemigo del Imperio*.`, [target]);
    }
    if (["aliado", "ally"].includes(cmd)) {
      return send(`🤝 @${bare(target)} es reconocido como *aliado*.`, [target]);
    }
    if (["espionaje", "spy"].includes(cmd)) {
      return send(`🕵️ Informe secreto: @${bare(target)} fue visto actuando sospechoso (broma).`, [target]);
    }
    if (["reclutar", "recruit"].includes(cmd)) {
      return send(`❄️ @${bare(target)} ha sido reclutado a la fuerza.\nBienvenido al Imperio.`, [target]);
    }
    if (["medalla", "medal", "honores", "honors"].includes(cmd)) {
      return send(`🏅 @${bare(target)} recibe una medalla por *${pick(["valor","crueldad eficiente","obediencia","supervivencia"])}*`, [target]);
    }
    if (["castigo", "punish"].includes(cmd)) {
      return send(`⛓️ Castigo para @${bare(target)}: *${pick(["limpieza del cuartel","guardia nocturna","entrenamiento extra","silencio forzoso"])}*`, [target]);
    }
    if (["recompensaice", "rewardice"].includes(cmd)) {
      return send(`🎁 Recompensa imperial para @${bare(target)}: *${pick(["día libre","ración extra","elogio público","arma nueva"])}*`, [target]);
    }
    if (["himno", "anthem"].includes(cmd)) {
      return send(`🎵 *Himno (resumen)*\nNieve y acero, orden y poder.\nEl Imperio avanza sin temer.`);
    }
    if (["bandera", "flag"].includes(cmd)) {
      return send(`🚩 Bandera del Imperio: blanco glacial y azul de acero.`);
    }
    if (["mapa", "mapice"].includes(cmd)) {
      return send(`🗺️ Territorios: Norte helado · Capital imperial · Frontera salvaje · Tierras rebeldes`);
    }
    if (["cuartel", "barracks"].includes(cmd)) {
      return send(`🏛️ Estás en el cuartel.\nEntrena o apártate.`);
    }
    if (["patrulla", "patrol", "guardia", "guard", "centinela", "sentinel"].includes(cmd)) {
      return send(`🛡️ @${bare(target)} queda de *guardia* esta noche.`, [target]);
    }
    if (["vanguardia", "vanguard"].includes(cmd)) {
      return send(`⚔️ @${bare(target)} a la *vanguardia*. Que no tiemble.`, [target]);
    }
    if (["retaguardia", "rearguard"].includes(cmd)) {
      return send(`🛡️ @${bare(target)} cubre la *retaguardia*.`, [target]);
    }
    if (["estrategia", "strategy", "tacticas", "tactics"].includes(cmd)) {
      return send(`🧠 Táctica del día: *${pick(["emboscada en el paso de hielo","asedio lento","golpe decapitador","guerra psicológica"])}*`);
    }
    if (["sitio", "siege", "invasión", "invasion", "conquista", "conquest"].includes(cmd)) {
      return send(`🏰 Operación: *${pick(["Sitio de la capital enemiga","Invasión del sur","Conquista del puerto","Asalto nocturno"])}* en curso.`);
    }
    if (["dominio", "dominion", "tirania", "tyranny"].includes(cmd)) {
      return send(`👑 El dominio se mantiene con fuerza.\nLa piedad es un lujo de los débiles.`);
    }
    if (["justiciaice", "justiceice", "leyimperial", "imperiallaw"].includes(cmd)) {
      return send(`⚖️ Ley imperial: *el fuerte impone, el débil obedece.*`);
    }
    if (["decreto", "decree", "edicto", "edict", "proclamacion", "proclamation"].includes(cmd)) {
      // v2.6.62 · el decreto conserva los saltos de línea del texto crudo.
      const body = (rawText ?? args.join(" ")).trim();
      return send(
        `📜 *Decreto imperial*\n` +
          (body || "Se ordena máxima lealtad y resultados inmediatos.") +
          `\n— Por orden de Esdeath`
      );
    }
    if (["discurso", "speech", "arenga", "rally"].includes(cmd)) {
      return send(
        `🎤 *Arenga*\nSoldados: hoy no hay retirada.\nEl frío es nuestro aliado.\n¡Por el Imperio!`
      );
    }

    return send("❄ Comando imperial no reconocido.");
  },
};
