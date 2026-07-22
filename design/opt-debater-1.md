---
agent: opt-debater-1
perspective: 工程实现
phase: r2
round: 2
createdAt: "2026-07-16"
revisionLog: "Round 2: 采纳 computeEngineParams 平局规则 + 降级路径 + 软覆盖目标 + 语言约定；部分采纳 RA_BRANCH 分层搜索；反驳 researchSources 结构不足 + RETRIEVER curl 误读 + sourceType 类型标记"
---

# OPC Deep Research 流程优化方案 — 工程实现视角

## Summary

本方案从工程实现视角出发，遵循"改动最小化、向后兼容、渐进式优化"原则，将优化拆解为三个独立可交付的增量层。核心思路是：Stage 1 Issue Tree 加字段（不改 schema 结构，纯扩展），Stage 2 引擎调用参数化（替换硬编码为计算函数），RA_BRANCH 提示词分层增强（不改 agent 流程，只丰富搜索指令）。所有新增字段均为 optional，缺失时回退当前行为，零破坏性。改动总量约 150 行，分布在 workflow.js 的 3 个函数中，无新增依赖、无架构变更、无数据库迁移。建议按 L1→L2→L3 顺序增量交付，每层独立验证后合入。

---

## 一、Level 1: Stage 1 Issue Tree 检索方向拆解

### 1.1 当前问题

Issue Tree 每个分支仅有 `researchQuery`（字符串），三引擎无法区分"这个分支需要搜论文"还是"搜官网"。当前 workflow.js 第 1551 行只检查 `researchQuery || branchName` 是否存在，不对内容做任何语义解析。

### 1.2 改动方案

**新增字段（全部 optional，向后兼容）**：

```json
{
  "branchName": "技术可行性",
  "researchQuery": "Edge AI 芯片技术路线",
  "researchSources": {
    "academic": "Edge AI chip architecture inference optimization survey",
    "official": "Apple Qualcomm ARM edge AI product specifications",
    "forum": "Edge AI chip developer experience discussion",
    "social": "edge AI chip announcement latest news 2026"
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `researchSources.academic` | string | 否 | 论文检索方向（**必须英文关键词**，供 arxiv/semantic_scholar 检索） |
| `researchSources.official` | string | 否 | 官网/官方文档检索方向（英文优先，中文补充） |
| `researchSources.forum` | string | 否 | 论坛/社区讨论检索方向（Reddit/HN/V2EX/知乎） |
| `researchSources.social` | string | 否 | 社交媒体/新闻检索方向 |
| `researchType` | string | 否 | 分支类型：technology_review / market_analysis / survey / selection（选型）/ risk_assessment（风险评估）/ compliance（合规审查）/ investment（投资分析）/ 科普。**开放枚举**，缺失时回退 default |

**语言约定**：academic 字段必须使用英文（学术文献以英文为主）；official 优先英文（大部分技术文档英文）；forum/social 可使用中文或中英混合。此约定写入 SL debater prompt，降低下游 agent 的语言歧义。

### 1.3 改动位置

**改动点 1.1**：Stage 1 SL Debater 的 prompt 模板（在 Leader 主会话中，非 workflow.js）

修改 SL debater 的 Issue Tree 产出规范，增加 `researchSources` 和 `researchType` 字段说明。这是**纯 prompt 修改**，不涉及代码。

**改动点 1.2**：workflow.js 第 1551 行 Issue Tree 解析

```javascript
// 当前（第 1551 行）：
const branches = (ISSUE_TREE.branches || ISSUE_TREE.issueTree || [])
  .filter(function (b) { return b.researchQuery || b.branchName })

