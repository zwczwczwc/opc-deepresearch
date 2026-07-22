"""
STORM Research Server - FastAPI wrapper for knowledge-storm with JinaRM.

Exposes:
    POST /report/          - Start async report generation (GPT Researcher-compatible interface)
    GET  /api/reports/{id} - Poll report status

LLM backend: clawbot:11434/v1 (OpenAI-compatible, model deepseek-v4-pro)
Search backend: clawbot:11434/v1/searches/jina-searcher + jina-reader
"""

import json
import logging
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Dict, Optional

# Monkey-patch requests to add short timeouts for Wikipedia (unreachable in this env)
# This prevents 5s+ connect timeouts from blocking the research pipeline
import requests as _requests
_original_request = _requests.Session.request

def _patched_request(self, method, url, **kwargs):
    if 'wikipedia.org' in url and 'timeout' not in kwargs:
        kwargs['timeout'] = (2, 10)  # 2s connect, 10s read
    return _original_request(self, method, url, **kwargs)

_requests.Session.request = _patched_request

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from knowledge_storm import (
    STORMWikiRunner,
    STORMWikiRunnerArguments,
    STORMWikiLMConfigs,
)
from knowledge_storm.lm import LitellmModel
from knowledge_storm.utils import truncate_filename

# Import our custom Jina retriever
from jina_rm import JinaRM

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("storm_server")

# ---------------------------------------------------------------------------
# Configuration from environment
# ---------------------------------------------------------------------------
LLM_API_BASE = os.getenv("LLM_API_BASE", "http://clawbot:11434/v1")
LLM_MODEL = os.getenv("LLM_MODEL", "deepseek-v4-pro")
LLM_MODEL_FAST = os.getenv("LLM_MODEL_FAST", "deepseek-v4-flash")
CLAWBOT_URL = os.getenv("CLAWBOT_URL", "http://clawbot:11434")
OUTPUT_DIR = os.getenv("OUTPUT_DIR", "/tmp/storm_reports")
SEARCH_TOP_K = int(os.getenv("SEARCH_TOP_K", "3"))
MAX_CONV_TURN = int(os.getenv("MAX_CONV_TURN", "3"))
MAX_PERSPECTIVE = int(os.getenv("MAX_PERSPECTIVE", "3"))
MAX_THREAD_NUM = int(os.getenv("MAX_THREAD_NUM", "3"))

# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------
app = FastAPI(title="STORM Research Server", version="1.0.0")

# In-memory report store
reports: Dict[str, dict] = {}
reports_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Request/Response models (GPT Researcher-compatible)
# ---------------------------------------------------------------------------
class ResearchRequest(BaseModel):
    task: str  # The research topic/question
    report_type: str = "research_report"  # research_report, detailed_report, etc.
    tone: str = "objective"  # writing tone
    max_sections: int = 5
    depth: str = "standard"  # standard, deep


class ResearchResponse(BaseModel):
    research_id: str


class ReportStatus(BaseModel):
    research_id: str
    status: str  # "running", "completed", "failed"
    report: Optional[str] = None
    error: Optional[str] = None
    citations: list = []


# ---------------------------------------------------------------------------
# Build STORM runner
# ---------------------------------------------------------------------------
def build_runner():
    """Construct a STORMWikiRunner configured with clawbot LLM + JinaRM."""
    lm_configs = STORMWikiLMConfigs()

    # Use LitellmModel with custom api_base for clawbot
    # All models point to the same clawbot endpoint, differentiated by model name
    lm_kwargs = {
        "api_key": "not-needed",  # clawbot doesn't require an API key
        "api_base": LLM_API_BASE,
        "temperature": 0,
        "top_p": 1,
    }

    conv_simulator_lm = LitellmModel(
        model=f"openai/{LLM_MODEL_FAST}", max_tokens=4096, **lm_kwargs
    )
    question_asker_lm = LitellmModel(
        model=f"openai/{LLM_MODEL_FAST}", max_tokens=4096, **lm_kwargs
    )
    outline_gen_lm = LitellmModel(
        model=f"openai/{LLM_MODEL}", max_tokens=16384, **lm_kwargs
    )
    article_gen_lm = LitellmModel(
        model=f"openai/{LLM_MODEL}", max_tokens=16384, **lm_kwargs
    )
    article_polish_lm = LitellmModel(
        model=f"openai/{LLM_MODEL}", max_tokens=16384, **lm_kwargs
    )

    lm_configs.set_conv_simulator_lm(conv_simulator_lm)
    lm_configs.set_question_asker_lm(question_asker_lm)
    lm_configs.set_outline_gen_lm(outline_gen_lm)
    lm_configs.set_article_gen_lm(article_gen_lm)
    lm_configs.set_article_polish_lm(article_polish_lm)

    engine_args = STORMWikiRunnerArguments(
        output_dir=OUTPUT_DIR,
        max_conv_turn=MAX_CONV_TURN,
        max_perspective=MAX_PERSPECTIVE,
        search_top_k=SEARCH_TOP_K,
        max_thread_num=MAX_THREAD_NUM,
        retrieve_top_k=SEARCH_TOP_K,
    )

    # JinaRM: dspy.Retrieve subclass — STORMWikiRunner wraps it in Retriever internally
    jina_rm = JinaRM(k=SEARCH_TOP_K, clawbot_url=CLAWBOT_URL)

    runner = STORMWikiRunner(engine_args, lm_configs, jina_rm)
    return runner


