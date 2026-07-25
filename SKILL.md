---
name: opc-deepresearch
description: OPC 顾问方法论驱动的对抗式深度调研。5 阶段流程：需求澄清→SL 框架对抗(teammate 辩论)→中间研究(workflow 三引擎)→RW 结论对抗(teammate 辩论)→输出。用于需要深度调研+结构化报告+对抗验证的课题。
---

# OPC Deep Research

> **方案 B 架构**：主会话 teammate 辩论（Stage 1/3）+ Workflow 中间研究（Stage 2），实现对抗式深度调研，SAST 理论忠实度 75-85%（DA/Pre-mortem 高忠实 88-92%，ACH 矩阵待完善，Chamberlin 视角分配已优化）。

## When to Activate

- 用户说 "深度调研 X"、"OPC 调研 X"、"研究 X 并出报告"
- 用户调用 `/opc-deepresearch "课题"`
- 需要结构化报告 + 完整引用链 + 对抗验证的深度研究课题
- 战略决策、技术选型、市场分析、可行性评估等需要多视角验证的课题

## 运行模式选择

OPC DeepResearch 提供两种运行模式，对应不同的场景需求。两者**完全分离**，不混合使用——不在 `run-dag.js` 一键流程内插入 teammate 辩论。

### 两种模式定义

| 模式 | 执行方式 | 核心机制 | 质量基线 | 可复现性 |
|------|---------|---------|---------|---------|
| **纯 DAG 模式** | `run-dag.js` 一键 CLI | Workflow parallel + pipeline，确定性执行 | ~80% | 高（同条件可重复） |
| **teammate SOP 模式** | Leader 主会话手动 spawn adversarial-debater，多轮 SendMessage 辩论 | Stage 1 SL 框架对抗 + Stage 3 RW 结论对抗（3 对 3 双向辩论） | ~95% | 低（多轮辩论有随机性，不可复现） |

**纯 DAG 模式**是开源默认入口。`run-dag.js` 将 5 环节串联为单次 CLI 调用，用户无需了解 Leader/teammate/SendMessage 机制即可获得完整报告。流程确定性强，同条件（固定 seed）可重复产出，适合 CI 集成和自动化验证。

**teammate SOP 模式**是 OPC 生产增强。在纯 DAG 的 Stage 2 核心研究引擎之上，外挂 Stage 1 和 Stage 3 的 teammate 多轮辩论，通过实时质疑/反驳/回应恢复 SAST 辩论环节（纯 DAG 的 parallel 替代多轮辩论，损失了涌现深度）。本文档其余部分（Stage 0-4）即为 teammate SOP 模式的完整执行流程，包括端到端操作细节和产出格式。

### 何时用哪个

核心判断基于 OPC 第一性原理：**顾问价值 = 决策建议质量（内容） + 沟通叙事（结构）**。当"决策建议质量"优先于"可复现性"时用 teammate SOP；反之用纯 DAG。

| 场景 | 推荐模式 | 理由（第一性原理） |
|------|---------|------------------|
| 开源用户首次试用 | 纯 DAG | 可复现、低门槛、无需 Leader 介入 |
| CI/自动化验证 | 纯 DAG | 确定性、可审计、无人工干预 |
| 快速基线产出 | 纯 DAG | 30-60 分钟，~80% 质量 |
| OPC 生产决策建议 | teammate SOP | 多轮辩论涌现深度，框架对抗价值高 |
| 高 stakes 决策（战略/投资） | teammate SOP | 决策建议质量优先于可复现性 |
| 需要可复现性对比（N-rollout 研究） | 纯 DAG | teammate 多轮有随机性，不可复现 |

### 纯 DAG 模式执行

纯 DAG 模式通过 Claude Code Workflow 工具调用 `run-dag.js`（非 `node` 直接执行，因 run-dag.js 是 Workflow 脚本，依赖 Workflow 运行时）：

```javascript
Workflow({
  scriptPath: '/home/Projecrt/opc-deepresearch/run-dag.js',
  args: {
    question: '你的课题',
    researchPlan: { /* research-plan.json 对象，或用 researchPlanPath 传文件路径 */ },
    runId: 'opc-dr-<timestamp>',
    tier: 'standard',          // light/standard/deep
    enableDebate: false,       // 预留，当前固定 false
    maxStage2Retries: 1
  }
})
```

非交互模式可传 `researchPlanPath` 指向已有 research-plan.json（参考 `examples/research-plan-example.json`）。产出位于 `/tmp/shared/opc-output/report-{runId}.md`（裁决元报告格式）。详细架构和参数说明见 `/home/Projecrt/opc-deepresearch/docs/ARCHITECTURE.md`。

### teammate SOP 模式执行

本文档后续章节（Stage 0-4）为 teammate SOP 模式的完整执行流程。核心步骤：

- **Stage 0**：方案设计 + 多轮反问。本模式下 Stage 0 为阻塞式多轮反问（OPC 差异化），区别于纯 DAG 模式的非交互方案生成。
- **Stage 1 SL 框架对抗**：Leader spawn 3 adversarial-debater（sl-debater-1/2/3，差异化视角：乐观/悲观/中性），2 轮 SendMessage 辩论，Leader 裁决合并产出 `sl-merged-framework.md`。完整 SOP 见 `teammate-debate-design.md` 第 1 节。
- **Stage 2 中间研究**：调用 `workflow.js` 三引擎执行（与纯 DAG 模式共享核心研究引擎）。
- **Stage 3 RW 结论对抗**：Leader spawn 3 adversarial-debater（rw-qr1/rw-da/rw-premortem，差异化视角：Blue Team/DA/Pre-mortem），2 轮辩论，Leader 裁决产出 `final-report.md`。完整 SOP 见 `teammate-debate-design.md` 第 2 节。

teammate SOP 产出的 `sl-merged-framework.md` / `final-report.md` 格式与纯 DAG 一致，可衔接后续 Stage 5（决策转化）。

### 产出对比（基于 T7 端到端验证）

| 维度 | 纯 DAG（T7） | teammate SOP（v3） | 关键差异 |
|------|-----------|------------------|---------|
| 报告篇幅 | 411 行 | 903 行 | v3 含教育章节、Future Outlook、4 个附录，T7 为裁决元报告 |
| 引用体系 | cite_pairs=0 | cite_pairs=0 | 两者共享同一缺陷：[Sn] 结构化引用在 RW 裁决规则下未生效 |
| 推理严谨性 | **高**（裁决透明，置信度降级，门控驱动） | 中（过度自信，隐含假设未检验） | T7 多审查者对抗显著提升校准度 |
| 覆盖全面性 | 中（非自包含，依赖基础报告） | **高**（自包含完整研究产品） | v3 可独立阅读，T7 需同时持有基础报告 |
| 对抗透明度 | **高**（37 项 Revision Log，15 项风险登记） | 中（对抗痕迹集中在报告末尾） | T7 对抗元素贯穿全文 |
| 文档类型 | 裁决元报告 | 独立研究产品 | 满足不同读者需求 |

**两者满足不同需求**：纯 DAG 适合决策支持场景（诚实标注风险和不确定性），teammate SOP 适合独立研究产品交付（完整覆盖 + 自包含）。T7 的推理严谨性提升来自纯 DAG 的并行审查->交叉验证->裁决合成流水线，而非内容量增加。

### `--enable-debate` 开关说明

`run-dag.js` 的 `--enable-debate` 参数当前为预留接口（仅 log 占位），原因如下：

- Workflow 内 `agent()` 是调用-返回模型，无法做多轮 SendMessage 往返（"no intra-run lateral channel"，Agent H 查证确认）
- 外挂 teammate 辩论要求在 Leader 主会话 spawn 命名 agent 并手动协调轮次，这是 Workflow 脚本无法自动触发的
- 完全分离方案下，该开关**不启用混合模式**，仅作为未来扩展预留

当前如需 teammate 辩论增强，手动执行本 SOP（见上"teammate SOP 模式执行"）。

## Prerequisites

| 依赖 | 说明 |
|------|------|
| Claude Code CLI | v2.1.181+，Agent() 工具可用，SendMessage 已实测通过 |
| subagent_type | `adversarial-debater`（已定义，frontmatter model=sonnet，专用对抗辩论角色） |
| 三引擎服务 | GPT Researcher(8001) / STORM(8004) / dzhng(8003)，LLM 直连 clawbot:11434 |
| search-gateway MCP | web_search / web_fetch 可用（jina + bocha） |
| 输出目录 | `/tmp/shared/opc-deepresearch/` 和 `/tmp/shared/opc-output/` 可写 |
| Workflow 工具 | `/home/Projecrt/opc-deepresearch/workflow.js` 可用 |

## Architecture Overview

```
Stage 0: 方案设计 + 多轮反问（Leader 主会话，阻塞式）
  → 分析需求 → 6 维度反问（如需要）→ 产出调研方案草案 → 多轮反问修订 → 用户明确确认 → 产出 research-plan.json

Stage 1: SL 框架对抗（主会话 teammate 辩论）
  Leader spawn 3 adversarial-debater (sl-debater-1/2/3, sonnet)
  3 个 SL Debater 分配差异化视角（Chamberlin 多元工作假设 + SAST 利益相关方分组）：
  - sl-debater-1: 乐观/增长假设视角（关注机会、上行空间、最佳实践、成功路径）
  - sl-debater-2: 悲观/风险假设视角（关注威胁、下行风险、失败模式、最坏情况）
  - sl-debater-3: 中性/基线假设视角（关注现状延续、最可能路径、行业基准、统计常态）
  → 轮 1: 独立建框架 → 产出 md → SendMessage 互相质疑
  → 轮 2: 收到质疑 → 反驳/修订 → SendMessage 回应
  → Leader 收集 → 裁决 → 产出 sl-merged-framework.md + 框架不确定性清单

Stage 2: 中间研究（Workflow 三引擎）
  Leader 调用 Workflow({ scriptPath: 'workflow.js', args: { ... } })
  → callEnginesPerSubtask 按子课题置信度派发多路引擎（single/cross-engine-2/all-three）
  → RA_BRANCH 框架假设验证 → DS 领域分析 → RW 研究报告
  → 产出 research-report.md

Stage 3: RW 结论对抗（主会话 teammate 辩论）
  Leader spawn 3 adversarial-debater (rw-qr1/rw-da/rw-premortem, sonnet)
  3 个 RW Reviewer 分配差异化视角：
  - rw-qr1: Blue Team 验证视角（事实核查、逻辑验证、结构审查、忠实度）
  - rw-da: Devil's Advocate 反对视角（系统性挑战主流结论，寻找反对证据和逻辑漏洞）
  - rw-premortem: 事前验尸视角（假设报告建议已实施并失败，倒推失败原因）
  → 轮 1: 独立审查 → 产出 md → SendMessage 互相反驳
  → 轮 2: 收到反驳 → 回应/修订 → SendMessage 回应
  → Leader 收集 → 裁决 → 产出 final-report.md

Stage 4: 输出
  → 写最终报告 + result JSON → 向用户报告
```