// 优化后：无需修改！filter 条件不变，新字段作为可选附加数据自然透传
```

**改动量评估**：0 行 workflow.js 代码变更，仅 SL debater prompt 追加约 20 行说明。

### 1.4 工程考量

- **为什么加字段而非改结构**：Issue Tree 作为 JSON 对象在 Stage 1→2 之间传递，加字段是纯扩展，不破坏现有解析逻辑。`researchSources` 缺失时，RA_BRANCH 和引擎调用均回退到当前行为（只用 `researchQuery`）。
- **为什么是 4 类源而非更细粒度**：4 类覆盖了 90% 的多源检索场景（论文/官网/论坛/社交），进一步细分（如区分 arXiv vs PubMed）收益递减且增加 SL debater 认知负担。
- **风险**：SL debater 可能不填 `researchSources`（可选字段），此时引擎调用退化为当前行为，无功能退化。

---

## 二、Level 2: Stage 2 三引擎调用提示词丰富化

### 2.1 当前问题

`callDeepResearchEnginesByDimension`（第 1389-1507 行）生成三个硬编码 bash 脚本，参数完全固定：

| 引擎 | 当前硬编码 | 问题 |
|------|-----------|------|
| GPT Researcher | `report_type="research_report"`, `report_source="web"`, `tone="Objective"`, task 后缀固定 | 未启用 deep 模式、学术检索、tone 按需选择 |
| STORM | 仅 `task` + `model` + `max_tokens` | 未使用 tone/max_sections/depth |
| dzhng | `depth=2, breadth=2` | 低于官方推荐（3-10/1-5），task 后缀硬编码 |

### 2.2 改动方案

**核心思路**：新增 `computeEngineParams(branches)` 函数，分析 Issue Tree 所有分支的 `researchType` 和 `researchSources`，返回每个引擎的最优参数。然后将硬编码 bash 脚本改为参数化模板。

**Step 2.1：新增参数计算函数**（插入 workflow.js 约第 1388 行之前）

```javascript
/**
 * computeEngineParams — 基于 Issue Tree 分支类型计算三引擎最优参数
 * 所有分支类型回退到当前默认值，保证向后兼容
 */
function computeEngineParams(branches) {
  // 统计各 researchType 出现次数
  var typeCounts = {}
  var hasAcademic = false
  var hasOfficial = false
  var hasForum = false
  var hasSocial = false

  for (var i = 0; i < branches.length; i++) {
    var b = branches[i]
    var rt = (b.researchType || 'default')
    typeCounts[rt] = (typeCounts[rt] || 0) + 1
    if (b.researchSources) {
      if (b.researchSources.academic) hasAcademic = true
      if (b.researchSources.official) hasOfficial = true
      if (b.researchSources.forum) hasForum = true
      if (b.researchSources.social) hasSocial = true
    }
  }

  // 判定主导研究类型（平局规则：无类型占比 >50% 时回退 default）
  var dominantType = 'default'
  var maxCount = 0
  var totalBranches = branches.length
  for (var t in typeCounts) {
    if (typeCounts[t] > maxCount) { maxCount = typeCounts[t]; dominantType = t }
  }
  // 平局检测：即使有 maxCount，如果不超过半数则回退
  if (maxCount > 0 && maxCount <= totalBranches / 2 && totalBranches > 2) {
    dominantType = 'default'  // 混合 Issue Tree，保守回退
  }

  // === GPT Researcher 参数 ===
  var gptResearcher = {
    report_type: 'research_report',  // 默认
    tone: 'Objective',               // 默认
    taskSuffix: ''                   // 默认无后缀
  }
  // technology_review → deep 模式 + Analytical tone
  if (dominantType === 'technology_review' || hasAcademic) {
    gptResearcher.report_type = 'deep'
    gptResearcher.tone = 'Analytical'
  }
  // market_analysis → Comparative tone
  if (dominantType === 'market_analysis') {
    gptResearcher.tone = 'Comparative'
  }
  // 多源检索 → 在 task 中注入学术关键词引导 RETRIEVER
  if (hasAcademic) {
    gptResearcher.taskSuffix = ' research paper survey academic study'
  } else if (hasOfficial) {
    gptResearcher.taskSuffix = ' official documentation specification'
  }

  // === STORM 参数 ===
  var storm = {
    tone: 'Analytical',        // 默认
    max_sections: undefined,   // 默认不传（使用 STORM 默认值）
    depth: 'standard'          // 默认
  }
  if (dominantType === 'technology_review' || dominantType === 'survey') {
    storm.depth = 'deep'
    storm.max_sections = 12
  }
  if (dominantType === 'market_analysis') {
    storm.tone = 'Comparative'
  }

  // === dzhng 参数 ===
  var dzhng = {
    depth: 3,      // 从 2 提升到 3（官方推荐 1-5）
    breadth: 3,    // 从 2 提升到 3（官方推荐 3-10）
    taskSuffix: '' // 默认无后缀
  }
  if (dominantType === 'technology_review' || dominantType === 'survey') {
    dzhng.depth = 4
    dzhng.breadth = 4
  }

  return { gptResearcher: gptResearcher, storm: storm, dzhng: dzhng }
}
```

**Step 2.2：重构 `callDeepResearchEnginesByDimension` 函数签名**

```javascript
// 当前：
async function callDeepResearchEnginesByDimension(question)

