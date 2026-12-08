#!/usr/bin/env bash
# PhotoCraft 伴生面板 macOS pkg 结构校验（不需要 root）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PKG_DIR="$ROOT/installer/photocraft"
INSTALLER="$PKG_DIR/PhotoCraft-LayerTool-"-mac-universal.pkg
UNINSTALLER="$PKG_DIR/PhotoCraft-LayerTool-"-uninstaller.pkg

fail() { echo "[FAIL] $*" >&2; exit 1; }
ok() { echo "[ OK ] $*"; }

[[ "$(uname -s)" == "Darwin" ]] || fail "only macOS can verify pkg"

install_pkg=$(ls "$PKG_DIR"/PhotoCraft-LayerTool-*-mac-universal.pkg 2>/dev/null | head -1 || true)
uninstall_pkg=$(ls "$PKG_DIR"/PhotoCraft-LayerTool-*-uninstaller.pkg 2>/dev/null | head -1 || true)
[[ -n "$install_pkg" ]] || fail "安装包不存在，请先 npm run package:photocraft"
[[ -n "$uninstall_pkg" ]] || fail "卸载包不存在"

dominfo="$(installer -pkg "$install_pkg" -dominfo 2>&1 || true)"
grep -q "LocalSystem" <<<"$dominfo" || fail "pkg 不是系统域安装（应装到 /Applications）：${dominfo}"
ok "系统域安装（${dominfo}）"

payload="$(pkgutil --payload-files "$install_pkg" 2>&1 || true)"
grep -q "Applications/PhotoCraft Layer Export.app/Contents/MacOS/PhotoCraft Layer Export" <<<"$payload" \
  || fail "payload 缺少 app 可执行文件"
grep -q "Contents/Resources/app.asar" <<<"$payload" || fail "payload 缺少 app.asar"
ok "payload 包含 app 与 app.asar"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
pkgutil --expand-full "$install_pkg" "$tmp/install" >/dev/null 2>&1 || fail "无法展开安装包"
info="$tmp/install/photocraft-comp.pkg/PackageInfo"
[[ -f "$info" ]] || fail "安装包缺少 PackageInfo"
grep -q 'relocatable="false"' "$info" || fail "安装包仍是可重定位（会被 Installer 装到旧开发构建路径）"
grep -q 'install-location="/"' "$info" || fail "安装包 install-location 不是 /"
ok "非重定位，固定安装到 /Applications"

pkgutil --expand-full "$uninstall_pkg" "$tmp/uninstall" >/dev/null 2>&1 || fail "无法展开卸载包"
post="$(find "$tmp/uninstall" -name postinstall | head -1)"
grep -q "pkgutil --forget com.exportlayertool.photocraft" "$post" || fail "卸载包未清理 receipt"
ok "卸载包清理 receipt"

grep -q "PhotoCraft Layer Export.app" <<<"$(pkgutil --payload-files "$uninstall_pkg" 2>&1 || true)" \
  && fail "卸载包不应带 payload" || true
ok "卸载包无 payload（由 postinstall 删除）"

echo "全部通过"
