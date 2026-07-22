#!/usr/bin/env python3
"""
P0-C1: Conclusion Reproducibility Check

Parses N decision-brief.md files and computes 4-dimension conclusion consistency:
  1. Recommended option agreement rate
  2. Key risk overlap rate (top 3 risks)
  3. Confidence level agreement rate
  4. MCDA top-2 ranking agreement rate

Usage:
  python3 conclusion-reproducibility-check.py --files f1.md f2.md f3.md
  python3 conclusion-reproducibility-check.py --dir /path/to/n-rollout/
  python3 conclusion-reproducibility-check.py --files f1.md f2.md f3.md --output /path/to/report.json
"""

import argparse
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path


# ---------------------------------------------------------------------------
# Parsing helpers
# ---------------------------------------------------------------------------

SEVERITY_ORDER = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}


def _normalize_option(raw: str) -> str:
    """Normalize a recommended-option string to a canonical framework name.

    Extracts the core framework: vLLM / SGLang / TensorRT-LLM / TGI / LMDeploy.
    """
    if not raw:
        return "未能提取"
    raw_lower = raw.lower()
    # Order matters: check "tensorrt-llm" before "tensorrt"
    for canonical in ("vllm", "sglang", "tensorrt-llm", "tgi", "lmdeploy"):
        if canonical in raw_lower:
            return canonical
    # Fallback: return first meaningful token
    return raw.strip()


# Risk category normalization: keyword patterns → canonical category
# Ordered by specificity — first match wins
RISK_CATEGORY_PATTERNS = [
    # ST-3 / performance data gap (most common across runs)
    (r"ST[-\s]*3.*(?:缺失|部分|未合成|数据|性能)", "ST-3性能数据缺口"),
    # V1 stability
    (r"V1.*(?:稳定|暴跌|崩溃|上下文)", "V1稳定性风险"),
    # V1 functionality / feature gap
    (r"V1.*(?:功能|缺失|未迁移)", "V1功能缺失"),
    # V0 deprecation
    (r"V0.*(?:弃用|废弃|RFC|18571)", "V0弃用风险"),
    # OOM / memory
    (r"(?:OOM|内存|GPU.*内存|显存|48GB)", "OOM/内存风险"),
    # GPU environment setup
    (r"GPU.*(?:环境|配置|驱动|CUDA)", "GPU环境配置"),
    # Timeline overrun
    (r"(?:时间线|超期|延期|缓冲)", "时间线超期"),
    # Weight / preference bias
    (r"(?:权重|偏好.*偏差|偏好.*敏感)", "权重偏好偏差"),
    # SGLang catch-up
    (r"SGLang.*(?:反超|超越|追赶)", "SGLang反超"),
    # Managed service
    (r"托管.*(?:更优|服务)", "托管服务替代"),
    # Mitigation strategy untested
    (r"缓解.*(?:策略|未.*测试|压力测试)", "缓解策略未验证"),
    # Decision gate misjudgment
    (r"决策门.*(?:误判|错误)", "决策门误判"),
    # Community / support decay
    (r"社区.*(?:衰减|支持)", "社区支持衰减"),
    # V0→V1 migration
    (r"V0.*V1.*(?:迁移|断裂)", "V0→V1迁移断裂"),
]


def _normalize_risk_category(risk_name: str) -> str:
    """Map a risk name to a canonical risk category via keyword matching.

    Falls back to the original risk name if no pattern matches.
    This enables meaningful overlap computation across runs where the
    same underlying risk may be described with slightly different wording.
    """
    if not risk_name or risk_name == "未能提取":
        return risk_name
    for pattern, category in RISK_CATEGORY_PATTERNS:
        if re.search(pattern, risk_name):
            return category
    return risk_name


def _parse_section(text: str, section_label: str) -> str:
    """Return content between a section heading and the next same-level heading.

    Matches headings of the form '## N. SectionLabel' and returns everything
    up to the next '## ' heading or end-of-text.
    """
    # Find the section heading — allow optional leading number
    pattern = rf"^##\s+\d+\.\s+{re.escape(section_label)}"
    m = re.search(pattern, text, re.MULTILINE)
    if not m:
        return ""
    start = m.end()
    # Find the next ## heading at the same level
    next_section = re.search(r"^##\s+\d+\.\s+", text[start:], re.MULTILINE)
    if next_section:
        end = start + next_section.start()
    else:
        end = len(text)
    return text[start:end]


