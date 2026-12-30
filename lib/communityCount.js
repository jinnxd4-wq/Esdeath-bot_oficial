/** v2.6.191 · Conteo comunidad/grupos rápido: paralelo + caché + parcial. No inventa seguidores.
 *
 * Antes (189/190) se consultaban principal + ~189 sub-bots EN SERIE, sin
 * límite por socket: groupFetchAllParticipating de cada uno tardaba y el
 * comando pasaba de 30 s (timeout de la IA, captura de Jinn).
 * Ahora: concurrencia acotada, límite por socket, fecha límite global con
 * resultado parcial honesto, y caché con stale-while-revalidate: tras el
 * primer conteo, pedirlo otra vez responde al instante mientras se
 * actualiza en segundo plano (sin bloquear a nadie).
 */
const bare=(x)=>String(x||"").split(":")[0].split("@")[0].replace(/\D/g,"");
function participantKey(p){return bare(p?.phoneNumber||p?.pn||p?.id||p?.jid||p?.lid);}

const DEFAULTS={
  deadlineMs:45_000,      // techo global del conteo (antes: sin techo, >30 s en serie)
  perSocketMs:8_000,      // un socket lento no frena a los demás
  concurrency:16,         // sockets en paralelo, sin saturar WhatsApp
  cacheTtlMs:10*60_000,   // conteo completo en caché 10 min
  partialTtlMs:45_000,    // parcial: se reintenta pronto en segundo plano
  newsletterMs:5_000,
};

function withTimeout(promise,ms,fallback=null){
  let timer=null;
  const timeout=new Promise((res)=>{timer=setTimeout(()=>res(fallback),Math.max(1,ms));});
  return Promise.race([Promise.resolve(promise).catch(()=>fallback),timeout])
    .finally(()=>{if(timer)clearTimeout(timer);});
}

function sockets(ctx,opts={}){
  const out=[];const seen=new Set();const seenIds=new Set();
  const add=(s)=>{
    if(!s||seen.has(s))return;
    const id=bare(s.user?.id);
    if(id&&seenIds.has(id))return; // mismo bot por dos vías: una sola consulta
    seen.add(s);if(id)seenIds.add(id);out.push(s);
  };
  if(Array.isArray(opts.sockets)){for(const s of opts.sockets)add(s);return out;}
  add(ctx?.sock);
  try{for(const s of global.__esdeathCommunitySockets?.()||[])add(s);}catch{}
  try{for(const v of Object.values(global.__ESDEATH_SUBBOTS__||{}))if(v?.connected||v?.sock?.user)add(v.sock);}catch{}
  return out;
}

async function fetchGroups(sock,budgetMs){
  const groups=new Map();
  const merge=(obj)=>{
    for(const [jid,g] of Object.entries(obj||{})){
      if(!jid.endsWith("@g.us")||!g)continue;
      const prev=groups.get(jid);
      if(!prev||(g.participants?.length||0)>(prev.participants?.length||0))groups.set(jid,{...g,id:jid});
    }
  };
  const calls=[];let responded=false;
  const TIMEOUT={};
  const track=(promise)=>withTimeout(promise,budgetMs,TIMEOUT).then((obj)=>{
    if(obj!==TIMEOUT){responded=true;merge(obj);}
  });
  // Comunidad y grupos EN PARALELO (antes en serie: el doble de espera).
  if(typeof sock?.communityFetchAllParticipating==="function")
    calls.push(track(sock.communityFetchAllParticipating()));
  if(typeof sock?.groupFetchAllParticipating==="function")
    calls.push(track(sock.groupFetchAllParticipating()));
  if(!calls.length)responded=true; // sin métodos que consultar: no es un timeout
  else await Promise.all(calls);
  return {groups,responded};
}

function followerCount(info){
  const vals=[info?.subscribers,info?.subscriberCount,info?.followers,info?.followerCount,info?.members,info?.memberCount,info?.thread_metadata?.subscribers,info?.threadMetadata?.subscribers];
  for(const v of vals){const n=Number(v);if(Number.isFinite(n)&&n>=0)return n;}
  return null;
}

async function fetchFollowers(sock,ms){
  try{
    if(typeof sock?.newsletterMetadata!=="function")return null;
    const info=await withTimeout(sock.newsletterMetadata("invite","0029VbELOpwCsU9Q9J898A0C"),ms)
      ||await withTimeout(sock.newsletterMetadata("jid","0029VbELOpwCsU9Q9J898A0C@newsletter"),ms);
    return followerCount(info);
  }catch{return null;}
}

