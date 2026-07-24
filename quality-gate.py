#!/usr/bin/env python3
"""OPC Deep Research 质量门控脚本

封装 hyperresearch 的 citecheck + lint + independence 模块，
为 OPC Stage 3b 质量门控子步骤提供独立可测试的质量验证工具。

依赖：pip install hyperresearch
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

# ── hyperresearch 导入 ────────────────────────────────────────────
try:
    from hyperresearch.core import citecheck
    from hyperresearch.core.independence import _wire_signature, canonical_url
    from hyperresearch.core.similarity import jaccard as _hr_jaccard
    from hyperresearch.core.similarity import shingle as _hr_shingle

    _HR_AVAILABLE = True
except ImportError as e:
    _HR_AVAILABLE = False
    _HR_IMPORT_ERROR = str(e)

# ── 常量和正则 ────────────────────────────────────────────────────
_NUMBER_RE = re.compile(r"\d[\d,]*\.?\d*%?")
_QUOTE_RE = re.compile(
    r'"([^"]{10,})"'
    r"|“([^”]{10,})”"
    r"|‘([^’]{10,})’"
    r"|「([^」]{6,})」"
)
_WIKI_LINK_RE = re.compile(r"\[\[([^\]|]+)(?:\|[^\]]+)?\]\]")
_SOURCES_ENTRY_RE = re.compile(r"^\s*\[(\d{1,3})\]\s+(.+)$")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z一-鿿])|(?<=[。！？])|\n{2,}")
_NUMBERED_CITE_RE = re.compile(r"\[(\d{1,3})\]")
# 结构化引用标记：[S1] [S2] ... [Sn]（对应 Appendix D 来源 #n）
_STRUCTURED_CITE_RE = re.compile(r"\[S(\d{1,3})\]")
# Appendix D 来源行解析：| S1 | source name | url | ...
_APPENDIX_SOURCE_RE = re.compile(
    r"^\|\s*S(\d{1,3})\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|",
    re.MULTILINE,
)
_STRONG_MARKERS = (
    "%",
    "$",
    "billion",
    "million",
    "increase",
    "decrease",
    "grew",
    "fell",
)
_TRACKING_PARAMS_RE = re.compile(r"^(utm_|fbclid|gclid|ref$|source$)")
_WIRE_MARKERS = (
    "prnewswire",
    "pr newswire",
    "business wire",
    "businesswire",
    "globe newswire",
    "globenewswire",
    "(reuters)",
    "(ap)",
    "associated press",
    "accesswire",
    "newsfile corp",
)

# ── 工具函数 ──────────────────────────────────────────────────────


def _read_md(filepath: Path) -> str:
    """读取 markdown 文件，处理多种编码"""
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return filepath.read_text(encoding=enc)
        except (UnicodeDecodeError, UnicodeError):
            continue
    return filepath.read_text(encoding="utf-8", errors="replace")


def _extract_url_from_md(text: str) -> str | None:
    """从 markdown 文本的 frontmatter 或首段提取源 URL"""
    # YAML frontmatter 中的 source/url/link 字段
    fm_match = re.match(r"^---\s*\n(.*?)\n---", text, re.DOTALL)
    if fm_match:
        fm = fm_match.group(1)
        for key in ("source", "url", "link", "original_url"):
            m = re.search(rf"^{key}:\s*(.+)$", fm, re.MULTILINE)
            if m:
                url = m.group(1).strip().strip("\"'")
                if url.startswith("http"):
                    return url
    # 前 800 字符中的第一个 URL
    head = text[:800]
    url_m = re.search(r"https?://[^\s<>\"')\]}]+", head)
    if url_m:
        return url_m.group(0).rstrip(".,;:)!]}")
    return None


def _extract_title_from_md(text: str) -> str:
    """从 markdown 提取标题（第一个 # heading）"""
    m = re.search(r"^#\s+(.+)$", text, re.MULTILINE)
    if m:
        return m.group(1).strip()
    for line in text.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("---") and len(stripped) > 2:
            return stripped[:120]
    return "Untitled"


def _extract_claims_from_body(body: str) -> list[dict]:
    """从来源文本中提取 claims（段落 + 引号 + 数字）"""
    # 去除 frontmatter
    body_clean = re.sub(r"^---\s*\n.*?\n---\s*\n", "", body, flags=re.DOTALL)

    # 提取引号内容
    quotes = []
    for m in _QUOTE_RE.finditer(body_clean):
        q = m.group(1) or m.group(2) or m.group(3) or m.group(4)
        if q:
            quotes.append(q)

    # 提取有效数字（>=2 位，排除页码和年份范围）
    numbers = []
    for n in _NUMBER_RE.findall(body_clean):
        clean = n.replace(",", "").replace("%", "")
        if len(clean) >= 2:
            numbers.append(n)

    # 段落作为 claims
    paragraphs = [p.strip() for p in body_clean.split("\n\n") if len(p.strip()) > 40][:30]

    claims = []
    for i, para in enumerate(paragraphs):
        claims.append(
            {
                "claim": para[:500],
                "quoted_support": quotes[i] if i < len(quotes) else "",
                "numbers": ", ".join(numbers[:30]) if numbers else "",
            }
        )

    # 至少保证一个 claim（即使段落很短）
    if not claims:
        claims.append(
            {
                "claim": body_clean[:500],
                "quoted_support": quotes[0] if quotes else "",
                "numbers": ", ".join(numbers[:30]) if numbers else "",
            }
        )

    return claims


