"""Gunicorn settings for Render. Start with:  gunicorn -c gunicorn.conf.py app:app"""
import os

bind = f"0.0.0.0:{os.environ.get('PORT', '10000')}"
workers = int(os.environ.get("WEB_CONCURRENCY", 2))   # the app is read-only, so several workers are safe
threads = 2
timeout = 120          # chart generation can take a few seconds on a free instance
accesslog = "-"
preload_app = True     # loads the app (and creates the DB if missing) once
