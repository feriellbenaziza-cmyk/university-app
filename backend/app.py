"""University information and announcement system: Flask backend.

Serves the frontend (../frontend) and the JSON API it uses. The same code runs
in Docker (Ubuntu VM) and on Render: only environment variables change.
"""
import logging
import time
from datetime import date
from functools import wraps
from pathlib import Path
from urllib.parse import urlsplit

import psycopg2
from flask import Flask, jsonify, request, send_from_directory, session
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

import db
from config import load_config

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

# The interface is trilingual (en/fr/ar): known categories get a French and an
# Arabic label, any other category is shown as typed.
CATEGORY_L10N = {
    "Announcements": ("Annonces", "إعلانات"),
    "Events": ("Événements", "فعاليات"),
    "Research": ("Recherche", "بحث"),
    "Academic": ("Académique", "أكاديمي"),
    "Student life": ("Vie étudiante", "الحياة الطلابية"),
}

ANNOUNCEMENT_SELECT = """
    SELECT a.id, a.title, a.content AS description, a.category, a.published_at,
           COALESCE(d.slug, '') AS department
    FROM announcements a
    LEFT JOIN departments d ON d.id = a.department_id
"""

LOGIN_WINDOW = 300   # seconds
LOGIN_MAX_FAILS = 5  # failed attempts per IP and window (per worker process)
_DUMMY_HASH = generate_password_hash("not-a-real-password")
_failed_logins = {}


def _announcement_json(r):
    out = {
        "id": r["id"],
        "title": r["title"],
        "description": r["description"],
        "category": r["category"],
        "department": r["department"],
        "published_at": r["published_at"].isoformat(),
    }
    labels = CATEGORY_L10N.get(r["category"])
    if labels:
        out["category_fr"], out["category_ar"] = labels
    return out


def _error(message, status):
    return jsonify(error=message), status


def admin_required(view):
    """Protects the write routes: 401 if nobody is signed in."""
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not session.get("uid"):
            return _error("authentication required", 401)
        return view(*args, **kwargs)
    return wrapper


def _read_announcement_form():
    """Validate the submitted form. Returns (values, None) or (None, (message, status))."""
    form = request.form
    title = form.get("title", "").strip()
    description = form.get("description", "").strip()
    category = form.get("category", "").strip()
    if not title or len(title) > 200:
        return None, ("title is required (max 200 characters)", 400)
    if not description or len(description) > 20000:
        return None, ("description is required (max 20000 characters)", 400)
    if not category or len(category) > 80:
        return None, ("category is required (max 80 characters)", 400)
    try:
        published_at = date.fromisoformat(form.get("published_at") or date.today().isoformat())
    except ValueError:
        return None, ("published_at must be YYYY-MM-DD", 400)

    dept_id = None
    slug = form.get("department", "").strip()
    if slug:
        dept = db.fetch_one("SELECT id FROM departments WHERE slug = %s", (slug,))
        if not dept:
            return None, ("unknown department", 400)
        dept_id = dept["id"]
    return {"title": title, "content": description, "category": category,
            "department_id": dept_id, "published_at": published_at}, None


def _get_announcement(aid):
    row = db.fetch_one(ANNOUNCEMENT_SELECT + " WHERE a.id = %s", (aid,))
    return _announcement_json(row) if row else None


