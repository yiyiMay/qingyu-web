"""一次「更新资讯」的完整流程，以及查询时的相似合并、热度计算和板块汇总。"""
import json
import math
import re
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path

from ..exceptions import ApiError
from ..utils.symbols import classify
from . import cleaner, media, store
from .adapters import ARTICLE, KIND_LABEL, NEWS, NOTICE, REPORT, FetchError, article_region, http_get

SAMPLE_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "intel_samples"
REQUEST_GAP = 0.35      # 两次请求之间停一下，别打太快
MIN_INTERVAL = 8        # 同一只股票两次更新至少隔几秒
MAX_CARDS = 12          # 传媒频道热点资讯最多出几张卡片（一行 4 张，3 行）
NOT_CINEMA = re.compile(r"游戏|手游|版号|GTA")   # "预售""上映"也会出现在游戏新闻里，排除掉
PER_COMPANY = 2         # 每家公司除了作品卡片，最多再出几张"公司动态"卡片，免得一家占满
CALENDAR_WORDS = re.compile(r"档期|春节档|暑期档|国庆档|贺岁档|元旦档|五一档|清明档|票房|定档|撤档|预售|上映|排片")
NEWS_LIMIT = 20         # 每次取最新多少条新闻标题
DETAIL_NORMAL = 6       # 普通股票：最新几条新闻去读正文
DETAIL_MEDIA = 12       # 传媒股票：多读几篇，用来在正文里找作品名
SIMILAR = 0.5           # 三天内标题相似度超过这个值，算同一件事
SIMILAR_SAME_DAY = 0.3  # 同一天发布的，门槛放低一些
FLAG_LABEL = {"weak": "弱相关，已剔除", "ad": "广告，已剔除", "short": "标题太短，已剔除"}
ROUTINE_NOTICE = re.compile(r"法律意见书|提示性公告|核查意见|独立董事|会议资料|投资者关系活动")

_guard = threading.Lock()
_last_run = {}


def now_cn():
    return datetime.utcnow() + timedelta(hours=8)


def parse_query(query):
    """把输入拆成 (subject, code, keyword)。6 位代码（可带 SH/SZ 前后缀）算股票，其余算关键词。"""
    q = (query or "").strip()
    if not q or len(q) > 30:
        raise ApiError(422, "VALIDATION_ERROR", "参数 query 不合法：长度应为 1–30")
    if re.match(r"^(?:[A-Za-z]{2})?\d{6}(?:\.[A-Za-z]{2})?$", q):
        code = cleaner.norm_code(q)
        if classify(code) is None:
            raise ApiError(404, "SYMBOL_NOT_FOUND", "%s 不是 A 股股票代码" % code)
        return code, code, ""
    return "kw:" + q, "", q


def _mock_stocks():
    try:
        from ..services.provider import get_provider
        p = get_provider()
        return getattr(p, "stocks", None) or getattr(getattr(p, "fallback", None), "stocks", None) or {}
    except Exception:  # noqa: BLE001
        return {}


def stock_name(code):
    s = _mock_stocks().get(code)
    return store.get_name(code) or (s or {}).get("name") or media.entry(code).get("name", "")


def is_media(code):
    s = _mock_stocks().get(code)
    return bool(code) and ((s or {}).get("sw_l1") == "传媒" or bool(media.entry(code)))


def resolve_keyword(kw):
    """关键词对得上哪些股票：公司名里包含它，或者它是某家传媒公司的作品。最多返回 3 个。"""
    out, seen = [], set()
    names = {}  # {代码: [可能的名称…]}：模拟数据里的、抓公告时拿到的、对应表里的（含曾用名）
    for src in ({c: s.get("name", "") for c, s in _mock_stocks().items()}, store.known_names(), media.names()):
        for code, name in src.items():
            names.setdefault(code, [])
            names[code] += [n for n in name.split() if n and n not in names[code]]
    for code, alts in sorted(names.items()):
        if code not in seen and any(kw in n or n in kw for n in alts):
            seen.add(code)
            out.append({"code": code, "name": stock_name(code) or alts[0], "via": "name", "work": ""})
    for code, work in media.owners_of(kw):
        if code not in seen:
            seen.add(code)
            out.append({"code": code, "name": stock_name(code), "via": "work", "work": work})
    return out[:3]