def _parse_markdown_table(text: str) -> list[dict[str, str]]:
    """Parse a GFM-style markdown table.

    Returns a list of dicts, one per data row, keyed by column header.
    Handles rows with leading/trailing pipes and optional alignment colons.
    """
    lines = text.strip().splitlines()
    if len(lines) < 2:
        return []

    # Header row
    header_line = lines[0].strip().strip("|")
    headers = [h.strip() for h in header_line.split("|")]

    # Separator row (skip)
    data_lines = lines[2:] if len(lines) >= 3 else []

    rows = []
    for line in data_lines:
        stripped = line.strip().strip("|")
        if not stripped:
            continue
        cells = [c.strip() for c in stripped.split("|")]
        if len(cells) != len(headers):
            # Try to recover: some cells may contain `|` inside (rare in these tables)
            # Fallback: pad or truncate
            if len(cells) < len(headers):
                cells += [""] * (len(headers) - len(cells))
            else:
                cells = cells[: len(headers)]
        row = dict(zip(headers, cells))
        rows.append(row)
    return rows


# ---------------------------------------------------------------------------
# Dimension extractors
# ---------------------------------------------------------------------------

def extract_recommended_option(text: str) -> str:
    """Extract recommended option from Section 3.

    Looks for the pattern '### 推荐方案：<option>' or '### Recommended Option'
    followed by a sub-heading containing the option name.
    """
    section3 = _parse_section(text, "Recommended Option（推荐方案）")
    if not section3:
        # Try English-only variant
        section3 = _parse_section(text, "Recommended Option")

    if not section3:
        return "未能提取"

    # Pattern 1: "### 推荐方案：xxx"
    m = re.search(r"###\s*推荐方案[：:]\s*(.+)", section3)
    if m:
        return m.group(1).strip()

    # Pattern 2: "### 推荐方案" then next line has the detail
    m = re.search(r"###\s*推荐方案\s*\n+\*\*建议三要素\*\*", section3)
    if m:
        # Try to find the option in the preceding heading context
        pass

    # Pattern 3: Fallback to Section 1 Executive Summary
    section1 = _parse_section(text, "Executive Summary（结论先行）")
    if not section1:
        section1 = _parse_section(text, "Executive Summary")
    if section1:
        m = re.search(r"\*\*推荐方案[：:]\s*(.+?)\*\*", section1)
        if m:
            return m.group(1).strip()

    return "未能提取"


def extract_mcda_top2(text: str) -> list[str]:
    """Extract MCDA top-2 options from Section 4 table.

    Returns a list of 2 option names in rank order, e.g. ['vLLM v0.6.x V0', 'SGLang'].
    """
    section4 = _parse_section(text, "Alternatives Considered（备选方案）")
    if not section4:
        section4 = _parse_section(text, "Alternatives Considered")

    if not section4:
        return ["未能提取", "未能提取"]

    # Locate the MCDA table — it's the first table after "MCDA 排序结果"
    # or the first table in the section
    table_match = re.search(
        r"\|[-\s|]*排名[-\s|]*方案[-\s|]*得分[-\s|]*为何不选",
        section4,
    )
    if not table_match:
        return ["未能提取", "未能提取"]

    # Collect lines starting from the table header
    table_start = table_match.start()
    # Backtrack to the beginning of the header line
    line_start = section4.rfind("\n", 0, table_start) + 1
    table_lines = []
    for line in section4[line_start:].splitlines():
        if line.strip().startswith("|"):
            table_lines.append(line)
        elif table_lines:
            break  # End of table

    if not table_lines:
        return ["未能提取", "未能提取"]

    rows = _parse_markdown_table("\n".join(table_lines))
    top2 = []
    for row in rows:
        rank = row.get("排名", "").strip().lstrip("#")
        option = row.get("方案", "").strip()
        if rank in ("1", "2") and option:
            top2.append(option)
        if len(top2) >= 2:
            break

    # Pad if fewer than 2 found
    while len(top2) < 2:
        top2.append("未能提取")

    return top2[:2]


