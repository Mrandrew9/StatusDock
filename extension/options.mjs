import {settings,config,parseConfig,mergeConfig,download,validQuiet} from './operations.mjs'
import {source} from './feeds.mjs'
const $=id=>document.getElementById(id)
const notice=text=>$('notice').textContent=text
let state, incoming
const fields=new Map()
function times() {
  $('start').disabled=$('end').disabled=state.quietLocked || !$('quiet').checked
}
async function render() {
  state=await settings()
  fields.clear()
  $('groups').replaceChildren()
  for (const domain of state.domains) {
    const label=document.createElement('label')
    const input=document.createElement('input')
    input.maxLength=48
    input.placeholder='Group name'
    input.value=state.groups[domain] || ''
    fields.set(domain,input)
    label.append(domain,input)
    $('groups').append(label)
  }
  if (!fields.size) $('groups').textContent='Add services from the toolbar popup.'
  $('quiet').checked=Boolean(state.quiet)
  $('quiet').disabled=state.quietLocked
  if (state.quiet) {
    const [start,end]=state.quiet.split('-')
    $('start').value=start
    $('end').value=end
  }
  times()
  const managed=[state.locked && 'Auto-check',state.blocked && 'Desktop alerts',state.quietLocked && 'Quiet hours'].filter(Boolean)
  $('policy').hidden=!managed.length
  $('policy').textContent='Managed by your organization · '+managed.join(', ')
}
$('quiet').onchange=times
document.querySelector('form').onsubmit=async event=>{
  event.preventDefault()
  const quiet=$('quiet').checked ? $('start').value+'-'+$('end').value : ''
  if (!validQuiet(quiet)) return notice('Choose different start and end times.')
  const groups=Object.fromEntries([...fields].map(([domain,input])=>[domain,input.value.trim()]))
  await chrome.storage.local.set(state.quietLocked ? {groups} : {groups,quiet})
  notice('Settings saved. Reopen the popup to see your groups.')
}
$('export').onclick=async()=>{
  const data=config(await settings())
  download('StatusDock-settings.json',JSON.stringify(data,null,2),'application/json')
}
$('choose').onclick=()=>$('file').click()
$('cancel').onclick=()=>{
  incoming=null
  $('review').hidden=true
  $('file').value=''
}
$('file').onchange=async()=>{
  const file=$('file').files[0]
  if (!file) return
  $('cancel').onclick()
  try {
    if (file.size>128*1024) throw Error('Choose a settings file smaller than 128 KB.')
    incoming=parseConfig(await file.text())
    $('preview').textContent=[
      'Auto-check '+(incoming.monitoring?'on':'off'),
      'Desktop alerts '+(incoming.alerts?'on':'off'),
      'Quiet hours '+(incoming.quiet || 'off'),
      ...incoming.domains.map(d=>d+'   ·   '+(incoming.groups[d] || 'Ungrouped'))
    ].join('\n')
    $('review').hidden=false
    notice('Review the settings before applying them.')
  } catch(error) {notice('Import failed. '+error.message)}
}
$('apply').onclick=async()=>{
  const data=incoming
  if (!data) return
  $('apply').disabled=true
  try {
    mergeConfig(state,data)
    const origins=data.domains.map(source).filter(site=>!site.slack).map(site=>site.origin+'/*')
    const permissions=data.alerts && !state.blocked ? ['notifications'] : []
    if ((origins.length || permissions.length) && !await chrome.permissions.request({origins,permissions}))
      return notice('Permission declined. Saved settings are unchanged.')
    const current=await settings()
    const update=mergeConfig(current,data)
    await chrome.storage.local.set(update)
    $('cancel').onclick()
    await render()
    notice('Settings imported. Updating service schedules…')
    const result=await chrome.runtime.sendMessage({type:'view'})
    notice(result?.rows?'Settings imported and schedules updated.':'Settings imported. Open the popup to refresh schedules.')
  } catch(error) {notice(error.message)}
  finally { $('apply').disabled=false }
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='managed') render()
})
await render()