## 新会话执行约束（强制，不可跳过）

> 调用本 skill 时，无论会话历史，必须严格遵守以下 7 条。违反会导致流程退化。完整说明见记忆 `opc-deepresearch-execution-constraints`。

1. **Stage 0 阻塞式多轮反问**：必须产出调研方案草案（子课题列表 + 置信度标注 + 引擎/并行策略）→ 展示用户 → 多轮修订 → **用户明确通过后**才进 Stage 1。**禁止跳过反问直接调研**。
2. **research-plan.json 衔接**：Stage 0 产出 research-plan.json（meta/background/objective/subtasks）；Stage 2 workflow args.requirementDoc = research-plan.json 的 background/objective（参数名保留 requirementDoc 兼容代码层）；subtasks 的置信度/引擎/并行字段由 Stage 1 SL Debater 继承到 Issue Tree branch。
3. **三段流程顺序不可颠倒**：①主会话方案设计+多轮反问（Stage 0+1）→ ②workflow 多引擎按子课题派发（Stage 2）→ ③汇总+对抗审查（Stage 3+4）。Stage 0 未通过禁止启动 Stage 2。
4. **置信度驱动并行**：workflow.js callEnginesPerSubtask 按 branch.parallelStrategy 派发（single/cross-engine-2/all-three）。置信度=重要性×可查性两维度，关键汇总/观点分析也需高置信度。task=branch.researchQuery（自然语言）+背景上下文，非全局问题+硬编码后缀。
5. **模型分层**：Stage 1/3 用 adversarial-debater（sonnet）；Stage 2 workflow agent() 必须传 model（haiku 执行/sonnet 分析），禁止裸 agent()（继承 opus 违反分层）；主会话 Leader=opus，禁止 spawn opus subagent。
6. **teammate 通信**：spawn adversarial-debater 带 name 即 teammate；消息在接收方 tool round 边界投递，产出后必须多轮 `Bash sleep 15` 保持活跃接收 SendMessage（不可单次长 sleep，不可用 Read 模拟）；横向寻址 `to:"name"`，寻址 Leader `to:"main"`；收到质疑必须 SendMessage 回复 ACK。
7. **链接防幻觉**：所有结论附可追溯 URL，禁止编造，搜索无果标注"未找到"；Stage 3 rw-qr1 专项核查 URL 真实性。

**执行前自检**：进入 Stage 1 前，确认 Stage 0 方案已经用户明确通过。进入 Stage 2 前，确认 Issue Tree branch 含 parallelStrategy/suggestedEngine/researchQuery 字段。

## Stage 0: 方案设计 + 多轮反问

**目标**：将用户问题转化为结构化调研方案（research-plan.json），经多轮反问直到用户明确通过。这是 OPC 差异化：主流产品（OpenAI/Gemini）是单次反问，OPC 做多轮。

### 输入
- 用户原始问题（自然语言，可能模糊）

### 操作流程

1. **需求分析（6 维度反问）**：Leader 分析用户问题，判断是否需反问需求：
   - Background（背景）：用户当前状态/处境
   - Objective（目标）：希望达成什么
   - Scope（范围）：研究边界（包含/排除）
   - Audience（受众）：报告读者是谁
   - Format（交付物格式）：期望的输出格式
   - Constraints（约束）：时间/预算/地域等限制

   **skip 条件**：问题足够明确（含背景+目标+范围+交付物）时跳过反问，直接进入方案设计。

   **反问 SOP 详见**：`/home/Projecrt/opc-deepresearch/clarity-counter-prompt.txt`

### 任务类型判定 + 决策上下文提取（Stage 0 新增，第一性原理环节1：问题定义）

**任务类型判定（taskType）**：Leader 基于用户问题判定任务类型，写入 research-plan.json：
- **L1 纯知识综合型**：知识综述、趋势预测——产出终点是知识图谱/情景推演，**跳过 Stage 5**
- **L2 评估+建议型**：市场调研、可行性分析、竞品分析、尽职调查、技术选型——**完整 Stage 5**
- **L3 纯决策型**：战略规划（输入是客户已有情报）——**完整 Stage 5**

判定依据（MECE 三层分类，源自 Grant & Booth 2009 综述类型学 + GRADE EtD 决策模式）：
- 产出是否含规范性建议？否 → L1；是 → 继续
- 研究阶段是否有新调研？有 → L2；无（客户提供情报）→ L3

**决策上下文提取（decisionContext）**：Leader 在多轮反问中提取决策上下文，写入 research-plan.json：
- decisionQuestion：客户要做什么决策？（如"是否进入X市场""选哪个技术栈"）
- successCriteria：成功标准是什么？（如"ROI>20%""6个月内上线"）
- riskAppetite：风险偏好？（保守/平衡/激进）
- constraints：约束条件（预算/时间/资源/合规）

**关键约束**：taskType 必须由 Leader 判定后向用户确认（"这是 L1 知识综述类任务，产出是知识图谱不含决策建议，确认吗？"），用户确认后写入 research-plan.json。


2. **产出调研方案草案**：Leader 基于需求分析产出调研方案：
   - 子课题列表（粒度≈小标题级，自然语言描述）
   - 每子课题标注：置信度需求/事实可查性/重要性/建议引擎/建议并行策略/预期产出

3. **多轮反问（阻塞式，OPC 差异化）**：Leader 向用户展示方案，询问"这个调研方案可以吗？有需要调整的吗？"，用户提调整意见，Leader 修订，直到用户明确通过。主流产品（OpenAI/Gemini）是单次反问，OPC 做多轮。
4. **用户明确通过后，产出 `research-plan.json`**：

```json
{
  "meta": {"topic": "...", "createdAt": "...", "version": "v1"},
  "background": "<用户背景>",
  "objective": "<研究目标>",
  "taskType": "L1|L2|L3",
  "decisionContext": {
    "decisionQuestion": "<客户要做什么决策>",
    "successCriteria": "<成功标准>",
    "riskAppetite": "conservative|balanced|aggressive",
    "constraints": "<预算/时间/资源/合规>"
  },
  "subtasks": [
    {
      "id": "ST-1",
      "title": "<小标题级子课题，自然语言>",
      "description": "<自然语言子课题描述，非关键词堆砌>",
      "confidenceRequirement": "high",
      "confidenceRationale": "<重要性×可查性评估依据>",
      "factCheckability": "high",
      "importance": "high",
      "suggestedEngine": "gpt-researcher",
      "parallelStrategy": "cross-engine-2",
      "expectedOutput": "<预期产出>"
    }
  ]
}
```

**置信度评估指导**（重要性×可查性两维度）：
- 重要性：核心结论/关键汇总/选型建议=high；支撑性分析=medium；背景性信息=low
- 可查性：技术/数学/代码/理论=high（可查证）；观点/趋势/预测=low（不可查但可能高重要性）
- 置信度需求：重要性high+可查性high→high（多路并行）；重要性high+可查性low→high（多路降单点偏差+标注不确定性）；重要性medium+可查性high→medium（单路+验证）；其他→low（单路）
- **注意**：关键汇总、观点分析、核心结论也需高置信度——不要因"观点/趋势"就标 low，要看重要性

**并行策略指导**：
- `single`：低置信度或成本敏感（单一引擎，最低成本）
- `cross-engine-2`：高置信度需降错（GPT Researcher + STORM，范式级多样性，推荐默认）
- `all-three`：极致可靠性（关键决策，三引擎交叉验证）

### 预算控制 + tier 自适应 + opus_level

**预算控制**：
- Stage 0 需求澄清时 Leader 询问或推断预算（默认值: light=$2, standard=$5, deep=$15）
- 写入 research-plan.json: `budget: { limit_usd: <N>, spent_usd: 0, currency: "USD" }`
- 每个阶段完成后 Leader 检查预算：超 80% 发警告，超 100% 终止并输出已有结果
- Stage 4 输出 result JSON 中包含 `budget: { limit, spent, remaining }`

**tier 自适应**：
- light（Stage 0+2+4，30-40 分钟）：有界事实查询、对比
- standard（Stage 0+1+2+3+4，1-2 小时）：标准深度调研
- deep（全 5 阶段 + 多引擎并行，2-3 小时）：深度论证分析
- 写入 research-plan.json: `tier: "light" | "standard" | "deep"`

**opus_level 参数**（开发者控制，非用户可配置）：
- off：全 sonnet
- minimal：仅 Stage 4 MP 签核用 opus
- normal（默认）：Stage 1/3 Leader 裁决 + MP 签核用 opus
- 写入 research-plan.json: `opus_level: "off" | "minimal" | "normal"`

### 关键约束
- 不要询问 LLM 训练数据中已有明确答案的通用知识
- 仅针对用户特定的业务上下文提问
- 优先选择题（降低用户认知负担），可含开放式补充
- 多轮反问是阻塞式：必须等用户明确通过后才进入 Stage 1

### 产出
- `research-plan.json`（写入 `/tmp/shared/opc-deepresearch/{runId}/`）

---

## Stage 1: SL 框架对抗（主会话 teammate 辩论）

**目标**：通过 3 个 SL Debater 的框架对抗辩论，穷尽所有合理解释（Chamberlin 1890 Multiple Working Hypotheses），产出统一 Issue Tree 和框架不确定性清单。

