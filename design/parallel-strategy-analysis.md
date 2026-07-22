# 三引擎并行策略分析报告

**分析时间**: 2026-07-16
**分析方法**: 源代码分析 (GPT Researcher/deep_research.py, dzhng/deep-research.ts, STORM/storm_server.py) + search-gateway MCP 文献检索
**状态**: 完整

---

## 一、三引擎能力差异分析

### 1.1 GPT Researcher Deep 模式

**架构**: Plan-and-Solve (ACL 2023) + breadth×depth 树形递归探索
**核心流程**:
1. `generate_research_plan(query)` - 生成 3 个 follow-up 澄清问题（自动回答）
2. `generate_search_queries(query, num_queries=breadth)` - 每层生成 breadth 个 SERP 查询
3. 每个 SERP 查询 → 创建嵌套 `GPTResearcher` 实例 → `conduct_research()` → 搜索+抓取
4. `process_research_results()` - 提取 learnings + follow-up questions + citations
5. `new_breadth = max(2, breadth // 2)`, `new_depth = depth - 1` → 递归

**检索器 (21 种)**: google, searx, searchapi, serpapi, serper, duckduckgo, bing, brave, bocha, arxiv, tavily, groundroute, exa, crw, semantic_scholar, pubmed_central, openalex, custom, mcp, xquik, jina

**报告类型**: research_report, deep, detailed_report
**LLM**: 可配置 (strategic_llm_model), temperature=0.4 (query generation), reasoning_effort 支持
**配置**: breadth(默认4), depth(默认2), concurrency(默认4), total_words(默认2000)
**成本**: ~$0.4/次 (o3-mini high reasoning), ~5 min
**定位**: 多源深度研究，最全面的检索器覆盖

**源代码证据**:
- `deep_research.py:247-249`: `self.breadth = getattr(researcher.cfg, 'deep_research_breadth', 4); self.depth = getattr(researcher.cfg, 'deep_research_depth', 2)`
- `deep_research.py:286`: `temperature=0.4` (query generation 非完全确定性)
- `deep_research.py:295`: `for retriever in self.researcher.retrievers:` (遍历所有配置的检索器)
- `retriever.py:37-121`: 21 种检索器支持

### 1.2 dzhng (deep-research)

**架构**: Plan-and-Solve 递归 depth/breadth（与 GPT Researcher 几乎一致）
**核心流程**:
1. `generateFeedback(query)` - 生成 3 个 follow-up 澄清问题（用户回答）
2. `generateSerpQueries({query, numQueries: breadth})` - 生成 breadth 个 SERP 查询
3. 每个 SERP 查询 → `JinaProvider.search()` → `processSerpResult()` → 提取 learnings + followUpQuestions
4. `newBreadth = Math.ceil(breadth / 2)`, `newDepth = depth - 1` → 递归

**检索器**: Firecrawl/Jina only (jina-searcher + jina-reader)
**LLM**: 可配置 (ai/providers.ts), 使用 `generateObject` (structured output via zod)
**配置**: depth(1-5), breadth(3-10), ConcurrencyLimit(默认2)
**定位**: 轻量级递归深度研究，单检索器

**源代码证据**:
- `deep-research.ts:35-74`: `generateSerpQueries` 函数签名与 GPT Researcher 几乎一致
- `deep-research.ts:171-289`: `deepResearch` 递归结构与 GPT Researcher 高度相似
- `deep-research.ts:225-226`: `newBreadth = Math.ceil(breadth / 2); newDepth = depth - 1`
- `jina_provider.ts:1-173`: Jina only 检索，无多检索器支持
- `prompt.ts:4-14`: 系统 prompt 强调 "expert, proactive, contrarian ideas"

### 1.3 STORM

**架构**: Perspective-Guided Multi-perspective Question Asking (NAACL 2024, Stanford)
**核心流程**:
1. **Perspective Discovery**: 发现研究主题的多样化视角
2. **Multi-perspective Question Asking**: 模拟不同视角的写作者与主题专家对话（基于互联网来源）
3. **Outline Curation**: 整理收集的信息生成大纲
4. **Article Generation**: 生成类 Wikipedia 长文
5. **Polish**: 润色最终文章

