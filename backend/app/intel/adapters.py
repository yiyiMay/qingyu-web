"""数据源适配器：每个源负责「怎么请求」和「怎么把响应解析成统一结构」。

统一结构（dict）：
    kind          news / notice / report
    source        来源标识，如 eastmoney_news
    media         发稿媒体或机构，如 证券时报、西南证券
    raw_title     原始标题（可能带 <em> 高亮标签、公司名前缀）
    raw_content   原始正文或摘要（未清洗）
    url           原文链接
    published_at  原始时间字符串

新闻、公告、研报摘要都来自东方财富的公开接口和文章页，不需要登录。写法参考了老师给的 JuFlow：
它的适配器基类也是「子类只声明配置和解析，请求流程放在基类」。
"""
import json
import re
import shutil
import socket
import ssl
import subprocess
import time
from datetime import datetime, timedelta
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")


class FetchError(Exception):
    """抓取失败，message 是能直接给用户看的原因。"""


def _ssl_context():
    try:  # python.org 的 macOS 安装包不带根证书，优先用 certifi
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:  # noqa: BLE001
        return ssl.create_default_context()


_CTX = None


def _explain(e):
    text = str(getattr(e, "reason", e))
    if isinstance(e, socket.timeout) or "timed out" in text:
        return "请求超时（10 秒没有回应）"
    if "CERTIFICATE" in text.upper():
        return "证书校验失败（重新双击启动脚本会自动安装证书包）"
    if "refused" in text or "unreachable" in text or "getaddrinfo" in text or "nodename" in text:
        return "连不上对方服务器（检查网络或代理）"
    return "网络错误：%s" % text[:60]


def http_get(source, keyword, url, params, referer, timeout=10):
    """默认的联网取数。失败时重试一次；被限流（403/429）不重试，直接报出来。"""
    global _CTX
    if _CTX is None:
        _CTX = _ssl_context()
    req = Request(url + ("?" + urlencode(params) if params else ""), headers={
        "User-Agent": UA, "Referer": referer, "Accept": "*/*", "Accept-Language": "zh-CN,zh;q=0.9",
    })
    reason = "未知错误"
    for attempt in (1, 2):
        try:
            with urlopen(req, timeout=timeout, context=_CTX) as resp:
                return resp.read().decode("utf-8", "replace")
        except HTTPError as e:
            reason = "对方返回 HTTP %d%s" % (e.code, "（请求太频繁，被限流）" if e.code in (403, 429) else "")
            if e.code in (403, 429):
                raise FetchError(reason)
        except (URLError, socket.timeout, ssl.SSLError, OSError) as e:
            reason = _explain(e)
        if attempt == 1:
            time.sleep(0.8)
    text = _curl_get(req.full_url, referer, timeout)  # 备用通道：系统自带的 curl
    if text is not None:
        return text
    raise FetchError(reason)


def _curl_get(full_url, referer, timeout):
    """urllib 失败时再用系统的 curl 试一次（macOS 和大多数 Linux 自带）。拿不到返回 None。"""
    exe = shutil.which("curl")
    if not exe:
        return None
    try:
        out = subprocess.run(
            [exe, "-sS", "--fail", "--compressed", "--max-time", str(timeout), "-A", UA, "-e", referer, full_url],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout + 3)
    except Exception:  # noqa: BLE001
        return None
    if out.returncode != 0 or not out.stdout:
        return None
    return out.stdout.decode("utf-8", "replace")


class BaseAdapter(object):
    kind = ""      # news / notice / report
    source = ""    # 来源标识
    label = ""     # 界面上显示的名字

    def build(self, keyword, limit):
        """返回 (url, params, referer)。"""
        raise NotImplementedError

    def parse(self, text, keyword):
        """返回 (items, stock_name)。stock_name 是顺带识别出的股票名称，没有则为空串。"""
        raise NotImplementedError

    def fetch(self, keyword, limit=20, transport=http_get):
        url, params, referer = self.build(keyword, limit)
        text = transport(self.source, keyword, url, params, referer)
        try:
            return self.parse(text, keyword)
        except FetchError:
            raise
        except Exception as e:  # noqa: BLE001  对方改了返回格式
            raise FetchError("返回内容解析失败（%s），对方可能改了接口" % type(e).__name__)

    def item(self, **kw):
        kw.setdefault("kind", self.kind)
        kw.setdefault("source", self.source)
        kw.setdefault("media", "")
        kw.setdefault("raw_content", "")
        return kw


