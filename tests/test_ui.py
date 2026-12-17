"""Browser tests (Playwright + Chromium). Skipped automatically if Playwright is not installed.
Install:  pip install playwright && playwright install chromium"""
import threading

import pytest

pw = pytest.importorskip("playwright.sync_api")
from werkzeug.serving import make_server

from app import app as flask_app

ARGS = ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]


@pytest.fixture(scope="module")
def base_url():
    server = make_server("127.0.0.1", 5077, flask_app, threaded=True)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    yield "http://127.0.0.1:5077"
    server.shutdown()


@pytest.fixture(scope="module")
def browser():
    with pw.sync_playwright() as p:
        try:
            b = p.chromium.launch(args=ARGS)
        except Exception as exc:  # browser binaries missing
            pytest.skip(f"Chromium not available: {exc}")
        yield b
        b.close()


def open_page(browser, url, width=1366, height=860, **ctx):
    context = browser.new_context(viewport={"width": width, "height": height}, **ctx)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(url)
    page.wait_for_selector("#loader.done", state="attached", timeout=8000)
    return page, errors


def test_dashboard_kpis_charts_and_filters(browser, base_url):
    page, errors = open_page(browser, base_url + "/dashboard")
    page.wait_for_function("document.querySelectorAll('.chart-frame img.in').length === 8", timeout=20000)
    page.wait_for_timeout(1800)
    assert page.inner_text("[data-kpi=total_listings] .k-value") == "467"
    page.select_option("#f-room", "Private room")
    page.wait_for_function("document.querySelector('[data-kpi=total_listings] .k-value').textContent === '134'", timeout=10000)
    assert "1 active" in page.inner_text("#filter-badge")
    page.click("#f-reset")
    page.wait_for_function("document.querySelector('[data-kpi=total_listings] .k-value').textContent === '467'", timeout=10000)
    page.fill("#f-pmin", "500"); page.fill("#f-pmax", "100"); page.click("#f-apply")
    assert "cannot be greater" in page.inner_text("#f-error")
    page.fill("#f-pmin", "99999"); page.fill("#f-pmax", ""); page.click("#f-apply")
    page.wait_for_selector("#empty-box:not([hidden])", timeout=8000)
    assert not errors, errors


def test_chart_expand_and_download_link(browser, base_url):
    page, _ = open_page(browser, base_url + "/dashboard")
    page.wait_for_function("document.querySelectorAll('.chart-frame img.in').length === 8", timeout=20000)
    page.click("[data-chart=heatmap] [data-expand]")
    assert page.is_visible("#lightbox.open")
    page.keyboard.press("Escape")
    assert not page.is_visible("#lightbox.open")
    assert "/api/chart/heatmap.png?download=1" in page.get_attribute("[data-chart=heatmap] [data-download]", "href")


def test_listings_search_sort_pagination_export(browser, base_url):
    page, errors = open_page(browser, base_url + "/listings")
    page.wait_for_selector("#list-table tbody tr")
    assert page.locator("#list-table tbody tr").count() == 15
    page.click("th[data-sort=price]"); page.wait_for_timeout(600)
    prices = [float(x.replace("$", "").replace(",", "").split()[0]) for x in page.locator("#list-table tbody tr td:nth-child(7)").all_inner_texts()]
    assert prices == sorted(prices)
    page.click("#pager [data-p='2']"); page.wait_for_timeout(500)
    assert "Showing 16" in page.inner_text("#pager")
    page.fill("#q", "zzzzqqq"); page.wait_for_selector("#list-empty:not([hidden])")
    page.fill("#q", "")
    page.wait_for_selector("#list-table:not([hidden])")
    with page.expect_download() as d:
        page.click("#export-btn")
    assert d.value.suggested_filename.endswith(".csv")
    assert not errors, errors


def test_sql_terminal_runs_real_queries(browser, base_url):
    page, errors = open_page(browser, base_url + "/sql")
    page.wait_for_selector("#status .ok")
    page.click(".q-btn[data-id=q9]")
    page.wait_for_selector("#budget-box.on")
    page.fill("#budget", "50"); page.click("#run-btn")
    page.wait_for_function("document.querySelector('#status .ms')", timeout=8000)
    assert "ms" in page.inner_text("#status")
    assert page.locator("#sql-table tbody tr").count() > 0
    assert page.is_visible("#insight")
    with page.expect_download():
        page.click("#export-result")
    assert not errors, errors


def test_pipeline_hover_shows_real_stats(browser, base_url):
    page, errors = open_page(browser, base_url + "/preprocessing")
    page.wait_for_selector(".block")
    page.locator(".block[data-stage='1']").dispatch_event("mouseenter")  # blocks float, so a real hover is never 'stable'
    assert "Data Cleaning" in page.inner_text("#pipe-info")
    assert "33" in page.inner_text("#pipe-info")
    assert page.locator("#pipe-svg path").count() >= 14
    assert not errors, errors


def test_location_explorer_renders_3d(browser, base_url):
    page, errors = open_page(browser, base_url + "/location")
    page.wait_for_function("window.SS3D !== undefined", timeout=15000)
    page.wait_for_timeout(1500)
    assert page.is_visible("#explorer-canvas")
    page.click("#mode-seg [data-mode=bars]")
    page.mouse.move(600, 400); page.mouse.wheel(0, 300)
    assert "listings" in page.inner_text("#explorer-meta")
    assert not [e for e in errors if "GL Driver" not in e], errors


def test_webgl_fallback(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script("HTMLCanvasElement.prototype.getContext = function(){ return null; }")
    page = ctx.new_page(); page.goto(base_url + "/location"); page.wait_for_timeout(2500)
    assert page.is_visible("#fallback-img")
    assert page.get_attribute("#fallback-img", "src").startswith("/api/chart/geo_scatter.png")


def test_mobile_layout_has_no_horizontal_scroll(browser, base_url):
    for path in ["/", "/dashboard", "/listings", "/sql", "/preprocessing"]:
        page, _ = open_page(browser, base_url + path, width=390, height=800, has_touch=True, is_mobile=True)
        page.wait_for_timeout(1200)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), path
        page.context.close()


def test_theme_toggle_and_reduced_motion(browser, base_url):
    page, _ = open_page(browser, base_url + "/about", reduced_motion="reduce")
    assert page.get_attribute("html", "data-theme") == "dark"
    page.click("[data-theme-toggle]")
    assert page.get_attribute("html", "data-theme") == "light"
    page.wait_for_function("document.querySelectorAll('#findings li').length > 3")
    assert "Team Member 1" in page.inner_text("body") and "Team Member 4" in page.inner_text("body")
