# OPC DeepResearch 优化 — Resume Guide

**用途**：上下文压缩后的恢复指南。压缩后用此文档恢复上下文。
**最后更新**：2026-07-26
**当前分支**：`feat/dag-pipeline`（DAG 化开发分支，已 push GitHub）
**GitHub**：https://github.com/zwczwczwc/opc-deepresearch（public，gh cli 认证 zwczwczwc）
**最新 commit**：`f2b3713`（fix: 修复质量门控路径不一致 + 移除 schema 依赖 P2）

---

## 〇、第一性原理总纲（最高优先级，防方向偏离）

> **⚠️ 任何后续工作开始前，必须先对照本节判断是否偏离第一性原理。方向偏离比执行偏差危害更大。**

### OPC 本质（不可动摇）
**模糊客户问题 → 可执行决策建议的闭环**。5 环节：问题定义→假说调研→决策转化→可行方案→沟通叙事。

### 顾问价值公式（一切优化的北��星）
**顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）**
- **内容层**：证据强度、数据准确性、推理严谨性、覆盖全面性 → 提升决策建议质量
- **结构层**：SCQA 叙事、ES 合并、Taxonomy 分类、Limitations 诚实声明 → 提升沟通叙事
- 任何优化必须能映射到这两个维度之一，否则是无效优化

### 方向偏离历史教训（必须铭记）
| 阶段 | 偏离 | 修正 |
|------|------|------|
| 阶段 J | 全程做结构层优化未触及内容层 | 阶段 K 修正（内容层 P0 修复 SYS-1/2/3）|
| 阶段 I | 用户要"综述"错给"决策建议" | 内容定位未对齐用户需求 |
| 阶段 L | DAG 化是流程优化（How），非需求变动（What）—— 正确，未偏离 | — |
| 阶段 M | P1+P2 修复同时覆盖内容层（SYS-4~7）+ 结构层（SKILL.md 11 项）—— 正确，未偏离 | — |
| 阶段 N | run-dag.js 适配交付层级 v2（结构层）—— 正确，未偏离 | — |
| 阶段 O | 质量门控路径+schema 修复（内容层证据强度）—— 正确，未偏离 | — |
| 阶段 P | teammate 机制验证+范式库调研（架构演进，映射内容层+结构层）—— 正确，未偏离 | — |

**防偏离自检**：每次开始新工作前自问——"这项工作提升的是决策建议质量还是沟通叙事？若两者都不是，立即停止重新对齐。"

### 两种运行模式（方案 B 完全分离，阶段 L 确定）
- **纯 DAG 模式**（run-dag.js）：Workflow parallel+pipeline，确定性可复现，开源默认，~80% 质量
- **teammate SOP 模式**（手动 spawn）：Leader spawn adversarial-debater，多轮 SendMessage 辩论，深度增强，~95% 质量
- 两者完全分离，不混合。核心判断：决策建议质量优先于可复现性时用 teammate SOP，反之用纯 DAG

### opus 分工原则（阶段 P 修正，覆盖设计决策 5 的保守倾向）
- **Leader 角色 = 编排者，不是 opus 载体**：用 Leader 是因为组织 teammate 需要 Leader（spawn+SendMessage+裁决），不是因为要用 opus
- **三层委派优先级**：① 能 workflow/DAG 化 → workflow（sonnet/haiku）② 不能 DAG 但 sonnet 能做 → spawn sonnet ③ sonnet 做不了的高阶推理 → Leader 主会话兜底（opus subagent 被 deny，opus 只能 Leader 主会话）
- **opus 只做高质量推理和总结**：SCQA 叙事/Limitations 7+2 区分/Cynefin 诊断/decision-brief 生成等高阶。机械工作（Taxonomy/成本/Future Outlook/Appendix/EtD 逐条/MCDA/scaffold）委派 sonnet/haiku
- **不预设"高阶=Leader 亲自做"**：先试 sonnet，不行才 Leader 兜底
- 详见记忆 `feedback_opus-division-of-labor.md`

