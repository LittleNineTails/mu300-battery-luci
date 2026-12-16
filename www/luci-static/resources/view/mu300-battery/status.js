'use strict';
'require view';
'require rpc';
'require ui';
'require mu300.common as M';

var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });
var callSet = rpc.declare({ object: 'mu300battery', method: 'set', params: ['master', 'show_temp', 'thermal', 'limit', 'release'] });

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
.mbatt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}
.mbatt-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 0;border-bottom:1px solid var(--hairline,var(--border,#ddd))}
.mbatt-row:last-of-type{border-bottom:0}
.mbatt-label{font-weight:650;font-size:.85rem}
.mbatt-hint{font-size:.72rem;color:var(--text-muted,var(--text-light,#777));margin-top:3px;line-height:1.4}
.mbatt-switch{appearance:none;-webkit-appearance:none;flex:0 0 auto;width:46px;height:26px;border-radius:99px;border:1px solid var(--hairline,var(--border,#ccc));background:var(--surface-sunken,rgba(127,127,127,.18));position:relative;cursor:pointer;transition:background .18s,border-color .18s;margin:0}
.mbatt-switch::after{content:'';position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .18s}
.mbatt-switch:checked{background:var(--brand,var(--primary,#2f7bf6));border-color:transparent}
.mbatt-switch:checked::after{transform:translateX(20px)}
.mbatt-num{width:84px;text-align:center}
.mbatt-unit{font-size:.78rem;color:var(--text-muted,var(--text-light,#777))}
.mbatt-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:12px}
.mbatt-more{font-size:.78rem}
.mbatt-more summary{cursor:pointer;color:var(--text-muted,var(--text-light,#777));font-weight:600}
.mbatt-more table{width:100%;margin-top:6px;border-collapse:collapse}
.mbatt-more td{padding:3px 0;vertical-align:top}
.mbatt-more td:first-child{color:var(--text-muted,var(--text-light,#777));white-space:nowrap;padding-right:12px}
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
        return { v: Number(p[1]), i: Number(p[2]) };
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
        var kpis = E('div', { class: 'mud-kpis', style: 'margin-top:10px' }, [
            E('div', { class: 'mud-kpi' }, [tTemp, E('span', {}, '电池温度')]),
            E('div', { class: 'mud-kpi' }, [tVolt, E('span', {}, '电压')]),
            E('div', { class: 'mud-kpi' }, [tCur, E('span', {}, '电流')]),
            E('div', { class: 'mud-kpi' }, [tPow, E('span', {}, '功率')])
        ]);

        var chart = E('div', { class: 'mbatt-chart' });
        var chartCard = E('div', { class: 'mud-card', style: 'margin-top:10px' }, [
            E('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap' }, [
                E('b', { style: 'font-size:.82rem' }, '充放电功率'),
                E('span', { style: 'display:flex;gap:12px;font-size:.72rem;color:var(--text-muted,var(--text-light,#777))' }, [
                    E('span', { style: 'color:var(--success,#2FBF71)' }, '■ 充电'),
                    E('span', { style: 'color:var(--warning,#F2B544)' }, '■ 放电')
                ])
            ]),
            chart
        ]);

        var dHealth = E('span'), dCharger = E('span'), dLimit = E('span'), dGuard = E('span'), dTake = E('span'), dUsb = E('span');
        var drow = function(label, node) {
            return E('tr', {}, [E('td', {}, label), E('td', {}, node)]);
        };
        var more = E('details', { class: 'mud-card mbatt-more', style: 'margin-top:10px' }, [
            E('summary', {}, '更多信息'),
            E('table', {}, [
                drow('健康度', dHealth), drow('充电器', dCharger), drow('充电器类型', dUsb),
                drow('输入限流', dLimit), drow('mu300-power 温控', dGuard), drow('插件接管', dTake)
            ])
        ]);

        var master = E('input', { class: 'mbatt-switch', type: 'checkbox', id: 'mb-master' }); master.checked = !!s.master;
        var show = E('input', { class: 'mbatt-switch', type: 'checkbox', id: 'mb-show' }); show.checked = !!s.show_temp;
        var thermal = E('input', { class: 'mbatt-switch', type: 'checkbox', id: 'mb-thermal' }); thermal.checked = !!s.thermal;
        var release = E('input', { class: 'mbatt-switch', type: 'checkbox', id: 'mb-release' }); release.checked = !!s.release;
        var limit = E('input', { class: 'mbatt-num', type: 'number', min: 20, max: 80, value: s.limit });

        var srow = function(box, title, hint) {
            return E('div', { class: 'mbatt-row' }, [
                E('div', { style: 'min-width:0' }, [E('div', { class: 'mbatt-label' }, title), E('div', { class: 'mbatt-hint' }, hint)]),
                box
            ]);
        };
        var settings = E('div', { class: 'mud-sec' }, [
            E('h3', {}, '开关'),
            E('div', { class: 'mud-card' }, [
                srow(master, '启用电池管理插件', '关闭后恢复 mu300-power 原有的充电温控（45/40°C），首页也不再显示温度。'),
                srow(show, '在设备详情页显示电池温度', '在首页顶部温度栏追加电池温度。'),
                srow(thermal, '温控限充', '温度达到阈值时停止充电，降到阈值 5°C 以下恢复。默认阈值 45°C 时由 mu300-power 原生逻辑处理。'),
                E('div', { class: 'mbatt-row' }, [
                    E('div', {}, [E('div', { class: 'mbatt-label' }, '温控阈值'), E('div', { class: 'mbatt-hint' }, '20–80，默认 45')]),
                    E('span', { style: 'display:flex;align-items:center;gap:6px' }, [limit, E('span', { class: 'mbatt-unit' }, '°C')])
                ]),
                srow(release, '解除温控限制充电', '强制充电，无视温度阈值；仅在插件启用时有效。'),
                E('div', { class: 'mbatt-actions' }, [
                    E('button', { class: 'mud-btn on', type: 'button', click: function() {
                        var btn = this; btn.disabled = true;
                        callSet(master.checked ? 1 : 0, show.checked ? 1 : 0, thermal.checked ? 1 : 0, Number(limit.value), release.checked ? 1 : 0)
                            .then(function(r) {
                                if (!r || !r.ok) throw new Error((r && r.error) || '保存失败');
                                notify('设置已应用。');
                                window.location.reload();
                            })
                            .catch(function(e) { notify(e.message); btn.disabled = false; });
                    } }, '保存并应用')
                ])
            ])
        ]);

        function drawChart(history) {
            while (chart.firstChild) chart.removeChild(chart.firstChild);
            var pts = parseHistory(history).map(function(p) { return p.v * p.i / 1000000000000; });
            if (pts.length < 2) {
                chart.appendChild(E('div', { style: 'text-align:center;padding-top:44px;color:var(--text-muted,var(--text-light,#777));font-size:.78rem' }, '正在采集充放电数据…'));
                return;
            }
            var max = Math.max.apply(null, pts.map(Math.abs));
            if (!(max > 0)) max = 0.5;
            var ns = 'http://www.w3.org/2000/svg';
            var svg = document.createElementNS(ns, 'svg');
            svg.setAttribute('viewBox', '0 0 300 100');
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.style.width = '100%'; svg.style.height = '100%';
            function line(x1, y1, x2, y2, color) {
                var e = document.createElementNS(ns, 'line');
                e.setAttribute('x1', x1); e.setAttribute('y1', y1);
                e.setAttribute('x2', x2); e.setAttribute('y2', y2);
                e.style.stroke = color; e.setAttribute('stroke-width', 1.6);
                svg.appendChild(e);
            }
            line(0, 50, 300, 50, 'var(--hairline, var(--border, #888))');
            for (var i = 1; i < pts.length; i++) {
                var x1 = (i - 1) * 300 / (pts.length - 1), x2 = i * 300 / (pts.length - 1);
                var y1 = 50 - pts[i - 1] / max * 40, y2 = 50 - pts[i] / max * 40;
                var color = (pts[i] >= 0 && pts[i - 1] >= 0) ? 'var(--success,#2FBF71)' : (pts[i] <= 0 && pts[i - 1] <= 0) ? 'var(--warning,#F2B544)' : 'var(--text-muted,#888)';
                line(x1, y1, x2, y2, color);
            }
            chart.appendChild(svg);
        }

        function update(x) {
            if (!x || x.error) return;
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
                var design = x.charge_full_design, cur = Math.abs(x.current_now);
                var remain = design * (isNum(x.capacity) ? x.capacity : 0) / 100;
                est = fmtTime(x.current_now > 0 ? (design - remain) / cur : remain / cur);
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
            drawChart(x.history);
        }

        update(s);
        setInterval(function() {
            callStatus().then(function(x) { update(x); }).catch(function() {});
        }, 5000);

        return E('div', { class: 'mud' }, [
            E('style', {}, CSS),
            hero, kpis, chartCard, settings, more
        ]);
    }
});
