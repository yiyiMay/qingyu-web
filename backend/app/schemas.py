"""接口契约 v1.1 的数据结构（与 frontend/src/api/types.ts 一一对应）。"""
from typing import List, Literal, Optional

from pydantic import BaseModel

Exchange = Literal["SH", "SZ", "BJ"]
Period = Literal["daily", "weekly", "monthly"]
Adjust = Literal["qfq", "hfq", "none"]
EventType = Literal["filing", "schedule", "release", "milestone", "streaming", "notice", "report", "window"]


class Health(BaseModel):
    status: str
    source: str
    version: str


class SearchItem(BaseModel):
    code: str
    name: str
    exchange: Exchange
    board: str
    pinyin: str
    sw_l2: str


class Quote(BaseModel):
    code: str
    symbol: str
    name: str
    exchange: Exchange
    board: str
    limit_pct: int
    price: float
    change: float
    change_pct: float
    open: float
    high: float
    low: float
    prev_close: float
    volume: int  # 手
    amount: float  # 元
    turnover_rate: float  # %
    amplitude: float  # %
    pe_ttm: Optional[float]
    market_cap: float  # 元
    sw_l1: str
    sw_l2: str
    tags: List[str]
    status: Literal["trading", "closed", "suspended"]
    ts: str
    source: str


class Bar(BaseModel):
    time: str
    open: float
    high: float
    low: float
    close: float
    volume: int


class Event(BaseModel):
    date: str
    type: EventType
    title: str
    source: str
    end_date: Optional[str] = None


class KlineResp(BaseModel):
    code: str
    period: Period
    adjust: Adjust
    bars: List[Bar]
    events: List[Event] = []
    source: str


class SectorMember(BaseModel):
    code: str
    name: str
    sw_l2: str
    price: float
    change_pct: float
    market_cap: float


class CalendarWindow(BaseModel):
    name: str
    start: str  # MM-DD
    end: str  # MM-DD


class SectorResp(BaseModel):
    id: str
    name: str
    sub_industries: List[str]
    avg_change_pct: float
    members: List[SectorMember]
    calendar: List[CalendarWindow]
    source: str


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorBody(BaseModel):
    error: ErrorDetail
