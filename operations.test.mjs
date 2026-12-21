import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {muted,validQuiet,settings,config,parseConfig,mergeConfig,csv,message} from './extension/operations.mjs'
const domain='slack-status.com'
const data={domains:[domain],groups:{[domain]:'Collaboration'},quiet:'22:00-07:00',monitoring:true,alerts:true}
const item={domain,title:'Search delayed',id:'123',first:1000,last:2000,stage:'active',components:['Search'],steps:[{at:1000,stage:'active'}]}
const at=(h,m)=>new Date(2026,0,1,h,m)
test('quiet hours include start, exclude end and cross midnight',()=>{
  for(const [h,m,want] of [[21,59,false],[22,0,true],[0,0,true],[6,59,true],[7,0,false]])
    assert.equal(muted(data.quiet,at(h,m)),want)
})
test('daytime and disabled quiet hours',()=>{
  assert.equal(muted('10:00-16:00',at(12,0)),true)
  assert.equal(muted('10:00-16:00',at(20,0)),false)
  assert.equal(muted('',at(12,0)),false)
})
test('reject invalid times',()=>{
  for(const val of ['24:00-07:00','00:00-00:00','10:10-20:60','2:00-03:00',null])
    assert.equal(validQuiet(val),false)
})
test('settings round trip excludes vendor history and caches',()=>{
  const json=JSON.stringify(config({...data,history:[item],checks:{}}))
  assert.deepEqual(parseConfig(json),data)
  assert.ok(!json.includes('Search delayed'))
})
test('merge keeps extra services and existing groups',()=>{
  const now={domains:['example.com',domain],groups:{'example.com':'Tools'}}
  const merged=mergeConfig(now,data)
  assert.deepEqual(merged.domains,now.domains)
  assert.equal(merged.groups['example.com'],'Tools')
  assert.equal(merged.groups[domain],'Collaboration')
})
test('reject duplicate, wildcard, URL and malformed service imports',()=>{
  for(const bad of ['*.example.com','https://foo.com','localhost','foo.com/test',domain,'foo.com:443']){
    const input=config(data)
    input.services.push({domain:bad,group:''})
    assert.throws(()=>parseConfig(JSON.stringify(input)))
  }
})
test('managed preferences override local values and are excluded from imports',async()=>{
  globalThis.chrome={storage:{local:{get:async d=>({...d,...data})},managed:{get:async()=>({AutoCheck:false,DisableAlerts:true,QuietHours:'12:00-13:00'})}}}
  const current=await settings()
  assert.equal(current.alerts,false)
  assert.equal(current.monitoring,false)
  assert.equal(current.quiet,'12:00-13:00')
  assert.deepEqual(Object.keys(mergeConfig(current,data)),['domains','groups'])
  delete globalThis.chrome
})
test('CSV preserves quotes, commas and mitigates spreadsheet formulas',()=>{
  const out=csv([{...item,title:'=SUM(1,2)',components:['A "quote"']}],{[domain]:' @group'})
  assert.ok(out.includes('"\'=SUM(1,2)"'))
  assert.ok(out.includes('"\' @group"'))
  assert.ok(out.includes('"A ""quote"""'))
  assert.match(out,/1970-01-01T00:00:01.000Z/)
})
test('incident update includes observations, source and active next check',()=>{
  const out=message(item,{due:3000},true)
  for(const label of ['Slack','Affected: Search','Next scheduled check','https://slack-status.com','First observed']) assert.ok(out.includes(label))
  assert.doesNotMatch(message(item,{due:3000},false),/Next scheduled/)
})
test('unknown and closed updates avoid implying an active issue',()=>{
  assert.match(message(item,{level:'Unknown'},true),/Current status unknown/)
  const out=message({...item,closed:3000,steps:[{stage:'No longer listed'}]},{due:4000},true)
  assert.match(out,/No longer listed/)
  assert.doesNotMatch(out,/Next scheduled/)
})
test('manifest resolves options and managed schema without additional required permissions',()=>{
  const manifest=JSON.parse(readFileSync('extension/manifest.json'))
  const schema=JSON.parse(readFileSync('extension/'+manifest.storage.managed_schema))
  assert.equal(schema.type,'object')
  assert.deepEqual(Object.keys(schema.properties),['AutoCheck','DisableAlerts','QuietHours'])
  assert.deepEqual(manifest.permissions,['storage','alarms'])
  assert.match(readFileSync('extension/'+manifest.options_page,'utf8'),/options.mjs/)
})
test('settings preview and denied access make no changes, approval imports',async()=>{
  const nodes={},writes=[]
  const node=()=>({append(){},replaceChildren(){}})
  globalThis.document={createElement:node,getElementById:id=>nodes[id]??=node(),querySelector:id=>nodes[id]??=node()}
  let allow=false
  globalThis.chrome={storage:{local:{get:async d=>({...d,...data}),set:async update=>writes.push(update)},onChanged:{addListener(){}}},
    permissions:{request:async ({origins})=>{assert.deepEqual(origins,['https://www.githubstatus.com/*']);return allow}},
    runtime:{sendMessage:async()=>({rows:[]})}}
  await import('./extension/options.mjs')
  const settingsFile=config({...data,domains:['www.githubstatus.com']})
  nodes.file.files=[{size:200,text:async()=>JSON.stringify(settingsFile)}]
  await nodes.file.onchange()
  assert.equal(nodes.review.hidden,false)
  await nodes.apply.onclick()
  assert.equal(writes.length,0)
  allow=true
  await nodes.apply.onclick()
  assert.deepEqual(writes[0].domains,[domain,'www.githubstatus.com'])
  delete globalThis.chrome
  delete globalThis.document
})
test('popup copy action writes plain text on click only',async t=>{
  const {copyButton}=await import('./extension/operations.mjs')
  const copied=[]
  globalThis.document={createElement:()=>({})}
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>copied.push(value)}})
  t.mock.method(globalThis,'setTimeout',()=>0)
  const button=copyButton(item,{due:3000},true)
  assert.equal(copied.length,0)
  await button.onclick()
  assert.equal(copied[0],message(item,{due:3000},true))
  delete navigator.clipboard
  delete globalThis.document
})
