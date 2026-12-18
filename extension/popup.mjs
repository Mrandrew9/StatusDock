import {requestSite} from './add.mjs'
import {maxServices} from './limits.mjs'
import {renderJournal} from './journal.mjs'
import {source} from './feeds.mjs'
const select = id => document.querySelector(id)
const input = select('#domain'), hint = select('#hint'), refresh = select('#refresh')
const list = select('#list'), summary = select('#summary'), time = select('#time')
import {settings,copyButton} from './operations.mjs'
const monitor = select('#monitor'), alerts = select('#alerts')
const notificationPermission = {permissions:['notifications']}
let {domains,monitoring,alerts:enabled,locked,blocked} = await settings()
select('#options').onclick=()=>chrome.runtime.openOptionsPage()
monitor.disabled=locked
if (locked || blocked) hint.textContent='Some controls are managed by your organization.'
monitor.checked = monitoring
alerts.checked = enabled && await chrome.permissions.contains(notificationPermission)
alerts.disabled = blocked || !monitor.checked
monitor.onchange = async ()=>{
  alerts.disabled = blocked || !monitor.checked
  await chrome.storage.local.set({monitoring:monitor.checked})
  update()
}
alerts.onchange = async ()=>{
  try {
    if (alerts.checked && !await chrome.permissions.request(notificationPermission)) {
      alerts.checked = false
      hint.textContent = 'Notifications were declined. Desktop alerts are off.'
    }
    await chrome.storage.local.set({alerts:alerts.checked})
    if (!alerts.checked && enabled) await chrome.permissions.remove(notificationPermission)
    enabled = alerts.checked
    if (enabled) hint.textContent = 'Alerts enabled for new issues, escalations and recoveries.'
  } catch {
    alerts.checked = false
    await chrome.storage.local.set({alerts:false})
    hint.textContent = 'Unable to enable desktop notifications.'
  }
}
const overview=select('#overview'), journal=select('#journal')
let snapshot={rows:[]}, view='services'
const views=['services','history','calendar']
function showView(next) {
  view=next
  overview.hidden=view!=='services'
  journal.hidden=!overview.hidden
  for (const key of views) select('#'+key).setAttribute('aria-pressed',String(view===key))
  if (!journal.hidden) renderJournal(journal,view,snapshot)
}
for (const key of views) select('#'+key).onclick=()=>showView(key)
let generation = 0
let pendingTimer
const permission = site => ({origins:[site.origin+'/*']})

function element(tag, text='') {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

async function save(next) {
  await chrome.storage.local.set({domains:next})
  domains = next
  update()
}

const quick=select('#quick')
const catalog=['www.githubstatus.com','status.asana.com','status.miro.com','slack-status.com'].map(source)
let adding=false
function renderQuick() {
  quick.replaceChildren()
  const available=catalog.filter(site=>!domains.includes(site.domain))
  quick.hidden=adding || !available.length || domains.length>=maxServices
  if (quick.hidden) return
  quick.append('Quick add')
  for (const site of available) {
    const button=element('button',site.name)
    button.type='button'
    button.title='Add '+site.domain
    button.setAttribute('aria-label','Add '+site.name+' ('+site.domain+')')
    button.onclick=()=>addSite(site.domain,true)
    quick.append(button)
  }
}

async function update(force=false) {
  quick.hidden=true
  clearTimeout(pendingTimer)
  const run = ++generation
  select('#add').disabled=true
  list.replaceChildren()
  refresh.disabled = true
  summary.textContent = 'Checking services…'
  time.textContent = ''
  let response
  try {
    response = await chrome.runtime.sendMessage({type:force?'refresh':'view'})
  } catch { response = null }
  if (run!==generation) return
  refresh.disabled = false
  select('#add').disabled=false
  if (!response?.rows) {
    showView('services')
    summary.textContent = 'Check unavailable. Please refresh.'
    return
  }
  snapshot=response
  showView(view)
  const pending = response.rows.filter(row=>row.pending)
  if (pending.length) {
    const due = Math.min(...pending.map(row=>row.due))
    pendingTimer = setTimeout(()=>update(),Math.max(1000,due-Date.now()+500))
  }
  if (force) hint.textContent = 'Scheduled checks and rate limits are preserved. Recent results are reused for 60 seconds.'
  domains = response.rows.map(row=>row.domain)
  renderQuick()
  const group = row=>response.groups?.[row.domain] || ''
  const grouped = response.rows.some(group)
  let heading
  const results = [...response.rows].sort((a,b)=>group(a).localeCompare(group(b))).map(result=>{
    if (grouped && heading!==group(result)) {
      heading=group(result)
      list.append(element('h3',heading || 'Ungrouped'))
    }
    const domain = result.domain
    const site = source(domain)
    const row = element('article'), text = element('div'), link = element('a',site.name)
    link.href = site.origin
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.title = 'Open ' + site.domain
    const status = element('span','Checking')
    const remove = element('button','×')
    remove.title = 'Remove ' + site.name
    remove.setAttribute('aria-label',remove.title)
    remove.onclick = async ()=>{
      await save(domains.filter(d=>d!==domain))
      if (!site.slack) await chrome.permissions.remove(permission(site))
      hint.textContent = 'Removed ' + site.name
    }
    text.append(link)
    const initials = element('b',site.name.slice(0,2).toUpperCase())
    initials.setAttribute('aria-hidden','true')
    row.append(initials,text,status,remove)
    list.append(row)
    status.dataset.level = status.textContent = result.pending ? 'Scheduled' : result.level
    const clock = ms=>new Date(ms).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'})
    if (result.checkedAt) text.append(element('small','Checked '+clock(result.checkedAt)))
    if (monitor.checked && result.due) text.append(element('small','Next '+clock(result.due)))
    if (result.components?.length) text.append(element('small','Affected: '+result.components.join(', ')))
    if (result.detail) text.append(element('small',result.detail))
    const active=(response.history||[]).filter(i=>!i.closed && i.domain===domain)
    if (active.length===1) text.append(copyButton(active[0],result,monitor.checked))
    if (active.length>1) {
      const more=element('button','View incidents')
      more.onclick=()=>showView('history')
      text.append(more)
    }
    return result.level
  })
  const ok = results.filter(x=>x==='Operational').length
  summary.textContent = !results.length ? 'Add your first service' :
    pending.length===results.length ? 'Waiting for scheduled checks' :
    ok===results.length ? 'All services operational' : ok+' of '+results.length+' operational'
  time.textContent = results.length ? monitor.checked ? 'Automatic checks · 60–65 min healthy, 30–35 min otherwise' : 'Automatic checks paused' : ''
  refresh.disabled = false
}
select('form').onsubmit = async event=>{
  event.preventDefault()
  return addSite(input.value,false)
}
async function addSite(value,shortcut) {
  if (adding) return
  adding=true
  quick.hidden=true
  const add = select('#add')
  add.disabled = true
  try {
    if (domains.length>=maxServices) throw Error('Limit of 200 services reached.')
    const site = source(value)
    if (domains.includes(site.domain)) throw Error('Already tracking '+site.name+'.')
    if (site.slack) await save([site.domain,...domains])
    else {
      await requestSite(site)
      await update()
    }
    if (!shortcut) input.value = ''
    hint.textContent = 'Added '+site.name+'. Select its name to open the status page.'
  } catch (error) {
    hint.textContent = error instanceof TypeError ? 'Enter a valid status domain.' : error.message
  } finally { adding=false; add.disabled=false; renderQuick() }
}
refresh.onclick = ()=>update(true)
update()
