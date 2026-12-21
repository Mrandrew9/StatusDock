import test from 'node:test'
import assert from 'node:assert/strict'

test('popup renders rows, handles alerts, adds and removes domains',async()=>{
  const node=()=>({children:[],dataset:{},append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},setAttribute(){}})
  const ui={},state={domains:['slack-status.com']}
  globalThis.document={createElement:node,querySelector:s=>ui[s]??=node()}
  let allow=false
  globalThis.chrome={
    storage:{local:{get:async defaults=>({...defaults,...state}),set:async d=>Object.assign(state,d)}},
    permissions:{request:async()=>allow,remove:async()=>true,contains:async()=>true},
    runtime:{sendMessage:async()=>({rows:state.domains.map(domain=>({domain,level:domain==='slack-status.com'?'Operational':'Issue'}))})}
  }
  await import('./extension/popup.mjs')
  await ui['#refresh'].onclick()
  assert.equal(ui['#summary'].textContent,'All services operational')
  const toggle=async()=>{ui['#alerts'].checked=true;await ui['#alerts'].onchange()}
  await toggle()
  assert.equal(state.alerts,false)
  allow=true
  await toggle()
  assert.equal(state.alerts,true)
  ui['#domain'].value='www.githubstatus.com'
  await ui.form.onsubmit({preventDefault(){}})
  await ui['#refresh'].onclick()
  assert.equal(ui['#summary'].textContent,'1 of 2 operational')
  await ui['#list'].children[0].children.at(-1).onclick()
  assert.deepEqual(state.domains,['slack-status.com'])
  ui['#monitor'].checked=false
  await ui['#monitor'].onchange()
  assert.equal(ui['#alerts'].disabled,true)
  assert.equal(state.monitoring,false)
  delete globalThis.document
  delete globalThis.chrome
})
