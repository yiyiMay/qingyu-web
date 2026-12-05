"""档期和股价：今年每个档期前后，传媒板块里影视院线公司的平均涨跌，以及同期的沪深 300。

算法（对每个档期）：
    起点 = 档期开始前最后一个交易日的收盘价
    终点 = 档期结束当天或之后第一个交易日的收盘价；档期还没结束就用最新收盘价
    涨跌 = 终点 / 起点 - 1

哪些公司算"和档期直接相关"（平均只算它们）：
    申万二级行业是「影视院线」的；或者不是影视院线，但在 media_works.json 里登记了电影作品的。
    档期是电影集中上映的时间段，票房会直接变成这些公司的收入（出品方分账、院线卖票）。
其余成分股（数字媒体、游戏、广告、出版）的收入不直接来自票房，不计入平均，
但每个档期里它们各自的涨跌也一并返回，页面上可以展开对照。
样本只有示例成分里的几只、一年的数据，只能看个大概，不能当规律。
"""
from datetime import date, datetime, timedelta
from typing import List, Optional

from ..exceptions import ApiError
from .provider import CALENDAR

CINEMA_L2 = "影视院线"


def _why(m: dict) -> str:
    """这只股票为什么算和档期直接相关；不算返回空串。"""
    if m["sw_l2"] == CINEMA_L2:
        return "影视院线"
    try:
        from ..intel import media
        films = [w["title"] for w in media.works_of(m["code"]) if "电影" in w.get("type", "")]
    except Exception:  # noqa: BLE001
        films = []
    return "有电影作品《%s》" % films[0] if films else ""


def _occurrence(w: dict, today: date):
    """这个档期离今天最近、而且已经开始的那一次；还没开始过就返回今年这一次。"""
    sm, sd = [int(x) for x in w["start"].split("-")]
    em, ed = [int(x) for x in w["end"].split("-")]
    cross = (sm, sd) > (em, ed)
    for y in (today.year, today.year - 1):
        start = date(y, sm, sd)
        end = date(y + 1 if cross else y, em, ed)
        if start <= today:
            return start, end
    return date(today.year, sm, sd), date(today.year + 1 if cross else today.year, em, ed)


def _next_start(w: dict, today: date) -> date:
    sm, sd = [int(x) for x in w["start"].split("-")]
    d = date(today.year, sm, sd)
    return d if d > today else date(today.year + 1, sm, sd)


def _ends(bars: List[dict], start: date, end: date, today: date):
    """算涨跌用到的两根 K 线：(档期开始前最后一个交易日, 档期结束当天或之后第一个交易日)。算不了返回 None。"""
    s, e = start.isoformat(), end.isoformat()
    before = [b for b in bars if b["time"] < s]
    if not before:
        return None
    after = [b for b in bars if b["time"] >= e]
    last = after[0] if (after and end <= today) else bars[-1]
    if last["time"] < s:  # 档期开始后还没有交易日
        return None
    return before[-1], last


def _change(bars: List[dict], start: date, end: date, today: date) -> Optional[float]:
    pair = _ends(bars, start, end, today)
    return None if pair is None else (pair[1]["close"] / pair[0]["close"] - 1) * 100


def window_stats(provider, sector_id: str, today: Optional[date] = None) -> dict:
    if sector_id != "sw-media":
        raise ApiError(404, "SECTOR_NOT_FOUND", "未知板块 %s" % sector_id)
    today = today or (datetime.utcnow() + timedelta(hours=8)).date()
    sec = provider.sector(sector_id, None)
    why = {m["code"]: _why(m) for m in sec["members"]}
    cinema = [m for m in sec["members"] if why[m["code"]]]
    bars = {}
    for m in sec["members"]:
        try:
            k = provider.kline(m["code"], "daily", "qfq", 300)
        except ApiError:
            continue
        if k["source"] == sec["source"]:  # 真实行情时不混入回退的模拟 K 线
            bars[m["code"]] = k["bars"]
    try:
        bench = provider.bench_bars(300)
    except ApiError:
        bench = []

    rows, active = [], None
    for w in CALENDAR:
        start, end = _occurrence(w, today)
        status = "upcoming" if start > today else "ongoing" if end >= today else "done"
        detail = []
        if status != "upcoming":
            for m in sec["members"]:
                v = _change(bars[m["code"]], start, end, today) if m["code"] in bars else None
                if v is not None:
                    detail.append({"code": m["code"], "name": m["name"], "sw_l2": m["sw_l2"],
                                   "counted": bool(why[m["code"]]), "pct": round(v, 2)})
            detail.sort(key=lambda d: (not d["counted"], -d["pct"]))
        vals = [d["pct"] for d in detail if d["counted"]]
        sector_pct = round(sum(vals) / len(vals), 2) if vals else None
        bench_pct = _change(bench, start, end, today) if (bench and status != "upcoming") else None
        bench_pct = round(bench_pct, 2) if bench_pct is not None else None
        if status == "ongoing":
            active = w["name"]
        # 实际取的是哪两天的收盘价（优先看沪深 300 的交易日，没有就看第一只成分股的）
        ref = bench or next(iter(bars.values()), [])
        pair = _ends(ref, start, end, today) if (ref and status != "upcoming") else None
        rows.append({"name": w["name"], "start": start.isoformat(), "end": end.isoformat(), "status": status,
                     "from_date": pair[0]["time"] if pair else None, "to_date": pair[1]["time"] if pair else None,
                     "sector_pct": sector_pct, "bench_pct": bench_pct, "n": len(vals), "detail": detail,
                     "excess": round(sector_pct - bench_pct, 2) if (sector_pct is not None and bench_pct is not None) else None})
    rows.sort(key=lambda r: r["start"])
    nxt = min(CALENDAR, key=lambda w: _next_start(w, today))
    nstart = _next_start(nxt, today)
    return {
        "id": sector_id, "today": today.isoformat(), "active": active,
        "next": {"name": nxt["name"], "start": nstart.isoformat(), "days": (nstart - today).days},
        "cinema": [{"code": m["code"], "name": m["name"], "change_pct": m["change_pct"], "why": why[m["code"]]} for m in cinema],
        "windows": rows, "source": sec["source"],
    }
