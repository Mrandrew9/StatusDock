import {source,check} from './feeds.mjs'
const select = id => document.querySelector(id)
const input = select('#domain'), hint = select('#hint'), refresh = select('#refresh')
const list = select('#list'), summary = select('#summary'), time = select('#time')
let {domains} = await chrome.storage.local.get({domains:['slack-status.com']})
let generation = 0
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

async function update() {
  const run = ++generation
  list.replaceChildren()
  refresh.disabled = true
  summary.textContent = 'Checking services…'
  time.textContent = ''
  const results = await Promise.all(domains.map(async domain=>{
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
    row.append(text,status,remove)
    list.append(row)
    const result = await check(site)
    status.dataset.level = status.textContent = result.level
    if (result.detail) text.append(element('small',result.detail))
    return result.level
  }))
  if (run!==generation) return
  const ok = results.filter(x=>x==='Operational').length
  summary.textContent = !results.length ? 'Add your first service' :
    ok===results.length ? 'All services operational' : ok+' of '+results.length+' operational'
  time.textContent = results.length ? 'Checked at '+new Date().toLocaleTimeString() : ''
  refresh.disabled = false
}
select('form').onsubmit = async event=>{
  event.preventDefault()
  const add = select('#add')
  add.disabled = true
  try {
    const site = source(input.value)
    if (domains.includes(site.domain)) throw Error('Already tracking '+site.name+'.')
    if (!site.slack && !await chrome.permissions.request(permission(site)))
      throw Error('Access declined. No service added.')
    await save([site.domain,...domains])
    input.value = ''
    hint.textContent = 'Added '+site.name+'. Select its name to open the status page.'
  } catch (error) {
    hint.textContent = error instanceof TypeError ? 'Enter a valid status domain.' : error.message
  } finally { add.disabled = false }
}
refresh.onclick = update
update()
