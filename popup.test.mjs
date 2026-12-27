import {finishAdd} from './extension/add.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

test('popup renders rows, handles alerts, adds and removes domains',async()=>{
  const node=()=>({children:[],dataset:{},append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},setAttribute(){}})
  const ui={},state={domains:['slack-status.com']}
  globalThis.document={createElement:node,querySelector:s=>ui[s]??=node()}
  const session={}
  let allow=false
  globalThis.chrome={
    storage:{session:{set:async d=>Object.assign(session,d),get:async()=>session,remove:async k=>delete session[k]},local:{get:async defaults=>({...defaults,...state}),set:async d=>Object.assign(state,d)}},
    permissions:{request:async()=>allow,remove:async()=>true,contains:async()=>true},
    runtime:{sendMessage:async m=>m.type==="finishAdd"?{added:await finishAdd(m.pattern)}:({rows:state.domains.map(domain=>({domain,level:domain==='slack-status.com'?'Operational':'Issue'}))})}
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
  await ui['#refresh'].onclick()
  const quick=ui['#quick']
  const names=()=>quick.children.slice(1).map(button=>button.textContent)
  assert.deepEqual(names(),['GitHub','Asana','Miro'])
  ui['#domain'].value='status.example.com'
  allow=false
  await quick.children[2].onclick()
  assert.deepEqual(state.domains,['slack-status.com'])
  assert.match(ui['#hint'].textContent,/declined/)
  allow=true
  await quick.children[2].onclick()
  assert.equal(ui['#domain'].value,'status.example.com')
  assert.deepEqual(state.domains,['status.asana.com','slack-status.com'])
  assert.deepEqual(names(),['GitHub','Miro'])
  await quick.children[1].onclick()
  await quick.children[1].onclick()
  assert.equal(quick.hidden,true)
  ui['#monitor'].checked=false
  await ui['#monitor'].onchange()
  assert.equal(ui['#alerts'].disabled,true)
  assert.equal(state.monitoring,false)
  delete globalThis.document
  delete globalThis.chrome
})
