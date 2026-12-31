#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
APP="/Applications/Antigravity.app"
PLUGIN_DIR="$HOME/.gemini/config/plugins/rhinelab-dew"
DATA_DIR="$HOME/.gemini/antigravity/sidecar_data/rhinelab-dew/opening/data"
PORT_FILE="$HOME/Library/Application Support/Antigravity/DevToolsActivePort"

echo ""
echo "  晨露 / Morning Dew · macOS 环境与状态自检"
echo "  =============================================="
echo ""

status=0
if [ -d "$APP" ]; then
  VER="$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$APP/Contents/Info.plist" 2>/dev/null || echo '未知')"
  SIG="$(/usr/bin/codesign -dvv "$APP" 2>&1 | grep -m1 'TeamIdentifier=' || echo '未签名')"
  echo "  [OK] Antigravity.app    版本 $VER ($SIG)"
else
  echo "  [!!] Antigravity.app    未找到"
  status=1
fi

NODE_BIN=""
for cand in "/opt/homebrew/bin/node" "$(command -v node 2>/dev/null || true)" "/usr/local/bin/node" "$HOME/Library/Application Support/Antigravity/bin/agy-node"; do
  if [ -n "$cand" ] && [ -x "$cand" ] && NVER="$("$cand" -e 'if (Number.parseInt(process.versions.node, 10)<22 || typeof WebSocket!=="function") process.exit(1);console.log("v"+process.versions.node)' 2>/dev/null)"; then
    NODE_BIN="$cand"
    break
  fi
done
if [ -n "$NODE_BIN" ]; then
  echo "  [OK] Node 运行环境      $NVER ($NODE_BIN)"
else
  echo "  [!!] Node 运行环境      未找到支持 WebSocket 的 Node 22+ 或 agy-node"
  status=1
fi

/usr/bin/env python3 "$ROOT/maintenance.py" check || status=1

if [ -x "$PLUGIN_DIR/native/DewAudio" ] && [ "$("$PLUGIN_DIR/native/DewAudio" --inspect 2>/dev/null)" = "ok" ]; then
  echo "  [OK] 开屏音频助手       native/DewAudio (CoreAudio / AVFoundation)"
else
  echo "  [!!] 开屏音频助手       异常或缺失"
  status=1
fi

LOC_BIN="$PLUGIN_DIR/native/DewLocation.app/Contents/MacOS/DewLocation"
if [ -x "$LOC_BIN" ] && LOC="$("$LOC_BIN" --inspect 2>/dev/null)" && [[ "$LOC" == *'"inspect":true'* ]]; then
  echo "  [OK] 单次定位助手       native/DewLocation.app ($LOC)"
else
  echo "  [!!] 单次定位助手       异常或缺失"
  status=1
fi

AGY_BIN=""
for cand in "$DATA_DIR/usage-macos/agy" "/Applications/Gemini.app/Contents/Helpers/agy" "/opt/homebrew/bin/agy" "/usr/local/bin/agy"; do
  if [ -x "$cand" ]; then AGY_BIN="$cand"; break; fi
done
if [ -n "$AGY_BIN" ]; then
  echo "  [信息] 额度查询 CLI       已找到候选文件，查询时另行核验签名 ($AGY_BIN)"
else
  echo "  [--] 额度查询 CLI       未检测到（其余主题/提醒功能不受影响）"
fi

if [ -f "$PORT_FILE" ]; then
  PORT="$(head -n 1 "$PORT_FILE" 2>/dev/null || true)"
  echo "  [OK] 本机调试端口       已就绪 (127.0.0.1:$PORT)"
else
  echo "  [--] 本机调试端口       未开启（请完全退出 Antigravity 后使用 Start.command 或「Antigravity · 晨露.app」启动）"
fi

if [ -f "$DATA_DIR/status.json" ]; then
  echo "  [INFO] Sidecar 状态     $(tr '\n' ' ' < "$DATA_DIR/status.json")"
else
  echo "  [--] Sidecar 状态       尚未运行过（启用插件并重启 Antigravity 后生成）"
fi
if [ -f "$DATA_DIR/notification.log" ]; then
  echo "  [INFO] 最近播报日志     $(tail -n 1 "$DATA_DIR/notification.log")"
fi
echo ""
exit "$status"
