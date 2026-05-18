// Initialization
document.addEventListener('DOMContentLoaded', () => {
    updateKernelState();
    setInterval(updateKernelState, 2000);
});

// ── Buffer State ──
let bufferHistory = [];

function updateBufferPanel(fd, data, bytesRead) {
    const contentEl = document.getElementById('buffer-content');
    const metaEl    = document.getElementById('buffer-meta');
    const statsEl   = document.getElementById('buffer-stats');
    const panel     = document.getElementById('buffer-panel');

    const timestamp = new Date().toLocaleTimeString();

    if (bytesRead === 0 || data === '') {
        // EOF or empty read
        metaEl.textContent = `[${timestamp}] read() returned 0 bytes — end of file reached.`;
        contentEl.innerHTML = `<span class="buffer-empty">— EOF / no data —</span>`;
        statsEl.innerHTML = '';
        return;
    }

    // Push to history (keep last 5 reads)
    bufferHistory.unshift({ fd, data, bytesRead, timestamp });
    if (bufferHistory.length > 5) bufferHistory.pop();

    metaEl.textContent = `Last updated: ${timestamp} — data received from kernel via FD ${fd}`;

    // Render history entries
    contentEl.innerHTML = bufferHistory.map((entry, i) => `
        <div class="buffer-history-entry">
            <div class="buffer-history-label">#${bufferHistory.length - i} &nbsp;|&nbsp; FD: ${entry.fd} &nbsp;|&nbsp; ${entry.timestamp}</div>
            <div>${escapeHtml(entry.data)}</div>
        </div>
    `).join('');

    // Stats row
    statsEl.innerHTML = `
        <span class="buffer-stat">FD: ${fd}</span>
        <span class="buffer-stat">bytes_read: ${bytesRead}</span>
        <span class="buffer-stat">buffer entries: ${bufferHistory.length}</span>
    `;

    // Flash animation
    panel.classList.remove('flash');
    void panel.offsetWidth; // reflow
    panel.classList.add('flash');
}

function clearBuffer() {
    bufferHistory = [];
    document.getElementById('buffer-content').innerHTML = `<span class="buffer-empty">— empty —</span>`;
    document.getElementById('buffer-meta').textContent = 'Buffer cleared.';
    document.getElementById('buffer-stats').innerHTML = '';
}

function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Utility to write logs
function appendLog(message, type='kernel') {
    const logsWindow = document.getElementById('kernel-logs');
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    logsWindow.appendChild(entry);
    logsWindow.scrollTop = logsWindow.scrollHeight;
}

// Visual Flow Animation
function animateFlow(direction, callback) {
    const anim = document.getElementById('flow-animation');
    anim.style.animation = 'none';
    anim.offsetHeight;
    if (direction === 'to-kernel') {
        anim.style.backgroundColor = '#f39c12';
        anim.style.animation = 'moveRight 1s forwards';
    } else {
        anim.style.backgroundColor = '#2ecc71';
        anim.style.animation = 'moveLeft 1s forwards';
    }
    setTimeout(() => { if (callback) callback(); }, 1000);
}

// Wrapper for system calls
async function doSyscall(name, endpoint, payload, resElementId, cardId) {
    const resEl = document.getElementById(resElementId);
    const card  = document.getElementById(cardId);

    resEl.textContent = 'Calling...';
    resEl.className = 'result';
    card.classList.add('active');

    appendLog(`User process invoking ${name}...`, 'call');

    animateFlow('to-kernel', async () => {
        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const data = await response.json();

            if (data.logs) {
                data.logs.forEach(l => appendLog(l, data.error ? 'error' : 'kernel'));
            }

            animateFlow('to-user', () => {
                card.classList.remove('active');

                if (data.error) {
                    resEl.textContent = `Error: ${data.error}`;
                    resEl.className = 'result error';
                } else {
                    resEl.textContent = `Success: ${JSON.stringify(data)}`;

                    // Auto-fill FD fields after open()
                    if (name === 'open()' && data.fd) {
                        document.getElementById('read-fd').value = data.fd;
                        document.getElementById('write-fd').value = data.fd;
                    }

                    // Update buffer panel after read()
                    if (name === 'read()') {
                        const fd = payload.fd;
                        updateBufferPanel(fd, data.data ?? '', data.bytes_read ?? 0);
                        appendLog(`Kernel: User space buffer updated with ${data.bytes_read} byte(s).`, 'kernel');
                    }
                }
                updateKernelState();
            });

        } catch (error) {
            appendLog(`System Failure: ${error.message}`, 'error');
            card.classList.remove('active');
            resEl.textContent = 'Network Error';
            resEl.className = 'result error';
        }
    });
}

function syscall_open() {
    const filename = document.getElementById('open-filename').value;
    const mode     = document.getElementById('open-mode').value;
    doSyscall('open()', '/api/open', { filename, mode }, 'res-open', 'card-open');
}

function syscall_read() {
    const fd   = document.getElementById('read-fd').value;
    const size = document.getElementById('read-size').value;
    doSyscall('read()', '/api/read', { fd, size: parseInt(size) }, 'res-read', 'card-read');
}

function syscall_write() {
    const fd   = document.getElementById('write-fd').value;
    const data = document.getElementById('write-data').value;
    doSyscall('write()', '/api/write', { fd, data }, 'res-write', 'card-write');
}

function syscall_fork() {
    doSyscall('fork()', '/api/fork', {}, 'res-fork', 'card-fork');
}

// Update kernel state views
async function updateKernelState() {
    try {
        const response = await fetch('/api/state');
        const state    = await response.json();

        document.getElementById('state-fds').textContent = JSON.stringify(state.open_fds, null, 2);

        let fsDisplay = {};
        for (let key in state.file_system) {
            let content = state.file_system[key];
            fsDisplay[key] = content.length > 50 ? content.substring(0, 50) + '...' : content;
        }
        document.getElementById('state-fs').textContent = JSON.stringify(fsDisplay, null, 2);

    } catch (error) {
        console.error('Failed to fetch state', error);
    }
}