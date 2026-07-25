# OPC DeepResearch 架构文档

> **版本**: v1.0.0
> **日期**: 2026-07-24
> **状态**: 实施中（feat/dag-pipeline 分支，T1a/T2a/T3/T4/T6 已完成，T5 已合并入 T4，T7 进行中）
> **LICENSE**: MIT
>
> 本文档面向开源用户，阐述 OPC 顾问式深度调研系统的架构设计、设计决策及其理论依据。阅读本文档前，建议先阅读 `/README.md` 了解项目定位，或阅读 `/SKILL.md` 了解 5 阶段执行流程。

---

## 1. 架构总览

### 1.1 OPC 第一性原理

OPC（OPC Consulting）的顾问价值定义：

> **顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）**

5 环节闭环——从模糊客户问题到可执行决策建议：

```
问题定义 → 假说调研 → 决策转化 → 可行方案 → 沟通叙事
(Stage 0)   (Stage 1-2)  (Stage 5)   (Stage 3-4)  (Stage 4-5)
```

### 1.2 5 阶段流程

| 阶段 | 名称 | 环节映射 | 职责 |
|------|------|---------|------|
| Stage 0 | 方案设计 + 反问 | 问题定义 | 6 维度反问澄清需求，产出 research-plan.json |
| Stage 1 | SL 框架对抗 | 假说调研 | 3 视角（乐观/悲观/中性）构建 Issue Tree，Chamberlin 多元工作假设 |
| Stage 2 | 中间研究 | 假说调研 | 三引擎（GPT Researcher/STORM/dzhng）并行研究，产出 research-report.md |
| Stage 3 | RW 结论对抗 | 假说调研->决策转化 | 3 视角（Blue Team/Devil's Advocate/Pre-mortem）审查 + 质量门控 + 修补 |
| Stage 4 | 输出 | 沟通叙事 | 最终报告 + result JSON 写入输出目录 |
| Stage 5 | 决策转化 | 决策转化/可行方案 | Cynefin 情境诊断 + EtD 12 准则评估 + MCDA 排序 + decision-brief |

### 1.3 混合架构

OPC 采用**混合架构**：DAG 主体（确定性可复现）+ 外挂 teammate（多轮辩论，深度增强）。

```
                          ┌─── --enable-debate 开关 ───┐
                          │                            │
                    开源/CI 模式                     OPC 生产模式
                    (纯 DAG)                      (DAG + 外挂)
                          │                            │
                          ▼                            ▼
┌──────────────────────────────────────┐   ┌──────────────────────────────┐
│         DAG 主体 (Workflow)          │   │    外挂 teammate (SendMessage) │
│                                      │   │                              │
│  Stage 0 非交互 ──► Stage 1a ──►    │   │  Stage 1b: 3 SL Debater      │
│  (T5)          parallel 3 视角       │   │  2 轮 SendMessage 辩论        │
│                pipeline 合并         │   │  (Chamberlin + SAST)          │
│                       │              │   │               │              │
│                       ▼              │   │               ▼              │
│                Stage 2 (已 DAG) ──►  │   │  Stage 2: 同 DAG 主体        │
│                5 子阶段 pipeline     │   │               │              │
│                       │              │   │               ▼              │
│                       ▼              │   │  Stage 3b: 同 DAG 主体        │
│                Stage 3a ──►          │   │               │              │
│                parallel QR1/DA/      │   │               ▼              │
│                Pre-mortem            │   │  Stage 3b: 2 轮辩论          │
│                pipeline 裁决         │   │  (Devil's Advocate +         │
│                       │              │   │   Pre-mortem)                │
│                       ▼              │   │               │              │
│                Stage 3b (已 DAG) ──► │   │               ▼              │
│                quality-gate.py       │   │  Leader 裁决 + 修补          │
│                       │              │   │                              │
│                       ▼              │   │                              │
│                Stage 3c (T3) ──►     │   └──────────────────────────────┘
│                gate_status 驱动      │
│                       │              │
│                       ▼              │
│                Stage 4 ──► Stage 5   │
│                (工具部分已 DAG)       │
└──────────────────────────────────────┘
```

**两种运行模式**：

| 模式 | 触发条件 | 质量预期 | 适用场景 |
|------|---------|---------|---------|
| 纯 DAG | `--enable-debate=false`（默认） | 约 80% 质量 | 开源/CI 可复现、快速验证 |
| DAG + 外挂 | `--enable-debate=true` | 约 95% 质量 | OPC 生产、深度决策建议 |

**关键权衡**：DAG 主体用 parallel+pipeline 替代实时辩论，牺牲多轮往返涌现的深度质疑，换取确定性可复现。外挂 teammate 作为补偿保留多轮深度。

### 1.4 业界对标

| 系统 | 架构 | OPC 对应 | 差异化 |
|------|------|---------|--------|
| STORM | 4 阶段确定性 pipeline | Stage 2 已 DAG 化 | OPC 多 3 视角对抗辩论 |
| GPT Researcher | Plan-and-Solve + Review-Revision | Stage 2 引擎+RA | OPC 多框架对抗+质量门控 |
| OpenAI Deep Research | 单 agent 迭代搜索 | Stage 2 三引擎 | OPC 多对抗验证+决策转化 |
| Gemini Deep Research | 多步迭代规划 | Stage 2 引擎 | OPC 多 5 阶段完整流程 |

