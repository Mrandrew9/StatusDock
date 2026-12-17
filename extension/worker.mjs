import {defaults,evaluate} from './monitor.mjs'
import {source,check} from './feeds.mjs'

const alarm = 'statusdock-refresh'
const storage = chrome.storage.local
let queue = Promise.resolve()
function enqueue(task) {
  const result = queue.then(task)
  queue = result.catch(error=>console.error('StatusDock check failed',error))
  return result
}
async function schedule(enabled) {
  if (!enabled) return chrome.alarms.clear(alarm)
  if (!await chrome.alarms.get(alarm))
    await chrome.alarms.create(alarm,{periodInMinutes:5})
}

async function scan(automatic=false) {
  const {domains,monitoring,previous} = await storage.get(defaults)
  if (automatic && !monitoring) return
  const rows = await Promise.all(domains.map(async domain=>{
    const site = source(domain)
    const allowed = await chrome.permissions.contains({origins:[site.origin+'/*']})
    const result = allowed ? await check(site) :
      {level:'Unknown',detail:'Access denied. Remove and add this service to grant access.'}
    return {domain,...result}
  }))
  const current = await storage.get(defaults)
  if (JSON.stringify(domains)!==JSON.stringify(current.domains) ||
      monitoring!==current.monitoring) return {retry:true}
  const {next,events,badge,color} = evaluate(rows,previous)
  await storage.set({previous:next})
  await chrome.action.setBadgeBackgroundColor({color})
  await chrome.action.setBadgeText({text:monitoring ? badge : ''})
  if (monitoring && current.alerts && events.length &&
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
  return {rows}
}

async function initialize() {
  const {monitoring} = await storage.get(defaults)
  await schedule(monitoring)
  await scan(true)
}
chrome.runtime.onInstalled.addListener(()=>enqueue(initialize))
chrome.runtime.onStartup.addListener(()=>enqueue(initialize))
chrome.alarms.onAlarm.addListener(event=>{
  if (event.name===alarm) enqueue(()=>scan(true))
})
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='local' && changes.monitoring)
    enqueue(async()=>{
      const {monitoring} = await storage.get(defaults)
      await schedule(monitoring)
      if (!monitoring) await chrome.action.setBadgeText({text:''})
    })
})
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (message?.type!=='refresh' || sender.id!==chrome.runtime.id) return
  enqueue(()=>scan()).then(reply,()=>reply({error:true}))
  return true
})