// 优化后：
async function callDeepResearchEnginesByDimension(question, branches)
```

**Step 2.3：bash 脚本参数化**

GPT Researcher 脚本变更（第 1404 行）：
```bash
# 当前：
-d '{"task":"${escapedQuery} 技术方案 架构 技术栈 开源工具","report_type":"research_report","report_source":"web","tone":"Objective",...}'

# 优化后（利用 taskSuffix 和动态 report_type/tone）：
-d '{"task":"${escapedQuery}${taskSuffix}","report_type":"${reportType}","report_source":"web","tone":"${tone}",...}'
```

同理，STORM（第 1436 行）和 dzhng（第 1468 行）将硬编码参数替换为计算值。

**Step 2.4：GPT Researcher 服务器 RETRIEVER 配置**

**关键发现**：RETRIEVER 是环境变量，在 GPT Researcher 服务器启动时设置，不支持 per-request 切换。因此：

- **推荐方案**：启动时设置 `RETRIEVER=tavily,arxiv,semantic_scholar`（web + 学术混合），通过 task query 中的关键词引导各检索器的搜索方向。这是**零代码改动**的运维配置变更。
- **备选方案**：如果混合检索导致延迟过高（3 个检索器顺序调用），可降级为 `RETRIEVER=tavily`，学术检索由 RA_BRANCH 的 search-gateway 补足。

**已知局限性**：当前架构的引擎调用是"一次全局调用"（三引擎各一次），而非 per-branch 调用。`computeEngineParams` 只能基于所有分支的聚合特征做全局决策，分支间差异大的场景（如 2 tech + 2 market）会退化为 default。这是架构层面的取舍——per-branch 引擎调用需要（a）重构 DAG 结构（b）引擎调用次数 = 分支数 × 3（c）显著增加总耗时。当前方案的 costs/benefits 权衡是合理的。

### 2.3 改动位置汇总

| 改动点 | 文件 | 行号区域 | 类型 | 改动量 |
|--------|------|---------|------|--------|
| 2.1 | workflow.js | ~1386 前插入 | 新增函数 | +55 行 |
| 2.2 | workflow.js | 1389 行 | 函数签名修改 | 1 行 |
| 2.3 | workflow.js | 1404/1436/1468 行 | 脚本模板参数化 | ~30 行修改 |
| 2.4 | GPT Researcher 启动脚本 | 运维配置 | RETRIEVER env | 0 代码行 |
| 调用点 | workflow.js | 1591 行 | 传入 branches | 1 行 |

**总改动量**：约 90 行（净增 ~55 行 + 修改 ~35 行）。

### 2.4 工程考量

- **向后兼容**：`computeEngineParams` 对所有未识别类型回退到当前默认值。`branches` 参数缺失时（旧调用方），在函数内部回退到当前硬编码行为。
- **task 后缀硬编码移除**：当前 "技术方案 架构 技术栈 开源工具" 等后缀在中文场景可能有效，但英文 query 中会产生垃圾 token。改为基于 `researchSources` 的动态后缀，英文关键词 + 仅在有学术/官方需求时追加。
- **dzhng depth/breadth 提升的风险**：从 (2,2) 提升到 (3,3) 或 (4,4) 会增加递归深度和 API 调用次数。当前 `--max-time 300` 可能不够。建议：先提升到 (3,3)，监控超时率，再决定是否进一步调整。
- **report_type=deep 的风险**：deep 模式走递归树状探索，耗时显著高于 research_report。仅在 technology_review 类型下使用，market_analysis 保持 research_report。

---

## 三、Level 3: RA_BRANCH 多源分层检索

### 3.1 当前问题

RA_BRANCH 当前是纯假设验证流程（第 777-847 行），搜索方向未区分源类型。来源评级虽有 A/B/C/D 四级，但未区分源类型（论文/官网/论坛/社交），导致学术论文和行业媒体同为 B 级但信息价值差异巨大。

### 3.2 改动方案

**核心思路**：RA_BRANCH 提示词增强 + schema 扩展（optional field），不改 branch agent 流程。

**Step 3.1：RA_BRANCH prompt 增强**（修改第 777-847 行的 RA_BRANCH_PROMPT）

在第 790 行（"具体工作"列表）之后，插入多源分层搜索指令：

```
**多源分层搜索（根据 branch.researchSources 执行）**：
如果该分支的 Issue Tree 信息中提供了 researchSources 字段，你必须按以下优先级分层搜索：
1. 学术论文（A 级优先）：使用 researchSources.academic 作为搜索关键词，
   在 web_search 中追加 site:arxiv.org 或 semantic_scholar 搜索，
   或在 Google Scholar 中搜索。论文来源自动评级为 A。
   **软覆盖目标**：技术/科学类分支应尝试获取 ≥2 篇论文，未达标时标注原因。
