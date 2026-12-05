#!/bin/bash
# =============================================================================
# 晴雨 · 一键部署到学校服务器（macOS）
#   双击运行。只需要在提示时输入一次服务器密码（输入时屏幕不显示字符）。
#   步骤：检查网络 → 登录服务器 → 上传项目 → 安装并启动 → 从本机验证并打开网页
#   重复双击即"更新部署"：会先停掉旧版本再启动新版本。
# =============================================================================

# ---------- 服务器信息（老师提供；如有变化只改这里） ----------
SERVER="${QY_SERVER:-bupt.ibyteai.com}"        # 老师给的主机名，服务器换 IP 后也不用改
FALLBACK_IP="${QY_FALLBACK_IP:-10.122.239.20}"  # 主机名解析不了时改用这个 IP（12 月老师通知的新 IP）
ACCOUNT="${QY_ACCOUNT:-s2026111753}"
PORT="${QY_PORT:-21753}"
SSH_PORT="${QY_SSH_PORT:-20002}"   # SSH 登录端口（老师给的 20002；22 是网关，登不上）
AUTH="${QY_SSH_AUTH:-password,keyboard-interactive}"   # 登录方式（测试时可改为 publickey）
# -----------------------------------------------------------------

URL="http://$SERVER:$PORT"
HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT=""
for p in "$HERE/qingyu-web" "$HERE/阶段2/qingyu-web" "$HERE/.." "$HOME/Desktop/qingyu-web"; do
  if [ -f "$p/deploy/serve.py" ] && [ -f "$p/deploy/web/index.html" ]; then PROJECT="$(cd "$p" && pwd)"; break; fi
done

bold() { printf "\033[1m%s\033[0m\n" "$*"; }
ok()   { printf "  \033[32m✓\033[0m %s\n" "$*"; }
info() { printf "  · %s\n" "$*"; }
fail() {
  printf "\n  \033[31m✗ %s\033[0m\n" "$1"
  [ -n "${2:-}" ] && printf "%b\n" "$2"
  printf "\n按回车键关闭窗口…"; read -r _
  exit 1
}

CTL="$(mktemp -u /tmp/qingyu-ssh.XXXXXX)"
SSH_OPTS=(-p "$SSH_PORT" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10
          -o ServerAliveInterval=15 -o ControlPath="$CTL")
rssh() { ssh "${SSH_OPTS[@]}" "$ACCOUNT@$SERVER" "$@"; }
cleanup() { ssh "${SSH_OPTS[@]}" -O exit "$ACCOUNT@$SERVER" >/dev/null 2>&1; rm -f "$CTL"; }
trap cleanup EXIT

clear
bold "晴雨 · 部署到学校服务器"
echo  "服务器：$ACCOUNT@$SERVER    端口：$PORT"
echo
[ -n "$PROJECT" ] || fail "找不到 qingyu-web 项目文件夹" "  请把这个脚本放在「阶段2」文件夹旁边，或者和 qingyu-web 文件夹放在同一个位置。"
echo "项目位置：$PROJECT"
echo

# ---------------------------------------------------------------- 1. 网络
# 用 bash 自带的 /dev/tcp 测端口，最多等 $3 秒（macOS 的 nc 在连不上时可能卡一分多钟）
# 返回 0=端口开放  1=被拒绝（说明服务器在线）  2=网络不可达  124=超时没回应
port_open() {
  local err; err="$(mktemp /tmp/qingyu-net.XXXXXX)"
  ( exec 3<>"/dev/tcp/$1/$2" ) 2>"$err" &
  local pid=$! i=0 rc=124
  while [ $i -lt $(( $3 * 10 )) ]; do
    if ! kill -0 $pid 2>/dev/null; then wait $pid; rc=$?; break; fi
    sleep 0.1; i=$((i + 1))
  done
  if [ $rc = 124 ]; then kill $pid 2>/dev/null; wait $pid 2>/dev/null
  elif [ $rc != 0 ]; then
    if grep -qi "refused" "$err"; then rc=1; elif grep -qi "timed out" "$err"; then rc=124; else rc=2; fi
  fi
  rm -f "$err"; return $rc
}

bold "1/5 检查网络"
LOCAL_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')"
info "这台电脑的 IP：${LOCAL_IP:-未获取到（可能没联网）}"
info "正在连接 $SERVER 的 SSH 端口 ${SSH_PORT}（最多等 5 秒）…"
port_open "$SERVER" "$SSH_PORT" 5; RC=$?
if [ $RC -ne 0 ] && [ $RC -ne 1 ] && [ -n "$FALLBACK_IP" ] && [ "$FALLBACK_IP" != "$SERVER" ]; then
  info "用主机名连不上，改用 IP ${FALLBACK_IP} 再试一次…"
  port_open "$FALLBACK_IP" "$SSH_PORT" 5; RC=$?
  if [ $RC -eq 0 ]; then SERVER="$FALLBACK_IP"; URL="http://$SERVER:$PORT"; fi
