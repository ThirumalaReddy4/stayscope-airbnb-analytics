# StayScope – Airbnb Data Intelligence

Foundations of Data Engineering – mini project (10 marks)
A full data engineering project: real Airbnb dataset → cleaning → SQLite → SQL → Flask API → Matplotlib/Seaborn charts → futuristic 3D website (Three.js, GSAP, glassmorphism).

> Team: *Team Member 1, Team Member 2, Team Member 3, Team Member 4* (placeholders – replace in `app.py`, the `TEAM` list, and on the slides).

![Home](presentation/screenshots/home.png)

---

## 1. Quick start (VS Code, Windows / macOS / Linux)

Requires **Python 3.10 or newer**. No API keys, no paid services, no internet needed at run time (Three.js, GSAP, Lucide and the fonts are stored in `static/vendor` and `static/fonts`).

```bash
# 1. open the project folder in VS Code, then open the terminal (Ctrl + `)
python -m venv .venv

# 2. activate it
#    Windows (PowerShell):  .venv\Scripts\Activate.ps1
#    macOS / Linux:         source .venv/bin/activate

# 3. install packages
pip install -r requirements.txt

# 4. (optional) rebuild everything from the raw CSV
python preprocessing.py        # raw -> cleaned CSV + summary
python database.py             # cleaned CSV -> database/airbnb.db
python visualizations.py       # saves the default charts to static/charts/