### 输入
- `research-plan.json`（Stage 0 产出，含 meta/background/objective/subtasks 字段）
- SL Debater 基于 research-plan.json 的 subtasks 构建 Issue Tree：每个 branch 对应一个 subtask，继承其 confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy 字段，并产出自然语言 researchQuery（非关键词堆砌）
- 用户原始问题
- `runId` = `"opc-dr-" + Date.now()`

### 操作流程

#### Step 1: 准备环境
- 生成 `runId`
- 创建目录：`/tmp/shared/opc-deepresearch/{runId}/`
- 写入 `client-question.md`（客户问题 + research-plan.json）

#### Step 2: 并行 Spawn 3 个 SL Debater
Leader 调用 Agent() 3 次（并行，不等待）：

**Prompt 构建**（Leader 执行，spawn 前必须完成）：
1. 读取 research-plan.json，提取 subtasks 数组
2. 将 subtasks 格式化为结构化文本（每个 subtask 含 title/description/confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy），例如：
   ```
   子课题 ST-1:
   - title: <subtask.title>
   - description: <subtask.description>
   - confidenceRequirement: <high/medium/low>
   - factCheckability: <high/medium/low>
   - importance: <high/medium/low>
   - suggestedEngine: <gpt-researcher/storm/dzhng>
   - parallelStrategy: <single/cross-engine-2/all-three>
   ```
3. 读取 teammate-debate-design.md 第 1.2 节 prompt 模板
4. 替换占位符：{N}=debater编号(1/2/3) / {视角}=分配视角(乐观/悲观/中性) / {clientQuestion}=用户原始问题 / {researchPlanSubtasks}=步骤2格式化结果 / {runId}=当前运行ID / {other1}=另两位debater编号(如N=1则other1=2) / {other2}=另两位debater编号(如N=1则other2=3)
5. 将填充后的完整 prompt 传入 Agent() 的 prompt 参数

**关键**：{researchPlanSubtasks} 必须填充，否则 SL Debater 不知道 Stage 0 规划的子课题，无法继承置信度/引擎/并行字段到 Issue Tree。

```
Agent({
  name: "sl-debater-1",
  subagent_type: "adversarial-debater",
  model: "sonnet",
  prompt: <sl debater prompt — 见 /home/Projecrt/opc-deepresearch/teammate-debate-design.md 第 1.2 节>
})
Agent({ name: "sl-debater-2", ... })  // 同上，编号 2
Agent({ name: "sl-debater-3", ... })  // 同上，编号 3
```

**每个 SL Debater 执行 Phase 1（独立框架构建）**：
1. 理解客户问题（必要时 <=3 次背景搜索）
2. 考虑 >=3 个替代框架，记录选择理由
3. 选择最佳框架，构建 MECE Issue Tree + 假设清单
4. 产出写入 `sl-debater-{N}.md`

**分类维度选择理由（MECE，增强）**：SL Debater 产出 Issue Tree 时，必须说明分类维度的选择理由：

1. **分类维度**：本分支 Issue Tree 采用什么分类维度？（如：按技术架构/按性能维度/按生态成熟度/按部署难度/按时间线）
2. **选择理由**：为什么选这个维度而非其他？（如"按技术架构分类因为客户需理解各框架内存管理差异以做选型"）
3. **MECE 验证**：该分类是否 MECE（互斥穷尽）？有无重叠或遗漏？
4. **替代维度**：还有什么可能的分类维度？为什么未选？（让 RA_MERGE 知道分类的局限性）

不得使用任务导向分类（如"基础概念/架构/性能/生态/选型"）而不说明为何这样分——必须给出技术维度选择理由。

**Prompt 模板和产出格式**：详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 1.2 节

#### Step 3: 触发轮 1 辩论（相互质疑）
Leader 验证 3 个 md 文件产出后，通过 SendMessage 触发轮 1：

```
SendMessage to "sl-debater-1": "DEBATE CONTROL — Round 1. 请阅读 sl-debater-2.md 和 sl-debater-3.md 的产出，发送质疑。完成后通知我。"
SendMessage to "sl-debater-2": "DEBATE CONTROL — Round 1. 请阅读 sl-debater-1.md 和 sl-debater-3.md 的产出，发送质疑。完成后通知我。"
SendMessage to "sl-debater-3": "DEBATE CONTROL — Round 1. 请阅读 sl-debater-1.md 和 sl-debater-2.md 的产出，发送质疑。完成后通知我。"
```

各 agent 阅读其他 2 个框架，通过 SendMessage 发送质疑（按 claim/evidence/challenge 结构化格式）。
**辩论格式和礼仪**：详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 3.1-3.4 节

#### Step 4: 触发轮 2 辩论（反驳与修订）
Leader 确认所有 agent 完成轮 1 后，触发轮 2：

```
SendMessage to all: "DEBATE CONTROL — Round 2 (Final). 请阅读收到的质疑，逐条回应。完成后更新 md 文件并发送 'DEBATE COMPLETE' 给我。"
```

各 agent 对每条质疑决定：采纳并修订 / 反驳并说明理由 / 标注"需 Leader 裁决"。
修订后更新 md 文件（追加 Revision History 段），发送 "DEBATE COMPLETE" 给 Leader。

#### Step 5: 收集与裁决
Leader 执行：
1. 读取 3 个 md 文件（`sl-debater-1/2/3.md`）
2. 从 SendMessage 记录中提取辩论内容，写入 `sl-debate-log.md`
3. 按裁决规则合并框架，产出 `sl-merged-framework.md`
4. 生成框架不确定性清单

**裁决规则**：详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 4.1 节（框架一致性评估 / 替代框架审查 / 辩论记录评估 / 统一 Issue Tree 构建 / 不确定性清单生成）

**裁决产出格式**：`sl-merged-framework.md`（含 Framework Convergence Analysis / Unified Issue Tree / Abandoned Frameworks / Debate Resolution Summary / Framework Uncertainty Register / Minority Opinions）

### 关键约束
- 辩论 2 轮硬上限，Leader 手动触发每轮
- 超时 30 分钟：Leader 以已有产出裁决，标注"辩论不完整"
- agent 不跨阶段复用（Stage 1 和 Stage 3 各自独立 spawn）
- 交接用 md 文件，不依赖对话记忆

### 产出
- `sl-debater-1.md` / `sl-debater-2.md` / `sl-debater-3.md`（3 个独立框架）
- `sl-debate-log.md`（辩论记录）
- `sl-merged-framework.md`（统一 Issue Tree + 框架不确定性清单）

#### Step 6: 将 Unified Issue Tree 转换为 JSON（供 Stage 2 使用）
sl-merged-framework.md 中的 Unified Issue Tree 是 markdown 格式，Stage 2 workflow.js 需 JSON。Leader 执行转换：
1. 从 sl-merged-framework.md 提取 Unified Issue Tree 章节
2. 转换为 JSON 对象：每个 branch 含 branchName/description/researchQuery/confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy 字段。
   - **字段映射**：research-plan.json subtask 的 `title` → Issue Tree branch 的 `branchName`（字段名不同，Stage 2 workflow.js 验证依赖 `branchName`）
   - 其余字段（description/confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy）名称不变，直接继承
   - researchQuery 为 SL Debater 基于子课题产出的自然语言研究问题（非关键词堆砌）
3. 同步提取 Framework Uncertainty Register 为 uncertaintyList JSON 数组
4. 写入 /tmp/shared/opc-deepresearch/{runId}/issue-tree.json 和 uncertainty-list.json
5. 如果课题涉及技术选型/框架对比，确定 `ecosystemPackages` 列表（见"生态指标采集规范"），一并传入。
6. 传给 Stage 2 workflow args: { issueTree: <JSON 对象或文件路径>, uncertaintyList: <JSON 数组或文件路径>, ecosystemPackages: <生态指标包列表或 null> }

**验证**：branches 数量 2-7，branchName 唯一，每个 branch 的 researchQuery 非空。workflow.js Stage 2.0 会做 schema 验证，失败则报 STAGE2_INPUT_VALIDATION 错误。

---

## Stage 1.5: 学术 API 预搜索 [新增, 轻量]

**目标**：在 Stage 2 三引擎调用前，用学术 API 获取权威基线。

**执行者**：Leader 主会话（调用 hyperresearch.core.scholar 模块）

**流程**：
1. Leader 读取 Stage 1 产出的 Issue Tree（issue-tree.json）
2. 按 branch.researchQuery 调用学术 API：
   - Semantic Scholar: `https://api.semanticscholar.org/graph/v1/paper/search`
   - arXiv: `https://export.arxiv.org/api/query`
   - OpenAlex: `https://api.openalex.org/works`
3. 对 PDF URL 用 pymupdf 提取全文（复用 hyperresearch.core.fetcher）
4. 产出学术基线 JSON

**定位**：补充验证层（非优先搜索）。学术 vs web 冲突时标注"时效性冲突"，不自动采纳学术。

**产出**：academic-baseline.json
```json
{
  "branches": [
    {
      "branchName": "...",
      "query": "...",
      "papers": [
        {
          "title": "...",
          "year": 2025,
          "citations": 42,
          "abstract": "...",
          "url": "...",
          "doi": "...",
          "is_retracted": false,
          "pdf_text": "..." (如有 PDF)
        }
      ],
      "recency_warning": false
    }
  ]
}
```

**注入 Stage 2**：workflow.js 的引擎调用 prompt 中注入学术基线作为背景知识。

---

## Stage 2: 中间研究（Workflow 三引擎）

**目标**：基于 Stage 1 产出的统一 Issue Tree，执行三引擎分工的深度研究，产出结构化研究报告。

### 输入
- `research-plan.json`（Stage 0 产出，提供 background/objective 作为引擎 task 上下文）
- `sl-merged-framework.md` 中的统一 Issue Tree（必须，含 branch 级 parallelStrategy/suggestedEngine/researchQuery 字段，供 callEnginesPerSubtask 派发引擎）
- `sl-merged-framework.md` 中的框架不确定性清单（必须）
- `runId`

### 操作流程

Leader 调用 Workflow 工具：