fi
if [ $RC -ne 0 ]; then
  port_open "$SERVER" "$PORT" 3; WEB=$?
  if [ $RC -eq 1 ]; then
    fail "服务器在线，但拒绝了 SSH 端口 $SSH_PORT 的连接" \
"  SSH 端口可能不是 ${SSH_PORT}。请向老师确认 SSH 端口号，
  然后用文本编辑打开这个脚本，把开头 SSH_PORT 那一行里的 20002 改成正确端口。"
  elif [ $WEB -eq 0 ] || [ $WEB -eq 1 ]; then
    fail "服务器在线，但 SSH 端口 $SSH_PORT 没有回应" \
"  服务器能连上（$PORT 端口有回应），只是 SSH 被防火墙拦住或端口不是 ${SSH_PORT}。
  请向老师确认：登录服务器用的 SSH 端口是多少？是否需要先连实验室网络或 VPN？"
  else
    fail "连不上服务器 ${SERVER}（$([ $RC = 124 ] && echo 5 秒内没有任何回应 || echo 网络不可达)）" \
"  服务器在学校内网里，只有在校园网里才能连上。请检查：
    · 这台电脑连的是校园网吗？（这台电脑的 IP：${LOCAL_IP:-未知}）
      手机热点、宿舍运营商宽带、家里网络都连不上；在校外要先连学校 VPN
    · 有的服务器只允许实验室网络访问，可以问老师需要连哪个网络
  也可以在"终端"里运行  ping -c 3 $SERVER  看看有没有回应，把结果截图发给 Claude。"
  fi
fi
ok "能连到 $SERVER:$SSH_PORT"

# ---------------------------------------------------------------- 2. 登录
bold "2/5 登录服务器"
echo  "  等出现 “password:” 提示后再输入密码（输入时屏幕不会显示），输完按回车。"
echo  "  如果还没出现 password: 提示，请不要输入。"
SSH_ERR="$(mktemp -t qy_ssh)"
if ! ssh "${SSH_OPTS[@]}" -o ControlMaster=yes -o ControlPersist=600 \
       -o PreferredAuthentications="$AUTH" -o NumberOfPasswordPrompts=3 \
       -fN "$ACCOUNT@$SERVER" 2> >(tee "$SSH_ERR" >&2); then
  sleep 0.2
  if grep -qi -E "banner exchange|timed out" "$SSH_ERR"; then
    fail "服务器没有响应" "  能连上 ${SERVER}:${SSH_PORT}，但服务器一直没有回应（还没到输密码那一步）。
  这通常是服务器停机、重启或维护中，与密码无关。请稍后再试，或联系老师确认服务器状态。"
  elif grep -qi "IDENTIFICATION HAS CHANGED\|Host key verification failed" "$SSH_ERR"; then
    fail "这台电脑记着的服务器“指纹”和现在的对不上" "  服务器换过机器或重装过系统时会这样（老师 12 月通知过换 IP）。
  先向老师或同学确认服务器确实换过，然后打开“终端”运行下面这一行，再重新双击本脚本：
    ssh-keygen -R \"[${SERVER}]:${SSH_PORT}\""
  elif grep -qi "refused" "$SSH_ERR"; then
    fail "SSH 端口拒绝连接" "  ${SERVER}:${SSH_PORT} 没有在运行 SSH，请向老师确认登录端口。"
  else
    fail "登录失败" "  请检查密码是否正确，或向老师确认账号 ${ACCOUNT} 是否可用。"
  fi
fi
rm -f "$SSH_ERR"
INFO="$(rssh 'echo "$(uname -s) $(uname -m) · $(command -v python3 >/dev/null && python3 --version 2>&1 || echo 无python3)"')"
ok "已登录（服务器：${INFO}）"

# ---------------------------------------------------------------- 3. 上传
bold "3/5 上传项目"
info "清理服务器上的旧文件（保留已安装的依赖）…"
# 服务器上已有的资讯数据库（backend/data/intel.db）不删；本机有同名文件时，下面上传会用本机的覆盖它
rssh 'mkdir -p ~/qingyu && rm -rf ~/qingyu/backend/app ~/qingyu/backend/data/mock ~/qingyu/backend/data/intel_samples ~/qingyu/backend/data/media_works.json ~/qingyu/deploy' \
  || fail "无法在服务器上创建目录"
if [ -f "$PROJECT/backend/data/intel.db" ]; then
  info "连同本机已抓取的资讯数据库一起上传（服务器抓不了外网时，线上页面靠它显示资讯）"
else
  info "本机还没有抓过资讯（没有 backend/data/intel.db），这次只上传代码"
fi
info "上传中…"
( cd "$PROJECT" && COPYFILE_DISABLE=1 tar -czf - \
    --exclude '__pycache__' --exclude '.DS_Store' --exclude '*.pyc' \
    backend/app backend/data backend/requirements.txt deploy ) \
  | rssh 'tar -xzf - -C ~/qingyu' \
  || fail "上传失败" "  网络可能中断了，请重新双击运行。"
