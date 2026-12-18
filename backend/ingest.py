"""Read one sales table and normalize it to observed daily totals."""

import csv
from io import BytesIO, StringIO
from pathlib import Path
import re
from zipfile import ZipFile

import numpy as np
import pandas as pd


MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 250_000
MAX_COLUMNS = 256
MAX_CELLS = 2_000_000


def _csv_rows(content):
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252")
    if "\x00" in text:
        raise ValueError("Please save the file as a UTF-8 CSV.")
    # Inspect the header separately so grouped currency amounts do not influence the delimiter.
    header = text.split("\n", 1)[0]
    delimiter = max(",;\t|", key=lambda char: len(next(csv.reader([header], delimiter=char), [])))
    yield from csv.reader(StringIO(text, newline=""), delimiter=delimiter, strict=True)


def _xlsx_rows(content):
    from openpyxl import load_workbook

    with ZipFile(BytesIO(content)) as archive:
        if len(archive.infolist()) > 2048 or sum(i.file_size for i in archive.infolist()) > 64 * 1024 * 1024:
            raise ValueError("This workbook is too large when expanded. Export the sales sheet as a CSV.")
    workbook = load_workbook(BytesIO(content), read_only=True, data_only=True, keep_links=False)
    try:
        sheet = workbook.worksheets[0]
        if (sheet.max_column or 0) > MAX_COLUMNS:
            raise ValueError("Please include at most 256 columns.")
        yield from sheet.iter_rows(values_only=True)
    finally:
        workbook.close()


def _xls_rows(content):
    import xlrd

    book = xlrd.open_workbook(file_contents=content, on_demand=True)
    try:
        sheet = book.sheet_by_index(0)
        for row in sheet.get_rows():
            yield [
                xlrd.xldate_as_datetime(cell.value, book.datemode)
                if cell.ctype == xlrd.XL_CELL_DATE else
                "#ERROR" if cell.ctype == xlrd.XL_CELL_ERROR else cell.value
                for cell in row
            ]
    finally:
        book.release_resources()


def read_table(content: bytes, filename: str) -> pd.DataFrame:
    """Read a header row followed by sales records on the first worksheet."""
    readers = {".csv": _csv_rows, ".xlsx": _xlsx_rows, ".xls": _xls_rows}
    extension = Path(filename).suffix.lower()
    if extension not in readers:
        raise ValueError("Choose a CSV, XLSX or XLS file.")
    if len(content) > MAX_BYTES:
        raise ValueError("Choose a file up to 10 MB.")
    if not content:
        raise ValueError("The file is empty.")
    rows = readers[extension](content)
    records, numbers = [], []
    columns = None
    try:
        for number, row in enumerate(rows, 1):
            if number > MAX_ROWS + 1 or number * len(row) > MAX_CELLS:
                raise ValueError("Please include at most 250,000 rows and 2 million cells.")
            if len(row) > MAX_COLUMNS:
                raise ValueError("Please include at most 256 columns.")
            if not any(v is not None and str(v).strip() for v in row):
                continue
            if columns is None:
                columns = [str(v).strip() if v is not None else "" for v in row]
                if len(columns) < 2 or not all(columns) or len(set(columns)) != len(columns):
                    raise ValueError("Use a header row with a unique name for each column, including date and revenue.")
                if any(len(name) > 256 for name in columns):
                    raise ValueError("Please shorten column names to 256 characters or less.")
                continue
            if len(row) != len(columns):
                raise ValueError(f"Row {number} has a different number of columns from the header.")
            records.append(row)
            numbers.append(number)
    except (UnicodeError, csv.Error) as exc:
        raise ValueError("Could not read the CSV. Check the quoting and save it as UTF-8.") from exc
    except ValueError:
        raise
    except Exception as exc:
        # Workbook readers use different exceptions for corrupt and encrypted files.
        raise ValueError("Cannot read this workbook. Try exporting the first sheet as a CSV.") from exc
    finally:
        rows.close()
    if not records:
        raise ValueError("Include a header row and at least one sales record.")
    return pd.DataFrame(records, columns=columns, index=numbers)


def guess_columns(table: pd.DataFrame) -> tuple[str | None, str | None]:
    """Suggest likely fields. The upload dialog lets the user override both."""
    names = {re.sub("[^a-z0-9]", "", col.lower()): col for col in table.columns}
    date = next((names[k] for k in (
        "date", "orderdate", "saledate", "salesdate", "transactiondate", "invoicedate",
        "datetime", "timestamp", "period", "month", "yearmonth", "week", "day", "ds"
    ) if k in names), None)
    amount = next((names[k + suffix] for k in (
        "revenue", "totalrevenue", "netrevenue", "sales", "totalsales", "netsales",
        "salesamount", "saleamount", "amount", "ordertotal", "totalamount", "total", "y"
    ) for suffix in ("", "usd", "eur", "gbp", "jpy") if k + suffix in names), None)
    return date, amount


def _dates(column: pd.Series) -> pd.Series:
    data = column.astype("string").str.strip()
    data = data.str.replace(r"^(\d{6}|\d{8})\.0$", r"\1", regex=True)
    data = data.str.replace(r"^(\d{4})[-/]?(\d{2})$", r"\1-\2-01", regex=True)
    # Keep the local calendar day when timestamps include a timezone.
    data = data.str.replace(r"(\d:\d\d(?:\.\d+)?)\s*(?:Z|[+-]\d\d:?\d\d)$", r"\1", regex=True)
    day_first = data.str.match(r"^(1[3-9]|2\d|3[01])[-/]\d{1,2}[-/]").any()
    dates = pd.to_datetime(data, format="mixed", errors="coerce", dayfirst=day_first)
    if not pd.api.types.is_datetime64_any_dtype(dates):
        raise ValueError("Use calendar dates such as 2025-01-31 without mixed time zones.")
    if dates.dt.tz is not None:
        dates = dates.dt.tz_localize(None)
    return dates.dt.normalize()


def _amounts(column: pd.Series) -> pd.Series:
    data = column.astype("string").str.strip()
    data = data.str.replace(r"^\((.+)\)$", r"-\1", regex=True)
    data = data.str.replace(r"(?i)^([+-]?)\s*(?:[$€£¥₹]|USD|EUR|GBP|JPY|CAD|AUD|INR)\s*", r"\1", regex=True)
    valid = data.str.fullmatch(r"[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?")
    return pd.to_numeric(data.where(valid).str.replace(",", "", regex=False), errors="coerce").astype(float)


def sales_series(table: pd.DataFrame, date_column: str, revenue_column: str) -> pd.Series:
    if date_column == revenue_column or not {date_column, revenue_column}.issubset(table.columns):
        raise ValueError("Select separate date and revenue columns from this file.")
    dates = _dates(table[date_column])
    amounts = _amounts(table[revenue_column])
    for invalid, label, hint in (
        (dates.isna(), "date", "Use calendar dates such as 2025-01-31."),
        (~np.isfinite(amounts), "revenue", "Use numbers such as 1250.50."),
    ):
        if invalid.any():
            rows = ", ".join(str(i) for i in table.index[invalid][:5])
            raise ValueError(f"Invalid or missing {label} in row(s) {rows}. {hint}")
    return amounts.groupby(dates, sort=True).sum().rename_axis("date").rename("revenue")
