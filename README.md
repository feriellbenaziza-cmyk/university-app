# University information and announcement system

Flask + PostgreSQL web application. The **same code and the same Docker image** are deployed twice:

| | Environment 1 (IaaS) | Environment 2 (PaaS) |
|---|---|---|
| Where | Docker inside the Ubuntu VM (VirtualBox) | Render web service + Render PostgreSQL |
| Configuration | `docker-compose.yml` + `.env` | `render.yaml` + dashboard variables |
| Database connection | `POSTGRES_HOST/DB/USER/PASSWORD` | `DATABASE_URL` (injected by Render) |
| Persistence | named volume `pgdata` | managed database |
| Session cookie | `SESSION_COOKIE_SECURE=false` (HTTP) | `true` (HTTPS) |

## Project layout

```
university-app/
├── backend/                 Python code
│   ├── app.py               Flask routes (API + serves the frontend)
│   ├── db.py                PostgreSQL access (connection pool, reconnection)
│   ├── config.py            Reads the environment variables
│   ├── init.sql             Tables + sample data (fictional), idempotent
│   ├── init_db.py           Applies init.sql and creates the admin at startup
│   ├── create_admin.py      Creates the admin / resets its password
│   └── requirements.txt
├── frontend/                Static pages: HTML, css/, js/, images/
├── Dockerfile               Image used on the VM and on Render
├── docker-compose.yml       Environment 1: web + db containers, network, volume
├── render.yaml              Environment 2: Render blueprint
├── .env.example             Template for the secrets (copy to .env)
└── README.md
```

How the pieces fit together:

```
frontend (HTML/JS) --fetch /api/...--> app.py --> db.py --> PostgreSQL
                                          |                     ^
                                    config.py (env)     init.sql, applied by init_db.py
```

- `config.py` reads everything from environment variables: nothing is hard-coded.
- `init_db.py` runs each time the web container starts: it waits for PostgreSQL, applies `init.sql` (safe to run many times) and creates the administrator from `ADMIN_USERNAME` / `ADMIN_PASSWORD` if it does not exist.
- The sample data is loaded once only, so an announcement deleted by the admin does not come back after a restart.

## Features (as required)

- Home page, departments (from the database), news and announcements (from the database); interface in English, French and Arabic.
- Administration: one administrator signs in at `/login.html`, then adds, edits and deletes announcements in `/admin.html`.
- Basic authentication: password hashed (scrypt), HttpOnly session cookie, every write route answers 401 without a session, login limited to 5 failures per 5 minutes per IP, cross-origin writes refused.

## API

| Route | Access |
|---|---|
| `GET /api/health`, `GET /api/departments`, `GET /api/announcements` | public |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | public (`me` always answers 200: `authenticated` true or false) |
| `POST /api/announcements`, `PUT /api/announcements/<id>`, `DELETE /api/announcements/<id>` | administrator (401 otherwise) |

## Run locally without Docker (Windows, PowerShell)

Requirements: Python 3.10+ and PostgreSQL. Create an empty database first (pgAdmin or psql):

```sql
CREATE USER univ WITH PASSWORD 'admin123';
CREATE DATABASE universitydb OWNER univ;
```

Then, in a terminal opened at the project root:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
cd backend
$env:POSTGRES_HOST="localhost"
$env:POSTGRES_DB="universitydb"
$env:POSTGRES_USER="univ"
$env:POSTGRES_PASSWORD="admin123"
$env:SECRET_KEY="a-long-random-string-123456789"
$env:ADMIN_USERNAME="admin"
$env:ADMIN_PASSWORD="Admin-Umbb-2026"
python init_db.py
python -m flask --app app run --port 8000
```

Open `http://localhost:8000` (never the HTML files directly, and not through Live Server: the pages need the Flask server). Sign in at `http://localhost:8000/login.html` with `admin` / `Admin-Umbb-2026`.
Use a **new** database: `init.sql` creates its own tables and does not adapt an older schema.

## Environment 1: Ubuntu VM with Docker

```bash
# inside the VM
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER      # log out and back in once
cd university-app
cp .env.example .env && nano .env  # set the three secrets
docker compose up -d --build
docker compose ps                  # db: healthy, web: healthy
ip -4 addr show                    # VM address; from the host open http://<vm-ip>:8000
```

Checks for the report (Part D):

```bash
docker compose ps                  # only 8000 is published; the database has no port mapping
docker compose exec db psql -U univ -d universitydb \
  -c "SELECT id, published_at, title FROM announcements ORDER BY id DESC LIMIT 5;"
# persistence: remove the DB container, recreate it, the volume is reused
docker compose rm -sf db && docker compose up -d db
docker compose exec db psql -U univ -d universitydb -c "SELECT count(*) FROM announcements;"
docker volume ls                   # pgdata still exists
docker network ls                  # <folder>_backend: both containers are attached
```

Do not use `docker compose down -v` during the demonstration: `-v` deletes the volume.
VirtualBox access from the host (Part C): Bridged Adapter, or NAT with a port-forward rule (host 8000 to guest 8000), or Host-only. Document the mode you chose.

## Environment 2: Render

1. Push this folder to a Git repository (GitHub or GitLab).
2. Render dashboard, New, Blueprint, select the repository: `render.yaml` creates the web service and the PostgreSQL database.
3. Enter `ADMIN_PASSWORD` when asked.
4. Open the public `https://<name>.onrender.com`, sign in, add an announcement, redeploy and check it is still there.

Check the current free-plan limits on Render before choosing plans (sleep after inactivity, database lifetime and size). They change, so record the date you checked in the report.

## Reset the administrator password

```bash
docker compose exec web python create_admin.py admin     # on the VM
python create_admin.py admin                              # locally, from backend/ with the POSTGRES_* variables set
```
