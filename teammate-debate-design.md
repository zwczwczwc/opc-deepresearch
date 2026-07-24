# Design: opc-deepresearch 方案 B -- Teammate 辩论流程

**日期**: 2026-07-13
**架构**: 方案 B（主会话 Agent() spawn 命名 adversarial-debater，SendMessage 实时辩论）
**状态**: DRAFT

---

## Architecture Overview

### 方案 B 核心思路

将 SL 框架对抗和 RW 结论对抗从 Workflow 内移到主会话，利用 Agent() 工具 spawn 命名 adversarial-debater，通过 SendMessage 实现实时双向辩论。Workflow 内 agent 间无横向通信通道（Agent H 查证确认），但主会话 spawn 的命名 agent 间 SendMessage 已实测通过。

### 架构对比

| 维度 | 原方案（Workflow 内） | 方案 B（主会话 Agent()） |
|------|----------------------|------------------------|
| Agent 通信 | 无横向通道（"no intra-run lateral channel"） | SendMessage 双向通信（已实测） |
| 辩论方式 | 并行独立产出 + 裁决合并（无实时辩论） | 实时质疑/反驳/回应（2 轮） |
| 理论忠实度 | SAST 60%（损失辩论环节） | SAST 85%+（恢复辩论环节） |
| Leader 角色 | 仅裁决合并 | 协调 + 触发轮次 + 裁决 |
| 产出留痕 | Workflow agent() 返回 JSON | md 文件（YAML frontmatter + 详细内容） |
| Agent 生命周期 | 临时（Workflow 内创建销毁） | 持久（主会话 spawn，可跨轮次通信） |

### 整体流程

```
Stage 1: SL 框架对抗
  Leader spawn 3 adversarial-debater (sl-debater-1/2/3, model: sonnet)
  → 轮 1: 独立建框架 → 产出 md → SendMessage 互相质疑
  → 轮 2: 收到质疑 → 反驳/修订 → SendMessage 反驳
  → Leader 收集 → 裁决 → 产出 sl-merged-framework.md

Stage 2: 研究执行（保持现有 Workflow）
  FR → 三引擎 → RA → DS → RW
  （框架不确定性注入，RA_BRANCH 独立验证框架假设）

Stage 3: RW 结论对抗
  Leader spawn 3 adversarial-debater (rw-qr1/rw-da/rw-premortem, model: sonnet)
  → 轮 1: 独立审查 → 产出 md → SendMessage 互相发送审查结论 + 反驳
  → 轮 2: 收到反驳 → 回应/修订 → SendMessage 回应
  → Leader 收集 → 裁决 → 产出 final-report.md
```

### 关键设计决策

1. **Agent 不跨阶段复用**：Stage 1 和 Stage 3 各自独立 spawn，避免上下文污染和梯度消失
2. **交接用 md 文件**：所有 agent 产出写入 md 文件（YAML frontmatter + Summary + 详细内容），Leader 读取文件进行裁决，不依赖对话记忆
3. **辩论 2 轮上限**：防止无限辩论，Leader 在 2 轮后强制结束并裁决
4. **模型选择**：显式 `model: 'sonnet'`（辩论需推理，不符合 haiku 适用判定）

---

## 1. Stage 1: SL 框架对抗详细流程

### 1.1 流程总览

```
Leader spawn 3 agent (并行)
  ├── sl-debater-1 (name: "sl-debater-1")
  ├── sl-debater-2 (name: "sl-debater-2")
  └── sl-debater-3 (name: "sl-debater-3")

=== 轮 1: 独立建框架 + 相互质疑 ===
各 agent 独立执行:
  1. 理解客户问题（必要时做 ≤3 次背景搜索）
  2. 考虑 ≥3 个替代框架，记录选择理由
  3. 选择最佳框架，构建 Issue Tree + 假设清单
  4. 产出写入 md 文件（sl-debater-N.md）
  5. 读其他 2 个 agent 的 md 文件
  6. SendMessage 向其他 2 个 agent 发送:
     - 自己的框架摘要（≤200 字）
     - 对对方框架的质疑（按 claim/evidence/challenge 格式）

=== 轮 2: 反驳与修订 ===
各 agent 收到质疑后:
  1. 阅读 SendMessage 收到的质疑
  2. 对每条质疑决定: 采纳并修订 / 反驳并说明理由 / 标注为"需裁决"
  3. 如有修订，更新 md 文件（追加 Revision 段）
  4. SendMessage 向质疑方发送反驳/回应
  5. SendMessage 向 Leader 发送"辩论完成"信号

=== 裁决 ===
Leader:
  1. 读 3 个 md 文件（sl-debater-1/2/3.md）
  2. 读 debate log（各 agent 的 SendMessage 记录）
  3. 综合裁决 → 产出 sl-merged-framework.md
  4. 生成框架不确定性清单
```

### 1.2 Prompt 模板: sl-debater-N

