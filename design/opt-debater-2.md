---
agent: opt-debater-2
perspective: 方法论视角（检索质量最大化、多源覆盖、提示词工程最佳实践、信息完整性）
phase: Phase 2 - 辩论回应与修订
round: 2
createdAt: 2026-07-16T00:00:00Z
revisions: |
  Round 2 修订（基于 opt-debater-1 和 opt-debater-3 的质疑）：
  1. [ADOPTED] RETRIEVER env 动态修改方案不可行 → 改为全局 RETRIEVER 配置（§2.1a 修订）
  2. [REBUTTED] retrievalDirections 过度复杂 → 复杂度是必要的，且做了轻量化设计（§1.2 回应）
  3. [PARTIALLY ADOPTED] dzhng depth=4/breadth=6 超时风险 → 新增成本分析，基线调整为 depth=3/breadth=4（§2.3 修订）
  4. [PARTIALLY ADOPTED] minSourcesPerType 强制配额浪费 → 增加豁免机制（§3.2b 修订）
---

# OPC Deep Research 流程优化方案 — 方法论视角

## Summary

本方案从方法论视角出发，聚焦检索质量最大化、多源覆盖、提示词工程最佳实践三大核心原则，设计三个层面的优化。

**核心诊断**：当前流程的根源问题是 Issue Tree 的 `researchQuery` 字段过于单薄——仅一个字符串，无法承载多源检索方向的语义，导致下游 Stage 2 所有引擎调用和 RA_BRANCH 研究均"盲打"：GPT Researcher 只用 web 检索、STORM 参数缺失、dzhng 深度不足、RA_BRANCH 无学术优先策略。解决思路是**从 Issue Tree 源头注入多源检索方向，让每个下游节点都有明确的检索策略指南**。

**三层优化路线**：
1. Stage 1 Issue Tree 增加 `retrievalDirections` 结构化字段，为每个分支产出 4 类检索方向（论文/官网/论坛/社交）+ 定制化 researchQuery 变体
2. Stage 2 引擎调用从"参数硬编码 + 后缀拼接"改为"基于分支性质动态选择参数 + 引擎专用 query 生成"，GPT Researcher 通过 RETRIEVER env 按分支类型启用学术检索
3. RA_BRANCH 从假设验证单模式扩展到多源分层检索，引入"学术优先"搜索策略和来源类型配额制

**预期效果**：检索来源多样性提升 3-5 倍（从纯 web 到 web+学术+社交+官网），学术论文覆盖从 0 到至少 2 篇/分支，未覆盖域减少 50%+。

---

## 详细方案

### 一、Stage 1 Issue Tree 检索方向拆解

#### 1.1 问题诊断

当前 Issue Tree 结构（从 workflow.js L1551 可见）：
```javascript
branches = ISSUE_TREE.branches || ISSUE_TREE.issueTree
// 每个分支仅需 branchName + researchQuery
```

`researchQuery` 是单一字符串，无法表达"这个分支需要从哪里找信息"——这是方法论上最严重的缺陷。检索方向信息的缺失，导致下游所有节点（三引擎调用、RA_BRANCH）只能基于一个通用 query 盲打。

#### 1.2 优化方案：Issue Tree 增加 `retrievalDirections` 字段

**改什么**：Stage 1 SL 框架对抗产出 Issue Tree 时，每个分支增加 `retrievalDirections` 结构化字段。

**为什么**：方法论最佳实践要求"先确定去哪找，再决定怎么找"。多源检索（论文/官网/论坛/社交）方向应当作为 Issue Tree 的一等公民，而非留给下游 agent 自行推断。这符合提示词工程核心原则：**上游提供结构化上下文，下游执行精准检索**。

**怎么改**：Stage 1 SL Debater prompt 中增加检索方向拆解要求，Issue Tree 每个分支增加：

