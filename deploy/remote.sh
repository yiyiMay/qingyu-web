#!/bin/sh
# 在服务器上执行（由部署脚本通过 SSH 调用）：准备运行环境并在后台启动晴雨。
# 用法：sh ~/qingyu/deploy/remote.sh <端口>
PORT="${1:-21753}"
APP="$HOME/qingyu"
RUN="$APP/run"
mkdir -p "$RUN"
cd "$APP" || { echo "ERR 找不到 $APP"; exit 1; }

say() { echo "  · $*"; }

# ---- 1. 停掉旧的晴雨进程，以及自己账号下占用同一端口的测试服务器
if [ -f "$RUN/server.pid" ]; then
  kill "$(cat "$RUN/server.pid")" 2>/dev/null
  rm -f "$RUN/server.pid"
fi
pkill -u "$(id -u)" -f "deploy/serve.py" 2>/dev/null
pkill -u "$(id -u)" -f "test_server1753.py" 2>/dev/null
sleep 1

# ---- 2. 找 Python
PY=""
for c in python3 python3.12 python3.11 python3.10 python3.9 python3.8 python3.7 python3.6; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 6) else 1)' 2>/dev/null; then
    PY="$(command -v "$c")"; break
  fi
done
[ -n "$PY" ] || { echo "ERR 服务器上没有 Python 3.6 或更高版本"; exit 1; }
say "服务器 Python：$("$PY" --version 2>&1)"

# ---- 3. 端口是否被别人占用
if ! "$PY" - "$PORT" <<'EOF'
import socket, sys
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
try:
    s.bind(("0.0.0.0", int(sys.argv[1])))
except OSError:
    sys.exit(1)
EOF
then
  echo "ERR 端口 $PORT 已被其他程序占用，请联系老师确认端口"; exit 1
fi

# ---- 4. 尝试安装 FastAPI（需要 Python 3.8+ 且服务器能下载）；不行就用标准库模式
RUNPY="$PY"
if "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' 2>/dev/null; then
  if [ ! -x .venv/bin/python ]; then
    "$PY" -m venv .venv >/dev/null 2>&1 || rm -rf .venv
  fi
  if [ -x .venv/bin/python ] && .venv/bin/python -m pip --version >/dev/null 2>&1; then
    if ! cmp -s backend/requirements.txt .venv/.installed-req 2>/dev/null; then
      say "安装 FastAPI（最多约 1 分钟）…"
      for idx in https://pypi.tuna.tsinghua.edu.cn/simple https://mirrors.aliyun.com/pypi/simple https://pypi.org/simple; do
        if .venv/bin/python -m pip install -q --disable-pip-version-check --timeout 15 --retries 1 \
             -i "$idx" -r backend/requirements.txt >"$RUN/pip.log" 2>&1; then
          cp backend/requirements.txt .venv/.installed-req; break
        fi
      done
    fi
    if .venv/bin/python -c 'import fastapi, uvicorn' >/dev/null 2>&1; then RUNPY="$APP/.venv/bin/python"; fi
  fi
fi

# ---- 4.5 服务器能不能访问外网：不能的话行情直接用模拟数据，免得每次请求都等超时
SRC=tencent
if "$RUNPY" - <<'EOF' >/dev/null 2>&1
import ssl, urllib.request
try:
    import certifi
    ctx = ssl.create_default_context(cafile=certifi.where())
except Exception:
    ctx = ssl.create_default_context()
urllib.request.urlopen("https://qt.gtimg.cn/q=sh000001", timeout=6, context=ctx)
EOF
then
  NET=yes
  say "服务器可以访问外网：行情实时取，页面上的「更新资讯」也能用"
else
  NET=no; SRC=mock
  say "服务器访问不了外网：行情用模拟数据（页面会标注）；资讯显示上传的数据库里的内容"
fi

# ---- 4.6 服务器上的资讯数据库里现在有多少条（部署脚本据此决定要不要从本机补一份）
DBN="$("$PY" - <<'EOF' 2>/dev/null
import os, sqlite3
p = os.path.expanduser("~/qingyu/backend/data/intel.db")
n = 0
if os.path.exists(p):
    try:
        n = sqlite3.connect(p).execute("select count(*) from stock_intel").fetchone()[0]
    except Exception:
        n = 0
print(n)
EOF
)"

# ---- 5. 后台启动（退出 SSH 后继续运行）
if command -v setsid >/dev/null 2>&1; then SETSID=setsid; else SETSID=""; fi
DATA_SOURCE="$SRC" nohup $SETSID "$RUNPY" "$APP/deploy/serve.py" --host 0.0.0.0 --port "$PORT" >"$RUN/server.log" 2>&1 </dev/null &
echo $! >"$RUN/server.pid"

# ---- 6. 在服务器本机自检
OK=""
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  sleep 1
  if "$PY" -c "import urllib.request,sys; urllib.request.urlopen('http://127.0.0.1:$PORT/api/health', timeout=2)" >/dev/null 2>&1; then OK=1; break; fi
done
if [ -z "$OK" ]; then
  echo "ERR 服务没有启动成功，最近的日志："; tail -20 "$RUN/server.log"; exit 1
fi
MODE="$(grep -o 'mode=[a-z]*' "$RUN/server.log" | head -1 | cut -d= -f2)"
say "运行模式：$MODE"
echo "NET $NET"
echo "DB ${DBN:-0}"
echo "OK $MODE"
