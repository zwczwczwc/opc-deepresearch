# OPC DeepResearch 优化 — Resume Guide

**用途**：上下文压缩后的恢复指南。压缩后用此文档恢复上下文。
**最后更新**：2026-07-25
**当前分支**：`feat/dag-pipeline`（DAG 化开发分支，已 push GitHub）
**GitHub**：https://github.com/zwczwczwc/opc-deepresearch（public，gh cli 认证 zwczwczwc）
**最新 commit**：`14a6709`（feat: 第一截断 DAG 化 — 纯 DAG 闭环 + 开源就绪 + P1 修复）

---

## 一、任务全貌（第一性原理）

### OPC 本质
**模糊客户问题 → 可执行决策建议的闭环**。5 环节：问题定义→假说调研→决策转化→可行方案→沟通叙事。顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）。

### 两种运行模式（方案 B 完全分离，阶段 L 确定）
- **纯 DAG 模式**（run-dag.js）：Workflow parallel+pipeline，确定性可复现，开源默认，~80% 质量
- **teammate SOP 模式**（手动 spawn）：Leader spawn adversarial-debater，多轮 SendMessage 辩论，深度增强，~95% 质量
- 两者完全分离，不混合。核心判断：决策建议质量优先于可复现性时用 teammate SOP，反之用纯 DAG

### 已完成阶段

**阶段 A-K**（之前会话）：静态评审 + E2E + 优化方案 + hyper research 对比 + P0/P1 实施 + 决策转化层（Stage 5）+ 三次 E2E + 飞书交付 + 内容层 P0 修复（SYS-1/2/3 + 中文句号，commit 8d93de5）

**阶段 L：第一截断 DAG 化**（本会话，**已完成+验收 PASS**）
- 第一性原理：DAG 化是流程优化（How）非需求变动（What），5 环节+对抗验证核心价值不变
- 调研：3 份报告（deepresearch 流程/顾问方法论/OPC 现有流程）+ Leader 深度评审（04-leader-review-final-plan.md，6 项设计决策）
- 文档：docs/ARCHITECTURE.md（架构+6决策+模型分层）+ docs/METHODOLOGY.md（17项理论引用+开源项目对比）
- T1a stage1-workflow.js（948行）：Stage 1 SL 框架对抗 DAG（parallel 3 视角 + pipeline 交叉验证裁决）
- T2a stage3-workflow.js（1134行）：Stage 3 RW 结论对抗 DAG（parallel QR1/DA/Pre-mortem + 5 条裁决规则）
- T3 stage3c-patch-workflow.js（664行）：Stage 3c 修补 DAG（gate_status 驱动条件分支 + 重跑验证闭环）
- T4 run-dag.js（650行，含 T5）：端到端 DAG 入口（串联 Stage 0→5 + tier 路由 + 预算控制 + FAIL 回 Stage 2）
- T6 开源就绪：requirements.txt/package.json/Dockerfile/docker-compose.yml/examples/README重写
- T7 端到端验证：6 bug 修复 + 纯 DAG 闭环跑通（35 agents/126min）+ 质量对比
- P1 修复：P1-1 stage3 [Sn] 强化 / P1-2 SKILL.md 运行模式选择（完全分离）
- commit 14a6709 已 push feat/dag-pipeline

---

## 二、T7 端到端验证结果（关键）

### 纯 DAG 闭环跑通 ✅
- 第 5 次运行成功：35 agents，342 tool uses，126 分钟，产出 final-report.md（55KB/411行）
- Stage 1/2/3/4 全部正确执行，产出完整 artifacts

### 6 bug 修复（T7 调试发现，Leader 亲自查证根因）
1. stage1:679 `Date.now()` → 纯字符串 fallback（沙箱违规）
2. run-dag.js args 未 JSON.parse（**Workflow 注入 args 为 JSON 字符串**，诊断脚本确认 argsType=string）
3. run-dag.js workflow() args 放错位置（应在第二参数，非 scriptPath 对象内）
4. stage3/stage3c args 未 JSON.parse（预防性）
5. stage1 buildDebaterPrompt 作用域（全局函数引用 main 内 var 变量失败）
6. run-dag.js Stage 3b 质量门控解析（agent 加 schema 强制结构化 + 降级 PASS→CONDITIONAL）

