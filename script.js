let carIP = '172.20.10.5';
let camIP = '172.20.10.2';
let speed = 200;
let cmdCount = 0;
let flashOn = false;
let lastCmd = '';
let carOnline = false;
let camOnline = false;

function log(msg, type = '') {
    const box = document.getElementById('log-box');
    const d = new Date();
    const ts = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
    const el = document.createElement('div');
    el.className = 'log-entry ' + type;
    el.textContent = `[${ts}] ${msg}`;
    box.prepend(el);
    while (box.children.length > 30) box.removeChild(box.lastChild);
}

function updateSpeed(val) {
    speed = parseInt(val);
    document.getElementById('speed-val').textContent = Math.round(speed / 255 * 100);
}

async function connectCar() {
    carIP = document.getElementById('car-ip').value.trim();
    log('🔍 Pinging ' + carIP + '/status...', 'info');
    console.log(`[PING] GET http://${carIP}/status`);
    const t0 = Date.now();
    try {
        const r = await fetch(`http://${carIP}/status`, { signal: AbortSignal.timeout(1500) });
        const data = await r.json();
        const ping = Date.now() - t0;
        carOnline = true;
        failureCount = 0;
        document.getElementById('car-dot').classList.add('online');
        document.getElementById('car-status').textContent = 'CAR OK';
        document.getElementById('stat-ping').textContent = ping;
        document.getElementById('stat-rssi').textContent = data.rssi || '--';
        document.getElementById('ping-display').textContent = ping + 'ms';
        log(`✓ Car connected. RSSI: ${data.rssi} dBm, Ping: ${ping}ms`, 'ok');
        console.log('[SUCCESS] Car online:', data);
    } catch (e) {
        carOnline = false;
        document.getElementById('car-dot').classList.remove('online');
        document.getElementById('car-status').textContent = 'OFFLINE';
        log('✗ Car unreachable: ' + e.message, 'err');
        console.error('[FAILED] Connection error:', e);
    }
}

function connectCam() {
    camIP = document.getElementById('cam-ip').value.trim();
    const feed = document.getElementById('cam-feed');
    const placeholder = document.getElementById('cam-placeholder');

    const streamUrl = `http://${camIP}/stream`;
    log('📷 Connecting to MJPEG stream: ' + streamUrl, 'info');

    camOnline = false;
    feed.style.display = 'none';
    placeholder.style.display = 'flex';
    document.getElementById('cam-status').textContent = 'Connecting...';
    document.getElementById('rec-badge').classList.remove('show');

    feed.src = '';

    feed.onload = () => {
        camOnline = true;
        placeholder.style.display = 'none';
        feed.style.display = 'block';
        document.getElementById('cam-status').textContent = 'STREAMING';
        document.getElementById('rec-badge').classList.add('show');
        document.getElementById('stat-fps').textContent = '~30';
        log('✓ CAM stream active → ' + streamUrl, 'ok');
    };

    feed.onerror = () => {
        camOnline = false;
        feed.style.display = 'none';
        placeholder.style.display = 'flex';
        document.getElementById('cam-status').textContent = 'NO CAM';
        document.getElementById('rec-badge').classList.remove('show');
        document.getElementById('stat-fps').textContent = '--';
        log('✗ CAM stream failed — check IP and that ESP32-CAM is powered', 'err');
    };

    feed.src = streamUrl + '?t=' + Date.now();
}

let sending = false;
let failureCount = 0;

async function press(cmd) {
    if (cmd === lastCmd && cmd !== 'stop') return;
    lastCmd = cmd;

    ['up', 'left', 'stop', 'right', 'down'].forEach(id => {
        document.getElementById('btn-' + id)?.classList.remove('pressed');
    });
    const map = { forward: 'up', backward: 'down', left: 'left', right: 'right', stop: 'stop' };
    if (map[cmd]) document.getElementById('btn-' + map[cmd])?.classList.add('pressed');

    if (!carOnline && cmd !== 'stop') {
        log('Car not connected!', 'err');
        return;
    }

    if (sending) return;
    sending = true;

    try {
        const t0 = Date.now();
        const payload = JSON.stringify({ cmd, speed });

        console.log(`[SEND] POST http://${carIP}/control`, payload);
        log(`📤 Sending: ${cmd} @ ${Math.round(speed / 255 * 100)}%`, 'info');

        const r = await fetch(`http://${carIP}/control`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            signal: AbortSignal.timeout(800)
        });

        const responseText = await r.text();
        console.log(`[RECV] Status ${r.status}:`, responseText);

        if (!r.ok) {
            throw new Error(`HTTP ${r.status}: ${r.statusText}`);
        }

        let responseData;
        try {
            responseData = JSON.parse(responseText);
        } catch (e) {
            console.error('Failed to parse response:', responseText);
            responseData = { cmd: cmd };
        }

        const ping = Date.now() - t0;
        failureCount = 0;

        cmdCount++;
        document.getElementById('stat-cmds').textContent = cmdCount;
        document.getElementById('stat-ping').textContent = ping;
        document.getElementById('ping-display').textContent = ping + 'ms';
        if (cmd !== 'stop') {
            log(`✓ ${cmd.toUpperCase()} @ ${Math.round(speed / 255 * 100)}% [${ping}ms]`, 'ok');
        }
    } catch (e) {
        console.error('[ERROR]', e);
        failureCount++;

        if (cmd !== 'stop') {
            log(`✗ ${cmd} attempt ${failureCount}/3: ${e.message}`, 'err');
        }

        if (failureCount >= 3) {
            carOnline = false;
            document.getElementById('car-dot').classList.remove('online');
            document.getElementById('car-status').textContent = 'LOST';
            log('Car connection lost after multiple failures', 'err');
        }
    } finally {
        sending = false;
    }
}

async function toggleFlash() {
    flashOn = !flashOn;
    try {
        await fetch(`http://${camIP}/flash?on=${flashOn ? 1 : 0}`, { signal: AbortSignal.timeout(2000) });
        log('Flash ' + (flashOn ? 'ON' : 'OFF'), 'info');
    } catch (e) {
        log('Flash control failed', 'err');
    }
}

const keyMap = {
    'ArrowUp': 'forward', 'w': 'forward', 'W': 'forward',
    'ArrowDown': 'backward', 's': 'backward', 'S': 'backward',
    'ArrowLeft': 'left', 'a': 'left', 'A': 'left',
    'ArrowRight': 'right', 'd': 'right', 'D': 'right',
    ' ': 'stop',
};
const keysDown = new Set();

document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'f' || e.key === 'F') { toggleFlash(); return; }
    const cmd = keyMap[e.key];
    if (cmd && !keysDown.has(e.key)) {
        keysDown.add(e.key);
        e.preventDefault();
        press(cmd);
    }
});
document.addEventListener('keyup', e => {
    const cmd = keyMap[e.key];
    if (cmd) {
        keysDown.delete(e.key);
        if (keysDown.size === 0) press('stop');
    }
});

setInterval(async () => {
    if (!carOnline) return;
    try {
        const r = await fetch(`http://${carIP}/status`, { signal: AbortSignal.timeout(2000) });
        const d = await r.json();
        document.getElementById('stat-rssi').textContent = d.rssi || '--';
    } catch { }
}, 5000);

lucide.createIcons();
log('ESP32 RC-Car Controller ready', 'info');
log('Default cam stream: http://172.20.10.2/stream', 'info');
log('Press CAM to start streaming', 'info');
updateSpeed(200);