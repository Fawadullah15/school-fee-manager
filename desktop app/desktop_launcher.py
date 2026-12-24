import os
import sys
import time
import json
import socket
import logging
import subprocess
import urllib.request
import urllib.error
import webview

def get_app_data_dir() -> str:
    if sys.platform == "win32":
        app_data = os.getenv("APPDATA") or os.path.expanduser("~")
        p = os.path.join(app_data, "SchoolFeeManager")
    else:
        p = os.path.join(os.path.expanduser("~"), ".school_fee_manager")
    os.makedirs(p, exist_ok=True)
    return p

def get_log_file_path() -> str:
    log_dir = os.path.join(get_app_data_dir(), "logs")
    os.makedirs(log_dir, exist_ok=True)
    return os.path.join(log_dir, "engine_startup.log")

def get_last_log_lines(max_lines: int = 10) -> str:
    try:
        log_path = get_log_file_path()
        if os.path.exists(log_path):
            with open(log_path, "r", encoding="utf-8", errors="ignore") as f:
                lines = f.readlines()
                return "".join(lines[-max_lines:])
    except Exception:
        pass
    return ""

def get_error_html(log_details: str = "") -> str:
    log_path = get_log_file_path()
    escaped_details = log_details.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;") if log_details else ""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>School Fee Management System</title>
  <style>
    body {{
      background-color: #0F172A;
      color: #F8FAFC;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 20px;
      box-sizing: border-box;
    }}
    .card {{
      background-color: #1E293B;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 32px;
      max-width: 540px;
      width: 100%;
      text-align: center;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
    }}
    h2 {{ color: #F87171; margin-top: 0; }}
    p {{ color: #94A3B8; line-height: 1.5; font-size: 14px; margin: 8px 0; }}
    .log-box {{
      background-color: #0B1120;
      border: 1px solid #334155;
      border-radius: 6px;
      padding: 12px;
      margin-top: 14px;
      text-align: left;
      font-family: Consolas, monospace;
      font-size: 11px;
      color: #CBD5E1;
      max-height: 140px;
      overflow-y: auto;
      white-space: pre-wrap;
    }}
    .btn {{
      background-color: #2563EB;
      color: #FFFFFF;
      border: none;
      padding: 10px 24px;
      font-size: 14px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      margin-top: 16px;
    }}
    .btn:hover {{ background-color: #1D4ED8; }}
  </style>
</head>
<body>
  <div class="card">
    <h2>Application Service Unavailable</h2>
    <p>School Fee Manager could not start or connect to its local database service.</p>
    <p style="font-size: 12px; color: #64748B;">Log file: {log_path}</p>
    {f'<div class="log-box">{escaped_details}</div>' if escaped_details else ''}
    <button class="btn" onclick="window.location.reload()">Retry Connection</button>
  </div>
</body>
</html>
"""

PORT_CONFLICT_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Port Conflict - School Fee Manager</title>
  <style>
    body {
      background-color: #0F172A;
      color: #F8FAFC;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100vh;
      margin: 0;
    }
    .card {
      background-color: #1E293B;
      border: 1px solid #EAB308;
      border-radius: 12px;
      padding: 32px;
      max-width: 500px;
      text-align: center;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
    }
    h2 { color: #FACC15; margin-top: 0; }
    p { color: #CBD5E1; line-height: 1.5; font-size: 14px; }
    .badge {
      display: inline-block;
      background: #334155;
      color: #38BDF8;
      padding: 4px 10px;
      border-radius: 6px;
      font-family: monospace;
      font-size: 13px;
      margin: 8px 0;
    }
    .btn {
      background-color: #2563EB;
      color: #FFFFFF;
      border: none;
      padding: 10px 24px;
      font-size: 14px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      margin-top: 16px;
    }
    .btn:hover { background-color: #1D4ED8; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Port 8000 Conflict Detected</h2>
    <p>Another application on this computer is currently using network port <span class="badge">8000</span>.</p>
    <p>To protect both applications, School Fee Manager will not interfere with the other software. Please close the conflicting application and click <strong>Retry</strong>.</p>
    <button class="btn" onclick="window.location.reload()">Retry Launch</button>
  </div>
</body>
</html>
"""

def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, port)) == 0


def find_available_port(preferred_port: int = 8000, host: str = "127.0.0.1") -> int:
    """
    Safely finds an available local port.
    Tries preferred_port first. If occupied, asks the OS kernel for an ephemeral free port.
    """
    if preferred_port and preferred_port > 0:
        if not is_port_in_use(preferred_port, host):
            return preferred_port

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


def create_kill_on_close_job():
    """Creates a Windows Job Object configured to terminate child processes automatically."""
    if sys.platform != "win32":
        return None
    try:
        import ctypes
        from ctypes import wintypes
        kernel32 = ctypes.windll.kernel32
        hJob = kernel32.CreateJobObjectW(None, None)
        if not hJob:
            return None

        class IO_COUNTERS(ctypes.Structure):
            _fields_ = [
                ('ReadOperationCount', ctypes.c_uint64),
                ('WriteOperationCount', ctypes.c_uint64),
                ('OtherOperationCount', ctypes.c_uint64),
                ('ReadTransferCount', ctypes.c_uint64),
                ('WriteTransferCount', ctypes.c_uint64),
                ('OtherTransferCount', ctypes.c_uint64),
            ]

        class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
            _fields_ = [
                ('PerProcessUserTimeLimit', ctypes.c_int64),
                ('PerJobUserTimeLimit', ctypes.c_int64),
                ('LimitFlags', wintypes.DWORD),
                ('MinimumWorkingSetSize', ctypes.c_size_t),
                ('MaximumWorkingSetSize', ctypes.c_size_t),
                ('ActiveProcessLimit', wintypes.DWORD),
                ('Affinity', ctypes.c_size_t),
                ('PriorityClass', wintypes.DWORD),
                ('SchedulingClass', wintypes.DWORD),
            ]

        class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
            _fields_ = [
                ('BasicLimitInformation', JOBOBJECT_BASIC_LIMIT_INFORMATION),
                ('IoInfo', IO_COUNTERS),
                ('ProcessMemoryLimit', ctypes.c_size_t),
                ('JobMemoryLimit', ctypes.c_size_t),
                ('PeakProcessMemoryLimit', ctypes.c_size_t),
                ('PeakJobMemoryLimit', ctypes.c_size_t),
            ]

        info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE

        JobObjectExtendedLimitInformation = 9
        success = kernel32.SetInformationJobObject(
            hJob,
            JobObjectExtendedLimitInformation,
            ctypes.byref(info),
            ctypes.sizeof(info)
        )
        if not success:
            kernel32.CloseHandle(hJob)
            return None
        return hJob
    except Exception:
        return None


def assign_process_to_job(hJob, proc):
    if hJob and proc and sys.platform == "win32":
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            hProcess = getattr(proc, '_handle', None)
            if not hProcess:
                PROCESS_SET_QUOTA = 0x0100
                PROCESS_TERMINATE = 0x0001
                hProcess = kernel32.OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, False, proc.pid)
                if hProcess:
                    kernel32.AssignProcessToJobObject(hJob, hProcess)
                    kernel32.CloseHandle(hProcess)
                    return
            kernel32.AssignProcessToJobObject(hJob, int(hProcess))
        except Exception:
            pass


def get_pid_listening_on_port(port: int):
    """Finds the PID of the process listening on the specified port on Windows."""
    if sys.platform == "win32":
        try:
            output = subprocess.check_output(["netstat", "-ano", "-p", "tcp"], universal_newlines=True)
            for line in output.splitlines():
                parts = line.strip().split()
                if len(parts) >= 5 and parts[3] == "LISTENING":
                    local_addr = parts[1]
                    if local_addr.endswith(f":{port}"):
                        return int(parts[4])
        except Exception:
            pass
    return None


def cleanup_orphan_sfm_on_port(port: int = 8000) -> bool:
    """
    If an orphan School Fee Manager process is listening on the port, safely terminates only that orphan.
    Returns True if port was freed.
    """
    if not is_port_in_use(port):
        return True

    is_sfm_engine = False
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/v1/health",
            headers={"User-Agent": "SchoolFeeManagerLauncher/1.0"}
        )
        with opener.open(req, timeout=1.0) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode('utf-8'))
                if data.get("app_name") == "School Fee Management System":
                    is_sfm_engine = True
    except Exception:
        is_sfm_engine = False

    if is_sfm_engine:
        orphan_pid = get_pid_listening_on_port(port)
        if orphan_pid and sys.platform == "win32":
            try:
                subprocess.run(["taskkill", "/F", "/PID", str(orphan_pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                for _ in range(10):
                    if not is_port_in_use(port):
                        return True
                    time.sleep(0.2)
            except Exception:
                pass
    return not is_port_in_use(port)


def wait_for_backend(url: str, timeout_seconds: int = 25) -> bool:
    start_time = time.time()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while time.time() - start_time < timeout_seconds:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "SchoolFeeManagerLauncher/1.0"})
            with opener.open(req, timeout=1.5) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode('utf-8'))
                    if data.get("app_name") == "School Fee Management System" or data.get("status") == "ok":
                        return True
        except Exception:
            time.sleep(0.25)
    return False


def find_engine_launch_cmd(base_dir: str):
    """Finds the appropriate engine executable or python entry point."""
    candidate_exes = [
        os.path.join(base_dir, "engine.exe"),
        os.path.join(base_dir, "_internal", "engine.exe"),
        os.path.join(base_dir, "engine", "engine.exe"),
        os.path.join(base_dir, "dist", "engine.exe"),
        os.path.join(base_dir, "dist", "SchoolFeeManager", "engine.exe"),
    ]
    for exe in candidate_exes:
        if os.path.exists(exe):
            return [exe]

    # Source development fallback
    entry_script = os.path.join(base_dir, "engine_entry.py")
    if os.path.exists(entry_script):
        return [sys.executable, entry_script]

    run_script = os.path.join(base_dir, "backend", "run.py")
    if os.path.exists(run_script):
        return [sys.executable, run_script]

    return None


def main():
    base_dir = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, 'frozen', False) else __file__))
    log_file = get_log_file_path()

    with open(log_file, "a", encoding="utf-8") as lf:
        lf.write(f"\n=======================================================\n")
        lf.write(f"Starting School Fee Manager at {time.strftime('%Y-%m-%d %H:%M:%S')} (PID: {os.getpid()})\n")
        lf.write(f"Finding available backend port...\n")
        lf.flush()

    # If preferred port 8000 has an orphan SFM from a crashed session, clean it up
    cleanup_orphan_sfm_on_port(8000)

    # Dynamically find an available port
    backend_port = find_available_port(preferred_port=8000, host="127.0.0.1")
    backend_url = f"http://127.0.0.1:{backend_port}"

    with open(log_file, "a", encoding="utf-8") as lf:
        lf.write(f"Selected backend port: {backend_port} ({backend_url})\n")
        lf.flush()

    # Windows Job Object for automatic kernel cleanup on sudden termination
    hJob = create_kill_on_close_job()
    sidecar_proc = None

    cmd = find_engine_launch_cmd(base_dir)
    if cmd:
        flags = 0x08000000 if sys.platform == "win32" else 0
        env = os.environ.copy()
        env["SFM_LAUNCHER_PID"] = str(os.getpid())
        env["SFM_BACKEND_PORT"] = str(backend_port)
        env["PORT"] = str(backend_port)
        try:
            with open(log_file, "a", encoding="utf-8") as lf:
                lf.write(f"Launching engine command: {cmd} with --port={backend_port}\n")
                lf.flush()
                sidecar_proc = subprocess.Popen(
                    cmd + [f"--parent-pid={os.getpid()}", f"--port={backend_port}"],
                    creationflags=flags,
                    stdout=lf,
                    stderr=subprocess.STDOUT,
                    cwd=base_dir,
                    env=env,
                )
            assign_process_to_job(hJob, sidecar_proc)
        except Exception as e:
            with open(log_file, "a", encoding="utf-8") as lf:
                lf.write(f"Failed to launch engine process: {e}\n")

    # FastAPI health check URL
    health_url = f"{backend_url}/api/v1/health"

    # Show loading splash immediately, then redirect once backend is ready.
    # This avoids the blank blink and the false "unavailable" error during
    # PyInstaller cold-start which can take 60-90 seconds on first launch.
    loading_html = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>School Fee Manager — Starting</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: #0F172A;
      color: #F8FAFC;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100vh;
    }
    .card {
      background-color: #1E293B;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 40px 48px;
      max-width: 480px;
      width: 100%;
      text-align: center;
      box-shadow: 0 10px 30px -5px rgba(0,0,0,0.6);
    }
    .logo { font-size: 40px; margin-bottom: 16px; }
    h2 { color: #F1F5F9; font-size: 22px; margin-bottom: 8px; }
    p { color: #94A3B8; font-size: 14px; line-height: 1.6; }
    .spinner {
      display: inline-block;
      width: 36px; height: 36px;
      border: 4px solid #334155;
      border-top-color: #3B82F6;
      border-radius: 50%;
      animation: spin 0.9s linear infinite;
      margin: 22px auto 0;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .hint { margin-top: 18px; font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">🏫</div>
    <h2>School Fee Manager</h2>
    <p>Starting application service&hellip;<br>This may take up to a minute on first launch.</p>
    <div class="spinner"></div>
    <p class="hint">Please wait — do not close this window.</p>
  </div>
</body>
</html>"""

    window = webview.create_window(
        title="School Fee Manager",
        html=loading_html,
        width=1280,
        height=820,
        min_size=(960, 640),
        text_select=True,
    )

    def _wait_and_load():
        """Background thread: poll backend then redirect window."""
        ready = wait_for_backend(health_url, timeout_seconds=120)
        if not ready:
            ready = wait_for_backend(f"{backend_url}/health", timeout_seconds=5)

        if ready:
            with open(log_file, "a", encoding="utf-8") as lf:
                lf.write(f"Backend started successfully. Health check: OK\n")
                lf.write(f"Frontend connecting to: {backend_url}\n")
                lf.flush()
            window.load_url(backend_url)
        else:
            with open(log_file, "a", encoding="utf-8") as lf:
                lf.write(f"Backend health check timed out on {health_url}.\n")
                lf.flush()
            recent_logs = get_last_log_lines(12)
            window.title = "School Fee Manager - Error"
            window.load_html(get_error_html(recent_logs))

    import threading
    t = threading.Thread(target=_wait_and_load, daemon=True)
    t.start()

    webview.start(gui="edgechromium", debug=False)

    # Graceful termination of child engine on UI exit
    if sidecar_proc and sidecar_proc.poll() is None:
        try:
            sidecar_proc.terminate()
            sidecar_proc.wait(timeout=3)
        except Exception:
            try:
                sidecar_proc.kill()
                sidecar_proc.wait(timeout=2)
            except Exception:
                pass

    # Wait for port to be released
    for _ in range(10):
        if not is_port_in_use(backend_port):
            break
        time.sleep(0.2)


if __name__ == "__main__":
    main()

