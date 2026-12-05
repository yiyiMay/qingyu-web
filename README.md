# 晴雨 · A 股行情 Web

课程「多模态机器学习」期末项目「面向 A 股的市场分析系统」的 Web 工程。
第 1 周：跑通 **前端输入股票代码 → 后端接收并返回数据 → 前端展示**。行情现在默认是真实的（腾讯行情公开接口），对任何 A 股代码有效；取不到时回退到 Mock 数据并标注。
第 2 周：接入真实的场外信息（公告、研报摘要、新闻），清洗、去重后存入本地数据库并在页面展示；界面按 UI 设计稿 v3 改版。

- 代码仓库：https://github.com/yiyiMay/qingyu-web
- 在线地址：http://bupt.ibyteai.com:21753（学校服务器，需在校园网内访问）
- 产品需求文档：[`docs/PRD.html`](docs/PRD.html)
- 接口文档：启动后访问 http://localhost:8000/docs

> 本项目仅用于课程学习与交互设计研究，不构成投资建议。行情来自腾讯行情公开接口，资讯与公告来自东方财富；首页的市场温度、涨跌分布、成交额和个股页的晴雨卡仍是示意数据，页面上有标注。

## 技术栈

| 层 | 选择 |
|---|---|
| 前端 | React 18 + TypeScript + Vite 6，Lightweight Charts v5，原生 CSS 变量（设计令牌见 `frontend/src/styles/tokens.css`） |
| 后端 | FastAPI + Pydantic v2（Python 3.9+） |
| 行情 | TencentProvider（默认，真实行情：快照、K 线、搜索联想、四个指数；只用标准库，结果缓存 30 秒到 10 分钟，没有后台轮询）；MockProvider（`backend/data/mock/`，15 只，联网失败时回退，也可用 `DATA_SOURCE=mock` 强制）；AkshareProvider（可选） |
| 资讯 | 东方财富公开接口与文章页，只用 Python 标准库抓取；SQLite 存储（`backend/data/intel.db`，自动创建） |
| 部署 | 学校服务器：一个进程、一个端口同时提供网页与接口（`deploy/serve.py`） |

## 本地运行

### 方式一：双击启动（macOS）

双击项目文件夹里的 **`双击启动.command`**（或 `scripts/晴雨-启动.command`）。第一次如果提示"无法打开"，右键点它 → 打开。脚本会：

1. 检查 Python 3.9+ 与 Node.js 18+
2. 首次运行自动安装依赖（下载慢时自动切换到国内镜像）
3. 启动后端（:8000）和前端（:5173），并打开浏览器

如果代码是从 GitHub 网页下载的 zip，双击时可能提示“没有权限”，这时在终端进入项目文件夹运行 `bash 双击启动.command` 即可。

关闭终端窗口或按 Ctrl+C 即停止。没有 Node.js 时会用 `frontend/dist` 里预构建的页面代替（改代码后不会自动刷新）。

### 方式二：手动启动

```bash
# 终端 1：后端
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
pytest                       # 46 个测试：行情接口契约 + 真实行情解析 + 场外信息（全部离线）

# 终端 2：前端
cd frontend
npm ci
npm run dev                  # http://localhost:5173
npm run build                # 类型检查 + 生产构建
```

## 部署到学校服务器

双击 **`scripts/晴雨-部署到服务器.command`**，按提示输入一次服务器密码。脚本会：

1. 检查能否连到 bupt.ibyteai.com（需要校园网或学校 VPN）
2. 用 SSH 登录 `s2026111753`，把项目上传到服务器的 `~/qingyu`
3. 在服务器上安装依赖并在后台启动，端口 21753
4. 从本机访问 http://bupt.ibyteai.com:21753 验证，并打开网页

线上运行方式：`deploy/serve.py` 在同一端口提供网页（`deploy/web`，构建时 `VITE_API_BASE=/`，前端用同源 `/api` 请求后端）与接口。
服务器能安装 FastAPI 时以 FastAPI 模式运行（含 `/docs`）；没有外网或 Python 低于 3.8 时自动改用纯标准库模式，接口契约相同，依赖为零。
服务器能访问外网时，行情实时取，页面上的「更新资讯」可以直接用。访问不了外网时，行情改用模拟数据（页面会标注）；如果服务器上还没有资讯，脚本会在本机把传媒板块示例成分股的资讯抓一遍（`backend/scripts/prefetch_media.py`，约 3 分钟）传上去。

