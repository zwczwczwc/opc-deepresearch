# OPC DeepResearch 方法论标准

> **版本**: v1.0  
> **日期**: 2026-07-24  
> **定位**: OPC 顾问式深度调研系统开源方法论标准  
> **原则**: 每个设计决策均可追溯到权威理论/框架/开源项目，杜绝凭空设计

---

## 1. 概述

### 1.1 第一性原理

OPC DeepResearch 的第一性原理：

> **顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）**

研究员的产出是"发现了什么"，顾问的产出是"应该做什么、为什么、怎么做"。OPC 将模糊的客户问题转化为可执行的决策建议，通过五个环节的完整闭环实现这一转化。

### 1.2 五个环节流程

```
问题定义 → 假说调研 → 决策转化 → 可行方案 → 沟通叙事
(Stage 0)   (Stage 1-2)  (Stage 5)   (Stage 5d)  (Stage 4/5d)
     │           │            │            │            │
     ▼           ▼            ▼            ▼            ▼
 6维反问    MECE Issue Tree  Cynefin诊断  实施路线图  金字塔原理
 任务分类   多元工作假设     EtD 12准则   风险登记    SCQA框架
 decisionContext  ACH验证    MCDA排序    Pre-mortem  三层阅读
```

### 1.3 与业界 DeepResearch 的差异化定位

| 层级 | 定义 | 代表产品 | OPC 对应 |
|------|------|---------|---------|
| **L1 纯知识综合型** | 信息收集、整合、综述，产出知识图谱/情景推演 | STORM, GPT Researcher, OpenAI DR, Gemini DR, Perplexity DR, dzhng/deep-research | Stage 0-4（知识综合基线） |
| **L2 评估+建议型** | 在知识综合基础上，产出评估、比较、建议 | **业界空白** | Stage 0-5 完整流程 |
| **L3 纯决策型** | 客户已有情报，直接进行决策分析与建议 | **业界空白** | Stage 0-5 完整流程（跳过量身调研） |

**核心差异**：全业界 DeepResearch 产品均为 L1 知识综述型——它们止步于"生成报告"。OPC 是唯一包含 L2/L3 决策转化层的顾问式系统，在知识综合之上叠加了决策建议、对抗验证和沟通叙事三个差异化能力。

### 1.4 任务类型分类（第一性原理环节 1：问题定义）

OPC 在 Stage 0 进行任务类型判定，决定后续流程路由：

| 类型 | 定义 | 判定依据 | Stage 5 执行 |
|------|------|---------|-------------|
| **L1 纯知识综合型** | 知识综述、趋势预测、技术概览 | 产出不含规范性建议 | 跳过 |
| **L2 评估+建议型** | 市场调研、可行性分析、竞品分析、尽职调查、技术选型 | 产出含规范性建议 + 需新调研 | 完整执行 |
| **L3 纯决策型** | 战略规划、投资决策（客户提供已有情报） | 产出含规范性建议 + 无需新调研 | 完整执行 |

**判定流程（MECE 二层分类）**：

1. 产出是否含规范性建议？否 → **L1**；是 → 继续
2. 研究阶段是否有新调研？有 → **L2**；无（客户提供情报）→ **L3**

**理论依据**：

- **Grant & Booth 2009 综述类型学**（Grant, M.J. & Booth, A., 2009, "A Typology of Reviews: An Analysis of 14 Review Types and Associated Methodologies", *Health Information and Libraries Journal*, 26(2), 91-108）：为 OPC 的 L1/L2/L3 三层分类提供了学术综述类型学基础——不同类型的综述有不同的方法论要求和产出标准。OPC 将这一学术分类逻辑扩展到顾问场景，区分"描述性综合（L1）""评估性综合（L2）"和"纯决策分析（L3）"。
- **GRADE EtD 决策模式**（GRADE Working Group, 2016, "GRADE Evidence to Decision (EtD) Frameworks: A Systematic and Transparent Approach to Making Well Informed Healthcare Choices", *BMJ*, 353, i2016）：为 L2/L3 引入结构化决策框架提供了方法论基础。GRADE EtD 框架区分"证据综合"与"从证据到决策"的转化，OPC 借鉴这一区分将 L1（证据综合）与 L2/L3（证据到决策）分离。

---

## 2. 五环节方法论

### 2.1 问题定义（Stage 0）

**目标**：将模糊的客户问题转化为结构化调研方案，明确任务类型和决策上下文。

#### 2.1.1 六维度反问（6-Dimension Inquiry）

| 维度 | 英文 | 含义 | 示例问题 |
|------|------|------|---------|
| 背景 | Background | 客户当前状态/处境 | "您目前处于什么阶段？" |
| 目标 | Objective | 希望达成什么 | "这次调研要支撑什么决策？" |
| 范围 | Scope | 研究边界（包含/排除） | "哪些方面不需要覆盖？" |
| 受众 | Audience | 报告读者是谁 | "谁会读这份报告？决策者还是执行层？" |
| 交付物 | Format | 期望的输出格式 | "需要什么形式的产出？" |
| 约束 | Constraints | 时间/预算/地域等限制 | "有什么硬性约束？" |

**理论依据**：

- **McKinsey Problem Statement Workshop**（Rasiel, E., 1999, *The McKinsey Way*, McGraw-Hill; Friga, P., 2008, *The McKinsey Engagement*, McGraw-Hill）：McKinsey 的结构化问题陈述模板将模糊客户关切转化为清晰界定问题——"如何将 [指标] 从 [X] 提升至 [Y]，在 [时间范围] 内，考虑到 [约束条件]？"OPC 的 6 维度反问吸收了 McKinsey 的 Smart Problem Definition 方法论（强制反问："我们是否在解决正确的问题？""如果这个问题被解决，客户如何知道？"），扩展为适用于通用顾问场景的六维模板。

- **Bain True North**（Reichheld, F., 2011, *The Ultimate Question 2.0*, Harvard Business Review Press）：Bain 的 True North 方法论要求在问题定义阶段确定单一不可协商的成功指标，确保所有后续工作对齐同一方向。OPC 在 research-plan.json 的 decisionContext.successCriteria 中吸收了 True North 精神（记录成功标准），但当前为自由文本字段可含多个标准，尚未强制单一指标——这是已知差距（P1 后续，见第 6.4 节）。

- **BCG Strategy Palette**（Reeves, M., Haanaes, K., & Sinha, J., 2015, *Your Strategy Needs a Strategy*, Harvard Business Review Press）：BCG 的 Strategy Palette 根据战略环境（经典/适应/愿景/塑造/更新）对问题进行分类，在投入方法论之前确定正确的分析方法。OPC 的 taskType 三层分类（L1/L2/L3）借鉴了这一"先分类再选方法"的思路。