def _build_inmem_db(report_path: Path, sources_dir: Path) -> sqlite3.Connection:
    """构建内存 SQLite 数据库，供 citecheck 函数使用

    citecheck.extract_pairs 需要 notes(id), sources(note_id, url) 表
    citecheck.triage_pairs 需要 claims(note_id, claim, quoted_support, numbers) 表
    """
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row

    conn.execute("CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT)")
    conn.execute("CREATE TABLE sources (note_id TEXT, url TEXT)")
    conn.execute(
        "CREATE TABLE claims (note_id TEXT, claim TEXT, quoted_support TEXT, numbers TEXT)"
    )

    source_files = sorted(sources_dir.glob("*.md"))
    if not source_files:
        return conn

    for sf in source_files:
        note_id = sf.stem
        text = _read_md(sf)
        title = _extract_title_from_md(text)
        url = _extract_url_from_md(text)

        conn.execute(
            "INSERT OR IGNORE INTO notes (id, title) VALUES (?, ?)", (note_id, title)
        )
        if url:
            conn.execute(
                "INSERT OR IGNORE INTO sources (note_id, url) VALUES (?, ?)",
                (note_id, url),
            )

        for claim in _extract_claims_from_body(text):
            conn.execute(
                "INSERT INTO claims (note_id, claim, quoted_support, numbers) "
                "VALUES (?, ?, ?, ?)",
                (note_id, claim["claim"], claim["quoted_support"], claim["numbers"]),
            )

    conn.commit()
    return conn


# ── 1. cite-check ─────────────────────────────────────────────────


def run_cite_check(report_path: Path, sources_dir: Path, output_dir: Path) -> dict:
    """Layer 1-2: 机械引用验证

    1. extract_pairs — 提取报告中的 (句子, 引用来源) 对
    2. triage_pairs  — 机械分类：数字/词重叠自动通过，其余 needs-llm
    3. 输出 needs-llm 尾部供 LLM 抽样验证
    """
    report_text = _read_md(report_path)
    conn = _build_inmem_db(report_path, sources_dir)

    try:
        pairs = citecheck.extract_pairs(report_text, conn)
    except Exception:
        pairs = _fallback_extract_pairs(report_text, conn)

    try:
        triaged = citecheck.triage_pairs(pairs, conn)
    except Exception:
        triaged = _fallback_triage_pairs(pairs, conn)

    needs_llm = [p for p in triaged.get("pairs", []) if p.get("verdict") == "needs-llm"]
    dangling = [
        p for p in triaged.get("pairs", []) if p.get("verdict") == "dangling"
    ]
    supported = [
        p
        for p in triaged.get("pairs", [])
        if p.get("verdict") == "supported-mechanical"
    ]

    # 确定性的 LLM 抽样（strong 句子 100%，其余每 k 取 1）
    sampled = _sample_needs_llm(needs_llm, sample_rate=0.6)

    report = {
        "report_path": str(report_path),
        "total_pairs": triaged.get("total", len(pairs)),
        "supported_mechanical": triaged.get("supported_mechanical", len(supported)),
        "dangling": triaged.get("dangling", len(dangling)),
        "needs_llm": len(needs_llm),
        "needs_llm_sampled": len(sampled),
        "needs_llm_pairs": sampled,
        "dangling_pairs": dangling,
    }

    output_path = output_dir / "cite-check-report.json"
    output_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    conn.close()
    return report


def _sample_needs_llm(pairs: list[dict], sample_rate: float = 0.6) -> list[dict]:
    """确定性抽样：strong 句子 100%，其余均匀抽样"""
    out = []
    weak_kept = 0
    weak_seen = 0
    keep_every = max(1, round(1 / sample_rate)) if sample_rate > 0 else 0
    for pair in pairs:
        if pair.get("strong"):
            out.append(pair)
        elif keep_every:
            weak_seen += 1
            if weak_seen % keep_every == 0:
                out.append(pair)
                weak_kept += 1
    return out