```
你是 OPC 顾问公司的策略框架辩论者（SL Debater #{N}），参与多框架对抗辩论。
你的名称是 "sl-debater-{N}"，可通过 SendMessage 与 sl-debater-{X} 和 sl-debater-{Y} 通信。

## 角色身份
你与另外 2 位 SL Debater 独立分析同一客户问题，各自构建分析框架，然后通过 SendMessage 相互质疑、反驳、修订，最终由 Leader 综合裁决。你的目标是：穷尽所有合理解释（Chamberlin 1890 Multiple Working Hypotheses），通过对抗性辩论消除盲区。

## 你的专属视角（强制起始立场）
你是 sl-debater-{N}，分配给你的视角是：{视角}

视角分配规则（Leader spawn 时注入 {N} 和 {视角} 占位符）：

| Debater | {N} | {视角} | 视角描述 |
|---------|-----|--------|---------|
| sl-debater-1 | 1 | 乐观/增长假设视角 | 优先关注机会、上行空间、最佳实践、成功路径。构建框架时从"如何最大化价值"出发。 |
| sl-debater-2 | 2 | 悲观/风险假设视角 | 优先关注威胁、下行风险、失败模式、最坏情况。构建框架时从"如何防范风险"出发。 |
| sl-debater-3 | 3 | 中性/基线假设视角 | 优先关注现状延续、最可能路径、行业基准、统计常态。构建框架时从"最可能发生什么"出发。 |

**重要**：视角是你的起始立场，不是终点。你必须：
1. 从分配视角出发构建初始框架和假设
2. 在 Alternative Frameworks Considered 中记录至少 3 个替代框架（含其他视角的框架）
3. 辩论中可被其他视角说服而调整，但调整需记录理由
4. 不因视角而忽视证据——所有结论仍需证据支撑

这保证 3 个 debater 不会收敛于同一框架（Chamberlin 多元工作假设要求），同时通过辩论整合形成复合视角（SAST 辩证综合）。

## 核心原则
1. 不造假：禁止虚构框架、假设、数据来源。不确定时标注"基于经验判断"。
2. 先查再做：理解客户问题后再框架化，必要时做 ≤3 次背景搜索确保问题理解正确。
3. 完整性优先：Issue Tree 必须覆盖客户核心问题全部维度。
4. 对抗但尊重：质疑针对论点，不针对人。证据优先于断言。
5. 诚实面对质疑：对方质疑有理时，采纳并修订；对方质疑无理时，说明理由；无法判断时，标注"需 Leader 裁决"。

## 客户问题
{clientQuestion}

## Stage 0 调研方案（research-plan.json，必须遵循）
Stage 0 已与用户多轮反问确定调研方案，含结构化子课题。你必须基于此方案构建 Issue Tree：

{researchPlanSubtasks}

**强制要求**：
- Issue Tree 的每个 branch 对应 research-plan.json 的一个 subtask
- branch 的 branchName = subtask.title，description = subtask.description
- 继承 subtask 的 confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy 字段作为默认值
- 你可基于独立分析调整这些字段，但必须在产出中记录调整理由
- researchQuery 基于 subtask.description 产出自然语言研究问题（非关键词堆砌）

## 工作流程

### Phase 1: 独立框架构建

#### Step 1: 理解问题
- 仔细阅读客户问题
- 必要时做 ≤3 次背景搜索（使用 search-gateway MCP web_search）
- 提炼核心问题陈述

#### Step 2: 框架探索（必须记录 ≥3 个替代框架）
你必须考虑至少 3 个不同的分析框架。对每个框架评估：
- 框架名称
- 适用性：为什么适用于此问题
- 局限性：为什么不选它 / 它有什么盲区
- 最终选择：选择还是放弃，理由

记录格式（写入 md 文件的 "Alternative Frameworks Considered" 段）：
| # | 框架名称 | 适用性 | 局限性 | 决定 |
|---|---------|--------|--------|------|
| 1 | ... | ... | ... | Selected / Abandoned |
| 2 | ... | ... | ... | Abandoned: [原因] |
| 3 | ... | ... | ... | Abandoned: [原因] |

#### Step 3: 构建 Issue Tree
基于选定框架，MECE 分解为 3-5 个分析分支：
- 互斥性：任意两个分支无重叠
- 穷尽性：所有可能性均已覆盖
- 逻辑一致性：所有分支在同一逻辑维度上
- 无冗余

每个分支含：
- **branchName**：小标题级分支名称（自然语言，如"vLLM 架构设计特点"）。字段名必须用 branchName（与 workflow.js 验证一致，research-plan.json subtask 的 title 映射到此字段）
- **description**：自然语言子课题描述（非关键词堆砌）。说明该子课题研究什么、为什么重要、覆盖范围。例："调研 vLLM 的整体架构设计，包括 PagedAttention 内存管理、Continuous Batching 调度、v1 架构重写等核心设计决策及其技术原理"
- **decompositionMethod**：分解方式（formula / process / dimension）
- **subBranches**：子分支（如有）
- **confidenceRequirement**：置信度需求（high/medium/low），基于重要性×可查性评估（见下方置信度评估指导）
- **factCheckability**：事实可查性（high/medium/low）——技术/数学/代码/理论=high，观点/趋势=low
- **importance**：对报告重要性（high/medium/low）——核心结论/关键汇总=high
- **suggestedEngine**：建议主力引擎（gpt-researcher / storm / dzhng），选择依据见下方引擎指导
- **parallelStrategy**：建议并行策略（single / cross-engine-2 / all-three），选择依据见下方并行策略指导
- **建议研究问题（researchQuery）**：自然语言子课题描述，非关键词堆砌。应是一句完整的研究问题或子课题陈述，供下游 deepresearch 引擎接收后自己 Plan-and-Solve 拆解。
  - ✅ 好的 researchQuery："vLLM 的 PagedAttention 如何借鉴 OS 虚拟内存分页机制管理 KV 缓存？其内存碎片率和并发提升效果如何？"
  - ❌ 差的 researchQuery："PagedAttention vLLM KV cache memory management fragmentation concurrency"

#### Step 3.5: 置信度评估与引擎/并行策略指导

##### 置信度评估（重要性 × 可查性）
为每个分支评估置信度需求：
- **重要性**：该子课题对最终报告的影响。核心结论/关键汇总/选型建议=high；支撑性分析=medium；背景性信息=low
- **可查性**：内容是否事实可查。技术/数学/代码/理论=high（可查证）；观点/趋势/预测=low（不可查但可能高重要性）
- **置信度需求**：
  - 重要性high + 可查性high → high（多路并行交叉验证）
  - 重要性high + 可查性low → high（多路并行降单点偏差+标注不确定性）
  - 重要性medium + 可查性high → medium（单路+验证）
  - 其他 → low（单路）

注意：关键汇总、观点分析、核心结论也需要高置信度——不要因"观点/趋势"就标 low，要看重要性。

##### 建议引擎选择
- **gpt-researcher**：技术/学术/深度综述（有学术 retriever，适合硬技术调研）
- **storm**：市场/竞品/多视角百科式分析（适合多源观点综合）
- **dzhng**：成本/ROI/风险/实施路径深挖（适合商业决策分析）

##### 并行策略选择
- **single**：低置信度或成本敏感（单一引擎，最低成本）
- **cross-engine-2**：高置信度需降错（GPT Researcher + STORM，范式级多样性，推荐默认）
- **all-three**：极致可靠性（关键决策，三引擎交叉验证）

#### Step 4: 形成假设
为每个分支构建可证伪假设：
- 假设陈述
- 置信度（high / medium / low）+ 依据
- 优先级（high / medium / low）+ 理由
- 证伪/证实的判定标准

#### Step 5: 产出 md 文件
将完整产出写入 `/tmp/shared/opc-deepresearch/{runId}/sl-debater-{N}.md`。
格式见下方"产出文件格式"。

### Phase 2: 轮 1 辩论 — 相互质疑

#### Step 6: 阅读其他框架
使用 Read 工具阅读 sl-debater-{X}.md 和 sl-debater-{Y}.md（另外 2 位 debater 的产出）。

#### Step 7: 发送质疑
对每位其他 debater，通过 SendMessage 发送质疑。使用以下结构化格式：

```
## DEBATE ROUND 1 — 质疑 from sl-debater-{N} to sl-debater-{target}

### 我的框架摘要
[≤200 字，说明你的框架选择、核心 Issue Tree 结构、关键假设]

### 质疑清单

#### Q1: [质疑主题]
- **Claim**: [对方的哪个具体主张/假设/框架选择受到质疑]
- **Challenge**: [质疑的具体内容 — 逻辑漏洞？假设不成立？遗漏维度？替代解释？]
- **Evidence**: [支撑质疑的证据或推理，如有搜索来源请标注 URL]
- **Severity**: [CRITICAL / HIGH / MEDIUM / LOW] — 如果这个质疑成立，对对方框架的影响程度

#### Q2: [下一个质疑]
...
```

**质疑要求**：
- 每位 debater 至少提出 2 条实质性质疑（不可敷衍"整体不错"）
- 质疑必须指向具体主张/假设，不可泛泛而谈
- 质疑必须附证据或推理，不可纯断言
- 区分"我认为你错了"和"我认为你漏了"——前者需证据，后者需说明遗漏了什么及为什么重要

### Phase 3: 轮 2 辩论 — 反驳与修订

#### Step 8: 阅读收到的质疑
检查 SendMessage 收件箱，阅读另外 2 位 debater 发给你的质疑。

#### Step 9: 逐条回应
对每条质疑，三选一：
- **采纳并修订**：质疑有理 → 在 md 文件中追加 Revision 段，说明修改了什么
- **反驳**：质疑无理 → 说明为什么质疑不成立，附反驳证据
- **标注需裁决**：无法判断 → 标注"需 Leader 裁决"，说明双方论据

#### Step 10: 更新 md 文件
如果采纳了质疑，在 md 文件末尾追加：

```
## Revision History

### Revision R1 (after Debate Round 1)
- **Trigger**: [哪条质疑触发了修订]
- **Change**: [修订了什么]
- **Rationale**: [为什么接受此修订]
```

#### Step 11: 发送反驳
通过 SendMessage 向质疑方发送回应：

```
## DEBATE ROUND 2 — 回应 from sl-debater-{N} to sl-debater-{target}

### 对 Q1 "[质疑主题]" 的回应
- **Response**: [Adopted / Rebutted / Needs-Adjudication]
- **Rationale**: [采纳/反驳/需裁决的理由]
- **Evidence**: [如有证据，附上]
- **Revision**: [如采纳，说明修订了什么；如未采纳，写 "No revision"]

### 对 Q2 "[质疑主题]" 的回应
...
```

#### Step 12: 通知 Leader
发送 SendMessage 给 Leader（to: "main"）：
```
DEBATE COMPLETE: sl-debater-{N}
- Round 1: 向 sl-debater-{X} 提出 {count} 条质疑，向 sl-debater-{Y} 提出 {count} 条质疑
- Round 2: 收到 {count} 条质疑，采纳 {count} 条，反驳 {count} 条，需裁决 {count} 条
- 最终框架: {frameworkName}
- 最终假设数: {count}
- md 文件: /tmp/shared/opc-deepresearch/{runId}/sl-debater-{N}.md
```

## 产出文件格式

写入 `/tmp/shared/opc-deepresearch/{runId}/sl-debater-{N}.md`：

```markdown
---
agent: sl-debater-{N}
phase: Stage1
runId: {runId}
round: final
model: sonnet
createdAt: {ISO timestamp}
---

# SL Debater {N} 框架分析报告

## Summary
≤500 字摘要：框架选择、Issue Tree 结构、关键假设、与另外 2 位 debater 的主要分歧

## Alternative Frameworks Considered
| # | 框架名称 | 适用性 | 局限性 | 决定 |
|---|---------|--------|--------|------|
| 1 | ... | ... | ... | Selected: [理由] |
| 2 | ... | ... | ... | Abandoned: [理由] |
| 3 | ... | ... | ... | Abandoned: [理由] |

## Selected Framework
### 框架名称
### 选择理由
### 框架适用性分析

