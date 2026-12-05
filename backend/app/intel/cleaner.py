"""文本清洗、规范化与去重用到的纯函数（不联网，方便测试）。"""
import hashlib
import html
import re

_BLOCK = re.compile(r"<(script|style)\b.*?</\1>|<!--.*?-->", re.S | re.I)
_BREAK = re.compile(r"</(?:p|div|li|h\d)>|<br\s*/?>", re.I)
_TAG = re.compile(r"<[^>]+>")
_SPACES = re.compile(r"[ \t　\xa0]+")
_BLANK_LINES = re.compile(r"\s*\n\s*")

# 行首的记者署名、电头，例如：
#   蓝鲸新闻12月3日讯（记者郝妍）　今年…      21世纪经济报道记者贺泓源、实习生薛德兴 　　资本市场…
_BYLINES = [
    re.compile(r"^[^\s，。！？]{0,16}\d{1,2}月\d{1,2}日(?:讯|电|消息)[\s　]*(?:[（(][^）)]{0,24}[）)])?[\s　，,]*"),
    re.compile(r"^[^\s，。！？]{2,30}记者[^\s，。！？]{2,24}[\s　]+"),
]
# 固定的噪声片段
_NOISE = [
    re.compile(r"[（(]\s*数据宝\s*[）)]"),
    re.compile(r"[（(]\s*(?:文章)?来源[:：][^）)]{0,30}[）)]"),
    re.compile(r"[（(]\s*原标题[:：][^）)]*[）)]"),
    re.compile(r"[（(]\s*责任编辑[:：][^）)]*[）)]"),
    re.compile(r"【[^】]{0,8}图[^】]{0,4}】"),
    re.compile(r"免责声明[:：].*$", re.S),
    re.compile(r"(?:风险提示|特别声明)[:：][^。]*不构成[^。]*投资建议[。.]?"),
    re.compile(r"本文(?:仅供参考|不构成)[^。]*投资建议[。.]?"),
    re.compile(r"点击查看(?:原文|全文).*$", re.S),
]
_AD = re.compile(r"加\s*[VvＶ微]|牛股名单|内部消息|内幕|荐股|免费领取|带你[赚飞]|开户[送返]")
# 大盘综述、资金榜这类标题：个股只是被顺带提到
_WRAP = re.compile(r"^(?:收评|午评|早评|收盘|开盘|盘前|盘后|盘中)|概念(?:下跌|上涨)|主力资金净?流[入出]|融资余额|资金流[入出]榜|龙虎榜|金股")
_TABLE = re.compile(r"代码\s*简称|简称\s*今日涨跌幅|主力资金流量[（(]万元[）)]")
_TIME = re.compile(r"(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?:\s*日)?(?:[ T]+(\d{1,2})[:：](\d{2}))?")
_CODE = re.compile(r"(?<!\d)(\d{6})(?!\d)")


def strip_tags(raw):
    """去掉脚本、注释、HTML 标签与实体（&nbsp; 等），不动正文。"""
    text = _BLOCK.sub("", raw or "")
    text = _BREAK.sub("\n", text)       # 段落结束换行，别把两段粘在一起
    text = _TAG.sub("", text)
    return html.unescape(text)


def clean_text(raw):
    """正文清洗：去标签和实体 → 去电头署名 → 去固定噪声 → 压缩空白。"""
    text = strip_tags(raw).replace("\r", "\n").strip()
    for pat in _BYLINES:
        text = pat.sub("", text, count=1)
    for pat in _NOISE:
        text = pat.sub("", text)
    text = _SPACES.sub(" ", text)
    text = re.sub(r" +([，。！？；：、）》])", r"\1", text)  # 标点前多余的空格
    text = _BLANK_LINES.sub("\n", text)
    return text.strip(" \n，,")


def clean_title(raw, stock_name=""):
    """标题清洗：去标签、去「公司名:」前缀、去 .pdf 后缀和【图】等。"""
    text = strip_tags(raw).replace("\n", " ")
    for pat in _NOISE[:5]:
        text = pat.sub("", text)
    text = re.sub(r"\.(?:pdf|PDF)$", "", text.strip())
    if stock_name:
        text = re.sub(r"^%s\s*[:：]\s*" % re.escape(stock_name), "", text)
    return _SPACES.sub(" ", text).strip()


def norm_time(raw):
    """各种写法统一成 YYYY-MM-DD HH:MM；没有时分的补 00:00；认不出返回空串。"""
    m = _TIME.search(raw or "")
    if not m:
        return ""
    y, mo, d, hh, mm = m.groups()
    return "%s-%02d-%02d %02d:%s" % (y, int(mo), int(d), int(hh or 0), mm or "00")


def norm_code(raw):
    """SH600519 / 600519.SH / sz300413 → 600519 / 300413；不是 6 位代码返回空串。"""
    m = _CODE.search((raw or "").strip())
    return m.group(1) if m else ""


def title_key(title):
    """比较用的标题：只留文字和数字，去掉标点、空格、大小写差异。"""
    return re.sub(r"[\W_]+", "", title or "").lower()


def fingerprint(subject, kind, title, published_at):
    """去重指纹：同一只股票、同一类型、同一标题、同一天，算同一条。"""
    key = "|".join([subject.strip(), kind, title_key(title), (published_at or "")[:10]])
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def similarity(a, b):
    """两个标题的相似度（相邻两字组合的重合比例，0–1）。"""
    ka, kb = title_key(a), title_key(b)
    if not ka or not kb:
        return 0.0
    if ka == kb:
        return 1.0
    sa = {ka[i:i + 2] for i in range(len(ka) - 1)} or {ka}
    sb = {kb[i:i + 2] for i in range(len(kb) - 1)} or {kb}
    return len(sa & sb) / float(len(sa | sb))


def judge(title, content, keywords):
    """给一条新闻打标记和相关度。

    返回 (flag, relevance)：
      flag = ""      保留
             "ad"    广告、荐股帖
             "weak"  弱相关：大盘综述、资金榜，或这只股票只是表格里的一行
             "short" 标题太短，没有信息
      relevance 0–100：标题里直接提到的最高，只在正文里带过一次的低。
    """
    kws = [k for k in keywords if k]
    in_title = any(k in title for k in kws)
    mentions = sum(content.count(k) for k in kws)
    if _AD.search(title) or _AD.search(content[:80]):
        return "ad", 0
    if len(title_key(title)) < 6:
        return "short", 5
    if _WRAP.search(title) and not in_title:
        return "weak", 15
    digits = sum(1 for ch in content if ch.isdigit() or ch in ".-%")
    table_like = bool(_TABLE.search(content)) or (len(content) > 40 and digits / float(len(content)) > 0.42)
    if table_like and not in_title:
        return "weak", 15
    score = 20 + (50 if in_title else 0) + min(30, 10 * mentions)
    return "", min(100, score)