```
Workflow({
  scriptPath: '/home/Projecrt/opc-deepresearch/workflow.js',
  args: {
    question: "<用户原始课题>",
    requirementDoc: { background: <research-plan.json 的 background>, objective: <research-plan.json 的 objective> },  // 参数名保留 requirementDoc 兼容代码层，workflow 仅取 background/objective 字段
    issueTree: <sl-merged-framework 中的统一 Issue Tree>,
    uncertaintyList: <框架不确定性清单>,
    runId: "<runId>"
  }
})
```

**Workflow 内部流程**（无需 Leader 干预）：

| 阶段 | Agent | 职责 |
|------|-------|------|
| Stage 2.1 | per-subtask 引擎调用 | callEnginesPerSubtask 按 branch.parallelStrategy 派发：single(单路)/cross-engine-2(GPT Researcher+STORM)/all-three(三引擎) |
| Stage 2.2 | RA_BRANCH x N | 并行 MECE 分支研究 + 框架假设验证（RA_BRANCH 框架不确定性注入） |
| Stage 2.3 | RA_MERGE | 整合各分支研究结果 |
| Stage 2.4 | DS | 领域深度分析（按需选 2-4 领域） |
| Stage 2.5 | RW | 金字塔结构报告撰写，产出 research-report.md |

**关键设计**：
- 三引擎分工：GPT Researcher 负责技术方向，STORM 负责市场方向，dzhng 负责深挖方向
- RA_BRANCH 框架假设验证：将不确定性清单中的假设注入 RA_BRANCH prompt，独立验证
- 引擎调用（callGPTResearcher/callSTORM/callDzhng）用 haiku，RA_BRANCH/RA_MERGE/DS/RW 用 sonnet
- 框架不确定性清单不能为空（必须由 Stage 1 传入）
- **【SYS-3】生态指标实时刷新**：对于涉及技术选型/框架对比的课题，Stage 1 Leader 必须在 Issue Tree 产出后确定 `ecosystemPackages` 列表，传入 Stage 2 workflow args。workflow.js 在 Stage 2.1 引擎调用时并行从权威 API（pypistats.org / shields.io / Docker Hub / GitHub API）实时拉取生态指标，注入 RA_BRANCH 和 DS prompt。详见下方"生态指标采集规范"。

### 产出
- `research-report.md`（供 Stage 3 用）
- `artifacts/`（各 agent 中间产出 md 文件）

### 生态指标采集规范（SYS-3）

**适用条件**：课题涉及技术选型、框架对比、竞品分析、生态评估等需要量化生态指标的维度时，必须启用。

**Stage 1 Leader 职责**：
1. 在 Issue Tree 产出后，根据课题涉及的框架/工具，确定 `ecosystemPackages` 列表
2. 每项包含 4 字段：`name`（标识名）、`github`（owner/repo，可选）、`pypi`（PyPI 包名，可选）、`docker`（Docker Hub repo，可选）
3. 示例：
```json
[
  {"name": "vllm",   "github": "vllm-project/vllm", "pypi": "vllm",   "docker": "vllm/vllm"},
  {"name": "sglang", "github": "sgl-project/sglang", "pypi": "sglang", "docker": "lmsysorg/sglang"},
  {"name": "ollama", "github": "ollama/ollama",      "pypi": null,     "docker": "ollama/ollama"}
]
```
4. 将列表作为 `args.ecosystemPackages` 传入 Workflow

**Stage 2 workflow.js 自动执行**：
1. 在 Stage 2.1 引擎调用时，启动 `fetchEcosystemMetrics()`（agent+curl 模式，串行采集避免 pypistats 429 限速）
2. 从以下 API 实时拉取数据（每 API 重试 2 次，超时 15 秒）：
   - GitHub Stars: shields.io badge API（无需 API key）
   - GitHub Contributors: shields.io badge API
   - PyPI 月/周下载量: pypistats.org API（无需 API key，限速 60 req/hr）
   - Docker Hub pulls: hub.docker.com v2 API（无需认证）
3. 结构化数据（含采集时间戳 + 来源 URL）注入 RA_BRANCH 和 DS prompt
4. RA_BRANCH agent 必须优先使用实时生态指标，与引擎报告中的同名数字交叉验证
5. 冲突时以实时 API 数据为准，标注冲突

**数据新鲜度承诺**：
- 每次 Stage 2 执行时实时拉取（非缓存）
- 来源 URL 完整可访问，报告读者可独立验证
- 如果一个 API 调用失败，标注"该指标获取失败"而非使用旧数据

**不适用场景**：
- 课题不涉及技术选型/框架对比（如纯管理咨询、财务分析）
- `ecosystemPackages` 为空或未传入
- 此时 workflow.js 跳过生态指标采集，RA_BRANCH 标注"生态数据缺失"

### Workflow 返回值
```json
{
  "status": "DONE" | "ERROR",
  "researchReportPath": "/tmp/opc-artifacts/{runId}/07-rw-r1.md",
  "artifactsDir": "/tmp/opc-artifacts/{runId}/"
}
```

---

## Stage 3: RW 结论对抗（主会话 teammate 辩论）

**目标**：通过 Blue Team / Devil's Advocate / Pre-mortem 三方审查对抗，验证研究报告的结论可靠性，产出最终报告。

### 输入
- `research-report.md`（Stage 2 产出）
- `sl-merged-framework.md`（Stage 1 产出，作为审查参考）
- `runId`

### 操作流程

#### Step 1: 并行 Spawn 3 个 RW Reviewer
Leader 调用 Agent() 3 次（并行，不等待）：

| Agent | 角色 | 职责 |
|-------|------|------|
| `rw-qr1` | Blue Team | 事实核查（抽样验证 5+ 关键主张）/ 逻辑验证 / 结构审查（Issue Tree 覆盖 + MECE + 金字塔叙事） |
| `rw-da` | Devil's Advocate | 假设挑战 / 反证搜索 / 致命缺陷识别（因果混淆/幸存者偏差/基数谬误/外推谬误）/ 边界与黑天鹅分析 |
| `rw-premortem` | Pre-mortem | 假设项目已失败 18 个月，倒推失败原因（执行风险/外部冲击/假设失效/竞争反应/二阶效应） |

**Prompt 模板**：
- rw-qr1: 详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 2.2 节
- rw-da: 详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 2.3 节
- rw-premortem: 详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 2.4 节

**产出格式**：详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 2.5 节（rw-qr1.md / rw-da.md / rw-premortem.md）

**reviewer 检查清单**：每个 reviewer 引用 `/home/Projecrt/opc-deepresearch/reviewer-checklist.json`，按其中的 dimensions 逐项检查。新增检查维度只需修改 JSON 文件，无需修改 reviewer prompt。

**结构镜像检查（instruction_critic，增强）**：rw-qr1 审查时，增加结构镜像检查维度（参考 hyperresearch instruction_critic，适配顾问场景）：

1. **atomic item tracking**：research-plan.json 的 subtasks（ST-1 到 ST-5）是否在 final-report 中全部覆盖？有无遗漏/欠覆盖/顺序错乱/格式错误？
2. **decisionContext 映射**：decisionQuestion/successCriteria/riskAppetite/constraints 是否在报告中显式回应？
3. **结构可读性模式**：报告是否含定义/引用密度/前瞻分析/对比表格等可读性结构？
4. **GOSPEL 原则**：research_query（用户原始问题）是 GOSPEL——审查报告是否忠实回答了用户问的问题，而非答非所问。

输出 findings 时按 atomic item 列出（missing/under-covered/out-of-order/wrong-format），非自由叙述。

**每个 RW Reviewer 执行 Phase 1（独立审查）**：
1. 读取 research-report.md 和 sl-merged-framework.md
2. 按分配角色执行独立审查（QR1: 事实核查+逻辑验证 / DA: 反证搜索+假设挑战 / Pre-mortem: 失败倒推）
3. 产出写入 `rw-{role}.md`
4. 产出后持续 `Bash sleep 15` 保持活跃，等待 Leader 触发轮 1

#### Step 2: Phase 1 同步等待 + Leader 统一触发轮 1

**Phase 1 同步等待**：
Leader spawn 3 个 reviewer 后，**必须等待 3 个 rw-{role}.md 文件都产出**，不提前触发轮 1：
- 用 `ls /tmp/shared/opc-deepresearch/{runId}/rw-*.md` 检查文件产出情况
- 若有 reviewer 未产出，等待 30 秒后重试检查
- 3 个 md 文件都产出后，才进入轮 1 触发

**Leader 统一触发轮 1（相互反驳）**：
Leader 验证 3 个 md 文件产出后，通过 SendMessage 统一触发轮 1：

```
SendMessage to "rw-qr1": "DEBATE CONTROL — Round 1. 请阅读 rw-da.md 和 rw-premortem.md 的审查报告，发送质疑。完成后通知我。"
SendMessage to "rw-da": "DEBATE CONTROL — Round 1. 请阅读 rw-qr1.md 和 rw-premortem.md 的审查报告，发送质疑。完成后通知我。"
SendMessage to "rw-premortem": "DEBATE CONTROL — Round 1. 请阅读 rw-qr1.md 和 rw-da.md 的审查报告，发送质疑。完成后通知我。"
```

各 reviewer 阅读其他 2 个审查报告，通过 SendMessage 发送质疑（按 claim/evidence/challenge 结构化格式）。完成后发送 "ROUND 1 COMPLETE" 给 Leader。
**辩论格式和礼仪**：详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 3.1-3.4 节

#### Step 3: Phase 2 同步等待 + Leader 统一触发轮 2

**Phase 2 同步等待**：
Leader 触发轮 1 后，**等待 3 个 reviewer 都完成轮 1 质疑**：
- 通过 SendMessage 通知确认（每个 reviewer 完成质疑后发送 "ROUND 1 COMPLETE" 给 Leader）
- 或检查 debate log 中是否有 3 方的质疑记录
- 若有 reviewer 超时未完成，以已有产出进入轮 2，标注"辩论不完整"

**Leader 统一触发轮 2（回应与修订）**：
Leader 确认所有 reviewer 完成轮 1 后，触发轮 2：

```
SendMessage to all: "DEBATE CONTROL — Round 2 (Final). 请阅读收到的质疑，逐条回应。完成后更新 md 文件并发送 'DEBATE COMPLETE' 给我。"
```

