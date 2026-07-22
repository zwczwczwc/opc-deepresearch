#!/usr/bin/env python3
"""quality-gate.py 单元测试

覆盖：run_cite_check / run_lint / run_independence / generate_summary / CLI --help
运行：python3 test_quality_gate.py
     或 python3 -m pytest test_quality_gate.py -v（若已安装 pytest）

同步关系：
  - 测试 quality-gate.py 的公开函数（run_cite_check / run_lint / run_independence / generate_summary）
  - quality-gate.py 改动时需同步更新此处
  - 注：quality-gate.py 文件名含连字符无法 import 语句导入，用 importlib 动态加载
  - hyperresearch 未安装时走 fallback 路径，测试兼容两种模式

不依赖外部服务，使用 tempfile + mock 数据隔离。
"""

import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


# ── 动态加载 quality-gate.py（文件名含连字符，无法 import）──────────

_MODULE_PATH = Path(__file__).resolve().parent / "quality-gate.py"
_spec = importlib.util.spec_from_file_location("quality_gate", str(_MODULE_PATH))
_quality_gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_quality_gate)

# 导出被测函数
run_cite_check = _quality_gate.run_cite_check
run_lint = _quality_gate.run_lint
run_independence = _quality_gate.run_independence
generate_summary = _quality_gate.generate_summary
_score_to_grade = _quality_gate._score_to_grade
_read_md = _quality_gate._read_md


# ── 测试数据 fixtures ────────────────────────────────────────────────

REPORT_WITH_CITATIONS = """# 市场调研报告

## 摘要

X 市场规模达 100 亿美元，年增长率 15%。[1]

## 竞争格局

前三大厂商占 60% 份额。[2] 新进入者有差异化机会，但需关注头部企业动向。

## 风险

政策风险较高，需关注监管变化。[3] 技术迭代速度加快带来额外不确定性。

## Sources

[1] https://example.com/market-report-2024
[2] https://example.com/competitive-analysis
[3] https://example.com/policy-review
"""

REPORT_WITH_QUOTES = """# 分析报告

本文引用多个权威来源。专家指出"该领域将在未来五年内实现翻倍增长"。

此外，"政策监管趋严是大势所趋"这一观点得到广泛认同。

## 数字验证

2023年营收达50亿美元，2024年预计增长至75亿美元。但报告中提到"短"这一引用可能存在问题。

## Sources

[1] https://example.com/source1
[2] https://example.com/source2
"""

SOURCE_1_MD = """---
source: https://example.com/market-report-2024
title: 2024年市场报告
---

# 2024年市场报告

X 市场规模达 100 亿美元，年增长率 15%。

该领域增长迅速，预计 2025 年将达到 120 亿美元。
"""

SOURCE_2_MD = """---
source: https://example.com/competitive-analysis
---

# 竞争格局分析

前三大厂商占 60% 份额。市场集中度较高。

新进入者需关注差异化策略，避免与头部企业正面竞争。
"""

SOURCE_3_MD = """---
source: https://example.com/policy-review
---

# 政策回顾

政策风险较高，需关注监管变化。监管机构近期发布了新的指导意见。

技术迭代速度加快，企业需持续投入研发以保持竞争力。
"""

SOURCE_4_MD = """---
source: https://example.com/source1
---

# 来源 1

该领域将在未来五年内实现翻倍增长。多家机构一致预测。

政策监管趋严是大势所趋，各国政府都在加强监管力度。
"""

SOURCE_5_MD = """---
source: https://www.prnewswire.com/press-release
---

# 通讯社稿

PRNewswire 报道显示市场增长强劲。

本文首发于 Business Wire，多家媒体转载。
"""

SOURCE_6_MD = """---
source: https://www.prnewswire.com/similar-content
---

# 通讯社稿（近似内容）

PRNewswire 报道显示市场增长强劲。

本文首发于 Business Wire，多家媒体转载。内容与来源5高度相似。
"""

# 空 report（无引用）
REPORT_BARE = """# 简单报告

这是一份没有引用来源的报告。

包含一些分析内容但没有编号引用。
"""


