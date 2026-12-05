#!/bin/bash
# 双击运行：启动晴雨（前端 + 后端）并自动打开浏览器。关闭窗口即停止。
# 这个文件放在桌面上，旁边需要有 qingyu-web 项目文件夹。
HERE="$(cd "$(dirname "$0")" && pwd)"
for p in "$HERE/qingyu-web" "$HERE/.." "$HOME/Desktop/qingyu-web"; do
  if [ -f "$p/scripts/start-mac.sh" ]; then
    exec bash "$p/scripts/start-mac.sh"
  fi
done
echo "找不到 qingyu-web 项目文件夹。请把它和这个启动文件放在同一个位置（例如都放在桌面）。"
printf "按回车键关闭窗口…"; read -r _
