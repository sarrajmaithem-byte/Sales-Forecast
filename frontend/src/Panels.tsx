import { ArrowDown, ArrowRight, ArrowUp, ChartNoAxesCombined, CircleDollarSign, Gauge, Target, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { amount, change, dateLabel, money, pct, periods, scores, seasonStats, span, sum, windows } from './data'
import type { Analysis, Period } from './data'
import { Sparkline } from './Charts'

type Props = { data: Analysis, freq: Period }

function Change({value}: {value: number | null}) {
  if (value===null) return null
  return <span className={'change '+(value < 0?'negative':'')}>
    {value<0?<ArrowDown/>:<ArrowUp/>}{pct(Math.abs(value))}
  </span>
}

function Kpi({title,icon,color,value,trend,children,hint}: {
  title:string,icon:ReactNode,color:string,value:string,trend:number[],children:ReactNode,hint:string
}) {
  return <article className={'card kpi '+color} title={hint}>
    <div className="kpi-heading"><i>{icon}</i>{title}</div>
    <div className="kpi-line"><strong>{value}</strong><Sparkline values={trend}/></div>
    <div className="kpi-caption">{children}</div>
  </article>
}

export function Stats({data, freq}:Props) {
  const {history,future,horizon}=data
  const n=Math.min(windows[freq],history.length)
  const amounts=history.map(h=>h.actual)
  const actual=amounts.slice(-n), total=sum(actual)
  const old=amounts.slice(-2*n,-n)
  const delta=old.length===n?change(total,sum(old)):null
  const projected=future.map(f=>f.predicted)
  const growth=history.length>=horizon?change(sum(projected),sum(amounts.slice(-horizon))):null
  const {tests,accuracy}=scores(data)
  const performance=tests.map(t=>Math.max(0,100-Math.abs(change(t.predicted,t.actual)??(t.predicted===0?0:100))))
  const rates = amounts.slice(1).map((v,i)=>change(v,amounts[i]))
  const last = rates.at(-1)!
  const period = periods[freq]
  return <div className="kpis">
    <Kpi icon={<CircleDollarSign/>} title="Total revenue" color="purple" value={amount(total)} trend={actual} hint={span(history.slice(-n),freq)}>
      <Change value={delta}/>{delta!==null?'vs prior '+n+' '+freq+'s':'Last '+n+' '+freq+'s'}
    </Kpi>
    <Kpi icon={<ChartNoAxesCombined/>} title="Forecast revenue" color="green" value={amount(sum(projected))} trend={[actual.at(-1)!,...projected]}
      hint={span(future,freq)+'. Change compared with the preceding '+horizon+' '+freq+'s.'}>
      <Change value={growth}/>Next {horizon} {freq}s
    </Kpi>
    <Kpi icon={<Target/>} title="Forecast accuracy" color="blue" value={pct(accuracy)} trend={performance}
      hint="100% minus weighted absolute percentage error, with a minimum of 0%">
      Based on {tests.length} test {freq}s
    </Kpi>
    <Kpi icon={<TrendingUp/>} title={period+' growth'} color="orange" value={pct(last,true)} trend={rates.slice(-n).map(v=>v??0)}
      hint={span(history.slice(-2),freq)}>
      {dateLabel(history.at(-1)!.date,freq)} vs {dateLabel(history.at(-2)!.date,freq,true)}
    </Kpi>
  </div>
}

export function TestTable({data,freq,all=false}: Props & {all?:boolean}) {
  const {tests}=scores(data)
  const rows=tests.slice().reverse().slice(0, all?undefined:5)
  return <section className="card table-card">
    <div className="section-heading">
      <h2>{all?'Test results':'Predicted vs. actual'}</h2>
      {!all && <a className="text-link" href="#performance">View all <ArrowRight size={16}/></a>}
    </div>
    <div className="table-wrap"><table>
      <thead><tr><th>Period</th><th>Predicted</th><th>Actual</th><th>Difference</th><th>Accuracy</th></tr></thead>
      <tbody>{rows.map(t=>{
        const diff=t.actual-t.predicted
        const accuracy=t.actual?Math.max(0,100-Math.abs(diff/t.actual)*100):null
        return <tr key={t.date}>
          <td>{dateLabel(t.date,freq)}</td>
          <td data-label="Predicted">{money(t.predicted,false,2)}</td><td data-label="Actual">{money(t.actual,false,2)}</td>
          <td data-label="Difference" className={diff>=0?'positive':'negative'}>{diff>0?'+':''}{money(diff,false,2)}</td>
          <td data-label="Accuracy"><div className="progress-cell">{accuracy!==null && <div className="progress"><i style={{width:accuracy+'%'}}/></div>}{pct(accuracy)}</div></td>
        </tr>
      })}</tbody>
    </table></div>
    {all && <div className="table-note">Difference is actual revenue minus the prediction. Accuracy is undefined when actual sales are zero.</div>}
  </section>
}

export function Summary({data,freq,page}:Props & {page:string}) {
  const {future,history,horizon}=data
  const {tests,accuracy,mae,error}=scores(data)
  const {peak,low,mean}=seasonStats(data)
  const projected=sum(future.map(r=>r.predicted))
  const best=future.reduce((a,b)=>a.predicted>b.predicted?a:b)
  const insights = page==='forecast' ? [
    ['Forecast revenue',amount(projected),span(future,freq)],
    ['Average per '+freq,amount(projected/horizon),'Across the next '+horizon+' '+freq+'s'],
    ['Highest forecast',amount(best.predicted),dateLabel(best.date,freq)]
  ] : page==='seasonality'? [
    ['Strongest '+(freq==='day'?'weekday':'month'),peak.name,amount(peak.average)+' on average'],
    ['Slowest '+(freq==='day'?'weekday':'month'),low.name,amount(low.average)+' on average'],
    ['Average per '+freq,amount(mean),span(history,freq)]
  ] : [
    ['Forecast accuracy',pct(accuracy),span(tests,freq)],
    ['Mean absolute error',amount(mae),'Average miss per '+freq],
    ['Weighted absolute error',pct(error),'As a share of actual revenue']
  ]
  return <div className="summary card">{insights.map(([name,value,label])=><div key={name}>
    <p>{name}</p><strong>{value}</strong><small>{label}</small>
  </div>)}</div>
}

export function DetailTable({page,data,freq}:Props & {page:string}) {
  if (page==='performance') return <TestTable data={data} freq={freq} all/>
  const {mean}=seasonStats(data)
  const isForecast = page==='forecast'
  return <section className="card table-card">
    <div className="section-heading"><h2>{isForecast?'Forecast breakdown':'Seasonal averages'}</h2></div>
    <div className="table-wrap"><table>
      {isForecast ? <>
        <thead><tr><th>Period</th><th>Forecast</th><th>Lower estimate</th><th>Upper estimate</th></tr></thead>
        <tbody>{data.future.map(r=><tr key={r.date}>
          <td>{dateLabel(r.date,freq)}</td>
          {[r.predicted,r.lower,r.upper].map((v,i)=><td key={i} data-label={['Forecast','Lower estimate','Upper estimate'][i]}>{money(v,false,2)}</td>)}
        </tr>)}</tbody>
      </> : <>
        <thead><tr><th>{freq==='day'?'Weekday':'Month'}</th><th>Observations</th><th>Average revenue</th><th>vs. overall average</th></tr></thead>
        <tbody>{data.seasonal.map(s=><tr key={s.name}>
          <td>{s.name}</td><td data-label="Observations">{s.count}</td><td data-label="Average revenue">{s.average===null?'—':money(s.average,false,2)}</td>
          <td data-label="vs. overall average">{pct(s.average===null?null:change(s.average,mean),true)}</td>
        </tr>)}</tbody>
      </>}
    </table></div>
    <div className="table-note"><Gauge size={16}/>{isForecast?
      'The estimated 80% range uses past test errors. Actual results may fall outside it.':
      'Averages include all available '+freq+'s. '+(freq==='week'?'Weeks belong to the month of their Monday start. ':'')+
      'A single observation does not establish a repeating seasonal pattern.'}</div>
  </section>
}
