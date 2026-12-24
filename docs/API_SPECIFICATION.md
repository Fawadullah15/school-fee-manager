# API Specification: School Fee Management System

This document describes the API architectural patterns, conventions, and initial endpoints.

---

## 1. API Conventions

* **Base URL**: `http://127.0.0.1:8000`
* **Versioned Prefix**: `/api/v1`
* **Content-Type**: `application/json`
* **Response Standards**: All responses use structured JSON schemas validated through Pydantic models.

---

## 2. Implemented Endpoints (Phase 1)

### `GET /api/v1/health`
Performs an end-to-end system health check, verifying that the FastAPI server is running and the SQLite database is connected and responding to queries.

#### Response: `200 OK`
```json
{
  "status": "healthy",
  "app_name": "School Fee Management System",
  "version": "0.1.0",
  "database_connected": true,
  "timestamp": "2026-08-16T15:20:00.000Z",
  "environment": "development"
}
```

#### Response Fields:
* `status` (string): `"healthy"` or `"degraded"`.
* `app_name` (string): Application name.
* `version` (string): Semantic application version.
* `database_connected` (boolean): `true` if SQLite database responded to test query.
* `timestamp` (string ISO-8601): Server UTC timestamp.
* `environment` (string): `"development"` or `"production"`.
