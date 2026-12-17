// Builds StayScope_Presentation.pptx from the REAL numbers in stats.json (exported from the Flask API).
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");
const path = require("path");
const { applyTheme } = require("/mnt/skills/public/pptx/scripts/apply_theme.js");
const S = require("./stats.json");

const ROOT = path.resolve(__dirname, "..");
const SHOT = (n) => path.join(__dirname, "screenshots", n + ".png");
const CHART = (n) => path.join(ROOT, "static", "charts", n + ".png");

const THEME = {
  name: "StayScope Midnight", headFontFace: "Calibri", bodyFontFace: "Calibri",
  colors: { dk1: "0B1120", lt1: "FFFFFF", dk2: "121C3A", lt2: "E6EDF7", accent1: "00E5FF", accent2: "8B5CF6", accent3: "FF5A5F", accent4: "F5B942", accent5: "3DDC97", accent6: "6C8CFF", hlink: "00E5FF", folHlink: "8B5CF6" },
};
const BG = "0B1120", BG_DEEP = "050816", CARD = "121C3A", LINE = "26324F", WHITE = "FFFFFF", SOFT = "E6EDF7", MUTED = "9FB2D8", CY = "00E5FF", PU = "8B5CF6", CO = "FF5A5F", GOLD = "F5B942";
const TEAM = ["Team Member 1", "Team Member 2", "Team Member 3", "Team Member 4"];

const sm = S.summary, pre = S.pre, rt = S.rooms.room_types, pt = S.rooms.property_types, nb = S.neigh;
const fmt = (n, d = 0) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const entire = rt.find((r) => r.room_type === "Entire home/apt"), priv = rt.find((r) => r.room_type === "Private room");

