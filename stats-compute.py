#!/usr/bin/env python3
"""
stats-compute.py — N-rollout 统计计算脚本
T230-3: 读取 N 个 run-{1..N}/score.json，计算每维度均值/标准差/95%置信区间
（t 分布，N≤5 小样本），输出 N-rollout-summary.json。

用法:
  python3 stats-compute.py --input-dir <n-rollout-output-dir> \
                            --manifest <manifest.json> \
                            --output <N-rollout-summary.json> \
                            [--confidence 0.95]

设计文档: /tmp/shared/opc-deepresearch/n-rollout-design.md Component C + Section 四
"""

import argparse
import json
import math
import os
import sys
from datetime import datetime, timedelta, timezone


# ---------------------------------------------------------------------------
# 10 维度定义（与 auto-scorer.py 一致）
# ---------------------------------------------------------------------------
DIMENSION_KEYS = [
    "framework_coverage",
    "technical_depth",
    "taxonomy",
    "timeliness",
    "critical_analysis",
    "traceability",
    "reproducibility",
    "structural_integrity",
    "multi_dimension_comparison",
    "future_outlook",
]

DIMENSION_LABELS = {
    "framework_coverage":          "框架覆盖度",
    "technical_depth":             "技术深度",
    "taxonomy":                    "分类体系",
    "timeliness":                  "时效性",
    "critical_analysis":           "批判性分析",
    "traceability":                "可追溯性",
    "reproducibility":             "可重复性",
    "structural_integrity":        "结构完整性",
    "multi_dimension_comparison":  "多维度对比",
    "future_outlook":              "未来展望",
}

WEIGHTS = {
    "framework_coverage":          "HIGH",
    "technical_depth":             "HIGH",
    "taxonomy":                    "HIGH",
    "timeliness":                  "HIGH",
    "critical_analysis":           "MEDIUM",
    "traceability":                "MEDIUM",
    "reproducibility":             "MEDIUM",
    "structural_integrity":        "MEDIUM",
    "multi_dimension_comparison":  "LOW",
    "future_outlook":              "LOW",
}


# ---------------------------------------------------------------------------
# t 分布临界值表（双边，alpha=0.05，即 95% 置信区间）
# 手动实现，不依赖 scipy
# ---------------------------------------------------------------------------
T_CRITICAL_TABLE = {
    1: 12.706,
    2: 4.303,
    3: 3.182,
    4: 2.776,
    5: 2.571,
    6: 2.447,
    7: 2.365,
    8: 2.306,
    9: 2.262,
    10: 2.228,
    15: 2.131,
    20: 2.086,
    30: 2.042,
    60: 2.000,
    100: 1.984,
    1000: 1.962,
}


def t_critical(df: int, alpha: float = 0.05) -> float:
    """获取 t 分布双边临界值（df=自由度, alpha=显著性水平, 默认 0.05=95% CI）"""
    if df < 1:
        return float('nan')
    if df in T_CRITICAL_TABLE:
        return T_CRITICAL_TABLE[df]
    # 查找最接近的 df（向下取）
    available = sorted(T_CRITICAL_TABLE.keys())
    for a in reversed(available):
        if a <= df:
            return T_CRITICAL_TABLE[a]
    return T_CRITICAL_TABLE[available[-1]]


def sample_mean(values: list[float]) -> float:
    """样本均值"""
    if not values:
        return float('nan')
    return sum(values) / len(values)


def sample_std(values: list[float]) -> float:
    """样本标准差（N-1 无偏估计）"""
    n = len(values)
    if n < 2:
        return float('nan')
    mean = sample_mean(values)
    variance = sum((x - mean) ** 2 for x in values) / (n - 1)
    return math.sqrt(variance)


def confidence_interval(values: list[float], confidence: float = 0.95) -> tuple[float | None, float | None]:
    """计算均值的置信区间（t 分布，小样本适配）"""
    n = len(values)
    if n < 2:
        return (None, None)
    mean = sample_mean(values)
    std = sample_std(values)
    if std == 0:
        return (mean, mean)
    alpha = 1.0 - confidence
    df = n - 1
    t_val = t_critical(df, alpha)
    margin = t_val * std / math.sqrt(n)
    return (mean - margin, mean + margin)


