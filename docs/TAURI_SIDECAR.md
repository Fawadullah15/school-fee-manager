# Phase 17B: Tauri Sidecar Configuration & Windows Desktop Execution Specification
**Project**: School Fee Management System  
**Framework**: Tauri v2 Desktop Shell + Next.js Static GUI + Standalone FastAPI Engine Sidecar (`engine.exe`)  
**Operating System**: Windows 10/11 x64  
**Date**: 2026-08-16  

---

## 1. Standalone FastAPI Engine (`engine.exe`) Verification
- **Compilation Engine**: PyInstaller 6.22 (Python 3.12.10 x64)
- **Standalone Binary**: `dist/engine.exe` (Size: ~24.5 MB)
- **Embedded Components**: FastAPI, Uvicorn, SQLAlchemy, Cryptography, PyJWT, Google API Client, SQLite3 driver.
- **Client Prerequisites**: Zero Python / Node.js / Uvicorn installation needed on target school computers.
- **Live Health Endpoint Verified**: `GET http://127.0.0.1:8000/api/v1/health` $\rightarrow$ `status: "healthy", database_connected: true`.

---

## 2. Process Lifecycle & Management

### 2.1 Sidecar Startup Sequence
1. **Desktop Shell Launch**: Tauri launches `engine.exe` as a managed sidecar child process bound strictly to `127.0.0.1:8000`.
2. **Health Check Polling**: Frontend polls `GET /api/v1/health` with a 15-second timeout and exponential backoff.
3. **GUI Transition**: Upon `status == "healthy"`, the main Next.js interface mounts cleanly.
4. **Failure Fallback**: If the engine fails to start within 15 seconds, a calm user-friendly alert is displayed:
   > *"School Fee Manager could not start its local service. Please restart the application. If the problem continues, contact support."*

### 2.2 Clean Shutdown & Anti-Zombies
- When the Tauri window closes, Tauri sends `SIGTERM` / `WM_CLOSE` to `engine.exe`.
- SQLite commits active transactions and checkpoints WAL logs.
- Port `8000` is freed cleanly with 0 orphaned processes left running.

---

## 3. Persistent Data & Update Safety Architecture

```text
C:\Users\<User>\AppData\Roaming\SchoolFeeManager\
├── data\
│   └── school_fee_manager.db     (Authoritative SQLite database)
├── backups\
│   └── local\                    (SHA-256 verified local backups)
│       └── safety_snapshots\     (Pre-restore safety rollback copies)
└── logs\
    └── app.log                   (Safe diagnostic log without secrets)
```

- **Application Updates**: Updates replace files in `C:\Program Files\School Fee Manager\` without altering `%APPDATA%\SchoolFeeManager\`.
- **Database Safety**: Reinstalls and updates never overwrite the active database or license registration.

---

## 4. Security & Module Compatibility
1. **Localhost Only**: FastAPI listens on `127.0.0.1:8000` only (refuses external LAN connections).
2. **Zero Hardcoded Secrets**: 0 private signing keys bundled in client code.
3. **Offline Operation**: Core fee collection, receipts, ledger, and reporting operate 100% offline.
4. **Google Drive & GSM Isolation**: Cloud sync and SMS are optional non-blocking background modules.