2. 官方网站/白皮书（B 级优先）：使用 researchSources.official 搜索
   产品官网、官方文档、技术白皮书。厂商官网评级为 B。
3. 论坛/社区讨论（C 级）：使用 researchSources.forum 搜索
   Reddit/HN/V2EX/知乎 等社区。评级为 C，但可作为"实践者视角"佐证。
4. 社交媒体/新闻（D 级）：使用 researchSources.social 搜索
   最新动态/公告。评级为 D，仅作时效性参考，不作为主要证据。

**注意**：上述为"软覆盖目标"（best effort），非强制配额。搜索后未找到对应来源时，标注"未找到"并说明搜索方向即可，**严禁编造来源**。未达成目标不构成产出不合格。

如果 researchSources 未提供，回退到当前行为（用 researchQuery 统一搜索）。
```

**Step 3.2：RA_BRANCH_SCHEMA 扩展**（修改第 180-253 行的 schema）

在 `sources` 数组项的 properties 中新增 `sourceType` 字段：

```json
"sourceType": {
  "type": "string",
  "enum": ["academic", "official", "forum", "social", "web"],
  "description": "来源类型：A级优先为academic（论文），B级为official（官网），C级为forum（社区），D级为social（社交/新闻），web为通用web搜索"
}
```

**这是 optional 字段**，缺失时不影响 schema 验证。

**Step 3.3：buildPrompt 中 RA_BRANCH context 增强**（修改第 1305-1308 行）

在 context 注入中，将 `researchSources` 连同 `branch` 一起传入：

```javascript
contextBlock = '\n\n---\n\n## 整体课题\n' + (context.question || '待分析课题') +
  '\n\n## 本分支 Issue Tree 信息\n' + JSON.stringify(context.branch, null, 2) +
  // branch 对象已包含 researchSources（如果 Stage 1 产出），无需额外注入
  '\n\n## 分支序号\n第 ' + ... 