**核心差异化**：OPC 是业界唯一完整顾问流程——包含决策转化层（Stage 5）、对抗闭环（Stage 1+3）、质量门控（Stage 3b）和结构化沟通叙事（Stage 4-5）。全行业 deep research 产品均为知识综述型，无产品提供结构化决策建议层。

---

## 2. 5 阶段 DAG 化现状与改造

### 2.1 现状总览

| 阶段 | 当前执行方式 | DAG 化状态 | 改造任务 | 第一截断规划 |
|------|-------------|-----------|---------|------------|
| Stage 0 交互反问 | Leader opus 手动 + 用户交互 | **不 DAG 化** | -- | 保留 opus + 用户交互（模糊问题->精确问题定义需推理） |
| Stage 0 非交互 | 不存在 | 未 DAG 化 | **T5** | 传 research-plan.json 跳过反问，供开源/CI 使用 |
| Stage 1 SL 对抗 | 3 teammate 多轮 SendMessage | 未 DAG 化 | **T1a/T1b** | 核心改造：DAG 主体 parallel+pipeline + 外挂 teammate |
| Stage 1.5 学术预搜索 | Leader 手动 | 未 DAG 化 | -- | 补充层，非核心路径，不进第一截断 |
| Stage 2 中间研究 | Workflow 5 子阶段 pipeline | **已 DAG 化** | -- | 无需改造 |
| Stage 3 RW 对抗 | 3 teammate 多轮 SendMessage | 未 DAG 化 | **T2a/T2b** | 核心改造：DAG 主体 parallel+pipeline + 外挂 teammate |
| Stage 3b 质量门控 | quality-gate.py 脚本 | **已 DAG 化** | -- | 无需改造 |
| Stage 3c 修补 | Leader opus 手动 | 未 DAG 化 | **T3** | gate_status 驱动条件分支（PASS/CONDITIONAL/FAIL） |
| Stage 4 输出 | Leader 手动（文件复制+路由） | 未 DAG 化 | **T4** | 串联到端到端入口（内容简单，ROI 低但集成必需） |
| Stage 5 工具部分 | decision-gate.py 脚本 | **已 DAG 化** | -- | 无需改造 |
| Stage 5 高阶推理 | Leader opus（Cynefin/EtD） | **不 DAG 化** | -- | 保留 opus，不可委托 subagent |

### 2.2 已 DAG 化部分说明

**Stage 2（workflow.js，2533 行）**：5 个子阶段确定性 pipeline 执行：
- 2.0 输入验证（Issue Tree 强制校验）
- SYS-3 生态指标采集（agent()+curl 模式，规避 Workflow 沙箱 fetch 限制）
- 2.1 per-subtask 引擎调用（按置信度 single/cross-engine-2/all-three 派发，haiku 执行）
- 2.2 RA_BRANCH 并行分支研究（框架假设验证，sonnet 分析）
- 2.3 RA_MERGE 整合（sonnet 串行）
- 2.4 DS 领域分析（sonnet 串行）
- 2.5 RW 研究报告撰写（sonnet 串行）

含降级路径（callEnginesPerSubtask 失败->回退 callDeepResearchEnginesByDimension）和预算检查。

**Stage 3b（quality-gate.py，1392 行）**：三模块质量门控 + gate_status 驱动：
- cite-check：引用验证（URL 有效性 + [Sn] 双重标记 + Appendix D 解析）
- lint：报告结构规则检查（中文句号分割已修复）
- independence：信息源独立性审计（URL 规范化 + 通讯社检测 + 近重复检测）
- gate_status：grade=A/B/C->PASS；grade=D/E->CONDITIONAL；grade=F->FAIL（exit code 驱动）

**Stage 5 工具部分（decision-gate.py，460 行）**：三种模式：
- scaffold：生成决策转化脚手架（decision-context.json + etd-assessment.json）
- mcda：AHP 权重 + TOPSIS 排序（pyDecision 库）
- summary：汇总决策转化状态

### 2.3 不 DAG 化部分说明

| 部分 | 原因 | 替代方案 |
|------|------|---------|
| Stage 0 交互反问 | 模糊问题->精确问题定义需 opus 推理 + 用户交互 | T5 非交互模式作为补充（传 research-plan.json） |
| Stage 5 高阶推理 | Cynefin 诊断 + EtD 12 准则评估 + decision-brief 生成依赖 opus（SKILL.md:829 确认） | decision-gate.py 工具部分已 DAG 化（机械计算+脚手架） |
| Stage 1.5 学术预搜索 | 补充验证层，非核心路径 | 不进第一截断，后续按需 DAG 化 |

---

## 3. T1-T7 任务设计

### 3.1 任务总览

| 任务 | 名称 | 类型 | 第一性原理映射 | 子项 | 实施顺序 |
|------|------|------|--------------|------|---------|
| T1 | Stage 1 SL 对抗 DAG 化 | 核心改造 | 假说调研 | T1a DAG 主体 / T1b 外挂 | 1 (T1a) / 8 (T1b) |
| T2 | Stage 3 RW 对抗 DAG 化 | 核心改造 | 假说调研->决策转化验证 | T2a DAG 主体 / T2b 外挂 | 2 (T2a) / 8 (T2b) |
| T3 | Stage 3c 修补 DAG 化 | 核心改造 | 内容质量保障 | a) gate_status 驱动 / b) 修补模型分层 | 3 |
| T4 | 端到端 DAG 入口 | 集成 | 5 环节串联 | a) 主脚本 / b) --enable-debate 开关 | 4 |
| T5 | Stage 0 非交互模式 | 增强 | 问题定义 | a) research-plan.json 模式 / b) 交互模式保留 | 5 |
| T6 | 开源就绪 | 工程 | 开源交付 | a) 依赖声明 / b) Dockerfile / c) 示例+README | 6 |
| T7 | 端到端验证 | 验收 | 全流程验证 | a) 纯 DAG 可复现 / b) DAG+外挂对比 | 7 |

