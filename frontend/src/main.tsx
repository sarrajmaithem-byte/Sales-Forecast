import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CalendarDays, ChartNoAxesCombined, ChevronDown, CircleHelp, Database, Download, LayoutDashboard,
  LoaderCircle, Settings2, Target, Upload, TriangleAlert, Settings as Gear
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import { download, periods, request } from './data'
import type { Analysis, Source } from './data'
import { RevenueChart, SeasonalChart } from './Charts'
import { DetailTable, Stats, Summary, TestTable } from './Panels'
import { Help, Settings, SourcesDialog, UploadDialog } from './Dialogs'

const pages = [
  {key:'overview', label:'Overview', title:'Sales overview', icon:LayoutDashboard},
  {key:'forecast', label:'Forecast', title:'Revenue forecast', icon:ChartNoAxesCombined},
  {key:'seasonality', label:'Seasonality', title:'Seasonal trends', icon:CalendarDays},
  {key:'performance', label:'Performance', title:'Forecast performance', icon:Target}
]
function currentPage() {
  return pages.find(p=>p.key===location.hash.slice(1)) ?? pages[0]
}

function App() {
  const [page,setPage]=useState(currentPage)
  const [modal,setModal]=useState('')
  const [sources,setSources]=useState<Source[]>([])
  const [active,setActive]=useState(localStorage.getItem('source') || 'demo')
  const [report,setReport]=useState<Analysis>()
  const [horizon,setHorizon]=useState<number>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(true)
  const [reload,refresh]=useState(0)
  const close=()=>setModal('')
  const source=sources.find(s=>s.id===active)

  useEffect(()=>{
    function navigate(){ setPage(currentPage()); window.scrollTo(0,0) }
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[])
  useEffect(()=>{ document.title=page.title+' · Foreline' },[page])
  useEffect(()=>{
    let ignore=false
    setError('')
    request<Source[]>('sources').then(list=>{
      if (ignore) return
      setSources(list)
      setActive(id=>list.some(s=>s.id===id)?id:'demo')
    }).catch(e=>{if (!ignore) setError(e.message)})
    return ()=>{ignore=true}
  },[reload])

  useEffect(()=>{
    if (!source) return
    let ignore=false
    setError('')
    setBusy(true)
    localStorage.setItem('source',source.id)
    const url='sources/'+source.id+'/forecast'+(horizon?'?horizon='+horizon:'')
    request<Analysis>(url).then(data=>{
      if(!ignore) setReport(data)
    }).catch(e=>{if(!ignore) setError(e.message)})
      .finally(()=>{if(!ignore) setBusy(false)})
    return ()=>{ignore=true}
  },[source,horizon])

  function choose(s:Source) {
    if(s.id!==active) {
      setReport(undefined)
      setHorizon(undefined)
      setActive(s.id)
    }
    close()
  }
  function created(s:Source) {
    setSources(prev=>[s,...prev])
    choose(s)
    location.hash='overview'
  }
  function remove(s:Source) {
    setSources(prev=>prev.filter(v=>v.id!==s.id))
    if(s.id===active) choose(sources.find(v=>v.id==='demo')!)
  }
  const overview=page.key==='overview'

  return <>
    <header><div className="container top">
      <a className="brand" href="#overview"><img src="/mark.svg" alt="" width="37" height="37"/>Foreline</a>
      <nav aria-label="Dashboard">
        {pages.map(p=><a href={'#'+p.key} key={p.key} aria-current={p===page?'page':undefined}><p.icon/>{p.label}</a>)}
      </nav>
      <div className="tools">
        <button className="icon-button" onClick={()=>setModal('help')} title="Dashboard guide" aria-label="Dashboard guide"><CircleHelp/></button>
        <button className="icon-button" onClick={()=>setModal('settings')} title="Display settings" aria-label="Display settings"><Gear/></button>
        <span className="rule"/>
        <button className="data-button" onClick={()=>setModal('sources')}><Database/>Data sources</button>
      </div>
    </div></header>
    <main className="container">
      <div className="title-row">
        <div>
          <h1>{page.title}</h1>
          <div className="source-line">
            {source && <>
              <button onClick={()=>setModal('sources')} title="Switch data source"><Database size={15}/><span>{source.name}</span><ChevronDown size={14}/></button>
              {source.id==='demo' && <span className="badge">Sample data</span>}
              <i/>{periods[source.frequency]}
            </>}
          </div>
        </div>
        <div className="actions">
          <button className="button" disabled={!report||busy||!!error} onClick={()=>report && download(report,page.key)} title="Export CSV"><Download/>Export</button>
          <button className="button primary" onClick={()=>setModal('upload')}><Upload/>Upload data</button>
        </div>
      </div>
      {!!source?.missing && <div className="warning"><TriangleAlert size={17}/>Missing periods counted as zero ({source.missing} of {source.count}). Check your sales dates before using this forecast.</div>}
      {error ? <div className="card center"><p className="error" role="alert">{error}</p>
        <button className="button" onClick={()=>refresh(r=>r+1)}>Try again</button></div>
      : report && source ? <div key={source.id} className={'content'+(busy?' updating':'')} aria-busy={busy}>
        {overview ? <>
          <Stats data={report} freq={source.frequency}/>
          <div className="charts">
            <RevenueChart data={report} freq={source.frequency} setHorizon={setHorizon}/>
            <SeasonalChart data={report} freq={source.frequency}/>
          </div>
          <TestTable data={report} freq={source.frequency}/>
        </> : <>
          <Summary data={report} freq={source.frequency} page={page.key}/>
          {page.key==='seasonality' ? <SeasonalChart full data={report} freq={source.frequency}/>
            : <RevenueChart key={page.key} full compare={page.key==='performance'} data={report} freq={source.frequency} setHorizon={setHorizon}/>}
          <DetailTable data={report} freq={source.frequency} page={page.key}/>
        </>}
        <footer><Settings2 size={15}/>Forecast model · {report.method}
          {report.testMethod!==report.method && <span>Test model · {report.testMethod}</span>}
          <button onClick={()=>setModal('help')}>How it works</button>
        </footer>
      </div> : <div className="card center" role="status"><LoaderCircle className="spin"/>Preparing your forecast…</div>}
    </main>
    {modal==='upload' && <UploadDialog close={close} created={created}/>}
    {modal==='sources' && <SourcesDialog sources={sources} selected={active} choose={choose} remove={remove} upload={()=>setModal('upload')} close={close}/>}
    {modal==='settings' && <Settings close={close}/>}
    {modal==='help' && <Help close={close}/>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
