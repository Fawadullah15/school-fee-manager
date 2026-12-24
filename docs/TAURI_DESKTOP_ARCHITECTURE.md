# Phase 17A: Tauri Desktop Application Architecture & Integration Plan
**Project Target**: School Fee Management System  
**Framework**: Tauri v2 + Next.js Frontend + Bundled Local FastAPI Engine + SQLite Persistent Database  
**Operating System**: Windows 10/11 x64 (WebView2 native runtime)  

---

## 1. Desktop Application Topology

```
┌────────────────────────────────────────────────────────────────────────┐
│               Windows OS Desktop Shell (Tauri 2 Native App)            │
│                                                                        │
│  ┌─────────────────────────┐            ┌───────────────────────────┐  │
│  │   WebView2 Frontend     │            │    FastAPI Sidecar/Engine │  │
│  │   (Next.js Static GUI)  │            │    (PyInstaller/Python)   │  │
│  │                         │            │                           │  │
│  │  • School Dashboard     │   HTTP     │  • /api/v1/auth           │  │
│  │  • Student Management   │  (127.0.0.1)│ • /api/v1/students       │  │
│  │  • Fee Generation       ├───────────►│  • /api/v1/payments       │  │
│  │  • Payments & Receipts  │   :8000    │  • /api/v1/reports        │  │
│  │  • Backup & Settings    │            │  • /api/v1/licensing      │  │
│  └─────────────────────────┘            └─────────────┬─────────────┘  │
│                                                       │                │
│                                                       ▼                │
│                                         ┌───────────────────────────┐  │
│                                         │  Authoritative SQLite DB  │  │
│                                         │  (school_fee_manager.db)  │  │
│                                         └───────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ Persistent Location
    %APPDATA%\SchoolFeeManager\data\school_fee_manager.db
```

---

## 2. Process Lifecycle & Management

### 2.1 Startup Sequence
1. **Tauri Launcher Execution**: The Tauri binary starts natively with zero dependencies (using built-in Windows Evergreen WebView2).
2. **Sidecar Process Spawn**: Tauri launches the packaged FastAPI binary (`engine.exe`) bound strictly to `127.0.0.1:8000`.
3. **Health Check Polling**: Tauri displays a branded splash screen (*"Starting School Fee Manager..."*) and polls `GET http://127.0.0.1:8000/api/v1/health` with exponential backoff (max 10 seconds).
4. **Window Activation**: Once `/health` responds with `status: "healthy"`, the main GUI window displays the Dashboard (or 3-step First-Time Setup Wizard if fresh install).

### 2.2 Graceful Shutdown Sequence
1. When the user clicks the close button ($\times$), Tauri captures the window close event.
2. Tauri signals the FastAPI engine process with `SIGTERM` / `WM_CLOSE` to ensure all active SQLite transactions commit and database WAL checkpoints finish.
3. Tauri terminates its parent process with zero background zombies or orphaned Python instances left in Windows Task Manager.

---

## 3. Data & Storage Separation Strategy

To ensure application updates never delete or overwrite school records:

| Component | Filesystem Path | Update Behavior |
|---|---|---|
| **Application Binaries** | `C:\Program Files\School Fee Manager\` | Replaced atomically on software updates |
| **School SQLite Database** | `%APPDATA%\SchoolFeeManager\data\school_fee_manager.db` | **Permanently preserved** |
| **Local Verified Backups** | `%APPDATA%\SchoolFeeManager\backups\local\` | **Permanently preserved** |
| **Licensing Identity & Keys** | `%APPDATA%\SchoolFeeManager\data\` & Registry | **Permanently preserved** |
| **Application Logs** | `%APPDATA%\SchoolFeeManager\logs\app.log` | Rotated with 10MB limits |

---

## 4. Packaging Strategy for FastAPI Backend

### Zero-Dependency Standalone Engine (PyInstaller / Nuitka)
- Compile `backend/app/main.py` into a single standalone executable (`engine.exe`) with PyInstaller.
- Embed all required wheels (FastAPI, Uvicorn, SQLAlchemy, Pydantic, Cryptography, PyJWT, Google API Client).
- **School Machine Requirement**: The client school computer does **NOT** require Python, Node.js, npm, or Git installed.

---

## 5. Security & Isolation Matrix

1. **Localhost Only**: FastAPI listens exclusively on `127.0.0.1:8000` (refuses external LAN connections).
2. **CORS Tightening**: Allowed origins restricted to `["http://localhost:3000", "tauri://localhost", "https://tauri.localhost"]`.
3. **No Private Secrets**: Client bundle contains zero provider signing private keys. Ed25519 signatures are strictly verified against the provider public key.
4. **Least-Privilege Tauri Config**: Shell and filesystem capabilities granted only to the internal backend launcher.
