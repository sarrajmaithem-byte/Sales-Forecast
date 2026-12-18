"""Foreline's FastAPI endpoints and built React app."""

import io
from pathlib import Path

from fastapi import FastAPI, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from . import store
from .ingest import guess_columns, read_table, sales_series
from .series import aggregate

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
