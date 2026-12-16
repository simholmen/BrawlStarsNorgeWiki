"""Connection to the ladder database on this machine (Postgres over its local socket).

No password: Postgres lets the Linux user in as the database role with the same name. Set
LADDER_DSN to use another database, e.g. LADDER_DSN="dbname=ladder_test".
"""

import os

import psycopg


def connect(**options) -> psycopg.Connection:
    return psycopg.connect(os.environ.get("LADDER_DSN", "dbname=ladder"), **options)
