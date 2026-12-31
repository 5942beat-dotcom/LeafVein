#!/usr/bin/env bash
set -euo pipefail

# Build code-only macOS Apple Silicon (arm64 / macOS 14.0+) Morning Dew 1.0.2 package.
# Contains zero copyrighted media, zero Google binaries, and zero user data.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
VERSION="1.0.2"
MAC_REVISION="1.0.2-preview.1"
TARGET_ARCH="arm64"
MIN_MACOS="14.0"
BUILD_DIR="$SCRIPT_DIR/build"
DIST_DIR="$SCRIPT_DIR/dist"
PKG_NAME="MorningDew-Mac-${MAC_REVISION}-${TARGET_ARCH}"
STAGE_DIR="$BUILD_DIR/$PKG_NAME"
ZIP_PATH="$DIST_DIR/${PKG_NAME}.zip"
SHA_PATH="${ZIP_PATH}.sha256"

NATIVE_ONLY=0
if [ "${1:-}" = "--native-only" ]; then
  NATIVE_ONLY=1
fi

if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
  echo "[错误] 请在 Apple Silicon (arm64) Mac 上运行 build.sh。" >&2
  exit 1
fi

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/DewLocation.app/Contents/MacOS"

echo "==> 编译 native/DewAudio (target: ${TARGET_ARCH}-apple-macos${MIN_MACOS})"
swiftc -O -target "${TARGET_ARCH}-apple-macos${MIN_MACOS}" \
  -framework AVFoundation -framework CoreMedia -framework Foundation \
  "$SCRIPT_DIR/DewAudio.swift" -o "$BUILD_DIR/DewAudio"
chmod 755 "$BUILD_DIR/DewAudio"
codesign --force --sign - "$BUILD_DIR/DewAudio"

echo "==> 编译 native/DewLocation.app (target: ${TARGET_ARCH}-apple-macos${MIN_MACOS})"
cat > "$BUILD_DIR/DewLocation.app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>DewLocation</string>
  <key>CFBundleIdentifier</key><string>com.rhinelab.dew.location</string>
  <key>CFBundleName</key><string>晨露定位助手</string>
  <key>CFBundleDisplayName</key><string>晨露 · 日出日落定位</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key><string>${MIN_MACOS}</string>
  <key>LSUIElement</key><true/>
  <key>NSLocationUsageDescription</key>
  <string>仅向 macOS 请求一次当前位置，用于计算晨露日出和日落时间。本机只保留取整到 0.1° 的坐标，不持续跟踪。</string>
</dict>
</plist>
PLIST

swiftc -O -target "${TARGET_ARCH}-apple-macos${MIN_MACOS}" \
  -framework AppKit -framework CoreLocation -framework Foundation \
  "$SCRIPT_DIR/DewLocation.swift" -o "$BUILD_DIR/DewLocation.app/Contents/MacOS/DewLocation"
chmod 755 "$BUILD_DIR/DewLocation.app/Contents/MacOS/DewLocation"
codesign --force --deep --sign - "$BUILD_DIR/DewLocation.app"

"$BUILD_DIR/DewAudio" --inspect | grep -qx "ok"
"$BUILD_DIR/DewLocation.app/Contents/MacOS/DewLocation" --inspect | grep -q '"inspect":true'

if [ "$NATIVE_ONLY" -eq 1 ]; then
  echo "[OK] 原生助手编译完成: $BUILD_DIR"
  exit 0
fi

echo "==> 生成图形启动器 Antigravity · 晨露.app"
LAUNCHER_APP="$BUILD_DIR/Antigravity · 晨露.app"
mkdir -p "$LAUNCHER_APP/Contents/MacOS" "$LAUNCHER_APP/Contents/Resources"
cp "$SCRIPT_DIR/scripts/LaunchMorningDew.sh" "$LAUNCHER_APP/Contents/MacOS/LaunchMorningDew"
chmod 755 "$LAUNCHER_APP/Contents/MacOS/LaunchMorningDew"
cat > "$LAUNCHER_APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>LaunchMorningDew</string>
  <key>CFBundleIdentifier</key><string>com.rhinelab.dew.launcher</string>
  <key>CFBundleName</key><string>Antigravity · 晨露</string>
  <key>CFBundleDisplayName</key><string>Antigravity · 晨露</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key><string>${MIN_MACOS}</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST
codesign --force --deep --sign - "$LAUNCHER_APP"

echo "==> 组装纯代码 macOS 安装包（不含第三方素材）"
mkdir -p "$STAGE_DIR/native" "$STAGE_DIR/scripts" "$DIST_DIR"
cp "$BUILD_DIR/DewAudio" "$STAGE_DIR/native/DewAudio"
cp -R "$BUILD_DIR/DewLocation.app" "$STAGE_DIR/native/DewLocation.app"
cp -R "$LAUNCHER_APP" "$STAGE_DIR/Antigravity · 晨露.app"
cp "$SCRIPT_DIR/install.py" "$STAGE_DIR/scripts/install.py"
cp "$SCRIPT_DIR/scripts/maintenance.py" "$STAGE_DIR/scripts/maintenance.py"
cp "$SCRIPT_DIR/usage-macos.mjs" "$STAGE_DIR/scripts/usage-macos.mjs"
cp "$SCRIPT_DIR/alerts-macos.mjs" "$STAGE_DIR/scripts/alerts-macos.mjs"
cp "$SCRIPT_DIR/scripts/Install.command" "$STAGE_DIR/Install.command"
cp "$SCRIPT_DIR/scripts/Start.command" "$STAGE_DIR/scripts/Start.command"
cp "$SCRIPT_DIR/scripts/Check.command" "$STAGE_DIR/scripts/Check.command"
cp "$SCRIPT_DIR/scripts/Uninstall.command" "$STAGE_DIR/scripts/Uninstall.command"
cp "$SCRIPT_DIR/scripts/Restore.command" "$STAGE_DIR/scripts/Restore.command"
cp "$SCRIPT_DIR/scripts/LaunchMorningDew.sh" "$STAGE_DIR/scripts/LaunchMorningDew.sh"
cp "$SCRIPT_DIR/README.md" "$STAGE_DIR/README.md"
cp "$REPO_ROOT/LICENSE" "$STAGE_DIR/LICENSE"
cp "$REPO_ROOT/THIRD_PARTY_NOTICES.md" "$STAGE_DIR/THIRD_PARTY_NOTICES.md"
cp -R "$REPO_ROOT/legal" "$STAGE_DIR/legal"
chmod 755 "$STAGE_DIR/Install.command" "$STAGE_DIR/scripts/"*.command "$STAGE_DIR/scripts/LaunchMorningDew.sh" "$STAGE_DIR/native/DewAudio"

rm -f "$ZIP_PATH" "$SHA_PATH"
(cd "$BUILD_DIR" && ditto -c -k --keepParent "$PKG_NAME" "$ZIP_PATH")
(cd "$DIST_DIR" && shasum -a 256 "$(basename "$ZIP_PATH")" > "$(basename "$SHA_PATH")")

echo ""
echo "[OK] macOS 安装包构建完成:"
ls -lh "$ZIP_PATH" "$SHA_PATH"
cat "$SHA_PATH"