### 3.2 T1: Stage 1 SL 对抗 DAG 化

**目标**：将 Stage 1 的 3 teammate 多轮 SendMessage 辩论转为 DAG 主体（parallel+pipeline）+ 外挂 teammate（保留多轮深度）。

**理论依据**：
- Chamberlin (1890) Multiple Working Hypotheses：通过多个独立框架穷尽所有合理解释
- SAST (Mason & Mitroff, 1981)：通过对抗性辩论暴露假设、验证假设、消除盲区
- 裁决方式从 Leader 手动裁决转为 pipeline 可脚本化裁决规则

**T1a: DAG 主体（parallel 3 视角 + pipeline 合并）**

```
Workflow parallel 阶段:
  agent(sl-optimist, agentType: 'adversarial-debater')  → 乐观/增长假设视角
  agent(sl-pessimist, agentType: 'adversarial-debater') → 悲观/风险假设视角
  agent(sl-neutral, agentType: 'adversarial-debater')   → 中性/基线假设视角
  各 debater 独立构建 >=3 个替代框架，选择最佳，产出 Issue Tree + 假设清单

Workflow pipeline 阶段:
  agent(sl-merger, agentType: 'planner') →
    输入: 3 份独立框架
    裁决规则:
      1. 事实修正: 多方指出同一事实错误 → 自动采纳
      2. 框架共识: 2/3 支持同一框架分支 → 自动采纳
      3. 假设冲突: 记录所有冲突假设 → 注入 Uncertainty Register
      4. 少数意见: 单一 debater 坚持的框架 → 记录 Minority Opinion
    产出: sl-merged-framework.md + issue-tree.json + uncertainty-list.json
```

**T1b: 外挂 teammate（保留现有 SOP）**

保留现有 2 轮 SendMessage 辩论流程，Leader 手动触发每轮。这是有意识保留多轮涌现性的权衡——模拟固定轮次等于退化成 pipeline，失去多轮往返的深度质疑价值。

**关键设计决策**：DAG 主体内 agent 间无横向通信（Workflow `agent()` 间无 SendMessage 通道）。放弃 Workflow 内实时辩论，用 parallel 独立产出 + pipeline 裁决合并替代。多轮辩论深度由外挂 teammate（T1b）保留。

> **进度**: T1a 已实施完成（stage1-workflow.js，948 行，2026-07-24 Leader 验收 PASS：语法/模型分层/沙箱/schema 衔接/prompt 完整性 5 项全通过）

### 3.3 T2: Stage 3 RW 对抗 DAG 化

**目标**：将 Stage 3 的 3 RW Reviewer 多轮 SendMessage 辩论转为 DAG 主体（parallel+pipeline）+ 外挂 teammate。

**理论依据**：
- Devil's Advocate (Schweiger et al., 1986)：系统性挑战主流观点，寻找反对证据和逻辑漏洞
- Pre-mortem (Klein, 2007)：假设报告建议已实施并失败，倒推失败原因
- Blue Team 验证：事实核查、逻辑验证、结构审查、忠实度

**T2a: DAG 主体（parallel 3 视角 + pipeline 裁决）**

```
Workflow parallel 阶段:
  agent(rw-qr1, agentType: 'adversarial-debater')      → Blue Team 验证视角
  agent(rw-da, agentType: 'adversarial-debater')       → Devil's Advocate 反对视角
  agent(rw-premortem, agentType: 'adversarial-debater') → Pre-mortem 事前验尸视角
  各 reviewer 独立审查 research-report.md，产出审查报告

Workflow pipeline 阶段:
  agent(rw-adjudicator, agentType: 'planner') →
    输入: 3 份审查报告 + research-report.md
    裁决规则:
      1. 事实错误: 任一方指出 → 自动采纳修正（Blue Team 核查优先）
      2. 逻辑矛盾: DA 指出逻辑问题 + 2/3 同意 → 自动采纳
      3. 遗漏风险: Pre-mortem 指出 → 3 方评估 → 2/3 认定遗漏 → 补充
      4. 证据不足: 任一方指出 + 搜索验证 → 降级标注
    产出: adjudication-result.json + rw-merged-review.md
```

**T2b: 外挂 teammate（保留现有 SOP）**

同 T1b，保留现有 2 轮 SendMessage 辩论流程，Leader 手动触发。

> **进度**: T2a 已实施完成（stage3-workflow.js，1134 行，2026-07-24 Leader 验收 PASS：语法/模型分层 5sonnet 0裸调用/沙箱 0违规/5条裁决规则/final-report 7段格式 6 项全通过）

### 3.4 T3: Stage 3c 修补 DAG 化

**目标**：gate_status 驱动条件分支，替代 Leader 手动修补。

**理论依据**：quality-gate.py 的 gate_status 三态（PASS/CONDITIONAL/FAIL）已实现，当前修补由 Leader opus 手动执行。DAG 化后由 gate_status 自动驱动条件分支。