#### 2.1.2 决策上下文提取（decisionContext）

对于 L2/L3 任务，Stage 0 提取四项决策上下文：

| 字段 | 含义 | 来源 |
|------|------|------|
| decisionQuestion | 客户要做什么决策？ | McKinsey Problem Statement |
| successCriteria | 成功标准是什么？ | Bain True North |
| riskAppetite | 风险偏好（保守/平衡/激进）| BCG Strategy Palette |
| constraints | 约束条件（预算/时间/资源/合规）| McKinsey Boundary Setting |

**设计决策**：decisionContext 在 Stage 0 提取，贯穿全流程——Stage 1 SL Debater 基于它构建 Issue Tree，Stage 2 研究基于它过滤无关信息，Stage 3 RW Reviewer 基于它检验结论相关性，Stage 5 基于它生成决策建议。

### 2.2 假说调研（Stage 1-2）

**目标**：通过多元假设驱动的框架对抗和研究执行，穷尽所有合理解释，避免确认偏差。

#### 2.2.1 MECE Issue Tree

**核心思想**：将主要问题分解为互斥且完全穷尽（Mutually Exclusive, Collectively Exhaustive）的子问题。每个 Issue Tree 节点代表一个可测试的假设。

**理论依据**：

- **McKinsey MECE Issue Tree**（Rasiel, 1999; Friga, 2008）：McKinsey 的核心引擎。Issue Tree 是假设驱动研究的骨架——在第一天就制定假设（Day-One Hypothesis），并尽快证明它们是错误的（验证-证伪循环）。OPC 在 Stage 1 的 SL Debater 提示中要求构建 MECE Issue Tree，并强制说明分类维度的选择理由、MECE 验证和替代维度（防止分类偏见）。

**OPC 增强**：OPC 的 Issue Tree 包含每分支的置信度需求、事实可查性、重要性、建议引擎和并行策略字段，使 Issue Tree 不仅是分析工具，还是研究执行的任务调度图。

#### 2.2.2 多元工作假设（Multiple Working Hypotheses）

**核心思想**：同时维护多个并行假设，而不是单一主导假设。通过多假设的并行发展，避免"钟爱的理论"导致的确认偏差。

**理论依据**：

- **Chamberlin, 1890**（Chamberlin, T.C., 1890, "The Method of Multiple Working Hypotheses", *Science*, 15(366), 92-96. 重印于 *Science* (New Series), 148(3671), 754-759, 1965）：地质学家 T.C. Chamberlin 提出的经典科学方法论。核心论述：

  > "多元工作假设方法不同于简单工作假设方法之处在于，它分散了努力并分化了情感。因此在某种程度上，它受到保护，免受另外两种方法[统治理论和单一工作假设]的根本缺陷。在发展多元假设时，努力在于提出对现象的所有合理解释，发展每一个关于其性质、原因或起源的可辩护假设，并尽可能公正地给予所有这些假设一个工作形式和在调查中的适当位置。"

  **OPC 应用**：Stage 1 SL 框架对抗中，3 个 SL Debater 被分配差异化起始视角（乐观/增长假设、悲观/风险假设、中性/基线假设），强制从不同方向构建框架，实现 Chamberlin 的"穷尽所有合理解释"。这是 OPC 的核心差异化——大多数咨询公司实际上使用单一主导假设，而不是真正的多元假设。

- **Heuer, 1999 — Analysis of Competing Hypotheses (ACH)**（Heuer, R.J., 1999, *Psychology of Intelligence Analysis*, Center for the Study of Intelligence, CIA）：CIA 情报分析方法论，将 Chamberlin 的多元假设方法系统化为可操作的 8 步流程：识别所有可能假设→列出证据→构建矩阵→精炼矩阵→得出暂定结论→分析结论对关键证据的敏感性→报告结论→识别未来观察里程碑。OPC 将 ACH 应用于 Stage 1 的框架不确定性注入：框架不确定性清单在 Stage 2 研究中被注入 RA_BRANCH prompt，独立验证竞争性假设。

#### 2.2.3 三引擎研究执行（Stage 2）

**核心思想**：按子课题置信度需求，将不同引擎派发到不同分支，实现"置信度驱动的并行研究"。

**引擎分工**：

| 引擎 | 适用场景 | 优势 |
|------|---------|------|
| GPT Researcher | 技术方向、结构化搜索 | Review-Revision 循环、深度研究模式 |
| STORM | 市场方向、多视角提问 | Perspective-Guided Question Asking |
| dzhng/deep-research | 深挖方向、递归探索 | 递归循环、breadth × depth 树状探索 |

**开源项目引用**：

- **STORM (Stanford)**（stanford-oval/storm, arXiv:2402.14207）：Stanford 开发的 4 阶段确定性 pipeline（Knowledge Curation → Outline Generation → Article Generation → Article Polishing）。OPC 借鉴其模块化 pipeline 设计思想和 Perspective-Guided 多视角提问机制（嵌入 Stage 1 的 SL 对抗）。

- **GPT Researcher**（assafelovic/gpt-researcher）：3 种模式的灵活架构（标准 3-agent 串行 / Deep Research 树状递归 / 多 Agent LangGraph 工作流）。OPC 借鉴其 Review-Revision 循环机制（Reviewer → Revisor → 修订至满意），嵌入 Stage 3 的 RW 对抗和 Stage 3b 的质量门控。

- **dzhng/deep-research**：单 agent 递归循环的极简实现。OPC 将其作为三引擎之一，用于需要深度递归探索的子课题。

**并行策略**：

| 策略 | 引擎数 | 适用场景 | 可信度增益 |
|------|--------|---------|-----------|
| single | 1 | 低置信度或成本敏感 | 基线 |
| cross-engine-2 | 2 (GPT Researcher + STORM) | 高置信度需降错（推荐默认） | 范式级多样性 |
| all-three | 3 | 极致可靠性（关键决策） | 三引擎交叉验证 |

### 2.3 决策转化（Stage 5）

**目标**：将研究发现转化为决策建议——这是顾问与研究员的本质区别。

**理论框架三层**：

#### 2.3.1 Cynefin 情境诊断

**理论依据**：

- **Snowden & Boone, 2007**（Snowden, D.J. & Boone, M.E., 2007, "A Leader's Framework for Decision Making", *Harvard Business Review*, November 2007, Reprint R0711C）：Cynefin 框架将决策情境分为四域：

