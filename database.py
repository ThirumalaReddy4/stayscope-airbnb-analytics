"""
database.py  -  SQLite helpers for StayScope
============================================
* build_database()  : creates database/airbnb.db from sql/schema.sql + data/cleaned_airbnb.csv
* get_conn()        : read-only connection used by the Flask API
* build_where()     : turns dashboard filters into a PARAMETERISED WHERE clause
* load_queries()    : reads the named queries from sql/queries.sql
* run_named_query() : runs one predefined query and measures execution time

Run directly to (re)build the database:   python database.py
"""
import re
import sqlite3
import time
from pathlib import Path

import pandas as pd

BASE = Path(__file__).resolve().parent
DB_PATH = BASE / "database" / "airbnb.db"
SCHEMA_SQL = BASE / "sql" / "schema.sql"
QUERIES_SQL = BASE / "sql" / "queries.sql"
CLEAN_CSV = BASE / "data" / "cleaned_airbnb.csv"

LISTING_COLUMNS = [
    "listing_id", "property_name", "host_id", "host_name", "neighbourhood_group", "neighbourhood",
    "latitude", "longitude", "property_type", "room_type", "accommodates", "bedrooms", "price",
    "minimum_nights", "number_of_reviews", "reviews_per_month", "review_scores_rating",
    "availability_365", "is_price_outlier", "price_capped", "minimum_nights_capped",
    "price_category", "availability_category", "price_per_guest", "property_group",
]


# --------------------------------------------------------------------------- build
def build_database():
    """Create airbnb.db from the cleaned CSV. Returns the number of rows loaded."""
    if not CLEAN_CSV.exists():
        import preprocessing
        preprocessing.run()
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(CLEAN_CSV)
    conn = sqlite3.connect(DB_PATH)
    try:
        conn.executescript(SCHEMA_SQL.read_text())
        listings = df[LISTING_COLUMNS].astype(object).where(df[LISTING_COLUMNS].notna(), None)
        marks = ",".join("?" * len(LISTING_COLUMNS))
        conn.executemany(f"INSERT INTO listings ({','.join(LISTING_COLUMNS)}) VALUES ({marks})",
                         listings.itertuples(index=False, name=None))
        enc_cols = ["listing_id"] + [c for c in df.columns if c.startswith(("rt_", "pg_", "pc_", "ac_"))]
        marks = ",".join("?" * len(enc_cols))
        conn.executemany(f"INSERT INTO listings_encoded ({','.join(enc_cols)}) VALUES ({marks})",
                         df[enc_cols].itertuples(index=False, name=None))
        conn.commit()
        return conn.execute("SELECT COUNT(*) FROM listings").fetchone()[0]
    finally:
        conn.close()


def ensure_database():
    """Build the database on first start if the file is missing (useful on Render)."""
    if not DB_PATH.exists():
        build_database()


def get_conn():
    """Read-only connection: the web app can never modify the data."""
    ensure_database()
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def query(sql, params=()):
    """Run a parameterised SELECT and return a list of dicts."""
    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


# ------------------------------------------------------------------------- filters
class FilterError(ValueError):
    """Raised when a filter value is invalid (the API returns HTTP 400)."""


TEXT_FILTERS = ["neighbourhood_group", "neighbourhood", "room_type", "property_type"]
NUM_FILTERS = {  # query-string name -> (column, operator, integer?)
    "min_price": ("price", ">=", False),
    "max_price": ("price", "<=", False),
    "min_availability": ("availability_365", ">=", True),
    "max_availability": ("availability_365", "<=", True),
    "min_reviews": ("number_of_reviews", ">=", True),
}


