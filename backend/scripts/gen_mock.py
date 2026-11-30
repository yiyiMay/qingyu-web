"""生成 Mock 行情与传媒事件（可重复：固定随机种子）。

用法：在 backend/ 目录下运行  python scripts/gen_mock.py
输出：data/mock/kline/<code>.json 与 data/mock/events/<code>.json

规则：
- 每只股票 250 个交易日日 K，最后一根收盘价等于 stocks.json 里的 price
- 单日涨跌不超过所属板块涨跌幅限制；high ≥ max(open, close)，low ≤ min(open, close)
- 成交量单位为"手"（1 手 = 100 股）
- 交易日历：工作日并剔除 2026 年主要节假日（近似，仅供演示）
- 作品与事件均为虚构示例
"""
import json
import random
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.utils.symbols import classify  # noqa: E402

MOCK = ROOT / "data" / "mock"
N = 250
END = date(2026, 11, 27)
HOLIDAYS = {
    "2026-01-01", "2026-01-02",
    "2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19", "2026-02-20", "2026-02-23",
    "2026-04-06", "2026-05-01", "2026-05-04", "2026-05-05", "2026-06-19", "2026-09-25",
    "2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-07",
}

# 指定区间的额外日漂移（制造"上映前上涨、之后回落"的示例走势）
STORY = {
    "300251": [(186, 212, 0.017), (216, 230, -0.013)],
    "300413": [(212, 224, 0.012)],
}

# (序号, 类型, 标题[, 结束序号])；序号指 250 根日 K 中的位置
EVENTS = {
    "300251": [
        (140, "filing", "《潮汐之城》备案公示"),
        (180, "schedule", "《潮汐之城》定档"),
        (204, "window", "上映期（示例）", 214),
        (204, "release", "《潮汐之城》上映"),
        (210, "milestone", "累计票房破 10 亿"),
        (216, "notice", "股票交易异常波动公告"),
        (227, "report", "三季报"),
        (240, "streaming", "上线流媒体平台"),
    ],
    "300413": [
        (186, "release", "暑期综艺上新"),
        (212, "window", "播出期（示例）", 224),
        (212, "release", "S+ 剧集开播"),
        (224, "milestone", "剧集收官"),
        (227, "report", "三季报"),
    ],
    "300133": [(198, "release", "年代剧开播"), (227, "report", "三季报")],
    "002739": [(204, "release", "档期开启"), (227, "report", "三季报")],
}


def trading_days(n: int, end: date):
    out, d = [], end
    while len(out) < n:
        s = d.isoformat()
        if d.weekday() < 5 and s not in HOLIDAYS:
            out.append(s)
        d -= timedelta(days=1)
    return list(reversed(out))


def gen(stock: dict, days):
    code = stock["code"]
    market = classify(code)
    rnd = random.Random(int(code) * 7919 + 17)
    lim = market.limit_pct / 100 * 0.96
    vol = 0.026 if market.limit_pct >= 20 else 0.016
    story = STORY.get(code, [])

    raw, c = [], 100.0
    for i in range(N):
        dr = (rnd.random() - 0.5) * vol * 1.8
        for a, b, k in story:
            if a <= i <= b:
                dr += k
        dr = max(-lim, min(lim, dr))
        o = c * (1 + (rnd.random() - 0.5) * vol * 0.5)
        o = max(c * (1 - lim), min(c * (1 + lim), o))
        c = c * (1 + dr)
        h = max(o, c) * (1 + rnd.random() * vol * 0.4)
        l = min(o, c) * (1 - rnd.random() * vol * 0.4)
        h = min(h, raw[-1]["c"] * (1 + market.limit_pct / 100) if raw else h)
        l = max(l, raw[-1]["c"] * (1 - market.limit_pct / 100) if raw else l)
        v = 0.55 + rnd.random() * 0.9 + abs(dr) * 28
        raw.append({"o": o, "h": h, "l": l, "c": c, "v": v})

    k = stock["price"] / raw[-1]["c"]
    base_lots = stock["cap_yi"] * 1e8 / stock["price"] * stock["turnover"] / 100 / 100
    vk = base_lots / raw[-1]["v"]
    bars = []
    for t, x in zip(days, raw):
        o, cl = round(x["o"] * k, 2), round(x["c"] * k, 2)
        h = round(max(x["h"] * k, o, cl), 2)
        l = round(min(x["l"] * k, o, cl), 2)
        bars.append({"time": t, "open": o, "high": h, "low": l, "close": cl, "volume": int(x["v"] * vk)})
    bars[-1]["close"] = stock["price"]
    bars[-1]["high"] = max(bars[-1]["high"], stock["price"])
    bars[-1]["low"] = min(bars[-1]["low"], stock["price"])
    return bars


def main():
    stocks = json.loads((MOCK / "stocks.json").read_text(encoding="utf-8"))
    days = trading_days(N, END)
    (MOCK / "kline").mkdir(parents=True, exist_ok=True)
    (MOCK / "events").mkdir(parents=True, exist_ok=True)
    for s in stocks:
        bars = gen(s, days)
        (MOCK / "kline" / f"{s['code']}.json").write_text(
            json.dumps(bars, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        evs = EVENTS.get(s["code"])
        if evs is None:
            evs = [(227, "report", "三季报")]
        out = []
        for e in evs:
            item = {"date": days[e[0]], "type": e[1], "title": e[2], "source": "mock"}
            if len(e) > 3:
                item["end_date"] = days[e[3]]
            out.append(item)
        (MOCK / "events" / f"{s['code']}.json").write_text(
            json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"generated {len(stocks)} stocks × {N} bars, last day {days[-1]}")


if __name__ == "__main__":
    main()
