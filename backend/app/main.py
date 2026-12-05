"""晴雨 API 入口。

本地：  uvicorn app.main:app --reload --port 8000
文档：  http://localhost:8000/docs
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import errors
from .api.routes import router
from .config import ALLOWED_ORIGINS, APP_VERSION

app = FastAPI(
    title="晴雨 A 股行情 API",
    version=APP_VERSION,
    description="课程项目：前端输入股票代码 → 后端返回行情 → 前端展示。默认使用 Mock 数据，不构成投资建议。",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    allow_credentials=False,
)
errors.install(app)
app.include_router(router)

