"""SQLite 存储。文件默认在 backend/data/intel.db，删掉它重新抓取会自动重建。"""
import json
import os
import sqlite3
import threading
from pathlib import Path

DB_PATH = Path(os.getenv("INTEL_DB") or (Path(__file__).resolve().parent.parent.parent / "data" / "intel.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS stock_intel (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_code    TEXT NOT NULL,              -- 6 位代码；关键词搜索时是 kw:关键词
  kind          TEXT NOT NULL,              -- news / notice / report
  source        TEXT NOT NULL,              -- eastmoney_news 等
  media         TEXT NOT NULL DEFAULT '',   -- 发稿媒体或机构
  raw_title     TEXT NOT NULL,
  raw_content   TEXT NOT NULL,
  title         TEXT NOT NULL,              -- 清洗后标题
  clean_content TEXT NOT NULL,              -- 清洗后正文
  url           TEXT NOT NULL,
  published_at  TEXT NOT NULL,              -- YYYY-MM-DD HH:MM
  fetched_at    TEXT NOT NULL,
  matched       TEXT NOT NULL DEFAULT '',   -- 这条是用哪个搜索词找到的
  work          TEXT NOT NULL DEFAULT '',   -- 传媒股票：关联的作品名
  flag          TEXT NOT NULL DEFAULT '',   -- '' 保留 / weak 弱相关 / ad 广告 / short 太短
  relevance     INTEGER NOT NULL DEFAULT 0,
  content_hash  TEXT NOT NULL UNIQUE,       -- 去重指纹：代码 + 类型 + 标题 + 发布日期
  image         TEXT NOT NULL DEFAULT ''    -- 文章自己的配图地址（只存地址，不下载图片）
);
CREATE INDEX IF NOT EXISTS idx_intel_code_time ON stock_intel (stock_code, published_at DESC);
CREATE TABLE IF NOT EXISTS fetch_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_code  TEXT NOT NULL,
  fetched_at  TEXT NOT NULL,
  seconds     REAL NOT NULL,
  fetched     INTEGER NOT NULL,
  inserted    INTEGER NOT NULL,
  skipped     INTEGER NOT NULL,
  detail      TEXT NOT NULL                 -- 每个来源的结果（JSON）
);
CREATE TABLE IF NOT EXISTS stock_name (code TEXT PRIMARY KEY, name TEXT NOT NULL);
"""
_init_lock = threading.Lock()
_ready = set()


def connect():
    path = str(DB_PATH)
    conn = sqlite3.connect(path, timeout=15)
    conn.row_factory = sqlite3.Row
    if path not in _ready:
        with _init_lock:
            DB_PATH.parent.mkdir(parents=True, exist_ok=True)
            conn.executescript(SCHEMA)
            cols = {r[1] for r in conn.execute("PRAGMA table_info(stock_intel)").fetchall()}
            if "image" not in cols:  # 上一版建的库没有这一列，补上
                conn.execute("ALTER TABLE stock_intel ADD COLUMN image TEXT NOT NULL DEFAULT ''")
                conn.commit()
            _ready.add(path)
    return conn


def reset_for_tests(path):
    global DB_PATH
    DB_PATH = Path(path)
    _ready.discard(str(DB_PATH))


def insert_items(subject, rows):
    """逐条 INSERT OR IGNORE。返回 (新增条数, 被去重跳过的条数)。"""
    inserted = skipped = 0
    conn = connect()
    try:
        for r in rows:
            cur = conn.execute(
                "INSERT OR IGNORE INTO stock_intel (stock_code, kind, source, media, raw_title, raw_content, title,"
                " clean_content, url, published_at, fetched_at, matched, work, flag, relevance, content_hash, image)"
                " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (subject, r["kind"], r["source"], r["media"], r["raw_title"], r["raw_content"], r["title"],
                 r["clean_content"], r["url"], r["published_at"], r["fetched_at"], r["matched"], r["work"],
                 r["flag"], r["relevance"], r["content_hash"], r.get("image", "")))
            if cur.rowcount:
                inserted += 1
            else:
                skipped += 1
                if r["work"]:  # 同一篇文章后来又被作品名搜到：补上作品标签
                    conn.execute("UPDATE stock_intel SET work=? WHERE content_hash=? AND work=''",
                                 (r["work"], r["content_hash"]))
        conn.commit()
    finally:
        conn.close()
    return inserted, skipped


def rows_of(subject, limit=400):
    conn = connect()
    try:
        cur = conn.execute("SELECT * FROM stock_intel WHERE stock_code=? ORDER BY published_at DESC, id ASC LIMIT ?",
                           (subject, limit))
        return [dict(r) for r in cur.fetchall()]
    finally:
        conn.close()


def existing_hashes(hashes):
    """这些指纹里哪些已经在库里。"""
    hashes = list(hashes)
    if not hashes:
        return set()
    conn = connect()
    try:
        cur = conn.execute("SELECT content_hash FROM stock_intel WHERE content_hash IN (%s)" % ",".join("?" * len(hashes)), hashes)
        return {r[0] for r in cur.fetchall()}
    finally:
        conn.close()


def search(keyword, limit=300):
    """在所有已入库的资讯里按关键词查标题和正文。同一篇文章挂在两只股票下时只留一条。"""
    like = "%" + keyword.replace("%", "").replace("_", "") + "%"
    conn = connect()
    try:
        cur = conn.execute("SELECT * FROM stock_intel WHERE title LIKE ? OR clean_content LIKE ? OR work LIKE ?"
                           " ORDER BY published_at DESC, id ASC LIMIT ?", (like, like, like, limit))
        seen, out = set(), []
        for r in cur.fetchall():
            if r["url"] in seen:
                continue
            seen.add(r["url"])
            out.append(dict(r))
        return out
    finally:
        conn.close()


def known_names():
    conn = connect()
    try:
        return {r["code"]: r["name"] for r in conn.execute("SELECT code, name FROM stock_name").fetchall()}
    finally:
        conn.close()


def add_log(subject, at, seconds, fetched, inserted, skipped, detail):
    conn = connect()
    try:
        conn.execute("INSERT INTO fetch_log (stock_code, fetched_at, seconds, fetched, inserted, skipped, detail)"
                     " VALUES (?,?,?,?,?,?,?)",
                     (subject, at, seconds, fetched, inserted, skipped, json.dumps(detail, ensure_ascii=False)))
        conn.commit()
    finally:
        conn.close()


def last_log(subject):
    conn = connect()
    try:
        r = conn.execute("SELECT * FROM fetch_log WHERE stock_code=? ORDER BY id DESC LIMIT 1", (subject,)).fetchone()
    finally:
        conn.close()
    if not r:
        return None
    return {"at": r["fetched_at"], "seconds": r["seconds"], "fetched": r["fetched"], "inserted": r["inserted"],
            "skipped": r["skipped"], "sources": json.loads(r["detail"])}


def save_name(code, name):
    conn = connect()
    try:
        conn.execute("INSERT OR REPLACE INTO stock_name (code, name) VALUES (?,?)", (code, name))
        conn.commit()
    finally:
        conn.close()


def get_name(code):
    conn = connect()
    try:
        r = conn.execute("SELECT name FROM stock_name WHERE code=?", (code,)).fetchone()
        return r["name"] if r else ""
    finally:
        conn.close()