各 reviewer 对每条质疑决定：采纳并修订 / 反驳并说明理由 / 标注"需 Leader 裁决"。
修订后更新 md 文件（追加 Revision History 段），发送 "DEBATE COMPLETE" 给 Leader。

**超时强制**：若某 reviewer 30 分钟未产出（Phase 1）或未响应轮次指令，Leader 强制终止其辩论流程，以已有产出进入裁决，标注"辩论不完整（缺少 N 视角）"。

### Stage 3b: 质量门控 [新增]

**执行者**：Leader 调用 quality-gate.py 脚本

**流程**：
```bash
python3 /home/Projecrt/opc-deepresearch/quality-gate.py \
  --report <research-report.md> \
  --sources <artifacts 目录> \
  --research-plan <research-plan.json> \
  --output <quality-gate-output 目录>
```

**三个模块**：
1. cite-check：引用-句子对验证（机械分类 + LLM 抽样）。**依赖结构化引用标记 `[Sn]`——RW 必须使用 `[S1][S:supported]` 双重标记，cite_checker 通过解析 `[Sn]` 和 Appendix D 来源清单构建引用-句子对**
2. lint：quote-integrity + retracted-citations + numeric-consistency + instruction-coverage
3. independence：URL 规范化 + 通讯社检测 + 近重复检测

**产出**：quality-gate-summary.json（含综合评分 + grade + gate_status + gate_failures + 子报告）

**门控响应规则（强制）**：

| gate_status | 含义 | 允许操作 | 置信度上限 |
|-------------|------|---------|-----------|
| PASS | 所有检查通过 | 正常进入 Stage 3c 修补 | 可标 high（若满足其他条件） |
| CONDITIONAL | 有条件通过（grade=D 或 cite_total_pairs 10-19 或 cite_pass_rate<30%） | 可进入 Stage 3c 修补，但须在报告显式标注 gate 发现 | 最多标 moderate |
| FAIL | 不通过（grade=F 或 cite_total_pairs<10 或 indep_ratio<50%） | **禁止进入 Stage 3c 修补。必须回 Stage 2 重建或返工 RW** | 禁止标 high 或 moderate，仅可标 low（若 Leader 裁决保留） |

**门控执行流程**：
1. Leader 调用 quality-gate.py（带 `--fail-on FAIL`）
2. 检查 exit code 和 quality-gate-summary.json 的 gate_status
3. 若 gate_status=FAIL → **阻断**：Leader 写 gate-block-log.md 说明阻断原因，回 Stage 2 重建或重跑 RW 并修正引用格式
4. 若 gate_status=CONDITIONAL → Leader 在 Stage 3c 修补时**必须**在 final-report.md 开头或结尾标注 gate 发现（如 "质量门控：CONDITIONAL — cite_total_pairs=15，低于 20 阈值"），且置信度上限为 moderate
5. 若 gate_status=PASS → 正常进入 Stage 3c

**置信度标注规则（强制）**：
- Stage 3c 修补完成后，final-report.md 末尾的置信度标注必须与 gate_status 一致
- 置信度仅三档：high（gate_status=PASS + 3 reviewer 无 CRITICAL 未解决）、moderate（gate_status=PASS 但有 HIGH 未解决，或 gate_status=CONDITIONAL）、low（gate_status=FAIL 但 Leader 裁决保留报告，或 3+ CRITICAL 未解决）
- 禁止 gate_status=FAIL 时标注 high 或 moderate 置信度

### Stage 3c: Leader 修补 [新增]

**执行者**：Leader（opus，不创建独立 patcher agent）

**流程**：
0. **前置检查**：Leader 读取 quality-gate-summary.json 的 gate_status。若 gate_status=FAIL → **禁止修补**，回 Stage 2 重建或重跑 RW（修正引用格式后重跑）。若 gate_status=CONDITIONAL → 可修补但置信度上限 moderate。若 gate_status=PASS → 正常修补。
1. Leader 读取 reviewer 发现 + quality-gate-summary.json（含 gate_failures 清单）
2. 对每个需修补项，执行 surgical Edit（手术式修补，不重写）。**修补必须包含 gate_failures 中列出的问题**（如 cite_total_pairs 不足需在修补时补全结构化引用）
3. 记录 patch-log（每项修改：位置 + 内容 + 理由）
4. 修补阈值：>5 CRITICAL → 回 Stage 2 重建

**patch-log 格式**：
```json
{
  "patches": [
    {
      "id": 1,
      "location": "报告第 3 节第 2 段",
      "original": "原文本片段",
      "modified": "修改后文本片段",
      "reason": "cite-check 发现引用不支持该主张",
      "source": "cite-check-report.json #pair-5"
    }
  ]
}
```

**产出**：patched-report.md + patch-log.json

#### Step 4: 收集与裁决
Leader 执行：
1. 读取 3 个审查报告（`rw-qr1.md` / `rw-da.md` / `rw-premortem.md`）
2. 从 SendMessage 记录中提取辩论内容，写入 `rw-debate-log.md`
3. 按裁决规则生成最终报告 `final-report.md`

**裁决规则**：详见 `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` 第 4.2 节

**裁决原则**：
1. QR1 事实问题 --- 必须修（除非经 DA/Premortem 成功反驳）
2. DA 逻辑问题 --- Leader 独立评估后修
3. Pre-mortem 风险 --- 标注为风险（不修订结论，除非揭示致命缺陷）
4. 多方共识（>=2 审查者独立发现） --- 自动采纳
5. 争议项 --- 按证据质量 > 逻辑自洽性 > 角色专业度 裁决

**最终报告修订规则**：
1. 事实修正：QR1 发现的错误直接修正
2. 逻辑修正：DA 发现的缺陷修正推理链或加限定条件
3. 风险标注：Pre-mortem 发现的失败路径以 callout box 标注
4. 少数派意见：被驳回但仍有价值的观点以脚注/附录保留
5. 不确定性标注：无法解决的争议明确标注

**裁决产出格式**：Leader 产出两份文件：

1. **`final-report.md`**（面向读者的咨询报告，采用"基于系统调研的咨询报告"结构。本次优化为结构层优化 v2——以决策者阅读体验为中心的叙事化组织，不改变 Findings 核心内容）：

   **L2/L3 任务** final-report.md（面向读者的咨询报告，11 节）：
   1. **决策背景与问题（SCQA）**：S(Situation 行业背景 2-3 句) -> C(Complication 复杂性 2-3 句) -> Q(决策问题 1 句) -> A(指向 ES)。L2/L3 用"决策问题"，L1 用"研究问题"。嵌入 successCriteria 四维度映射表
   2. **Executive Summary**（合并 ES，5 部分，<=40 行 Markdown，FK Grade <=12）：核心结论(1 段) / 核心理由 3 条(表格化，每条 1 句) / 精简反事实决策树(3 分支) / 置信度与关键条件 / 阅读路径(3 行，分别面向决策者/技术评估者/初学者)
   3. **Taxonomy**（分类体系）：框架-维度归属矩阵 + MECE 边界声明 + 四步筛选流程。通用机制（适用于任何课题）：维度提取 -> 归属矩阵构造 -> MECE 自检(0 框架有 >=2 primary 归属，每维度 >=2 框架有 primary 归属) -> 筛选流程。特定维度作为示例标注（如 LLM 推理框架可按：内存管理/调度/量化/架构演进分类），不硬编码
   4. **Findings 1-N**（金字塔结构，保持原有内容深度）
   5. **反事实分析**（两层）：ES 层抽象决策树(3 分支，负载类型/场景分叉) + Finding 层完整四场景反事实分析(含切换触发条件)
   6. **Recommendations**（决策门 + 路线图 + 风险融入）：CRITICAL/HIGH 风险详细描述，MEDIUM/LOW 风险以表格融入对应建议
   7. **Discussion & Limitations**（9 项局限性，PRISMA Item 23a 合规）：证据范围 3 项 + 方法 3 项 + 分析 3 项。7+2 分类：7 项不影响推荐方向(附平衡表述"但这不影响推荐结论")，2 项可能影响推荐(V0 弃用时间线不确定/缓解策略未压力测试，诚实承认)
   8. **Future Outlook**（前瞻性趋势，硬上限：<=50 行 Markdown 且 <=Recommendations 行数的 50%，取较严者）：定位"前瞻性趋势"非"学术研究路线图"
   9. **成本方法论**（TCO 公式 + 假设声明 + 降级路径）：通用 TCO 公式 + 假设声明 + "客户需用自身参数代入"。参考范围表作为示例结构（"参考范围表格式如下，客户需用自身参数代入"），不硬编码特定价格。降级路径：若 3 个主要数据源中 >=2 个不可得 -> 降级为"纯方法论无参考范围"
   10. **Appendix A: 基础概念教程**（原第 0 章，保留教学价值，不占正文）
   11. **Appendix B-F**（原有附录）

   **L1 任务** final-report.md（知识综述，7 节，不含决策导向内容）：
   1. 研究背景与问题（SCQA 简化，Situation + Question，Q 为"研究问题"非"决策问题"，不含 Answer）
   2. Executive Summary（合并 ES，核心结论改为"关键发现"，不含反事实决策树）
   3. Taxonomy（如有框架/方案对比；若无，标注"不适用"）
   4. Findings 1-N（金字塔结构，保持原有内容）
   5. Discussion & Limitations（7 项局限性：证据范围 3 + 方法 2 + 分析 2，不含"对推荐结论的影响"）
   6. Future Outlook（前瞻性趋势，可适当展开）
   7. Appendix A-F（原有附录 + 基础概念教程）

   L1 与 L2/L3 的结构差异：L1 不含反事实分析、Recommendations、成本方法论（决策导向内容）；L1 SCQA 不含 Answer（L1 不提供决策建议）；L1 ES 不含反事实决策树（无决策所以无分叉）；L1 Limitations 不含"对推荐结论的影响"字段（L1 无推荐）。

2. **`internal-qa-log.md`**（内部 QA 文档，新）：含 Adjudication Summary / Revision Log / Resolution of Reviewer Disputes / Minority Opinions / Unresolved Issues。流程产物移入此文件，不占 final-report.md 正文。

