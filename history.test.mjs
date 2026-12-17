import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parse} from './extension/feeds.mjs'
import {record,duration} from './extension/history.mjs'
import {renderJournal} from './extension/journal.mjs'

const domain='www.githubstatus.com'
const base=Date.UTC(2026,10,10)
const issue=(id,status)=>({id,status,name:'Delayed jobs',components:[{name:'Actions'}]})
const row=(minutes,incidents=[])=>({domain,checkedAt:base+minutes*60000,
  ...parse({status:{indicator:incidents.length?'minor':'none'},incidents})})
const start=row(0,[issue('1','investigating'),issue('2','identified')])
const first=record([], [start],base)

test('concurrent incidents and status changes remain distinct',()=>{
  const update=row(30,[issue('1','monitoring')])
  const h=record(first,[update],update.checkedAt)
  assert.equal(h.length,2)
  assert.deepEqual(h.find(i=>i.id==='1').steps.map(s=>s.stage),['investigating','monitoring'])
  assert.equal(h.find(i=>i.id==='2').steps.at(-1).stage,'No longer listed')
  assert.deepEqual(record(h,[update],update.checkedAt),h)
})
test('unknown checks never imply recovery or lengthen an observation',()=>{
  assert.deepEqual(record(first,[{domain,level:'Unknown',checkedAt:base+60000}],base+60000),first)
})
test('recovery and recurrence use different records',()=>{
  const closed=record(first,[row(60)],base+3600000)
  assert.equal(closed[0].steps.at(-1).stage,'Service operational')
  assert.equal(record(closed,[row(90,[issue('1','active')])],base+5400000).length,3)
})
test('removed services and stale history expire',()=>{
  assert.deepEqual(record(first,[],base),[])
  assert.deepEqual(record(first,[start],base+31*86400000),[])
})
test('duration only spans successful sightings',()=>{
  assert.equal(duration(380*60000),'6h 20m')
  assert.equal(duration(60000),'1 min')
})
test('Slack services and stable IDs',()=>{
  const feed=parse({status:'active',active_incidents:[{id:12,title:'Slow search',services:['Search'],status:'active'}]},true)
  assert.deepEqual(feed.components,['Search'])
  assert.equal(feed.incidents[0].id,'12')
})
test('component-only failure creates an observation',()=>{
  const feed=parse({status:{indicator:'none'},incidents:[],components:[{name:'CI',status:'partial_outage'}]})
  assert.deepEqual(feed.incidents[0].components,['CI'])
})
test('scheduled work stays separate from outages and sorts by start',()=>{
  const scheduled_maintenances=['2030-01-04','2030-01-01','bad'].map(scheduled_for=>({name:'Upgrade',scheduled_for,status:'scheduled'}))
  const feed=parse({status:{indicator:'none'},incidents:[],scheduled_maintenances})
  assert.equal(feed.level,'Operational')
  assert.equal(feed.maintenance.length,2)
  assert.equal(feed.maintenance[0].start,Date.parse('2030-01-01'))
})
test('journal renders a timeline and calendar as plain text',()=>{
  const node=()=>({children:[],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}})
  globalThis.document={createElement:node}
  const panel=node()
  renderJournal(panel,'history',{rows:[start],history:first})
  assert.match(JSON.stringify(panel),/investigating/)
  renderJournal(panel,'calendar',{rows:[{domain,maintenance:[{start:Date.now()+3600000,title:'Upgrade',components:[],stage:'scheduled'}]}]})
  assert.match(JSON.stringify(panel),/Upgrade/)
  delete globalThis.document
})
test('duplicate vendor IDs only create one observation',()=>{
  const i=issue('same','investigating')
  assert.equal(record([],[row(0,[i,i])],base).length,1)
})
test('incident history is bounded for large feeds',()=>{
  const feed=row(0,Array.from({length:320},(_,i)=>issue(String(i),'active')))
  assert.equal(record([],[feed],base).length,300)
})