```json
{
  "branchName": "技术可行性",
  "researchQuery": "Kubernetes 边缘计算技术可行性",
  "retrievalDirections": {
    "academic": {
      "enabled": true,
      "queries": [
        "Kubernetes edge computing architecture survey",
        "edge computing resource optimization Kubernetes"
      ],
      "sources": ["arxiv", "semantic_scholar", "openalex"],
      "rationale": "技术可行性分支需要学术论文验证架构方案"
    },
    "officialDocs": {
      "enabled": true,
      "queries": ["Kubernetes edge documentation architecture", "K3s KubeEdge official docs"],
      "sources": ["kubernetes.io", "k3s.io", "kubeedge.io"],
      "rationale": "官方文档提供权威技术参数和限制"
    },
    "industryReports": {
      "enabled": true,
      "queries": ["edge computing market report 2025 2026", "edge kubernetes adoption enterprise"],
      "sources": ["gartner.com", "forrester.com", "cncf.io"],
      "rationale": "行业报告提供采用率数据和趋势"
    },
    "socialDiscussion": {
      "enabled": true,
      "queries": ["Kubernetes edge production experience site:reddit.com", "K3s production issues site:stackoverflow.com"],
      "sources": ["reddit.com", "stackoverflow.com", "hackernews.com"],
      "rationale": "社区讨论提供实际使用经验和痛点"
    }
  },
  "sourcePriority": ["academic", "officialDocs", "industryReports", "socialDiscussion"],
  "minSourcesPerType": {"academic": 2, "officialDocs": 1, "industryReports": 1, "socialDiscussion": 1}
}
```

**对检索质量的影响**：
- 每个分支明确知悉应该从哪些源类型获取信息，消除"只用 web 搜索"的盲区
- `sourcePriority` 告知下游 agent 该分支的源优先级（市场分析分支可能 industryReports 优先于 academic）
- `minSourcesPerType` 设定最低覆盖标准，防止检索偏科
- 预估：检索来源多样性从当前 1-2 类提升到 4 类，覆盖率提升 3-5 倍

#### 1.3 researchQuery 字段增强：按引擎定制查询变体

**改什么**：`researchQuery` 从单一字符串扩展为包含引擎专用变体的结构。

**为什么**：三引擎定位不同（GPT Researcher 偏综述、STORM 偏多视角百科、dzhng 偏递归深挖），单一 query 无法充分发挥各引擎优势。提示词工程最佳实践要求"针对不同模型/引擎使用不同的 query 策略"。

**怎么改**：Issue Tree 分支增加 `engineQueries` 字段：

```json
{
  "engineQueries": {
    "gptResearcher": {
      "baseQuery": "Kubernetes edge computing architecture technical stack comparative analysis",
      "tone": "Analytical",
      "retrieverHint": "academic+web"  // 指示 Stage 2 应启用学术检索
    },
    "storm": {
      "baseQuery": "Kubernetes in edge computing: technology landscape and adoption trends",
      "perspectiveHints": ["enterprise adopters", "open source community", "cloud providers"]
    },
    "dzhng": {
      "baseQuery": "What are the key technical challenges and solutions for running Kubernetes at the edge?",
      "subQuestions": [
        "How does K3s compare to KubeEdge for resource-constrained environments?",
        "What are the failure modes of edge Kubernetes clusters?"
      ]
    }
  }
}
```

**对检索质量的影响**：
- GPT Researcher 获得 Analytical tone + 学术检索提示，产出更深入的技术分析而非泛泛综述
- STORM 获得 perspectiveHints 引导多视角提问，输出更结构化的百科式分析
- dzhng 获得具体子问题拆分，递归深挖更有方向性
- 消除硬编码后缀（"技术方案 架构 技术栈 开源工具"），改为语义匹配的查询

---

### 二、Stage 2 三引擎调用提示词丰富化

#### 2.1 GPT Researcher：学术检索 + 深度模式 + 动态参数

**改什么**：workflow.js L1404 的硬编码 curl 调用改为基于 Issue Tree 分支性质的动态参数构造。

**为什么**：
- GPT Researcher 内置 20+ 检索器含 arxiv/semantic_scholar/openalex，但当前 `report_source="web"` 从未启用学术检索
- `report_type="research_report"` 未使用 `deep` 模式进行递归树状探索
- `tone="Objective"` 对所有分支一视同仁，无法匹配分支性质
- 硬编码后缀破坏了 GPT Researcher 的 query 规划逻辑

**怎么改**：

**(a) 启用学术检索**：通过 RETRIEVER 环境变量，在 GPT Researcher 服务启动时全局配置