#### Step 4.5: 结构重组（Leader 组装 11 节报告）

Leader 在 Stage 3 辩论裁决完成后，执行结构重组子步骤，将裁决产物组装为 11 节咨询报告：

1. **SCQA + ES 撰写**（Leader opus 主会话）：基于 Stage 0 research-plan.json 的 decisionContext + final-report 核心发现，撰写 SCQA 决策背景和 Executive Summary。SCQA 的 Q 要素：L2/L3 用"决策问题"，L1 用"研究问题"（简化，不含 Answer 指向）
2. **Taxonomy 构造**（Leader opus 主会话）：
   - 从 Findings 提取框架/方案的关键差异维度
   - 构造归属矩阵（框架 x 维度，标注 primary/secondary/null）
   - MECE 自检：0 框架有 >=2 primary 归属 + 每维度 >=2 框架有 primary 归属
   - 边缘案例（如跨维度概念）标为 secondary，声明处理规则
   - 若 Findings 中无框架对比内容（Taxonomy 无法构造），标注"本章节因原料不足暂缺，待下一轮研究补充"，不编造内容
3. **Limitations 合成**（Leader opus 主会话）：从 internal-qa-log.md 的 Unresolved Issues + Stage 3 审查发现 + Findings 各节局限性标注中提取，按 9 项分类（证据范围 3 + 方法 3 + 分析 3），区分 7+2（不影响/可能影响推荐）。来源：Stage 3 rw-qr1/rw-da/rw-premortem 审查发现 + Findings 各节局限性标注
4. **成本方法论构造**（Leader opus 主会话）：基于 Findings 中的成本相关数据 + 公开数据源，构造 TCO 公式和参考范围表。降级路径：若主要数据源不可得 -> 降级为纯方法论
5. **Future Outlook 展开**（Leader opus 主会话）：从 Findings 中提取前瞻性趋势，展开但不超过 Recommendations 50% 硬上限
6. **Appendix A 整理**（Leader opus 主会话）：将原第 0 章基础概念教程移至 Appendix A，保留教学价值但不占正文
7. **风险融入 Recommendations**（Leader opus 主会话）：将 internal-qa-log.md 的 Risk Register 融入 Recommendations 各节：CRITICAL/HIGH 风险详细描述，MEDIUM/LOW 风险以表格融入对应建议，不破坏建议结构

**原料不足处理**：若 RW 报告原料不足导致新章节内容空洞（Taxonomy/Limitations/SCQA/成本），Leader 标注"暂缺"不编造，在 internal-qa-log.md 中记录原料不足的具体原因

### 关键约束
- 辩论 2 轮硬上限
- QR1 事实核查必须抽样验证至少 5 个关键事实主张
- DA 必须对每个核心结论搜索反证（不可只挑几个）
- Pre-mortem 失败原因必须基于报告内容中的实际风险信号（不可凭空想象）
- 三个角色职责互补，不越界（QR1 不挑战假设，DA 不核查事实，Pre-mortem 不回溯逻辑）

### 产出
- `rw-qr1.md` / `rw-da.md` / `rw-premortem.md`（3 个独立审查报告）
- `rw-debate-log.md`（辩论记录）
- `final-report.md`（最终报告，11 节面向读者的咨询报告结构）
- `internal-qa-log.md`（内部 QA 文档，含修订日志 + 风险登记册 + 少数派意见）

---

## Stage 4: 输出

**目标**：将决策建议（主交付）和最终报告（附件）写入输出目录，向用户报告。交付层级 v2：L2/L3 以 decision-brief 为主交付（决策者 30 秒获取核心建议），final-report 降为附件（完整研究细节供深度阅读）；L1 任务保持原有逻辑（final-report 为主交付，不含决策建议）。

### 交付层级（v2）

OPC 顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）。交付层级 v2 基于三层阅读模型（C-1 叙事设计）：
- **30 秒层（decision-brief TL;DR）**：决策者快速获取核心结论和建议
- **2 分钟层（decision-brief 正文 + 决策要素卡片）**：理解决策逻辑和关键权衡
- **10 分钟层（final-report 附件）**：完整研究细节、数据、方法论

| 层级 | L2/L3 主交付 | L2/L3 附件 | L1 主交付 |
|------|-------------|-----------|----------|
| 文件 | `decision-brief-{runId}.md` | `attachments/final-report-{runId}.md` | `report-{runId}.md` |
| 定位 | 决策建议（金字塔结论先行） | 完整研究报告（11 节） | 知识综述（7 节） |
| 阅读时间 | 30 秒-2 分钟 | 10 分钟+ | 10 分钟+ |

L1 任务不受交付层级 v2 影响——L1 为知识综述类，不含决策建议，final-report 即主交付。

### 操作流程

**L2/L3 任务**：

1. **写 decision-brief（主交付）**：将 `decision-brief.md`（Stage 5d 产出）复制/写入 `/tmp/shared/opc-output/decision-brief-{runId}.md`
2. **写 final-report（附件）**：创建 `/tmp/shared/opc-output/attachments/` 目录，将 `final-report.md` 复制/写入 `/tmp/shared/opc-output/attachments/final-report-{runId}.md`
3. **写 result JSON**：写入 `/tmp/shared/opc-output/result-{runId}.json`：
   ```json
   {
     "runId": "opc-dr-<timestamp>",
     "status": "DONE" | "DONE_WITH_CONCERNS",
     "topic": "<课题>",
     "deliveryVersion": "2",
     "stages": {
       "stage0": { "status": "DONE", "clarity": "clear|fuzzy" },
       "stage1": { "status": "DONE", "frameworkCount": 3, "uncertaintyCount": <N> },
       "stage2": { "status": "DONE|ERROR" },
       "stage3": { "status": "DONE", "revisionCount": <N>, "riskCount": <N> }
     },
     "reportPath": "/tmp/shared/opc-output/attachments/final-report-{runId}.md",
     "decisionBriefPath": "/tmp/shared/opc-output/decision-brief-{runId}.md",
     "artifactsDir": "/tmp/shared/opc-deepresearch/{runId}/",
     "createdAt": "<ISO timestamp>"
   }
   ```
   > 方案 A/B 独立性声明：本 result JSON（方案 B，SKILL.md Stage 4）与方案 A（cli-prompt.txt）runId 不同，互不干扰。`deliveryVersion: "2"` 标识交付层级 v2 格式。

4. **向用户报告**：
   - **先报 decision-brief 路径**（`/tmp/shared/opc-output/decision-brief-{runId}.md`）作为主交付
   - **TL;DR 摘要**（<=200 字，核心结论 + 推荐方案 + 置信度）
   - 风险等级（CRITICAL/HIGH/MEDIUM 数量）
   - **再提 final-report 附件**（`/tmp/shared/opc-output/attachments/final-report-{runId}.md`）供深度阅读

**L1 任务**（不受交付层级 v2 影响）：

1. **写最终报告**：将 `final-report.md` 复制/写入 `/tmp/shared/opc-output/report-{runId}.md`
2. **写 result JSON**：写入 `/tmp/shared/opc-output/result-{runId}.json`（保持原 schema，不含 deliveryVersion/decisionBriefPath）：
   ```json
   {
     "runId": "opc-dr-<timestamp>",
     "status": "DONE" | "DONE_WITH_CONCERNS",
     "topic": "<课题>",
     "stages": {
       "stage0": { "status": "DONE", "clarity": "clear|fuzzy" },
       "stage1": { "status": "DONE", "frameworkCount": 3, "uncertaintyCount": <N> },
       "stage2": { "status": "DONE|ERROR" },
       "stage3": { "status": "DONE", "revisionCount": <N>, "riskCount": <N> }
     },
     "reportPath": "/tmp/shared/opc-output/report-{runId}.md",
     "artifactsDir": "/tmp/shared/opc-deepresearch/{runId}/",
     "createdAt": "<ISO timestamp>"
   }
   ```

3. **向用户报告**：
   - 报告路径（`/tmp/shared/opc-output/report-{runId}.md`）
   - 关键结论摘要（<=300 字）
   - 风险等级（CRITICAL/HIGH/MEDIUM 数量）
   - 少数派意见（如有）
   - 说明"本任务为知识综述类，产出不含决策建议，如需决策建议请以 L2/L3 重新发起"

### 飞书文档展示（可选，L2/L3）

若配置了 lark-cli 且需要飞书文档展示：

1. **认证检查**：`lark-cli auth status`，若未认证 -> 跳过飞书展示，降级为本地 markdown 输出
2. **降级路径**：飞书不可用时自动跳过，不影响核心交付
3. **展示内容**：decision-brief TL;DR + 决策要素卡片（<=500 字摘要），完整报告以附件链接提供

### 任务类型路由

**L1 任务（纯知识综合型）**：止步于 Stage 4。final-report.md（知识图谱/情景推演）即终点，不进入 Stage 5。L1 任务不受交付层级 v2 影响——final-report 仍为主交付，不含 decision-brief。

**L2/L3 任务（评估+建议型/纯决策型）**：Stage 4 输出 decision-brief（主交付）+ final-report（附件）后，向用户报告核心建议。


---

## Stage 5: 决策转化层（仅 L2/L3，Leader opus 主会话 + decision-gate.py）

**目标**：将研究发现（final-report.md）转化为决策建议+可执行方案。这是顾问与研究员的本质区别——研究员产出"发现了什么"，顾问产出"应该做什么、为什么、怎么做"。基于第一性原理环节 3（决策转化）+ 4（可行方案设计）+ 5（沟通叙事）。

**理论框架**：
- Cynefin 情境诊断（Snowden/Boone, HBR 2007 Nov, Reprint R0711C）——判定决策情境
- GRADE EtD-inspired 12 准则（去医学化，源自 BMJ 2016;353:i2016, DOI:10.1136/bmj.i2016）——结构化评估
- MCDA 定量排序（Saaty 1980, pyDecision 库 DOI:10.1108/JM2-04-2024-0118）——多方案权衡

### 输入
- `final-report.md`（Stage 3 产出，研究发现）
- `research-plan.json`（Stage 0 产出，含 taskType + decisionContext）
- `etd-checklist.json`（12 准则检查清单）

