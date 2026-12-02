# 晴雨 · A 股行情 Web

课程「多模态机器学习」期末项目「面向 A 股的市场分析系统」的 Web 工程。
跑通 **前端输入股票代码 → 后端接收并返回数据 → 前端展示** 的完整链路；默认使用 Mock 数据。

- 代码仓库：https://github.com/yiyiMay/qingyu-web
- 在线地址：http://bupt.ibyteai.com:21753（学校服务器，需在校园网内访问）
- 产品需求文档：[`docs/PRD.html`](docs/PRD.html)
- 接口文档：启动后访问 http://localhost:8000/docs

> 本项目仅用于课程学习与交互设计研究，不构成投资建议。行情为模拟数据，作品与事件为虚构示例。

## 技术栈

| 层 | 选择 |
|---|---|
| 前端 | React 18 + TypeScript + Vite 6，Lightweight Charts v5，原生 CSS 变量（设计令牌见 `frontend/src/styles/tokens.css`） |
| 后端 | FastAPI + Pydantic v2（Python 3.9+） |
| 数据 | MockProvider（默认，`backend/data/mock/`）；AkshareProvider（可选） |
| 部署 | 学校服务器：一个进程、一个端口同时提供网页与接口（`deploy/serve.py`） |

## 本地运行

### 方式一：双击启动（macOS）

双击桌面上的 **`晴雨-启动.command`**（或项目里的 `scripts/晴雨-启动.command`）。脚本会：

1. 检查 Python 3.9+ 与 Node.js 18+
2. 首次运行自动安装依赖（下载慢时自动切换到国内镜像）
3. 启动后端（:8000）和前端（:5173），并打开浏览器

关闭终端窗口或按 Ctrl+C 即停止。没有 Node.js 时会用 `frontend/dist` 里预构建的页面代替（改代码后不会自动刷新）。

### 方式二：手动启动

```bash
# 终端 1：后端
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
pytest                       # 21 个接口契约测试

# 终端 2：前端
cd frontend
npm ci
npm run dev                  # http://localhost:5173
npm run build                # 类型检查 + 生产构建
```

## 部署到学校服务器

双击 **`晴雨-部署到服务器.command`**（与 `qingyu-web` 文件夹放在同一位置），按提示输入一次服务器密码。脚本会：

1. 检查能否连到 bupt.ibyteai.com（需要校园网或学校 VPN）
2. 用 SSH 登录 `s2026111753`，把项目上传到服务器的 `~/qingyu`
3. 在服务器上安装依赖并在后台启动，端口 21753
4. 从本机访问 http://bupt.ibyteai.com:21753 验证，并打开网页

线上运行方式：`deploy/serve.py` 在同一端口提供网页（`deploy/web`，构建时 `VITE_API_BASE=/`，前端用同源 `/api` 请求后端）与接口。
服务器能安装 FastAPI 时以 FastAPI 模式运行（含 `/docs`）；没有外网或 Python 低于 3.8 时自动改用纯标准库模式，接口契约相同，依赖为零。
重复双击即更新部署。服务器日志在 `~/qingyu/run/server.log`。

重新构建线上前端：`cd frontend && VITE_API_BASE=/ npx vite build --outDir ../deploy/web --emptyOutDir`

## 接口（契约 v1.1）

| 方法与路径 | 说明 |
|---|---|
| `GET /api/health` | 健康检查 |
| `GET /api/search?q=` | 代码 / 名称 / 拼音首字母联想 |
| `GET /api/quote/{code}` | 行情快照 |
| `GET /api/kline/{code}?period=daily\|weekly\|monthly&adjust=qfq&limit=120` | K 线，含可选 `events` |
| `GET /api/sector/sw-media?l2=` | 传媒频道：成分涨跌与档期 |

错误统一为 `{"error": {"code", "message"}}`：400 `INVALID_SYMBOL`、404 `SYMBOL_NOT_FOUND`、422 `VALIDATION_ERROR`、502 `UPSTREAM_ERROR`。

Mock 覆盖 15 只股票：600519、000001、300750、601318、688981、002594，以及传媒板块 300251、300413、300133、002739、600977、001330、002027、002555、600373。

## 环境变量

后端（`backend/.env.example`）：`DATA_SOURCE`（mock | akshare）、`ALLOWED_ORIGINS`（CORS 白名单，逗号分隔）、`MOCK_LATENCY_MS`。
前端（`frontend/.env.example`）：`VITE_API_BASE`（不填时默认 `http://localhost:8000`）。

## 目录

```
qingyu-web/
├── backend/          FastAPI：app/（接口、数据源、校验）、data/mock/、scripts/gen_mock.py、tests/
├── frontend/         React：src/pages、src/components、src/api、src/styles
├── deploy/           serve.py（线上入口）、remote.sh（服务器端安装启动）、web/（线上前端构建）
├── scripts/          start-mac.sh（一键启动）、serve_dist.py、晴雨-启动.command、晴雨-部署到服务器.command
└── docs/             PRD.html、api-contract.md、media-glossary.md
```

重新生成 Mock 数据：`cd backend && python scripts/gen_mock.py`。

## 署名

K 线图使用 TradingView 的 [Lightweight Charts™](https://www.tradingview.com/lightweight-charts/)（Apache 2.0）。
