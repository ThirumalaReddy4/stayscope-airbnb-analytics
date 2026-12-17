"""Draws docs/pipeline_flow.png and docs/architecture.png with Matplotlib. Run: python docs/make_diagrams.py"""
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
from matplotlib.figure import Figure
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

OUT = Path(__file__).resolve().parent
BG, CY, PU, CO, TX = "#0B1120", "#00E5FF", "#8B5CF6", "#FF5A5F", "#E6EDF7"


def box(ax, x, y, w, h, title, sub="", color=CY):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.12", fc="#121c3a", ec=color, lw=1.8))
    ax.text(x + w / 2, y + h * (0.62 if sub else 0.5), title, ha="center", va="center", color="white", fontsize=10.5, fontweight="bold")
    if sub:
        ax.text(x + w / 2, y + h * 0.28, sub, ha="center", va="center", color="#9fb2d8", fontsize=8)


def arrow(ax, p, q, color=PU, style="-|>", rad=0.0):
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle=style, mutation_scale=16, color=color, lw=1.8, connectionstyle=f"arc3,rad={rad}"))


def pipeline():
    fig = Figure(figsize=(14, 5.6), dpi=130, facecolor=BG); ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 14); ax.set_ylim(0, 5.6); ax.axis("off")
    ax.text(7, 5.2, "StayScope Data Engineering Workflow", ha="center", color="white", fontsize=16, fontweight="bold")
    steps = [("1 Data Collection", "Inside Airbnb CSV"), ("2 Raw Dataset", "data/raw_airbnb.csv"), ("3 Data Cleaning", "preprocessing.py"), ("4 Transformation\n& Encoding", "one-hot, derived columns"), ("5 SQLite Database", "airbnb.db / schema.sql"),
             ("6 SQL Analysis", "queries.sql (12 queries)"), ("7 Flask Backend", "app.py REST API"), ("8 Data Visualization", "Matplotlib + Seaborn"), ("9 Interactive Frontend", "Three.js, GSAP, CSS"), ("10 Deployment", "GitHub + Render")]
    cols = [CY, CY, PU, PU, CO]
    for i, (t, s) in enumerate(steps):
        row, col = divmod(i, 5)
        x = 0.5 + (col if row == 0 else 4 - col) * 2.7; y = 3.0 if row == 0 else 0.7
        box(ax, x, y, 2.2, 1.3, t, s, cols[col] if row == 0 else [PU, CO, CY, PU, CO][col]); steps[i] = (x, y)
    for i in range(9):
        (x1, y1), (x2, y2) = steps[i], steps[i + 1]
        if i == 4: arrow(ax, (x1 + 1.1, y1), (x2 + 1.1, y2 + 1.3))
        elif y1 == 3.0: arrow(ax, (x1 + 2.2, y1 + 0.65), (x2, y2 + 0.65))
        else: arrow(ax, (x1, y1 + 0.65), (x2 + 2.2, y2 + 0.65))
    fig.savefig(OUT / "pipeline_flow.png", facecolor=BG)


def architecture():
    fig = Figure(figsize=(14, 7.2), dpi=130, facecolor=BG); ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 14); ax.set_ylim(0, 7.2); ax.axis("off")
    ax.text(7, 6.85, "StayScope System Architecture", ha="center", color="white", fontsize=16, fontweight="bold")
    def layer(y, label, color):
        ax.add_patch(FancyBboxPatch((0.3, y), 13.4, 1.55, boxstyle="round,pad=0.02,rounding_size=0.15", fc="none", ec=color, lw=1, ls="--"))
        ax.text(0.5, y + 1.3, label, color=color, fontsize=9, fontweight="bold")
    layer(5.0, "PRESENTATION LAYER  (browser)", CY); layer(2.8, "APPLICATION LAYER  (Flask + Gunicorn on Render)", PU); layer(0.5, "DATA LAYER", CO)
    for i, (t, s) in enumerate([("HTML5 + CSS3", "glassmorphism UI"), ("JavaScript + GSAP", "filters, counters, tables"), ("Three.js", "3D globe + explorer"), ("Lucide Icons", "navigation icons")]):
        box(ax, 0.8 + i * 3.2, 5.1, 2.8, 1.0, t, s, CY)
    for i, (t, s) in enumerate([("app.py", "routes + 15 API endpoints"), ("database.py", "filters + parameterised SQL"), ("visualizations.py", "Matplotlib + Seaborn PNGs"), ("preprocessing.py", "Pandas + NumPy cleaning")]):
        box(ax, 0.8 + i * 3.2, 2.9, 2.8, 1.0, t, s, PU)
    for i, (t, s) in enumerate([("raw_airbnb.csv", "Inside Airbnb, 500 x 90"), ("cleaned_airbnb.csv", "467 rows, encoded"), ("airbnb.db (SQLite)", "listings + listings_encoded"), ("schema.sql / queries.sql", "DDL + 12 SQL queries")]):
        box(ax, 0.8 + i * 3.2, 0.6, 2.8, 1.0, t, s, CO)
    arrow(ax, (3.2, 4.0 + 1.0), (3.2, 3.9 + 0.0), CY, "<|-|>")
    ax.text(3.35, 4.55, "HTTP / JSON / PNG", color="#9fb2d8", fontsize=8)
    arrow(ax, (9.6, 2.9), (9.6, 1.65), PU, "<|-|>"); ax.text(9.75, 2.2, "read-only SQL", color="#9fb2d8", fontsize=8)
    arrow(ax, (6.4, 2.9), (6.4, 1.65), PU, "<|-|>")
    fig.savefig(OUT / "architecture.png", facecolor=BG)


if __name__ == "__main__":
    pipeline(); architecture(); print("saved pipeline_flow.png and architecture.png")
