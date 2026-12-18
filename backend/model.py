"""Chronological evaluation and revenue forecasting on a regular calendar."""

import numpy as np
import pandas as pd
import xgboost as xgb

from .series import HORIZONS, MIN_HISTORY, PERIODS


_MIN_TRAIN = {"month": 24, "week": 104, "day": 21}
_CYCLE = {"month": 12, "week": 52, "day": 7}


def _calendar(dates: pd.DatetimeIndex, frequency: str, n: int) -> np.ndarray:
    """Encode calendar categories using the same columns on both sides of the cutoff."""
    if frequency == "day":
        weekday = np.eye(7)[dates.dayofweek]
        if n < 730:
            return weekday
        return np.column_stack((weekday, np.eye(12)[dates.month - 1]))
    month = np.eye(12)[dates.month - 1]
    if frequency == "week":
        return np.column_stack((month, dates.isocalendar().week.to_numpy(dtype=float)))
    return month


def _project(train: pd.Series, frequency: str, steps: int) -> tuple[np.ndarray, str]:
    y = train.to_numpy(dtype=float)
    n = len(y)
    if n < _MIN_TRAIN[frequency]:
        t = np.arange(n) - (n - 1) / 2
        slope = np.dot(t, y - y.mean()) / np.dot(t, t)
        offsets = np.cumsum(0.85 ** np.arange(1, steps + 1))
        result = y.mean() + slope * (t[-1] + offsets)
        method = "Damped trend"
    else:
        lag = 364 if frequency == "day" and n >= 730 else _CYCLE[frequency]
        slope = (y[lag:] - y[:-lag]).mean() / lag
        trend = y.mean() + slope * (np.arange(n + steps) - (n - 1) / 2)
        residual = y - trend[:n]
        scale = max(float(np.max(np.abs(residual))), 1.0)
        dates = pd.date_range(train.index[0], periods=n + steps, freq=PERIODS[frequency])
        features = _calendar(dates, frequency, n)
        params = dict(objective="reg:squarederror", tree_method="hist", base_score=0.0,
                      max_depth=3, learning_rate=0.14, nthread=1, seed=42)
        matrix = xgb.DMatrix(features[:n], label=residual / scale, nthread=1)
        model = xgb.train(params, matrix, num_boost_round=48)
        result = trend[n:] + model.inplace_predict(features[n:]).astype(float) * scale
        method = "XGBoost"
    if y.min() >= 0:
        result = np.maximum(result, 0)
    return result, method


def forecast(values: pd.Series, frequency: str, horizon: int) -> dict:
    """Predict an unseen final quarter, then refit on all history for future sales.

    The empirical band uses the 80th percentile of absolute errors on the held-out
    periods. Its width is indicative and can be noisy with only a few observations.
    """
    if frequency not in PERIODS or not 1 <= horizon <= max(HORIZONS[frequency]):
        raise ValueError("Unsupported forecast frequency or horizon.")
    if len(values) < MIN_HISTORY or not np.isfinite(values.to_numpy(dtype=float)).all():
        raise ValueError("A forecast requires at least eight periods of finite sales totals.")
    holdout = min(max(2, len(values) // 4), max(HORIZONS[frequency]))
    predicted, test_method = _project(values.iloc[:-holdout], frequency, holdout)
    error = np.abs(values.iloc[-holdout:].to_numpy(dtype=float) - predicted)
    width = float(np.quantile(error, 0.8))
    future, method = _project(values, frequency, horizon)
    lower = future - width
    if values.min() >= 0:
        lower = np.maximum(lower, 0)
    return {
        "predicted": predicted.tolist(),
        "future": future.tolist(),
        "lower": lower.tolist(),
        "upper": (future + width).tolist(),
        "method": method,
        "test_method": test_method,
    }