### teammate 机制结论（阶段 P 实验确认）
- **teammate 必须 Leader 主会话组织**：实验确认 Workflow 内 agent() 可传 name（不报错），但 agent 是一次性 worker（spawn→执行→返回→结束），不保持活跃，无法多轮辩论
- **Workflow 适合"并行多视角审查"**（各 agent 独立查同一对象，Leader 裁决），**不适合"多轮往返辩论"**（需常驻 teammate + SendMessage 横向质疑）
- teammate SOP 的 Stage 1/3 多轮辩论只能 Leader spawn 常驻 teammate + SendMessage，无法 DAG 化
- 详见 `/tmp/shared/opc-deepresearch/p0-teammate/research.md` + experiment.js 实验结果

---

## 一、任务全貌（阶段进度）

### 已完成阶段

**阶段 A-K**（之前会话）：静态评审 + E2E + 优化方案 + hyper research 对比 + P0/P1 实施 + 决策转化层（Stage 5）+ 三次 E2E + 飞书交付 + 内容层 P0 修复（SYS-1/2/3 + 中文句号，commit 8d93de5）

**阶段 L：第一截断 DAG 化**（已完成+验收 PASS，commit 14a6709）
- 第一性原理：DAG 化是流程优化（How）非需求变动（What），5 环节+对抗验证核心价值不变
- 调研：3 份报告 + Leader 深度评审（6 项设计决策）
- 文档：docs/ARCHITECTURE.md + docs/METHODOLOGY.md（17 项理论引用）
- T1a-T4：stage1/stage3/stage3c/run-dag.js DAG 脚本
- T6 开源就绪 + T7 端到端验证（6 bug 修复 + 纯 DAG 闭环跑通）
- P1 修复：P1-1 stage3 [Sn] 强化 / P1-2 SKILL.md 运行模式选择

**阶段 M：P1+P2 修复**（本会话，**已完成+验收 PASS**，commit e9df74b）
- 第一性原理：同时覆盖内容层（SYS-4~7 提升决策建议质量）+ 结构层（SKILL.md 11 项提升沟通叙事），未偏离
- 内容层修复（5 项）：
  - null 防御：stage3 3 个 reviewer agent 加 null 检查，LLM 500 优雅降级
  - SYS-4 评分锚点��DS/RA prompt 增 5 级锚点+评分一致性，DS_SCHEMA 增 scoringIntegrity
  - SYS-5 反证装饰化：stage3c 增挑战路径+ESCALATE 升级机制（3 层闭环贯通）
  - SYS-6 维度覆盖：stage1 SL Debater 增 7 维通用 checklist+交叉验证对比表
  - SYS-7 快照：RA schema 增 rawContent/snapshotPath/contentHash，prompt 增快照保存
- 结构层修复（SKILL.md 11 项）：SCQA/ES合并/Taxonomy/Limitations/成本方法论/Future Outlook 等，通用化处理，不改 workflow.js
- 端到端验证：p1-verify-20260725，DONE，36 agents，quality-gate PASS/100，cite_pairs 0→21
- commit e9df74b 已 push feat/dag-pipeline

**阶段 N：run-dag.js 适配 SKILL.md 新结构**（本会话，**已完成+验收 PASS**，commit 63704d8）
- 第一性原理：适配交付层级 v2 到纯 DAG 模式，映射结构层（沟通叙事）；诚实标注"不生成 decision-brief"的设计边界（设计决策 5），未偏离
- 5 项改动：Stage 4 路径区分 L1/L2/L3 + decision-brief 占位文件 + result JSON 时序修复（Stage 5 后写入，修复 stage5ScaffoldReady 永远 false）+ buildFinalResult 扩展 + Stage 5 summary 调用
- 4 项审查修复（code-reviewer 发现 2 MEDIUM + 4 LOW，Leader 裁决修 4 项砍 2 项）：taskType 一致性 + 返回值 decisionBriefPath + summary 失败状态 + L1 字段整洁
- 端到端验证：verify-stage4-20260725，36 agents/0 error，L2/L3 输出 final-report(97KB) + decision-brief 占位 + result JSON（deliveryVersion='2'/REQUIRES_LEADER）
- commit 63704d8 已 push feat/dag-pipeline

