#!/usr/bin/env bash
set -euo pipefail

APP="/Applications/Antigravity.app"
PORT_FILE="$HOME/Library/Application Support/Antigravity/DevToolsActivePort"
PLUGIN_DIR="$HOME/.gemini/config/plugins/rhinelab-dew"

echo ""
echo "  晨露 / Morning Dew 1.0.1 · macOS 启动器"
echo "  Google Antigravity 桌面端（Apple Silicon）"
echo ""

if [ ! -d "$PLUGIN_DIR" ]; then
  echo "  [错误] 未检测到已安装的插件目录：$PLUGIN_DIR"
  exit 1
fi

if [ ! -d "$APP" ]; then
  echo "  [错误] 未找到 $APP，请先安装 Google Antigravity。"
  exit 1
fi

CODESIGN_INFO="$(/usr/bin/codesign -dvv "$APP" 2>&1 || true)"
if ! printf '%s\n' "$CODESIGN_INFO" | grep -q "TeamIdentifier=EQHXZ8M8AV"; then
  echo "  [错误] 无法核实 Antigravity.app 的 Google LLC 签名，已取消启动。"
  exit 1
fi

if /usr/bin/pgrep -x "Antigravity" >/dev/null 2>&1; then
  if [ -f "$PORT_FILE" ]; then
    echo "  Antigravity 已在调试模式运行，正在切到前台..."
    open -a "$APP"
    exit 0
  else
    echo "  [提示] Antigravity 当前正在运行，但未开启本机调试端口。"
    echo "  请先保存工作，按 ⌘+Q 完全退出 Antigravity，然后再运行本启动器。"
    exit 1
  fi
fi

echo "  为显示双环、开屏、壁纸与语音提醒，晨露需要在本次启动时开启本机调试连接："
echo "    --remote-debugging-address=127.0.0.1 --remote-debugging-port=0"
echo "  使用随机本机回环端口，仅限本机访问；完全退出 Antigravity 后连接结束。"
echo "  仅在可信的个人电脑上使用，切勿对外转发该端口。"
echo ""

if [ "${1:-}" != "--yes" ]; then
  printf "  同意并启动本次会话？输入 Y 确认，直接回车取消 [y/N]: "
  read -r reply || reply=""
  if [ "$reply" != "Y" ] && [ "$reply" != "y" ]; then
    echo "  已取消，未启动 Antigravity。"
    exit 0
  fi
else
  shift
fi

echo "  正在启动 Antigravity..."
open -na "$APP" --args --remote-debugging-address=127.0.0.1 --remote-debugging-port=0 "$@"
echo "  已请求启动！进入工作区后，点击右下角双环或按 ⌥ + ⇧ + D（Option + Shift + D）打开晨露设置。"
