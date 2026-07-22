---
agent: Leader (opus)
phase: Optimization-Plan-Revision
round: R2
date: 2026-07-16
task: OPC DeepResearch 流程优化方案（修订版，基于可实现性验证）
supersedes: leader-final-plan.md（R1，存在 V3 阻塞 + #3 设计矛盾）
---

# DeepResearch 流程优化方案 v2（修订版）

## 修订背景

R1 方案经可实现性验证发现：
1. **V3 阻塞**：RA_BRANCH 论文检索质量差（search-gateway web_search 非结构化），semantic_scholar MCP 未配置
2. **#3 设计矛盾**：三引擎全局维度分工调用一次，5 分支 researchSources 聚合丢失粒度
3. **V1**：RETRIEVER 改动非"0 行代码"，需改 docker-compose 重启；当前 RETRIEVER=jina 非 tavily
4. **#5**：task 引导语缓解噪声是未验证推测

用户明确：workflow 可改，全局调用方式可调整，目标是高质量。本修订解决上述全部问题。

## 核心架构调整（解决 #3 + V3）

### 调整 1：三引擎从"全局维度分工"改为"per-branch 选择性调用"

**原架构**（workflow.js L1389/1591）：callDeepResearchEnginesByDimension 全局调用一次，GPT Researcher=技术/STORM=市场/dzhng=深挖，5 分支共享同一组维度报告。

**问题**：5 分支 researchSources 不同（3 要学术 2 要论坛），聚合出单一 task 丢失粒度；维度分工固定，无法按分支性质选引擎。

**新架构**：每个分支根据 researchSources 选择性调用匹配引擎（非全调）：
- 学术/技术分支 → GPT Researcher（学术 retriever 已全局启用，结构化论文检索）
- 市场/竞品分支 → STORM（百科式多视角）
- 深挖/成本分支 → dzhng（递归深度）
- 通用分支 → 可调 1-2 个引擎

**实现**：新增 `callEnginesPerBranch(branches)` 替代 `callDeepResearchEnginesByDimension`。每个分支的引擎调用基于其 researchSources 决定，返回 per-branch 引擎报告，注入对应 RA_BRANCH。

**成本控制**：per-branch 选择性调用（非全调），5 分支预计 5-8 次引擎调用（vs 原 3 次全局），增量可控。并行执行，总耗时 ≈ 最慢单次。

### 调整 2：论文检索明确分工（解决 V3）

**原方案问题**：RA_BRANCH 想做论文检索但工具不行（search-gateway web_search 非结构化）。

**新分工**：
- **GPT Researcher**（启用 arxiv/semantic_scholar retriever）= **论文深度检索主力**——结构化 API、富元数据、高质量
- **RA_BRANCH** = web 检索 + 验证 + 整合 GPT Researcher 论文报告，**不做独立论文检索**
- 不依赖 semantic_scholar MCP（未配置），用 GPT Researcher 内置学术 retriever

**实现**：学术分支的 researchSources.academic 触发该分支调用 GPT Researcher（学术 retriever 全局启用），GPT Researcher 返回的论文报告注入 RA_BRANCH 作为上游输入。RA_BRANCH prompt 明确"论文来源以 GPT Researcher 报告为准，自身 web_search 只做补充验证"。

### 调整 3：RETRIEVER 全局配置（解决 V1）

**当前**：RETRIEVER=jina（docker-compose.jina.yml L20）
**改为**：RETRIEVER=jina,arxiv,semantic_scholar（保留 jina web 检索 + 增学术）

**实现**：修改 docker-compose.jina.yml 的 environment 段，`docker-compose -f docker-compose.jina.yml restart gpt-researcher`。重启期间（10-30s）workflow 调用会失败，需在无运行任务时执行。

**放弃 #5 task 引导语**：未验证推测。改为通过 per-branch 选择性调用 + researchSources 自然控制——学术分支才调 GPT Researcher 学术 retriever，非学术分支调 STORM/dzhng，不存在"全局启用学术导致噪声"问题。

## 修订后方案（分 Phase）

### Phase 1：核心检索增强

**1.1 GPT Researcher RETRIEVER 全局配置**
- 改 docker-compose.jina.yml：`RETRIEVER: jina,arxiv,semantic_scholar`
- 重启容器（无运行任务时）
- 验证：`docker exec gpt-researcher bash -c 'echo $RETRIEVER'` 确认

