---
agent: Leader (opus)
phase: Optimization-Adjudication
round: R1
date: 2026-07-16
task: OPC DeepResearch 流程优化最终方案
---

# DeepResearch 流程优化 Leader 裁决报告

## 裁决概述

3 个 adversarial-debater（工程实现/方法论/风险约束三视角）基于三引擎官方文档事实，独立设计优化方案并经 2 轮横向辩论。Leader 综合裁决产出最终方案。

## 三方方案对比

| 维度 | opt-debater-1（工程） | opt-debater-2（方法论） | opt-debater-3（风险） |
|------|---------------------|----------------------|---------------------|
| Stage 1 检索方向 | researchSources（4 string） | retrievalDirections（结构化+query变体） | sourceProfile（5 布尔+academicHints） |
| 引擎调用 | 全局 computeEngineParams 聚合 | per-branch 定制 | sourceProfile 门控 |
| RA_BRANCH 配额 | 软覆盖目标 | 硬配额+豁免 | 建议非强制 |
| 改动量 | ~150 行 3 层增量 | 较大 | 渐进式 Phase 1/2 |
| dzhng 参数 | 未明确 | depth=3/breadth=4 | ���荐范围中位 |

## 三方共识（直接采纳）

1. **RETRIEVER per-request 不可行**（技术事实已查证 config.py L77-83：进程级配置）→ 全局配置 `RETRIEVER=tavily,arxiv,semantic_scholar`
2. **新字段 optional 向后兼容**（缺失回退当前行为）
3. **需要降级路径**
4. **dzhng depth/breadth 应提升**（当前 2/2 低于官方推荐）

## Leader 裁决（6 项分歧）

### 裁决 1：Stage 1 检索方向信息密度 → 采用 opt-debater-1 的 researchSources（4 string）

**否决** opt-debater-2 的 retrievalDirections（结构化+query变体）：opt-debater-1/3 均质疑复杂度过高，SL debater 负担重。
**否决** opt-debater-3 的 sourceProfile（纯布尔）：opt-debater-2 质疑语义不足，布尔只标记"需要什么"不指导"怎么搜"。
**采纳** opt-debater-1 的 researchSources（4 个可选 string：academic/official/forum/social）：中等信息密度，string 是"检索方向提示"能指导搜索，又比结构化 query 变体轻量。SL debater 负担可控。
**吸收** opt-debater-3 的 academicHints 思路：academic 字段允许含关键词提示（如"PagedAttention survey"），增强学术检索方向。

### 裁决 2：RA_BRANCH 来源配额 → 软覆盖目标（opt-debater-1）

**否决** opt-debater-2 的硬配额+豁免：硬配额可能导致为凑数引入低质量来源；豁免机制增加复杂度。
**采纳** opt-debater-1 的软覆盖目标：学术分支建议 ≥2 论文来源，技术分支建议 ≥2 官方文档，引导非强制。opt-debater-3 也倾向建议非强制。

### 裁决 3：引擎调用方式 → 全局 computeEngineParams 聚合（opt-debater-1）

**否决** opt-debater-2 的 per-branch 定制：三引擎是维度分工（GPT Researcher 技术/STORM 市场/dzhng 深挖），当前 workflow.js 全局调用一次，per-branch 改变 DAG 结构风险大。opt-debater-3 也质疑混合场景。
**采纳** opt-debater-1 的全局 computeEngineParams：聚合所有分支的 researchSources/researchType，返回每个引擎最优参数。不破坏 DAG，改动最小。

### 裁决 4：RETRIEVER 全局配置 + 噪声缓解 → 三方共识 + opt-debater-3 的 task 引导语

全局 `RETRIEVER=tavily,arxiv,semantic_scholar`。噪声缓解用 opt-debater-3 的 task 引导语：非学术分支在 task 加"focus on practical implementation and web sources"引导 GPT Researcher 降低学术结果权重。

### 裁决 5：dzhng 参数 → depth=3/breadth=4（opt-debater-2）

opt-debater-2 已采纳超时风险质疑从 4/6 调整到 3/4，有成本分析支撑。采纳。

### 裁决 6：report_type=deep → Phase 2 条件启用（opt-debater-3）

按 sourceProfile.academic 条件启用 deep 模式 + DEEP_RESEARCH_DEPTH=1。但作为 Phase 2（先验证基础检索增强效果，deep 模式成本高）。

