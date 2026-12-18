import { useId, useRef, useState, useLayoutEffect } from 'react'
import { ArrowUpRight, ChevronDown, Sparkles } from 'lucide-react'
import { amount, dateLabel, money, pct, periods, scores, seasonStats, windows } from './data'
import type { Analysis, Period } from './data'

type Point = [number,number]
type Props = { data: Analysis, freq: Period }
function curve(points: Point[]) {
  // Horizontal tangents at local extrema keep the curve inside each pair of samples.
  return points.map(([x,y], i) => {
    if (!i) return 'M' + x + ',' + y
    const [px,py] = points[i-1]
    const dx = (x-px)/3
    function slope(j:number) {
      const a = points[j][1] - (points[j-1]?.[1] ?? points[j][1])
      const b = (points[j+1]?.[1] ?? points[j][1]) - points[j][1]
      return a*b <= 0 ? 0 : 2*a*b/(a+b)/3
    }
    return 'C' + [px+dx,py+slope(i-1),x-dx,y-slope(i),x,y].join(',')
  }).join(' ')
}

export function Sparkline({ values }: {values: number[]}) {
  const id = useId()
  const low = Math.min(...values), high = Math.max(...values)
  const points = values.map((v,i):Point=>[2+ i*96/(values.length-1), high===low ? 22 : 36-32*(v-low)/(high-low)])
  const path = curve(points)
  return <svg aria-hidden="true" className="sparkline" viewBox="0 0 100 46" fill="none">
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".2"/><stop offset="1" stopColor="currentColor" stopOpacity=".01"/>
    </linearGradient></defs>
    <path d={path+' L98 46 L2 46 Z'} fill={'url(#'+id+')'}/>
    <path d={path} stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"/>
  </svg>
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size,setSize] = useState({width:660,height:240})
  useLayoutEffect(()=>{
    const observer = new ResizeObserver(([e])=> setSize({width:e.contentRect.width, height:e.contentRect.height}))
    observer.observe(ref.current!)
    return ()=>observer.disconnect()
  },[])
  return {ref,...size}
}

function scale(min: number, max: number, ticks: number, top: number, bottom: number) {
  const padding = (max-min || Math.abs(max) || 1) * .12
  const lo = min >= 0 ? Math.max(0,min-padding) : min-padding
  const hi = max + padding
  const unit = Math.pow(10, Math.floor(Math.log10((hi-lo)/ticks)))
  let step = unit
  for (const multiplier of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20]) {
    step = multiplier * unit
    if (Math.floor(lo/step)*step + step*ticks >= max+padding*.3) break
  }
  const base = Math.floor(lo/step)*step
  const y = (v:number) => bottom - (v-base)/(step*ticks)*(bottom-top)
  const lines = Array.from({length:ticks+1}, (_,i)=>base+i*step)
  const digits = Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)) + 1))
  const labels = lines.map(v=>money(Math.abs(v)<step/100 ? 0 : v,true,Math.max(1,digits)))
  return {y,lines,labels}
}

