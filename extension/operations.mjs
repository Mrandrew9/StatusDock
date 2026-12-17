import {maxServices} from './limits.mjs'
import {source} from './feeds.mjs'
import {defaults} from './monitor.mjs'

const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/
export function validQuiet(value) {
  if (value==='') return true
  if (typeof value!=='string') return false
  const parts=value.split('-')
  return parts.length===2 && parts.every(p=>time.test(p)) && parts[0]!==parts[1]
}
export function muted(range,date=new Date()) {
  if (!range || !validQuiet(range)) return false
  const [start,end]=range.split('-')
  const now=String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0')
  return start<end ? now>=start && now<end : now>=start || now<end
}

export async function settings(extra={}) {
  const local=await chrome.storage.local.get({...defaults,groups:{},quiet:'',...extra})
  const policy=await chrome.storage.managed?.get(null) || {}
  const locked=typeof policy.AutoCheck==='boolean'
  const quietLocked=validQuiet(policy.QuietHours)
  return {...local,locked,quietLocked,blocked:policy.DisableAlerts===true,
    monitoring:locked ? policy.AutoCheck : local.monitoring,
    alerts:local.alerts && policy.DisableAlerts!==true,
    quiet:quietLocked ? policy.QuietHours : local.quiet}
}

export function config({domains,groups,quiet,monitoring,alerts}) {
  return {format:'StatusDock/1',services:domains.map(domain=>({domain,group:groups[domain]||''})),
    quiet,monitoring,alerts}
}
export function parseConfig(raw) {
  const data=JSON.parse(raw)
  if (data?.format!=='StatusDock/1' || !Array.isArray(data.services) || data.services.length>maxServices ||
      !validQuiet(data.quiet) || typeof data.monitoring!=='boolean' || typeof data.alerts!=='boolean')
    throw Error('Invalid StatusDock settings or over 200 services.')
  const domains=[],groups={}
  for (const entry of data.services) {
    const {domain,group}=entry
    if (typeof domain!=='string' || domain.length>253 || source(domain).domain!==domain ||
        domains.includes(domain) || typeof group!=='string' || group.length>48 || /[\x00-\x1f]/.test(group))
      throw Error('Invalid or duplicate domain or group.')
    domains.push(domain)
    groups[domain]=group.trim()
  }
  return {domains,groups,monitoring:data.monitoring,alerts:data.alerts,quiet:data.quiet}
}
export function mergeConfig(current,incoming) {
  const update={domains:[...new Set([...current.domains,...incoming.domains])],
    groups:{...current.groups,...incoming.groups}}
  if (update.domains.length>maxServices) throw Error('Import would exceed 200 services.')
  if (!current.locked) update.monitoring=incoming.monitoring
  if (!current.quietLocked) update.quiet=incoming.quiet
  if (!current.blocked) update.alerts=incoming.alerts
  return update
}

const iso=value=>value ? new Date(value).toISOString() : ''
const line=value=>String(value).replace(/[\r\n\t]+/g,' ').trim()
export function message(item,row,monitoring) {
  const site=source(item.domain)
  const stage=item.closed ? item.steps.at(-1)?.stage : row?.level==='Unknown' ? 'Current status unknown' : item.stage
  return [site.name+' — '+line(item.title),'Status: '+line(stage),
    item.components.length && 'Affected: '+item.components.map(line).join(', '),
    'First observed: '+iso(item.first),'Last observed: '+iso(item.last),
    item.closed && 'Closure observed: '+iso(item.closed),
    !item.closed && monitoring && row?.due && 'Next scheduled check: '+iso(row.due),
    'Source: '+site.origin].filter(Boolean).join('\n')
}

function cell(value) {
  let s=String(value??'')
  if (/^[\s\u0000-\u001f]*[=+@\-]/.test(s) || /^[\t\r\n]/.test(s)) s="'"+s
  return '"'+s.replaceAll('"','""')+'"'
}
export function csv(history,groups={}) {
  const header=['Service','Domain','Group','Incident ID','Title','Components','Last observed stage','First seen UTC','Last seen UTC','Closed UTC','Closure','Timeline UTC']
  return [header,...history.map(i=>[source(i.domain).name,i.domain,groups[i.domain],i.id,i.title,
    i.components.join(' | '),i.stage,iso(i.first),iso(i.last),iso(i.closed),
    i.closed?i.steps.at(-1)?.stage:'',i.steps.map(s=>iso(s.at)+' '+s.stage).join(' | ')])]
    .map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'
}
export function download(filename,body,type) {
  const url=URL.createObjectURL(new Blob([body],{type}))
  const a=document.createElement('a')
  a.href=url
  a.download=filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export function copyButton(item,row,monitoring) {
  const b=document.createElement('button')
  b.className='copy'
  b.textContent='Copy update'
  b.onclick=async()=>{
    const draft=message(item,row,monitoring)
    try {
      await navigator.clipboard.writeText(draft)
      b.textContent='Copied'
      setTimeout(()=>{b.textContent='Copy update'},2000)
    } catch {
      const box=document.createElement('textarea')
      box.value=draft
      box.readOnly=true
      box.rows=7
      b.after(box)
      box.select()
    }
  }
  return b
}
