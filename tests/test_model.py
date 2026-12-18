import numpy as np
import pandas as pd
import pytest

from backend.model import forecast
from backend.series import PERIODS, sample_series


def series(y, frequency="month"):
    return pd.Series(y, index=pd.date_range("2020-01-06", periods=len(y), freq=PERIODS[frequency]))


@pytest.mark.parametrize("frequency, n, horizon, held_out", [
    ("month", 60, 12, 12), ("week", 156, 26, 26), ("day", 800, 90, 90),
])
def test_forecast_and_empirical_range(frequency, n, horizon, held_out):
    history = series(100 + np.arange(n) * 0.2 + np.sin(np.arange(n)) * 8, frequency)
    result = forecast(history, frequency, horizon)
    assert result["method"] == "XGBoost"
    assert len(result["predicted"]) == held_out
    assert len(result["future"]) == horizon
    errors = np.abs(history.iloc[-held_out:].to_numpy() - result["predicted"])
    width = np.quantile(errors, 0.8)
    future = np.array(result["future"])
    assert np.isfinite(future).all()
    np.testing.assert_allclose(result["lower"], np.maximum(0, future - width))
    np.testing.assert_allclose(result["upper"], future + width)


@pytest.mark.parametrize("n", [8, 60])
def test_holdout_predictions_are_independent_of_unseen_data(n):
    history = sample_series().iloc[:n].copy()
    first = forecast(history, "month", 3)
    history.iloc[-(n // 4 if n < 48 else 12):] = -1_000_000
    changed = forecast(history, "month", 3)
    assert first["predicted"] == changed["predicted"]
    assert first["future"] != changed["future"]


@pytest.mark.parametrize("value", [0.0, -120.0, 42.0])
def test_small_constant_series(value):
    result = forecast(series([value] * 8), "month", 6)
    assert result["method"] == "Damped trend"
    assert result["predicted"] == [value] * 2
    assert result["future"] == [value] * 6


def test_weekday_pattern_and_trend():
    t = np.arange(84)
    y = 200 + t + 80 * (t % 7 == 3)
    result = forecast(series(y, "day"), "day", 7)
    np.testing.assert_allclose(result["future"], 284 + np.arange(7) + 80 * (np.arange(7) == 3), atol=2)


def test_zero_floor_and_input_validation():
    result = forecast(series(np.arange(8)[::-1]), "month", 12)
    assert min(result["lower"]) == min(result["future"]) == 0
    with pytest.raises(ValueError):
        forecast(series([10] * 7), "month", 3)
    with pytest.raises(ValueError):
        forecast(series([10] * 7 + [np.nan]), "month", 3)