### 操作流程

#### Step 5a: 生成评估脚手架 + Cynefin 情境诊断

1. **Leader 调用 decision-gate.py 生成脚手架**：
   ```bash
   python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode scaffold \
     --report /tmp/shared/opc-deepresearch/{runId}/final-report.md \
     --plan /tmp/shared/opc-deepresearch/{runId}/research-plan.json \
     --checklist /home/Projecrt/opc-deepresearch/etd-checklist.json \
     --output-dir /tmp/shared/opc-deepresearch/{runId}/
   ```
   产出：`decision-context.json`（含 Cynefin 诊断提示 + context_signals）+ `etd-assessment.json`（12 准则空表 + 证据片段）

2. **Leader opus 填充 Cynefin 情境诊断**（高阶推理，不可委托 subagent）：
   - 基于 context_signals + decisionContext + objective，判定决策情境
   - Simple（最佳实践已知）→ 预设准则模板，标准 12 准则评估
   - Complicated（需专家分析多方案）→ 标准 EtD 评估 + MCDA 定量排序
   - Complex（涌现性，需探针试验）→ 探针式迭代评估，标注不确定性，情景推演
   - Chaotic（危机，需快速行动稳态）→ **跳过 EtD 全量评估，仅执行准则 1/6/12（问题优先级/利弊权衡/可行性），decision-brief.md 标注为条件性建议并明确事后修正窗口（如"本建议基于有限信息，2 周后复盘修正"）**
   - 填入 decision-context.json: cynefin_diagnosis.diagnosis + rationale + implication_for_method

#### Step 5b: 决策透镜过滤 + EtD-inspired 12 准则评估

**根据 5a 的 Cynefin 诊断结果，调整 EtD 评估方式**：Simple 使用预设准则权重模板；Complicated 执行标准 12 准则全量评估；Complex 采用迭代探针式评估并标注不确定性；Chaotic 仅评估准则 1/6/12（见 5a）。

1. **决策透镜过滤**（第一性原理环节3核心）：Leader 逐条审视 final-report.md 的发现，问"这个发现改变了什么决策？"——筛掉不改变决策的发现（"有趣的琐事"非洞察）。

2. **Leader opus 填充 EtD 12 准则评估**（高阶推理）：
   - 逐条评估 etd-assessment.json 的 12 准则（参考 etd-checklist.json 的 question + scale）
   - 准则4（证据质量）用通用信息源可靠性分级（high/moderate/low/very-low），替代 GRADE 临床评级
   - 准则12（可行性）须含 monitoring_plan
   - 填入 etd-assessment.json: criteria[].rating + rationale

#### Step 5c: MCDA 定量排序（按需，≥2 可比方案时）

**触发条件**：存在 ≥2 个可比方案且需要显式排序（如技术选型多方案对比、市场进入模式选择、投资投/不投/条件投、可行性 Go/No-Go/条件 Go）。Leader 判定是否需要 MCDA——简单二元决策（如纯 Go/No-Go 无条件分支）可跳过。

1. **Leader 准备 mcda-input.json**：
   ```json
   {
     "alternatives": ["方案A", "方案B", "方案C"],
     "criteria": ["准则1", "准则2", "..."],
     "criterion_types": ["max", "min", "max", "..."],
     "pairwise_matrix": [[1, 3, 5], [0.33, 1, 3], [0.2, 0.33, 1]],
     "score_matrix": [[8, 3, 9], [6, 7, 7], [5, 9, 6]]
   }
   ```

2. **Leader 调用 decision-gate.py**：
   ```bash
   python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode mcda \
     --mcda-input /tmp/shared/opc-deepresearch/{runId}/mcda-input.json \
     --output-dir /tmp/shared/opc-deepresearch/{runId}/
   ```
   产出：`mcda-ranking.json`（方法 + 权重 + 一致性比率 + 排序），自动合并进 etd-assessment.json

3. **一致性检查**：若 consistency_ratio > 0.1，Leader 修订 pairwise_matrix 重跑

**pyDecision fallback 说明**：pyDecision 未安装时，decision-gate.py 自动降级为归一化加权评分（非 AHP 两两比较），结果精度低于 AHP。Leader 须在 decision-brief.md 中标注 MCDA 方法（ahp_topsis / fallback_weighted），fallback 结果仅供参考不建议作为唯一决策依据。

#### Step 5d: 可行方案设计 + Leader opus 裁决（第一性原理环节4+5）

**Leader opus 生成 decision-brief.md**（高阶推理，决策叙事，三层阅读模型）：

**TL;DR**（<=200 字，blockquote 格式，30 秒层）：
> **核心结论**：[1 句] **推荐方案**：[1 句] **置信度**：[高/中/低] **关键风险**：[1 句] **第一步**：[1 句可执行动作]

**决策要素卡片**（6 维度表格，2 分钟层）：
| 要素 | 内容 |
|------|------|
| 决策问题 | <decisionQuestion> |
| Cynefin 情境 | <Simple/Complicated/Complex/Chaotic> |
| 推荐方案 | <推荐方案 + 置信度> |
| 关键权衡 | <主要机会成本/取舍> |
| 核心假设 | <Top 2-3 关键假设> |
| 第一步 | <具体可执行的第一步，含时间点> |

**结构**（9 编号节，金字塔结论先行 + 置信度标注）：
1. **Executive Summary**：结论先行（1 段，推荐方案 + 核心理由）
2. **Decision Context**：Cynefin 情境诊断 + 决策问题 + decisionContext
3. **Recommended Option**：推荐方案 + 理由（引用 EtD 评估）+ 置信度
4. **Alternatives Considered**：备选方案 + 为何不选（含 MCDA 排序若有）
5. **Implementation Roadmap**：第一步（具体可执行）+ 路径 + 里程碑
6. **Risk Register**：风险 + 缓解措施 + contingency plan。CRITICAL/HIGH 风险详细描述，MEDIUM/LOW 风险以表格融入对应建议，与 Recommendations 互补不重复
7. **Confidence & Conditions**：置信度声明 + 关键假设 + 条件变化时的调整建议
8. **Evidence Base**：引用 final-report.md 关键发现（带章节定位）+ 回溯 Stage 1 Issue Tree 的假说验证情况（哪些假说被证实/证伪/存疑）
9. **Condition Snapshot**（条件变化追踪预留）：记录当前决策的关键条件快照——"本建议基于以下条件：<条件1/条件2/...>。若任一条件发生实质性变化，需重新评估。"为后续条件变化追踪和决策演化链提供基线

**建议三要素**（每条建议必须含）：[做什么] + [为什么（证据）] + [怎么做的第一步]

**质量约束**（5 项硬约束，在 ai-strategy-consulting 4 项基础上新增三层阅读模型检查）：
- 取舍段：明确"为什么不做 X"（机会成本）
- 具象化锚点：建议须有具体数字/案例/时间点
- 外部对标：引用 final-report.md 的外部数据
- 置信度标注：区分高/中/低置信度（决策简报特有，顾问必须标注）
- **三层阅读模型检查**：TL;DR 能否 30 秒独立传达核心建议？决策要素卡片能否 2 分钟理解决策逻辑？正文能否 10 分钟获得完整决策依据？

> 注：ai-strategy-consulting 原版 5 项硬约束含"表格占比/散文段"（针对战略报告格式），决策简报用金字塔结构故不适用；新增"置信度标注"和"三层阅读模型检查"为决策简报特有需求。参考仓库：https://github.com/li2092/ai-strategy-consulting

#### Step 5e: 决策记录 + 汇总

1. **Leader 调用 decision-gate.py 汇总**：
   ```bash
   python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode summary \
     --output-dir /tmp/shared/opc-deepresearch/{runId}/
   ```
   产出：`decision-gate-summary.json`（状态 + 已填充项 + 待填充项）

2. **Leader 写 decision-record.json**（决策记录，supersedes 字段预留 DAG 扩展）：

> supersedes/supersededBy 字段用于构建决策演化链：supersedes 指向被本次决策替代的早期决策记录 runId，supersededBy 指向后续替代本次决策的新记录 runId。当前阶段（单次任务）均为 null，未来顾问 OPC 持续运转时可扩展为决策版本 DAG，支持决策追溯和演化分析。

   ```json
   {
     "runId": "opc-dr-<timestamp>",
     "taskType": "L2|L3",
     "decisionQuestion": "<决策问题>",
     "recommendation": "<推荐方案>",
     "recommendationStrength": "strong|conditional|weak",
     "confidence": "high|moderate|low",
     "implementation_summary": "<实施路径摘要（详细见 decision-brief.md）>",
     "key_risks": ["<关键风险1>", "<关键风险2>"],
     "createdAt": "<ISO timestamp>",
     "supersedes": null,
     "supersededBy": null
   }
   ```

### 关键约束
- **Stage 5 仅 L2/L3 执行**，L1 在 Stage 4 路由跳过
- **Cynefin 诊断 + EtD 评估 + decision-brief 生成必须 Leader opus 主会话**（高阶推理，不可委托 subagent）
- **decision-gate.py 是工具脚本**（机械计算 + 脚手架生成 + 汇总），不做 LLM 推理
- **pyDecision 按需调用**（≥2 方案时），未安装时 decision-gate.py 自动 fallback 到归一化加权评分
- **决策叙事用金字塔原理**（结论先行 + 以上统下 + 置信度标注）
- **不新增 agent**——Stage 5 全程 Leader opus 主会话执行

### 产出
- `decision-context.json`（Stage 5a，Cynefin 情境诊断）
- `etd-assessment.json`（Stage 5b+5c，EtD 12 准则评估 + MCDA 排序）
- `mcda-ranking.json`（Stage 5c，按需，定量排序）
- `decision-gate-summary.json`（Stage 5e，汇总状态）
- `decision-brief.md`（Stage 5d，决策建议）
- `decision-record.json`（Stage 5e，决策记录）



## Key Constraints

