"""场外信息接口（契约 v1.2 新增）。FastAPI 路由和部署用的标准库服务器都调用这里。

POST /api/intel/fetch            {"query": "300413"}     抓取 → 清洗 → 去重入库
GET  /api/intel?query=300413&source=all&sort=time&view=clean   读已入库的资讯
GET  /api/intel/sector/sw-media                         传媒板块：按作品汇总
"""
from ..exceptions import ApiError
from . import service


def fetch(body):
    if not isinstance(body, dict) or not isinstance(body.get("query"), str):
        raise ApiError(422, "VALIDATION_ERROR", "请求体应为 {\"query\": \"股票代码或关键词\"}")
    return service.refresh(body["query"], offline=bool(body.get("offline")))


def query(query, source="all", sort="time", view="clean"):
    return service.query_items(query or "", source or "all", sort or "time", view or "clean")


def sector(sector_id):
    from ..services.provider import get_provider
    members = get_provider().sector(sector_id, None)["members"]
    return service.sector_feed(sector_id, members)
