"""Create the administrator account, or reset its password.

    python create_admin.py admin
    docker compose exec web python create_admin.py admin
"""
import getpass
import sys

import psycopg2
from werkzeug.security import generate_password_hash

from config import database_dsn


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: python create_admin.py <username>")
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
            "INSERT INTO users (username, password_hash) VALUES (%s, %s) "
            "ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash",
            (username, generate_password_hash(password)),
        )
    print(f"Administrator '{username}' saved.")


if __name__ == "__main__":
    main()