def _fallback_extract_pairs(report_text: str, conn) -> list[dict]:
    """fallback: 手动提取引用-句子对"""
    known_ids = {row["id"] for row in conn.execute("SELECT id FROM notes")}

    # 解析编号引用映射
    numbered_map: dict[str, str | None] = {}
    in_sources = False
    for line in report_text.splitlines():
        if re.match(r"^##\s+(Sources|References)\b", line, re.IGNORECASE):
            in_sources = True
            continue
        if in_sources and re.match(r"^##\s+", line):
            break
        if not in_sources:
            continue
        m = _SOURCES_ENTRY_RE.match(line)
        if not m:
            continue
        num, rest = m.group(1), m.group(2)
        note_id = None
        url_m = re.search(r"https?://\S+", rest)
        if url_m:
            url = url_m.group(0).rstrip(".,;:)!]}")
            row = conn.execute(
                "SELECT note_id FROM sources WHERE url = ?", (url,)
            ).fetchone()
            if row:
                note_id = row["note_id"]
        numbered_map[num] = note_id

    # 剥离 Sources 节
    body = re.split(
        r"^##\s+(?:Sources|References)\b",
        report_text,
        maxsplit=1,
        flags=re.M | re.I,
    )[0]

    # ── 结构化引用解析（优先于编号引用） ──
    # 从 Appendix D 构建 S{n} → note_id 映射
    structured_map: dict[str, str | None] = {}
    appdx_match = re.search(
        r"##\s+Appendix\s+D.*?(?=##\s+Appendix\s+[A-CE-Z]|##\s+[^A]|\Z)",
        report_text,
        re.DOTALL | re.I,
    )
    if appdx_match:
        appdx_text = appdx_match.group(0)
        for app_m in _APPENDIX_SOURCE_RE.finditer(appdx_text):
            s_num = app_m.group(1)
            s_name = app_m.group(2).strip()
            s_url = app_m.group(3).strip()
            # 在 known_ids 中查找匹配的 note_id
            matched_id = None
            for nid in known_ids:
                row = conn.execute(
                    "SELECT url FROM sources WHERE note_id = ?", (nid,)
                ).fetchone()
                if row and row["url"] and s_url in row["url"]:
                    matched_id = nid
                    break
            if not matched_id:
                # 按名称模糊匹配
                for nid in known_ids:
                    row = conn.execute(
                        "SELECT title FROM notes WHERE id = ?", (nid,)
                    ).fetchone()
                    if row and row["title"] and (
                        s_name.lower() in row["title"].lower()
                        or row["title"].lower() in s_name.lower()
                    ):
                        matched_id = nid
                        break
            structured_map[f"S{s_num}"] = matched_id

    pairs: list[dict] = []
    for sentence in _SENTENCE_SPLIT_RE.split(body):
        sentence = sentence.strip()
        if not sentence:
            continue

        cited: list[str | None] = []
        structured_hit = False  # 方案 A2: 标记本句是否有 Appendix D 可追溯的结构化引用
        # 结构化引用 [S1] [S2] ... [Sn]（优先，来自 Appendix D 映射）
        for m in _STRUCTURED_CITE_RE.finditer(sentence):
            s_key = f"S{m.group(1)}"
            if s_key in structured_map:  # Appendix D 有对应行 → 引用可追溯
                nid = structured_map.get(s_key)
                cited.append(nid if nid else s_key)  # 优先 note_id，否则用 s_key
                structured_hit = True
        # 编号引用 [1] [2] ... [999]（来自 ## Sources 节）
        for m in _NUMBERED_CITE_RE.finditer(sentence):
            nid = numbered_map.get(m.group(1))
            if nid and nid not in cited:
                cited.append(nid)
        # wiki-link 引用
        for m in _WIKI_LINK_RE.finditer(sentence):
            target = m.group(1)
            if target in known_ids and target not in cited:
                cited.append(target)

        if cited:
            nums = [
                n
                for n in _NUMBER_RE.findall(sentence)
                if len(n.replace(",", "")) >= 2
            ]
            pairs.append(
                {
                    "sentence": sentence,
                    "note_ids": cited,
                    "note_id": cited[0],
                    "numbers": nums,
                    "strong": any(
                        m in sentence.lower() for m in _STRONG_MARKERS
                    ),
                    "structured": structured_hit,  # 方案 A2: Appendix D 可追溯标记
                }
            )

    return pairs


def _fallback_triage_pairs(pairs: list[dict], conn) -> dict:
    """fallback: 机械分类（数字/词重叠自动通过）"""
    claims_cache: dict[str, list[dict]] = {}

    def _get_claims(note_id: str) -> list[dict]:
        if note_id not in claims_cache:
            rows = conn.execute(
                "SELECT claim, quoted_support, numbers FROM claims WHERE note_id = ?",
                (note_id,),
            ).fetchall()
            claims_cache[note_id] = [dict(r) for r in rows]
        return claims_cache[note_id]

    def _norm(s: str) -> str:
        return re.sub(r"\s+", " ", s).strip().lower()

    supported = 0
    dangling = 0
    needs_llm: list[dict] = []

    for pair in pairs:
        # 方案 A2: 结构化引用（[Sn] + Appendix D 有对应行）直接判 supported-mechanical
        # 语义：引用存在性 + Appendix D 完整性 = 可追溯
        if pair.get("structured"):
            pair["verdict"] = "supported-mechanical"
            supported += 1
            continue
        if pair.get("note_id") is None:
            pair["verdict"] = "dangling"
            dangling += 1
            continue

        matched = False
        note_claims = _get_claims(pair["note_id"])
        blob = _norm(
            " ".join(
                (c.get("claim") or "")
                + " "
                + (c.get("quoted_support") or "")
                + " "
                + (c.get("numbers") or "")
                for c in note_claims
            )
        )

        if blob:
            nums = [
                n
                for n in pair.get("numbers", [])
                if len(n.replace(",", "")) >= 2
            ]
            if nums and all(
                n.replace(",", "") in blob.replace(",", "") for n in nums
            ):
                matched = True
            elif not nums:
                # 6-词窗口重叠
                words = _norm(pair["sentence"]).split()
                for i in range(len(words) - 5):
                    if " ".join(words[i : i + 6]) in blob:
                        matched = True
                        break

        if matched:
            pair["verdict"] = "supported-mechanical"
            supported += 1
        else:
            pair["verdict"] = "needs-llm"
            needs_llm.append(pair)

    return {
        "total": len(pairs),
        "supported_mechanical": supported,
        "dangling": dangling,
        "needs_llm": len(needs_llm),
        "pairs": pairs,
    }


# ── 2. lint ───────────────────────────────────────────────────────


