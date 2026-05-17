// Initialization
document.addEventListener('DOMContentLoaded', () => {
    updateKernelState();
    setInterval(updateKernelState, 2000); // Polling state to keep it updated
});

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
    
    // reset animation
    anim.style.animation = 'none';
    anim.offsetHeight; // trigger reflow
    
    if (direction === 'to-kernel') {
        anim.style.backgroundColor = '#f39c12';
        anim.style.animation = 'moveRight 1s forwards';
    } else {
        anim.style.backgroundColor = '#2ecc71';
        anim.style.animation = 'moveLeft 1s forwards';
    }

    setTimeout(() => {
        if(callback) callback();
    }, 1000);
}

// Wrapper for system calls
async function doSyscall(name, endpoint, payload, resElementId, cardId) {
    const resEl = document.getElementById(resElementId);
    const card = document.getElementById(cardId);
    
    resEl.textContent = 'Calling...';
    resEl.className = 'result';
    card.classList.add('active');

    appendLog(`User process invoking ${name}...`, 'call');
    
    // Animate User -> Kernel
    animateFlow('to-kernel', async () => {
        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            const data = await response.json();
            
            // Print kernel logs
            if (data.logs) {
                data.logs.forEach(l => appendLog(l, data.error ? 'error' : 'kernel'));
            }

            // Animate Kernel -> User
            animateFlow('to-user', () => {
                card.classList.remove('active');
                if (data.error) {
                    resEl.textContent = `Error: ${data.error}`;
                    resEl.className = 'result error';
                } else {
                    resEl.textContent = `Success: ${JSON.stringify(data)}`;
                    if(name === 'open()' && data.fd) {
                        document.getElementById('read-fd').value = data.fd;
                        document.getElementById('write-fd').value = data.fd;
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
    const fd = document.getElementById('read-fd').value;
    const size = document.getElementById('read-size').value;
    doSyscall('read()', '/api/read', {fd, size: parseInt(size)}, 'res-read', 'card-read');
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
        
        // Truncate file system content for display if too long
        let fsDisplay = {};
        for(let key in state.file_system) {
            let content = state.file_system[key];
            if(content.length > 50) {
                fsDisplay[key] = content.substring(0, 50) + "...";
            } else {
                fsDisplay[key] = content;
            }
        }
        document.getElementById('state-fs').textContent = JSON.stringify(fsDisplay, null, 2);
        
    } catch (error) {
        console.error("Failed to fetch state", error);
    }
}
