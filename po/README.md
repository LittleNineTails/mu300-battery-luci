# Languages

The page follows LuCI's selected language automatically; there is no language switch in the plugin.
English is the source language: user-visible strings are English message ids in `_()` calls. The editable
catalogs are `po/<lang>/mu300battery.po`; `tools/build-i18n.sh` compiles them with `tools/po2lmo.py`
(from dikeckaan/mu300-linux, MIT) into `usr/lib/lua/luci/i18n/mu300battery.<LuCI-code>.lmo`.

Included languages:

- `zh_Hans` (LuCI code `zh-cn`, Simplified Chinese)
- `tr` (Turkish)

These are the languages carried by the MU300 OpenWrt image. Other LuCI languages fall back to English; add a
`po/<lang>/mu300battery.po` and a language code mapping in `tools/build-i18n.sh` to support one. Language names and
LuCI codes follow `openwrt/luci-languages.tsv` in the MU300 project.

The menu title `MU300 battery` is translated from the same catalogs. Existing Mu300 message ids used by this page
(`Battery`, `Charger`, `More`, `Now`, `Yes`, `No`, `%d h`, `%d min`, `%s ago`) keep the Mu300 translations so the
two apps share a consistent vocabulary.