**重要修订（Round 2，Adopted）**：初稿方案建议在 curl 子进程中通过 `export RETRIEVER=...` 实现 per-branch 学术检索切换。经 opt-debater-1 和 opt-debater-3 指出，GPT Researcher 的 RETRIEVER 在服务启动时由 `os.environ.get("RETRIEVER")` 读取一次并初始化检索器实例，curl 子进程的环境变量修改无法影响已运行的服务进程。**此方案技术上不可行，已放弃。**

**修订后方案**：采用全局 RETRIEVER 配置，在 GPT Researcher 服务启动时设置：

```bash
# GPT Researcher 服务启动配置（一次性变更）
RETRIEVER=tavily,arxiv,semantic_scholar  # web+学术混合，全局生效
```

**为什么全局配置可行**：
- GPT Researcher 的 LLM 处理层会根据 task query 过滤和整合搜索结果——即使 arxiv 返回了与市场分析分支不相关的论文，LLM 在生成报告时会基于 task 语义过滤掉无关内容
- arxiv/semantic_scholar 的检索结果仅在 task query 触发相关关键词时才会被纳入报告，噪声影响有限
- 成本增加约 20-40%（opt-debater-3 的估算），在可接受范围内
- 这比运行多个 GPT Researcher 实例（不同端口+不同 RETRIEVER）更简单可靠

**替代方案（如果全局 RETRIEVER 的噪声问题被证实显著）**：
- 运行两个 GPT Researcher 实例：端口 8001（RETRIEVER=tavily，用于市场/商业分支）和端口 8002（RETRIEVER=tavily,arxiv,semantic_scholar，用于技术/学术分支）
- 在 workflow.js 中根据分支类型选择不同的端口

**(b) 动态选择 report_type 和 tone**：

| 分支性质 | report_type | tone | 理由 |
|---------|-------------|------|------|
| 技术方案/架构选型 | deep | Analytical | 需要递归深挖技术细节，分析性语气 |
| 市场分析/竞品 | research_report | Comparative | 需要对比分析，比较性语气 |
| 综述/科普 | deep | Objective | 深度广度优先，客观语气 |
| 风险评估 | research_report | Critical | 需要批判性分析 |
| 趋势预测 | deep | Analytical | 需要深度探索趋势信号 |

**(c) 消除硬编码 task 后缀**：从 `"${escapedQuery} 技术方案 架构 技术栈 开源工具"` 改为使用 Issue Tree 的 `engineQueries.gptResearcher.baseQuery`，若无则使用 `researchQuery`。

**对检索质量的影响**：
- 学术类分支获得 arxiv/semantic_scholar 论文检索，填补当前零学术覆盖的空白（CONFIRMED：当前所有分支均无学术来源）
- deep 模式启用递归树状探索，报告深度从当前的单层综述提升到 2-3 层递归挖掘
- 匹配分支性质的 tone 提升报告可用性

#### 2.2 STORM：多参数利用 + 多视角引导

**改什么**：workflow.js L1436 的 STORM 调用增加 `tone`、`max_sections`、`depth` 参数。

**为什么**：
- STORM 的核心优势是 Perspective-Guided 多视角提问，但当前调用未传递任何相关参数
- 官方 API 支持 tone/max_sections/depth，全未使用
- 百科式长文定位适合某些分支但不适合所有分支

**怎么改**：

```bash
# 技术类分支：强调深度和多视角
curl -d '{
  "task": "<Issue Tree engineQueries.storm.baseQuery>",
  "report_type": "research_report",
  "tone": "Analytical",
  "max_sections": 8,
  "depth": "deep",
  "model": "deepseek-v4-pro",
  "max_tokens": 16384
}'

# 市场类分支：强调多视角和对比
curl -d '{
  "task": "<Issue Tree engineQueries.storm.baseQuery>",
  "report_type": "research_report",
  "tone": "Comparative",
  "max_sections": 10,
  "depth": "deep",
  "model": "deepseek-v4-pro",
  "max_tokens": 16384
}'
```

**参数选择逻辑**：
- `tone`：根据分支性质选择（Analytical/Comparative/Objective）
- `max_sections`：技术类 6-8，市场类 8-10，综述类 10-12
- `depth`：技术类/综述类使用 `deep`，快速扫描类使用 `standard`
- task 使用 Issue Tree 的 `engineQueries.storm.baseQuery`，消除硬编码后缀

