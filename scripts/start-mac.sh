#!/bin/bash
# =============================================================================
# 晴雨 · 本地一键启动（macOS）
#   1. 检查 Python 3.9+（必需）与 Node.js 18+（推荐）
#   2. 首次运行自动安装依赖（之后只有依赖文件变化时才重装）
#   3. 启动后端 FastAPI（:8000）与前端 Vite（:5173），并自动打开浏览器
#   关闭这个终端窗口，或按 Ctrl+C，即可同时停止前后端。
# =============================================================================
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BE="$ROOT/backend"
FE="$ROOT/frontend"
RUN="$ROOT/.run"
API_PORT=8000
WEB_PORT=5173
mkdir -p "$RUN"

# 双击启动时 PATH 可能不完整：补上 Homebrew / 常见 Node 版本管理器的路径
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.local/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi
if command -v fnm >/dev/null 2>&1; then eval "$(fnm env 2>/dev/null)"; fi

bold() { printf "\033[1m%s\033[0m\n" "$*"; }
ok()   { printf "  \033[32m✓\033[0m %s\n" "$*"; }
info() { printf "  · %s\n" "$*"; }
warn() { printf "  \033[33m!\033[0m %s\n" "$*"; }
fail() {
  printf "\n  \033[31m✗ %s\033[0m\n" "$*"
  printf "\n按回车键关闭窗口…"; read -r _
  exit 1
}
hash_of() { shasum "$1" 2>/dev/null | awk '{print $1}'; }

clear
bold "晴雨 · A 股行情  本地启动"
echo  "项目位置：$ROOT"
echo

