# STORM Research Server (clawbot-jina edition)

Stanford OVAL STORM with clawbot jina-search backend and clawbot LLM.

## Architecture

- **LLM**: clawbot:11434/v1 (OpenAI-compatible, deepseek-v4-pro / deepseek-v4-flash)
- **Search**: clawbot jina-searcher + jina-reader (no API keys needed)
- **Framework**: knowledge-storm 1.1.1 + dspy-ai 2.4.9 + litellm
- **Server**: FastAPI on port 8004

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/report/` | Start research (body: `{"task": "topic", "report_type": "research_report", "tone": "objective"}`) |
| GET | `/api/reports/{id}` | Poll report status (returns status, report, citations) |
| GET | `/health` | Health check |

## Quick Start

```bash
# 1. Configure
cp .env.example .env
# Edit .env if needed (defaults work with clawbot)

# 2. Build and run
docker compose up -d --build

# 3. Start a research
curl -X POST http://localhost:8004/report/ \
  -H "Content-Type: application/json" \
  -d '{"task": "Latest developments in quantum computing", "report_type": "research_report", "tone": "objective"}'

# 4. Poll for results (use the research_id from step 3)
curl http://localhost:8004/api/reports/<research_id>
```

## Key Files

- `jina_rm.py` - Custom dspy.Retrieve using clawbot jina endpoints
- `storm_server.py` - FastAPI server with async report generation
- `Dockerfile` - Docker build
- `docker-compose.yml` - Docker Compose orchestration
- `requirements.txt` - Python dependencies
- `.env.example` - Environment configuration template

## Deployment Difficulty

**Medium**. STORM supports custom retrievers via dspy.Retrieve and custom LLM backends via litellm/LitellmModel. The `jina_rm.py` file cleanly extends dspy.Retrieve. The server wrapper is straightforward. No source patching required.