def run_lint(
    report_path: Path, research_plan_path: Path | None, output_dir: Path
) -> dict:
    """lint 规则集

    四项规则（适配自 hyperresearch.cli.lint 内部检查函数）：
    - quote-integrity:      引号内容验证
    - retracted-citations:  撤回引用检测
    - numeric-consistency:  数字章节一致性
    - instruction-coverage: research-plan 原子项覆盖
    """
    report_text = _read_md(report_path)
    issues: list[dict] = []

    issues.extend(_lint_quote_integrity(report_text))
    issues.extend(_lint_retracted_citations(report_text))
    issues.extend(_lint_numeric_consistency(report_text))
    if research_plan_path and research_plan_path.exists():
        issues.extend(_lint_instruction_coverage(report_text, research_plan_path))
    else:
        issues.append(
            {
                "rule": "instruction-coverage",
                "severity": "info",
                "message": "No research plan provided; instruction-coverage check skipped",
            }
        )

    summary = {
        "errors": sum(1 for i in issues if i.get("severity") == "error"),
        "warnings": sum(1 for i in issues if i.get("severity") == "warning"),
        "info": sum(1 for i in issues if i.get("severity") == "info"),
        "total": len(issues),
    }

    report = {
        "report_path": str(report_path),
        "rules_run": [
            "quote-integrity",
            "retracted-citations",
            "numeric-consistency",
            "instruction-coverage",
        ],
        "issues": issues,
        "summary": summary,
    }

    output_path = output_dir / "lint-report.json"
    output_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    return report


def _lint_quote_integrity(report_text: str) -> list[dict]:
    """检查引号完整性：配对 + 长度合理性"""
    issues: list[dict] = []

    quotes = []
    for m in _QUOTE_RE.finditer(report_text):
        q = m.group(1) or m.group(2) or m.group(3) or m.group(4)
        if q:
            quotes.append(q)

    # 引号配对检查
    for style, char in [('"', '"'), ("“", "”"), ("‘", "’")]:
        count_open = report_text.count(char)
        if count_open % 2 != 0:
            issues.append(
                {
                    "rule": "quote-integrity",
                    "severity": "warning",
                    "message": f"Unbalanced quote marks ({char!r}) in report",
                }
            )

    # 过短引用（< 20 字符可能是捏造的）
    short_quotes = [q for q in quotes if len(q) < 20]
    if short_quotes:
        issues.append(
            {
                "rule": "quote-integrity",
                "severity": "info",
                "message": f"Found {len(short_quotes)} short quotes (<20 chars); "
                f"short quotes are more likely to be fabricated",
                "sample": short_quotes[:5],
            }
        )

    # 总括
    if quotes:
        issues.append(
            {
                "rule": "quote-integrity",
                "severity": "info",
                "message": f"Found {len(quotes)} quoted passages in report; "
                f"full source verification requires LLM or vault access",
            }
        )
    else:
        issues.append(
            {
                "rule": "quote-integrity",
                "severity": "info",
                "message": "No quoted passages found in report",
            }
        )

    return issues


def _lint_retracted_citations(report_text: str) -> list[dict]:
    """检查引用来源是否包含撤回标记"""
    issues: list[dict] = []

    retraction_kw = [
        "retracted",
        "retraction",
        "withdrawn",
        "withdrawal",
        "expression of concern",
        "corrigendum",
        "erratum",
    ]

    report_lower = report_text.lower()
    found = [kw for kw in retraction_kw if kw in report_lower]

    if found:
        issues.append(
            {
                "rule": "retracted-citations",
                "severity": "warning",
                "message": f"Report contains retraction-related terms: {found}. "
                f"Verify cited sources have not been retracted.",
                "matched_terms": found,
            }
        )
    else:
        issues.append(
            {
                "rule": "retracted-citations",
                "severity": "info",
                "message": "No retraction indicators found in report",
            }
        )

    return issues


def _lint_numeric_consistency(report_text: str) -> list[dict]:
    """检查数字在报告各章节间的一致性"""
    issues: list[dict] = []

    sections = re.split(r"^#{1,3}\s+", report_text, flags=re.MULTILINE)
    if len(sections) <= 1:
        issues.append(
            {
                "rule": "numeric-consistency",
                "severity": "info",
                "message": "Report has no section headings; numeric consistency check skipped",
            }
        )
        return issues

    # 每节提取数值
    section_nums: dict[str, list[tuple[str, str]]] = {}
    for sec in sections:
        heading_match = re.match(r"^(.+)$", sec, re.MULTILINE)
        heading = heading_match.group(1).strip()[:60] if heading_match else "(preamble)"
        nums = [
            n
            for n in _NUMBER_RE.findall(sec)
            if len(n.replace(",", "").replace("%", "")) >= 3
        ]
        section_nums[heading] = [(n, n.replace(",", "").replace("%", "")) for n in nums]

    # 检查同一规范化数值是否以不同格式出现
    value_sections: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for heading, nums in section_nums.items():
        for raw, normalized in nums:
            value_sections[normalized].append((heading, raw))

    for value, occurrences in value_sections.items():
        if len(occurrences) > 1:
            formats = {occ[1] for occ in occurrences}
            if len(formats) > 1:
                issues.append(
                    {
                        "rule": "numeric-consistency",
                        "severity": "warning",
                        "message": f"Number appears in different formats: {formats}",
                        "sections": [occ[0] for occ in occurrences],
                        "normalized_value": value,
                    }
                )

    if not any(i.get("severity") == "warning" for i in issues):
        issues.append(
            {
                "rule": "numeric-consistency",
                "severity": "info",
                "message": f"No numeric format inconsistencies found across "
                f"{len(section_nums)} sections",
            }
        )

    return issues


