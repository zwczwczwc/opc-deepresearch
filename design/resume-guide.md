# OPC DeepResearch 优化 — Resume Guide

**用途**：上下文压缩后的恢复指南。压缩后用此文档恢复上下文。
**最后更新**：2026-07-24
**当前分支**：`feat/dag-pipeline`（DAG 化开发分支，从 master 8d93de5 切出）
**GitHub**：https://github.com/zwczwczwc/opc-deepresearch（public，gh cli 认证 zwczwczwc）

---

## 一、任务全貌（第一性原理）

### OPC 本质
**模糊客户问题 → 可执行决策建议的闭环**。5 环节：问题定义→假说调研→决策转化→可行方案→沟通叙事。顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）。

### 已完成阶段

**阶段 A-G**（之前会话）：静态评审 + E2E + 优化方案 + hyper research 对比 + P0/P1 实施 + 决策转化层（Stage 5）+ 三次 E2E（33→35→40）

**阶段 H：P0 可重复性优化**（本会话）
- 第一性原理：可重复性是科学性基础，区分同条件（系统噪声）vs 跨时间（时效性 feature）
- P0-A 三引擎 temp 降级（STORM 1.0→0 / GPT-R 0.4→0 / dzhng 默认→0）
- P0-B N-rollout 评估框架（auto-scorer.py + n-rollout-runner.sh + stats-compute.py）
- P0-C1 同条件结论一致性（conclusion-reproducibility-check.py）
- P0-D StructuredOutput 审查（LLM 推理 100% schema 覆盖）
- N=2 真实 N-rollout 验证：CV 14%→10.9%（temp 降级有效）
- 4 个 n-rollout-runner.sh Bug 修复（认证/exit code/JSON 解析/runId 冲突）
- auto-scorer 校准（偏差 +7→+0.67）+ 可追溯性 5 档制 + conditionNote 修复
- 5 个 commit（opc-deepresearch git init + dzhng + gpt-researcher）

**阶段 I：飞书文档交付**（本会话）
- C-1 叙事化结构设计（三层阅读模型：TL;DR 30秒→决策要素卡片 2分钟→完整 brief 10分钟）
- lark-cli 认证配置（app: cli_aaa5e800e2b89cc8, user 身份郑伟成）
- 飞书文档创建（综述 final-report + decision-brief 两个版本）
- **关键教训**：用户要"综述"我错给"决策建议"——内容定位必须对齐用户需求

**阶段 J：报告结构优化讨论**（本会话，**未实施**）
- 第一轮对抗讨论（结构严谨性/需求符合度/漏洞边界）→ 11 项变更方案
- 权威调研验证（PRISMA/ACM CSUR/Minto/开源系统）→ 9 项有依据 + 2 项修正
- 第二轮对抗讨论（内容设计/可行性/效果验证）→ 7 项收敛
- B 阶段对抗讨论（SKILL.md 改造方案/风险/一致性）→ 5 项 Leader 裁决
- **方向偏离发现**（关键）：全程做结构层优化，未触及内容层

**阶段 K：内容层 P0 系统修复**（本会话，**已完成+验收 PASS**）
- 第一性原理：方向偏离修正——从结构层转向内容层（证据强度/推理严谨性/数据准确性/覆盖全面性）
- 4 维度内容层评估（4 agent 并行：business-analyst×2 + adversarial-debater + planner）
- 发现 3 个 P0 系统问题 + SGLang PyPI 125x 低估（亲自 pypistats 验证 150M）
- SYS-1 质量门控响应：quality-gate.py gate_status+exit+--fail-on（grade=F 阻断交付）
- SYS-2 结构化引用：[Sn] 双重标记 + cite_checker 解析 Appendix D（total_pairs 0→33）
- SYS-3 生态指标刷新：workflow.js fetchEcosystemMetrics（agent+curl 模式，fetch 沙箱不可用已验证）
- 中文句号分割 bug 修复：_SENTENCE_SPLIT_RE 加 。！？（既有 bug，影响门控对中文报告）
- SYS-2 集成 bug 修复（方案 A2）：[Sn] 在 Appendix D 有对应行即判 supported-mechanical
- 验证：单元测试 35/35 + E2E（21 agents）gate_status=PASS 89.1 B
- 改动：quality-gate.py / workflow.js / SKILL.md（纳入仓库）/ test_quality_gate.py / test/unit-test.js
- commit 8d93de5 已 push GitHub