---

## 最终优化方案（分 Phase 交付）

### Phase 1：基础检索增强（零成本配置 + prompt 改动）

**1.1 GPT Researcher 全局 RETRIEVER 配置**（服务启动时）
```bash
RETRIEVER=tavily,arxiv,semantic_scholar  # web+学术混合，全局生效
```
- 启用学术检索器，无需改 workflow.js 代码
- 噪声缓解：非学术分支 task 加引导语

**1.2 Stage 1 Issue Tree 增加 researchSources 字段**（SL debater prompt 修改，~20 行）
每个分支增加可选 `researchSources` 对象：
```json
"researchSources": {
  "academic": "PagedAttention survey, LLM serving optimization review (英文关键词，供 arxiv/semantic_scholar)",
  "official": "vLLM/SGLang official docs, architecture design",
  "forum": "Reddit r/LocalLLaMA, HN deployment experience",
  "social": "Twitter/X framework comparison discussions"
}
```
- 4 个可选 string，缺失时回退当前行为（仅用 researchQuery）
- SL debater prompt 追加说明：为每个分支产出 4 类检索方向

**1.3 Stage 2 computeEngineParams 函数**（+90 行）
新增 `computeEngineParams(branches)`：聚合所有分支的 researchSources，返回每个引擎参数：
- GPT Researcher：task 基于分支 researchSources 派生（非硬编码后缀），report_type=research_report，tone 按分支性质选
- STORM：task 为纯主题（移除后缀），增 tone/max_sections 参数
- dzhng：depth=3/breadth=4，query 基于分支性质
- 平局规则：无类型占比>50% 回退 default

**1.4 RA_BRANCH 多源分层检索**（prompt +38 行）
- prompt 增多源分层检索指令：基于 researchSources 分别从论文/官网/论坛/社交检索
- 软覆盖目标：学术分支建议 ≥2 论文来源，技术分支建议 ≥2 官方文档
- 来源评级强化：论文 A 级优先于技术博客
- schema 增 optional `sourceType` 字段标注每个来源类型

### Phase 2：深度模式（验证 Phase 1 效果后）

**2.1 report_type=deep 条件启用**：sourceProfile.academic 为 true 的分支启用 deep 模式 + DEEP_RESEARCH_DEPTH=1
**2.2 STORM 多视角参数**：max_sections/depth 按分支复杂度调整

### 降级路径（5 条，opt-debater-1/3 共识）

1. researchSources 缺失 → 回退当前行为（仅 researchQuery）
2. GPT Researcher 学术检索超时 → 降级纯 web（RETRIEVER 回退 tavily）
3. STORM 超时 → 标注缺失（当前已有降级）
4. dzhng 超时 → depth 降回 2
5. computeEngineParams 解析失败 → 回退硬编码默认

## 改动量评估

| 层 | 改动 | 量 |
|----|------|-----|
| Phase 1.1 | GPT Researcher 服务配置 | 0 行代码（env 配置） |
| Phase 1.2 | SL debater prompt | ~20 行 prompt |
| Phase 1.3 | computeEngineParams + 参数化 | +90 行 |
| Phase 1.4 | RA_BRANCH prompt + schema | +38 行 |
| **Phase 1 合计** | | **~150 行** |
| Phase 2 | deep 模式条件启用 | +20 行 |

## 预期效果

- **检索覆盖**：从纯 web 扩展到 web+学术（论文 arxiv/semantic_scholar）
- **提示词质量**：从硬编码后缀改为基于 Issue Tree 检索方向的定制
- **任务适应性**：综述任务 Issue Tree 会有 academic 检索方向 → 触发论文检索；选型任务有 official/forum → 触发官网+实践检索。任务类型由 Issue Tree 决定，无需模式切换
- **向后兼容**：新字段 optional，缺失回退当前行为

## 验证计划

Phase 1 实现后，用同一课题（LLM 推理框架综述）重跑 E2E，对比：
- 是否检索到综述论文（arxiv:2506.21901 等）
- 各框架特点是否系统梳理
- 来源评级是否含 A 级论文

---
*Leader 裁决完成。方案分 Phase 交付，Phase 1 ~150 行改动，向后兼容，有降级路径。*
