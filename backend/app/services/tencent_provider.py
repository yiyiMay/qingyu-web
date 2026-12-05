"""TencentProvider：真实行情，来自腾讯行情的公开接口（不用登录，对所有 A 股代码有效）。

- 快照   https://qt.gtimg.cn/q=sh600519        一次可以带多个代码
- K 线   https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600519,day,,,120,qfq
- 联想   https://smartbox.gtimg.cn/s3/?v=2&q=gzmt&t=all

只在页面请求时才去取，结果在内存里缓存一小段时间，没有后台轮询。
取不到时：模拟数据覆盖的 15 只回退到 Mock（source 字段写明 mock），其余返回 502。
申万行业、题材标签腾讯接口里没有：15 只沿用 Mock 里的，对应表里的传媒公司标为「传媒」，其余留空。
"""
import json
import socket
import ssl
import time
from typing import Dict, List, Optional
from urllib.error import HTTPError, URLError
from urllib.parse import quote as urlquote
from urllib.request import Request, urlopen

from ..config import APP_VERSION
from ..exceptions import ApiError, UpstreamError
from ..utils.symbols import classify
from .cache import TTLCache
from .mock_provider import MockProvider
from .provider import MEDIA_L2, CALENDAR, DataProvider

UA = "qingyu-course-project/%s (python-urllib)" % APP_VERSION
TIMEOUT = 5
PAUSE_AFTER_FAILURE = 30  # 连不上时先停半分钟，这期间直接用 Mock，避免每个请求都等超时
INDEX_SYMBOLS = [("sh000001", "上证指数"), ("sz399001", "深证成指"), ("sz399006", "创业板指"), ("sh000300", "沪深 300")]
_KLINE_PERIOD = {"daily": "day", "weekly": "week", "monthly": "month"}

_cache = TTLCache()
_ctx = None
_down_until = [0.0]


def _get(url: str, encoding: str) -> str:
    global _ctx
    if time.time() < _down_until[0]:
        raise UpstreamError("行情源暂时连不上")
    if _ctx is None:
        try:
            import certifi
            _ctx = ssl.create_default_context(cafile=certifi.where())
        except Exception:  # noqa: BLE001
            _ctx = ssl.create_default_context()
    for attempt in (1, 2):  # 偶尔丢一次请求很常见，重试一次再判定连不上
        try:
            with urlopen(Request(url, headers={"User-Agent": UA}), timeout=TIMEOUT, context=_ctx) as resp:
                return resp.read().decode(encoding, "replace")
        except (HTTPError, URLError, socket.timeout, ssl.SSLError, OSError):
            if attempt == 1:
                time.sleep(0.3)
    _down_until[0] = time.time() + PAUSE_AFTER_FAILURE
    raise UpstreamError("行情源暂时连不上")


def symbol_of(code: str) -> str:
    m = classify(code)
    if m is None:
        raise ApiError(404, "SYMBOL_NOT_FOUND", "%s 不是 A 股股票代码" % code)
    return m.exchange.lower() + code


def _f(x: str) -> float:
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def _name(x: str) -> str:
    """腾讯会给三个字的名称补空格（"五 粮 液"），显示时去掉。"""
    return x.replace(" ", "").replace("\u3000", "")


def parse_quotes(text: str) -> Dict[str, List[str]]:
    """把 v_sh600519="1~贵州茅台~600519~..."; 这样的返回拆成 {sh600519: [字段…]}。"""
    out = {}
    for line in text.split(";"):
        line = line.strip()
        if not line.startswith("v_") or '="' not in line:
            continue
        key, val = line[2:].split('="', 1)
        fields = val.rstrip('"').split("~")
        if len(fields) > 45:
            out[key] = fields
    return out


def parse_hint(text: str) -> List[dict]:
    """联想接口：v_hint="sh~601138~\\u5de5\\u4e1a\\u5bcc\\u8054~gyfl~GP-A^sz~…"，只留 A 股股票。"""
    if '="' not in text:
        return []
    body = text.split('="', 1)[1].rsplit('"', 1)[0]
    out = []
    for row in body.split("^"):
        p = row.split("~")
        if len(p) < 5 or p[0] not in ("sh", "sz", "bj") or not p[4].startswith("GP-A") or classify(p[1]) is None:
            continue
        try:
            name = json.loads('"%s"' % p[2])
        except ValueError:
            name = p[2]
        out.append({"code": p[1], "name": name, "pinyin": p[3]})
    return out


