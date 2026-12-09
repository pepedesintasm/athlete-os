FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY hybrid-ui.js hybrid_program.py sports_review.py sports_exchange.py sports-review-ui.js weekly_planner.py cloud_database.py server.py index.html account-runtime.js product-ui.js product-ui.css mobile-runtime.js mobile-worker.js offline.html manifest.webmanifest athlete-os-strava-icon.png ./
ENV HOST=0.0.0.0 PORT=10000 DATA_DIR=/var/data PYTHONUNBUFFERED=1
EXPOSE 10000
CMD ["python", "server.py"]
