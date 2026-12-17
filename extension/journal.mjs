import {csv,download,copyButton} from './operations.mjs'
import {source} from './feeds.mjs'
import {duration} from './history.mjs'

const stamp = time=>new Date(time).toLocaleString(undefined,{
  month:'short',day:'numeric',hour:'numeric',minute:'2-digit'
})
function node(tag,label='') {
  const item=document.createElement(tag)
  item.textContent=label
  return item
}

export function renderJournal(panel,view,{rows,history=[],monitoring=true,groups={}}) {
  const calendar=view==='calendar'
  const now=Date.now()
  const items=calendar ? rows.flatMap(row=>(row.maintenance || [])
    .filter(m=>m.end ? m.end>now : m.start>now || m.stage!=='scheduled')
    .map(m=>({...m,domain:row.domain}))).sort((a,b)=>a.start-b.start) : history
  panel.replaceChildren()
  panel.append(node('h2',calendar?'Maintenance calendar':'Incident history'),
    node('small',calendar?'Vendor schedules in local time. Check the service page for changes.':
      'Last 30 days · Local time · Duration runs from first to last sighting.'))
  if (!calendar && history.length) {
    const exportButton=node('button','Export CSV')
    exportButton.onclick=()=>download('StatusDock-history.csv','\uFEFF'+csv(history,groups),'text/csv;charset=utf-8')
    panel.append(exportButton)
  }
  if (!items.length) panel.append(node('p',calendar?'No maintenance windows in the latest feeds.':'No incidents observed yet.'))
  for (const item of items) {
    const site=source(item.domain)
    const block=node('section')
    const link=node('a',site.name+' ↗')
    link.href=site.origin
    link.target='_blank'
    link.rel='noopener noreferrer'
    block.append(link,node('h3',item.title))
    if (item.components.length) block.append(node('small',item.components.join(' · ')))
    if (calendar) {
      block.append(node('small',item.stage+' · '+stamp(item.start)+(item.end?' – '+stamp(item.end):'')))
    } else {
      const latest=rows.find(row=>row.domain===item.domain)
      const stage=item.closed ? item.steps.at(-1)?.stage : latest?.level==='Unknown' ? 'Current status unknown' : item.stage
      const span=item.last===item.first?'Seen once':'Observed for '+duration(item.last-item.first)
      block.append(node('small',stage+' · '+span),node('small','First seen '+stamp(item.first)+' · Last seen '+stamp(item.last)))
      const details=node('details')
      const list=node('ol')
      for (const step of item.steps) list.append(node('li',stamp(step.at)+' · '+step.stage))
      details.append(node('summary','Timeline'),list)
      block.append(details,copyButton(item,latest,monitoring))
    }
    panel.append(block)
  }
}
