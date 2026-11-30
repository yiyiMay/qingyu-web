"""接口契约测试：4 个核心接口 + 板块接口 + 400 / 404 / 422 三种错误。"""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


@pytest.mark.parametrize("q,expect", [("6005", "600519"), ("gxcm", "300251"), ("茅台", "600519"), ("MGCM", "300413")])
def test_search(q, expect):
    r = client.get("/api/search", params={"q": q})
    assert r.status_code == 200
    assert r.json()[0]["code"] == expect


@pytest.mark.parametrize("code,exchange,board,limit", [
    ("600519", "SH", "主板", 10), ("000001", "SZ", "主板", 10),
    ("300750", "SZ", "创业板", 20), ("688981", "SH", "科创板", 20),
])
def test_quote(code, exchange, board, limit):
    r = client.get(f"/api/quote/{code}")
    assert r.status_code == 200
    q = r.json()
    assert (q["exchange"], q["board"], q["limit_pct"]) == (exchange, board, limit)
    assert q["low"] <= q["price"] <= q["high"]
    assert q["change"] == pytest.approx(q["price"] - q["prev_close"], abs=0.011)
    assert abs(q["change_pct"]) <= limit
    assert q["source"] == "mock"


def test_quote_price_matches_last_bar():
    q = client.get("/api/quote/300251").json()
    k = client.get("/api/kline/300251").json()
    assert k["bars"][-1]["close"] == q["price"]
    assert k["bars"][-2]["close"] == q["prev_close"]


@pytest.mark.parametrize("period", ["daily", "weekly", "monthly"])
def test_kline_ohlc_integrity(period):
    r = client.get("/api/kline/600519", params={"period": period, "limit": 120})
    assert r.status_code == 200
    bars = r.json()["bars"]
    assert len(bars) > 0
    times = [b["time"] for b in bars]
    assert times == sorted(times) and len(set(times)) == len(times)
    for b in bars:
        assert b["low"] <= min(b["open"], b["close"]) <= max(b["open"], b["close"]) <= b["high"]
        assert b["volume"] >= 0


def test_daily_change_within_limit():
    bars = client.get("/api/kline/300251", params={"limit": 250}).json()["bars"]
    for a, b in zip(bars, bars[1:]):
        assert abs(b["close"] / a["close"] - 1) <= 0.20 + 1e-6


def test_media_events():
    k = client.get("/api/kline/300251").json()
    types = {e["type"] for e in k["events"]}
    assert {"release", "milestone", "window"} <= types
    assert all(e["date"] >= k["bars"][0]["time"] for e in k["events"])


def test_sector():
    r = client.get("/api/sector/sw-media")
    assert r.status_code == 200
    s = r.json()
    assert len(s["members"]) == 9 and len(s["calendar"]) == 7
    only = client.get("/api/sector/sw-media", params={"l2": "电视广播Ⅱ"}).json()
    assert only["members"] == []


def test_error_invalid_symbol_400():
    r = client.get("/api/quote/abc")
    assert r.status_code == 400
    assert r.json() == {"error": {"code": "INVALID_SYMBOL", "message": "股票代码应为 6 位数字"}}


@pytest.mark.parametrize("code", ["999999", "123456"])
def test_error_not_found_404(code):
    r = client.get(f"/api/quote/{code}")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "SYMBOL_NOT_FOUND"


def test_error_validation_422():
    r = client.get("/api/kline/600519", params={"period": "hourly"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_cors_allows_frontend_origin():
    r = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