def coefficient_of_variation(mean: float, std: float) -> float | None:
    """变异系数 CV = std / mean"""
    if mean == 0 or math.isnan(mean) or math.isnan(std):
        return None
    return std / mean


def parse_iso_timestamp(ts: str) -> datetime | None:
    """解析 ISO 8601 时间戳"""
    if not ts:
        return None
    try:
        # 处理 Z 后缀
        ts = ts.replace("Z", "+00:00")
        return datetime.fromisoformat(ts)
    except (ValueError, TypeError):
        return None


def check_same_condition(timestamps: list[str], window_days: int = 7) -> tuple[bool, str]:
    """
    同条件判定：所有运行是否在 window_days 天内完成。
    返回 (sameCondition, conditionNote)
    """
    parsed = []
    for ts in timestamps:
        dt = parse_iso_timestamp(ts)
        if dt:
            parsed.append(dt)

    if len(parsed) < 2:
        return (False, "时间戳不足（<2），无法判定同条件")

    min_time = min(parsed)
    max_time = max(parsed)
    delta = max_time - min_time

    if delta <= timedelta(days=window_days):
        hours = delta.total_seconds() / 3600
        if hours < 1:
            note = f"所有运行在 {delta.total_seconds()/60:.0f} 分钟内启动，{window_days} 天窗口内同条件"
        elif hours < 24:
            note = f"所有运行在 {hours:.1f} 小时内启动，{window_days} 天窗口内同条件"
        else:
            note = f"所有运行在 {delta.days} 天内启动，{window_days} 天窗口内同条件"
        return (True, note)
    else:
        return (False, f"跨时间运行（{delta.days} 天超出 {window_days} 天窗口），分数变化可能受外部因素影响，需配合 P0-C2 变化溯源")


def generate_verdict(mean_total: float, std_total: float, cv: float | None,
                     dims_stats: dict) -> dict:
    """生成结论：方差分析 + 优化判定建议"""
    if cv is None:
        return {
            "overallVariance": "unknown",
            "verdict": "无法计算方差（样本不足或数据异常）",
            "stableDimensions": [],
            "volatileDimensions": [],
            "recommendation": "N<2，无法进行方差分析。建议至少运行 N=3 次。"
        }

    if cv < 0.05:
        variance_level = "low"
        verdict = "结论高度稳定，优化效果易判定"
    elif cv <= 0.15:
        variance_level = "medium"
        verdict = f"结论基本稳定（CV={cv*100:.1f}%），建议 N≥5 提高判定力"
    else:
        variance_level = "high"
        verdict = f"结论不稳定（CV={cv*100:.1f}%），需排查评分一致性或扩大 N"

    # 稳定/波动维度：std=0 为稳定，std>0.5 为波动
    stable = []
    volatile = []
    for key in DIMENSION_KEYS:
        if key in dims_stats:
            d = dims_stats[key]
            if d.get("std") is not None:
                if d["std"] == 0:
                    stable.append(DIMENSION_LABELS.get(key, key))
                elif d["std"] >= 0.5:
                    volatile.append(DIMENSION_LABELS.get(key, key))

    recommendation = (
        f"优化效果判定阈值建议设为 ±1 个标准差（±{std_total:.2f} 分）："
        f"新版本总分超出旧版本均值+1σ 视为有效提升，"
        f"低于旧版本均值-1σ 视为退化，"
        f"区间内视为随机波动。"
    )

    return {
        "overallVariance": variance_level,
        "verdict": verdict,
        "stableDimensions": stable,
        "volatileDimensions": volatile,
        "recommendation": recommendation,
    }


