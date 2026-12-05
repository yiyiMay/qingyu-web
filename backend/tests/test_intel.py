"""场外信息测试：用存下来的真实返回（data/intel_samples，芒果超媒 300413）离线跑，不联网。"""
import pytest
from fastapi.testclient import TestClient

from app.intel import cleaner, service, store
from app.intel.adapters import ARTICLE, NEWS, NOTICE, REPORT, extract_article
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def fresh_db(tmp_path):
    store.reset_for_tests(tmp_path / "intel.db")
    service._last_run.clear()
    yield


def fetch(query="300413"):
    r = client.post("/api/intel/fetch", json={"query": query, "offline": True})
    assert r.status_code == 200, r.text
    return r.json()


def listing(**params):
    return client.get("/api/intel", params=dict({"query": "300413"}, **params)).json()


# ---------- 清洗 ----------
def test_clean_text_removes_tags_entities_bylines():
    raw = "蓝鲸新闻12月3日讯（记者郝妍）　今年现象级爆款综艺《<em>后</em><em>会友</em><em>期</em>》并未延续此前的霸屏姿态。&nbsp;　　随着节目"
    out = cleaner.clean_text(raw)
    assert out.startswith("今年现象级爆款综艺《后会友期》")
    assert "<" not in out and "&nbsp;" not in out and "　" not in out and "记者" not in out


def test_clean_text_handles_real_article_html():
    raw = ('<!--文章主体--><div><p style="text-align: center;"><a href="http://quote.eastmoney.com/sz300413.html">'
           '<img src="x.png" alt="K图 300413_0"></a></p></div><script>var a = "<b>";</script>'
           '<p>　　12月3日，<span id="stock_0.300413"><a class="keytip">芒果超媒</a></span>领跌。</p><p>　　第二段。（文章来源：国际金融报）</p>')
    assert cleaner.clean_text(raw) == "12月3日，芒果超媒领跌。\n第二段。"


def test_clean_title_and_normalizers():
    assert cleaner.clean_title("芒果超媒:2026年第一次临时股东会决议公告", "芒果超媒") == "2026年第一次临时股东会决议公告"
    assert cleaner.clean_title("<em>300413</em>，午后暴涨！") == "300413，午后暴涨！"
    assert cleaner.norm_time("2026-11-20 17:54:04:280") == "2026-11-20 17:54"
    assert cleaner.norm_time("2026-11-09 00:00:00.000") == "2026-11-09 00:00"
    assert cleaner.norm_time("2026年3月5日") == "2026-03-05 00:00"
    assert cleaner.norm_code("SH600519") == "600519" and cleaner.norm_code("300413.SZ") == "300413"


def test_judge_flags_wraps_tables_and_ads():
    kws = ["300413", "芒果超媒"]
    assert cleaner.judge("收评：创业板指冲高回落跌0.8%", "……芒果超媒跌超10%……", kws)[0] == "weak"
    assert cleaner.judge("手机游戏概念下跌0.72%，7股主力资金净流出超5000万元", "", kws)[0] == "weak"
    table = "资金流出榜 代码 简称 今日涨跌幅（%） 002261 拓维信息 0.59 300413 芒果超媒 -11.21"
    assert cleaner.judge("一张表", table, kws)[0] == "short" or cleaner.judge("这是一张资金表格", table, kws)[0] == "weak"
    assert cleaner.judge("加V领取内部牛股名单！！！", "", ["x"])[0] == "ad"
    flag, rel = cleaner.judge("芒果超媒股价回撤", "资本市场对于芒果超媒的态度是复杂的。", kws)
    assert flag == "" and rel >= 70


# ---------- 适配器解析（真实返回格式）----------
def test_adapters_parse_real_samples():
    t = service._offline_transport
    news, _ = NEWS.fetch("300413", 20, t)
    assert len(news) == 20 and all(n["url"].startswith("https://") and n["raw_title"] for n in news)
    assert any(n["detail_url"] for n in news) and any(not n["detail_url"] and n["media"] for n in news)  # 财富号只有标题
    notices, name = NOTICE.fetch("300413", 15, t)
    assert name == "芒果超媒" and len(notices) == 15 and all(n["raw_title"].startswith("芒果超媒:") for n in notices)
    reports, name2 = REPORT.fetch("300413", 10, t)
    assert name2 == "芒果超媒" and reports[0]["media"] and "评级：" in reports[0]["raw_content"]
    url = next(n["detail_url"] for n in news if "热度衰退" in n["raw_title"])
    got, _ = ARTICLE.fetch(url, 1, t)
    assert got[0]["media"] == "国际金融报" and "<p>" in got[0]["raw_content"] and len(got[0]["raw_content"]) <= 2600


def test_extract_article_without_body():
    assert extract_article("<html><body>没有正文</body></html>") == ("", "", "")


# ---------- 抓取入库 + 幂等去重（CP2）----------
def test_fetch_then_refetch_inserts_nothing_new():
    first = fetch()
    assert first["fetched"] == 45 and first["all_failed"] is False and first["name"] == "芒果超媒"
    assert first["inserted"] + first["skipped"] == 45 and first["inserted"] >= 40
    assert first["skipped"] >= 1  # 同一天同标题的转载（财富号转了一遍）入库时就被去重
    news = next(s for s in first["sources"] if s["source"] == "eastmoney_news")
    assert news["detail"] == 12 and news["detail_failed"] == 0  # 传媒股票读 12 篇正文
    second = fetch()
    assert second["inserted"] == 0 and second["skipped"] == second["fetched"] == 45
    assert all(s["detail"] == 0 for s in second["sources"])  # 第二次不再读正文


