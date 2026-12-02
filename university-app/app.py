"""University information and announcement system: Flask backend.

Serves the static frontend (static/) and the JSON API it expects
(see static/README.md, "Backend contract"). Same code in Docker and on Render.
"""
import logging
import re
import time
from datetime import date
from functools import wraps
from urllib.parse import urlsplit

import psycopg2
from flask import Flask, Response, abort, current_app, jsonify, request, send_from_directory, session
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

import db
from config import load_config

# The frontend shows category labels in the interface language: known
# categories get a French and Arabic label, others fall back to the stored text.
CATEGORY_L10N = {
    "Announcements": ("Annonces", "إعلانات"),
    "Events": ("Événements", "فعاليات"),
    "Research": ("Recherche", "بحث"),
    "Academic": ("Académique", "أكاديمي"),
    "Student life": ("Vie étudiante", "الحياة الطلابية"),
}

ANNOUNCEMENT_SELECT = """
    SELECT a.id, a.title, a.content AS description, a.category, a.published_at, a.audience,
           COALESCE(d.slug, '') AS department,
           (a.image_data IS NOT NULL) AS has_image,
           extract(epoch FROM a.updated_at)::bigint AS version
    FROM announcements a
    LEFT JOIN departments d ON d.id = a.department_id
"""

USERNAME_RE = re.compile(r"[A-Za-z0-9._-]{3,50}")
AUDIENCES = ("public", "student", "teacher")
SIGNUP_ROLES = ("student", "teacher")  # 'admin' can never be self-registered
SIGNUP_WINDOW, SIGNUP_MAX = 3600, 5

LOGIN_WINDOW = 300   # seconds
LOGIN_MAX_FAILS = 5  # failed attempts per IP and window (per worker process)
_DUMMY_HASH = generate_password_hash("not-a-real-password")
_failed_logins = {}
_signups = {}


