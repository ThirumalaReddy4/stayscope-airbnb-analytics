"""
visualizations.py  -  Matplotlib + Seaborn charts for StayScope
===============================================================
Every chart is drawn from the SQLite database (optionally filtered) with a dark
futuristic theme: cyan, purple and coral accents.  Charts are returned as PNG bytes
so the Flask API can send them to the website.

Run `python visualizations.py` to save the default (unfiltered) charts into static/charts/.
"""
import io
from collections import OrderedDict
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import numpy as np
import pandas as pd
import seaborn as sns
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.figure import Figure

import database

BASE = Path(__file__).resolve().parent
CHART_DIR = BASE / "static" / "charts"

CYAN, PURPLE, CORAL, WHITE = "#00E5FF", "#8B5CF6", "#FF5A5F", "#FFFFFF"
BG, PANEL, TEXT, MUTED, GRID = "#0B1120", "#0F1830", "#E6EDF7", "#8EA0BF", "#26324f"
ROOM_COLORS = {"Entire home/apt": CYAN, "Private room": PURPLE, "Shared room": CORAL, "Hotel room": "#F5B942"}
FALLBACK = [CYAN, PURPLE, CORAL, "#F5B942", "#3DDC97", "#6C8CFF", "#FF8FB1"]
PRICE_CMAP = LinearSegmentedColormap.from_list("stay", [CYAN, PURPLE, CORAL])
DIV_CMAP = LinearSegmentedColormap.from_list("stay_div", [CORAL, "#1b2440", CYAN])
NICE = {"price_capped": "Price", "minimum_nights_capped": "Min nights", "number_of_reviews": "Reviews",
        "reviews_per_month": "Reviews / month", "availability_365": "Availability",
        "accommodates": "Guests", "bedrooms": "Bedrooms", "review_scores_rating": "Rating"}


def room_palette(values):
    return {v: ROOM_COLORS.get(v, FALLBACK[i % len(FALLBACK)]) for i, v in enumerate(values)}


# ------------------------------------------------------------------ helpers
def load_df(args=None):
    where, params = database.build_where(args or {})
    conn = database.get_conn()
    try:
        return pd.read_sql_query(f"SELECT * FROM listings {where}", conn, params=params)
    finally:
        conn.close()


def style_axes(ax, title, xlabel="", ylabel="", subtitle=None):
    ax.set_facecolor(PANEL)
    ax.set_title(title, color=WHITE, fontsize=14, fontweight="bold", loc="left", pad=22 if subtitle else 12)
    if subtitle:
        ax.text(0, 1.02, subtitle, transform=ax.transAxes, color=MUTED, fontsize=9)
    ax.set_xlabel(xlabel, color=TEXT, fontsize=10)
    ax.set_ylabel(ylabel, color=TEXT, fontsize=10)
    ax.tick_params(colors=MUTED, labelsize=9)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)
    ax.grid(True, color=GRID, alpha=0.5, linewidth=0.6)
    ax.set_axisbelow(True)


def style_legend(ax, title=None, **kw):
    leg = ax.legend(title=title, facecolor=BG, edgecolor=GRID, labelcolor=TEXT, fontsize=9, **kw)
    if leg and leg.get_title():
        leg.get_title().set_color(MUTED)
    return leg


def new_fig():
    fig = Figure(figsize=(9, 5.4), dpi=110, facecolor=BG)
    return fig, fig.add_subplot(111)


def empty_chart(title):
    fig, ax = new_fig()
    style_axes(ax, title)
    ax.grid(False)
    ax.set_xticks([]); ax.set_yticks([])
    ax.text(0.5, 0.5, "No listings match the selected filters", ha="center", va="center",
            color=MUTED, fontsize=13, transform=ax.transAxes)
    return fig


def short(label, n=22):
    return label if len(label) <= n else label[: n - 1] + "…"


