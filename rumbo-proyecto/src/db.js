import {createClient} from '@supabase/supabase-js'
// La clave "publishable" es pública por diseño: los datos los protege RLS
export const sb=createClient('https://sgbdtbjtcppcvjrhtttr.supabase.co','sb_publishable_KrnF6Zj5n7h_yYpvK3suXA_yD2xKiyP')
const KINDS={plan:'plan',songs:'song',expenses:'expense',polls:'poll',photos:'photo'}
export const ok=r=>{if(r.error)throw r.error;return r.data}
const bucket=()=>sb.storage.from('photos')

export async function load(){
  const [trips,members,items,votes]=(await Promise.all([
    sb.from('trips').select('*').order('created_at'),sb.from('members').select('*'),
    sb.from('items').select('*').order('created_at'),sb.from('votes').select('*')])).map(ok)
  const paths=[...trips.map(t=>t.cover_path),...items.map(i=>i.data.path)].filter(Boolean)
  const urls={}
  if(paths.length) for(const u of ok(await bucket().createSignedUrls(paths,3600))) urls[u.path]=u.signedUrl
  return trips.map(r=>{
    const t={id:r.id,name:r.name,dest:r.dest,start:r.start_date,end:r.end_date,time:r.departure_time?.slice(0,5)||'',spotify:r.spotify,code:r.invite_code,cover:urls[r.cover_path],
      members:members.filter(m=>m.trip_id===r.id).map(m=>({id:m.user_id,name:m.name,admin:m.role==='admin'}))}
    for(const [key,kind] of Object.entries(KINDS)) t[key]=items.filter(i=>i.trip_id===r.id&&i.kind===kind).map(i=>{
      const o={...i.data,id:i.id}, v=votes.filter(x=>x.item_id===i.id)
      if(kind==='song')o.votes=v.map(x=>x.user_id)
      if(kind==='poll')o.votes=Object.fromEntries(v.map(x=>[x.user_id,x.choice]))
      if(kind==='photo')o.src=urls[o.path]
      return o})
    return t})
}

async function upload(trip,dataUrl){
  const path=`${trip}/${crypto.randomUUID()}.jpg`
  ok(await bucket().upload(path,await (await fetch(dataUrl)).blob(),{contentType:'image/jpeg'}))
  return path
}
const clean=({id,votes,src,...d})=>d
const row=v=>({name:v.name,dest:v.dest,start_date:v.start,end_date:v.end,departure_time:v.time===undefined?undefined:v.time||null,spotify:v.spotify})
export const createTrip=async v=>ok(await sb.from('trips').insert(row(v)).select('id').single()).id

// Guarda solo lo que cambió, para no pisar lo que cargaron los demás
export async function save(t,patch,me){
  const fields=Object.fromEntries(Object.entries(row(patch)).filter(([,v])=>v!==undefined))
  if(patch.cover) fields.cover_path=await upload(t.id,patch.cover)
  if(Object.keys(fields).length) ok(await sb.from('trips').update(fields).eq('id',t.id))
  for(const [key,kind] of Object.entries(KINDS)){
    if(!patch[key])continue
    const old=new Map(t[key].map(i=>[i.id,i]))
    for(const i of patch[key]){
      const before=old.get(i.id); old.delete(i.id)
      if(!before){
        const data=clean(i)
        if(kind==='photo'){data.path=await upload(t.id,i.src)}
        ok(await sb.from('items').insert({id:i.id,trip_id:t.id,kind,data}));continue
      }
      if(JSON.stringify(clean(before))!==JSON.stringify(clean(i))) ok(await sb.from('items').update({data:clean(i)}).eq('id',i.id))
      const mine=x=>kind==='song'?(x.votes?.includes(me)?0:undefined):x.votes?.[me]
      if((kind==='song'||kind==='poll')&&mine(before)!==mine(i))
        ok(mine(i)===undefined?await sb.from('votes').delete().eq('item_id',i.id).eq('user_id',me):await sb.from('votes').upsert({item_id:i.id,user_id:me,choice:mine(i)}))
    }
    for(const i of old.values()){
      ok(await sb.from('items').delete().eq('id',i.id))
      if(i.path) await bucket().remove([i.path])
    }
  }
}