**检索器**: Web only (Jina 通过自定义 JinaRM)
**LLM**: LitellmModel (deepseek-v4-pro + deepseek-v4-flash)
**配置**: SEARCH_TOP_K(3), MAX_CONV_TURN(3), MAX_PERSPECTIVE(3), MAX_THREAD_NUM(3)
**定位**: 百科式长文生成，视角驱动的结构化写作

**源代码证据**:
- `storm_server.py:160-166`: `runner.run(topic=task, do_research=True, do_generate_outline=True, do_generate_article=True, do_polish_article=True)`
- `jina_rm.py:24-186`: 自定义 Jina 检索器，仅 web 搜索
- STORM 论文 (arxiv 2402.14207): "organized (25% increase) and broad in coverage (10% increase)" vs baseline

### 1.4 能力重叠

| 维度 | GPT Researcher | dzhng | STORM | 重叠？ |
|------|---------------|-------|-------|--------|
| 自动 web 搜索 | ✅ (21 种检索器) | ✅ (Jina only) | ✅ (Jina only) | ✅ 三者都做 |
| 递归深度探索 | ✅ (breadth×depth) | ✅ (breadth×depth) | ❌ (单次视角对话) | ⚠️ GPT-R + dzhng |
| 多视角/多角度 | ✅ (隐式，通过不同 query) | ✅ (隐式，通过不同 query) | ✅ (显式，Perspective Discovery) | ✅ 三者都有 |
| 学术源检索 | ✅ (arxiv, semantic_scholar, pubmed, openalex) | ❌ | ❌ | ❌ 仅 GPT-R |
| 结构化报告 | ✅ (research_report/deep/detailed) | ✅ (final report) | ✅ (Wikipedia 长文) | ✅ 三者都产出 |
| 用户交互澄清 | ✅ (自动回答) | ✅ (用户回答) | ❌ (全自动) | ⚠️ GPT-R + dzhng |
| 并发处理 | ✅ (async semaphore) | ✅ (pLimit) | ✅ (多线程) | ✅ 三者都支持 |
| Outline 生成 | ❌ | ❌ | ✅ (显式) | ❌ 仅 STORM |
| 端到端训练 | ❌ (prompt engineering) | ❌ (prompt engineering) | ✅ (DSPy) | ❌ 仅 STORM |

### 1.5 "同类"判定

**GPT Researcher 和 dzhng 是"同类"**:
- 都源自 Plan-and-Solve 范式 (arxiv 2305.04091, ACL 2023)
- 核心递归结构一致: generate queries → search → extract learnings → recurse (depth-1, breadth/2)
- 都生成 follow-up questions 作为方向引导
- 都使用 LLM 驱动 query generation + result processing
- 差异仅在: 检索器数量 (21 vs 1)、语言 (Python vs TypeScript)、LLM 配置方式

**STORM 是"异类"**:
- 完全不同范式: Perspective-Guided Multi-perspective QA (非递归)
- 输出目标不同: Wikipedia 长文 (非调研报告)
- 流程不同: 视角发现 → 模拟对话 → 大纲 → 写作 (非 query→search→learn→recurse)
- 训练方式不同: 端到端 DSPy 优化 (非 prompt engineering)

**结论**: GPT Researcher 和 dzhng 算"同源异体"（同一范式不同实现），STORM 算"异源异体"（不同范式）。

---

## 二、同类并行如何产生多样性

### 2.1 同引擎多路能否产生多样性

**结论: 能产生多样性，但弱于异引擎。**

**多样性来源（代码级证据）**:

1. **LLM 随机性** (`deep_research.py:286`): `temperature=0.4` 在 query generation 中，非零温度意味着同一输入每次可能产生不同的 SERP 查询集合。这是最直接的多样性来源。

2. **搜索时变性**: Web 搜索结果随时间变化，即便同一 query 在不同时间搜索也可能返回不同结果（尤其是新闻/实时话题）。

