import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate} from './extension/monitor.mjs'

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
  const state={alerts:true}
  globalThis.chrome={
    storage:{local:{get:async defaults=>({...defaults,...state}),set:async data=>Object.assign(state,data)},onChanged:listen('change')},
    runtime:{id:'test',onInstalled:listen('install'),onStartup:listen('startup'),onMessage:listen('message'),getURL:x=>x},
    alarms:{get:async key=>alarms.get(key),create:async (key,opt)=>alarms.set(key,opt),clear:async key=>alarms.delete(key),onAlarm:listen('alarm')},
    permissions:{contains:async()=>true},
    notifications:{create:async (_,data)=>notifications.push(data.title)},
    action:{setBadgeText:async ({text})=>badges.push(text),setBadgeBackgroundColor:async()=>{}}
  }
  let issue=true
  t.mock.method(globalThis,'fetch',async()=>Response.json(issue?{status:'active',active_incidents:[{type:'incident'}]}:{status:'ok',active_incidents:[]}))
  await import('./extension/worker.mjs')
  const refresh=()=>new Promise(resolve=>listeners.message({type:'refresh'},{id:'test'},resolve))
  await listeners.install()
  assert.equal(alarms.get('statusdock-refresh').periodInMinutes,5)
  listeners.alarm({name:'statusdock-refresh'})
  await refresh()
  assert.equal(badges.at(-1),'1')
  assert.equal(notifications.length,1)
  issue=false
  await refresh()
  assert.equal(notifications[1],'Slack · Recovered')
  state.monitoring=false
  listeners.change({monitoring:{}},'local')
  issue=true
  await refresh()
  assert.equal(alarms.size,0)
  assert.equal(badges.at(-1),'')
  assert.equal(notifications.length,2)
  delete globalThis.chrome
})
