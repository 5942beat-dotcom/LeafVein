#!/usr/bin/env bash
set -euo pipefail

APP="/Applications/Antigravity.app"
PORT_FILE="$HOME/Library/Application Support/Antigravity/DevToolsActivePort"

alert() {
  /usr/bin/osascript -e "display alert \"$1\" message \"$2\" as warning buttons {\"好\"} default button \"好\"" >/dev/null 2>&1 || true
}

if [ ! -d "$APP" ]; then
  alert "未找到 Antigravity" "请先安装 Google Antigravity 到 /Applications/Antigravity.app。"
  exit 1
fi

CODESIGN_INFO="$(/usr/bin/codesign -dvv "$APP" 2>&1 || true)"
if ! printf '%s\n' "$CODESIGN_INFO" | grep -q "TeamIdentifier=EQHXZ8M8AV"; then
  alert "签名校验失败" "无法核实 /Applications/Antigravity.app 的 Google LLC 签名，已取消启动。"
  exit 1
fi

if /usr/bin/pgrep -x "Antigravity" >/dev/null 2>&1; then
  if [ -f "$PORT_FILE" ]; then
    /usr/bin/open -a "$APP"
    exit 0
  else
    alert "请先完全退出 Antigravity" "Antigravity 当前未开启本机调试连接。请先保存工作，按 ⌘+Q 完全退出 Antigravity，再重新双击「Antigravity · 晨露」。"
    exit 0
  fi
fi

CHOICE="$(/usr/bin/osascript -e 'button returned of (display dialog "为显示晨露双环、开屏、壁纸与语音提醒，本次启动将为官方 Antigravity 开启随机本机回环调试端口（127.0.0.1）。完全退出后连接结束。\n\n仅在可信个人电脑使用，勿转发端口。" with title "晨露 · Morning Dew 1.0.1" buttons {"取消", "同意并启动"} default button "同意并启动" cancel button "取消")' 2>/dev/null || echo '取消')"

if [ "$CHOICE" != "同意并启动" ]; then
  exit 0
fi

/usr/bin/open -na "$APP" --args --remote-debugging-address=127.0.0.1 --remote-debugging-port=0
