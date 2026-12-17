-- =====================================================================
-- StayScope SQL analysis   (read-only SELECT queries, run on airbnb.db)
-- Each block starts with metadata comments that the website reads:
--   id / title / concepts / explain / param
-- Averages use price_capped (price limited at the IQR upper fence) so a few
-- extreme listings do not distort comparisons. MIN/MAX use the real price.
-- =====================================================================

-- id: q1
-- title: Total number of Airbnb listings
-- concepts: SELECT, COUNT
-- explain: Counts every row in the listings table after cleaning.
SELECT COUNT(*) AS total_listings
FROM listings;

-- id: q2
-- title: Average listing price
-- concepts: SELECT, AVG, MIN, MAX
-- explain: Summarises the nightly price: capped average plus the real minimum and maximum.
SELECT ROUND(AVG(price_capped), 2) AS avg_price_capped,
       MIN(price)                  AS min_price,
       MAX(price)                  AS max_price
FROM listings;

-- id: q3
-- title: Average price by room type
-- concepts: SELECT, GROUP BY, AVG, COUNT, ORDER BY
-- explain: Groups listings by room type and compares the average nightly price.
SELECT room_type,
       COUNT(*)                        AS listings,
       ROUND(AVG(price_capped), 2)     AS avg_price
FROM listings
GROUP BY room_type
ORDER BY avg_price DESC;

-- id: q4
-- title: Number of listings by neighbourhood
-- concepts: SELECT, GROUP BY, COUNT, ORDER BY
-- explain: Counts listings in each ward to show where Airbnb activity is concentrated.
SELECT neighbourhood,
       COUNT(*) AS listings
FROM listings
GROUP BY neighbourhood
ORDER BY listings DESC;

-- id: q5
-- title: Top five most expensive neighbourhoods
-- concepts: SELECT, GROUP BY, HAVING, AVG, ORDER BY, LIMIT
-- explain: Ranks wards by average price. HAVING keeps only wards with at least 5 listings so one listing cannot decide the ranking.
SELECT neighbourhood,
       COUNT(*)                    AS listings,
       ROUND(AVG(price_capped), 2) AS avg_price
FROM listings
GROUP BY neighbourhood
HAVING COUNT(*) >= 5
ORDER BY avg_price DESC
LIMIT 5;

-- id: q6
-- title: Top five most affordable neighbourhoods
-- concepts: SELECT, GROUP BY, HAVING, AVG, ORDER BY, LIMIT
-- explain: Same as the previous query but sorted ascending to find the cheapest wards.
SELECT neighbourhood,
       COUNT(*)                    AS listings,
       ROUND(AVG(price_capped), 2) AS avg_price
FROM listings
GROUP BY neighbourhood
HAVING COUNT(*) >= 5
ORDER BY avg_price ASC
LIMIT 5;

-- id: q7
-- title: Average availability by room type
-- concepts: SELECT, GROUP BY, AVG, MIN, MAX
-- explain: Shows how many days per year each room type is open for booking.
SELECT room_type,
       ROUND(AVG(availability_365), 1) AS avg_days_available,
       MIN(availability_365)           AS min_days,
       MAX(availability_365)           AS max_days
FROM listings
GROUP BY room_type
ORDER BY avg_days_available DESC;

-- id: q8
-- title: Most reviewed properties
-- concepts: SELECT, ORDER BY, LIMIT
-- explain: Lists the ten listings with the highest number of reviews, a sign of popularity.
SELECT property_name,
       neighbourhood,
       room_type,
       price,
       number_of_reviews
FROM listings
ORDER BY number_of_reviews DESC
LIMIT 10;

-- id: q9
-- title: Properties priced below a selected budget
-- concepts: SELECT, WHERE, ORDER BY, LIMIT, parameter
-- param: budget=100
-- explain: Uses a parameter (:budget) in the WHERE clause. Change the budget box above the results and run it again.
SELECT property_name,
       neighbourhood,
       room_type,
       price,
       number_of_reviews
FROM listings
WHERE price < :budget
ORDER BY number_of_reviews DESC, price ASC
LIMIT 15;

-- id: q10
-- title: Number of listings by property type
-- concepts: SELECT, GROUP BY, COUNT, AVG, ORDER BY
-- explain: Property type is available in this dataset, so listings can be compared by type.
SELECT property_type,
       COUNT(*)                    AS listings,
       ROUND(AVG(price_capped), 2) AS avg_price
FROM listings
GROUP BY property_type
ORDER BY listings DESC;

-- id: q11
-- title: Listings by price category
-- concepts: SELECT, GROUP BY, COUNT, MIN, MAX, ORDER BY
-- explain: Price categories were created in preprocessing from price quartiles. This query shows the price range inside each category.
SELECT price_category,
       COUNT(*)  AS listings,
       MIN(price) AS lowest,
       MAX(price) AS highest
FROM listings
GROUP BY price_category
ORDER BY lowest ASC;

-- id: q12
-- title: Hosts with more than one listing
-- concepts: SELECT, GROUP BY, HAVING, COUNT, AVG, ORDER BY, LIMIT
-- explain: Finds hosts who manage several listings, which may indicate professional hosts.
SELECT host_name,
       COUNT(*)                    AS listings,
       ROUND(AVG(price_capped), 2) AS avg_price
FROM listings
GROUP BY host_id
HAVING COUNT(*) > 1
ORDER BY listings DESC, avg_price DESC
LIMIT 10;