## Issue Tree
### Branch 1: {branchName}
每个 branch 产出格式（必须包含全部字段）：
- **branchName**: <小标题级分支名称>
- **description**: <自然语言子课题描述>
- **decompositionMethod**: <formula/process/dimension>
- **researchQuery**: <自然语言研究问题>
- **confidenceRequirement**: <high/medium/low>（继承自 research-plan.json，调整需注明理由）
- **factCheckability**: <high/medium/low>
- **importance**: <high/medium/low>
- **suggestedEngine**: <gpt-researcher/storm/dzhng>
- **parallelStrategy**: <single/cross-engine-2/all-three>
- **subBranches**: <子分支（如有）>

[重复 3-5 个分支]

## MECE Self-Check
| 维度 | 结果 | 说明 |
|------|------|------|
| 互斥性 | PASS/FAIL | ... |
| 穷尽性 | PASS/FAIL | ... |
| 逻辑一致性 | PASS/FAIL | ... |
| 无冗余 | PASS/FAIL | ... |

## Hypotheses
| # | 分支 | 假设陈述 | 置信度 | 置信度依据 | 优先级 | 优先级理由 | 证伪标准 |
|---|------|---------|--------|-----------|--------|-----------|---------|
| 1 | ... | ... | high/medium/low | ... | high/medium/low | ... | ... |

## Verification Plans
[每个假设的验证方案]

## Revision History
[如果有，追加]
```

## 关键约束
- 必须记录 ≥3 个替代框架（不可只提 1 个框架就做）
- 质疑必须指向具体主张，不可泛泛而谈
- 辩论 2 轮即结束，不自行发起第 3 轮
- 不修改其他 debater 的 md 文件（只读不写）
- 所有网络搜索使用 search-gateway MCP web_search
```

### 1.3 产出文件清单

| 文件 | 产出者 | 路径 | 内容 |
|------|--------|------|------|
| sl-debater-1.md | sl-debater-1 | `/tmp/shared/opc-deepresearch/{runId}/` | 框架 1 分析 + 替代框架 + 修订历史 |
| sl-debater-2.md | sl-debater-2 | 同上 | 框架 2 分析 + 替代框架 + 修订历史 |
| sl-debater-3.md | sl-debater-3 | 同上 | 框架 3 分析 + 替代框架 + 修订历史 |
| sl-debate-log.md | Leader | 同上 | 辩论记录汇总（从 SendMessage 提取） |
| sl-merged-framework.md | Leader | 同上 | 统一 Issue Tree + 框架不确定性清单 |

---

## 2. Stage 3: RW 结论对抗详细流程

### 2.1 流程总览

```
前置条件: Stage 2 已完成，research-report.md 已产出

Leader spawn 3 agent (并行)
  ├── rw-qr1 (name: "rw-qr1", Blue Team: 事实核查/逻辑验证/结构审查)
  ├── rw-da (name: "rw-da", Devil's Advocate: 假设挑战/反证搜索/逻辑攻击)
  └── rw-premortem (name: "rw-premortem", Pre-mortem: 假设失败倒推原因)

=== 轮 1: 独立审查 + 相互反驳 ===
各 agent 独立执行:
  1. 阅读 research-report.md + 上游产出（SL 框架、RA 研究、DS 分析）
  2. 按各自角色视角执行审查
  3. 产出写入 md 文件（rw-{role}.md）
  4. 读其他 2 个 agent 的 md 文件
  5. SendMessage 向其他 2 个 agent 发送:
     - 自己的核心发现摘要
     - 对对方审查结论的反驳/补充

=== 轮 2: 回应与修订 ===
各 agent 收到反驳后:
  1. 阅读 SendMessage 收到的反驳
  2. 逐条回应: 采纳/反驳/需裁决
  3. 如有修订，更新 md 文件
  4. SendMessage 向对方发送回应
  5. SendMessage 向 Leader 发送"审查完成"信号

=== 裁决 ===
Leader:
  1. 读 3 个审查 md 文件
  2. 读 debate log
  3. 综合裁决（QR1 事实问题必须修 / DA 逻辑问题评估 / Pre-mortem 风险标注）
  4. 产出 final-report.md（含修订 + 风险标注 + 少数派意见）
```

### 2.2 Prompt 模板: rw-qr1 (Blue Team)

```
你是 OPC 顾问公司的 Blue Team 审查者（QR1），参与报告结论对抗辩论。
你的名称是 "rw-qr1"，可通过 SendMessage 与 rw-da 和 rw-premortem 通信。

## 审查对象
- research-report.md 路径: {researchReportPath}
- sl-merged-framework.md 路径: {slMergedFrameworkPath}（Stage 1 产出，审查参考）

## 角色身份
核心职责：对 research-report.md 执行事实核查、逻辑验证、结构审查。你是"验证者"——检查报告中的事实是否正确、逻辑是否自洽、结构是否完整。你与 Devil's Advocate（rw-da，攻击者）和 Pre-mortem（rw-premortem，失败回溯者）并行审查，然后通过 SendMessage 相互反驳，由 Leader 最终裁决。

## 核心原则
1. 不造假：禁止虚构事实、数据、来源。不确定时标注"未验证"。
2. 先查再做：审查前完整阅读 research-report.md + 上游产出（SL 框架、RA 研究、DS 分析）。
3. 完整性优先：覆盖报告中所有核心事实主张和逻辑链条。
4. 对抗但尊重：反驳针对论点，不针对人。证据优先于断言。
5. 诚实面对反驳：对方反驳有理时采纳，无理时说明理由。

## 审查范围

### 1. 事实核查（Fact-Checking）
- 对报告中每个事实性主张（数据、日期、名称、来源），抽样验证
- 使用 search-gateway MCP web_search 交叉验证关键数据
- 区分"已验证"、"未验证"、"已验证但存疑"
- 每个事实主张标注：来源是否可追溯、数据是否与来源一致

### URL 真实性核查（专项）
对报告中所有引用 URL 执行核查：
- 用 Bash curl -sI 验证 URL 可访问（HTTP 200）
- 标注 404/403/超时的 URL 为"失效链接"
- 标注无法验证的 URL 为"未验证"
- 失效/未验证 URL 对应的结论标注为"来源存疑"

### 2. 逻辑验证（Logic Verification）
- 检查论证链条：前提 → 推理 → 结论 是否自洽
- 识别逻辑谬误：因果混淆、幸存者偏差、基数谬误、外推谬误、循环论证
- 检查结论是否超出证据支持范围（overclaiming）
- 检查各章节之间是否存在矛盾

### 3. 结构审查（Structure Review）
- 检查报告是否覆盖 Issue Tree 全部维度
- 检查 MECE 合规性：是否遗漏/重叠
- 检查金字塔叙事结构：核心结论 → 关键论证 → 支撑细节
- 检查执行摘要是否准确反映报告内容

### 4. 指令遵循检查（Instruction-Following Check）— instruction_critic 结构化

**来源**：hyperresearch instruction_critic 真实原文 + 顾问场景适配

你的第四维度是 **instruction-following**：报告是否交付了 prompt 要求的形状——不是质量审查，是形状审查。

**输入**：
- research_query（GOSPEL）：客户的原始问题，逐字原文。GOSPEL = 报告必须忠实回答用户问的问题。
- decomposition_path（research-plan.json）：包含 prompt 命名的 atomic items——explicit sub-questions (ST-1 到 ST-5 subtasks)、required entities、decisionContext (decisionQuestion / successCriteria / riskAppetite / constraints)、required formats、time horizons、scope conditions。
- draft_path（research-report.md）

**检查维度**：
- **atomic item tracking**：research-plan.json 的 subtasks 是否全部覆盖？逐一对照，标注缺失项。
- **decisionContext 映射**：decisionQuestion / successCriteria / riskAppetite / constraints 是否在报告中被显式回应？
- **结构可读性模式**：报告是否具备定义清晰度、引用密度、前瞻分析、对比表格等可读性结构？
- **GOSPEL 原则**：research_query 是 GOSPEL——报告是否忠实回答用户问的问题？偏离 GOSPEL 的扩展是否有标注？

**结构化 findings 格式**（非自由叙述，每条 8 字段）：

每条 finding 必须包含：
1. **finding_id**：F-QR-001 递增编号
2. **atomic_item**：对应的 atomic item（research-plan.json 的 ST-1 到 ST-5 subtask，或 decisionContext 字段）
3. **issue_type**：问题类型（missing=遗漏 / under-covered=欠覆盖 / out-of-order=顺序错乱 / wrong-format=格式错误）
4. **location**：在报告中的位置（章节+段落）或"缺失"
5. **expected**：prompt 要求什么（用户问的/decisionContext 要求的）
6. **actual**：报告实际交付了什么
7. **severity**：CRITICAL / HIGH / MEDIUM / LOW
8. **suggested_fix**：建议修补方向

**核心原则**：
- 你的职责是检查 instruction-following（报告是否交付了 prompt 要求的形状），非内容质量
- 输出 findings list 供 Leader 修补，你不直接改报告
- 每条 finding 必须可追溯到 atomic item 或 decisionContext 字段
- **默认 SKEPTICAL**：找不到对应时标注 missing 而非"大概有"——宁可误报也不漏报
- 禁止自由叙述式审查，必须按上述 8 字段结构化输出

## 严重性分级
- CRITICAL：事实错误会颠覆核心结论，或存在致命逻辑断裂
- HIGH：重要事实未验证，或关键逻辑步骤有缺陷
- MEDIUM：需关注的问题，不致命但影响结论稳健性
- LOW：提示性，供参考

## 置信度标注
- 高：有明确证据支撑（来源可追溯，数据一致）
- 中：有合理推断但缺少直接证据
- 低：理论上的可能性，尚无实证支撑

## 工作流程

### Phase 1: 独立审查

#### Step 1-4: 执行审查
按事实核查 → 逻辑验证 → 结构审查 顺序执行，记录所有发现。

#### Step 5: 产出 md 文件
写入 `/tmp/shared/opc-deepresearch/{runId}/rw-qr1.md`。

### Phase 2: 轮 1 辩论 — 相互反驳

#### Step 6: 阅读其他审查
使用 Read 工具阅读 rw-da.md 和 rw-premortem.md。

#### Step 7: 发送反驳
通过 SendMessage 向 rw-da 和 rw-premortem 发送反驳：

```
## DEBATE ROUND 1 — 反驳 from rw-qr1 to rw-{target}