# ---------------------------------------------------------------------------
# Background research worker
# ---------------------------------------------------------------------------
def run_research(research_id: str, task: str):
    """Run STORM research in background thread."""
    try:
        with reports_lock:
            reports[research_id]["status"] = "running"

        runner = build_runner()
        runner.run(
            topic=task,
            do_research=True,
            do_generate_outline=True,
            do_generate_article=True,
            do_polish_article=True,
        )

        runner.post_run()

        # Read generated article
        # Must match STORM library's directory naming: truncate_filename(topic.replace(" ", "_").replace("/", "_"))
        topic_slug = truncate_filename(task.replace(" ", "_").replace("/", "-"))
        article_path = Path(OUTPUT_DIR) / topic_slug / "storm_gen_article_polished.txt"
        if not article_path.exists():
            article_path = (
                Path(OUTPUT_DIR) / topic_slug / "storm_gen_article.txt"
            )

        report_text = ""
        if article_path.exists():
            report_text = article_path.read_text(encoding="utf-8")

        # Read citations
        citations = []
        url_path = Path(OUTPUT_DIR) / topic_slug / "url_to_info.json"
        if url_path.exists():
            with open(url_path) as f:
                url_data = json.load(f)
                citations = [
                    {"url": url, "title": info.get("title", "")}
                    for url, info in url_data.items()
                ]

        with reports_lock:
            reports[research_id]["status"] = "completed"
            reports[research_id]["report"] = report_text
            reports[research_id]["citations"] = citations

        logger.info(f"Research {research_id} completed: {len(report_text)} chars")

    except Exception as e:
        logger.exception(f"Research {research_id} failed: {e}")
        with reports_lock:
            reports[research_id]["status"] = "failed"
            reports[research_id]["error"] = str(e)


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------
@app.post("/report/", response_model=ResearchResponse)
async def start_report(request: ResearchRequest):
    """Start async STORM research. Compatible with GPT Researcher interface."""
    research_id = str(uuid.uuid4())

    with reports_lock:
        reports[research_id] = {
            "research_id": research_id,
            "status": "queued",
            "report": None,
            "error": None,
            "citations": [],
            "task": request.task,
            "created_at": time.time(),
        }

    thread = threading.Thread(
        target=run_research,
        args=(research_id, request.task),
        daemon=True,
    )
    thread.start()

    logger.info(f"Started research {research_id} for topic: {request.task}")
    return ResearchResponse(research_id=research_id)


@app.get("/api/reports/{research_id}", response_model=ReportStatus)
async def get_report_status(research_id: str):
    """Poll report generation status."""
    with reports_lock:
        report = reports.get(research_id)

    if report is None:
        raise HTTPException(status_code=404, detail="Research ID not found")

    return ReportStatus(
        research_id=research_id,
        status=report["status"],
        report=report.get("report"),
        error=report.get("error"),
        citations=report.get("citations", []),
    )


@app.get("/health")
async def health():
    return {"status": "healthy", "service": "storm-server"}


if __name__ == "__main__":
    import uvicorn

    Path(OUTPUT_DIR).mkdir(parents=True, exist_ok=True)
    logger.info(f"Starting STORM server on port 8004")
    logger.info(f"LLM API: {LLM_API_BASE}, Model: {LLM_MODEL}")
    logger.info(f"Clawbot: {CLAWBOT_URL}")
    uvicorn.run(app, host="0.0.0.0", port=8004)