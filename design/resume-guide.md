# OPC DeepResearch 优化 — Resume Guide

**用途**：上下文压缩后的恢复指南。本会话已完成 OPC DeepResearch 的决策转化层设计+实施+三次 E2E 验证+报告质量提升。压缩后用此文档恢复上下文。
**最后更新**：2026-07-22

---

## 一、任务全貌

### 已完成的阶段

**阶段 A-E**（之前会话）：静态评审 + E2E + 优化方案 + hyper research 对比 + P0/P1 实施（quality-gate.py + reviewer-checklist.json + SKILL.md + workflow.js）

**阶段 F：决策转化层设计+实施**（本会话）
- 第一性原理 5 环节闭环（问题定义→假说调研→决策转化→可行方案→沟通叙事）
- 任务类型三层分类（L1 纯知识综合/L2 评估+建议/L3 纯决策）
- Stage 5 决策转化层（Cynefin + GRADE EtD-inspired + MCDA）
- 产出：decision-gate.py + etd-checklist.json + SKILL.md Stage 5 + test_decision_gate.py

**阶段 G：三次 E2E 验证 + 报告质量提升**（本会话）
- 20260721：首次 E2E（33/50 一般）——发现 5 引擎空报告被误报 success
- 20260722：引擎修复后重跑（35/50 良好）——dzhng/STORM 修复 + 屎山重构
- 20260722-v3：Phase 0-2 prompt 改进后三跑（40/50 良好）——基于 hyperresearch 真实 prompt 改进

---

## 二、三次 E2E 质量对比（10 维度，权威综述标准）

| 维度 | 20260721 | 20260722 | 20260722-v3 |
|------|---------|---------|-------------|
| 框架覆盖度 | 3 | 3 | **4** |
| 技术深度 | 3 | 3 | **4** |
| 分类体系 | 3 | 3 | **4** |
| 时效性 | 4 | 4 | 4 |
| 批判性分析 | 4 | 5 | 5 |
| 可追溯性 | 4 | 4 | 4 |
| 可重复性 | 2 | 2 | **3** |
| 结构完整性 | 4 | 4 | 4 |
| 多维度对比 | 4 | 4 | 4 |
| 未来展望 | 2 | 3 | **4** |
| **总分** | **33（一般）** | **35（良好）** | **40（良好）** |

权威综述基准：S1=46 / S2=44（arXiv 预印本，见 survey-quality-benchmark.md）

---

## 三、Phase 0-2 prompt 改进（基于 hyperresearch 真实原文）

### 改进清单（7 处，全部 review 通过）

| Phase | 方向 | 注入位置 | hyperresearch 真实原文 |
|-------|------|---------|----------------------|
| 0-1 | 技术深度 | RA_BRANCH L864 | depth_investigator committed position 4 维度校准 |
| 0-2 | 决策可追溯性 | RW L1114 | cite_checker 4 级判定（supported/partial/unsupported/wrong-source） |
| 1-1 | 框架覆盖度 | callEnginesPerSubtask L1773 | width-sweep 四透镜（Lens A 广度+C 对抗强制，B 学术，D 按需） |
| 1-2 | 未来展望 | RW L1096 | Prescriptive specificity + 前瞻推测标注 |
| 1-3 | 分类体系 | SKILL.md L254+L457 | MECE 分类维度选择理由 + instruction_critic 结构镜像 |
| 2-1 | dialectic_critic | teammate-debate L671 | rw-da 7 字段结构化 findings |
| 2-2 | instruction_critic | teammate-debate L475 | rw-qr1 8 字段结构化 findings |

### 关键设计决策

1. **从"新增机制"→"增强现有+结构化约束"**——OPC 现有 prompt 已含 5 方向雏形，缺的是结构化方法论
2. **顾问场���适配**——minAdversarial 5→2 / committed position 标"待 reconcile 非定论" / Lens D 按需
3. **不追求完整 PRISMA**——顾问场景改"决策可追溯性"（cite_checker 4 级 + 置信度校准）
4. **基于本地验证的真实原文**——scout 两次调研都有编造，改为直接读 /tmp/shared/hyperresearch/ 真实 prompt

