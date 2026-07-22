#!/usr/bin/env python3
"""
auto-scorer.py — LLM 自动 10 维度评分脚本
T230-1: 读取 final-report.md，基于 survey-quality-benchmark.md 的 10 维度标准，
调用 LLM 进行结构化评分，输出 score.json。

用法:
  python3 auto-scorer.py --report <final-report.md> \
                          --benchmark <survey-quality-benchmark.md> \
                          --output <score.json> \
                          [--model deepseek-v4-pro] \
                          [--llm-endpoint http://100.64.0.1:11434/v1] \
                          [--run-id <runId>]

设计文档: /tmp/shared/opc-deepresearch/n-rollout-design.md Component B
"""

import argparse
import json
import os
import sys
import time
import urllib.request
import urllib.error


# ---------------------------------------------------------------------------
# 10 维度定义（与 survey-quality-benchmark.md 第三节完全一致）
# ---------------------------------------------------------------------------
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


def build_scoring_prompt(report_text: str, benchmark_text: str) -> str:
    """构建 LLM 评分 prompt，包含 10 维度定义 + S1-S5 基准 + 报告全文"""

    # 从 benchmark 中提取第三节（10 维度评分标准）和第四节（S1-S5 基准参考值）
    # 由于 benchmark 已有完整结构，我们直接引用关键段落
    scoring_standards = """
## 10 维度评分标准（1-5 分制，硬锚点校准）

**评分方法**：每个维度**从 3 分基准开始评估**。3 分 = OPC 顾问决策报告的合格水平。满足 5 分硬锚点**全部条件**→升级到 5 分；该维度内容基本缺失→降为 1 分。给 5 分时需在 scoringRationale 中简要注明证据。

| # | 维度 | 5 分硬锚点（全部满足才给 5 分） | 3 分基准（OPC 合格线） | 1 分（内容缺失） | 权重 |
|---|------|------------------------------|----------------------|-----------------|------|
| 1 | **框架覆盖度 (framework_coverage)** | ①覆盖 ≥6 个框架 ②vLLM/SGLang/TensorRT-LLM/TGI 全含 ③Mooncake/DeepFlow/LightLLM/llama.cpp/OpenLLM 中 ≥2 个 | 覆盖 vLLM/SGLang/TensorRT-LLM/TGI 等 3-5 个框架 | 仅提 1-2 个框架 | HIGH |
| 2 | **技术深度 (technical_depth)** | ①≥3 个实现细节有具体机制说明 ②细节来自：PagedAttention 分页原理/KV Cache 管理策略/调度算法(continuous batching)/量化方案(GPTQ/AWQ/FP8) | 有 ≥1 个实现细节的机制说明（如解释了 PagedAttention 如何消除内存碎片），非仅名称列举 | 仅名称列举，无任何机制说明 | HIGH |
| 3 | **分类体系 (taxonomy)** | ①≥3 个分类轴 ②分类轴间有清晰逻辑关系 ③分类框架贯穿全文（非仅一节提及） | 有至少 1 个分类框架（如按优化层次分算法/系统，或按技术路线分），并用于组织内容 | 无分类，内容堆砌 | HIGH |
| 4 | **时效性 (timeliness)** | ①覆盖至 2025-2026 年 ②含 ≥2 篇 2025+ 论文/项目(Mooncake/DeepFlow/DeepSeek 优化等) ③讨论了最新趋势 | 覆盖至 2024 年中，含 2024 年主要工作（如 vLLM/SGLang 最新版本） | 截止 2024 年前，未覆盖 2024+ 工作 | HIGH |
| 5 | **批判性分析 (critical_analysis)** | ①有定量性能对比数据（tok/s、latency ms、throughput req/s 等具体数值）②覆盖 ≥3 个框架 ③含各框架适用场景边界和已知局限 | 有定性优劣对比（如"vLLM 适合高吞吐，TGI 适合易部署"），覆盖 ≥2 个框架 | 纯列举框架/技术，无任何对比分析 | MEDIUM |
| 6 | **可追溯性 (traceability)** | 5分: 引用>50篇+关键声明有明确引用标注; 4分: 引用30-50篇主要声明有引用; 3分: 引用20-30篇部分声明有引用; 2分: 引用10-20篇少量引用标注; 1分: 引用<10篇或无引用标注 | MEDIUM |
| 7 | **可重复性 (reproducibility)** | ①列出使用的数据库 ②列出搜索关键词 ③列出文献筛选标准 ④有 PRISMA 流程图或等效筛选流程（含各阶段数量） | 有搜索策略描述（含关键词和数据库），但缺完整 PRISMA 流程 | 无任何搜索策略说明 | MEDIUM |
| 8 | **结构完整性 (structural_integrity)** | ①含全部 8 要素：摘要/引言/背景/分类/对比/挑战/结论/引用 ②每要素正文 ≥200 字（引用部分除外） | 含 ≥5 个要素（如摘要/引言/对比/结论/引用），结构基本完整 | 无清晰章节，内容散乱 | MEDIUM |
| 9 | **多维度对比 (multi_dimension_comparison)** | ①≥4 维度对比表格（性能/生态/适用场景/硬件兼容/部署难度）②表格含具体定量数据（数值，非仅 ✓/✗） | 有 ≥2 维度对比表格（如性能和生态），含定性或定量对比 | 无对比表格 | LOW |
| 10 | **未来展望 (future_outlook)** | ①≥2 个明确技术趋势预测 ②每个趋势有依据（引用或推理）③有研究路线图或时间线 | 有 ≥1 个未来方向的具体讨论（如 disaggregated serving 趋势），但无路线图 | 无任何未来展望 | LOW |

**常见误判提醒**：
- 批判性分析：报告有"决策矩阵""权重敏感性分析"≠有定量性能数据（tok/s 等），不要混淆方法论创新与定量对比
- 结构完整性：报告有附录≠满足 8 要素，需逐一核查摘要/引言/背景/分类/对比/挑战/结论/引用是否独立成节
- 多维度对比：表格含 ✓/✗ 标记≠含定量数据，需要具体数值

## 评分等级
- **45-50** (优秀): 达到 S1/S2 学术综述论文水平（25 页学术论文，非 OPC 报告对标目标）
- **35-44** (良好): 覆盖主要框架和分析，有少量不足。**OPC 顾问决策报告达到此区间（S3=37/S4=36 水平）已属良好，多数 OPC 报告总分在 30-40 区间**
- **25-34** (一般): 基本覆盖，但缺乏深度或批判性
- **<25** (不足): 存在重大覆盖或分析缺口

## 校准参考：S1-S5 论文各维度得分（S1 是 25 页学术论文，OPC 顾问报告不应直接对标）

| 维度 | S1 (Pan 2025) | S2 (Zhou 2024) | S3 (Li 2024) | S4 (Yuan 2024) | S5 (Zhen 2025) |
|------|:---:|:---:|:---:|:---:|:---:|
| 框架覆盖度 | 5 | 4 | 4 | 3 | 3 |
| 技术深度 | 5 | 5 | 4 | 4 | 3 |
| 分类体系 | 5 | 5 | 4 | 5 | 3 |
| 时效性 | 5 | 4 | 4 | 4 | 5 |
| 批判性分析 | 4 | 4 | 3 | 3 | 3 |
| 可追溯性 | 5 | 5 | 4 | 4 | 4 |
| 可重复性 | 3 | 3 | 3 | 3 | 2 |
| 结构完整性 | 5 | 5 | 4 | 4 | 4 |
| 多维度对比 | 4 | 4 | 3 | 3 | 2 |
| 未来展望 | 5 | 5 | 4 | 3 | 3 |
| **总分** | **46** | **44** | **37** | **36** | **32** |
"""

    prompt = f"""你是学术综述质量评审专家。请基于以下 10 维度标准，严格评估报告质量。

{scoring_standards}

## 评分要求（严格模式 — 从 3 分基准开始，严格校准）

**核心原则**：
1. **3 分基准**：OPC 顾问决策报告在大多数维度的默认得分是 3 分（合格水平）。只有该维度明确满足 5 分硬锚点的全部条件时才升级到 5 分；该维度内容基本缺失时才降为 1 分。不要因报告"整体写得好"而放宽单项标准给 5 分。
2. **保守升级**：LLM 倾向宽松打分，请严格对照硬锚点逐项核查。对 5 分升级有疑虑时保持 3 分——宁可保守，不虚高。OPC 报告总分应落在 30-40 区间（S5=32 到 S3=37），不应接近 S1(46)。
3. **证据要求**：每个 5 分必须在 scoringRationale 中给出可定位的具体证据（引用报告原文关键片段或数据），无法提供证据则不升级到 5 分。
4. **OPC 定位校准**：OPC 报告是**顾问决策报告**（面向企业技术选型，约 5-10 页），非 25 页学术综述论文。S1 是 25 页学术论文（总分 46），OPC 报告不应直接对标 S1。OPC 报告达到 S3/S4 水平（37/36）已属良好。基于 OPC 实际定位评分，而非以 S1 为默认基准。
5. **S1-S5 基准使用方式**：仅作为评分宽严程度的参照系，非直接对标目标。例如 S1 框架覆盖度 5 分是因为覆盖了 8+ 框架含系统架构分析，OPC 报告需满足相同硬锚点才能给 5 分。
6. 逐维度对照硬锚点评分（1-5 整数），totalScore 为 10 维度分数之和（范围 10-50）
7. grade 按评分等级判定：45-50=优秀, 35-44=良好, 25-34=一般, <25=不足
8. scoringRationale 用 ≤100 字简要说明评分，格式："[维度名]X分(原因); ..." 列出非 3 分的维度即可

## 报告内容
{report_text}

## 输出格式（严格 JSON，不要额外文字）
```json
{{
  "dimensions": {{
    "framework_coverage": <1-5>,
    "technical_depth": <1-5>,
    "taxonomy": <1-5>,
    "timeliness": <1-5>,
    "critical_analysis": <1-5>,
    "traceability": <1-5>,
    "reproducibility": <1-5>,
    "structural_integrity": <1-5>,
    "multi_dimension_comparison": <1-5>,
    "future_outlook": <1-5>
  }},
  "totalScore": <10-50>,
  "grade": "<优秀|良好|一般|不足>",
  "scoringRationale": "<≤100字评分摘要，列出非3分维度>"
}}
```"""
    return prompt


