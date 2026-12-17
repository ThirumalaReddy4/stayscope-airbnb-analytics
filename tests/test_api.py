"""Tests for every Flask API endpoint, filters, search, sorting, pagination, charts and CSV export."""
import base64
import csv
import io

import pandas as pd
import pytest

import preprocessing

DF = pd.read_csv(preprocessing.CLEAN_CSV)
PAGES = ["/", "/dashboard", "/location", "/rooms", "/listings", "/preprocessing", "/sql", "/about"]


@pytest.mark.parametrize("path", PAGES)
def test_pages_render(client, path):
    r = client.get(path)
    assert r.status_code == 200 and b"StayScope" in r.data


def test_health(client):
    j = client.get("/api/health").get_json()
    assert j["status"] == "ok" and j["listings"] == len(DF) and j["endpoints"] >= 11


def test_summary_matches_dataset(client):
    j = client.get("/api/summary").get_json()
    assert j["total_listings"] == len(DF)
    assert j["highest_price"] == DF["price"].max() and j["lowest_price"] == DF["price"].min()
    assert j["avg_price"] == pytest.approx(DF["price_capped"].mean(), abs=0.01)
    assert j["total_reviews"] == DF["number_of_reviews"].sum()


def test_filters_change_results(client):
    base = client.get("/api/summary").get_json()["total_listings"]
    room = client.get("/api/summary?room_type=Private room").get_json()["total_listings"]
    assert room == (DF["room_type"] == "Private room").sum() < base
    both = client.get("/api/summary?room_type=Private room&min_price=50&max_price=100").get_json()["total_listings"]
    assert both == ((DF["room_type"] == "Private room") & DF["price"].between(50, 100)).sum()
    rev = client.get("/api/summary?min_reviews=100").get_json()["total_listings"]
    assert rev == (DF["number_of_reviews"] >= 100).sum()
    av = client.get("/api/summary?min_availability=300&max_availability=365").get_json()["total_listings"]
    assert av == DF["availability_365"].between(300, 365).sum()


def test_empty_filter_result_is_graceful(client):
    j = client.get("/api/summary?min_price=99999").get_json()
    assert j["total_listings"] == 0 and j["empty"] is True
    assert client.get("/api/listings?min_price=99999").get_json()["items"] == []
    assert client.get("/api/price-analysis?min_price=99999").status_code == 200
    r = client.get("/api/charts?names=heatmap,geo_scatter&min_price=99999")
    assert r.status_code == 200 and len(r.get_json()["charts"]) == 2


@pytest.mark.parametrize("url", ["/api/summary?min_price=abc", "/api/summary?min_price=100&max_price=10",
                                 "/api/listings?page=x", "/api/listings?sort=password", "/api/charts?names=nope",
                                 "/api/sql-insights?id=q1&budget=1", "/api/export?sort=1;DROP"])
def test_invalid_input_returns_400_or_404(client, url):
    r = client.get(url)
    if url.startswith("/api/sql-insights"):
        assert r.status_code == 200  # q1 ignores the budget
    else:
        assert r.status_code == 400 and "error" in r.get_json()


