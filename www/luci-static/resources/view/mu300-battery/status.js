'use strict';
'require view';
'require rpc';
'require ui';
'require mu300.common as M';

var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });
var callSet = rpc.declare({ object: 'mu300battery', method: 'set', params: ['master', 'show_temp', 'thermal', 'limit', 'resume', 'smart', 'release', 'pd', 'input_3a', 'pwm'] });
var callSetDisplay = rpc.declare({ object: 'mu300battery', method: 'set_display', params: ['display_smooth'] });

var CSS = `
.mbatt-hero{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.mbatt-icon{display:inline-flex;align-items:center;gap:3px;color:var(--text,#222)}
.mbatt-shell{width:74px;height:34px;border:2.5px solid currentColor;border-radius:9px;padding:3px;display:flex}
.mbatt-fill{display:block;height:100%;border-radius:5px;width:0%;transition:width .3s}
.mbatt-nub{width:5px;height:14px;border-radius:0 3px 3px 0;background:currentColor}
.mbatt-cap{font-size:42px;font-weight:750;line-height:1;font-variant-numeric:tabular-nums}
.mbatt-now{font-size:.8rem;color:var(--text-muted,var(--text-light,#777));margin-top:3px}
.mbatt-chart{height:172px;margin-top:6px;position:relative;touch-action:pan-y;user-select:none}
.mbatt-chart svg{overflow:visible}
.mbatt-point-tip{position:absolute;z-index:2;pointer-events:none;white-space:nowrap;padding:4px 8px;border-radius:7px;background:var(--surface,var(--background,#171b26));opacity:.78;border:1px solid var(--hairline,var(--border,#666));box-shadow:0 2px 10px #0002;font-size:.72rem;font-variant-numeric:tabular-nums}.mbatt-point-tip[hidden]{display:none}
.mbatt-chart.dragging{touch-action:none;cursor:grabbing}
.mbatt-more{font-size:.78rem}
.mbatt-more summary{cursor:pointer;color:var(--text-muted,var(--text-light,#777));font-weight:600}
.mbatt-more table{width:100%;margin-top:6px;border-collapse:collapse}
.mbatt-more td{padding:3px 0;vertical-align:top}
.mbatt-more td:first-child{color:var(--text-muted,var(--text-light,#777));white-space:nowrap;padding-right:12px}
.mbatt-threshold{display:flex;align-items:center;gap:8px;margin-top:10px}
.mbatt-threshold input{width:88px;text-align:center}
.mbatt-switches{display:grid;gap:8px;margin-bottom:14px}
.mbatt-switch-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;border:1px solid var(--hairline,var(--border,#262b38));border-radius:11px;background:var(--background-color-lowest,#0b0e16);cursor:pointer;min-height:54px}
.mbatt-switch-row:hover{border-color:var(--brand,var(--primary,#009d99))}
.mbatt-switch-copy{min-width:0}.mbatt-switch-title{display:block;font-size:.86rem;font-weight:700;line-height:1.35}.mbatt-switch-desc{display:block;font-size:.72rem;color:var(--text-muted,var(--text-light,#8993a8));line-height:1.35;margin-top:2px}
.mbatt-switch{position:relative;display:inline-block;width:46px;height:26px;flex:0 0 46px}.mbatt-switch input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}.mbatt-switch-track{position:absolute;inset:0;background:#343944;border-radius:20px;transition:background .2s}.mbatt-switch-track:after{content:'';position:absolute;width:20px;height:20px;left:3px;top:3px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0005;transition:transform .2s}.mbatt-switch input:checked+.mbatt-switch-track{background:#009f99}.mbatt-switch input:checked+.mbatt-switch-track:after{transform:translateX(20px)}.mbatt-switch input:focus-visible+.mbatt-switch-track{outline:2px solid #fff;outline-offset:2px}.mbatt-switch input:disabled+.mbatt-switch-track{opacity:.5}
.mbatt-release input:checked+.mbatt-switch-track{background:var(--warning,#F2B544)}
.mbatt-release.mbatt-temp-hot input:checked+.mbatt-switch-track{background:var(--danger,#E25555)}
.mbatt-section-label{font-size:.78rem;font-weight:700;margin:2px 0 10px}.mbatt-section-label:before{content:'●';color:#009f99;margin-right:7px}
.mbatt-switch-row.disabled{opacity:.55;cursor:not-allowed}
.mud-kpis.mbatt-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}
@media(max-width:700px){.mud-kpis.mbatt-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

function isNum(x) { return typeof x === 'number' && isFinite(x); }
/* Monotone cubic interpolation follows the samples without inventing peaks. */
function smoothSegments(points) {
    var n = points.length, slopes = [], widths = [], tangents = [], result = [];
    if (n < 2) return result;
    for (var i = 0; i < n - 1; i++) {
        var dx = Math.max(0.001, points[i + 1][0] - points[i][0]);
        widths.push(dx);
        slopes.push((points[i + 1][1] - points[i][1]) / dx);
    }
    tangents[0] = slopes[0]; tangents[n - 1] = slopes[n - 2];
    for (var j = 1; j < n - 1; j++) {
        if (slopes[j - 1] * slopes[j] <= 0) tangents[j] = 0;
        else {
            var w1 = 2 * widths[j] + widths[j - 1], w2 = widths[j] + 2 * widths[j - 1];
            tangents[j] = (w1 + w2) / (w1 / slopes[j - 1] + w2 / slopes[j]);
        }
    }
    for (var k = 0; k < n - 1; k++) {
        var x0 = points[k][0], y0 = points[k][1], x1 = points[k + 1][0], y1 = points[k + 1][1];
        var span = Math.max(0.001, x1 - x0);
        result.push('M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + 'C' +
            (x0 + span / 3).toFixed(1) + ' ' + (y0 + tangents[k] * span / 3).toFixed(1) + ' ' +
            (x1 - span / 3).toFixed(1) + ' ' + (y1 - tangents[k + 1] * span / 3).toFixed(1) + ' ' +
            x1.toFixed(1) + ' ' + y1.toFixed(1));
    }
    return result;
}
function fmtTime(h) {
    if (!isNum(h) || h <= 0 || h > 999) return '--';
    var n = Math.round(h * 60), hh = Math.floor(n / 60), mm = n % 60;
    if (hh > 48) return '--';
    var parts = [];
    if (hh) parts.push(_('%d h').format(hh));
    parts.push(_('%d min').format(mm));
    return parts.join(' ');
}
function parseHistory(h) {
    if (!h || typeof h !== 'string') return [];
    return h.split(';').filter(function(x) { return x.length > 0; }).map(function(l) {
        var p = l.trim().split(/\s+/);
        return { v: Number(p[1]), i: Number(p[2]), cap: Number(p[3]), temp: Number(p[4]) };
    }).filter(function(p) { return isNum(p.v) && isNum(p.i); });
}
function statusText(s) {
    var st = String(s || '');
    return st === 'Charging' ? _('Charging') : st === 'Discharging' ? _('Discharging') : st === 'Full' ? _('Fully charged') : st === 'Not charging' ? _('Not charging') : (st || '--');
}
function tempColor(t) { return M.qCol(t >= 50 ? 'poor' : t >= 45 ? 'fair' : 'good'); }

/* Absolute-magnitude sparkline: the line/area never draws negative values; colors still follow the sign. */
function sparkSignedMagnitude(el, arr, eps) {
    if (!el || !arr || arr.length < 2) return;
    var peak = Math.max.apply(null, arr.map(Math.abs));
    if (!(peak > 0)) peak = 1;
    var w = 100, h = 34, pts = [];
    for (var i = 0; i < arr.length; i++) {
        pts.push([i / (arr.length - 1) * w,
            h - Math.max(0, Math.min(1, Math.abs(arr[i]) / peak)) * (h - 3) - 1.5]);
    }
    var POS = 'var(--success,#2FBF71)', NEG = 'var(--warning,#F2B544)', IDLE = 'var(--text-muted,var(--text-light,#777))';
    function color(v) { return v > 0 ? POS : v < 0 ? NEG : IDLE; }
    var groups = [];
    function add(x1, y1, x2, y2, c) {
        var g = groups.length ? groups[groups.length - 1] : null;
        if (!g || g.c !== c || Math.abs(g.x - x1) > 0.01 || Math.abs(g.y - y1) > 0.01) {
            g = { c: c, x: x2, y: y2, d: [[x1, y1], [x2, y2]] };
            groups.push(g);
        } else {
            g.d.push([x2, y2]);
            g.x = x2; g.y = y2;
        }
    }
    for (var j = 1; j < arr.length; j++) {
        var v1 = arr[j - 1], v2 = arr[j], p1 = pts[j - 1], p2 = pts[j];
        var idle = Math.abs(v1) <= eps && Math.abs(v2) <= eps;
        if (!idle && ((v1 > 0 && v2 < 0) || (v1 < 0 && v2 > 0))) {
            var x0 = p1[0] + (0 - v1) / (v2 - v1) * (p2[0] - p1[0]);
            var y0 = p1[1] + (p2[1] - p1[1]) * (x0 - p1[0]) / (p2[0] - p1[0]);
            if (Math.abs(x0 - p1[0]) > 0.01) add(p1[0], p1[1], x0, y0, color(v1));
            if (Math.abs(p2[0] - x0) > 0.01) add(x0, y0, p2[0], p2[1], color(v2));
        } else {
            add(p1[0], p1[1], p2[0], p2[1], idle ? IDLE : color(v1 + v2));
        }
    }
    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">';
    groups.forEach(function(g) {
        var d = '';
        g.d.forEach(function(p, i) { d += (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); });
        var first = g.d[0], last = g.d[g.d.length - 1];
        svg += '<path d="' + d + 'L' + last[0].toFixed(1) + ',' + h + 'L' + first[0].toFixed(1) + ',' + h + 'Z" style="fill:' + g.c + ';fill-opacity:.14"/>';
        svg += '<path d="' + d + '" style="fill:none;stroke:' + g.c + ';stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round" vector-effect="non-scaling-stroke"/>';
    });
    svg += '</svg>';
    el.innerHTML = svg;
}

return view.extend({
    load: callStatus,
    render: function(s) {
        if (!s || s.error) return E('p', {}, _('Unable to read battery information.'));
        M.injectCss();
        var notify = function(m) { ui.addNotification(null, E('p', {}, m)); };
        var cur = { master: !!s.master, show_temp: !!s.show_temp, thermal: !!s.thermal, smart: !!s.smart, release: !!s.release, pd: !!s.pd_config, input_3a: !!s.input_3a, pwm: !!s.pwm, display_smooth: !!s.display_smooth, limit: s.limit || 45, resume: s.resume == null ? 40 : s.resume };

        var fill = E('span', { class: 'mbatt-fill' });
        var icon = E('span', { class: 'mbatt-icon' }, [
            E('span', { class: 'mbatt-shell' }, [fill]),
            E('span', { class: 'mbatt-nub' })
        ]);
        var capEl = E('span', { class: 'mbatt-cap' }, '--%');
        var statusEl = E('span', { class: 'mbatt-now' });
        var timeEl = E('span', { class: 'mbatt-now' });
        var hero = E('div', { class: 'mud-card mbatt-hero' }, [
            icon,
            E('div', { style: 'min-width:0' }, [capEl, E('div', { style: 'display:flex;gap:12px;flex-wrap:wrap' }, [statusEl, timeEl])])
        ]);

        var tTemp = E('b', {}, '--'), tVolt = E('b', {}, '--'), tCur = E('b', {}, '--'), tPow = E('b', {}, '--');
        var spTemp = E('div', { class: 'c', id: 'mb-spark-temp' });
        var spVolt = E('div', { class: 'c', id: 'mb-spark-volt' });
        var spCur = E('div', { class: 'c', id: 'mb-spark-cur' });
        var spPow = E('div', { class: 'c', id: 'mb-spark-pow' });
        var kpis = E('div', { class: 'mud-kpis mbatt-kpis', style: 'margin-top:10px' }, [
            E('div', { class: 'mud-kpi' }, [tTemp, E('span', {}, _('Battery temperature')), spTemp]),
            E('div', { class: 'mud-kpi' }, [tVolt, E('span', {}, _('Voltage')), spVolt]),
            E('div', { class: 'mud-kpi' }, [tCur, E('span', {}, _('Current')), spCur]),
            E('div', { class: 'mud-kpi' }, [tPow, E('span', {}, _('Power draw')), spPow])
        ]);

        var lastTitle = E('b', { id: 'mb-last-title', style: 'font-size:1.05rem' }, _('Battery'));
        var lastSub = E('span', { id: 'mb-last-sub', style: 'font-size:.75rem;color:var(--text-muted,var(--text-light,#777))' });
        var chartMode = 'line';
        try { var savedMode = localStorage.getItem('mu300-battery-chart'); if (savedMode === 'bar' || savedMode === 'line') chartMode = savedMode; } catch (e) {}
        var lastLevel = {};
        /* Bar buckets are relative to the sliding window; remember the slot key so a redraw
           does not reinterpret the selected timestamp as the previous bucket. */
        var selectedPoint = { time: null, locked: false, key: null };
        var chartDragging = false;
        var modeBar = E('button', { class: 'mud-btn' + (chartMode === 'bar' ? ' on' : ''), type: 'button', style: 'padding:3px 10px;font-size:.72rem' }, _('Bars'));
        var modeLine = E('button', { class: 'mud-btn' + (chartMode === 'line' ? ' on' : ''), type: 'button', style: 'padding:3px 10px;font-size:.72rem' }, _('Curve'));
        function redrawLevel() { if (lastLevel.history !== undefined) drawLevel(lastLevel.history, lastLevel.cap, lastLevel.current, lastLevel.unplugAt, lastLevel.unplugCap, lastLevel.online); }
        function dismissPointOutside(ev) {
            if (!chart.isConnected) {
                document.removeEventListener('pointerdown', dismissPointOutside);
                return;
            }
            if (!chart.contains(ev.target) && selectedPoint.locked && !chartDragging) {
                selectedPoint.locked = false;
                selectedPoint.time = null;
                selectedPoint.key = null;
                redrawLevel();
            }
        }
        document.addEventListener('pointerdown', dismissPointOutside);
        function setChartMode(m) {
            if (m !== chartMode) selectedPoint.key = null;
            chartMode = m;
            try { localStorage.setItem('mu300-battery-chart', m); } catch (e) {}
            modeBar.classList.toggle('on', m === 'bar');
            modeLine.classList.toggle('on', m === 'line');
            redrawLevel();
        }
        modeBar.addEventListener('click', function() { setChartMode('bar'); });
        modeLine.addEventListener('click', function() { setChartMode('line'); });
        var chart = E('div', { class: 'mbatt-chart' });
        var chartCard = E('div', { class: 'mud-card' }, [
            E('div', { style: 'display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap' }, [
                E('div', {}, [lastTitle, E('div', { style: 'margin-top:3px' }, [lastSub])]),
                E('div', { style: 'display:flex;align-items:center;gap:7px;flex-wrap:wrap' }, [
                    modeBar, modeLine,
                    E('span', { style: 'display:flex;align-items:center;gap:5px;font-size:.72rem;color:var(--text-muted,var(--text-light,#777));margin-left:2px' }, [
                        E('span', { style: 'display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--success,#2FBF71)' }),
                        _('Charging period')
                    ])
                ])
            ]),
            chart
        ]);

        var dHealth = E('span'), dCharger = E('span'), dLimit = E('span'), dGuard = E('span'), dTake = E('span'), dUsb = E('span'), dPd = E('span'), dCap = E('span');
        var drow = function(label, node) { return E('tr', {}, [E('td', {}, label), E('td', {}, node)]); };
        var more = E('div', { class: 'mud-card mbatt-more' }, [
            E('details', {}, [
                E('summary', {}, _('More information')),
                E('table', {}, [
                    drow(_('Health'), dHealth), drow(_('Charger'), dCharger), drow(_('Charger type'), dUsb),
                    drow(_('Input current limit'), dLimit), drow(_('Charge current limit'), dCap),
                    drow(_('USB PD'), dPd), drow(_('mu300-power thermal guard'), dGuard), drow(_('Plugin takeover'), dTake)
                ])
            ])
        ]);

        function args(over) {
            var v = { master: cur.master, show_temp: cur.show_temp, thermal: cur.thermal, smart: cur.smart, release: cur.release, pd: cur.pd, input_3a: cur.input_3a, pwm: cur.pwm };
            for (var k in over) v[k] = over[k];
            if (!v.thermal || v.release) v.smart = false;
            return [v.master ? 1 : 0, v.show_temp ? 1 : 0, v.thermal ? 1 : 0, Number(limit.value), Number(resume.value), v.smart ? 1 : 0, v.release ? 1 : 0, v.pd ? 1 : 0, v.input_3a ? 1 : 0, v.pwm ? 1 : 0];
        }
        function makeSwitch(key, label, description) {
            var input = E('input', { type: 'checkbox', 'aria-label': label });
            input.checked = !!cur[key];
            input.addEventListener('change', function() {
                if (key === 'smart' && (!cur.thermal || cur.release)) { input.checked = false; return; }
                input.disabled = true;
                var next = input.checked;
                var over = {}; over[key] = next;
                var pending = key === 'display_smooth'
                    ? callSetDisplay(next ? 1 : 0)
                    : callSet.apply(null, args(over));
                pending.then(function(r) {
                    if (!r || !r.ok) throw new Error(_((r && r.error) || 'Save failed'));
                    cur[key] = next;
                    input.disabled = false;
                    if ((key === 'thermal' && !next) || (key === 'release' && next)) {
                        cur.smart = false;
                        smartBtn.input.checked = false;
                    }
                    if (key === 'thermal' || key === 'release') setSmartAvailability();
                }).catch(function(e) { input.checked = !!cur[key]; notify(e.message); input.disabled = false; });
            });
            var row = E('label', { class: 'mbatt-switch-row' }, [
                E('span', { class: 'mbatt-switch-copy' }, [
                    E('span', { class: 'mbatt-switch-title' }, label),
                    E('span', { class: 'mbatt-switch-desc' }, description)
                ]),
                E('span', { class: 'mbatt-switch' }, [input, E('span', { class: 'mbatt-switch-track' })])
            ]);
            return { row: row, input: input };
        }
        var masterBtn = makeSwitch('master', _('Master switch'), _('Enable battery management and data collection'));
        var showBtn = makeSwitch('show_temp', _('Show battery temperature'), _('Display battery temperature on the device dashboard'));
        var thermalBtn = makeSwitch('thermal', _('Thermal charge limit'), _('Use custom stop and resume temperatures; off uses native control'));
        var smartBtn = makeSwitch('smart', _('Smart charge current'), _('Hold below the thermal threshold with 10 mA target steps; keep charging at low current if needed'));
        var pwmBtn = makeSwitch('pwm', _('PWM current smoothing'), _('Dither between adjacent 60 mA charger codes so the average follows the 10 mA smart target'));
        var smoothBtn = makeSwitch('display_smooth', _('Temperature display smoothing'), _('Remove isolated temperature spikes from the displayed temperature and history; normal slopes are not rate-limited'));
        function setSmartAvailability() {
            var off = !cur.thermal || cur.release;
            smartBtn.input.disabled = off;
            smartBtn.row.classList.toggle('disabled', off);
        }
        setSmartAvailability();
        var releaseBtn = makeSwitch('release', _('Release thermal limit'), _('Temporarily bypass the custom temperature limit; also turns off smart current'));
        releaseBtn.row.classList.add('mbatt-release');
        var pdBtn = makeSwitch('pd', 'USB PD', _('Negotiate USB Power Delivery'));
        var in3Btn = makeSwitch('input_3a', _('3A input'), _('Force a 3 A input limit with a capable source'));
        var limit = E('input', { type: 'number', min: 20, max: 80, value: cur.limit });
        var resume = E('input', { type: 'number', min: 0, max: 79, value: cur.resume });
        var limitBtn = E('button', { class: 'mud-btn', type: 'button' }, _('Apply threshold'));
        limitBtn.addEventListener('click', function() {
            limitBtn.disabled = true;
            callSet.apply(null, args({})).then(function(r) {
                if (!r || !r.ok) throw new Error(_((r && r.error) || 'Save failed'));
                cur.limit = Number(limit.value);
                cur.resume = Number(resume.value);
                notify(_('Threshold applied.'));
            }).catch(function(e) { notify(e.message); })
            .then(function() { limitBtn.disabled = false; });
        });

        var controls = E('div', { class: 'mud-card' }, [
            E('div', { class: 'mbatt-switches' }, [
                masterBtn.row, showBtn.row, thermalBtn.row, smartBtn.row, pwmBtn.row, smoothBtn.row, releaseBtn.row, pdBtn.row, in3Btn.row
            ]),
            E('div', { class: 'mbatt-threshold' }, [
                E('span', { style: 'font-size:.8rem;color:var(--text-muted,var(--text-light,#777))' }, _('Thermal threshold')),
                limit, E('span', { style: 'font-size:.78rem;color:var(--text-muted,var(--text-light,#777))' }, _('°C (20–80, default 45)')), limitBtn
            ]),
            E('div', { class: 'mbatt-threshold' }, [E('span', {}, _('Resume charging at')), resume, E('span', {}, _('°C (below stop temperature)'))]),
            E('div', { class: 'mud-note' }, _('Smart current holds a temperature anchor 0.4 C below the thermal limit. Every 3 s control cycle it adjusts the 10 mA-quantized target from the temperature error and its slope; there is no fixed two-sided wait band or timer, so over-temperature and recovery act on the next update. PWM smoothing dithers between adjacent 60 mA charger codes so the average follows the target; the charger itself still sees only two hardware codes. It keeps charging beyond the limit; it stops only after the control temperature stays at least 2 C above the limit for 5 minutes at the minimum current with no cooling trend. The resume temperature is used only when smart current is off.')),
            E('div', { class: 'mud-note' }, _('USB PD calls mu300-usb pd. With a kernel carrying the PD 3A and 3A-charging patches this 3A input switch is usually not needed; it is a backup that forces a 3 A input-current limit (master on, capable source, may exceed the PD/BC1.2 negotiated value). On a stock kernel the driver still caps charge current at 1.98 A.'))
        ]);

        function drawLevel(historyStr, liveCap, liveCurrent, unplugAt, unplugCap, online) {
            lastLevel = { history: historyStr, cap: liveCap, current: liveCurrent, unplugAt: unplugAt, unplugCap: unplugCap, online: online };
            if (chartDragging) return;
            while (chart.firstChild) chart.removeChild(chart.firstChild);
            var samples = [];
            if (historyStr) {
                historyStr.split(';').forEach(function(l) {
                    if (!l) return;
                    var p = l.trim().split(/\s+/);
                    if (p.length >= 3 && isNum(Number(p[0])) && isNum(Number(p[1])) && isNum(Number(p[2]))) {
                        samples.push({ t: Number(p[0]), cap: Number(p[1]), i: Number(p[2]) });
                    }
                });
            }
            if (isNum(liveCap)) samples.push({ t: Date.now() / 1000, cap: liveCap, i: isNum(liveCurrent) ? liveCurrent : 0 });
            var now = Date.now() / 1000;
            if (String(online) === '1' && isNum(liveCurrent) && liveCurrent > 20000) {
                lastTitle.textContent = _('Charging to %d%%').format(isNum(liveCap) ? liveCap : 0);
                lastSub.textContent = _('Now');
            } else if (String(online) === '1') {
                lastTitle.textContent = _('Power connected');
                lastSub.textContent = '';
            } else if (isNum(unplugAt) && unplugAt > 0 && unplugAt <= now + 60) {
                lastTitle.textContent = _('Last unplugged at %d%%').format(isNum(unplugCap) ? unplugCap : 0);
                lastSub.textContent = _('Unplugged at %s').format(new Date(unplugAt * 1000).toLocaleString());
            } else {
                lastTitle.textContent = _('No unplug record');
                lastSub.textContent = '';
            }
            if (samples.length < 2) {
                chart.appendChild(E('div', { style: 'text-align:center;padding-top:64px;color:var(--text-muted,var(--text-light,#777));font-size:.8rem' }, _('Collecting battery data…')));
                return;
            }
            var recent = samples.filter(function(s) { return s.t >= now - 86400 - 60 && s.t <= now + 60; });
            if (recent.length < 2) recent = samples.slice(-2);
            var minT = Math.min.apply(null, recent.map(function(s) { return s.t; }));
            var windowSec = Math.min(86400, Math.max(3600, now - minT + 300));
            var startT = now - windowSec;
            var W = Math.max(220, Math.floor(chart.clientWidth || 600));
            var H = 172;
            var ns = 'http://www.w3.org/2000/svg';
            var svg = document.createElementNS(ns, 'svg');
            svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
            svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
            svg.style.width = '100%'; svg.style.height = H + 'px'; svg.style.display = 'block';
            var compact = W < 520;
            var left = compact ? 19 : 46, right = W - (compact ? 4 : 12), top = 14, bottom = H - 34;
            function line(y) {
                var e = document.createElementNS(ns, 'line');
                e.setAttribute('x1', left); e.setAttribute('x2', right);
                e.setAttribute('y1', y); e.setAttribute('y2', y);
                e.style.stroke = 'var(--hairline, var(--border, #888))'; e.setAttribute('stroke-width', 1);
                svg.appendChild(e);
            }
            function text(x, y, t, anchor) {
                var e = document.createElementNS(ns, 'text');
                e.setAttribute('x', x); e.setAttribute('y', y);
                e.setAttribute('font-size', compact ? 9 : 12);
                e.setAttribute('text-anchor', anchor || 'start');
                e.style.fill = 'var(--text-muted, var(--text-light, #777))';
                e.style.fontFamily = 'inherit';
                e.textContent = t;
                svg.appendChild(e);
            }
            function tickLabel(t, lastTick) {
                if (lastTick) return _('Now');
                var d = new Date(t * 1000);
                if (windowSec <= 7200) {
                    var mm = d.getMinutes();
                    return d.getHours() + ':' + (mm < 10 ? '0' : '') + mm;
                }
                return d.getHours() + ':00';
            }
            line(top); line((top + bottom) / 2); line(bottom);
            text(compact ? 0 : 4, top + 4, compact ? '100' : '100%');
            text(compact ? 0 : 4, (top + bottom) / 2 + 4, compact ? '50' : '50%');
            text(compact ? 0 : 4, bottom + 4, compact ? '0' : '0%');
            [0, 1 / 3, 2 / 3, 1].forEach(function(f, idx) {
                var t = startT + f * windowSec;
                var lx = left + f * (right - left);
                text(lx, bottom + 21, tickLabel(t, idx === 3), 'middle');
            });
            var barSamples = [], barRects = [];
            if (chartMode === 'bar') {
                var bucketSec = windowSec <= 7200 ? 300 : windowSec <= 43200 ? 1800 : 3600;
                var bucketCount = Math.max(1, Math.ceil(windowSec / bucketSec));
                var slots = {};
                recent.forEach(function(s) {
                    var idx = Math.floor((s.t - startT) / bucketSec);
                    if (idx < 0) idx = 0;
                    if (idx >= bucketCount) idx = bucketCount - 1;
                    var b = slots[idx] || (slots[idx] = { cap: s.cap, chg: false });
                    b.cap = s.cap;
                    if (s.i > 20000) b.chg = true;
                });
                var slotW = (right - left) / bucketCount;
                var bw = Math.max(2, slotW * 0.62);
                Object.keys(slots).forEach(function(key) {
                    var s = slots[key];
                    var cap = Math.max(0, Math.min(100, s.cap));
                    var x = left + Number(key) * slotW + (slotW - bw) / 2;
                    var y = bottom - cap / 100 * (bottom - top);
                    var rect = document.createElementNS(ns, 'rect');
                    rect.setAttribute('x', x.toFixed(1)); rect.setAttribute('y', y.toFixed(1));
                    rect.setAttribute('width', bw.toFixed(1)); rect.setAttribute('height', Math.max(1, bottom - y).toFixed(1));
                    rect.setAttribute('rx', 2.5);
                    rect.style.fill = s.chg ? 'var(--success,#2FBF71)' : 'var(--brand,var(--primary,#2f7bf6))';
                    svg.appendChild(rect);
                    barSamples.push({ key: Number(key), t: startT + Number(key) * bucketSec, cap: s.cap, end: Math.min(now, startT + (Number(key) + 1) * bucketSec) });
                    barRects.push(rect);
                });
            } else {
                var pts = recent.slice().sort(function(a, b) { return a.t - b.t; });
                if (pts.length >= 2) {
                    function px(s) { return left + Math.max(0, Math.min(1, (s.t - startT) / windowSec)) * (right - left); }
                    function py(s) { return bottom - Math.max(0, Math.min(100, s.cap)) / 100 * (bottom - top); }
                    var segments = smoothSegments(pts.map(function(s) { return [px(s), py(s)]; }));
                    var area = segments[0];
                    for (var j = 1; j < segments.length; j++) area += segments[j].replace(/^M[^C]*C/, 'C');
                    area += 'L' + px(pts[pts.length - 1]).toFixed(1) + ' ' + bottom + 'L' + px(pts[0]).toFixed(1) + ' ' + bottom + 'Z';
                    var ap = document.createElementNS(ns, 'path');
                    ap.setAttribute('d', area);
                    ap.style.fill = 'var(--brand,var(--primary,#2f7bf6))';
                    ap.style.fillOpacity = '0.10';
                    svg.appendChild(ap);
                    for (var j = 1; j < pts.length; j++) {
                        var seg = document.createElementNS(ns, 'path');
                        seg.setAttribute('d', segments[j - 1]);
                        seg.style.fill = 'none';
                        seg.style.strokeWidth = '2.2';
                        seg.style.strokeLinecap = 'round';
                        seg.setAttribute('vector-effect', 'non-scaling-stroke');
                        seg.style.stroke = (pts[j].i > 20000 || pts[j - 1].i > 20000) ? 'var(--success,#2FBF71)' : 'var(--brand,var(--primary,#2f7bf6))';
                        svg.appendChild(seg);
                    }
                }
            }
            chart.appendChild(svg);
            var tip = E('div', { class: 'mbatt-point-tip', hidden: true });
            chart.appendChild(tip);
            var guide = document.createElementNS(ns, 'line');
            guide.setAttribute('y1', top); guide.setAttribute('y2', bottom);
            guide.style.stroke = 'var(--text-muted,var(--text-light,#777))';
            guide.style.strokeDasharray = '3 3';
            guide.style.pointerEvents = 'none';
            guide.style.display = 'none';
            svg.appendChild(guide);
            var dot = document.createElementNS(ns, 'circle');
            dot.setAttribute('r', 4); dot.style.fill = 'var(--brand,var(--primary,#2f7bf6))';
            dot.style.stroke = 'var(--surface,var(--background,#fff))'; dot.style.strokeWidth = 2;
            dot.style.pointerEvents = 'none'; dot.style.display = 'none';
            svg.appendChild(dot);
            function nearest(time) {
                var source = chartMode === 'bar' ? barSamples : recent;
                if (chartMode === 'bar') {
                    for (var b = 0; b < source.length; b++) {
                        if (time >= source[b].t && time < source[b].end) return source[b];
                    }
                }
                return source.reduce(function(best, sample) {
                    return !best || Math.abs(sample.t - time) < Math.abs(best.t - time) ? sample : best;
                }, null);
            }
            function showPoint(sample) {
                if (!sample) return;
                var x = left + Math.max(0, Math.min(1, (sample.t - startT) / windowSec)) * (right - left);
                var y = bottom - Math.max(0, Math.min(100, sample.cap)) / 100 * (bottom - top);
                if (chartMode === 'bar') {
                    guide.style.display = 'none'; dot.style.display = 'none';
                    barRects.forEach(function(rect, i) {
                        var active = barSamples[i] === sample;
                        rect.style.opacity = active ? '1' : '.45';
                        rect.style.stroke = active ? 'var(--text,#fff)' : 'none';
                        rect.style.strokeWidth = active ? '1.5' : '0';
                    });
                    var activeRect = barRects[barSamples.indexOf(sample)];
                    if (activeRect) x = Number(activeRect.getAttribute('x')) + Number(activeRect.getAttribute('width')) / 2;
                } else {
                    guide.setAttribute('x1', x); guide.setAttribute('x2', x);
                    dot.setAttribute('cx', x); dot.setAttribute('cy', y);
                    guide.style.display = ''; dot.style.display = '';
                }
                var date = new Date(sample.t * 1000);
                tip.textContent = chartMode === 'bar'
                    ? date.toLocaleString() + ' – ' + new Date(sample.end * 1000).toLocaleTimeString() + ' · ' + sample.cap + '%'
                    : date.toLocaleString() + ' · ' + sample.cap + '%';
                tip.hidden = false;
                tip.style.left = Math.max(4, Math.min(chart.clientWidth - tip.offsetWidth - 4, x * chart.clientWidth / W + 8)) + 'px';
                tip.style.top = Math.max(0, y * chart.clientHeight / H - 32) + 'px';
            }
            function hidePoint() {
                guide.style.display = 'none'; dot.style.display = 'none'; tip.hidden = true;
                barRects.forEach(function(rect) { rect.style.opacity = ''; rect.style.stroke = 'none'; });
            }
            function sampleAtPointer(ev) {
                var bounds = svg.getBoundingClientRect();
                var x = Math.max(left, Math.min(right, (ev.clientX - bounds.left) * W / bounds.width));
                return nearest(startT + (x - left) / (right - left) * windowSec);
            }
            var activePointer = null, startPoint = null, moved = false, wasLocked = false, previousTime = null;
            svg.addEventListener('pointerdown', function(ev) {
                if (ev.pointerType === 'mouse' && ev.button !== 0) return;
                activePointer = ev.pointerId;
                startPoint = sampleAtPointer(ev);
                moved = false; wasLocked = selectedPoint.locked; previousTime = selectedPoint.time;
                selectedPoint.locked = true; selectedPoint.time = startPoint.t;
                selectedPoint.key = chartMode === 'bar' ? startPoint.key : null;
                chartDragging = true; chart.classList.add('dragging');
                svg.setPointerCapture(ev.pointerId);
                showPoint(startPoint);
            });
            svg.addEventListener('pointermove', function(ev) {
                if (activePointer === ev.pointerId) {
                    var sample = sampleAtPointer(ev);
                    if (sample.t !== startPoint.t) moved = true;
                    selectedPoint.time = sample.t;
                    selectedPoint.key = chartMode === 'bar' ? sample.key : null;
                    showPoint(sample);
                } else if (ev.pointerType === 'mouse' && !selectedPoint.locked) showPoint(sampleAtPointer(ev));
            });
            svg.addEventListener('pointerleave', function() { if (!selectedPoint.locked && !chartDragging) hidePoint(); });
            function finishPointer(ev) {
                if (activePointer !== ev.pointerId) return;
                if (svg.hasPointerCapture(ev.pointerId)) svg.releasePointerCapture(ev.pointerId);
                activePointer = null; chartDragging = false; chart.classList.remove('dragging');
                if (!moved && wasLocked && previousTime === selectedPoint.time) {
                    selectedPoint.locked = false; selectedPoint.time = null;
                    selectedPoint.key = null;
                }
                redrawLevel();
            }
            svg.addEventListener('pointerup', finishPointer);
            svg.addEventListener('pointercancel', finishPointer);
            if (selectedPoint.locked) {
                var selected = null;
                if (chartMode === 'bar') {
                    if (selectedPoint.key != null) {
                        for (var sk = 0; sk < barSamples.length; sk++) {
                            if (barSamples[sk].key === selectedPoint.key) { selected = barSamples[sk]; break; }
                        }
                    }
                    if (!selected) selected = nearest(selectedPoint.time);
                    if (selected) selectedPoint.key = selected.key;
                } else {
                    selected = nearest(selectedPoint.time);
                    selectedPoint.key = null;
                }
                if (selected) {
                    selectedPoint.time = selected.t;
                    showPoint(selected);
                }
            }
        }

        function update(x) {
            if (!x || x.error) return;
            cur.master = !!x.master; cur.show_temp = !!x.show_temp; cur.thermal = !!x.thermal; cur.smart = !!x.smart; cur.release = !!x.release; cur.pd = !!x.pd_config; cur.input_3a = !!x.input_3a; cur.pwm = !!x.pwm; cur.display_smooth = !!x.display_smooth; cur.limit = x.limit; cur.resume = x.resume;
            if (document.activeElement !== limit) limit.value = x.limit;
            if (document.activeElement !== resume) resume.value = x.resume;
            var states = [masterBtn, showBtn, thermalBtn, smartBtn, pwmBtn, smoothBtn, releaseBtn, pdBtn, in3Btn];
            [x.master, x.show_temp, x.thermal, x.smart, x.pwm, x.display_smooth, x.release, x.pd_config, x.input_3a].forEach(function(v, i) { if (!states[i].input.disabled) states[i].input.checked = !!v; });
            smartBtn.input.checked = !!x.thermal && !!x.smart && !x.release;
            setSmartAvailability();
            var cap = isNum(x.capacity) ? x.capacity : null;
            if (cap != null) {
                capEl.textContent = cap + '%';
                fill.style.width = Math.max(0, Math.min(100, cap)) + '%';
                var charging = isNum(x.current_now) && x.current_now > 20000;
                fill.style.background = charging ? 'var(--success,#2FBF71)' : cap <= 15 ? 'var(--danger,#E25555)' : cap <= 30 ? 'var(--warning,#F2B544)' : 'var(--brand,var(--primary,#2f7bf6))';
            }
            statusEl.textContent = statusText(x.status);
            var hs = parseHistory(x.history).filter(function(p) { return isNum(p.v) && isNum(p.i) && isNum(p.temp); });
            var estCur = x.current_now;
            if (isNum(x.current_now) && hs.length) {
                var sign = x.current_now > 0 ? 1 : -1;
                var same = hs.slice(-40).filter(function(p) { return p.i * sign > 0; });
                if (same.length >= 3) {
                    var sumI = 0;
                    same.forEach(function(p) { sumI += Math.abs(p.i); });
                    estCur = sign * sumI / same.length;
                }
            }
            var est = '--';
            timeEl.title = '';
            if (isNum(x.charge_full_design) && x.charge_full_design > 0 && isNum(estCur) && Math.abs(estCur) > 20000) {
                var design = x.charge_full_design, curI = Math.abs(estCur);
                var remain = design * (isNum(x.capacity) ? x.capacity : 0) / 100;
                var estH = x.current_now > 0 ? (design - remain) / curI : remain / curI;
                if (x.current_now < 0) {
                    estH *= 1.1;              /* 10 % reserve on the discharge estimate */
                    timeEl.title = _('Estimated from the last 2 minutes of average discharge current, with a 10% reserve');
                } else {
                    timeEl.title = _('Estimated from the last 2 minutes of average charge current');
                }
                est = fmtTime(estH);
            }
            timeEl.textContent = (isNum(x.current_now) && x.current_now > 20000 ? _('About %s to full') : _('About %s available')).format(est);
            var dt = isNum(x.display_temp) ? x.display_temp : x.temp;
            releaseBtn.row.classList.toggle('mbatt-temp-hot', isNum(dt) && dt >= 500);
            tTemp.textContent = isNum(dt) ? (dt / 10).toFixed(1) + ' °C' : '--';
            if (isNum(dt)) tTemp.style.color = tempColor(dt / 10);
            tVolt.textContent = isNum(x.voltage_now) ? (x.voltage_now / 1000000).toFixed(3) + ' V' : '--';
            tCur.textContent = isNum(x.current_now) ? (x.current_now / 1000).toFixed(0) + ' mA' : '--';
            var chargingNow = isNum(x.current_now) && x.current_now > 20000;
            var dischargingNow = isNum(x.current_now) && x.current_now < -20000;
            tPow.textContent = (isNum(x.voltage_now) && isNum(x.current_now)) ? (x.voltage_now * x.current_now / 1000000000000).toFixed(2) + ' W' : '--';
            var dirColor = chargingNow ? 'var(--success,#2FBF71)' : dischargingNow ? 'var(--warning,#F2B544)' : '';
            tCur.style.color = dirColor; tPow.style.color = dirColor;
            statusEl.style.color = dirColor;
            dHealth.textContent = (x.health || '--') + (isNum(x.charge_full_design) && x.charge_full_design > 0 ? ' ' + _('(design capacity %d mAh)').format(Math.round(x.charge_full_design / 1000)) : '');
            dCharger.textContent = (x.charger_charge_type || '--') + ' · ' + (x.charger_status || '--');
            dUsb.textContent = x.charger_usb_type || '--';
            var lim = '--';
            if (x.charger_input_current_limit) {
                var m = String(x.charger_input_current_limit).match(/\d+/);
                if (m) lim = (Number(m[0]) / 1000).toFixed(0) + ' mA';
            }
            dLimit.textContent = lim;
            dGuard.textContent = x.base_guard_off ? _('off / taken over') : _('native');
            dTake.textContent = x.takeover ? _('Yes') : _('No');
            dPd.textContent = x.pd_active ? _('PD negotiated %s').format(x.pd_revision || '') : _('not enabled');
            dCap.textContent = (x.charger_constant_charge_current ? (Number(x.charger_constant_charge_current) / 1000).toFixed(2) + ' A' : '--') + ' ' + (x.kernel_3a === 'Y' ? _('(kernel 3A mode: enabled)') : _('(kernel 3A mode: disabled)'));
            if (hs.length >= 2) {
                function series(fn) { return hs.map(fn); }
                function range(a) { var mn = Math.min.apply(null, a), mx = Math.max.apply(null, a); return [mn, mx]; }
                var aT = series(function(p) { return p.temp / 10; });
                var aV = series(function(p) { return p.v / 1000000; });
                var aI = series(function(p) { return p.i / 1000; });
                var aP = series(function(p) { return p.v * p.i / 1000000000000; });
                var rT = range(aT), rV = range(aV);
                spTemp.style.color = tempColor(isNum(dt) ? dt / 10 : 45);
                spVolt.style.color = 'var(--info,#0ea5e9)';
                M.spark(spTemp, aT, rT[0] - 0.3, rT[1] + 0.3, aT.length);
                M.spark(spVolt, aV, rV[0] - 0.01, rV[1] + 0.01, aV.length);
                sparkSignedMagnitude(spCur, aI, 20);
                sparkSignedMagnitude(spPow, aP, 0.08);
            }
            drawLevel(x.level_history, x.capacity, x.current_now, x.last_unplug_at, x.last_unplug_capacity, x.charger_online);
        }

        update(s);
        setTimeout(redrawLevel, 0);
        var polling = false;
        setInterval(function() {
            if (polling) return;
            polling = true;
            callStatus().then(update).catch(function() {}).then(function() { polling = false; });
        }, 1000);

        return E('div', { class: 'mud' }, [
            E('style', {}, CSS),
            E('div', { class: 'mud-sec' }, [E('h3', {}, _('Battery')), hero, kpis]),
            E('div', { class: 'mud-sec' }, [E('h3', {}, _('Charge / discharge')), chartCard]),
            E('div', { class: 'mud-sec' }, [E('h3', {}, _('Management')), controls]),
            E('div', { class: 'mud-sec' }, [E('h3', {}, _('More')), more])
        ]);
    }
});
