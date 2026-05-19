// Initialization
document.addEventListener('DOMContentLoaded', () => {
    updateKernelState();
    setInterval(updateKernelState, 2000);
});

// --- Buffer State ---
// Real memory: one single buffer slot, gets overwritten each read
let bufferContent = null; // { fd, data, bytes_read, time }

// Separate app-level read history (what the programmer would explicitly save)
let readHistory = [];

// Utility to write kernel logs
function appendLog(message, type='kernel') {
    const logsWindow = document.getElementById('kernel-logs');
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    logsWindow.appendChild(entry);
    logsWindow.scrollTop = logsWindow.scrollHeight;
}

// Render the user space buffer — single slot, overwritten each time
function renderBuffer() {
    const bufferSlot = document.getElementById('buffer-slot');
    const bufferMeta = document.getElementById('buffer-meta');
    const bufferStats = document.getElementById('buffer-stats');

    if (!bufferContent) {
        bufferMeta.textContent = 'No data yet. Call read() to populate buffer.';
        bufferSlot.innerHTML = '<span class="empty-label">— empty —</span>';
        bufferStats.innerHTML = '';
        return;
    }

    bufferMeta.textContent = `Last updated: ${bufferContent.time} — data received from kernel via FD ${bufferContent.fd}`;
    bufferSlot.innerHTML = `<span class="buffer-data">${bufferContent.data || '(empty string — EOF)'}</span>`;
    bufferStats.innerHTML = `
        <span class="stat-badge">FD: ${bufferContent.fd}</span>
        <span class="stat-badge">bytes_read: ${bufferContent.bytes_read}</span>
    `;
}

// Render the read history — separate section, explicitly app-level
function renderHistory() {
    const historyList = document.getElementById('history-list');
    if (readHistory.length === 0) {
        historyList.innerHTML = '<div class="history-empty">No history yet. Each read() will be logged here by the app.</div>';
        return;
    }
    historyList.innerHTML = readHistory.map((entry, i) => `
        <div class="history-entry">
            <span class="history-index">#${i + 1}</span>
            <span class="history-fd">FD ${entry.fd}</span>
            <span class="history-time">${entry.time}</span>
            <span class="history-data">${entry.data || '(empty)'}</span>
            <span class="history-bytes">${entry.bytes_read} bytes</span>
        </div>
    `).reverse().join(''); // newest first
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
    setTimeout(() => { if(callback) callback(); }, 1000);
}

// Wrapper for system calls
async function doSyscall(name, endpoint, payload, resElementId, cardId) {
    const resEl = document.getElementById(resElementId);
    const card = document.getElementById(cardId);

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

                    // On successful read() — overwrite the single buffer slot
                    // and separately append to history (app-level choice)
                    if (name === 'read()' && data.bytes_read !== undefined) {
                        const time = new Date().toLocaleTimeString();

                        // OVERWRITE the buffer — this is real memory behavior
                        bufferContent = {
                            fd: payload.fd,
                            data: data.data,
                            bytes_read: data.bytes_read,
                            time: time
                        };

                        // Separately log to history — this is the APP saving it explicitly
                        readHistory.push({
                            fd: payload.fd,
                            data: data.data,
                            bytes_read: data.bytes_read,
                            time: time
                        });

                        renderBuffer();
                        renderHistory();

                        // Kernel log to make the distinction clear
                        appendLog(`User space buffer OVERWRITTEN with ${data.bytes_read} byte(s) from FD ${payload.fd}.`, 'kernel');
                        appendLog(`App saved a copy to read history (${readHistory.length} entries).`, 'system');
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
    const mode = document.getElementById('open-mode').value;
    doSyscall('open()', '/api/open', {filename, mode}, 'res-open', 'card-open');
}

function syscall_read() {
    const fd = parseInt(document.getElementById('read-fd').value);
    const size = parseInt(document.getElementById('read-size').value);
    doSyscall('read()', '/api/read', {fd, size}, 'res-read', 'card-read');
}

function syscall_write() {
    const fd = document.getElementById('write-fd').value;
    const data = document.getElementById('write-data').value;
    doSyscall('write()', '/api/write', {fd, data}, 'res-write', 'card-write');
}

function syscall_fork() {
    doSyscall('fork()', '/api/fork', {}, 'res-fork', 'card-fork');
}

// Update kernel state views
async function updateKernelState() {
    try {
        const response = await fetch('/api/state');
        const state = await response.json();

        document.getElementById('state-fds').textContent = JSON.stringify(state.open_fds, null, 2);

        let fsDisplay = {};
        for(let key in state.file_system) {
            let content = state.file_system[key];
            fsDisplay[key] = content.length > 50 ? content.substring(0, 50) + '...' : content;
        }
        document.getElementById('state-fs').textContent = JSON.stringify(fsDisplay, null, 2);

    } catch (error) {
        console.error('Failed to fetch state', error);
    }
}