重复双击即更新部署。服务器日志在 `~/qingyu/run/server.log`。

重新构建线上前端：`cd frontend && VITE_API_BASE=/ npx vite build --outDir ../deploy/web --emptyOutDir`

## 界面约定

- **解读模式**（右上角开关）：打开后才有悬停浮窗、虚线提示、每个模块下面的"怎么看"和页面顶部的"今天一句话"；关闭时没有浮窗。
- **我的自选**：导航栏和首页的自选模块都能进入，集中显示全部自选（最多 20 只），可以按涨跌幅排序、移除。自选页在新标签页打开，已经开着时回到那个标签页；在别的标签页加入或移除自选，它会跟着更新。首页的自选模块只放前 4 只。
- **传媒频道也在新标签页打开**：从导航栏或首页的入口进入，规则和自选页一样，已经开着时回到那个标签页。
- **K 线图的解释**（解读模式下）：图上方的"开 / 高 / 低 / 收 / 涨跌幅"每一项、右侧的价格刻度、最新价虚线的标签、底部的时间轴都可以悬停，"现在"那一段按鼠标所指的那根 K 线计算。图表画在画布上，刻度处是盖上去的透明热区（`KlineChart.tsx`）。
- **个股在新标签页打开**：从搜索、自选、热门、传媒频道点一只股票，都会新开一个浏览器标签页，标签标题是"股票名 代码"，方便同时看几只股票和传媒频道。导航栏的「市场 / 个股 / 传媒频道」在当前标签页切换。

## 第 2 周：场外信息

**怎么用**：打开任意个股页（如 `/s/300413`），在「资讯与公告」里点 **更新资讯**。只有点按钮才联网，没有定时抓取；平时打开页面只读本地数据库。连点两次，第二次"新增"为 0，说明去重生效。

**流程**（`backend/app/intel/`）：

1. 抓取（`adapters.py`）：公告列表 15 条、券商研报列表 10 条、个股资讯 20 条；其中库里还没有的最新几条新闻再去读文章页正文（普通股票 6 条，传媒股票 12 条）。
2. 清洗（`cleaner.py`）：去 HTML 标签、脚本、行情图、`&nbsp;` 和全角空格，去记者署名和"文章来源"等固定噪声，统一时间为 `YYYY-MM-DD HH:MM`，代码统一为 6 位，公告标题去掉公司名前缀。
3. 去重（两层）：入库时按"代码 + 类型 + 标题 + 发布日期"的指纹 `INSERT OR IGNORE`；展示时把同一天、标题相近的报道合并成一条，并剔除大盘综述、资金榜这类弱相关内容。
4. 入库（`store.py`）：`stock_intel` 表同时存原始和清洗后的标题、正文；`fetch_log` 表记每次抓回 / 新增 / 跳过的条数。
5. 展示：清洗后 / 原始抓取 / 逐条对照三种视图；按来源筛选；按时间或热度排序。

**传媒频道**（`/sector/media`）的顺序：成分涨跌和档期日历 → 热点资讯 → 术语速查。

- 档期日历下面竖着排三块：档期直接影响谁（今天的涨跌）；库里标题带票房、定档、上映等词的报道；今年各档期前后的股价，和同期沪深 300 对比（`backend/app/services/windows.py`，算法写在文件开头）。
- "和档期直接相关"的公司 = 申万二级行业是影视院线的，或者在 `media_works.json` 里登记了电影作品的；平均只算它们。其余成分股在每个档期的涨跌也会算出来，点表格里的一行可以展开对照，标为"不计入"。
- 热点资讯是统一大小的卡片，一行 4 张，最多 3 行。一张卡片是一部作品（提到它的报道归到一起）或一件公司的事，每家公司最多 2 张公司动态。配图只用报道自己的图片地址（外链，不下载），报道没有图就不放图。