**阶段 O：质量门控路径+schema 修复（P2）**（本会话，**已完成+验收 PASS**，commit f2b3713）
- 第一性原理：质量门控真实执行保障证据强度（内容层），未偏离
- 根因（debugger 审计 + Leader 查证）：runStage3b sourcesDir 指向 /tmp/shared/.../artifacts（不存在），实际源报告在 /tmp/opc-artifacts/{runId}/。quality-gate.py 检测 sources 不存在 → sys.exit(1) → 质量门控静默失败，qa-output/ 从未创建，gateStatus 降级 CONDITIONAL/0。schema 偶发失败是表象
- 层 1 路径统一：main() 增加 stage2ArtifactsDir（从 stage2Result.artifactsDir 赋值），runStage3b/3c sourcesDir 改用它（3 级 fallback），4 个调用点传参
- 层 2 移除 schema：runStage3b 重写 3-step（haiku 执行 quality-gate.py + haiku cat 读文件 + 代码 JSON.parse），消除 LLM 数据提取不可靠性
- 端到端验证：verify-p2-20260726，stage3b DONE/PASS/98.8（修复前 DONE_WITH_CONCERNS/CONDITIONAL/0），qa-output/ 创建（cite-check 33 pairs/independence 19 源/lint 0 error）
- commit f2b3713 已 push feat/dag-pipeline

**阶段 P：teammate 机制验证 + 顾问公司范式库调研**（本会话，**已完成调研，待 P0 验证**）
- 第一性原理：teammate SOP 是 95% 质量模式的载体（内容层决策建议+结构层叙事），验证其能否跑通 + 扩展范式库提升覆盖度，未偏离
- **teammate 机制验证**（research-scout 四重分析 + Leader 亲跑 experiment.js 实验）：
  - 实验 A：agent() 传 name 不报错（推翻 research-scout "无 name 参数"论断）
  - 实验 B：Workflow agent 可 SendMessage 发给 main（Leader 收到 "hello from workflow agent B"）
  - ��验 C：agent→agent SendMessage 失败（"agent-c2 is not found among active agents"——一次性 agent 不常驻）
  - 结论：teammate 必须 Leader 主会话组织，无法 DAG 化
- **顾问公司组织架构+范式库调研**（business-analyst，592 行）：
  - MBB/Big4/精品组织架构 + 按咨询类型组队（战略/运营/技术/尽调/实施）
  - 提炼 5 协作范式，设计 OPC 4 范式库：A 对抗辩论（保留增强）/ B 专家小组（核心新增）/ C 跨职能审查（重要新增）/ D 快速验证（轻量新增）
  - Leader 组织逻辑：Stage 0 决策树选范式 + 多范式组合
  - 详见 `/tmp/shared/opc-deepresearch/teammate-paradigm/research.md`
- **opus 分工修正**：用户纠正"Leader 是编排者非 opus 载体"，opus 只做高阶推理，机械工作委派 sonnet/haiku（见第〇节 opus 分工原则）
- 待 P0 验证现有范式 A 跑通后，再扩展范式 B/C/D

---

## 二、端到端验证结果（关键）

### 阶段 M 验证（p1-verify-20260725，最新）✅
- **status: DONE**，36 agents / 0 error，预算 $2.9/$5
- Stage 1 DONE（5 branches, 11 uncertainties）→ Stage 2 DONE → Stage 3 DONE（25 revisions, 8 risks）→ Stage 3b **PASS/100** → Stage 3c 跳过（PASS）→ Stage 4 DONE
- **cite_pairs 0→21**（P1-1 修复显著生效，T7 v5 是 0）
- **SYS-6 维度覆盖矩阵生效**（sl-merged-framework + 3 debater 含维度覆盖矩阵）
- **SYS-7 快照生效**（18 个快照文件创建）
- **SYS-4 评分锚点部分体现**（final-report 加权评分矩阵+评分修订说明+评分依据追溯；不确定性范围 ± 未见）
- 首次运行 RA-MERGE 失败（LLM 端点大上下文间歇性故障，与修复无关），resume 重跑成功