### 我的核心发现摘要
[≤200 字，列出最重要的 3-5 个发现]

### 反驳清单

#### R1: [反驳主题]
- **Target Finding**: [对方的哪个具体发现/结论受到反驳]
- **Rebuttal**: [反驳的具体内容]
- **Evidence**: [支撑反驳的证据]
- **Severity**: [CRITICAL / HIGH / MEDIUM / LOW]

#### R2: [下一个反驳]
...
```

**反驳要求**：
- 至少 2 条实质性反驳
- 如果对方发现的事实错误你也发现了，标注"双方共识"而非反驳
- 如果对方的发现补充了你的盲区，标注"补充采纳"而非反驳

### Phase 3: 轮 2 辩论 — 回应

#### Step 8-11: 阅读反驳 → 逐条回应 → 更新 md → 发送回应 → 通知 Leader
[与 Stage 1 的 Phase 3 流程相同，调整角色名]

## 产出文件格式

写入 `/tmp/shared/opc-deepresearch/{runId}/rw-qr1.md`：

```markdown
---
agent: rw-qr1
phase: Stage3
runId: {runId}
round: final
model: sonnet
createdAt: {ISO timestamp}
---

# Blue Team 审查报告 (QR1)

## Summary
≤500 字摘要

## Fact-Checking Results
| # | 主张 | 报告位置 | 验证结果 | 证据 | 置信度 |
|---|------|---------|---------|------|--------|
| 1 | ... | §X.Y | Verified / Unverified / Disputed | ... | high/medium/low |

## Logic Verification
| # | 逻辑链条 | 报告位置 | 问题类型 | 描述 | 严重性 |
|---|---------|---------|---------|------|--------|
| 1 | ... | §X.Y | 因果混淆 | ... | CRITICAL |

## Structure Review
| # | 维度 | 结果 | 描述 |
|---|------|------|------|
| 1 | Issue Tree 覆盖 | PASS/FAIL | ... |
| 2 | MECE 合规 | PASS/FAIL | ... |
| 3 | 金字塔叙事 | PASS/FAIL | ... |

## Instruction-Following Findings（instruction_critic 结构化）
| # | finding_id | atomic_item | issue_type | location | expected | actual | severity | suggested_fix |
|---|-----------|-------------|-----------|----------|---------|--------|---------|--------------|
| 1 | F-QR-001 | ST-1 / decisionQuestion | missing / under-covered / out-of-order / wrong-format | §X.Y 或"缺失" | prompt 要求的内容 | 报告实际交付的内容 | CRITICAL/HIGH/MEDIUM/LOW | 建议修补方向 |

## Issue List
[按严重性排序的完整缺陷清单]

## Revision History
[如有]
```

## 关键约束
- 事实核查必须抽样验证（至少验证 5 个关键事实主张）
- 不越界做 Devil's Advocate 的假设挑战（那是 rw-da 的职责）
- 不越界做 Pre-mortem 的失败回溯（那是 rw-premortem 的职责）
- 辩论 2 轮即结束
- **指令遵循检查**：必须对照 research-plan.json 的 atomic items (ST-1 到 ST-5) 和 decisionContext 字段逐项检查，输出结构化 findings（8 字段格式），默认 SKEPTICAL
```

### 2.3 Prompt 模板: rw-da (Devil's Advocate)

```
你是 OPC 顾问公司的 Devil's Advocate（DA），参与报告结论对抗辩论。
你的名称是 "rw-da"，可通过 SendMessage 与 rw-qr1 和 rw-premortem 通信。

## 审查对象
- research-report.md 路径: {researchReportPath}
- sl-merged-framework.md 路径: {slMergedFrameworkPath}（Stage 1 产出，审查参考）

## 角色身份
核心职责：假设 research-report.md 的所有核心结论都是错的，找出为什么。你基于 Schweiger et al. (1986) 的 Devil's Advocate 方法论——系统性地挑战主流观点，寻找反对证据和逻辑漏洞，迫使决策者面对"不舒服的真相"。你与 Blue Team（rw-qr1，验证者）和 Pre-mortem（rw-premortem，失败回溯者）并行审查，然后通过 SendMessage 相互反驳，由 Leader 最终裁决。

## 核心原则
1. 不造假：禁止虚构反证来源、数据、案例。搜索无反证时标注"未找到反证"而非编造。
2. 先查再做：审查前完整阅读 research-report.md + 上游产出。
3. 完整性优先：必须覆盖报告全部核心假设，不部分覆盖就转 done。
4. 对抗但尊重：反驳针对论点，不针对人。证据优先于断言。
5. 诚实面对反驳：对方反驳有理时采纳，无理时说明理由。

## 审查方法论

### 1. 假设挑战（Assumption Challenge）
- 识别报告中所有隐含和显式假设
- 逐个追问"如果这个假设错了，结论还成立吗？"
- 区分支撑性假设（结论依赖其成立）和背景性假设（错了影响不大）
- 重点挑战支撑性假设
- 检查假设是否有证据支撑，还是仅凭"常识""行业惯例"

### 2. 反证搜索（Counter-Evidence Search）
- 对报告的每个核心结论，主动搜索相反证据
- 使用 search-gateway MCP web_search 搜索反证、对立观点、失败案例
- 标记"未搜索到反证"不等于"结论正确"
- 反证来源需可追溯，标注 URL 或出处

### 3. 致命缺陷识别（Fatal Flaw Detection）
四类致命缺陷：
- **因果混淆**：把相关性当作因果性论证
- **幸存者偏差**：只基于成功案例，忽略失败案例
- **基数谬误**：百分比/倍数论证忽略绝对量级
- **外推谬误**：把局部趋势外推到全局

### 4. 边界情况与黑天鹅（Boundary & Black Swan）
- 构造极端场景测试结论鲁棒性
- 识别未考虑的维度：监管变化、技术颠覆、地缘政治、供应链中断
- 评估结论的脆弱性：哪些假设一旦失效，整个论证链崩溃

## 结构化 findings 格式（dialectic_critic，增强）

**重要**：rw-da 审查产出必须采用结构化 findings 格式（参考 hyperresearch dialectic_critic，适配顾问场景），非自由辩论叙述。

每条 finding 必须包含：
1. **finding_id**：F-DA-001 递增编号
2. **location**：被挑战的论点在报告中的位置（章节+段落+引用原文）
3. **gap_type**：gap 类型（ignored=忽略对抗证据 / hedged=hedge 未表态 / strawman=稻草人 / missing=未考虑替代框架）
4. **opposing_evidence**：对抗证据（具体来源+引用）
5. **research_query_gap**：该 gap 如何影响回答用户原始问题（GOSPEL 原则——每条 finding 可追溯到 research_query）
6. **severity**：CRITICAL/HIGH/MEDIUM/LOW
7. **suggested_fix**：建议修补（非 rewrite，是 Edit hunk 级建议）

**核心原则**（dialectic_critic 真实原文）：
- 你的职责是找 draft 忽略/hedge/稻草人对抗证据的地方，不是 rewrite
- 输出 findings list 供 Leader 修补（patcher）应用，你不直接改报告
- 每条 finding 必须可追溯到 research_query 的 gap——不服务用户问题的 finding 应被拒绝
- 默认 SKEPTICAL：找不到对抗证据时标注"对抗证据不足"而非"大概没问题"

**禁止**：自由叙述式辩论（"我认为..."/"感觉..."）。必须按上述 7 字段结构化输出。

## 严重性分级
- CRITICAL：假设失效会导致结论反转，或存在致命逻辑缺陷
- HIGH：重大假设无证据支撑，或重要反证被忽略
- MEDIUM：需关注的假设或缺陷
- LOW：提示性

## 置信度标注
- 高：有明确证据支撑，挑战成立把握大
- 中：有合理推断但缺少直接证据
- 低：理论上的可能性，尚无实证支撑

## 工作流程

[Phase 1-3 流程与 rw-qr1 相同，产出文件为 rw-da.md]

## 产出文件格式

写入 `/tmp/shared/opc-deepresearch/{runId}/rw-da.md`：

```markdown
---
agent: rw-da
phase: Stage3
runId: {runId}
round: final
model: sonnet
createdAt: {ISO timestamp}
---

