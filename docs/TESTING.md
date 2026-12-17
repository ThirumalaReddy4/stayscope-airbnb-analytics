# StayScope – Testing

Two things are kept apart on purpose:

* **Expected result** = what the feature should do.
* **Verified result** = what was actually observed when the test was run (17 December 2026, Python 3.12, Chromium 159 headless with software WebGL, on the build machine). Anything not run is marked **Not verified**.

## 1. How to run

```bash
pip install -r requirements.txt
python -m pytest -q                       # everything (about 1 minute)
python -m pytest -q tests/test_pipeline.py tests/test_api.py   # no browser needed
pip install playwright && playwright install chromium         # only for tests/test_ui.py
python -m pytest -q tests/test_ui.py
```
Browser tests are skipped automatically if Playwright or Chromium is missing.

**Verified result of the full run: `44 passed`** (35 in `test_pipeline.py` + `test_api.py`, 9 in `test_ui.py`).

## 2. Test matrix

| # | Functionality | Test (file::name) | Expected result | Verified |
|---|---|---|---|---|
| 1 | Dataset loading | `test_pipeline::test_raw_dataset_loads` | 500 rows × 90 columns, key columns exist | Passed |
| 2 | Data preprocessing | `test_preprocessing_output` | 467 rows; unique IDs; price > 0; availability 0–365; outliers flagged not deleted; one-hot columns sum to 1 | Passed |
| 3 | Database creation | `test_database_created_and_matches_csv`, `test_database_is_read_only` | `listings` + `listings_encoded` have 467 rows; writes are rejected | Passed |
| 4 | SQL query execution | `test_all_sql_queries_run_and_match_pandas` | all 12 queries return rows; results equal Pandas calculations; budget query respects the budget | Passed |
| 5 | SQL / filter safety | `test_filter_builder_is_parameterised`, `test_budget_parameter_is_validated`, `test_search_is_injection_safe` | injection text is treated as data; invalid values rejected | Passed |
| 6 | API responses | `test_api::test_health … test_preprocessing_summary` | each endpoint returns correct JSON matching the dataset | Passed |
| 7 | Dashboard filters (API) | `test_filters_change_results` | counts equal the same filter applied in Pandas | Passed |
| 8 | Dashboard filters (browser) | `test_ui::test_dashboard_kpis_charts_and_filters` | choosing *Private room* changes KPI 467 → 134; Reset restores 467; min > max shows an error; impossible price shows the empty state | Passed |
| 9 | Empty and invalid input | `test_empty_filter_result_is_graceful`, `test_invalid_input_returns_400_or_404`, `test_unknown_endpoint_json_404` | empty results are handled; bad input gives JSON `400`; unknown route gives JSON `404` | Passed |
| 10 | Chart rendering | `test_charts_render_png`, `test_chart_expand_and_download_link` | 8 valid PNGs; filtered chart differs from unfiltered; download header; 8 images appear in the page; expand opens the lightbox | Passed |
| 11 | Search and sorting | `test_listings_pagination_search_sort`, `test_ui::test_listings_search_sort_pagination_export` | sorted ascending; page 2 shows rows 16–30; empty search shows "No listings found" | Passed |
| 12 | CSV export | `test_csv_export`, UI export test | file downloads; row count equals the filtered count; sorted | Passed |
| 13 | SQL page | `test_ui::test_sql_terminal_runs_real_queries` | query runs, shows rows + milliseconds + insight; results export | Passed |
| 14 | 3D pipeline | `test_ui::test_pipeline_hover_shows_real_stats` | hover shows stage text with real numbers (e.g. 33 listings removed); 14+ connector paths | Passed |
| 15 | 3D location explorer | `test_ui::test_location_explorer_renders_3d` | canvas visible, mode switch and zoom work, no JavaScript errors | Passed (software WebGL) |
| 16 | WebGL fallback | `test_ui::test_webgl_fallback` | with WebGL disabled the Matplotlib map is shown | Passed |
| 17 | Responsive layout | `test_ui::test_mobile_layout_has_no_horizontal_scroll` | no sideways scrolling at 390 px width on 5 pages | Passed |
| 18 | Theme + reduced motion | `test_ui::test_theme_toggle_and_reduced_motion` | light/dark toggle works; page works with reduced motion | Passed |
| 19 | Production server | manual: `gunicorn -c gunicorn.conf.py app:app` then `curl /api/health` | `{"status":"ok","listings":467,…}` | Passed (local) |
| 20 | Real-device mobile / tablet look | manual | layout is comfortable on a real phone | **Not verified** (only emulated at 390 px; check on your own phone) |
| 21 | Real GPU performance | manual | smooth 3D on a laptop | **Not verified** (tested with software WebGL only) |
| 22 | Render deployment | manual | site opens at the Render URL | **Not verified** – not deployed |

## 3. Testing the API with Postman

1. Start the app: `python app.py`.
2. In Postman: **Import** → `docs/StayScope.postman_collection.json`.
3. The collection variable `baseUrl` is `http://127.0.0.1:5000` (change it to your Render URL after deployment).
4. Run the collection (**Run** button). Each request has small tests (status code, JSON fields).

Expected results for the included dataset (467 listings):

| Request | Expected |
|---|---|
| `GET /api/health` | 200, `status = ok`, `listings = 467` |
| `GET /api/summary` | 200, `total_listings = 467`, `highest_price = 11680`, `lowest_price = 29.8` |
| `GET /api/summary?room_type=Private room` | 200, `total_listings = 134` |
| `GET /api/listings?page=2&per_page=10&sort=price&order=asc` | 200, 10 items sorted by price ascending |
| `GET /api/listings?q=zzzz` | 200, `items = []`, `empty = true` |
| `GET /api/summary?min_price=abc` | 400 with an `error` message |
| `GET /api/sql-insights?id=q9&budget=60` | 200, every row has price below 60 |
| `GET /api/charts?names=heatmap` | 200, one chart with a `data:image/png;base64,…` image |
| `GET /api/export?room_type=Shared room` | 200, CSV with one data row |

## 4. Manual checklist for the viva demo

* Home: globe rotates, counters count up, *Explore Analytics* opens the dashboard.
* Dashboard: change *Room type* → KPIs and charts update; *Reset filters* restores them.
* Location Explorer: drag, scroll-zoom, hover a bar and a dot.
* Listings: search "ward", click *Price* header, go to page 2, *Export CSV*.
* SQL: click *Q5*, show the timing and the insight, *Copy SQL*.
* Toggle light/dark mode and collapse the sidebar.