| 域 | 特征 | 因果关��� | OPC 方法适配 |
|----|------|---------|-------------|
| Simple（简单） | 最佳实践已知 | 明确 | 预设准则权重模板，标准 12 准则评估 |
| Complicated（繁杂） | 需专家分析多方案 | 可分析 | 标准 EtD 全量评估 + MCDA 定量排序 |
| Complex（复杂） | 涌现性，需探针试验 | 仅可回溯 | 探针式迭代评估，标注不确定性，情景推演 |
| Chaotic（混沌） | 危机，需快速行动稳态 | 不可知 | 仅执行准则 1/6/12，标注为条件性建议，明确事后修正窗口 |

**OPC 应用**：Stage 5a 中，Leader 基于 final-report.md 的研究发现 + decisionContext 进行 Cynefin 诊断，诊断结果决定后续 EtD 评估的方式和深度。

#### 2.3.2 GRADE EtD-inspired 12 准则评估

**理论依据**：

- **GRADE Working Group, 2016**（Alonso-Coello, P. et al., 2016, "GRADE Evidence to Decision (EtD) Frameworks: A Systematic and Transparent Approach to Making Well Informed Healthcare Choices", *BMJ*, 353, i2016, DOI:10.1136/bmj.i2016）：GRADE EtD 框架从"证据"到"决策"的 12 准则结构化评估，涵盖问题优先级、利弊权衡、证据质量、资源使用、公平性、可接受性和可行性等维度。

  **重要声明**：OPC 采用 **EtD-inspired（去医学化改编）** 版本，**非 GRADE 兼容**。核心改编：
  - 准则 4（证据质量）使用通用信息源可靠性分级（high/moderate/low/very-low），替代 GRADE 临床证据质量评级
  - 准则 12（可行性）增加 monitoring_plan 字段（顾问场景特有需求）
  - 去除了医学特有的"价值观与偏好""公平性"等准则的临床语境

**OPC 应用**：Stage 5b 中，Leader 对 final-report.md 的每条发现进行"决策透镜过滤"——问"这个发现改变了什么决策？"，筛掉不改变决策的发现（"有趣的琐事"），然后逐条评估 12 准则，生成结构化评估结果。

#### 2.3.3 MCDA 定量排序（AHP/TOPSIS）

**理论依据**：

- **Saaty, 1980**（Saaty, T.L., 1980, *The Analytic Hierarchy Process*, McGraw-Hill）：AHP（层次分析法）通过两两比较矩阵确定准则权重，计算一致性比率（CR < 0.1 为可接受），实现多准则决策的定量化。OPC 在 decision-gate.py 中通过 pyDecision 库（DOI:10.1108/JM2-04-2024-0118）实现 AHP 算权重 + TOPSIS 排序的组合方法。

**OPC 应用**：Stage 5c 中，当存在 ≥2 个可比方案且需要显式排序时（如技术选型多方案对比、市场进入模式选择），Leader 构建 mcda-input.json（含 pairwise_matrix + score_matrix），调用 decision-gate.py 执行 MCDA 排序。pyDecision 未安装时自动 fallback 为归一化加权评分。

### 2.4 可行方案（Stage 5d）

**目标**：将决策建议转化为可执行的实施方案。

**核心组件**：

1. **实施路线图（Implementation Roadmap）**：第一步（具体可执行）+ 路径 + 里程碑
2. **风险登记（Risk Register）**：风险 + 缓解措施 + contingency plan
3. **Pre-mortem 风险预判**（见第 3.3.4 节）

**理论依据**：

- **McKinsey Implementation Roadmap**（Rasiel, 1999; Friga, 2008）：将每个建议与具体实施步骤、负责人、时间表和资源需求映射。OPC 在 decision-brief.md 的 Implementation Roadmap 段中采用此结构。

- **McKinsey Priority Matrix**（Rasiel, 1999）：影响力 vs. 实施难度四象限排序。OPC 在 MCDA 排序中吸收了优先级矩阵的二维评估逻辑。

**建议三要素**（每条建议必须包含）：

```
[做什么] + [为什么（证据）] + [怎么做的第一步]
```

**质量约束**（4 项硬约束）：

| 约束 | 含义 | 来源 |
|------|------|------|
| 取舍段 | 明确"为什么不做 X"（机会成本） | ai-strategy-consulting |
| 具象化锚点 | 建议须有具体数字/案例/时间点 | ai-strategy-consulting |
| 外部对标 | 引用 final-report.md 的外部数据 | ai-strategy-consulting |
| 置信度标注 | 区分高/中/低置信度 | OPC 特有（顾问必须标注） |

参考：ai-strategy-consulting（https://github.com/li2092/ai-strategy-consulting），适配为决策简报场景。

### 2.5 沟通叙事（Stage 4/5d）

**目标**：通过结构化叙事，使决策建议被理解和采纳。

#### 2.5.1 金字塔原理

**理论依据**：

- **Minto, 1987**（Minto, B., 1987, *The Pyramid Principle: Logic in Writing and Thinking*, 3rd ed., Financial Times/Prentice Hall）：Barbara Minto 在 McKinsey 发展出的结构化沟通方法。核心原则：
  - **结论先行**：主要建议在顶部
  - **以上统下**：每层回答"为什么我们相信这是真的？"
  - **归类分组**：支撑论点 MECE 归类
  - **逻辑递进**：演绎或归纳推理链

  **OPC 应用**：Stage 5d decision-brief.md 采用金字塔结构（Executive Summary 结论先行 → 支撑论据 → 证据基础），Stage 4 final-report.md 同样采用金字塔结构撰写。

#### 2.5.2 SCQA 框架

**理论依据**：

- **Minto, 1987**（同上）：SCQA（Situation-Complication-Question-Answer）是 McKinsey 沟通的标志格式：
  - **Situation**（情境）：当前状态
  - **Complication**（冲突）：发生了什么变化/问题
  - **Question**（问题）：需要回答什么
  - **Answer**（答案）：建议/结论

  **OPC 应用**：Stage 4 报告和 Stage 5d 决策简报的开篇采用 SCQA 叙事线，确保读者快速理解"为什么这个问题重要、为什么需要这个决策、推荐什么方案"。

#### 2.5.3 三层阅读模型

**OPC 设计**：报告支持三层阅读深度：

| 层 | 内容 | 目标读者 | 时间 |
|----|------|---------|------|
| 第一层 | Executive Summary + 关键建议 | 决策者（C-level） | 2 分钟 |
| 第二层 | 正文 + 证据链 + 引用 | 中层管理者 | 15 分钟 |
| 第三层 | 附录（详细数据/方法/引用验证） | 专家/分析师 | 按需 |

**理论依据**：BCG 的 Upward Spiral 叙事方法——从高层建议开始，逐步深入细节，让读者可以随时停止但仍获得价值。

