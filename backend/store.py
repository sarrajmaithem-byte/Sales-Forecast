"""Single-workspace storage. Only aggregated sales and source metadata are persisted."""

import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import pandas as pd

from .series import PERIODS, sample_series

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def database():
    path = Path(os.environ.get("FORELINE_DB", ROOT / ".data" / "foreline.db"))
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("""CREATE TABLE IF NOT EXISTS sources (
                    id TEXT PRIMARY KEY, name TEXT, frequency TEXT, start TEXT,
                    end TEXT, count INTEGER, missing INTEGER, amounts TEXT)""")
            yield db
    finally:
        db.close()


def metadata(key, name, frequency, series, missing):
    return dict(id=key, name=name, frequency=frequency, start=series.index[0].date().isoformat(),
                end=series.index[-1].date().isoformat(), count=len(series), missing=missing)


def save(name: str, frequency: str, series: pd.Series, missing: int) -> dict:
    info = metadata(uuid4().hex, name, frequency, series, missing)
    with database() as db:
        db.execute("INSERT INTO sources VALUES (:id,:name,:frequency,:start,:end,:count,:missing,:amounts)",
                   {**info, "amounts": json.dumps(series.tolist(), allow_nan=False)})
    return info


def sources():
    with database() as db:
        rows = db.execute("SELECT id,name,frequency,start,end,count,missing FROM sources ORDER BY rowid DESC")
        return [dict(row) for row in rows] + [metadata("demo", "Retail sales", "month", sample_series(), 0)]


def load(key: str) -> tuple[pd.Series, str]:
    if key == "demo":
        return sample_series(), "month"
    with database() as db:
        row = db.execute("SELECT * FROM sources WHERE id=?", (key,)).fetchone()
    if row is None:
        raise KeyError(key)
    dates = pd.date_range(row["start"], periods=row["count"], freq=PERIODS[row["frequency"]])
    return pd.Series(json.loads(row["amounts"]), index=dates, name="revenue"), row["frequency"]


def delete(key: str):
    with database() as db:
        if not db.execute("DELETE FROM sources WHERE id=?", (key,)).rowcount:
            raise KeyError(key)