async function collect(ctx,opts){
  const startedAt=Date.now();
  const deadline=startedAt+opts.deadlineMs;
  const list=sockets(ctx,opts);
  const byJid=new Map();
  let socketsDone=0,socketsUsed=0,next=0;
  // Seguidores en paralelo con los grupos, no después.
  const followersP=fetchFollowers(list[0],Math.min(opts.newsletterMs,opts.deadlineMs));
  async function worker(){
    while(next<list.length){
      const remaining=deadline-Date.now();
      if(remaining<=0)return; // fecha límite: se devuelve lo contado (parcial)
      const sock=list[next++];
      const {groups:gs,responded}=await fetchGroups(sock,Math.min(opts.perSocketMs,remaining))
        .catch(()=>({groups:new Map(),responded:false}));
      if(responded)socketsDone++; // colgado/timeout no cuenta como respondido
      if(gs.size)socketsUsed++;
      for(const [jid,g] of gs){
        const prev=byJid.get(jid);
        if(!prev||(g.participants?.length||0)>(prev.participants?.length||0))byJid.set(jid,g);
      }
    }
  }
  const workers=Array.from({length:Math.min(opts.concurrency,Math.max(1,list.length))},()=>worker());
  await Promise.all(workers);
  const all=[...byJid.values()];
  const community=all.filter(g=>g.linkedParent||g.isCommunity||g.isCommunityAnnounce||g.communityJid);
  const chosen=community.length?community:all;
  const unique=new Set();let total=0;
  for(const g of chosen){
    const ps=Array.isArray(g.participants)?g.participants:[];
    total+=ps.length;
    for(const p of ps){const k=participantKey(p);if(k)unique.add(k);}
  }
  const channelFollowers=await followersP;
  return {
    groups:chosen.length,allGroups:all.length,communityGroups:community.length,
    participantsTotal:total,uniqueParticipants:unique.size,channelFollowers,
    socketsUsed,socketsDone,socketsTotal:list.length,
    partial:socketsDone<list.length,
    elapsedMs:Date.now()-startedAt,
    scope:community.length?"comunidad":"grupos del bot",
  };
}

// ── Caché con stale-while-revalidate ─────────────────────────────────────
let cache=null;    // {at, expiresAt, result}
let inflight=null; // promesa del conteo en curso (dedupe de pedidos simultáneos)

function refresh(ctx,opts){
  if(inflight)return inflight;
  inflight=collect(ctx,opts)
    .then((result)=>{
      const ttl=result.partial?opts.partialTtlMs:opts.cacheTtlMs;
      cache={at:Date.now(),expiresAt:Date.now()+ttl,result};
      return result;
    })
    .finally(()=>{inflight=null;});
  return inflight;
}

async function communityCount(ctx={},options={}){
  const opts={...DEFAULTS,...options};
  const now=Date.now();
  if(cache&&!opts.force){
    const ageMs=now-cache.at;
    if(now<cache.expiresAt)
      return {...cache.result,cached:true,cacheAgeMs:ageMs};
    // Caché vencida: responde YA con lo guardado y actualiza en segundo
    // plano. Nadie espera ni se bloquea por un reconteo.
    refresh(ctx,opts).catch(()=>{});
    return {...cache.result,cached:true,stale:true,cacheAgeMs:ageMs};
  }
  const result=await refresh(ctx,opts);
  return {...result,cached:false,cacheAgeMs:0};
}

/** ¿Hay conteo en caché listo para responder al instante? (para el aviso) */
function hasFreshCache(){return Boolean(cache&&Date.now()<cache.expiresAt);}

function formatCommunityCount(r){
  const lines=["❄ *Comunidad Esdeath*"];
  if(r.channelFollowers!=null)lines.push(`▸ Seguidores del canal: *${r.channelFollowers}*`);
  else lines.push("▸ Seguidores del canal/comunidad: WhatsApp no me devuelve esa cifra por Baileys, no la invento.");
  lines.push(`▸ Participantes únicos en ${r.scope}: *${r.partial?"al menos ":""}${r.uniqueParticipants}*`);
  lines.push(`▸ Grupos contados: *${r.groups}*${r.communityGroups?` de comunidad`:` (todos donde está el bot; no se identificó comunidad enlazada)`}`);
  lines.push(`▸ Suma de participantes por grupo: *${r.participantsTotal}* (una persona puede estar en varios)`);
  if(r.partial)
    lines.push(`⚡ Conteo parcial rápido: respondieron *${r.socketsDone} de ${r.socketsTotal}* conexiones a tiempo. Pídeme otra vez en un momento y te doy el completo.`);
  else if(r.cached&&r.cacheAgeMs>=60_000)
    lines.push(`▸ Dato de caché de hace ${Math.round(r.cacheAgeMs/60_000)} min (se actualiza solo).`);
  return lines.join("\n");
}

module.exports={communityCount,formatCommunityCount,hasFreshCache,DEFAULTS,
  __test:{participantKey,followerCount,withTimeout,resetCache:()=>{cache=null;inflight=null;}}};