def _sniff_image(data):
    """Return the MIME type from the file signature (never trust the filename)."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _announcement_json(r):
    out = {
        "id": r["id"],
        "title": r["title"],
        "description": r["description"],
        "category": r["category"],
        "department": r["department"],
        "audience": r["audience"],
        "published_at": r["published_at"].isoformat(),
        "image_url": f"/api/announcements/{r['id']}/image?v={r['version']}" if r["has_image"] else "",
    }
    labels = CATEGORY_L10N.get(r["category"])
    if labels:
        out["category_fr"], out["category_ar"] = labels
    return out


def _get_announcement(aid):
    row = db.fetch_one(ANNOUNCEMENT_SELECT + " WHERE a.id = %s", (aid,))
    return _announcement_json(row) if row else None


def _start_session(uid, username, role):
    session.clear()  # new session on login (no session fixation)
    session["uid"], session["username"], session["role"] = uid, username, role
    session.permanent = True


def _error(message, status):
    return jsonify(error=message), status


def admin_required(view):
    """401 if nobody is signed in, 403 if the signed-in account is not an administrator."""
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not session.get("uid"):
            return _error("authentication required", 401)
        if session.get("role") != "admin":
            return _error("administrator role required", 403)
        return view(*args, **kwargs)
    return wrapper


def _visible_audiences():
    """Audiences the current visitor may read; None means everything (administrator)."""
    role = session.get("role")
    if role == "admin":
        return None
    return ["public", role] if role in SIGNUP_ROLES else ["public"]


def _read_announcement_form():
    """Validate multipart/form fields. Returns (values, None) or (None, (msg, status))."""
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

    audience = form.get("audience", "public").strip() or "public"
    if audience not in AUDIENCES:
        return None, ("audience must be public, student or teacher", 400)

    dept_id = None
    slug = form.get("department", "").strip()
    if slug:
        dept = db.fetch_one("SELECT id FROM departments WHERE slug = %s", (slug,))
        if not dept:
            return None, ("unknown department", 400)
        dept_id = dept["id"]

    image, mime = None, None
    upload = request.files.get("image")
    if upload and upload.filename:
        limit = current_app.config["MAX_IMAGE_BYTES"]
        data = upload.read(limit + 1)
        if len(data) > limit:
            return None, ("image too large (max 2 MB)", 413)
        mime = _sniff_image(data)
        if not mime:
            return None, ("image must be PNG, JPEG, GIF or WebP", 400)
        image = psycopg2.Binary(data)
    return {
        "title": title, "content": description, "category": category,
        "department_id": dept_id, "published_at": published_at, "audience": audience,
        "image": image, "mime": mime,
    }, None


def create_app():
    app = Flask(__name__, static_folder="static", static_url_path="")
    app.config.update(load_config())
    logging.basicConfig(level=logging.INFO)

    if app.config["TRUST_PROXY"]:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
    app.teardown_appcontext(db.close_db)

    # ------------------------------------------------------------ hooks
    @app.before_request
    def reject_cross_origin_writes():
        """CSRF defence in depth (on top of SameSite=Lax): a browser always sends
        Origin on cross-site POST/PUT/DELETE, and it must match this site."""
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
        if request.path.startswith("/api/") and "Cache-Control" not in resp.headers:
            resp.headers["Cache-Control"] = "no-store"  # never show stale data after an edit
        return resp

    @app.errorhandler(Exception)
    def handle_error(exc):
        is_api = request.path.startswith("/api/")
        if isinstance(exc, HTTPException):
            return (_error(exc.name.lower(), exc.code) if is_api else exc)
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
        order = " ORDER BY a.published_at DESC, a.id DESC"
        audiences = _visible_audiences()
        if audiences is None:
            rows = db.fetch_all(ANNOUNCEMENT_SELECT + order)
        else:
            rows = db.fetch_all(ANNOUNCEMENT_SELECT + " WHERE a.audience = ANY(%s)" + order, (audiences,))
        return jsonify([_announcement_json(r) for r in rows])

    @app.get("/api/announcements/<int:aid>/image")
    def announcement_image(aid):
        row = db.fetch_one("SELECT image_data, image_mime, audience FROM announcements WHERE id = %s", (aid,))
        audiences = _visible_audiences()
        if not row or row["image_data"] is None:
            abort(404)
        if audiences is not None and row["audience"] not in audiences:
            abort(404)  # same answer as "no image": do not reveal restricted announcements
        resp = Response(bytes(row["image_data"]), mimetype=row["image_mime"])
        # URL carries ?v=<updated_at>; restricted images must never sit in a shared cache.
        resp.headers["Cache-Control"] = ("public, max-age=86400" if row["audience"] == "public"
                                         else "private, no-store")
        return resp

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

        user = db.fetch_one("SELECT id, username, password_hash, role FROM users WHERE username = %s", (username,))
        # Always run one hash check so the response time does not reveal valid usernames.
        valid = check_password_hash(user["password_hash"] if user else _DUMMY_HASH, password)
        if not (user and valid):
            recent.append(now)
            return _error("invalid credentials", 401)

        _failed_logins.pop(ip, None)
        _start_session(user["id"], user["username"], user["role"])
        return jsonify(username=user["username"], role=user["role"])

    @app.post("/api/auth/register")
    def register():
        """Public sign-up for students and teachers (never for administrators)."""
        data = request.get_json(silent=True) or {}
        username = str(data.get("username", "")).strip()
        password = str(data.get("password", ""))
        role = data.get("role")
        if not USERNAME_RE.fullmatch(username):
            return _error("username: 3-50 letters, digits, dot, dash or underscore", 400)
        if not 8 <= len(password) <= 200:
            return _error("password: 8 to 200 characters", 400)
        if role not in SIGNUP_ROLES:
            return _error("role must be student or teacher", 400)
        ip, now = request.remote_addr, time.time()
        recent = [t for t in _signups.get(ip, []) if now - t < SIGNUP_WINDOW]
        if len(recent) >= SIGNUP_MAX:
            _signups[ip] = recent
            return _error("too many sign-ups, try again later", 429)
        try:
            row = db.execute(
                "INSERT INTO users (username, password_hash, role) VALUES (%s, %s, %s) RETURNING id",
                (username, generate_password_hash(password), role), returning=True)
        except psycopg2.IntegrityError:  # UNIQUE(username)
            return _error("username already taken", 409)
        recent.append(now)
        _signups[ip] = recent
        _start_session(row["id"], username, role)
        return jsonify(username=username, role=role), 201

    @app.post("/api/auth/logout")
    def logout():
        session.clear()
        return "", 204

    @app.get("/api/auth/me")
    def me():
        # Always 200: "not signed in" is a normal state for visitors, not an error.
        if not session.get("uid"):
            return jsonify(authenticated=False)
        return jsonify(authenticated=True, username=session.get("username"), role=session.get("role"))

    # ------------------------------------------------- admin operations
    @app.post("/api/announcements")
    @admin_required
    def create_announcement():
        v, err = _read_announcement_form()
        if err:
            return _error(*err)
        row = db.execute(
            "INSERT INTO announcements (title, content, category, department_id, published_at, "
            "audience, image_data, image_mime) VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id",
            (v["title"], v["content"], v["category"], v["department_id"], v["published_at"],
             v["audience"], v["image"], v["mime"]),
            returning=True,
        )
        return jsonify(_get_announcement(row["id"])), 201

    @app.put("/api/announcements/<int:aid>")
    @admin_required
    def update_announcement(aid):
        v, err = _read_announcement_form()
        if err:
            return _error(*err)
        # No new file uploaded -> keep the existing image (COALESCE).
        row = db.execute(
            "UPDATE announcements SET title = %s, content = %s, category = %s, department_id = %s, "
            "published_at = %s, audience = %s, image_data = COALESCE(%s, image_data), "
            "image_mime = COALESCE(%s, image_mime), updated_at = now() WHERE id = %s RETURNING id",
            (v["title"], v["content"], v["category"], v["department_id"], v["published_at"],
             v["audience"], v["image"], v["mime"], aid),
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
