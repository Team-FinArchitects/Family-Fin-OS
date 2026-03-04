FROM python:3.12-slim

# System deps for pdfplumber (poppler) and psycopg2
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        libpq-dev \
        poppler-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies first (cached layer)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy source
COPY . .

EXPOSE 8000

# Wait for Postgres then start (handled by docker-compose depends_on + healthcheck)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