def call_llm(prompt: str, endpoint: str, model: str, timeout: int = 300) -> dict:
    """调用 OpenAI 兼容 API，temperature=0 确保确定性输出"""

    url = f"{endpoint.rstrip('/')}/chat/completions"
    payload = json.dumps({
        "model": model,
        "messages": [
            {"role": "system", "content": "你是学术综述质量评审专家。你只输出 JSON，不输出任何额外文字。"},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0,
        "max_tokens": 4096,
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.URLError as e:
        raise RuntimeError(f"LLM 调用失败 (网络错误): {e}")
    except json.JSONDecodeError as e:
        raise RuntimeError(f"LLM 响应 JSON 解析失败: {e}")

    if "choices" not in body or len(body["choices"]) == 0:
        raise RuntimeError(f"LLM 响应无 choices: {json.dumps(body, ensure_ascii=False)[:500]}")

    content = body["choices"][0].get("message", {}).get("content", "")
    if not content:
        raise RuntimeError("LLM 响应 content 为空")

    return {"raw_content": content, "model": body.get("model", model)}


def extract_json_from_llm_response(raw_content: str) -> dict:
    """从 LLM 响应中提取 JSON 对象（处理 markdown code block 包裹等情况）"""

    # 尝试直接解析
    try:
        return json.loads(raw_content)
    except json.JSONDecodeError:
        pass

    # 尝试提取 ```json ... ``` 代码块
    import re
    m = re.search(r'```(?:json)?\s*\n?(.*?)\n?```', raw_content, re.DOTALL)
    if m:
        try:
            return json.loads(m.group(1))
        except json.JSONDecodeError:
            pass

    # 尝试找到第一个 { 和最后一个 }
    start = raw_content.find('{')
    end = raw_content.rfind('}')
    if start != -1 and end != -1 and end > start:
        try:
            return json.loads(raw_content[start:end + 1])
        except json.JSONDecodeError:
            pass

    raise RuntimeError(f"无法从 LLM 响应中提取有效 JSON。原始内容: {raw_content[:500]}")


def validate_scores(scoring: dict) -> list[str]:
    """验证评分 JSON 结构，返回错误列表（空列表 = 通过）"""
    errors = []

    # 检查 dimensions
    if "dimensions" not in scoring:
        errors.append("缺少 dimensions 字段")
    else:
        dims = scoring["dimensions"]
        expected_dims = set(DIMENSION_LABELS.keys())
        actual_dims = set(dims.keys())
        missing = expected_dims - actual_dims
        extra = actual_dims - expected_dims
        if missing:
            errors.append(f"缺少维度: {missing}")
        if extra:
            errors.append(f"多余维度: {extra}")
        for key in expected_dims & actual_dims:
            val = dims[key]
            if not isinstance(val, int):
                errors.append(f"维度 {key} 不是整数: {type(val).__name__}")
            elif val < 1 or val > 5:
                errors.append(f"维度 {key} 超出范围 1-5: {val}")

    # 检查 totalScore
    if "totalScore" not in scoring:
        errors.append("缺少 totalScore 字段")
    else:
        ts = scoring["totalScore"]
        if not isinstance(ts, (int, float)):
            errors.append(f"totalScore 类型错误: {type(ts).__name__}")
        elif ts < 10 or ts > 50:
            errors.append(f"totalScore 超出范围 10-50: {ts}")

    # 验证 totalScore 与各维度之和一致
    if "dimensions" in scoring and "totalScore" in scoring:
        dims = scoring["dimensions"]
        expected_dims = set(DIMENSION_LABELS.keys())
        if expected_dims.issubset(set(dims.keys())):
            computed_sum = sum(dims[k] for k in expected_dims)
            if computed_sum != scoring["totalScore"]:
                errors.append(
                    f"totalScore ({scoring['totalScore']}) 与维度之和 ({computed_sum}) 不一致"
                )

    # 检查 grade
    valid_grades = {"优秀", "良好", "一般", "不足"}
    if "grade" not in scoring:
        errors.append("缺少 grade 字段")
    elif scoring["grade"] not in valid_grades:
        errors.append(f"grade 无效: '{scoring['grade']}'，应为 {valid_grades}")

    return errors


def auto_score(report_path: str, benchmark_path: str, endpoint: str,
               model: str, run_id: str = "", timeout: int = 300) -> dict:
    """主评分流程：读取报告 → 构建 prompt → 调 LLM → 验证 → 输出 score.json"""

    # 读取报告
    if not os.path.exists(report_path):
        raise FileNotFoundError(f"报告文件不存在: {report_path}")
    with open(report_path, "r", encoding="utf-8") as f:
        report_text = f.read()
    if len(report_text.strip()) < 500:
        raise ValueError(f"报告内容过短 ({len(report_text)} 字符)，可能为空或损坏")

    # 读取评分标准
    if not os.path.exists(benchmark_path):
        raise FileNotFoundError(f"评分标准文件不存在: {benchmark_path}")
    with open(benchmark_path, "r", encoding="utf-8") as f:
        benchmark_text = f.read()

    # 构建 prompt
    prompt = build_scoring_prompt(report_text, benchmark_text)

    # 调用 LLM
    print(f"[auto-scorer] 调用 LLM: endpoint={endpoint}, model={model}", file=sys.stderr)
    t0 = time.time()
    try:
        llm_response = call_llm(prompt, endpoint, model, timeout=timeout)
    except Exception as e:
        print(f"[auto-scorer] LLM 调用失败: {e}", file=sys.stderr)
        # 返回评分失败占位
        return _make_failed_score(run_id, report_path, model, str(e))

    elapsed = time.time() - t0
    print(f"[auto-scorer] LLM 响应耗时: {elapsed:.1f}s", file=sys.stderr)

    # 提取 JSON
    try:
        scoring = extract_json_from_llm_response(llm_response["raw_content"])
    except RuntimeError as e:
        print(f"[auto-scorer] JSON 提取失败: {e}", file=sys.stderr)
        return _make_failed_score(run_id, report_path, model, str(e))

    # 验证
    errors = validate_scores(scoring)
    if errors:
        print(f"[auto-scorer] 评分验证警告: {errors}", file=sys.stderr)
        # 不阻断——记录警告但继续输出

    # 构建完整 score.json
    score_data = {
        "$schema": "n-rollout-score-v1",
        "runId": run_id,
        "scoredAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "scorerModel": llm_response.get("model", model),
        "reportPath": os.path.abspath(report_path),
        "dimensions": {},
        "totalScore": scoring.get("totalScore", 0),
        "grade": scoring.get("grade", "评分失败"),
        "scoringRationale": scoring.get("scoringRationale", ""),
        "validationErrors": errors,
    }

    # 标准化维度输出（含 label）
    dims = scoring.get("dimensions", {})
    for key in DIMENSION_LABELS:
        score_data["dimensions"][key] = {
            "score": dims.get(key, 0),
            "label": DIMENSION_LABELS[key],
        }

    return score_data


def _make_failed_score(run_id: str, report_path: str, model: str, error: str) -> dict:
    """生成评分失败的占位 score.json"""
    return {
        "$schema": "n-rollout-score-v1",
        "runId": run_id,
        "scoredAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "scorerModel": model,
        "reportPath": os.path.abspath(report_path),
        "dimensions": {
            key: {"score": 0, "label": label}
            for key, label in DIMENSION_LABELS.items()
        },
        "totalScore": 0,
        "grade": "评分失败",
        "scoringRationale": f"LLM 评分失败: {error}",
        "validationErrors": [f"评分失败: {error}"],
    }


def print_summary(score_data: dict):
    """打印评分摘要到 stdout"""
    print()
    print("=" * 60)
    print(f"  评分结果 — {score_data.get('grade', 'N/A')} (总分: {score_data.get('totalScore', 'N/A')})")
    print("=" * 60)
    for key, info in score_data.get("dimensions", {}).items():
        print(f"  {info['label']:12s}  {info['score']}  ({WEIGHTS.get(key, 'N/A')})")
    print("-" * 60)
    print(f"  总分: {score_data.get('totalScore', 'N/A')}/50")
    if score_data.get("scoringRationale"):
        print(f"  摘要: {score_data['scoringRationale'][:200]}")
    if score_data.get("validationErrors"):
        print(f"  警告: {score_data['validationErrors']}")
    print("=" * 60)
    print()


def main():
    parser = argparse.ArgumentParser(
        description="auto-scorer.py — LLM 自动 10 维度评分脚本"
    )
    parser.add_argument("--report", required=True,
                        help="final-report.md 路径")
    parser.add_argument("--benchmark", required=True,
                        help="survey-quality-benchmark.md 路径")
    parser.add_argument("--output", required=True,
                        help="输出 score.json 路径")
    parser.add_argument("--model", default="deepseek-v4-pro",
                        help="LLM 模型名 (default: deepseek-v4-pro)")
    parser.add_argument("--llm-endpoint", default="http://100.64.0.1:11434/v1",
                        help="OpenAI 兼容 API 端点 (default: http://100.64.0.1:11434/v1)")
    parser.add_argument("--run-id", default="",
                        help="runId 标识 (default: 空)")
    parser.add_argument("--timeout", type=int, default=300,
                        help="LLM 调用超时秒数 (default: 300)")

    args = parser.parse_args()

    # 执行评分
    score_data = auto_score(
        report_path=args.report,
        benchmark_path=args.benchmark,
        endpoint=args.llm_endpoint,
        model=args.model,
        run_id=args.run_id,
        timeout=args.timeout,
    )

    # 写输出
    output_dir = os.path.dirname(args.output)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(score_data, f, ensure_ascii=False, indent=2)

    print(f"[auto-scorer] score.json 已写入: {args.output}", file=sys.stderr)

    # 打印摘要
    print_summary(score_data)

    # 退出码：评分失败时非零
    if score_data.get("grade") == "评分失败":
        sys.exit(2)


if __name__ == "__main__":
    main()