def extract_top3_risks(text: str) -> list[str]:
    """Extract top-3 risks from Section 6 Risk Register table.

    Sorts by severity (CRITICAL > HIGH > MEDIUM > LOW), then by table order.
    Returns risk names (first column).
    """
    section6 = _parse_section(text, "Risk Register（风险登记册）")
    if not section6:
        section6 = _parse_section(text, "Risk Register")

    if not section6:
        return ["未能提取", "未能提取", "未能提取"]

    # Locate the risk table
    table_match = re.search(
        r"\|[-\s|]*风险[-\s|]*严重度[-\s|]*来源[-\s|]*缓解措施[-\s|]*Contingency",
        section6,
    )
    if not table_match:
        return ["未能提取", "未能提取", "未能提取"]

    line_start = section6.rfind("\n", 0, table_match.start()) + 1
    table_lines = []
    for line in section6[line_start:].splitlines():
        if line.strip().startswith("|"):
            table_lines.append(line)
        elif table_lines:
            break

    if not table_lines:
        return ["未能提取", "未能提取", "未能提取"]

    rows = _parse_markdown_table("\n".join(table_lines))

    # Annotate with original index for stable sort
    annotated = []
    for i, row in enumerate(rows):
        risk_name = row.get("风险", "").strip()
        severity = row.get("严重度", "").strip().upper()
        if risk_name:
            annotated.append((risk_name, severity, i))

    # Sort: severity order first, then original table order
    annotated.sort(key=lambda x: (SEVERITY_ORDER.get(x[1], 99), x[2]))

    top3 = [a[0] for a in annotated[:3]]
    while len(top3) < 3:
        top3.append("未能提取")

    return top3[:3]


def extract_confidence(text: str) -> str:
    """Extract overall confidence level from Section 7.

    Looks for '总体置信度：高/中/低' or '总体置信度：中高'.
    Normalizes to: 高, 中高, 中, 中低, 低.
    """
    section7 = _parse_section(text, "Confidence & Conditions（置信度与条件变化）")
    if not section7:
        section7 = _parse_section(text, "Confidence & Conditions")

    if not section7:
        return "未能提取"

    # Pattern: **总体置信度：XXX** or **总体置信度**：XXX
    m = re.search(r"总体置信度[：:*\s]*(.+?)[。\*\n]", section7)
    if m:
        raw = m.group(1).strip().rstrip("*").strip()
        # Normalize
        raw = re.sub(r"[（(].*?[)）]", "", raw).strip()
        return raw

    return "未能提取"


# ---------------------------------------------------------------------------
# Consistency calculators
# ---------------------------------------------------------------------------

def _recommended_option_agreement(options: list[str]) -> float:
    """Fraction of runs that agree on the same recommendation (majority)."""
    if not options or all(o == "未能提取" for o in options):
        return 0.0
    # Normalize all options to canonical names
    normalized = [_normalize_option(o) for o in options]
    # Find the most common recommendation
    counter = Counter(normalized)
    most_common_count = counter.most_common(1)[0][1]
    return most_common_count / len(normalized)


def _risk_overlap(risk_sets: list[list[str]]) -> float:
    """Average pairwise Jaccard similarity of risk sets (normalized categories).

    For each pair of runs, compute |intersection| / |union|, then average.
    Risk names are first normalized to canonical categories via keyword matching.
    """
    n = len(risk_sets)
    if n < 2:
        return 1.0  # Single run trivially consistent

    # Normalize risk names to canonical categories
    normalized = [[_normalize_risk_category(r) for r in risks] for risks in risk_sets]

    jaccards = []
    for i in range(n):
        for j in range(i + 1, n):
            set_i = set(normalized[i])
            set_j = set(normalized[j])
            # Remove "未能提取" from consideration
            set_i.discard("未能提取")
            set_j.discard("未能提取")
            if not set_i and not set_j:
                jaccards.append(1.0)  # Both empty → agree
            elif not set_i or not set_j:
                jaccards.append(0.0)  # One empty, one not → disagree
            else:
                intersection = len(set_i & set_j)
                union = len(set_i | set_j)
                jaccards.append(intersection / union if union > 0 else 0.0)

    return sum(jaccards) / len(jaccards) if jaccards else 0.0