**子项**：
- **a) gate_status 驱动条件分支**：
  - `PASS` -> 直接交付，无修补
  - `CONDITIONAL` -> sonnet 修补（surgical Edit，置信度上限标注），修补后重跑 quality-gate 验证
  - `FAIL` -> 不修补，回 Stage 2 重建（FAIL 表示根本性问题，修补无意义）
- **b) 修补后验证**：重跑 quality-gate，仍 CONDITIONAL -> 标注"质量受限"交付或升级 Leader opus 判断

**关键设计决策**：修补模型分层（见第 4.4 节决策 4）。简单修补（surgical Edit）sonnet 可执行；复杂修补（"修补什么/怎么修"的判断）回 Stage 2 重建。

> **进度**: T3 已实施完成（stage3c-patch-workflow.js，664 行，2026-07-24 Leader 验收 PASS：语法/模型分层 1sonnet+4haiku 0裸调用/参数名 schema 非 structuredOutput/沙箱 0违规/gate_status 三分支/修补循环 maxPatchRounds/重跑验证闭环/FAIL 返回 NEEDS_STAGE2_REBUILD 9 项全通过）

### 3.5 T4: 端到端 DAG 入口

**目标**：串联 Stage 0->5 的主入口脚本，实现 `输入问题 -> 输出报告` 的完整 DAG 流程。

**子项**：
- **a) 主脚本**：串联 Stage 0（非交互）-> Stage 1a -> Stage 2 -> Stage 3a -> Stage 3b -> Stage 3c -> Stage 4 -> Stage 5（工具部分），各阶段间通过文件交接（research-plan.json / issue-tree.json / research-report.md / final-report.md）
- **b) --enable-debate 开关**：统一入口参数。`--enable-debate=true`（默认 false）-> 在 Stage 1a 和 Stage 3a 后插入外挂 teammate 辩论（T1b/T2b）。Leader 手动触发外挂辩论，辩论结果合并到 DAG 流程

**依赖**：T1a, T2a, T3 必须先完成（核心 DAG 组件就绪后集成）。

> **进度**: T4 已实施完成（run-dag.js，650 行，2026-07-24 Leader 验收 PASS：语法/模型分层 2sonnet+3haiku 0裸调用 0opus/workflow() 嵌套4次/沙箱 0违规/7阶段串联/tier 路由/FAIL 回 Stage 2 循环/预算控制/--enable-debate 开关/Stage 5 高阶推理外置 10 项全通过。T5 Stage 0 非交互模式已合并入 T4）

### 3.6 T5: Stage 0 非交互模式

**目标**：在不需用户交互的场景下（开源/CI），通过传入 research-plan.json 跳过 Stage 0 反问。

**子项**：
- **a) research-plan.json 模式**：用户提供预定义的 research-plan.json（含 meta/background/objective/subtasks/decisionContext），Stage 0 跳过反问直接使用
- **b) 交互模式保留**：Stage 0 交互反问模式保留供 OPC 生产使用，T5 是补充非替代

**依赖**：不阻塞其他任务，可独立实现。

### 3.7 T6: 开源就绪

**目标**：使项目可被开源用户直接使用。

**子项**：
- **a) 依赖声明**：requirements.txt（Python 依赖：quality-gate.py/decision-gate.py + pyDecision 库）+ package.json（Node.js 依赖：workflow.js + CC CLI）
- **b) Dockerfile**：含 CC CLI + Python + Node.js 依赖，一键运行
- **c) 示例 + README**：至少 1 个示例课题（含 research-plan.json + 预期输出），README 含快速开始/架构说明/配置指南

> **进度**: T6 已实施完成（requirements.txt/package.json/Dockerfile/docker-compose.yml/examples/research-plan-example.json/README.md 重写，2026-07-24 Leader 验收 PASS：依赖标注准确/ES module/示例 JSON 字段完整/README 引用 docs。仓库 URL 已修正为 zwczwczwc/opc-deepresearch）

### 3.8 T7: 端到端验证

**目标**：验证纯 DAG 可复现 + DAG+外挂对比。

**子项**：
- **a) 纯 DAG 可复现**：同一示例课题跑 2 次纯 DAG（--enable-debate=false），验证产出一致性（Stage 2 固定 seed 下同条件可重复）
- **b) DAG+外挂对比**：同一示例课题跑纯 DAG 和 DAG+外挂（--enable-debate=true），对比质量差异（auto-scorer.py 评估），验证外挂的深度增强效果

### 3.9 实施顺序

```
T1a ──► T2a ──► T3 ──► T4 ──► T5 ──► T6 ──► T7 ──► T1b/T2b
 │       │       │       │
 └───────┴───────┴───────┘
     纯 DAG 闭环 (MVP)
```

**理由**：先验证纯 DAG 可复现，再接外挂。纯 DAG 闭环是开源可交付的最小完整流程，外挂是生产增强。第一截断 MVP 边界：纯 DAG = 开源交付，外挂 = 后续增强。

---

## 4. 6 项 Leader 设计决策

### 决策 1: Stage 1/3 DAG 主体用 parallel+pipeline，放弃 Workflow 内 SendMessage

**事实**：
- CC Workflow 的 `agent()` 间无横向通信通道，无法进行 SendMessage 多轮往返（03 报告 Agent H 查证确认："no intra-run lateral channel"）
- 当前 Stage 1/3 依赖主会话 spawn 的命名 teammate 通过 SendMessage 实现实时双向辩论

