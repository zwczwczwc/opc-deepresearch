FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for sentence-transformers and trafilatura
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first for layer caching
COPY requirements.txt .
# Install torch CPU-only first to avoid massive CUDA downloads (~5GB saved)
RUN pip install --no-cache-dir torch --extra-index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY jina_rm.py .
COPY storm_server.py .

# Create output directory
RUN mkdir -p /tmp/storm_reports

EXPOSE 8004

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:8004/health || exit 1

CMD ["python", "storm_server.py"]