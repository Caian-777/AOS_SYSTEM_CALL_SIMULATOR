from flask import Flask, request, jsonify, send_from_directory
import os

app = Flask(__name__, static_folder='static')

# Simulated Kernel State
file_system = {
    "hello.txt": "Hello from the OS!",
    "data.txt": "Some important data."
}

# Mapping of file descriptors to file information
# e.g. 3: {"filename": "hello.txt", "mode": "r", "position": 0}
open_fds = {}
next_fd = 3

# Simulated process list
processes = [1] # PID 1 is the main user process
next_pid = 2

@app.route('/')
def index():
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/<path:path>')
def static_files(path):
    return send_from_directory(app.static_folder, path)

@app.route('/api/open', methods=['POST'])
def sys_open():
    global next_fd
    data = request.json
    filename = data.get('filename')
    mode = data.get('mode', 'r')
    
    logs = [f"Kernel: Received sys_open call for '{filename}' with mode '{mode}'."]
    
    if not filename:
        logs.append("Kernel: Error - No filename provided.")
        return jsonify({"error": "No filename provided", "logs": logs}), 400
        
    logs.append(f"Kernel: Checking file permissions and existence...")
    
    if mode == 'r' and filename not in file_system:
        logs.append(f"Kernel: Error - File '{filename}' does not exist.")
        return jsonify({"error": f"File '{filename}' not found", "logs": logs}), 404
        
    if mode in ['w', 'a'] and filename not in file_system:
        logs.append(f"Kernel: Creating new file '{filename}'.")
        file_system[filename] = ""
    elif mode == 'w' and filename in file_system:
        logs.append(f"Kernel: Truncating existing file '{filename}'.")
        file_system[filename] = ""
        
    fd = next_fd
    next_fd += 1
    
    open_fds[fd] = {
        "filename": filename,
        "mode": mode,
        "position": 0
    }
    
    logs.append(f"Kernel: Allocated file descriptor {fd}.")
    logs.append(f"Kernel: Returning FD {fd} to user space.")
    
    return jsonify({
        "fd": fd,
        "logs": logs
    })

@app.route('/api/read', methods=['POST'])
def sys_read():
    data = request.json
    try:
        fd = int(data.get('fd'))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid file descriptor", "logs": ["Kernel: Invalid FD provided."]}), 400
        
    size = data.get('size', 100)
    
    logs = [f"Kernel: Received sys_read call for FD {fd}, size {size} bytes."]
    
    if fd not in open_fds:
        logs.append(f"Kernel: Error - FD {fd} is not open.")
        return jsonify({"error": f"FD {fd} not found", "logs": logs}), 400
        
    file_info = open_fds[fd]
    if 'r' not in file_info['mode'] and file_info['mode'] != 'a+':
        logs.append(f"Kernel: Error - FD {fd} is not open for reading.")
        return jsonify({"error": "Bad file descriptor", "logs": logs}), 400
        
    filename = file_info['filename']
    position = file_info['position']
    logs.append(f"Kernel: Resolving FD {fd} to file '{filename}'.")
    logs.append(f"Kernel: Current file position is {position}.")
    
    content = file_system[filename]
    read_data = content[position:position+size]
    
    open_fds[fd]['position'] += len(read_data)
    
    logs.append(f"Kernel: Read {len(read_data)} bytes from hardware/memory.")
    logs.append(f"Kernel: Updating file position to {open_fds[fd]['position']}.")
    logs.append(f"Kernel: Copying data to user space buffer.")
    
    return jsonify({
        "data": read_data,
        "bytes_read": len(read_data),
        "logs": logs
    })

@app.route('/api/write', methods=['POST'])
def sys_write():
    data = request.json
    try:
        fd = int(data.get('fd'))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid file descriptor", "logs": ["Kernel: Invalid FD provided."]}), 400
        
    write_data = data.get('data', '')
    
    logs = [f"Kernel: Received sys_write call for FD {fd}, {len(write_data)} bytes."]
    
    if fd not in open_fds:
        logs.append(f"Kernel: Error - FD {fd} is not open.")
        return jsonify({"error": f"FD {fd} not found", "logs": logs}), 400
        
    file_info = open_fds[fd]
    if 'w' not in file_info['mode'] and 'a' not in file_info['mode']:
        logs.append(f"Kernel: Error - FD {fd} is not open for writing.")
        return jsonify({"error": "Bad file descriptor", "logs": logs}), 400
        
    filename = file_info['filename']
    position = file_info['position']
    logs.append(f"Kernel: Resolving FD {fd} to file '{filename}'.")
    logs.append(f"Kernel: Current file position is {position}.")
    
    content = file_system[filename]
    
    if file_info['mode'] == 'a':
        position = len(content)
        
    # Write data at position
    new_content = content[:position] + write_data + content[position + len(write_data):]
    file_system[filename] = new_content
    
    open_fds[fd]['position'] = position + len(write_data)
    
    logs.append(f"Kernel: Writing data to disk/memory...")
    logs.append(f"Kernel: Wrote {len(write_data)} bytes. Updated position to {open_fds[fd]['position']}.")
    logs.append(f"Kernel: Returning success to user space.")
    
    return jsonify({
        "bytes_written": len(write_data),
        "logs": logs
    })

@app.route('/api/fork', methods=['POST'])
def sys_fork():
    global next_pid
    logs = ["Kernel: Received sys_fork call from PID 1."]
    
    logs.append("Kernel: Allocating new Process Control Block (PCB).")
    logs.append("Kernel: Copying memory space (simulated).")
    
    child_pid = next_pid
    next_pid += 1
    processes.append(child_pid)
    
    logs.append(f"Kernel: Assigned new PID {child_pid} to child process.")
    logs.append(f"Kernel: Returning child PID {child_pid} to parent.")
    logs.append(f"Kernel: Returning 0 to child process.")
    
    return jsonify({
        "child_pid": child_pid,
        "logs": logs
    })
    
@app.route('/api/state', methods=['GET'])
def get_state():
    # Helper to see current OS state
    return jsonify({
        "file_system": file_system,
        "open_fds": open_fds,
        "processes": processes
    })

if __name__ == '__main__':
    # Ensure static directory exists
    if not os.path.exists('static'):
        os.makedirs('static')
    app.run(debug=True, port=5000)