def test_unknown_endpoint_json_404(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and r.get_json()["error"]


def test_listings_pagination_search_sort(client):
    j = client.get("/api/listings?per_page=10&page=2&sort=price&order=asc").get_json()
    assert len(j["items"]) == 10 and j["page"] == 2 and j["total"] == len(DF)
    prices = [i["price"] for i in j["items"]]
    assert prices == sorted(prices)
    assert prices[0] >= DF["price"].sort_values().iloc[9] - 0.01
    s = client.get("/api/listings?q=third ward&per_page=100").get_json()
    assert s["total"] > 0 and all("Third Ward" in i["neighbourhood"] or "third ward" in i["property_name"].lower()
                                  or "third ward" in i["host_name"].lower() or "third ward" in i["property_type"].lower() for i in s["items"])
    assert client.get("/api/listings?q=zzzzqqq").get_json()["empty"] is True
    assert client.get("/api/listings?per_page=15&page=9999").get_json()["page"] >= 1
    assert isinstance(j["items"][0]["listing_id"], str)  # big IDs sent as text for JavaScript


def test_search_is_injection_safe(client):
    r = client.get("/api/listings?q=' OR 1=1 --")
    assert r.status_code == 200 and r.get_json()["total"] == 0


def test_aggregate_endpoints(client):
    rt = client.get("/api/room-types").get_json()
    assert sum(r["listings"] for r in rt["room_types"]) == len(DF)
    assert {r["room_type"] for r in rt["room_types"]} == set(DF["room_type"])
    assert len(rt["property_types"]) == DF["property_type"].nunique()
    nb = client.get("/api/neighbourhoods").get_json()
    assert sum(r["listings"] for r in nb["neighbourhoods"]) == len(DF)
    assert len(nb["most_expensive"]) == 5 and nb["most_expensive"][0]["avg_price"] >= nb["most_expensive"][-1]["avg_price"]
    assert nb["most_affordable"][0]["avg_price"] <= nb["most_affordable"][-1]["avg_price"]
    pa = client.get("/api/price-analysis").get_json()
    assert sum(h["count"] for h in pa["histogram"]) == len(DF) and len(pa["expensive"]) == 5
    av = client.get("/api/availability").get_json()
    assert sum(r["listings"] for r in av["by_room_type"]) == len(DF)
    geo = client.get("/api/geo").get_json()
    assert geo["count"] == len(DF) and abs(geo["points"][0]["lat"] - 42.66) < 0.1   # real coordinates, full precision
    assert len(str(geo["points"][0]["lat"]).split(".")[1]) > 3


def test_filter_options(client):
    j = client.get("/api/filters").get_json()
    assert set(j["room_type"]) == set(DF["room_type"]) and len(j["neighbourhood"]) == DF["neighbourhood"].nunique()


def test_sql_endpoint(client):
    lst = client.get("/api/sql-insights").get_json()
    assert lst["count"] >= 10
    for q in lst["queries"]:
        r = client.get(f"/api/sql-insights?id={q['id']}").get_json()
        assert r["row_count"] > 0 and r["insight"] and "execution_ms" in r
    assert client.get("/api/sql-insights?id=q99").status_code == 404
    r = client.get("/api/sql-insights?id=q9&budget=50").get_json()
    assert all(row[3] < 50 for row in r["rows"])
    assert client.get("/api/schema").get_json()["tables"]["listings"]["rows"] == len(DF)


def test_preprocessing_summary(client):
    j = client.get("/api/preprocessing-summary").get_json()
    assert j["raw_records"] == 500 and j["cleaned_records"] == len(DF) == j["database_rows"]
    assert j["outliers_handled"] > 0 and len(j["steps"]) >= 8


def test_charts_render_png(client):
    j = client.get("/api/charts").get_json()
    assert len(j["charts"]) == 8
    for c in j["charts"]:
        raw = base64.b64decode(c["image"].split(",")[1])
        assert raw[:8] == b"\x89PNG\r\n\x1a\n" and len(raw) > 5000
    filtered = client.get("/api/charts?names=avg_price_room&room_type=Private room").get_json()["charts"][0]["image"]
    assert filtered != client.get("/api/charts?names=avg_price_room").get_json()["charts"][0]["image"]
    d = client.get("/api/chart/price_hist.png?download=1")
    assert d.mimetype == "image/png" and "attachment" in d.headers["Content-Disposition"]


def test_csv_export(client):
    r = client.get("/api/export?room_type=Shared room")
    assert r.mimetype == "text/csv" and "attachment" in r.headers["Content-Disposition"]
    rows = list(csv.DictReader(io.StringIO(r.get_data(as_text=True))))
    assert len(rows) == (DF["room_type"] == "Shared room").sum() == int(r.headers["X-Row-Count"])
    full = list(csv.DictReader(io.StringIO(client.get("/api/export?q=ward&sort=price&order=desc").get_data(as_text=True))))
    prices = [float(x["price"]) for x in full]
    assert prices == sorted(prices, reverse=True)
