import {test} from 'node:test'
import assert from 'node:assert/strict'
import {source,parse,check} from './extension/feeds.mjs'
test('Slack aliases',()=>assert.equal(source('status.slack.com').endpoint,'https://slack-status.com/api/v2.0.0/current'))
test('GitHub endpoint',()=>assert.equal(source('https://githubstatus.com/').endpoint,'https://www.githubstatus.com/api/v2/summary.json'))
test('unsafe inputs',()=>{for (const url of ['http://foo.com','https://*.example.com','https://foo:pass@example.com','example.org/private','localhost','127.0.0.1']) assert.throws(()=>source(url))})
test('Slack healthy',()=>assert.equal(parse({status:'ok',active_incidents:[]},true).level,'Operational'))
test('Slack outage',()=>assert.equal(parse({status:'active',active_incidents:[{type:'outage',title:'Calls'}]},true).level,'Major issue'))
test('Slack incident',()=>assert.equal(parse({status:'active',active_incidents:[{type:'incident'}]},true).level,'Issue'))
for(const [indicator,level] of Object.entries({none:'Operational',minor:'Issue',major:'Major issue',critical:'Major issue',maintenance:'Maintenance'}))
  test(indicator,()=>assert.equal(parse({status:{indicator},incidents:[]}).level,level))
test('incident overrides green',()=>assert.equal(parse({status:{indicator:'none'},incidents:[{name:'Slow'}]}).level,'Issue'))
test('no false green on bad feeds',async t=>{
  for(const response of [new Response('html'),new Response('{}'),new Response('',{status:503}),Response.json({status:'ok'})]){
    t.mock.method(globalThis,'fetch',async()=>response)
    assert.equal((await check(source('status.slack.com'))).level,'Unknown')
    t.mock.restoreAll()
  }
})
test('Slack detail names the outage, not the first incident',()=>{
  const result=parse({status:'active',active_incidents:[{type:'incident',title:'Slow search'},{type:'outage',title:'Messages failing'}]},true)
  assert.equal(result.level,'Major issue')
  assert.equal(result.detail,'Messages failing')
})
test('Slack notice alone is maintenance, not an issue',()=>{
  const result=parse({status:'active',active_incidents:[{type:'notice',title:'Planned work'}]},true)
  assert.equal(result.level,'Maintenance')
  assert.equal(result.detail,'Planned work')
})
test('Slack notice does not hide a real incident',()=>assert.equal(parse({status:'active',active_incidents:[{type:'notice'},{type:'incident',title:'Calls'}]},true).level,'Issue'))
test('punycode TLDs are accepted',()=>assert.equal(source('status.xn--p1ai').domain,'status.xn--p1ai'))