def compute_stats(score_files: list[str], manifest: dict, confidence: float = 0.95) -> dict:
    """
    主统计计算流程：
    1. 读取所有 score.json
    2. 计算每维度 mean/std/ci95
    3. 计算总分 mean/std/ci95
    4. 同条件判定
    5. 生成 conclusion
    """

    # 收集分数
    # 从 manifest 建 runId→startTime 映射（运行时间，非评分时间）
    run_start_times = {}
    for run in manifest.get("runs", []):
        rid = run.get("runId", "")
        st = run.get("startTime", "")
        if rid and st:
            run_start_times[rid] = st

    dimension_scores: dict[str, list[float]] = {key: [] for key in DIMENSION_KEYS}
    total_scores: list[float] = []
    run_ids: list[str] = []
    timestamps: list[str] = []
    n_success = 0
    n_failed = 0

    for sf in score_files:
        if not os.path.exists(sf):
            n_failed += 1
            continue
        try:
            with open(sf, "r", encoding="utf-8") as f:
                data = json.load(f)
        except (json.JSONDecodeError, IOError) as e:
            print(f"[stats-compute] 警告: 无法读取 {sf}: {e}", file=sys.stderr)
            n_failed += 1
            continue

        # 跳过评分失败的
        if data.get("grade") == "评分失败":
            n_failed += 1
            continue

        dims = data.get("dimensions", {})
        total = data.get("totalScore", 0)

        if total > 0:
            total_scores.append(float(total))
            for key in DIMENSION_KEYS:
                if key in dims:
                    val = dims[key]
                    if isinstance(val, dict):
                        val = val.get("score", 0)
                    dimension_scores[key].append(float(val))
            run_ids.append(data.get("runId", ""))
            # 优先用 manifest 的 startTime（运行时间），fallback 到 scoredAt
            run_id = data.get("runId", "")
            timestamps.append(run_start_times.get(run_id, data.get("scoredAt", "")))
            n_success += 1
        else:
            n_failed += 1

    N = n_success + n_failed

    # 构建维度统计
    dims_stats = {}
    for key in DIMENSION_KEYS:
        scores = dimension_scores[key]
        if len(scores) >= 2:
            mean = sample_mean(scores)
            std = sample_std(scores)
            ci = confidence_interval(scores, confidence)
            dims_stats[key] = {
                "label": DIMENSION_LABELS[key],
                "weight": WEIGHTS[key],
                "scores": [int(round(s)) for s in scores],
                "mean": round(mean, 2),
                "std": round(std, 2),
                "ci95": [round(ci[0], 2) if ci[0] is not None else None,
                          round(ci[1], 2) if ci[1] is not None else None],
            }
        elif len(scores) == 1:
            dims_stats[key] = {
                "label": DIMENSION_LABELS[key],
                "weight": WEIGHTS[key],
                "scores": [int(round(scores[0]))],
                "mean": round(scores[0], 2),
                "std": None,
                "ci95": [None, None],
            }
        else:
            dims_stats[key] = {
                "label": DIMENSION_LABELS[key],
                "weight": WEIGHTS[key],
                "scores": [],
                "mean": None,
                "std": None,
                "ci95": [None, None],
            }

    # 总分统计
    total_stats = {}
    if len(total_scores) >= 2:
        mean_total = sample_mean(total_scores)
        std_total = sample_std(total_scores)
        ci_total = confidence_interval(total_scores, confidence)
        total_stats = {
            "scores": [int(round(s)) for s in total_scores],
            "mean": round(mean_total, 2),
            "std": round(std_total, 2),
            "ci95": [round(ci_total[0], 2) if ci_total[0] is not None else None,
                      round(ci_total[1], 2) if ci_total[1] is not None else None],
        }
    elif len(total_scores) == 1:
        total_stats = {
            "scores": [int(round(total_scores[0]))],
            "mean": round(total_scores[0], 2),
            "std": None,
            "ci95": [None, None],
        }
    else:
        total_stats = {
            "scores": [],
            "mean": None,
            "std": None,
            "ci95": [None, None],
        }

    # 同条件判定
    same_condition = None
    condition_note = ""
    if n_success >= 2:
        same_condition, condition_note = check_same_condition(timestamps)
    elif n_success == 1:
        condition_note = "仅 1 次成功运行，无法判定同条件"
        same_condition = None
    else:
        condition_note = "无成功运行"
        same_condition = None

    # 从 manifest 获取问题
    question = manifest.get("question", "")

    # 结论
    cv = coefficient_of_variation(
        total_stats.get("mean", float('nan')),
        total_stats.get("std", float('nan'))
    ) if total_stats.get("mean") and total_stats.get("std") else None

    if n_success < 2:
        conclusion = {
            "overallVariance": "unknown",
            "verdict": "样本不足",
            "stableDimensions": [],
            "volatileDimensions": [],
            "recommendation": "N<2，无法计算方差和置信区间。建议至少运行 N=3 次。"
        }
    else:
        conclusion = generate_verdict(
            total_stats.get("mean", 0),
            total_stats.get("std", 0),
            cv,
            dims_stats,
        )

    # 构建 summary
    summary = {
        "$schema": "n-rollout-summary-v1",
        "meta": {
            "nRolloutId": manifest.get("nRolloutId", ""),
            "N": N,
            "N_success": n_success,
            "N_failed": n_failed,
            "runIds": run_ids,
            "timestamps": timestamps,
            "sameCondition": same_condition,
            "conditionNote": condition_note,
            "question": question,
        },
        "dimensions": dims_stats,
        "totalScore": total_stats,
        "conclusion": conclusion,
    }

    return summary


