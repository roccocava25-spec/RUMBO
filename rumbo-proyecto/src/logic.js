// Todo el dinero se guarda en centavos (enteros) para no perder plata al redondear
export const cents = v => Math.round(Number(String(v).replace(',','.'))*100)
export const money = c => (c/100).toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:2})
export function split(total, ids){
  const base=Math.floor(total/ids.length), extra=total-base*ids.length
  return Object.fromEntries(ids.map((id,i)=>[id, base+(i<extra?1:0)]))
}
export function balances(members, expenses){
  const b=Object.fromEntries(members.map(m=>[m.id,0]))
  for(const e of expenses){ b[e.payer]+=e.total; for(const [id,c] of Object.entries(e.shares)) b[id]-=c }
  return b
}
// Empareja al mayor deudor con el mayor acreedor: pocas transferencias
export function settle(b){
  const l=Object.entries(b).map(([id,v])=>({id,v})), out=[]
  for(;;){ l.sort((a,z)=>a.v-z.v); const d=l[0], c=l[l.length-1]
    if(!d||d.v>=0||c.v<=0) return out
    const m=Math.min(-d.v,c.v); out.push({from:d.id,to:c.id,amount:m}); d.v+=m; c.v-=m }
}