**阶段 L：第一截断 DAG 化规划**（当前，**规划中**）
- 用户目标：作为开源项目，第一性原理导出需求下，用明确 DAG 完成整个顾问流程
- 后续阶段规划：调研固化多个 agent，Leader 组织团队（agent swarm 思路）
- 现状盘点：Stage 2/3b/5 已 DAG 化，Stage 0/1/3/3c/4 依赖 Leader 手动编排
- 待决策：Stage 1/3 对抗辩论 DAG 化（teammate→Workflow parallel+pipeline）+ 开源运行时依赖（CC CLI）
- 任务 T1-T7（见第八节），当前在 feat/dag-pipeline 分支

---

## 二、第一性原理方向偏离发现（已修正）

### 偏离分析（阶段 J 发现，阶段 K 修正）

| 用户需求 | 实际做的 | 偏离 |
|---------|---------|------|
| "优化报告内容" | 11 项变更全是结构层（Taxonomy/Limitations/SCQA/合并ES/移附录） | ❌ 结构≠内容 |
| "逻辑结构严谨吗" | 结构重组让报告更易读 | ⚠️ 部分对齐（结构是载体非内容） |
| "流程优化 ROI 高" | B 阶段固化结构变更到 SKILL.md | ❌ 二次偏离（固化结构优化非内容优化） |

### 未触及的内容层优化（第一性原理核心）

顾问报告核心价值是内容质量，但全程未触及：
1. **Findings 证据强度**：关键主张引用是否可追溯、是否多源验证
2. **推理严谨性**：因果链是否成立、有无逻辑跳跃、反证是否充分
3. **数据准确性**：性能数字/版本号/星数等是否准确、是否过时
4. **覆盖全面性**：是否遗漏重要框架/维度/场景

### 待决策

- **选项 1（推荐）**：暂停结构固化，先评估内容层优化需求
- **选项 2**：明确 B 阶段是结构层，实施后单独评估内容层
- **选项 3**：结构固化 + 内容层评估并行

---

## 三、阶段 J 报告结构优化方案（未实施，待方向确认）

### 11 项变更（9 项有权威依据 + 2 项修正）

| # | 变更 | 权威依据 | 优先级 |
|---|------|---------|--------|
| 1 | 合并 Summary+ES | 咨询最佳实践 | P0 |
| 2 | SCQA 决策背景（修正：非 Introduction） | Minto 明确反对 Introduction | P0 |
| 3 | 新增 Taxonomy | ACM CSUR 强制 | P0 |
| 4 | 第0章移附录 | 咨询最佳实践 | P0 |
| 5 | 反事实两层 | 金字塔原理 | P0 |
| 6 | 移除 Stage 3d 流程产物 | 咨询报告不含内部流程 | P0 |
| 7 | 新增 Limitations | PRISMA Item 23a 强制 | P1 |
| 8 | 成本方法论+范围 | OPC 创新 | P1 |
| 9 | Future Outlook 展开（修正：限篇幅） | CSUR vs Minto 折中 | P1 |
| 10 | 标题"基于系统调研的咨询报告" | 避免"系统综述"PRISMA 严格定义 | P0 |
| 11 | 风险移入 Recommendations | 咨询最佳实践 | P2 |

### B 阶段 SKILL.md 改造方案（3.5h，待实施）

| 改动位置 | 内容 | 工时 |
|---------|------|------|
| Stage 4 (L598-636) | 交付层级调整（报告顺序非物理移动）+ 飞书可选步骤 | 1h |
| Stage 5d (L713-735) | decision-brief 9 节（TL;DR+决策要素卡片+条件快照）+ 质量约束 5 项 | 1.5h |
| Stage 3 Step 4 | final-report 结构要求（Taxonomy/Limitations/SCQA） | 0.5h |
| workflow.js RW_PROMPT | 末尾加提示行（不改代码逻辑） | 0.5h |

### Leader 裁决（5 项，已验证）

1. final-report 不移 attachments/（n-rollout-runner.sh L266 硬编码路径）
2. result.json reportPath 字段不变（n-rollout-runner L227 解析依赖）
3. workflow.js RW_PROMPT 加提示行（7/11 项需 Leader 从 RW 推导，增强引导）
4. L1 路由不变（无 decision-brief）
5. decision-brief 新增节为非编号节（conclusion-reproducibility-check.py 解析编号节不受影响）

### 验证方法

- auto-scorer N≥3 取均值（σ=5.13 噪声，用 N=2 CV=10.9% 估计）
- 4 指标 AND：auto-scorer≥38 ∧ FK≤12 ∧ 检查表≥12/15 ∧ ES≤40 行
- 5 数据点内容准确性抽查
- E2E 真实运行验证

---

## 四、阶段 H 可重复性成果