# ------------------------------------------------------------------ charts
def c_avg_price_room(df):
    fig, ax = new_fig()
    g = df.groupby("room_type")["price_capped"].agg(["mean", "count"]).sort_values("mean", ascending=False)
    pal = room_palette(g.index)
    bars = ax.bar(g.index, g["mean"], color=[pal[i] for i in g.index], width=0.55, edgecolor=WHITE, linewidth=0.4)
    for b, (_, r) in zip(bars, g.iterrows()):
        ax.text(b.get_x() + b.get_width() / 2, b.get_height(), f"${r['mean']:.0f}\n(n={int(r['count'])})",
                ha="center", va="bottom", color=TEXT, fontsize=9)
    ax.set_ylim(0, g["mean"].max() * 1.22)
    style_axes(ax, "Average Price by Room Type", "Room type", "Average nightly price (USD)",
               "Prices capped at the IQR upper fence")
    return fig


def c_room_pie(df):
    fig, ax = new_fig()
    counts = df["room_type"].value_counts()
    pal = room_palette(counts.index)
    ax.set_facecolor(BG)
    wedges, _, autot = ax.pie(counts, colors=[pal[i] for i in counts.index], startangle=90, counterclock=False,
                              autopct=lambda p: f"{p:.1f}%" if p >= 3 else "", pctdistance=0.78,
                              wedgeprops=dict(width=0.45, edgecolor=BG, linewidth=2), textprops=dict(color=BG, fontsize=10, fontweight="bold"))
    ax.legend(wedges, [f"{k}  ({v})" for k, v in counts.items()], title="Room type", loc="center left",
              bbox_to_anchor=(1.0, 0.5), facecolor=BG, edgecolor=GRID, labelcolor=TEXT, fontsize=10).get_title().set_color(MUTED)
    ax.set_title("Distribution of Room Types", color=WHITE, fontsize=14, fontweight="bold", loc="left")
    ax.text(0, 0, f"{len(df)}\nlistings", ha="center", va="center", color=WHITE, fontsize=13, fontweight="bold")
    return fig


def c_price_hist(df):
    fig, ax = new_fig()
    sns.histplot(df["price_capped"], bins=30, kde=len(df) > 5, color=CYAN, edgecolor=BG, alpha=0.85, ax=ax)
    med = df["price_capped"].median()
    ax.axvline(med, color=CORAL, linestyle="--", linewidth=1.6, label=f"Median ${med:.0f}")
    ax.axvline(df["price_capped"].mean(), color=PURPLE, linestyle="--", linewidth=1.6, label=f"Mean ${df['price_capped'].mean():.0f}")
    style_axes(ax, "Distribution of Listing Prices", "Nightly price (USD)", "Number of listings",
               "Prices capped at the IQR upper fence")
    style_legend(ax)
    return fig


def c_top_neigh(df):
    fig, ax = new_fig()
    g = df["neighbourhood"].value_counts().head(10).iloc[::-1]
    colors = [PRICE_CMAP(i / max(len(g) - 1, 1)) for i in range(len(g))]
    bars = ax.barh(g.index, g.values, color=colors, height=0.65)
    for b, v in zip(bars, g.values):
        ax.text(v + g.max() * 0.01, b.get_y() + b.get_height() / 2, str(v), va="center", color=TEXT, fontsize=9)
    ax.set_xlim(0, g.max() * 1.12)
    style_axes(ax, "Top 10 Neighbourhoods by Listing Count", "Number of listings", "Neighbourhood (ward)")
    ax.grid(axis="y", visible=False)
    return fig


def c_box_room(df):
    fig, ax = new_fig()
    order = df.groupby("room_type")["price_capped"].median().sort_values(ascending=False).index.tolist()
    pal = room_palette(order)
    sns.boxplot(data=df, x="room_type", y="price_capped", order=order, palette=pal, hue="room_type", legend=False,
                linewidth=1.2, fliersize=3, ax=ax, boxprops=dict(alpha=0.85),
                medianprops=dict(color=WHITE, linewidth=2), whiskerprops=dict(color=MUTED), capprops=dict(color=MUTED),
                flierprops=dict(markerfacecolor=CORAL, markeredgecolor=CORAL))
    style_axes(ax, "Price Comparison Across Room Types", "Room type", "Nightly price (USD)",
               "White line = median, dots = values beyond 1.5 x IQR within the capped range")
    return fig


