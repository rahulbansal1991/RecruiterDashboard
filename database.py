import sqlite3
import datetime
import contextlib
import os
import sys


def _data_dir():
    if getattr(sys, 'frozen', False):
        # Bundled app: store DB in ~/Documents/RecruiterDashboard so it persists
        d = os.path.join(os.path.expanduser('~'), 'Documents', 'RecruiterDashboard')
        os.makedirs(d, exist_ok=True)
        return d
    return os.path.dirname(os.path.abspath(__file__))


DB_PATH = os.path.join(_data_dir(), 'recruiter_dashboard.db')


def init_db():
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS recruiters (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
                created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
            );

            CREATE TABLE IF NOT EXISTS weekly_performance (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                recruiter_id  INTEGER NOT NULL REFERENCES recruiters(id) ON DELETE CASCADE,
                iso_year      INTEGER NOT NULL,
                iso_week      INTEGER NOT NULL,
                weekly_target INTEGER NOT NULL CHECK(weekly_target > 0),
                achieved      INTEGER NOT NULL DEFAULT 0 CHECK(achieved >= 0),
                created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
                updated_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
                UNIQUE(recruiter_id, iso_year, iso_week)
            );
        """)
        # Migration: add female_profiles_shared to existing databases
        existing_cols = [row[1] for row in conn.execute("PRAGMA table_info(weekly_performance)").fetchall()]
        if "female_profiles_shared" not in existing_cols:
            conn.execute("ALTER TABLE weekly_performance ADD COLUMN female_profiles_shared INTEGER NOT NULL DEFAULT 0")


@contextlib.contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_week_info(iso_year=None, iso_week=None):
    if iso_year is None or iso_week is None:
        today = datetime.date.today()
        cal = today.isocalendar()
        iso_year, iso_week = cal[0], cal[1]
    jan4 = datetime.date(iso_year, 1, 4)
    week1_monday = jan4 - datetime.timedelta(days=jan4.weekday())
    monday = week1_monday + datetime.timedelta(weeks=iso_week - 1)
    sunday = monday + datetime.timedelta(days=6)
    label = f"Week {iso_week} ({monday.strftime('%b %d')} – {sunday.strftime('%b %d')})"
    return {
        "iso_year": iso_year,
        "iso_week": iso_week,
        "label": label,
        "monday": monday.isoformat(),
        "sunday": sunday.isoformat(),
    }


def color_tier(achievement_pct):
    if achievement_pct >= 100.0:
        return "green"
    elif achievement_pct >= 75.0:
        return "yellow"
    return "red"


def row_to_performance(row):
    r = dict(row)
    target = r["weekly_target"]
    achieved = r["achieved"]
    pending = max(0, target - achieved)
    pct = round(achieved * 100.0 / target, 1) if target > 0 else 0.0
    r["pending"] = pending
    r["achievement_pct"] = pct
    r["color_tier"] = color_tier(pct)
    return r


# ── Recruiters ────────────────────────────────────────────────────

def get_all_recruiters():
    with get_db() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT id, name FROM recruiters ORDER BY name COLLATE NOCASE"
        ).fetchall()]


def add_recruiter(name):
    with get_db() as conn:
        cur = conn.execute("INSERT INTO recruiters (name) VALUES (?)", (name.strip(),))
        return {"id": cur.lastrowid, "name": name.strip()}


def delete_recruiter(recruiter_id):
    with get_db() as conn:
        conn.execute("DELETE FROM recruiters WHERE id = ?", (recruiter_id,))


# ── Weekly Performance ────────────────────────────────────────────

def get_performance(iso_year, iso_week):
    with get_db() as conn:
        rows = conn.execute("""
            SELECT wp.id, wp.recruiter_id, r.name AS recruiter_name,
                   wp.iso_year, wp.iso_week, wp.weekly_target, wp.achieved,
                   wp.female_profiles_shared
            FROM weekly_performance wp
            JOIN recruiters r ON r.id = wp.recruiter_id
            WHERE wp.iso_year = ? AND wp.iso_week = ?
            ORDER BY r.name COLLATE NOCASE
        """, (iso_year, iso_week)).fetchall()
    return [row_to_performance(r) for r in rows]


def add_performance(recruiter_id, iso_year, iso_week, weekly_target, achieved, female_profiles_shared=0):
    with get_db() as conn:
        cur = conn.execute("""
            INSERT INTO weekly_performance
                (recruiter_id, iso_year, iso_week, weekly_target, achieved, female_profiles_shared)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (recruiter_id, iso_year, iso_week, weekly_target, achieved, female_profiles_shared))
        row_id = cur.lastrowid
        row = conn.execute("""
            SELECT wp.id, wp.recruiter_id, r.name AS recruiter_name,
                   wp.iso_year, wp.iso_week, wp.weekly_target, wp.achieved,
                   wp.female_profiles_shared
            FROM weekly_performance wp
            JOIN recruiters r ON r.id = wp.recruiter_id
            WHERE wp.id = ?
        """, (row_id,)).fetchone()
    return row_to_performance(row)


