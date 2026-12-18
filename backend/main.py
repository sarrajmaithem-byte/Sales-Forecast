"""Foreline's FastAPI endpoints and built React app."""

import io
from pathlib import Path

from fastapi import FastAPI, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
import pandas as pd

from . import store
from .ingest import guess_columns, read_table, sales_series
from .model import forecast
from .series import HORIZONS, PERIODS, aggregate, seasonality

app = FastAPI(title="Foreline", version="1.0.0")
LIMIT = 10 * 1024 * 1024


def read_upload(file: UploadFile):
    if file.size and file.size > LIMIT:
        raise ValueError("Choose a CSV or Excel file up to 10 MB.")
    name = Path((file.filename or "").replace(chr(92), "/")).name
    return name, read_table(file.file.read(LIMIT + 1), name)


@app.post("/api/preview")
def preview(file: UploadFile):
    try:
        _, frame = read_upload(file)
        date, revenue = guess_columns(frame)
        sample = frame.iloc[:4].astype("string").fillna("")
        return {"columns": list(frame.columns), "date": date, "revenue": revenue,
                "rows": len(frame), "sample": [[s[:80] for s in row] for row in sample.values.tolist()]}
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/api/sources")
def list_sources():
    return store.sources()


@app.post("/api/sources", status_code=201)
def import_source(file: UploadFile, date: str = Form(...), revenue: str = Form(...),
                  frequency: str = Form("auto")):
    try:
        name, frame = read_upload(file)
        daily = sales_series(frame, date, revenue)
        series, freq, missing = aggregate(daily, frequency)
        return store.save(name, freq, series, missing)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.delete("/api/sources/{key}", status_code=204)
def remove_source(key: str):
    try:
        store.delete(key)
    except KeyError:
        raise HTTPException(status_code=404, detail="This data source cannot be removed.") from None


def get_series(key: str):
    try:
        return store.load(key)
    except KeyError:
        raise HTTPException(status_code=404, detail="This data source was not found.") from None


@app.get("/api/sources/{key}/sales.csv")
def download_source(key: str):
    series, _ = get_series(key)
    buffer = io.StringIO()
    series.to_csv(buffer, index_label="date")
    return StreamingResponse(iter([buffer.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="sales.csv"'})


@app.get("/api/sources/{key}/forecast")
def analyze(key: str, horizon: int | None = None):
    series, freq = get_series(key)
    choices = HORIZONS[freq]
    horizon = choices[1] if horizon is None else horizon
    if horizon not in choices:
        raise HTTPException(status_code=422, detail="Choose a supported forecast period.")
    result = forecast(series, freq, horizon)
    predictions = result["predicted"]
    first_test = len(series) - len(predictions)
    history = [
        {"date": date.date().isoformat(), "actual": round(float(value), 2),
         "predicted": round(float(predictions[i - first_test]), 2) if i >= first_test else None}
        for i, (date, value) in enumerate(series.items())
    ]
    dates = pd.date_range(series.index[-1], periods=horizon + 1, freq=PERIODS[freq])[1:]
    future = [
        {"date": date.date().isoformat(), **{k: round(float(result[src][i]), 2)
            for k, src in (("predicted", "future"), ("lower", "lower"), ("upper", "upper"))}}
        for i, date in enumerate(dates)
    ]
    return {"history": history, "future": future, "seasonal": seasonality(series, freq),
            "method": result["method"], "testMethod": result["test_method"],
            "choices": choices, "horizon": horizon}


dist = store.ROOT / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")
