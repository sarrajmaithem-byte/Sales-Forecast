// Exercise the built app on a private local port and a disposable test database.
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const project = fileURLToPath(new URL('../', import.meta.url))
const output = path.resolve(project,'.checks')
mkdirSync(output, {recursive:true})
const python = path.resolve(project,process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python')
const api = spawn(python,['-m','uvicorn','backend.main:app','--host','127.0.0.1','--port','0'], {
  cwd: project, windowsHide:true, env:{...process.env,FORELINE_DB:path.join(output,'ui-'+process.pid+'.db')}
})
let addr, browser
api.stderr.on('data', c=>{
  const match=c.toString().match(/http:\/\/127\.0\.0\.1:\d+/)
  if (match) addr=match[0]
  else if (!c.toString().startsWith('INFO:')) console.error(c.toString())
})
try {
  for (let i=0;i<180 && !addr && api.exitCode===null;i++) await sleep(250)
  assert(addr,'Failed to start API')
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || (existsSync(chrome)?chrome:undefined)})
  const page = await browser.newPage({viewport:{width:1440,height:960}})
  const errors=[]
  page.on('pageerror', e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  await page.goto(addr)
  await page.waitForSelector('.kpi')
  await page.evaluate(()=>document.fonts.ready)
  const screenshot = async name=> page.screenshot({path:path.join(output,name+'.png'),fullPage:true})
  await screenshot('overview')
  const btn = name=>page.getByRole('button',{name,exact:true})
  const nav = name=>page.getByRole('link',{name,exact:true})
  await page.getByLabel('Forecast horizon').selectOption('12')
  await page.waitForFunction(()=>document.querySelectorAll('.kpi-caption')[1]?.textContent.includes('12 months'))
  await nav('Forecast').click()
  await page.getByLabel('History',{exact:true}).selectOption('2')
  await screenshot('forecast')
  await nav('Seasonality').click()
  await page.getByText('Seasonal averages').waitFor()
  await nav('Performance').click()
  await page.getByText('Test results').waitFor()
  assert.equal(await page.locator('tbody tr').count(),12)
  const done = page.waitForEvent('download')
  await btn('Export').click()
  assert.equal((await done).suggestedFilename(),'foreline-performance.csv')
  await nav('Overview').click()
  await btn('Upload data').click()
  const input=page.locator('input[type=file]')
  const upload=csv=>input.setInputFiles({ name:'orders.csv',mimeType:'text/csv',buffer:Buffer.from(csv) })
  await upload('Date,Sales\n2026-01-01,10')
  await btn('Create forecast').click()
  await page.getByRole('alert').waitFor()
  await btn('Back').click()
  await upload('Date,Sales\n'+Array.from({length:25},(_,i)=>'2026-01-'+String(i+1).padStart(2,'0')+','+(100+i*2)).join('\n'))
  await btn('Create forecast').click()
  await page.getByText('Daily growth').waitFor()
  await page.reload()
  await page.getByText('Daily growth').waitFor()
  await btn('Display settings').click()
  await page.getByLabel('Currency').selectOption('EUR')
  await btn('Save changes').click()
  await page.waitForFunction(()=>document.querySelector('.kpi-line')?.textContent.includes('€'))
  await btn('Data sources').click()
  await btn('Delete orders.csv').click()
  await btn('Delete').click()
  await page.getByText('Monthly growth').waitFor()
  for (const w of [1280,1024,768,390,360]) {
    await page.setViewportSize({width:w,height:844})
    await sleep(170)
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
    assert.equal(overflow,0,'Page overflow at '+w)
    if(w===390 || w===1280) await screenshot('width-'+w)
  }
  await btn('Dashboard guide').click()
  await page.keyboard.press('Escape')
  assert.deepEqual(errors,[])
  console.log('Browser checks passed. Screenshots saved to .checks.')
} finally {
  await browser?.close()
  api.kill()
}