def build_where(args, search=None):
    """
    Build ('WHERE ...', [params]) from request arguments.
    Only whitelisted column names are used in the SQL text; every user value is passed as a parameter.
    Text filters accept lists separated by "|", e.g. room_type=Private room|Shared room
    """
    clauses, params = [], []
    for name in TEXT_FILTERS:
        raw = (args.get(name) or "").strip()
        if raw and raw.lower() != "all":
            values = [v.strip() for v in raw.split("|") if v.strip()]
            clauses.append(f"{name} IN ({','.join('?' * len(values))})")
            params.extend(values)
    for name, (col, op, is_int) in NUM_FILTERS.items():
        raw = (args.get(name) or "").strip()
        if raw == "":
            continue
        try:
            value = int(raw) if is_int else float(raw)
        except ValueError:
            raise FilterError(f"'{name}' must be a number, got '{raw}'.")
        if value < 0:
            raise FilterError(f"'{name}' cannot be negative.")
        if name.endswith("availability") and value > 365:
            raise FilterError("Availability must be between 0 and 365 days.")
        clauses.append(f"{col} {op} ?")
        params.append(value)
    lo, hi = args.get("min_price"), args.get("max_price")
    if lo not in (None, "") and hi not in (None, "") and float(lo) > float(hi):
        raise FilterError("Minimum price cannot be greater than maximum price.")
    lo, hi = args.get("min_availability"), args.get("max_availability")
    if lo not in (None, "") and hi not in (None, "") and int(lo) > int(hi):
        raise FilterError("Minimum availability cannot be greater than maximum availability.")
    if search:
        like = f"%{search.strip()}%"
        clauses.append("(property_name LIKE ? OR host_name LIKE ? OR neighbourhood LIKE ? "
                       "OR property_type LIKE ? OR CAST(listing_id AS TEXT) LIKE ?)")
        params.extend([like] * 5)
    return ("WHERE " + " AND ".join(clauses)) if clauses else "", params


# ------------------------------------------------------------------ named queries
def load_queries():
    """Parse sql/queries.sql into a list of dicts (id, title, concepts, explain, param, sql)."""
    text = QUERIES_SQL.read_text()
    blocks = re.split(r"(?m)^-- id:\s*", text)[1:]
    queries = []
    for block in blocks:
        lines = block.splitlines()
        q = {"id": lines[0].strip(), "title": "", "concepts": "", "explain": "", "param": None}
        sql_lines = []
        for line in lines[1:]:
            m = re.match(r"-- (title|concepts|explain|param):\s*(.*)", line)
            if m:
                q[m.group(1)] = m.group(2).strip()
            elif not line.startswith("--"):
                sql_lines.append(line)
        q["sql"] = "\n".join(sql_lines).strip()
        if q["param"]:
            name, default = q["param"].split("=")
            q["param"] = {"name": name.strip(), "default": float(default)}
        queries.append(q)
    return queries


def run_named_query(query_id, param_value=None):
    """Execute one predefined query. Returns columns, rows, row count and execution time in ms."""
    found = next((q for q in load_queries() if q["id"] == query_id), None)
    if found is None:
        raise KeyError(query_id)
    params = {}
    if found["param"]:
        value = found["param"]["default"] if param_value in (None, "") else param_value
        try:
            params[found["param"]["name"]] = float(value)
        except (TypeError, ValueError):
            raise FilterError("Budget must be a number.")
        if params[found["param"]["name"]] <= 0:
            raise FilterError("Budget must be greater than zero.")
    conn = get_conn()
    try:
        conn.execute("PRAGMA query_only = ON")
        start = time.perf_counter()
        cur = conn.execute(found["sql"], params)
        rows = cur.fetchall()
        elapsed = (time.perf_counter() - start) * 1000
        columns = [d[0] for d in cur.description]
        return {**found, "columns": columns, "rows": [list(r) for r in rows],
                "row_count": len(rows), "execution_ms": round(elapsed, 3), "params": params}
    finally:
        conn.close()


def schema_info():
    """Column details for every table (PRAGMA table_info) plus row counts."""
    conn = get_conn()
    try:
        info = {}
        for table in ("listings", "listings_encoded"):
            cols = conn.execute(f"PRAGMA table_info({table})").fetchall()
            info[table] = {
                "rows": conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0],
                "columns": [{"name": c["name"], "type": c["type"], "primary_key": bool(c["pk"]),
                             "not_null": bool(c["notnull"])} for c in cols],
            }
        return info
    finally:
        conn.close()


if __name__ == "__main__":
    n = build_database()
    print(f"Database created: {DB_PATH.relative_to(BASE)}  ({n} listings)")