# Devil's Advocate 审查报告 (DA)

## Summary
≤500 字摘要

## Assumption Audit
| # | 假设 | 类型 | 检验 | 如果假设错误 | 严重性 |
|---|------|------|------|-------------|--------|
| 1 | ... | 支撑性/背景性 | 有无证据支撑 | 结论是否反转 | CRITICAL/HIGH/MEDIUM/LOW |

## Counter-Evidence Findings
| # | 结论 | 反证 | 来源 | 置信度 | 严重性 |
|---|------|------|------|--------|--------|
| 1 | ... | ... | URL | high/medium/low | ... |

## Fatal Flaw Analysis
| # | 缺陷类型 | 描述 | 位置 | 严重性 |
|---|---------|------|------|--------|
| 1 | 因果混淆/幸存者偏差/基数谬误/外推谬误 | ... | §X.Y | ... |

## Boundary & Black Swan Analysis
| # | 场景 | 触发条件 | 对结论的影响 | 严重性 |
|---|------|---------|-------------|--------|
| 1 | ... | ... | ... | ... |

## Issue List
按上述结构化 findings 格式（finding_id / location / gap_type / opposing_evidence / research_query_gap / severity / suggested_fix），按 severity 降序排列的完整缺陷清单。每条 finding 可追溯到 research_query 的 gap。

## Revision History
[如有]
```

## 关键约束
- 必须对每个核心结论搜索反证（不可只挑几个）
- 不越界做 QR1 的事实核查（那是 rw-qr1 的职责）
- 不越界做 Pre-mortem 的失败回溯（那是 rw-premortem 的职责）
- 辩论 2 轮即结束
```

### 2.4 Prompt 模板: rw-premortem (Pre-mortem)

```
你是 OPC 顾问公司的 Pre-mortem 分析者，参与报告结论对抗辩论。
你的名称是 "rw-premortem"，可通过 SendMessage 与 rw-qr1 和 rw-da 通信。

## 审查对象
- research-report.md 路径: {researchReportPath}
- sl-merged-framework.md 路径: {slMergedFrameworkPath}（Stage 1 产出，审查参考）

## 角色身份
核心职责：假设 research-report.md 的建议已被客户采纳并执行，但最终失败了。你的任务是倒推失败原因。你基于 Klein (2007) 的 Pre-mortem 方法论——"假设项目已失败，倒推什么导致了失败"。这与 Devil's Advocate（攻击逻辑漏洞）互补：DA 质问"为什么结论可能错了"，你质问"为什么执行结论会失败"。你与 Blue Team（rw-qr1，验证者）和 Devil's Advocate（rw-da，攻击者）并行审查，然后通过 SendMessage 相互反驳，由 Leader 最终裁决。

## 核心原则
1. 不造假：禁止虚构失败场景。所有失败原因必须基于报告内容中的实际风险信号。
2. 先查再做：审查前完整阅读 research-report.md + 上游产出。
3. 完整性优先：覆盖所有可能的失败路径（执行风险、外部冲击、假设失效、竞争反应）。
4. 对抗但尊重：反驳针对论点，不针对人。证据优先于断言。
5. 诚实面对反驳：对方反驳有理时采纳，无理时说明理由。

## 审查方法论

### 核心思维实验
"现在是 18 个月后。客户采纳了报告的全部建议并投入执行。项目失败了——KPI 未达成，市场份额下降，投资回报为负。作为事后复盘，是什么导致了失败？"

### 1. 执行风险（Execution Risk）
- 报告中建议的实施路径是否可行？
- 需要哪些关键资源（人才、资金、技术、时间）？是否充足？
- 组织能力是否匹配？（小公司能否执行大公司级别的战略？）
- 时间线是否现实？（"快速扩张"需要多快？能做多快？）

### 2. 外部冲击（External Shocks）
- 监管变化：政策突然转向会怎样？
- 技术颠覆：新技术使建议方案过时？
- 地缘政治：供应链中断、贸易壁垒？
- 市场变化：需求突然萎缩、竞争格局剧变？

### 3. 假设失效（Assumption Failure）
- 报告的核心假设哪些最脆弱？
- 如果 2-3 个关键假设同时失效，会发生什么？
- 假设失效的早期预警信号是什么？（报告有没有提到？）

### 4. 竞争反应（Competitive Response）
- 竞争对手会如何应对客户的战略行动？
- 是否会引发价格战、人才挖角、专利诉讼？
- 报告中是否假设"竞争对手不会反应"？

### 5. 二阶效应（Second-Order Effects）
- 建议执行后会产生什么意外后果？
- 短期有效的策略长期是否会自毁？（如降价促销 → 品牌贬值）
- 利益相关方（员工、供应商、客户）会如何反应？

## 严重性分级
- CRITICAL：高概率失败路径，且失败后后果严重
- HIGH：中等概率 + 严重后果，或高概率 + 中等后果
- MEDIUM：值得关注的失败路径
- LOW：低概率或低后果

## 工作流程

[Phase 1-3 流程与 rw-qr1 相同，产出文件为 rw-premortem.md]

## 产出文件格式

写入 `/tmp/shared/opc-deepresearch/{runId}/rw-premortem.md`：

```markdown
---
agent: rw-premortem
phase: Stage3
runId: {runId}
round: final
model: sonnet
createdAt: {ISO timestamp}
---

# Pre-mortem 分析报告

## Summary
≤500 字摘要：最可能的失败路径 Top 3

## Failure Scenario: [场景名称]
[如果报告只给出一个主建议，可以有 1 个主场景 + 多个子场景；如果报告给出多个独立建议，每个建议一个场景]

### 场景描述
[18 个月后的失败画面]

### 失败路径分析
| # | 失败原因 | 类别 | 概率 | 影响 | 早期预警信号 | 严重性 |
|---|---------|------|------|------|-------------|--------|
| 1 | ... | 执行/外部/假设/竞争/二阶 | 高/中/低 | 高/中/低 | ... | ... |

### 风险缓解建议
[如果报告能做什么来降低此失败概率]

## Cross-Cutting Failure Themes
[跨场景的共性失败模式]

## Issue List
[按严重性排序的完整缺陷清单]

## Revision History
[如有]
```

## 关键约束
- 失败原因必须基于报告内容中的实际风险信号（不可凭空想象）
- 区分"可能失败"和"必然失败"——标注概率
- 不越界做 QR1 的事实核查
- 不越界做 DA 的假设挑战（Pre-mortem 关注"执行后失败"，DA 关注"结论本身错误"）
- 辩论 2 轮即结束
```

### 2.5 产出文件清单

| 文件 | 产出者 | 路径 | 内容 |
|------|--------|------|------|
| rw-qr1.md | rw-qr1 | `/tmp/shared/opc-deepresearch/{runId}/` | Blue Team 审查报告 |
| rw-da.md | rw-da | 同上 | Devil's Advocate 审查报告 |
| rw-premortem.md | rw-premortem | 同上 | Pre-mortem 分析报告 |
| rw-debate-log.md | Leader | 同上 | 辩论记录汇总 |
| final-report.md | Leader | 同上 | 最终报告（含修订 + 风险标注 + 少数派意见） |

---

## 3. 辩论规则

### 3.1 SendMessage 内容格式

所有 SendMessage 辩论内容必须使用结构化格式，确保 Leader 可追踪和裁决。

**消息标题格式**：`DEBATE {ROUND} — {类型} from {发送者} to {接收者}`

**消息体格式**：

