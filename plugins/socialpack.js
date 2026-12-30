/**
 * plugins/socialpack.js — social / random interaction commands
 */
function bare(j) {
  return String(j || "").split("@")[0];
}
function getMentions(msg) {
  try {
    const ctx =
      msg?.message?.extendedTextMessage?.contextInfo ||
      msg?.message?.imageMessage?.contextInfo ||
      {};
    return ctx?.mentionedJid || [];
  } catch {
    return [];
  }
}
function getTarget(msg, sender) {
  const m = getMentions(msg);
  if (m[0]) return m[0];
  try {
    const ctx =
      msg?.message?.extendedTextMessage?.contextInfo ||
      msg?.message?.imageMessage?.contextInfo ||
      {};
    if (ctx?.participant) return ctx.participant;
  } catch (_) {}
  return sender;
}
function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}
function rand(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

module.exports = {
  description: "Acciones sociales: hug2, kiss2, bff, crush, mood, brb",
  name: [
    "abrazar2", "hug2", "abrazo2",
    "besar2", "kiss2", "beso2",
    "golpear2", "punch2", "pegar2",
    "acariciar2", "pat2",
    "bailar2", "dance2",
    "saludar", "hello", "hola2",
    "despedir", "bye2", "adios2",
    "gracias2", "thanks2",
    "perdon2", "sorry2",
    "chocar", "fistbump", "chocala",
    "highfive", "choca5",
    "mirar", "stare",
    "ignorar", "ignore",
    "proteger", "protect",
    "cargar", "carry",
    "perseguir", "chase",
    "esconder", "hide",
    "buscar2", "seek",
    "sonreir", "smile",
    "llorar2", "cry2",
    "reir", "laugh",
    "guiñar", "wink",
    "guiño",
    "sonrojarse", "blush",
    "bostezar", "yawn",
    "dormir2", "sleep2",
    "despertar", "wake",
    "cocinar", "cook",
    "alimentar", "feed",
    "invitar", "invite",
    "regalar2", "gift2",
    "felicitar", "congrats", "congratulation",
    "animar", "cheer",
    "consolar", "comfort",
    "apoyar", "support",
    "criticar", "critique",
    "elogiar", "praise",
    "bromear", "jokeat",
    "asustar", "scare",
    "sorprender", "surprise",
    "celebrar", "celebrate",
    "brindar", "cheers",
    "bailarcon", "dancewith",
    "cantarcon", "singwith",
    "entrenarcon", "trainwith",
    "dueloflavor", "spar",
    "rival", "rivales",
    "mejoramigo", "bff",
    "enemigomortal", "archenemy",
    "crush", "crushof",
    "odicame", "hateme",
    "quiéreme", "loveme",
    "casamientoflavor", "weddingfun",
    "divorcioflavor", "divorcefun",
    "familia", "family",
    "hermano", "bro",
    "hermana", "sis",
    "mentor", "sensei",
    "alumno", "student",
    "compañero", "partner",
    "equipo", "teamup",
    "clanflavor", "clanfun",
    "bandafun", "crew",
    "topfriend", "amigotop",
    "topenemy", "enemigotop",
    "compatibility2", "compat2",
    "mood", "humorhoy",
    "energia2", "energytoday",
    "vibes", "vibra",
    "statusfun", "estadio",
    "afkfun", "brb",
    "back", "volvi",
    "presentar", "introduce",
    "describir", "describeuser",
    "aliasfun", "nicknamefun",
    "firma", "signature",
    "tarjeta", "bizcard",
    "perfilfun", "profilefun",
  ],
  ownerOnly: false,
  async run(ctx) {
    const { command, msg, sender, reply, react, args } = ctx;
    const cmd = String(command || "").toLowerCase();
    const target = getTarget(msg, sender);
    const self = sender;

    const act = async (emoji, phrase) => {
      await react(emoji);
      await reply({
        text: `${emoji} @${bare(self)} ${phrase} @${bare(target)}`,
        mentions: [self, target],
      });
    };

    const map = {
      abrazar2: ["🤗", "abraza a"], hug2: ["🤗", "abraza a"], abrazo2: ["🤗", "abraza a"],
      besar2: ["💋", "besa a"], kiss2: ["💋", "besa a"], beso2: ["💋", "besa a"],
      golpear2: ["👊", "golpea a"], punch2: ["👊", "golpea a"], pegar2: ["👊", "golpea a"],
      acariciar2: ["✨", "acaricia a"], pat2: ["✨", "acaricia a"],
      bailar2: ["💃", "baila con"], dance2: ["💃", "baila con"],
      saludar: ["👋", "saluda a"], hello: ["👋", "saluda a"], hola2: ["👋", "saluda a"],
      despedir: ["👋", "se despide de"], bye2: ["👋", "se despide de"], adios2: ["👋", "se despide de"],
      gracias2: ["🙏", "agradece a"], thanks2: ["🙏", "agradece a"],
      perdon2: ["🙇", "pide perdón a"], sorry2: ["🙇", "pide perdón a"],
      chocar: ["👊", "choca el puño con"], fistbump: ["👊", "choca el puño con"], chocala: ["👊", "choca la mano con"],
      highfive: ["✋", "choca los cinco con"], choca5: ["✋", "choca los cinco con"],
      mirar: ["👀", "mira fijamente a"], stare: ["👀", "mira fijamente a"],
      ignorar: ["😐", "ignora a"], ignore: ["😐", "ignora a"],
      proteger: ["🛡️", "protege a"], protect: ["🛡️", "protege a"],
      cargar: ["🏋️", "carga en brazos a"], carry: ["🏋️", "carga en brazos a"],
      perseguir: ["🏃", "persigue a"], chase: ["🏃", "persigue a"],
      esconder: ["🙈", "se esconde de"], hide: ["🙈", "se esconde de"],
      buscar2: ["🔍", "busca a"], seek: ["🔍", "busca a"],
      sonreir: ["😊", "le sonríe a"], smile: ["😊", "le sonríe a"],
      llorar2: ["😢", "llora con"], cry2: ["😢", "llora con"],
      reir: ["😂", "se ríe con"], laugh: ["😂", "se ríe con"],
      guiñar: ["😉", "le guiña un ojo a"], wink: ["😉", "le guiña un ojo a"], guiño: ["😉", "le guiña un ojo a"],
      sonrojarse: ["😳", "se sonroja por"], blush: ["😳", "se sonroja por"],
      bostezar: ["🥱", "bosteza junto a"], yawn: ["🥱", "bosteza junto a"],
      dormir2: ["😴", "se duerme al lado de"], sleep2: ["😴", "se duerme al lado de"],
      despertar: ["⏰", "despierta a"], wake: ["⏰", "despierta a"],
      cocinar: ["🍳", "cocina para"], cook: ["🍳", "cocina para"],
      alimentar: ["🍽️", "alimenta a"], feed: ["🍽️", "alimenta a"],
      invitar: ["📨", "invita a"], invite: ["📨", "invita a"],
      regalar2: ["🎁", "le regala algo a"], gift2: ["🎁", "le regala algo a"],
      felicitar: ["🎉", "felicita a"], congrats: ["🎉", "felicita a"], congratulation: ["🎉", "felicita a"],
      animar: ["📣", "anima a"], cheer: ["📣", "anima a"],
      consolar: ["💙", "consola a"], comfort: ["💙", "consola a"],
      apoyar: ["🤝", "apoya a"], support: ["🤝", "apoya a"],
      criticar: ["📝", "critica a"], critique: ["📝", "critica a"],
      elogiar: ["🌟", "elogia a"], praise: ["🌟", "elogia a"],
      bromear: ["😜", "bromea con"], jokeat: ["😜", "bromea con"],
      asustar: ["👻", "asusta a"], scare: ["👻", "asusta a"],
      sorprender: ["🎁", "sorprende a"], surprise: ["🎁", "sorprende a"],
      celebrar: ["🥳", "celebra con"], celebrate: ["🥳", "celebra con"],
      brindar: ["🥂", "brinda con"], cheers: ["🥂", "brinda con"],
      bailarcon: ["💃", "baila junto a"], dancewith: ["💃", "baila junto a"],
      cantarcon: ["🎤", "canta con"], singwith: ["🎤", "canta con"],
      entrenarcon: ["⚔️", "entrena con"], trainwith: ["⚔️", "entrena con"],
      dueloflavor: ["🗡️", "reta a un duelo a"], spar: ["🗡️", "entrena combate con"],
    };

    if (map[cmd]) {
      const [emoji, phrase] = map[cmd];
      return act(emoji, phrase);
    }

    await react("❄");

    if (["rival", "rivales"].includes(cmd)) {
      await reply({
        text: `⚔️ Rivalidad: @${bare(self)} ⚡ @${bare(target)}\nNivel de tensión: *${rand(40, 100)}%*`,
        mentions: [self, target],
      });
      return;
    }
    if (["mejoramigo", "bff"].includes(cmd)) {
      await reply({
        text: `💛 @${bare(self)} y @${bare(target)} son *mejores amigos*… según el Imperio.`,
        mentions: [self, target],
      });
      return;
    }
    if (["enemigomortal", "archenemy"].includes(cmd)) {
      await reply({
        text: `💀 @${bare(target)} es el *enemigo mortal* de @${bare(self)}.`,
        mentions: [self, target],
      });
      return;
    }
    if (["crush", "crushof"].includes(cmd)) {
      await reply({
        text: `💘 ¿Crush de @${bare(self)}? Las nieves susurran que es @${bare(target)}.`,
        mentions: [self, target],
      });
      return;
    }
    if (["odicame", "hateme"].includes(cmd)) {
      await reply({ text: `💔 Nivel de odio hacia @${bare(target)}: *${rand(0, 100)}%*`, mentions: [target] });
      return;
    }
    if (["quiéreme", "loveme"].includes(cmd)) {
      await reply({ text: `💖 Nivel de cariño hacia @${bare(target)}: *${rand(0, 100)}%*`, mentions: [target] });
      return;
    }
    if (["casamientoflavor", "weddingfun"].includes(cmd)) {
      await reply({
        text: `💍 Bodas del Imperio: @${bare(self)} × @${bare(target)}\nEsdeath oficia… o congela el pastel.`,
        mentions: [self, target],
      });
      return;
    }
    if (["divorcioflavor", "divorcefun"].includes(cmd)) {
      await reply({
        text: `📄 Divorcio imperial: @${bare(self)} y @${bare(target)} quedan libres.`,
        mentions: [self, target],
      });
      return;
    }
    if (["familia", "family", "hermano", "bro", "hermana", "sis"].includes(cmd)) {
      await reply({
        text: `👪 Vínculo familiar declarado entre @${bare(self)} y @${bare(target)}.`,
        mentions: [self, target],
      });
      return;
    }
    if (["mentor", "sensei", "alumno", "student"].includes(cmd)) {
      await reply({
        text: `🎓 @${bare(self)} y @${bare(target)}: relación maestro/alumno activada.`,
        mentions: [self, target],
      });
      return;
    }
    if (["compañero", "partner", "equipo", "teamup", "clanflavor", "clanfun", "bandafun", "crew"].includes(cmd)) {
      await reply({
        text: `🛡️ @${bare(self)} forma equipo con @${bare(target)}. Por el Imperio.`,
        mentions: [self, target],
      });
      return;
    }
    if (["topfriend", "amigotop"].includes(cmd)) {
      await reply({ text: `🥇 Mejor amigo del chat (flavor): @${bare(target)}`, mentions: [target] });
      return;
    }
    if (["topenemy", "enemigotop"].includes(cmd)) {
      await reply({ text: `🥇 Mayor amenaza del chat (flavor): @${bare(target)}`, mentions: [target] });
      return;
    }
    if (["compatibility2", "compat2"].includes(cmd)) {
      await reply({
        text: `🔮 Compatibilidad @${bare(self)} + @${bare(target)}: *${rand(0, 100)}%*`,
        mentions: [self, target],
      });
      return;
    }
    if (["mood", "humorhoy", "energia2", "energytoday", "vibes", "vibra", "statusfun", "estadio"].includes(cmd)) {
      const moods = ["❄️ gélido", "🔥 encendido", "😴 AFK mental", "⚔️ listo para guerra", "😎 main character", "🫠 sin batería"];
      await reply({ text: `🌤️ Mood de @${bare(target)}: *${pick(moods)}*`, mentions: [target] });
      return;
    }
    if (["afkfun", "brb"].includes(cmd)) {
      const reason = args.join(" ").trim() || "asuntos del Imperio";
      await reply({ text: `💤 @${bare(self)} estará ausente: *${reason}*`, mentions: [self] });
      return;
    }
    if (["back", "volvi"].includes(cmd)) {
      await reply({ text: `✅ @${bare(self)} ha vuelto al frente.`, mentions: [self] });
      return;
    }
    if (["presentar", "introduce"].includes(cmd)) {
      await reply({
        text: `🎤 Presentación: @${bare(self)} presenta formalmente a @${bare(target)} ante el Imperio.`,
        mentions: [self, target],
      });
      return;
    }
    if (["describir", "describeuser"].includes(cmd)) {
      const traits = ["implacable", "caótico", "leal", "misterioso", "ruidoso", "estratégico", "dormilón", "pro"];
      await reply({
        text: `📝 @${bare(target)} es *${pick(traits)}* y un poco *${pick(traits)}*.`,
        mentions: [target],
      });
      return;
    }
    if (["aliasfun", "nicknamefun"].includes(cmd)) {
      const nicks = ["Frost", "Shadow", "Blizzard", "Viper", "Ghost", "Nova", "Rook", "Kaiser"];
      await reply({ text: `🏷️ Alias sugerido para @${bare(target)}: *${pick(nicks)}*`, mentions: [target] });
      return;
    }
    if (["firma", "signature"].includes(cmd)) {
      await reply({ text: `✍️ Firma de @${bare(target)}:\n— _«Por el Imperio.»_`, mentions: [target] });
      return;
    }
    if (["tarjeta", "bizcard", "perfilfun", "profilefun"].includes(cmd)) {
      await reply({
        text:
          ` freeze *Tarjeta imperial*\n` +
          `Usuario: @${bare(target)}\n` +
          `Rango: Soldado\n` +
          `Lema: *La fuerza manda*`,
        mentions: [target],
      });
      return;
    }

    await reply({ text: "❄ Acción social no reconocida." });
  },
};