# 5. run the website
python app.py                  # open http://127.0.0.1:5000
```

The cleaned CSV, the database and the charts are **already included**, so step 4 is optional. If `database/airbnb.db` is missing, the app builds it automatically on first start.

Run the tests: `python -m pytest -q` (see [docs/TESTING.md](docs/TESTING.md)).

## 2.  Dataset

| | |
|---|---|
| **Source** | Inside Airbnb – *Detailed Listings* (`listings.csv`) – <https://insideairbnb.com/get-the-data/> |
| **Licence** | CC BY 4.0 (Creative Commons Attribution) – redistribution allowed with attribution |
| **File used** | 500 listings × 90 columns, scraped 16 September 2026 |
| **Area** | Albany, New York, USA (identified from the coordinates and the 15 ward names; the file itself has no city column) |

**How to download it yourself:** open the link above → find *Albany, New York, United States* (or any other city) → download **listings.csv.gz** (detailed listings) → unzip → save as `data/raw_airbnb.csv` → run `python preprocessing.py`. Any Inside Airbnb city file with the same columns works.

`data/raw_airbnb.csv` is the unchanged raw file. `data/cleaned_airbnb.csv` is produced by `preprocessing.py`.

**Honest limitations**

* `neighbourhood_group_cleansed` is completely empty in this file. Every listing is labelled **"Not provided"**, and the **15 city wards** (`neighbourhood`) are used as the neighbourhood level. The Neighbourhood Group filter exists but only has one value.
* **Property type is available** (21 raw types) and is used in filters, charts and SQL.
* Only one city, 500 listings. Findings describe this city and this sample only.
* The Shared room group has only **1** listing, so no conclusion is drawn about shared rooms.

## 3. What the preprocessing does (`preprocessing.py`)

Real numbers from the run (also shown on the *Data Pipeline* page):

| Operation | Why | Result |
|---|---|---|
| Load CSV, keep 18 of 90 columns | Only price, location, type, availability and review columns are needed | 500 rows loaded |
| Remove duplicates | Duplicates inflate counts | **0** found |
| Clean price text (`$1,234.00` → number) | Text cannot be averaged | 467 values cleaned |
| Remove listings with no valid price | Price is the main variable; guessing it would invent data | **33** removed → **467** rows |
| Missing values | `minimum_nights` → median; `reviews_per_month` → 0 when there are no reviews; `neighbourhood_group` → "Not provided"; rating kept as NULL | 514 values handled (467 of them are the group label), 51 ratings kept NULL |
| Inconsistent text | Hidden Unicode marks around host names, extra spaces, `SIXTH WARD` → `Sixth Ward` | 539 values fixed |
| Validate ranges | availability 0–365, valid latitude/longitude, integer types | 0 invalid |
| Outliers (IQR rule) | Expensive listings can be real, so they are **flagged and capped, never deleted** | upper fence **$389.03**: **20** price outliers + **85** minimum-night outliers, 0 deleted |
| Derived features | `price_category` (quartiles), `availability_category`, `price_per_guest`, `property_group` | 4 new columns |
| One-hot encoding | `room_type`, `property_group`, `price_category`, `availability_category` → 0/1 columns; original text columns are kept for the dashboard filters | 16 encoded columns |

Price rule used everywhere: **KPIs "Highest/Lowest price" show the real price**; **averages and charts use `price_capped`** (price limited at the IQR fence) so five identical $11,680 listings do not distort comparisons.

## 4. Database and SQL

* `sql/schema.sql` – creates `listings` (25 columns, primary key, CHECK rules, 3 indexes) and `listings_encoded` (one-hot columns).
* `sql/queries.sql` – **12 named queries** (total, averages, by room type, by neighbourhood, top 5 expensive/affordable, availability, most reviewed, below a budget, by property type, price categories, hosts with several listings). They use `SELECT, WHERE, GROUP BY, HAVING, ORDER BY, COUNT, AVG, MIN, MAX, LIMIT`.
* The website opens the database **read-only** and only runs these predefined queries, with `:budget` passed as a parameter.
* **SQL Intelligence** page: terminal look, syntax highlighting, query buttons, timing, copy SQL, export results, and a plain-English insight written from the real result.

## 5. API endpoints

All return real data from SQLite, use parameterised SQL and return JSON errors (`400` invalid input, `404` unknown id).
Filters (on most endpoints): `neighbourhood_group, neighbourhood, room_type, property_type` (use `|` for several values), `min_price, max_price, min_availability, max_availability, min_reviews`.

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | status, listing count, number of endpoints/charts/queries |
| `GET /api/filters` | values for the filter dropdowns |
| `GET /api/summary` | KPIs: total, average (capped), highest, lowest, availability, reviews |
| `GET /api/listings` | paginated table: `page, per_page, sort, order, q` (search) |
| `GET /api/room-types` | room type and property type counts, prices, availability |
| `GET /api/neighbourhoods` | per-ward statistics + top 5 expensive/affordable |
| `GET /api/price-analysis` | statistics, histogram bins, price categories, top listings |
| `GET /api/availability` | availability by room type and category |
| `GET /api/geo` | listing coordinates for the 3D explorer |
| `GET /api/charts?names=a,b` | Matplotlib/Seaborn charts as base64 PNG (default: the 8 required) |
| `GET /api/chart/<name>.png` | one chart as an image (`?download=1` to download) |
| `GET /api/sql-insights[?id=q5&budget=100]` | list queries / run one |
| `GET /api/schema` | table structure from `PRAGMA table_info` |
| `GET /api/preprocessing-summary` | the numbers from `preprocessing.py` |
| `GET /api/export` | filtered CSV download |

Postman: import `docs/StayScope.postman_collection.json` (see [docs/TESTING.md](docs/TESTING.md)).

## 6. Visualisations (Matplotlib + Seaborn)

Required 8: bar (average price by room type), pie/donut (room types), histogram (prices), horizontal bar (top 10 neighbourhoods), box plot, scatter (price vs availability), heatmap (correlation), geographical scatter. Extra 3: price by neighbourhood, property types, availability by room type.
Dark background, cyan / purple / coral accents, titles, axis labels and legends. Charts are drawn by `visualizations.py`, sent by the API and **re-drawn when filters change**. Each chart can be expanded or downloaded.

![Dashboard](presentation/screenshots/dashboard_charts.png)

## 7. The website

| Page | What it shows |
|---|---|
| Home `/` | 3D globe (real land mask, real listing coordinates), orbiting buildings sized by ward price, live counters, project intro and objectives, dataset overview, 3D pipeline |
| Dashboard `/dashboard` | filters, 6 animated KPI cards, 8 charts |
| Location Explorer `/location` | interactive Three.js scene (markers + price bars, hover details), ward table, rankings, 3 charts |
| Rooms & Properties `/rooms` | room/property tables, availability cards, 5 charts |
| Explore Listings `/listings` | search, sort, pagination, filters, CSV export |
| Data Pipeline `/preprocessing` | KPIs, 3D pipeline, steps with reasons, raw vs cleaned, missing values, IQR, encoding |
| SQL Intelligence `/sql` | terminal, 12 queries, results, schema |
| About `/about` | objectives, methodology, stack, source, findings computed from the data, conclusion, **4 team placeholders** |

Effects: glassmorphism, animated gradient borders, 3D card tilt, magnetic buttons, glowing cursor (desktop only), scroll reveals, page wipe transitions, loader, collapsible sidebar, light/dark mode.
**Performance and accessibility:** Three.js is lazy-loaded only on pages that need it; rendering pauses when off-screen or in a hidden tab; fewer particles and pixel ratio 1 on low-power devices; the location explorer renders on demand; **static Matplotlib fallback when WebGL is missing**; `prefers-reduced-motion` is respected; keyboard focus styles, ARIA labels, skip link.

## 8. Architecture and workflow

```
Data Collection → Raw Dataset → Data Cleaning → Transformation & Encoding → SQLite Database
      → SQL Analysis → Flask Backend → Data Visualization → Interactive Frontend → Deployment
