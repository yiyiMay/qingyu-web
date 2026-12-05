"""把一只股票的真实返回存成离线样本（backend/data/intel_samples），联网抓不到时演示用，也给自动测试用。

用法（在 backend 目录下）：python scripts/capture_intel_sample.py 300413
文章页只存「来源信息 + 正文开头」那一段，不存整页。
"""
import json
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.intel import adapters, service, store  # noqa: E402


def main():
    code = sys.argv[1] if len(sys.argv) > 1 else "300413"
    out = service.SAMPLE_DIR
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*"):
        old.unlink()
    files = {}

    def recording(source, keyword, url, params, referer):
        text = adapters.http_get(source, keyword, url, params, referer)
        if source == adapters.ARTICLE.source:
            text = adapters.article_region(text)
            name = "article_%s.html" % keyword.rstrip("/").split("/")[-1].replace(".html", "")
        else:
            name = "%s.json" % source
        (out / name).write_text(text, encoding="utf-8")
        files["%s|%s" % (source, keyword)] = name
        return text

    store.reset_for_tests(Path(tempfile.mkdtemp()) / "capture.db")  # 用临时库，不动正式数据
    real = service.http_get
    service.http_get = recording
    try:
        res = service.refresh_stock(code)
    finally:
        service.http_get = real
    index = {"_说明": "从东方财富存下的真实返回，联网抓不到时用它演示，也用于自动测试。文章页只存了来源信息和正文开头。",
             "code": code, "name": res["name"], "captured": time.strftime("%Y-%m-%d"), "files": files}
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    print("已保存 %d 个文件：抓回 %d 条，其中 %d 篇读了正文" % (len(files), res["fetched"], sum(s.get("detail", 0) for s in res["sources"])))
    for s in res["sources"]:
        print(" ", s["label"], "OK" if s["ok"] else "失败：" + s["error"], s["fetched"])


if __name__ == "__main__":
    main()
