# Foreline

A local sales forecasting dashboard built with FastAPI, pandas, XGBoost, React and TypeScript. One Python process serves both the API and the built web app.

## Open the dashboard

On the configured Windows machine, double-click **Start Foreline.cmd** and open [Foreline](http://127.0.0.1:8000). Press Ctrl+C in its terminal to stop. For a fresh checkout, run the setup below first.

The overview starts with five years of illustrative monthly retail sales. Choose **Data sources** to download a sample, switch datasets, download aggregated totals, or delete an import. **Export** downloads the current view as a CSV.

1. Select **Upload data** and choose CSV, XLSX or XLS. The importer uses the first worksheet. Keep a single header row with unique names. The limit is 10 MiB, 250,000 rows, 256 columns and 2 million cells.
2. Check the proposed date and revenue columns. ISO dates such as `2026-01-31` avoid ambiguity. Numeric dates default to month-first unless a day greater than 12 indicates day-first. Use a decimal point for amounts. The currency setting changes display labels without converting values.
3. Choose daily, weekly or monthly totals. Automatic grouping uses months with at least 12 observed months or one record date per observed month, then applies the same check to weeks, then uses days. Include at least eight populated periods. Weeks start Monday. Repeated dates are summed. Missing periods between observations count as zero, and a warning reports how many were filled. A partial last period counts as a full one.
4. Use the forecast menu to change how far ahead to project. Hover over the chart or use the arrow keys. The seasonality page compares all recorded periods, grouping daily totals by weekday and other totals by month of period start.

```csv
date,revenue
2026-01-01,1820.50
2026-02-01,1950
2026-03-01,1930
2026-04-01,2020
2026-05-01,2150
2026-06-01,2100
2026-07-01,2370
2026-08-01,2540
```

## How to read the numbers

- Total revenue covers up to the last 12 months, 13 weeks or 30 days. Its change compares the preceding equally long window. Forecast revenue sums the selected future horizon and compares it with the same number of past periods.
- Performance is a chronological backtest. The last quarter of observations is reserved for testing, with a minimum of two periods and a maximum of 12 months, 26 weeks or 90 days. The comparison uses predictions from the earlier history. It does not track archived forecasts from previous uploads.
- Accuracy is 100% minus weighted absolute percentage error, floored at zero. The denominator is the sum of absolute actual sales. Zero denominators display a dash. The table shows actual minus predicted, with per-period accuracy.
- Future projections use the full history. With at least 24 months, 104 weeks or 21 days of training data, the model extrapolates a linear trend estimated from comparable seasonal periods and fits XGBoost to calendar effects around it. Shorter histories use a damped linear trend. The backtest can have a shorter history and use a different model. Both are identified in the footer when they differ.
- The shaded band uses the 80th percentile of absolute backtest errors. It is an approximate range, especially with limited history. It does not guarantee future coverage. The seasonal bars are raw averages and can reflect overall growth.

## Setup from source

Use Python 3.12 and Node.js 22 or newer. Run from this directory in PowerShell.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

For frontend development, keep the API running and run `npm.cmd --prefix frontend run dev` in another terminal. Vite proxies API calls to port 8000. FastAPI provides [interactive API docs](http://127.0.0.1:8000/docs).

## Verification

```powershell
.\.venv\Scripts\python.exe -m pytest -q
npm.cmd --prefix frontend run build
node frontend/smoke.mjs
```

The browser check uses installed Chrome, a temporary API on a free loopback port and a separate SQLite file in `.checks`. Set `CHROME_PATH` to override the browser executable.

## Data handling

This is a single-user local app with no sign-in. Keep it on loopback. It stores aggregated revenue and source metadata in `.data/foreline.db`. Set `FORELINE_DB` to use another database path. Original uploads are processed locally and are not retained by the application. Currency and the most recent dataset selection are stored in the browser. Do not expose this service publicly without adding authentication, authorization and request limits.
