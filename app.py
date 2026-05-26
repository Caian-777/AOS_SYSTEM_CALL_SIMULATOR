import threading
import time
import eventlet

# Patch standard library to be async-friendly for eventlet
eventlet.monkey_patch()

from flask import Flask, render_template
from flask_socketio import SocketIO

app = Flask(__name__)
app.config['SECRET_KEY'] = 'secret!'
socketio = SocketIO(app, async_mode='eventlet')

# Global variables for Peterson's Algorithm
flag = [False, False]
turn = 0
simulation_active = False

def peterson(thread_idx, i, total_executions):
    global turn, simulation_active
    
    if not simulation_active:
        return

    other = 1 - thread_idx
    name = f"T{thread_idx + 1}"
    
    # Calculate execution number across both threads
    # thread 0 -> 1, 3, 5...
    # thread 1 -> 2, 4, 6...
    execution_num = (i * 2) + 1 if thread_idx == 0 else (i * 2) + 2

    if execution_num > total_executions:
        return

    flag[thread_idx] = True
    turn = other
    
    # Inform frontend that thread is intending to enter CS (in "waiting" state)
    socketio.emit('thread_waiting', {'thread_id': name})
    # Small delay to ensure the waiting state is visually noticeable in the UI
    time.sleep(0.5)
    
    # Actual wait condition
    while flag[other] and turn == other:
        # Yield control to eventlet so other greenthreads (including socketio) can run
        eventlet.sleep(0)

    # Thread enters CS
    socketio.emit('execution_update', {'execution_num': execution_num})
    socketio.emit('thread_enter_cs', {'thread_id': name})
    time.sleep(1) # Simulated work in CS
    
    # Thread leaves CS
    socketio.emit('thread_leave_cs', {'thread_id': name})
    flag[thread_idx] = False
    
    # Small delay before next loop iteration
    time.sleep(1)

def thread_task(thread_idx, total_executions):
    # Total executions is combined, so each thread runs ceil(total / 2) times
    # If total=5, T1 runs 3 times (1,3,5), T2 runs 2 times (2,4)
    # The limit is handled inside peterson() via execution_num > total_executions check.
    iterations = (total_executions + 1) // 2 if thread_idx == 0 else total_executions // 2
    
    for i in range(iterations):
        peterson(thread_idx, i, total_executions)

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('start_simulation')
def handle_start_simulation(data):
    global flag, turn, simulation_active
    
    total_executions = data.get('total_executions', 5)
    
    # Reset state
    flag = [False, False]
    turn = 0
    simulation_active = True
    
    # Run threads
    # Using eventlet's spawn to run them concurrently in the background
    t1 = eventlet.spawn(thread_task, 0, total_executions)
    t2 = eventlet.spawn(thread_task, 1, total_executions)
    
    # Wait for both to finish, then notify frontend
    def wait_and_notify():
        t1.wait()
        t2.wait()
        global simulation_active
        simulation_active = False
        socketio.emit('simulation_complete')

    eventlet.spawn(wait_and_notify)

if __name__ == '__main__':
    socketio.run(app, debug=True, host='0.0.0.0', port=5000)
