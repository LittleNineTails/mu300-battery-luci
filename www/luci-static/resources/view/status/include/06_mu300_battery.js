'use strict';
'require baseclass';
'require rpc';

var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });
var started = false, state = null, busy = false;

function paint() {
    if (!state) return;
    var node = document.getElementById('batt-l');
    if (!node) return;
    var span = node.querySelector('.mu300-batt-temp');
    var show = state.master && state.show_temp && typeof state.temp === 'number';
    if (show) {
        var text = ' · ' + (state.temp / 10).toFixed(1) + ' °C';
        if (!span) {
            span = document.createElement('span');
            span.className = 'mu300-batt-temp';
            node.appendChild(span);
        }
        if (span.textContent !== text) span.textContent = text;
    } else if (span && span.parentNode) {
        span.parentNode.removeChild(span);
    }
}

function poll() {
    if (busy) return;
    busy = true;
    callStatus().then(function(s) {
        busy = false;
        if (s && !s.error) { state = s; paint(); }
    }).catch(function() { busy = false; });
}

function observe() {
    var node = document.getElementById('batt-l');
    if (!node) { setTimeout(observe, 500); return; }
    try {
        new MutationObserver(function() { paint(); }).observe(node, { childList: true, subtree: true, characterData: true });
    } catch (e) {}
}

function start() {
    if (started) return;
    started = true;
    poll();
    observe();
    setInterval(poll, 5000);
}

return baseclass.extend({
    load: function() {
        return callStatus().catch(function() { return null; });
    },
    render: function(s) {
        if (s && !s.error) state = s;
        start();
        paint();
        return null;
    }
});