**裁决**：DAG 主体用 parallel（3 视角独立产出）+ pipeline（交叉验证裁决合并），**放弃 Workflow 内实时辩论**。多轮辩论深度由外挂 teammate（T1b/T2b）保留。

**理论依据**：
- Agent G 对抗框架查证报告（agent-g-adversarial-framework.md）确认：Devil's Advocate 和 Multiple Working Hypotheses 在 "并行独立产出 + 裁决合并" 模式下忠实度最高——它们的原始方法论本身就要求独立分析后汇总结论，不依赖实时辩论/讨论/迭代
- 这是 Workflow 平台的客观约束，不是设计偏好。Workflow 内 agent 间无横向通信是平台事实

**替代方案**（已否决）：
- 选项 B：保留 teammate 依赖 CC 运行时（主会话），不 DAG 化 Stage 1/3。否决理由：违背"明确 DAG 完成整个顾问流程"的原始需求，且不可复现

---

### 决策 2: 外挂 teammate 保留现有 SOP，半自动

**事实**：
- 外挂 teammate 的价值在于多轮往返涌现的深度质疑（轮 1 质疑 -> 轮 2 反驳/修订 -> 涌现新观点）
- 模拟固定轮次等于退化成 pipeline，失去多轮涌现性

**裁决**：T1b/T2b 保留现有 teammate SOP 不动（2 轮 SendMessage 辩论），Leader 手动触发每轮（半自动）。这是有意识保留多轮涌现性的权衡。

**理论依据**：
- SAST (Mason & Mitroff, 1981) 的理论核心是"对抗性辩论暴露假设"——辩论的动态性（质疑->反驳->修订）是产生新洞察的关键，不可简化为单轮审查
- 半自动是务实选择：全自动多轮辩论需 agent 自主判断"何时结束辩论"，当前 LLM 能力不可靠

**替代方案**（已否决）：
- 选项 B：全自动多轮辩论（agent 自主判断结束条件）。否决理由：可能无限辩论或过早收敛，不可控

---

### 决策 3: --enable-debate 开关统一入口

**事实**：
- 开源用户需要可复现的确定性流程（纯 DAG）
- OPC 生产需要深度增强（DAG + 外挂）
- 两者不能互相替代

**裁决**：T4 实现 `--enable-debate` 开关作为统一入口参数。
- `--enable-debate=false`（默认）-> 纯 DAG 模式，开源/CI 可复现，约 80% 质量
- `--enable-debate=true` -> DAG + 外挂模式，OPC 生产，约 95% 质量

**理论依据**：
- 可重复性是科学性的基础（OPC 阶段 H 确立）：纯 DAG 模式保证同条件可重复
- 深度增强是顾问价值的体现：外挂 teammate 提供多轮辩论的深度质疑
- 开关设计遵循"最小惊讶原则"：开源用户默认获得可复现体验，高级用户可开启深度增强

**替代方案**（已否决）：
- 选项 B：两套独立入口（纯 DAG CLI vs 外挂 CLI）。否决理由：增加维护成本，且无统一体验

---

### 决策 4: Stage 3c 修补模型分层

**事实**：
- 03 报告指出风险："修补质量依赖 opus 判断，haiku/sonnet 可能修补不精确"
- 当前修补由 Leader opus 手动执行，质量可控但不可复现

**裁决**：三档修补模型分层：
- **gate_status=PASS** -> 直接交付，无修补
- **gate_status=CONDITIONAL** -> sonnet 修补（surgical Edit，置信度上限标注），修补后重跑 quality-gate 验证
- **gate_status=FAIL** -> 不修补，回 Stage 2 重建（FAIL 表示根本性问题，修补无意义）

修补后验证：重跑 quality-gate。仍 CONDITIONAL -> 标注"质量受限"交付或升级 Leader opus 判断。

**理论依据**：
- FAIL 回 Stage 2 是"根本性修复优于表面修补"的工程原则——如果报告在引用验证、结构完整性和信息源独立性三个维度都 FAIL，说明 Stage 2 研究产出本身存在系统问题，surgical Edit 无法修复
- CONDITIONAL 用 sonnet 修补是务实选择——sonnet 有足够的推理能力做 surgical Edit，且成本可控
- 修补后重跑验证是"修复-验证"闭环，防止修补引入新问题

**替代方案**（已否决）：
- 选项 B：所有修补由 opus 执行。否决理由：不可 DAG 化，且 opus 成本高
- 选项 C：所有修补由 haiku 执行。否决理由：修补质量不可靠，可能引入新错误

---

### 决策 5: Stage 5 高阶推理不 DAG 化

**事实**：
- 03 报告代码事实确认：SKILL.md:829 "Cynefin 诊断 + EtD 12 准则评估 + decision-brief 生成依赖 Leader opus 高阶推理，不可委托 subagent"
- decision-gate.py 的职责边界（第 1-17 行）明确标注"工具定位：机械计算+脚手架，LLM 推理由 Leader 做"

**裁决**：decision-gate.py 工具部分（scaffold/mcda/summary 机械计算）已 DAG 化保留；Cynefin 诊断 + EtD 12 准则评估 + decision-brief 生成保留 Leader opus。第一截断不 DAG 化 Stage 5 高阶推理。

