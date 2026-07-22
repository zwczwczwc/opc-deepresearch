# 任务粒度与置信度评估调研报告

**调研时间**: 2026-07-16
**调研方法**: search-gateway MCP (jina-searcher, jina-reader) + 本地代码分析 (GPT Researcher, dzhng, STORM)
**状态**: 完整

---

## 一、任务粒度调研

### 1.1 "调研方案小标题"粒度的含义

"调研方案小标题"是指研究报告的章节/小节标题，例如"vLLM 架构特点"、"PagedAttention 原理"、"性能基准对比"。这类标题对应的是**中粒度子课题**——不是整个研究课题（如"vLLM 全面调研"），也不是单个事实查询（如"vLLM 支持的最大 batch size 是多少"）。

以"vLLM 全面调研"为例，其调研方案小标题可能是：
- vLLM 架构设计特点
- PagedAttention 内存管理原理
- 与 TensorRT-LLM 的性能对比
- 生产部署最佳实践
- 社区生态与未来发展

每个小标题是一个**可独立研究的知识单元**，通常需要 2-5 次搜索 + 多源交叉验证才能覆盖。

**结论**: 小标题级粒度是"研究子课题"级——介于整个课题和原子查询之间。给 deep research 引擎的任务应该接近这个粒度（即子课题级），还是更粗（整个课题级），需要具体分析各引擎的设计。

### 1.2 GPT Researcher Deep 模式的任务粒度

**代码实测** (`/home/Projecrt/gpt-researcher/gpt_researcher/skills/deep_research.py`):

`run()` 方法的入口流程:
1. `generate_research_plan(self.researcher.query)` — 生成 3 个 follow-up 澄清问题
2. 问题自动回答为 "Automatically proceeding with research"
3. `deep_research(query=combined_query, breadth=4, depth=2)` — 引擎内部递归

`deep_research()` 内部:
1. `generate_search_queries(query, num_queries=breadth)` — 每层生成 breadth 个 SERP 查询
2. 每个 SERP 查询 → 创建嵌套 `GPTResearcher` 实例 → `conduct_research()` → 搜索+抓取
3. `process_research_results()` — 提取 learnings + follow-up questions + citations
4. 若 depth > 1: `new_breadth = max(2, breadth // 2)`, `new_depth = depth - 1`, 递归调用

**关键发现**: GPT Researcher 的 `query` 参数就是**整个研究课题**（如 "What are the latest developments in quantum computing?"）。引擎内部通过 Plan-and-Solve 范式自动拆解为子问题。`generate_research_plan()` 的 follow-up questions 是**需求澄清**（如 "Are you interested in hardware or software aspects?"），不是研究方案设计。