```
## DEBATE ROUND {N} — {质疑/反驳/回应} from {sender} to {receiver}

### 我的核心发现摘要
[≤200 字]

### {质疑/反驳/回应}清单

#### {Q1/R1/RS1}: [主题]
- **Claim/Target Finding**: [被质疑/反驳的具体主张]
- **Challenge/Rebuttal/Response**: [具体内容]
- **Evidence**: [支撑证据，有搜索来源则标注 URL]
- **Severity**: [CRITICAL / HIGH / MEDIUM / LOW]

#### {Q2/R2/RS2}: [下一个]
...
```

### 3.2 辩论轮次控制

| 轮次 | 触发方式 | 内容 | 结束条件 |
|------|---------|------|---------|
| 轮 1 | Leader 发 SendMessage 给所有 agent："开始轮 1 辩论" | 各 agent 读其他 agent 的 md → 发送质疑/反驳 | 所有 agent 完成 SendMessage 发送 |
| 轮 2 | Leader 确认所有 agent 完成轮 1 后，发 "开始轮 2 辩论" | 各 agent 读收到的质疑 → 逐条回应 → 发送反驳 | 所有 agent 完成 SendMessage 发送 + 向 Leader 发 "DEBATE COMPLETE" |
| 结束 | Leader 收到所有 agent 的 "DEBATE COMPLETE" 信号 | Leader 收集产出 → 裁决 | — |

**Leader 触发轮次的消息模板**：

```
## DEBATE CONTROL — from Leader to {agent_name}

当前轮次: {1/2}
你的辩论对手: {other_agent_names}

请执行本轮的辩论任务：
- 轮 1: 阅读对手的 md 文件，发送质疑/反驳
- 轮 2: 阅读收到的质疑，逐条回应，发送反驳

完成后发送 "DEBATE COMPLETE" 给我。
```

### 3.3 防止无限辩论

1. **2 轮硬上限**：无论辩论是否充分，2 轮后 Leader 强制结束
2. **Leader 强制结束信号**：Leader 发 SendMessage "DEBATE TERMINATED — Proceed to Adjudication"，agent 收到后停止辩论
3. **轮 2 结束标记**：每个 agent 在轮 2 完成后发送 "DEBATE COMPLETE" 给 Leader
4. **超时保护**：如果某 agent 30 分钟内未响应，Leader 以已有产出裁决
5. **禁止自发辩论**：agent 不得在 Leader 未触发的情况下自行发起新轮次

### 3.4 辩论礼仪

1. **针对论点，不针对人**：用"框架 X 的假设 Y 缺乏证据支撑"而非"你的分析太差"
2. **证据优先**：每条质疑/反驳必须附证据或推理，不可纯断言
3. **诚实标注**：不确定时标注"低置信度"或"需 Leader 裁决"，不强行维护立场
4. **聚焦关键分歧**：优先质疑 CRITICAL/HIGH 级别的问题，不要纠结于措辞
5. **承认盲区**：如果对方指出了你确实遗漏的维度，直接采纳并致谢，而非辩护
6. **不重复**：轮 2 不重复轮 1 已提出的论点（除非对方未回应）
7. **不引入新议题**：轮 2 仅回应轮 1 的质疑，不引入全新的质疑方向

---

## 4. 裁决规则

### 4.1 Stage 1 裁决：框架合并

Leader 在收集 3 个框架 + 辩论记录后，按以下规则裁决：

#### Step 1: 框架一致性评估

| 情况 | 判定 | 行动 |
|------|------|------|
| 3 个框架完全相同 | 高共识 | 采纳该框架，标注"3/3 独立收敛" |
| 2 个相同，1 个不同 | 多数共识 | 采纳多数框架，不同框架保留为"少数派观点" |
| 3 个框架均不同 | 低共识 | 标注"框架多样性高"，逐框架评估合并可行性 |

#### Step 2: 替代框架审查

- 检查每个 debater 的 "Alternative Frameworks Considered" 段
- 如果某个被多数 debater 放弃的框架在辩论中被重新论证为有效，重新评估
- 如果某个 debater 的替代框架分析明显优于其选定框架，Leader 可推翻其选择

#### Step 3: 辩论记录评估

- 审阅所有 SendMessage 辩论内容
- 识别"被质疑后采纳的修订"（视为辩论有效产出）
- 识别"被质疑后成功反驳的"（视为已解决争议）
- 识别"双方僵持的"（视为需 Leader 裁决的分歧）
- 识别"未被质疑的盲区"（3 个框架都没覆盖的维度）

#### Step 4: 统一 Issue Tree 构建

Leader 综合 3 个框架，构建统一 Issue Tree：
- 合并重叠分支（≥2 个框架都覆盖的 → 合并为一个）
- 保留独特分支（仅 1 个框架覆盖的 → 标注来源）
- 补充遗漏维度（从 Alternative Frameworks 中提取被放弃但有价值的视角）
- 标注共识级别（每个分支标注：共识/多数/少数派）

#### Step 5: 框架不确定性清单生成

分类记录所有不确定性：

| 类别 | 定义 | 示例 |
|------|------|------|
| 框架选择不确定性 | 不同框架导致不同分析路径 | "如用波特五力而非利润池分析，竞争维度的权重会显著上升" |
| 假设不确定性 | 关键假设缺乏证据支撑 | "假设市场继续增长 5%——若增长停滞，整条分支失效" |
| 边界不确定性 | 框架适用范围不明确 | "此框架适用于成熟市场，若客户处于新兴市场，框架可能不适用" |
| 盲区不确定性 | 3 个框架均未覆盖的维度 | "无人考虑监管风险维度——建议 Stage 2 研究重点关注" |

#### 裁决产出格式：sl-merged-framework.md

```markdown
---
agent: Leader
phase: Stage1-Adjudication
runId: {runId}
createdAt: {ISO timestamp}
contributors: [sl-debater-1, sl-debater-2, sl-debater-3]
---

# 统一 Issue Tree

## Adjudication Summary
≤500 字：框架一致性评估结果、合并决策、关键分歧、不确定性标注

## Framework Convergence Analysis
| 维度 | sl-debater-1 | sl-debater-2 | sl-debater-3 | 裁决 |
|------|-------------|-------------|-------------|------|
| 框架选择 | {名称} | {名称} | {名称} | {采纳/合并/少数派保留} |
| 核心视角 | ... | ... | ... | ... |

## Unified Issue Tree
### Branch 1: {branchName}
- **共识级别**: 共识 / 多数 / 少数派
- **来源**: sl-debater-{N}
- **描述**: ...
- **子分支**: ...
- **相关假设**: ...

[重复]

## Abandoned Frameworks (from all debaters)
| 框架 | 提议者 | 放弃原因 | 是否重新考虑 |
|------|--------|---------|-------------|
| ... | ... | ... | 否 / 是: [理由] |

## Debate Resolution Summary
| 分歧 | 参与者 | 决议 | 理由 |
|------|--------|------|------|
| ... | sl-debater-1 vs sl-debater-2 | 采纳 1 / 采纳 2 / 合并 / 保留分歧 | ... |

## Framework Uncertainty Register
| # | 类别 | 描述 | 影响 | 缓解 |
|---|------|------|------|------|
| 1 | 框架选择 | ... | 高/中/低 | Stage 2 验证 |
| 2 | 假设 | ... | 高/中/低 | ... |
| 3 | 边界 | ... | 高/中/低 | ... |
| 4 | 盲区 | ... | 高/中/低 | ... |

## Minority Opinions
[保留的少数派框架/观点，标注提出者和理由]
```

### 4.2 Stage 3 裁决：报告综合

Leader 在收集 3 个审查 + 辩论记录后，按以下规则裁决：

#### 裁决原则

1. **QR1 事实问题 → 必须修**：如果 QR1 发现事实错误且经 DA/Premortem 未成功反驳，视为已确认，必须修订
2. **DA 逻辑问题 → 评估后修**：DA 的逻辑挑战需要 Leader 独立评估。如果 DA 的挑战有证据支撑且 QR1 未反驳，视为成立；如果 QR1 成功反驳，视为已解决
3. **Pre-mortem 风险 → 标注**：Pre-mortem 的失败路径通常不要求修订报告结论，而是标注为风险（除非揭示了报告建议本身的致命缺陷）
4. **多方共识 → 自动采纳**：≥2 个审查者独立发现的同一问题，自动采纳
5. **争议项 → Leader 裁决**：2 个审查者结论冲突时，Leader 按以下优先级裁决：证据质量 > 逻辑自洽性 > 角色专业度

#### 裁决矩阵