### 阶段 L 验证（T7 v5，历史基线）
- 第 5 次运行成功：35 agents，126 分钟，final-report.md（411 行）
- 6 bug 修复（详见记忆 feedback_workflow-script-pitfalls.md）
- 质量对比：推理严谨性 T7 胜（置信度降级+15 风险登记+37 修订可追溯），覆盖全面性 v3 胜（903 vs 411 行）

### 对比 T7 v5（改造前）→ 阶段 M（改造后）
| 维度 | T7 v5 | 阶段 M | 变化 |
|------|-------|--------|------|
| cite_pairs | 0 | **21** | ✅ 显著提升（P1-1 生效）|
| quality-gate | FAIL/57 | **PASS/100** | ✅ 显著提升 |
| 报告行数 | 411 | 431 | 覆盖全面性未退步 |
| Stage 3 对抗 | 15 revisions | 25 revisions/8 risks | 对抗透明度保持 |

---

## 三、第一性原理方向偏离发现（阶段 J→K→L→M）

- 阶段 J 全程做结构层优化未触及内容层 → 阶段 K 修正（内容层 P0 ��复）
- 阶段 L DAG 化（流程优化，不改 What，未偏离）
- 阶段 M P1+P2 修复（内容层+结构层同时覆盖，未偏离）
- 详见第〇节"方向偏离历史教训"

---

## 四、关键文件索引

### DAG 脚本
- **run-dag.js**（650行）：端到端 DAG 入口，串联 Stage 0→5
- **stage1-workflow.js**（1000行，阶段 M +52）：Stage 1 SL 框架对抗 DAG + **SYS-6 维度覆盖矩阵**
- **stage3-workflow.js**（1169行，阶段 M +12）：Stage 3 RW 结论对抗 DAG + **null 防御**
- **stage3c-patch-workflow.js**（705行，阶段 M +42）：Stage 3c 修补 DAG + **SYS-5 挑战路径+ESCALATE 升级**
- **workflow.js**（2574行，阶段 M +44）：Stage 2 三引擎研究 + **SYS-4 评分锚点+SYS-7 快照**

### 核心文件
- **SKILL.md**（1166行，阶段 M +130）：5 阶段定义 + 运行模式选择 + **11 项结构层改造**（SCQA/ES/Taxonomy/Limitations 等）
- **quality-gate.py**（1392行）：Stage 3b 质量门控
- **decision-gate.py**（460行）：Stage 5 决策转化工具
- **teammate-debate-design.md**：Stage 1/3 teammate SOP（完全分离模式用）

### 标准文档
- **docs/ARCHITECTURE.md**：DAG 架构 + 6 项设计决策 + 模型分层 + 风险缓解
- **docs/METHODOLOGY.md**：5 环节理论 + 17 项引用 + 开源项目对比 + 顾问方法论对标

### 开源交付物
- requirements.txt / package.json / Dockerfile / docker-compose.yml
- examples/research-plan-example.json / README.md（重写）

### 引擎服务
- GPT Researcher: localhost:8001 / STORM: localhost:8004 / dzhng: localhost:8003
- LLM 端点：clawbot:11434（偶发 500，大上下文+大输出场景易触发"error decoding response body"）

### 阶段 M 诊断产出
- /tmp/shared/opc-deepresearch/p1-fix-research/（SYS-4~7 现状 + SKILL.md 改造方案调研）
- /tmp/shared/opc-deepresearch/p1-verify-diagnosis/ra-merge-failure.md（RA-MERGE 失败根因诊断）

---

## 五、记忆文件

