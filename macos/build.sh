#!/bin/bash
# Build in a fresh output directory. No deployment, downloads or settings changes.
set -eu
cd "$(dirname "$0")"
out="${1:-build}"
app="$out/LeafVein Mac.app"
if [ -e "$app" ]; then echo 'Choose a new output folder.' >&2; exit 1; fi
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
resources="$app/Contents/Resources"
cp Info.plist "$app/Contents/"
cp index.html mac.css mac.js install_assets.py status.py prefs.py theme.py README.md "$resources/"
cp ../LICENSE ../THIRD_PARTY_NOTICES.md "$resources/"
cp -R ../legal "$resources/"
flags=()
if [ "${LV_TEST_BUILD:-0}" = 1 ]; then flags+=(-DLV_TEST); fi
xcrun clang -arch arm64 -mmacosx-version-min=14.0 -Wall -Werror=unguarded-availability-new \
  -O2 -fobjc-arc -framework Cocoa -framework Carbon -framework WebKit -framework AVFoundation \
  -framework CoreLocation -framework UniformTypeIdentifiers ${flags[@]+"${flags[@]}"} LeafVein.m \
  -o "$app/Contents/MacOS/LeafVein"
codesign --force --sign - "$app"
codesign --verify --strict --verbose "$app"
xcrun vtool -show-build "$app/Contents/MacOS/LeafVein"
