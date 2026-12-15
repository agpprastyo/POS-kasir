#!/usr/bin/env python3
"""Apply 0000-0007 to a DB seeded with pre-0007 users while foreign_keys=ON
(the D1 remote default), inside one transaction per migration like wrangler.
Guards the 0007 backfill (see docs/pntc/auth-rbac.md AUTH-P16)."""
import glob
import sqlite3

ROOT = __file__.rsplit("/", 1)[0] + "/.."


def statements(path):
    with open(path) as f:
        sql = f.read()
    return [s.strip() for s in sql.split("--> statement-breakpoint") if s.strip()]


def apply(conn, path):
    conn.execute("BEGIN")
    try:
        for stmt in statements(path):
            conn.execute(stmt)
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise


def main():
    conn = sqlite3.connect(":memory:")
    conn.isolation_level = None  # manual transactions
    conn.execute("PRAGMA foreign_keys = ON")
    files = sorted(glob.glob(f"{ROOT}/api/drizzle/*.sql"))
    m0007 = [f for f in files if "0007" in f][0]
    for f in files:
        if f != m0007:
            apply(conn, f)

    users = [
        ("u-admin", "Admin", "admin@x.test", "admin"),
        ("u-manager", "Mgr", "mgr@x.test", "manager"),
        ("u-cashier", "Kasir", "kasir@x.test", "cashier"),
        ("u-legacy", "Legacy", "legacy@x.test", "owner"),  # unknown -> cashier
    ]
    for uid, name, email, role in users:
        conn.execute(
            "INSERT INTO user (id, name, email, email_verified, role, is_active,"
            " created_at, updated_at) VALUES (?, ?, ?, 1, ?, 1, 1, 1)",
            (uid, name, email, role),
        )
    # child rows referencing user: must survive the migration
    conn.execute(
        "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)"
        " VALUES ('s1', 9999999999, 'tok', 1, 1, 'u-admin')"
    )
    conn.execute("INSERT INTO shifts (id, user_id) VALUES (1, 'u-manager')")

    apply(conn, m0007)

    got = conn.execute(
        "SELECT id, role, role_id FROM user ORDER BY id"
    ).fetchall()
    expected = [
        ("u-admin", "super_admin", "role-super-admin"),
        ("u-cashier", "cashier", "role-cashier"),
        ("u-legacy", "owner", "role-cashier"),
        ("u-manager", "manager", "role-manager"),
    ]
    assert got == expected, f"backfill mismatch:\n got={got}\n exp={expected}"
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    assert conn.execute("SELECT count(*) FROM session").fetchone()[0] == 1
    assert conn.execute("SELECT count(*) FROM shifts").fetchone()[0] == 1
    assert conn.execute("SELECT count(*) FROM roles").fetchone()[0] == 4
    perms = {
        name: __import__("json").loads(p)
        for name, p in conn.execute("SELECT name, permissions FROM roles")
    }
    assert "role.manage" in perms["super_admin"]
    assert "backup.manage" not in perms["super_admin"]
    assert "user.manage" in perms["admin"] and "role.manage" not in perms["admin"]
    assert perms["cashier"] == []
    # column default covers inserts that omit role_id (raw seed scripts)
    conn.execute(
        "INSERT INTO user (id, name, email, created_at, updated_at)"
        " VALUES ('u-default', 'Def', 'def@x.test', 1, 1)"
    )
    assert conn.execute(
        "SELECT role_id FROM user WHERE id = 'u-default'"
    ).fetchone()[0] == "role-cashier"
    print("migration 0007 FK-on check ok")


if __name__ == "__main__":
    main()