class EastmoneyNewsAdapter(BaseAdapter):
    """个股资讯列表（东方财富个股页「资讯」栏）：标题、时间、链接。正文要再去文章页取。

    说明：东方财富还有一个按关键词搜资讯的接口（search-api-web），浏览器里能用，
    但程序去请求时对方返回的不是搜索结果，所以这里没有用它。
    """
    kind, source, label = "news", "eastmoney_news", "新闻"

    def build(self, keyword, limit):
        market = "1" if keyword[:1] in ("6", "9") and not keyword.startswith("920") else "0"
        prefix = "sh" if market == "1" else "bj" if keyword[:1] in ("4", "8", "9") else "sz"
        params = {"cfh": 1, "client": "web", "mTypeAndCode": "%s.%s" % (market, keyword), "type": 1,
                  "pageSize": limit, "pageIndex": 1, "traceId": 1}
        return ("https://np-listapi.eastmoney.com/comm/web/getListInfo", params,
                "https://quote.eastmoney.com/%s%s.html" % (prefix, keyword))

    def parse(self, text, keyword):
        rows = ((json.loads(text).get("data") or {}).get("list")) or []
        items = []
        for r in rows:
            url = (r.get("Art_Url") or "").replace("http://", "https://", 1)
            it = self.item(media=r.get("Author") or "", raw_title=r.get("Art_Title") or "", url=url,
                           published_at=r.get("Art_ShowTime") or "")
            # 只有网站自己的文章页（CMS）结构固定，能稳定取到正文；财富号文章只留标题
            it["detail_url"] = url if r.get("Np_dst") == "CMS" and "eastmoney.com/a/" in url else ""
            items.append(it)
        return items, ""


_INFO_SRC = re.compile(r"来源[:：]\s*(?:<[^>]+>\s*)*([^<>\s][^<>]{0,30}?)\s*<")
BODY_LIMIT = 2600   # 正文只留开头这么多字符的 HTML，够做摘要，也不整篇存别人的文章


def article_region(page):
    """从文章页里截出要用的那一段（来源信息 + 正文开头）。离线样本也只存这一段。"""
    a = page.find('class="infos"')
    b = page.find('id="ContentBody"')
    if b < 0:
        return ""
    return page[max(0, a - 20) if 0 <= a < b else b: b + BODY_LIMIT + 2400]


_IMG = re.compile(r'<img[^>]+src="(https://np-newspic\.dfcfw\.com/[^"]+?_w(\d+)h(\d+)\.(?:jpg|jpeg|png|webp))"', re.I)


def first_image(body):
    """文章正文里的第一张配图（不是行情图，尺寸够大、比例不离谱）。只记地址，不下载。"""
    for m in _IMG.finditer(body):
        w, h = int(m.group(2)), int(m.group(3))
        if w >= 300 and h >= 180 and 0.4 <= h / float(w) <= 2.2:
            return m.group(1)
    return ""


def extract_article(page):
    """返回 (媒体名, 正文开头的原始 HTML, 配图地址)。取不到正文时后两项为空串。"""
    b = page.find('id="ContentBody"')
    if b < 0:
        return "", "", ""
    a = page.rfind('class="infos"', 0, b)
    m = _INFO_SRC.search(page[a:a + 1500]) if a >= 0 else None
    body = page[page.index(">", b) + 1:]
    end = body.find("<!-- 文尾部")
    if end >= 0:
        body = body[:end]
    body = body.strip()
    image = first_image(body)
    if len(body) > BODY_LIMIT:
        body = body[:BODY_LIMIT]
        cut = body.rfind("</p>")
        body = body[:cut + 4] if cut > 400 else body[:body.rfind(">") + 1]
    return (m.group(1).strip() if m else ""), body, image


