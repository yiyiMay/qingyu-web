"""部署时用：服务器访问不了外网时，在本机把传媒板块示例成分股的资讯抓一遍，写进指定的数据库文件。

用法（在 backend 目录下）：INTEL_DB=/某处/intel.db python3 scripts/prefetch_media.py [最多几只]
只用 Python 标准库，不需要先安装依赖。每只股票抓一次，抓完就结束，不会在后台继续运行。
"""
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["DATA_SOURCE"] = "mock"  # 这里只需要成分股名单，不取行情

from app.intel import service  # noqa: E402
from app.services.provider import get_provider  # noqa: E402


def main():
    members = get_provider().sector("sw-media", None)["members"]
    if len(sys.argv) > 1:
        members = members[: int(sys.argv[1])]
    total = 0
    for i, m in enumerate(members, 1):
        try:
            r = service.refresh_stock(m["code"])
            got = sum(s.get("inserted", 0) for s in r.get("sources", []))
            total += got
            print("  · %d/%d %s：新增 %d 条" % (i, len(members), m["name"], got), flush=True)
        except Exception as e:  # 一只失败不影响其他
            print("  · %d/%d %s：没抓到（%s）" % (i, len(members), m["name"], str(e)[:60]), flush=True)
        time.sleep(1)
    print("  · 合计新增 %d 条" % total, flush=True)
    return 0 if total > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
