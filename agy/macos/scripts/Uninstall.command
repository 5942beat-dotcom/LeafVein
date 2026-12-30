#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$HOME/.gemini/config/plugins/rhinelab-dew"
BACKUP_ROOT="$HOME/.gemini/morning-dew-backups"

if /usr/bin/pgrep -x "Antigravity" >/dev/null 2>&1; then
  echo "[提示] 请先按 ⌘+Q 完全退出 Antigravity 后再执行卸载。"
  exit 1
fi

if [ ! -d "$PLUGIN_DIR" ]; then
  echo "未发现已安装的晨露插件：$PLUGIN_DIR"
  exit 0
fi

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DEST="$BACKUP_ROOT/$STAMP"
mkdir -p "$DEST"
mv "$PLUGIN_DIR" "$DEST/rhinelab-dew"
echo "已将晨露插件备份并移至：$DEST/rhinelab-dew"
echo "你的个人设置与自定义壁纸仍保留在：$HOME/.gemini/antigravity/sidecar_data/rhinelab-dew"
echo "如需恢复，运行 Restore.command 即可。"
