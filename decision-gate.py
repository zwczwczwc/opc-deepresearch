#!/usr/bin/env python3
"""决策转化层质量门控脚本（Stage 5）

理论框架：
- Cynefin 情境诊断（Snowden/Boone, HBR 2007 Nov, Reprint R0711C）
- GRADE EtD-inspired 12 准则（去医学化，源自 BMJ 2016;353:i2016, DOI:10.1136/bmj.i2016）
- MCDA 定量排序（Saaty 1980, pyDecision 库 DOI:10.1108/JM2-04-2024-0118）

职责边界（工具定位，LLM 推理由 Leader opus 主会话做）：
1. 生成评估脚手架（从 final-report 提取证据 + 生成 EtD 12 准则空表 + Cynefin 诊断提示）
2. MCDA 定量计算（AHP 权重 + TOPSIS 排序，import pyDecision，有 fallback）
3. 汇总评估状态

不负责（Leader opus 主会话做）：
- Cynefin 情境诊断本身 / EtD 12 准则逐条评估 / decision-brief.md 生成
"""

import argparse
import json
import re
import sys
from pathlib import Path

# pyDecision 可选导入（有 fallback）
try:
    from pyDecision.algorithm.ahp import ahp_method
    from pyDecision.algorithm.topsis import topsis_method
    PYDECISION_AVAILABLE = True
except ImportError:
    PYDECISION_AVAILABLE = False


# ── 工具函数 ──────────────────────────────────────────────────────

def _read_md(filepath: Path) -> str:
    """读取 markdown 文件，返回纯文本"""
    if not filepath.exists():
        return ""
    return filepath.read_text(encoding="utf-8")


def _read_json(filepath: Path) -> dict:
    """读取 JSON 文件"""
    if not filepath.exists():
        return {}
    return json.loads(filepath.read_text(encoding="utf-8"))


def _write_json(filepath: Path, data: dict) -> None:
    """写入 JSON 文件（ensure_ascii=False, indent=2）"""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    filepath.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _extract_sections(report_text: str) -> list[dict]:
    """从 markdown 报告按 ## 标题分章节，提取每章节关键内容
    返回 [{"section": "标题", "content": "该章节文本", "key_sentences": [...]}]
    key_sentences: 含数字/百分比/结论性词汇的句子优先（前 5 句）
    """
    sections = []
    # 按 ## 或 # 分割
    parts = re.split(r'\n(?=#{1,3}\s)', report_text)
    for part in parts:
        match = re.match(r'#{1,3}\s+(.+?)(?:\n|$)', part)
        if match:
            title = match.group(1).strip()
            content = part[match.end():].strip()
            # 提取关键句子（含数字/百分比/结论词）
            sentences = re.split(r'[。.\n]', content)
            key_sents = []
            for s in sentences:
                s = s.strip()
                if len(s) < 10:
                    continue
                # 优先含数字/百分比/结论性词汇
                if re.search(r'\d+%|\d+\.\d+|建议|结论|推荐|应该|风险|优势|劣势', s):
                    key_sents.append(s)
                if len(key_sents) >= 5:
                    break
            sections.append({
                "section": title,
                "content": content[:500],  # 截断防过长
                "key_sentences": key_sents
            })
    return sections


def _extract_context_signals(sections: list[dict], max_signals: int = 10) -> list[str]:
    """从章节提取 Cynefin 诊断用的上下文信号（合并各章节 key_sentences，去重，截取 max_signals 条）"""
    signals = []
    seen = set()
    for sec in sections:
        for s in sec.get("key_sentences", []):
            if s not in seen:
                signals.append(f"[{sec['section']}] {s}")
                seen.add(s)
            if len(signals) >= max_signals:
                return signals
    return signals


# ── 1. scaffold: 生成评估脚手架 ───────────────────────────────────

