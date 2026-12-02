"""Configuration, read from environment variables.

The same code runs in Docker (on the VM) and on Render: only the environment
variables change, never the source code.
"""
import os
from datetime import timedelta

from psycopg2.extensions import make_dsn


def _env_bool(name, default=False):
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


def _required(name):
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Environment variable {name} is required.")
    return value


def database_dsn():
    """Return the PostgreSQL connection string.

    - On Render: DATABASE_URL is provided by the platform.
    - With Docker Compose: POSTGRES_HOST / POSTGRES_DB / POSTGRES_USER /
      POSTGRES_PASSWORD are used (this avoids URL-encoding special
      characters of the password).
    """
    url = os.environ.get("DATABASE_URL")
    if url:
        return url
    if not os.environ.get("POSTGRES_HOST"):
        raise RuntimeError(
            "Database not configured: set DATABASE_URL, or POSTGRES_HOST, "
            "POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD."
        )
    return make_dsn(
        host=_required("POSTGRES_HOST"),
        port=os.environ.get("POSTGRES_PORT", "5432"),
        dbname=_required("POSTGRES_DB"),
        user=_required("POSTGRES_USER"),
        password=_required("POSTGRES_PASSWORD"),
    )


def load_config():
    env = os.environ.get("APP_ENV", "production").lower()
    secret = os.environ.get("SECRET_KEY")
    if not secret:
        if env == "development":
            secret = "dev-only-insecure-key"
        else:
            raise RuntimeError("SECRET_KEY must be set (use a long random string).")
    return {
        "APP_ENV": env,
        "SECRET_KEY": secret,
        "DATABASE_DSN": database_dsn(),
        # Session cookie: not readable by JavaScript, not sent on cross-site POSTs.
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SAMESITE": "Lax",
        # Must be true when the site is served over HTTPS (Render); false for
        # plain HTTP (VM at http://<vm-ip>:8000), otherwise login would not work.
        "SESSION_COOKIE_SECURE": _env_bool("SESSION_COOKIE_SECURE", False),
        "PERMANENT_SESSION_LIFETIME": timedelta(hours=8),
        # Announcements may carry an image (max 2 MB, checked in app.py);
        # the 64 KB limit of the first version would have rejected every upload.
        "MAX_CONTENT_LENGTH": 3 * 1024 * 1024,
        "MAX_IMAGE_BYTES": 2 * 1024 * 1024,
        # True on Render (TLS terminated by a reverse proxy) so that the real
        # client IP and the https scheme are read from X-Forwarded-* headers.
        # Keep False on the VM: nobody sits in front of gunicorn there.
        "TRUST_PROXY": _env_bool("TRUST_PROXY", False),
    }
