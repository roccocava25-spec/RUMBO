import {useState,useEffect,useRef} from 'react'
import {sb,ok,load,save as dbSave,createTrip} from './db.js'
import {cents,money,split,balances,settle} from './logic.js'
const uid=()=>crypto.randomUUID()
const day=d=>d?new Date(d+'T00:00').toLocaleDateString('es-AR',{day:'numeric',month:'short'}):''
const today=()=>new Date(new Date().setHours(0,0,0,0))
const countdown=t=>{const n=Math.round((new Date(t.start+'T00:00')-today())/864e5)
  return n>1?`Faltan ${n} días`:n===1?'¡Salen mañana!':n===0?'¡Salen hoy!':new Date(t.end+'T00:00')>=today()?'Están de viaje':'Viaje terminado'}
const F=(name,label,extra={})=>({name,label,...extra})
const LISTS={
 plan:{title:'Itinerario',icon:'🗓️',add:'Agregar actividad',check:true,sort:i=>i.date+(i.time||''),
  fields:[F('name','Actividad',{required:true}),F('date','Fecha',{type:'date',required:true}),F('time','Hora',{type:'time'}),F('place','Ubicación'),F('note','Descripción'),F('booking','Reserva (código o detalle)')]},
 res:{title:'Reservas',icon:'🎫',add:'Agregar reserva',
  fields:[F('kind','Tipo',{options:['Vuelo','Alojamiento','Transporte','Restaurante']}),F('name','Nombre',{required:true}),F('date','Fecha',{type:'date'}),F('time','Hora',{type:'time'}),F('price','Precio',{type:'number'}),F('place','Dirección'),F('link','Enlace',{type:'url'})]},
 places:{title:'Lugares',icon:'📍',add:'Agregar lugar',
  fields:[F('name','Nombre',{required:true}),F('kind','Tipo',{options:['Lugar de interés','Alojamiento']}),F('place','Dirección',{required:true})]},
 songs:{title:'Playlist',icon:'🎧',add:'Sugerir canción',vote:true,sort:i=>String(1e4-(i.votes?.length||0)),
  fields:[F('name','Canción',{required:true}),F('note','Artista',{required:true}),F('link','Enlace de Spotify',{type:'url'})]}
}
function Form({fields,submit,onSave,children}){
  const ref=useRef(), go=()=>{const f=ref.current; if(!f.reportValidity())return
    if(onSave(Object.fromEntries(new FormData(f)),f)!==false) f.reset()}
  return <form ref={ref} className="card form" onSubmit={e=>e.preventDefault()}>
    {fields.map(f=><label key={f.name}>{f.label}{f.options?<select name={f.name}>{f.options.map(o=><option key={o}>{o}</option>)}</select>
      :<input {...f} label={undefined} step={f.type==='number'?'0.01':undefined} min={f.type==='number'?0:undefined}/>}</label>)}
    {children}<button type="button" className="btn" onClick={go}>{submit}</button></form>
}
function Del({on}){const [a,set]=useState(false)
  return <button className="link danger" onClick={()=>a?on():set(true)} onBlur={()=>set(false)}>{a?'Confirmar borrado':'Borrar'}</button>}

