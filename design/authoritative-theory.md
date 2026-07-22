# Deep Research 权威理论/最佳实践检索报告

**检索时间**: 2026-07-16
**检索方法**: search-gateway MCP (jina-searcher + bocha-ai-searcher, deep mode) + jina-reader 网页抓取
**状态**: 完整 (所有计划检索项已完成)

---

## 1. OpenAI Deep Research

### 官方设计理念
- **发布时间**: 2025年2月 (Pro用户), 2月25日 (Plus用户), 2026年2月 MCP/App 集成
- **核心模型**: 基于 o3 reasoning model 的专用版本，针对 web browsing + data analysis 优化
- **训练方法**: 使用与 o1 相同的 RL 方法，在真实世界的浏览器+Python 工具使用任务上训练
- **定位**: "完成需要人类数小时的多步骤研究任务，在数十分钟内完成"
- **输出**: 每项声明附带内联引用，链接到确切来源；结构化报告，含数据洞察和具体数字
- **轻量版本**: 2025年4月推出，基于 o4-mini，成本更低，质量保持
- **来源**: https://openai.com/index/introducing-deep-research/

### 任务拆解方式
五阶段流程 (PromptLayer 分析):
1. **Phase 1: 交互式需求澄清** - 在开始研究前反问，确保理解需求 (如 "房间景观 vs 位置哪个更重要？")
2. **Phase 2: 子问题拆解** - 将高层查询分解为子主题/子问题，隐式决定研究顺序
3. **Phase 3: 迭代式搜索** - 单次搜索后阅读结果，根据发现决定下一次搜索查询，逐步聚焦
4. **Phase 4: 综合分析** - 跨来源整合信息，识别模式
5. **Phase 5: 报告生成** - 结构化输出，内联引用

关键特征: 内部的"思考过程"会记录决策，如遇到付费墙时记录 "Considering a non-ICC site might be a good move"
- **来源**: https://blog.promptlayer.com/how-deep-research-works/

### 多轮反问机制
- **有反问**: Phase 1 明确包含交互式澄清阶段
- **触发条件**: 任务模糊时主动反问
- **轮次**: 单次交互式反问（非多轮迭代），用户回答后即进入研究
- **性质**: 在需求澄清阶段反问，非研究方案设计阶段

### 置信度处理
- 未公开显式的置信度评分机制
- 通过迭代搜索和交叉验证隐式处理不确定性
- 输出包含"思考过程摘要"供用户审查

---

## 2. GPT Researcher Deep 模式

### Plan-and-Solve 范式
- **架构**: Planner Agent (生成研究问题) + Execution Agents (并行收集信息) + Crawler Agents (抓取) + Aggregator
- **灵感来源**: Plan-and-Solve (arxiv 2305.04091) 和 RAG (arxiv 2005.11401) 论文
- **核心思想**: 先规划后执行，Planner 将任务分解为子问题，Execution Agents 并行处理
- **来源**: https://github.com/assafelovic/gpt-researcher

### Breadth/Depth 参数
- **Deep Research 模式**: 树状探索模式
  - **Breadth (广度)**: 每层生成多个并行搜索查询，默认 4 条并行路径
  - **Depth (深度)**: 每条分支递归深入，默认 2 层
  - **Concurrency**: 最大并发研究操作数，默认 4
- **语义**: Breadth = 覆盖宽度 (更多并行分支)，Depth = 深入程度 (递归层级)
- **成本**: 约 $0.4/任务 (使用 o3-mini high reasoning)，约 5 分钟完成
- **来源**: https://docs.gptr.dev/docs/gpt-researcher/gptr/deep_research

### 关键差异
- GPT Researcher 的 Deep Research 是**引擎内部的任务拆解** (Planner 自动生成子问题)
- 不是外部多轮反问或用户参与的任务拆解
- 子问题生成是单向的 (Planner → Execution)，无递归验证

---

## 3. Google Gemini Deep Research

