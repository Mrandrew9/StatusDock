import {settings,muted} from './operations.mjs'
import {record} from './history.mjs'
import {evaluate,nextCheck,deferCheck} from './monitor.mjs'
import {source,check} from './feeds.mjs'

const alarm = 'statusdock-refresh'
const storage = chrome.storage.local
let queue = Promise.resolve()
function enqueue(task) {
  const result = queue.then(task)
  queue = result.catch(error=>console.error('StatusDock check failed',error))
  return result
}
async function schedule(enabled,checks) {
  const times = Object.values(checks).map(entry=>entry.due)
  if (!enabled || !times.length) return chrome.alarms.clear(alarm)
  // Replace the previous alarm with the earliest outstanding deadline.
  await chrome.alarms.create(alarm,{when:Math.min(...times)})
}

async function scan(automatic=false,force=false,startup=false) {
  const {domains,monitoring,previous,checks} = await settings()
  if (automatic && !monitoring) return schedule(false,{})
  const now = Date.now()
  const rows = await Promise.all(domains.map(async domain=>{
    const cached = checks[domain]
    const deferred = deferCheck(cached,now,{monitoring,force,startup})
    if (deferred) return {domain,...deferred}
    const site = source(domain)
    const allowed = await chrome.permissions.contains({origins:[site.origin+'/*']})
    const result = allowed ? await check(site) :
      {level:'Unknown',detail:'Access denied. Remove and add this service to grant access.'}
    const checkedAt = Date.now()
    return {domain,...result,checkedAt,due:nextCheck(result.level,checkedAt,result.retryAt)}
  }))
  const current = await settings({history:[]})
  if (JSON.stringify(domains)!==JSON.stringify(current.domains) ||
      monitoring!==current.monitoring) return {retry:true}
  const {next,events,badge,color} = evaluate(rows,previous)
  const deadlines = Object.fromEntries(rows.map(({domain,...entry})=>[domain,entry]))
  const history = record(current.history,rows,Date.now())
  await storage.set({previous:next,checks:deadlines,history})
  await schedule(monitoring,deadlines)
  await chrome.action.setBadgeBackgroundColor({color})
  await chrome.action.setBadgeText({text:monitoring ? badge : ''})
  if (monitoring && current.alerts && !muted(current.quiet) && events.length &&
      await chrome.permissions.contains({permissions:['notifications']})) {
    for (const {domain,level} of events) {
      const {name,origin} = source(domain)
      await chrome.notifications.create(origin,{
        type:'basic',iconUrl:chrome.runtime.getURL('icon.png'),
        title:name+' · '+level,
        message:level==='Recovered' ? 'Service is operational again.' :
          rows.find(row=>row.domain===domain).detail || 'Open StatusDock for details.'
      }).catch(error=>console.warn('Notification failed',error))
    }
  }
  return {rows,history,monitoring,groups:current.groups}
}

async function initialize() {
  await scan(true,false,true)
}
chrome.runtime.onInstalled.addListener(()=>enqueue(initialize))
chrome.runtime.onStartup.addListener(()=>enqueue(initialize))
chrome.alarms.onAlarm.addListener(event=>{
  if (event.name===alarm) return enqueue(()=>scan(true))
})
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='managed' || (area==='local' && changes.monitoring))
    enqueue(async()=>{
      const {monitoring} = await settings()
      if (monitoring) return scan(true)
      await schedule(false,{})
      await chrome.action.setBadgeText({text:''})
    })
})
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (!['refresh','view'].includes(message?.type) || sender.id!==chrome.runtime.id) return
  enqueue(()=>scan(false,message.type==='refresh')).then(reply,()=>reply({error:true}))
  return true
})