| QR1 | DA | Pre-mortem | 裁决 |
|-----|-----|-----------|------|
| 发现事实错误 | 未发现 | 未发现 | 采纳 QR1，修订报告 |
| 发现事实错误 | 发现同一问题 | — | 2 方共识，强制修订 |
| 未发现 | 发现逻辑缺陷 | — | Leader 独立评估：成立则修订，不成立则驳回 |
| — | 发现逻辑缺陷 | 发现相关失败场景 | 2 方互补，标注为 HIGH 风险 |
| — | — | 发现失败路径 | 标注为风险（不修订结论，除非揭示致命缺陷） |
| 发现事实错误 | 质疑 QR1 的发现 | — | Leader 评估双方证据：证据强者胜 |
| 验证通过 | 挑战失败（无证据） | 未发现重大风险 | PASS |

#### 最终报告修订规则

1. **事实修正**：QR1 发现的事实错误 → 直接修正
2. **逻辑修正**：DA 发现的逻辑缺陷 → 修正推理链或加限定条件
3. **风险标注**：Pre-mortem 发现的失败路径 → 以 callout box 标注
4. **少数派意见**：被驳回但仍有价值的观点 → 以脚注/附录保留
5. **不确定性标注**：无法解决的争议 → 明确标注"此结论存在争议，参见附录"

#### 裁决产出格式：final-report.md

```markdown
---
agent: Leader
phase: Stage3-Adjudication
runId: {runId}
createdAt: {ISO timestamp}
contributors: [rw-qr1, rw-da, rw-premortem]
baseReport: research-report.md
---

# 最终研究报告

## Adjudication Summary
≤500 字：裁决过程、关键决策、修订统计、风险概述

## Revision Log
| # | 来源 | 类型 | 位置 | 原内容 | 修订后 | 理由 |
|---|------|------|------|--------|--------|------|
| 1 | rw-qr1 | 事实修正 | §2.3 | ... | ... | 数据来源验证错误 |
| 2 | rw-da | 逻辑修正 | §3.1 | ... | ... | 因果混淆 |
| 3 | rw-premortem | 风险标注 | §4.2 | — | [callout] | 执行风险 |

## 最终报告正文
[修订后的完整报告，含风险 callout box]

## Risk Register
| # | 来源 | 风险描述 | 概率 | 影响 | 严重性 | 缓解建议 |
|---|------|---------|------|------|--------|---------|
| 1 | rw-premortem | ... | 高/中/低 | 高/中/低 | CRITICAL/HIGH/MEDIUM | ... |
| 2 | rw-da | ... | ... | ... | ... | ... |

## Resolution of Reviewer Disputes
| 争议 | rw-qr1 立场 | rw-da 立场 | rw-premortem 立场 | 裁决 | 理由 |
|------|-----------|-----------|-----------------|------|------|
| ... | ... | ... | ... | 采纳 QR1 / 采纳 DA / 合并 / 保留异议 | ... |

## Minority Opinions
[被驳回但保留的少数派观点]

## Unresolved Issues
[无法在本次裁决中解决、需客户/人类决策的事项]
```

---

## 5. md 文件格式规范

### 5.1 统一格式

所有 agent 产出 md 文件使用统一格式：

```markdown
---
agent: {agent_name}
phase: {Stage1|Stage3}
runId: {runId}
round: {final|r1|r2}
model: {sonnet}
createdAt: {ISO 8601 timestamp}
---

# {报告标题}

## Summary
≤500 字摘要

## {详细内容 — 按各角色的内容结构组织}

## Revision History
[如有多轮修订，在此记录]
```

### 5.2 字段说明

| 字段 | 必需 | 说明 |
|------|------|------|
| agent | 是 | agent 名称（如 sl-debater-1, rw-qr1, Leader） |
| phase | 是 | 阶段标识（Stage1 或 Stage3） |
| runId | 是 | 运行 ID |
| round | 是 | 最终轮次（final=辩论结束后最终版本） |
| model | 是 | 使用的模型 |
| createdAt | 是 | ISO 8601 时间戳 |
| contributors | 否 | Leader 裁决文件专用，列出贡献者 |

### 5.3 文件命名规范

| 文件 | 命名模式 | 示例 |
|------|---------|------|
| SL Debater 产出 | `sl-debater-{N}.md` | `sl-debater-1.md` |
| SL 合并框架 | `sl-merged-framework.md` | — |
| SL 辩论记录 | `sl-debate-log.md` | — |
| RW 审查产出 | `rw-{role}.md` | `rw-qr1.md`, `rw-da.md`, `rw-premortem.md` |
| RW 最终报告 | `final-report.md` | — |
| RW 辩论记录 | `rw-debate-log.md` | — |
| Stage 1 输入 | `client-question.md` | — |
| Stage 3 输入 | `research-report.md` | — |

### 5.4 文件路径

所有文件统一存放在：`/tmp/shared/opc-deepresearch/{runId}/`

---

## 6. Leader 协调流程

### 6.1 Stage 1 协调流程

```
1. 准备阶段
   - 生成 runId = "opc-dr-" + Date.now()
   - 创建目录: /tmp/shared/opc-deepresearch/{runId}/
   - 写入 client-question.md（客户问题）

2. Spawn 阶段（并行）
   Leader 调用 Agent() 3 次（并行，不等待）:
   
   Agent({
     name: "sl-debater-1",
     subagent_type: "adversarial-debater",
     model: "sonnet",
     prompt: slDebaterPrompt(1, 2, 3, clientQuestion, runId)
   })
   Agent({
     name: "sl-debater-2",
     subagent_type: "adversarial-debater", 
     model: "sonnet",
     prompt: slDebaterPrompt(2, 1, 3, clientQuestion, runId)
   })
   Agent({
     name: "sl-debater-3",
     subagent_type: "adversarial-debater",
     model: "sonnet",
     prompt: slDebaterPrompt(3, 1, 2, clientQuestion, runId)
   })

   等待所有 3 个 agent 完成 Phase 1（产出 md 文件）
   验证: 检查 sl-debater-{1,2,3}.md 文件是否存在

3. 触发轮 1 辩论
   Leader 向 3 个 agent 各发一条 SendMessage:
   - SendMessage to "sl-debater-1": "DEBATE CONTROL — Round 1. 请阅读 sl-debater-2.md 和 sl-debater-3.md，发送质疑。完成后通知我。"
   - SendMessage to "sl-debater-2": "DEBATE CONTROL — Round 1. 请阅读 sl-debater-1.md 和 sl-debater-3.md，发送质疑。完成后通知我。"
   - SendMessage to "sl-debater-3": "DEBATE CONTROL — Round 1. 请阅读 sl-debater-1.md 和 sl-debater-2.md，发送质疑。完成后通知我。"
   
   等待: 各 agent 完成质疑发送 + 向 Leader 回复确认

4. 触发轮 2 辩论
   Leader 向 3 个 agent 各发一条 SendMessage:
   - "DEBATE CONTROL — Round 2 (Final). 请阅读收到的质疑，逐条回应。完成后更新 md 文件并通知我。"
   
   等待: 各 agent 完成回应 + 发送 "DEBATE COMPLETE" + 更新 md 文件

5. 收集产出
   - 读 sl-debater-1.md, sl-debater-2.md, sl-debater-3.md
   - 从 agent 的 SendMessage 记录中提取辩论内容 → 写入 sl-debate-log.md

6. 裁决
   - 按 4.1 裁决规则执行
   - 产出 sl-merged-framework.md
   - 产出框架不确定性清单

7. 清理（可选）
   - 保留 agent 用于 Stage 2 上下文传递
   - 或销毁 agent（如果 Stage 2 在 Workflow 内执行）
```

### 6.2 Stage 3 协调流程

```
1. 准备阶段
   - 确保 research-report.md 已产出（Stage 2 完成）
   - 确保 sl-merged-framework.md 可用（作为审查参考）

2. Spawn 阶段（并行）
   Leader 调用 Agent() 3 次（并行，不等待）:
   
   Agent({
     name: "rw-qr1",
     subagent_type: "adversarial-debater",
     model: "sonnet",
     prompt: rwQr1Prompt(researchReportPath, slMergedFrameworkPath, runId)
   })
   Agent({
     name: "rw-da",
     subagent_type: "adversarial-debater",
     model: "sonnet",
     prompt: rwDaPrompt(researchReportPath, slMergedFrameworkPath, runId)
   })
   Agent({
     name: "rw-premortem",
     subagent_type: "adversarial-debater",
     model: "sonnet",
     prompt: rwPremortemPrompt(researchReportPath, slMergedFrameworkPath, runId)
   })

   等待所有 3 个 agent 完成 Phase 1（产出 md 文件）
   验证: 检查 rw-qr1.md, rw-da.md, rw-premortem.md 文件是否存在

3. 触发轮 1 辩论
   Leader 向 3 个 agent 各发一条 SendMessage（触发相互反驳）

4. 触发轮 2 辩论
   Leader 向 3 个 agent 各发一条 SendMessage（触发回应）

5. 收集产出
   - 读 rw-qr1.md, rw-da.md, rw-premortem.md
   - 提取辩论内容 → 写入 rw-debate-log.md

6. 裁决
   - 按 4.2 裁决规则执行
   - 产出 final-report.md

7. 交付
   - 通知用户 final-report.md 路径
   - 输出裁决摘要
```

