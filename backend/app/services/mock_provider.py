"""MockProvider：读取 data/mock/ 下的固定样本。行情为模拟数据，作品与事件为虚构示例。"""
import json
from typing import Dict, List, Optional

from ..config import MOCK_DIR
from ..exceptions import ApiError
from ..utils.symbols import classify
from .provider import CALENDAR, MEDIA_L2, DataProvider, aggregate


def _r(x: float, n: int = 2) -> float:
    return round(x + 0.0, n)


class MockProvider(DataProvider):
    name = "mock"

    def __init__(self):
        raw = json.loads((MOCK_DIR / "stocks.json").read_text(encoding="utf-8"))
        self.stocks: Dict[str, dict] = {s["code"]: s for s in raw}
        self._bars: Dict[str, List[dict]] = {}

    # ---------- helpers ----------
    def has(self, code: str) -> bool:
        return code in self.stocks

    def _require(self, code: str) -> dict:
        s = self.stocks.get(code)
        if s is None:
            raise ApiError(404, "SYMBOL_NOT_FOUND", f"未找到代码 {code}（不在演示覆盖范围）")
        return s

    def bars(self, code: str) -> List[dict]:
        if code not in self._bars:
            p = MOCK_DIR / "kline" / f"{code}.json"
            self._bars[code] = json.loads(p.read_text(encoding="utf-8"))
        return self._bars[code]

    def events(self, code: str) -> List[dict]:
        p = MOCK_DIR / "events" / f"{code}.json"
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else []

    def change_pct(self, code: str) -> float:
        b = self.bars(code)
        return _r((b[-1]["close"] / b[-2]["close"] - 1) * 100)

    # ---------- contract ----------
    def search(self, q: str, limit: int) -> List[dict]:
        raw = q.strip()
        ql = raw.lower()
        hits = []
        for s in self.stocks.values():
            if s["code"].startswith(ql):
                rank = 0
            elif s["pinyin"].startswith(ql):
                rank = 1
            elif raw in s["name"]:
                rank = 2
            else:
                continue
            m = classify(s["code"])
            hits.append((rank, s["code"], {
                "code": s["code"], "name": s["name"], "exchange": m.exchange,
                "board": m.board, "pinyin": s["pinyin"], "sw_l2": s["sw_l2"],
            }))
        hits.sort(key=lambda t: (t[0], t[1]))
        return [h[2] for h in hits[:limit]]

    def quote(self, code: str) -> dict:
        s = self._require(code)
        m = classify(code)
        b = self.bars(code)
        last, prev = b[-1], b[-2]
        change = last["close"] - prev["close"]
        return {
            "code": code, "symbol": f"{m.exchange}{code}", "name": s["name"],
            "exchange": m.exchange, "board": m.board, "limit_pct": m.limit_pct,
            "price": last["close"], "change": _r(change),
            "change_pct": _r(change / prev["close"] * 100),
            "open": last["open"], "high": last["high"], "low": last["low"],
            "prev_close": prev["close"], "volume": last["volume"],
            "amount": _r(last["volume"] * 100 * (last["open"] + last["close"]) / 2, 0),
            "turnover_rate": s["turnover"],
            "amplitude": _r((last["high"] - last["low"]) / prev["close"] * 100),
            "pe_ttm": s["pe_ttm"], "market_cap": s["cap_yi"] * 1e8,
            "sw_l1": s["sw_l1"], "sw_l2": s["sw_l2"], "tags": s["tags"],
            "status": "closed", "ts": f"{last['time']}T15:00:00+08:00", "source": self.name,
        }

    def kline(self, code: str, period: str, adjust: str, limit: int) -> dict:
        self._require(code)
        bars = aggregate(self.bars(code), period)[-limit:]
        events: List[dict] = []
        if period == "daily" and bars:
            start = bars[0]["time"]
            events = [e for e in self.events(code) if e["date"] >= start]
        return {"code": code, "period": period, "adjust": adjust, "bars": bars,
                "events": events, "source": self.name}

    def sector(self, sector_id: str, l2: Optional[str]) -> dict:
        if sector_id != "sw-media":
            raise ApiError(404, "SECTOR_NOT_FOUND", f"未知板块 {sector_id}")
        all_media = [s for s in self.stocks.values() if s["sw_l1"] == "传媒"]
        avg = sum(self.change_pct(s["code"]) for s in all_media) / len(all_media)
        members = [s for s in all_media if not l2 or s["sw_l2"] == l2]
        out = [{
            "code": s["code"], "name": s["name"], "sw_l2": s["sw_l2"],
            "price": self.bars(s["code"])[-1]["close"],
            "change_pct": self.change_pct(s["code"]), "market_cap": s["cap_yi"] * 1e8,
        } for s in members]
        out.sort(key=lambda x: -x["change_pct"])
        return {"id": sector_id, "name": "传媒", "sub_industries": MEDIA_L2,
                "avg_change_pct": _r(avg), "members": out, "calendar": CALENDAR,
                "source": self.name}

    def indices(self) -> dict:
        """四个大盘指数（示意数据，和首页设计稿一致）。"""
        return {"items": [
            {"name": "上证指数", "value": 3412.56, "change_pct": 0.42},
            {"name": "深证成指", "value": 10986.21, "change_pct": -0.18},
            {"name": "创业板指", "value": 2231.07, "change_pct": 0.77},
            {"name": "沪深 300", "value": 4028.33, "change_pct": 0.25},
        ], "ts": "2026-12-04 15:00", "source": self.name}