def main():
    parser = argparse.ArgumentParser(
        description="stats-compute.py — N-rollout 统计计算脚本"
    )
    parser.add_argument("--input-dir", required=True,
                        help="n-rollout 输出目录（含 run-{1..N}/score.json）")
    parser.add_argument("--manifest", required=True,
                        help="manifest.json 路径")
    parser.add_argument("--output", required=True,
                        help="输出 N-rollout-summary.json 路径")
    parser.add_argument("--confidence", type=float, default=0.95,
                        help="置信水平 (default: 0.95)")

    args = parser.parse_args()

    # 验证输入目录
    if not os.path.isdir(args.input_dir):
        print(f"[stats-compute] 错误: 输入目录不存在: {args.input_dir}", file=sys.stderr)
        sys.exit(1)

    # 读取 manifest
    if not os.path.exists(args.manifest):
        print(f"[stats-compute] 错误: manifest.json 不存在: {args.manifest}", file=sys.stderr)
        sys.exit(1)
    with open(args.manifest, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    # 收集 score.json 文件
    score_files = []
    for i in range(1, manifest.get("N", 0) + 1):
        sf = os.path.join(args.input_dir, f"run-{i}", "score.json")
        score_files.append(sf)

    # 如果按序号找不到，尝试 glob 所有 run-*/score.json
    if not any(os.path.exists(sf) for sf in score_files):
        print("[stats-compute] 按序号未找到 score.json，尝试 glob 搜索...", file=sys.stderr)
        score_files = []
        for entry in sorted(os.listdir(args.input_dir)):
            if entry.startswith("run-") and os.path.isdir(os.path.join(args.input_dir, entry)):
                sf = os.path.join(args.input_dir, entry, "score.json")
                if os.path.exists(sf):
                    score_files.append(sf)

    if not score_files:
        print("[stats-compute] 错误: 未找到任何 score.json 文件", file=sys.stderr)
        sys.exit(1)

    print(f"[stats-compute] 找到 {len(score_files)} 个 score.json", file=sys.stderr)

    # 计算统计
    summary = compute_stats(score_files, manifest, args.confidence)

    # 写输出
    output_dir = os.path.dirname(args.output)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    print(f"[stats-compute] N-rollout-summary.json 已写入: {args.output}", file=sys.stderr)

    # 打印摘要
    meta = summary["meta"]
    ts = summary["totalScore"]
    conclusion = summary["conclusion"]
    print()
    print("=" * 60)
    print(f"  N-rollout 统计摘要 — {meta['nRolloutId']}")
    print(f"  成功/失败: {meta['N_success']}/{meta['N_failed']}")
    if ts.get("mean") is not None:
        print(f"  总分: {ts['mean']} ± {ts.get('std', 'N/A')}  (95% CI: {ts.get('ci95', 'N/A')})")
    print(f"  同条件: {meta.get('sameCondition', 'N/A')} — {meta.get('conditionNote', '')}")
    print(f"  方差: {conclusion.get('overallVariance', 'N/A')}")
    print(f"  判定: {conclusion.get('verdict', 'N/A')[:100]}")
    print("=" * 60)
    print()


if __name__ == "__main__":
    main()