```

**实际上无需改动**：因为 `context.branch` 已经是完整的 branch JSON 对象（第 1605 行），`researchSources` 自然包含在内。只需在 prompt 中添加使用说明。

**Step 3.4：RA_MERGE prompt 增强**（修改第 849-911 行）

在 RA_MERGE 的"具体工作"列表中增加：

```
**多源分层汇总**：
- 统计各分支的 sourceType 分布（academic/official/forum/social/web）
- 优先采纳 academic 来源的结论（A 级）
- 标注仅由低评级来源（C/D 级）支持的发现，降级为"低置信度"
```

### 3.3 改动位置汇总

| 改动点 | 位置 | 类型 | 改动量 |
|--------|------|------|--------|
| 3.1 | RA_BRANCH_PROMPT 第 790 行后 | 新增搜索指令 | +25 行 |
| 3.2 | RA_BRANCH_SCHEMA 第 231 行 | 新增 optional 字段 | +5 行 |
| 3.3 | buildPrompt case 'RA_BRANCH' | 无需改动（branch 已透传） | 0 行 |
| 3.4 | RA_MERGE_PROMPT 第 860 行后 | 新增汇总指令 | +8 行 |

**总改动量**：约 38 行（净增）。

### 3.4 工程考量

- **为什么不在 RA_BRANCH 中直接调用 GPT Researcher 学术检索**：RA_BRANCH 是 sonnet agent，工具是 search-gateway MCP，不是 GPT Researcher API。分离关注点：引擎负责批量深度研究，RA_BRANCH 负责定向补搜和验证。跨层调用会增加耦合。
- **sourceType 字段的评级关联**：新增 `sourceType` 不仅用于分类，还用于 RA_MERGE 的优先级判断。academic 来源的结论在跨分支冲突时自动获得更高权重。
- **风险**：prompt 长度增加 ~30 行，可能影响 sonnet agent 的注意力分布。但相对于 RA_BRANCH_PROMPT 现有的 70 行，增幅可控（~40%）。

---

## 四、改动总览

### 4.1 改动清单

| 编号 | 层级 | 改动点 | 文件 | 类型 | 行数 |
|------|------|--------|------|------|------|
| L1.1 | Stage 1 | SL debater prompt 追加 researchSources 字段说明 | Leader prompt（非 workflow.js） | prompt 修改 | ~20 |
| L1.2 | Stage 1→2 | Issue Tree 解析 | workflow.js:1551 | 无需改动 | 0 |
| L2.1 | Stage 2 | 新增 computeEngineParams 函数 | workflow.js:~1386 前 | 新增函数 | +55 |
| L2.2 | Stage 2 | callDeepResearchEnginesByDimension 签名 | workflow.js:1389 | 修改 | 1 |
| L2.3 | Stage 2 | bash 脚本模板参数化 | workflow.js:1404/1436/1468 | 修改 | ~30 |
| L2.4 | 运维 | GPT Researcher RETRIEVER env 配置 | 启动脚本 | 运维变更 | 0 |
| L2.5 | Stage 2 | 调用点传入 branches | workflow.js:1591 | 修改 | 1 |
| L3.1 | Stage 2 | RA_BRANCH prompt 多源搜索指令 | workflow.js:790 后 | 新增 | +25 |
| L3.2 | Stage 2 | RA_BRANCH_SCHEMA sourceType 字段 | workflow.js:231 后 | 新增 | +5 |
| L3.3 | Stage 2 | buildPrompt 无需改动 | workflow.js:1305 | 无需改动 | 0 |
| L3.4 | Stage 2 | RA_MERGE prompt 多源汇总指令 | workflow.js:860 后 | 新增 | +8 |

**总计**：约 145 行变更（净增 ~113 行 + 修改 ~32 行），分布在 1 个文件的 3 个函数中。

### 4.2 增量交付顺序

```
L1 (Stage 1 prompt) → L2 (Engine params) → L3 (RA_BRANCH search)
   ↓                       ↓                      ↓
  独立验证                 独立验证               独立验证
  (SL debater 产出          (引擎调用参数          (来源评级分布
   含 researchSources)      变化+报告质量)          sourceType 覆盖率)