def c_scatter_avail(df):
    fig, ax = new_fig()
    order = df["room_type"].value_counts().index.tolist()
    sns.scatterplot(data=df, x="availability_365", y="price_capped", hue="room_type", hue_order=order,
                    palette=room_palette(order), s=38, alpha=0.8, edgecolor=BG, linewidth=0.4, ax=ax)
    if len(df) >= 3 and df["availability_365"].nunique() > 1:
        k, b = np.polyfit(df["availability_365"], df["price_capped"], 1)
        xs = np.array([0, 365])
        ax.plot(xs, k * xs + b, color=WHITE, linestyle="--", linewidth=1.2, label="Trend line")
    ax.set_xlim(-8, 373)
    style_axes(ax, "Price versus Availability", "Days available per year (0-365)", "Nightly price (USD)",
               "Each dot is one listing")
    style_legend(ax, "Room type", loc="upper left")
    return fig


def c_heatmap(df):
    fig, ax = new_fig()
    cols = [c for c in NICE if c in df.columns and df[c].nunique() > 1]
    corr = df[cols].corr().rename(index=NICE, columns=NICE)
    sns.heatmap(corr, annot=True, fmt=".2f", cmap=DIV_CMAP, vmin=-1, vmax=1, center=0, linewidths=1,
                linecolor=BG, annot_kws=dict(size=8, color=WHITE), ax=ax,
                cbar_kws=dict(shrink=0.85, label="Correlation"))
    ax.set_title("Correlation Between Numerical Variables", color=WHITE, fontsize=14, fontweight="bold", loc="left", pad=12)
    ax.tick_params(colors=MUTED, labelsize=9)
    ax.set_xticklabels(ax.get_xticklabels(), rotation=35, ha="right")
    cb = ax.collections[0].colorbar
    cb.ax.tick_params(colors=MUTED, labelsize=8)
    cb.set_label("Correlation", color=TEXT)
    return fig


def c_geo(df):
    fig, ax = new_fig()
    sc = ax.scatter(df["longitude"], df["latitude"], c=df["price_capped"], cmap=PRICE_CMAP, s=30,
                    alpha=0.85, edgecolor=BG, linewidth=0.3)
    ax.set_aspect(1 / np.cos(np.radians(df["latitude"].mean())))
    cb = fig.colorbar(sc, ax=ax, shrink=0.85)
    cb.set_label("Nightly price (USD, capped)", color=TEXT)
    cb.ax.tick_params(colors=MUTED, labelsize=8)
    style_axes(ax, "Geographical Distribution of Listings", "Longitude", "Latitude",
               "Real latitude and longitude, coloured by price")
    ax.legend(handles=[], title=f"{len(df)} listings", facecolor=BG, edgecolor=GRID, labelcolor=TEXT, loc="upper left").get_title().set_color(TEXT)
    return fig


def c_neigh_price(df):
    fig, ax = new_fig()
    g = df.groupby("neighbourhood")["price_capped"].agg(["mean", "count"])
    g = g[g["count"] >= 3].sort_values("mean")
    if g.empty:
        return empty_chart("Average Price by Neighbourhood")
    colors = [PRICE_CMAP(v) for v in np.linspace(0, 1, len(g))]
    bars = ax.barh(g.index, g["mean"], color=colors, height=0.65)
    for b, (_, r) in zip(bars, g.iterrows()):
        ax.text(r["mean"] + g["mean"].max() * 0.01, b.get_y() + b.get_height() / 2, f"${r['mean']:.0f}  (n={int(r['count'])})",
                va="center", color=TEXT, fontsize=8)
    ax.set_xlim(0, g["mean"].max() * 1.22)
    style_axes(ax, "Average Price by Neighbourhood", "Average nightly price (USD)", "Neighbourhood (ward)",
               "Wards with at least 3 listings, prices capped at the IQR fence")
    ax.grid(axis="y", visible=False)
    return fig