**1.2 Stage 1 Issue Tree 增加 researchSources 字段**（SL debater prompt ~20 行）
每个分支增加可选 researchSources（4 string：academic/official/forum/social），缺失回退当前行为。SL debater prompt 追加说明。

**1.3 Stage 2 per-branch 选择性引擎调用**（替代全局 callDeepResearchEnginesByDimension）
新增 `callEnginesPerBranch(branches)`：
- 每个分支根据 researchSources 选择引擎：
  - researchSources.academic 非空 → GPT Researcher（学术 retriever）
  - researchSources.official 非空 → GPT Researcher（web retriever）或 STORM
  - 市场/竞品性质 → STORM
  - 深挖性质 → dzhng（depth=3/breadth=4）
- 每分支引擎 task 基于该分支 researchSources 派生（非硬编码后缀，非全局聚合）
- 并行执行，返回 per-branch 引擎报告
- 降级：引擎超时返回空，该分支 RA_BRANCH 标注"引擎报告缺失"

**1.4 RA_BRANCH 多源整合**（prompt 修改）
- 上游输入：per-branch 引擎报告（含 GPT Researcher 论文报告）+ Issue Tree
- RA_BRANCH 自身用 search-gateway web_search 做 web 补充验证（非论文主力）
- 论文来源以 GPT Researcher 报告为准
- 软覆盖目标：学术分支建议 ≥2 论文来源（来自 GPT Researcher 报告）
- 来源评级：GPT Researcher 论文报告中的来源 = A 级（结构化学术）；RA_BRANCH web_search 来源按 A/B/C/D 评级

### Phase 2：深度模式（验证 Phase 1 后）
- report_type=deep 条件启用（学术分支）
- STORM max_sections/depth 按分支复杂度

## 解决的问题对照

| 原问题 | 修订解决方式 |
|--------|-------------|
| V3 RA_BRANCH 论文检索质量差 | 论文检索交给 GPT Researcher（结构化学术 retriever），RA_BRANCH 不做独立论文检索 |
| #3 全局聚合丢失粒度 | per-branch 选择性调用，每分支 task 基于自身 researchSources |
| V1 RETRIEVER 非 0 行代码 | 明确改 docker-compose.jina.yml + 重启，保留 jina |
| #5 task 引导语未验证 | 放弃，改用 per-branch 选择性调用自然控制 |
| semantic_scholar MCP 未配置 | 不依赖，用 GPT Researcher 内置 semantic_scholar retriever |

## 改动量评估

| 层 | 改动 | 量 |
|----|------|-----|
| 1.1 | docker-compose.jina.yml RETRIEVER | 1 行配置 + 重启 |
| 1.2 | SL debater prompt researchSources | ~20 行 prompt |
| 1.3 | callEnginesPerBranch 替代全局调用 | ~120 行（新函数 + main 改调用 + buildPrompt 注入 per-branch 报告） |
| 1.4 | RA_BRANCH prompt | ~30 行 |
| **Phase 1 合计** | | **~170 行 + 1 行配置** |

## 降级路径

1. researchSources 缺失 → 该分支回退全局维度分工（兼容旧行为）
2. GPT Researcher 学术检索超时 → 该分支降级纯 web（RETRIEVER 回退 jina）
3. STORM/dzhng 超时 → 标注缺失
4. callEnginesPerBranch 异常 → 回退 callDeepResearchEnginesByDimension
5. RETRIEVER 配置失败 → 回退 jina

## 验证计划

Phase 1 实现后，用 LLM 推理框架综述课题重跑 E2E，对比：
- 学术分支是否触发 GPT Researcher 学术检索（论文报告含 arxiv/semantic_scholar 来源）
- 各框架特点是否系统梳理（基于论文综述）
- 来源评级是否含 A 级论文（来自 GPT Researcher）
- per-branch 引擎报告是否注入对应 RA_BRANCH

## 待确认

1. **per-branch 调用成本**：5-8 次引擎调用 vs 原 3 次，增量是否可接受（并行执行，耗时可控；token 增量在 GPT Researcher/STORM/dzhng 服务侧，非 CC 主会话）
2. **docker-compose.jina.yml 修改**：是否现在执行（需无运行任务），还是���实�� Phase 1 时一起

---
*修订版方案。解决 V3 阻塞 + #3 设计矛盾，论文检索质量由 GPT Researcher 结构化学术 retriever 保障。*
