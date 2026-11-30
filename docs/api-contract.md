# 接口契约 v1.1

前后端共同遵守。后端实现见 `backend/app/schemas.py`，前端类型见 `frontend/src/api/types.ts`，两者字段一一对应。启动后端后 http://localhost:8000/docs 可在线调用。

## GET /api/health
`{"status": "ok", "source": "mock", "version": "0.1.0"}`

## GET /api/search
参数：`q`（必填，1–20 字符）、`limit`（默认 8）。按代码前缀 → 拼音首字母 → 名称包含排序。
返回 `SearchItem[]`：`code, name, exchange, board, pinyin, sw_l2`。

## GET /api/quote/{code}
| 字段 | 说明 |
|---|---|
| code / symbol / name | `600519` / `SH600519` / 名称 |
| exchange / board / limit_pct | SH·SZ·BJ / 主板·创业板·科创板·北交所 / 10·20·30 |
| price / change / change_pct | 现价、涨跌额、涨跌幅（%） |
| open / high / low / prev_close | 今开、最高、最低、昨收 |
| volume | 成交量，单位：手（100 股） |
| amount / market_cap | 成交额、总市值，单位：元 |
| turnover_rate / amplitude | 换手率、振幅（%） |
| pe_ttm | 市盈率 TTM；亏损为 null |
| sw_l1 / sw_l2 / tags | 申万一 / 二级行业、题材标签 |
| status / ts / source | closed·trading·suspended / ISO 时间 / mock·akshare |

## GET /api/kline/{code}
参数：`period` daily | weekly | monthly；`adjust` qfq | hfq | none；`limit` 30–500（默认 120）。
返回：`{code, period, adjust, bars: Bar[], events: Event[], source}`。
`Bar = {time, open, high, low, close, volume}`；`Event = {date, type, title, source, end_date?}`。
事件类型：filing（备案）、schedule（定档）、release（上映 / 开播）、milestone（里程碑）、streaming（上线流媒体）、notice（公告）、report（财报）、window（区间，如上映期，带 end_date）。只有日 K 返回事件。

## GET /api/sector/{id}
`id` 目前只有 `sw-media`。参数 `l2` 可选（申万二级行业）。
返回：`{id, name, sub_industries, avg_change_pct, members[], calendar[], source}`。

## 错误
统一结构：`{"error": {"code": "...", "message": "..."}}`

| 状态 | code | 场景 |
|---|---|---|
| 400 | INVALID_SYMBOL | 代码不是 6 位数字 |
| 404 | SYMBOL_NOT_FOUND | 不是支持的 A 股代码，或不在数据覆盖范围 |
| 404 | SECTOR_NOT_FOUND / NOT_FOUND | 未知板块 / 未知路由 |
| 422 | VALIDATION_ERROR | 参数枚举或范围错误 |
| 502 | UPSTREAM_ERROR | 真实数据源失败且无法回退 |