def update_performance(entry_id, weekly_target=None, achieved=None, female_profiles_shared=None):
    with get_db() as conn:
        if weekly_target is not None:
            conn.execute(
                "UPDATE weekly_performance SET weekly_target=?, updated_at=datetime('now','localtime') WHERE id=?",
                (weekly_target, entry_id)
            )
        if achieved is not None:
            conn.execute(
                "UPDATE weekly_performance SET achieved=?, updated_at=datetime('now','localtime') WHERE id=?",
                (achieved, entry_id)
            )
        if female_profiles_shared is not None:
            conn.execute(
                "UPDATE weekly_performance SET female_profiles_shared=?, updated_at=datetime('now','localtime') WHERE id=?",
                (female_profiles_shared, entry_id)
            )
        row = conn.execute("""
            SELECT wp.id, wp.recruiter_id, r.name AS recruiter_name,
                   wp.iso_year, wp.iso_week, wp.weekly_target, wp.achieved,
                   wp.female_profiles_shared
            FROM weekly_performance wp
            JOIN recruiters r ON r.id = wp.recruiter_id
            WHERE wp.id = ?
        """, (entry_id,)).fetchone()
    if row is None:
        return None
    return row_to_performance(row)


def delete_performance(entry_id):
    with get_db() as conn:
        conn.execute("DELETE FROM weekly_performance WHERE id = ?", (entry_id,))


def get_kpis(iso_year, iso_week):
    with get_db() as conn:
        rows = conn.execute("""
            SELECT wp.weekly_target, wp.achieved, r.name AS recruiter_name
            FROM weekly_performance wp
            JOIN recruiters r ON r.id = wp.recruiter_id
            WHERE wp.iso_year = ? AND wp.iso_week = ?
        """, (iso_year, iso_week)).fetchall()

    if not rows:
        return {
            "total_recruiters": 0,
            "total_target": 0,
            "total_achieved": 0,
            "total_pending": 0,
            "overall_achievement_pct": 0.0,
            "best_performer": None,
            "avg_achievement_pct": 0.0,
        }

    total_target = sum(r["weekly_target"] for r in rows)
    total_achieved = sum(r["achieved"] for r in rows)
    total_pending = max(0, total_target - total_achieved)
    overall_pct = round(total_achieved * 100.0 / total_target, 1) if total_target > 0 else 0.0

    pcts = []
    for r in rows:
        p = round(r["achieved"] * 100.0 / r["weekly_target"], 1) if r["weekly_target"] > 0 else 0.0
        pcts.append((r["recruiter_name"], p))

    best = max(pcts, key=lambda x: x[1])
    avg_pct = round(sum(p for _, p in pcts) / len(pcts), 1) if pcts else 0.0

    return {
        "total_recruiters": len(rows),
        "total_target": total_target,
        "total_achieved": total_achieved,
        "total_pending": total_pending,
        "overall_achievement_pct": overall_pct,
        "best_performer": {"recruiter_name": best[0], "achievement_pct": best[1]},
        "avg_achievement_pct": avg_pct,
    }


def get_available_weeks():
    with get_db() as conn:
        rows = conn.execute("""
            SELECT DISTINCT iso_year, iso_week
            FROM weekly_performance
            ORDER BY iso_year DESC, iso_week DESC
        """).fetchall()
    result = []
    for r in rows:
        info = get_week_info(r["iso_year"], r["iso_week"])
        result.append(info)
    return result


# ── Seed ─────────────────────────────────────────────────────────

def seed_sample_data():
    current = get_week_info()
    cy, cw = current["iso_year"], current["iso_week"]
    prev = get_week_info(cy, cw - 1) if cw > 1 else get_week_info(cy - 1, 52)
    py, pw = prev["iso_year"], prev["iso_week"]

    sample = [
        ("Rahul", [(cy, cw, 40, 35), (py, pw, 38, 30)]),
        ("Amit",  [(cy, cw, 50, 48), (py, pw, 45, 40)]),
        ("Neha",  [(cy, cw, 45, 52), (py, pw, 42, 45)]),
    ]

    with get_db() as conn:
        for name, entries in sample:
            row = conn.execute("SELECT id FROM recruiters WHERE name = ? COLLATE NOCASE", (name,)).fetchone()
            if row is None:
                cur = conn.execute("INSERT INTO recruiters (name) VALUES (?)", (name,))
                rid = cur.lastrowid
            else:
                rid = row["id"]
            for (yr, wk, tgt, ach) in entries:
                existing = conn.execute(
                    "SELECT id FROM weekly_performance WHERE recruiter_id=? AND iso_year=? AND iso_week=?",
                    (rid, yr, wk)
                ).fetchone()
                if existing is None:
                    conn.execute(
                        "INSERT INTO weekly_performance (recruiter_id, iso_year, iso_week, weekly_target, achieved) VALUES (?,?,?,?,?)",
                        (rid, yr, wk, tgt, ach)
                    )
    print("Sample data seeded.")
