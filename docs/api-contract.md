# 接口契约 v1.2

前后端共同遵守。后端实现见 `backend/app/schemas.py`，前端类型见 `frontend/src/api/types.ts`，两者字段一一对应。启动后端后 http://localhost:8000/docs 可在线调用。

## GET /api/health
`{"status": "ok", "source": "mock", "version": "0.1.0"}`

## GET /api/indices（v1.2 新增）
`{"items": [{"name": "上证指数", "value": 3618.69, "change_pct": -1.24}, …4 项], "ts": "2026-12-04 16:14", "source": "tencent"}`。`source` 为 mock 时是示意数据。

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
| status / ts / source | closed·trading·suspended / ISO 时间 / tencent·mock·akshare |

## GET /api/kline/{code}
参数：`period` daily | weekly | monthly；`adjust` qfq | hfq | none；`limit` 30–500（默认 120）。
返回：`{code, period, adjust, bars: Bar[], events: Event[], source}`。
`Bar = {time, open, high, low, close, volume}`；`Event = {date, type, title, source, end_date?}`。
事件类型：filing（备案）、schedule（定档）、release（上映 / 开播）、milestone（里程碑）、streaming（上线流媒体）、notice（公告）、report（财报）、window（区间，如上映期，带 end_date）。只有日 K 返回事件。

## GET /api/sector/{id}
`id` 目前只有 `sw-media`。参数 `l2` 可选（申万二级行业）。
返回：`{id, name, sub_industries, avg_change_pct, members[], calendar[], source}`。

## POST /api/intel/fetch（第 2 周新增）
请求体：`{"query": "300413"}`，`query` 是 6 位代码或关键词；可选 `"offline": true` 改读本地存好的真实样本。
只有调用它才会联网。流程：公告 → 研报摘要 → 新闻列表 → 新出现的新闻读正文 → 清洗 → 去重入库。
返回：`{query, code, name, is_media, at, seconds, fetched, inserted, skipped, all_failed, sources[], resolved[], note}`。
`sources[]` 每项：`{source, label, ok, fetched, inserted, skipped, error, detail, detail_failed}`，某个来源失败不影响其他来源。
关键词会先对应到股票（公司名包含它，或它是某家公司的作品，见 `resolved[]`）；对不上就不联网。

## GET /api/intel（第 2 周新增）
参数：`query`（必填）；`source` all | news | notice | report | work；`sort` time | heat；`view` clean | raw。
返回：`{query, code, name, is_media, works[], total, total_raw, total_clean, dropped{merged, weak, ad, short}, counts{}, last_fetch, has_sample, resolved[], items[]}`。
`items[]` 每项：`{id, stock_code, kind, kind_label, source, media, title, clean_content, raw_title, raw_content, url, published_at, fetched_at, work, relevance, heat, dup, similar[]}`；`view=raw` 时另有 `status`（kept / merged / weak / ad / short）和 `status_label`。
热度 0–99 = 类型基础分 + 相似报道数 + 新鲜度 + 相关度（没有阅读量数据）。

## GET /api/intel/sector/{id}（第 2 周新增）
`id` 目前只有 `sw-media`。返回：`{id, cards[], updated{code: 时间}, members_with_data, total_members}`。
`cards[]` 每项是一部作品（或一家公司的动态）：`{key, code, name, change_pct, work, type, count, sources, latest_at, headline, brief, heat, image, image_media, image_url, rating, notices_30d, items[]}`，最多 12 张（`total_cards` 是总数）。`image` 是报道自己的配图地址，没有为空串。另有 `calendar_news[]`：影视院线公司里标题和档期、票房有关的报道。

## GET /api/sector/{id}/windows（v1.2 新增）
返回：`{id, today, active, next{name, start, days}, cinema[{code, name, change_pct}], windows[], source}`。
`windows[]` 每项：`{name, start, end, status: done | ongoing | upcoming, from_date, to_date, sector_pct, bench_pct, excess, n, detail[]}`。`detail[]` 是每只成分股在这个档期的涨跌 `{code, name, sw_l2, counted, pct}`，`counted` 为 true 的才计入 `sector_pct`（影视院线，或登记了电影作品的公司）。`start`–`end` 是档期本身的起止日期，`from_date`、`to_date` 是算涨跌实际用到的两个交易日。
`sector_pct` 是影视院线成分股的平均涨跌：档期开始前最后一个收盘价 → 档期结束后第一个收盘价（进行中的算到最新）；`bench_pct` 是同期沪深 300，模拟数据下为 null。

## 错误
统一结构：`{"error": {"code": "...", "message": "..."}}`

| 状态 | code | 场景 |
|---|---|---|
| 400 | INVALID_SYMBOL | 代码不是 6 位数字 |
| 404 | SYMBOL_NOT_FOUND | 不是支持的 A 股代码，或不在数据覆盖范围 |
| 404 | SECTOR_NOT_FOUND / NOT_FOUND | 未知板块 / 未知路由 |
| 422 | VALIDATION_ERROR | 参数枚举或范围错误 |
| 429 | TOO_FREQUENT | 同一只股票 8 秒内重复更新 |
| 502 | UPSTREAM_ERROR | 真实数据源失败且无法回退 |
