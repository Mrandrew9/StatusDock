import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
test('extension package entry points exist',()=>{
  const m=JSON.parse(readFileSync('extension/manifest.json'))
  for(const path of [m.action.default_popup,m.options_page,m.background.service_worker,m.storage.managed_schema,...Object.values(m.icons)]) assert.ok(existsSync('extension/'+path),path)
})
