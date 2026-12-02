"""Create an account (administrator by default) or reset its password.

    docker compose exec web python create_admin.py admin
    docker compose exec web python create_admin.py prof.ali teacher
"""
import getpass
import sys

import psycopg2
from werkzeug.security import generate_password_hash

from config import database_dsn


def main():
    if len(sys.argv) not in (2, 3):
        sys.exit("usage: python create_admin.py <username> [admin|student|teacher]")
    role = sys.argv[2] if len(sys.argv) == 3 else "admin"
    if role not in ("admin", "student", "teacher"):
        sys.exit("role must be admin, student or teacher")
    username = sys.argv[1].strip()
    if not 3 <= len(username) <= 50:
        sys.exit("username must be 3 to 50 characters")
    password = getpass.getpass("Password (min 10 characters): ")
    if len(password) < 10:
        sys.exit("password too short")
    if password != getpass.getpass("Repeat password: "):
        sys.exit("passwords differ")
    with psycopg2.connect(database_dsn()) as conn, conn.cursor() as cur:
        cur.execute(
            "INSERT INTO users (username, password_hash, role) VALUES (%s, %s, %s) "
            "ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role",
            (username, generate_password_hash(password), role),
        )
    print(f"Account '{username}' ({role}) saved.")


if __name__ == "__main__":
    main()
