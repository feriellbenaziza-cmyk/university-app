# University information and announcement system

Flask + PostgreSQL application, deployed twice with the **same code and the same Docker image**:

| | Environment 1 (IaaS) | Environment 2 (PaaS) |
|---|---|---|
| Where | Docker inside the Ubuntu VM (VirtualBox) | Render web service + Render PostgreSQL |
| Config | `docker-compose.yml` + `.env` | `render.yaml` + dashboard variables |
| DB connection | `POSTGRES_HOST/DB/USER/PASSWORD` | `DATABASE_URL` (injected by Render) |
| Persistence | named volume `pgdata` | managed database |
| HTTPS cookie | `SESSION_COOKIE_SECURE=false` (HTTP) | `true` |

## How the pieces fit together

```
static/ (HTML/CSS/JS) --fetch /api/...--> app.py (Flask) --> db.py (psycopg2 pool) --> PostgreSQL
                                             |                                           ^
                                       config.py (env variables)        init.sql, applied by init_db.py
                                                                        (schema + sample data + first admin)
```

- `config.py` reads everything from environment variables; nothing is hard-coded.
- `init_db.py` runs at every start of the web container: waits for PostgreSQL, applies `init.sql` (idempotent) and creates the first admin from `ADMIN_USERNAME` / `ADMIN_PASSWORD`.
- Sample data is loaded once only (`app_meta`), so announcements deleted by the admin do not come back after a restart.
- Announcement images are stored in PostgreSQL (BYTEA), so they persist in both environments (Render's disk is ephemeral).
- Security: scrypt-hashed passwords, HttpOnly + SameSite session cookie, Origin check on writes, login throttling (5 failures / 5 min per IP), sign-up throttling (5 / hour per IP).

## Accounts and roles

One sign-in page for everybody: `login.html` (tab "Sign in" / tab "Create account"). The role comes from the server and decides what you can do:

| Role | How you get it | Can read | Can do |
|---|---|---|---|
| Visitor | no account | public announcements, departments | consult the site |
| Student | self sign-up | public + student-only announcements | same, no admin rights |
| Teacher | self sign-up | public + teacher-only announcements | same, no admin rights |
| Admin | created by the system manager (`ADMIN_USERNAME` / `create_admin.py`) | everything | add / edit / delete announcements, choose their audience |

- Each announcement has an *audience* (everybody, students, teachers), enforced on the server (list and image routes), not only hidden in the page.
- The header button shows "Sign in", the username (student/teacher) or "Dashboard" (admin), plus "Sign out".
- Administrator accounts cannot be created through the sign-up form. Student/teacher is self-declared (not verified): say so in the report as a limitation.

## API (used by `static/js/api.js`)

- Public: `GET /api/departments`, `GET /api/announcements` (filtered by role), `GET /api/announcements/<id>/image`, `GET /api/health`
- Auth: `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/logout`, `GET /api/auth/me` (always 200: `authenticated` true/false)
- Admin only (401 if signed out, 403 if not admin): `POST /api/announcements`, `PUT|DELETE /api/announcements/<id>`

## Environment 1: Ubuntu VM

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

Sign in at `http://<vm-ip>:8000/login.html`; the admin (credentials from `.env`) lands on the dashboard `/admin.html`.

Checks for the report (Part D):

```bash
docker compose ps                  # only 8000 is published; the database has no port mapping
docker compose exec db psql -U univ -d universitydb \
  -c "SELECT id, published_at, title FROM announcements ORDER BY id DESC LIMIT 5;"
# persistence: remove the DB container, recreate it, the volume is reused
docker compose rm -sf db && docker compose up -d db
docker compose exec db psql -U univ -d universitydb -c "SELECT count(*) FROM announcements;"
docker volume ls                   # pgdata still exists
docker network ls                  # <folder>_backend: both containers are attached to it
```

Do not use `docker compose down -v` during the demonstration: `-v` deletes the volume.
`init.sql` adds the new `role` / `audience` columns to an existing database automatically; drop the volume (`down -v`) only if you want a clean start.

VirtualBox access from the host (Part C): use a Bridged Adapter, or NAT with a port-forward rule (host 8000 to guest 8000), or Host-only. Document the mode you chose.

## Environment 2: Render

1. Push this folder to a Git repository (GitHub or GitLab).
2. Render dashboard, New, Blueprint, select the repository: `render.yaml` creates the web service and the PostgreSQL database.
3. Enter `ADMIN_PASSWORD` when asked.
4. Open the public `https://<name>.onrender.com`, log in on `/admin.html`, add an announcement, then redeploy and check that it is still there.

Check the current free-plan limits on Render before choosing plans (sleep after inactivity, database lifetime and size). They change, so record the date you checked in the report.

## Create an account or reset a password

```bash
docker compose exec web python create_admin.py admin             # administrator
docker compose exec web python create_admin.py prof.ali teacher  # optional role: admin | student | teacher
```