3. **Plan-and-Solve 路径分叉**: 初始 query 的微小差异 → 不同的搜索结果 → 不同的 learnings → 不同 follow-up questions → 不同的下一层递归方向。这是蝴蝶效应式的路径分叉。

4. **检索器差异**: GPT Researcher 支持 21 种检索器，不同路径可配置不同检索器子集。例如：
   - 路径 A: tavily + arxiv (偏学术)
   - 路径 B: jina + semantic_scholar (偏 web + 学术)
   - 路径 C: duckduckgo + pubmed_central (偏通用 + 医学)

5. **配置参数差异**: breadth/depth 不同组合，同一任务不同"探索范围"。

**但多样性受限的根本原因**:
- 同一 LLM → 同一知识边界 → 同一偏见 → 同一盲区
- 同一架构 → 同一推理模式 → 同一类错误
- 学术论文 (MAD, arxiv 2601.19921) 理论证明: 同质化 agent + 无权重信念更新 → 辩论保持期望正确性不变 (martingale 性质)，无法系统提升

### 2.2 如何增强同引擎多路多样性

| 方法 | 多样性增量 | 成本增量 | 实证依据 |
|------|----------|---------|---------|
| **不同 prompt 措辞** | 低 | 零 | MAD 论文: diversity-aware initialization 需要实质性差异，而非表面措辞变化 |
| **不同 retriever 组合** | 中-高 | 低 | 代码实测: GPT Researcher 支持 21 种检索器，不同检索器返回不同源集 |
| **不同 breadth/depth** | 中 | 中 | breadth 越大→探索越广，depth 越大→探索越深 |
| **不同 LLM model** | 高 | 中 | Council Mode (arxiv 2604.02923): 异质 model 减少 41.7% 幻觉 |
| **不同 temperature** | 低-中 | 零 | 更高 temperature → 更分散的 query 生成 |
| **不同 tone** | 低 | 零 | 仅影响报告风格，不影响研究内容 |
| **时间错开运行** | 低-中 | 零 | 搜索结果随时间变化 |

**推荐组合**: 不同 retriever 子集 + 不同 LLM model + 不同 initial prompt 侧重点。这三者叠加可产生有效多样性。

### 2.3 pass@k 的实证

