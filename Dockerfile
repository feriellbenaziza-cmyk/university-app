# One image for both environments: the VM (docker compose) and Render.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/ backend/
COPY frontend/ frontend/

# Never run the web server as root.
RUN useradd --system --no-create-home appuser
USER appuser
WORKDIR /app/backend

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT','8000'), timeout=4)"

# 1) wait for PostgreSQL + create tables/sample data/admin (idempotent)
# 2) start gunicorn; Render injects $PORT, locally it defaults to 8000.
#    2 workers x 4 threads = at most 4 DB connections per worker (pool max is 8).
CMD ["sh", "-c", "python init_db.py && exec gunicorn app:app --bind 0.0.0.0:${PORT:-8000} --workers 2 --threads 4 --timeout 30 --access-logfile -"]
