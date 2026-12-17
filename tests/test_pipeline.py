"""Tests for dataset loading, preprocessing, database creation and SQL (steps 1-4 of the pipeline)."""
import json
import sqlite3

import pandas as pd
import pytest

import database
import preprocessing


def test_raw_dataset_loads():
    raw = pd.read_csv(preprocessing.RAW_CSV)
    assert raw.shape == (500, 90)
    for col in ["id", "price", "latitude", "longitude", "room_type", "property_type", "availability_365"]:
        assert col in raw.columns


def test_preprocessing_output():
    s = preprocessing.run()
    df = pd.read_csv(preprocessing.CLEAN_CSV)
    assert len(df) == s["cleaned_records"] == s["raw_records"] - s["duplicates_removed"] - s["price_rows_removed"]
    assert df["listing_id"].is_unique
    assert df["price"].gt(0).all() and df["price"].notna().all()
    assert df["availability_365"].between(0, 365).all()
    assert df["minimum_nights"].ge(1).all()
    assert df["reviews_per_month"].notna().all()
    assert df["neighbourhood"].str.istitle().all()           # inconsistent capitals fixed
    assert df["property_name"].notna().all()
    # outliers are flagged and capped, never deleted
    fence = s["price_iqr"]["upper_fence"]
    assert df["price_capped"].max() <= fence + 0.01
    assert df["price"].max() > fence and df["is_price_outlier"].sum() == s["price_outliers"]
    # encoding present, original categories preserved
    assert {"room_type", "property_type"} <= set(df.columns)
    assert any(c.startswith("rt_") for c in df.columns) and set(df.filter(like="rt_").stack().unique()) <= {0, 1}
    # one-hot columns sum to exactly 1 per row
    assert (df.filter(like="rt_").sum(axis=1) == 1).all()
    json.loads(preprocessing.SUMMARY_JSON.read_text())


def test_database_created_and_matches_csv():
    n = database.build_database()
    df = pd.read_csv(preprocessing.CLEAN_CSV)
    assert n == len(df)
    conn = sqlite3.connect(database.DB_PATH)
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"listings", "listings_encoded"} <= tables
    assert conn.execute("SELECT COUNT(*) FROM listings_encoded").fetchone()[0] == n
    conn.close()


def test_database_is_read_only():
    conn = database.get_conn()
    with pytest.raises(sqlite3.OperationalError):
        conn.execute("DELETE FROM listings")
    conn.close()


def test_all_sql_queries_run_and_match_pandas():
    df = pd.read_csv(preprocessing.CLEAN_CSV)
    queries = database.load_queries()
    assert len(queries) >= 10
    for q in queries:
        r = database.run_named_query(q["id"])
        assert r["row_count"] > 0 and r["execution_ms"] >= 0
    assert database.run_named_query("q1")["rows"][0][0] == len(df)
    assert database.run_named_query("q2")["rows"][0][0] == pytest.approx(df["price_capped"].mean(), abs=0.01)
    q3 = {r[0]: r[2] for r in database.run_named_query("q3")["rows"]}
    expected = df.groupby("room_type")["price_capped"].mean().round(2).to_dict()
    assert q3 == pytest.approx(expected, abs=0.01)
    q9 = database.run_named_query("q9", 60)
    assert all(row[3] < 60 for row in q9["rows"])


def test_budget_parameter_is_validated():
    with pytest.raises(database.FilterError):
        database.run_named_query("q9", "abc")
    with pytest.raises(database.FilterError):
        database.run_named_query("q9", -5)


def test_filter_builder_is_parameterised():
    where, params = database.build_where({"room_type": "Private room'; DROP TABLE listings;--", "min_price": "50"})
    assert "DROP" not in where and "?" in where
    assert params[0].startswith("Private room")
    with pytest.raises(database.FilterError):
        database.build_where({"min_price": "100", "max_price": "50"})
    with pytest.raises(database.FilterError):
        database.build_where({"min_availability": "400"})