def _confidence_agreement(confidences: list[str]) -> float:
    """Fraction of runs with the same confidence level."""
    if not confidences or all(c == "未能提取" for c in confidences):
        return 0.0
    valid = [c for c in confidences if c != "未能提取"]
    if not valid:
        return 0.0
    counter = Counter(valid)
    most_common_count = counter.most_common(1)[0][1]
    return most_common_count / len(confidences)


def _mcda_agreement(mcda_lists: list[list[str]]) -> float:
    """Fraction of runs where the top-2 MCDA ranking is identical.

    Normalizes each option to canonical name before comparison.
    """
    if not mcda_lists:
        return 0.0
    n = len(mcda_lists)

    # Normalize each option in each list
    normalized = []
    for lst in mcda_lists:
        norm = [_normalize_option(o) for o in lst]
        normalized.append(tuple(norm))

    # Count the most common ordering
    counter = Counter(normalized)
    most_common_count = counter.most_common(1)[0][1]
    return most_common_count / n


# ---------------------------------------------------------------------------
# Thresholds (hard-coded per spec; configurable later)
# ---------------------------------------------------------------------------

THRESHOLDS = {
    "recommended_option": 0.90,
    "risk_overlap": 2.0 / 3.0,  # ≈ 0.667
    "confidence": 0.80,
    "mcda": 0.80,
}


# ---------------------------------------------------------------------------
# Main logic
# ---------------------------------------------------------------------------

def parse_file(filepath: str) -> dict:
    """Parse a single decision-brief.md and return extracted dimensions."""
    with open(filepath, "r", encoding="utf-8") as f:
        text = f.read()

    recommended = extract_recommended_option(text)
    mcda_top2 = extract_mcda_top2(text)
    top3_risks = extract_top3_risks(text)
    confidence = extract_confidence(text)

    return {
        "file": filepath,
        "recommended_option_raw": recommended,
        "recommended_option_normalized": _normalize_option(recommended),
        "mcda_top2_raw": mcda_top2,
        "mcda_top2_normalized": [_normalize_option(o) for o in mcda_top2],
        "top3_risks": top3_risks,
        "top3_risks_normalized": [_normalize_risk_category(r) for r in top3_risks],
        "confidence_raw": confidence,
    }


def collect_files(args) -> list[str]:
    """Resolve input files from CLI arguments."""
    files = []
    if args.files:
        files.extend(args.files)
    if args.dir:
        dirpath = Path(args.dir)
        if not dirpath.is_dir():
            print(f"错误：目录不存在: {args.dir}", file=sys.stderr)
            sys.exit(1)
        # Find all decision-brief.md files recursively
        for root, _dirs, filenames in os.walk(dirpath):
            for fn in filenames:
                if fn == "decision-brief.md":
                    files.append(os.path.join(root, fn))
        if not files:
            print(f"警告：在目录 {args.dir} 中未找到任何 decision-brief.md 文件")
    return sorted(files)


def compute_report(parsed: list[dict]) -> dict:
    """Compute consistency report from parsed data."""
    n = len(parsed)

    # Extract vectors
    options_raw = [p["recommended_option_raw"] for p in parsed]
    options_norm = [p["recommended_option_normalized"] for p in parsed]
    risks = [p["top3_risks"] for p in parsed]
    confidences = [p["confidence_raw"] for p in parsed]
    mcda_raw = [p["mcda_top2_raw"] for p in parsed]
    mcda_norm = [p["mcda_top2_normalized"] for p in parsed]

    # Compute metrics
    opt_agree = _recommended_option_agreement(options_raw)
    risk_overlap = _risk_overlap(risks)
    conf_agree = _confidence_agreement(confidences)
    mcda_agree = _mcda_agreement(mcda_norm)

    # Threshold checks
    checks = {
        "recommended_option": {
            "value": round(opt_agree, 4),
            "threshold": THRESHOLDS["recommended_option"],
            "pass": opt_agree >= THRESHOLDS["recommended_option"],
        },
        "risk_overlap": {
            "value": round(risk_overlap, 4),
            "threshold": round(THRESHOLDS["risk_overlap"], 4),
            "pass": risk_overlap >= THRESHOLDS["risk_overlap"],
        },
        "confidence": {
            "value": round(conf_agree, 4),
            "threshold": THRESHOLDS["confidence"],
            "pass": conf_agree >= THRESHOLDS["confidence"],
        },
        "mcda": {
            "value": round(mcda_agree, 4),
            "threshold": THRESHOLDS["mcda"],
            "pass": mcda_agree >= THRESHOLDS["mcda"],
        },
    }

    all_pass = all(c["pass"] for c in checks.values())
    failed_dims = [dim for dim, c in checks.items() if not c["pass"]]

    conclusion = "结论稳定" if all_pass else "结论不稳定，建议人工复核"

    report = {
        "title": "P0-C1: Conclusion Reproducibility Check",
        "total_runs": n,
        "files": [p["file"] for p in parsed],
        "per_file": [
            {
                "file": p["file"],
                "recommended_option": p["recommended_option_raw"],
                "recommended_option_normalized": p["recommended_option_normalized"],
                "mcda_top2": p["mcda_top2_raw"],
                "mcda_top2_normalized": p["mcda_top2_normalized"],
                "top3_risks": p["top3_risks"],
                "top3_risks_normalized": p["top3_risks_normalized"],
                "confidence": p["confidence_raw"],
            }
            for p in parsed
        ],
        "consistency_metrics": checks,
        "all_pass": all_pass,
        "failed_dimensions": failed_dims,
        "conclusion": conclusion,
    }

    return report


