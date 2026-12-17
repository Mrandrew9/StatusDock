// Run with Playwright's bundled Chromium in a disposable profile.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
const path=resolve('extension')
const ctx=await chromium.launchPersistentContext('',{
  headless:false,args:['--disable-extensions-except='+path,'--load-extension='+path]
})
try {
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker',{timeout:15000})
  const origin='chrome-extension://'+new URL(worker.url()).hostname
  const page=await ctx.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(8000)
  await page.setViewportSize({width:382,height:600})
  await page.goto(origin+'/popup.html')
  await page.locator('article').waitFor()
  assert.match(await page.locator('article').innerText(),/Slack/)
  await page.locator('#history').click()
  await page.getByText('Incident history',{exact:true}).waitFor()
  await page.locator('#calendar').click()
  await page.getByText('Maintenance calendar',{exact:true}).waitFor()
  await page.locator('#services').click()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=382))
  await page.goto(origin+'/options.html')
  await page.locator('#groups input').fill('Collaboration')
  await page.locator('#quiet').check()
  await page.locator('form button').click()
  await page.getByText(/Settings saved/).waitFor()
  await page.goto(origin+'/popup.html')
  await page.getByText('Collaboration',{exact:true}).waitFor()
  await page.emulateMedia({colorScheme:'dark'})
  assert.deepEqual(errors,[])
  console.log('PASS: extension worker, service list, history, calendar, settings, group persistence')
} finally {await ctx.close()}