export function RevenueChart({data, freq, setHorizon, compare=false, full=false}: Props & {
    setHorizon: (value:number)=>void, compare?:boolean, full?:boolean }) {
  const {ref,width,height} = useSize()
  const [hover,setHover] = useState<number | null>(null)
  const [windowSize,setWindow] = useState(1)
  const id = useId()
  const past = compare ? scores(data).tests : data.history.slice(-windows[freq]*(full ? windowSize : 1))
  const future = compare ? [] : data.future
  const rows = [...past,...future]
  const count = rows.length
  const split = past.length-1
  const all = [...past.map(h=>h.actual),...future.flatMap(f=>[f.upper,f.lower]), ...(compare ? past.map(t=>t.predicted!) : [])]
  const bottom = height-31, top=14
  const {lines,labels,y} = scale(Math.min(...all), Math.max(...all), 5,top,bottom)
  const left = Math.max(...labels.map(l=>l.length))*7+14
  const right = width-18
  const x = (i:number)=>left + i*(right-left)/(count-1)
  const actualPath = curve(past.map((p,i)=>[x(i),y(p.actual)]))
  const edge:Point=[x(split),y(past[split].actual)]
  const pathFor = (key:'upper'|'lower'|'predicted', backwards = false) => {
    const pts:Point[]=[edge,...future.map((p,i):Point=>[x(i+split+1),y(p[key])])]
    return curve(backwards?pts.reverse():pts)
  }
  const predictedPath = compare ? curve(past.map((p,i)=>[x(i),y(p.predicted!)])) : pathFor('predicted')
  const labelEvery = Math.max(1, Math.ceil((count-1) * (freq==='month'?50:63)/ Math.max(1,right-left)))
  const label = (i:number) => {
    const date = rows[i].date
    const newYear = i===0 || rows[i-labelEvery].date.slice(0,4)!==date.slice(0,4)
    return dateLabel(date,freq,true)+(newYear && freq==='month'?' ’'+date.slice(2,4):'')
  }
  const h = hover !== null && hover<count ? hover : null
  const record = h === null ? null : rows[h]
  const keys = Array.from({length:count},(_,i)=>i)
  return <section className={'card revenue'+(full?' full':'')}>
    <div className="section-heading">
      <h2>{compare?'Predicted vs. actual':'Revenue forecast'}</h2>
      {!compare && <div className="controls">
        {full && data.history.length>windows[freq] && <label className="select">
          <select aria-label="History" value={windowSize} onChange={e=>{setHover(null);setWindow(+e.target.value)}}>
            {[1,2,3].filter(v=>v===1 || data.history.length>(v-1)*windows[freq]).map(v=>
              <option key={v} value={v}>Last {Math.min(v*windows[freq],data.history.length)} {freq}s</option>)}
          </select><ChevronDown/>
        </label>}
        <label className="select">
          <select aria-label="Forecast horizon" value={data.horizon} onChange={e=>{setHover(null);setHorizon(+e.target.value)}}>
            {data.choices.map(v=><option key={v} value={v}>Next {v} {freq}s</option>)}
          </select><ChevronDown/>
        </label>
      </div>}
    </div>
    <div className="legend">
      <span><i/>Actual revenue</span><span><i className="dashed"/>{compare?'Predicted':'Forecast'}</span>
      {!compare && <span title="Based on the 80th percentile of errors on unseen sales"><i className="band"/>80% range</span>}
    </div>
    <div className="plot" ref={ref} tabIndex={0} role="group" aria-label="Revenue chart. Use arrow keys for period values."
      onKeyDown={e=>{
        if (['ArrowRight','ArrowLeft'].includes(e.key)) {
          e.preventDefault()
          setHover(Math.max(0,Math.min(count-1,(h ?? 0) + (e.key==='ArrowLeft'?-1:1))))
        }
        if (e.key==='Escape') setHover(null)
      }}
      onFocus={()=>setHover(0)} onBlur={()=>setHover(null)}
      onPointerMove={e=>setHover(Math.min(count-1,Math.max(0,Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left-left)/(right-left)*(count-1)))))}
      onPointerLeave={()=>setHover(null)}>
      <svg width="100%" height="100%" aria-hidden="true">
        <defs><linearGradient id={id} x2="0" y2="1">
          <stop stopColor="var(--purple)" stopOpacity=".17"/><stop offset="1" stopColor="var(--purple)" stopOpacity=".008"/>
        </linearGradient></defs>
        {lines.map((v,i)=><g key={i}>
          <line className="grid-line" x1={left} x2={right} y1={y(v)} y2={y(v)}/>
          <text textAnchor="end" x={left-12} y={y(v)+4}>{labels[i]}</text>
        </g>)}
        {keys.filter(i=>i%labelEvery===0).map(i=>
          <text key={i} x={x(i)} y={height-4} textAnchor={i===count-1 && freq!=='month'?'end':'middle'}>{label(i)}</text>)}
        <path d={actualPath+' L'+edge[0]+','+bottom+' L'+left+','+bottom+' Z'} fill={'url(#'+id+')'}/>
        {!compare && <>
          <path d={pathFor('upper')+' '+pathFor('lower',true).replace('M','L')+' Z'} fill="var(--teal)" fillOpacity=".16"/>
          <line x1={edge[0]} x2={edge[0]} y1={top} y2={bottom} stroke="#b8bbcc" strokeDasharray="4 4"/>
        </>}
        <path d={actualPath} fill="none" stroke="var(--purple)" strokeWidth="3" strokeLinecap="round"/>
        <path d={predictedPath} fill="none" stroke="var(--teal)" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round"/>
        {!compare && <><circle cx={edge[0]} cy={edge[1]} r="8.5" fill="var(--purple)" opacity=".12"/>
        <circle cx={edge[0]} cy={edge[1]} r="5" fill="var(--purple)" stroke="white" strokeWidth="2"/></>}
        {h!==null && record && <>
          <line x1={x(h)} x2={x(h)} y1={top} y2={bottom} stroke="#959bb3"/>
          {'actual' in record && <circle cx={x(h)} cy={y(record.actual)} r="5" stroke="white" strokeWidth="2" fill="var(--purple)"/>}
          {(compare || !('actual' in record)) && <circle cx={x(h)} cy={y(record.predicted!)} r="5" stroke="white" strokeWidth="2" fill="var(--teal)"/>}
        </>}
      </svg>
      {record && h!==null && <div className="tooltip" aria-live="polite" style={{left:Math.min(width-175,Math.max(0,x(h)+(x(h)>width/2?-177:12)))}}>
        <b>{dateLabel(record.date,freq)}</b>
        {'actual' in record && <span>Actual <strong>{amount(record.actual)}</strong></span>}
        {(compare || h>split) && <span>{compare?'Predicted':'Forecast'} <strong>{amount(record.predicted!)}</strong></span>}
        {'lower' in record && <span>{amount(record.lower)} – {amount(record.upper)}</span>}
      </div>}
    </div>
  </section>
}

