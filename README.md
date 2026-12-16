# MU300 Battery LuCI

Battery management plugin for ZTE U30 Air running MU300 OpenWrt: battery temperature on the MU300 dashboard, a
charging temperature guard, and a battery parameters page.

## Features

- **Service → MU300 电池** page: capacity, temperature, voltage, current, power, health (kernel health + design
  capacity), charge status, charger state; and the switches below.
- **Master switch (启用电池管理插件)**: off = plugin fully idle. The service is stopped, temperature is not shown on the
  dashboard, and `mu300-power`'s own charging guard is restored (45/40 °C).
- **Show battery temperature on the dashboard (在设备详情页显示电池温度)**: appends `· 43.9 °C` to the battery line of the
  MU300 home/device card.
- **Thermal limit (温控限充)** with a **threshold in °C** (20–80, default 45, resumes 5 °C below): when the threshold
  is the default 45 the plugin leaves `mu300-power`'s native guard in charge; any other threshold makes the plugin
  take over the charger's `charge_type` itself.
- **Release thermal limit (解除温控限制充电)**: forces charging regardless of the threshold while the plugin is on.
- **USB PD (USB PD)**: experimental `mu300-usb pd on|off` switch. U30 Air's PD stack currently negotiates 5 V and
  only requests 2 A; higher PDOs of a PD charger (including your 5 V/3 A, 9 V/3 A) are not requested.
- **3A input (3A 输入)**: forces the charger's input-current limit to 3 A (needs master on and a source that can
  supply it; this can exceed the PD/BC1.2 negotiated value, use with a capable charger). The driver still caps the
  battery charge current at 1.98 A; kernel 3 A charging needs the boot parameter
  `bq256xx_charger.u30air_3a=1` (read-only at runtime, shown as `内核 3A 模式`). Turning the master off restores 2 A
  input if the plugin set 3 A.
- **Metrics**: temperature (0.1 °C), voltage (µV), current (µA), power (computed), health, design capacity, charger
  `charge_type`, input current limit, and whether the plugin has taken over the guard. The page refreshes itself every
  5 s; a phone-style battery icon shows the level and an estimated time to full / to empty, and a charge/discharge
  power chart (green = charging, orange = discharging) is drawn from the last samples.
- The dashboard temperature is appended to the top temperature row (`#mud-temps`, as `电池 43.5°C`).
- The four KPI tiles (temperature/voltage/current/power) carry small sparklines drawn with mu300's own
  `mu300.common.spark` (the same helper as the home page's rate charts).
- The large chart is a phone-style battery-level history: hourly bars for the last 24 h, charging hours green
  (`var(--success)`), other hours blue; it shows "上次充电至 N%" and how long ago that was.
- The daemon samples current/voltage/capacity/temperature every 3 s into `/run/mu300-battery/history` (last 240
  samples) for the sparklines, and capacity/current every 5 minutes into `/run/mu300-battery/level-history` (last
  288 samples = 24 h) for the day chart. Both are RAM-only and restart with the plugin's daemon (master switch on).

## How it coexists with mu300-power

`mu300-power` has its own charge guard (battery > 45.0 °C pauses charging, < 40.0 °C resumes; plus `CHARGE_TO` and
`CHARGE_PAUSE`). This plugin does **not** modify that script:

- With the default 45 °C limit and release off, the plugin does not take over at all: `mu300-power` keeps doing
  temperature control, and its charge limit / manual pause keep working.
- With a non-45 limit, thermal limit off, or release on, the plugin takes over the charger's `charge_type`
  (`N/A` = off, `Fast` = on) and disables the `mu300-power` guard for that time (via its `switch-failed` marker) so
  they do not fight. While takeover is active, `mu300-power`'s charge limit / manual pause are suspended.
- Turning the master switch off (or returning to the default 45 °C / release off) hands the guard back and restores
  charging state (writes `Fast` if the plugin was the one that switched charging off).

The plugin's service is `mu300-battery` (`/etc/init.d/mu300-battery`, `/usr/libexec/mu300-battery`, config in
`/etc/mu300/battery.conf`).

## Dashboard hook

The dashboard is `view/mu300/home.js` of `luci-app-mu300`. On install the plugin inserts one line after
`root.innerHTML = this.html();` that loads `view.status.include.06_mu300_battery`, which appends the temperature to
`#batt-l` while the master + show-temperature switches are on. A backup of the original is kept at
`/usr/lib/mu300/home.js.before-battery-luci` and `uninstall.sh` restores it. A firmware update that replaces
`home.js` removes the hook; re-run `sh install.sh` to re-add it (the settings page keeps working).

## Install

Run on the U30 as root:

```sh
sh install.sh
```

Uninstall (keeps `/etc/mu300/battery.conf`):

```sh
sh uninstall.sh
```

## Known limits

- The kernel only gives a qualitative health (`Good`); design capacity (`charge_full_design`) is shown as a reference,
  not a state-of-health percentage.
- `mu300-power`'s charge limit / manual pause are suspended while the plugin holds the guard (custom threshold,
  thermal limit off, or release on). Master off restores normal control.
- Temperature display depends on the dashboard hook described above.

## License

MIT.
