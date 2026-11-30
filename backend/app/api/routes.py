"""全部接口（契约 v1.1）：health / search / quote / kline / sector。"""
import asyncio
from typing import List, Optional

from fastapi import APIRouter, Path, Query

from ..config import APP_VERSION, MOCK_LATENCY_MS
from ..exceptions import ApiError
from ..schemas import Adjust, Health, KlineResp, Period, Quote, SearchItem, SectorResp
from ..services.provider import get_provider
from ..utils.symbols import classify, is_valid_code

router = APIRouter(prefix="/api")
ERR = {400: {"description": "代码格式错误"}, 404: {"description": "未找到"}, 502: {"description": "上游失败"}}


async def _latency():
    if MOCK_LATENCY_MS > 0:
        await asyncio.sleep(MOCK_LATENCY_MS / 1000)


def _check_code(code: str) -> None:
    if not is_valid_code(code):
        raise ApiError(400, "INVALID_SYMBOL", "股票代码应为 6 位数字")
    if classify(code) is None:
        raise ApiError(404, "SYMBOL_NOT_FOUND", f"{code} 不是本系统支持的 A 股股票代码")


@router.get("/health", response_model=Health, summary="健康检查")
async def health():
    return {"status": "ok", "source": get_provider().name, "version": APP_VERSION}


@router.get("/search", response_model=List[SearchItem], summary="代码 / 名称 / 拼音首字母联想")
async def search(q: str = Query(..., min_length=1, max_length=20), limit: int = Query(8, ge=1, le=20)):
    await _latency()
    return get_provider().search(q, limit)


@router.get("/quote/{code}", response_model=Quote, responses=ERR, summary="个股行情快照")
async def quote(code: str = Path(..., description="6 位 A 股代码，如 600519")):
    _check_code(code)
    await _latency()
    return get_provider().quote(code)


@router.get("/kline/{code}", response_model=KlineResp, responses=ERR, summary="K 线（含可选事件）")
async def kline(
    code: str = Path(...),
    period: Period = Query("daily"),
    adjust: Adjust = Query("qfq"),
    limit: int = Query(120, ge=30, le=500),
):
    _check_code(code)
    await _latency()
    return get_provider().kline(code, period, adjust, limit)


@router.get("/sector/{sector_id}", response_model=SectorResp, summary="板块成分与档期（传媒频道）")
async def sector(sector_id: str, l2: Optional[str] = Query(None, description="申万二级行业，如 影视院线")):
    await _latency()
    return get_provider().sector(sector_id, l2)
