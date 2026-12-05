"""DataProvider 抽象：前端只认接口契约，不关心数据来自 Mock 还是 AKShare。"""
from abc import ABC, abstractmethod
from datetime import datetime
from typing import Dict, List, Optional

from ..config import DATA_SOURCE

# 档期窗口：行业惯例的近似边界（春节档每年随农历变动）
CALENDAR = [
    {"name": "元旦档", "start": "12-30", "end": "01-03"},
    {"name": "春节档", "start": "02-15", "end": "02-23"},
    {"name": "清明档", "start": "04-04", "end": "04-06"},
    {"name": "五一档", "start": "05-01", "end": "05-05"},
    {"name": "暑期档", "start": "06-01", "end": "08-31"},
    {"name": "国庆档", "start": "10-01", "end": "10-07"},
    {"name": "贺岁档", "start": "11-15", "end": "12-31"},
]
MEDIA_L2 = ["影视院线", "数字媒体", "游戏Ⅱ", "广告营销", "出版", "电视广播Ⅱ"]


class DataProvider(ABC):
    name = "base"

    @abstractmethod
    def search(self, q: str, limit: int) -> List[dict]: ...

    @abstractmethod
    def quote(self, code: str) -> dict: ...

    @abstractmethod
    def kline(self, code: str, period: str, adjust: str, limit: int) -> dict: ...

    @abstractmethod
    def sector(self, sector_id: str, l2: Optional[str]) -> dict: ...

    def indices(self) -> dict:
        raise NotImplementedError

    def bench_bars(self, limit: int) -> List[dict]:
        """沪深 300 的日 K（[{time, close}]）；没有就返回空列表。"""
        return []


def aggregate(bars: List[dict], period: str) -> List[dict]:
    """把日 K 聚合成周 K（ISO 周）或月 K（自然月），time 取该周期最后一个交易日。"""
    if period == "daily":
        return bars
    groups: Dict[tuple, List[dict]] = {}
    order: List[tuple] = []
    for b in bars:
        d = datetime.strptime(b["time"], "%Y-%m-%d").date()
        key = d.isocalendar()[:2] if period == "weekly" else (d.year, d.month)
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(b)
    out = []
    for k in order:
        g = groups[k]
        out.append({
            "time": g[-1]["time"], "open": g[0]["open"], "close": g[-1]["close"],
            "high": max(x["high"] for x in g), "low": min(x["low"] for x in g),
            "volume": sum(x["volume"] for x in g),
        })
    return out


_provider: Optional[DataProvider] = None


def get_provider() -> DataProvider:
    global _provider
    if _provider is None:
        from .mock_provider import MockProvider
        mock = MockProvider()
        if DATA_SOURCE == "akshare":
            from .akshare_provider import AkshareProvider
            _provider = AkshareProvider(fallback=mock)
        elif DATA_SOURCE == "mock":
            _provider = mock
        else:  # 默认：真实行情，取不到时回退 Mock
            from .tencent_provider import TencentProvider
            _provider = TencentProvider(fallback=mock)
    return _provider
