'use strict';
'require view';
'require rpc';
'require ui';
'require mu300.common as M';

var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });
var callSet = rpc.declare({ object: 'mu300battery', method: 'set', params: ['master', 'show_temp', 'thermal', 'limit', 'release', 'pd', 'input_3a'] });

var CSS = `
.mbatt-hero{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.mbatt-icon{display:inline-flex;align-items:center;gap:3px;color:var(--text,#222)}
.mbatt-shell{width:74px;height:34px;border:2.5px solid currentColor;border-radius:9px;padding:3px;display:flex}
.mbatt-fill{display:block;height:100%;border-radius:5px;width:0%;transition:width .3s}
.mbatt-nub{width:5px;height:14px;border-radius:0 3px 3px 0;background:currentColor}
.mbatt-cap{font-size:42px;font-weight:750;line-height:1;font-variant-numeric:tabular-nums}
.mbatt-now{font-size:.8rem;color:var(--text-muted,var(--text-light,#777));margin-top:3px}
.mbatt-chart{height:128px;margin-top:4px}
.mbatt-chart svg{overflow:visible}
.mbatt-more{font-size:.78rem}
.mbatt-more summary{cursor:pointer;color:var(--text-muted,var(--text-light,#777));font-weight:600}
.mbatt-more table{width:100%;margin-top:6px;border-collapse:collapse}
.mbatt-more td{padding:3px 0;vertical-align:top}
.mbatt-more td:first-child{color:var(--text-muted,var(--text-light,#777));white-space:nowrap;padding-right:12px}
.mbatt-threshold{display:flex;align-items:center;gap:8px;margin-top:10px}
.mbatt-threshold input{width:88px;text-align:center}
`;

function isNum(x) { return typeof x === 'number' && isFinite(x); }
function fmtTime(h) {
    if (!isNum(h) || h <= 0 || h > 999) return '--';
    var n = Math.round(h * 60), hh = Math.floor(n / 60), mm = n % 60;
    if (hh > 48) return '--';
    return (hh ? hh + ' 小时 ' : '') + mm + ' 分';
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
    return st === 'Charging' ? '充电中' : st === 'Discharging' ? '放电中' : st === 'Full' ? '已充满' : st === 'Not charging' ? '未充电' : (st || '--');
}
function tempColor(t) { return M.qCol(t >= 50 ? 'poor' : t >= 45 ? 'fair' : 'good'); }