# ---------------------------------------------------------------- 停掉上一次运行
stop_previous() {
  for f in "$RUN"/*.pid; do
    [ -f "$f" ] || continue
    pid="$(cat "$f" 2>/dev/null)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      pkill -TERM -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null
    fi
    rm -f "$f"
  done
}
stop_previous
for port in $API_PORT $WEB_PORT; do
  pid="$(lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null | head -1)"
  if [ -n "$pid" ]; then
    cmd="$(ps -o command= -p "$pid" 2>/dev/null)"
    case "$cmd" in
      *uvicorn*|*vite*|*serve_dist*) kill "$pid" 2>/dev/null; sleep 1 ;;
      *) fail "端口 $port 被其他程序占用（${cmd}）。请先关闭它再重新运行。" ;;
    esac
  fi
done

# ---------------------------------------------------------------- 1. Python
bold "1/4 检查 Python"
PY=""
for c in python3.13 python3.12 python3.11 python3.10 python3.9 python3; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' >/dev/null 2>&1; then
    PY="$(command -v "$c")"; break
  fi
done
if [ -z "$PY" ]; then
  echo
  echo "  没有找到 Python 3.9 或更高版本。任选一种方式安装后重新双击："
  echo "    · 官网安装包：https://www.python.org/downloads/macos/"
  echo "    · 或在终端运行：xcode-select --install"
  fail "缺少 Python"
fi
ok "$("$PY" --version 2>&1)  ($PY)"

# ---------------------------------------------------------------- 2. 后端依赖
bold "2/4 准备后端（FastAPI）"
VENV="$BE/.venv"
if [ ! -x "$VENV/bin/python" ] || ! "$VENV/bin/python" -c 'import sys' >/dev/null 2>&1; then
  info "首次运行：创建虚拟环境…"
  rm -rf "$VENV"
  "$PY" -m venv "$VENV" || fail "创建虚拟环境失败"
fi
REQ_HASH="$(hash_of "$BE/requirements.txt")"
if [ "$(cat "$VENV/.req-hash" 2>/dev/null)" != "$REQ_HASH" ]; then
  info "安装后端依赖（首次约 30 秒）…"
  PIP=("$VENV/bin/python" -m pip install -q --disable-pip-version-check -r "$BE/requirements.txt")
  if ! "${PIP[@]}" --timeout 20 >"$RUN/pip.log" 2>&1; then
    warn "默认源较慢，改用清华镜像重试…"
    "${PIP[@]}" -i https://pypi.tuna.tsinghua.edu.cn/simple --timeout 30 >>"$RUN/pip.log" 2>&1 \
      || fail "后端依赖安装失败，详见 $RUN/pip.log"
  fi
  echo "$REQ_HASH" > "$VENV/.req-hash"
fi
ok "后端依赖就绪"

# ---------------------------------------------------------------- 3. 前端依赖
bold "3/4 准备前端（React + Vite）"
MODE="dev"
NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
fi
if [ "$NODE_MAJOR" -ge 18 ] 2>/dev/null; then
  ok "Node.js $(node -v)"
  LOCK_HASH="$(hash_of "$FE/package-lock.json")"
  if [ ! -x "$FE/node_modules/.bin/vite" ] || [ "$(cat "$FE/node_modules/.lock-hash" 2>/dev/null)" != "$LOCK_HASH" ]; then
    info "安装前端依赖（首次约 1 分钟）…"
    if ! (cd "$FE" && npm ci --no-audit --no-fund --loglevel=error >"$RUN/npm.log" 2>&1); then
      warn "默认源较慢，改用 npmmirror 镜像重试…"
      (cd "$FE" && npm ci --no-audit --no-fund --loglevel=error --registry=https://registry.npmmirror.com >>"$RUN/npm.log" 2>&1) \
        || fail "前端依赖安装失败，详见 $RUN/npm.log"
    fi
    echo "$LOCK_HASH" > "$FE/node_modules/.lock-hash"
  fi
  ok "前端依赖就绪"
elif [ -f "$FE/dist/index.html" ]; then
  MODE="static"
  warn "没有找到 Node.js 18+，先用预先构建好的前端页面（改代码后不会自动刷新）。"
  warn "安装 Node.js（https://nodejs.org，选 LTS）后再双击，就会切换到开发模式。"
else
  fail "没有找到 Node.js 18+。请到 https://nodejs.org 安装 LTS 版本后重新双击。"
fi

# ---------------------------------------------------------------- 4. 启动
bold "4/4 启动服务"
cleanup() {
  trap - INT TERM HUP EXIT
  echo; info "正在停止前后端…"
  for f in "$RUN/backend.pid" "$RUN/frontend.pid"; do
    [ -f "$f" ] || continue
    pid="$(cat "$f")"
    pkill -TERM -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null
    rm -f "$f"
  done
  ok "已停止"
}
trap 'cleanup; exit 0' INT TERM HUP
trap cleanup EXIT

(cd "$BE" && exec "$VENV/bin/python" -m uvicorn app.main:app --host 127.0.0.1 --port $API_PORT --reload \
  >"$RUN/backend.log" 2>&1) &
echo $! > "$RUN/backend.pid"

for i in $(seq 1 60); do
  curl -fsS "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1 && break
  sleep 0.5
  [ "$i" = 60 ] && { tail -20 "$RUN/backend.log"; fail "后端没有启动成功，日志见 $RUN/backend.log"; }
done
ok "后端已启动   http://localhost:$API_PORT/docs"

if [ "$MODE" = "dev" ]; then
  (cd "$FE" && exec ./node_modules/.bin/vite --port $WEB_PORT --strictPort >"$RUN/frontend.log" 2>&1) &
else
  (exec "$VENV/bin/python" "$ROOT/scripts/serve_dist.py" "$FE/dist" $WEB_PORT >"$RUN/frontend.log" 2>&1) &
fi
echo $! > "$RUN/frontend.pid"

for i in $(seq 1 60); do
  curl -fsS "http://localhost:$WEB_PORT/" >/dev/null 2>&1 && break
  sleep 0.5
  [ "$i" = 60 ] && { tail -20 "$RUN/frontend.log"; fail "前端没有启动成功，日志见 $RUN/frontend.log"; }
done
ok "前端已启动   http://localhost:$WEB_PORT"

open "http://localhost:$WEB_PORT/" 2>/dev/null

echo
bold "运行中。关闭这个窗口，或按 Ctrl+C，即可停止。"
echo  "  前端页面：http://localhost:$WEB_PORT"
echo  "  接口文档：http://localhost:$API_PORT/docs"
echo  "  行情数据：打开页面时从腾讯行情取，连不上会自动换成模拟数据并在页面上标注"
echo  "  资讯数据：打开任意个股页，点「更新资讯」才会联网抓取；数据存在 backend/data/intel.db"
echo  "  日志目录：$RUN"
[ "$MODE" = "dev" ] && echo "  修改 frontend/src 或 backend/app 下的代码后会自动刷新。"
echo

BE_PID="$(cat "$RUN/backend.pid")"; FE_PID="$(cat "$RUN/frontend.pid")"
while kill -0 "$BE_PID" 2>/dev/null && kill -0 "$FE_PID" 2>/dev/null; do sleep 2; done
warn "有一个服务意外退出，最近的日志："
tail -15 "$RUN/backend.log" 2>/dev/null; tail -15 "$RUN/frontend.log" 2>/dev/null
printf "\n按回车键关闭窗口…"; read -r _