async function dims(file) { const m = await sharp(file).metadata(); return m.width / m.height; }
function fit(aspect, w, h) { return aspect > w / h ? { w, h: w / aspect } : { w: h * aspect, h }; }

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pres.title = "StayScope - Airbnb Data Analysis";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  pres.defineSlideMaster({
    title: "CONTENT", background: { color: BG },
    objects: [
      { text: { text: "StayScope  |  Airbnb Data Analysis  |  Foundations of Data Engineering", options: { x: 0.6, y: 7.05, w: 9, h: 0.3, fontSize: 10, color: MUTED, margin: 0 } } },
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.4, w: 12.1, h: 0.9, fontSize: 34, bold: true, color: WHITE, align: "left", valign: "middle", margin: 0 }, text: "Title" } },
    ],
    slideNumber: { x: 12.2, y: 7.05, w: 0.6, h: 0.3, fontSize: 10, color: MUTED, align: "right" },
  });
  pres.defineSlideMaster({
    title: "COVER", background: { color: BG_DEEP },
    objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.7, y: 1.7, w: 6.6, h: 1.5, fontSize: 66, bold: true, color: WHITE, align: "left", valign: "middle", margin: 0 }, text: "Title" } }],
  });

  const card = (s, x, y, w, h, name, fill = CARD) => s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { color: LINE, width: 1 }, objectName: name });
  const dot = (s, x, y, d, color, label, name) => {
    s.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color }, line: { color, width: 0 }, objectName: name });
    s.addText(label, { x, y, w: d, h: d, align: "center", valign: "middle", fontSize: d > 0.5 ? 18 : 14, bold: true, color: BG_DEEP, margin: 0, isTextBox: true });
  };
  const note = (s, t) => s.addNotes(t);
  const body = (s, runs, x, y, w, h, extra = {}) => s.addText(runs, { x, y, w, h, fontSize: 16, color: SOFT, valign: "top", margin: 0, isTextBox: true, ...extra });
  const bullets = (items, size = 16) => items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: 8, fontSize: size, color: SOFT } }));
  const stat = (s, x, y, w, h, big, label, color, name) => {
    card(s, x, y, w, h, name);
    s.addText(big, { x: x + 0.25, y: y + 0.12, w: w - 0.5, h: h * 0.55, fontSize: 40, bold: true, color, valign: "middle", margin: 0, isTextBox: true });
    s.addText(label, { x: x + 0.25, y: y + h * 0.62, w: w - 0.5, h: h * 0.3, fontSize: 14, color: MUTED, valign: "top", margin: 0, isTextBox: true });
  };

  /* 1 ---- Cover */
  let s = pres.addSlide({ masterName: "COVER" });
  s.addText([{ text: "Stay", options: { color: WHITE } }, { text: "Scope", options: { color: CY } }], { placeholder: "title" });
  s.addText("Airbnb Data Analysis", { x: 0.7, y: 3.25, w: 6.6, h: 0.6, fontSize: 28, color: SOFT, margin: 0, isTextBox: true });
  s.addText("The Future of Airbnb Data Intelligence", { x: 0.7, y: 3.85, w: 6.6, h: 0.45, fontSize: 18, color: CY, margin: 0, isTextBox: true });
  s.addText("Foundations of Data Engineering  |  Mini Project", { x: 0.7, y: 4.55, w: 6.6, h: 0.4, fontSize: 14, color: MUTED, margin: 0, isTextBox: true });
  TEAM.forEach((m, i) => {
    const x = 0.7 + (i % 2) * 3.2, y = 5.35 + Math.floor(i / 2) * 0.7;
    dot(s, x, y + 0.05, 0.42, [CY, PU, CO, GOLD][i], String(i + 1), "team dot " + (i + 1));
    s.addText(m, { x: x + 0.55, y, w: 2.5, h: 0.52, fontSize: 15, color: SOFT, valign: "middle", margin: 0, isTextBox: true });
  });
  const a1 = await dims(SHOT("home")), f1 = fit(a1, 5.7, 4.5);
  s.addImage({ path: SHOT("home"), x: 7.1, y: 1.4, w: f1.w, h: f1.h, altText: "StayScope landing page with a 3D globe", rounding: false });
  note(s, "Good morning. We are presenting StayScope, an Airbnb data analysis platform that covers the whole data engineering lifecycle, from a raw CSV file to an interactive web application. The team member names on this slide are placeholders to be replaced.");

  /* 2 ---- Introduction */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Introduction", { placeholder: "title" });
  body(s, bullets([
    "Airbnb publishes detailed listing data, but a raw CSV with 90 columns is hard to read and compare.",
    "StayScope cleans that data, stores it in SQLite and explains it through SQL queries, charts and a 3D website.",
    "We worked with a real Inside Airbnb file, not generated data.",
  ], 18), 0.6, 1.7, 6.3, 4.2);
  stat(s, 7.6, 1.6, 5.1, 1.55, fmt(sm.total_listings), "listings analysed after cleaning", CY, "stat listings");
  stat(s, 7.6, 3.35, 5.1, 1.55, fmt(sm.neighbourhoods), "city wards compared", PU, "stat wards");
  stat(s, 7.6, 5.1, 5.1, 1.55, fmt(sm.hosts), "different hosts in the data", CO, "stat hosts");
  note(s, "StayScope answers practical questions about listings: what they cost, where they are, how often they are open and how many reviews they have. Everything on the website is calculated from the database each time.");

  /* 3 ---- Problem */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Problem statement", { placeholder: "title" });
  body(s, "Raw listing data is large, messy and inconsistent. Without cleaning and structure, it is hard to tell which listings are affordable, which areas are expensive and how availability and reviews relate to price.", 0.6, 1.5, 12.1, 1.2, { fontSize: 20 });
  const probs = [["Prices", "How much do listings cost, and how do prices differ by room type, property type and ward?", CY], ["Locations", "Which wards have the most listings, and which are the most expensive or the most affordable?", PU], ["Availability and reviews", "How many days a year are listings open, and which ones attract the most reviews?", CO]];
  probs.forEach(([t, d, c], i) => {
    const x = 0.6 + i * 4.1; card(s, x, 3.15, 3.9, 3.3, "problem card " + (i + 1));
    dot(s, x + 0.3, 3.45, 0.6, c, String(i + 1), "problem dot " + (i + 1));
    s.addText(t, { x: x + 0.3, y: 4.25, w: 3.3, h: 0.5, fontSize: 22, bold: true, color: WHITE, margin: 0, isTextBox: true });
    body(s, d, x + 0.3, 4.85, 3.3, 1.5, { fontSize: 15 });
  });
  note(s, "These three questions guide the whole project. Each one is answered by SQL queries, by charts and by a page on the website.");

  /* 4 ---- Objectives */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Project objectives", { placeholder: "title" });
  const objs = ["Collect a real Airbnb dataset and document its source", "Clean the data: missing values, duplicates, outliers, inconsistent text", "Encode categories and create useful derived features", "Store the cleaned data in SQLite and answer questions with SQL", "Draw Matplotlib and Seaborn charts from the database", "Serve everything through Flask and an interactive 3D website"];
  objs.forEach((t, i) => {
    const x = 0.6 + (i % 3) * 4.1, y = 1.6 + Math.floor(i / 3) * 2.6;
    card(s, x, y, 3.9, 2.3, "objective card " + (i + 1));
    dot(s, x + 0.3, y + 0.3, 0.6, [CY, PU, CO][i % 3], String(i + 1), "objective dot " + (i + 1));
    body(s, t, x + 0.3, y + 1.05, 3.3, 1.1, { fontSize: 16, color: WHITE });
  });
  note(s, "The objectives follow the data engineering lifecycle: collect, clean, encode, store, query, visualise and deploy.");

  /* 5 ---- Dataset */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Dataset description and source", { placeholder: "title" });
  card(s, 0.6, 1.55, 5.6, 4.0, "dataset card");
  body(s, [
    { text: "Inside Airbnb, detailed listings", options: { bold: true, color: WHITE, fontSize: 18, breakLine: true, paraSpaceAfter: 8 } },
    { text: "insideairbnb.com/get-the-data", options: { color: CY, fontSize: 15, breakLine: true, paraSpaceAfter: 10 } },
    { text: `${fmt(pre.raw_records)} listings and ${pre.raw_columns} columns, scraped on 16 September 2026.`, options: { breakLine: true, paraSpaceAfter: 8, fontSize: 15 } },
    { text: "Located in Albany, New York (identified from the coordinates and ward names).", options: { breakLine: true, paraSpaceAfter: 8, fontSize: 15 } },
    { text: `Licence: CC BY 4.0. We kept ${pre.columns_kept} useful columns.`, options: { fontSize: 15 } },
  ], 0.9, 1.8, 5.0, 3.6);
  const rows = [["Group", "Columns used"], ["Identity", "id, name, host_id, host_name"], ["Location", "neighbourhood, latitude, longitude"], ["Type", "property_type, room_type"], ["Money and stay", "price, minimum_nights, accommodates"], ["Demand", "number_of_reviews, reviews_per_month, rating"], ["Availability", "availability_365"]];
  s.addTable(rows.map((r, i) => r.map((c) => ({ text: c, options: { bold: i === 0, color: i === 0 ? BG_DEEP : SOFT, fill: { color: i === 0 ? CY : CARD }, fontSize: 14, valign: "middle", border: { type: "solid", color: LINE, pt: 1 } } }))), { x: 6.6, y: 1.55, w: 6.1, colW: [1.9, 4.2], rowH: 0.5, margin: 0.08 });
  card(s, 0.6, 5.8, 12.1, 1.0, "limitation card", "1A1530");
  s.addText([{ text: "Limitation: ", options: { bold: true, color: GOLD } }, { text: "the source has no neighbourhood groups, so the 15 city wards are used as the neighbourhood level. Property type is available.", options: { color: SOFT } }], { x: 0.9, y: 5.9, w: 11.5, h: 0.8, fontSize: 15, valign: "middle", margin: 0, isTextBox: true });
  note(s, "The dataset is real and comes from Inside Airbnb. The neighbourhood group column exists in the file but is empty, so we label it Not provided and use the wards instead. We state this limitation openly.");

  /* 6 ---- Preprocessing */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Data preprocessing", { placeholder: "title" });
  const pr = [["Step", "What we did", "Result"],
    ["Duplicates", "Dropped repeated rows and IDs", `${pre.duplicates_removed} removed`],
    ["Price format", "Removed $ and commas, converted to numbers", `${pre.currency_cells_cleaned} values cleaned`],
    ["Missing price", "Removed listings without a valid price", `${pre.price_rows_removed} removed`],
    ["Missing values", "Median, zero reviews or labelled", `${pre.missing_values_handled} handled`],
    ["Inconsistent text", "Spaces, hidden characters, capitals", `${pre.inconsistent_fixed} fixed`],
    ["Outliers (IQR)", `Flagged and capped above $${fmt(pre.price_iqr.upper_fence, 2)}`, `${pre.outliers_handled} handled, 0 deleted`],
    ["Encoding", "One-hot columns and derived features", `${pre.encoded_columns.length} new columns`]];
  s.addTable(pr.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0 || j === 0, color: i === 0 ? BG_DEEP : (j === 2 ? CY : SOFT), fill: { color: i === 0 ? CY : CARD }, fontSize: 14, valign: "middle", border: { type: "solid", color: LINE, pt: 1 } } }))), { x: 0.6, y: 1.5, w: 8.3, colW: [1.9, 4.3, 2.1], rowH: 0.62, margin: 0.08 });
  stat(s, 9.4, 1.5, 3.3, 1.6, `${fmt(pre.raw_records)} to ${fmt(pre.cleaned_records)}`, "records, raw to cleaned", CY, "stat records");
  stat(s, 9.4, 3.3, 3.3, 1.6, fmt(pre.price_outliers), "price outliers kept, not deleted", CO, "stat outliers");
  body(s, "Expensive listings can be real, so we flag them and use a capped price for averages and charts.", 9.4, 5.1, 3.3, 1.5, { fontSize: 14, color: MUTED });
  note(s, "Every operation has a reason. The important design choice is that outliers are flagged and capped instead of deleted. The original price is kept for the highest and lowest price figures.");

  /* 7 ---- Architecture and workflow */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("System architecture and workflow", { placeholder: "title" });
  const a7 = await dims(path.join(ROOT, "docs", "pipeline_flow.png")), f7 = fit(a7, 12.1, 4.2);
  s.addImage({ path: path.join(ROOT, "docs", "pipeline_flow.png"), x: 0.6 + (12.1 - f7.w) / 2, y: 1.35, w: f7.w, h: f7.h, altText: "Data engineering workflow from data collection to deployment" });
  [["Presentation", "HTML, CSS, JavaScript, GSAP, Three.js", CY], ["Application", "Flask API, parameterised SQL, Matplotlib and Seaborn", PU], ["Data", "Raw CSV, cleaned CSV, SQLite database", CO]].forEach(([t, d, c], i) => {
    const x = 0.6 + i * 4.1; card(s, x, 5.75, 3.9, 1.1, "layer card " + (i + 1));
    s.addText(t, { x: x + 0.25, y: 5.82, w: 3.4, h: 0.4, fontSize: 16, bold: true, color: c, margin: 0, isTextBox: true });
    s.addText(d, { x: x + 0.25, y: 6.2, w: 3.45, h: 0.6, fontSize: 13, color: SOFT, valign: "top", margin: 0, isTextBox: true });
  });
  note(s, "Data moves left to right through the first row and then back through the second row until it reaches the user. The three boxes underneath show the same system as layers.");

  /* 8 ---- Database schema and SQL */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Database schema and SQL queries", { placeholder: "title" });
  card(s, 0.6, 1.5, 5.2, 5.3, "schema card");
  s.addText("listings  (467 rows)", { x: 0.9, y: 1.65, w: 4.6, h: 0.4, fontSize: 17, bold: true, color: CY, margin: 0, isTextBox: true });
  s.addText([
    "listing_id        INTEGER  PK", "property_name     TEXT", "host_id, host_name  ", "neighbourhood      TEXT", "latitude, longitude REAL", "property_type, room_type", "price             REAL > 0", "minimum_nights    INTEGER", "number_of_reviews INTEGER", "availability_365  0 to 365", "price_capped      REAL", "price_category    TEXT",
  ].map((t, i, a) => ({ text: t, options: { breakLine: i < a.length - 1 } })), { x: 0.9, y: 2.1, w: 4.7, h: 3.7, fontFace: "Courier New", fontSize: 12.5, color: SOFT, valign: "top", margin: 0, paraSpaceAfter: 3, isTextBox: true });
  body(s, "Second table listings_encoded holds the one-hot columns. Indexes on neighbourhood, room_type and price.", 0.9, 5.85, 4.7, 0.85, { fontSize: 13, color: MUTED });
  card(s, 6.1, 1.5, 6.6, 2.1, "sql card", "070B1A");
  s.addText([
    { text: "SELECT neighbourhood, COUNT(*) AS listings,", options: { breakLine: true } }, { text: "       ROUND(AVG(price_capped), 2) AS avg_price", options: { breakLine: true } },
    { text: "FROM listings GROUP BY neighbourhood", options: { breakLine: true } }, { text: "HAVING COUNT(*) >= 5", options: { breakLine: true } }, { text: "ORDER BY avg_price DESC LIMIT 5;", options: {} },
  ], { x: 6.35, y: 1.6, w: 6.2, h: 1.9, fontFace: "Courier New", fontSize: 13, color: "9BE37D", valign: "middle", margin: 0, isTextBox: true });
  const q5 = S.q5.rows;
  s.addTable([["Ward", "Listings", "Avg price"], ...q5.map((r) => [r[0], String(r[1]), "$" + fmt(r[2], 2)])].map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0, color: i === 0 ? BG_DEEP : SOFT, fill: { color: i === 0 ? CY : CARD }, align: j === 0 ? "left" : "right", fontSize: 14, valign: "middle", border: { type: "solid", color: LINE, pt: 1 } } }))), { x: 6.1, y: 3.85, w: 6.6, colW: [3.4, 1.4, 1.8], rowH: 0.4, margin: 0.06 });
  body(s, "Result of the query above, run on the real database. 12 queries use SELECT, WHERE, GROUP BY, HAVING, ORDER BY, COUNT, AVG, MIN, MAX and LIMIT.", 6.1, 6.4, 6.6, 0.55, { fontSize: 12, color: MUTED });
  note(s, "The table shown is the actual result of the fifth SQL query. Only wards with at least five listings are ranked so that one listing cannot decide the ranking.");

  /* 9 ---- Visualizations */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Data visualizations", { placeholder: "title" });
  const vis = [["avg_price_room", `Entire homes average $${fmt(entire.avg_price)} per night, private rooms $${fmt(priv.avg_price)}.`], ["price_hist", `Median price is $${fmt(sm.median_price)}. Most listings fall between $${fmt(pre.price_iqr.q1)} and $${fmt(pre.price_iqr.q3)}.`], ["heatmap", "Price rises with guests and bedrooms. Availability shows almost no link to price."]];
  for (let i = 0; i < 3; i++) {
    const [n, cap] = vis[i], x = 0.6 + i * 4.1, a = await dims(CHART(n)), f = fit(a, 3.9, 2.75);
    card(s, x, 1.5, 3.9, 2.9, "chart frame " + (i + 1), "0B1120");
    s.addImage({ path: CHART(n), x: x + (3.9 - f.w) / 2, y: 1.5 + (2.9 - f.h) / 2, w: f.w, h: f.h, altText: n.replace(/_/g, " ") + " chart" });
    body(s, cap, x, 4.55, 3.9, 1.0, { fontSize: 14 });
  }
  body(s, "All 8 required charts (bar, pie, histogram, horizontal bar, box plot, scatter, heatmap, geographical scatter) are drawn with Matplotlib and Seaborn and shown inside the website. They update when filters change.", 0.6, 5.75, 12.1, 1.0, { fontSize: 15, color: MUTED });
  note(s, "These are the actual chart images produced by visualizations.py. The correlation values in the heatmap come from the cleaned data.");

  /* 10 ---- Website */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Website implementation", { placeholder: "title" });
  const shots = [["home", "Cinematic home page with a 3D globe"], ["dashboard_kpis", "Dashboard with live KPI cards and filters"], ["explorer", "3D location explorer with price bars"], ["sql", "SQL terminal running real queries"]];
  for (let i = 0; i < 4; i++) {
    const [n, cap] = shots[i], x = 0.6 + i * 3.08, a = await dims(SHOT(n)), f = fit(a, 2.9, 1.95);
    card(s, x, 1.5, 2.9, 2.1, "screenshot frame " + (i + 1), "050816");
    s.addImage({ path: SHOT(n), x: x + (2.9 - f.w) / 2, y: 1.5 + (2.1 - f.h) / 2, w: f.w, h: f.h, altText: cap });
    body(s, cap, x, 3.75, 2.9, 0.7, { fontSize: 13, color: SOFT });
  }
  body(s, bullets(["8 pages: home, dashboard, location explorer, rooms and properties, listings, data pipeline, SQL, about", "15 API endpoints return JSON, PNG charts and CSV exports from SQLite", "Three.js 3D scenes with a Matplotlib fallback when WebGL is missing", "Light and dark mode, reduced-motion support, responsive layout"], 15), 0.6, 4.7, 12.1, 2.2);
  note(s, "These screenshots were taken from the running application. The 3D explorer uses the real latitude and longitude of every listing and draws one price bar per ward.");

  /* 11 ---- Findings */
  s = pres.addSlide({ masterName: "CONTENT" });
  s.addText("Key findings and outcomes", { placeholder: "title" });
  const ex = nb.most_expensive.slice(0, 3), af = nb.most_affordable.slice(0, 3);
  const labels = [...ex.map((r) => r.neighbourhood.replace(" Ward", "")), ...af.map((r) => r.neighbourhood.replace(" Ward", ""))];
  s.addChart(pres.charts.BAR, [{ name: "Average price (USD)", labels, values: [...ex, ...af].map((r) => r.avg_price) }], {
    x: 0.6, y: 1.5, w: 6.6, h: 4.2, barDir: "col", chartColors: [CY, CY, CY, CO, CO, CO], showTitle: true, title: "Average nightly price: 3 highest and 3 lowest wards", titleColor: WHITE, titleFontSize: 14,
    showValue: true, dataLabelPosition: "outEnd", dataLabelColor: SOFT, dataLabelFontSize: 12, dataLabelFormatCode: "$#,##0", catAxisLabelColor: SOFT, valAxisLabelColor: MUTED, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11,
    valGridLine: { color: LINE, size: 0.75 }, catGridLine: { style: "none" }, showLegend: false, valAxisMinVal: 0, valAxisLabelFormatCode: "$#,##0", plotArea: { fill: { color: BG } },
  });
  body(s, "Highest wards in cyan, lowest in coral. Wards with 5+ listings.", 0.6, 5.75, 6.6, 0.4, { fontSize: 12, color: MUTED });
  const top = S.q8.rows[0];
  body(s, bullets([
    `${fmt(entire.share_percent, 1)}% of listings are entire homes (${fmt(entire.listings)}), priced about ${fmt(entire.avg_price / priv.avg_price, 1)} times higher than private rooms`,
    `${nb.most_expensive[0].neighbourhood} is the most expensive ward ($${fmt(nb.most_expensive[0].avg_price)}); ${nb.most_affordable[0].neighbourhood} is the most affordable ($${fmt(nb.most_affordable[0].avg_price)})`,
    `Listings are open ${fmt(sm.avg_availability)} days a year on average`,
    `The most reviewed listing has ${fmt(top[4])} reviews`,
    `The highest price, $${fmt(sm.highest_price)}, is an IQR outlier kept in the data`,
  ], 15), 7.6, 1.5, 5.1, 5.2);
  note(s, "All figures on this slide come from the database. The shared room group has only one listing, so we do not draw conclusions about shared rooms.");

  /* 12 ---- Conclusion */
  s = pres.addSlide({ masterName: "COVER" });
  s.addText("Conclusion", { x: 0.7, y: 0.7, w: 8, h: 0.9, fontSize: 40, bold: true, color: WHITE, margin: 0, isTextBox: true });
  body(s, bullets([
    "We turned a real, messy Airbnb file into a clean SQLite database, SQL insights, eight charts and an interactive 3D website.",
    "Outliers were flagged, not deleted, so valid expensive listings stayed in the analysis.",
    "Every number shown on the website is calculated from the database.",
    "Next steps: add more cities and compare prices over time.",
  ], 18), 0.7, 1.8, 7.2, 3.6);
  s.addText([{ text: "Thank ", options: { color: WHITE } }, { text: "you", options: { color: CY } }], { x: 0.7, y: 5.2, w: 6, h: 1.0, fontSize: 54, bold: true, margin: 0, isTextBox: true });
  s.addText("Questions are welcome", { x: 0.7, y: 6.2, w: 6, h: 0.4, fontSize: 16, color: MUTED, margin: 0, isTextBox: true });
  const a12 = await dims(SHOT("explorer")), f12 = fit(a12, 4.6, 3.0);
  s.addImage({ path: SHOT("explorer"), x: 8.1, y: 1.8, w: f12.w, h: f12.h, altText: "3D location explorer" });
  TEAM.forEach((m, i) => s.addText(m, { x: 8.1 + (i % 2) * 2.4, y: 5.2 + Math.floor(i / 2) * 0.5, w: 2.3, h: 0.4, fontSize: 14, color: SOFT, margin: 0, isTextBox: true }));
  note(s, "Thank you. We are happy to answer questions about the data, the SQL queries or the website.");

  const out = path.join(__dirname, "StayScope_Presentation.pptx");
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  console.log("written", out);
})();