---

## 四、引擎修复 + 屎山重构

### 引擎修复（3 个 bug）

| 引擎 | bug | 修复 |
|------|-----|------|
| dzhng | deepseek 不支持 json_schema（500 错误） | structuredOutputs→false + generateText+手动 JSON + zod schema |
| STORM | NO_PROXY 排除 wikipedia 致搜索超时 | NO_PROXY 移除 wikipedia |
| STORM | 路径命名 bug（`/`→`-` vs 库内部 `_`） | storm_server.py `task.replace("/", "-")`→`"_"` |

### workflow.js 修复 + 重构

| 修复 | 位置 | 内容 |
|------|------|------|
| 空正文检测 | parseEngineReport L1506 | status=success 但 <100 字符→empty_report |
| RA 合成逻辑 | buildPrompt RA_BRANCH L1390 | 部分空时基于可用引擎合成（不丢数据） |
| parseEngineReport 共享函数 | L1506 | 消除 3 处重复（45→26 行） |
| workflow.js L2187 多余 `}` | L2187 | P0-5 预算控制改造遗留 bug |

### dzhng 屎山重构

- 新建 `engines/dzhng/src/src/ai/generate-json.ts` 共享模块
- generateJSON 单一定义 + zod schema 驱动 JSON 模板（类型安全恢复）
- tsc 0 错误

---

## 五、测试体系

| 测试类型 | 文件 | 测试数 | 状态 |
|---------|------|--------|------|
| 单元测试 | test_decision_gate.py | 25 | ✅ |
| 单元测试 | test_workflow_components.js | 17 | ✅ |
| 单元测试 | test_quality_gate.py | 18 | ✅ |
| 集成测试 | integration_test.sh | 7（含引擎实测） | ✅ |
| **合计** | | **67** | **全通过** |

---

## 六、关键文件索引

### 核心文件
- **SKILL.md**：`/home/claude/.claude/skills/opc-deepresearch/SKILL.md`（Stage 0-5 完整流程）
- **workflow.js**：`/home/Projecrt/opc-deepresearch/workflow.js`（Stage 2 + Phase 0-2 prompt 改进）
- **decision-gate.py**：`/home/Projecrt/opc-deepresearch/decision-gate.py`（Stage 5 决策转化）
- **quality-gate.py**：`/home/Projecrt/opc-deepresearch/quality-gate.py`（Stage 3b 质量门控）
- **etd-checklist.json**：`/home/Projecrt/opc-deepresearch/etd-checklist.json`（12 准则）
- **teammate-debate-design.md**：`/home/Projecrt/opc-deepresearch/teammate-debate-design.md`（rw-da/rw-qr1 prompt 模板 + Phase 2 结构化 findings）

### 测试文件
- test_decision_gate.py / test_workflow_components.js / test_quality_gate.py / integration_test.sh

### 引擎服务
- GPT Researcher: localhost:8001
- STORM: localhost:8004（NO_PROXY 已修 + 路径 bug 已修）
- dzhng: localhost:8003（structuredOutputs 已修 + generateJSON 共享模块）
- LLM 端点：clawbot:11434

### 备份
- `/home/Projecrt/opc-deepresearch.bak.20260721/` + `SKILL.md.bak.20260721`
- `/home/Projecrt/opc-deepresearch/workflow.js.bak.20260722-phase0` + `SKILL.md.bak.20260722-phase0`

