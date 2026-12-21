const month = 30 * 86400000
const text = value => typeof value==='string' ? value.trim().slice(0,160) : ''
const names = items => [...new Set((items || []).map(i=>text(i?.name ?? i)).filter(Boolean))].slice(0,20)
const human = value => text(value).replaceAll('_',' ')

export function describe(data,items,level,detail) {
  const affected = (data.components || []).filter(c=>!['operational','under_maintenance'].includes(c.status))
  const incidents = items.map(i=>{
    const title = text(i.name || i.title) || detail || level
    return {id:text(String(i.id || i.url || title)),title,
      stage:human(i.status) || level,components:names(i.components || i.services)}
  })
  if (!items.length && ['Issue','Major issue'].includes(level))
    incidents.push({id:'summary',title:detail || 'Service disruption',stage:level,components:names(affected)})
  const maintenance = (data.scheduled_maintenances || [])
    .filter(m=>['scheduled','in_progress','verifying'].includes(m.status))
    .map(m=>({title:text(m.name)||'Maintenance',stage:human(m.status),
      start:Date.parse(m.scheduled_for),end:Date.parse(m.scheduled_until)||null,components:names(m.components)}))
    .filter(m=>Number.isFinite(m.start)).sort((a,b)=>a.start-b.start).slice(0,30)
  return {incidents,maintenance,components:names([...affected,...incidents.flatMap(i=>i.components)])}
}

// Only a successful, newer snapshot can close an observation. Cached reads
// and failed checks must never extend the duration or manufacture a recovery.
export function record(history,rows,now) {
  const cutoff = now-month
  const byDomain = new Map(rows.map(row=>[row.domain,row]))
  const entries = history.filter(e=>byDomain.has(e.domain) && (e.closed || e.last)>=cutoff)
    .map(e=>({...e,steps:e.steps.filter(step=>step.at>=cutoff)}))
  for (const row of rows) {
    const {domain,incidents,checkedAt,level} = row
    if (!Array.isArray(incidents) || level==='Unknown' || !checkedAt || checkedAt<cutoff) continue
    const open = new Map(entries.filter(e=>e.domain===domain && !e.closed).map(e=>[e.id,e]))
    for (const incident of new Map(incidents.map(i=>[i.id,i])).values()) {
      let entry = open.get(incident.id)
      open.delete(incident.id)
      if (!entry) {
        entry = {domain,id:incident.id,first:checkedAt,last:0,steps:[]}
        entries.push(entry)
      }
      if (entry.last>=checkedAt) continue
      Object.assign(entry,incident,{last:checkedAt})
      if (entry.steps.at(-1)?.stage!==incident.stage)
        entry.steps.push({at:checkedAt,stage:incident.stage})
      entry.steps=entry.steps.slice(-50)
    }
    for (const entry of open.values()) {
      if (checkedAt<=entry.last) continue
      entry.closed=checkedAt
      entry.steps.push({at:checkedAt,stage:level==='Operational'?'Service operational':'No longer listed'})
      entry.steps=entry.steps.slice(-50)
    }
  }
  return entries.sort((a,b)=>(b.closed||b.last)-(a.closed||a.last)).slice(0,300)
}

export function duration(ms) {
  if (ms<60000) return 'Under 1 min'
  const minutes=Math.floor(ms/60000)
  return minutes<60 ? minutes+' min' : Math.floor(minutes/60)+'h '+minutes%60+'m'
}
