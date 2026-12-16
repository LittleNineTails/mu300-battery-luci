'use strict';
'require rpc';
var callStatus = rpc.declare({ object: 'mu300battery', method: 'status' });

function attach(root) {
    var doc = (root && root.ownerDocument) || document;
    var state = null;
    var busy = false;

    function paint() {
        if (!state) return;
        var node = doc.getElementById('batt-l');
        if (!node) return;
        var span = node.querySelector('.mu300-batt-temp');
        var show = state.master && state.show_temp && typeof state.temp === 'number';
        if (show) {
            var text = ' · ' + (state.temp / 10).toFixed(1) + ' °C';
            if (!span) {
                span = doc.createElement('span');
                span.className = 'mu300-batt-temp';
                node.appendChild(span);
            }
            if (span.textContent !== text) span.textContent = text;
        } else if (span) {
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
        var node = doc.getElementById('batt-l');
        if (!node) { setTimeout(observe, 500); return; }
        try {
            new MutationObserver(function() { paint(); }).observe(node, { childList: true, subtree: true, characterData: true });
        } catch (e) {}
    }

    poll();
    observe();
    setInterval(poll, 5000);
}

return { attach: attach };
