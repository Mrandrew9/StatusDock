import {finishAdd} from './add.mjs'
import {mapLimited} from './limits.mjs'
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
  // A popup view of a fresh cache needs no network, history rewrite or alarm reset.
  if (!automatic && !force && domains.length===Object.keys(checks).length &&
      domains.every(domain=>checks[domain]?.due>now && !(checks[domain].pending && !monitoring))) {
    const {history,groups}=await storage.get({history:[],groups:{}})
    return {rows:domains.map(domain=>({domain,...checks[domain]})),history,groups,monitoring}
  }
  const rows = await mapLimited(domains,async domain=>{
    const cached = checks[domain]
    const deferred = deferCheck(cached,now,{monitoring,force,startup})
    if (deferred) return {domain,...deferred}
    const site = source(domain)
    const allowed = await chrome.permissions.contains({origins:[site.origin+'/*']})
    const result = allowed ? await check(site) :
      {level:'Unknown',detail:'Access denied. Remove and add this service to grant access.'}
    const checkedAt = Date.now()
    return {domain,...result,checkedAt,due:nextCheck(result.level,checkedAt,result.retryAt)}
  })
  const current = await settings({history:[]})
  if (JSON.stringify(domains)!==JSON.stringify(current.domains) ||
      monitoring!==current.monitoring) return {retry:true}
  const {next,events,badge,color} = evaluate(rows,previous)
  const deadlines = Object.fromEntries(rows.map(({domain,...entry})=>[domain,entry]))
  const history = record(current.history,rows,Date.now())
  await schedule(monitoring,deadlines)
  try {
    await storage.set({previous:next,checks:deadlines,history})
  } catch (error) {
    // Preserve deadlines if the optional journal has reached the storage quota.
    if (!/quota/i.test(error.message)) throw error
    await storage.set({previous:next,checks:deadlines,history:history.slice(0,50)})
    history.splice(50)
  }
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
  if (event.name===alarm) return enqueue(async()=>{
    try { return await scan(true) }
    catch (error) {
      await chrome.alarms.create(alarm,{delayInMinutes:5+Math.random()*5})
      throw error
    }
  })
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
// Notification IDs are status page origins, so a click opens that page.
// chrome.notifications only exists once the optional permission is granted.
let clicksReady = false
function listenForClicks() {
  if (clicksReady || !chrome.notifications?.onClicked) return
  clicksReady = true
  chrome.notifications.onClicked.addListener(id=>{
    if (!id.startsWith('https://')) return
    chrome.tabs?.create({url:id})
    chrome.notifications.clear(id)
  })
}
listenForClicks()
chrome.permissions.onAdded?.addListener(listenForClicks)
// Serialize grants separately so a slow feed cannot delay a permission response.
let additions=Promise.resolve()
function complete(pattern) {
  additions=additions.then(()=>finishAdd(pattern)).catch(()=>false)
  return additions
}
chrome.permissions.onAdded?.addListener(({origins=[]})=>{
  return Promise.all(origins.map(complete))
})
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (message?.type==='finishAdd' && sender.id===chrome.runtime.id) {
    complete(message.pattern).then(added=>reply({added}))
    return true
  }
  if (!['refresh','view'].includes(message?.type) || sender.id!==chrome.runtime.id) return
  enqueue(()=>scan(false,message.type==='refresh')).then(reply,()=>reply({error:true}))
  return true
})
