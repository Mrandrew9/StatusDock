import {readFeed,boundedResult} from './limits.mjs'
import {describe} from './history.mjs'
export function source(input) {
  const raw = input.trim()
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw)
  const host = url.hostname
  if (host.length>253 || host.split('.').some(label=>!label || label.length>63 || label.startsWith('-') || label.endsWith('-')) || url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^[a-z0-9.-]+\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(host) || url.search || url.hash ||
      !/^\/(api\/v2\/summary\.json|api\/v2\.0\.0\/current)?$/.test(url.pathname))
    throw Error('Enter a public HTTPS status domain, such as www.githubstatus.com.')
  const slack = ['status.slack.com','slack-status.com','slackstatus.com'].includes(host)
  const domain = slack ? 'slack-status.com' : host === 'githubstatus.com' ? 'www.githubstatus.com' : host
  const origin = 'https://' + domain
  const names = new Map([['slack-status.com','Slack'],['www.githubstatus.com','GitHub'],['status.asana.com','Asana'],['status.miro.com','Miro']])
  return {domain, slack, name:names.get(domain) || domain, origin,
    endpoint:origin + (slack ? '/api/v2.0.0/current' : '/api/v2/summary.json')}
}

export function parse(data, slack) {
  const items = slack ? data.active_incidents : data.incidents
  const indicator = slack ? data.status : data.status?.indicator
  if (!Array.isArray(items) || !(slack ? ['ok','active'] : ['none','minor','major','critical','maintenance']).includes(indicator))
    throw Error('Unrecognized feed')
  if (items.length>500 || (data.components?.length||0)>5000 || (data.scheduled_maintenances?.length||0)>500)
    throw Error('Excessive feed entries')
  // Slack "notice" entries are informational (often planned work), not incidents.
  const notices = slack ? items.filter(i=>i?.type==='notice') : []
  const problems = slack ? items.filter(i=>i?.type!=='notice') : items
  const maintenance = slack ? notices : (data.scheduled_maintenances ?? []).filter(m=>['in_progress','verifying'].includes(m.status))
  const severe = problems.find(i=>slack ? i?.type==='outage' : ['major','critical'].includes(i?.impact))
  const down = severe || ['major','critical'].includes(indicator)
  const issue = problems.length || indicator==='minor' || (indicator==='active' && !items.length) ||
    data.components?.some(c=>c.status !== 'operational' && c.status !== 'under_maintenance')
  const planned = maintenance.length || indicator==='maintenance' || data.components?.some(c=>c.status==='under_maintenance')
  const level = down ? 'Major issue' : issue ? 'Issue' : planned ? 'Maintenance' : 'Operational'
  const lead = severe || problems[0] || maintenance[0]
  const title = lead?.name || lead?.title || (level==='Operational' ? '' : data.status?.description)
  const detail = typeof title==='string' ? title.slice(0,160) : ''
  return {level,detail,...describe(data,items,level,detail)}
}

export async function check(site) {
  try {
    const response = await fetch(site.endpoint, {credentials:'omit',redirect:'error',cache:'no-store',
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)})
    if (response.status===429) {
      const header = response.headers.get('Retry-After')?.trim() || ''
      const now = Date.now()
      const until = /^\d+$/.test(header) ? now + Number(header)*1000 : Date.parse(header)
      const retryAt = until>now && until<=8.64e15-300001 ? until : now+1800000
      return {level:'Unknown',detail:'Rate limited. Waiting before retrying.',retryAt}
    }
    if (!response.ok) throw Error()
    return boundedResult(parse(await readFeed(response),site.slack))
  } catch {
    return {level:'Unknown', detail:'Feed unavailable or unsupported. Open the status page to verify.'}
  }
}
