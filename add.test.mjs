import test from 'node:test'
import assert from 'node:assert/strict'
import {requestSite} from './extension/add.mjs'
import {source} from './extension/feeds.mjs'
const listeners=[]
const event={addListener:f=>listeners.push(f)}
const ignored={addListener(){}}
const state={domains:[]},session={}
globalThis.chrome={
  storage:{session:{set:async v=>Object.assign(session,v),get:async()=>session,remove:async k=>delete session[k]},
    local:{get:async()=>state,set:async v=>Object.assign(state,v)},onChanged:ignored},
  permissions:{onAdded:event,contains:async()=>true},
  runtime:{onInstalled:ignored,onStartup:ignored,onMessage:ignored},alarms:{onAlarm:ignored}
}
await import('./extension/worker.mjs')
const site=source('githubstatus.com')
const grant=async (...origins)=>Promise.all(listeners.map(fn=>fn({origins})))
test('denial clears intent and unrelated grants do not add services',async()=>{
  chrome.permissions.request=async()=>false
  await assert.rejects(requestSite(site),/declined/)
  await grant(site.origin+'/*')
  assert.deepEqual(session,{})
  assert.deepEqual(state.domains,[])
})
test('worker finishes once when popup never resumes after permission prompt',async()=>{
  chrome.permissions.request=()=>new Promise(()=>{})
  void requestSite(site)
  await grant('https://status.miro.com/*')
  assert.deepEqual(state.domains,[])
  await grant(site.origin+'/*')
  await grant(site.origin+'/*')
  assert.deepEqual(state.domains,[site.domain])
  assert.deepEqual(session,{})
})
