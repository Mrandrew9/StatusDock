import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,intervalMinutes,nextCheck,deferCheck} from './extension/monitor.mjs'

const run = (level,old)=>evaluate([{domain:'a',level}],{a:old})
for (const [old,level,event] of [
  ['Operational','Issue','Issue'],['Issue','Issue',undefined],
  ['Issue','Major issue','Major issue'],['Major issue','Issue',undefined],
  ['Major issue','Operational','Recovered'],['Issue','Unknown',undefined],
  ['Operational','Maintenance',undefined],['Maintenance','Operational',undefined]
]) test(old+' → '+level,()=>assert.deepEqual(run(level,old).events.map(e=>e.level),event?[event]:[]))
test('failed check preserves incident until confirmed recovery',()=>{
  const state=run('Unknown','Issue')
  assert.equal(state.badge,'?')
  assert.equal(run('Operational',state.next.a).events[0].level,'Recovered')
})
test('badge counts affected services only',()=>{
  const state=evaluate(['Issue','Major issue','Maintenance','Unknown','Operational'].map((level,i)=>({domain:String(i),level})),{removed:'Issue'})
  assert.equal(state.badge,'2')
  assert.equal(state.color,'#b42336')
  assert.equal(state.next.removed,undefined)
})
test('worker schedules checks and sends one alert per transition',async t=>{
  const listeners={}, badges=[], notifications=[], alarms=new Map()
  const listen=key=>({addListener:fn=>listeners[key]=fn})
  const state={alerts:true,domains:['slack-status.com','www.githubstatus.com']}
  let now=1800000000000
  t.mock.method(Date,'now',()=>now)
  t.mock.method(Math,'random',()=>0)
  const requests=[]
  const tick=()=>listeners.alarm({name:'statusdock-refresh'})
  globalThis.chrome={
    storage:{local:{get:async defaults=>({...defaults,...state}),set:async data=>Object.assign(state,data)},onChanged:listen('change')},
    runtime:{id:'test',onInstalled:listen('install'),onStartup:listen('startup'),onMessage:listen('message'),getURL:x=>x},
    alarms:{get:async key=>alarms.get(key),create:async (key,opt)=>alarms.set(key,opt),clear:async key=>alarms.delete(key),onAlarm:listen('alarm')},
    permissions:{contains:async()=>true},
    notifications:{create:async (_,data)=>notifications.push(data.title)},
    action:{setBadgeText:async ({text})=>badges.push(text),setBadgeBackgroundColor:async()=>{}}
  }
  let issue=true
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(new URL(url).hostname)
    if (url.includes('githubstatus')) return Response.json({status:{indicator:'none'},incidents:[]})
    return Response.json(issue?{status:'active',active_incidents:[{type:'incident'}]}:{status:'ok',active_incidents:[]})})
  await import('./extension/worker.mjs')
  const refresh=()=>new Promise(resolve=>listeners.message({type:'refresh'},{id:'test'},resolve))
  await listeners.install()
  assert.equal(requests.length,0)
  assert.equal(alarms.get('statusdock-refresh').when,now+30000)
  await refresh()
  assert.equal(requests.length,0)
  now+=30000
  await tick()
  assert.equal(alarms.get('statusdock-refresh').when, now+1800000)
  await listeners.startup()
  const view=()=>new Promise(resolve=>listeners.message({type:'view'},{id:'test'},resolve))
  const snapshot=await view()
  assert.equal(snapshot.rows[0].due,now+1800000)
  assert.equal(snapshot.history.length,1)
  assert.equal(snapshot.history[0].first,now)
  assert.equal(requests.length,2)
  now+=1800000
  await tick()
  assert.deepEqual(requests.slice(2),['slack-status.com'])
  assert.equal(alarms.get('statusdock-refresh').when,now+1800000)
  assert.equal(badges.at(-1),'1')
  assert.equal(notifications.length,1)
  issue=false
  now+=1800000
  await tick()
  assert.deepEqual(requests.slice(3),['slack-status.com','www.githubstatus.com'])
  assert.equal(alarms.get('statusdock-refresh').when,now+3600000)
  now+=1800000
  await tick()
  assert.equal(requests.length,5)
  await refresh()
  assert.equal(requests.length,7)
  assert.equal(notifications[1],'Slack · Recovered')
  assert.equal(state.history[0].steps.at(-1).stage,'Service operational')
  assert.equal(state.history[0].last-state.history[0].first,1800000)
  await Promise.all([refresh(),refresh(),refresh()])
  assert.equal(requests.length,7)
  state.monitoring=false
  now+=61000
  listeners.change({monitoring:{}},'local')
  issue=true
  await refresh()
  assert.equal(alarms.size,0)
  assert.equal(badges.at(-1),'')
  assert.equal(notifications.length,2)
  state.monitoring=true
  now+=61000
  t.mock.method(Math,'random',()=>0.5)
  await refresh()
  assert.equal(alarms.get('statusdock-refresh').when,now+1950000)
  const count=requests.length
  now+=1800000
  await tick()
  await view()
  assert.equal(requests.length,count)
  now+=150000
  await tick()
  assert.equal(requests.length,count+1)
  now+=61000
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:429,headers:{'Retry-After':'7200'}}))
  await refresh()
  const limited=await refresh()
  assert.equal(globalThis.fetch.mock.callCount(),2)
  assert.equal(limited.rows[0].due,now+7350000)
  delete globalThis.chrome
})

for (const level of ['Operational','Issue','Major issue','Maintenance','Unknown'])
  test('interval for '+level,()=>assert.equal(intervalMinutes(level),level==='Operational'?60:30))
test('independent jitter is bounded and never shortens the baseline',t=>{
  const samples=[0,0.99999999,0.5]
  t.mock.method(Math,'random',()=>samples.shift())
  assert.equal(nextCheck('Operational',0),3600000)
  assert.equal(nextCheck('Operational',0),3900000)
  assert.equal(nextCheck('Major issue',0),1950000)
})

test('first installation and overdue startup draw independent bounded delays',t=>{
  const samples=[0,0.99999999]
  t.mock.method(Math,'random',()=>samples.shift())
  const options={monitoring:true,startup:true}
  assert.equal(deferCheck(undefined,1000,options).due,31000)
  assert.equal(deferCheck({due:999},1000,options).due,301000)
})
test('wake burst is deferred once and manual refresh keeps the same slot',t=>{
  t.mock.method(Math,'random',()=>0.5)
  const options={monitoring:true,force:true}
  const pending=deferCheck({due:1000},100000,options)
  assert.equal(pending.due,265000)
  assert.equal(deferCheck(pending,110000,options),pending)
  assert.equal(deferCheck(pending,265000,options),null)
})
test('manual refresh cannot bypass randomized rate limit delay',()=>{
  const cached={retryAt:100000,due:200000,checkedAt:0}
  assert.equal(deferCheck(cached,150000,{monitoring:true,force:true}),cached)
})
test('manual mode needs no alarm for a first check',()=>{
  assert.equal(deferCheck(undefined,1000,{monitoring:false}),null)
})
test('scheduled checks do not show a question mark or drop a known issue',()=>{
  assert.equal(evaluate([{domain:'a',level:'Unknown',pending:true}],{}).badge,'')
  const held=evaluate([{domain:'a',level:'Unknown',pending:true}],{a:'Major issue'})
  assert.equal(held.badge,'1')
  assert.equal(held.color,'#b42336')
  assert.equal(held.events.length,0)
})