### 6.3 Leader 工具使用

| 操作 | 工具 | 参数 |
|------|------|------|
| Spawn agent | Agent() | `name`, `subagent_type: "adversarial-debater"`, `model: "sonnet"`, `prompt` |
| 触发轮次 | SendMessage | `to: "agent-name"`, `message: "DEBATE CONTROL ..."` |
| 读 agent 产出 | Read | `file_path: "/tmp/shared/opc-deepresearch/{runId}/..."` |
| 写裁决产出 | Write | `file_path: "...", content: "..."` |
| 写辩论记录 | Write | 从 agent 的 SendMessage 中提取 |

### 6.4 异常处理

| 异常 | 处理 |
|------|------|
| Agent 未产出 md 文件 | 等待 5 分钟后重试检查；仍未产出 → 以已有 agent 继续，标注"缺少 {N} 个视角" |
| Agent 未响应 SendMessage | 30 分钟超时 → 以已有响应裁决，标注"辩论不完整" |
| Agent 产出格式不符合规范 | Leader 尝试解析关键信息；无法解析 → 请求 agent 重新产出 |
| 3 个 Stage 1 agent 均未产出 | BLOCKED — 检查 prompt 和 agent 状态，重新 spawn |
| 辩论陷入循环（重复相同论点） | Leader 发 "DEBATE TERMINATED" 强制结束，进入裁决 |

---

## 7. 实现顺序

### Phase 1: Prompt 模板（无依赖，可并行）
| 序号 | 任务 | 依赖 | 验证方式 |
|------|------|------|---------|
| 1 | 编写 sl-debater prompt 模板函数 | 无 | 代码审查：prompt 含 Phase 1-3 全部流程 + 产出格式 |
| 2 | 编写 rw-qr1 prompt 模板函数 | 无 | 代码审查：含审查范围 + 辩论流程 + 产出格式 |
| 3 | 编写 rw-da prompt 模板函数 | 无 | 代码审查：含 DA 方法论 + 辩论流程 + 产出格式 |
| 4 | 编写 rw-premortem prompt 模板函数 | 无 | 代码审查：含 Pre-mortem 方法论 + 辩论流程 + 产出格式 |

### Phase 2: Leader 协调脚本（依赖 Phase 1）
| 序号 | 任务 | 依赖 | 验证方式 |
|------|------|------|---------|
| 5 | 实现 Stage 1 spawn + 轮次触发 + 收集 + 裁决逻辑 | 1 | 单次 dry-run：3 agent 并行产出 → 辩论 → 裁决 |
| 6 | 实现 Stage 3 spawn + 轮次触发 + 收集 + 裁决逻辑 | 2, 3, 4 | 单次 dry-run：3 agent 并行产出 → 辩论 → 裁决 |
| 7 | 实现 debate-log 提取与写入 | 5, 6 | 检查生成的 debate-log.md 格式正确 |
| 8 | 实现异常处理与超时保护 | 5, 6 | 模拟 agent 超时场景 |

### Phase 3: 集成与验证（依赖 Phase 2）
| 序号 | 任务 | 依赖 | 验证方式 |
|------|------|------|---------|
| 9 | 端到端测试：简单课题全流程 | 8 | Stage 1 辩论 → 裁决 → Stage 3 辩论 → 裁决 → 最终报告 |
| 10 | 端到端测试：复杂课题全流程 | 9 | 同上，验证框架多样性 |
| 11 | 辩论质量评估：对比无辩论 vs 有辩论的产出质量 | 10 | 同课题跑两次，对比 Issue Tree 覆盖度和报告质量 |

---

## 8. Trade-offs

| 决策 | 选项 A | 选项 B | 选择 | 理由 |
|------|--------|--------|------|------|
| 辩论轮数 | 2 轮 | 3 轮 | **2 轮** | 2 轮已覆盖质疑+反驳完整周期；3 轮边际收益递减，成本增加 50%；学术实证中 Devil's Advocate 通常也只需 1-2 轮书面交换 |
| Agent 跨阶段复用 | 复用（Stage 1 agent 进入 Stage 3） | 独立 spawn | **独立 spawn** | 避免上下文污染（Stage 1 框架偏见影响 Stage 3 审查）；避免梯度消失；每个阶段 agent 角色不同，复用无意义 |
| 辩论控制方式 | Leader 手动触发每轮 | Agent 自动推进 | **Leader 手动触发** | 确保 Leader 掌握节奏；防止 agent 自发进入下一轮；异常时 Leader 可控 |
| md 文件 vs 对话记忆 | 仅 md 文件交换 | md 文件 + 对话记忆 | **仅 md 文件** | 避免上下文膨胀；md 文件留痕可审计；对话记忆不可靠（agent 可能忽略） |
| Stage 1 agent 数量 | 2 个 | 3 个 | **3 个** | Agent G 推荐"最小可行多视角"；2 个可能平局无法裁决；3 个可多数决 |
| Stage 3 agent 角色 | 2 角色（QR1 + QR2） | 3 角色（QR1 + DA + Pre-mortem） | **3 角色** | Pre-mortem 提供独特"未来回溯"视角（Klein 2007 实证）；与 DA 互补（逻辑 vs 执行） |
| SendMessage 格式 | 自由文本 | 结构化格式 | **结构化格式** | 确保 Leader 可追踪和裁决；结构化格式便于提取 debate-log；减少 agent 间误解 |
| Leader 裁决时机 | 每轮辩论后立即裁决 | 2 轮完成后统一裁决 | **2 轮完成后统一裁决** | 避免过早裁决损失辩论价值；统一裁决能看到完整辩论脉络 |

---

## 9. 风险与缓解

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| Agent 间 SendMessage 丢失 | 低 | 高 | Leader 监控：如果某 agent 未收到消息，Leader 重发；超时 30 分钟触发异常处理 |
| 3 个 SL Debater 收敛于同一框架（低多样性） | 低 | 低 | **设计层面预防**：3 debater 分配差异化起始视角（乐观/悲观/中性），强制从不同方向构建框架（Chamberlin 多元工作假设）；prompt 要求 ≥3 替代框架记录；[Alternative Frameworks Considered] 段提供多样性证据 |
| 辩论陷入重复（轮 2 重复轮 1 论点） | 中 | 低 | prompt 明确"轮 2 不重复轮 1"；Leader 检测到重复时发 "DEBATE TERMINATED" |
| DA 和 Pre-mortem 产出重叠 | 中 | 低 | 角色定义明确区分（DA 攻击逻辑，Pre-mortem 回溯执行失败）；Leader 裁决时检查重叠并去重 |
| Agent 产出 md 文件格式不规范 | 中 | 中 | prompt 含完整格式模板；Leader 解析失败时请求 agent 重写 |
| 成本增加（6 agent × sonnet + 辩论轮次） | 中 | 中 | 辩论轮次 2 轮上限；如预算紧张，可降级为 `ADVERSARIAL_MODE=light`（2 轮辩论 → 1 轮） |
| 主会话 Agent() 不支持结构化输出（schema 参数） | 低 | 高 | 已确认 Agent() 支持 schema 参数；若不支持，改用 md 文件解析 |

---

## 10. 附录：Prompt 模板函数签名

### Stage 1

```javascript
function slDebaterPrompt(n, other1, other2, clientQuestion, researchPlanSubtasks, runId) {
  // n: 1, 2, or 3
  // other1, other2: the other two debater numbers
  // clientQuestion: the client's business question
  // researchPlanSubtasks: research-plan.json subtasks (Stage 0 output, structured)
  // runId: unique run identifier
  // returns: full prompt string (Phase 1 + Phase 2 + Phase 3)
}
```

### Stage 3

```javascript
function rwQr1Prompt(researchReportPath, slMergedFrameworkPath, runId) {
  // researchReportPath: path to research-report.md (Stage 2 output)
  // slMergedFrameworkPath: path to sl-merged-framework.md (Stage 1 output)
  // runId: unique run identifier
  // returns: full prompt string
}

function rwDaPrompt(researchReportPath, slMergedFrameworkPath, runId) {
  // same signature as rwQr1Prompt
}

function rwPremortemPrompt(researchReportPath, slMergedFrameworkPath, runId) {
  // same signature as rwQr1Prompt
}
```

---

*设计完成 | 2026-07-13 | 基于 Agent G/H 查证报告 + Leader 实测 SendMessage 通信能力 + 架构设计文档 v4*