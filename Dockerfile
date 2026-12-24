# School Fee Manager — single-service deployment
# Stage 1: build the Next.js static export
FROM node:20-alpine AS frontend
WORKDIR /build
COPY website/package.json website/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY website/ ./
RUN npm run build

# Stage 2: FastAPI backend serving API + static frontend
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 ENVIRONMENT=production HOST=0.0.0.0
COPY ["desktop app/backend/requirements.txt", "./requirements.txt"]
RUN pip install --no-cache-dir -r requirements.txt "psycopg[binary]>=3.2,<4.0"
COPY ["desktop app/backend", "./backend"]
COPY --from=frontend /build/out ./website/out
EXPOSE 8000
CMD ["sh", "-c", "uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
