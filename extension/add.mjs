import {source} from './feeds.mjs'
import {settings} from './operations.mjs'
import {maxServices} from './limits.mjs'

const key = origin => 'add:'+origin

export async function requestSite(site) {
  const pattern=site.origin+'/*'
  const id=key(pattern)
  // Dispatch both calls during the click. The permission dialog can destroy this page.
  const staged=chrome.storage.session.set({[id]:Date.now()})
  try {
    const grant=chrome.permissions.request({origins:[pattern]})
    const [,allowed]=await Promise.all([staged,grant])
    if (!allowed) throw Error('Access declined. No service added.')
    // Already granted origins may not fire onAdded.
    const result=await chrome.runtime.sendMessage({type:'finishAdd',pattern})
    if (!result?.added) throw Error('Unable to save this service. Check access and the service limit.')
  } finally {
    await chrome.storage.session.remove(id)
  }
}

export async function finishAdd(pattern) {
  const id=key(pattern)
  const pending=(await chrome.storage.session.get(id))[id]
  const site=source(pattern.slice(0,-2))
  if (pattern!==site.origin+'/*' || site.slack) return false
  const {domains}=await settings()
  if (domains.includes(site.domain)) return true
  if (!pending || Date.now()-pending>300000 || domains.length>=maxServices ||
      !await chrome.permissions.contains({origins:[pattern]})) return false
  await chrome.storage.local.set({domains:[site.domain,...domains]})
  await chrome.storage.session.remove(id)
  return true
}
