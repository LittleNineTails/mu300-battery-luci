#!/bin/sh
set -eu
cd "$(dirname "$0")"
test "$(id -u)" = 0
mkdir -p /etc/mu300 /usr/libexec/rpcd /etc/init.d \
  /www/luci-static/resources/view/mu300-battery \
  /www/luci-static/resources/view/status/include \
  /usr/share/luci/menu.d /usr/share/rpcd/acl.d /usr/lib/mu300 /usr/lib/lua/luci/i18n
test -e /etc/mu300/battery.conf || cp etc/mu300/battery.conf.example /etc/mu300/battery.conf
chmod 600 /etc/mu300/battery.conf
cp usr/libexec/mu300-battery /usr/libexec/mu300-battery
cp usr/libexec/mu300-battery-pwm /usr/libexec/mu300-battery-pwm
cp usr/libexec/mu300-battery-fasttemp /usr/libexec/mu300-battery-fasttemp
cp usr/libexec/rpcd/mu300battery /usr/libexec/rpcd/mu300battery
cp etc/init.d/mu300-battery /etc/init.d/mu300-battery
cp etc/init.d/mu300-battery-pwm /etc/init.d/mu300-battery-pwm
cp etc/init.d/mu300-battery-fasttemp /etc/init.d/mu300-battery-fasttemp
cp usr/share/luci/menu.d/luci-app-mu300-battery.json /usr/share/luci/menu.d/
cp usr/share/rpcd/acl.d/luci-app-mu300-battery.json /usr/share/rpcd/acl.d/
cp www/luci-static/resources/view/mu300-battery/status.js /www/luci-static/resources/view/mu300-battery/
for f in www/luci-static/resources/view/mu300-battery/status-v*.js; do
  [ -f "$f" ] || continue
  cp "$f" /www/luci-static/resources/view/mu300-battery/
done
cp www/luci-static/resources/view/status/include/06_mu300_battery.js /www/luci-static/resources/view/status/include/
for f in usr/lib/lua/luci/i18n/mu300battery.*.lmo; do [ -f "$f" ] || continue; cp "$f" /usr/lib/lua/luci/i18n/; done
chmod 755 /usr/libexec/mu300-battery /usr/libexec/mu300-battery-pwm /usr/libexec/mu300-battery-fasttemp /usr/libexec/rpcd/mu300battery /etc/init.d/mu300-battery /etc/init.d/mu300-battery-pwm /etc/init.d/mu300-battery-fasttemp
chmod 644 /usr/share/luci/menu.d/luci-app-mu300-battery.json /usr/share/rpcd/acl.d/luci-app-mu300-battery.json \
  /www/luci-static/resources/view/mu300-battery/status.js /www/luci-static/resources/view/mu300-battery/status-v*.js \
  /www/luci-static/resources/view/status/include/06_mu300_battery.js
# hook the dashboard battery card (kept as a small insertion; backup for uninstall)
H=/www/luci-static/resources/view/mu300/home.js
B=/usr/lib/mu300/home.js.before-battery-luci
if [ -f "$H" ] && ! grep -q 'mu300-battery-luci' "$H"; then
  cp -p "$H" "$B"
  awk '1; /root\.innerHTML = this\.html\(\);/ { print "/* mu300-battery-luci: show battery temperature on the dashboard */"; print "if (typeof L.require === \"function\") Promise.resolve().then(function(){ return L.require(\"view.status.include.06_mu300_battery\"); }).then(function(m){ if (!m || !m.load) return; return m.load().then(function(n){ var b = m.render(n); if (b) root.insertBefore(b, root.firstChild); }); }).catch(function(){});" }' "$H" > "$H.new"
  mv "$H.new" "$H"
fi
/etc/init.d/mu300-battery-fasttemp enable
/etc/init.d/mu300-battery-fasttemp restart >/dev/null 2>&1 || true
/etc/init.d/mu300-battery-pwm enable
/etc/init.d/mu300-battery-pwm restart >/dev/null 2>&1 || true
/etc/init.d/mu300-battery enable
/etc/init.d/mu300-battery restart
rm -f /tmp/luci-indexcache /tmp/luci-indexcache.*.json
/etc/init.d/rpcd restart
echo "MU300 battery plugin installed."
