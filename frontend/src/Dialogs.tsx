import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Database, Download, FileSpreadsheet, LoaderCircle, Trash2, UploadCloud, X } from 'lucide-react'
import { currencies, currency, dateLabel, periods, request } from './data'
import type { Preview, Source } from './data'

export function Dialog({title,close,children}:{title:string,close:()=>void,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const element = ref.current!
    element.showModal()
    return ()=>element.close()
  },[])
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}
      onClick={e=>{if(e.target===ref.current) close()}}>
    <div className="dialog-body">
      <div className="section-heading"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={close}><X/></button></div>
      {children}
    </div>
  </dialog>
}

export function UploadDialog({close,created}:{close:()=>void,created:(s:Source)=>void}) {
  const [file,setFile] = useState<File>()
  const [preview,setPreview] = useState<Preview>()
  const [date,setDate]=useState('')
  const [revenue,setRevenue]=useState('')
  const [freq,setFreq]=useState('auto')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [drag,setDrag]=useState(false)
  const input=useRef<HTMLInputElement>(null)
  async function read(f: File) {
    if (busy) return
    setError('')
    setPreview(undefined)
    if (f.size>10485760) { setError('Choose a file up to 10 MB.');return }
    setBusy(true)
    try {
      const body = new FormData()
      body.append('file',f)
      const p=await request<Preview>('preview',{method:'POST',body})
      setDate(p.date||'')
      setRevenue(p.revenue||'')
      setPreview(p)
      setFile(f)
    } catch(e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  async function submit() {
    if(!file) return
    setBusy(true)
    setError('')
    try {
      const body=new FormData()
      body.append('file',file)
      body.append('date',date)
      body.append('revenue',revenue)
      body.append('frequency',freq)
      created(await request<Source>('sources',{method:'POST',body}))
    } catch(e) {setError((e as Error).message)}
    finally {setBusy(false)}
  }
  return <Dialog title={preview?'Set up your data':'Upload sales data'} close={()=>{if (!busy) close()}}>
    <input type="file" hidden ref={input} accept=".csv,.xls,.xlsx" onChange={e=>{
      const f=e.target.files?.[0]
      if(f) read(f)
      e.target.value=''
    }}/>
    {!preview?<><button disabled={busy} className={'drop'+(drag?' drag':'')} onClick={()=>input.current?.click()}
      onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)}
      onDrop={e=>{e.preventDefault(); setDrag(false); const f=e.dataTransfer.files[0]; if(f) read(f)}}>
      {busy?<LoaderCircle className="spin"/>:<UploadCloud/>}
      <strong>{busy?'Reading your file…':'Drop your file here or browse'}</strong>
      <small>CSV, XLSX or XLS · Up to 10 MB</small>
    </button>
    <p>Include a header row and at least eight dates with revenue. For Excel, put your sales on the first sheet.</p>
    <a className="text-link" href="/api/sources/demo/sales.csv" download><Download size={16}/>Download sample CSV</a>
    </>:<>
      <div className="file-line"><FileSpreadsheet size={20}/><strong>{file?.name}</strong><small>{preview.rows.toLocaleString()} rows</small></div>
      <div className="fields">
        <label>Date column<select value={date} onChange={e=>setDate(e.target.value)}>
          <option value="">Select date</option>{preview.columns.map(c=><option key={c}>{c}</option>)}
        </select></label>
        <label>Revenue column<select value={revenue} onChange={e=>setRevenue(e.target.value)}>
          <option value="">Select revenue</option>{preview.columns.map(c=><option key={c}>{c}</option>)}
        </select></label>
      </div>
      {date && revenue && <div className="table-wrap sample"><table><thead><tr><th>{date}</th><th>{revenue}</th></tr></thead><tbody>
        {preview.sample.map((row,i)=><tr key={i}><td>{row[preview.columns.indexOf(date)]}</td><td>{row[preview.columns.indexOf(revenue)]}</td></tr>)}
      </tbody></table></div>}
      <label>Group sales by<select value={freq} onChange={e=>setFreq(e.target.value)}>
        <option value="auto">Automatic</option><option value="day">Day</option><option value="week">Week (Monday start)</option><option value="month">Month</option>
      </select></label>
      <p>Missing periods count as zero. Include complete periods when possible. Only totals and file details are saved locally.</p>
    </>}
    {error && <p role="alert" className="error">{error}</p>}
    {date && date===revenue && <p role="alert" className="error">Choose two different columns.</p>}
    {preview && <div className="actions">
      <button className="button" disabled={busy} onClick={()=>{setPreview(undefined);setError('');setDate('');setFreq('auto')}}>Back</button>
      <button className="button primary" disabled={busy||!date||!revenue||date===revenue} onClick={submit}>
        {busy && <LoaderCircle className="spin"/>}Create forecast</button>
    </div>}
  </Dialog>
}

