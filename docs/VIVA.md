# StayScope – Viva Questions and Answers

Short, simple answers. Numbers are from this project's real data (467 cleaned listings).

## Project and dataset
**1. What does your project do?** It cleans a real Airbnb dataset, stores it in SQLite, analyses it with SQL, draws charts with Matplotlib and Seaborn, and shows everything on an interactive Flask website.

**2. Where did the data come from?** Inside Airbnb (`listings.csv`, licence CC BY 4.0), 500 listings and 90 columns, from Albany, New York.

**3. Is the data real or generated?** Real. Nothing is randomly generated. The 3D decorations on the home page (floating blocks, background dust) are only visuals; the building heights and every marker come from the dataset.

**4. Why is the neighbourhood group "Not provided"?** The source file has that column but it is empty. We did not invent values. We use the 15 city wards as the neighbourhood level and we state this limitation.

**5. Is property type available?** Yes, 21 types in the raw file (20 after cleaning), for example *Entire rental unit* (252 listings).

## Data preprocessing
**6. Why did you remove 33 listings?** They had no valid price. Price is the main variable, and guessing prices would create fake data.

**7. How did you handle missing values?** `minimum_nights` got the median; `reviews_per_month` became 0 when a listing has no reviews; the empty neighbourhood group was labelled "Not provided"; missing ratings stay NULL because 0 would be wrong.

**8. What is the IQR method?** Q1 is the 25th percentile and Q3 the 75th; IQR = Q3 − Q1. Values above Q3 + 1.5 × IQR (here $389.03) are outliers.

**9. Did you delete outliers?** No. Expensive listings can be real. We flag them (`is_price_outlier`) and make a capped copy (`price_capped`). KPIs show the real price; averages and charts use the capped price.

**10. What inconsistent data did you correct?** Extra spaces, hidden Unicode marks around host names, and ALL-CAPS ward names such as `SIXTH WARD` → `Sixth Ward`.

**11. What is one-hot encoding?** Turning a category into 0/1 columns, for example `rt_private_room = 1` for a private room. We encoded room type, property group, price category and availability category. The readable text columns are kept for the filters.

**12. What derived features did you create?** `price_category` (Budget, Standard, Premium, Luxury from price quartiles), `availability_category`, `price_per_guest` and `property_group`.

## Database and SQL
**13. Why SQLite?** It is a simple file database, needs no server, is free, and is perfect for a read-only analytics project.

**14. What tables do you have?** `listings` (25 columns, one row per listing, primary key `listing_id`) and `listings_encoded` (one-hot columns linked by `listing_id`).

**15. Name some SQL concepts you used.** SELECT, WHERE, GROUP BY, HAVING, ORDER BY, COUNT, AVG, MIN, MAX, LIMIT, ROUND, and a named parameter `:budget`.

**16. What is the difference between WHERE and HAVING?** WHERE filters rows before grouping; HAVING filters groups after grouping. We use `HAVING COUNT(*) >= 5` so tiny wards do not decide the ranking.

**17. How do you prevent SQL injection?** Every user value is passed as a `?` parameter. Only whitelisted column names go into the SQL text, sorting is checked against a list, and the database is opened read-only.

**18. Which ward is the most expensive?** *Eighth Ward*, about $252 per night on average (11 listings). The most affordable is *Eleventh Ward*, about $102 (38 listings).

## Visualisation
**19. Which charts did you make?** Bar, pie/donut, histogram, horizontal bar, box plot, scatter, heatmap and a geographical scatter plot (plus three extra ones).

**20. How do charts appear on the website?** Flask draws them with Matplotlib/Seaborn, encodes them as PNG and sends them through `/api/charts`. They are re-drawn when filters change.

**21. What does the heatmap show?** Correlations between numeric columns. Price is clearly related to guests (0.69) and bedrooms (0.50) and almost unrelated to availability (0.00).

**22. What is a box plot?** It shows the median, the middle 50% of values (the box) and outliers as dots. We use it to compare price across room types.

## Backend and frontend
**23. What is Flask?** A small Python web framework. `app.py` has the page routes and 15 API endpoints that return JSON, images or CSV.

**24. How do filters work end to end?** The browser sends the filter values in the URL; `build_where()` converts them into a parameterised SQL `WHERE` clause; every API and chart uses the same function, so all numbers stay consistent.

**25. What is the 3D part?** Three.js draws a globe and a location explorer in WebGL. Each dot is a real listing (latitude, longitude); each tall bar is a ward's average price. If WebGL is unsupported, the Matplotlib map is shown instead.

**26. How did you keep the website fast?** Three.js is loaded only when needed, drawing pauses when the canvas is off-screen, mobile/low-power devices get fewer particles, and reduced-motion users get no auto-animation.

## Deployment and testing
**27. How is it deployed?** On Render with Gunicorn. `render.yaml` runs `pip install`, `preprocessing.py` and `database.py` at build time, then `gunicorn -c gunicorn.conf.py app:app`. (It is **not** deployed yet – we do not claim a live URL.)

**28. What is Render's ephemeral filesystem?** Files written at run time are lost on restart. The app is read-only, and the database is rebuilt during the build and also stored in Git, so nothing is lost.

**29. How did you test it?** 44 automated tests with pytest (data, SQL, every API, filters, charts, export) and Playwright browser tests (filters, sorting, SQL terminal, 3D pipeline and explorer, WebGL fallback, mobile width), plus a Postman collection.

**30. What are the limitations and future work?** One city and 500 listings; no neighbourhood groups in the file; prices are scrape-time prices. Future work: more cities, time-based price trends, a prediction model.