- `feedback_workflow-script-pitfalls.md`（阶段 L）：Workflow 脚本 5 大陷阱
- `feedback_leader-must-review-agent-output.md`：Leader 必须 review agent 产出
- `feedback_reproducibility-two-layers.md`：可重复性区分同条件/跨时间
- `opc-deepresearch-optimization-principles.md`：优化原则
- `opc-llm-endpoint-convention.md`：LLM 端点规范

---

## 六、待解决问题（按第一性原理优先级）

### P0 teammate SOP 端到端验证（待启动，方案已定）⭐ 最高优先级
- **目标**：验证 teammate SOP 完整流程跑通 + decision-brief 真实生成 + 95% 质量基线（阶段 L/M/N/O 改造后首次完整验证）
- **方案**：复用 p1-verify-20260725 的 research-plan.json（LLM 推理框架选型，有阶段 I 基线可对比）+ 跳过 Stage 0 多轮反问
- **执行方式**（teammate 必须 Leader 组织 + opus 分工修正）：
  - Stage 1/3：Leader spawn 3 adversarial-debater teammate + SendMessage 2 轮辩论 + 裁决（必须 Leader，无法 DAG 化）
  - Stage 2：Workflow（workflow.js，已 DAG 化）
  - Stage 3b：haiku（P2 已修复）
  - Step 4.5 结构重组：spawn sonnet/haiku（机械+半机械），Leader 仅兜底 sonnet 做不了的（Limitations 7+2/风险融入）
  - Stage 5 决策转化：haiku scaffold + sonnet EtD/MCDA/Cynefin，Leader 仅兜底 decision-brief（若 sonnet 不达标）
- **验证检查清单**：teammate 通信可用 / Step 4.5 11 节组装 / Stage 5 真实 decision-brief（非占位）/ 质量对比阶段 I
- **前置已完成**：teammate 机制验证（阶段 P，确认必须 Leader 组织）+ 顾问公司范式库调研（阶段 P）

### P1 已完成（阶段 M 验证）
- ✅ 重跑 T7 验证 P1-1：cite_pairs 0→21，修复生效
- ✅ workflow.js null 防御：stage3 3 个 reviewer 加 null 检查（代码层通过，未真实触发）
- ✅ SYS-4~7 内容层系统问题：全部修复并验证

### P1 未充分验证项（阶段 M 诚实标注）
- **null 防御**：本次未遇 LLM 500，未真实触发验证（代码层 review 通过）
- **SYS-5 ESCALATE**：gate PASS 未进修补，挑战路径未触发（代码层 3 层闭环验证通过）
- **SYS-4 不确定性范围 ±**：final-report 未见显式 ± 标注（加权+依据已体现，± 未充分落地）

### P1 新增 gap（阶段 M 发现，阶段 N 已修复）
- ✅ **SKILL.md 新结构 vs run-dag.js 实现不一致**：阶段 N 已修复（commit 63704d8）。run-dag.js 适配交付层级 v2，L2/L3 输出 final-report + decision-brief 占位 + result JSON 扩展字段，诚实标注纯 DAG 边界

### P2 结构层固化（阶段 M+N 已完成）
- ✅ SKILL.md 改造 11 项变更（commit e9df74b）
- ✅ run-dag.js 适配 SKILL.md 新结构（commit 63704d8，见阶段 N）

### P2.5 teammate 范式库扩展（P0 验证后启动）⭐ 架构演进
- **背景**：阶段 P 调研确认从单一"对抗辩论"扩展为按咨询类型匹配的 4 范式库（详见 `/tmp/shared/opc-deepresearch/teammate-paradigm/research.md`）
- **4 范式库**：
  - 范式 A 对抗辩论（保留增强）：3 agent，L2/L3 选型决策
  - 范式 B 专家小组（核心新增）：3-4 agent+Leader，L1/L2 多领域综合，按课题特征激活现有 agent（code-reviewer/security-auditor/business-analyst 等）
  - 范式 C 跨职能审查（重要新增）：4 agent，L2/L3 复杂多维决策，同一方案多视角同步
  - 范式 D 快速验证（轻量新增）：2 agent，L1 简单