def _sample_index():
    try:
        return json.loads((SAMPLE_DIR / "index.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {}


def sample_code():
    return _sample_index().get("code", "")


def _offline_transport(source, keyword, url, params, referer):
    name = (_sample_index().get("files") or {}).get("%s|%s" % (source, keyword))
    if not name:
        raise FetchError("离线样本里没有这一条")
    return (SAMPLE_DIR / name).read_text(encoding="utf-8")


# --------------------------------------------------------------------------- 抓取
def _prepare(raw, code, name, at):
    """把适配器给的一条原始记录清洗成可入库的一行；标题为空返回 None。"""
    # 只有公告标题带「公司名:」前缀需要去掉；新闻标题里的公司名是内容的一部分
    title = cleaner.clean_title(raw.get("raw_title", ""), name if raw["kind"] == "notice" else "")
    if not title:
        return None
    content = cleaner.clean_text(raw.get("raw_content", ""))
    published = cleaner.norm_time(raw.get("published_at", "")) or at[:16]
    if raw["kind"] == "news":
        flag, rel = cleaner.judge(title, content, [code, name])
    else:
        flag = ""
        rel = 55 if (raw["kind"] == "notice" and ROUTINE_NOTICE.search(title)) else 88
    work = media.find_work(code, title + " " + content)
    if work and not flag and rel < 60:
        rel = 60  # 没提公司名但提到了公司的作品：算相关
    return {
        "kind": raw["kind"], "source": raw["source"], "media": raw.get("media", ""),
        "raw_title": raw.get("raw_title", ""), "raw_content": raw.get("raw_content", ""),
        "title": title, "clean_content": content, "url": raw.get("url", ""),
        "published_at": published, "fetched_at": at, "matched": code, "work": work,
        "flag": flag, "relevance": rel, "image": raw.get("image", ""),
        "content_hash": cleaner.fingerprint(code, raw["kind"], title, published),
    }


def refresh_stock(code, offline=False):
    """一只股票：公告 → 研报摘要 → 新闻列表 → 新出现的新闻去读正文 → 清洗 → 去重入库。"""
    with _guard:
        wait = MIN_INTERVAL - (time.time() - _last_run.get(code, 0))
        if wait > 0 and not offline:
            raise ApiError(429, "TOO_FREQUENT", "刚更新过，%d 秒后再试" % math.ceil(wait))
        _last_run[code] = time.time()

    transport = _offline_transport if offline else http_get
    started = time.time()
    at = now_cn().strftime("%Y-%m-%d %H:%M:%S")
    state = {"name": stock_name(code), "first": True}
    sources, total = [], {"fetched": 0, "inserted": 0, "skipped": 0}

    def call(adapter, keyword, limit):
        if not state["first"] and not offline:
            time.sleep(REQUEST_GAP)
        state["first"] = False
        return adapter.fetch(keyword, limit, transport)

    def save(rec, items):
        rows = [r for r in (_prepare(x, code, state["name"], at) for x in items) if r]
        ins, skip = store.insert_items(code, rows)
        rec.update(fetched=len(items), inserted=ins, skipped=skip + (len(items) - len(rows)))
        for k in total:
            total[k] += rec[k]

    def step(adapter, limit, enrich=None):
        rec = {"source": adapter.source, "label": adapter.label, "ok": True,
               "fetched": 0, "inserted": 0, "skipped": 0, "error": "", "detail": 0, "detail_failed": 0}
        sources.append(rec)
        try:
            items, found = call(adapter, code, limit)
        except FetchError as e:
            rec["ok"], rec["error"] = False, str(e)
            return
        if found and found != state["name"]:
            state["name"] = found
            store.save_name(code, found)
        if enrich:
            enrich(rec, items)
        save(rec, items)

    def read_bodies(rec, items):
        """只给库里还没有的新闻读正文，而且只读最新的几条。连点两次时第二次不会再读。"""
        pending = []
        for it in items:
            title = cleaner.clean_title(it.get("raw_title", ""))
            h = cleaner.fingerprint(code, "news", title, cleaner.norm_time(it.get("published_at", "")) or at[:16])
            pending.append((h, it))
        have = store.existing_hashes(h for h, _ in pending)
        quota = DETAIL_MEDIA if is_media(code) else DETAIL_NORMAL
        for h, it in pending:
            if quota <= 0:
                break
            if h in have or not it.get("detail_url"):
                continue
            quota -= 1
            try:
                got, _ = call(ARTICLE, it["detail_url"], 1)
                it["raw_content"] = got[0]["raw_content"]
                it["image"] = got[0].get("image", "")
                it["media"] = it["media"] or got[0]["media"]
                rec["detail"] += 1
            except FetchError:
                rec["detail_failed"] += 1

    step(NOTICE, 15)   # 公告放第一个：顺带能拿到股票名称
    step(REPORT, 10)
    step(NEWS, NEWS_LIMIT, read_bodies)

    seconds = round(time.time() - started, 1)
    store.add_log(code, at, seconds, total["fetched"], total["inserted"], total["skipped"], sources)
    return {
        "query": code, "code": code, "name": state["name"], "is_media": is_media(code),
        "offline": bool(offline), "at": at, "seconds": seconds,
        "fetched": total["fetched"], "inserted": total["inserted"], "skipped": total["skipped"],
        "all_failed": all(not s["ok"] for s in sources), "sources": sources, "resolved": [], "note": "",
    }


def refresh(query, offline=False):
    """入口：代码直接抓；关键词先对应到股票（公司名或作品名），再抓那些股票。"""
    subject, code, kw = parse_query(query)
    if code:
        return refresh_stock(code, offline)
    targets = resolve_keyword(kw)
    out = {"query": kw, "code": "", "name": "", "is_media": False, "offline": bool(offline),
           "at": now_cn().strftime("%Y-%m-%d %H:%M:%S"), "seconds": 0.0, "fetched": 0, "inserted": 0, "skipped": 0,
           "all_failed": False, "sources": [], "resolved": targets, "note": ""}
    if not targets:
        out["note"] = "「%s」对不上任何公司名或作品名，没有联网。下面是已入库资讯里的查找结果。" % kw
        return out
    for t in targets:
        try:
            r = refresh_stock(t["code"], offline)
        except ApiError as e:
            out["note"] = e.message
            continue
        for k in ("fetched", "inserted", "skipped"):
            out[k] += r[k]
        out["seconds"] = round(out["seconds"] + r["seconds"], 1)
        out["sources"] += [dict(s, label="%s·%s" % (r["name"] or t["code"], s["label"])) for s in r["sources"]]
    out["all_failed"] = bool(out["sources"]) and all(not s["ok"] for s in out["sources"])
    store.add_log(subject, out["at"], out["seconds"], out["fetched"], out["inserted"], out["skipped"], out["sources"])
    return out


# --------------------------------------------------------------------------- 查询
def _day(ts):
    try:
        return datetime.strptime(ts[:10], "%Y-%m-%d")
    except ValueError:
        return now_cn()


def _group(rows):
    """把相似的新闻合并：返回 (heads, status)。heads 的每一项带 similar 列表。"""
    heads, status = [], {}
    for r in rows:  # rows 已按时间从新到旧
        if r["flag"]:
            status[r["id"]] = r["flag"]
            continue
        target = None
        if r["kind"] == "news":
            for h in heads:
                if h["kind"] != "news":
                    continue
                gap = abs((_day(h["published_at"]) - _day(r["published_at"])).days)
                if gap <= 3 and cleaner.similarity(h["title"], r["title"]) >= (SIMILAR_SAME_DAY if gap == 0 else SIMILAR):
                    target = h
                    break
        if target is None:
            r = dict(r, similar=[])
            heads.append(r)
            status[r["id"]] = "kept"
            continue
        brief = lambda x: {"title": x["title"], "media": x["media"], "url": x["url"], "published_at": x["published_at"]}  # noqa: E731
        if r["relevance"] > target["relevance"]:  # 更相关的那条当代表
            keep = dict(r, similar=target["similar"] + [brief(target)])
            status[target["id"]], status[r["id"]] = "merged", "kept"
            heads[heads.index(target)] = keep
        else:
            target["similar"].append(brief(r))
            status[r["id"]] = "merged"
    return heads, status


def _heat(item, today):
    """热度 0–99：类型基础分 + 相似报道数 + 新鲜度 + 相关度。没有阅读量数据，所以不含阅读量。"""
    base = {"notice": 30, "report": 28}.get(item["kind"], 22)
    age = max(0, (today - _day(item["published_at"])).days)
    score = base + min(24, 12 * len(item.get("similar", []))) + 28 * math.exp(-age / 5.0) + 0.2 * item["relevance"]
    return int(max(1, min(99, round(score))))


def _public(r, today):
    out = {k: r[k] for k in ("id", "stock_code", "kind", "source", "media", "title", "clean_content", "raw_title",
                             "raw_content", "url", "published_at", "fetched_at", "matched", "work", "relevance")}
    out["image"] = r.get("image") or ""
    out["kind_label"] = KIND_LABEL.get(r["kind"], r["kind"])
    out["heat"] = _heat(r, today)
    out["similar"] = r.get("similar", [])
    out["dup"] = len(out["similar"])
    return out


def query_items(query, kind="all", sort="time", view="clean"):
    if kind not in ("all", "news", "notice", "report", "work"):
        raise ApiError(422, "VALIDATION_ERROR", "参数 source 不合法：应为 all / news / notice / report / work 之一")
    if sort not in ("time", "heat"):
        raise ApiError(422, "VALIDATION_ERROR", "参数 sort 不合法：应为 time / heat 之一")
    if view not in ("clean", "raw"):
        raise ApiError(422, "VALIDATION_ERROR", "参数 view 不合法：应为 clean / raw 之一")
    subject, code, kw = parse_query(query)
    rows = store.rows_of(code) if code else store.search(kw)
    heads, status = _group(rows)
    today = now_cn()
    clean = [_public(h, today) for h in heads]
    counts = {"all": len(clean), "work": sum(1 for x in clean if x["work"])}
    for k in ("news", "notice", "report"):
        counts[k] = sum(1 for x in clean if x["kind"] == k)

    if view == "raw":
        items = []
        for r in rows:
            it = _public(r, today)
            st = status.get(r["id"], "kept")
            it["status"] = st
            it["status_label"] = "保留" if st == "kept" else "相似，已合并" if st == "merged" else FLAG_LABEL.get(st, st)
            items.append(it)
    else:
        items = clean
    if kind == "work":
        items = [x for x in items if x["work"]]
    elif kind != "all":
        items = [x for x in items if x["kind"] == kind]
    if sort == "heat" and view == "clean":
        items.sort(key=lambda x: x["heat"], reverse=True)  # 稳定排序：热度相同的保持时间顺序

    works = []
    if code and is_media(code):
        for w in media.works_of(code):
            works.append({"title": w["title"], "type": w.get("type", ""),
                          "count": sum(1 for x in clean if x["work"] == w["title"])})
    return {
        "query": query.strip(), "code": code, "keyword": kw, "name": stock_name(code) if code else "",
        "is_media": bool(code) and is_media(code), "works": works,
        "view": view, "sort": sort, "source": kind,
        "total": len(items), "total_raw": len(rows), "total_clean": len(clean),
        "dropped": {"merged": sum(1 for v in status.values() if v == "merged"),
                    "weak": sum(1 for v in status.values() if v == "weak"),
                    "ad": sum(1 for v in status.values() if v == "ad"),
                    "short": sum(1 for v in status.values() if v == "short")},
        "counts": counts, "last_fetch": store.last_log(subject),
        "has_sample": bool(code) and code == sample_code(),
        "resolved": [] if code else resolve_keyword(kw), "items": items,
    }


# --------------------------------------------------------------------------- 传媒板块汇总
def sector_feed(sector_id, members):
    """把传媒成分股已入库的资讯按作品汇总成卡片。members: [{code, name, change_pct, ...}]"""
    if sector_id != "sw-media":
        raise ApiError(404, "SECTOR_NOT_FOUND", "未知板块 %s" % sector_id)
    today = now_cn()
    cards, updated, cal_news, seen = [], {}, [], set()
    for m in members:
        code = m["code"]
        log = store.last_log(code)
        updated[code] = log["at"] if log else None
        if not log:
            continue
        heads, _ = _group(store.rows_of(code))
        items = [_public(h, today) for h in heads]
        reports = [x for x in items if x["kind"] == "report"]
        rating = None
        if reports:
            r = reports[0]
            mt = re.search(r"评级：([^；]+)", r["clean_content"])
            rating = {"org": r["media"], "rating": mt.group(1) if mt else "", "date": r["published_at"][:10],
                      "title": r["title"], "url": r["url"]}
        recent_notice = sum(1 for x in items if x["kind"] == "notice" and (today - _day(x["published_at"])).days <= 30)
        types = {w["title"]: w.get("type", "") for w in media.works_of(code)}
        name = m.get("name") or stock_name(code)
        cinema = m.get("sw_l2") == "影视院线"

        def card(key, work, arr, bonus):
            top = max(arr, key=lambda x: x["heat"])
            pic = next((x for x in [top] + arr if x["image"]), None)  # 用报道自己的配图，没有就不放图
            medias = {x["media"] for x in arr if x["media"]} | {y["media"] for x in arr for y in x["similar"] if y["media"]}
            rows = []
            for x in arr[:8]:
                rows.append({"title": x["title"], "media": x["media"], "url": x["url"], "published_at": x["published_at"], "dup": x["dup"]})
                if len(arr) == 1:  # 单条新闻的卡片：把合并掉的相似报道也列出来
                    rows += [dict(y, dup=0) for y in x["similar"]]
            return {
                "key": "%s:%s" % (code, key), "code": code, "name": name, "change_pct": m.get("change_pct"),
                "work": work, "type": types.get(work, "公司动态") if work else "公司动态",
                "count": len(arr) + sum(x["dup"] for x in arr), "sources": len(medias),
                "latest_at": max(x["published_at"] for x in arr), "headline": top["title"],
                "brief": top["clean_content"][:160], "heat": min(99, top["heat"] + bonus),
                "image": pic["image"] if pic else "", "image_media": pic["media"] if pic else "",
                "image_url": pic["url"] if pic else "", "rating": rating, "notices_30d": recent_notice, "items": rows,
            }

        by_work, singles = {}, []
        for x in items:
            if x["kind"] != "news":
                continue
            # 和档期、票房有关的报道，给档期日历用（只看影视院线公司，免得把游戏预售也算进来）
            if cinema and CALENDAR_WORDS.search(x["title"]) and not NOT_CINEMA.search(x["title"]) and x["url"] not in seen:
                seen.add(x["url"])
                cal_news.append({"title": x["title"], "media": x["media"], "url": x["url"],
                                 "published_at": x["published_at"], "code": code, "name": name})
            if x["work"]:
                by_work.setdefault(x["work"], []).append(x)
            elif x["relevance"] >= 60:
                singles.append(x)
        for work, arr in by_work.items():  # 一部作品一张卡片
            arr.sort(key=lambda x: x["published_at"], reverse=True)
            cards.append(card(work, work, arr, min(20, 3 * len(arr))))
        singles.sort(key=lambda x: -x["heat"])
        for x in singles[:PER_COMPANY]:    # 其余的每件事一张卡片
            cards.append(card("n%d" % x["id"], "", [x], 0))
    cards.sort(key=lambda c: -c["heat"])
    cal_news.sort(key=lambda x: x["published_at"], reverse=True)
    return {"id": sector_id, "cards": cards[:MAX_CARDS], "total_cards": len(cards), "updated": updated,
            "calendar_news": cal_news[:5],
            "members_with_data": sum(1 for v in updated.values() if v), "total_members": len(members)}
