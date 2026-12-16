"""Apply the files in ladder/migrations/ that the database doesn't have yet, in order.

    python3 ladder/migrate.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ladder.db import connect  # noqa: E402

MIGRATIONS = Path(__file__).resolve().parent / "migrations"


def main() -> int:
    with connect() as conn:
        conn.execute(
            "create table if not exists schema_migrations "
            "(name text primary key, applied_at timestamptz not null default now())"
        )
        done = {name for (name,) in conn.execute("select name from schema_migrations")}
        new = [path for path in sorted(MIGRATIONS.glob("*.sql")) if path.name not in done]
        for path in new:
            conn.execute(path.read_text(encoding="utf-8"))
            conn.execute("insert into schema_migrations (name) values (%s)", (path.name,))
            print(f"Applied {path.name}")
    if not new:
        print("Nothing to apply")
    return 0


if __name__ == "__main__":
    sys.exit(main())
