/** v2.6.189 · Lo que la IA no sabe hacer, lo aprende de forma segura.
 * Solo Jinn verificado crea/borra aprendizajes. Un aprendizaje mapea una
 * frase natural a un comando EXISTENTE validado; no guarda código libre. */
const fs=require("fs");const path=require("path");
const FILE=path.join(__dirname,"..","data","learned-capabilities.json");
const norm=(s)=>String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
function load(file=FILE){try{const j=JSON.parse(fs.readFileSync(file,"utf8"));return Array.isArray(j)?j:[];}catch{return[];}}
function save(list,file=FILE){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+".tmp";fs.writeFileSync(tmp,JSON.stringify(list,null,2));fs.renameSync(tmp,file);}
function learn({phrase,cmd,args="",isOwner,file=FILE,exists}={}){
  if(isOwner!==true)return{ok:false,message:"Solo Jinn verificado puede enseñarme capacidades nuevas."};
  const p=norm(phrase),c=String(cmd||"").toLowerCase().replace(/^!+/,"").trim();
  if(p.length<4||!c)return{ok:false,message:"Falta frase o comando."};
  const check=exists||global.__esdeathCommandExists;
  if(typeof check==="function"&&!check(c))return{ok:false,message:`No existe el comando !${c}; créalo primero como comando custom probado.`};
  const list=load(file).filter(x=>norm(x.phrase)!==p);
  list.push({phrase:p,cmd:c,args:String(args||""),learnedAt:new Date().toISOString()});
  save(list,file);
  return{ok:true,message:`✅ Aprendido: «${p}» → !${c}${args?" "+args:""}. La próxima vez lo hago directo.`};
}
function forget({phrase,isOwner,file=FILE}={}){
  if(isOwner!==true)return{ok:false,message:"Solo Jinn verificado puede borrar aprendizajes."};
  const p=norm(phrase),before=load(file),list=before.filter(x=>norm(x.phrase)!==p);
  if(list.length===before.length)return{ok:false,message:"No tenía eso aprendido."};
  save(list,file);return{ok:true,message:`✅ Olvidado: «${p}».`};
}
function match(text,file=FILE){
  const t=norm(text);if(!t)return null;
  let best=null;
  for(const x of load(file)){const p=norm(x.phrase);if(p&&(t===p||t.includes(p))&&(!best||p.length>norm(best.phrase).length))best=x;}
  return best?{action:"command",cmd:best.cmd,args:best.args||"",say:"",learned:true}:null;
}
function listText(file=FILE){const l=load(file);return l.length?l.map(x=>`• «${x.phrase}» → !${x.cmd}`).join("\n"):"Todavía no he aprendido capacidades nuevas.";}
module.exports={learn,forget,match,listText,norm,FILE};