def run_scaffold(report_path: Path, plan_path: Path, checklist_path: Path, output_dir: Path) -> dict:
    """生成评估脚手架：
    - 读 final-report.md，分章节提取关键发现
    - 读 research-plan.json，提取 taskType + decisionContext + objective
    - 读 etd-checklist.json，生成 12 准则空表
    - 生成 decision-context.json（Cynefin 诊断提示 + 待 Leader 填充字段）
    - 生成 etd-assessment.json（12 准则空表 + 证据片段引用）
    返回 {"decision_context": ..., "etd_assessment": ..., "status": "scaffold_ready"}
    """
    report_text = _read_md(report_path)
    plan = _read_json(plan_path)
    checklist = _read_json(checklist_path)

    sections = _extract_sections(report_text)
    context_signals = _extract_context_signals(sections)

    # 从 plan 提取决策上下文
    task_type = plan.get("taskType", "L2")  # L1/L2/L3
    decision_context = plan.get("decisionContext", {})
    objective = plan.get("objective", "")

    # 生成 decision-context.json
    decision_context_data = {
        "cynefin_diagnosis": {
            "_prompt": "基于以下研究发现和决策上下文，判定决策情境（Simple/Complicated/Complex/Chaotic）。参考 Snowden & Boone, HBR 2007 Nov。Simple=最佳实践已知；Complicated=需专家分析多方案；Complex=涌现性，需探针试验；Chaotic=危机，需快速行动稳态。",
            "framework_source": "Snowden DJ, Boone ME. A Leader's Framework for Decision Making. Harvard Business Review, 2007 Nov. Reprint R0711C",
            "context_signals": context_signals,
            "decision_context": decision_context,
            "objective": objective,
            "task_type": task_type,
            "diagnosis": None,   # 待 Leader opus 填充: "simple"|"complicated"|"complex"|"chaotic"
            "rationale": None,   # 待 Leader opus 填充: 诊断理由
            "implication_for_method": None  # 待 Leader 填充: 该情境下后续方法选择
        },
        "task_type": task_type,
        "stage5_required": task_type in ("L2", "L3")  # L1 跳过 Stage 5
    }
    _write_json(output_dir / "decision-context.json", decision_context_data)

    # 生成 etd-assessment.json（12 准则空表）
    criteria_template = []
    for crit in checklist.get("criteria", []):
        criteria_template.append({
            "id": crit["id"],
            "name": crit["name"],
            "original_medical": crit.get("original_medical", ""),
            "consulting_adaptation": crit.get("consulting_adaptation", ""),
            "question": crit["question"],
            "scale": crit["scale"],
            "reliability_rating": crit.get("reliability_rating"),  # 仅准则4有
            "monitoring_plan_required": crit.get("monitoring_plan_required", False),  # 仅准则12有
            "required": crit.get("required", True),
            "evidence_refs": context_signals[:3],  # 从报告提取的相关证据（前3条）
            "rating": None,      # 待 Leader opus 填充
            "rationale": None,   # 待 Leader opus 填充
            "monitoring_plan": None  # 待 Leader 填充（仅准则12）
        })

    etd_assessment = {
        "framework": checklist.get("framework", "GRADE EtD-inspired (de-medicalized)"),
        "source": checklist.get("source", ""),
        "note": checklist.get("note", ""),
        "criteria": criteria_template,
        "mcda": None,  # 待 run_mcda 填充（若有）
        "output_format": checklist.get("output_format", {}),
        "task_type": task_type
    }
    _write_json(output_dir / "etd-assessment.json", etd_assessment)

    return {
        "decision_context": str(output_dir / "decision-context.json"),
        "etd_assessment": str(output_dir / "etd-assessment.json"),
        "status": "scaffold_ready",
        "cynefin_diagnosed": False,
        "etd_criteria_total": len(criteria_template),
        "etd_criteria_filled": 0
    }


# ── 2. mcda: MCDA 定量计算 ────────────────────────────────────────