**对检索质量的影响**：
- `depth: deep` 启用 STORM 的深度模式，generate_initial_outline + generate_sections 更完整
- `max_sections` 控制报告粒度，避免过短或过长
- 匹配分支性质的 tone 提升可读性和分析深度

#### 2.3 dzhng：提升深度/广度 + 定制查询

**改什么**：workflow.js L1468 的 `depth=2, breadth=2` 提升到官方推荐范围的中位值。

**为什么**：
- 官方推荐 breadth: 3-10, depth: 1-5，当前 depth=2, breadth=2 在最低端
- 递归机制 `newBreadth = ceil(breadth/2)` 意味 depth=2, breadth=2 只剩 2 个根查询 + 1 个二级查询，覆盖极薄
- 硬编码后缀 "成本 ROI 风险 实施路径" 干扰 dzhng 的自动 follow-up question 生成

**重要修订（Round 2，Partially Adopted）**：初稿方案建议 depth=4, breadth=6。经 opt-debater-1 和 opt-debater-3 指出超时风险和成本问题，现调整为基线 depth=3, breadth=4（官方推荐范围中位），depth=4, breadth=6 作为深度研究分支的优化目标。

**成本分析（新增）**：

| 参数 | 递归树节点数 | SERP 查询数 | 预估耗时 | 预估 token 消耗 |
|------|-------------|------------|---------|---------------|
| depth=2, breadth=2 (当前) | 3 | 3 | ~30-60s | ~15K-30K |
| depth=3, breadth=4 (修订基线) | 7 | 7 | ~60-120s | ~35K-70K |
| depth=4, breadth=6 (深度目标) | 12 | 12 | ~120-240s | ~60K-120K |

递归树计算（depth=3, breadth=4）：
- Level 0: 4 queries
- Level 1: newBreadth=ceil(4/2)=2, newDepth=2 → 2 queries
- Level 2: newBreadth=ceil(2/2)=1, newDepth=1 → 1 query
- Level 3: newBreadth=ceil(1/2)=1, newDepth=0 → 停止
- 总计: 7 个 SERP 查询

与 10x 增长主张的对比：当前 3 查询 → 修订基线 7 查询 = 2.3x 增长（非 10x）。10x 的估算来自 depth=4, breadth=6 的 12 查询 vs 3 查询 = 4x，但深度目标仅用于高价值分支。加上 LLM 处理（生成 follow-up questions + 提取 learnings），实际 token 消耗增长约 2-3x，而非 10x。

**怎么改**：

```bash
# 基线（所有分支）
curl -d '{
  "query": "<Issue Tree engineQueries.dzhng.baseQuery>",
  "depth": 3,
  "breadth": 4
}' --max-time 600

# 深度研究分支（技术选型/风险评估等）
curl -d '{
  "query": "<Issue Tree engineQueries.dzhng.baseQuery>",
  "depth": 4,
  "breadth": 6
}' --max-time 600
```

**参数选择逻辑**：
- 基线（所有分支）：depth=3, breadth=4（官方推荐范围中位）
- 技术深度/风险评估分支：depth=4, breadth=6（高价值深度研究）
- 市场扫描/综述分支：depth=2, breadth=6（广度优先，浅递归）
- query 使用 Issue Tree 的 `engineQueries.dzhng.baseQuery`，消除硬编码后缀
- 所有调用 --max-time 提升至 600（10 分钟），当前 300s 不足

**对检索质量的影响**：
- depth=3, breadth=4（基线）时，搜索覆盖量从当前 ~3 个查询扩展到 ~7 个查询，覆盖量提升 2.3x
- depth=4, breadth=6（深度目标）时，覆盖量提升至 ~12 个查询，约 4x
- 消除硬编码后缀后，dzhng 的自动 follow-up question 生成更聚焦于实际课题

---

### 三、RA_BRANCH 多源分层检索

#### 3.1 问题诊断

当前 RA_BRANCH prompt（L777-847）已包含多源搜索（search-gateway + GPT Researcher + agent-reach），但存在以下方法论缺陷：

1. **无来源类型优先级**：搜索策略未区分"先搜什么、后搜什么"，所有源类型平等对待
2. **无学术优先策略**：论文检索未被显式要求，仅靠 agent 自行判断是否搜学术来源
3. **无来源类型配额**：未要求每个分支至少覆盖多少篇论文、多少官方文档
4. **来源评级与源类型割裂**：A/B/C/D 评级仅按域名，未考虑源类型（学术论文天然 A 级但可能被域名规则误判为 C 级）