**理论依据**：
- Cynefin Framework (Snowden & Boone, 2007) 的 Simple/Complicated/Complex/Chaotic 情境诊断需要理解和判断模糊信号，当前 LLM 中仅 opus 级别可靠
- GRADE EtD-inspired 12 准则评估（去医学化，源自 BMJ 2016;353:i2016）涉及多维度权衡和价值判断，不可简化为机械规则
- 保留 opus 高阶推理是 OPC 差异化（决策转化层）的质量保障

**替代方案**（已否决）：
- 选项 B：全部 DAG 化（包括 Cynefin/EtD）。否决理由：03 报告确认不可委托，subagent 推理能力不足
- 选项 C：全部保留 opus（包括工具部分）。否决理由：工具部分（scaffold/mcda/summary）是机械计算，DAG 化无风险且可复现

---

### 决策 6: 实施顺序——纯 DAG 闭环优先，外挂最后

**事实**：
- 纯 DAG 闭环（T1a->T2a->T3->T4）是开源可交付的最小完整流程
- 外挂 teammate（T1b/T2b）是生产增强，非开源必需

**裁决**：实施顺序 T1a -> T2a -> T3 -> T4（纯 DAG 闭环）-> T5 -> T6 -> T7 -> T1b/T2b（外挂最后接入）。先验证纯 DAG 可复现，再接外挂。

**理论依据**：
- MVP 原则：先交付最小可用产品，再迭代增强。纯 DAG 是 MVP，外挂是增强
- 可验证性原则：每个阶段完成后可独立验证，降低集成风险
- 依赖管理：T4 依赖 T1a/T2a/T3（核心 DAG 组件），T5 不阻塞其他，T6/T7 依赖 T4 完成后

**第一截断边界**：纯 DAG 闭环是开源可交付的最小完整流程，外挂 teammate 是后续增强。第一截断不包含 T1b/T2b。

---

## 5. 模型分层

### 5.1 分层原则

OPC 遵循严格的模型分层，禁止 opus 作为 subagent 运行：

| 层级 | 模型 | 角色 | 职责范围 |
|------|------|------|---------|
| **Leader** | opus | 主会话 | 编排、架构分析、任务拆解、裁决、高阶推理（Cynefin/EtD）、验收。不直接执行操作（写文件/编辑代码/执行命令） |
| **分析层** | sonnet | subagent | 调研、审查、设计、辩论、批判、诊断、推理。用 `agentType` 指定已定义的 agent（如 `adversarial-debater`、`planner`） |
| **执行层** | haiku | subagent | 代码实现、批量操作、引擎调用（curl）、文件修改。仅当指令已明确到伪代码时使用 |

### 5.2 分层适用判定

haiku 适用判定（4 条全满足才用 haiku）：
1. 任务可 <=5 句话完整描述
2. 不涉及新 API/依赖引入
3. 不需在多方案间选择
4. 输出有明确正确性判据

违反任一条 -> sonnet。

### 5.3 各阶段模型分配

| 阶段 | Agent | 模型 | 指定方式 |
|------|-------|------|---------|
| Stage 0 交互 | Leader（opus） | opus | 主会话，不 spawn |
| Stage 1a SL 对抗 | 3 视角 debater | sonnet | `agentType: 'adversarial-debater'` |
| Stage 1a SL 合并 | merger | sonnet | `agentType: 'planner'` |
| Stage 1b SL 外挂 | 3 teammate | sonnet | `agentType: 'adversarial-debater'` |
| Stage 2 引擎调用 | curl agent | haiku | `model: 'haiku'` |
| Stage 2 RA/DS/RW | 分析 agent | sonnet | `agentType: <对应角色>` |
| Stage 3a RW 审查 | 3 视角 reviewer | sonnet | `agentType: 'adversarial-debater'` |
| Stage 3a RW 裁决 | adjudicator | sonnet | `agentType: 'planner'` |
| Stage 3b 质量门控 | quality-gate.py | -- | 脚本，不涉及 LLM |
| Stage 3c 修补 | patcher | sonnet | `agentType: 'planner'`（surgical Edit） |
| Stage 3c 修补判断 | Leader（opus） | opus | 复杂修补判断回 Stage 2 |
| Stage 5 工具 | decision-gate.py | -- | 脚本，不涉及 LLM |
| Stage 5 高阶推理 | Leader（opus） | opus | 主会话，不 spawn |

### 5.4 禁止事项

1. **禁止裸 agent()**：Workflow 内 `agent(prompt)` 不带 `agentType` 或 `model` 参数 -> 继承 opus，违反分层。必须显式传 `agentType` 或 `model`
2. **禁止 opus subagent**：任何情况下不得 spawn opus 作为 subagent。opus 仅限主会话 Leader
3. **禁止裸调用内置 agent**：general-purpose/Explore/Plan 等内置 agent 无 frontmatter model，走 opus，不可用

---

## 6. 风险与缓解