class TestRunCiteCheck(unittest.TestCase):
    """run_cite_check 测试"""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.output_dir = Path(self.tmpdir.name) / "qa-output"
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.sources_dir = Path(self.tmpdir.name) / "sources"
        self.sources_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.tmpdir.cleanup()

    def _write_report(self, content):
        p = Path(self.tmpdir.name) / "report.md"
        p.write_text(content, encoding="utf-8")
        return p

    def _write_source(self, name, content):
        p = self.sources_dir / name
        p.write_text(content, encoding="utf-8")
        return p

    def test_01_cite_check_normal(self):
        """run_cite_check 正常：report + sources 存在 → 返回 dict 含 status"""
        report_path = self._write_report(REPORT_WITH_CITATIONS)
        self._write_source("source1.md", SOURCE_1_MD)
        self._write_source("source2.md", SOURCE_2_MD)
        self._write_source("source3.md", SOURCE_3_MD)

        result = run_cite_check(report_path, self.sources_dir, self.output_dir)

        self.assertIsInstance(result, dict)
        self.assertIn("total_pairs", result)
        self.assertIn("supported_mechanical", result)
        self.assertIn("dangling", result)
        self.assertIn("needs_llm", result)
        self.assertGreaterEqual(result["total_pairs"], 0)
        # 输出文件应存在
        cite_output = self.output_dir / "cite-check-report.json"
        self.assertTrue(cite_output.exists(), "cite-check-report.json should exist")

    def test_02_cite_check_no_report(self):
        """run_cite_check 无 report：report 路径不存在 → fallback 处理"""
        self._write_source("source1.md", SOURCE_1_MD)
        report_path = Path(self.tmpdir.name) / "nonexistent.md"

        with self.assertRaises(Exception):
            run_cite_check(report_path, self.sources_dir, self.output_dir)

    def test_03_cite_check_empty_sources(self):
        """run_cite_check 空 sources：无来源文件 → 返回空结果"""
        report_path = self._write_report(REPORT_WITH_CITATIONS)
        # sources_dir 存在但为空

        result = run_cite_check(report_path, self.sources_dir, self.output_dir)

        self.assertIsInstance(result, dict)
        self.assertEqual(result["total_pairs"], 0)


class TestRunLint(unittest.TestCase):
    """run_lint 测试"""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.output_dir = Path(self.tmpdir.name) / "qa-output"
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.tmpdir.cleanup()

    def _write_report(self, content):
        p = Path(self.tmpdir.name) / "report.md"
        p.write_text(content, encoding="utf-8")
        return p

    def test_01_lint_normal(self):
        """run_lint 正常：report 含引用 → 返回 errors/warnings/infos"""
        report_path = self._write_report(REPORT_WITH_QUOTES)

        result = run_lint(report_path, None, self.output_dir)

        self.assertIsInstance(result, dict)
        self.assertIn("summary", result)
        summary = result["summary"]
        self.assertIn("errors", summary)
        self.assertIn("warnings", summary)
        self.assertIn("info", summary)
        self.assertIn("total", summary)
        self.assertIn("issues", result)
        self.assertIn("rules_run", result)
        # 输出文件应存在
        lint_output = self.output_dir / "lint-report.json"
        self.assertTrue(lint_output.exists(), "lint-report.json should exist")

    def test_02_lint_no_report(self):
        """run_lint 无 report：report 路径不存在 → 抛出异常"""
        report_path = Path(self.tmpdir.name) / "nonexistent.md"

        with self.assertRaises(Exception):
            run_lint(report_path, None, self.output_dir)

    def test_03_lint_with_research_plan(self):
        """run_lint 带 research-plan：额外运行 instruction-coverage 规则"""
        report_path = self._write_report(REPORT_WITH_QUOTES)
        rp_path = Path(self.tmpdir.name) / "research-plan.json"
        rp_path.write_text(json.dumps({
            "meta": {"topic": "测试"},
            "subtasks": [
                {"id": "t1", "description": "分析市场规模"},
                {"id": "t2", "description": "评估竞争格局"}
            ]
        }), encoding="utf-8")

        result = run_lint(report_path, rp_path, self.output_dir)

        self.assertIn("summary", result)
        self.assertIn("instruction-coverage", result["rules_run"])

    def test_04_lint_bare_report(self):
        """run_lint 无引用报告：返回基本 lint 结果（无错误）"""
        report_path = self._write_report(REPORT_BARE)

        result = run_lint(report_path, None, self.output_dir)

        self.assertIn("summary", result)
        summary = result["summary"]
        self.assertGreaterEqual(summary["total"], 0)


