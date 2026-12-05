"""全部接口（契约 v1.2）：health / search / quote / kline / sector，以及第 2 周新增的 intel。"""
import time
from typing import List, Optional

from fastapi import APIRouter, Path, Query
from pydantic import BaseModel

from ..config import APP_VERSION, MOCK_LATENCY_MS
from ..exceptions import ApiError
from ..intel import api as intel_api
from ..schemas import Adjust, Health, KlineResp, Period, Quote, SearchItem, SectorResp
from ..services.provider import get_provider
from ..services.windows import window_stats
from ..utils.symbols import classify, is_valid_code

router = APIRouter(prefix="/api")
ERR = {400: {"description": "代码格式错误"}, 404: {"description": "未找到"}, 502: {"description": "上游失败"}}


def _latency():
    if MOCK_LATENCY_MS > 0:
        time.sleep(MOCK_LATENCY_MS / 1000)


def _check_code(code: str) -> None:
    if not is_valid_code(code):
        raise ApiError(400, "INVALID_SYMBOL", "股票代码应为 6 位数字")
    if classify(code) is None:
        raise ApiError(404, "SYMBOL_NOT_FOUND", f"{code} 不是本系统支持的 A 股股票代码")


@router.get("/health", response_model=Health, summary="健康检查")
async def health():
    return {"status": "ok", "source": get_provider().name, "version": APP_VERSION}


@router.get("/search", response_model=List[SearchItem], summary="代码 / 名称 / 拼音首字母联想")
def search(q: str = Query(..., min_length=1, max_length=20), limit: int = Query(8, ge=1, le=20)):
    _latency()
    return get_provider().search(q, limit)


@router.get("/quote/{code}", response_model=Quote, responses=ERR, summary="个股行情快照")
def quote(code: str = Path(..., description="6 位 A 股代码，如 600519")):
    _check_code(code)
    _latency()
    return get_provider().quote(code)


@router.get("/kline/{code}", response_model=KlineResp, responses=ERR, summary="K 线（含可选事件）")
def kline(
    code: str = Path(...),
    period: Period = Query("daily"),
    adjust: Adjust = Query("qfq"),
    limit: int = Query(120, ge=30, le=500),
):
    _check_code(code)
    _latency()
    return get_provider().kline(code, period, adjust, limit)


@router.get("/indices", summary="四个大盘指数")
def indices():
    return get_provider().indices()


@router.get("/sector/{sector_id}/windows", summary="档期和股价：各档期前后影视院线公司的平均涨跌")
def sector_windows(sector_id: str):
    return window_stats(get_provider(), sector_id)


@router.get("/sector/{sector_id}", response_model=SectorResp, summary="板块成分与档期（传媒频道）")
def sector(sector_id: str, l2: Optional[str] = Query(None, description="申万二级行业，如 影视院线")):
    _latency()
    return get_provider().sector(sector_id, l2)


# --------------------------------------------------------------------------- 场外信息（第 2 周）
class IntelFetchBody(BaseModel):
    query: str
    offline: bool = False


@router.post("/intel/fetch", summary="抓取场外信息：抓取 → 清洗 → 去重入库")
def intel_fetch(body: IntelFetchBody):
    """query 是 6 位股票代码或任意关键词。只在调用时联网，不做定时抓取。"""
    return intel_api.fetch({"query": body.query, "offline": body.offline})


@router.get("/intel/sector/{sector_id}", summary="传媒板块：已入库资讯按作品汇总")
def intel_sector(sector_id: str):
    return intel_api.sector(sector_id)


@router.get("/intel", summary="读取已入库的场外信息（不联网）")
def intel_list(
    query: str = Query(..., min_length=1, max_length=30, description="6 位股票代码或关键词"),
    source: str = Query("all", description="all / news / notice / report / work"),
    sort: str = Query("time", description="time / heat"),
    view: str = Query("clean", description="clean 清洗后 / raw 原始抓取"),
):
    return intel_api.query(query, source, sort, view)
