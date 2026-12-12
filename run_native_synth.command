#!/bin/sh
set -eu

# Kompilira Swift aplikaciju u privremenoj radnoj mapi i pokreće je s korijenom projekta.
PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
APP_DIRECTORY="$(mktemp -d "${TMPDIR:-/tmp}/KemijskiSynthNative.XXXXXX")"
APP_BINARY="$APP_DIRECTORY/Kemijski Synth"

cleanup() {
  rm -f "$APP_BINARY"
  rmdir "$APP_DIRECTORY"
}
trap cleanup EXIT HUP INT TERM

swiftc -parse-as-library -swift-version 5 \
  -framework SwiftUI \
  -framework AVFoundation \
  "$PROJECT_ROOT/KemijskiSynthNative.swift" \
  -o "$APP_BINARY"

"$APP_BINARY" "$PROJECT_ROOT"