#### 3.2 优化方案

**改什么**：RA_BRANCH prompt 增加"多源分层检索策略"章节，强化来源类型意识和学术优先原则。

**为什么**：方法论要求检索策略应遵循"证据金字塔"——学术论文（被同行评审）处于顶层，其次是官方文档和行业报告，社交媒体讨论处于底层。当前 RA_BRANCH 将所有来源类型混合搜索，未建立分层意识。

**怎么改**：

**(a) 增加"多源分层检索策略"章节**（插入到 RA_BRANCH_PROMPT 的"核心能力"部分）：

```
### 多源分层检索策略（强制）

按以下顺序分层搜索，确保信息金字塔完整：

**Layer 0: 学术论文（最高优先级）**
- 对技术/科学类分支，优先搜索 arxiv、semantic_scholar、Google Scholar
- 使用 search-gateway web_search 时添加 site:arxiv.org 或 site:scholar.google.com
- 每个技术分支至少覆盖 2 篇学术论文（2024-2026 年优先）
- 论文评级规则：顶会/顶刊 → A，一般期刊/会议 → B，预印本未经同行评审 → C

**Layer 1: 官方文档与一手来源**
- 搜索相关技术/产品的官方文档、白皮书、RFC
- 使用 site: 限定符定向搜索官方域（如 site:kubernetes.io）
- 评级规则：官方文档 → A，官方博客 → B

**Layer 2: 行业报告与权威二手来源**
- 搜索 Gartner/Forrester/IDC/CNCF 等行业报告
- 评级规则：知名咨询机构 → B，一般行业媒体 → C

**Layer 3: 社区讨论与实践经验**
- 搜索 Reddit/HackerNews/StackOverflow/GitHub Issues
- 评级规则：高赞/高星 → C，一般讨论 → D

**Layer 4: 社交原声与用户反馈**
- 使用 agent-reach HTTP API 获取消费者/KOL 视角
- 评级规则：KOL/行业专家 → C，普通用户 → D
```

**重要修订（Round 2，Partially Adopted）**：经 opt-debater-3 指出，强制配额可能导致 agent 为了凑数而降低来源质量（如"纯市场分析"分支强制搜索学术论文产生不相关结果）。增加豁免机制：

**(b) 增加"来源类型配额"（插入到 RA_BRANCH_PROMPT 的"验证标准"部分）：**

```
### 来源类型配额（强制，含豁免机制）

每个分支的假设-来源评级表必须满足以下最低配额：
- 学术论文（Layer 0）: ≥ 2 篇（技术/科学类分支），≥ 0 篇（纯市场/商业类分支）
- 官方文档（Layer 1）: ≥ 1 条
- 行业报告（Layer 2）: ≥ 1 条
- 社区讨论（Layer 3）: ≥ 2 条

**豁免条件**（满足任一条，该来源类型配额自动降为 0）：
1. 该分支的 retrievalDirections 中对应源类型 enabled=false
2. 该分支的 sourcePriority 中不含该源类型
3. 搜索 3 次以上仍未找到相关来源（需在 uncoveredAreas 中记录搜索关键词和尝试次数）
4. 该分支性质明确不需要该类型（由 agent 在 findings 中注明理由，如"纯市场分析分支不需要学术论文——市场份额数据来自行业报告和公司财报，学术论文不会覆盖此主题"）

**豁免判定**：agent 自行判定豁免是否合理，并在产出中标注豁免理由。RA_MERGE 在整合时审核豁免合理性，不合理豁免标记为"来源覆盖不足"。
```

**(c) 强化"来源评级与源类型关联"：**

```
### 来源评级增强规则

在原有域名评级基础上，增加源类型调整：
- 学术论文：经同行评审的期刊/会议论文 → A 级（覆盖域名规则），预印本（arXiv 未发表）→ B 级
- 官方文档：项目官方 .md/.rst 文档 → A 级，官方博客 → B 级
- 行业报告：Gartner/Forrester/McKinsey → A 级，一般咨询公司 → B 级
- 冲突裁决：当两个来源结论冲突时，优先采信源类型层级更高的来源（论文 > 官方文档 > 行业报告 > 社区讨论）
```

