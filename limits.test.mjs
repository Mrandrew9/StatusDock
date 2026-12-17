import {test} from 'node:test'
import assert from 'node:assert/strict'
import {source,check} from './extension/feeds.mjs'
import {mapLimited,readFeed,boundedResult} from './extension/limits.mjs'
import {mergeConfig} from './extension/operations.mjs'

test('200 service requests run eight at a time and keep input order',async()=>{
  const ids=Array.from({length:200},(_,i)=>i)
  let pending=0,peak=0
  const out=await mapLimited(ids,async i=>{
    peak=Math.max(peak,++pending)
    await new Promise(resolve=>setImmediate(resolve))
    pending--
    return i
  })
  assert.deepEqual(out,ids)
  assert.equal(peak,8)
})
test('response limit counts decoded bytes before JSON parsing',async()=>{
  await assert.rejects(readFeed(new Response('a'.repeat(2097153))),/2 MiB/)
})
test('oversize summaries keep severity and omit partial incident lists',()=>{
  const result=boundedResult({level:'Major issue',incidents:['x'.repeat(25000)]})
  assert.equal(result.level,'Major issue')
  assert.equal(result.incidents,undefined)
})
test('invalid DNS labels fail before permission requests',()=>{
  for(const domain of ['example..org','-example.org','a'.repeat(64)+'.org']) assert.throws(()=>source(domain))
})
test('imports cannot exceed aggregate service cap',()=>{
  const domains=Array.from({length:200},(_,i)=>i+'.example.com')
  assert.throws(()=>mergeConfig({domains},{domains:['status.example.com']}),/200/)
})
test('requests omit credentials and refuse redirects',async t=>{
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    return Response.json({status:'ok',active_incidents:[]})
  })
  assert.equal((await check(source('status.slack.com'))).level,'Operational')
})
