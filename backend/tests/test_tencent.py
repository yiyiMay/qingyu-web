"""真实行情适配（腾讯行情）的解析测试：用存下来的真实返回，不联网。"""
import json

import pytest

from app.exceptions import ApiError
from app.services import tencent_provider as T
from app.services.mock_provider import MockProvider

QUOTE = ('v_sh601138="1~工业富联~601138~41.29~43.68~44.35~1326044~635930~690113~41.29~19~41.28~705~41.27~3723~41.26~634~41.25~527~'
         '41.30~1199~41.31~126~41.32~16~41.34~13~41.35~31~~20261204161456~-2.39~-5.47~44.77~41.10~41.29/1326044/5666750875~1326044~'
         '566675~0.67~15.41~~44.77~41.10~8.40~8193.63~8193.63~4.30~48.05~39.31~0.91~4223~42.73~15.22~23.22~~~2.41~566675.0875~509.1057~1233~   A~GP-A";\n')
KLINE = {"code": 0, "data": {"sh601138": {"qfqday": [["2026-12-03", "43.720", "43.680", "44.280", "43.360", "760949.000"],
                                                      ["2026-12-04", "44.350", "41.290", "44.770", "41.100", "1326044.000"]]}}}


@pytest.fixture
def provider(monkeypatch):
    T._cache._d.clear()
    T._down_until[0] = 0.0
    calls = []

    def fake_get(url, encoding):
        calls.append(url)
        if "qt.gtimg.cn" in url:
            return QUOTE if "sh601138" in url else 'v_pv_none_match="1";'
        if "fqkline" in url:
            return json.dumps(KLINE)
        if "smartbox" in url:
            return 'v_hint="sh~601138~\\u5de5\\u4e1a\\u5bcc\\u8054~gyfl~GP-A^hk~00700~\\u817e\\u8baf~tx~GP"'
        raise AssertionError(url)

    monkeypatch.setattr(T, "_get", fake_get)
    p = T.TencentProvider(MockProvider())
    p.calls = calls
    return p


def test_quote_fields_and_units(provider):
    q = provider.quote("601138")
    assert (q["name"], q["price"], q["prev_close"], q["change"], q["change_pct"]) == ("工业富联", 41.29, 43.68, -2.39, -5.47)
    assert (q["open"], q["high"], q["low"]) == (44.35, 44.77, 41.10)
    assert q["volume"] == 1326044 and q["amount"] == pytest.approx(5.6667e9, rel=1e-3)   # 手、元
    assert q["market_cap"] == pytest.approx(8.19363e11) and q["pe_ttm"] == 15.41       # 元
    assert (q["exchange"], q["board"], q["limit_pct"], q["source"]) == ("SH", "主板", 10, "tencent")
    assert q["ts"] == "2026-12-04T16:14:56+08:00" and q["status"] == "closed"


def test_quote_is_cached_and_unknown_code_is_404(provider):
    provider.quote("601138"); provider.quote("601138")
    assert len(provider.calls) == 1
    with pytest.raises(ApiError) as e:
        provider.quote("688999")
    assert e.value.status == 404


def test_kline_and_search(provider):
    k = provider.kline("601138", "daily", "qfq", 120)
    assert k["source"] == "tencent" and k["events"] == []
    assert k["bars"][-1] == {"time": "2026-12-04", "open": 44.35, "close": 41.29, "high": 44.77, "low": 41.1, "volume": 1326044}
    hits = provider.search("gyfl", 8)   # 港股那条被滤掉，只留 A 股
    assert [(h["code"], h["name"], h["exchange"]) for h in hits] == [("601138", "工业富联", "SH")]


def test_network_failure_falls_back_to_mock_for_covered_stocks(monkeypatch):
    T._cache._d.clear()

    def boom(url, encoding):
        raise T.UpstreamError("行情源暂时连不上")

    monkeypatch.setattr(T, "_get", boom)
    p = T.TencentProvider(MockProvider())
    assert p.quote("600519")["source"] == "mock"          # 模拟数据覆盖的 15 只：回退并写明来源
    assert p.sector("sw-media", None)["source"] == "mock" and p.indices()["source"] == "mock"
    assert p.search("茅台", 8)[0]["code"] == "600519"
    with pytest.raises(ApiError) as e:                     # 其余股票：如实报错，不编数据
        p.quote("601138")
    assert e.value.status == 502
