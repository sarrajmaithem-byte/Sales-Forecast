export type Period = 'day' | 'week' | 'month'
export type Source = {
  id: string, name: string, frequency: Period, start: string, end: string,
  count: number, missing: number
}
export type Past = { date: string, actual: number, predicted: number | null }
export type Future = { date: string, predicted: number, lower: number, upper: number }
export type Season = {name: string, count: number, average: number | null}
export type Analysis = {
  history: Past[], future: Future[], seasonal: Season[], method: string,
  choices: number[], horizon: number, testMethod: string
}
export type Preview = {
  columns: string[], date: string | null, revenue: string | null, rows: number, sample: string[][]
}
export const periods = { day: 'Daily', week: 'Weekly', month: 'Monthly' }
export const windows = { day: 30, week: 13, month: 12 }
export const currencies = ['USD','EUR','GBP','JPY','CAD','AUD','INR','CNY','BRL','MXN','CHF','AED','SAR','ZAR','KRW','IDR','PHP','NGN','VND','BDT']
export const currency = () => localStorage.getItem('currency') || 'USD'
export const money = (val: number, compact = false, decimals = 0) =>
  new Intl.NumberFormat('en-US', {
    currency: currency(), style: 'currency', notation: compact ? 'compact' : 'standard',
    minimumFractionDigits: 0, maximumFractionDigits: decimals
  }).format(val)
export const amount = (val: number) => money(val, Math.abs(val) >= 10000000, Math.abs(val) >= 10000000 || Math.abs(val) < 50 ? 2 : 0)
export const pct = (val: number | null, sign = false) =>
  val === null ? '—' : (val > 0 && sign ? '+' : '') + val.toFixed(1) + '%'
export const change = (value: number, prev: number) => prev ? (value - prev) / Math.abs(prev) * 100 : null
export const sum = (arr: number[]) => arr.reduce((a,b) => a+b, 0)
export function dateLabel(date: string, freq: Period, short = false) {
  const d = new Date(date + 'T00:00:00')
  return d.toLocaleDateString('en-US', {
    month: 'short', day: freq === 'month' ? undefined : 'numeric',
    year: short ? undefined : 'numeric'
  })
}
export function span(arr: {date:string}[], freq: Period) {
  return dateLabel(arr[0].date, freq) + ' – ' + dateLabel(arr.at(-1)!.date, freq)
}
export function scores(data: Analysis) {
  const tests = data.history.filter((row): row is Past & {predicted:number} => row.predicted !== null)
  const diffs = tests.map(t => t.predicted - t.actual)
  const actual = sum(tests.map(t => Math.abs(t.actual)))
  const error = actual ? sum(diffs.map(Math.abs)) / actual * 100 : null
  return { tests, diffs, error, accuracy: error === null ? null : Math.max(0,100-error),
    mae: sum(diffs.map(Math.abs))/tests.length, bias: sum(diffs)/tests.length }
}
export function seasonStats(data: Analysis) {
  const seen = data.seasonal.filter((s):s is Season & {average:number} => s.average !== null)
  const peak = seen.reduce((a,b)=> a.average > b.average ? a : b)
  const low = seen.reduce((a,b)=> a.average < b.average ? a : b)
  const mean = sum(data.history.map(h=> h.actual)) / data.history.length
  return { peak, low, mean, lift: change(peak.average, mean) }
}
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api/' + url, init)
  if (!res.ok) {
    const result = await res.json().catch(() => ({}))
    throw new Error(typeof result.detail === 'string' ? result.detail : 'Could not process this request. Check your data and try again.')
  }
  return res.status === 204 ? undefined as T : res.json()
}
export function download(data: Analysis, type: string) {
  let rows: (string | number | null)[][]
  if (type === 'seasonality') {
    rows = [['Period','Average revenue','Observations'],...data.seasonal.map(s => [s.name,s.average,s.count])]
  } else if (type === 'performance') {
    rows = [['Period','Actual','Predicted','Error'], ...scores(data).tests.map(t =>
      [t.date,t.actual,t.predicted,+(t.actual-t.predicted).toFixed(2)])]
  } else {
    rows = [['Period','Type','Actual','Predicted','Lower','Upper'],
      ...(type === 'overview' ? data.history.map(h=>[h.date,'History',h.actual,h.predicted,null,null]) : []),
      ...data.future.map(f => [f.date,'Forecast',null,f.predicted,f.lower,f.upper])]
  }
  const url = URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'}))
  const link = document.createElement('a')
  link.href = url
  link.download = 'foreline-' + type + '.csv'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url), 1000)
}