- **Leader 组织逻辑**：Stage 0 决策树选范式 + 多范式组合（如先对抗定方向再专家深化）
- **实施优先级**（business-analyst 建议）：P0 范式 B prompt 模板+专家激活映射表+Stage 0 决策树 → P1 范式 A 增强+范式 C → P2 范式 D+多范式组合
- **技术约束**：范式 B/C 的专家 agent（code-reviewer 等）当前 frontmatter 不含 SendMessage，需加 SendMessage 或改为"专家产出 md+Leader 读文件整合"
- **前置**：P0 验证范式 A 跑通（先验证基线再扩展）

### P3 第二阶段可重复性（暂缓）
- P0-F 输入快照机制 + P0-C2 跨时间变化溯源
- 准入条件：真实 N-rollout 验证 + OPC 跨时间运行需求

### P4 其他
- L3 E2E 验证 / 持续运转机制（依赖 paperclip）/ ST-1 教学性任务
- planner agent MCP 可用性排查

---

## 七、压缩后恢复指引

1. **确认分支**：`git branch --show-current` 应为 `feat/dag-pipeline`，最新 commit `f2b3713`
2. **读本文件第〇节"第一性原理总纲"**（最高优先级，防方向偏离）—— 任何新工作前必读，特别注意 opus 分工原则 + teammate 机制结论
3. 读本文件第一节（阶段进度，含阶段 P）+ 第二节（端到端验证结果）+ 第六节（待办，P0 最高优先级）
4. 读 SKILL.md 确认运行模式选择 + 11 项结构层改造
5. 读 docs/ARCHITECTURE.md（DAG 架构 + 6 设计决策）+ docs/METHODOLOGY.md（理论引用）
6. 读记忆文件（workflow-script-pitfalls + leader-must-review + reproducibility-two-layers + opus-division-of-labor）
7. GitHub 仓库：https://github.com/zwczwczwc/opc-deepresearch（feat/dag-pipeline 分支已 push）
8. 遵循 CLAUDE.md 规则（委托优先/模型分层/Goal Judge/讨论不执行/Leader 必须 review agent 产出）
9. **关键**：Workflow 脚本开发注意 5 大陷阱（见记忆 feedback_workflow-script-pitfalls.md）
10. **P0 启动前**：读 `/tmp/shared/opc-deepresearch/teammate-paradigm/research.md`（范式库设计）+ `/tmp/shared/opc-deepresearch/p0-teammate/research.md`（teammate 机制验证）

---

## 八、Leader review 教训（持续累积）

- 20260721 E2E：宣布"0 error"实际 5 引擎空报告被误报 success
- prompt 调研 v1/v2：scout 两次编造，没 review 就设计方案
- 阶段 J：2 次声称"Leader review 完成"但只读片段就裁决
- 阶段 I：用户要"综述"错给"决策建议"——内容定位未对齐用户需求
- 阶段 K：验证 agent 说中文句号不识别是"设计行为"——Leader 查证是真实 bug
- 阶段 L：T1a-T4 验收用 `node --check && echo OK` 误判语法通过，实际 5 个 bug 都漏了——必须实际运行验证
- **阶段 M（本会话新增）**：
  - SYS-5 修复时 prompt 层定义了 ESCALATE 返回值，但 Leader review 发现 stage3c 主流程未处理（当普通失败 break），导致升级未闭环——已派 haiku 补全 ESCALATE→NEEDS_STAGE2_REBUILD 映射。教训：新增状态返回值必须验证主流程闭环，不能只看 prompt 定义
  - 端到端首次失败 RA-MERGE "error decoding response body"，派 debugger 诊断根因（LLM 端点大上下文间歇性故障，与修复无关），未盲目重跑——否定性结论必须查证根因
  - 端到端验证发现 quality-gate 报 PASS/100 满分，Leader 查证两个 quality-gate-summary.json（qa-output PASS/100 针对 final-report，independence-output FAIL/43.6 针对中间报告），确认 PASS 真实——满分结论必须查证，不能照单全收
