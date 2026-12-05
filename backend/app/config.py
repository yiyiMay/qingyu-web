"""运行配置：全部来自环境变量，便于本地与 Render 部署共用一套代码。"""
import os
from pathlib import Path

APP_VERSION = "0.2.0"
BASE_DIR = Path(__file__).resolve().parent.parent
MOCK_DIR = BASE_DIR / "data" / "mock"

# 行情来源：tencent（默认，真实行情，取不到时回退 Mock）| mock（只用模拟数据，不联网）| akshare（需另装依赖）
DATA_SOURCE = os.getenv("DATA_SOURCE", "tencent").strip().lower()

# 逗号分隔的前端来源白名单；不使用 "*"
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]

# 本地演示用：给每个响应加一点人工延迟（毫秒），方便观察加载态；默认 0
MOCK_LATENCY_MS = int(os.getenv("MOCK_LATENCY_MS", "0"))