function List({cfg,items,change,me,say}){
  const sorted=cfg.sort?[...items].sort((a,b)=>cfg.sort(a).localeCompare(cfg.sort(b))):items
  const edit=(id,fn)=>change(items.map(i=>i.id===id?fn(i):i))
  return <>
    {!items.length&&<p className="empty">Todavía no hay nada. Cargá el primero abajo.</p>}
    {sorted.map(i=><article key={i.id} className={'card item'+(i.done?' done':'')}>
      <h3>{i.name}</h3>
      <p>{[i.kind,day(i.date),i.time,i.price&&'$'+money(cents(i.price))].filter(Boolean).join(', ')}</p>
      {i.note&&<p>{i.note}</p>}{i.booking&&<p>Reserva: {i.booking}</p>}
      <div className="row">
        {cfg.check&&<button className="link" onClick={()=>edit(i.id,x=>({...x,done:!x.done}))}>{i.done?'✅ Hecha':'Marcar hecha'}</button>}
        {cfg.vote&&<button className="link" onClick={()=>edit(i.id,x=>{const v=x.votes||[];return{...x,votes:v.includes(me)?v.filter(y=>y!==me):[...v,me]}})}>🔥 {i.votes?.length||0}</button>}
        {i.place&&<a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(i.place)} target="_blank" rel="noreferrer">Ver en Maps</a>}
        {/^https?:\/\//.test(i.link)&&<a href={i.link} target="_blank" rel="noreferrer">Abrir enlace</a>}
        <Del on={()=>change(items.filter(x=>x.id!==i.id))}/>
      </div></article>)}
    <h2>{cfg.add}</h2>
    <Form fields={cfg.fields} submit={cfg.add} onSave={v=>{change([...items,{...v,id:uid()}]);say('Guardado')}}/>
  </>
}

function Money({t,save,say}){
  const [custom,setCustom]=useState(false), name=id=>t.members.find(m=>m.id===id)?.name
  const b=balances(t.members,t.expenses), pays=settle(b)
  const add=(v,f)=>{
    const total=cents(v.total), data=new FormData(f), ids=data.getAll('who')
    if(!(total>0)){say('El monto tiene que ser mayor a cero',true);return false}
    if(!ids.length){say('Elegí al menos un participante',true);return false}
    let shares=split(total,ids)
    if(custom){ shares=Object.fromEntries(ids.map(id=>[id,cents(data.get('c'+id)||0)]))
      const sum=Object.values(shares).reduce((a,c)=>a+c,0)
      if(sum!==total||Object.values(shares).some(c=>c<0)){say(`Los importes suman $${money(sum)} y el gasto es $${money(total)}`,true);return false} }
    save({expenses:[...t.expenses,{id:uid(),name:v.name,total,payer:v.payer,shares}]});say('Gasto guardado')}
  return <>
    <div className="card"><h3>Balances</h3>{t.members.map(m=><div className="line" key={m.id}><span>{m.name}</span>
      <b className={b[m.id]<0?'neg':'pos'}>{b[m.id]<0?'debe $':'a favor $'}{money(Math.abs(b[m.id]))}</b></div>)}</div>
    <div className="card dark"><h3>Para quedar a mano</h3>{pays.length?pays.map((p,i)=><p key={i}>{name(p.from)} le paga ${money(p.amount)} a {name(p.to)}</p>):<p>No hay deudas.</p>}</div>
    {t.expenses.map(e=><article className="card item" key={e.id}><h3>{e.name}: ${money(e.total)}</h3>
      <p>Pagó {name(e.payer)}. {Object.entries(e.shares).map(([id,c])=>`${name(id)} $${money(c)}`).join(', ')}</p>
      <Del on={()=>save({expenses:t.expenses.filter(x=>x.id!==e.id)})}/></article>)}
    <h2>Nuevo gasto</h2>
    <Form fields={[F('name','Concepto',{required:true}),F('total','Monto total',{type:'number',required:true})]} submit="Guardar gasto" onSave={add}>
      <label>Pagó<select name="payer">{t.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={custom} onChange={e=>setCustom(e.target.checked)}/>Importes personalizados</label>
      {t.members.map(m=><div className="line" key={m.id}><label className="check"><input type="checkbox" name="who" value={m.id} defaultChecked/>{m.name}</label>
        {custom&&<input className="small" name={'c'+m.id} type="number" min="0" step="0.01" aria-label={'Importe de '+m.name} placeholder="0"/>}</div>)}
    </Form></>
}

function Polls({t,save,me,say}){
  const vote=(p,i)=>save({polls:t.polls.map(x=>x.id===p.id?{...x,votes:{...x.votes,[me]:i}}:x)})
  return <>{t.polls.map(p=>{const all=Object.values(p.votes);return <div className="card" key={p.id}><h3>{p.q}</h3>
    {p.options.map((o,i)=>{const n=all.filter(v=>v===i).length;return <button key={i} className={'opt'+(p.votes[me]===i?' on':'')} onClick={()=>vote(p,i)}>
      <i style={{width:(all.length?n/all.length*100:0)+'%'}}/><span>{o}</span><b>{n}</b></button>})}
    <Del on={()=>save({polls:t.polls.filter(x=>x.id!==p.id)})}/></div>})}
    <h2>Nueva encuesta</h2>
    <Form fields={[F('q','Pregunta',{required:true}),F('o','Opciones separadas por coma',{required:true})]} submit="Crear encuesta" onSave={v=>{
      const options=v.o.split(',').map(s=>s.trim()).filter(Boolean)
      if(options.length<2){say('Escribí al menos dos opciones',true);return false}
      save({polls:[...t.polls,{id:uid(),q:v.q,options,votes:{}}]});say('Encuesta creada')}}/></>
}

function Wheel({members}){
  const [off,setOff]=useState([]),[deg,setDeg]=useState(0),[win,setWin]=useState(''),[busy,setBusy]=useState(false)
  const [pool,setPool]=useState(members), list=busy||win?pool:members.filter(m=>!off.includes(m.id))
  const step=360/(list.length||1), colors=['#f2785c','#f4c04e','#5bb89a','#8c7ae6','#4aa3df']
  const spin=()=>{const i=Math.floor(Math.random()*list.length);setPool(list);setWin('');setBusy(true)
    setDeg(d=>d+1800+((360-(i+.5)*step-d%360)+360)%360)
    setTimeout(()=>{setBusy(false);setWin(list[i].name)},3200)}
  return <div className="card center">
    <div className="pointer">▼</div>
    <div className="wheel" style={{transform:`rotate(${deg}deg)`,background:`conic-gradient(${list.map((m,i)=>`${colors[i%5]} ${i*step}deg ${(i+1)*step}deg`).join(',')||'#ccc 0 360deg'})`}}>
      {list.map((m,i)=><span key={m.id} style={{transform:`rotate(${(i+.5)*step}deg)`}}>{m.name.slice(0,9)}</span>)}</div>
    <h2 aria-live="polite">{win&&`Le toca a ${win}`}</h2>
    <button className="btn" disabled={busy||list.length<2} onClick={spin}>Girar</button>
    {members.map(m=><label className="check" key={m.id}><input type="checkbox" disabled={busy} checked={!off.includes(m.id)}
      onChange={()=>{setWin('');setOff(off.includes(m.id)?off.filter(x=>x!==m.id):[...off,m.id])}}/>{m.name}</label>)}
  </div>
}

const shrink=file=>new Promise((ok,no)=>{const img=new Image(), url=URL.createObjectURL(file)
  img.onload=()=>{const k=Math.min(1,1000/img.width), c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);ok(c.toDataURL('image/jpeg',.75))}
  img.onerror=no;img.src=url})