def test_raw_and_clean_both_stored():
    fetch()
    raw = listing(view="raw")
    assert raw["total_raw"] == raw["total"] >= 40
    it = next(x for x in raw["items"] if "热度衰退" in x["title"])
    assert "<p" in it["raw_content"] and "<img" in it["raw_content"]
    assert "<" not in it["clean_content"] and it["clean_content"].startswith("12月3日")
    assert it["published_at"] == "2026-12-03 19:37" and it["media"] == "国际金融报"
    notice = next(x for x in raw["items"] if x["kind"] == "notice")
    assert notice["raw_title"].startswith("芒果超媒:") and not notice["title"].startswith("芒果超媒")


def test_clean_view_drops_weak_and_merges_similar():
    fetch()
    clean = listing()
    titles = [x["title"] for x in clean["items"]]
    assert not any(t.startswith("收评") or "主力资金净流出" in t for t in titles)
    d = clean["dropped"]
    assert d["weak"] >= 3 and d["merged"] >= 1
    assert clean["total_clean"] == clean["total_raw"] - d["weak"] - d["merged"] - d["ad"] - d["short"]
    merged = [x for x in clean["items"] if x["dup"]]
    assert merged and all(len(x["similar"]) == x["dup"] for x in merged)
    assert {x["status"] for x in listing(view="raw")["items"]} >= {"kept", "weak", "merged"}


def test_filters_and_heat_sort():
    fetch()
    only = listing(source="notice")
    assert only["total"] == 15 and all(x["kind"] == "notice" for x in only["items"])
    hot = listing(sort="heat")["items"]
    assert [x["heat"] for x in hot] == sorted((x["heat"] for x in hot), reverse=True)
    assert client.get("/api/intel", params={"query": "300413", "sort": "x"}).status_code == 422


# ---------- 传媒股票：识别作品 ----------
def test_media_stock_tags_works():
    res = fetch()
    assert res["is_media"]
    data = listing(source="work")
    assert data["total"] >= 2 and all(x["work"] == "后会友期" for x in data["items"])
    assert {"title": "后会友期", "type": "综艺", "count": data["counts"]["work"]} in data["works"]
    # 标题没提作品、正文提到了的，也要能认出来（靠多读正文）
    assert any("后会友期" not in x["title"] for x in listing(view="raw", source="work")["items"])


def test_sector_feed_groups_by_work():
    fetch()
    feed = client.get("/api/intel/sector/sw-media").json()
    assert feed["members_with_data"] == 1 and feed["total_members"] == 9
    card = feed["cards"][0]
    assert card["work"] == "后会友期" and card["code"] == "300413" and card["rating"]["org"]
    assert len(feed["cards"]) <= 12 and feed["total_cards"] >= len(feed["cards"])
    # 配图只用报道自己的图片地址，没有就是空串
    assert all(c["image"] == "" or c["image"].startswith("https://np-newspic.dfcfw.com/") for c in feed["cards"])
    assert all("票房" in n["title"] or "档" in n["title"] or "上映" in n["title"] or "预售" in n["title"] or "排片" in n["title"] for n in feed["calendar_news"])


def test_article_image_is_recorded_but_k_chart_is_not():
    from app.intel.adapters import first_image
    k = '<img src="https://webquoteklinepic.eastmoney.com/GetPic.aspx?nid=0.300413" alt="K图 300413_0">'
    pic = '<img src="https://np-newspic.dfcfw.com/download/D1_w690h460.jpg">'
    small = '<img src="https://np-newspic.dfcfw.com/download/D2_w120h80.jpg">'
    assert first_image(k + small) == "" and first_image(k + small + pic).endswith("D1_w690h460.jpg")
    fetch()
    assert any(x["image"] for x in listing(view="raw")["items"])


def test_old_database_gets_image_column(tmp_path):
    import sqlite3
    path = tmp_path / "old.db"
    con = sqlite3.connect(str(path))
    con.executescript(store.SCHEMA.replace(",       -- 去重指纹：代码 + 类型 + 标题 + 发布日期\n  image         TEXT NOT NULL DEFAULT ''    -- 文章自己的配图地址（只存地址，不下载图片）", ""))
    assert "image" not in {r[1] for r in con.execute("PRAGMA table_info(stock_intel)")}
    con.close()
    store.reset_for_tests(path)
    assert fetch()["inserted"] >= 40


# ---------- 关键词：反查公司 + 在库里搜 ----------
def test_keyword_resolves_work_to_company():
    res = fetch("后会友期")
    assert res["resolved"] == [{"code": "300413", "name": "芒果超媒", "via": "work", "work": "后会友期"}]
    assert res["inserted"] >= 40
    found = client.get("/api/intel", params={"query": "后会友期"}).json()
    assert found["total"] >= 2 and all("后会友期" in x["title"] + x["clean_content"] + x["work"] for x in found["items"])


def test_keyword_without_match_does_not_fetch():
    res = fetch("量子计算")
    assert res["resolved"] == [] and res["fetched"] == 0 and res["note"]
    assert service.resolve_keyword("茅台")[0]["code"] == "600519"


# ---------- 任意代码、错误 ----------
def test_empty_before_fetch_and_any_valid_code():
    r = client.get("/api/intel", params={"query": "601138"})  # 不在模拟行情里的股票也能查
    assert r.status_code == 200 and r.json()["total"] == 0 and r.json()["last_fetch"] is None


def test_offline_failure_is_reported_per_source():
    res = fetch("601138")
    assert res["all_failed"] and all(not s["ok"] and s["error"] for s in res["sources"])


def test_bad_queries():
    assert client.get("/api/intel", params={"query": "999999"}).status_code == 404
    assert client.post("/api/intel/fetch", json={}).status_code == 422
    assert service.parse_query("短剧出海") == ("kw:短剧出海", "", "短剧出海")
    assert service.parse_query("SH600519")[1] == "600519"
