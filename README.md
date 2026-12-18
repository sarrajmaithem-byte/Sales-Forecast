# Sales-Forecast

Foreline is a local sales dashboard. This branch includes the following features.

- Import, validate and store CSV and Excel sales data
- Forecast revenue with XGBoost and estimate future ranges
- Build the React sales dashboard and interactive forecast view
- Analyze seasonal patterns by month and weekday
- Compare withheld predictions against actual sales

## Run locally

Use Python 3.12 in a virtual environment. Use Node.js 22 or newer for the frontend. Run the following commands from the project directory.

```text
python -m pip install -r requirements.txt
python -m pytest -q
npm --prefix frontend ci
npm --prefix frontend run build
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [the API explorer](http://127.0.0.1:8000/docs) or [the dashboard](http://127.0.0.1:8000/). This app is for local use. Sales totals are stored in SQLite under `.data`.