export function SourcesDialog({sources,selected,choose,remove,upload,close}:{
  sources:Source[], selected:string,choose:(s:Source)=>void,remove:(s:Source)=>void,upload:()=>void,close:()=>void
}) {
  const [confirm,setConfirm] = useState('')
  const [error,setError] = useState('')
  async function del(s:Source) {
    try {
      await request('sources/'+s.id,{ method:'DELETE' })
      remove(s)
      setConfirm('')
    } catch(e) {setError((e as Error).message)}
  }
  return <Dialog title="Data sources" close={close}>
    <p>Select a dataset to update all views. Download its sales totals with the arrow.</p>
    <div className="sources">
      {sources.map(s=><div className="source" key={s.id}>
        {confirm===s.id?<><span>Delete <b>{s.name}</b> from this workspace?</span>
          <button className="button" onClick={()=>setConfirm('')}>Cancel</button>
          <button className="button danger" onClick={()=>del(s)}>Delete</button>
        </>:<>
          <button className="choose" onClick={()=>choose(s)}>
            {selected===s.id?<Check className="checked"/>:<Database/>}
            <span><strong>{s.name}{s.id==='demo'?' · Sample':''}</strong>
              <small>{periods[s.frequency]} · {dateLabel(s.start,s.frequency)} – {dateLabel(s.end,s.frequency)}</small>
            </span>
          </button>
          <a className="icon-button" href={'/api/sources/'+s.id+'/sales.csv'} download aria-label={'Download '+s.name}><Download/></a>
          {s.id!=='demo' && <button className="icon-button" aria-label={'Delete '+s.name} onClick={()=>setConfirm(s.id)}><Trash2/></button>}
        </>}
      </div>)}
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="actions"><button className="button primary" onClick={upload}><UploadCloud/>Upload data</button></div>
  </Dialog>
}

export function Settings({close}:{close:()=>void}) {
  const [code,setCode]=useState(currency())
  return <Dialog title="Display settings" close={close}>
    <label>Currency<select value={code} onChange={e=>setCode(e.target.value)}>
      {currencies.map(c=><option key={c} value={c}>{c} · {new Intl.DisplayNames('en',{type:'currency'}).of(c)}</option>)}
    </select></label>
    <p>This changes the currency label for all your charts and tables in this browser. Amounts stay the same.</p>
    <div className="actions"><button className="button" onClick={close}>Cancel</button><button className="button primary"
      onClick={()=>{localStorage.setItem('currency',code);close()}}>Save changes</button></div>
  </Dialog>
}

export function Help({close}:{close:()=>void}) {
  return <Dialog title="Dashboard guide" close={close}>
    <h3>Start with sales data</h3>
    <p>Upload a CSV or Excel file with at least eight complete periods. Use dates like 2025-01-31 and numbers like 1250.50. Select the dataset under the heading to switch files.</p>
    <h3>Read the forecast</h3>
    <p>Choose how far ahead to look with the chart menu. The dashed line shows expected sales. The shaded range uses the 80th percentile of past absolute test errors. It can be unreliable with few test periods.</p>
    <h3>Explore seasonality</h3>
    <p>Bars show average sales across the full history. Daily data is grouped by weekday. Weekly and monthly totals are grouped by month. Look for repeated peaks across multiple cycles.</p>
    <h3>Check accuracy</h3>
    <p>We reserve the most recent quarter of the history for testing, up to 12 months, 26 weeks or 90 days. Accuracy equals 100% minus total absolute error divided by total absolute sales as a percentage, with a floor of 0%.</p>
    <p>The final forecast uses the entire history. XGBoost learns seasonal effects around a trend with at least 24 months, 104 weeks or 21 days. Shorter histories use a damped trend.</p>
  </Dialog>
}
