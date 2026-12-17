"""
preprocessing.py  -  StayScope data cleaning pipeline
=====================================================
Reads  data/raw_airbnb.csv        (Inside Airbnb "listings.csv", 90 columns)
Writes data/cleaned_airbnb.csv    (cleaned + encoded + derived features)
       data/preprocessing_summary.json  (numbers shown on the website)

Run:  python preprocessing.py

Every step below states WHY it is done, so it can be explained in a viva.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

BASE = Path(__file__).resolve().parent
RAW_CSV = BASE / "data" / "raw_airbnb.csv"
CLEAN_CSV = BASE / "data" / "cleaned_airbnb.csv"
SUMMARY_JSON = BASE / "data" / "preprocessing_summary.json"

# Raw column name -> project column name. Only these 18 of the 90 raw columns are needed.
KEEP = {
    "id": "listing_id",
    "name": "property_name",
    "host_id": "host_id",
    "host_name": "host_name",
    "neighbourhood_group_cleansed": "neighbourhood_group",
    "neighbourhood_cleansed": "neighbourhood",
    "latitude": "latitude",
    "longitude": "longitude",
    "property_type": "property_type",
    "room_type": "room_type",
    "accommodates": "accommodates",
    "bedrooms": "bedrooms",
    "price": "price",
    "minimum_nights": "minimum_nights",
    "number_of_reviews": "number_of_reviews",
    "reviews_per_month": "reviews_per_month",
    "review_scores_rating": "review_scores_rating",
    "availability_365": "availability_365",
}


def iqr_fences(series: pd.Series):
    """Return (Q1, Q3, IQR, lower fence, upper fence) using the 1.5 x IQR rule."""
    q1, q3 = series.quantile(0.25), series.quantile(0.75)
    iqr = q3 - q1
    return float(q1), float(q3), float(iqr), float(q1 - 1.5 * iqr), float(q3 + 1.5 * iqr)


# Invisible Unicode marks (zero-width and direction marks). Built from real characters, not "\\u" escapes,
# because pandas' pyarrow string engine (used on many Windows installs) does not understand "\\u" in patterns.
INVISIBLE = "[" + "".join(chr(c) for c in list(range(0x200B, 0x2010)) + list(range(0x2060, 0x206A)) + [0xFEFF]) + "]"


def clean_text(s: pd.Series) -> pd.Series:
    """Trim spaces and collapse repeated spaces."""
    # also removes invisible Unicode control marks (e.g. U+2068/U+2069) that the source puts around some host names
    s = s.astype("string").str.replace(INVISIBLE, "", regex=True)
    return s.str.strip().str.replace(r"\s+", " ", regex=True)


def run():
    steps = []  # list of {step, action, reason, result}

    # ------------------------------------------------------------------ 1. LOAD
    raw = pd.read_csv(RAW_CSV)
    raw_rows, raw_cols = raw.shape
    df = raw[list(KEEP)].rename(columns=KEEP).copy()
    steps.append({
        "step": "Load and select columns",
        "action": f"Loaded the raw CSV ({raw_rows} rows, {raw_cols} columns) and kept the {len(KEEP)} columns needed for the analysis.",
        "reason": "The other columns (URLs, long descriptions, host text, scraping metadata) do not help price, location or availability analysis.",
        "result": f"{len(KEEP)} columns kept",
    })

    # Raw snapshot for the 'raw vs cleaned' comparison (original formatting is kept).
    raw_sample = df.head(6).astype(object).where(df.head(6).notna(), None).to_dict("records")
    missing_before = {c: int(df[c].isna().sum()) for c in df.columns}
    # neighbourhood_group is completely empty in this dataset - recorded as a limitation.
    group_all_missing = bool(df["neighbourhood_group"].isna().all())

    # ------------------------------------------------------------ 2. DUPLICATES
    n0 = len(df)
    df = df.drop_duplicates()                           # identical rows
    df = df.drop_duplicates(subset="listing_id")        # the same listing twice
    duplicates_removed = n0 - len(df)
    steps.append({
        "step": "Remove duplicates",
        "action": "Dropped fully identical rows and repeated listing IDs.",
        "reason": "A listing counted twice would inflate counts and distort averages.",
        "result": f"{duplicates_removed} duplicate records removed",
    })

    # ---------------------------------------------- 3. INCONSISTENT TEXT VALUES
    inconsistent_fixed = 0
    for col in ["property_name", "host_name", "neighbourhood", "property_type", "room_type"]:
        before = df[col].astype("string")
        after = clean_text(df[col])
        if col in ("host_name", "neighbourhood"):
            after = after.str.title()                   # "SIXTH WARD" -> "Sixth Ward"
        inconsistent_fixed += int((before.fillna("") != after.fillna("")).sum())
        df[col] = after
    df["room_type"] = df["room_type"].replace({"Entire home/apt": "Entire home/apt"})  # keep Airbnb's official label
    steps.append({
        "step": "Correct inconsistent text",
        "action": "Trimmed extra spaces, removed invisible Unicode marks around some host names, and converted ALL-CAPS ward names and host names to Title Case.",
        "reason": "'SIXTH WARD' and 'Sixth Ward' would be treated as two different groups in filters and GROUP BY queries.",
        "result": f"{inconsistent_fixed} text values standardised",
    })

    # ------------------------------------------------------------ 4. PRICE CLEAN
    price_text = df["price"].astype("string")
    currency_cells = int(price_text.str.contains(r"[$,]", regex=True, na=False).sum())
    df["price"] = pd.to_numeric(price_text.str.replace(r"[$,\s]", "", regex=True), errors="coerce")
    invalid_price = int((df["price"] <= 0).sum())
    df.loc[df["price"] <= 0, "price"] = np.nan
    price_missing = int(df["price"].isna().sum())
    n1 = len(df)
    df = df.dropna(subset=["price"])
    price_rows_dropped = n1 - len(df)
    steps.append({
        "step": "Clean price column",
        "action": f"Removed '$' and ',' symbols from {currency_cells} price values and converted the column to numbers. Listings with no valid price were removed.",
        "reason": "Price is the main variable of the project. A missing price cannot be estimated honestly, so those rows are excluded instead of filled with a guess.",
        "result": f"{price_rows_dropped} listings without a valid price removed ({invalid_price} were zero or negative)",
    })

    # ------------------------------------------------------- 5. MISSING VALUES
    handled = {}
    n_nights = int(df["minimum_nights"].isna().sum())
    df["minimum_nights"] = df["minimum_nights"].fillna(df["minimum_nights"].median())
    handled["minimum_nights"] = n_nights

    mask_zero = df["reviews_per_month"].isna() & (df["number_of_reviews"] == 0)
    handled["reviews_per_month"] = int(mask_zero.sum())
    df.loc[mask_zero, "reviews_per_month"] = 0.0
    remaining_rpm = int(df["reviews_per_month"].isna().sum())
    df["reviews_per_month"] = df["reviews_per_month"].fillna(0.0)
    handled["reviews_per_month"] += remaining_rpm

    n_group = int(df["neighbourhood_group"].isna().sum())
    df["neighbourhood_group"] = df["neighbourhood_group"].astype("object").fillna("Not provided")
    handled["neighbourhood_group"] = n_group

    for col in ["host_name", "property_name"]:
        n_missing = int(df[col].isna().sum())
        df[col] = df[col].fillna("Unknown")
        handled[col] = n_missing

    rating_missing = int(df["review_scores_rating"].isna().sum())  # left as NULL on purpose
    steps.append({
        "step": "Handle missing values",
        "action": "minimum_nights -> median; reviews_per_month -> 0 when the listing has no reviews; neighbourhood_group -> 'Not provided'; review_scores_rating is left empty (NULL).",
        "reason": "A listing with zero reviews genuinely has zero reviews per month. A rating of 0 would be wrong for an unrated listing, so NULL is kept and ignored by averages. The source file has no neighbourhood group at all, so it is labelled honestly instead of invented.",
        "result": f"{sum(handled.values())} values filled; {rating_missing} ratings kept as NULL",
    })

    # ------------------------------------------------- 6. TYPES AND VALIDATION
    avail_invalid = int(((df["availability_365"] < 0) | (df["availability_365"] > 365)).sum())
    df["availability_365"] = df["availability_365"].clip(0, 365)
    geo_invalid = int((~df["latitude"].between(-90, 90) | ~df["longitude"].between(-180, 180)).sum())
    df = df[df["latitude"].between(-90, 90) & df["longitude"].between(-180, 180)]
    for col in ["listing_id", "host_id", "accommodates", "bedrooms", "minimum_nights",
                "number_of_reviews", "availability_365"]:
        df[col] = df[col].astype("int64")
    df["price"] = df["price"].round(2)
    steps.append({
        "step": "Validate ranges and convert data types",
        "action": "Checked availability_365 is within 0-365, latitude/longitude are valid, and converted IDs and counts to integers.",
        "reason": "Wrong data types break sorting and maths; impossible availability or coordinates would give wrong charts and maps.",
        "result": f"{avail_invalid} invalid availability values, {geo_invalid} invalid coordinates found",
    })

    # ---------------------------------------------------------- 7. OUTLIERS (IQR)
    q1, q3, iqr, lo, hi = iqr_fences(df["price"])
    price_outliers = int((df["price"] > hi).sum())
    df["is_price_outlier"] = (df["price"] > hi).astype(int)
    df["price_capped"] = df["price"].clip(upper=hi).round(2)   # winsorised copy for statistics

    mq1, mq3, miqr, mlo, mhi = iqr_fences(df["minimum_nights"])
    nights_outliers = int((df["minimum_nights"] > mhi).sum())
    df["minimum_nights_capped"] = df["minimum_nights"].clip(upper=mhi).astype(int)
    outliers_handled = price_outliers + nights_outliers
    steps.append({
        "step": "Detect and handle outliers (IQR method)",
        "action": f"Price fences: Q1={q1:.2f}, Q3={q3:.2f}, IQR={iqr:.2f}, upper fence={hi:.2f}. Listings above the fence are flagged (is_price_outlier) and a capped copy (price_capped) is created. The same rule is applied to minimum_nights.",
        "reason": "Expensive listings can be real, so they are NOT deleted. The original price is kept for KPIs and the listing table; the capped price is used where one extreme value would distort a histogram, average or correlation.",
        "result": f"{price_outliers} price outliers and {nights_outliers} minimum-night outliers flagged and capped, 0 deleted",
    })

    # ------------------------------------------------------- 8. DERIVED FEATURES
    p25, p50, p75 = df["price"].quantile([0.25, 0.5, 0.75]).tolist()
    df["price_category"] = pd.cut(df["price"], [-np.inf, p25, p50, p75, np.inf],
                                  labels=["Budget", "Standard", "Premium", "Luxury"]).astype("string")
    df["availability_category"] = pd.cut(df["availability_365"], [-1, 90, 250, 365],
                                         labels=["Low (0-90)", "Medium (91-250)", "High (251-365)"]).astype("string")
    df["price_per_guest"] = (df["price"] / df["accommodates"].clip(lower=1)).round(2)
    type_counts = df["property_type"].value_counts()
    common = type_counts[type_counts >= 10].index
    df["property_group"] = df["property_type"].where(df["property_type"].isin(common), "Other")
    steps.append({
        "step": "Create derived features",
        "action": "Added price_category (quartiles of price), availability_category (0-90, 91-250, 251-365 days), price_per_guest and property_group (types with fewer than 10 listings become 'Other').",
        "reason": "Categories make it easy to compare affordable and expensive listings and to filter; grouping rare property types keeps encoding and charts readable.",
        "result": "4 new analysis columns",
    })

    # ----------------------------------------------------------- 9. ONE-HOT ENCODING
    encoded = pd.get_dummies(df[["room_type", "property_group", "price_category", "availability_category"]],
                             prefix=["rt", "pg", "pc", "ac"], dtype=int)
    encoded.columns = [c.replace("/", "_").replace(" ", "_").replace("(", "").replace(")", "").replace("-", "_")
                       .lower() for c in encoded.columns]
    out = pd.concat([df, encoded], axis=1)           # original categories are kept for the dashboard filters
    steps.append({
        "step": "One-hot encoding",
        "action": f"Created {encoded.shape[1]} binary columns from room_type, property_group, price_category and availability_category.",
        "reason": "Machine-learning style analysis needs numbers, not text. The original text columns are kept, because the website filters need readable labels.",
        "result": f"{encoded.shape[1]} encoded columns",
    })

    # ------------------------------------------------------------------ 10. SAVE
    out = out.sort_values("listing_id").reset_index(drop=True)
    out.to_csv(CLEAN_CSV, index=False)

    missing_after = {c: int(out[c].isna().sum()) for c in ["price", "minimum_nights", "reviews_per_month",
                                                            "neighbourhood_group", "review_scores_rating"]}
    sample_ids = [r["listing_id"] for r in raw_sample if r["listing_id"] in set(out["listing_id"])]
    cleaned_sample = (out[out["listing_id"].isin(sample_ids)][list(KEEP.values())].head(6)
                      .astype(object).where(lambda x: x.notna(), None).to_dict("records"))

    summary = {
        "raw_records": int(raw_rows),
        "raw_columns": int(raw_cols),
        "columns_kept": len(KEEP),
        "cleaned_records": int(len(out)),
        "cleaned_columns": int(out.shape[1]),
        "duplicates_removed": int(duplicates_removed),
        "price_rows_removed": int(price_rows_dropped),
        "missing_values_handled": int(sum(handled.values())),
        "missing_by_column": handled,
        "missing_before": {k: v for k, v in missing_before.items() if v > 0},
        "missing_after": missing_after,
        "inconsistent_fixed": int(inconsistent_fixed),
        "currency_cells_cleaned": currency_cells,
        "invalid_availability": avail_invalid,
        "outliers_handled": int(outliers_handled),
        "price_outliers": price_outliers,
        "minimum_nights_outliers": nights_outliers,
        "price_iqr": {"q1": q1, "q3": q3, "iqr": iqr, "lower_fence": lo, "upper_fence": hi},
        "nights_iqr": {"q1": mq1, "q3": mq3, "iqr": miqr, "lower_fence": mlo, "upper_fence": mhi},
        "price_category_thresholds": {"p25": p25, "p50": p50, "p75": p75},
        "encoded_columns": list(encoded.columns),
        "encoding_method": "One-hot encoding (pandas.get_dummies) on room_type, property_group, price_category, availability_category",
        "neighbourhood_group_all_missing_in_source": group_all_missing,
        "steps": steps,
        "raw_sample": raw_sample,
        "cleaned_sample": cleaned_sample,
        "limitations": [
            "The source file has no neighbourhood_group values, so every listing is labelled 'Not provided'. Analysis uses the 15 city wards (neighbourhood) instead.",
            "The dataset has 500 listings from a single city, so results describe that city only.",
            "Prices are the nightly prices shown at scrape time (2026-09-16) and may differ from real booking prices.",
        ],
    }
    SUMMARY_JSON.write_text(json.dumps(summary, indent=2, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    return summary


def print_summary(s):
    line = "=" * 58
    print(line + "\n  STAYSCOPE PREPROCESSING SUMMARY\n" + line)
    print(f"  Original records ........... {s['raw_records']}")
    print(f"  Cleaned records ............ {s['cleaned_records']}")
    print(f"  Duplicates removed ......... {s['duplicates_removed']}")
    print(f"  Listings without price ..... {s['price_rows_removed']} (removed)")
    print(f"  Missing values handled ..... {s['missing_values_handled']}")
    print(f"  Inconsistent values fixed .. {s['inconsistent_fixed']}")
    print(f"  Outliers handled (IQR) ..... {s['outliers_handled']} (flagged + capped, none deleted)")
    print(f"  Encoded columns ............ {len(s['encoded_columns'])}")
    print(line)
    for st in s["steps"]:
        print(f"- {st['step']}: {st['result']}")
    print(f"\nSaved: {CLEAN_CSV.relative_to(BASE)}  and  {SUMMARY_JSON.relative_to(BASE)}")


if __name__ == "__main__":
    print_summary(run())