### 多步研究计划设计
- **核心模型**: Gemini 3 Pro (Google 最 factual 的模型)
- **训练方法**: 多步 RL for search，针对减少幻觉和最大化报告质量优化
- **工作流程**: 迭代式规划 — 制定查询 → 阅读结果 → 识别知识缺口 → 再次搜索
- **关键改进**: 大幅改进的 web 搜索，可深入网站内部获取特定数据
- **来源**: https://blog.google/innovation-and-ai/technology/developers-tools/deep-research-agent-gemini-api/

### 是否反问
- **无交互式反问**: API 文档和博客未提及研究前的用户澄清阶段
- 用户通过 Interactions API 提交任务，agent 自主规划执行
- 输出为研究报告，含内联引用

### 多路径验证
- **关键发现**: DeepSearchQA benchmark 评估中比较了 pass@8 vs pass@1
- 官方观察: "allowing the agent to explore multiple parallel trajectories for answer verification" 带来显著性能提升
- 这表明 Gemini 内部支持多路径并行探索+验证
- **来源**: 同上 (DeepSearchQA 部分)

### 基准测试
- HLE (Humanity's Last Exam): 46.4% (State-of-the-Art)
- DeepSearchQA: 66.1%
- BrowseComp: 59.2%
- 开源了 DeepSearchQA benchmark (900 手工"因果链"任务，17 领域)
- **来源**: https://ai.google.dev/gemini-api/docs/deep-research

---

## 4. 学术 Survey

### 4.1 Deep Research: A Survey of Autonomous Research Agents (arxiv 2508.12752, 2025年8月)
- **作者**: Wenlin Zhang 等 (8 位作者)
- **四阶段框架**: Planning → Question Developing → Web Exploration → Report Generation
- **Planning 定义**: "将高层研究问题分解为结构化的子目标或子任务。agent 必须决定搜索什么、以什么顺序、以及中间信息如何支持下游综合。"
- **Question Developing**: 给定子目标，生成一个或多个检索查询，自适应生成多样化互补查询
- **Web Exploration**: 迭代式、agent 驱动的交互，不同于传统 RAG 的单次检索
- **来源**: https://arxiv.org/abs/2508.12752

### 4.2 Harnessing Multiple Large Language Models: A Survey on LLM Ensemble (arxiv 2502.18036, 2025年2月, 更新至2026年4月 v6)
- **作者**: Zhijun Chen 等 (15 位作者)
- **分类法**: ensemble-before-inference, ensemble-during-inference, ensemble-after-inference
- **核心观点**: 综合利用多个 LLM 的各自优势，通过集成提升性能
- **应用**: benchmarks, 应用场景, 未来研究方向
- **来源**: https://arxiv.org/abs/2502.18036, https://github.com/junchenzhi/Awesome-LLM-Ensemble

### 4.3 Demystifying Multi-Agent Debate: The Role of Confidence and Diversity (arxiv 2601.19921, 2026年1月)
- **作者**: Xiaochen Zhu 等 (Cambridge + Sheffield)
- **核心发现**: 纯 vanilla MAD 常常**不如简单多数投票**，尽管计算成本更高
- **两个缺失机制**: (i) 初始观点多样性 (ii) 显式校准的置信度通信
- **两个轻量干预**: 多样性感知初始化 + 置信度调制辩论协议
- **理论证明**: 多样性初始化提高 MAD 成功先验概率；置信度调制更新使辩论系统性地漂移到正确假设
- **实证**: 6 个推理 QA benchmark 上一致优于 vanilla MAD 和多数投票
- **来源**: https://arxiv.org/html/2601.19921v3

### 4.4 HuggingFace Deep Research Survey (Exploding Gradients, 2025年)
- **核心能力定义**: 智能知识发现 + 端到端工作流自动化 + 协作智能增强
- **与 Deep Search 区别**: Deep Search 仅检索，Deep Research 含综合+分析+报告生成
- **架构共性**: 迭代式规划 → 多源检索 → 证据聚合 → 结构化输出
- **来源**: https://huggingface.co/blog/exploding-gradients/deepresearch-survey

---

## 5. 其他主流产品

### 5.1 Grok DeepSearch (xAI)
- **机制**: 迭代 RAG 循环 — 拆分查询为子查询 → 并行搜索 web + X → 跟踪链接 → 内部 scratchpad 总结 → 重复直到 10 步限制或时间阈值
- **一致性检查**: 最多 7 层一致性交叉验证后生成回复
- **DeeperSearch**: 更多迭代，更深入链接遍历，更长综合阶段
- **透明度**: 可切换 "Thoughts" 视图查看中间推理步骤
- **来源**: https://suprmind.ai/hub/grok/grok-features/

### 5.2 Perplexity Deep Research
- **速度**: 最快 2-4 分钟/报告
- **特点**: 每项声明透明引用，支持 5 免费查询/天，Pro 500 查询/天
- **来源**: https://felloai.com/ai-search-deep-research-comparison/

### 5.3 产品对比总结 (PCMag + FelloAI)
| 工具 | 运行时间 | 来源数 | 特点 |
|------|---------|--------|------|
| Perplexity | 2-4 min | 数十到数百 | 最快，引用透明 |
| ChatGPT | 5-30 min | 数百 | 最长报告，结构化 |
| Gemini | 5-15+ min | 数百 | SOTA 基准，Google 生态 |
| Grok | 中等 | 数十 | X 实时数据，7 层验证 |
| Claude | 秒到分钟 | 较少 | 长文档，本地文件 |

---

## 6. 置信度驱动的并行策略

### 6.1 理论依据
- **Multi-Agent Debate 论文 (arxiv 2601.19921)**: "多样性初始化 + 置信度校准" 是使辩论有效的两个关键因素。vanilla MAD 不如简单多数投票。
- **LLM Ensemble 分类法 (arxiv 2502.18036)**: ensemble-before-inference (集成多个模型的输出前处理), ensemble-during-inference (推理过程中集成), ensemble-after-inference (输出后投票/聚合)
- **Gemini pass@8 vs pass@1**: 官方验证多路径并行探索 + 答案验证可显著提升性能

### 6.2 聚合方法
- **多数投票 (Majority Vote)**: 最简单，但 MAD 论文指出 vanilla MAD 下不如辩论
- **置信度加权 (Confidence-Weighted)**: 每个 agent 给出校准置信度，加权聚合
- **辩论共识 (Debate Consensus)**: 多轮交换观点后收敛
- **裁决 (Judgment)**: 独立裁判审查所有论点后判定 (类似 OPC 当前 Stage 3 的 Leader 裁决)

### 6.3 关键论文
- "Debate or Vote: Which Yields Better Decisions in Multi-Agent LLMs?" (Choi et al., 2025) — 辩论 vs 投票对比
- "Label with Confidence: Effective Confidence Calibration and Ensembles in LLM-Powered Classification" (Amazon Science) — 置信度校准
- "PREFER: Prompt Ensemble Learning via Feedback-Reflect-Refine" (AAAI) — 反馈精炼集成

---

## 7. 当前 OPC 反问机制现状

### 7.1 是否多轮反问
**否。当前是单次判断。**

根据 `clarity-counter-prompt.txt`:
- 输入: 用户问题
- 输出: 一次性 JSON — `{"clarity":"clear","requirementDoc":{...}}` 或 `{"clarity":"fuzzy","counterQuestions":["Q1","Q2",...]}`
- 如果是 fuzzy，**一次性生成 2-5 个反问问题**
- 用户回答后 → 调用 `requirement-doc-prompt.txt` 生成 requirementDoc → 进入 Stage 1
- 没有"用户回答后再追问"的循环机制

### 7.2 反问触发条件
- **clear**: 问题含明确背景+目标+范围+交付物
- **fuzzy**: 缺少 2 项以上信息
- **ambiguous**: 有歧义/多解
- fuzzy 和 ambiguous 都触发反问

### 7.3 反问维度
6 维度，每维度含 skip 条件:
1. Background (背景) — skip 条件: 用户已说明
2. Objective (目标) — skip 条件: 用户已说明
3. Scope (范围) — skip 条件: 问题已含明确范围
4. Audience (受众) — skip 条件: 读者已明确
5. Format (交付物格式) — skip 条件: 格式已明确
6. Constraints (约束) — skip 条件: 无特殊约束则只问"是否有时间/预算/地域限制"

### 7.4 是否在调研方案设计阶段反问
**否。反问仅在需求澄清阶段 (Stage 0)。**

根据 SKILL.md 架构:
- Stage 0: 需求澄清 (反问在这里) → 产出 requirementDoc
- Stage 1: SL 框架对抗 (teammate 辩论) → 产出 Issue Tree
- Stage 2: 中间研究 (Workflow 三引擎) → 产出 research-report.md
- Stage 3: RW 结论对抗 (teammate 辩论) → 产出 final-report.md

Stage 1-3 没有反问机制。Stage 1 的 SL Debater 辩论是 agent 间辩论，不是与用户交互。
Stage 2 的 Workflow 是完全自动化的，无用户交互。
调研方案 (SL 框架 / Issue Tree) 在 Stage 1 由 agent 自主生成，不经用户确认。

### 7.5 关键发现
- 当前设计是: **需求澄清 (Stage 0) 有反问，方案设计 (Stage 1) 无反问**
- OpenAI Deep Research 的 Phase 1 反问是**需求澄清 + 研究方案设计混合** (如 "房间景观 vs 位置哪个更重要？" 既是澄清需求也是影响方案)
- 当前 OPC 的 Stage 0 反问是纯需求澄清 (6 维度)，不涉及研究方案设计
- 用户设想的"调研方案设计阶段多轮反问"在现有架构中**不存在**

---

## 8. 完整引用 URL 列表

### 官方文档
- OpenAI Deep Research: https://openai.com/index/introducing-deep-research/
- Gemini Deep Research API: https://ai.google.dev/gemini-api/docs/deep-research
- Gemini Deep Research Blog: https://blog.google/innovation-and-ai/technology/developers-tools/deep-research-agent-gemini-api/
- GPT Researcher GitHub: https://github.com/assafelovic/gpt-researcher
- GPT Researcher Deep Research Docs: https://docs.gptr.dev/docs/gpt-researcher/gptr/deep_research
- Perplexity Deep Research (已失效/重定向): https://www.perplexity.ai/hub/blog/introducing-deep-research-on-perplexity

### 学术论文
- Deep Research Survey (arxiv 2508.12752): https://arxiv.org/abs/2508.12752
- LLM Ensemble Survey (arxiv 2502.18036): https://arxiv.org/abs/2502.18036
- Multi-Agent Debate Confidence (arxiv 2601.19921): https://arxiv.org/html/2601.19921v3
- LLM Ensemble GitHub: https://github.com/junchenzhi/Awesome-LLM-Ensemble

### 分析文章
- PromptLayer How Deep Research Works: https://blog.promptlayer.com/how-deep-research-works/
- HuggingFace Deep Research Survey: https://huggingface.co/blog/exploding-gradients/deepresearch-survey
- GPT Researcher Deep Dive: https://ofeng.org/posts/gpt-researcher-deep-dive/
- PCMag Comparison: https://www.pcmag.com/explainers/chatgpt-gemini-perplexity-grok-deep-research-one-ai-chatbot-best
- FelloAI Comparison: https://felloai.com/ai-search-deep-research-comparison/
- Grok Features: https://suprmind.ai/hub/grok/grok-features/

### OPC 内部文档
- SKILL.md: /home/claude/.claude/skills/opc-deepresearch/SKILL.md
- clarity-counter-prompt.txt: /home/Projecrt/opc-deepresearch/clarity-counter-prompt.txt
- entry-flow-guide.md: /home/Projecrt/opc-deepresearch/entry-flow-guide.md