const tripFields=t=>[F('name','Nombre del viaje',{required:true,defaultValue:t?.name}),F('dest','Destino',{required:true,defaultValue:t?.dest}),F('time','Hora de salida',{type:'time',defaultValue:t?.time}),
  F('start','Salida',{type:'date',required:true,defaultValue:t?.start}),F('end','Regreso',{type:'date',required:true,defaultValue:t?.end})]

const P={songs:'M9 18V5l11-2v13M9 18a3 3 0 11-3-3 3 3 0 013 3M20 16a3 3 0 11-3-3 3 3 0 013 3',home:'M3 12l9-7 9 7-9 7zM8 12q2-2 4 0t4 0',plan:'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',res:'M3 7h18v3a2 2 0 000 4v3H3v-3a2 2 0 000-4zM9 7v10',money:'M4 7h15v13H4zM4 7l11-4v4M15 13h4',places:'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',more:'M5 12h.1M12 12h.1M19 12h.1',polls:'M4 20v-8h4v8M10 20V4h4v16M16 20v-11h4v11',wheel:'M12 3a9 9 0 100 18 9 9 0 100-18M12 3v18M3 12h18M6 6l12 12M18 6L6 18',photos:'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 100-7'}
const Icon=({n})=><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]}/></svg>
const Pick=({on,children,className})=><label className={className}>{children}<input className="hide" type="file" accept="image/*" multiple onChange={e=>{on([...e.target.files]);e.target.value=''}}/></label>
const long=d=>new Date(d+'T00:00').toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'})

