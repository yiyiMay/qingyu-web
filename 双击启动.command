#!/bin/bash
# 双击运行：启动晴雨（后端 + 前端）并自动打开浏览器。关闭窗口即停止。
# 第一次如果提示"无法打开"：右键点这个文件 → 打开。
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$HERE/scripts/start-mac.sh" ]; then
  exec bash "$HERE/scripts/start-mac.sh"
fi
echo "找不到 scripts/start-mac.sh。请确认这个文件还在 qingyu-web 项目文件夹里。"
printf "按回车键关闭窗口…"; read -r _