def print_summary(report: dict):
    """Print a human-readable summary to console."""
    print("=" * 70)
    print("  P0-C1: Conclusion Reproducibility Check")
    print("=" * 70)
    print(f"\n总运行次数: {report['total_runs']}")
    print(f"文件列表:")
    for f in report["files"]:
        print(f"  - {f}")

    print(f"\n{'维度':<20} {'数值':<10} {'阈值':<10} {'判定':<8}")
    print("-" * 50)
    dim_labels = {
        "recommended_option": "推荐方案一致率",
        "risk_overlap": "关键风险重叠率",
        "confidence": "置信度等级一致率",
        "mcda": "MCDA排序一致率",
    }
    for dim, info in report["consistency_metrics"].items():
        label = dim_labels.get(dim, dim)
        status = "PASS" if info["pass"] else "FAIL"
        print(f"{label:<20} {info['value']:<10.2%} {info['threshold']:<10.0%} {status:<8}")

    print(f"\n{'─' * 50}")
    print(f"总体结论: {report['conclusion']}")
    if report["failed_dimensions"]:
        print(f"失败维度: {', '.join(report['failed_dimensions'])}")
        print("建议: 人工复核上述维度的结论一致性")
    print("=" * 70)


def main():
    parser = argparse.ArgumentParser(
        description="P0-C1: 结论可重复性检查 — 解析 N 次 decision-brief.md 并计算 4 维度一致性"
    )
    parser.add_argument(
        "--files",
        nargs="+",
        help="一个或多个 decision-brief.md 文件路径",
    )
    parser.add_argument(
        "--dir",
        help="包含 decision-brief.md 文件的目录（递归搜索）",
    )
    parser.add_argument(
        "--output",
        "-o",
        default=None,
        help="输出 JSON 报告路径 (默认: conclusion-reproducibility-report.json)",
    )
    args = parser.parse_args()

    if not args.files and not args.dir:
        parser.print_help()
        print("\n错误：必须指定 --files 或 --dir", file=sys.stderr)
        sys.exit(1)

    # Collect files
    files = collect_files(args)
    if not files:
        print("错误：未找到任何 decision-brief.md 文件", file=sys.stderr)
        sys.exit(1)

    print(f"找到 {len(files)} 个 decision-brief.md 文件")

    # Parse each file
    parsed = []
    for fp in files:
        if not os.path.isfile(fp):
            print(f"警告：文件不存在，跳过: {fp}", file=sys.stderr)
            continue
        try:
            result = parse_file(fp)
            parsed.append(result)
        except Exception as e:
            print(f"错误：解析文件失败 {fp}: {e}", file=sys.stderr)
            continue

    if len(parsed) < 1:
        print("错误：没有成功解析任何文件", file=sys.stderr)
        sys.exit(1)

    # Compute report
    report = compute_report(parsed)

    # Output
    output_path = args.output or "conclusion-reproducibility-report.json"
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"\n报告已写入: {output_path}")

    # Console summary
    print_summary(report)

    # Exit code
    sys.exit(0 if report["all_pass"] else 1)


if __name__ == "__main__":
    main()