function Timer({t}){
  const [now,set]=useState(Date.now())
  useEffect(()=>{const i=setInterval(()=>set(Date.now()),1000);return()=>clearInterval(i)},[])
  const ms=new Date(t.start+'T'+(t.time||'00:00'))-now
  if(ms<=0) return <p className="big-msg">{countdown(t)}</p>
  const s=Math.floor(ms/1000)
  return <div className="timer">{[[Math.floor(s/86400),'días'],[Math.floor(s/3600)%24,'horas'],[Math.floor(s/60)%60,'minutos'],[s%60,'segundos']].map(([v,l])=><div key={l}><b>{String(v).padStart(2,'0')}</b><small>{l}</small></div>)}</div>
}
function Weather({dest}){
  const [w,set]=useState('Cargando clima…')
  useEffect(()=>{let on=true;set('Cargando clima…');(async()=>{try{
    const g=await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&name='+encodeURIComponent(dest))).json()
    const {latitude:a,longitude:o}=g.results[0]
    const d=(await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${a}&longitude=${o}&timezone=auto&forecast_days=1&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max`)).json()).daily
    on&&set(`Máx. ${Math.round(d.temperature_2m_max[0])}°, mín. ${Math.round(d.temperature_2m_min[0])}°, lluvia ${d.precipitation_probability_max[0]}%`)
  }catch{on&&set('No disponible en este momento')}})();return()=>{on=false}},[dest])
  return <div className="weather"><b>Clima de hoy en {dest}</b><span>{w}</span></div>
}
function Home({t,save,go,cover}){
  const [edit,setEdit]=useState(false)
  return <>
    <div className="hero big" style={t.cover&&{backgroundImage:`linear-gradient(90deg,#0f3528cc,#0f352833),url(${t.cover})`}}>
      <Pick className="cam" on={f=>cover(f[0])}><Icon n="photos"/></Pick>
      <h1>{t.dest}</h1><span>{long(t.start)} al {long(t.end)}</span>
      <span>Salida del grupo: {t.time?t.time+' h':'horario sin definir'}</span><Timer t={t}/>
      <button className="link" onClick={()=>go('more')}>Editar destino y fechas</button><Weather dest={t.dest}/>
    </div>
    <div className="grid">{[['money','Cargar gasto'],['plan','Nuevo plan'],['polls','Crear votación'],['songs','Sugerir canción']].map(([k,l])=><button key={k} className="tile" onClick={()=>go(k)}><Icon n={k}/>{l}</button>)}</div>
    <div className="card spotify"><span className="note">♫</span><div><b>Playlist oficial del viaje</b><br/>{t.spotify?<a href={t.spotify} target="_blank" rel="noreferrer">Abrir en Spotify</a>:'Sin enlace todavía'}</div>
      <button className="link" onClick={()=>setEdit(!edit)}>Editar enlace</button></div>
    {edit&&<Form fields={[F('url','Enlace de la playlist',{type:'url',required:true,pattern:'https://open\\.spotify\\.com/.*',defaultValue:t.spotify})]} submit="Guardar enlace" onSave={v=>{save({spotify:v.url});setEdit(false)}}/>}
    <div className="grid"><button className="tile" onClick={()=>go('wheel')}><Icon n="wheel"/>Ruleta de amigos</button><button className="tile light" onClick={()=>go('photos')}><Icon n="photos"/>Subir fotos</button></div>
  </>
}
function Photos({t,save,who,say}){
  const list=t.photos||[]
  const add=async files=>{try{const n=await Promise.all(files.map(async f=>({id:uid(),by:who,src:await shrink(f)})));save({photos:[...list,...n]})}catch{say('No se pudo leer una imagen',true)}}
  return <><Pick className="btn pick" on={add}>Subir fotos</Pick>
    <div className="grid">{list.map(p=><figure key={p.id}><img src={p.src} alt="Foto del viaje"/><figcaption>Subió {t.members.find(m=>m.id===p.by)?.name}<br/><a href={p.src+'&download=viaje.jpg'}>Descargar</a> <Del on={()=>save({photos:list.filter(x=>x.id!==p.id)})}/></figcaption></figure>)}</div></>
}

function Login({join,say,note}){
  const [isNew,setNew]=useState(!!join)
  const go=v=>{(async()=>{
    const r=isNew?await sb.auth.signUp({email:v.email,password:v.password,options:{data:{name:v.name},emailRedirectTo:location.href}})
      :await sb.auth.signInWithPassword({email:v.email,password:v.password})
    if(r.error) say(r.error.message,true); else if(!r.data.session) say('Revisá tu email para confirmar la cuenta')
  })();return false}
  return <main>{note}<header className="brand"><h1>Rumbo</h1><p>{join?'Te invitaron a un viaje. Entrá para sumarte.':'El viaje del grupo, en un solo lugar.'}</p></header>
    <Form key={String(isNew)} fields={[...(isNew?[F('name','Tu nombre',{required:true})]:[]),F('email','Email',{type:'email',required:true}),F('password','Contraseña',{type:'password',required:true,minLength:6})]} submit={isNew?'Crear cuenta':'Entrar'} onSave={go}/>
    <button className="link" onClick={()=>setNew(!isNew)}>{isNew?'Ya tengo cuenta':'Crear una cuenta nueva'}</button></main>
}
function Invite({t,say}){
  const url=`${location.origin}/?join=${t.code}`
  const share=async()=>{try{if(navigator.share)await navigator.share({title:t.name,url});else{await navigator.clipboard.writeText(url);say('Enlace copiado')}}catch{}}
  return <div className="card"><h3>Invitá a tus amigos</h3><p style={{wordBreak:'break-all'}}>{url}</p><button className="btn" onClick={share}>Compartir enlace</button></div>
}

export default function App(){
  const [user,setUser]=useState(undefined),[trips,setTrips]=useState(null),[id,setId]=useState(null),[tab,setTab]=useState('home'),[toast,setToast]=useState(null)
  const say=(text,bad)=>setToast({text,bad})
  const join=new URLSearchParams(location.search).get('join'), uidMe=user?.id
  const reload=async()=>{try{setTrips(await load())}catch(e){say('No se pudo cargar: '+e.message,true)}}
  useEffect(()=>{const {data}=sb.auth.onAuthStateChange((_,s)=>setUser(s?.user||null));return()=>data.subscription.unsubscribe()},[])
  useEffect(()=>{
    if(!uidMe){setTrips(null);setId(null);return}
    (async()=>{
      if(join){try{const tid=ok(await sb.rpc('join_trip',{code:join,display_name:user.user_metadata.name||user.email.split('@')[0]}));history.replaceState(null,'','/');setId(tid)}
        catch(e){say(e.message,true)}}
      await reload()})()
    let timer; const later=()=>{clearTimeout(timer);timer=setTimeout(reload,300)}
    const ch=sb.channel('cambios')
    for(const table of ['trips','members','items','votes']) ch.on('postgres_changes',{event:'*',schema:'public',table},later)
    ch.subscribe(); window.addEventListener('focus',later)
    return()=>{clearTimeout(timer);sb.removeChannel(ch);window.removeEventListener('focus',later)}
  },[uidMe])
  useEffect(()=>{if(toast){const x=setTimeout(()=>setToast(null),4000);return()=>clearTimeout(x)}},[toast])
  useEffect(()=>{window.scrollTo(0,0)},[tab,id])
  const note=toast&&<div role="status" className={'toast'+(toast.bad?' bad':'')}>{toast.text}</div>
  if(user===null) return <Login join={join} say={say} note={note}/>
  if(!user||!trips) return <main>{note}<p>Cargando…</p><button className="link" onClick={reload}>Reintentar</button></main>
  const t=trips.find(x=>x.id===id)
  const checkDates=v=>v.end>=v.start||(say('El regreso no puede ser antes de la salida',true),false)
  if(!t) return <main>{note}<header className="brand"><h1>Rumbo</h1><p>Hola, {user.user_metadata.name||user.email}</p></header>
    {trips.map(x=><button key={x.id} className="hero" style={x.cover&&{backgroundImage:`url(${x.cover})`}} onClick={()=>{setId(x.id);setTab('home')}}>
      <h2>{x.name}</h2><span>{x.dest}</span><b>{countdown(x)}</b></button>)}
    <h2>Crear un viaje</h2>
    <Form fields={tripFields()} submit="Crear viaje" onSave={(v,f)=>{if(!checkDates(v))return false
      createTrip(v).then(async n=>{await reload();setId(n);setTab('home');f.reset();say('Viaje creado')},e=>say('No se pudo crear: '+e.message,true));return false}}/>
    <button className="link" onClick={()=>sb.auth.signOut()}>Cerrar sesión</button></main>
  const save=async p=>{setTrips(all=>all.map(x=>x.id===t.id?{...x,...p}:x))
    try{await dbSave(t,p,uidMe)}catch(e){say('No se pudo guardar: '+e.message,true)}
    await reload()}
  const remove=async()=>{try{ok(await sb.from('trips').delete().eq('id',t.id));setId(null);await reload()}catch(e){say(e.message,true)}}
  const titles={plan:'Itinerario',money:'Gastos',more:'Más',polls:'Votaciones',wheel:'Ruleta',photos:'Fotos',songs:'Playlist'}
  const cover=f=>f&&shrink(f).then(c=>save({cover:c}),()=>say('No se pudo leer esa imagen',true))
  const admin=t.members.find(m=>m.id===uidMe)?.admin
  return <main className="app">{note}
    <nav className="top"><button className="brandbtn" onClick={()=>setId(null)}><span className="logo">✈</span>{t.name}</button>
      <span>{t.members.find(m=>m.id===uidMe)?.name}</span></nav>
    {tab!=='home'&&<h1>{titles[tab]}</h1>}
    {tab==='home'?<Home key={t.id} t={t} save={save} go={setTab} cover={cover}/>
    :LISTS[tab]?<List key={tab} cfg={LISTS[tab]} items={t[tab]} change={v=>save({[tab]:v})} me={uidMe} say={say}/>
    :tab==='money'?<Money t={t} save={save} say={say}/>:tab==='polls'?<Polls t={t} save={save} me={uidMe} say={say}/>
    :tab==='wheel'?<Wheel members={t.members}/>:tab==='photos'?<Photos t={t} save={save} who={uidMe} say={say}/>:<>
      <div className="grid">{['polls','songs','wheel','photos'].map(k=><button key={k} className="tile" onClick={()=>setTab(k)}>{titles[k]}</button>)}</div>
      <Invite t={t} say={say}/>
      <div className="card"><h3>Integrantes</h3>{t.members.map(m=><div className="line" key={m.id}><span>{m.name}</span><small>{m.admin?'Admin':'Participante'}</small></div>)}</div>
      <h2>Editar el viaje</h2>
      <Form key={t.id} fields={tripFields(t)} submit="Guardar cambios" onSave={v=>{if(checkDates(v)){save(v);say('Cambios enviados')}return false}}/>
      {admin&&<Del on={remove}/>}</>}
    <nav className="bar">{[['home','Inicio'],['plan','Itinerario'],['money','Gastos'],['more','Más']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}><Icon n={k}/>{l}</button>)}</nav>
  </main>
}