**官方文档明确建议** (https://docs.gptr.dev/docs/gpt-researcher/gptr/deep_research):
> "Start Broad: Begin with a general query and let the system explore specifics"

**结论**: GPT Researcher Deep 模式设计为接收**整个课题级任务**（broad topic），引擎内部自动拆解为子查询。给小标题级任务如前所述会**过度约束**引擎的 Plan-and-Solve 能力。

### 1.3 dzhng 递归的任务粒度

**代码实测** (`/home/Projecrt/opc-deepresearch/engines/dzhng/src/src/deep-research.ts`):

`deepResearch()` 入口:
1. `generateSerpQueries({query, numQueries: breadth})` — 生成 breadth 个 SERP 查询
2. 每个 SERP 查询 → `firecrawl.search()` → `processSerpResult()` → 提取 learnings + follow-up questions
3. 若 depth > 0: `newBreadth = Math.ceil(breadth / 2)`, `newDepth = depth - 1`, 递归

`run.ts` 入口:
1. `askQuestion('What would you like to research? ')` — 获取初始查询 (整个课题)
2. `generateFeedback({query: initialQuery})` — 生成 3 个 follow-up 澄清问题
3. 用户回答后 → `combinedQuery = Initial Query + Q&A` → 传入 `deepResearch()`

**系统 prompt** (`prompt.ts`):
```
"Be proactive and anticipate my needs."
"Suggest solutions that I didn't think about."
"Consider new technologies and contrarian ideas, not just the conventional wisdom."
```

**结论**: dzhng 与 GPT Researcher 一致——设计为接收**整个课题级任务**。系统 prompt 强调自主探索和主动发现，给小标题级任务会限制其自主探索能力。参数 depth(1-5)/breadth(3-10) 控制的是引擎内部的递归拆解粒度，不是外部任务粒度。

### 1.4 STORM 的任务粒度

**代码实测** (`/home/Projecrt/opc-deepresearch/engines/storm/storm_server.py`):

STORM 入口: `POST /report/` 接收 `task` (研究主题)，直接传给 `STORMWikiRunner.run()`:
```python
runner.run(
    topic=task,
    do_research=True,
    do_generate_outline=True,
    do_generate_article=True,
    do_polish_article=True,
)
```

STORM 论文 (arxiv 2402.14207, NAACL 2024) 核心流程:
1. **Perspective Discovery**: 发现研究主题的多样化视角
2. **Multi-perspective Question Asking**: 模拟不同视角的写作者与主题专家对话
3. **Outline Curation**: 整理信息生成大纲
4. **Article Generation**: 生成类 Wikipedia 长文

**结论**: STORM 设计为接收**整个主题**（如 Wikipedia 文章标题）。它内部自动发现视角、生成大纲、写文章。给小标题级任务会使其 perspective discovery 和 outline curation 阶段失去意义——因为小标题本身就是大纲的一部分。

### 1.5 粒度过细的后果

**核心发现**: 给引擎小标题级任务（比引擎内部拆解还细）会**削弱引擎自身的 ReAct/探索能力**。

**实证依据**:

1. **GPT Researcher 官方文档明确警告** (https://docs.gptr.dev/docs/gpt-researcher/gptr/deep_research):
   > "Start Broad: Begin with a general query and let the system explore specifics"
   — 这是显式的"不要过度约束"建议。

2. **HuggingFace Deep Research Survey** (https://huggingface.co/blog/exploding-gradients/deepresearch-survey):
   > "Autonomous exploration" 是 deep research agent 的核心能力之一。如果外部预拆解了所有子问题，引擎的自主探索路径被切断。

3. **MAD 论文** (arxiv 2601.19921, 剑桥大学):
   > "Diversity of initial viewpoints" 是多 agent 辩论成功的关键。任务过窄 → 探索空间缩小 → 多样性降低 → 辩论效果下降。

4. **Plan-and-Solve 论文** (arxiv 2305.04091, ACL 2023):
   > Plan-and-Solve 的核心价值在于 LLM 自己"devising a plan to divide the entire task into smaller subtasks"。如果外部已经拆好，这个阶段的价值归零。

5. **Deep Research Survey** (arxiv 2508.12752):
   > 四阶段框架 (Planning → Question Developing → Web Exploration → Report Generation) 中，Planning 是引擎内部的核心阶段。外部预拆解越过了 Planning 阶段。

**量化说明**: 以 GPT Researcher (breadth=4, depth=2) 为例：
- 整个课题: 引擎生成 4 个 SERP 查询 → 每个查询再递归生成 2 个查询 → 总共约 4 + 4×2 = 12 个独立搜索路径
- 小标题级: 引擎生成 4 个 SERP 查询 → 但这些查询都围绕同一小标题 → 搜索空间被局限在单一维度
- 核后果: 失去了跨子课题的交叉发现（如研究"vLLM 架构"时意外发现"PagedAttention 源自操作系统页表管理"——这种跨域发现只有在大课题探索中才能出现）

### 1.6 推荐粒度

**结论**: 给 deep research 引擎的 task 应该是**整个课题级**（broad topic），而非小标题级（subtopic）。引擎内部有自己的 Plan-and-Solve 拆解机制，外部不应预拆解。

**外部拆解 vs 内部拆解的分工**:
- **外部拆解**（主会话/调度层）: 将大课题拆分为多个独立子课题 → 每个子课题给一个引擎实例 → 各引擎实例独立运行 → 汇总结果
- **内部拆解**（引擎内部）: 每个引擎实例接收一个子课题 → 内部 Plan-and-Solve 生成 SERP 查询 → 递归深挖 → 产出该子课题的研究结果

**关键**: 外部拆解的粒度应该是"引擎能独立完成的知识单元"，即一个需要 2-5 次搜索 + 多源交叉验证的小课题——这恰好是"调研方案小标题"的粒度。但这个小标题是给**调度层的**，不是直接给引擎的 task。引擎的 task 仍然是这个子课题的完整描述，让引擎内部继续拆解。

---

## 二、置信度评估调研

### 2.1 事实可查性分类

**学术标准**: 学术界**没有标准的"内容类型 → 置信度需求"分类法**，但有相关实证研究。

**"Facts are Harder Than Opinions"** (arxiv 2506.03655, GESIS/RWTH Aachen, 2025年6月):
> 关键发现: "factual-sounding claims are misclassified more often than opinions, revealing a key vulnerability" — 事实性声明比观点更容易被 LLM 误判。
> 在 61,514 条多语言声明中，GPT-4o 对 43% 的声明拒绝分类，且对事实性声明的错误率高于观点。

**工业实践**:
- OpenAI Deep Research: 无显式置信度分类，通过迭代搜索和交叉验证隐式处理
- Google Gemini Deep Research: DeepSearchQA benchmark 评估 pass@8 vs pass@1，多路径并行验证带来显著提升
- GPT Researcher: 无显式置信度分类，通过多源交叉引用隐式处理

**用户提出的分类**（技术/数学/代码/理论 = 高置信度，观点/趋势/预测 = 低置信度）是合理的 pragmatic 分类，但需要注意：
- "事实可查"边界模糊：如"PagedAttention 原理"中的数学推导是可查的，但"PagedAttention 为什么比 vLLM 的原始实现更高效"中的归因就包含推理成分
- 同一内容的不同部分置信度需求不同：如"vLLM 性能基准对比"中的数字需要高置信度，但"为什么 vLLM 在特定场景下性能更好"的分析推理部分置信度需求较低

### 2.2 置信度评估方法

**MAD 论文** (arxiv 2601.19921, 剑桥大学) 的核心贡献:
> 识别了 vanilla MAD 缺失的两个关键机制:
> 1. **Diversity-aware initialisation**: 选择更多样化的候选答案池，增加正确答案在辩论开始时就存在的概率
> 2. **Confidence-modulated debate protocol**: agent 表达**校准后的置信度**，并根据他人的置信度调整自己的更新

> "Unlike humans who convey confidence through tone, prosody, and facial expression, LLMs can only communicate confidence in an explicitly verbalised manner." — 这强调了 LLM 场景下置信度显式表达的重要性。

**派发任务前评估置信度需求的方法**:

1. **按任务类型预设** (推荐):
   - 技术规格/数学公式/代码实现/理论定义 → 高置信度需求 (需要多源交叉验证)
   - 趋势分析/观点综述/预测展望 → 中置信度需求 (需要多源但容错高)
   - 纯观点/主观判断/创意建议 → 低置信度需求 (单源可接受)

2. **按内容性质判断** (补充):
   - 是否可被独立验证（有权威来源可查）→ 高置信度
   - 是否涉及数值/公式/代码 → 高置信度
   - 是否涉及因果推断/解释 → 高置信度
   - 是否涉及未来预测 → 低置信度
   - 是否涉及主观评价 → 低置信度

3. **MAD 论文的置信度校准方法**:
   - 每个 agent 输出答案 + 置信度分数
   - 置信度需校准 (calibrated) — 即高置信度应确实对应高准确率
   - 辩论中 agent 根据他人置信度加权更新自己的信念

### 2.3 多路并行降错的实证

**学术证据**:

1. **MAD 论文** (arxiv 2601.19921, 剑桥大学):
   - 核心发现: vanilla MAD 常不如简单多数投票，但 diversity-aware + confidence-modulated MAD 一致优于多数投票
   - 理论证明: "diversity-aware initialisation improves the prior probability of MAD success without changing the underlying update dynamics, while confidence-modulated updates enable debate to systematically drift to the correct hypothesis"
   - 实验: 6 个 reasoning QA benchmark 上验证，一致优于 vanilla MAD 和 majority vote

2. **Google Gemini Deep Research** (https://blog.google/innovation-and-ai/technology/developers-tools/deep-research-agent-gemini-api/):
   > "allowing the agent to explore multiple parallel trajectories for answer verification" 带来显著性能提升
   - DeepSearchQA: pass@8 vs pass@1 的比较证明了多路径并行验证的有效性

3. **LLM Ensemble Survey** (arxiv 2502.18036, 15 位作者):
   - 分类三种集成方式: ensemble-before-inference, ensemble-during-inference, ensemble-after-inference
   - ensemble-after-inference (多路并行出结果后汇总) 是最常见且有效的范式
   - 多数投票是最简单的 ensemble-after-inference，但加权方法更优

4. **"Beyond Majority Voting"** (arxiv 2510.01499, Harvard/MIT/Chicago):
   - OW (Optimal Weight) 和 ISP (Inverse Surprising Popularity) 方法利用一阶（期望准确率）和二阶（答案相关性）信息
   - 理论证明和实证验证: 一致优于多数投票

**多路并行的实证局限**:
- MAD 论文指出: 同质化 agent (相同模型) + 无权重信念更新 → 辩论保持期望正确性不变（martingale 性质），无法系统提升
- 多样性是关键: 不同模型、不同 prompt、不同视角的 agent 才能产生有效辩论
- 成本 vs 收益: 多路并行显著增加 token 消耗，但 MAD 论文证明 diversity-aware 方法可以在不显著增加成本的情况下提升效果

### 2.4 多路汇总方法

| 方法 | 适用场景 | 优点 | 缺点 |
|------|---------|------|------|
| **多数投票** (Majority Vote) | 简单事实判断 | 简单、无额外成本 | 同质化 agent 下不比单 agent 好 |
| **置信度加权投票** (Confidence-Weighted) | 事实可查性高内容 | 利用 agent 自身校准 | 需要置信度校准机制 |
| **辩论共识** (Debate Consensus) | 需要多轮推理 | 可收敛到更优解 | 需要 diversity-aware 初始化 |
| **裁决** (Judgment) | 复杂、多维度 | 独立裁判避免偏见 | 裁判本身可能出错 |
| **OW/ISP** (Optimal Weight) | 有历史准确率数据 | 利用一阶+二阶信息 | 需要校准数据 |

**对事实可查性内容的推荐**: 置信度加权投票 + 裁决 (Judge) 的组合。多个引擎独立运行同一任务 → 每个引擎产出结果 + 置信度 → 置信度加权汇总 → 独立 Judge 审查一致性。

**对观点/趋势内容的推荐**: 多数投票或辩论共识即可，不需要严格的置信度校准。

---

## 三、完整引用 URL 列表

### 学术论文
- MAD: arxiv 2601.19921 — https://arxiv.org/abs/2601.19921 (剑桥大学, 2026年1月)
- LLM Ensemble Survey: arxiv 2502.18036 — https://arxiv.org/abs/2502.18036 (15位作者, 2025年2月, v6 2026年4月)
- Deep Research Survey: arxiv 2508.12752 — https://arxiv.org/abs/2508.12752 (8位作者, 2025年8月)
- STORM: arxiv 2402.14207 — https://arxiv.org/abs/2402.14207 (Stanford, NAACL 2024)
- Plan-and-Solve: arxiv 2305.04091 — https://arxiv.org/abs/2305.04091 (ACL 2023)
- Beyond Majority Voting: arxiv 2510.01499 — https://arxiv.org/abs/2510.01499 (Harvard/MIT/Chicago)
- Facts are Harder Than Opinions: arxiv 2506.03655 — https://arxiv.org/abs/2506.03655 (GESIS/RWTH Aachen, 2025)

### 官方文档
- GPT Researcher Deep Research Docs: https://docs.gptr.dev/docs/gpt-researcher/gptr/deep_research
- GPT Researcher GitHub: https://github.com/assafelovic/gpt-researcher
- OpenAI Deep Research: https://openai.com/index/introducing-deep-research/
- Gemini Deep Research API: https://ai.google.dev/gemini-api/docs/deep-research
- Gemini Deep Research Blog: https://blog.google/innovation-and-ai/technology/developers-tools/deep-research-agent-gemini-api/

### 分析文章
- PromptLayer How Deep Research Works: https://blog.promptlayer.com/how-deep-research-works/
- HuggingFace Deep Research Survey: https://huggingface.co/blog/exploding-gradients/deepresearch-survey
- Multi-Agent Deep Research Architecture: https://trilogyai.substack.com/p/multi-agent-deep-research-architecture
- GPT Researcher Deep Dive: https://ofeng.org/posts/gpt-researcher-deep-dive/
- Building Long-Running Deep Research Agents: https://medium.com/@madhur.prashant7/building-long-running-deep-research-agents-architecture-attention-mechanisms-and-real-world-11f559614a9c

### 分析代码
- GPT Researcher deep_research.py: /home/Projecrt/gpt-researcher/gpt_researcher/skills/deep_research.py
- dzhng deep-research.ts: /home/Projecrt/opc-deepresearch/engines/dzhng/src/src/deep-research.ts
- dzhng run.ts: /home/Projecrt/opc-deepresearch/engines/dzhng/src/src/run.ts
- dzhng prompt.ts: /home/Projecrt/opc-deepresearch/engines/dzhng/src/src/prompt.ts
- dzhng feedback.ts: /home/Projecrt/opc-deepresearch/engines/dzhng/src/src/feedback.ts
- STORM storm_server.py: /home/Projecrt/opc-deepresearch/engines/storm/storm_server.py
- STORM jina_rm.py: /home/Projecrt/opc-deepresearch/engines/storm/jina_rm.py

---

## 四、核心结论

### 任务粒度
- **小标题级粒度是给调度层的，不是给引擎的 task**。引擎的 task 应该是子课题的完整描述，让引擎内部继续 Plan-and-Solve 拆解。
- 给引擎小标题级任务会过度约束其 ReAct/自主探索能力，GPT Researcher 官方文档明确建议 "Start Broad"。
- 外部拆解（调度层分派）和内部拆解（引擎 Plan-and-Solve）是两层，不能混淆。

### 置信度评估
- 用户提出的"技术/数学/代码/理论 = 高置信度，观点/趋势/预测 = 低置信度"分类是合理的 pragmatic 分类。
- MAD 论文 (arxiv 2601.19921) 提供了 confidence-modulated debate 的具体方法：agent 输出校准置信度 + 置信度加权更新。
- 多路并行降错的实证充分：MAD 论文 6 个 benchmark 验证，Gemini DeepSearchQA pass@8 vs pass@1 对比，但需要 diversity-aware 初始化 + 置信度校准。
- 对事实可查性内容推荐"置信度加权投票 + Judge 裁决"的汇总方法。