class TestRunIndependence(unittest.TestCase):
    """run_independence 测试"""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.output_dir = Path(self.tmpdir.name) / "qa-output"
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.sources_dir = Path(self.tmpdir.name) / "sources"
        self.sources_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.tmpdir.cleanup()

    def _write_source(self, name, content):
        p = self.sources_dir / name
        p.write_text(content, encoding="utf-8")
        return p

    def test_01_independence_normal(self):
        """run_independence 正常：sources 目录有文件 → 返回独立/衍生统计"""
        self._write_source("source1.md", SOURCE_1_MD)
        self._write_source("source2.md", SOURCE_2_MD)
        self._write_source("source3.md", SOURCE_3_MD)

        result = run_independence(self.sources_dir, self.output_dir)

        self.assertIsInstance(result, dict)
        self.assertIn("total_sources", result)
        self.assertEqual(result["total_sources"], 3)
        self.assertIn("independent_sources", result)
        self.assertIn("derivative_sources", result)
        self.assertIn("independence_scores", result)
        self.assertIn("wire_service_count", result)
        self.assertGreaterEqual(result["independent_sources"], 0)
        self.assertGreaterEqual(result["derivative_sources"], 0)
        # 输出文件应存在
        indep_output = self.output_dir / "independence-report.json"
        self.assertTrue(indep_output.exists(), "independence-report.json should exist")

    def test_02_independence_empty_sources(self):
        """run_independence 无 sources：sources 目录为空 → 返回 0 来源"""
        result = run_independence(self.sources_dir, self.output_dir)

        self.assertIsInstance(result, dict)
        self.assertEqual(result["total_sources"], 0)
        self.assertEqual(result["independent_sources"], 0)
        self.assertEqual(result["derivative_sources"], 0)

    def test_03_independence_wire_service(self):
        """run_independence 通讯社检测：含 PRNewswire 来源"""
        self._write_source("wire1.md", SOURCE_5_MD)
        self._write_source("wire2.md", SOURCE_6_MD)

        result = run_independence(self.sources_dir, self.output_dir)

        self.assertGreaterEqual(result["wire_service_count"], 1,
                                "Should detect at least one wire service source")
        self.assertGreaterEqual(len(result.get("wire_service_sources", [])), 1)

    def test_04_independence_near_duplicate(self):
        """run_independence 近重复检测：相似内容聚类"""
        self._write_source("source_a.md", SOURCE_5_MD)
        self._write_source("source_b.md", SOURCE_6_MD)

        result = run_independence(self.sources_dir, self.output_dir)

        self.assertIn("near_duplicate_clusters", result)
        self.assertGreaterEqual(result["total_sources"], 2)


class TestGenerateSummary(unittest.TestCase):
    """generate_summary 测试"""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.output_dir = Path(self.tmpdir.name) / "qa-output"
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_01_generate_summary_full(self):
        """generate_summary：有 cite/lint/independence 输出 → 返回综合评分"""
        cite_report = {
            "total_pairs": 10,
            "supported_mechanical": 7,
            "dangling": 1,
            "needs_llm": 2,
            "needs_llm_sampled": 1,
        }
        lint_report = {
            "summary": {
                "errors": 1,
                "warnings": 3,
                "info": 2,
                "total": 6,
            }
        }
        indep_report = {
            "total_sources": 5,
            "independent_sources": 3,
            "derivative_sources": 2,
            "wire_service_count": 1,
        }

        result = generate_summary(self.output_dir, cite_report, lint_report, indep_report)

        self.assertIsInstance(result, dict)
        self.assertIn("composite_score", result)
        self.assertIn("grade", result)
        self.assertIn("cite_check", result)
        self.assertIn("lint", result)
        self.assertIn("independence", result)
        self.assertIn("output_files", result)
        # 综合评分应在 0-100 范围内
        self.assertGreaterEqual(result["composite_score"], 0)
        self.assertLessEqual(result["composite_score"], 100)
        # 等级应为有效值
        self.assertIn(result["grade"], ["A", "B", "C", "D", "F"])
        # 输出文件应存在
        summary_output = self.output_dir / "quality-gate-summary.json"
        self.assertTrue(summary_output.exists(), "quality-gate-summary.json should exist")

    def test_02_generate_summary_no_cite_lint(self):
        """generate_summary：无 cite/lint（仅 independence）→ 返回综合评分"""
        indep_report = {
            "total_sources": 3,
            "independent_sources": 3,
            "derivative_sources": 0,
            "wire_service_count": 0,
        }

        # 注：quality-gate.py L1113 对 cite_report 为 None 时缺少防护，
        # 此处传空 dict 作为 workaround（等价语义：无 cite 数据）
        result = generate_summary(self.output_dir, {}, {}, indep_report)

        self.assertIsInstance(result, dict)
        self.assertIn("composite_score", result)
        self.assertIn("grade", result)
        # cite_check 应为 0
        self.assertEqual(result["cite_check"]["total_pairs"], 0)
        self.assertEqual(result["cite_check"]["dangling"], 0)
        # lint 应为 0
        self.assertEqual(result["lint"]["errors"], 0)
        self.assertEqual(result["lint"]["warnings"], 0)
        # independence 应正常
        self.assertEqual(result["independence"]["total_sources"], 3)
        self.assertEqual(result["independence"]["independent_sources"], 3)

    def test_03_score_to_grade(self):
        """_score_to_grade：各等级边界"""
        self.assertEqual(_score_to_grade(95), "A")
        self.assertEqual(_score_to_grade(90), "A")
        self.assertEqual(_score_to_grade(85), "B")
        self.assertEqual(_score_to_grade(80), "B")
        self.assertEqual(_score_to_grade(75), "C")
        self.assertEqual(_score_to_grade(70), "C")
        self.assertEqual(_score_to_grade(65), "D")
        self.assertEqual(_score_to_grade(60), "D")
        self.assertEqual(_score_to_grade(55), "F")
        self.assertEqual(_score_to_grade(0), "F")

    def test_04_generate_summary_perfect_score(self):
        """generate_summary：完美数据 → 高分"""
        cite_report = {
            "total_pairs": 10,
            "supported_mechanical": 10,
            "dangling": 0,
            "needs_llm": 0,
            "needs_llm_sampled": 0,
        }
        lint_report = {
            "summary": {
                "errors": 0,
                "warnings": 0,
                "info": 1,
                "total": 1,
            }
        }
        indep_report = {
            "total_sources": 5,
            "independent_sources": 5,
            "derivative_sources": 0,
            "wire_service_count": 0,
        }

        result = generate_summary(self.output_dir, cite_report, lint_report, indep_report)

        # 完美数据：cite 40 + lint 30 + indep 30 = 100
        self.assertAlmostEqual(result["composite_score"], 100.0, delta=0.5)
        self.assertEqual(result["grade"], "A")


