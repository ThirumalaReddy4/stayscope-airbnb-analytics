"""
app.py  -  StayScope Flask backend
==================================
Pages:  /  /dashboard  /location  /rooms  /listings  /preprocessing  /sql  /about
API:    /api/health  /api/filters  /api/summary  /api/listings  /api/room-types  /api/neighbourhoods
        /api/price-analysis  /api/availability  /api/geo  /api/charts  /api/chart/<name>.png
        /api/sql-insights  /api/schema  /api/preprocessing-summary  /api/export

Every API reads real rows from SQLite (database/airbnb.db) with parameterised queries.
Run locally:  python app.py        Production:  gunicorn app:app
"""
import base64
import csv
import io
import json
import math
import os
import time
from datetime import datetime, timezone

import numpy as np
from flask import Flask, Response, jsonify, render_template, request

import database
import visualizations
from database import FilterError

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False
START = time.time()

# Placeholders: replace with the real team details.
TEAM = [
    {
        "name": "Jayadeep",
        "role": "Data Collection & Preprocessing",
        "reg": ""
    },
    {
        "name": "Suhaas",
        "role": "Database & SQL Analysis",
        "reg": ""
    },
    {
        "name": "Charani Bhai",
        "role": "Frontend & Data Visualization",
        "reg": ""
    },
    {
        "name": "Thirumala Reddy",
        "role": "Backend & Deployment",
        "reg": ""
    }
]
NAV = [
    ("home", "/", "Home", "house"), ("dashboard", "/dashboard", "Dashboard", "layout-dashboard"),
    ("location", "/location", "Location Explorer", "map-pin"), ("rooms", "/rooms", "Rooms & Properties", "building-2"),
    ("listings", "/listings", "Explore Listings", "table-2"), ("preprocessing", "/preprocessing", "Data Pipeline", "workflow"),
    ("sql", "/sql", "SQL Intelligence", "terminal"), ("about", "/about", "About Project", "info"),
]