### N=2 方差基线（temp 降级后）

- 总分：39.0 ± 4.24，CV=10.9%，同条件 True
- temp 降级后 CV=10.9% < calibration-v2 CV=14%（上界）→ temp 降级有效
- 5 维度 std=0（完全可重复）：框架覆盖度/时效性/可重复性/多维度对比/未来展望

### 关键文件

- **auto-scorer.py**：LLM 10 维度评分（硬锚点+保守评分+OPC 定位校准，偏差 +0.67）
- **n-rollout-runner.sh**：N 次运行编排（4 Bug 已修：认证/exit code/JSON 解析/runId 冲突）
- **stats-compute.py**：t 分布统计（N≤5 小样本，conditionNote 用 manifest startTime）
- **conclusion-reproducibility-check.py**：4 维度结论一致性（放宽标准）

### 第二阶段（P0-F/C2 跨时间溯源）暂缓

- 准入条件：真实 N-rollout 验证层 1 方差可控 + OPC 有跨时间运行需求
- 当前未满足（OPC 未投产，无跨时间场景）

---

## 五、阶段 I 飞书文档成果

### lark-cli 配置

- app: cli_aaa5e800e2b89cc8（feishu），user 身份郑伟成已登录
- docs +create v2 API，支持 markdown 导入
- 飞书文档创建：decision-brief（bot 身份）+ final-report 综述（user 身份）

### 飞书文档

- 综述：https://my.feishu.cn/docx/NhZWdQnMtoh9QnxF2c6cq1mPn8b（user 身份，有管理权限）
- decision-brief：https://my.feishu.cn/docx/G01zdJgf9oigf7xxJs9cT5C7nHc（bot 身份，需授权）

### C-1 叙事化设计

- 三层阅读模型：TL;DR（30秒）→ 决策要素卡片（2分钟）→ 完整 brief（10分钟）
- 设计文档：/tmp/shared/opc-deepresearch/narrative-structure-design.md

---

## 六、关键文件索引

### 核心文件
- **SKILL.md**：`/home/claude/.claude/skills/opc-deepresearch/SKILL.md`（894 行，Stage 0-5）
- **workflow.js**：`/home/Projecrt/opc-deepresearch/workflow.js`（Stage 2 + Phase 0-2 prompt）
- **decision-gate.py**：`/home/Projecrt/opc-deepresearch/decision-gate.py`（Stage 5 决策转化）
- **quality-gate.py**：`/home/Projecrt/opc-deepresearch/quality-gate.py`（Stage 3b 质量门控）

### 可重复性文件（阶段 H 新增）
- auto-scorer.py / n-rollout-runner.sh / stats-compute.py / conclusion-reproducibility-check.py

### 阶段 J 讨论产出（/tmp/shared/opc-deepresearch/）
- survey-structure-review/（第一轮：structure/planner/hunter draft + leader-adjudication.md）
- report-structure-survey.md（权威调研，PRISMA/ACM CSUR/Minto 验证）
- optimization-content-discussion/（第二轮：content/feasibility/effectiveness draft + leader-final-adjudication.md）
- skill-optimization-discussion/（B 阶段：architect/risk/consistency draft）

### 引擎服务
- GPT Researcher: localhost:8001（TEMPERATURE=0）
- STORM: localhost:8004（temperature=0, top_p=1）
- dzhng: localhost:8003（generateText temperature=0）
- LLM 端点：clawbot:11434

### Git 仓库（阶段 H 新增）
- opc-deepresearch（git init，5 commit）
- engines/dzhng/src（独立 git，generate-json.ts）
- gpt-researcher（独立 git，docker-compose.jina.yml TEMPERATURE=0）

### 备份
- `/home/Projecrt/opc-deepresearch.bak.20260722-p0/`
- `SKILL.md.bak.20260722-phase0`

---

## 七、记忆文件

- `feedback_leader-must-review-agent-output.md`——Leader 必须 review agent 产出（多次违反）
- `feedback_reproducibility-two-layers.md`——可重复性区分同条件/跨时间（本会话新增）
- `opc-deepresearch-optimization-principles.md`（优化原则）
- `opc-llm-endpoint-convention.md`（LLM 端点规范）

---

## 八、待解决问题（按第一性原理优先级）

### P0 第一截断 DAG 化（当前最高优先级，feat/dag-pipeline 分支）
开源项目目标：用明确 DAG 完成整个顾问流程。现状 Stage 2/3b/5 已 DAG 化，Stage 0/1/3/3c/4 依赖 Leader 手动。

