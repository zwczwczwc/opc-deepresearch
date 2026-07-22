#!/usr/bin/env python3
"""decision-gate.py 单元测试

覆盖：4 正常路径 + 3 HIGH 边界 + 2 其他边界 = 9 场景（原有 18 测试）
     + 2 P1 + 6 P2 + 3 P3 覆盖缺口 = 11 项补充（共 29 测试）
运行：python3 test_decision_gate.py
     或 python3 -m pytest test_decision_gate.py -v（若已安装 pytest）

注意：decision-gate.py 文件名含连字符，无法用 import 语句导入，
     通过 importlib 动态加载。
# 注：decision-gate.py 文件名含连字符无法 import 语句导入，用 importlib 动态加载。
# 不改名为 decision_gate.py 是为保持与 SKILL.md CLI 路径引用一致。
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path


# ── 动态加载 decision-gate.py（文件名含连字符，无法 import）──────

_MODULE_PATH = Path(__file__).resolve().parent / "decision-gate.py"
_spec = importlib.util.spec_from_file_location("decision_gate", str(_MODULE_PATH))
_decision_gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_decision_gate)

# 导出被测函数
run_scaffold = _decision_gate.run_scaffold
run_mcda = _decision_gate.run_mcda
generate_summary = _decision_gate.generate_summary
_mcda_fallback = _decision_gate._mcda_fallback

# 固定路径
CHECKLIST_PATH = Path(__file__).resolve().parent / "etd-checklist.json"

# ── 测试数据 fixtures ─────────────────────────────────────────────

FINAL_REPORT_MD = """# 测试报告

## 市场规模
X 市场规模达 100 亿美元，年增长率 15%。建议重点关注该领域。

## 竞争格局
前三大厂商占 60% 份额。新进入者有差异化机会，但需关注头部企业动向。