```

![Workflow](docs/pipeline_flow.png)
![Architecture](docs/architecture.png)

```mermaid
flowchart LR
  A[Inside Airbnb CSV] --> B[raw_airbnb.csv] --> C[preprocessing.py<br/>Pandas + NumPy] --> D[cleaned_airbnb.csv]
  D --> E[(airbnb.db SQLite)] --> F[queries.sql]
  E --> G[Flask API app.py] --> H[Matplotlib + Seaborn] --> I[Browser: Three.js + GSAP]
  F --> G
  G --> I
  I --> J[GitHub → Render]
```

## 9. Folder structure

```
stayscope/
├── app.py                 Flask routes + API
├── preprocessing.py       cleaning pipeline
├── database.py            SQLite build, filters, query runner
├── visualizations.py      Matplotlib + Seaborn charts
├── requirements.txt  render.yaml  gunicorn.conf.py  .gitignore  .python-version
├── data/                  raw_airbnb.csv, cleaned_airbnb.csv, preprocessing_summary.json
├── database/              airbnb.db
├── sql/                   schema.sql, queries.sql
├── templates/             base.html + 8 pages + partials
├── static/
│   ├── css/style.css      js/script.js (UI + pages)  js/scenes.js (Three.js)  js/land_dots.json
│   ├── charts/            default chart PNGs         vendor/  fonts/
├── tests/                 pytest: pipeline, API, browser (Playwright)
├── docs/                  TESTING.md, VIVA.md, diagrams, Postman collection
└── presentation/          StayScope_Presentation.pptx, build_deck.js, screenshots/
```

## 10. Testing (summary)

**Verified by running them on 17 Dec 2026:** `python -m pytest` → **44 passed** (35 pipeline/API tests + 9 browser tests in headless Chromium with software WebGL). Gunicorn start and `/api/health` verified locally. Full tables, expected vs verified results, and Postman steps: [docs/TESTING.md](docs/TESTING.md).

## 11. Deployment on Render (free tier)

> **Status: not deployed.** No Render URL exists yet – deploy it yourself with the steps below. This README does not claim a live site.

1. **GitHub**
   ```bash
   git init
   git add .
   git commit -m "StayScope: Airbnb data analysis"
   git branch -M main
   git remote add origin https://github.com/<your-username>/stayscope.git
   git push -u origin main
   ```
   (Create the empty repository `stayscope` on github.com first.)
2. **Render** → <https://render.com> → sign in with GitHub → **New +** → **Blueprint** → choose the repository. Render reads `render.yaml`.
   *Or* **New + → Web Service** and enter manually:
   * Runtime: **Python 3**
   * Build command: `pip install -r requirements.txt && python preprocessing.py && python database.py`
   * Start command: `gunicorn -c gunicorn.conf.py app:app`
   * Health check path: `/api/health`
3. Click **Deploy**. When the log says *Your service is live*, open the `https://<name>.onrender.com` URL.
4. Put that URL on your slides and in this README **only after** you have opened it successfully.

**SQLite on Render – the ephemeral filesystem.** Render's free web services have an ephemeral disk: files written while running are lost on every restart/redeploy. StayScope is **read-only**, so this is safe: the database is rebuilt from the committed CSV during the *build command* (`preprocessing.py` → `database.py`), and `database/airbnb.db` is also committed to Git as a backup. If the file is ever missing, `ensure_database()` recreates it at start-up. Never write user data into SQLite on Render's free tier – it would disappear (use a Render Postgres database for writable data). Free services also sleep after inactivity, so the first request can take about a minute.

## 12. Licences and credits ##

Data: Inside Airbnb (CC BY 4.0). Land outline: Natural Earth (public domain) via `world-atlas`. Libraries stored locally: Three.js r128 (MIT), GSAP 3.12 (GreenSock standard licence), Lucide (ISC), Space Grotesk and JetBrains Mono (SIL OFL 1.1).
_________________________________________________________________________________________________________________________