### 质量对比（v3 改造前 vs T7 改造后）
| 维度 | 胜方 | 说明 |
|------|------|------|
| 证据强度 | v3 胜 | 两报告 cite_pairs 都=0（SYS-2 落地不充分，P1-1 已修待验证）|
| 数据准确性 | T7 胜 | SYS-3 生效，SGLang PyPI 不再 125x 低估 |
| 推理严谨性 | T7 显著胜 | 置信度降级 + 15 项风险登记 + 37 项修订可追溯 + 少数派意见保留 |
| 覆盖全面性 | v3 显著胜 | 903 行 vs 411 行，T7 删教育章节/Future Outlook/附录 |

**核心判断**：DAG 化值得（推理严谨性+对抗透明度真实提升），但覆盖全面性退步是 parallel 替代多轮的预期损失，由 teammate SOP 模式补偿。完整对比：/tmp/shared/opc-deepresearch/t7-e2e-20260724-v5/quality-comparison.md

---

## 三、第一性原理方向偏离发现（阶段 J→K→L，已修正）

阶段 J 全程做结构层优化未触及内容层 → 阶段 K 修正（内容层 P0 修复）→ 阶段 L DAG 化（流程优化，不改 What）。详见之前会话记录。

---

## 四、关键文件索引

### DAG 脚本（阶段 L 新增）
- **run-dag.js**（650行）：端到端 DAG 入口，串联 Stage 0→5
- **stage1-workflow.js**（948行）：Stage 1 SL 框架对抗 DAG
- **stage3-workflow.js**（1134行）：Stage 3 RW 结论对抗 DAG
- **stage3c-patch-workflow.js**（664行）：Stage 3c 修补 DAG

### 核心文件
- **SKILL.md**（1027行）：5 阶段定义 + 运行模式选择（阶段 L 新增章节）
- **workflow.js**（2533行）：Stage 2 三引擎研究
- **quality-gate.py**（1392行）：Stage 3b 质量门控
- **decision-gate.py**（460行）：Stage 5 决策转化工具
- **teammate-debate-design.md**：Stage 1/3 teammate SOP（完全分离模式用）

### 开源交付物（阶段 L T6）
- requirements.txt / package.json / Dockerfile / docker-compose.yml
- examples/research-plan-example.json（L2 示例课题）
- README.md（重写，定位/架构/快速开始/两种模式）

### 标准文档（阶段 L 新增）
- **docs/ARCHITECTURE.md**：DAG 架构 + 6 项设计决策 + 模型分层 + 风险缓解
- **docs/METHODOLOGY.md**：5 环节理论 + 17 项引用 + 开源项目对比 + 顾问方法论对标

### 可重复性文件（阶段 H）
- auto-scorer.py / n-rollout-runner.sh / stats-compute.py / conclusion-reproducibility-check.py

### 引擎服务
- GPT Researcher: localhost:8001 / STORM: localhost:8004 / dzhng: localhost:8003
- LLM 端点：clawbot:11434（偶发 500，T7 第 6 次运行曾因 500 崩溃）

### 调研产出（阶段 L）
- /tmp/shared/opc-deepresearch/dag-optimization-research/（3 份调研 + 04 Leader 评审）
- /tmp/shared/opc-deepresearch/t1a-design/ / t2a-design/ / t3-design/ / t4-design/（各 Stage 设计文档）

---

## 五、记忆文件

- `feedback_workflow-script-pitfalls.md`（阶段 L 新增）：Workflow 脚本 5 大陷阱
- `feedback_leader-must-review-agent-output.md`：Leader 必须 review agent 产出
- `feedback_reproducibility-two-layers.md`：可重复性区分同条件/跨时间
- `opc-deepresearch-optimization-principles.md`：优化原则
- `opc-llm-endpoint-convention.md`：LLM 端点规范