export function SeasonalChart({data,freq,full=false}:Props & {full?:boolean}) {
  const {ref,width,height} = useSize()
  const [hover,setHover]=useState<number|null>(null)
  const {peak,low,mean,lift} = seasonStats(data)
  const bars = data.seasonal
  const {y,labels,lines} = scale(Math.min(0,low.average), Math.max(0,peak.average), 4, 10,height-27)
  const left = Math.max(...labels.map(s=>s.length))*6.8 + 8
  const slot = (width-left)/bars.length
  const bar = Math.max(1, Math.min(48,slot*.64))
  const x = (i:number)=> left + slot*(i+.5)
  const active = hover === null ? null : bars[hover]
  return <section className={'card seasonal'+(full?' full':'')}>
    <div className="section-heading">
      <h2>Seasonal trends</h2>
      {!full && <a className="icon-button" href="#seasonality" aria-label="View seasonal trends"><ArrowUpRight size={19}/></a>}
    </div>
    <p className="sub">{freq==='month'?'Average revenue by month':'Average '+periods[freq].toLowerCase()+' revenue by '+(freq==='day'?'weekday':'month')}</p>
    <div className="plot" ref={ref}>
      <svg width="100%" height="100%">
        {lines.map((v,i)=><g key={i}>
          <line className="grid-line" x1={left} x2={width} y1={y(v)} y2={y(v)}/>
          <text textAnchor="end" x={left-9} y={y(v)+4}>{labels[i]}</text>
        </g>)}
        {bars.map((item,i)=>{
          const top = y(item.average ?? 0), base=y(0)
          return <g key={i} tabIndex={0} role="img" aria-label={item.name+' '+(item.average===null?'No data':amount(item.average))}
            onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} onPointerEnter={()=>setHover(i)} onPointerLeave={()=>setHover(null)}>
            <rect x={x(i)-bar/2} width={bar} y={Math.min(top,base)} height={Math.abs(base-top)} rx={Math.min(4,bar/4)}
              fill={item===peak?'var(--purple)':hover===i?'#8a78f9':'#b6abff'}/>
            <text textAnchor="middle" x={x(i)} y={height-5}>{item.name.slice(0,slot>=26?3:1)}</text>
            <rect x={x(i)-slot/2} width={slot} height={height} fill="transparent"/>
          </g>
        })}
      </svg>
      {active && hover!==null && <div className="tooltip" style={{left: Math.max(0,Math.min(width-165,x(hover)-75))}}><b>{active.name}</b>
        <span>{active.average===null?'No observations':amount(active.average)+' average'}</span></div>}
    </div>
    <div className="insight"><Sparkles size={18}/><span>
      {peak.average===low.average?'Revenue is level across the observed periods.':<>
        <strong>{peak.name}</strong> leads sales{mean>0 && lift!==null ? <>, <strong>{pct(lift)}</strong> above the {periods[freq].toLowerCase()} average</> : <> at <strong>{amount(peak.average)}</strong> on average</>}.
      </>}
    </span></div>
  </section>
}
