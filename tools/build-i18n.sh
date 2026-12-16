#!/bin/sh
# Compile po/<lang>/mu300battery.po into LuCI .lmo catalogs.
set -eu
cd "$(dirname "$0")/.."
mkdir -p usr/lib/lua/luci/i18n
for po in po/*/mu300battery.po; do
    [ -f "$po" ] || continue
    lang=${po#po/}; lang=${lang%%/*}
    case $lang in
        zh_Hans) code=zh-cn ;;
        pt_BR) code=pt-br ;;
        zh_Hant) code=zh-tw ;;
        *) code=$lang ;;
    esac
    python3 tools/po2lmo.py "$po" "usr/lib/lua/luci/i18n/mu300battery.$code.lmo"
done
