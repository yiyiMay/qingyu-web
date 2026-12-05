"""场外信息（第 2 周）：抓取 → 清洗 → 去重 → 入库 → 查询。

只用 Python 标准库（证书包 certifi 可选），部署时的标准库服务器也能直接用。
- adapters.py  每个数据源一个适配器：请求 + 解析成统一结构
- cleaner.py   文本清洗、时间与代码规范化、去重指纹、相似度
- store.py     SQLite 建表与读写（content_hash 唯一，重复写入自动跳过）
- media.py     传媒股票的「公司 → 作品」对应表
- service.py   一次抓取的完整流程，以及查询时的相似合并与热度排序
- api.py       接口入口（FastAPI 与标准库服务器共用）
"""