| 风险 | 影响等级 | 影响描述 | 缓解措施 | 残留风险 |
|------|---------|---------|---------|---------|
| DAG 主体 parallel+pipeline 损失多轮辩论深度 | HIGH | 纯 DAG 产出质量约 80%，低于 DAG+外挂的 95% | 外挂 teammate 保留多轮深度；纯 DAG 定位为开源/CI 可复现（非最高质量场景） | 纯 DAG 模式在需要深度辩论的课题上可能遗漏关键洞察 |
| Stage 3c sonnet 修补不精确 | MEDIUM | 修补质量不足，可能引入新错误或修复不彻底 | FAIL 回 Stage 2 不修补；CONDITIONAL 修补后重跑 quality-gate 验证；升级路径到 Leader opus 判断 | sonnet 在复杂修补场景可能判断不准确，需 opus 兜底 |
| Workflow 沙箱限制（fetch/Date/require 不可用） | MEDIUM | 某些实现模式在 Workflow 内不可用 | 已知限制，用 agent()+curl 模式替代 fetch（SYS-3 生态指标采集已验证可行）；时间戳通过 args 传入 | 若未来需要更复杂的运行时 API，可能需扩展 Workflow 入口参数 |
| Stage 1/3 裁决规则难完全脚本化 | MEDIUM | pipeline 裁决可能遗漏需 opus 判断的微妙问题 | 裁决规则可脚本化部分（事实修正/多方共识）DAG 化；需 opus 判断部分（DA 逻辑评估）保留 Leader 或外挂 | 裁决规则可能过于刚性，缺少"边际判断"的灵活性 |
| 开源用户无 CC CLI 无法运行 | HIGH | 开源项目不可用 | T6 提供 Dockerfile 含 CC CLI；README 明确说明依赖；决策 2 已定依赖 CC CLI（非独立 agent 调度） | 开源用户需安装 CC CLI 或使用 Docker，增加了使用门槛 |
| 跨阶段文件交接失败 | MEDIUM | DAG 流程中断，后续阶段无法启动 | 每阶段产出 JSON Schema 验证（已有 schemas.js）；交接文件写入后验证存在性+非空+格式正确 | 文件系统故障或权限问题可能导致流程中断 |
| 模型分层失效（裸 agent() 继承 opus） | HIGH | 成本失控 + 分层语义破坏 | Workflow 脚本自检（grep 所有 agent() 调用确认带 agentType/model）；禁止裸 agent() | 人为疏忽可能遗漏，需 Code Review 强制检查 |

---

## 7. 质量保障机制

### 7.1 质量门控（quality-gate.py）

OPC 的三模块质量门控是内容质量保障的核心机制：

| 模块 | 检查项 | 输出 | 门控逻辑 |
|------|--------|------|---------|
| cite-check | URL 有效性、[Sn] 双重标记存在性、Appendix D 解析完整性 | cite-check-report.json | 引用缺失 >30% -> grade=F |
| lint | 报告结构完整性（章节/图表/引用格式）、中文句号分割 | lint-report.json | 结构规则违反 >5 -> grade=F |
| independence | 信息源独立性（URL 规范化 + 通讯社检测 + 近重复检测） | independence-report.json | 单一源依赖 >50% -> grade=F |

**gate_status 三态**：
- `PASS`（grade=A/B/C）：报告质量合格，直接交付
- `CONDITIONAL`（grade=D/E）：报告质量可接受但需修补，触发 Stage 3c sonnet 修补
- `FAIL`（grade=F）：报告质量不合格，回 Stage 2 重建

**门控响应**（exit code 驱动）：
- PASS -> exit 0
- CONDITIONAL -> exit 1
- FAIL -> exit 2

### 7.2 决策门控（decision-gate.py）

Stage 5 的决策转化门控，工具部分已 DAG 化：

| 模式 | 功能 | 输入 | 输出 |
|------|------|------|------|
| scaffold | 生成决策转化脚手架 | research-plan.json + final-report.md | decision-context.json + etd-assessment.json |
| mcda | AHP 权重 + TOPSIS 排序 | decision-context.json（多方案） | mcda-ranking.json |
| summary | 汇总决策转化状态 | decision-context.json + etd-assessment.json + mcda-ranking.json | decision-gate-summary.json |

高阶推理（Cynefin 诊断 + EtD 12 准则评估 + decision-brief 生成）保留 Leader opus，不在此工具范围内。

### 7.3 引用追溯（[Sn] 双重标记 + Appendix D）

OPC 的引用追溯系统确保每个关键主张可追溯到原始来源：

- **内联标记**：报告中每个关键主张尾部标注 `[Sn]`，其中 n 为 Appendix D 的引用编号
- **Appendix D**：报告末尾的完整引用清单，每条含 URL + 访问日期 + 标题 + 来源评级（A/B/C/D）
- **verify 机制**：quality-gate.py cite-check 解析 Appendix D，验证 URL 有效性，比对内联 [Sn] 与实际引用行

**设计原则**（阶段 K SYS-2 修复确立）：
- [Sn] 在 Appendix D 有对应行即判 supported-mechanical（不要求 URL 可达，允许多源组合）
- URL 可达性作为补充验证（cite-check 独立检查），不阻塞 gate_status

### 7.4 端到端验证闭环

| 验证阶段 | 方法 | 标准 |
|---------|------|------|
| 单元测试 | test_quality_gate.py / test_decision_gate.py / test/unit-test.js | 全量通过 |
| 集成测试 | integration_test.sh | Stage 2 各子阶段产出非空+格式正确 |
| E2E 验证 | T7 端到端验证（纯 DAG 2 次 + DAG+外挂 1 次） | auto-scorer.py 评分 >= 80/100 |
| 可重复性 | T7 纯 DAG 2 次运行对比 | 同条件结论一致性（conclusion-reproducibility-check.py） |

---

## 附录 A: 关键文件索引

