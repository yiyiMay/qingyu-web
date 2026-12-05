"""AkshareProvider（可选，M5）：通过 AKShare 获取 A 股日 K 与快照。

启用方式：
    pip install -r requirements-akshare.txt
    DATA_SOURCE=akshare uvicorn app.main:app --port 8000

说明：
- AKShare 依赖第三方公开网页接口，可能变慢或变动；任何异常都转为 UpstreamError，
  并对 Mock 覆盖范围内的股票自动回退到 Mock（响应的 source 字段会写明 "mock"）。
- 传媒事件与板块数据暂时仍来自 Mock。
"""
from datetime import date, timedelta
from typing import List, Optional

from ..exceptions import ApiError, UpstreamError
from ..utils.symbols import classify
from .cache import TTLCache
from .mock_provider import MockProvider
from .provider import DataProvider, aggregate

_cache = TTLCache()


class AkshareProvider(DataProvider):
    name = "akshare"

    def __init__(self, fallback: MockProvider):
        self.mock = fallback
        self.stocks = fallback.stocks
        try:
            import akshare  # noqa: F401
            self.ok = True
        except Exception:  # 未安装时整体回退 Mock
            self.ok = False

    def _daily(self, code: str, adjust: str) -> List[dict]:
        import akshare as ak

        def fetch():
            end = date.today()
            start = end - timedelta(days=800)
            df = ak.stock_zh_a_hist(symbol=code, period="daily", start_date=start.strftime("%Y%m%d"),
                                    end_date=end.strftime("%Y%m%d"), adjust="" if adjust == "none" else adjust)
            if df is None or df.empty:
                raise ApiError(404, "SYMBOL_NOT_FOUND", f"未找到代码 {code}")
            return [{
                "time": str(r["日期"])[:10], "open": float(r["开盘"]), "high": float(r["最高"]),
                "low": float(r["最低"]), "close": float(r["收盘"]), "volume": int(r["成交量"]),
                "amount": float(r["成交额"]), "turnover": float(r.get("换手率", 0) or 0),
            } for _, r in df.iterrows()]

        return _cache.get_or_set(f"d:{code}:{adjust}", 600, fetch)

    def _with_fallback(self, code: str, real, fake):
        if not self.ok:
            return fake()
        try:
            return real()
        except ApiError:
            raise
        except Exception:
            if self.mock.has(code):
                return fake()
            raise UpstreamError()

    def search(self, q: str, limit: int) -> List[dict]:
        return self.mock.search(q, limit)

    def quote(self, code: str) -> dict:
        def real():
            b = self._daily(code, "qfq")
            last, prev = b[-1], b[-2]
            m = classify(code)
            meta = self.mock.stocks.get(code, {})
            ch = last["close"] - prev["close"]
            return {
                "code": code, "symbol": f"{m.exchange}{code}", "name": meta.get("name", code),
                "exchange": m.exchange, "board": m.board, "limit_pct": m.limit_pct,
                "price": last["close"], "change": round(ch, 2), "change_pct": round(ch / prev["close"] * 100, 2),
                "open": last["open"], "high": last["high"], "low": last["low"], "prev_close": prev["close"],
                "volume": last["volume"], "amount": last["amount"], "turnover_rate": last["turnover"],
                "amplitude": round((last["high"] - last["low"]) / prev["close"] * 100, 2),
                "pe_ttm": meta.get("pe_ttm"), "market_cap": meta.get("cap_yi", 0) * 1e8,
                "sw_l1": meta.get("sw_l1", ""), "sw_l2": meta.get("sw_l2", ""), "tags": meta.get("tags", []),
                "status": "closed", "ts": f"{last['time']}T15:00:00+08:00", "source": self.name,
            }
        return self._with_fallback(code, real, lambda: self.mock.quote(code))

    def kline(self, code: str, period: str, adjust: str, limit: int) -> dict:
        def real():
            bars = [{k: b[k] for k in ("time", "open", "high", "low", "close", "volume")}
                    for b in self._daily(code, adjust)]
            bars = aggregate(bars, period)[-limit:]
            ev = [e for e in self.mock.events(code) if period == "daily" and bars and e["date"] >= bars[0]["time"]]
            return {"code": code, "period": period, "adjust": adjust, "bars": bars, "events": ev, "source": self.name}
        return self._with_fallback(code, real, lambda: self.mock.kline(code, period, adjust, limit))

    def sector(self, sector_id: str, l2: Optional[str]) -> dict:
        return self.mock.sector(sector_id, l2)

    def indices(self) -> dict:
        return self.mock.indices()