def c_property_types(df):
    fig, ax = new_fig()
    g = df["property_type"].value_counts().head(10).iloc[::-1]
    bars = ax.barh([short(i, 30) for i in g.index], g.values, color=PURPLE, height=0.65)
    for b, v in zip(bars, g.values):
        ax.text(v + g.max() * 0.01, b.get_y() + b.get_height() / 2, str(v), va="center", color=TEXT, fontsize=9)
    ax.set_xlim(0, g.max() * 1.12)
    style_axes(ax, "Listings by Property Type", "Number of listings", "Property type", "Ten most common types")
    ax.grid(axis="y", visible=False)
    return fig


def c_avail_room(df):
    fig, ax = new_fig()
    g = df.groupby("room_type")["availability_365"].mean().sort_values(ascending=False)
    pal = room_palette(g.index)
    bars = ax.bar(g.index, g.values, color=[pal[i] for i in g.index], width=0.55, edgecolor=WHITE, linewidth=0.4)
    for b, v in zip(bars, g.values):
        ax.text(b.get_x() + b.get_width() / 2, v, f"{v:.0f} days", ha="center", va="bottom", color=TEXT, fontsize=9)
    ax.set_ylim(0, 400)
    style_axes(ax, "Average Availability by Room Type", "Room type", "Average days available per year")
    return fig


CHARTS = OrderedDict([
    ("avg_price_room", ("Average Price by Room Type", "bar", c_avg_price_room)),
    ("room_pie", ("Distribution of Room Types", "pie", c_room_pie)),
    ("price_hist", ("Distribution of Listing Prices", "histogram", c_price_hist)),
    ("top_neighbourhoods", ("Top 10 Neighbourhoods by Listing Count", "horizontal bar", c_top_neigh)),
    ("box_room", ("Price Comparison Across Room Types", "box plot", c_box_room)),
    ("scatter_availability", ("Price versus Availability", "scatter plot", c_scatter_avail)),
    ("heatmap", ("Correlation Between Numerical Variables", "heatmap", c_heatmap)),
    ("geo_scatter", ("Geographical Distribution of Listings", "geographical scatter", c_geo)),
    ("neighbourhood_price", ("Average Price by Neighbourhood", "horizontal bar", c_neigh_price)),
    ("property_types", ("Listings by Property Type", "horizontal bar", c_property_types)),
    ("availability_room", ("Average Availability by Room Type", "bar", c_avail_room)),
])
REQUIRED = list(CHARTS)[:8]
_cache = OrderedDict()


def render_png(name, args=None):
    """Draw one chart (with the given filters) and return PNG bytes. Results are cached."""
    if name not in CHARTS:
        raise KeyError(name)
    key = (name, tuple(sorted((args or {}).items())))
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]
    title, _, func = CHARTS[name]
    df = load_df(args)
    fig = empty_chart(title) if df.empty else func(df)
    buf = io.BytesIO()
    fig.savefig(buf, format="png", facecolor=fig.get_facecolor(), bbox_inches="tight", pad_inches=0.25)
    _cache[key] = buf.getvalue()
    if len(_cache) > 120:
        _cache.popitem(last=False)
    return _cache[key]


def save_default_charts():
    CHART_DIR.mkdir(parents=True, exist_ok=True)
    for name in CHARTS:
        (CHART_DIR / f"{name}.png").write_bytes(render_png(name))
    return list(CHARTS)


if __name__ == "__main__":
    for n in save_default_charts():
        print("saved static/charts/%s.png" % n)