**待决策**（确认后推进）：
- 决策 1：Stage 1/3 对抗辩论 DAG 化——选项 A（teammate→Workflow parallel+pipeline，推荐）/ 选项 B（保留 teammate 依赖 CC 运行时）
- 决策 2：开源运行时依赖——选项 A（依赖 CC CLI，推荐）/ 选项 B（独立 agent 调度）

**任务 T1-T7**（决策 A/A 下）：
| # | 任务 | 类型 |
|---|------|------|
| T1 | Stage 1 SL 对抗 DAG 化（teammate→Workflow parallel 3 视角 + pipeline 交叉验证） | 核心改造 |
| T2 | Stage 3 RW 对抗 DAG 化（QR1/DA/Pre-mortem parallel + pipeline 裁决） | 核心改造 |
| T3 | Stage 3c 修补 DAG 化（gate_status 驱动返工条件） | 核心改造 |
| T4 | 端到端 DAG 入口（串联 Stage 0→5，输入问题输出报告） | 集成 |
| T5 | Stage 0 非交互模式（传 research-plan.json 跳过反问） | 增强 |
| T6 | 开源就绪（requirements.txt/package.json/Dockerfile/示例/README） | 工程 |
| T7 | 端到端验证（示例课题跑完整 DAG 可复现） | 验收 |

**不做项**（第一截断边界）：agent swarm（后续阶段）/ 独立 agent 调度 / P1 内容层系统问题 / Stage 0 完全自动化

### P1 内容层系统问题（阶段 K 评估发现，待后续）
- SYS-4 评分体系伪精确性（DS/RA 评分无锚点/无信度）
- SYS-5 反证装饰化（修补在框架内加注，非挑战框架）
- SYS-6 成本维度覆盖不对称（Stage 1 无维度覆盖矩阵）
- SYS-7 性能数据无原始来源快照（RA 抓取不保存快照）

### P2 结构层固化（阶段 J 方案，待内容层后）
- SKILL.md 改造（11 项变更 + B 阶段 3.5h，5 项 Leader 裁决已验证）
- 注意：结构层优化，非内容层

### P3 第二阶段可重复性（暂缓）
- P0-F 输入快照机制 + P0-C2 跨时间变化溯源
- 准入条件：真实 N-rollout 验证 + OPC 跨时间运行需求

### P4 其他
- L3 E2E 验证 / 持续运转机制（依赖 paperclip）/ ST-1 教学性任务
- planner agent MCP 可用性排查（影响所有 web 验证 agent）

---

## 九、压缩后恢复指引

1. **确认分支**：`git branch --show-current` 应为 `feat/dag-pipeline`（DAG 开发分支）
2. 读本文件恢复上下文（重点：第一节阶段 K/L + 第八节 P0 DAG 任务）
3. 读 SKILL.md 确认当前架构：`/home/Projecrt/opc-deepresearch/SKILL.md`（已纳入仓库）
4. 读记忆文件（leader-must-review + reproducibility-two-layers + optimization-principles）
5. **关键决策点**：DAG 化决策 1/2（第八节 P0）——Stage 1/3 对抗辩论 DAG 化方式 + 开源运行时依赖
6. GitHub 仓库：https://github.com/zwczwczwc/opc-deepresearch（gh cli 已认证 zwczwczwc）
7. 阶段 K 产出在 /tmp/shared/opc-deepresearch/content-layer-evaluation/（4 维度评估 + Goal Judge）
8. 遵循 CLAUDE.md 规则（委托优先/模型分层/Goal Judge/讨论不执行/**Leader 必须 review agent 产出**）

---

## 十、Leader review 教训（持续累积）

- 20260721 E2E：宣布"0 error"实际 5 引擎空报告被误报 success
- prompt 调研 v1/v2：scout 两次编造，没 review 就设计方案
- 阶段 J：2 次声称"Leader review 完成"但只读片段就裁决（A 阶段 + B 阶段）
- 阶段 I：用户要"综述"错给"决策建议"——内容定位未对齐用户需求
- 阶段 K：验证 agent 说中文句号不识别是"设计行为"——Leader 查证是真实 bug（_SENTENCE_SPLIT_RE 只匹配英文）；SYS-2 集成 bug（RW 产出正确但 total_pairs=0）需查证根因非照单全收
- **核心**：review 不是可选步骤；委托是手段，验收才是目的；方向偏离比执行偏差危害更大；否定性结论必须查证根因

---

*本指南基于第一性原理。阶段 K 内容层 P0 修复已完成验收，当前阶段 L 第一截断 DAG 化（feat/dag-pipeline 分支），核心待决策：Stage 1/3 对抗 DAG 化方式 + 开源运行时依赖*