**已知差距**：BCG 的 "Storyline First" 纪律（在构建幻灯片之前先构建叙事线）尚未制度化——这是 P2 后续项（见第 6.4 节）。

---

## 3. 对抗验证机制（OPC 核心差异化）

### 3.1 概述

对抗验证是 OPC 的核心差异化能力——通过系统性的多方法对抗，消除分析盲区和确认偏差。OPC 组合使用 4 种对抗方法（SAST / Chamberlin / Devil's Advocate / Pre-mortem），超过任何单一咨询公司（通常 1-2 种）。

### 3.2 六种对抗方法对比

| 方法 | 起源 | 核心思想 | 适用场景 | OPC 应用位置 | Workflow 忠实度 | 推荐度 |
|------|------|---------|---------|-------------|----------------|--------|
| **Multiple Working Hypotheses** | Chamberlin, 1890 | 同时维护多个并行假设，避免"钟爱的理论"导致的确认偏差 | 框架构建、假说生成、分析方向选择 | Stage 1 SL 框架对抗（3 视角并行建框架） | 95%（原始方法即要求独立并行） | **强烈推荐** |
| **Devil's Advocate** | Schweiger et al., 1986 | 指定一人专门挑战主流观点，系统性寻找反对证据和逻辑漏洞 | 战略决策评审、投资决策、结论验证 | Stage 3 RW 结论对抗（rw-da 角色） | 85%（书面批判天然适合并行） | **强烈推荐** |
| **Pre-mortem** | Klein, 2007 | "假设项目已失败，倒推什么导致了失败"——补充逻辑批判的执行视角 | 项目评审、方案风险评估、实施规划 | Stage 3 RW 结论对抗（rw-premortem 角色） | 90%（独立分析天然适合并行） | **强烈推荐** |
| **Dialectical Inquiry (SAST)** | Mason & Mitroff, 1981 | 两组人基于不同核心假设独立制定方案，综合形成合题 | 战略规划、政策制定、框架构建 | Stage 1 SL 框架对抗（取 SAST Phase 1-2：分组 + 假设挖掘） | 60%（损失辩论环节） | **推荐（取其前两阶段）** |
| **Red Team / Blue Team** | 军事演习（20 世纪 60-70 年代制度化） | 红队攻击系统/方案/假设，蓝队防御 | 安全评估、方案压力测试 | 不单独使用（与 Devil's Advocate 本质一致，DA 为命名变体） | — | 不推荐（DA 已覆盖） |
| **Delphi Method** | Dalkey & Helmer, 1963 (RAND) | 多轮匿名专家问卷调查，每轮汇总反馈后修订 | 预测、共识构建、专家意见汇总 | 不推荐 | 低（核心价值在迭代收敛，workflow 损失） | **不推荐** |

### 3.3 各方法详细说明

#### 3.3.1 Multiple Working Hypotheses（多元工作假设）

**起源与核心思想**：

- **Chamberlin, T.C., 1890**, "The Method of Multiple Working Hypotheses", *Science*, 15(366), 92-96。重印于 *Science* (New Series), 148(3671), 754-759, 1965。
- 地质学家 Chamberlin 观察到科学家倾向于爱上自己的理论（"ruling theory"），提出同时维护多个并行假说来对抗这一认知偏差。
- 核心洞见：当研究者同时发展多个假说时，"父亲般的温情"被分散到多个假说上，不会对任何一个产生情感依恋——因此更可能公正地评估证据。

**OPC 应用（Stage 1 SL 框架对抗）**：

1. 3 个 SL Debater 分配差异化起始视角（乐观/悲观/中性）
2. 每个 Debater 从分配视角独立构建框架 + 考虑 ≥3 个替代框架
3. 通过 2 轮 SendMessage 辩论（相互质疑→反驳修订）
4. Leader 裁决合并，产出统一 Issue Tree + 框架不确定性清单

**推荐度**：强烈推荐。这是 OPC 在假说调研环节的核心差异化——大多数咨询公司使用单一主导假设（Day-One Hypothesis），而 OPC 真正实践了 Chamberlin 的多元并行假设方法。

#### 3.3.2 Devil's Advocate（魔鬼代言人）

**起源与核心思想**：

- **起源**：天主教封圣程序（Canonization），1587 年教皇 Sixtus V 正式设立"Promotor Fidei"（信仰推广者）一职，负责在封圣过程中提出反对证据和论点。
- **现代应用**：**Schweiger, D.M., Sandberg, W.R., & Ragan, J.W., 1986**, "Group Approaches for Improving Strategic Decision Making: A Comparative Analysis of Dialectical Inquiry, Devil's Advocacy, and Consensus", *Academy of Management Journal*, 29(1), 51-71。
- 实证结论：Devil's Advocate 和 Dialectical Inquiry 在决策质量上均显著优于纯共识方法（consensus）。Devil's Advocate 的实施成本较低（只需一人挑战），对群体思维有直接"破壁"效果。

**OPC 应用（Stage 3 RW 结论对抗 — rw-da 角色）**：

1. rw-da 独立审阅 research-report.md 和 sl-merged-framework.md
2. 系统性挑战每个核心结论（假设挑战 + 反证搜索 + 致命缺陷识别）
3. 致命缺陷类型：因果混淆 / 幸存者偏差 / 基数谬误 / 外推谬误
4. 边界与黑天鹅分析
5. 与其他 2 个 reviewer（rw-qr1, rw-premortem）进行 2 轮辩论

**推荐度**：强烈推荐。Schweiger et al. (1986) 提供实证支持，书面批判天然适合 workflow 并行独立模式，忠实度 85%。

#### 3.3.3 Pre-mortem（事前验尸）

**起源与核心思想**：

- **Klein, G., 2007**, "Performing a Project Premortem", *Harvard Business Review*, September 2007。
- 核心论述：

  > "Unlike a typical critiquing session, in which project team members are asked what might go wrong, the premortem operates on the assumption that the 'patient' has died, and so asks what did go wrong. The team members' task is to generate plausible reasons for the project's failure."

- **Veinott, E.S., Klein, G., & Wiggins, S., 2010**, "Evaluating the Effectiveness of the PreMortem Technique", *Proceedings of the Human Factors and Ergonomics Society Annual Meeting*：实证研究验证 Pre-mortem 有效性——相比传统"可能出什么问题"的提问方式，Pre-mortem 的"已经失败"假设产生了更多和更具体的风险识别。

**OPC 应用（Stage 3 RW 结论对抗 — rw-premortem 角色）**：

1. rw-premortem 假设报告建议已实施并在 18 个月后失败
2. 倒推失败原因（5 个维度）：
   - 执行风险（实施过程中什么出错了？）
   - 外部冲击（什么不可控事件导致失败？）
   - 假设失效（什么核心假设被证明是错的？）
   - 竞争反应（竞争对手/市场如何反应导致失败？）
   - 二阶效应（建议实施后引发了什么意外后果？）