ok "上传完成"

# ---------------------------------------------------------------- 4. 安装并启动
bold "4/5 在服务器上安装并启动"
OUT="$(rssh "sh ~/qingyu/deploy/remote.sh $PORT" 2>&1)"
echo "$OUT" | grep -v '^OK \|^ERR \|^NET \|^DB ' | sed 's/^/  /'
if ! echo "$OUT" | grep -q '^OK '; then
  fail "服务器上启动失败" "$(echo "$OUT" | grep '^ERR ' | sed 's/^ERR /  原因：/')
  把这个窗口的内容截图发给 Claude，或发给老师看。"
fi
MODE="$(echo "$OUT" | grep '^OK ' | awk '{print $2}')"
NET="$(echo "$OUT" | grep '^NET ' | awk '{print $2}')"
DBN="$(echo "$OUT" | grep '^DB ' | awk '{print $2}')"
ok "已在服务器上启动（模式：${MODE}）"

# 服务器访问不了外网、库里又没有资讯时：在这台电脑上抓一次传媒板块的资讯，传上去
if [ "$NET" = "no" ] && [ "${DBN:-0}" = "0" ]; then
  echo
  bold "补一步：服务器访问不了外网，改在这台电脑上抓一次资讯传上去（约 3 分钟）"
  LPY=""
  for c in python3.13 python3.12 python3.11 python3.10 python3.9 python3; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 6) else 1)' 2>/dev/null; then
      LPY="$(command -v "$c")"; break
    fi
  done
  TMPDB="$(mktemp -d /tmp/qingyu-intel.XXXXXX)"
  if [ -z "$LPY" ]; then
    info "这台电脑上没找到 Python 3，跳过。线上页面暂时没有资讯，行情和其他功能不受影响。"
  elif ( cd "$PROJECT/backend" && INTEL_DB="$TMPDB/intel.db" PYTHONDONTWRITEBYTECODE=1 "$LPY" scripts/prefetch_media.py ${QY_PREFETCH_LIMIT:-} ) \
       && [ -s "$TMPDB/intel.db" ] \
       && rssh 'cat > ~/qingyu/backend/data/intel.db.new && mv ~/qingyu/backend/data/intel.db.new ~/qingyu/backend/data/intel.db' < "$TMPDB/intel.db"; then
    OUT2="$(rssh "sh ~/qingyu/deploy/remote.sh $PORT" 2>&1)"
    if echo "$OUT2" | grep -q '^OK '; then
      ok "资讯已传到服务器（共 $(echo "$OUT2" | grep '^DB ' | awk '{print $2}') 条），服务已重新启动"
    else
      fail "上传资讯后重新启动失败" "$(echo "$OUT2" | grep '^ERR ' | sed 's/^ERR /  原因：/')"
    fi
  else
    info "这次没抓到或没传上去。线上页面暂时没有资讯，行情和其他功能不受影响；换个时间重新双击本脚本即可重试。"
  fi
  rm -rf "$TMPDB"
fi

# ---------------------------------------------------------------- 5. 验证
bold "5/5 从这台电脑访问验证"
REACH=""
for i in 1 2 3 4 5; do
  if curl -fsS --max-time 5 "$URL/api/health" >/dev/null 2>&1; then REACH=1; break; fi
  sleep 1
done
if [ -z "$REACH" ]; then
  fail "服务器上已经运行，但这台电脑访问不到 $URL" \
"  可能是学校防火墙没有开放 $PORT 端口。可以这样确认：
    · 请老师确认分配给你的端口是不是 ${PORT}（如果不是，改脚本开头的 PORT 后重新双击）
    · 或问老师 test_server1753.py 测试页能否从你的电脑打开"
fi
TITLE="$(curl -fsS --max-time 5 "$URL/s/300251" | grep -o '<title>[^<]*' | sed 's/<title>//')"
QUOTE="$(curl -fsS --max-time 5 "$URL/api/quote/300251" | grep -o '"name":"[^"]*","exchange[^,]*' | head -1)"
ok "网页可访问：$TITLE"
ok "接口可访问：/api/quote/300251 → ${QUOTE:-有返回}"
open "$URL/" 2>/dev/null

echo
bold "部署完成。"
echo  "  在线访问链接：$URL"
[ "$MODE" = "fastapi" ] && echo "  接口文档：    $URL/docs"
echo  "  校园网内的电脑都能打开。服务器上的程序会一直运行，关掉这个窗口不影响。"
if [ "$NET" = "yes" ]; then
  echo "  服务器可以访问外网：在网页上点「更新资讯」「更新板块资讯」就会抓取。"
else
  echo "  服务器访问不了外网：线上行情是模拟数据，资讯是从这台电脑传上去的；抓取过程请在本机演示。"
fi
echo  "  以后改了代码，重新双击这个脚本即可更新。"
printf "\n按回车键关闭窗口…"; read -r _