return view.extend({
    load: callStatus,
    render: function(s) {
        if (!s || s.error) return E('p', {}, '无法读取电池信息。');
        M.injectCss();
        var notify = function(m) { ui.addNotification(null, E('p', {}, m)); };
        var cur = { master: !!s.master, show_temp: !!s.show_temp, thermal: !!s.thermal, release: !!s.release, pd: !!s.pd, input_3a: !!s.input_3a, limit: s.limit || 45 };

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
        var kpis = E('div', { class: 'mud-kpis', style: 'margin-top:10px' }, [
            E('div', { class: 'mud-kpi' }, [tTemp, E('span', {}, '电池温度'), spTemp]),
            E('div', { class: 'mud-kpi' }, [tVolt, E('span', {}, '电压'), spVolt]),
            E('div', { class: 'mud-kpi' }, [tCur, E('span', {}, '电流'), spCur]),
            E('div', { class: 'mud-kpi' }, [tPow, E('span', {}, '功率'), spPow])
        ]);

        var lastTitle = E('b', { id: 'mb-last-title', style: 'font-size:1.05rem' }, '电量');
        var lastSub = E('span', { id: 'mb-last-sub', style: 'font-size:.75rem;color:var(--text-muted,var(--text-light,#777))' });
        var chart = E('div', { class: 'mbatt-chart' });
        var chartCard = E('div', { class: 'mud-card' }, [
            E('div', { style: 'display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap' }, [
                E('div', {}, [lastTitle, E('div', { style: 'margin-top:3px' }, [lastSub])]),
                E('span', { style: 'display:flex;align-items:center;gap:6px;font-size:.72rem;color:var(--text-muted,var(--text-light,#777))' }, [
                    E('span', { style: 'display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--success,#2FBF71)' }),
                    '充电时段'
                ])
            ]),
            chart
        ]);

        var dHealth = E('span'), dCharger = E('span'), dLimit = E('span'), dGuard = E('span'), dTake = E('span'), dUsb = E('span'), dPd = E('span'), dCap = E('span');
        var drow = function(label, node) { return E('tr', {}, [E('td', {}, label), E('td', {}, node)]); };
        var more = E('div', { class: 'mud-card mbatt-more' }, [
            E('details', {}, [
                E('summary', {}, '更多信息'),
                E('table', {}, [
                    drow('健康度', dHealth), drow('充电器', dCharger), drow('充电器类型', dUsb),
                    drow('输入限流', dLimit), drow('充电电流上限', dCap),
                    drow('USB PD', dPd), drow('mu300-power 温控', dGuard), drow('插件接管', dTake)
                ])
            ])
        ]);

        function args(over) {
            var v = { master: cur.master, show_temp: cur.show_temp, thermal: cur.thermal, release: cur.release, pd: cur.pd, input_3a: cur.input_3a };
            for (var k in over) v[k] = over[k];
            return [v.master ? 1 : 0, v.show_temp ? 1 : 0, v.thermal ? 1 : 0, Number(limit.value), v.release ? 1 : 0, v.pd ? 1 : 0, v.input_3a ? 1 : 0];
        }
        function makeBtn(key, label) {
            var b = E('button', { class: 'mud-btn', type: 'button' }, label);
            b.addEventListener('click', function() {
                b.disabled = true;
                var next = !cur[key];
                var over = {}; over[key] = next;
                callSet.apply(null, args(over)).then(function(r) {
                    if (!r || !r.ok) throw new Error((r && r.error) || '保存失败');
                    cur[key] = next;
                    b.classList.toggle('on', next);
                    b.disabled = false;
                }).catch(function(e) { notify(e.message); b.disabled = false; });
            });
            return b;
        }
        var masterBtn = makeBtn('master', '插件总开关');
        var showBtn = makeBtn('show_temp', '显示电池温度');
        var thermalBtn = makeBtn('thermal', '温控限充');
        var releaseBtn = makeBtn('release', '解除温控限制');
        var pdBtn = makeBtn('pd', 'USB PD');
        var in3Btn = makeBtn('input_3a', '3A 输入');
        var limit = E('input', { type: 'number', min: 20, max: 80, value: cur.limit });
        var limitBtn = E('button', { class: 'mud-btn', type: 'button' }, '应用阈值');
        limitBtn.addEventListener('click', function() {
            limitBtn.disabled = true;
            callSet.apply(null, args({})).then(function(r) {
                if (!r || !r.ok) throw new Error((r && r.error) || '保存失败');
                cur.limit = Number(limit.value);
                notify('阈值已应用。');
            }).catch(function(e) { notify(e.message); })
            .then(function() { limitBtn.disabled = false; });
        });

        var controls = E('div', { class: 'mud-card' }, [
            E('div', { class: 'mud-ctl', style: 'grid-template-columns:repeat(auto-fit,minmax(140px,1fr))' }, [
                masterBtn, showBtn, thermalBtn, releaseBtn, pdBtn, in3Btn
            ]),
            E('div', { class: 'mbatt-threshold' }, [
                E('span', { style: 'font-size:.8rem;color:var(--text-muted,var(--text-light,#777))' }, '温控阈值'),
                limit, E('span', { style: 'font-size:.78rem;color:var(--text-muted,var(--text-light,#777))' }, '°C（20–80，默认 45）'), limitBtn
            ]),
            E('div', { class: 'mud-note' }, '总开关关闭后恢复 mu300-power 原生温控（45/40°C）并恢复 2A 输入。默认为 45°C 时由原生逻辑处理；自定义阈值、关闭温控或解除限制时由本插件接管充电。'),
            E('div', { class: 'mud-note' }, 'USB PD：实验功能（mu300-usb pd），仅协商 5V/2A。3A 输入：强制输入限流 3A（需总开关开启、3A 电源，可能超过 PD/BC1.2 协商值）；驱动充电电流仍上限 1.98A，内核 3A 充电需启动参数 bq256xx_charger.u30air_3a=1。')
        ]);

        function drawLevel(historyStr, liveCap, liveCurrent) {
            while (chart.firstChild) chart.removeChild(chart.firstChild);
            var samples = [];
            if (historyStr) {
                historyStr.split(';').forEach(function(l) {
                    if (!l) return;
                    var p = l.trim().split(/\s+/);
                    if (p.length >= 3) samples.push({ t: Number(p[0]), cap: Number(p[1]), i: Number(p[2]) });
                });
            }
            if (isNum(liveCap)) samples.push({ t: Date.now() / 1000, cap: liveCap, i: isNum(liveCurrent) ? liveCurrent : 0 });
            var now = Date.now() / 1000;
            var endH = Math.floor(now / 3600), firstH = endH - 23;
            var slots = {}, n = 0;
            samples.forEach(function(s) {
                var h = Math.floor(s.t / 3600);
                if (h < firstH || h > endH) return;
                var b = slots[h] || (slots[h] = { cap: s.cap, chg: false });
                b.cap = s.cap;
                if (s.i > 20000) b.chg = true;
                n++;
            });
            var last = null;
            for (var i = samples.length - 1; i >= 0; i--) {
                if (samples[i].i > 20000) {
                    var start = i;
                    while (start > 0 && samples[start - 1].i > 20000) start--;
                    var maxCap = 0;
                    for (var k = start; k <= i; k++) maxCap = Math.max(maxCap, samples[k].cap);
                    last = { cap: maxCap, endT: samples[i].t, ongoing: i === samples.length - 1 };
                    break;
                }
            }
            if (!last) {
                lastTitle.textContent = '暂无充电记录';
                lastSub.textContent = '';
            } else if (last.ongoing) {
                lastTitle.textContent = '正在充电至 ' + last.cap + '%';
                lastSub.textContent = '现在';
            } else {
                lastTitle.textContent = '上次充电至 ' + last.cap + '%';
                lastSub.textContent = fmtTime((now - last.endT) / 3600) + '前';
            }
            if (n < 2) {
                chart.appendChild(E('div', { style: 'text-align:center;padding-top:44px;color:var(--text-muted,var(--text-light,#777));font-size:.78rem' }, '正在采集电量数据…'));
                return;
            }
            var ns = 'http://www.w3.org/2000/svg';
            var svg = document.createElementNS(ns, 'svg');
            svg.setAttribute('viewBox', '0 0 340 150');
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.style.width = '100%'; svg.style.height = '100%';
            var left = 34, right = 336, top = 8, bottom = 118;
            function line(y) {
                var e = document.createElementNS(ns, 'line');
                e.setAttribute('x1', left); e.setAttribute('x2', right);
                e.setAttribute('y1', y); e.setAttribute('y2', y);
                e.style.stroke = 'var(--hairline, var(--border, #888))'; e.setAttribute('stroke-width', 1);
                svg.appendChild(e);
            }
            function text(x, y, t, anchor) {
                var e = document.createElementNS(ns, 'text');
                e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('font-size', 9);
                e.setAttribute('text-anchor', anchor || 'start');
                e.style.fill = 'var(--text-muted, var(--text-light, #777))';
                e.textContent = t;
                svg.appendChild(e);
            }
            line(top); line((top + bottom) / 2); line(bottom);
            text(2, top + 3, '100%'); text(2, (top + bottom) / 2 + 3, '50%'); text(2, bottom + 3, '0%');
            var slotW = (right - left) / 24;
            for (var h = firstH; h <= endH; h++) {
                var s = slots[h];
                if (!s) continue;
                var x = left + (h - firstH) * slotW + slotW * 0.19;
                var bw = slotW * 0.62;
                var cap = Math.max(0, Math.min(100, s.cap));
                var y = bottom - cap / 100 * (bottom - top);
                var rect = document.createElementNS(ns, 'rect');
                rect.setAttribute('x', x.toFixed(1)); rect.setAttribute('y', y.toFixed(1));
                rect.setAttribute('width', bw.toFixed(1)); rect.setAttribute('height', (bottom - y).toFixed(1));
                rect.setAttribute('rx', 2);
                rect.style.fill = s.chg ? 'var(--success,#2FBF71)' : 'var(--brand,var(--primary,#2f7bf6))';
                svg.appendChild(rect);
            }
            [0, 6, 12, 18, 23].forEach(function(idx) {
                var h = firstH + idx;
                var label = idx === 23 ? '现在' : ((new Date(h * 3600 * 1000).getHours()) + '时');
                text(left + idx * slotW + slotW / 2, bottom + 14, label, 'middle');
            });
            chart.appendChild(svg);
        }

        function update(x) {
            if (!x || x.error) return;
            cur.master = !!x.master; cur.show_temp = !!x.show_temp; cur.thermal = !!x.thermal; cur.release = !!x.release; cur.pd = !!x.pd; cur.input_3a = !!x.input_3a; cur.limit = x.limit;
            var states = [masterBtn, showBtn, thermalBtn, releaseBtn, pdBtn, in3Btn];
            [x.master, x.show_temp, x.thermal, x.release, x.pd, x.input_3a].forEach(function(v, i) { states[i].classList.toggle('on', !!v); });
            var cap = isNum(x.capacity) ? x.capacity : null;
            if (cap != null) {
                capEl.textContent = cap + '%';
                fill.style.width = Math.max(0, Math.min(100, cap)) + '%';
                var charging = isNum(x.current_now) && x.current_now > 20000;
                fill.style.background = charging ? 'var(--success,#2FBF71)' : cap <= 15 ? 'var(--danger,#E25555)' : cap <= 30 ? 'var(--warning,#F2B544)' : 'var(--success,#2FBF71)';
            }
            statusEl.textContent = statusText(x.status);
            var est = '--';
            if (isNum(x.charge_full_design) && x.charge_full_design > 0 && isNum(x.current_now) && Math.abs(x.current_now) > 20000) {
                var design = x.charge_full_design, curI = Math.abs(x.current_now);
                var remain = design * (isNum(x.capacity) ? x.capacity : 0) / 100;
                est = fmtTime(x.current_now > 0 ? (design - remain) / curI : remain / curI);
            }
            timeEl.textContent = '约 ' + est + (isNum(x.current_now) && x.current_now > 20000 ? ' 至充满' : ' 可用');
            tTemp.textContent = isNum(x.temp) ? (x.temp / 10).toFixed(1) + ' °C' : '--';
            if (isNum(x.temp)) tTemp.style.color = tempColor(x.temp / 10);
            tVolt.textContent = isNum(x.voltage_now) ? (x.voltage_now / 1000000).toFixed(3) + ' V' : '--';
            tCur.textContent = isNum(x.current_now) ? (x.current_now / 1000).toFixed(0) + ' mA' : '--';
            tPow.textContent = (isNum(x.voltage_now) && isNum(x.current_now)) ? Math.abs(x.voltage_now * x.current_now / 1000000000000).toFixed(2) + ' W' : '--';
            dHealth.textContent = (x.health || '--') + (isNum(x.charge_full_design) && x.charge_full_design > 0 ? '（设计容量 ' + (x.charge_full_design / 1000).toFixed(0) + ' mAh）' : '');
            dCharger.textContent = (x.charger_charge_type || '--') + ' · ' + (x.charger_status || '--');
            dUsb.textContent = x.charger_usb_type || '--';
            var lim = '--';
            if (x.charger_input_current_limit) {
                var m = String(x.charger_input_current_limit).match(/\d+/);
                if (m) lim = (Number(m[0]) / 1000).toFixed(0) + ' mA';
            }
            dLimit.textContent = lim;
            dGuard.textContent = x.base_guard_off ? '关闭/被接管' : '原生工作';
            dTake.textContent = x.takeover ? '是' : '否';
            dPd.textContent = x.pd_active ? ('已协商 PD ' + (x.pd_revision || '')) : '未启用';
            dCap.textContent = (x.charger_constant_charge_current ? (Number(x.charger_constant_charge_current) / 1000).toFixed(2) + ' A' : '--') + '（内核 3A 模式：' + (x.kernel_3a === 'Y' ? '已启用' : '未启用') + '）';
            var hs = parseHistory(x.history).filter(function(p) { return isNum(p.v) && isNum(p.i) && isNum(p.temp); });
            if (hs.length >= 2) {
                function series(fn) { return hs.map(fn); }
                function range(a) { var mn = Math.min.apply(null, a), mx = Math.max.apply(null, a); return [mn, mx]; }
                var aT = series(function(p) { return p.temp / 10; });
                var aV = series(function(p) { return p.v / 1000000; });
                var aI = series(function(p) { return p.i / 1000; });
                var aP = series(function(p) { return p.v * p.i / 1000000000000; });
                var rT = range(aT), rV = range(aV);
                spTemp.style.color = tempColor(isNum(x.temp) ? x.temp / 10 : 45);
                spVolt.style.color = 'var(--info,#0ea5e9)';
                spCur.style.color = 'var(--brand,var(--primary,#2f7bf6))';
                var chargingNow = isNum(x.current_now) && x.current_now > 20000;
                spPow.style.color = chargingNow ? 'var(--success,#2FBF71)' : 'var(--warning,#F2B544)';
                M.spark(spTemp, aT, rT[0] - 0.3, rT[1] + 0.3, aT.length);
                M.spark(spVolt, aV, rV[0] - 0.01, rV[1] + 0.01, aV.length);
                var maxI = Math.max(1, Math.max.apply(null, aI.map(Math.abs)));
                M.spark(spCur, aI, -maxI, maxI, aI.length);
                var maxP = Math.max(0.1, Math.max.apply(null, aP.map(Math.abs)));
                M.spark(spPow, aP, -maxP, maxP, aP.length);
            }
            drawLevel(x.level_history, x.capacity, x.current_now);
        }

        update(s);
        setInterval(function() { callStatus().then(function(x) { update(x); }).catch(function() {}); }, 2000);

        return E('div', { class: 'mud' }, [
            E('style', {}, CSS),
            E('div', { class: 'mud-sec' }, [E('h3', {}, '电池'), hero, kpis]),
            E('div', { class: 'mud-sec' }, [E('h3', {}, '充放电'), chartCard]),
            E('div', { class: 'mud-sec' }, [E('h3', {}, '管理'), controls]),
            E('div', { class: 'mud-sec' }, [E('h3', {}, '更多'), more])
        ]);
    }
});
