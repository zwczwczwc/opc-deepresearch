"""
JinaRM - Custom dspy.Retrieve subclass for STORM that uses clawbot's jina-search endpoints.

Replaces the need for You.com, Bing, Tavily, or other commercial search APIs.
Uses jina-searcher for search and jina-reader for full-text page retrieval.

Usage:
    from jina_rm import JinaRM
    jina_rm = JinaRM(k=3, clawbot_url="http://clawbot:11434")
    # Then wrap with STORM's Retriever:
    # from knowledge_storm.interface import Retriever
    # retriever = Retriever(rm=jina_rm, max_thread=3)
"""

import logging
from typing import Callable, List, Union

import dspy
import requests

logger = logging.getLogger(__name__)


class JinaRM(dspy.Retrieve):
    """
    A retrieval module that uses clawbot's jina-searcher and jina-reader endpoints.

    jina-searcher: POST /v1/searches/jina-searcher  {"q": "query", "count": N}
        Returns: data[].{title, url, description, content}

    jina-reader: POST /v1/searches/jina-reader  {"url": "https://..."}
        Returns: page markdown content
    """

    def __init__(
        self,
        k: int = 3,
        clawbot_url: str = "http://clawbot:11434",
        is_valid_source: Callable = None,
        snippet_chunk_size: int = 1000,
        jina_reader_timeout: int = 30,
    ):
        super().__init__(k=k)
        self.clawbot_url = clawbot_url.rstrip("/")
        self.searcher_url = f"{self.clawbot_url}/v1/searches/jina-searcher"
        self.reader_url = f"{self.clawbot_url}/v1/searches/jina-reader"
        self.snippet_chunk_size = snippet_chunk_size
        self.jina_reader_timeout = jina_reader_timeout
        self.usage = 0

        if is_valid_source:
            self.is_valid_source = is_valid_source
        else:
            self.is_valid_source = lambda x: True

    def get_usage_and_reset(self):
        usage = self.usage
        self.usage = 0
        return {"JinaRM": usage}

    def _search(self, query: str, count: int) -> List[dict]:
        """Call jina-searcher endpoint."""
        try:
            resp = requests.post(
                self.searcher_url,
                json={"q": query, "count": count},
                timeout=30,
            )
            resp.raise_for_status()
            body = resp.json()
            return body.get("data", [])[:count]
        except Exception as e:
            logger.error(f"Jina search failed for query '{query}': {e}")
            return []

    def _fetch_content(self, url: str) -> str:
        """Call jina-reader to get full page content as markdown."""
        try:
            resp = requests.post(
                self.reader_url,
                json={"url": url},
                timeout=self.jina_reader_timeout,
            )
            resp.raise_for_status()
            body = resp.json()
            # jina-reader returns: {"code":200, "data": {"content":"...", "title":"...", ...}}
            # Extract content from nested structure
            if isinstance(body, dict):
                # Try top-level content first
                content = body.get("content")
                if isinstance(content, str) and content:
                    return content
                # Try nested data.content (jina-reader format)
                data = body.get("data")
                if isinstance(data, dict):
                    content = data.get("content")
                    if isinstance(content, str) and content:
                        return content
                # Fallback: return string representation
                return str(body)
            return str(body)
        except Exception as e:
            logger.error(f"Jina reader failed for URL '{url}': {e}")
            return ""

    def _chunk_text(self, text: str, chunk_size: int = None) -> List[str]:
        """Split text into snippets of roughly chunk_size characters."""
        if chunk_size is None:
            chunk_size = self.snippet_chunk_size
        if not text or len(text) <= chunk_size:
            return [text] if text else []
        chunks = []
        for i in range(0, len(text), chunk_size):
            chunks.append(text[i : i + chunk_size])
        return chunks

    def forward(
        self,
        query_or_queries: Union[str, List[str]],
        exclude_urls: List[str] = None,
    ) -> List[dict]:
        """
        Search with jina-searcher and fetch full content with jina-reader.

        Args:
            query_or_queries: A single query string or list of query strings.
            exclude_urls: URLs to exclude from results.

        Returns:
            List of dicts with keys: 'url', 'title', 'description', 'snippets'
            where 'snippets' is a list of text chunks.
        """
        if exclude_urls is None:
            exclude_urls = []

        queries = (
            [query_or_queries]
            if isinstance(query_or_queries, str)
            else query_or_queries
        )
        self.usage += len(queries)

        collected_results = []
        seen_urls = set()

        for query in queries:
            search_results = self._search(query, count=self.k)
            logger.info(
                f"Jina search for '{query}': got {len(search_results)} results"
            )

            for item in search_results:
                url = item.get("url", "")
                if not url or url in seen_urls or url in exclude_urls:
                    continue
                if not self.is_valid_source(url):
                    continue

                seen_urls.add(url)

                title = item.get("title", "")
                description = item.get("description", "")
                # jina-searcher may return content directly; if not, fetch via reader
                content = item.get("content", "")

                if not content or len(content) < 200:
                    # Fetch full content via jina-reader
                    logger.info(f"Fetching full content for: {url}")
                    content = self._fetch_content(url)

                snippets = self._chunk_text(content)
                if not snippets:
                    # Fallback: use description as snippet
                    snippets = [description] if description else ["No content available"]

                collected_results.append({
                    "url": url,
                    "title": title,
                    "description": description,
                    "snippets": snippets,
                })

                if len(collected_results) >= self.k:
                    break

        return collected_results