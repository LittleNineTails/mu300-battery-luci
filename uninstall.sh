#!/bin/sh
set -eu
test "$(id -u)" = 0
/etc/init.d/mu300-battery stop 2>/dev/null || true
/etc/init.d/mu300-battery disable 2>/dev/null || true
/etc/init.d/mu300-battery-pwm stop 2>/dev/null || true
/etc/init.d/mu300-battery-pwm disable 2>/dev/null || true
/etc/init.d/mu300-battery-fasttemp stop 2>/dev/null || true
/etc/init.d/mu300-battery-fasttemp disable 2>/dev/null || true
H=/www/luci-static/resources/view/mu300/home.js
B=/usr/lib/mu300/home.js.before-battery-luci
[ -f "$B" ] && cp -p "$B" "$H"
rm -f /usr/libexec/mu300-battery /usr/libexec/mu300-battery-pwm /usr/libexec/mu300-battery-fasttemp /usr/libexec/rpcd/mu300battery \
  /etc/init.d/mu300-battery /etc/init.d/mu300-battery-pwm /etc/init.d/mu300-battery-fasttemp \
  /usr/share/luci/menu.d/luci-app-mu300-battery.json \
  /usr/share/rpcd/acl.d/luci-app-mu300-battery.json \
  /www/luci-static/resources/view/mu300-battery/status.js \
  /www/luci-static/resources/view/mu300-battery/status-v*.js \
  /www/luci-static/resources/view/status/include/06_mu300_battery.js \
  /usr/lib/lua/luci/i18n/mu300battery.*.lmo \
  /run/mu300-battery/guard-taken /run/mu300-battery/we-off
rm -rf /run/mu300-battery
rm -f /tmp/luci-indexcache /tmp/luci-indexcache.*.json
/etc/init.d/rpcd restart
echo "MU300 battery plugin removed (configuration in /etc/mu300/battery.conf kept)."
