"""PostgreSQL access (psycopg2, plain SQL, small connection pool)."""
import time

import psycopg2
import psycopg2.extras
from flask import current_app, g
from psycopg2 import pool

_pool = None


def _get_pool():
    global _pool
    if _pool is None:
        _pool = pool.ThreadedConnectionPool(
            1,
            8,  # >= threads per gunicorn worker (4), so the pool never runs dry
            dsn=current_app.config["DATABASE_DSN"],
            options="-c timezone=Africa/Algiers",
            connect_timeout=5,
        )
    return _pool


def get_db():
    """Return a live connection for the current request.

    A connection may be dead if the PostgreSQL container was restarted since
    the last request: it is tested with SELECT 1 and replaced if needed.
    """
    if "db" not in g:
        p = _get_pool()
        for attempt in range(5):
            conn = None
            try:
                # getconn() itself can raise OperationalError when the database
                # container is down or restarting: it must be inside the try.
                conn = p.getconn()
                with conn.cursor() as cur:
                    cur.execute("SELECT 1")
                conn.rollback()  # do not keep the test transaction open
                g.db = conn
                break
            except (psycopg2.OperationalError, psycopg2.InterfaceError):
                if conn is not None:
                    p.putconn(conn, close=True)
                time.sleep(0.5 * (attempt + 1))
        else:
            raise psycopg2.OperationalError("Could not obtain a database connection")
    return g.db


def close_db(_exc=None):
    conn = g.pop("db", None)
    if conn is None:
        return
    try:
        conn.rollback()
        _pool.putconn(conn)
    except (psycopg2.Error, pool.PoolError):
        try:
            _pool.putconn(conn, close=True)
        except pool.PoolError:
            pass


def fetch_all(sql, params=None):
    with get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def fetch_one(sql, params=None):
    with get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(sql, params)
        return cur.fetchone()


def execute(sql, params=None, returning=False):
    """Run a write statement and commit. Returns the row if returning=True."""
    conn = get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, params)
            row = cur.fetchone() if returning else None
        conn.commit()
        return row
    except Exception:
        conn.rollback()
        raise