# ------------------------------------------------------------------ helpers
def clean(obj):
    """Replace NaN/inf with None so JSON stays valid; convert numpy types."""
    if isinstance(obj, dict):
        # big Airbnb IDs exceed JavaScript's safe integer range, so they are sent as text
        return {k: (str(v) if k in ("listing_id", "id", "host_id") and isinstance(v, int) else clean(v))
                for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        return None if (math.isnan(obj) or math.isinf(obj)) else round(float(obj), 6)
    return obj


def ok(payload, **extra):
    return jsonify(clean({**payload, **extra}))


def fail(message, code=400):
    return jsonify({"error": message, "status": code}), code


def filter_args():
    """Only the known filter names are passed on, everything else is ignored."""
    names = database.TEXT_FILTERS + list(database.NUM_FILTERS)
    return {k: request.args.get(k, "") for k in names if request.args.get(k, "") != ""}


def where_clause(search=None):
    return database.build_where(filter_args(), search)


def summary_meta():
    path = database.BASE / "data" / "preprocessing_summary.json"
    return json.loads(path.read_text()) if path.exists() else {}


@app.errorhandler(FilterError)
def handle_filter_error(e):
    return fail(str(e), 400)


@app.errorhandler(404)
def not_found(e):
    if request.path.startswith("/api/"):
        return fail("Endpoint not found.", 404)
    return render_template("404.html", nav=NAV, active="", team=TEAM), 404


@app.errorhandler(500)
def server_error(e):
    if request.path.startswith("/api/"):
        return fail("Internal server error.", 500)
    return "Something went wrong on the server.", 500


# ------------------------------------------------------------------ pages
def page(template, active, **ctx):
    meta = summary_meta()
    return render_template(template, nav=NAV, active=active, team=TEAM, meta=meta, **ctx)


@app.route("/")
def home():
    return page("index.html", "home")


@app.route("/dashboard")
def dashboard():
    return page("dashboard.html", "dashboard", filters=True)


@app.route("/location")
def location():
    return page("location.html", "location", filters=True)


@app.route("/rooms")
def rooms():
    return page("rooms.html", "rooms", filters=True)


@app.route("/listings")
def listings_page():
    return page("listings.html", "listings", filters=True)


@app.route("/preprocessing")
def preprocessing_page():
    return page("preprocessing.html", "preprocessing")


@app.route("/sql")
def sql_page():
    return page("sql.html", "sql")


@app.route("/about")
def about():
    return page("about.html", "about")


# ------------------------------------------------------------------ API
@app.route("/api/health")
def health():
    try:
        n = database.query("SELECT COUNT(*) AS n FROM listings")[0]["n"]
        return ok({"status": "ok", "database": "connected", "listings": n,
                   "endpoints": len([r for r in app.url_map.iter_rules() if r.rule.startswith("/api/")]),
                   "charts": len(visualizations.CHARTS), "queries": len(database.load_queries()),
                   "uptime_seconds": round(time.time() - START, 1),
                   "time": datetime.now(timezone.utc).isoformat()})
    except Exception as exc:  # database missing or damaged
        return fail(f"Database error: {exc}", 500)


@app.route("/api/filters")
def filters():
    rows = database.query("SELECT neighbourhood_group AS g, neighbourhood AS n, room_type AS r, property_type AS p, "
                          "price, availability_365 AS a, number_of_reviews AS v FROM listings")
    uniq = lambda key: sorted({r[key] for r in rows})
    by_group = {}
    for r in rows:
        by_group.setdefault(r["g"], set()).add(r["n"])
    return ok({
        "neighbourhood_group": uniq("g"),
        "neighbourhood": uniq("n"),
        "combos": [dict(zip(("neighbourhood_group", "neighbourhood", "room_type", "property_type"), c))
                   for c in sorted({(r["g"], r["n"], r["r"], r["p"]) for r in rows})],
        "neighbourhoods_by_group": {k: sorted(v) for k, v in by_group.items()},
        "room_type": uniq("r"),
        "property_type": uniq("p"),
        "price": {"min": min(r["price"] for r in rows), "max": max(r["price"] for r in rows)},
        "availability": {"min": min(r["a"] for r in rows), "max": max(r["a"] for r in rows)},
        "reviews": {"min": min(r["v"] for r in rows), "max": max(r["v"] for r in rows)},
        "neighbourhood_group_note": "The source dataset has no neighbourhood groups, so every listing is 'Not provided'."
        if uniq("g") == ["Not provided"] else "",
    })


@app.route("/api/summary")
def summary():
    where, params = where_clause()
    row = database.query(
        f"""SELECT COUNT(*) AS total_listings, ROUND(AVG(price_capped),2) AS avg_price, MAX(price) AS highest_price,
                   MIN(price) AS lowest_price, ROUND(AVG(availability_365),1) AS avg_availability,
                   COALESCE(SUM(number_of_reviews),0) AS total_reviews, ROUND(AVG(review_scores_rating),2) AS avg_rating,
                   COALESCE(SUM(is_price_outlier),0) AS price_outliers, COUNT(DISTINCT neighbourhood) AS neighbourhoods,
                   COUNT(DISTINCT host_id) AS hosts
            FROM listings {where}""", params)[0]
    prices = [r["price"] for r in database.query(f"SELECT price FROM listings {where}", params)]
    row["median_price"] = float(np.median(prices)) if prices else None
    row["highest_is_outlier"] = bool(prices) and bool(database.query(
        f"SELECT is_price_outlier AS o FROM listings {where} ORDER BY price DESC LIMIT 1", params)[0]["o"])
    return ok(row, empty=row["total_listings"] == 0)


@app.route("/api/listings")
def listings():
    where, params = where_clause(request.args.get("q", ""))
    try:
        page_no = max(int(request.args.get("page", 1)), 1)
        per_page = min(max(int(request.args.get("per_page", 15)), 1), 100)
    except ValueError:
        return fail("page and per_page must be whole numbers.")
    sortable = {"listing_id", "property_name", "host_name", "neighbourhood", "room_type", "property_type", "price",
                "minimum_nights", "number_of_reviews", "reviews_per_month", "availability_365", "price_category"}
    sort = request.args.get("sort", "number_of_reviews")
    if sort not in sortable:
        return fail(f"Cannot sort by '{sort}'.")
    order = "ASC" if request.args.get("order", "desc").lower() == "asc" else "DESC"
    total = database.query(f"SELECT COUNT(*) AS n FROM listings {where}", params)[0]["n"]
    pages = max(math.ceil(total / per_page), 1)
    page_no = min(page_no, pages)
    items = database.query(
        f"""SELECT listing_id, property_name, host_name, neighbourhood, room_type, property_type, price,
                   minimum_nights, number_of_reviews, reviews_per_month, availability_365, price_category,
                   is_price_outlier, latitude, longitude
            FROM listings {where} ORDER BY {sort} {order}, listing_id ASC LIMIT ? OFFSET ?""",
        params + [per_page, (page_no - 1) * per_page])
    return ok({"items": items, "total": total, "page": page_no, "pages": pages, "per_page": per_page,
               "sort": sort, "order": order.lower()}, empty=total == 0)


@app.route("/api/room-types")
def room_types():
    where, params = where_clause()
    total = database.query(f"SELECT COUNT(*) AS n FROM listings {where}", params)[0]["n"]
    rooms_ = database.query(
        f"""SELECT room_type, COUNT(*) AS listings, ROUND(AVG(price_capped),2) AS avg_price, MIN(price) AS min_price,
                   MAX(price) AS max_price, ROUND(AVG(availability_365),1) AS avg_availability,
                   ROUND(AVG(number_of_reviews),1) AS avg_reviews
            FROM listings {where} GROUP BY room_type ORDER BY listings DESC""", params)
    props = database.query(
        f"""SELECT property_type, COUNT(*) AS listings, ROUND(AVG(price_capped),2) AS avg_price,
                   ROUND(AVG(availability_365),1) AS avg_availability
            FROM listings {where} GROUP BY property_type ORDER BY listings DESC""", params)
    for r in rooms_ + props:
        r["share_percent"] = round(100 * r["listings"] / total, 1) if total else 0
    return ok({"total": total, "room_types": rooms_, "property_types": props}, empty=total == 0)


@app.route("/api/neighbourhoods")
def neighbourhoods():
    where, params = where_clause()
    rows = database.query(
        f"""SELECT neighbourhood, COUNT(*) AS listings, ROUND(AVG(price_capped),2) AS avg_price, MIN(price) AS min_price,
                   MAX(price) AS max_price, ROUND(AVG(availability_365),1) AS avg_availability,
                   ROUND(AVG(latitude),5) AS lat, ROUND(AVG(longitude),5) AS lon
            FROM listings {where} GROUP BY neighbourhood ORDER BY listings DESC""", params)
    ranked = [r for r in rows if r["listings"] >= 5]
    return ok({"neighbourhoods": rows,
               "most_expensive": sorted(ranked, key=lambda r: -r["avg_price"])[:5],
               "most_affordable": sorted(ranked, key=lambda r: r["avg_price"])[:5],
               "note": "Rankings use wards with at least 5 listings."}, empty=not rows)


@app.route("/api/price-analysis")
def price_analysis():
    where, params = where_clause()
    prices = np.array([r["p"] for r in database.query(f"SELECT price_capped AS p FROM listings {where}", params)])
    if prices.size == 0:
        return ok({"stats": {}, "histogram": [], "categories": [], "expensive": [], "affordable": []}, empty=True)
    counts, edges = np.histogram(prices, bins=20)
    hist = [{"from": float(edges[i]), "to": float(edges[i + 1]), "count": int(counts[i])} for i in range(len(counts))]
    cols = "listing_id, property_name, neighbourhood, room_type, price, number_of_reviews"
    return ok({
        "stats": {"mean": prices.mean(), "median": np.median(prices), "std": prices.std(),
                  "q1": np.percentile(prices, 25), "q3": np.percentile(prices, 75), "count": int(prices.size)},
        "histogram": hist,
        "categories": database.query(
            f"""SELECT price_category, COUNT(*) AS listings, MIN(price) AS lowest, MAX(price) AS highest
                FROM listings {where} GROUP BY price_category ORDER BY lowest""", params),
        "expensive": database.query(f"SELECT {cols} FROM listings {where} ORDER BY price DESC LIMIT 5", params),
        "affordable": database.query(f"SELECT {cols} FROM listings {where} ORDER BY price ASC LIMIT 5", params),
    })


@app.route("/api/availability")
def availability():
    where, params = where_clause()
    return ok({
        "by_room_type": database.query(
            f"""SELECT room_type, COUNT(*) AS listings, ROUND(AVG(availability_365),1) AS avg_days,
                       MIN(availability_365) AS min_days, MAX(availability_365) AS max_days
                FROM listings {where} GROUP BY room_type ORDER BY avg_days DESC""", params),
        "by_category": database.query(
            f"""SELECT availability_category, COUNT(*) AS listings, ROUND(AVG(price_capped),2) AS avg_price
                FROM listings {where} GROUP BY availability_category ORDER BY MIN(availability_365)""", params),
    })


@app.route("/api/geo")
def geo():
    where, params = where_clause()
    pts = database.query(
        f"""SELECT listing_id AS id, property_name AS name, neighbourhood, room_type, price, price_capped,
                   price_category, availability_365 AS availability, latitude AS lat, longitude AS lon
            FROM listings {where}""", params)
    return ok({"points": pts, "count": len(pts)}, empty=not pts)


@app.route("/api/charts")
def charts():
    names = [n for n in request.args.get("names", "").split(",") if n] or visualizations.REQUIRED
    unknown = [n for n in names if n not in visualizations.CHARTS]
    if unknown:
        return fail(f"Unknown chart(s): {', '.join(unknown)}. Valid: {', '.join(visualizations.CHARTS)}")
    out = []
    for n in names:
        png = visualizations.render_png(n, filter_args())
        out.append({"id": n, "title": visualizations.CHARTS[n][0], "type": visualizations.CHARTS[n][1],
                    "image": "data:image/png;base64," + base64.b64encode(png).decode()})
    return jsonify({"charts": out, "filters": filter_args()})


@app.route("/api/chart/<name>.png")
def chart_png(name):
    if name not in visualizations.CHARTS:
        return fail("Unknown chart.", 404)
    resp = Response(visualizations.render_png(name, filter_args()), mimetype="image/png")
    if request.args.get("download"):
        resp.headers["Content-Disposition"] = f"attachment; filename=stayscope_{name}.png"
    return resp


def make_insight(qid, rows, params):
    """Plain-English finding written from the REAL query result (nothing is hard-coded)."""
    if not rows:
        return "The query returned no rows."
    r = rows
    money = lambda v: f"${v:,.2f}"
    if qid == "q1":
        return f"The cleaned database contains {r[0][0]} Airbnb listings."
    if qid == "q2":
        return (f"The capped average nightly price is {money(r[0][0])}. Prices range from {money(r[0][1])} to {money(r[0][2])}, "
                "so the maximum is far above the typical price and was flagged as an IQR outlier.")
    if qid == "q3":
        top, low = max(r, key=lambda x: x[2]), min(r, key=lambda x: x[2])
        note = " (only a handful of listings, so treat it with care)" if top[1] < 5 else ""
        return f"{top[0]} has the highest average price ({money(top[2])}){note}, while {low[0]} has the lowest ({money(low[2])})."
    if qid == "q4":
        return f"{r[0][0]} has the most listings ({r[0][1]}), and {r[-1][0]} has the fewest ({r[-1][1]}) among {len(r)} wards."
    if qid == "q5":
        return f"{r[0][0]} is the most expensive ward with an average of {money(r[0][2])} per night, based on {r[0][1]} listings."
    if qid == "q6":
        return f"{r[0][0]} is the most affordable ward with an average of {money(r[0][2])} per night, based on {r[0][1]} listings."
    if qid == "q7":
        return f"{r[0][0]} listings are open the most, with {r[0][1]} days per year on average; {r[-1][0]} averages {r[-1][1]} days."
    if qid == "q8":
        return f"'{r[0][0]}' in {r[0][1]} is the most reviewed listing with {r[0][4]} reviews at {money(r[0][3])} per night."
    if qid == "q9":
        return f"The query found listings below ${params.get('budget', 0):,.0f}. The first shown is '{r[0][0]}' at {money(r[0][3])} per night in {r[0][1]}."
    if qid == "q10":
        return f"'{r[0][0]}' is the most common property type ({r[0][1]} listings). {len(r)} different property types exist in the data."
    if qid == "q11":
        return "Listings are split into four price bands: " + ", ".join(f"{x[0]} ({x[1]})" for x in r) + "."
    if qid == "q12":
        return f"{r[0][0]} manages {r[0][1]} listings, the most of any host with an average price of {money(r[0][2])}."
    return ""


@app.route("/api/sql-insights")
def sql_insights():
    qid = request.args.get("id")
    if not qid:
        listing = [{k: q[k] for k in ("id", "title", "concepts", "explain", "param", "sql")} for q in database.load_queries()]
        return ok({"queries": listing, "count": len(listing)})
    try:
        result = database.run_named_query(qid, request.args.get("budget"))
    except KeyError:
        return fail(f"Unknown query id '{qid}'.", 404)
    result["insight"] = make_insight(qid, result["rows"], result["params"])
    return ok(result)


@app.route("/api/schema")
def schema():
    return ok({"tables": database.schema_info(), "schema_sql": (database.SCHEMA_SQL).read_text()})


@app.route("/api/preprocessing-summary")
def preprocessing_summary():
    meta = summary_meta()
    if not meta:
        return fail("Run preprocessing.py first.", 404)
    meta["database_rows"] = database.query("SELECT COUNT(*) AS n FROM listings")[0]["n"]
    stats = database.query("SELECT COUNT(DISTINCT neighbourhood) AS wards, COUNT(DISTINCT property_type) AS ptypes, "
                           "COUNT(DISTINCT host_id) AS hosts FROM listings")[0]
    meta["database_stats"] = stats
    return ok(meta)


EXPORT_COLUMNS = ["listing_id", "property_name", "host_id", "host_name", "neighbourhood_group", "neighbourhood",
                  "latitude", "longitude", "property_type", "room_type", "price", "minimum_nights", "number_of_reviews",
                  "reviews_per_month", "availability_365", "price_category", "availability_category"]


def safe_cell(v):
    """Prevent spreadsheet formula injection in exported text."""
    return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v


@app.route("/api/export")
def export():
    where, params = where_clause(request.args.get("q", ""))
    sort = request.args.get("sort", "listing_id")
    if sort not in EXPORT_COLUMNS:
        return fail(f"Cannot sort by '{sort}'.")
    order = "ASC" if request.args.get("order", "asc").lower() == "asc" else "DESC"
    rows = database.query(f"SELECT {','.join(EXPORT_COLUMNS)} FROM listings {where} ORDER BY {sort} {order}", params)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(EXPORT_COLUMNS)
    for r in rows:
        writer.writerow([safe_cell(r[c]) for c in EXPORT_COLUMNS])
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    return Response(buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=stayscope_listings_{stamp}.csv",
                             "X-Row-Count": str(len(rows))})


if __name__ == "__main__":
    database.ensure_database()
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=os.environ.get("FLASK_DEBUG") == "1")