def _mcda_fallback(pairwise_matrix, score_matrix, criterion_types):
    """fallback: pyDecision 不可用时，用归一化加权评分
    - 权重: 从 pairwise_matrix 用几何平均近似（每行几何平均后归一化）
    - 评分: score_matrix 按准则类型归一化（max→越大越好，min→越小越好）后加权求和
    返回 (weights, rc, c_i)
    rc 在 fallback 下设为 None（无法计算一致性）
    """
    import math
    n = len(pairwise_matrix)
    # HIGH 1: 空 pairwise_matrix guard
    if n == 0:
        return [], None, [0.0] * len(score_matrix)
    # HIGH 2 + MEDIUM 8: 维度校验
    num_criteria = len(score_matrix[0]) if score_matrix else 0
    if not all(len(row) == n for row in pairwise_matrix):
        return [], None, [0.0] * len(score_matrix)  # 非方阵
    if n != num_criteria:
        return [], None, [0.0] * len(score_matrix)  # pairwise 维度与 score 列数不匹配
    if len(criterion_types) != num_criteria:
        return [], None, [0.0] * len(score_matrix)  # criterion_types 维度不匹配
    # 几何平均近似权重
    weights = []
    for row in pairwise_matrix:
        product = 1.0
        for val in row:
            product *= float(val)
        weights.append(product ** (1.0 / n))
    total = sum(weights)
    weights = [w / total for w in weights]

    # 归一化评分矩阵
    num_alternatives = len(score_matrix)
    num_criteria = len(score_matrix[0]) if num_alternatives > 0 else 0
    normalized = [[0.0] * num_criteria for _ in range(num_alternatives)]
    for j in range(num_criteria):
        col_vals = [float(score_matrix[i][j]) for i in range(num_alternatives)]
        col_max = max(col_vals) if col_vals else 1
        col_min = min(col_vals) if col_vals else 0
        for i in range(num_alternatives):
            if criterion_types[j] == "max":
                # 越大越好
                if col_max == col_min:
                    normalized[i][j] = 1.0
                else:
                    normalized[i][j] = (col_vals[i] - col_min) / (col_max - col_min)
            else:
                # 越小越好
                if col_max == col_min:
                    normalized[i][j] = 1.0
                else:
                    normalized[i][j] = (col_max - col_vals[i]) / (col_max - col_min)

    # 加权求和
    c_i = []
    for i in range(num_alternatives):
        score = sum(normalized[i][j] * weights[j] for j in range(num_criteria))
        c_i.append(score)

    return weights, None, c_i


