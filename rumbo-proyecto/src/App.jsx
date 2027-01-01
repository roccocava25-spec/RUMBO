import {useState,useEffect,useRef} from 'react'
import {cents,money,split,balances,settle} from './logic.js'
const KEY='rumbo-v1', uid=()=>Math.random().toString(36).slice(2,10)
const load=()=>{try{return JSON.parse(localStorage.getItem(KEY))||[]}catch{return[]}}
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
const tripFields=t=>[F('name','Nombre del viaje',{required:true,defaultValue:t?.name}),F('dest','Destino',{required:true,defaultValue:t?.dest}),
  F('start','Salida',{type:'date',required:true,defaultValue:t?.start}),F('end','Regreso',{type:'date',required:true,defaultValue:t?.end})]

export default function App(){
  const [trips,setTrips]=useState(load),[id,setId]=useState(null),[tab,setTab]=useState('home'),[toast,setToast]=useState(null),[me,setMe]=useState('')
  const say=(text,bad)=>setToast({text,bad})
  useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify(trips))}catch{say('No se pudo guardar: el almacenamiento está lleno o bloqueado',true)}},[trips])
  useEffect(()=>{if(toast){const x=setTimeout(()=>setToast(null),3000);return()=>clearTimeout(x)}},[toast])
  useEffect(()=>window.scrollTo(0,0),[tab,id])
  const t=trips.find(x=>x.id===id)
  const save=p=>setTrips(all=>all.map(x=>x.id===id?{...x,...p}:x))
  const checkDates=v=>v.end>=v.start||(say('El regreso no puede ser antes de la salida',true),false)
  const note=toast&&<div role="status" className={'toast'+(toast.bad?' bad':'')}>{toast.text}</div>
  if(!t) return <main>{note}<header className="brand"><h1>Rumbo</h1><p>El viaje del grupo, en un solo lugar.</p></header>
    {trips.map(x=><button key={x.id} className="hero" style={x.cover&&{backgroundImage:`url(${x.cover})`}} onClick={()=>{setId(x.id);setMe(x.members[0].id);setTab('home')}}>
      <h2>{x.name}</h2><span>{x.dest}</span><b>{countdown(x)}</b></button>)}
    <h2>Crear un viaje</h2>
    <Form fields={[...tripFields(),F('who','Tu nombre',{required:true})]} submit="Crear viaje" onSave={({who,...v})=>{if(!checkDates(v))return false
      const n={...v,id:uid(),members:[{id:uid(),name:who,admin:true}],plan:[],res:[],places:[],songs:[],polls:[],expenses:[]}
      setTrips([...trips,n]);setId(n.id);setMe(n.members[0].id);setTab('home');say('Viaje creado')}}/></main>
  const who=me||t.members[0].id
  const next=t.plan.filter(a=>!a.done&&new Date(a.date+'T00:00')>=today()).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,3)
  const tabs={...LISTS,money:{title:'Gastos',icon:'💸'},polls:{title:'Votaciones',icon:'🗳️'},wheel:{title:'Ruleta',icon:'🎡'}}
  return <main>{note}
    <nav className="top"><button className="link" onClick={()=>tab==='home'?setId(null):setTab('home')}>‹ {tab==='home'?'Mis viajes':t.name}</button>
      <label>Soy <select value={who} onChange={e=>setMe(e.target.value)}>{t.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label></nav>
    {tab==='home'?<>
      <div className="hero big" style={t.cover&&{backgroundImage:`url(${t.cover})`}}><h1>{t.name}</h1><span>{t.dest}, {day(t.start)} al {day(t.end)}</span><b>{countdown(t)}</b></div>
      <div className="grid">{Object.entries(tabs).map(([k,c])=><button key={k} className="card tile" onClick={()=>setTab(k)}><span>{c.icon}</span>{c.title}</button>)}</div>
      <div className="card dark"><h3>Gastos del grupo</h3><p className="total">${money(t.expenses.reduce((a,e)=>a+e.total,0))}</p></div>
      <div className="card"><h3>Próximas actividades</h3>{next.length?next.map(a=><p key={a.id}>{day(a.date)} {a.time} {a.name}</p>):<p>Cargá actividades en Itinerario.</p>}</div>
      <div className="card"><h3>Integrantes</h3>{t.members.map(m=><div className="line" key={m.id}><span>{m.name}</span><small>{m.admin?'Admin':'Participante'}</small></div>)}</div>
      <Form fields={[F('n','Nombre de tu amigo o amiga',{required:true})]} submit="Agregar integrante" onSave={v=>{save({members:[...t.members,{id:uid(),name:v.n}]});say('Integrante agregado')}}/>
      <label className="card">Foto de portada<input type="file" accept="image/*" onChange={e=>{const f=e.target.files[0];if(f)shrink(f).then(cover=>{save({cover});say('Portada actualizada')},()=>say('No se pudo leer esa imagen',true))}}/></label>
      <details><summary>Editar o borrar el viaje</summary>
        <Form key={t.id} fields={tripFields(t)} submit="Guardar cambios" onSave={v=>{if(checkDates(v)){save(v);say('Viaje actualizado')}return false}}/>
        <Del on={()=>{setTrips(trips.filter(x=>x.id!==t.id));setId(null)}}/></details>
    </>:<><h1>{tabs[tab].title}</h1>
      {LISTS[tab]?<List key={tab} cfg={LISTS[tab]} items={t[tab]} change={v=>save({[tab]:v})} me={who} say={say}/>
      :tab==='money'?<Money t={t} save={save} say={say}/>:tab==='polls'?<Polls t={t} save={save} me={who} say={say}/>:<Wheel members={t.members}/>}</>}
  </main>
}
