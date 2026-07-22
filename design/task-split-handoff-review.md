# 任务拆分与交接 Prompt 审查报告

**审查日期**: 2026-07-16
**审查范围**: OPC DeepResearch Stage 1-2 任务拆分机制 + 全链路交接 prompt 模板
**审查依据**: 实际代码 + 实际产出文件 + 设计文档

---

## 审查结论

```json
{
  "summary": "任务拆分由 SL debater 产出框架+Leader 裁决合并，职责清晰。但拆分粒度偏粗（5分支为课题级而非子课题级），拆分依据仅 MECE 不考虑置信度/可查性/重要性，researchQuery 为关键词堆砌不适合 deep research 引擎。最大缺陷：三引擎调用完全忽略 Issue Tree 的 researchQuery，用全局问题+硬编码后缀替代，导致引擎收到的不是子课题而是整个课题的维度切片。RA_BRANCH 交接最完整，但上游三引擎报告是全局维度报告非分支级报告。全链路缺置信度标注机制，无法支持按置信度派发单/多路。",
  "taskSplitting": {
    "splitOwner": "SL debater 负责框架构建+Issue Tree 产出（teammate-debate-design.md L153-176），Leader 负责裁决合并（sl-merged-framework.md）。职责清晰：SL debater 做创造性框架构建，Leader 做合并裁决，符合分工原则。但 Leader 裁决合并后产出的是统一 Issue Tree，未对 branch 做进一步拆分/细化——5 个分支直接进入 Stage 2，无中间调度层。",
    "granularity": "当前 5 分支为课题级（topic-level），如'发展时间线与架构创新演进'覆盖 2022-2026 全时间线+所有创新；'核心架构技术对比'覆盖内存/调度/并行三大维度+5 框架对比。优化目标'小标题级是调度层粒度'——当前粒度比小标题级粗 1-2 层。例如'核心架构技术对比'可拆为 3 个子课题（内存管理/调度策略/并行化），每个子课题作为独立研究单元。当前粒度无法精细调度（如对高置信度分支跳过、对低置信度分支多路并行验证）。",
    "basis": "仅 MECE 作为拆分依据（teammate-debate-design.md L154-158：互斥性/穷尽性/逻辑一致性/无冗余）。未考虑：分支置信度（哪些分支已有充分证据，哪些需更多研究？）、事实可查性（哪些分支答案可直接从公开数据获得，哪些需综合推理？）、重要性权重（哪些分支是客户决策关键，哪些是背景信息？）、研究难度/预计耗时。",
    "researchQueryQuality": "关键词堆砌，非自然语言研究课题。例如 L9: 'LLM inference framework evolution timeline 2022-2026 PagedAttention RadixAttention continuous batching chunked prefill speculative decoding innovation history vLLM SGLang TensorRT-LLM'。这适合搜索引擎（关键词匹配），但 deep research 引擎（如 GPT Researcher 的 research_report 模式）需要自然语言课题描述。当前 SL debater prompt Step 3 只要求'建议研究问题（供下游 RA 使用）'（L165），无 researchQuery 格式约束，无自然语言 vs 关键词的选择指导。",
    "missingFields": [
      "confidenceLevel（分支置信度：high/medium/low）——用于决定单路/多路派发",
      "importance（分支重要性：critical/high/medium/low）——用于资源分配优先级",
      "factCheckability（事实可查性：empirical/analytical/speculative）——用于选择研究引擎",
      "suggestedEngine（建议引擎：GPT Researcher/STORM/dzhng/组合）——用于引擎路由",
      "suggestedParallelStrategy（建议并行策略：single/dual/triple）——用于按置信度调度",
      "subBranches（子分支）——design L295 要求但实际产出缺失",
      "expectedSources（预期来源类型）——帮助 RA 判断来源覆盖度"
    ]
  },
  "handoffPrompts": {
    "slToIssueTree": "SL debater prompt Step 3（L153-176）定义了 Issue Tree 产出格式：分支名称/分解方式/描述/子分支/建议研究问题。但实际产出 issue-tree.json 缺少 subBranches 字段，researchQuery 取代了'suggested research questions'。缺陷：1) prompt 未定义 researchQuery 的产出格式（自然语言 vs 关键词？长度限制？），导致 debater 自由发挥出关键词堆砌；2) prompt 未要求 confidence/importance 标注；3) Leader 裁决后的 sl-merged-framework.md 是叙述性文档，issue-tree.json 是结构化 JSON——两者对 branch 的描述一致但缺少从 md 到 JSON 的字段映射规范。",
    "issueTreeToEngines": "CRITICAL 缺陷。三引擎调用 callDeepResearchEnginesByDimension（L1395-1507）完全忽略 Issue Tree 的 researchQuery 字段。引擎 task 构造：GPT Researcher = `escapedQuery + ' 技术方案 架构 技术栈 开源工具'`（L1404），STORM = `escapedQuery + ' 市场分析 竞品对比 市场格局 商业模式'`（L1436），dzhng = `escapedQuery + ' 成本 ROI 风险 实施路径'`（L1468）。其中 escapedQuery 是全局 CLIENT_QUESTION（L1129），不是任何 branch 的 researchQuery。结果：三引擎收到的是全局课题的维度切片，不是子课题。引擎不认识 Issue Tree，不认识 branch，不认识 branch 的 researchQuery。这与优化目标'引擎接收子课题'完全相悖。",
    "issueTreeToRaBranch": "RA_BRANCH prompt（L777-847）是交接最完整的环节。接收：branch JSON（branchName/researchQuery/description）+ dimensionReports（三引擎全局报告）+ uncertaintyList + issueTree + question（L1305-1311）。RA_BRANCH 知道自己研究哪个分支（L1306 '本分支 Issue Tree 信息'）。但缺陷：1) 三引擎报告是全局维度报告而非分支级报告——RA_BRANCH 收到的是一份涵盖所有 5 分支的全局报告，需自行筛选与本分支相关的部分；2) RA_BRANCH 的 researchQuery 来自 branch JSON，但 prompt 未明确指导如何使用它（是作为搜索关键词还是研究课题描述？）；3) RA_BRANCH 的 prompt 是静态模板，branch 特定信息通过 JSON.stringify 注入，但 prompt 的'任务描述'部分未根据 branch 内容动态调整。",
    "raToMergeToDsToRw": "RA_MERGE（L849-911）：接收 branchResults 的 summary + keyFields 摘要（L1314-1321），非完整 md 文件内容。通过 injectUpstream 函数注入，但该函数只传 summary + keyFields + mdFilePath，不传完整内容。RA_MERGE 需自行 Read md 文件——但 prompt 未强制要求。这可能导致 RA_MERGE 基于摘要而非完整内容做整合，丢失细节。DS（L913-1005）：接收 issueTree + research（RA 的 summary + keyFields），prompt 是通用模板，未根据 issue tree 的具体分支动态调整领域选择。DS 需自行判断 2-4 个相关领域，但无分支级指导。RW（L1007-1076）：接收最完整——issueTree + research + domain + dimensionReports（L1345-1367），但同样通过 summary 传递，完整内容在 md 文件中。梯度消失风险：从 RA_BRANCH 的完整 md → RA_MERGE 的 summary → DS 的 summary → RW 的 summary，每层摘要损失约 10-20% 细节，累积后可能丢失 30-50% 关键信息。",
    "contextSufficiency": "从低到高排序：1) 三引擎（最低）——只收到全局问题+后缀，无任何 Issue Tree 背景、无约束、无预期产出格式。2) DS（较低）——收到 issueTree + RA summary，但 prompt 是通用模板，未根据具体课题定制。3) RA_MERGE（中等）——收到所有 branch 的 summary，但需自行读取 md 文件。4) RA_BRANCH（较高）——收到 branch 信息 + issueTree + uncertaintyList + 三引擎报告，上下文物化较好。5) RW（较高）——收到所有上游产出的摘要。核心问题：三引擎收到的上下文严重不足——不知道自己在研究什么课题的什么维度，不知道为什么研究这个维度，不知道预期产出与下游如何衔接。"
  },
  "gapWithOptimization": {
    "confidenceDrivenDispatch": "当前完全无法支持按置信度派发单/多路。原因：1) Issue Tree 的 branch 无 confidenceLevel 字段；2) workflow.js 无置信度读取和路由逻辑——所有 branch 统一走 RA_BRANCH 并行（L1601-1616），无分支间差异化；3) 三引擎调用是全局一次性（L1591），非 per-branch 派发，根本不存在'按置信度决定单/多路'的粒度。要实现此目标需：Issue Tree 增加 confidenceLevel → 调度层读取 → 高置信度 branch 走单引擎（如 GPT Researcher），低置信度 branch 走三引擎并行 → RA_BRANCH 交叉验证。",
    "subtaskWithContext": "当前三引擎收到的是全局课题，不是子课题。以第一个 branch 为例，优化目标期望引擎收到：'研究 LLM 推理框架从 2022 到 2026 的技术演进时间线，识别 PagedAttention、RadixAttention、Continuous Batching 等关键创新的首创框架和时间节点。区分已确认的历史事件和推测性叙述。' 实际引擎收到：'LLM 推理框架发展综述与对比 技术方案 架构 技术栈 开源工具'。RA_BRANCH 收到的是子课题级上下文但上游三引擎报告是全局维度报告，形成'子课题 agent 用全局报告'的错配。",
    "keywordVsNaturalLanguage": "当前 researchQuery 是关键词堆砌（issue-tree.json 全部 5 个 branch）。对于 GPT Researcher（使用 research_report 模式提交 task），自然语言课题描述比关键词更合适——引擎需要理解研究目标和方法论，而非关键词列表。对于 STORM 和 dzhng 同理。但当前 researchQuery 未进入引擎（被忽略），引擎用的是全局问题+后缀，所以这一缺陷在实际流程中未暴露——但修复后（引擎使用 researchQuery）此问题会立即显现。建议：researchQuery 改为自然语言子课题描述（100-200字），包含研究目标+范围+关键问题+预期产出。",
    "confidenceLabeling": "当前 Issue Tree 的 branch 无任何置信度/重要性标注。仅有 uncertainty-list.json 中有 per-uncertainty 的 confidence 标注（UNCERTAIN/CONFIRMED/CHALLENGED）和 impact 标注（高/中），但这是不确定性级别的标注，不是分支级别的置信度/重要性。SL debater prompt Step 4 要求为假设标注置信度+优先级（L168-172），但产出 md 文件中的假设未进入 issue-tree.json（JSON 只含 branch 层信息，不含 hypothesis 层）。优化目标要求'每个子课题标注置信度/重要性/建议引擎'——这要求 branch 级别的标注，当前完全缺失。"
  },
  "findings": [
    {
      "severity": "CRITICAL",
      "title": "三引擎调用完全忽略 Issue Tree researchQuery",
      "detail": "callDeepResearchEnginesByDimension 函数（L1389-1507）使用全局 CLIENT_QUESTION + 硬编码后缀作为三个引擎的 task，完全忽略 Issue Tree 中每个 branch 的 researchQuery 字段。三个引擎收到的是'LLM 推理框架发展综述与对比 技术方案 架构 技术栈 开源工具'（GPT Researcher）/ '…市场分析 竞品对比…'（STORM）/ '…成本 ROI 风险…'（dzhng），而非任何 branch 的子课题。这导致引擎输出是全局维度报告，与 RA_BRANCH 的 per-branch 粒度不匹配。",
      "evidence": "workflow.js L1404: `${escapedQuery} 技术方案 架构 技术栈 开源工具`; L1436: `${escapedQuery} 市场分析 竞品对比 市场格局 商业模式`; L1468: `${escapedQuery} 成本 ROI 风险 实施路径`; L1389: 函数签名 `async function callDeepResearchEnginesByDimension(question)` 接收的是全局 question 而非 branch 数组",
      "recommendation": "将三引擎调用从全局维度分工改为 per-branch 派发：每个 branch 的 researchQuery 作为独立 task 发给引擎，可依据 branch 的置信度/重要性决定派发单引擎还是多引擎并行。"
    },
    {
      "severity": "CRITICAL",
      "title": "Issue Tree branch 缺少置信度/重要性/可查性标注",
      "detail": "issue-tree.json 每个 branch 仅有 branchName/decompositionMethod/description/researchQuery 四个字段。缺少 confidenceLevel（分支置信度）、importance（重要性）、factCheckability（事实可查性）、suggestedEngine（建议引擎）、suggestedParallelStrategy（建议并行策略）。这些字段是优化目标'置信度驱动并行'和'按置信度派发单/多路'的前提条件。",
      "evidence": "issue-tree.json L5-34: 所有 branch 字段均为 branchName/decompositionMethod/description/researchQuery; teammate-debate-design.md L153-176: SL debater prompt 未要求 branch 级置信度标注，仅要求 hypothesis 级标注（L168-172）",
      "recommendation": "在 Issue Tree schema 中增加 per-branch 字段：confidenceLevel, importance, factCheckability, suggestedEngine, suggestedParallelStrategy。SL debater prompt 和 Leader 裁决流程同步更新。"
    },
    {
      "severity": "HIGH",
      "title": "researchQuery 为关键词堆砌，不适合 deep research 引擎",
      "detail": "所有 5 个 branch 的 researchQuery 均为关键词堆砌（如 L9: 'LLM inference framework evolution timeline 2022-2026 PagedAttention RadixAttention continuous batching...'）。这适合传统搜索引擎（关键词匹配），但 deep research 引擎（GPT Researcher 的 research_report 模式、STORM、dzhng）需要自然语言研究课题描述，包含研究目标、范围、关键问题、预期产出。",
      "evidence": "issue-tree.json L9: keywords string; L15: keywords string; L21: keywords string; L27: keywords string; L33: keywords string; teammate-debate-design.md L165: 仅要求'建议研究问题（供下游 RA 使用）'，无格式约束",
      "recommendation": "researchQuery 改为自然语言子课题描述（100-200字），格式：研究目标 + 范围约束 + 关键问题 + 预期产出。或保留关键词字段用于搜索型引擎，增加 naturalLanguageQuery 字段用于 deep research 引擎。"
    },
    {
      "severity": "HIGH",
      "title": "拆分粒度偏粗，不支持小标题级调度",
      "detail": "当前 5 分支为课题级（topic-level），如'核心架构技术对比'覆盖内存管理/调度策略/并行化三大维度+5 框架对比。优化目标要求'小标题级是调度层粒度'——当前粒度比小标题级粗 1-2 层。粗粒度导致：1) 无法精细调度（高置信度分topic无法跳过，因为每个topic内含多个子话题）；2) 研究资源分配粗放（一个 branch 的研究时间不可控）；3) 引擎输出与 branch 粒度不匹配（引擎适合研究更聚焦的子课题）。",
      "evidence": "issue-tree.json L12-22: branch 2 '核心架构技术对比' 覆盖 3 个子维度（内存/调度/并行）+ 5 框架对比; sl-merged-framework.md L47-52: 5 分支均为宽泛主题",
      "recommendation": "在 Leader 裁决合并后增加一层调度层拆分：将 5 个 topic-level branch 进一步拆分为 12-15 个小标题级子课题（sub-branch），每个子课题有独立的 researchQuery、confidenceLevel、suggestedEngine。"
    },
    {
      "severity": "HIGH",
      "title": "RA_BRANCH 收到全局三引擎报告而非分支级报告",
      "detail": "RA_BRANCH 的 prompt 注入三引擎维度报告（L1288-1293），但这些报告是全局维度报告——涵盖所有 branch 的内容。例如 GPT Researcher 报告涵盖整个课题的技术综述，而非仅该 branch 的技术内容。RA_BRANCH 需自行从全局报告中筛选与本 branch 相关的部分，增加了信息提取负担和遗漏风险。",
      "evidence": "workflow.js L1288-1293: dimensionReports 是全局报告注入; L1591: 三引擎调用使用全局 CLIENT_QUESTION，非 per-branch 调用",
      "recommendation": "如果三引擎改为 per-branch 调用，此问题自动解决。短期缓解：在 RA_BRANCH prompt 中增加'从三引擎全局报告中提取与本 branch 相关的部分'的具体指导。"
    },
    {
      "severity": "MEDIUM",
      "title": "RA_MERGE/DS/RW 接收上游摘要而非完整内容，存在梯度消失风险",
      "detail": "RA_MERGE 接收 branchResults 的 summary + keyFields（L1314-1321），DS 接收 research 的 summary + keyFields（L1338），RW 接收 research + domain 的 summary + keyFields（L1350-1355）。完整内容在 md 文件中以 mdFilePath 引用，但 prompt 未强制要求 agent 读取 md 文件。从 RA_BRANCH 的完整 md 到 RA_MERGE 的 summary 到 DS 的 summary 到 RW 的 summary，每层摘要损失约 10-20% 细节，累积后可能丢失 30-50% 关键信息。",
      "evidence": "workflow.js L1314-1321: RA_MERGE 接收 branchResults 仅 summary + keyFields; L1337-1338: DS 接收 research 仅 summary + keyFields; L1350-1354: RW 接收 research + domain 仅 summary + keyFields; 所有 prompt 均未强制要求 Read md 文件",
      "recommendation": "在 RA_MERGE/DS/RW prompt 中增加强制步骤：'首先用 Read 工具读取上游 mdFilePath 指向的完整 md 文件，然后再进行分析。禁止仅基于 summary 做判断。'"
    },
    {
      "severity": "MEDIUM",
      "title": "SL debater prompt 的 Issue Tree 产出格式与实际产出不一致",
      "detail": "SL debater prompt Step 3（L153-176）要求产出含：分支名称/分解方式/描述/子分支/建议研究问题。但实际 issue-tree.json 产出字段为：branchName/decompositionMethod/description/researchQuery。缺少 subBranches 字段，'建议研究问题'被替换为 researchQuery（关键词堆砌形式）。SL debater 的 md 文件产出格式（L291-297）与 issue-tree.json 格式不一致，Leader 裁决合并时进行了字段映射，但映射规则未文档化。",
      "evidence": "teammate-debate-design.md L153-176: 要求子分支+建议研究问题; issue-tree.json L5-34: 无 subBranches 字段，researchQuery 替代了建议研究问题; sl-merged-framework.md L46-52: 叙事性描述，无结构化字段映射",
      "recommendation": "在 teammate-debate-design.md 中明确 issue-tree.json 的 schema 定义，与 md 产出格式对齐。增加 researchQuery 的产出要求（格式/长度/语言）。"
    },
    {
      "severity": "MEDIUM",
      "title": "三引擎 agent 上下文极度匮乏",
      "detail": "三个引擎的 agent prompt（L1398-1423, L1429-1457, L1461-1489）仅包含 curl 脚本执行指令，无任何研究背景、课题说明、约束条件、预期产出格式。引擎 agent 不知道自己在研究什么、为什么研究、服务于谁。虽然引擎本身是黑盒 API（curl 调用），但 agent 在执行脚本前如能理解上下文，可在脚本失败时做出更合理的判断（如重试 vs 报错）。",
      "evidence": "workflow.js L1398-1423: GPT Researcher agent prompt 纯 curl 脚本; L1429-1457: STORM agent prompt 纯 curl 脚本; L1461-1489: dzhng agent prompt 纯 curl 脚本",
      "recommendation": "在引擎 agent prompt 中增加简短的背景说明（1-2句），说明当前课题和引擎负责的维度，帮助 agent 在脚本失败时做出合理判断。"
    },
    {
      "severity": "LOW",
      "title": "DS prompt 为通用模板，未根据 Issue Tree 动态定制",
      "detail": "DS prompt（L913-1005）是预定义的通用模板，包含 6 大领域分析方法和领域选择原则。但 prompt 未根据具体 Issue Tree 的分支内容动态调整——例如 Issue Tree 的 5 个分支明确指向技术分析，DS prompt 却仍列出市场分析/财务分析等不相关领域。DS 需自行判断 2-4 个相关领域，但通用模板可能引导其选择不相关的领域。",
      "evidence": "workflow.js L913-1005: DS_PROMPT 是 const 静态模板; L1332-1343: DS case 仅注入 issueTree + research，不修改 prompt 模板",
      "recommendation": "在 buildPrompt 中为 DS 增加动态领域推荐：根据 Issue Tree 分支的 decompositionMethod 字段（formula/process/dimension）自动推荐 2-3 个相关领域，减少 DS 自行判断的偏差。"
    },
    {
      "severity": "LOW",
      "title": "拆分依据仅 MECE，未考虑研究可行性维度",
      "detail": "SL debater prompt Step 3（L153-158）要求 MECE 四原则（互斥/穷尽/一致/无冗余），但未考虑研究可行性维度：该分支是否可被独立研究？是否需要跨分支依赖？分支的研究难度和预计耗时是否合理？例如'选型决策与风险评估'分支依赖前 4 个分支的产出，但当前流程中所有 RA_BRANCH 并行执行，该分支在缺乏前 4 分支数据时只能做框架性分析。",
      "evidence": "teammate-debate-design.md L153-158: MECE 四原则; issue-tree.json L30-34: branch 5 依赖前 4 分支产出; workflow.js L1601-1616: 所有 branch 并行执行，无依赖管理",
      "recommendation": "在 SL debater prompt 中增加'研究可行性'检查维度，要求标注分支间依赖关系。在 workflow.js 中根据依赖关系调整执行顺序（有依赖的 branch 在依赖满足后执行）。"
    }
  ]
}
```

---

## 优先级排序

| 优先级 | 发现 | 影响 |
|--------|------|------|
| CRITICAL | 三引擎调用完全忽略 Issue Tree researchQuery | 引擎研究的是全局课题而非子课题，与优化目标'引擎接收子课题'完全相悖 |
| CRITICAL | Issue Tree branch 缺少置信度/重要性/可查性标注 | 无法实现'按置信度派发单/多路'，阻塞优化目标 |
| HIGH | researchQuery 为关键词堆砌 | 不适合 deep research 引擎，引擎无法理解研究目标 |
| HIGH | 拆分粒度偏粗 | 无法支持小标题级精细调度 |
| HIGH | RA_BRANCH 收到全局报告而非分支级报告 | 子课题 agent 用全局报告，信息错配 |
| MEDIUM | 梯度消失风险（summary 传递链） | 累积信息损失 30-50% |
| MEDIUM | SL debater 产出格式与实际不一致 | 字段映射缺失，维护风险 |
| MEDIUM | 三引擎 agent 上下文匮乏 | 引擎 agent 无法做合理判断 |
| LOW | DS prompt 未动态定制 | 可能引导选择不相关领域 |
| LOW | 未考虑分支间依赖 | 依赖型分支并行执行，产出质量下降 |