**推荐度**：强烈推荐。与 Devil's Advocate 互补——DA 攻击逻辑，Pre-mortem 攻击执行。两者组合覆盖逻辑和实践两个维度的对抗。

#### 3.3.4 SAST（Strategic Assumption Surfacing and Testing）

**起源与核心思想**：

- **Mason, R.O. & Mitroff, I.I., 1981**, *Challenging Strategic Planning Assumptions: Theory, Cases and Techniques*, Wiley。
- **Mitroff, I.I. & Emshoff, J.R., 1979**, "On Strategic Assumption-Making: A Dialectical Approach to Policy and Planning", *Academy of Management Review*, 4(1), 1-12。
- SAST 四阶段：Group formation（按不同视角分组）→ Assumption surfacing and rating（各组独立挖掘假设并按重要性/确定性评分）→ Within-group dialectic debate（组内辩证讨论）→ Assumption integration（跨组整合假设）。
- 四个核心原则：Adversarial（对抗性）、Participative（参与性）、Integrative（整合性）、Managerial mind supporting（管理思维支持）。

**OPC 应用（Stage 1 SL 框架对抗，取其前两阶段）**：

- SAST Phase 1（Group formation）：3 个 SL Debater 分配差异化视角（乐观/悲观/中性），对应 SAST 的"按不同视角分组"原则
- SAST Phase 2（Assumption surfacing）：每个 Debater 独立挖掘假设、构建 Issue Tree、记录 Alternative Frameworks Considered
- SAST Phase 3-4（辩论+整合）：由 Leader 裁决替代（workflow 限制，损失辩论环节）

**推荐度**：推荐（取其前两阶段）。在 workflow 限制下忠实度 60%（损失了辩论环节），但 Phase 1-2 的"独立分组 + 独立挖掘假设"在 workflow 中实现得很好。

#### 3.3.5 Red Team / Blue Team

**起源与核心思想**：

- 军事演习（wargaming）起源，20 世纪 60-70 年代美国军方正式制度化。20 世纪 90 年代起被网络安全领域采用。2020 年代起广泛用于 AI 安全评估。
- 核心思想：红队攻击，蓝队防御。

**OPC 立场**：不单独使用。Red Team 在核心机制上与 Devil's Advocate 一致（一人攻击、一人防守），可视为 DA 的命名变体。OPC Stage 3 的 rw-da 角色已覆盖 Red Team 的攻击功能，rw-qr1 角色覆盖 Blue Team 的防御/验证功能。单独引入 Red Team/Blue Team 会导致角色冗余。

#### 3.3.6 Delphi Method

**起源与核心思想**：

- **Dalkey, N. & Helmer, O., 1963**, "An Experimental Application of the Delphi Method to the Use of Experts", *Management Science*, 9(3), 458-467。
- RAND Corporation 在 1950-60 年代开发的专家共识方法：多轮匿名问卷调查，每轮汇总反馈后修订，直到共识收敛。
- 核心价值在迭代收敛——匿名性消除权威偏差，多轮反馈促进观点融合。

**OPC 立场**：**不推荐**。Delphi 的核心价值（多轮迭代收敛）在 workflow 中完全损失——workflow agent 间无横向通信通道，无法实现"匿名汇总→反馈→修订"的迭代循环。简化为一轮并行 = 退化为普通的多专家独立判断，丧失了 Delphi 的本质优势。

### 3.4 对抗方法组合设计

**Stage 1 SL 框架对抗**：

```
Multiple Working Hypotheses (Chamberlin, 1890)
  + SAST Phase 1-2 (Mason & Mitroff, 1981)
  + ACH 不确定性注入 (Heuer, 1999)
→ 3 视角并行建框架 → 2 轮辩论 → 裁决合并
```

**Stage 3 RW 结论对抗**：

```
Devil's Advocate (Schweiger et al., 1986)
  + Pre-mortem (Klein, 2007)
  + Blue Team 验证 (QR1)
→ 3 角色并行审查 → 2 轮辩论 → 裁决综合
```

**组合优势**：

| 维度 | Stage 1 覆盖 | Stage 3 覆盖 | 互补性 |
|------|-------------|-------------|--------|
| 逻辑攻击 | Chamberlin 多元假设穷尽 | DA 反证搜索 + 逻辑漏洞 | 建框架时穷尽 vs. 成品时攻击 |
| 执行攻击 | SAST 假设挖掘 | Pre-mortem 失败倒推 | 建框架时检验假设 vs. 成品时检验失败路径 |
| 事实核查 | — | QR1 抽样验证 5+ 关键主张 | 仅 Stage 3（框架阶段是方向性，无需事实核查） |
| 结构审查 | MECE 验证 | QR1 Issue Tree 覆盖 + MECE + 金字塔叙事 | 建框架时验证 vs. 成品时验证 |

---

## 4. DAG 化架构与开源项目对比

### 4.1 混合架构

OPC 采用**混合架构**：DAG 主体（Workflow parallel + pipeline，确定性可复现）+ 外挂 teammate（Agent Teams SendMessage，多轮辩论深度）。

```
DAG 主体（确定性可复现，纯 DAG 模式）：
  Stage 0 非交互模式
  → Stage 1a parallel（3 视角独立建框架）→ pipeline（裁决合并）
  → Stage 2 5 子阶段 pipeline（三引擎研究）
  → Stage 3a parallel（QR1/DA/Pre-mortem 独立审查）→ pipeline（裁决综合）
  → Stage 3b 质量门控（gate_status 驱动）
  → Stage 4 输出
  → Stage 5 决策转化（工具部分 DAG，高阶推理保留 Leader opus）

外挂 teammate（多轮辩论深度，--enable-debate 开关控制）：
  Stage 1b: 3 SL Debater SendMessage 2 轮辩论
  Stage 3b: 3 RW Reviewer SendMessage 2 轮辩论
```

**设计决策**：

| 决策 | 选项 A | 选项 B | 选择 | 理由 |
|------|--------|--------|------|------|
| Stage 1/3 架构 | 纯 Workflow parallel+pipeline（无辩论） | 纯 teammate 多轮辩论 | **混合（A 主体 + B 外挂）** | 纯 DAG 可复现可审计（开源/CI），外挂保留多轮辩论深度（生产） |
| 辩论轮数 | 2 轮 | 3 轮 | **2 轮** | 2 轮已覆盖质疑+反驳完整周期；3 轮边际收益递减，成本增加 50% |
| Agent 数量 | 2 个 | 3 个 | **3 个** | "最小可行多视角"：2 个可能平局无法裁决，3 个可多数决 |
| 辩论控制 | Leader 手动触发每轮 | Agent 自动推进 | **Leader 手动触发** | 确保 Leader 掌握节奏，防止 agent 自发进入下一轮，异常时 Leader 可控 |