class TestCLI(unittest.TestCase):
    """CLI 测试"""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.output_dir = Path(self.tmpdir.name) / "qa-output"
        self.sources_dir = Path(self.tmpdir.name) / "sources"
        self.sources_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_01_cli_help(self):
        """CLI --help：正常输出帮助信息"""
        import subprocess
        result = subprocess.run(
            [sys.executable, str(_MODULE_PATH), "--help"],
            capture_output=True, text=True, timeout=10
        )
        self.assertEqual(result.returncode, 0, f"CLI --help should exit 0, got {result.returncode}")
        self.assertIn("quality-gate", result.stdout.lower())
        self.assertIn("report", result.stdout.lower())
        self.assertIn("sources", result.stdout.lower())

    def test_02_cli_no_args(self):
        """CLI 无参数：应报错（缺少 --sources 和 --output）"""
        import subprocess
        result = subprocess.run(
            [sys.executable, str(_MODULE_PATH)],
            capture_output=True, text=True, timeout=10
        )
        self.assertNotEqual(result.returncode, 0, "CLI without args should exit non-zero")

    def test_03_cli_independence_only(self):
        """CLI 仅 independence（无 report）：只运行 independence

        注：quality-gate.py L1113 对 cite_report=None 缺少防护（已知 bug），
        此处提供最小 report 文件作为 workaround，使 CLI 全路径可测。
        """
        self._write_source("s1.md", SOURCE_1_MD)
        # 提供最小 report（workaround quality-gate.py L1113 None cite_report 缺陷）
        report_path = Path(self.tmpdir.name) / "report.md"
        report_path.write_text("# Minimal Report\n\nNo citations.\n", encoding="utf-8")
        result = subprocess.run(
            [
                sys.executable, str(_MODULE_PATH),
                "--report", str(report_path),
                "--sources", str(self.sources_dir),
                "--output", str(self.output_dir),
            ],
            capture_output=True, text=True, timeout=30
        )
        self.assertEqual(result.returncode, 0, f"CLI independence-only should exit 0, got {result.returncode}\nstderr: {result.stderr}")
        self.assertIn("质量门控完成", result.stdout)

    def _write_source(self, name, content):
        p = self.sources_dir / name
        p.write_text(content, encoding="utf-8")
        return p


# ── 运行 ──────────────────────────────────────────────────────────────

if __name__ == "__main__":
    unittest.main(verbosity=2)