---

## 六、待解决问题（按第一性原理优先级）

### P1 第一截断后续（阶段 L 验证发现）
- **重跑 T7 验证 P1-1**：stage3 [Sn] 强化后 cite_pairs 应从 0 提升（待重跑，约 2 小时）
- **workflow.js:963 null 防御**：LLM 500 时 daResult 为 null 导致崩溃（P2，加 null 检查）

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
- planner agent MCP 可用性排查

---

## 七、压缩后恢复指引

1. **确认分支**：`git branch --show-current` 应为 `feat/dag-pipeline`，最新 commit `14a6709`
2. 读本文件恢复上下文（重点：第一节两种模式 + 第二节 T7 结果 + 第六节待办）
3. 读 SKILL.md 确认运行模式选择章节（L17-87）：`/home/Projecrt/opc-deepresearch/SKILL.md`
4. 读 docs/ARCHITECTURE.md（DAG 架构 + 6 设计决策）+ docs/METHODOLOGY.md（理论引用）
5. 读��忆文件（workflow-script-pitfalls + leader-must-review + reproducibility-two-layers）
6. GitHub 仓库：https://github.com/zwczwczwc/opc-deepresearch（feat/dag-pipeline 分支已 push）
7. 遵循 CLAUDE.md 规则（委托优先/模型分层/Goal Judge/讨论不执行/Leader 必须 review agent 产出）
8. **关键**：Workflow 脚本开发注意 5 大陷阱（见记忆 feedback_workflow-script-pitfalls.md）

---

## 八、Leader review 教训（持续累积）

- 20260721 E2E：宣布"0 error"实际 5 引擎空报告被误报 success
- prompt 调研 v1/v2：scout 两次编造，没 review 就设计方案
- 阶段 J：2 次声称"Leader review 完成"但只读片段就裁决
- 阶段 I：用户要"综述"错给"决策建议"——内容定位未对齐用户需求
- 阶段 K：验证 agent 说中文句号不识别是"设计行为"——Leader 查证是真实 bug
- **阶段 L（本会话新增）**：
  - T1a-T4 验收用 `node --check && echo OK` 误判语法通过，实际 5 个 bug 都漏了——node --check 对 Workflow 脚本顶层 return 不可靠，必须实际运行验证
  - T7 调试 6 个 bug 花费大量时间，根因是不明 Workflow 运行时机制（args JSON 字符串/workflow() 参数位置）——诊断脚本优先，不盲改
  - business-analyst 调研自述"未做 URL 验证"——Leader 用代码事实交叉验证，5 差距中 1 项部分不成立
- **核心**：review 不是可选步骤；委托是手段，验收才是目的；方向偏离比执行偏差危害更大；否定性结论必须查证根因；Workflow 脚本必须实际运行验证非 node --check

---

## 九、6 项 Leader 设计决策（阶段 L，已落地）

1. Stage 1/3 DAG 主体用 parallel+pipeline，放弃 Workflow 内 SendMessage（agent 间无横向通信）
2. 外挂 teammate 保留现有 SOP，半自动（保留多轮涌现性）→ 后改为完全分离（方案 B）
3. --enable-debate 开关统一入口（当前预留，完全分离下不启用混合）
4. Stage 3c 修补模型分层（PASS 交付/CONDITIONAL sonnet 修补/FAIL 回 Stage 2）
5. Stage 5 高阶推理不 DAG 化（Cynefin/EtD 保留 opus，run-dag.js 只执行 scaffold）
6. 实施顺序：纯 DAG 闭环优先，外挂最后（实际外挂改为完全分离文档化）

---

*本指南基于第一性原理。阶段 L 第一截断 DAG ��已完成验收（commit 14a6709 push feat/dag-pipeline），纯 DAG 闭环可复现。后续 P1 重跑验证 + 内容层系统问题 + 结构层固化。*