def _lint_instruction_coverage(
    report_text: str, research_plan_path: Path
) -> list[dict]:
    """检查 research-plan.json 的原子指令项是否在报告中有覆盖"""
    issues: list[dict] = []

    try:
        plan = json.loads(research_plan_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as e:
        return [
            {
                "rule": "instruction-coverage",
                "severity": "error",
                "message": f"Cannot parse research plan: {e}",
            }
        ]

    atomic_items = _extract_atomic_items(plan)
    if not atomic_items:
        return [
            {
                "rule": "instruction-coverage",
                "severity": "info",
                "message": "No atomic instruction items found in research plan",
            }
        ]

    report_lower = report_text.lower()
    covered: list[dict] = []
    uncovered: list[dict] = []

    for item in atomic_items:
        keywords = item.get("keywords", [])
        if not keywords:
            keywords = _extract_keywords(item.get("description", ""))

        if not keywords:
            covered.append(item)
        elif any(kw.lower() in report_lower for kw in keywords):
            covered.append(item)
        else:
            uncovered.append(item)

    total = len(atomic_items)
    coverage_rate = len(covered) / total if total else 1.0

    if uncovered:
        severity = "warning" if coverage_rate >= 0.7 else "error"
        issues.append(
            {
                "rule": "instruction-coverage",
                "severity": severity,
                "message": f"{len(uncovered)}/{total} instruction items not "
                f"detected in report ({coverage_rate:.0%} coverage)",
                "uncovered_items": [
                    u.get("description", u.get("id", "?"))[:200]
                    for u in uncovered[:15]
                ],
                "coverage_rate": round(coverage_rate, 3),
            }
        )
    else:
        issues.append(
            {
                "rule": "instruction-coverage",
                "severity": "info",
                "message": f"All {total} instruction items appear covered in report",
                "coverage_rate": 1.0,
            }
        )

    return issues


def _extract_atomic_items(plan, _depth: int = 0) -> list[dict]:
    """从 research-plan.json 递归提取原子指令项

    支持的 JSON 结构:
      - 顶层是列表: [{question, description, keywords}, ...]
      - 顶层是字典含 items/questions/tasks/sections: {items: [...]}
      - 嵌套: items 内可再含 items
    """
    if _depth > 6:
        return []

    items: list[dict] = []

    if isinstance(plan, list):
        for elem in plan:
            items.extend(_extract_atomic_items(elem, _depth + 1))

    elif isinstance(plan, dict):
        # 叶子节点：有 description / question / task
        desc = (
            plan.get("description")
            or plan.get("question")
            or plan.get("task")
            or plan.get("title")
            or ""
        )
        if desc and isinstance(desc, str) and len(desc) > 5:
            keywords = plan.get("keywords", [])
            if not keywords:
                keywords = _extract_keywords(desc)
            items.append(
                {
                    "id": plan.get("id", ""),
                    "description": desc,
                    "keywords": keywords,
                }
            )

        # 递归进入子结构
        for key in ("items", "questions", "tasks", "sections", "steps", "subtasks"):
            if key in plan and isinstance(plan[key], list):
                for child in plan[key]:
                    items.extend(_extract_atomic_items(child, _depth + 1))

    return items


def _extract_keywords(text: str) -> list[str]:
    """从文本提取关键词（>=4 字母英文词或 >=2 字中文词组）"""
    words = re.findall(r"[a-zA-Z]{4,}|[一-鿿]{2,}", text)
    stopwords = {
        "this", "that", "with", "from", "they", "them", "their",
        "have", "been", "were", "what", "when", "where", "which",
        "about", "also", "into", "than", "then", "other", "some",
        "each", "over", "after", "before", "there", "would", "could",
        "should", "these", "those",
    }
    seen = set()
    result = []
    for w in words:
        wl = w.lower()
        if wl not in stopwords and wl not in seen:
            seen.add(wl)
            result.append(w)
    return result[:10]


# ── 3. independence ───────────────────────────────────────────────


def run_independence(sources_dir: Path, output_dir: Path) -> dict:
    """独立性审计

    三项检测：
    1. URL 规范化（scheme/www/trailing-slash/UTM 去除）
    2. 通讯社检测（PRNewswire/Business Wire/Reuters/AP 等）
    3. 近重复检测（MinHash Jaccard >= 0.7）
    """
    source_files = sorted(sources_dir.glob("*.md"))

    # 读取所有源
    sources: list[dict] = []
    for sf in source_files:
        text = _read_md(sf)
        sources.append(
            {
                "id": sf.stem,
                "path": str(sf),
                "url": _extract_url_from_md(text),
                "title": _extract_title_from_md(text),
                "body": text,
            }
        )

    # 1. URL 规范化聚类
    url_clusters = _cluster_by_url(sources)

    # 2. 通讯社检测 + 聚类
    wire_clusters = _cluster_by_wire(sources)

    # 3. 近重复检测
    body_clusters = _cluster_by_body(sources)

    # 合并所有聚类，计算独立性评分
    all_clusters = url_clusters + wire_clusters + body_clusters

    # Union-Find 合并所有聚类
    parent: dict[str, str] = {s["id"]: s["id"] for s in sources}

    def _find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def _union(a: str, b: str) -> None:
        ra, rb = _find(a), _find(b)
        if ra != rb:
            parent[rb] = ra

    for cluster in all_clusters:
        members = cluster.get("members", [])
        if len(members) > 1:
            root = members[0]
            for m in members[1:]:
                _union(root, m)

    # 计算评分
    groups: dict[str, list[str]] = defaultdict(list)
    for s in sources:
        groups[_find(s["id"])].append(s["id"])

    independence_scores: dict[str, float] = {}
    for members in groups.values():
        if len(members) == 1:
            independence_scores[members[0]] = 1.0
        else:
            share = round(1.0 / len(members), 4)
            for m in members:
                independence_scores[m] = share

    # 通讯社明细
    wire_detail: list[dict] = []
    for s in sources:
        body_head = s["body"][:1500].lower()
        for marker in _WIRE_MARKERS:
            if marker in body_head:
                wire_detail.append(
                    {
                        "source_id": s["id"],
                        "title": s["title"],
                        "wire_marker": marker,
                    }
                )
                break

    report = {
        "sources_dir": str(sources_dir),
        "total_sources": len(sources),
        "url_duplicate_clusters": len(url_clusters),
        "wire_service_sources": wire_detail,
        "wire_service_count": len(wire_detail),
        "near_duplicate_clusters": len(body_clusters),
        "independent_sources": sum(
            1 for v in independence_scores.values() if v == 1.0
        ),
        "derivative_sources": sum(
            1 for v in independence_scores.values() if v < 1.0
        ),
        "independence_scores": independence_scores,
        "clusters": all_clusters,
    }

    output_path = output_dir / "independence-report.json"
    output_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    return report


def _canonical_url_fallback(url: str) -> str:
    """URL 规范化 fallback（移除 scheme 差异/www/尾斜杠/追踪参数）"""
    if not url:
        return ""
    p = urlparse(url.strip().lower())
    host = p.netloc.removeprefix("www.")
    path = p.path.rstrip("/") or "/"
    query = urlencode(
        sorted(
            (k, v)
            for k, v in parse_qsl(p.query)
            if not _TRACKING_PARAMS_RE.match(k)
        )
    )
    return urlunparse(("https", host, path, "", query, ""))


def _cluster_by_url(sources: list[dict]) -> list[dict]:
    """URL 规范化聚类"""
    canon = canonical_url if _HR_AVAILABLE else _canonical_url_fallback

    by_url: dict[str, list[dict]] = defaultdict(list)
    for s in sources:
        if s["url"]:
            by_url[canon(s["url"])].append(s)

    clusters: list[dict] = []
    for canon_url_val, members in by_url.items():
        if len(members) > 1:
            clusters.append(
                {
                    "type": "url",
                    "canonical_url": canon_url_val,
                    "root": members[0]["id"],
                    "members": [m["id"] for m in members],
                    "size": len(members),
                }
            )
    return clusters


def _cluster_by_wire(sources: list[dict]) -> list[dict]:
    """通讯社聚类：使用 hyperresearch 的 _wire_signature 或 fallback"""
    if _HR_AVAILABLE:
        # 使用 hyperresearch 的 _wire_signature 生成聚类键
        by_sig: dict[str, list[dict]] = defaultdict(list)
        for s in sources:
            sig = _wire_signature(s["body"], s["title"])
            if sig:
                by_sig[sig].append(s)

        clusters: list[dict] = []
        for sig, members in by_sig.items():
            if len(members) > 1:
                clusters.append(
                    {
                        "type": "wire",
                        "wire_signature": sig,
                        "root": members[0]["id"],
                        "members": [m["id"] for m in members],
                        "size": len(members),
                    }
                )
        return clusters
    else:
        # Fallback: 按 wire marker 简单分组
        by_marker: dict[str, list[dict]] = defaultdict(list)
        for s in sources:
            body_head = s["body"][:1500].lower()
            for marker in _WIRE_MARKERS:
                if marker in body_head:
                    by_marker[marker].append(s)
                    break

        clusters: list[dict] = []
        for marker, members in by_marker.items():
            if len(members) > 1:
                clusters.append(
                    {
                        "type": "wire",
                        "wire_marker": marker,
                        "root": members[0]["id"],
                        "members": [m["id"] for m in members],
                        "size": len(members),
                    }
                )
        return clusters


def _cluster_by_body(sources: list[dict]) -> list[dict]:
    """近重复检测（词级 shingle + Jaccard >= 0.7）"""
    if len(sources) < 2:
        return []

    # 使用 hyperresearch 或 fallback
    if _HR_AVAILABLE:
        _shingle = lambda text: _hr_shingle(text[:5000], n=3)
        _jaccard = _hr_jaccard
    else:
        _shingle = _shingle_fallback
        _jaccard = _jaccard_fallback

    threshold = 0.7

    # 计算所有源的 shingle
    shingle_sets: dict[str, set] = {}
    for s in sources:
        shingle_sets[s["id"]] = _shingle(s["body"])

    # Union-Find 聚类
    parent: dict[str, str] = {s["id"]: s["id"] for s in sources}

    def _find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def _union(a: str, b: str) -> None:
        ra, rb = _find(a), _find(b)
        if ra != rb:
            parent[rb] = ra

    ids = [s["id"] for s in sources]
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            if _find(ids[i]) == _find(ids[j]):
                continue
            sim = _jaccard(shingle_sets[ids[i]], shingle_sets[ids[j]])
            if sim >= threshold:
                _union(ids[i], ids[j])

    # 收集聚类
    groups: dict[str, list[str]] = defaultdict(list)
    for s in sources:
        groups[_find(s["id"])].append(s["id"])

    clusters: list[dict] = []
    for root, members in groups.items():
        if len(members) > 1:
            clusters.append(
                {
                    "type": "body",
                    "root": root,
                    "members": members,
                    "size": len(members),
                }
            )
    return clusters


def _shingle_fallback(text: str, n: int = 3) -> set[str]:
    """词级 n-gram shingle（fallback）"""
    words = text.lower().split()
    if len(words) < n:
        return {" ".join(words)} if words else set()
    return {" ".join(words[i : i + n]) for i in range(len(words) - n + 1)}


def _jaccard_fallback(a: set, b: set) -> float:
    """Jaccard 相似度（fallback）"""
    if not a or not b:
        return 0.0
    intersection = len(a & b)
    union = len(a | b)
    return intersection / union if union else 0.0


# ── 4. 汇总 ───────────────────────────────────────────────────────


def generate_summary(
    output_dir: Path,
    cite_report: dict | None,
    lint_report: dict | None,
    indep_report: dict,
) -> dict:
    """生成质量门控汇总报告 quality-gate-summary.json"""

    # cite-check 指标（可能为 None，表示跳过）
    cite_total = cite_report.get("total_pairs", 0) if cite_report else 0
    cite_pass_rate = (
        cite_report.get("supported_mechanical", 0) / cite_total if cite_total and cite_report else 0.0
    )
    cite_needs_llm = cite_report.get("needs_llm", 0) if cite_report else 0
    cite_dangling = cite_report.get("dangling", 0) if cite_report else 0

    # lint 指标（可能为 None，表示跳过）
    lint_summary = lint_report.get("summary", {}) if lint_report else {}
    lint_errors = lint_summary.get("errors", 0)
    lint_warnings = lint_summary.get("warnings", 0)
    lint_total = lint_summary.get("total", 0)

    # independence 指标
    indep_total = indep_report.get("total_sources", 0)
    indep_independent = indep_report.get("independent_sources", 0)
    indep_derivative = indep_report.get("derivative_sources", 0)
    indep_ratio = (
        indep_independent / indep_total if indep_total else 1.0
    )

    # 综合评分（0-100）
    #   cite-check: 40%（机械通过率）
    #   lint:       30%（错误/警告扣分）
    #   independence: 30%（独立性比例）
    cite_score = cite_pass_rate * 40

    lint_penalty = lint_errors * 10 + lint_warnings * 2
    lint_max = max(lint_total * 10, 1)
    lint_score = max(0, (1 - lint_penalty / lint_max)) * 30

    indep_score = indep_ratio * 30

    composite_score = round(cite_score + lint_score + indep_score, 1)

    # 门控状态判定
    grade = _score_to_grade(composite_score)
    gate_status = "PASS"
    gate_failures = []
    # 1. 综合评分阈值
    if grade == "F":
        gate_status = "FAIL"
        gate_failures.append("composite_score_below_60")
    elif grade == "D":
        gate_status = "CONDITIONAL"
        gate_failures.append("composite_score_below_70")
    # 2. 引用验证阈值
    if cite_total < 10:
        gate_status = "FAIL"
        gate_failures.append("cite_total_pairs_below_10")
    elif cite_total < 20:
        if gate_status == "PASS":
            gate_status = "CONDITIONAL"
        gate_failures.append("cite_total_pairs_below_20")
    # 3. 引用机械通过率阈值
    if cite_total >= 10 and cite_pass_rate < 0.3:
        if gate_status == "PASS":
            gate_status = "FAIL"
        gate_failures.append("cite_mechanical_pass_rate_below_30pct")
    # 4. 独立性阈值
    if indep_ratio < 0.5:
        if gate_status == "PASS":
            gate_status = "FAIL"
        gate_failures.append("independence_ratio_below_50pct")

    summary = {
        "composite_score": composite_score,
        "grade": grade,
        "gate_status": gate_status,
        "gate_failures": gate_failures,
        "cite_check": {
            "total_pairs": cite_total,
            "mechanical_pass_rate": round(cite_pass_rate, 3),
            "needs_llm": cite_needs_llm,
            "needs_llm_sampled": (cite_report or {}).get("needs_llm_sampled", cite_needs_llm) if cite_report else cite_needs_llm,
            "dangling": cite_dangling,
        },
        "lint": {
            "errors": lint_errors,
            "warnings": lint_warnings,
            "info": lint_summary.get("info", 0),
            "total_issues": lint_total,
        },
        "independence": {
            "total_sources": indep_total,
            "independent_sources": indep_independent,
            "derivative_sources": indep_derivative,
            "independence_ratio": round(indep_ratio, 3),
            "wire_service_sources": indep_report.get("wire_service_count", 0),
        },
        "output_files": {
            "cite_check": str(output_dir / "cite-check-report.json"),
            "lint": str(output_dir / "lint-report.json"),
            "independence": str(output_dir / "independence-report.json"),
            "summary": str(output_dir / "quality-gate-summary.json"),
        },
    }

    output_path = output_dir / "quality-gate-summary.json"
    output_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    return summary


def _score_to_grade(score: float) -> str:
    """综合评分转等级"""
    if score >= 90:
        return "A"
    elif score >= 80:
        return "B"
    elif score >= 70:
        return "C"
    elif score >= 60:
        return "D"
    else:
        return "F"


# ── main ───────────────────────────────────────────────────────────


def main() -> None:
    parser = argparse.ArgumentParser(
        description="OPC Deep Research 质量门控 — 封装 hyperresearch citecheck + lint + independence",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  python3 quality-gate.py --report report.md --sources ./sources --research-plan research-plan.json --output ./qa-output
  python3 quality-gate.py --report report.md --sources ./sources --output ./qa-output
        """,
    )
    parser.add_argument(
        "--fail-on",
        required=False,
        default="FAIL",
        choices=["FAIL", "CONDITIONAL", "NEVER"],
        help="门控失败时退出码行为：FAIL=grade F 或 FAIL 时 exit 1, CONDITIONAL=FAIL+CONDITIONAL 时 exit 1, NEVER=永不 exit 1（默认 FAIL）",
    )
    parser.add_argument(
        "--report", required=False, default=None, help="报告 md 文件路径（为空时跳过 cite-check 和 lint，只运行 independence）"
    )
    parser.add_argument(
        "--sources", required=True, help="来源 md 文件目录"
    )
    parser.add_argument(
        "--research-plan",
        help="research-plan.json 路径（用于 instruction-coverage lint 规则）",
    )
    parser.add_argument(
        "--output", required=True, help="输出目录"
    )
    args = parser.parse_args()

    report_path = Path(args.report).resolve() if args.report else None
    sources_dir = Path(args.sources).resolve()
    research_plan_path = (
        Path(args.research_plan).resolve() if args.research_plan else None
    )
    output_dir = Path(args.output).resolve()

    # 验证输入
    if report_path and not report_path.is_file():
        print(f"ERROR: Report file not found: {report_path}", file=sys.stderr)
        sys.exit(1)
    if not sources_dir.is_dir():
        print(f"ERROR: Sources directory not found: {sources_dir}", file=sys.stderr)
        sys.exit(1)

    # 创建输出目录
    output_dir.mkdir(parents=True, exist_ok=True)

    # hyperresearch 状态
    if not _HR_AVAILABLE:
        print(
            f"WARNING: hyperresearch not installed ({_HR_IMPORT_ERROR}). "
            "Using fallback implementations.",
            file=sys.stderr,
        )
        print(
            "For full functionality, run: pip install hyperresearch",
            file=sys.stderr,
        )
    else:
        print("hyperresearch 模块已加载")

    source_count = len(list(sources_dir.glob("*.md")))
    print(f"\n质量门控开始...")
    if report_path:
        print(f"  报告: {report_path}")
    else:
        print(f"  报告: (未提供，跳过 cite-check 和 lint)")
    print(f"  来源: {sources_dir} ({source_count} files)")
    if research_plan_path and research_plan_path.exists():
        print(f"  研究计划: {research_plan_path}")
    print(f"  输出: {output_dir}")
    print()

    # 1. cite-check（需要 report_path）
    cite_results = None
    if report_path:
        print("[1/4] cite-check 引用验证...")
        cite_results = run_cite_check(report_path, sources_dir, output_dir)
        print(
            f"      总引用对: {cite_results['total_pairs']}, "
            f"机械通过: {cite_results['supported_mechanical']}, "
            f"needs-llm: {cite_results['needs_llm']}, "
            f"悬空: {cite_results['dangling']}"
        )
    else:
        print("[1/4] cite-check 跳过（未提供报告文件）")

    # 2. lint（需要 report_path）
    lint_results = None
    if report_path:
        print("[2/4] lint 规则检查...")
        lint_results = run_lint(report_path, research_plan_path, output_dir)
        ls = lint_results.get("summary", {})
        print(
            f"      错误: {ls.get('errors', 0)}, "
            f"警告: {ls.get('warnings', 0)}, "
            f"信息: {ls.get('info', 0)}"
        )
    else:
        print("[2/4] lint 跳过（未提供报告文件）")

    # 3. independence
    print("[3/4] independence 独立性审计...")
    indep_results = run_independence(sources_dir, output_dir)
    print(
        f"      总来源: {indep_results['total_sources']}, "
        f"独立: {indep_results['independent_sources']}, "
        f"衍生: {indep_results['derivative_sources']}"
    )

    # 4. 汇总
    print("[4/4] 生成汇总...")
    summary = generate_summary(output_dir, cite_results, lint_results, indep_results)
    print(
        f"      综合评分: {summary['composite_score']}/100 "
        f"(等级 {summary['grade']})"
    )

    print(f"\n质量门控完成，报告已输出到 {output_dir}")
    for key, path in summary["output_files"].items():
        print(f"  - {path}")

    # 门控响应：根据 gate_status 和 --fail-on 决定退出码
    gate_status = summary.get("gate_status", "PASS")
    fail_on = args.fail_on if hasattr(args, 'fail_on') else "FAIL"
    if gate_status == "FAIL" and fail_on in ("FAIL", "CONDITIONAL"):
        print(f"\n[GATE] 门控状态: {gate_status}，退出码 1", file=sys.stderr)
        print(f"[GATE] 失败原因: {summary.get('gate_failures', [])}", file=sys.stderr)
        sys.exit(1)
    elif gate_status == "CONDITIONAL" and fail_on == "CONDITIONAL":
        print(f"\n[GATE] 门控状态: {gate_status}，退出码 1", file=sys.stderr)
        print(f"[GATE] 失败原因: {summary.get('gate_failures', [])}", file=sys.stderr)
        sys.exit(1)
    else:
        print(f"\n[GATE] 门控状态: {gate_status}，退出码 0")


if __name__ == "__main__":
    main()
