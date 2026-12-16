'use strict';
'require view';
'require rpc';
'require ui';

var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });
var callSet = rpc.declare({ object: 'mu300battery', method: 'set', params: ['master', 'show_temp', 'thermal', 'limit', 'release'] });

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
        return { t: Number(p[0]), v: Number(p[1]), i: Number(p[2]), cap: Number(p[3]), temp: Number(p[4]) };
    }).filter(function(p) { return isNum(p.v) && isNum(p.i); });
}
function statusText(s) {
    var st = String(s || '');
    return st === 'Charging' ? '充电中' : st === 'Discharging' ? '放电中' : st === 'Full' ? '已充满' : st === 'Not charging' ? '未充电' : (st || '--');
}

return view.extend({
    load: callStatus,
    render: function(s) {
        if (!s || s.error) return E('p', {}, '无法读取电池信息。');
        var notify = function(m) { ui.addNotification(null, E('p', {}, m)); };

        var fill = E('span', { id: 'batt-fill', style: 'display:block;height:100%;border-radius:3px;width:0%' });
        var icon = E('span', { style: 'display:inline-flex;align-items:center;gap:3px;vertical-align:middle;color:inherit' }, [
            E('span', { style: 'display:inline-block;width:54px;height:27px;border:2px solid currentColor;border-radius:6px;padding:2px' }, [fill]),
            E('span', { style: 'display:inline-block;width:4px;height:12px;border-radius:0 3px 3px 0;background:currentColor' })
        ]);
        var capEl = E('b', { id: 'batt-cap', style: 'font-size:34px;line-height:1' });
        var statusEl = E('span', { id: 'batt-status', style: 'opacity:.8' });
        var timeEl = E('span', { id: 'batt-time', style: 'opacity:.8' });
        var top = E('div', { style: 'display:flex;align-items:center;gap:14px;flex-wrap:wrap' }, [
            icon,
            E('div', {}, [
                capEl,
                E('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;font-size:13px;margin-top:2px' }, [statusEl, timeEl])
            ])
        ]);

        var tTemp = E('span', { id: 'm-temp' }), tVolt = E('span', { id: 'm-volt' }), tCur = E('span', { id: 'm-cur' }), tPow = E('span', { id: 'm-pow' });
        var tile = function(label, node) {
            return E('div', { style: 'border:1px solid rgba(128,128,128,.35);border-radius:10px;padding:8px 10px' }, [
                E('div', { style: 'font-size:12px;opacity:.65' }, label),
                E('div', { style: 'font-size:18px;font-weight:600;margin-top:2px' }, node)
            ]);
        };
        var grid = E('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-top:14px' }, [
            tile('温度', tTemp), tile('电压', tVolt), tile('当前电流', tCur), tile('功率', tPow)
        ]);

        var chart = E('div', { id: 'batt-chart', style: 'height:112px;margin-top:12px' });
        var chartBox = E('div', {}, [E('div', { style: 'font-size:13px;opacity:.7;margin-top:12px' }, '充放电功率曲线'), chart]);

        var dHealth = E('span'), dCharger = E('span'), dLimit = E('span'), dGuard = E('span'), dTake = E('span'), dUsb = E('span');
        var drow = function(label, node) {
            return E('tr', {}, [E('td', { style: 'padding:3px 12px 3px 0;opacity:.65;white-space:nowrap' }, label), E('td', { style: 'padding:3px 0' }, node)]);
        };
        var details = E('details', { style: 'margin-top:12px;font-size:13px' }, [
            E('summary', { style: 'cursor:pointer;opacity:.8' }, '更多信息'),
            E('table', { style: 'margin-top:6px' }, [
                drow('健康度', dHealth), drow('充电器', dCharger), drow('充电器类型', dUsb),
                drow('输入限流', dLimit), drow('mu300-power 温控', dGuard), drow('插件接管', dTake)
            ])
        ]);

        var master = E('input', { id: 'opt-master', type: 'checkbox', style: 'width:auto' }); master.checked = !!s.master;
        var show = E('input', { id: 'opt-show-temp', type: 'checkbox', style: 'width:auto' }); show.checked = !!s.show_temp;
        var thermal = E('input', { id: 'opt-thermal', type: 'checkbox', style: 'width:auto' }); thermal.checked = !!s.thermal;
        var release = E('input', { id: 'opt-release', type: 'checkbox', style: 'width:auto' }); release.checked = !!s.release;
        var limit = E('input', { id: 'opt-limit', type: 'number', min: 20, max: 80, value: s.limit, style: 'width:90px' });

        var opt = function(id, box, title, hint) {
            return E('div', { style: 'margin:15px 0 0' }, [
                E('label', { for: id, style: 'display:flex;align-items:center;gap:10px;font-weight:600;cursor:pointer' }, [box, title]),
                E('div', { style: 'font-size:12px;opacity:.65;margin:4px 0 0 26px' }, hint)
            ]);
        };

        var save = E('button', { type: 'button', class: 'cbi-button cbi-button-apply' }, '保存并应用');
        save.addEventListener('click', function() {
            save.disabled = true;
            callSet(master.checked ? 1 : 0, show.checked ? 1 : 0, thermal.checked ? 1 : 0, Number(limit.value), release.checked ? 1 : 0)
                .then(function(r) {
                    if (!r || !r.ok) throw new Error((r && r.error) || '保存失败');
                    notify('设置已应用。');
                    window.location.reload();
                })
                .catch(function(e) { notify(e.message); save.disabled = false; });
        });

        function drawChart(history) {
            while (chart.firstChild) chart.removeChild(chart.firstChild);
            var pts = parseHistory(history).map(function(p) { return p.v * p.i / 1000000000000; });
            if (pts.length < 2) {
                chart.appendChild(E('div', { style: 'opacity:.6;font-size:13px;padding-top:40px;text-align:center' }, '正在采集充放电数据…'));
                return;
            }
            var max = Math.max.apply(null, pts.map(Math.abs));
            if (!(max > 0)) max = 0.5;
            var ns = 'http://www.w3.org/2000/svg';
            var svg = document.createElementNS(ns, 'svg');
            svg.setAttribute('viewBox', '0 0 300 100');
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.style.width = '100%'; svg.style.height = '100%';
            function line(x1, y1, x2, y2, color, width) {
                var e = document.createElementNS(ns, 'line');
                e.setAttribute('x1', x1); e.setAttribute('y1', y1);
                e.setAttribute('x2', x2); e.setAttribute('y2', y2);
                e.setAttribute('stroke', color); e.setAttribute('stroke-width', width || 1.5);
                svg.appendChild(e);
            }
            line(0, 50, 300, 50, 'rgba(128,128,128,.45)', 1);
            for (var i = 1; i < pts.length; i++) {
                var x1 = (i - 1) * 300 / (pts.length - 1), x2 = i * 300 / (pts.length - 1);
                var y1 = 50 - pts[i - 1] / max * 40, y2 = 50 - pts[i] / max * 40;
                var color = (pts[i] >= 0 && pts[i - 1] >= 0) ? '#16a34a' : (pts[i] <= 0 && pts[i - 1] <= 0) ? '#ea580c' : '#9ca3af';
                line(x1, y1, x2, y2, color, 1.6);
            }
            chart.appendChild(svg);
            chart.appendChild(E('div', { style: 'display:flex;gap:14px;font-size:12px;margin-top:2px;opacity:.85' }, [
                E('span', { style: 'color:#16a34a' }, '■ 充电'), E('span', { style: 'color:#ea580c' }, '■ 放电'), E('span', { style: 'opacity:.6' }, '最近 ' + pts.length + ' 次采样')
            ]));
        }

        function update(x) {
            if (!x || x.error) return;
            var cap = isNum(x.capacity) ? x.capacity : null;
            if (cap != null) {
                capEl.textContent = cap + '%';
                fill.style.width = Math.max(0, Math.min(100, cap)) + '%';
                var charging = isNum(x.current_now) && x.current_now > 20000;
                fill.style.background = charging ? '#16a34a' : cap <= 15 ? '#dc2626' : cap <= 30 ? '#d97706' : '#16a34a';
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
            tVolt.textContent = isNum(x.voltage_now) ? (x.voltage_now / 1000000).toFixed(3) + ' V' : '--';
            tCur.textContent = isNum(x.current_now) ? (x.current_now / 1000).toFixed(0) + ' mA' : '--';
            tPow.textContent = (isNum(x.voltage_now) && isNum(x.current_now)) ? Math.abs(x.voltage_now * x.current_now / 1000000000000).toFixed(2) + ' W' : '--';
            dHealth.textContent = (x.health || '--') + (isNum(x.charge_full_design) && x.charge_full_design > 0 ? '（设计容量 ' + (x.charge_full_design / 1000).toFixed(0) + ' mAh）' : '');
            dCharger.textContent = (x.charger_charge_type || '--') + ' · ' + (x.charger_status || '--');
            dUsb.textContent = x.charger_usb_type || '--';
            var lim = '';
            if (x.charger_input_current_limit) {
                var m = String(x.charger_input_current_limit).match(/\d+/);
                lim = m ? (Number(m[0]) / 1000).toFixed(0) + ' mA' : '--';
            }
            dLimit.textContent = lim || '--';
            dGuard.textContent = x.base_guard_off ? '关闭/被接管' : '原生工作';
            dTake.textContent = x.takeover ? '是' : '否';
            drawChart(x.history);
        }

        update(s);
        var timer = setInterval(function() {
            callStatus().then(function(x) { update(x); }).catch(function() {});
        }, 5000);
        this._batteryRefresh = timer;

        return E('div', { class: 'cbi-map' }, [
            E('h2', {}, 'MU300 电池'),
            E('div', { class: 'cbi-section' }, [
                top, grid, chartBox,
                details,
                opt('opt-master', master, '启用电池管理插件', '关闭后恢复 mu300-power 原有的充电温控（45/40°C），首页也不再显示温度。'),
                opt('opt-show-temp', show, '在设备详情页显示电池温度', '在首页顶部温度栏追加电池温度。'),
                opt('opt-thermal', thermal, '温控限充', '温度达到阈值时停止充电，降到阈值 5°C 以下恢复。默认阈值 45°C 时由 mu300-power 原生逻辑处理。'),
                E('div', { style: 'display:flex;align-items:center;gap:8px;margin:10px 0 0 26px' }, [
                    E('label', { for: 'opt-limit', style: 'opacity:.75' }, '温控阈值'),
                    limit, E('span', { style: 'opacity:.75' }, '°C（20–80，默认 45）')
                ]),
                opt('opt-release', release, '解除温控限制充电', '强制充电，无视温度阈值；仅在插件启用时有效。'),
                E('div', { class: 'cbi-page-actions' }, save)
            ])
        ]);
    }
});
