from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook
import pytest

from backend.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("FORELINE_DB", str(tmp_path / "test.db"))
    with TestClient(app) as c:
        yield c


def test_demo(client):
    assert client.get("/api/sources").json()[0]["id"] == "demo"
    report = client.get("/api/sources/demo/forecast").json()
    assert len(report["future"]) == 6
    assert report["future"][0]["date"] == "2026-07-01"
    assert report["method"] == "XGBoost"
    assert len([v for v in report["history"] if v["predicted"] is not None]) == 12
    assert len(report["seasonal"]) == 12
    assert client.get("/api/sources/demo/forecast?horizon=0").status_code == 422


def test_csv_flow(client):
    raw = client.get("/api/sources/demo/sales.csv").content
    files = {"file": ("retail.csv", raw)}
    preview = client.post("/api/preview", files=files).json()
    assert (preview["date"], preview["revenue"], preview["rows"]) == ("date", "revenue", 60)
    res = client.post("/api/sources", files=files, data={"date":"date","revenue":"revenue"})
    assert res.status_code == 201
    assert client.get("/api/sources").json()[0] == res.json()
    url = "/api/sources/" + res.json()["id"]
    assert client.get(url + "/sales.csv").content == raw
    report = client.get(url + "/forecast?horizon=12").json()
    assert len(report["future"]) == 12
    assert client.delete(url).status_code == 204
    assert client.get(url + "/forecast").status_code == 404
    assert len(client.get("/api/sources").json()) == 1


def test_excel_flow(client):
    book = Workbook()
    book.active.append(["Order", "Net"])
    for i in range(1, 11):
        if i != 3:
            book.active.append([f"2026-02-{i:02}", i * 100])
    stream = BytesIO()
    book.save(stream)
    files = {"file": ("orders.xlsx", stream.getvalue())}
    assert client.post("/api/preview", files=files).json()["rows"] == 9
    res = client.post("/api/sources", files=files, data={"date":"Order","revenue":"Net","frequency":"day"})
    assert res.status_code == 201
    assert res.json()["missing"] == 1
    data = client.get("/api/sources/" + res.json()["id"] + "/forecast?horizon=7").json()
    assert len(data["seasonal"]) == 7
    assert data["method"] == "Damped trend"
    assert data["history"][2]["actual"] == 0
    assert data["future"][0]["date"] == "2026-02-11"


def test_errors(client):
    assert client.post("/api/preview", files={"file": ("wrong.txt", b"bad")}).status_code == 422
    res = client.post("/api/sources", data={"date":"date","revenue":"sales"},
                      files={"file":("short.csv",b"date,sales\n2026-01-01,1")})
    assert res.status_code == 422
    assert client.delete("/api/sources/demo").status_code == 404
