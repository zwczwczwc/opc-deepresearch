# OPC DeepResearch — Docker Image
# ===============================
# Multi-stage build: Python 3.11 + Node 20 + Claude Code CLI.
#
# Build:
#   docker build -t opc-deepresearch:1.0.0 .
#
# Run (interactive, with CC CLI authenticated):
#   docker run -it --rm \
#     -v $HOME/.claude:/home/node/.claude \
#     -v /tmp/shared:/tmp/shared \
#     opc-deepresearch:1.0.0
#
# Run (non-interactive, with research plan):
#   docker run --rm \
#     -v $HOME/.claude:/home/node/.claude \
#     -v /tmp/shared:/tmp/shared \
#     -v $(pwd)/my-plan.json:/app/research-plan.json:ro \
#     opc-deepresearch:1.0.0 \
#     node run-dag.js --researchPlanPath /app/research-plan.json --tier standard
#
# NOTE: This image contains the OPC orchestration layer only.
# The three research engine services (GPT Researcher, STORM, dzhng)
# and the LLM endpoint (clawbot) must be deployed separately.
# See docker-compose.yml for a full orchestration setup.

# ── Stage 1: Python + Node base ───────────────────────────────────────
FROM python:3.11-slim AS base

# Install Node.js 20 LTS
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Verify installations
RUN python3 --version && node --version && npm --version

# Create non-root user
RUN useradd --create-home --shell /bin/bash node

# ── Stage 2: Dependencies ─────────────────────────────────────────────
FROM base AS deps

WORKDIR /app

# Copy dependency manifests
COPY requirements.txt package.json ./

# Install Python optional dependencies (graceful when unavailable)
RUN pip install --no-cache-dir -r requirements.txt || true

# No npm dependencies (pure ES modules, no external packages)
# package.json is kept for project metadata only

# ── Stage 3: Production image ─────────────────────────────────────────
FROM deps AS production

WORKDIR /app

# Copy project files (see .gitignore for exclusions)
COPY --chown=node:node . .

# Create output directories
RUN mkdir -p /tmp/shared/opc-output /tmp/shared/opc-deepresearch \
    && chown -R node:node /tmp/shared

# Switch to non-root user
USER node

# ── Claude Code CLI Installation ──────────────────────────────────────
# Claude Code CLI must be installed to execute run-dag.js, which relies
# on the CC Workflow tool, agent(), and SendMessage.
#
# Installation options (choose one):
#
# Option A — npm global install (recommended for Docker):
#   RUN npm install -g @anthropic-ai/claude-code
#
# Option B — Official install script:
#   RUN curl -fsSL https://claude.ai/install.sh | bash
#
# Option C — Mount from host (for development):
#   docker run -v $(which claude):/usr/local/bin/claude ...
#
# The CC CLI requires authentication. Mount your ~/.claude directory
# or set the CLAUDE_API_KEY environment variable.

# ── Environment ───────────────────────────────────────────────────────
ENV NODE_ENV=production
ENV PYTHONUNBUFFERED=1

# ── Entrypoint ────────────────────────────────────────────────────────
# Default: print usage and available commands.
# Override with: docker run ... opc-deepresearch node run-dag.js [args]
CMD ["node", "-e", "console.log('OPC DeepResearch v1.0.0\\n\\nUsage: docker run ... opc-deepresearch node run-dag.js [args]\\nSee README.md for full documentation.\\n')"]
