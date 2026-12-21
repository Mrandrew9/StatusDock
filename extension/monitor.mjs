export const defaults = {domains:['slack-status.com'], previous:{}, checks:{}, monitoring:true, alerts:false}
const problem = level => ['Issue','Major issue'].includes(level)

export function evaluate(rows, previous) {
  const next = {}
  const events = []
  let count = 0
  let unknown = false
  let major = false
  for (const {domain,level,pending} of rows) {
    const before = previous[domain]
    if (level === 'Unknown') {
      if (before) next[domain] = before
      // A scheduled check is not a failed feed: keep the last confirmed state on the badge.
      if (!pending) unknown = true
      else if (problem(before)) {
        count++
        major ||= before === 'Major issue'
      }
      continue
    }
    if (problem(level)) {
      count++
      major ||= level === 'Major issue'
      if (!problem(before) || (level === 'Major issue' && before !== level))
        events.push({domain,level})
    } else if (level === 'Operational' && problem(before)) {
      events.push({domain,level:'Recovered'})
    }
    next[domain] = level === 'Maintenance' && problem(before) ? before : level
  }
  return {next,events,badge:count ? String(count) : unknown ? '?' : '',
    color:major ? '#b42336' : count ? '#975100' : '#536580'}
}

export function intervalMinutes(level) {
  return level === 'Operational' ? 60 : 30
}

// Draw once per completed request. Persist the deadline across worker restarts.
export function nextCheck(level,now,retryAt=0) {
  const jitter = Math.floor(Math.random()*300001)
  return Math.max(now + intervalMinutes(level)*60000,retryAt) + jitter
}

// Keep a pending slot stable across popup opens, concurrent refreshes and restarts.
// Chrome may deliver many missed alarms together after a device wakes.
export function deferCheck(cached,now,{monitoring,force,startup}) {
  if (cached?.due > now) {
    if (cached.pending) return monitoring ? cached : null
    if (!force || cached.retryAt || now-cached.checkedAt < 60000) return cached
  }
  if (monitoring && (!cached || startup || now-cached.due > 60000)) {
    const delay = 30000 + Math.floor(Math.random()*270001)
    return {level:'Unknown',pending:true,due:now+delay,
      detail:cached ? 'Waiting for a staggered recheck.' : 'First check scheduled.'}
  }
  return null
}
