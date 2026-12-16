'use strict';
'require view';
'require rpc';
'require ui';

var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });
var callSet = rpc.declare({ object: 'mu300battery', method: 'set', params: ['master', 'show_temp', 'thermal', 'limit', 'release'] });

function f(n, d) { return (typeof n === 'number' && isFinite(n)) ? n.toFixed(d) : '--'; }

return view.extend({
    load: callStatus,
    render: function(s) {
        if (!s || s.error) return E('p', {}, '无法读取电池信息。');
        var notify = function(m) { ui.addNotification(null, E('p', {}, m)); };
        var row = function(k, v) { return E('tr', { class: 'tr' }, [E('td', { class: 'td' }, k), E('td', { class: 'td' }, v)]); };
        var health = s.health || '--';
        var design = (typeof s.charge_full_design === 'number' && s.charge_full_design > 0) ? (s.charge_full_design / 1000).toFixed(0) + ' mAh' : '--';
        var temp = (typeof s.temp === 'number') ? (s.temp / 10).toFixed(1) + ' °C' : '--';
        var volt = (typeof s.voltage_now === 'number') ? (s.voltage_now / 1000000).toFixed(3) + ' V' : '--';
        var cur = (typeof s.current_now === 'number') ? (s.current_now / 1000).toFixed(0) + ' mA' : '--';
        var pw = (typeof s.voltage_now === 'number' && typeof s.current_now === 'number') ? f(s.voltage_now * s.current_now / 1000000000000, 2) + ' W' : '--';
        var base = s.base_guard_off ? '关闭（插件接管或 mu300-power 自身异常）' : '开启';
        var take = s.takeover ? '是，插件正在管理充电温度' : '否';
        var battery = E('table', { class: 'table cbi-section-table' }, [
            row('容量', (typeof s.capacity === 'number' ? s.capacity + '%' : '--')),
            row('温度', temp),
            row('电压', volt),
            row('当前电流', cur),
            row('功率', pw),
            row('健康度', health + '（设计容量 ' + design + '）'),
            row('充电状态', s.status || '--'),
            row('充电器', [s.charger_charge_type || '--', ' · ', s.charger_status || '--', ' · ', s.charger_usb_type || '--'].join('')),
            row('输入限流', (s.charger_input_current_limit ? ((Number(String(s.charger_input_current_limit).match(/\d+/) ? String(s.charger_input_current_limit).match(/\d+/)[0] : 0) / 1000).toFixed(0)) + ' mA' : '--')),
            row('mu300-power 温控', base),
            row('插件接管', take)
        ]);

        var master = E('input', { type: 'checkbox' }); master.checked = !!s.master;
        var show = E('input', { type: 'checkbox' }); show.checked = !!s.show_temp;
        var thermal = E('input', { type: 'checkbox' }); thermal.checked = !!s.thermal;
        var release = E('input', { type: 'checkbox' }); release.checked = !!s.release;
        var limit = E('input', { type: 'number', min: 20, max: 80, value: s.limit, class: 'cbi-input-text' });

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

        var cbi = function(id, label, input, hint) {
            return E('div', { class: 'cbi-value' }, [
                E('label', { class: 'cbi-value-title', for: id }, label),
                E('div', { class: 'cbi-value-field' }, [input, hint ? E('div', { class: 'cbi-value-description' }, hint) : ''])
            ]);
        };

        return E('div', { class: 'cbi-map' }, [
            E('h2', {}, 'MU300 电池'),
            E('div', { class: 'cbi-section' }, [
                E('h3', {}, '电池状态'),
                battery
            ]),
            E('div', { class: 'cbi-section' }, [
                E('h3', {}, '开关'),
                cbi('opt-master', '启用电池管理插件', master, '关闭后恢复 mu300-power 原有的充电温控（45/40°C），首页也不再显示温度。'),
                cbi('opt-show-temp', '在设备详情页显示电池温度', show, '在首页电池卡片后追加当前电池温度。'),
                cbi('opt-thermal', '温控限充', thermal, '温度达到阈值时停止充电，降到阈值 5°C 以下恢复。默认阈值 45°C 时由 mu300-power 原生逻辑处理。'),
                cbi('opt-limit', '温控阈值（°C）', limit, '20–80，默认 45。'),
                cbi('opt-release', '解除温控限制充电', release, '强制充电，无视温度阈值；仅在插件启用时有效。')
            ]),
            E('div', { class: 'cbi-page-actions' }, save)
        ]);
    }
});