def run_mcda(mcda_input_path: Path, output_dir: Path) -> dict:
    """MCDA 定量计算：
    - 读 mcda-input.json（alternatives/criteria/criterion_types/pairwise_matrix/score_matrix）
    - 若 pyDecision 可用: AHP 算权重 + TOPSIS 排序
    - 若不可用: fallback 归一化加权评分
    - 输出 mcda-ranking.json，并合并进 etd-assessment.json 的 mcda 字段
    返回 {"method": ..., "ranking": [...], "pydecision_available": ...}
    """
    # HIGH 3: 文件不存在显式报错（避免误报"缺少 alternatives"）
    if not mcda_input_path.exists():
        return {"error": f"mcda-input 文件不存在: {mcda_input_path}", "status": "failed"}
    mcda_input = _read_json(mcda_input_path)
    alternatives = mcda_input.get("alternatives", [])
    criteria_names = mcda_input.get("criteria", [])
    criterion_types = mcda_input.get("criterion_types", [])
    pairwise_matrix = mcda_input.get("pairwise_matrix", [])
    score_matrix = mcda_input.get("score_matrix", [])

    if not alternatives or not score_matrix:
        return {"error": "mcda-input 缺少 alternatives 或 score_matrix", "status": "failed"}

    if PYDECISION_AVAILABLE and pairwise_matrix:
        try:
            import numpy as np
            pw = np.array(pairwise_matrix, dtype=float)
            sc = np.array(score_matrix, dtype=float)
            # AHP 算权重 + 一致性
            weights, rc = ahp_method(pw, wd='m')
            # TOPSIS 排序
            c_i = topsis_method(sc, weights, criterion_types, graph=False, verbose=False)
            c_i = list(c_i)
            method = "ahp_topsis"
            consistency_ratio = float(rc) if rc is not None else None
        except Exception as e:
            # pyDecision 调用失败，降级 fallback
            weights, rc_fallback, c_i = _mcda_fallback(pairwise_matrix, score_matrix, criterion_types)
            method = "fallback_weighted (pyDecision error: {})".format(str(e)[:100])
            consistency_ratio = None
    else:
        # pyDecision 不可用，用 fallback
        if not PYDECISION_AVAILABLE:
            print("INFO: pyDecision 未安装，MCDA 将使用 fallback 归一化加权评分", file=sys.stderr)
        weights, rc_fallback, c_i = _mcda_fallback(pairwise_matrix, score_matrix, criterion_types)
        method = "fallback_weighted"
        consistency_ratio = None

    # 生成排序
    ranking = []
    for i, alt in enumerate(alternatives):
        ranking.append({
            "alternative": alt,
            "score": float(c_i[i]) if i < len(c_i) else 0.0,
            "rank": 0  # 待下面计算
        })
    # 按 score 降序排名
    ranking.sort(key=lambda x: x["score"], reverse=True)
    for idx, item in enumerate(ranking):
        item["rank"] = idx + 1

    mcda_result = {
        "method": method,
        "pydecision_available": PYDECISION_AVAILABLE,
        "weights": [float(w) for w in weights],
        "weights_mapped": {criteria_names[i]: float(weights[i]) for i in range(min(len(criteria_names), len(weights)))},
        "consistency_ratio": consistency_ratio,
        "consistency_warning": consistency_ratio is not None and consistency_ratio > 0.1,
        "ranking": ranking,
        "criterion_types": criterion_types
    }
    _write_json(output_dir / "mcda-ranking.json", mcda_result)

    # 合并进 etd-assessment.json
    etd_path = output_dir / "etd-assessment.json"
    if etd_path.exists():
        etd = _read_json(etd_path)
        etd["mcda"] = mcda_result
        _write_json(etd_path, etd)

    return mcda_result


# ── 3. summary: 汇总评估状态 ──────────────────────────────────────

def generate_summary(output_dir: Path) -> dict:
    """汇总评估状态：
    - 读 decision-context.json + etd-assessment.json + mcda-ranking.json（若有）
    - 生成 decision-gate-summary.json（当前状态 + 已填充项 + 待 Leader 填充项）
    """
    dc_path = output_dir / "decision-context.json"
    etd_path = output_dir / "etd-assessment.json"
    mcda_path = output_dir / "mcda-ranking.json"

    decision_context = _read_json(dc_path) if dc_path.exists() else {}
    etd = _read_json(etd_path) if etd_path.exists() else {}
    mcda = _read_json(mcda_path) if mcda_path.exists() else None

    # 统计 EtD 准则填充情况
    criteria = etd.get("criteria", [])
    filled = sum(1 for c in criteria if c.get("rating") is not None)
    total = len(criteria)

    cynefin = decision_context.get("cynefin_diagnosis", {})
    cynefin_diagnosed = cynefin.get("diagnosis") is not None

    pending_actions = []
    if not cynefin_diagnosed:
        pending_actions.append("Leader opus 填充 Cynefin 情境诊断（decision-context.json: cynefin_diagnosis.diagnosis + rationale）")
    if filled < total:
        pending_actions.append(f"Leader opus 填充 EtD 准则评估（etd-assessment.json: {filled}/{total} 已填充）")
    if mcda is None:
        pending_actions.append("若需定量排序（≥2 方案），提供 mcda-input.json 并运行 --mode mcda")

    # 判断整体状态
    if filled == total and cynefin_diagnosed:
        status = "assessment_complete"
    elif filled > 0 or cynefin_diagnosed:
        status = "assessment_in_progress"
    else:
        status = "scaffold_ready"

    summary = {
        "status": status,
        "cynefin_diagnosed": cynefin_diagnosed,
        "cynefin_diagnosis": cynefin.get("diagnosis"),
        "etd_criteria_filled": filled,
        "etd_criteria_total": total,
        "mcda_completed": mcda is not None,
        "mcda_method": mcda.get("method") if mcda else None,
        "mcda_top_alternative": mcda["ranking"][0]["alternative"] if mcda and mcda.get("ranking") else None,
        "pending_leader_actions": pending_actions,
        "output_files": {
            "decision_context": str(dc_path) if dc_path.exists() else None,
            "etd_assessment": str(etd_path) if etd_path.exists() else None,
            "mcda_ranking": str(mcda_path) if mcda_path.exists() else None
        }
    }
    _write_json(output_dir / "decision-gate-summary.json", summary)
    return summary


