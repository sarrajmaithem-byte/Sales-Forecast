from datetime import datetime
from io import BytesIO
from zipfile import ZipFile

import pandas as pd
import pytest
from openpyxl import Workbook

from backend.ingest import MAX_BYTES, guess_columns, read_table, sales_series


def test_csv_money_and_daily_totals():
    csv = (
        '\ufeff Order Date ,Net Sales (USD),Notes\n'
        '2025-03-05 08:02:00,"$1,020.32",A\n'
        '2025-03-01,USD 30.02,B\n'
        '2025-03-05T22:03:01-0700,($5.15),C\n'
    )
    table = read_table(csv.encode(), "sales.CSV")
    assert guess_columns(table) == ("Order Date", "Net Sales (USD)")
    daily = sales_series(table, "Order Date", "Net Sales (USD)")
    assert daily.index.tolist() == [pd.Timestamp("2025-03-01"), pd.Timestamp("2025-03-05")]
    assert daily.name == "revenue"
    assert daily.tolist() == pytest.approx([30.02, 1015.17])


def test_custom_fields_and_day_first():
    table = read_table(b"When;Gross\n04/02/2025;25\n14/02/2025;-8.1\n", "sales.csv")
    assert guess_columns(table) == (None, None)
    daily = sales_series(table, "When", "Gross")
    assert daily.index[0] == pd.Timestamp("2025-02-04")
    assert daily.sum() == pytest.approx(16.9)
    with pytest.raises(ValueError, match="separate"):
        sales_series(table, "When", "When")
    with pytest.raises(ValueError, match="separate"):
        sales_series(table, "Date", "Gross")


def test_first_excel_sheet():
    book = Workbook()
    book.active.append(["date", "revenue"])
    book.active.append([datetime(2024, 1, 3), 16.5])
    book.active.append([datetime(2024, 1, 3, 11, 0), 2])
    book.create_sheet().append(["incomplete"])
    data = BytesIO()
    book.save(data)
    table = read_table(data.getvalue(), "sales.xlsx")
    daily = sales_series(table, *guess_columns(table))
    assert daily.to_dict() == {pd.Timestamp("2024-01-03"): 18.5}


@pytest.mark.parametrize("record, field", [
    ("2024-02-30,12", "date"), (",20", "date"),
    ("2024-02-28,", "revenue"), ("2024-02-28,NaN", "revenue"),
    ("2024-02-28,inf", "revenue"), ('2024-02-28,"1,23"', "revenue"),
])
def test_invalid_rows_are_reported_including_blank_lines(record, field):
    data = f"date,revenue\n2024-02-01,0\n\n{record}\n"
    table = read_table(data.encode(), "sales.csv")
    with pytest.raises(ValueError, match=rf"{field}.*4"):
        sales_series(table, "date", "revenue")


@pytest.mark.parametrize("file, data", [
    ("bad.xls", b"junk"), ("bad.xlsx", b"junk"),
    ("sales.csv", b""), ("sales.csv", b"date,revenue\n"),
    ("sales.csv", b"date,revenue\n2024,30,100"), ("bad.txt", b"abc"),
    ("sales.csv", b"date,date\n1,2"),
])
def test_malformed_file(file, data):
    with pytest.raises(ValueError):
        read_table(data, file)


def test_file_limits():
    with pytest.raises(ValueError, match="10 MB"):
        read_table(b"0" * (MAX_BYTES + 1), "sales.csv")
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        for i in range(2049):
            archive.writestr(str(i), b"")
    with pytest.raises(ValueError, match="too large"):
        read_table(data.getvalue(), "sales.xlsx")