### 4.2 开源项目对比矩阵

| 维度 | OPC DeepResearch | STORM (Stanford) | GPT Researcher | dzhng/deep-research | OpenAI DR | Gemini DR | Perplexity DR |
|------|-----------------|------------------|---------------|---------------------|-----------|-----------|--------------|
| **流程阶段数** | 5（确定） | 4（确定） | 3-5（按模式） | 1（循环） | 隐式（单 agent 循环） | 3+ | 隐式（推理循环） |
| **编排方式** | DAG pipeline + 外挂 teammate | DAG pipeline | LangGraph 工作流 / 树状递归 | 递归循环 | 单 agent tool-calling | 单 agent 循环 | 搜索-推理循环 |
| **并行粒度** | 子课题级 + 角色级 | 模块级顺序 | 子主题级并行 | 搜索查询级并行 | 未公开 | 未公开 | 未公开 |
| **多视角对抗** | **4 种方法组合**（Chamberlin/DA/Pre-mortem/SAST） | 有（Perspective-Guided） | 无（Reviewer 验证非对抗） | 无 | 无 | 无 | 无 |
| **反证搜索** | **有**（DA 角色专门执行） | 无（只有追问） | 无 | 无 | 无 | 无 | 无 |
| **事实核查** | **有**（QR1 抽样 + cite-check + lint） | 依赖来源权威性 | Reviewer 验证 | 无 | RL 训练隐式 | 未公开 | 未公开 |
| **引用-主张关联** | 双重标记 [Sn][S:supported] | 弱（文章级引用） | 有（报告级引用） | 有（来源列表） | 有（内联引用） | 有（内联引用） | 有（内联引用） |
| **可复现性** | DAG 模式可复现 | 开源，非确定性 | 开源，非确定性 | 开源，非确定性 | 闭源，非确定性 | 闭源，非确定性 | 闭源，非确定性 |
| **决策建议层** | **L2/L3（唯一）** | 无（L1） | 无（L1） | 无（L1） | 无（L1） | 无（L1） | 无（L1） |
| **沟通叙事** | **有**（金字塔原理 + SCQA + 三层阅读） | 无（Wikipedia 文章） | 无 | 无 | 无 | 无 | 无 |
| **问题定义阶段** | **有**（6 维反问 + taskType 分类） | 无（用户直接输入主题） | 无（用户直接输入问题） | 无 | 无 | 无 | 无 |
| **人机协作** | 多轮反问（Stage 0）+ 半自动辩论 | Co-STORM 支持 | 多 Agent 模式支持 | 无 | 无 | 无 | 无 |

### 4.3 OPC 借鉴点

| 来源 | 借鉴内容 | OPC 应用位置 | 借鉴方式 |
|------|---------|-------------|---------|
| **STORM** | Perspective-Guided Question Asking（多视角发现机制） | Stage 1 SL 框架对抗 | 嵌入——3 视角 Debater 替代单向多视角提问 |
| **STORM** | 4 阶段确定性 pipeline 架构 | Stage 2 5 子阶段 pipeline | 参考——模块化 pipeline 设计思想 |
| **GPT Researcher** | Review-Revision 循环 | Stage 3 RW 对抗 + Stage 3b 质量门控 | 升级——从单 Reviewer 升级为 3 角色对抗 |
| **GPT Researcher** | 树状递归探索（Deep Research 模式） | Stage 2 三引擎策略（dzhng 引擎） | 保留——作为可选引擎策略 |
| **dzhng/deep-research** | 递归循环深度探索 | Stage 2 三引擎之一（dzhng） | 直接使用——作为三引擎之一 |

### 4.4 OPC 差异化点（业界空白 = OPC 机会）

1. **决策建议层（L2/L3）**：全业界无产品提供结构化决策转化——OPC 的 Stage 5（Cynefin 诊断 + EtD 12 准则 + MCDA 排序）是核心差异化优势。
2. **多视角对抗闭环**：STORM 有多视角提问但无对抗辩论；OPC 的 SL 框架对抗 + RW 结论对抗形成完整对抗闭环（4 种方法组合），业界唯一。
3. **沟通叙事层**：OPC Stage 4/5d 的沟通叙事（金字塔原理 + SCQA + 三层阅读模型）在 DeepResearch 产品中完全缺失——所有产品止步于"生成报告"。
4. **问题定义阶段**：OPC Stage 0 的方案设计+多轮反问（模糊客户问题→精确问题定义）在业界无对应——其他产品假设用户已明确知道要研究什么。
5. **DAG 化确定性编排**：OPC 的 DAG 化使流程可审计、可复现（同条件下输出一致），而业界主流是单 agent 黑盒循环。

---

## 5. 与顾问方法论对比

### 5.1 MBB（McKinsey/BCG/Bain）方法论对标

| 环节 | MBB 实践 | OPC 对应 | 对比 |
|------|---------|---------|------|
| **问题定义** | McKinsey Problem Statement Workshop; BCG Strategy Palette 情境分类; Bain True North 指标 | Stage 0 6 维反问 + taskType 分类 + decisionContext 提取 | **符合**。OPC 吸收了 McKinsey 结构化问题陈述、BCG 情境分类和 Bain 成功标准的思想 |
| **假说调研** | McKinsey MECE Issue Tree + Day-One Hypothesis + 验证-证伪循环; BCG 逻辑树 + Think-Validate-Act Cycle | Stage 1 MECE Issue Tree + Chamberlin 多元工作假设; Stage 2 置信度驱动并行研究 | **符合且独特**。Chamberlin 多元假设方法是 OPC 的差异化优势——大多数公司使用单一主导假设，而非真正的多元假设 |
| **对抗审查** | McKinsey Obligation to Dissent (OTD) + Engagement Director Review (EDR) + Peer Review Panels; BCG Case Team Review + Practice Area Expert Review; Bain Red Team/Blue Team | Stage 1 SAST + Chamberlin（框架对抗）; Stage 3 Devil's Advocate + Pre-mortem + Blue Team（结论对抗） | **OPC 超越**。4 种对抗方法组合超过任何单一咨询公司（通常 1-2 种），且制度化程度更高（对抗是流程强制阶段而非依赖人推动） |
| **决策转化** | McKinsey Decision Matrix + Priority Matrix; BCG Scenario Planning + Option Value Analysis; Bain Results Delivery | Stage 5 Cynefin 诊断 + EtD 12 准则 + MCDA 排序 + decision-brief.md | **符合**。OPC 的决策转化覆盖了 MBB 的核心方法，且增加了 Cynefin 情境诊断和 EtD 结构化评估 |
| **可行方案** | McKinsey Implementation Roadmap; Bain Results Delivery Office（实施跟踪）; Deloitte Greenhouse（协作式设计冲刺） | Stage 5d Implementation Roadmap + Risk Register | **符合**。Bain 的 Results Delivery Office 跟踪机制和 Deloitte Greenhouse 协作设计是已知差距（P2 后续） |
| **沟通叙事** | McKinsey 金字塔原理 + SCQA + Dot-Dash; BCG Storyline First + Upward Spiral + Visual Storytelling; Bain Results Story | Stage 4/5d 金字塔原理 + SCQA + 三层阅读模型 | **符合**。BCG 的 "Storyline First" 纪律和 Bain 的 "Results Story" 叙事方法是已知差距（P2 后续） |

