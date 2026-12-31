#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"

if /usr/bin/pgrep -x "Antigravity" >/dev/null 2>&1; then
  echo "[提示] 请先按 ⌘+Q 完全退出 Antigravity 后再执行卸载。"
  exit 1
fi

exec /usr/bin/env python3 "$ROOT/maintenance.py" uninstall "$@"
