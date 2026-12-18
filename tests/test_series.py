import pandas as pd
import pytest

from backend.series import aggregate


def test_monday_buckets_include_sunday_and_gaps():
    dates = pd.date_range("2026-01-05", periods=9, freq="W-MON").delete(3)
    series = pd.Series(100.0, index=dates)
    series.loc[pd.Timestamp("2026-01-11")] = 20.0
    result, frequency, gaps = aggregate(series.sort_index(), "week")
    assert frequency == "week"
    assert result.iloc[0] == 120
    assert result.iloc[1] == 100
    assert result.iloc[3] == 0
    assert gaps == 1


@pytest.mark.parametrize("days,expected", [(11, "day"), (100, "week"), (400, "month")])
def test_auto_grouping_keeps_total(days, expected):
    values = pd.Series(1.5, index=pd.date_range("2025-01-01", periods=days))
    aggregated, frequency, gaps = aggregate(values, "auto")
    assert frequency == expected
    assert aggregated.sum() == values.sum()
    assert gaps == 0


def test_too_few_populated_periods():
    values = pd.Series(1.0, index=pd.date_range("2026-01-01", periods=28))
    with pytest.raises(ValueError, match="eight"):
        aggregate(values, "month")