**传媒股票的不同**：`backend/data/media_works.json` 是「公司 → 作品」对应表（草稿，可自行修改）。表里的股票会多读几篇正文，在标题和正文里找作品名并打标签；输入作品名（如"后会友期"）能反查到出品公司；传媒频道按作品把报道归到一起。

**离线样本**：`backend/data/intel_samples/` 是 2026-12-05 存下的芒果超媒真实返回，联网抓不到时可在页面上载入，自动测试也用它。重新生成：`cd backend && python scripts/capture_intel_sample.py 300413`。

**没有做的**：股吧 / 雪球热帖、定时抓取、搜索 API。东方财富的资讯搜索接口（search-api-web）浏览器里能用，但程序请求时对方返回的不是搜索结果，所以没有使用。

## 接口（契约 v1.2）

| 方法与路径 | 说明 |
|---|---|
| `GET /api/health` | 健康检查 |
| `GET /api/search?q=` | 代码 / 名称 / 拼音首字母联想（全部 A 股） |
| `GET /api/indices` | 上证、深证、创业板、沪深 300 四个指数 |
| `GET /api/quote/{code}` | 行情快照（任意 A 股代码）；`source` 字段写明 tencent 或 mock |
| `GET /api/kline/{code}?period=daily\|weekly\|monthly&adjust=qfq&limit=120` | K 线，含可选 `events` |
| `GET /api/sector/sw-media?l2=` | 传媒频道：成分涨跌与档期 |
| `GET /api/sector/sw-media/windows` | 档期和股价：当前和下一个档期、各档期前后影视院线成分股与沪深 300 的涨跌 |
| `POST /api/intel/fetch`，请求体 `{"query": "300413"}` | 抓取 → 清洗 → 去重入库，返回 `fetched / inserted / skipped` 和每个来源的结果 |
| `GET /api/intel?query=&source=all&sort=time&view=clean` | 读已入库的资讯（不联网）；`source` 可选 news / notice / report / work，`sort` 可选 heat，`view` 可选 raw |
| `GET /api/intel/sector/sw-media` | 传媒板块：已入库资讯按作品汇总 |

`query` 可以是 6 位代码（对任何 A 股代码有效，不限于模拟行情覆盖的 15 只），也可以是关键词：公司名、作品名会对应到股票，其他关键词只在已入库的资讯里查找。

错误统一为 `{"error": {"code", "message"}}`：400 `INVALID_SYMBOL`、404 `SYMBOL_NOT_FOUND`、422 `VALIDATION_ERROR`、429 `TOO_FREQUENT`、502 `UPSTREAM_ERROR`。

Mock 行情只覆盖 15 只股票（600519、000001、300750、601318、688981、002594，以及传媒板块 300251、300413、300133、002739、600977、001330、002027、002555、600373），现在只在联网失败或 `DATA_SOURCE=mock` 时使用。传媒频道的成分名单仍是这 9 只示例，价格和涨跌是真实的。申万行业和题材标签真实接口里没有：这 15 只沿用 Mock 里的，其余股票不显示。

## 环境变量

后端：`DATA_SOURCE`（tencent 默认 | mock | akshare）、`ALLOWED_ORIGINS`（CORS 白名单，逗号分隔）、`MOCK_LATENCY_MS`。
前端（`frontend/.env.example`）：`VITE_API_BASE`（不填时默认 `http://localhost:8000`）。

## 目录

```
qingyu-web/
├── 双击启动.command   本地一键启动
├── backend/          FastAPI：app/（接口、行情数据源、校验）、app/intel/（场外信息）、data/、scripts/、tests/
├── frontend/         React：src/pages（市场、个股、传媒频道、我的自选、资讯搜索）、src/components、src/api、src/styles
├── deploy/           serve.py（线上入口）、remote.sh（服务器端安装启动）、web/（线上前端构建）
├── scripts/          start-mac.sh（一键启动）、serve_dist.py、晴雨-启动.command、晴雨-部署到服务器.command
└── docs/             PRD.html、api-contract.md、media-glossary.md
```

重新生成 Mock 数据：`cd backend && python scripts/gen_mock.py`。

## 署名

K 线图使用 TradingView 的 [Lightweight Charts™](https://www.tradingview.com/lightweight-charts/)（Apache 2.0）。