### 三次 E2E 产出
- 20260721：`/tmp/shared/opc-deepresearch/opc-dr-e2e-20260721/`（33/50）
- 20260722：`/tmp/shared/opc-deepresearch/opc-dr-e2e-20260722/`（35/50）
- 20260722-v3：`/tmp/shared/opc-deepresearch/opc-dr-e2e-20260722-v3/`（40/50）
- 最终报告：`/tmp/shared/opc-output/report-opc-dr-e2e-2026072{1,2,2-v3}.md`

### 调研报告（/tmp/shared/opc-deepresearch/）
- survey-quality-benchmark.md（权威综述标准 + S1-S5 论文）
- prompt-best-practices-survey-v2.md（prompt 调研 v2，含编造修正）
- prompt-survey-v2-review.md（code-reviewer 审查，1 CRITICAL + 3 HIGH）
- prompt-plan-adaptation-review.md（design-reviewer 适配性审查）
- quality-improvement-{planner,design-reviewer,sfh}.md（三方讨论）
- engine-availability-diagnosis.md + storm-partial-failure-diagnosis.md（引擎诊断）

### hyperresearch 真实 prompt（本地验证来源）
- `/tmp/shared/hyperresearch/tests/fixtures/golden_prompts/agents/`（cite_checker/depth_investigator/dialectic_critic/instruction_critic/width_critic）
- `/tmp/shared/hyperresearch/tests/fixtures/golden_prompts/skills/hyperresearch-2-width-sweep.md`（四透镜）

---

## 七、记忆文件（已更新）

- `feedback_leader-must-review-agent-output.md`（新增）——Leader 对每个 agent 产出必须实际 review，不能只看 status=DONE 就宣布成功
- `opc-deepresearch-optimization-principles.md`（优化原则）
- `opc-llm-endpoint-convention.md`（LLM 端点规范：clawbot:11434）

---

## 八、未实施（推迟/待优化）

| 项 | 原因 | 优先级 |
|---|------|--------|
| ST-1 教学性任务专门处理 | RA/DS/RW 都是研究 agent 非教程作者，ST-1 需专门教程 agent | 中 |
| STORM-b4 替代方案 | STORM 对非 Wikipedia 可回答内容（GitHub 统计）的限制 | 低 |
| 完整 PRISMA 流程 | 顾问场景刻意不做，改决策可追溯性 | 不做 |
| A/B 测试 opus 裁决质量 | 后续优化 | 低 |
| vault 场景 B | 推迟到顾问 OPC 启动 | 低 |
| PDF 提取 | 需改 search-gateway 基础设施 | 低 |
| 持续运转机制 | 顾问 OPC 主动发现课题，依赖 paperclip 平台 | 下阶段 |

---

## 九、压缩后恢复指引

1. 读本文件恢复上下文
2. 读 SKILL.md 确认当前架构：`/home/claude/.claude/skills/opc-deepresearch/SKILL.md`
3. 读记忆 `feedback_leader-must-review-agent-output.md` + `opc-deepresearch-optimization-principles.md` + `opc-llm-endpoint-convention.md`
4. 如需了解 Phase 0-2 prompt 改进细节，读第三节 + workflow.js 对应行号
5. 如需了解三次 E2E 对比，读第二节
6. 下一步：持续运转机制（顾问 OPC 主动发现课题）或按需优化（ST-1 教学性/STORM-b4 等）
7. 遵循 CLAUDE.md 规则（委托优先/模型分层/Goal Judge/讨论不执行/**Leader 必须 review agent 产出**）

---

## 十、Leader review 教训（本会话关键学习）

本会话多次违反"Leader 必须 review agent 产出"被用户严肃警告，已记入 memory：
- 20260721 E2E：宣布"0 error"实际 5 引擎空报告被误报 success
- prompt 调研 v1/v2：scout 两次编造（归因错误/VERIFIED 标签编造），没 review 就基��它设计方案
- 修正策略：直接读本地 hyperresearch 真实 prompt 原文，非 scout 转述

**核心**：review 不是可选步骤——是 Leader 的核心职责，与"委托优先"同等重要。委托是手段，验收才是目的。