## 风险
政策风险较高，需关注监管变化。技术迭代速度加快带来额外不确定性。
"""

RESEARCH_PLAN_L2 = {
    "meta": {"topic": "测试", "version": "v1"},
    "objective": "评估是否进入X市场",
    "taskType": "L2",
    "decisionContext": {
        "decisionQuestion": "是否进入X市场",
        "successCriteria": "ROI>20%",
        "riskAppetite": "balanced",
        "constraints": "预算500万"
    },
    "subtasks": []
}

RESEARCH_PLAN_L1 = {
    "meta": {"topic": "测试", "version": "v1"},
    "objective": "综述X领域",
    "taskType": "L1",
    "decisionContext": {},
    "subtasks": []
}

MCDA_INPUT_NORMAL = {
    "alternatives": ["方案A", "方案B", "方案C"],
    "criteria": ["收益", "成本", "可行性"],
    "criterion_types": ["max", "min", "max"],
    "pairwise_matrix": [[1, 3, 5], [0.33, 1, 3], [0.2, 0.33, 1]],
    "score_matrix": [[8, 3, 9], [6, 7, 7], [5, 9, 6]]
}


# ── 辅助函数 ──────────────────────────────────────────────────────

def _write_file(filepath: Path, content):
    """写入文本文件"""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    filepath.write_text(content, encoding="utf-8")


def _write_json_file(filepath: Path, data):
    """写入 JSON 文件"""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    filepath.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


# ── 测试类 ────────────────────────────────────────────────────────

class TestScaffoldNormalPath(unittest.TestCase):
    """T1: scaffold 正常路径"""

    def test_scaffold_normal(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L2)

            result = run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)

            # ── 返回值断言 ──
            self.assertEqual(result["status"], "scaffold_ready")
            self.assertFalse(result["cynefin_diagnosed"])
            self.assertEqual(result["etd_criteria_total"], 12)
            self.assertEqual(result["etd_criteria_filled"], 0)

            # ── decision-context.json 断言 ──
            dc_path = output_dir / "decision-context.json"
            self.assertTrue(dc_path.exists(), "decision-context.json 应生成")
            dc = json.loads(dc_path.read_text(encoding="utf-8"))

            cynefin = dc["cynefin_diagnosis"]
            self.assertIn("_prompt", cynefin)
            self.assertIn("framework_source", cynefin)
            self.assertIn("context_signals", cynefin)
            self.assertIn("decision_context", cynefin)
            self.assertIsInstance(cynefin["context_signals"], list)
            self.assertTrue(len(cynefin["context_signals"]) > 0,
                            "应从报告提取上下文信号")
            self.assertEqual(dc["task_type"], "L2")
            self.assertTrue(dc["stage5_required"],
                            "L2 任务必须要求 Stage 5")

            # ── etd-assessment.json 断言 ──
            etd_path = output_dir / "etd-assessment.json"
            self.assertTrue(etd_path.exists(), "etd-assessment.json 应生成")
            etd = json.loads(etd_path.read_text(encoding="utf-8"))

            self.assertEqual(len(etd["criteria"]), 12,
                             "应有 12 个 EtD 准则")
            for crit in etd["criteria"]:
                self.assertIsNone(crit["rating"],
                                  f"准则 {crit['id']} rating 应为 None（待 Leader 填充）")
                self.assertIn("id", crit)
                self.assertIn("name", crit)
                self.assertIn("question", crit)
                self.assertIn("scale", crit)
                self.assertIn("evidence_refs", crit)

            self.assertIsNone(etd.get("mcda"), "初始 mcda 应为 None")


class TestMCDAFallbackNormalPath(unittest.TestCase):
    """T2: mcda fallback 正常路径"""

    def test_mcda_fallback_normal(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            mcda_input_path = output_dir / "mcda-input.json"
            _write_json_file(mcda_input_path, MCDA_INPUT_NORMAL)

            result = run_mcda(mcda_input_path, output_dir)

            # ── 方法验证（P2-5: 兼容 pyDecision 已安装/未安装环境）──
            self.assertIn(result["method"], ["fallback_weighted", "ahp_topsis"])

            # ── ranking 验证 ──
            ranking = result["ranking"]
            self.assertEqual(len(ranking), 3, "应有 3 个方案的排序")
            for item in ranking:
                self.assertIn("alternative", item)
                self.assertIn("score", item)
                self.assertIn("rank", item)
                self.assertIsInstance(item["score"], float)
                self.assertIsInstance(item["rank"], int)

            # rank 按 score 降序（1,2,3）
            scores = [item["score"] for item in ranking]
            ranks = [item["rank"] for item in ranking]
            self.assertEqual(ranks, [1, 2, 3],
                             "rank 应为 1,2,3 按 score 降序")
            self.assertGreaterEqual(scores[0], scores[1])
            self.assertGreaterEqual(scores[1], scores[2])

            # ── weights 验证 ──
            weights = result["weights"]
            self.assertEqual(len(weights), 3, "应有 3 个准则权重")
            self.assertAlmostEqual(sum(weights), 1.0, places=3,
                                   msg="权重和应≈1.0")
            for w in weights:
                self.assertIsInstance(w, float)
                self.assertGreaterEqual(w, 0.0)
                self.assertLessEqual(w, 1.0)

            # ── 输出文件验证 ──
            mcda_output_path = output_dir / "mcda-ranking.json"
            self.assertTrue(mcda_output_path.exists(),
                            "mcda-ranking.json 应生成")


class TestSummaryNormalPath(unittest.TestCase):
    """T3: summary 正常路径"""

    def test_summary_scaffold_ready(self):
        """未填充时返回 scaffold_ready"""
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L2)

            # 先跑 scaffold
            run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)

            # 再跑 summary
            result = generate_summary(output_dir)

            self.assertEqual(result["status"], "scaffold_ready")
            self.assertFalse(result["cynefin_diagnosed"])
            self.assertEqual(result["etd_criteria_filled"], 0)
            self.assertEqual(result["etd_criteria_total"], 12)
            self.assertFalse(result["mcda_completed"])

            # pending_leader_actions 含 Cynefin + EtD
            actions = result["pending_leader_actions"]
            self.assertTrue(any("Cynefin" in a for a in actions),
                            "待办应含 Cynefin 诊断")
            self.assertTrue(any("EtD" in a for a in actions),
                            "待办应含 EtD 评估")

            # 输出文件验证
            summary_path = output_dir / "decision-gate-summary.json"
            self.assertTrue(summary_path.exists(),
                            "decision-gate-summary.json 应生成")

    def test_summary_assessment_in_progress(self):
        """部分填充时返回 assessment_in_progress"""
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L2)
            run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)

            # 手动填充部分 criteria 的 rating
            etd_path = output_dir / "etd-assessment.json"
            etd = json.loads(etd_path.read_text(encoding="utf-8"))
            etd["criteria"][0]["rating"] = "high"
            etd["criteria"][1]["rating"] = "moderate"
            _write_json_file(etd_path, etd)

            result = generate_summary(output_dir)

            self.assertEqual(result["status"], "assessment_in_progress")
            self.assertFalse(result["cynefin_diagnosed"])
            self.assertEqual(result["etd_criteria_filled"], 2)
            self.assertEqual(result["etd_criteria_total"], 12)

    # P1-2: assessment_complete 终端状态测试
    def test_summary_assessment_complete(self):
        """全部 12 准则填充 + Cynefin 已诊断 + MCDA 已完成 → assessment_complete"""
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"
            mcda_input_path = output_dir / "mcda-input.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L2)
            _write_json_file(mcda_input_path, MCDA_INPUT_NORMAL)
            run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)

            # 手动将全部 12 个 criteria 的 rating 设为非 None
            etd_path = output_dir / "etd-assessment.json"
            etd = json.loads(etd_path.read_text(encoding="utf-8"))
            for crit in etd["criteria"]:
                crit["rating"] = "high"
            _write_json_file(etd_path, etd)

            # 手动将 decision-context.json 的 cynefin_diagnosis.diagnosis 设为非 None
            dc_path = output_dir / "decision-context.json"
            dc = json.loads(dc_path.read_text(encoding="utf-8"))
            dc["cynefin_diagnosis"]["diagnosis"] = "complicated"
            _write_json_file(dc_path, dc)

            # 运行 MCDA 以清空 pending_leader_actions（assessment_complete 要求 mcda 已完成）
            run_mcda(mcda_input_path, output_dir)

            result = generate_summary(output_dir)

            self.assertEqual(result["status"], "assessment_complete")
            self.assertEqual(result["pending_leader_actions"], [])
            self.assertEqual(result["etd_criteria_filled"], 12)
            self.assertEqual(result["etd_criteria_total"], 12)
            self.assertTrue(result["cynefin_diagnosed"])
            self.assertEqual(result["cynefin_diagnosis"], "complicated")
            self.assertTrue(result["mcda_completed"])


class TestAllFullFlow(unittest.TestCase):
    """T4: all 全流程"""

    def test_full_flow(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"
            mcda_input_path = output_dir / "mcda-input.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L2)
            _write_json_file(mcda_input_path, MCDA_INPUT_NORMAL)

            # 依次执行三个函数
            result1 = run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)
            self.assertEqual(result1["status"], "scaffold_ready")

            result2 = run_mcda(mcda_input_path, output_dir)
            self.assertIn(result2["method"], ["fallback_weighted", "ahp_topsis"])

            result3 = generate_summary(output_dir)
            self.assertEqual(result3["status"], "scaffold_ready")
            self.assertTrue(result3["mcda_completed"])

            # ── 4 个输出文件都生成 ──
            self.assertTrue((output_dir / "decision-context.json").exists())
            self.assertTrue((output_dir / "etd-assessment.json").exists())
            self.assertTrue((output_dir / "mcda-ranking.json").exists())
            self.assertTrue((output_dir / "decision-gate-summary.json").exists())

            # ── etd-assessment.json 的 mcda 字段被填充 ──
            etd = json.loads(
                (output_dir / "etd-assessment.json").read_text(encoding="utf-8"))
            self.assertIsNotNone(etd.get("mcda"),
                                 "mcda 字段应被 run_mcda 填充")
            self.assertIn(etd["mcda"]["method"], ["fallback_weighted", "ahp_topsis"])

            # mcda 合并不覆盖其他字段
            self.assertEqual(len(etd["criteria"]), 12)
            for crit in etd["criteria"]:
                self.assertIsNone(crit["rating"],
                                  "criteria rating 应保持 None（未被 mcda 影响）")


class TestHigh1EmptyPairwise(unittest.TestCase):
    """T5: HIGH 1 - 空 pairwise_matrix 不崩溃"""

    def test_empty_pairwise_matrix(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            mcda_input = dict(MCDA_INPUT_NORMAL)
            mcda_input["pairwise_matrix"] = []
            mcda_input_path = output_dir / "mcda-input.json"
            _write_json_file(mcda_input_path, mcda_input)

            result = run_mcda(mcda_input_path, output_dir)

            # 不崩溃，返回 fallback
            self.assertNotIn("error", result)
            self.assertIn(result["method"], ["fallback_weighted", "ahp_topsis"])

            # 每项 score=0.0（安全默认值）
            ranking = result["ranking"]
            self.assertEqual(len(ranking), 3)
            for item in ranking:
                self.assertEqual(item["score"], 0.0,
                                 "空 pairwise 时 score 应为安全默认值 0.0")
                self.assertIn("rank", item)


class TestHigh2DimensionMismatch(unittest.TestCase):
    """T6: HIGH 2 - 维度不匹配不崩溃"""

    def test_dimension_mismatch(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)

            # pairwise 3×3 + score 3×2 + criterion_types 长度 2
            mcda_input = {
                "alternatives": ["方案A", "方案B", "方案C"],
                "criteria": ["收益", "成本"],
                "criterion_types": ["max", "min"],
                "pairwise_matrix": [[1, 3, 5], [0.33, 1, 3], [0.2, 0.33, 1]],
                "score_matrix": [[8, 3], [6, 7], [5, 9]]
            }
            mcda_input_path = output_dir / "mcda-input.json"
            _write_json_file(mcda_input_path, mcda_input)

            result = run_mcda(mcda_input_path, output_dir)

            # 不崩溃
            self.assertNotIn("error", result)
            self.assertIn(result["method"], ["fallback_weighted", "ahp_topsis"])

            # 返回安全默认值（score=0.0）
            ranking = result["ranking"]
            self.assertEqual(len(ranking), 3)
            for item in ranking:
                self.assertEqual(item["score"], 0.0,
                                 "维度不匹配时 score 应为安全默认值 0.0")


class TestHigh3FileNotFound(unittest.TestCase):
    """T7: HIGH 3 - 文件不存在显式报错"""

    def test_file_not_found(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            nonexistent = Path("/nonexistent/mcda-input.json")

            result = run_mcda(nonexistent, output_dir)

            self.assertIn("error", result)
            self.assertIn("mcda-input 文件不存在", result["error"])
            self.assertEqual(result["status"], "failed")

    # P1-1: 缺少 alternatives 错误路径测试
    def test_mcda_missing_alternatives(self):
        """mcda-input 存在但缺少 alternatives → 返回错误"""
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            mcda_input_path = output_dir / "mcda-input.json"
            # 仅含 criteria 和 score_matrix，缺少 alternatives
            _write_json_file(mcda_input_path, {
                "criteria": ["a"],
                "score_matrix": []
            })

            result = run_mcda(mcda_input_path, output_dir)

            self.assertIn("error", result)
            self.assertIn("缺少 alternatives", result["error"])
            self.assertEqual(result["status"], "failed")


class TestL1SkipStage5(unittest.TestCase):
    """T8: L1 跳过 Stage 5"""

    def test_l1_skips_stage5(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L1)

            run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)

            dc_path = output_dir / "decision-context.json"
            dc = json.loads(dc_path.read_text(encoding="utf-8"))

            self.assertEqual(dc["task_type"], "L1")
            self.assertFalse(dc["stage5_required"],
                             "L1 任务 stage5_required 应为 False")


class TestMCDAMergeNoOverwrite(unittest.TestCase):
    """T9: MCDA 合并不覆盖已有 rating"""

    def test_mcda_merge_preserves_rating(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            report_path = output_dir / "final-report.md"
            plan_path = output_dir / "research-plan.json"
            mcda_input_path = output_dir / "mcda-input.json"

            _write_file(report_path, FINAL_REPORT_MD)
            _write_json_file(plan_path, RESEARCH_PLAN_L2)
            _write_json_file(mcda_input_path, MCDA_INPUT_NORMAL)

            # Step 1: scaffold 生成 etd-assessment.json
            run_scaffold(report_path, plan_path, CHECKLIST_PATH, output_dir)

            # Step 2: 手动给某个 criteria 填 rating 和 rationale
            etd_path = output_dir / "etd-assessment.json"
            etd = json.loads(etd_path.read_text(encoding="utf-8"))
            self.assertEqual(len(etd["criteria"]), 12)
            etd["criteria"][0]["rating"] = "high"
            etd["criteria"][0]["rationale"] = "测试理由"
            etd["criteria"][5]["rating"] = "moderate"
            _write_json_file(etd_path, etd)

            # Step 3: run_mcda（会读取并合并进 etd-assessment.json）
            run_mcda(mcda_input_path, output_dir)

            # Step 4: 验证 rating 和 rationale 仍在（P2-2: 增加 rationale 保留断言）
            etd_after = json.loads(etd_path.read_text(encoding="utf-8"))
            self.assertEqual(len(etd_after["criteria"]), 12,
                             "criteria 数量不应改变")
            self.assertEqual(etd_after["criteria"][0]["rating"], "high",
                             "已有 rating='high' 应保留")
            self.assertEqual(etd_after["criteria"][0]["rationale"], "测试理由",
                             "已有 rationale 应保留（不被 mcda 合并覆盖）")
            self.assertEqual(etd_after["criteria"][5]["rating"], "moderate",
                             "已有 rating='moderate' 应保留")

            # mcda 字段被填充
            self.assertIsNotNone(etd_after.get("mcda"),
                                 "mcda 字段应被填充")
            self.assertIn(etd_after["mcda"]["method"],
                          ["fallback_weighted", "ahp_topsis"])

            # 其他 criteria 的 rating 仍为 None
            for i, crit in enumerate(etd_after["criteria"]):
                if i not in (0, 5):
                    self.assertIsNone(crit["rating"],
                                      f"criteria[{i}] rating 应为 None")


# P2-6: run_mcda 在 etd-assessment.json 不存在时合并路径测试
class TestMCDANoEtDAssessment(unittest.TestCase):
    """P2-6: run_mcda 在 etd-assessment.json 不存在时不合并"""

    def test_mcda_no_etd_assessment(self):
        """不先跑 scaffold，直接 run_mcda → 仅生成 mcda-ranking.json"""
        with tempfile.TemporaryDirectory() as tmpdir:
            output_dir = Path(tmpdir)
            mcda_input_path = output_dir / "mcda-input.json"
            _write_json_file(mcda_input_path, MCDA_INPUT_NORMAL)

            # 直接调用 run_mcda（不先跑 scaffold，etd-assessment.json 不存在）
            result = run_mcda(mcda_input_path, output_dir)

            # 不报错
            self.assertNotIn("error", result)

            # 返回有效结果
            self.assertIn("method", result)
            self.assertIn("ranking", result)
            self.assertIn("weights", result)
            self.assertEqual(len(result["ranking"]), 3)

            # mcda-ranking.json 已生成
            mcda_output_path = output_dir / "mcda-ranking.json"
            self.assertTrue(mcda_output_path.exists(),
                            "mcda-ranking.json 应生成")

            # etd-assessment.json 仍未生成（因不存在所以不合并）
            etd_path = output_dir / "etd-assessment.json"
            self.assertFalse(etd_path.exists(),
                             "etd-assessment.json 不应生成（未先跑 scaffold）")


class TestHelperFunctions(unittest.TestCase):
    """辅助函数单元测试"""

    # P2-1: 增强 test_extract_sections，验证正则匹配行为
    def test_extract_sections(self):
        sections = _decision_gate._extract_sections(FINAL_REPORT_MD)
        self.assertGreater(len(sections), 0, "应提取到至少一个章节")
        for sec in sections:
            self.assertIn("section", sec)
            self.assertIn("content", sec)
            self.assertIn("key_sentences", sec)
            self.assertIsInstance(sec["key_sentences"], list)
        # P2-1: 验证 key_sentences 包含数字/百分比模式（正则匹配生效）
        all_sentences = []
        for sec in sections:
            all_sentences.extend(sec.get("key_sentences", []))
        self.assertGreater(len(all_sentences), 0, "至少应有一条关键句")
        # 至少一条关键句包含数字模式（如 "15%" 或 "100"）
        has_digit_pattern = any(
            "%" in s or any(c.isdigit() for c in s)
            for s in all_sentences
        )
        self.assertTrue(has_digit_pattern,
                        "关键句应至少包含一条含数字/百分比的内容")

    def test_extract_context_signals(self):
        sections = _decision_gate._extract_sections(FINAL_REPORT_MD)
        signals = _decision_gate._extract_context_signals(sections)
        self.assertIsInstance(signals, list)
        self.assertGreater(len(signals), 0, "应从报告提取上下文信号")
        self.assertLessEqual(len(signals), 10, "最多 10 条信号")
        for sig in signals:
            self.assertIsInstance(sig, str)

    # P3-1: _extract_sections 截断和上限测试
    def test_extract_sections_truncation_and_limit(self):
        """验证 content[:500] 截断和 key_sentences 上限 5"""
        # 构造超长报告：单章节 > 600 字符 + 含 > 6 条数字/百分比句子
        long_section = "## 超长章节\n"
        for i in range(30):
            long_section += f"第{i}条数据显示增长率为 {i*5}%，建议重点关注该领域并进行持续跟踪。\n"
        # 总长度远超 600 字符
        self.assertGreater(len(long_section), 600,
                           "测试数据应 > 600 字符（用于验证截断）")

        sections = _decision_gate._extract_sections(long_section)
        self.assertGreater(len(sections), 0, "应提取到章节")

        sec = sections[0]
        # 验证 content 截断：长度 <= 500
        self.assertLessEqual(len(sec["content"]), 500,
                             f"content 应截断至 ≤500 字符，实际 {len(sec['content'])}")
        # 验证 key_sentences 上限：<= 5
        self.assertLessEqual(len(sec["key_sentences"]), 5,
                             f"key_sentences 应 ≤5 条，实际 {len(sec['key_sentences'])}")

    # P3-2: _extract_sections 空文本输入测试
    def test_extract_sections_empty(self):
        """空文本输入返回 []"""
        result = _decision_gate._extract_sections("")
        self.assertEqual(result, [], "空文本应返回空列表")

    def test_read_md_missing_file(self):
        result = _decision_gate._read_md(Path("/nonexistent/report.md"))
        self.assertEqual(result, "")

    def test_read_json_missing_file(self):
        result = _decision_gate._read_json(Path("/nonexistent/data.json"))
        self.assertEqual(result, {})

    def test_write_and_read_json(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            filepath = Path(tmpdir) / "test.json"
            data = {"key": "value", "nested": {"a": 1}}
            _decision_gate._write_json(filepath, data)
            self.assertTrue(filepath.exists())
            read_back = _decision_gate._read_json(filepath)
            self.assertEqual(read_back, data)

    def test_mcda_fallback_empty_pairwise(self):
        """_mcda_fallback 空 pairwise_matrix 返回安全默认值"""
        weights, rc, c_i = _mcda_fallback(
            [], [[0.5, 0.7], [0.8, 0.4]], ["max", "min"])
        self.assertEqual(weights, [])
        self.assertIsNone(rc)
        self.assertEqual(c_i, [0.0, 0.0])

    def test_mcda_fallback_dimension_mismatch(self):
        """_mcda_fallback 维度不匹配返回安全默认值"""
        weights, rc, c_i = _mcda_fallback(
            [[1, 3, 5], [0.33, 1, 3], [0.2, 0.33, 1]],
            [[8, 3], [6, 7], [5, 9]],
            ["max", "min"])
        self.assertEqual(weights, [])
        self.assertIsNone(rc)
        self.assertEqual(len(c_i), 3)
        for score in c_i:
            self.assertEqual(score, 0.0)

    # P2-3: _mcda_fallback 非方阵 pairwise_matrix 独立测试
    def test_mcda_fallback_non_square_matrix(self):
        """非方阵 pairwise_matrix 返回安全默认值"""
        # 3 行 2 列，非方阵
        pairwise_matrix = [[1, 3], [0.33, 1], [5, 2]]
        score_matrix = [[8, 3], [6, 7]]  # 2 方案 2 准则
        criterion_types = ["max", "min"]

        weights, rc, c_i = _mcda_fallback(pairwise_matrix, score_matrix, criterion_types)

        self.assertEqual(weights, [], "非方阵 pairwise 应返回空权重")
        self.assertIsNone(rc, "非方阵 pairwise 应返回 rc=None")
        self.assertEqual(c_i, [0.0, 0.0],
                         "非方阵 pairwise 应返回安全默认评分 [0.0, 0.0]")

    # P2-4: _mcda_fallback criterion_types 长度不匹配独立测试
    def test_mcda_fallback_criterion_types_mismatch(self):
        """criterion_types 长度与 num_criteria 不匹配返回安全默认值"""
        # 3×3 方阵（通过非方阵检查），但 criterion_types 长度 1 ≠ num_criteria 3
        pairwise_matrix = [[1, 3, 5], [0.33, 1, 3], [0.2, 0.33, 1]]
        score_matrix = [[8, 3, 9], [6, 7, 7]]  # 2 方案 3 准则
        criterion_types = ["max"]  # 1 个元素，与 num_criteria=3 不匹配

        weights, rc, c_i = _mcda_fallback(pairwise_matrix, score_matrix, criterion_types)

        self.assertEqual(weights, [], "criterion_types 不匹配应返回空权重")
        self.assertIsNone(rc, "criterion_types 不匹配应返回 rc=None")
        self.assertEqual(c_i, [0.0, 0.0],
                         "criterion_types 不匹配应返回安全默认评分 [0.0, 0.0]")

    def test_mcda_fallback_normal(self):
        """_mcda_fallback 正常输入返回有效权重和评分"""
        weights, rc, c_i = _mcda_fallback(
            [[1, 3, 5], [0.33, 1, 3], [0.2, 0.33, 1]],
            [[8, 3, 9], [6, 7, 7], [5, 9, 6]],
            ["max", "min", "max"])
        self.assertEqual(len(weights), 3)
        self.assertAlmostEqual(sum(weights), 1.0, places=3)
        self.assertIsNone(rc)  # fallback 不计算一致性
        self.assertEqual(len(c_i), 3)
        # 最高分对应最佳方案
        self.assertGreaterEqual(c_i[0], c_i[2],
                                "方案A 综合得分应 ≥ 方案C")


# ── main ──────────────────────────────────────────────────────────

if __name__ == "__main__":
    unittest.main(verbosity=2)