# ── main ───────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(
        description='决策转化层质量门控（Stage 5）— Cynefin 诊断脚手架 + EtD 12 准则评估表 + MCDA 定量排序',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
理论框架：
  Cynefin 情境诊断 (Snowden/Boone, HBR 2007)
  GRADE EtD-inspired 12 准则 (去医学化, BMJ 2016)
  MCDA 定量排序 (Saaty 1980, pyDecision)

用法示例：
  # 生成评估脚手架
  python3 decision-gate.py --mode scaffold --report final-report.md --plan research-plan.json --checklist etd-checklist.json --output-dir /tmp/run

  # MCDA 定量排序（需先准备 mcda-input.json）
  python3 decision-gate.py --mode mcda --mcda-input mcda-input.json --output-dir /tmp/run

  # 汇总状态
  python3 decision-gate.py --mode summary --output-dir /tmp/run

  # 全流程（scaffold + mcda + summary）
  python3 decision-gate.py --mode all --report X --plan Y --checklist Z --mcda-input M --output-dir D
        """
    )
    parser.add_argument('--mode', choices=['scaffold', 'mcda', 'summary', 'all'], default='all',
                        help='运行模式: scaffold=生成脚手架, mcda=定量排序, summary=汇总, all=全流程')
    parser.add_argument('--report', help='final-report.md 路径（scaffold/all 需要）')
    parser.add_argument('--plan', help='research-plan.json 路径（scaffold/all 需要）')
    parser.add_argument('--checklist', help='etd-checklist.json 路径（scaffold/all 需要）')
    parser.add_argument('--mcda-input', help='MCDA 输入 JSON 路径（mcda/all 可选）')
    parser.add_argument('--output-dir', required=True, help='输出目录')
    args = parser.parse_args()

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    results = {}

    if args.mode in ('scaffold', 'all'):
        if not args.report or not args.plan or not args.checklist:
            print("ERROR: scaffold/all 模式需要 --report --plan --checklist", file=sys.stderr)
            sys.exit(1)
        print("[1/3] 生成评估脚手架...")
        results['scaffold'] = run_scaffold(
            Path(args.report), Path(args.plan), Path(args.checklist), output_dir
        )
        print(f"  → decision-context.json + etd-assessment.json 已生成")

    if args.mode in ('mcda', 'all') and args.mcda_input:
        print("[2/3] MCDA 定量排序...")
        results['mcda'] = run_mcda(Path(args.mcda_input), output_dir)
        if 'error' in results['mcda']:
            print(f"  → MCDA 失败: {results['mcda']['error']}")
        else:
            method = results['mcda'].get('method', 'unknown')
            top = results['mcda'].get('ranking', [{}])[0].get('alternative', '?') if results['mcda'].get('ranking') else '?'
            print(f"  → 方法: {method}, 推荐方案: {top}")

    if args.mode in ('summary', 'all'):
        print("[3/3] 汇总评估状态...")
        results['summary'] = generate_summary(output_dir)
        status = results['summary']['status']
        filled = results['summary']['etd_criteria_filled']
        total = results['summary']['etd_criteria_total']
        print(f"  → 状态: {status}, EtD 填充: {filled}/{total}")

    # 输出最终结果 JSON 到 stdout
    print("\n=== decision-gate 结果 ===")
    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