**Gemini DeepSearchQA pass@8 vs pass@1**:
- 来源: 调研报告提及的 Gemini DeepSearchQA benchmark
- 问题: 该 benchmark 的 pass@k 收益是**同模型多路**（self-consistency）还是**异模型多路**？
- 查证: Gemini Deep Research API 文档 (https://ai.google.dev/gemini-api/docs/deep-research) 未明确说明 pass@k 的实现方式
- **关键区分**: pass@k 在代码生成领域通常指同一模型生成 k 个候选→任一正确即可。但在 deep research 场景，pass@k 更可能指 k 次独立运行（同模型多路），因为 deep research 涉及外部搜索，每次运行结果不同

**Self-Consistency 文献 (Wang et al., ICLR 2023)**:
- 原理: 同一模型生成多条推理路径→多数投票选出最终答案
- 适用: 有明确正确答案的推理任务 (数学、逻辑)
- 局限: 对开放式研究任务（无标准答案），多数投票可能压制有价值的少数观点

**同模型多路降错的实证局限**:
- ACM 论文 (3786335.3813137): "homogeneous teams without structured roles do not benefit from unguided peer exchange, isolated self-correction offers a more favorable cost-accuracy tradeoff"
- 同质化 agent 辩论消耗 2.1-3.4x 更多 token，但准确率不高于或低于单 agent
- 三种失败模式: sycophantic conformity (85.5% modal adoption), contextual fragility (70% vulnerability), consensus collapse (oracle gap 32.3pp)

### 2.4 同引擎多路 vs 异引擎组合

| 维度 | 同引擎多路 | 异引擎组合 |
|------|----------|----------|
| **多样性** | 低-中（表面差异，深层同质） | 高（范式级差异） |
| **降错效果** | 有限（MAD 论文: martingale 性质） | 显著（Council Mode: 41.7% 幻觉减少） |
| **成本** | k × 单引擎成本 | 1 × (A + B + ...) 成本 |
| **一致性** | 高（产出格式一致，易于对比） | 中（产出格式不同，需额外汇总） |
| **盲区覆盖** | 差（同 LLM 同盲区） | 好（不同范式覆盖不同盲区） |
| **实现复杂度** | 低（同 API 多调用） | 中（需适配不同接口） |

**关键结论**: 同引擎多路是"弱多样性"——能产生不同结果，但深层推理模式一致，无法系统降错。异引擎组合是"强多样性"——范式级差异，实证上降错效果显著。但同引擎多路成本低、实现简单，仍有其适用场景。

---

## 三、同类 vs 异类并行适用场景

### 3.1 同类并行（多 GPT Researcher 或多 dzhng）适用场景

**适用**:
- **事实核查/交叉验证**: 同一问题多路验证，确认事实一致性。不同 retriever 组合覆盖不同源集，事实交叉验证能力强
- **广度优先探索**: 需要最大覆盖面时，多路 breadth 高的实例可探索不同方向
- **时间敏感信息**: 新闻/实时话题，多路运行可捕捉不同时间点的搜索结果
- **成本敏感 + 低风险**: 对准确性要求不是极高，但希望降低单路偶发错误

**多样性配置**:
1. 不同 retriever 子集: 路1(tavily+arxiv) vs 路2(jina+semantic_scholar) vs 路3(duckduckgo+pubmed)
2. 不同 LLM: 路1(deepseek-v4) vs 路2(gpt-4o) vs 路3(claude)
3. 不同 initial prompt: 路1("focus on technical aspects") vs 路2("focus on practical applications")
4. 不同 breadth/depth: 路1(宽而浅) vs 路2(窄而深)

**不适用**:
- 需要范式级多样性的复杂推理任务
- 同 LLM 同盲区的问题（如模型训练截止后的知识盲区）
- 需要 Wikipedia 式结构化长文的场景（STORM 更适合）

### 3.2 异类并行（GPT Researcher + STORM）适用场景

**适用**:
- **需要互补视角**: GPT Researcher 提供多源深度调研，STORM 提供多视角结构化长文
- **需要不同输出格式**: 调研报告 + Wikipedia 长文，满足不同读者需求
- **需要交叉验证不同范式**: GPT Researcher 的 Plan-and-Solve 结论 vs STORM 的 Perspective-Guided 结论，范式级交叉验证
- **高价值决策支持**: 需要从多个角度审视同一问题

**优势**:
- 范式级多样性: MAD 论文推荐的 diversity-aware initialization 在异引擎组合中天然实现
- 盲区互补: GPT Researcher 的 Plan-and-Solve 可能遗漏多视角 → STORM 补充；STORM 的 web-only 可能遗漏学术源 → GPT Researcher 补充
- 实证降错: Council Mode (arxiv 2604.02923) 异质模型并行→41.7% 幻觉减少

**劣势**:
- 产出格式不同，需要额外汇总层
- 成本更高（两引擎各运行一次）
- 实现复杂度更高（需适配不同 API）

### 3.3 三引擎全并行适用场景

**适用**:
- **最高可靠性要求**: 关键决策、法律/医疗/金融等高风险场景
- **全面覆盖**: 需要 Plan-and-Solve 深度 + 多视角 + 轻量快速验证
- **学术研究**: 需要多源学术文献 (GPT Researcher) + 多视角分析 (STORM) + 快速验证 (dzhng)

**不适用**:
- 成本敏感场景（三引擎 × 运行成本）
- 时间敏感场景（三引擎 串行/并行 总时间）
- 简单事实查询（单路足够）

### 3.4 单路适用场景

**适用**:
- 简单事实查询（如"vLLM 最新版本是多少"）
- 低风险信息获取（如"总结这篇文章"）
- 成本极度敏感
- 时间极度敏感

### 3.5 成本权衡

| 策略 | 相对成本 | 降错收益 | 性价比 |
|------|---------|---------|--------|
| 单路 GPT Researcher | 1x | 基线 | 基线 |
| 同引擎 2 路 | 2x | 有限（MAD martingale） | 低 |
| 同引擎 3 路 (不同 retriever) | 3x | 中（源集多样性） | 中 |
| 异引擎 2 路 (GPT-R + STORM) | ~2-3x | 高（范式级多样性） | 高 |
| 异引擎 3 路 | ~3-5x | 最高 | 中（边际收益递减） |
| 同引擎 pass@k (k=8) | 8x | 取决于任务类型 | 低（对开放式研究） |

**关键权衡**:
- Council Mode (arxiv 2604.02923): 3 个异质模型→4.2x 成本，41.7% 幻觉减少 → 适用于"错误成本 > 推理成本"的场景
- 同引擎多路: 成本线性增长，但降错收益非线性（martingale 性质），不建议用于需要系统降错的场景
- **推荐**: 默认单路；需要降错 → 异引擎 2 路 (GPT Researcher + STORM)；需要极致可靠性 → 三引擎全并行

---

## 四、完整引用 URL 列表

### 学术论文
- MAD: arxiv 2601.19921 — https://arxiv.org/abs/2601.19921 (剑桥大学, 2026)
- Council Mode: arxiv 2604.02923 — https://arxiv.org/abs/2604.02923 (多智能体共识框架, 2026)
- Cost of Consensus: https://dl.acm.org/doi/10.1145/3786335.3813137 (ACM, 同质多智能体辩论失败分析)
- STORM: arxiv 2402.14207 — https://arxiv.org/abs/2402.14207 (Stanford, NAACL 2024)
- Plan-and-Solve: arxiv 2305.04091 — https://arxiv.org/abs/2305.04091 (ACL 2023)
- Agent Diversity in Delphi: https://www.mdpi.com/2076-3417/16/13/6715 (MDPI, 2025)
- LLM Ensemble Survey: arxiv 2502.18036 — https://arxiv.org/abs/2502.18036

### 官方文档
- GPT Researcher Deep Research: https://docs.gptr.dev/docs/gpt-researcher/gptr/deep_research
- GPT Researcher GitHub: https://github.com/assafelovic/gpt-researcher
- Gemini Deep Research API: https://ai.google.dev/gemini-api/docs/deep-research

### 分析文章
- Deep Research Comparison: https://trilogyai.substack.com/p/comparative-analysis-of-deep-research
- Deep Research Technical Analysis: https://leehanchung.github.io/blogs/2025/02/26/deep-research/

### 分析代码
- GPT Researcher: /home/Projecrt/gpt-researcher/gpt_researcher/skills/deep_research.py
- dzhng: /home/Projecrt/opc-deepresearch/engines/dzhng/src/src/deep-research.ts
- STORM: /home/Projecrt/opc-deepresearch/engines/storm/storm_server.py
- 调研报告: /tmp/shared/opc-deepresearch/opc-opt-20260716/granularity-confidence-research.md

---

## 五、核心结论

1. **GPT Researcher 和 dzhng 是"同类"**（同源 Plan-and-Solve 递归范式），STORM 是"异类"（Perspective-Guided 百科式写作）。三者能力重叠在"自动 web 搜索 + 结构化输出"，差异在检索器范围、输出格式、训练方式。

2. **同引擎多路能产生多样性**（LLM 随机性 + 搜索时变性 + 路径分叉 + 不同 retriever 配置），但**多样性弱于异引擎组合**。学术证据 (MAD/ACM) 一致表明同质化 agent 无系统降错效果。

3. **增强同引擎多样性的有效手段**: 不同 retriever 子集 + 不同 LLM model + 不同 initial prompt 侧重点。仅改 temperature 或 breadth/depth 效果有限。

4. **场景推荐**: 简单查询→单路；事实核查→同引擎多路（不同 retriever）；需要降错→异引擎 2 路 (GPT-R + STORM)；极致可靠性→三引擎全并行。

5. **成本权衡**: 异引擎 2 路 (GPT-R + STORM) 性价比最高——2-3x 成本换范式级多样性 + 实证降错。同引擎 pass@k 成本线性增长但降错收益非线性，不建议用于系统降错。