- **阶段 N（本会话新增）**：
  - code-implementer 第二次任务（修复 4 项审查问题）声称 DONE，实际 4 项 Edit 全部未落地（疑似只 Read 未 Edit 或 Edit 静默失败未报告）。node --check 通过（因为没改），语法检查无法发现"声称改了实际没改"。Leader grep 标记发现全不存在，亲自 Edit 修复。教训：Edit 类操作验收必须 grep 关键标记确认落地，不能只做语法检查或看 agent 自述
- **阶段 O（本会话新增）**：
  - error-detective 诊断 schema 失败根因为"schema 语义鸿沟"（表象），Leader 查证文件系统实际状态（qa-output 不存在 + independence-output 时间戳矛盾）+ 读代码（workflow.js L2434 + 路径定义），发现更根本根因是 sourcesDir 路径错误。派 debugger 系统审计确认。教训：agent 诊断结论必须查证根因+交叉验证，不能照单全收——error-detective 诊断了表象漏了根因，若照单全收只修 schema，质量门控仍失效
  - dzhng 降级误判：环境检查 agent 只试 GET 端点（全 404），但 dzhng 是 POST-only API，GET 404 是 Express 默认。派 agent 测 POST /api/research 确认可用。教训：否定性结论（降级/不可用）必须查证根因，POST-only API 漏测 POST 会误判
- **阶段 P（本会话新增）**：
  - teammate 机制验证：research-scout 四重分析（类型定义/二进制/脚本/文档）结论"agent() 无 name 参数"，但 Leader 亲跑 experiment.js 实验发现 agent() 传 name 不报错（推翻论断）。真正根因是 agent 一次性 worker 不常驻，非 name 参数。教训：实验比文档/静态分析权威，agent 调研结论必须实测验证，尤其涉及运行时行为
  - opus 分工修正：用户纠正"Leader 是编排者非 opus 载体"——原设计决策 5"高阶推理保留 Leader"过于保守，把机械工作也留给 opus。修正为 opus 只做高阶推理，机械工作委派 sonnet/haiku，workflow 优先。教训：设计决策需定期对照第一性原理审视，避免保守倾向导致成本浪费
- **核心**：review 不是可选步骤；委托是手段，验收才是目的；方向偏离比执行偏差危害更大；否定性结论必须查证根因；满分/异常结论必须查证；新增状态返回值必须验证闭环

---

## 九、6 项 Leader 设计决策（阶段 L，已落地）

1. Stage 1/3 DAG 主体用 parallel+pipeline，放弃 Workflow 内 SendMessage（agent 间无横向通信）
2. 外挂 teammate 保留现有 SOP，半自动（保留多轮涌现性）→ 后改为完全分离（方案 B）
3. --enable-debate 开关统一入口（当前预留，完全分离下不启用混合）
4. Stage 3c 修补模型分层（PASS 交付/CONDITIONAL sonnet 修补/FAIL 回 Stage 2）
5. Stage 5 高阶推理不 DAG 化（Cynefin/EtD 保留 opus，run-dag.js 只执行 scaffold）—— **阶段 P 修正**：opus 只做高阶推理，机械工作（EtD 逐条/MCDA/scaffold）委派 sonnet/haiku，见第〇节 opus 分工原则
6. 实施顺序：纯 DAG 闭环优先，外挂最后（实际外挂改为完全分离文档化）

### 阶段 M Leader 裁决（3 项，已落地）
1. SKILL.md 通用化：Taxonomy/成本方法论写通用机制，特定维度作示例（不硬编码 LLM 推理框架专属维度）
2. SYS-5 轻量修复：增加挑战路径+致命缺陷升级，不全面重构（保持 Stage 3 对抗分工）
3. 不改 workflow.js RW_PROMPT：SKILL.md 改造限于 SKILL.md 本身，避免改动范围蔓延