def create_app():
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")
    app.config.update(load_config())
    logging.basicConfig(level=logging.INFO)

    if app.config["TRUST_PROXY"]:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
    app.teardown_appcontext(db.close_db)

    # ------------------------------------------------------------ hooks
    @app.before_request
    def reject_cross_origin_writes():
        """CSRF defence on top of SameSite=Lax: browsers send Origin on cross-site
        POST/PUT/DELETE, and it must match this site."""
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return None
        origin = request.headers.get("Origin")
        if origin and urlsplit(origin).netloc != request.host:
            return _error("cross-origin request refused", 403)
        return None

    @app.after_request
    def add_headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store"  # never show stale data after an edit
        return resp

    @app.errorhandler(Exception)
    def handle_error(exc):
        is_api = request.path.startswith("/api/")
        if isinstance(exc, HTTPException):
            return _error(exc.name.lower(), exc.code) if is_api else exc
        if isinstance(exc, psycopg2.OperationalError):
            app.logger.error("database unavailable: %s", exc)
            return _error("database unavailable", 503) if is_api else ("Service unavailable", 503)
        app.logger.exception("unhandled error")
        return _error("internal error", 500) if is_api else ("Internal error", 500)

    # ----------------------------------------------------------- pages
    @app.get("/")
    def home():
        return send_from_directory(app.static_folder, "index.html")

    @app.get("/api/health")
    def health():
        db.fetch_one("SELECT 1 AS ok")  # raises -> 503 if the database is unreachable
        return jsonify(status="ok")

    # ------------------------------------------------------ public API
    @app.get("/api/departments")
    def departments():
        rows = db.fetch_all(
            "SELECT id, slug, name_en, name_fr, name_ar, description_en, description_fr, "
            "description_ar, COALESCE(image_url, '') AS image_url FROM departments ORDER BY id"
        )
        return jsonify(rows)

    @app.get("/api/announcements")
    def announcements():
        rows = db.fetch_all(ANNOUNCEMENT_SELECT + " ORDER BY a.published_at DESC, a.id DESC")
        return jsonify([_announcement_json(r) for r in rows])

    # ------------------------------------------------------------ auth
    @app.post("/api/auth/login")
    def login():
        data = request.get_json(silent=True) or {}
        username = str(data.get("username", "")).strip()[:50]
        password = str(data.get("password", ""))[:200]
        ip, now = request.remote_addr, time.time()
        recent = [t for t in _failed_logins.get(ip, []) if now - t < LOGIN_WINDOW]
        _failed_logins[ip] = recent
        if len(recent) >= LOGIN_MAX_FAILS:
            return _error("too many attempts, try again later", 429)

        user = db.fetch_one("SELECT id, username, password_hash FROM users WHERE username = %s", (username,))
        # Always run one hash check so the response time does not reveal valid usernames.
        valid = check_password_hash(user["password_hash"] if user else _DUMMY_HASH, password)
        if not (user and valid):
            recent.append(now)
            return _error("invalid credentials", 401)

        _failed_logins.pop(ip, None)
        session.clear()  # new session on login (no session fixation)
        session["uid"], session["username"] = user["id"], user["username"]
        session.permanent = True
        return jsonify(username=user["username"])

    @app.post("/api/auth/logout")
    def logout():
        session.clear()
        return "", 204

    @app.get("/api/auth/me")
    def me():
        # Always 200: "not signed in" is a normal state, not an error.
        if not session.get("uid"):
            return jsonify(authenticated=False)
        return jsonify(authenticated=True, username=session.get("username"))

    # ------------------------------------------------- admin operations
    @app.post("/api/announcements")
    @admin_required
    def create_announcement():
        v, err = _read_announcement_form()
        if err:
            return _error(*err)
        row = db.execute(
            "INSERT INTO announcements (title, content, category, department_id, published_at) "
            "VALUES (%s, %s, %s, %s, %s) RETURNING id",
            (v["title"], v["content"], v["category"], v["department_id"], v["published_at"]),
            returning=True,
        )
        return jsonify(_get_announcement(row["id"])), 201

    @app.put("/api/announcements/<int:aid>")
    @admin_required
    def update_announcement(aid):
        v, err = _read_announcement_form()
        if err:
            return _error(*err)
        row = db.execute(
            "UPDATE announcements SET title = %s, content = %s, category = %s, department_id = %s, "
            "published_at = %s, updated_at = now() WHERE id = %s RETURNING id",
            (v["title"], v["content"], v["category"], v["department_id"], v["published_at"], aid),
            returning=True,
        )
        if not row:
            return _error("announcement not found", 404)
        return jsonify(_get_announcement(aid))

    @app.delete("/api/announcements/<int:aid>")
    @admin_required
    def delete_announcement(aid):
        row = db.execute("DELETE FROM announcements WHERE id = %s RETURNING id", (aid,), returning=True)
        if not row:
            return _error("announcement not found", 404)
        return "", 204

    return app


app = create_app()