```

每层独立验证标准：
- **L1 验证**：SL debater 产出 Issue Tree 含 `researchSources` 字段，且 academic/official 关键词合理
- **L2 验证**：引擎报告质量提升（GPT Researcher 报告含学术引用，dzhng 深度提升）
- **L3 验证**：RA_BRANCH 产出来源中 sourceType 分布合理，academic 来源占比 >10%

### 4.3 风险矩阵

| 风险 | 严重度 | 概率 | 缓解措施 |
|------|--------|------|---------|
| dzhng depth=3 超时 | MEDIUM | 中 | 先提升到 depth=3，监控超时率；同步增加 --max-time 到 600s |
| GPT Researcher RETRIEVER 混合检索延迟 | LOW | 低 | 先仅加 arxiv（最轻量），监控延迟后决定是否加 semantic_scholar |
| SL debater 不填 researchSources | LOW | 中 | 所有新增字段 optional，缺失时回退当前行为，零退化 |
| deep 模式报告过长 | LOW | 低 | deep 模式产出的报告 agent 自动截断，RA_BRANCH 已有交叉验证补充 |
| computeEngineParams 平局回退 | LOW | 中 | 平局时回退到当前硬编码默认值，不劣于当前行为 |
| 混合 RETRIEVER 对非学术分支的噪音 | MEDIUM | 中 | 通过 task query 关键词引导检索方向；非学术 task 自然过滤学术结果 |

### 4.4 降级路径（Round 2 新增，采纳 opt-debater-3 质疑 3）

| 场景 | 降级实现 | 代码位置 |
|------|---------|---------|
| GPT Researcher deep 模式超时（15min） | bash 脚本中捕获超时 → 重试 1 次用 research_report → 仍失败则返回空字符串 | workflow.js:1407 循环后 |
| dzhng depth=3 超时（--max-time 600s） | curl 超时返回非零 → 尝试用已有 learnings（非空） | workflow.js:1468 |
| 学术检索失败（arxiv API 不可用） | tavily 结果正常，RA_BRANCH 用 search-gateway 补充 | 无需代码变更（引擎层面） |
| computeEngineParams 无法判定 | 回退到当前硬编码默认值（无研究类型退化） | computeEngineParams 函数 |
| SL debater 未产出 researchSources | 所有字段缺失 → 引擎调用使用当前硬编码后缀 | 无需代码变更（optional 字段） |

**降级原则**：所有增强都是"best effort"——失败时回退到当前行为，不阻塞流程。不做"学术检索失败报错"的硬中断。

---

## 五、与其它视角的预期分歧点

以下是我预判 opt-debater-2 和 opt-debater-3 可能提出的不同方案，以及我工程视角的立场：

### 5.1 预期分歧：是否需要重构三引擎调用为 per-branch 调用

**我的立场（反对）**：不建议将三引擎从"一次全局调用"改为"每个分支独立调用"。当前架构是 engine → shared results → RA_BRANCH 验证，如果改为 per-branch 调用，引擎调用次数 = 分支数 × 3，成本线性增长，且 GPT Researcher 的 deep 模式耗时 ~5-10 分钟/次，3 分支就是 15-30 分钟。更重要的是，引擎报告的质量瓶颈不在"是否 per-branch"，而在"task query 是否足够精确"——通过 L2 的参数化优化即可解决。

### 5.2 预期分歧：是否需要在 RA_BRANCH 中集成论文检索 API

**我的立场（反对）**：RA_BRANCH 的 search-gateway MCP 已支持 web_search mode="deep"（含 AI 综合分析），可以通过 `site:arxiv.org` 搜索实现论文检索。集成专用论文 API（如 semantic_scholar MCP）会增加工具依赖和 prompt 复杂度。如果实测发现 search-gateway 的论文搜索覆盖率不足，再考虑加专用 API——但现在无数据支撑这个需求。

### 5.3 预期分歧：sourceType 是否需要更细粒度

**我的立场（坚持 4 类）**：4 类（academic/official/forum/social）已覆盖 90% 的多源场景。进一步细分（如区分 arXiv vs PubMed vs Semantic Scholar）收益递减，且增加 RA_BRANCH agent 的认知负担和 schema 复杂度。如果未来需要更细粒度，可以在 sourceType 基础上追加 `sourceSubtype` 字段，不破坏现有 schema。

### 5.4 预期分歧：是否需要修改 workflow.js 的 DAG 结构

**我的立场（坚决反对）**：当前 DAG 结构（三引擎并行 → RA_BRANCH 并行 → RA_MERGE → DS → RW）已经过验证，流程清晰。任何 DAG 结构变更（如增加新的 agent 阶段、改变并行/串行关系）都会引入不可预见的时序问题和调试成本。本方案所有优化都在现有 DAG 结构内完成——只改 prompt 和参数，不改流程拓扑。

---

## 六、Round 2 修订记录

### 6.1 已采纳（Adopted）

| 编号 | 来源 | 内容 | 修订位置 |
|------|------|------|---------|
| A1 | opt-debater-2 Q2 + opt-debater-3 Q2 | computeEngineParams 增加平局规则（无类型占比>50%时回退default） | §2.2 Step 2.1 |
| A2 | opt-debater-2 Q2 + opt-debater-3 Q2 | 扩展 researchType 枚举为开放集合（增加 selection/risk_assessment/compliance/investment） | §1.2 |
| A3 | opt-debater-3 Q3 | 增加完整降级路径表（5 种场景的具体降级实现） | §4.4（新增） |
| A4 | opt-debater-2 Q3 | RA_BRANCH 增加软覆盖目标（技术分支 ≥2 篇论文，非强制配额） | §3.2 Step 3.1 |
| A5 | opt-debater-3 Q4 | researchSources 增加语言约定（academic 必须英文，official 英文优先） | §1.2 |

### 6.2 已反驳（Rebutted）

| 编号 | 来源 | 内容 | 反驳理由 |
|------|------|------|---------|
| R1 | opt-debater-2 Q1 | researchSources 4 字符串"信息密度不足" | 字符串是给 RA_BRANCH sonnet agent 的"方向提示"，不是给搜索引擎的"查询"。复杂查询构造应放在有搜索工具的 agent 层，不应前移到无搜索工具的框架辩论层 |
| R2 | opt-debater-3 Q1 | "RETRIEVER 通过 curl 子进程设置不可行" | 这是对方案的误读。我的方案从未提出 per-request RETRIEVER，明确使用全局 RETRIEVER 配置（§2.2 Step 2.4），与 opt-debater-3 方案一致 |
| R3 | opt-debater-3 Q4 | 需要增加 academicEngine 等类型标记 | 类型标记增加 Stage 1 认知负担，且决策属于 Stage 2 职责。语言约定已解决核心歧义问题 |
| R4 | opt-debater-2 Q3 | 需要来源类型分层配额（Layer 0-4） | 硬配额可能导致 agent 编造来源。软覆盖目标（≥2 篇论文，未达标标注原因）在不激励造假的前提下引导行为 |

### 6.3 已放弃的立场

- **researchType 封闭枚举（4 值）**：已放弃，改为开放枚举（新增 4 个值，支持扩展）
- **无降级路径**：已放弃，新增 5 种场景的具体降级实现
- **无语言约定**：已放弃，新增 academic 必须英文的约定

### 6.4 核心坚持

- **4 字符串 vs 复杂嵌套结构**：拒绝将 retrievalDirections 的 queries 数组 + sources 数组 + rationale 等复杂结构前移到 Stage 1。坚持"Stage 1 给方向，Stage 2 构建查询"的分层原则
- **全局引擎调用 vs per-branch 调用**：拒绝 per-branch 引擎调用（成本 ×N，架构重构）。坚持全局调用 + 参数优化的路线
- **软目标 vs 硬配额**：拒绝来源类型硬配额（编造风险）。坚持软覆盖目标（引导而非强制）
- **DAG 结构不变**：拒绝任何 DAG 拓扑变更。所有优化在现有 5 阶段结构内完成