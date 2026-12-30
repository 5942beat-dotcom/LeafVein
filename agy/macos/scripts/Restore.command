#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$HOME/.gemini/config/plugins/rhinelab-dew"
BACKUP_ROOT="$HOME/.gemini/morning-dew-backups"

if /usr/bin/pgrep -x "Antigravity" >/dev/null 2>&1; then
  echo "[提示] 请先按 ⌘+Q 完全退出 Antigravity 后再执行还原。"
  exit 1
fi

if [ ! -d "$BACKUP_ROOT" ]; then
  echo "没有找到可还原的备份目录：$BACKUP_ROOT"
  exit 1
fi

LATEST="$(ls -1 "$BACKUP_ROOT" | sort -r | head -n 1 || true)"
if [ -z "$LATEST" ] || [ ! -d "$BACKUP_ROOT/$LATEST/rhinelab-dew" ]; then
  echo "没有找到有效的晨露备份。"
  exit 1
fi

if [ -d "$PLUGIN_DIR" ]; then
  STAMP="$(date -u +%Y%m%d-%H%M%S)-pre-restore"
  mkdir -p "$BACKUP_ROOT/$STAMP"
  mv "$PLUGIN_DIR" "$BACKUP_ROOT/$STAMP/rhinelab-dew"
fi

mkdir -p "$(dirname "$PLUGIN_DIR")"
mv "$BACKUP_ROOT/$LATEST/rhinelab-dew" "$PLUGIN_DIR"
rmdir "$BACKUP_ROOT/$LATEST" 2>/dev/null || true
echo "已从备份 $LATEST 还原晨露插件到：$PLUGIN_DIR"
