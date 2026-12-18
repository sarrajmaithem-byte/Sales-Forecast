"""Aggregate uploaded transactions into calendar periods and summarize seasonal patterns."""

from __future__ import annotations

import numpy as np
import pandas as pd

PERIODS = {"day": "D", "week": "W-MON", "month": "MS"}
HORIZONS = {"day": (7, 30, 60, 90), "week": (4, 8, 13, 26), "month": (3, 6, 9, 12)}
MIN_HISTORY = 8


def sample_series() -> pd.Series:
    """Reproducible illustrative data with an upward trend and a November high."""
    dates = pd.date_range("2021-07-01", periods=60, freq="MS")
    seasonal = np.array([-12500, -3500, -8500, 7300, -700, 10500,
                         -8500, 3000, -3800, 7200, 24200, 13100])
    rng = np.random.default_rng(7)
    values = 42100 + np.arange(len(dates)) * 1125 + seasonal[dates.month - 1]
    values += rng.integers(-5100, 5100, size=len(dates))
    values[-12:] = [78840, 90320, 83950, 104630, 124860, 111270,
                    91450, 104830, 97720, 116380, 109460, 123940]
    return pd.Series(values.astype(float), index=dates, name="revenue")


def aggregate(daily: pd.Series, frequency: str) -> tuple[pd.Series, str, int]:
    if len(daily) < MIN_HISTORY:
        raise ValueError("Please include sales from at least eight distinct dates.")
    if (daily.index[-1] - daily.index[0]).days > 36525:
        raise ValueError("The dates span more than 100 years. Please check the date column.")
    if frequency == "auto":
        months = daily.index.to_period("M").nunique()
        weeks = daily.index.to_period("W-SUN").nunique()
        frequency = "month" if months >= 12 or months == len(daily) else (
            "week" if weeks >= 12 or weeks == len(daily) else "day"
        )
    if frequency not in PERIODS:
        raise ValueError("Choose day, week or month for your sales totals.")
    totals = daily.resample(PERIODS[frequency], label="left", closed="left").sum(min_count=1)
    if totals.count() < MIN_HISTORY:
        raise ValueError(f"Please include sales in at least eight different {frequency}s or choose a shorter period.")
    if not np.isfinite(totals.dropna()).all() or (totals.abs() > 1e15).any():
        raise ValueError("Please check the revenue column. Period totals must be finite and below 1 quadrillion.")
    return totals.fillna(0.0), frequency, int(totals.isna().sum())


def seasonality(series: pd.Series, frequency: str) -> list[dict]:
    # Weeks are grouped by the month of their Monday start.
    if frequency == "day":
        names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
        keys = series.index.dayofweek
    else:
        names = ["January", "February", "March", "April", "May", "June", "July",
                 "August", "September", "October", "November", "December"]
        keys = series.index.month - 1
    return [
        {"name": name, "average": float(group.mean()) if len(group) else None,
         "count": len(group)}
        for i, name in enumerate(names) for group in [series[keys == i]]
    ]
