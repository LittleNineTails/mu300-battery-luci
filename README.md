# MU300 Battery LuCI

Battery management plugin for ZTE U30 Air running MU300 OpenWrt: battery temperature on the MU300 dashboard, a
charging temperature guard, and a battery parameters page.

## 电源管理改动与内核适配（必看）

本插件只做用户态 / 运行时控制；真正改变 U30 Air 充电上限和 PD 请求的内核改动在 AirSIM 内核构建仓库
[airsim-mu300-6.18](https://github.com/LittleNineTails/airsim-mu300-6.18)，详细记录见
[docs/charging-3a.md](https://github.com/LittleNineTails/airsim-mu300-6.18/blob/main/docs/charging-3a.md)。
后续升级内核 / 发行版时必须同步迁移，不能只换官方内核。

| 层 | 位置 / 开关 | 行为与依赖 |
| --- | --- | --- |
| 内核 | `drivers/power/supply/bq256xx_charger.c`：`u30air_3a` 默认 `true` | 充电电流上限 1.98 A → 3 A；没有这项改动时，插件无法把充电电流提到 3 A |
| 内核 | `drivers/usb/typec/tcpm/ump9620-tcpc.c`：`UMP9620_SINK_MAX_MA` 3000 | PD 5 V 由请求 2 A 改为 3 A；必须重编并安装 `ump9620-tcpc.ko` |
| 内核 | `drivers/power/supply/sc27xx_fuel_gauge.c`：U30 Air NTC 电流/地线补偿 + 切换/拔插保持 + 10 点平均 | 0039/0040 移植厂商电流公式并加 `ir-rc-micro-ohms=20 mΩ`；0041 在 NTC/电流变化时保留最后有效温度 2.5 秒；0042 移植厂商 10 点去极值平均；0043 在充电器 online 变化时也启动保持。2026-12-19 物理拔插：N/A 43.7→43.5 °C、1.4–1.7 A Fast 43.3→43.2→42.8 °C，无 45.4/45.9 °C 尖峰 |
| 构建 | AirSIM 的 `scripts/charging-3a.py`、`scripts/ntc-compensation.py`、`scripts/ntc-temp-hold.py`、`scripts/ntc-temp-average.py`、`scripts/ntc-temp-online.py`、`scripts/prepare-kernel-build.py`、`build.sh`、`dsp-kernel.yml` | 在内核打完 MU-300 补丁后应用；同时保留 `arch/arm64/mm/init.c` 的 DSP 预留 |
| 插件 | **USB PD** 开关 | 真实调用 `mu300-usb pd on/off`；是独立的 USB-C 模式开关，不受电池总开关的温控逻辑影响 |
| 插件 | **3A 输入** 开关 | 仅在总开关开启时把 `input_current_limit` 强制为 3 A；关闭该开关或总开关时恢复 2 A；是输入侧备份 |
| 插件 | 温控限充 | 开启时由插件按停充和恢复温度控制；关闭时交还 `mu300-power` 原生 45/40°C 温控 |

AirSIM 的早期 DSP Image（`u30air-6.18.67-early-dsp-kernel-candidate`）包含 bq 3 A、DSP 预留和 FGU NTC 补偿/切换保护；PD 3 A 的
`ump9620-tcpc.ko` 在音频产物（`u30air-6.18.67-audio-candidate`）中，需单独安装到 `/lib/modules/<内核版本>/`。
升级内核时要一起迁移 DSP 预留、上面三个驱动改动、构建脚本和 PD 模块；否则会丢失 DSP 预留、PD 3A、3A 充电或稳定的电池温度。
`CONFIG_FUEL_GAUGE_SC27XX=y`，NTC 补偿是 built-in，必须替换 Image，不能只换 `.ko`。

**2026-12-19 NTC 状态**：0039/0040 解决稳态电流补偿；0041 settle-hold 处理 NTC/电流切换；0042 移植厂商
10 点去极值平均；0043 在充电器 online 变化时启动保持。物理拔插验证：N/A 在线→拔掉 43.7→43.5 °C；
1.4–1.7 A Fast→拔掉 43.3→43.2→42.8 °C，均无 45.4/45.9 °C 尖峰。插件自身的 0.5 °C 二次确认保留为
第二道保护。内核细节、失败对照与原始日志见
[ntc-fix-2026-12-19.md](https://github.com/LittleNineTails/airsim-mu300-6.18/blob/main/docs/ntc-fix-2026-12-19.md)，
上游补丁随 [dikeckaan/mu300-linux#584](https://github.com/dikeckaan/mu300-linux/pull/584) 提交。

**温度显示层（2026-12-21）**：即使内核已经做 settle-hold、10 点平均和 online 保持，FGU 仍会随充电/
放电电流有约 0.2–0.7 °C 的残余变化。显示层开关已隐藏，但仍保留配置项 `DISPLAY_SMOOTH`（默认开启）：
- `DISPLAY_SMOOTH=1`：status RPC 对返回给 UI 的历史温度和 `temp`/`display_temp` 做 5 点中值尖峰过滤，
  只把与局部中值偏差达到 0.3 °C 以上的孤立采样替换成中值；另外，只有出现 **≥0.2 °C/样本** 的多点阶跃
  （例如拔电后的 NTC 台阶）时才每样本最多走 0.1 °C，**正常的升降斜率不设上限**；
- `DISPLAY_SMOOTH=0`：返回原始 FGU 最近 120 个历史点和原始温度。
这个开关只改显示/曲线；**热保护、smart current 和 PI 回路继续使用 `effective_temp`，不受它影响**，也不会
重启充电守护进程。内核的 10 点平均、online 保持和插件 0.5 °C 二次确认仍在；原始 FGU 值始终可从
`temp_raw` 与 `/run/mu300-battery/history` 读取。
为绕过浏览器/LuCI 对旧 JS 的缓存，页面视图已改用 `status-v14.js`；从菜单重新进入电池页即可加载新视图。

验证：

```sh
cat /sys/module/bq256xx_charger/parameters/u30air_3a        # Y
cat /sys/class/power_supply/bq256xx-charger/input_current_limit  # 3000000（PD 3A / 3A 输入）
dmesg | grep -E "AirSIM DSP|USB PD: input current"          # 预留 + 3000 mA
```

2026-12-16 实机验证：新内核 + 打补丁 PD 模块下，`u30air_3a=Y`、DSP 预留正常、`audio_available: true`、PD
日志 `USB PD: input current 3000 mA`。当时电量 97%，电池电流受 CV 阶段限制；尚未测量满 3 A 入电池。

## Features

- **Service → MU300 电池** page: capacity, temperature, voltage, current, power, health (kernel health + design
  capacity), charge status, charger state; and the switches below.
- **Master switch (启用电池管理插件)**: off stops the plugin service; temperature is not shown on the dashboard,
  `mu300-power`'s own charging guard is restored (45/40 °C), and a plugin-forced 3 A input is restored to 2 A.
  The separate **USB PD** switch remains an independent USB-C mode control.
- **Show battery temperature on the dashboard (在设备详情页显示电池温度)**: appends `· 43.9 °C` to the battery line of the
  MU300 home/device card.
- **Thermal limit (温控限充)**: with smart current off, charging hard-stops at `LIMIT` and resumes at `RESUME`
  (default 45/40 °C). With smart current on, charging is kept on and regulated by the smooth controller below;
  `RESUME` is only used when smart current is off. Invalid readings fail closed; the guard never raises current
  above the snapshot taken when smart control was enabled. Raw samples remain in `/run/mu300-battery/history`.
- **Smart charge current**: optional temperature-anchored PI controller through the charger's
  `constant_charge_current`. It holds the validated pack temperature near **LIMIT−0.4 °C** (44.6 °C for
  `LIMIT=45`), not a two-sided wait band. Every 1 s control cycle the target is corrected from the fast
  raw-NTC temperature and its slope: **30 mA per 0.1 °C movement** plus **0.333 mA per 0.1 °C error per cycle**
  (1 mA while below the anchor), quantised to **10 mA**, with a **50 mA per-cycle** target slew limit. It therefore
  responds on the next 1 s update both when the temperature rises and when it falls; there is no fixed wait timer. If the target is more than
  **300 mA above the measured pack current** while over the anchor (CV/input/source limit), unattainable
  headroom is collapsed to measured+10 mA before the PI update. It keeps charging even above the limit, down to
  a **60 mA minimum**, and only stops after the control temperature stays at least **2.0 °C above LIMIT for
  5 minutes** with current already at the minimum and no 0.5 °C cooling trend; it resumes below LIMIT−0.5 °C.
  Disabling smart control restores the original current. With 3A input off, smart charging requests at most
  the stock bq256xx ceiling of 1.98 A; with it on, at most 3 A. The input limit and original charge-current
  limit may further reduce that ceiling. Disabling custom thermal control automatically persists `SMART=0`.
  - **Physical current resolution and PWM**: the charger IC quantizes the current; the U30 Air's SGM41511
    (BQ25601 class) uses 60 mA per ICHG step, and the SGM41513 alternative has 10/20/30/60/120 mA steps depending
    on the range. PWM current smoothing is automatic with smart current: `SMART=1` forces `PWM=1`, and `SMART=0` forces
    `PWM=0`; there is no separate UI switch (the config key is hidden). The `mu300-battery-pwm` procd helper
    sigma-delta dithers at 20 Hz between the two adjacent
    60 mA codes so the average follows the 10 mA PI target. The charger still only receives two valid hardware
    codes. If the helper heartbeat (every 0.5 s) is missing for more than 3 s, the daemon falls back to direct
    quantized writes. On the U30 Air, target 1.51 A (duty 1/6 of 1.50/1.56 A) tracked about 1.483 A; target
    1.53 A (duty 1/2) tracked about 1.503 A, with no 60 mA swing in the fuel-gauge current.
  - The target is persisted in `/run/mu300-battery/smart-target` and is the PI integral state. It is not
    derived from the quantized `constant_charge_current` readback; adding 10 mA to a 60 mA readback would
    round back and leave the controller stuck at the minimum (the 2026-12-20 hotfix). A missing target starts
    from the measured pack current (falling back to the charger setpoint) with the proportional error term already
    applied, never from the possibly-3 A setpoint alone; a missing `smart-original` starts from the hardware
    ceiling, never from the current register.
  - The RPC reload path no longer restarts the charge guard for ordinary LIMIT/SMART/PWM changes; the daemon
    re-reads `battery.conf` each loop, so the PI target survives the change. This removes the target reset that
    used to cause a current/temperature wave after a settings change or service restart.
- **Release thermal limit (解除温控限制)**: temporarily bypasses the custom thermal guard. Turning it on forces
  `SMART=0`; the smart-current switch is greyed out and cannot be enabled until release is turned off. The release
  switch itself is amber while on (never green) and turns red when the displayed battery temperature reaches the
  50 °C warning level.

### Smart thermal controller (2026-12-21)

With `SMART=1`, `LIMIT` is not an on/off trip point. The control path uses a **fast raw-NTC temperature**:
the `mu300-battery-fasttemp` helper reads PMIC IIO channel 0 and pack current, applies the same 0039/0040
current/return compensation and voltage-temperature table as the kernel, and writes a 3-sample median to
`/run/mu300-battery/temp-fast` at 1 Hz. This bypasses the kernel's 2.5 s online/settle hold and 10-point average.
The kernel temperature remains the display/RPC value (the slow, smooth path). The daemon control loop runs every
1 s and stores its filtered history every 3 s. The anchor is `LIMIT−0.4 °C` (44.6 °C for `LIMIT=45`). The stored
target is the integral state; every 1 s cycle:

- `P = 30 mA × temperature movement (0.1 °C units)`
- `I = 0.333 mA × temperature error (0.1 °C units)` above the anchor, `1 mA × error` while below it
  (cool-side recovery is deliberately faster)
- possible target movement is limited to 120 mA per cycle; the target is quantised to 10 mA
- when the target is more than 300 mA above measured pack current while above the anchor, unattainable
  headroom collapses to measured+10 mA first
- below the 60 mA minimum or above the charger/input ceiling the target is clamped
- PWM current smoothing averages the target between adjacent 60 mA hardware codes

There is no two-sided target band, no 15 s freeze and no measured-current cooldown. A temperature rise above the
anchor decreases the target on the next control cycle, and a fall below it increases the target on the next
cycle, so the current does not wait for the temperature to cross a separate threshold. The raw/effective
temperature still drives the hard severe-stop safety: a stop is allowed only after the control temperature is at
least 2.0 °C above `LIMIT` for five minutes with the target at the 60 mA minimum and no 0.5 °C cooling progress;
recovery is below `LIMIT−0.5 °C`. The normal stop/resume pair (`RESUME`) is kept for `SMART=0`. A missing target is initialised from the measured
pack current plus the proportional error term (not the charger setpoint), and ordinary RPC config changes no
longer restart the charge guard; both avoid a target jump after service/config changes. The PI gains were retuned for the 1 s loop: 30 mA per 0.1 °C movement, 0.333 mA/1 mA per 0.1 °C error
above/below the anchor, and a 50 mA per-cycle target slew. A battery that is cool is pulled back up promptly
without the 3 s/15 s hunting.

The fast NTC path also makes charger plug-in safe: when `online` changes 0→1, the daemon arms a 5 s soft
start that caps the target at 1 A while the control reads the fast temperature. This is a short pre-charge, not a
permanent current derate. The slow kernel display can still show its 2.5 s settle hold, but the PI does not wait
for it.

The charger's current register is the limiting hardware: the U30 Air's SGM41511 (BQ25601 class) has a 60 mA
fast-charge step, and the SGM41513 option has 10/20/30/60/120 mA steps only within separate ranges. The 10 mA is
the software target step. PWM current smoothing is tied to smart current: `SMART=1` forces `PWM=1`, and
`SMART=0` forces `PWM=0`; the switch is hidden from the UI. `PWM=1` enables the `mu300-battery-pwm` helper. It
branches the charger between the two adjacent 60 mA codes at a 20 Hz slot
(sigma-delta duty), so the battery/fuel-gauge sees the 10 mA average while the charger only ever receives valid
60 mA codes. The daemon uses the PWM helper heartbeat and falls back to direct quantized writes if it disappears.
The target is persisted in `smart-target`; the controller does not use the quantized readback as the base,
because a 10 mA increase over a 60 mA readback would round straight back and leave the current stuck at 60 mA.
The PWM path was measured on the U30 Air on 2026-12-21: target 1.51 A (duty 1/6) tracked about 1.483 A, about
9 mA above the constant 1.500 A case's 1.474 A, with no 60 mA swing in the fuel-gauge current and a smooth
temperature. The temperature-anchored PI version additionally measured in the 35–40% charge range with the
anchor at 44.6 °C; it held around 44.4–44.8 °C rather than waiting for a separate over-limit timer.
### 2026-12-18 FGU temperature transition check

The U30 running the second NTC compensation kernel (`6.18.67`, 2026-12-18 build)
was measured with the charger continuously online and `charge_type` held at
Fast → N/A → Fast for eight seconds per phase. Stable Fast samples near 1.05 A
were 38.4–38.9 °C and 614–619 mV raw NTC; stable N/A samples near 0 A were
38.4–38.6 °C and 595–599 mV. The sustained reported temperature step is
therefore largely gone, but the first samples at switching still reached
39.7 °C on disabling and 37.4 °C on re-enabling. The 0041–0043 kernel
(2026-12-19) removes those single-sample spikes at the kernel output and adds
the vendor 10-sample average plus charger-online hold; physical unplug tests
now show no 45.4/45.9 °C spike. The plugin confirmation remains as a second
line of defence. The plugin now confirms
sub-threshold changes greater than 0.5 °C on a second sample before feeding
them to smart current or charge resume. A sample at or above the configured
stop temperature still stops charging immediately. Raw readings remain in the
`/run/mu300-battery/history` file for diagnosis. The UI display layer has a hidden `DISPLAY_SMOOTH` setting (default 1): when on, status/history use a 5-point
median spike filter (replace only samples 0.3 °C or more from the local median; normal slopes are not
rate-limited); when off they return the raw last 120 FGU samples. It does not restart the charge guard and does
not feed the temperature guard/PI loop, which still use the confirmed fast temperature. This
filtering does not assert the NTC is calibrated.
- **Release thermal limit (解除温控限制充电)**: forces charging regardless of the threshold while the plugin is on.
- **USB PD (USB PD)**: real `mu300-usb pd on|off` switch. With the stock kernel the U30 Air PD stack asks
  for 5 V/2 A; with the AirSIM power patches it asks for 5 V/3 A. The sink still never requests 9 V/20 V
  (the device's `cm-charge-voltage-max` is 6.5 V).
- **3A input (3A 输入)**: a manual input-side backup that forces `input_current_limit` to 3 A while the master
  switch is on (restored to 2 A when the switch or master is off). It needs a source that can supply 3 A and may
  exceed the PD/BC1.2 negotiated value. The AirSIM kernel build enables `bq256xx_charger.u30air_3a` by default for
  true 3 A charging; without that kernel patch the driver still caps charge current at 1.98 A.
- **Metrics**: temperature (0.1 °C), voltage (µV), current (µA), power (computed, signed), health, design capacity,
  charger `charge_type`, input current limit, and whether the plugin has taken over the guard. The page refreshes
  itself every 2 s; a battery icon shows the level and estimated time to full / to empty, with KPI sparklines and a
  battery-level chart with 柱状/曲线 modes.
- The dashboard temperature is appended to the top temperature row (`#mud-temps`, as `电池 43.5°C`).
- The four KPI tiles (temperature/voltage/current/power) carry small sparklines drawn with mu300's own
  `mu300.common.spark` (the same helper as the home page's rate charts).
- The large chart has 柱状/曲线 buttons and adapts its window to the available history (up to 24 h); charging samples
  are green, other samples blue; its last-event label uses the actual unplug time once recorded.
- Hover the battery-level chart with a mouse, or press and drag with a mouse/finger to scrub sampled local time and
  battery level. Repeatedly tapping the same sample dismisses the marker. On narrow screens the percentage axis is
  compact (the `%` suffix moves to the chart context) and the tooltip is translucent. The curve uses monotone cubic
  interpolation, so it looks smoother without inventing peaks; bar mode highlights the selected bar instead of
  drawing a curve marker. The "last" timestamp is recorded from the charger's `online`
  transition from 1 to 0 (within the daemon's 3-second polling interval), not inferred from 100% or current going
  idle. Earlier unplug events are not retroactively fabricated; the first precise timestamp appears after a new
  unplug event while the battery service is running.
- The daemon reads the fast temperature for control every 1 s and samples current/voltage/capacity/slow
  temperature every 3 s into `/run/mu300-battery/history` (last 240
  samples) for the sparklines, and capacity/current every 5 minutes into `/mnt/mu300-disk/extra/mu300-battery/level-history`
  (last 288 samples = 24 h, fallback `/run/mu300-battery/level-history`) for the day chart. The fast sparkline history
  is RAM-only; the level history survives plugin restarts and reboots.

## Languages

The page follows LuCI's selected language automatically; the plugin has no language switch. English is the source
language, the message strings are LuCI `_()` ids, and the editable catalogs are `po/<lang>/mu300battery.po`.
Turkish and Simplified Chinese are included (the languages of the MU300 image): `po/tr` and `po/zh_Hans`.
Catalogs are compiled to `usr/lib/lua/luci/i18n/mu300battery.<code>.lmo` by `tools/build-i18n.sh` (which uses
`tools/po2lmo.py`, the compiler from the MU300 project). Other LuCI languages fall back to English until a catalog is
added. The menu title `MU300 battery` is translated from the same catalogs; shared Mu300 message ids keep the Mu300
translations.

## Chart and live values

- The battery page polls every 2 s; the numeric discharge current and power readouts are shown signed (negative = discharge).
- On narrow screens the four KPI tiles are arranged 2×2 (desktop stays 4 across); the large charge/discharge chart is unchanged.
- The level card has 柱状 / 曲线 buttons (bar chart groups samples, line chart draws 5-minute samples; both include the live sample).
- Charging and discharging use different colors: green for charging, amber/orange for discharging current/power and blue battery fill when not charging/low percentages stay amber/red. The current and power KPI sparklines plot absolute magnitudes (no negative Y) and color each segment (and its area) by the sign of those samples; the color switches at the actual sign-change time while the magnitude line stays continuous. Only the numeric readouts keep the minus sign.
- The chart history (`history`, `level-history`) is preserved across service restarts so the bar/line view can accumulate.
- The SVG is drawn at the measured pixel width and uses 12 px labels, avoiding the old viewBox stretching that made fonts look wrong.
- Level history is kept in `/mnt/mu300-disk/extra/mu300-battery/` (fallback `/run/mu300-battery`) so it survives plugin restarts and reboots; the fast 3 s history remains in `/run`.
- The "time left / time to full" estimate uses the average of the last 2 minutes of same-direction current; the discharge estimate adds a 10% reserve to reduce jumps. Hover the estimate to see the calculation note.

## AirSIM kernel build integration (PD 3A and 3A charging)

The U30 Air charging limit is a kernel matter; this plugin only exposes controls. The AirSIM kernel build
(`airsim-mu300-6.18`, the same Image that reserves DSP memory for AirSIM audio) now carries two extra source
patches:

- `bq256xx_charger`: `u30air_3a` defaults to on, so the driver may charge at up to 3 A (and take a Type-C 3 A
  source as 3 A), with the battery node's 3 A cap;
- `ump9620-tcpc`: PD sink PDO raised to 3 A (5 V) so a PD charger is asked for 3 A instead of 2 A. The PD sink still
  only requests 5 V; the board's `cm-charge-voltage-max` remains 6.5 V, so 20 V/9 V PDOs are not used.

The AirSIM `u30air-6.18.67-audio-candidate` artifact also carries the patched `ump9620-tcpc.ko`, which has to be
installed into `/lib/modules/6.18.67/` (the DSP kernel Image replaces only `Image`). Without that module the stock
PD controller still asks for 2 A.

The standalone battery app and the two kernel patches have been proposed to the MU300 project as
[dikeckaan/mu300-linux#584](https://github.com/dikeckaan/mu300-linux/pull/584); the maintainer's decision is still
pending.

The **USB PD** and **3A 输入** buttons here remain real controls and are the fallback for kernels without those
patches or for sources that do not advertise 3 A: PD toggles `mu300-usb pd`; 3A 输入 forces the input-current limit
to 3 A while the master switch is on and restores 2 A when it is off. With the patched kernel, leave 3A 输入 off
unless you need to override a source/contract; the kernel requests 3 A itself.

## Temperature handover

When thermal limit is enabled, the plugin disables `mu300-power`'s charge guard and controls `charge_type` with
`LIMIT` and `RESUME`, including the default 45/40 °C pair. Turning thermal limit or the master switch off hands
temperature control back to `mu300-power`.

## How it coexists with mu300-power

`mu300-power` has its own charge guard (battery > 45.0 °C pauses charging, < 40.0 °C resumes; plus `CHARGE_TO` and
`CHARGE_PAUSE`). This plugin does **not** modify that script:

- With thermal limit enabled, the plugin takes over the charger's `charge_type`
  (`N/A` = off, `Fast` = on) and disables the `mu300-power` guard for that time (via its `switch-failed` marker) so
  they do not fight. While takeover is active, `mu300-power`'s charge limit / manual pause are suspended.
- Turning thermal limit or the master switch off hands the guard back and restores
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