**(d) 增加"学术优先搜索策略"：**

```
### 学术优先搜索策略（技术/科学类分支强制）

对于技术/科学类分支（由 retrievalDirections.academic.enabled=true 判断），执行以下优先搜索：
1. 先搜索学术来源（arxiv, semantic_scholar, Google Scholar）
2. 获取论文后，再搜索 web 补充实践视角
3. 交叉验证：论文结论 vs 社区实践结论，标注差异

搜索关键词构造规则：
- 学术搜索用英文关键词（学术文献以英文为主）
- web 搜索用中英文双语关键词（覆盖中文技术社区）
- 学术搜索优先使用精确术语（如 "service mesh" 而非 "微服务网络"）
```

**(e) RA_BRANCH prompt 中注入 Issue Tree 的 retrievalDirections：**

当前 RA_BRANCH prompt 已注入 branch 信息（L1306: `JSON.stringify(context.branch, null, 2)`），但未显式提取 retrievalDirections。修改 buildPrompt 的 RA_BRANCH case，增加：

```javascript
// 在 contextBlock 中增加检索方向信息
const retrievalBlock = context.branch && context.branch.retrievalDirections
  ? '\n\n## 本分支多源检索方向\n' + JSON.stringify(context.branch.retrievalDirections, null, 2) +
    '\n\n**关键指示**：请严格按照上述检索方向的 sourcePriority 顺序执行分层搜索，优先搜索 ' +
    (context.branch.retrievalDirections.sourcePriority || ['academic']).join(' > ') +
    '。学术优先搜索策略适用于技术/科学类分支。'
  : ''
```

**对检索质量的影响**：
- 学术优先策略确保技术分支从论文层面验证假设，而非仅依赖 web 文章
- 来源类型配额防止"全 web 搜索"的倾向，强制多源覆盖
- 分层检索策略让 agent 知道"先搜什么"，避免随机搜索导致的遗漏
- 评级增强规则确保论文的天然权威性不被域名规则误判

---

### 四、检索质量影响评估

#### 4.1 量化预估

| 指标 | 优化前 | 优化后（预估） | 提升幅度 |
|------|--------|---------------|---------|
| 每分支来源类型数 | 1-2（web+可能社交） | 4（论文+官网+行业+社交） | 2-4x |
| 学术论文覆盖 | 0（当前从未启用学术检索） | ≥2/技术分支 | 从无到有 |
| dzhng 搜索覆盖量 | ~3 查询（depth=2,breadth=2） | ~7 查询（depth=3,breadth=4） | 2.3x |
| GPT Researcher 检索器数 | 1（tavily） | 3-4（tavily+arxiv+semantic_scholar） | 3-4x |
| report_type 匹配度 | 全用 research_report | 按分支性质选择 deep/research_report | 质的提升 |
| 未覆盖域 | 常出现"该方面未找到可靠信息" | 减少 50%+（多源覆盖交叉补充） | 减少 50%+ |

#### 4.2 风险与缓解

| 风险 | 等级 | 缓解措施 |
|------|------|---------|
| RETRIEVER 全局配置增加非学术分支噪声 | LOW | GPT Researcher 的 LLM 层基于 task query 过滤无关结果，噪声影响有限；若实测显著，可运行双实例（端口 8001 web-only + 8002 web+academic） |
| 学术检索增加耗时（论文抓取慢于 web） | LOW | GPT Researcher 已有超时和异步轮询机制，30 轮 × 30s = 15min 足够 |
| Stage 1 SL Debater 增加的检索方向拆解负担 | MEDIUM | retrievalDirections 基于 SL Debater 已有的领域知识生成，非从零开始；增加工作量约 20-30%，但下游收益远超投入 |
| dzhng depth=3/breadth=4 超时 | LOW | 当前 300s 超时提升至 600s；若仍超时，降级到 depth=2/breadth=3 作为安全回退 |
| dzhng depth=4/breadth=6 超时 | MEDIUM | 仅用于高价值深度分支；--max-time=600 应足够；若不足，降级到 depth=3/breadth=4 |

#### 4.3 实施优先级