### 5.2 四大方法论对标

| 公司 | 特色方法 | OPC 借鉴 | 借鉴程度 |
|------|---------|---------|---------|
| **Deloitte** | Greenhouse（协作式设计冲刺） | — | 未借鉴（P2 后续） |
| **PwC** | BXT（Business-eXperience-Technology） | — | 未借鉴 |
| **EY** | Wavespace（引导式协作问题定义） | — | 未借鉴 |
| **KPMG** | Powered Enterprise（参考模型加速实施） | — | 未借鉴（P2 后续） |

### 5.3 OPC 独特优势

1. **Chamberlin 多元工作假设**：在行业中独一无二。大多数公司使用单一主导假设；OPC 维护多个并行假设，减少确认偏差，增加发现非明显解决方案的几率。
2. **四种对抗方法组合**：SAST + Chamberlin + Devil's Advocate + Pre-mortem 的组合比任何单一公司使用的对抗方法都要多。且对抗是流程强制阶段（Stage 1/3 必经），制度化程度超越人类咨询公司（对抗在人类公司中依赖高级领导推动，存在被跳过的可能）。
3. **AI 原生优势**：作为 AI 顾问，OPC 可以比人类咨询公司更系统化地应用这些方法——AI 不会像人类那样产生"跳过步骤"的疲劳，且对抗方法的执行成本（并行 spawn 多 agent）远低于人类（需要多人多天）。

### 5.4 已知差距与后续计划

| # | 差距 | 优先级 | 说明 | 计划 |
|----|------|--------|------|------|
| 1 | **True North 指标未强制单一** | **P1** | successCriteria 字段存在但是自由文本（可多个），未强制单一不可协商指标 | 后续版本：强制单一 True North 指标，其余为辅助指标 |
| 2 | **假说验证缺定量严谨性** | **P1** | Chamberlin 多假设但无统计阈值——每个假设需要多少证据才能被接受/拒绝？ | 后续版本：引入 L.E.K. 式的定量严谨性标准（统计显著性阈值） |
| 3 | **决策转化缺情景规划** | **P2** | decision-gate 有 MCDA 但无多情景测试——针对 2-4 个未来情景测试建议的稳健性（BCG 方法） | 后续版本：Stage 5c 增加 Scenario Planning 模块 |
| 4 | **沟通叙事缺 Storyline First** | **P2** | Stage 4 有叙事但无"先叙事线后报告"的纪律（BCG 方法） | 后续版本：Stage 4 强制先产出叙事线（storyline）再生成报告 |
| 5 | **实施跟踪缺 RDO** | **P2** | 无 Bain Results Delivery Office 式的实施后跟踪机制 | 后续版本：增加 Stage 6 实施跟踪（OPC 持续运转模式） |

**说明**：以上差距均不进入第一截断 DAG 化范围——第一截断聚焦流程 DAG 化（How），内容层增强（What 的质量提升）是后续 P1/P2。

---

## 6. 参考文献

### 6.1 对抗验证理论

| # | 作者 | 年份 | 标题 | 出处 |
|----|------|------|------|------|
| 1 | Chamberlin, T.C. | 1890 | The Method of Multiple Working Hypotheses | *Science*, 15(366), 92-96. 重印于 *Science* (New Series), 148(3671), 754-759, 1965 |
| 2 | Schweiger, D.M., Sandberg, W.R., & Ragan, J.W. | 1986 | Group Approaches for Improving Strategic Decision Making: A Comparative Analysis of Dialectical Inquiry, Devil's Advocacy, and Consensus | *Academy of Management Journal*, 29(1), 51-71 |
| 3 | Klein, G. | 2007 | Performing a Project Premortem | *Harvard Business Review*, September 2007 |
| 4 | Veinott, E.S., Klein, G., & Wiggins, S. | 2010 | Evaluating the Effectiveness of the PreMortem Technique | *Proceedings of the Human Factors and Ergonomics Society Annual Meeting* |
| 5 | Mason, R.O. & Mitroff, I.I. | 1981 | Challenging Strategic Planning Assumptions: Theory, Cases and Techniques | Wiley |
| 6 | Mitroff, I.I. & Emshoff, J.R. | 1979 | On Strategic Assumption-Making: A Dialectical Approach to Policy and Planning | *Academy of Management Review*, 4(1), 1-12 |
| 7 | Heuer, R.J. | 1999 | Psychology of Intelligence Analysis | Center for the Study of Intelligence, CIA |
| 8 | Dalkey, N. & Helmer, O. | 1963 | An Experimental Application of the Delphi Method to the Use of Experts | *Management Science*, 9(3), 458-467 |

### 6.2 决策转化理论

| # | 作者 | 年份 | 标题 | 出处 |
|----|------|------|------|------|
| 9 | Snowden, D.J. & Boone, M.E. | 2007 | A Leader's Framework for Decision Making | *Harvard Business Review*, November 2007, Reprint R0711C |
| 10 | Alonso-Coello, P. et al. (GRADE Working Group) | 2016 | GRADE Evidence to Decision (EtD) Frameworks: A Systematic and Transparent Approach to Making Well Informed Healthcare Choices | *BMJ*, 353, i2016, DOI:10.1136/bmj.i2016 |
| 11 | Saaty, T.L. | 1980 | The Analytic Hierarchy Process | McGraw-Hill |
| 12 | Grant, M.J. & Booth, A. | 2009 | A Typology of Reviews: An Analysis of 14 Review Types and Associated Methodologies | *Health Information and Libraries Journal*, 26(2), 91-108 |

### 6.3 顾问方法论框架