### 阶段 P Leader 裁决（3 项，已落地）
1. teammate SOP 必须 Leader 主会话组织（实验确认 Workflow 内 agent 无法多轮辩论），无法 DAG 化
2. opus 分工修正：opus 只做高阶推理和总结，机械工作委派 sonnet/haiku，workflow 优先，Leader 是编排者非 opus 载体
3. 范式库扩展路径：P0 先验证现有范式 A（对抗辩论）跑通建立基线，再扩展范式 B/C/D（先验证基线再扩展，避免未验证就扩展的风险）

---

## 十、第一性原理推导与后续规划（压缩前必读）

### 原始需求（第一性原理推导）
**OPC 本质**：模糊客户问题 → 可执行决策建议的闭环（5 环节：问题定义→假说调研→决策转化→可行方案→沟通叙事）。
**顾问价值公式**：决策建议质量（内容层）+ 沟通叙事（结构层）—— 一切优化的北极星。
**两种运行模式**：纯 DAG（~80% 质量，开源默认，确定性可复现）/ teammate SOP（~95% 质量，Leader 组织多轮辩论，深度增强）。

### 当前进度（阶段 A-P）
- ✅ 纯 DAG 模式：完整闭环跑通（Stage 0-5），阶段 N/O 修复后质量门控真实执行（PASS/98.8），交付层级 v2 落地
- ✅ teammate SOP 模式：设计完整（teammate-debate-design.md + SKILL.md），但**阶段 L/M/N/O 改造后未重新端到端验证**
- ✅ 阶段 P：teammate 机制验证（必须 Leader 组织）+ 顾问公司范式库调研（4 范式设计）+ opus 分工修正

### 后续方案与规划（按优先级）

**⭐ P0：teammate SOP 端到端验证**（最高优先级，待启动）
- 目标：验证 teammate SOP 完整流程跑通 + decision-brief 真实生成 + 95% 质量基线
- 方案：复用 p1-verify research-plan.json（LLM 推理框架选型，有阶段 I 基线对比）+ 跳过 Stage 0 反问
- 执行：Leader 组织 Stage 1/3 teammate 辩论（必须 Leader）+ Workflow Stage 2 + sonnet/haiku Step 4.5/Stage 5（opus 仅兜底）
- 验证清单：teammate 通信 / 11 节组装 / 真实 decision-brief / 质量对比阶段 I

**⭐ P2.5：teammate 范式库扩展**（P0 验证后启动，架构演进）
- 从单一"对抗辩论"扩展为 4 范式库：A 对抗辩论（保留）/ B 专家小组（核心新增）/ C 跨职能审查（重要新增）/ D 快速验证（轻量）
- Leader 在 Stage 0 用决策树选范式 + 多范式组合
- 实施优先级：范式 B+决策树 → 范式 A 增强+范式 C → 范式 D+组合
- 技术约束：范式 B/C 专家 agent 需加 SendMessage 或改 md 文件整合
- 详见 `/tmp/shared/opc-deepresearch/teammate-paradigm/research.md`

**P3：第二阶段可重复性**（暂缓，准入条件未满足）
- 输入快照机制 + 跨时间变化溯源，需真实 N-rollout 验证 + OPC 跨时间运行需求

**P4：其他**（L3 E2E / 持续运转依赖 paperclip / ST-1 教学任务）

### 压缩后恢复入口
从第七节"恢复指引"10 步恢复，**第 2 步必读第〇节**（第一性原理总纲 + opus 分工 + teammate 机制），**第 3 步读第六节 P0**（最高优先级待启动）。

---

*本指南基于第一性原理。阶段 A-O 纯 DAG 模式完整闭环已验收（最新 commit f2b3713 push feat/dag-pipeline）。阶段 P teammate 机制验证+范式库调研完成。后续：P0 teammate SOP 端到端验证（最高优先级）→ P2.5 范式库扩展。*