| 优先级 | 改动 | 理由 |
|--------|------|------|
| P0 | GPT Researcher 全局 RETRIEVER=tavily,arxiv,semantic_scholar | 填补当前零学术覆盖的最大盲区，一次性配置变更 |
| P0 | 消除三引擎硬编码 task 后缀 | 当前后缀干扰引擎原生 query 规划，是最低成本的改进 |
| P1 | dzhng depth/breadth 提升到 3/4（基线） | 覆盖量提升 2.3x，改动仅两个参数 |
| P1 | RA_BRANCH 增加多源分层检索策略 | 方法论改进，不涉及代码架构变更 |
| P2 | STORM 增加 tone/max_sections/depth | 参数丰富化，增强 STORM 核心优势 |
| P2 | Issue Tree 增加 retrievalDirections | 架构级改进，需 Stage 1 SL Debater prompt 调整 |
| P3 | Issue Tree 增加 engineQueries | 锦上添花，需 Stage 1 产出更多结构化内容 |
| P3 | dzhng depth=4/breadth=6（深度目标） | 仅用于高价值技术深度分支，需先验证基线效果 |

---

### 五、约束与边界

1. 本方案是流程层优化，不涉及三引擎代码修改（引擎原生能力已具备，只需正确调用）
2. 检索方向拆解（retrievalDirections）由 Stage 1 SL Debater 基于领域知识生成，非 Leader 手工编写
3. 学术检索仅适用于技术/科学类分支，市场/商业类分支不强制（避免 irrelevant 论文污染结果）
4. 所有参数变更需在 workflow.js 中实现，保持向后兼容（Issue Tree 无 retrievalDirections 时降级为当前行为）
5. 来源评级与源类型的关联规则需在 RA_BRANCH prompt 中明确写出，靠 agent 遵循而非代码强制

---

## 六、Round 2 辩论回应

### 6.1 来自 opt-debater-1 的质疑

#### 质疑 1: retrievalDirections 过度复杂，增加 Stage 1 辩论者认知负担

**判定: REBUTTED**

**理由**: 

1. **复杂度不是负担，是指南**。retrievalDirections 要求 SL Debater 为每个分支写出 4 类源的具体查询方向——这不是"搜索工程师的工作"，而是"框架构建者的自然延伸"。SL Debater 在构建 Issue Tree 时已经思考了"这个分支涉及哪些方面"——检索方向只是将这些思考显式化。例如，如果 SL Debater 认为"技术可行性"分支需要验证"Kubernetes 边缘计算架构是否成熟"，那么写下 `academic.queries: ["Kubernetes edge computing architecture survey"]` 就是自然的事情。

2. **retrievalDirections 已有轻量化设计**。我的方案中，每个源类型只需要 queries 数组（英文关键词）和 sources 数组（搜索目标），rationale 和 sourcePriority 是可选字段。最简情况下，一个分支的 retrievalDirections 仅需 4 个字符串数组，约 200 字符——比 opt-debater-1 的 4 个字符串字段多约 100 字符，但信息密度提升 3-5 倍。

3. **"复杂度守恒定律"的反驳**。opt-debater-1 主张"复杂检索逻辑应该放在有搜索工具的 RA_BRANCH agent 层"。我同意这个原则，但不同意这个推论。检索逻辑（如何搜索）确实应该放在 RA_BRANCH，但检索方向（搜什么）必须来自有领域知识的框架层。retrievalDirections 传递的是"方向"而非"逻辑"——它告诉 agent "搜什么"而非"如何搜"。没有方向，agent 只能从 researchQuery 自行推导，而推导质量不可控。

4. **成本收益比**。SL Debater 增加约 20-30% 的工作量（每个分支多写 4 个查询数组），但 RA_BRANCH 的搜索质量提升 3-5 倍（从盲目搜索到定向搜索）。这是方法论上合理的投入产出比。

#### 质疑 2: dzhng depth=4/breadth=6 超时风险极高

**判定: PARTIALLY ADOPTED**

**已采纳**: 超时风险是真实存在的。初稿 depth=4/breadth=6 的递归树为 12 个 SERP 查询，总耗时可能超出当前 300s 限制。已将基线调整为 depth=3/breadth=4（7 个查询），depth=4/breadth=6 降级为深度目标。

**已反驳**: 10x 成本增长的主张不准确。正确计算：depth=3/breadth=4 的递归树为 7 个查询，vs 当前 3 个查询 = 2.3x。加上 LLM 处理，token 增长约 2-3x，非 10x。详见 §2.3 修订后的成本分析表。