### 交接与通信
- agent 交接用格式化 md 文件（YAML frontmatter + Summary + 详细内容），不靠对话记忆
- teammate 辩论 2 轮硬上限，Leader 手动触发每轮
- 超时 30 分钟强制终止，以已有产出裁决
- teammate 不跨阶段复用（Stage 1 和 Stage 3 各自独立 spawn）
- **agent 通知 result 可能截断**（如含残留 `</parameter></invoke>`），Leader 收到 teammate 完成通知后**必须 Read md 文件确认产出完整性**，不依赖通知 result 内容做裁决

### 模型选择
- teammate 辩论用 `sonnet`（辩论需推理，不符合 haiku 适用判定）
- Workflow 内引擎调用（callGPTResearcher/callSTORM/callDzhng）用 haiku，RA_BRANCH/RA_MERGE/DS/RW 用 sonnet
- 禁止 opus（符合 CLAUDE.md 最高禁令）

### 数据流
- `issueTree` 不能为空（必须由 Stage 1 传入 Stage 2）
- `uncertaintyList` 不能为空（框架不确定性清单必须由 Stage 1 产出）
- Stage 0 `research-plan.json` 用户确认后进入 Stage 1

### 引擎服务
- GPT Researcher: 端口 8001，STRATEGIC_LLM=deepseek-v4-pro，SMART/FAST_LLM=deepseek-v4-flash
- STORM: 端口 8004
- dzhng: 端口 8003
- LLM 直连: clawbot:11434（OPENAI_BASE_URL=http://100.64.0.1:11434/v1）
- **配置变更（关键）**：改 docker-compose.yml（如 RETRIEVER/model/端口）后必须 `docker compose -f <file> up -d --force-recreate <service>`。**禁止用 `docker restart`**——它不重载 environment，配置不生效。E2E 曾因 P1.1 改 RETRIEVER 后未 force-recreate，导致 Stage 2 学术检索未生效。

### 异常处理

| 异常 | 处理 |
|------|------|
| Agent 未产出 md 文件 | 等待 5 分钟后重试检查；仍未产出 --- 以已有 agent 继续，标注"缺少 N 个视角" |
| Agent 未响应 SendMessage | 30 分钟超时 --- 以已有响应裁决，标注"辩论不完整" |
| Agent 产出格式不符合规范 | Leader 尝试解析关键信息；无法解析 --- 请求 agent 重新产出 |
| 辩论陷入循环（重复相同论点） | Leader 发 "DEBATE TERMINATED" 强制结束，进入裁决 |
| 3 个 Stage 1 agent 均未产出 | BLOCKED --- 检查 prompt 和 agent 状态，重新 spawn |
| Workflow 返回 ERROR | 检查 journal 日志，评估是否需要重跑或降级 |
| 某引擎服务不可用 | 标注对应维度缺失，其他引擎正常产出 |

---

## Output File Manifest

### 运行时目录：`/tmp/shared/opc-deepresearch/{runId}/`

| 文件 | 阶段 | 产出者 | 内容 |
|------|------|--------|------|
| `client-question.md` | Stage 0 | Leader | 客户问题 + research-plan.json |
| `research-plan.json` | Stage 0 | Leader | 结构化调研方案（含 meta/background/objective/subtasks + budget + tier + opus_level） |
| `sl-debater-1.md` | Stage 1 | sl-debater-1 | 独立框架分析报告 |
| `sl-debater-2.md` | Stage 1 | sl-debater-2 | 独立框架分析报告 |
| `sl-debater-3.md` | Stage 1 | sl-debater-3 | 独立框架分析报告 |
| `sl-debate-log.md` | Stage 1 | Leader | 辩论记录汇总 |
| `sl-merged-framework.md` | Stage 1 | Leader | 统一 Issue Tree + 框架不确定性清单 |
| `academic-baseline.json` | Stage 1.5 | Leader | 学术 API 预搜索结果（papers + recency_warning + pdf_texts） |
| `07-rw-r1.md` | Stage 2 | Workflow (RW) | 金字塔结构研究报告（位于 `/tmp/opc-artifacts/{runId}/`） |
| `artifacts/` | Stage 2 | Workflow | 各 agent 中间产出 md 文件 |
| `independence-output/` | Stage 2 | Workflow | 独立性检测报告（URL 规范化 + 通讯社检测 + 近重复检测） |
| `rw-qr1.md` | Stage 3 | rw-qr1 | Blue Team 审查报告（含 instruction/width 检查维度） |
| `rw-da.md` | Stage 3 | rw-da | Devil's Advocate 审查报告（含 dialectic 检查维度） |
| `rw-premortem.md` | Stage 3 | rw-premortem | Pre-mortem 分析报告（含 depth 检查维度） |
| `rw-debate-log.md` | Stage 3 | Leader | 辩论记录汇总 |
| `quality-gate-summary.json` | Stage 3b | Leader | 质量门控汇总（cite-check + lint + independence 综合评分） |
| `cite-check-report.json` | Stage 3b | quality-gate.py | 引用验证报告 |
| `lint-report.json` | Stage 3b | quality-gate.py | lint 规则检查报告 |
| `independence-report.json` | Stage 3b | quality-gate.py | 独立性审计报告 |
| `patched-report.md` | Stage 3c | Leader | 修补后报告（surgical Edit） |
| `patch-log.json` | Stage 3c | Leader | 修补记录（位置 + 内容 + 理由） |
| `final-report.md` | Stage 3 | Leader | 最终报告（11 节面向读者的咨询报告） |
| `internal-qa-log.md` | Stage 3 | Leader | 内部 QA 文档（含 Adjudication Summary / Revision Log / Resolution of Reviewer Disputes / Minority Opinions / Unresolved Issues） |
| `decision-context.json` | Stage 5a | Leader + decision-gate.py | Cynefin 情境诊断（diagnosis + rationale + context_signals） |
| `etd-assessment.json` | Stage 5b+5c | Leader + decision-gate.py | GRADE EtD-inspired 12 准则评估 + MCDA 排序（若有） |
| `mcda-ranking.json` | Stage 5c | decision-gate.py | MCDA 定量排序（AHP 权重 + TOPSIS 排序，按需） |
| `decision-gate-summary.json` | Stage 5e | decision-gate.py | 决策转化汇总状态（已填充项 + 待填充项） |
| `decision-brief.md` | Stage 5d | Leader | 决策建议（金字塔结论先行 + 建议三要素 + 置信度标注） |
| `decision-record.json` | Stage 5e | Leader | 决策记录（supersedes 预留 DAG 扩展） |

### 最终输出目录：`/tmp/shared/opc-output/`

**L2/L3 任务**（交付层级 v2）：

| 文件 | 内容 |
|------|------|
| `decision-brief-{runId}.md` | **主交付**：决策建议（从 decision-brief.md 复制，TL;DR + 决策要素卡片 + 9 编号节） |
| `result-{runId}.json` | 运行元数据（状态/各阶段摘要/报告路径，含 deliveryVersion: "2" + decisionBriefPath） |
| `attachments/final-report-{runId}.md` | 附件：完整研究报告（11 节面向读者的咨询报告，从 final-report.md 复制） |

**L1 任务**（不受交付层级 v2 影响）：

| 文件 | 内容 |
|------|------|
| `report-{runId}.md` | 最终报告（7 节知识综述，从 final-report.md 复制） |
| `result-{runId}.json` | 运行元数据（状态/各阶段摘要/报告路径） |

---

## Theoretical Basis

| 理论 | 提出者 | 应用位置 | 说明 |
|------|--------|---------|------|
| Multiple Working Hypotheses | Chamberlin, 1890 | Stage 1 SL 框架对抗 | 通过 3 个独立框架穷尽所有合理解释，避免单一框架盲区 |
| Analysis of Competing Hypotheses (ACH) | Heuer, 1999 | Stage 1 框架不确定性注入 | 将框架不确定性清单注入 Stage 2 研究，独立验证竞争性假设 |
| Devil's Advocate | Schweiger et al., 1986 | Stage 3 RW 结论对抗 (rw-da) | 系统性挑战主流观点，寻找反对证据和逻辑漏洞 |
| Pre-mortem | Klein, 2007 | Stage 3 RW 结论对抗 (rw-premortem) | "假设项目已失败，倒推什么导致了失败"---补充 DA 的执行视角 |
| Strategic Assumption Surfacing and Testing (SAST) | Mason & Mitroff, 1981 | 全流程 | 通过对抗性辩论暴露假设，验证假设，消除盲区 |
| Cynefin Framework | Snowden & Boone, 2007 | Stage 5a 情境诊断 | 区分 Simple/Complicated/Complex/Chaotic 决策情境，决定后续方法（HBR 2007 Nov, Reprint R0711C） |
| GRADE EtD-inspired (de-medicalized) | GRADE Working Group, 2016 (adapted) | Stage 5b 准则评估 | 12 准则结构化评估（去医学化，源自 BMJ 2016;353:i2016，标注 inspired 非 GRADE 兼容） |
| MCDA (AHP/TOPSIS) | Saaty, 1980 | Stage 5c 定量排序 | 多方案权衡排序（AHP 算权重 + TOPSIS 排序，pyDecision 库实现） |

完整理论查证：详见 `/home/Projecrt/opc-deepresearch/agent-g-adversarial-framework.md`

---

## Reference Documents

| 文档 | 路径 | 用途 |
|------|------|------|
| 辩论设计（完整） | `/home/Projecrt/opc-deepresearch/teammate-debate-design.md` | Stage 1/3 prompt 模板、裁决规则、辩论格式、Leader 协调流程 |
| Workflow 脚本 | `/home/Projecrt/opc-deepresearch/workflow.js` | Stage 2 三引擎研究执行 |
| 需求澄清 SOP | `/home/Projecrt/opc-deepresearch/clarity-counter-prompt.txt` | Stage 0 6 维度反问 SOP |
| 理论框架查证 | `/home/Projecrt/opc-deepresearch/agent-g-adversarial-framework.md` | SAST/ACH/Debate 方法论来源 |
| 现有流程文档 | `/home/Projecrt/opc-deepresearch/WORKFLOW-GUIDE.md` | 历史参考（v3 方案 A，含 agent 角色定义） |
| 优化设计文档 | `/home/Projecrt/opc-deepresearch/design/` | Phase 1 完整方案/权威理论调研/粒度置信度/并行策略/impl-spec/审查报告 |