| 文件 | 行数 | 用途 |
|------|------|------|
| `SKILL.md` | 954 | 5 阶段完整定义 + 理论依据 + 执行约束 |
| `workflow.js` | 2533 | Stage 2 三引擎研究 Workflow 脚本 |
| `stage1-workflow.js` | 948 | Stage 1 SL 框架对抗 DAG 主体（parallel 3 视角 + pipeline 交叉验证裁决） |
| `stage3-workflow.js` | 1134 | Stage 3 RW 结论对抗 DAG 主体（parallel 3 reviewer + pipeline 交叉验证裁决） |
| `stage3c-patch-workflow.js` | 664 | Stage 3c 修补 DAG（gate_status 驱动条件分支：PASS 交付 / CONDITIONAL sonnet 修补+重跑验证 / FAIL 回 Stage 2） |
| `run-dag.js` | 650 | 端到端 DAG 编排入口（串联 Stage 0→5 + --enable-debate 开关 + tier 路由 + 预算控制 + FAIL 回 Stage 2 循环） |
| `quality-gate.py` | 1392 | Stage 3b 质量门控（cite-check + lint + independence） |
| `decision-gate.py` | 460 | Stage 5 决策转化工具（scaffold + mcda + summary） |
| `teammate-debate-design.md` | ~400 | Stage 1/3 辩论流程设计（prompt 模板 + 裁决规则） |
| `agent-g-adversarial-framework.md` | ~200 | 对抗式分析框架理论依据查证报告 |
| `schemas.js` | -- | 9 角色 JSON Schema |
| `prompts.js` | -- | 9 角色 Prompt 模板 |
| `design/resume-guide.md` | 287 | 项目全貌 + 阶段历史（A-L） |
| `requirements.txt` | 31 | Python 依赖清单（hyperresearch/pyDecision 可选，核心无依赖） |
| `package.json` | 57 | Node 项目元数据（ES module，无外部依赖，MIT） |
| `Dockerfile` | 99 | 多阶段构建（Python3.11 + Node20 + CC CLI 说明） |
| `docker-compose.yml` | 131 | 编排（engines profile 三引擎 + full profile OPC） |
| `examples/research-plan-example.json` | 81 | 示例 research-plan.json（LLM 推理框架选型，L2） |
| `README.md` | 280 | 开源 README（定位/架构/快速开始/两种模式，引用 docs） |

## 附录 B: 理论依据索引

| 理论 | 提出者 | 应用位置 | 说明 |
|------|--------|---------|------|
| Multiple Working Hypotheses | Chamberlin, 1890 | Stage 1 SL 框架对抗 | 通过 3 个独立框架穷尽所有合理解释，避免单一框架盲区 |
| Analysis of Competing Hypotheses (ACH) | Heuer, 1999 | Stage 1 框架不确定性注入 | 将框架不确定性清单注入 Stage 2 研究，独立验证竞争性假设 |
| Devil's Advocate | Schweiger et al., 1986 | Stage 3 RW 结论对抗 (rw-da) | 系统性挑战主流观点，寻找反对证据和逻辑漏洞 |
| Pre-mortem | Klein, 2007 | Stage 3 RW 结论对抗 (rw-premortem) | "假设项目已失败，倒推什么导致了失败"——补充 DA 的执行视角 |
| Strategic Assumption Surfacing and Testing (SAST) | Mason & Mitroff, 1981 | 全流程 | 通过对抗性辩论暴露假设，验证假设，消除盲区 |
| Cynefin Framework | Snowden & Boone, 2007 | Stage 5a 情境诊断 | 区分 Simple/Complicated/Complex/Chaotic 决策情境（HBR 2007 Nov） |
| GRADE EtD-inspired (de-medicalized) | GRADE Working Group, 2016 (adapted) | Stage 5b 准则评估 | 12 准则结构化评估（去医学化，源自 BMJ 2016;353:i2016） |
| MCDA (AHP/TOPSIS) | Saaty, 1980 | Stage 5c 定量排序 | 多方案权衡排序（AHP 算权重 + TOPSIS 排序，pyDecision 库实现） |

## 附录 C: 术语表

| 术语 | 全称 | 说明 |
|------|------|------|
| OPC | OPC Consulting | 项目名称，顾问式深度调研系统 |
| DAG | Directed Acyclic Graph | 有向无环图，指确定性执行的任务编排 |
| SL | Strategy Lead | Stage 1 策略框架构建者 |
| RW | Report Writer | Stage 3 报告结论审查者 |
| QR | Quality Review | Stage 3 质量审查（Blue Team） |
| DA | Devil's Advocate | Stage 3 魔鬼代言人审查 |
| SAST | Strategic Assumption Surfacing and Testing | 战略假设浮现与测试 |
| ACH | Analysis of Competing Hypotheses | 竞争性假设分析 |
| EtD | Evidence to Decision | GRADE 证据到决策框架 |
| MCDA | Multi-Criteria Decision Analysis | 多准则决策分析 |
| Cynefin | -- | 决策情境分类框架（威尔士语"栖息地"） |
| gate_status | -- | quality-gate.py 输出的三态门控状态（PASS/CONDITIONAL/FAIL） |
| surgical Edit | -- | 精确的局部修补，不改变报告整体结构 |
| [Sn] | Source n | 内联引用标记，对应 Appendix D 的引用编号 |

---

*本文档基于 04 评审报告（Leader 6 项决策 + T1-T7 任务）和 03 流程现状图谱（代码事实）编写。架构决策遵循第一性原理：DAG 化改 How 不改 What，顾问价值（决策建议质量 + 沟通叙事）不变。*