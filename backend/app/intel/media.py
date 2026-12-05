"""传媒股票的「公司 → 作品」对应表，数据在 backend/data/media_works.json，可以直接改。

系统对传媒股票的特殊处理都靠这张表：
- 更新资讯时多读几篇新闻正文，在标题和正文里找作品名，找到就打上作品标签；
- 输入作品名（比如"后会友期"）能反查到出品公司，去抓那家公司的资讯；
- 传媒频道按作品把新闻归到一起。
"""
import json
from pathlib import Path

WORKS_FILE = Path(__file__).resolve().parent.parent.parent / "data" / "media_works.json"
_cache = {"mtime": None, "data": {}}


def _load():
    try:
        mtime = WORKS_FILE.stat().st_mtime
    except OSError:
        return {}
    if _cache["mtime"] != mtime:
        raw = json.loads(WORKS_FILE.read_text(encoding="utf-8"))
        _cache["data"] = {k: v for k, v in raw.items() if k.isdigit()}
        _cache["mtime"] = mtime
    return _cache["data"]


def entry(code):
    return _load().get(code) or {}


def works_of(code):
    """[{title, type}]，title 不带书名号。"""
    return [w for w in entry(code).get("works", []) if w.get("title")]


def all_codes():
    return list(_load().keys())


def find_work(code, text):
    """正文或标题里提到了哪部作品（表里第一部命中的），没有返回空串。"""
    for w in works_of(code):
        if w["title"] in text:
            return w["title"]
    return ""


def owners_of(keyword):
    """关键词对得上哪些作品：[(code, 作品名)]。"""
    out = []
    for code, e in _load().items():
        for w in e.get("works", []):
            t = w.get("title", "")
            if t and (keyword in t or t in keyword):
                out.append((code, t))
    return out


def names():
    """{代码: 名称}；有曾用名的，两个名字都能对上（写成 "新名 旧名"）。"""
    return {code: " ".join(x for x in (e.get("name", ""), e.get("曾用名", "")) if x) for code, e in _load().items() if e.get("name")}