class TencentProvider(DataProvider):
    name = "tencent"

    def __init__(self, fallback: MockProvider):
        self.mock = fallback
        self.stocks = fallback.stocks  # 场外信息模块用它查名称和行业

    # ---------- 取数 ----------
    def _fields(self, symbols: List[str]) -> Dict[str, List[str]]:
        key = "q:" + ",".join(symbols)
        return _cache.get_or_set(key, 30, lambda: parse_quotes(_get("https://qt.gtimg.cn/q=" + ",".join(symbols), "gbk")))

    def _meta(self, code: str) -> dict:
        meta = self.mock.stocks.get(code)
        if meta:
            return {"sw_l1": meta["sw_l1"], "sw_l2": meta["sw_l2"], "tags": meta["tags"]}
        try:
            from ..intel import media
            if media.entry(code):
                return {"sw_l1": "传媒", "sw_l2": "", "tags": []}
        except Exception:  # noqa: BLE001
            pass
        return {"sw_l1": "", "sw_l2": "", "tags": []}

    def _quote_from(self, code: str, f: List[str]) -> dict:
        m = classify(code)
        price, prev = _f(f[3]), _f(f[4])
        ts = f[30] if len(f[30]) >= 14 else time.strftime("%Y%m%d150000")
        suspended = _f(f[5]) == 0 and _f(f[6]) == 0
        if suspended:  # 停牌：没有今天的开盘和成交，价格按昨收显示
            price = price or prev
        now = time.gmtime(time.time() + 8 * 3600)
        today = time.strftime("%Y%m%d", now)
        hhmm = now.tm_hour * 100 + now.tm_min
        trading = ts[:8] == today and now.tm_wday < 5 and (930 <= hhmm <= 1130 or 1300 <= hhmm < 1500)
        pe = _f(f[39])
        meta = self._meta(code)
        return {
            "code": code, "symbol": "%s%s" % (m.exchange, code), "name": _name(f[1]),
            "exchange": m.exchange, "board": m.board, "limit_pct": m.limit_pct,
            "price": price, "change": _f(f[31]), "change_pct": _f(f[32]),
            "open": _f(f[5]) or price, "high": _f(f[33]) or price, "low": _f(f[34]) or price, "prev_close": prev,
            "volume": int(_f(f[6])), "amount": _f(f[37]) * 1e4,
            "turnover_rate": _f(f[38]), "amplitude": _f(f[43]),
            "pe_ttm": pe if pe > 0 else None, "market_cap": _f(f[45]) * 1e8,
            "sw_l1": meta["sw_l1"], "sw_l2": meta["sw_l2"], "tags": meta["tags"],
            "status": "suspended" if suspended else "trading" if trading else "closed",
            "ts": "%s-%s-%sT%s:%s:%s+08:00" % (ts[:4], ts[4:6], ts[6:8], ts[8:10], ts[10:12], ts[12:14]),
            "source": self.name,
        }

    def _try(self, code: Optional[str], real, fake):
        """先取真实的；网络失败时，Mock 覆盖的回退到 Mock，其余报 502。"""
        try:
            return real()
        except UpstreamError:
            if code is None or self.mock.has(code):
                return fake()
            raise

    # ---------- 契约 ----------
    def search(self, q: str, limit: int) -> List[dict]:
        def real():
            url = "https://smartbox.gtimg.cn/s3/?v=2&t=all&c=1&q=" + urlquote(q.strip())
            hits = _cache.get_or_set("s:" + q.strip().lower(), 300, lambda: parse_hint(_get(url, "utf-8")))
            out = []
            for h in hits[:limit]:
                m = classify(h["code"])
                out.append({"code": h["code"], "name": h["name"], "exchange": m.exchange, "board": m.board,
                            "pinyin": h["pinyin"], "sw_l2": self._meta(h["code"])["sw_l2"]})
            return out
        return self._try(None, real, lambda: self.mock.search(q, limit))

    def quote(self, code: str) -> dict:
        def real():
            sym = symbol_of(code)
            f = self._fields([sym]).get(sym)
            if not f or not f[1].strip():
                raise ApiError(404, "SYMBOL_NOT_FOUND", "没有查到 %s 的行情（可能已退市，或代码不存在）" % code)
            return self._quote_from(code, f)
        return self._try(code, real, lambda: self.mock.quote(code))

    def kline(self, code: str, period: str, adjust: str, limit: int) -> dict:
        def real():
            sym = symbol_of(code)
            p = _KLINE_PERIOD[period]
            fq = "" if adjust == "none" else adjust
            url = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=%s,%s,,,%d,%s" % (sym, p, limit, fq)

            def fetch():
                data = (json.loads(_get(url, "utf-8")).get("data") or {}).get(sym) or {}
                rows = data.get(fq + p) or data.get(p) or []
                return [{"time": r[0], "open": _f(r[1]), "close": _f(r[2]), "high": _f(r[3]), "low": _f(r[4]),
                         "volume": int(_f(r[5]))} for r in rows if len(r) >= 6]
            bars = _cache.get_or_set("k:%s:%s:%s:%d" % (sym, p, fq, limit), 600, fetch)
            if not bars:
                raise ApiError(404, "SYMBOL_NOT_FOUND", "没有查到 %s 的 K 线" % code)
            # Mock 里的作品事件是虚构的，日期对不上真实 K 线，这里不带
            return {"code": code, "period": period, "adjust": adjust, "bars": bars[-limit:], "events": [], "source": self.name}
        return self._try(code, real, lambda: self.mock.kline(code, period, adjust, limit))

    def sector(self, sector_id: str, l2: Optional[str]) -> dict:
        base = self.mock.sector(sector_id, None)  # 成分名单仍是示例的 9 只；价格和涨跌换成真实的

        def real():
            fields = self._fields([symbol_of(m["code"]) for m in base["members"]])
            members = []
            for m in base["members"]:
                f = fields.get(symbol_of(m["code"]))
                if not f:
                    continue
                members.append({"code": m["code"], "name": _name(f[1]), "sw_l2": m["sw_l2"], "price": _f(f[3]),
                                "change_pct": _f(f[32]), "market_cap": _f(f[45]) * 1e8})
            if not members:
                raise UpstreamError()
            avg = sum(x["change_pct"] for x in members) / len(members)
            members.sort(key=lambda x: -x["change_pct"])
            return {"id": sector_id, "name": "传媒", "sub_industries": MEDIA_L2, "avg_change_pct": round(avg, 2),
                    "members": [x for x in members if not l2 or x["sw_l2"] == l2], "calendar": CALENDAR,
                    "source": self.name}
        return self._try(None, real, lambda: self.mock.sector(sector_id, l2))

    def indices(self) -> dict:
        def real():
            fields = self._fields([s for s, _ in INDEX_SYMBOLS])
            items = []
            for sym, label in INDEX_SYMBOLS:
                f = fields.get(sym)
                if not f:
                    raise UpstreamError()
                items.append({"name": label, "value": _f(f[3]), "change_pct": _f(f[32])})
            ts = fields[INDEX_SYMBOLS[0][0]][30]
            return {"items": items, "ts": "%s-%s-%s %s:%s" % (ts[:4], ts[4:6], ts[6:8], ts[8:10], ts[10:12]), "source": self.name}
        return self._try(None, real, self.mock.indices)

    def bench_bars(self, limit: int) -> List[dict]:
        def fetch():
            url = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000300,day,,,%d,qfq" % limit
            data = (json.loads(_get(url, "utf-8")).get("data") or {}).get("sh000300") or {}
            return [{"time": r[0], "close": _f(r[2])} for r in (data.get("qfqday") or data.get("day") or []) if len(r) >= 3]
        try:
            return _cache.get_or_set("bench:%d" % limit, 600, fetch)
        except UpstreamError:
            return []
