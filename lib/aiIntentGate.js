/** v2.6.190 · Puerta de intención: mencionar un comando NO es pedir ejecutarlo. */
const norm=(s)=>String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[¿¡]/g,"").replace(/\s+/g," ").trim();
function classifyIntent(text){
  let t=norm(text).replace(/^(?:hola|oye|hey|esdeath)[\s,!.:]+/,"").replace(/^(?:esdeath)[\s,!.:]+/,"");
  if(!t)return{kind:"chat",clearExecute:false};
  if(/^(?:no\s+(?:lo\s+)?(?:ejecutes|uses|pongas|hagas|actives)|no\s+quiero\s+que\s+(?:lo\s+)?(?:ejecutes|uses|pongas)|sin\s+ejecutar(?:lo)?|solo\s+(?:dime|explica(?:me)?|cuentame|responde))/.test(t)||/\bno\s+lo\s+ejecutes\b/.test(t))return{kind:"negated",clearExecute:false};
  try{const r=require("./pluginBuilder").parsePluginRequest(text);if(r&&["create","modify","delete","undo"].includes(r.kind))return{kind:r.kind,clearExecute:false,name:r.name||null};}catch(_){}
  if(/\b(?:como\s+(?:se\s+)?(?:usa|uso|usar|funciona|hace)|para\s+que\s+(?:sirve|es)|que\s+(?:hace|significa|quiere\s+decir)|explica(?:me|lo|la)?|ensena(?:me)?|quiero\s+saber\s+como|dime\s+como\s+(?:se\s+)?(?:usa|funciona)|cual\s+es\s+(?:el\s+)?uso|que\s+diferencia|diferencia\s+entre)\b/.test(t))return{kind:"explain",clearExecute:false};
  if(/^(?:si\s+(?:uso|pongo|ejecuto|le\s+doy|activo)|que\s+pasaria|que\s+pasa\s+si|en\s+caso\s+de\s+que)\b/.test(t)||/\bque\s+pasa\s+si\b/.test(t))return{kind:"hypothetical",clearExecute:false};
  if(/^(?:que\s+opinas|que\s+piensas|por\s+que|quien|cuando|donde|cual\s+comando|hay\s+(?:un\s+)?comando|existe\s+(?:un\s+)?comando|se\s+puede|puedo\s+usar|puedes\s+explicar|conoces|sabes\s+(?:si|que|como|de))\b/.test(t))return{kind:"question",clearExecute:false};
  if(/^(?:ayer|anoche|antes|ya\s+(?:use|puse|ejecute)|me\s+(?:gusta|encanta)|el\s+comando\s+\S+\s+(?:no\s+funciona|falla|esta\s+mal)|gracias|estoy|me\s+siento)\b/.test(t))return{kind:"chat",clearExecute:false};
  // Consultas cuyo resultado ES ejecutar el comando medidor/informativo.
  if(/^(?:cuantos?\s+(?:subs?|sub-?bots?|usuarios?\s+.*comunidad|miembros?\s+.*comunidad)|que\s+version|cual\s+es\s+(?:tu\s+)?version|cuanto\s+(?:dinero|saldo|plata)\s+tengo|que\s+hora\s+es\s+en|como\s+se\s+dice|cuanto\s+es\s+[\d]|\d+\s*(?:km|millas|kg|dolares|euros)\s+(?:a|en)\b)/.test(t))return{kind:"execute",clearExecute:true};
  if(/^![a-z0-9_]+\b/.test(t))return{kind:"execute",clearExecute:true};
  if(/^(?:usa|usar|ejecuta|ejecutar|corre|correr|lanza|prueba|pon|ponme|ponle|reproduce|descarga|descargame|busca|buscame|manda|mandame|envia|enviame|dame|dime|muestrame|muestra|quiero\s+(?:ver|escuchar|oir|jugar|probar)|juega|jugamos|juguemos|elijo|toca|expulsa|echa|saca|bota|promueve|degrada|advierte|silencia|etiqueta|menciona|roba|transfiere|paga|dale|calcula|convierte|traduce|acorta|genera|hazme|haz|crea|activa|desactiva|enciende|apaga|cierra|abre|tira|clima\s+en|mi\s+(?:balance|saldo|perfil)|reto|verdad|menu|tagall|balance|ping)\b/.test(t))return{kind:"execute",clearExecute:true};
  if(/\b(?:quiero|necesito|puedes|podrias|me\s+gustaria)\s+(?:que\s+)?(?:pongas|reproduzcas|busques|mandes|envies|descargues|ejecutes|uses|actives|desactives|cierres|abras|expulses|etiquetes)\b/.test(t))return{kind:"execute",clearExecute:true};
  if(/^(?:(?:una?|otro|unas?|\d+)\s+)?(?:foto|fotos|imagen|imagenes|sticker|chiste|frase|meme|waifu|neko)\b/.test(t)||/^(?:work|daily|rw|claim|shop|inv|harem|level|ahorcado|conecta\s*4|cuentame\s+un\s+chiste|quiero\s+(?:un|una|otro|otra)\b)/.test(t))return{kind:"execute",clearExecute:true};
  if(/\bcomando\b/.test(t))return{kind:"ambiguous",clearExecute:false};
  return{kind:"chat",clearExecute:false};
}
const isClearExecute=(text)=>classifyIntent(text).clearExecute===true;
module.exports={classifyIntent,isClearExecute,norm};