class EastmoneyArticleAdapter(BaseAdapter):
    """文章页：补上新闻的发稿媒体和正文开头。keyword 就是文章链接。"""
    kind, source, label = "news", "eastmoney_article", "新闻正文"

    def build(self, keyword, limit):
        return keyword, {}, "https://www.eastmoney.com/"

    def parse(self, text, keyword):
        media, body, image = extract_article(text)
        return [{"media": media, "raw_content": body, "image": image}], ""


class EastmoneyNoticeAdapter(BaseAdapter):
    """上市公司公告列表（交易所披露，东方财富转载）。只有标题和分类，正文是 PDF。"""
    kind, source, label = "notice", "eastmoney_notice", "公告"

    def build(self, keyword, limit):
        params = {"sr": -1, "page_size": limit, "page_index": 1, "ann_type": "A",
                  "client_source": "web", "stock_list": keyword, "f_node": 0, "s_node": 0}
        return ("https://np-anotice-stock.eastmoney.com/api/security/ann", params,
                "https://data.eastmoney.com/notices/stock/%s.html" % keyword)

    def parse(self, text, keyword):
        rows = ((json.loads(text).get("data") or {}).get("list")) or []
        items, name = [], ""
        for r in rows:
            for c in r.get("codes") or []:
                if c.get("stock_code") == keyword and c.get("short_name"):
                    name = c["short_name"]
            cols = "、".join(c.get("column_name", "") for c in (r.get("columns") or []) if c.get("column_name"))
            items.append(self.item(
                media="交易所公告", raw_title=r.get("title") or "",
                raw_content=("公告类型：%s" % cols) if cols else "",
                url="https://data.eastmoney.com/notices/detail/%s/%s.html" % (keyword, r.get("art_code", "")),
                published_at=r.get("display_time") or r.get("notice_date") or "",
            ))
        return items, name


class EastmoneyReportAdapter(BaseAdapter):
    """券商个股研报列表：标题、机构、评级、盈利预测。相当于研报摘要，全文是 PDF。"""
    kind, source, label = "report", "eastmoney_report", "研报摘要"

    def build(self, keyword, limit):
        today = datetime.utcnow() + timedelta(hours=8)
        params = {
            "industryCode": "*", "pageSize": limit, "industry": "*", "rating": "*", "ratingChange": "*",
            "beginTime": (today - timedelta(days=730)).strftime("%Y-%m-%d"),
            "endTime": (today + timedelta(days=1)).strftime("%Y-%m-%d"),
            "pageNo": 1, "fields": "", "qType": 0, "orgCode": "", "code": keyword, "rcode": "",
            "p": 1, "pageNum": 1, "pageIndex": 1,
        }
        return ("https://reportapi.eastmoney.com/report/list", params,
                "https://data.eastmoney.com/report/%s.html" % keyword)

    def parse(self, text, keyword):
        rows = json.loads(text).get("data") or []
        items, name = [], ""
        for r in rows:
            name = r.get("stockName") or name
            parts = []
            if r.get("emRatingName"):
                parts.append("评级：%s" % r["emRatingName"])
            if r.get("researcher"):
                parts.append("研究员：%s" % r["researcher"])
            eps = r.get("predictThisYearEps")
            if eps:
                try:
                    parts.append("预测今年每股收益 %.2f 元" % float(eps))
                except ValueError:
                    pass
            if r.get("indvInduName"):
                parts.append("行业：%s" % r["indvInduName"])
            items.append(self.item(
                media=r.get("orgSName") or r.get("orgName") or "", raw_title=r.get("title") or "",
                raw_content="；".join(parts),
                url="https://data.eastmoney.com/report/info/%s.html" % r.get("infoCode", ""),
                published_at=r.get("publishDate") or "",
            ))
        return items, name


NEWS = EastmoneyNewsAdapter()
ARTICLE = EastmoneyArticleAdapter()
NOTICE = EastmoneyNoticeAdapter()
REPORT = EastmoneyReportAdapter()
ADAPTERS = {a.source: a for a in (NEWS, ARTICLE, NOTICE, REPORT)}
KIND_LABEL = {"news": "新闻", "notice": "公告", "report": "研报摘要"}
