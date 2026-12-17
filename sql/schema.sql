-- =====================================================================
-- StayScope database schema  (SQLite)   file: database/airbnb.db
-- Tables are created by database.py, which loads data/cleaned_airbnb.csv
-- =====================================================================

DROP TABLE IF EXISTS listings_encoded;
DROP TABLE IF EXISTS listings;

-- Main analysis table: one row = one Airbnb listing (readable categories kept for filters)
CREATE TABLE listings (
    listing_id            INTEGER PRIMARY KEY,          -- unique Airbnb listing ID
    property_name         TEXT    NOT NULL,             -- listing title
    host_id               INTEGER NOT NULL,
    host_name             TEXT    NOT NULL,
    neighbourhood_group   TEXT    NOT NULL,             -- 'Not provided' in this source file
    neighbourhood         TEXT    NOT NULL,             -- city ward
    latitude              REAL    NOT NULL CHECK (latitude  BETWEEN -90  AND 90),
    longitude             REAL    NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    property_type         TEXT    NOT NULL,
    room_type             TEXT    NOT NULL,
    accommodates          INTEGER NOT NULL,
    bedrooms              INTEGER NOT NULL,
    price                 REAL    NOT NULL CHECK (price > 0),      -- nightly price, original value
    minimum_nights        INTEGER NOT NULL CHECK (minimum_nights >= 1),
    number_of_reviews     INTEGER NOT NULL DEFAULT 0,
    reviews_per_month     REAL    NOT NULL DEFAULT 0,
    review_scores_rating  REAL,                                    -- NULL = not rated
    availability_365      INTEGER NOT NULL CHECK (availability_365 BETWEEN 0 AND 365),
    is_price_outlier      INTEGER NOT NULL DEFAULT 0,              -- 1 = above the IQR upper fence
    price_capped          REAL    NOT NULL,                        -- price capped at the IQR fence
    minimum_nights_capped INTEGER NOT NULL,
    price_category        TEXT    NOT NULL,                        -- Budget / Standard / Premium / Luxury
    availability_category TEXT    NOT NULL,                        -- Low / Medium / High
    price_per_guest       REAL    NOT NULL,
    property_group        TEXT    NOT NULL                         -- common property types, rest = 'Other'
);

-- One-hot encoded copy of the categorical columns (same listing_id)
CREATE TABLE listings_encoded (
    listing_id                     INTEGER PRIMARY KEY REFERENCES listings(listing_id),
    rt_entire_home_apt             INTEGER NOT NULL,
    rt_private_room                INTEGER NOT NULL,
    rt_shared_room                 INTEGER NOT NULL,
    pg_entire_home                 INTEGER NOT NULL,
    pg_entire_rental_unit          INTEGER NOT NULL,
    pg_other                       INTEGER NOT NULL,
    pg_private_room_in_home        INTEGER NOT NULL,
    pg_private_room_in_rental_unit INTEGER NOT NULL,
    pg_room_in_hotel               INTEGER NOT NULL,
    pc_budget                      INTEGER NOT NULL,
    pc_luxury                      INTEGER NOT NULL,
    pc_premium                     INTEGER NOT NULL,
    pc_standard                    INTEGER NOT NULL,
    ac_high_251_365                INTEGER NOT NULL,
    ac_low_0_90                    INTEGER NOT NULL,
    ac_medium_91_250               INTEGER NOT NULL
);

CREATE INDEX idx_listings_neighbourhood ON listings(neighbourhood);
CREATE INDEX idx_listings_room_type     ON listings(room_type);
CREATE INDEX idx_listings_price         ON listings(price);