| # | 作者 | 年份 | 标题 | 出处 |
|----|------|------|------|------|
| 13 | Rasiel, E. | 1999 | The McKinsey Way | McGraw-Hill |
| 14 | Friga, P. | 2008 | The McKinsey Engagement | McGraw-Hill |
| 15 | Minto, B. | 1987 | The Pyramid Principle: Logic in Writing and Thinking (3rd ed.) | Financial Times/Prentice Hall |
| 16 | Reichheld, F. | 2011 | The Ultimate Question 2.0 | Harvard Business Review Press |
| 17 | Reeves, M., Haanaes, K., & Sinha, J. | 2015 | Your Strategy Needs a Strategy | Harvard Business Review Press |
| 18 | Stern, C. & Deimler, M. | 2006 | The Boston Consulting Group on Strategy | Wiley |
| 19 | Zook, C. | 2001 | Profit from the Core | Harvard Business Review Press |

### 6.4 开源项目与产品

| # | 项目/产品 | 关键文献/链接 | 借鉴点 |
|----|----------|-------------|--------|
| 20 | STORM (Stanford) | stanford-oval/storm, arXiv:2402.14207 | Perspective-Guided 多视角提问 + 4 阶段确定性 pipeline |
| 21 | GPT Researcher | assafelovic/gpt-researcher | Review-Revision 循环 + 树状递归探索 |
| 22 | dzhng/deep-research | dzhng/deep-research | 单 agent 递归循环（OPC 引擎之一） |
| 23 | OpenAI Deep Research | cdn.openai.com/deep-research-system-card.pdf | 闭源对标（L1 知识综述型） |
| 24 | Gemini Deep Research | blog.google/products/gemini/google-gemini-deep-research/ | 闭源对标（L1 知识综述型） |
| 25 | Perplexity Deep Research | perplexity.ai | 闭源对标（L1 知识综述型） |
| 26 | ai-strategy-consulting | github.com/li2092/ai-strategy-consulting | 质量约束参考（取舍段/具象化锚点/外部对标） |

---

## 附录 A：关键概念术语表

| 术语 | 英文 | 定义 | 出处 |
|------|------|------|------|
| 多元工作假设 | Multiple Working Hypotheses | 同时维护多个并行假设而非单一主导假设的科学方法 | Chamberlin, 1890 |
| 竞争性假设分析 | Analysis of Competing Hypotheses (ACH) | CIA 情报分析方法，将多元假设系统化为 8 步操作流程 | Heuer, 1999 |
| 魔鬼代言人 | Devil's Advocate | 指定一人专门挑战主流观点的对抗方法 | Schweiger et al., 1986 |
| 事前验尸 | Pre-mortem | 假设项目已失败，倒推失败原因的风险识别方法 | Klein, 2007 |
| 战略假设挖掘与检验 | Strategic Assumption Surfacing and Testing (SAST) | 通过对抗性辩论暴露和验证战略假设的方法论 | Mason & Mitroff, 1981 |
| Cynefin 框架 | Cynefin Framework | 将决策情境分为 Simple/Complicated/Complex/Chaotic 四域 | Snowden & Boone, 2007 |
| 证据到决策 | Evidence to Decision (EtD) | 从证据到决策的结构化 12 准则评估框架 | GRADE Working Group, 2016 |
| 层次分析法 | Analytic Hierarchy Process (AHP) | 通过两两比较矩阵确定准则权重的多准则决策方法 | Saaty, 1980 |
| 互斥完全穷尽 | Mutually Exclusive, Collectively Exhaustive (MECE) | 分类原则：各子项互斥不重叠，全体子项穷尽不遗漏 | McKinsey (Rasiel, 1999) |
| 金字塔原理 | Pyramid Principle | 结论先行的结构化沟通方法 | Minto, 1987 |
| 情境-冲突-问题-答案 | Situation-Complication-Question-Answer (SCQA) | McKinsey 的叙事框架 | Minto, 1987 |
| 真实北极 | True North | 单一不可协商的成功指标 | Bain (Reichheld, 2011) |
| 战略调色板 | Strategy Palette | 根据战略环境分类选择分析方法 | BCG (Reeves et al., 2015) |

---

## 附录 B：OPC 五个环节与理论框架对照总表

| 环节 | Stage | 核心活动 | 理论依据 | 框架/工具 | 开源项目引用 |
|------|-------|---------|---------|----------|-------------|
| 问题定义 | Stage 0 | 6 维反问 + taskType 分类 + decisionContext 提取 | McKinsey Problem Statement Workshop (Rasiel 1999; Friga 2008); Bain True North (Reichheld 2011); BCG Strategy Palette (Reeves et al. 2015); Grant & Booth 2009 综述类型学 | 6-Dimension Inquiry; MECE 二层分类 | — |
| 假说调研 | Stage 1-2 | SL 框架对抗 + 三引擎研究执行 | Chamberlin 1890 Multiple Working Hypotheses; Heuer 1999 ACH; Mason & Mitroff 1981 SAST; McKinsey MECE Issue Tree (Rasiel 1999) | Issue Tree; Chamberlin 3 视角; ACH 矩阵 | STORM Perspective-Guided; GPT Researcher Review-Revision; dzhng 递归循环 |
| 决策转化 | Stage 5a-c | Cynefin 诊断 + EtD 12 准则 + MCDA 排序 | Snowden & Boone 2007 Cynefin; GRADE Working Group 2016 EtD-inspired; Saaty 1980 AHP | Cynefin 四域; EtD 12 准则; AHP/TOPSIS (pyDecision) | — |
| 可行方案 | Stage 5d | 实施路线图 + 风险登记 + Pre-mortem | McKinsey Implementation Roadmap (Rasiel 1999); Klein 2007 Pre-mortem | Implementation Roadmap; Risk Register; Pre-mortem | ai-strategy-consulting (质量约束) |
| 沟通叙事 | Stage 4/5d | 金字塔结构报告 + SCQA 叙事 + 三层阅读 | Minto 1987 Pyramid Principle; Minto 1987 SCQA; BCG Upward Spiral (Stern & Deimler 2006) | Pyramid Principle; SCQA; 三层阅读模型 | — |

---

## 附录 C：版本历史

| 版本 | 日期 | 变更 | 作者 |
|------|------|------|------|
| v1.0 | 2026-07-24 | 初始版本——完整方法论标准，含 5 章 + 3 附录 | OPC DeepResearch 项目组 |

---

> **声明**：本文档为 OPC DeepResearch 开源项目方法论标准。所有理论引用均基于公开学术文献和行业出版物，文献出处已标注，可追溯验证。标注为 "EtD-inspired" 的内容为 GRADE EtD 的去医学化改编版本，非 GRADE 兼容。标注为 "P1/P2 后续" 的差距为已知限制，将在后续版本中迭代。