**剩余分歧**: 是否需要实测数据支撑？我的立场是：depth=3/breadth=4 在官方推荐范围（3-10/1-5）的中位，属于安全配置。如果担心超时，可以先执行一次 dry-run 验证。

#### 质疑 3: per-branch RETRIEVER env 方案不可行

**判定: ADOPTED**

**理由**: opt-debater-1 正确指出 GPT Researcher 的 RETRIEVER 在服务启动时读取一次，curl 子进程的 env 修改不影响已运行的服务。**初稿方案已放弃，改为全局 RETRIEVER=tavily,arxiv,semantic_scholar**。详见 §2.1a 修订。

### 6.2 来自 opt-debater-3 的质疑

#### 质疑 1: RETRIEVER 环境变量通过 bash 子进程设置是技术不可行的

**判定: ADOPTED**（与 opt-debater-1 质疑 3 相同）

**已采纳**: 完全同意。已改为全局 RETRIEVER 配置。作为替代方案，如果全局配置的噪声问题被证实显著，可运行两个 GPT Researcher 实例（不同端口+不同 RETRIEVER），按分支类型选择目标端口。

#### 质疑 2: retrievalDirections 结构复杂度对 Stage 1 辩论者认知负担过重

**判定: REBUTTED**（与 opt-debater-1 质疑 1 相同）

**核心反驳**: opt-debater-3 引入的 `academicHints` 字段（单个可选短字符串）是承认"布尔字段不够"的让步，但信息密度仍然不足。一个字符串无法提供多角度查询——学术检索需要覆盖"综述"、"技术细节"、"性能对比"等多个维度，单一字符串无法承载这些。我的 retrievalDirections 通过 queries 数组提供多角度查询，是信息密度和认知负担之间的正确平衡点。

#### 质疑 3: dzhng depth=4, breadth=6 成本接近 10 倍增长，未提供成本分析

**判定: PARTIALLY ADOPTED**（与 opt-debater-1 质疑 2 相同）

**已采纳**: 缺少成本分析是初稿的不足。已在 §2.3 新增详细成本分析表，含递归树节点数、SERP 查询数、预估耗时和 token 消耗。

**已反驳**: 基线 depth=3/breadth=4 的 token 增长为 2-3x，非 10x。10x 的估算可能来自将 depth=4/breadth=6 的 12 查询与 depth=2/breadth=2 的 3 查询对比（4x），再乘以 LLM 处理因子——但 LLM 处理成本并非线性增长（每层节点的复杂度递减）。

#### 质疑 4: 来源类型配额（minSourcesPerType）在 RA_BRANCH 中强制可能造成浪费

**判定: PARTIALLY ADOPTED**

**已采纳**: 强制配额可能导致 agent 为了凑数而降低来源质量。已增加豁免机制（4 条豁免条件），包括"该分支性质明确不需要该类型"。豁免由 agent 自行判定并标注理由，RA_MERGE 在整合时审核。详见 §3.2b 修订。

**已反驳**: 配额制的核心价值不是"强制"而是"提醒"——没有配额，agent 倾向于仅使用 web 搜索，这是当前学术覆盖率为 0 的根本原因。豁免机制提供了灵活性，但配额的存在让 agent 在跳过某类来源时必须有明确的理由。

---

### 6.3 未解决分歧（需 Leader 裁决）

| 分歧点 | opt-debater-2 立场 | opt-debater-1 立场 | opt-debater-3 立场 |
|--------|-------------------|-------------------|-------------------|
| Issue Tree 检索方向信息密度 | 结构化 retrievalDirections（queries+sources+rationale） | 扁平字符串 researchSources | 布尔 sourceProfile + 可选 academicHints |
| RETRIEVER 配置方式 | 全局 tavily,arxiv,semantic_scholar（备选：双实例） | 全局配置（隐含） | 全局 tavily,arxiv,semantic_scholar |
| dzhng 基线 depth/breadth | 3/4（深度目标 4/6） | 隐含 3/4（"先提升到 depth=3"） | 3/4 |
| 来源类型配额 | 强制 + 豁免机制 | 无配额 | 无配额 |
| engineQueries 定制 | Stage 1 产出（P3） | 未提及 | Phase 2 迭代 |