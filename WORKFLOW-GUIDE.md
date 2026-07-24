> **DEPRECATED（2026-07-15）**：本文档描述方案 A v3.0 单 workflow 全 DAG，已被方案 B 5 阶段架构取代。当前架构见 `/home/claude/.claude/skills/opc-deepresearch/SKILL.md`。本文档保留作历史参考。

# OPC Deep Research Workflow — 流程与使用说明

> **文档用途**：供 AI agent（如 OpenHuman）和人类阅读，理解 OPC 顾问 deep research workflow 的完整流程、使用方法、各组件职责和输入输出格式。
>
> **最后更新**：2026-07-12
>
> **版本**：v3.0（含 md 文档交互 + rework 优化）

---

## 一、概述

### 1.1 这是什么

OPC Deep Research 是一个基于 Claude Code Workflow 的深度调研工具，模拟 MBB（McKinsey/BCG/Bain）咨询公司的治理结构，通过 9 个专业 agent 协作，将用户问题转化为结构化的深度调研报告。

**核心能力**：
- 问题框架化（MECE 分解 + 假设驱动）
- 多源深度调研（GPT Researcher 并行 + RA 实时搜索）
- 金字塔结构报告撰写
- 双视角质量审查（Blue Team 验证 + Red Team 挑战）
- 裁决与 rework 循环（缺陷分类 + 收敛约束）
- 最终签核（Goal Judge 覆盖度验证）

### 1.2 适用场景

- 技术学习路线规划（如"如何系统学习 LLM 推理优化"）
- 领域综述调研（如"vLLM vs SGLang 架构对比"）
- 方案可行性分析（如"Ray Serve 部署 LLM 的优劣"）
- 任何需要深度调研 + 结构化报告的问题

### 1.3 不适用场景

- 简单事实查询（用搜索引擎即可）
- 实时信息追踪（workflow 是一次性的，非持续运转）
- 需要多人类协作审批的场景（用 paperclip 平台）

---

## 二、快速开始

### 2.1 最简调用（直接提问）

```bash
./opc-deepresearch.sh "你的问题"
```

**示例**：
```bash
./opc-deepresearch.sh "如何系统学习 LLM 推理优化？"
```

**输出**：
- stdout：JSON 元数据（status / mp_decision / report_path 等）
- 文件：`/tmp/shared/opc-output/report-<runId>.md`（最终报告）
- 文件：`/tmp/shared/opc-output/result-<runId>.json`（元数据）
- 目录：`/tmp/opc-artifacts/<runId>/`（各 agent 产出 md 文件）

**预计耗时**：1-2 小时

### 2.2 带需求澄清的调用（推荐）

先通过需求澄清产出 requirementDoc，再启动 workflow：

```bash
# 步骤 1：需求澄清
PROMPT=$(cat /home/Projecrt/opc-deepresearch/clarity-counter-prompt.txt | sed "s/<<QUESTION>>/你的问题/")
claude -p --dangerously-skip-permissions "$PROMPT"
# 输出 JSON：{clarity, requirementDoc? 或 counterQuestions?}

# 步骤 2（如 fuzzy）：用户回答后生成 requirementDoc
PROMPT=$(cat /home/Projecrt/opc-deepresearch/requirement-doc-prompt.txt)
PROMPT=${PROMPT/<<QUESTION>>/你的问题}
PROMPT=${PROMPT/<<ANSWERS>>/用户回答}
claude -p --dangerously-skip-permissions "$PROMPT"

# 步骤 3：用户审核 requirementDoc 后，启动 workflow
./opc-deepresearch.sh "你的问题" "requirementDoc JSON 字符串"
```

详见 `/home/Projecrt/opc-deepresearch/entry-flow-guide.md`。

### 2.3 前置条件

| 依赖 | 说明 |
|------|------|
| Claude Code CLI | `claude` 命令可用，版本 v2.1.181+ |
| 无需 opus 权限 | 全 sonnet 执行，不使用 opus subagent，无需 `--dangerously-skip-permissions` |
| GPT Researcher | Docker 容器运行中，端口 8001，配置 REASONING_EFFORT=high |
| search-gateway MCP | 可用（RA/QR1/QR2/RW 使用 web_search） |
| 输出目录 | `/tmp/shared/opc-output/` 和 `/tmp/opc-artifacts/` 可写 |

---

## 三、完整流程

### 3.1 流程图

```
用户提问
  │
  ▼
[入口流程] 需求澄清（可选）
  │  clarity-counter-prompt.txt → 判断清晰度
  │  fuzzy 时反问 → requirement-doc-prompt.txt → 生成 requirementDoc
  │  用户审核 requirementDoc（Gemini 模式）
  │
  ▼ 用户批准
[Workflow 启动] ./opc-deepresearch.sh "问题" ["requirementDoc"]
  │
  ▼
┌─────────────────────────────────────────────────────────────┐
│  P1(SL, sonnet xhigh) ──┬─→ G0(FR, sonnet xhigh) ──────────→ │
│  问题框架化             │  框架门控                          │
│  MECE Issue Tree       │  PASS → 继续                       │
│  + researchQuery       │  NEEDS-WORK → SL rework (1轮上限)  │
│  + hypotheses          └─→ GPT Researcher × N 分支 ─────────┤
│                          (并行，每分支深度调研)               │
│                                                           │
│  P2(RA × N 分支, sonnet high) ──→ RA_MERGE(sonnet xhigh)  │
│  并行研究各 MECE 分支        整合各分支结果                   │
│  + ReAct-lite 自反射                                       │
│                                                           │
│  P3(DS, sonnet xhigh)                                     │
│  领域深度分析（按需选 2-4 领域）                             │
│                                                           │
│  P4(RW, sonnet xhigh)                                     │
│  金字塔结构报告撰写                                        │
│  + rework 时 web_search 验证事实                           │
│                                                           │
│  G1(QR1 ‖ QR2, sonnet xhigh)                              │
│  Blue Team 验证  ‖  Red Team 挑战                          │
│  (QR2 收敛约束: R1全面→R2修复验证→R3最小)                   │
│                                                           │
│  G1.5(ADJ, sonnet xhigh)                                    │
│  综合裁决 + rework 循环                                    │
│  defectCategory 分类:                                     │
│    ACTIONABLE → 打回 RW/RA/DS，消耗轮次                    │
│    EVIDENCE_GAP → 打回 RA 或 escalate                     │
│    METHODOLOGY_LIMIT → ADVISORY，不消耗轮次，直接 escalate  │
│  R2 复核: 同一缺陷再 CRITICAL → 升级 METHODOLOGY_LIMIT     │
│  rework 上限 3 轮（仅 ACTIONABLE/EVIDENCE_GAP 消耗）       │
│                                                           │
│  G2(MP, sonnet xhigh)                                       │
│  6 维整合签核 + Goal Judge（覆盖度验证）                    │
│  ADVISORY 闭环: MP 强制决策（ACCEPT/REJECT/DEFER）         │
│  覆盖度 < 80% → 强制 CHANGES-REQUESTED                    │
└─────────────────────────────────────────────────────────────┘
  │
  ▼
[输出]
  report-<runId>.md     最终报告
  result-<runId>.json   元数据
  /tmp/opc-artifacts/<runId>/  各 agent 产出 md 文件（完整留痕）
```

### 3.2 各阶段说明

| 阶段 | Agent | 模型 | 职责 | 输入 | 输出 |
|------|-------|------|------|------|------|
| P1 | SL (Strategy Lead) | sonnet xhigh | 问题框架化，MECE 分解，产出 Issue Tree + 假设 + researchQuery | 用户问题 + requirementDoc | 00-sl-r1.md |
| G0 | FR (Framework Reviewer) | sonnet xhigh | 框架质量审查（MECE/可测试性/可行性/正确性） | SL Issue Tree | 01-fr-r1.md |
| GPT | GPT Researcher × N | sonnet medium | 各 MECE 分支深度调研（并行） | SL researchQuery | 02-gpt-*.md |
| P2 | RA_BRANCH × N | sonnet high | 各分支独立研究 + ReAct-lite 自反射 | 分支信息 + GPT 报告 | 02-ra-b*-r1.md |
| P2 | RA_MERGE | sonnet xhigh | 整合各分支结果 | 各 RA_BRANCH 产出 | 05-ra-merge-r1.md |
| P3 | DS (Domain Specialist) | sonnet xhigh | 领域深度分析（按需选 2-4 领域） | SL + RA | 06-ds-r1.md |
| P4 | RW (Report Writer) | sonnet xhigh | 金字塔结构报告撰写 + rework 时 web_search 验证 | SL + RA + DS | 07-rw-r*.md |
| G1 | QR1 (Blue Team) | sonnet xhigh | 五步审查（事实/逻辑/结构/忠实度/商业合理性） | RW 报告 | 08-qr1-r*.md |
| G1 | QR2 (Red Team) | sonnet xhigh | 四步挑战（假设/反证/致命缺陷/边界情况），收敛约束 | RW 报告 | 09-qr2-r*.md |
| G1.5 | ADJ (Adjudicator) | sonnet xhigh | 综合裁决 + 缺陷分类 + rework 循环管理 | RW + QR1 + QR2 | 10-adj-r*.md |
| G2 | MP (Managing Partner) | sonnet xhigh | 6 维签核 + Goal Judge + ADVISORY 决策 | 全部上游产出 | 11-mp-r1.md |

---

## 四、Rework 机制

### 4.1 Rework 循环

```
ADJ 裁决
  │
  ├── PASS → 进入 G2(MP)
  │
  ├── CHANGES-REQUESTED
  │   │
  │   ├── 缺陷分类判断
  │   │   ├── ACTIONABLE → 打回 RW/RA/DS，消耗 1 轮
  │   │   ├── EVIDENCE_GAP → 打回 RA（≤1次搜索）或 escalate
  │   │   └── METHODOLOGY_LIMIT → ADVISORY，不消耗轮次，直接 escalate
  │   │
  │   ├── 全部为 METHODOLOGY_LIMIT → 跳过 rework，直接 escalate MP
  │   │
  │   └── 有 ACTIONABLE/EVIDENCE_GAP → rework（RW/RA/DS 按缺陷打回）
  │       │
  │       ├── RW rework → QR1‖QR2 重审 → ADJ 再裁决
  │       ├── RA rework → RA_BRANCH 并行 + RA_MERGE → RW rework
  │       └── DS rework → DS → RW rework
  │
  ├── REJECTED → 终止流程
  │
  └── rework 上限 3 轮（仅 ACTIONABLE/EVIDENCE_GAP 消耗）→ escalate MP
```

### 4.2 缺陷分类标准（defectCategory）

| 类别 | 判定标准 | 示例 | 处理 |
|------|---------|------|------|
| ACTIONABLE | 可通过修改报告文本修复，不依赖外部信息 | 计数错误、分类矛盾、表述不当 | 打回 RW，消耗轮次 |
| EVIDENCE_GAP | 需要补充搜索/研究才能修复 | 来源缺失、事实未验证 | 打回 RA 或 escalate |
| METHODOLOGY_LIMIT | 方法论/结构性问题，非 agent 可修复 | 组合谬误、外推谬误、需实证测试 | ADVISORY，不消耗轮次 |

**实质修复测试**（分类前必做）：问"如果仅修改措辞/标签，而不补充新证据或新分析，这个问题是否被真正解决？"如果否，分类为 METHODOLOGY_LIMIT。

### 4.3 QR2 收敛约束

| 轮次 | 审查范围 | 禁止 |
|------|---------|------|
| R1 | 全面审查（事实/逻辑/结构/证据/方法论） | 无 |
| R2 | 仅审查 R1 rework 清单的修复充分性 + 事实核查 | 禁止引入新审查维度 |
| R3 | 仅审查 R2 rework 清单的修复充分性 | 禁止新反证搜索、禁止新审查维度 |

例外：CRITICAL 事实错误可标记 ADVISORY，不触发新 rework。

### 4.4 ADVISORY 闭环

- ADVISORY 项在 MP prompt 中以 `[DECISION_REQUIRED]` 标记独立成段
- MP 必须输出决策：ACCEPT / REJECT / DEFER
- CRITICAL/HIGH 严重性 ADVISORY：必须 MP 显式决策
- MEDIUM/LOW 严重性 ADVISORY：MP 未决策 → 自动转 ACCEPTED_RISK

### 4.5 R2 分类复核

R2+ 轮次中，如果同一缺陷被 QR2 再次识别为 CRITICAL，自动将 R1 分类从 ACTIONABLE 升级为 METHODOLOGY_LIMIT，不继续消耗轮次。

---

## 五、md 文档交互机制

### 5.1 核心设计

agent 间不通过 prompt 传递完整 JSON，而是通过 md 文件交互：

```
agent 产出
  ├── StructuredOutput JSON（summary ≤500字 + mdFilePath + status + keyFields）
  └── md 文件（完整内容，无长度限制）

下游 agent prompt
  └── 只注入 summary + keyFields + mdFilePath + Read 指引
      （如需完整内容，用 Read 工具读取 md 文件）
```

### 5.2 md 文件格式

```markdown
---
agent: SL
phase: P1
runId: run-20260710-185743
round: r1
model: claude-sonnet-4-6
createdAt: 2026-07-10T19:05:00Z
---

# Strategy Lead 产出报告

## Summary
≤500字摘要

## 详细内容
（按原 schema 字段组织）
```

### 5.3 文件命名规则

```
/tmp/opc-artifacts/<runId>/<序号>-<角色>-r<轮次>.md

示例：
00-sl-r1.md          # SL 首轮
00-sl-r2.md          # SL rework
01-fr-r1.md          # FR 首轮
02-ra-b1-r1.md       # RA 分支 1 首轮
05-ra-merge-r1.md    # RA 合并
07-rw-r1.md          # RW 首轮
07-rw-r3.md          # RW 第 3 轮 rework
10-adj-r2.md         # ADJ 第 2 轮裁决
11-mp-r1.md          # MP 签核
```

---

## 六、输入输出格式

### 6.1 输入

**wrapper 调用**：
```bash
./opc-deepresearch.sh "用户问题" ["requirementDoc JSON"]
```

**requirementDoc JSON 格式**（可选）：
```json
{
  "meta": {"version": "v1", "topic": "主题", "createdAt": "日期"},
  "background": "用户背景",
  "objective": "研究目标",
  "decisionType": "决策类型",
  "successCriteria": ["成功标准1", "成功标准2"],
  "scope": {"included": ["包含项"], "excluded": ["排除项"]},
  "assumptions": ["假设"]
}
```

### 6.2 输出

**stdout JSON**（供调用方解析）：
```json
{
  "status": "DONE",
  "run_id": "run-20260710-185743",
  "question": "用户问题",
  "mp_decision": "APPROVED",
  "mp_rationale": "决策理由",
  "adj_verdict": "PASS",
  "fr_verdict": "NEEDS-WORK",
  "rework_rounds": 1,
  "artifacts_dir": "/tmp/opc-artifacts/run-20260710-185743",
  "rw_md_file": "/tmp/opc-artifacts/run-20260710-185743/07-rw-r3.md",
  "report_path": "/tmp/shared/opc-output/report-run-20260710-185743.md"
}
```

**MP 决策含义**：

| 决策 | 含义 | 报告可用性 |
|------|------|-----------|
| APPROVED | 质量门控通过，��告可直接使用 | ✅ 可用 |
| REWORK | 需修改（ADJ PASS 但业务问题） | ⚠️ 需修改后使用 |
| ESCALATE | 需人类决策（rework 上限到 / ADVISORY 未决） | ⚠️ 报告主体可用，但有关注点 |
| REJECTED | 报告不可修，终止 | ❌ 不可用 |

### 6.3 退出码

| 退出码 | 含义 |
|--------|------|
| 0 | 成功（status=DONE） |
| 1 | 参数错误 |
| 2 | workflow 执行失败 |

---

## 七、文件结构

```
/home/Projecrt/opc-deepresearch/
├── workflow.js                    # 主 workflow 脚本（9 节点 DAG + rework + md 交互）
├── opc-deepresearch.sh            # CLI wrapper 脚本
├── cli-prompt.txt                 # workflow 执行 prompt 模板
├── clarity-counter-prompt.txt     # 需求澄清 prompt（判断清晰度 + 反问）
├── requirement-doc-prompt.txt     # 需求文档生成 prompt
├── entry-flow-guide.md            # 入口流程指南（供 OpenHuman 参考）
├── schemas.js                     # Schema 定义（参考文档，workflow.js 内含完整定义）
├── prompts.js                     # Prompt 定义（参考文档，workflow.js 内含完整定义）
└── README.md                      # 项目 README

/tmp/opc-artifacts/<runId>/        # 各 agent 产出 md 文件（完整留痕）
├── 00-sl-r1.md
├── 01-fr-r1.md
├── 02-ra-b1-r1.md
├── ...
└── 11-mp-r1.md

/tmp/shared/opc-output/            # 最终输出
├── report-<runId>.md              # 最终报告
└── result-<runId>.json            # 元数据
```

---

## 八、模型配置

| Agent | 模型 | effort | 理由 |
|-------|------|--------|------|
| SL (Strategy Lead) | sonnet | xhigh | 框架设计决定全局质量 |
| ADJ (Adjudicator) | sonnet | xhigh | 综合裁决需深度推理 |
| MP (Managing Partner) | sonnet | xhigh | 6 维整合签核 + Goal Judge |
| FR (Framework Reviewer) | sonnet | xhigh | 框架质量审查 |
| RA_BRANCH | sonnet | xhigh | 分支研究 |
| RA_MERGE | sonnet | xhigh | 整合需深度推理 |
| DS (Domain Specialist) | sonnet | xhigh | 领域深度分析 |
| RW (Report Writer) | sonnet | xhigh | 金字塔叙事 + 忠实度 |
| QR1 (Blue Team) | sonnet | xhigh | 五步审查 |
| QR2 (Red Team) | sonnet | xhigh | 逆向挑战 |
| GPT Researcher 包装 | haiku | xhigh | 纯执行类（curl + 轮询 + 返回完整报告） |

**GPT Researcher 服务配置**：
- STRATEGIC_LLM: deepseek-v4-pro
- SMART/FAST_LLM: deepseek-v4-flash
- REASONING_EFFORT: high
- OPENAI_BASE_URL: http://100.64.0.1:11434/v1

---

## 九、GPT Researcher 集成

### 9.1 定位

GPT Researcher 用于各 MECE 分支的深度调研（非通用综述），与 SL 的 researchQuery 配合：

```
SL 产出 Issue Tree（每个分支含 researchQuery）
  ↓
GPT Researcher × N 分支并行调用（每分支深度调研）
  ↓
RA_BRANCH 整合 GPT Researcher 报告 + 实时搜索
```

### 9.2 并行调用

- 使用 `parallel()` 并行调用各分支（与 QR1/QR2 并行模式一致）
- 总耗时 ≈ 单次调用（~2-5 分钟），非 N 倍
- 失败降级：某分支失败返回空字符串，其他分支正常

### 9.3 报告处理

- 每分支报告截断至 2000 字符（RA prompt 长度预算）
- 完整报告保存到 checkpoint（log 输出）
- 截断前保存完整报告到 md 文件

---

## 十、常见问题

### Q1: workflow 运行多久？

通常 1-2 小时。取决于：
- MECE 分支数（3-5 个，影响 GPT Researcher + RA 并行数）
- rework 轮数（0-3 轮，P0 优化后通常 0-1 轮）
- GPT Researcher 响应时间（~2-5 分钟/分支）

### Q2: MP ESCALATE 时报告可用吗？

可用。ESCALATE 意味着报告主体完整，但有 ADVISORY 项需人类决策。报告末尾会标注未解决问题。MP APPROVED 时报告可直接使用。

### Q3: 如何查看各 agent 的详细产出？

读取 `/tmp/opc-artifacts/<runId>/` 目录下的 md 文件。每个文件含 YAML frontmatter（agent/phase/round）+ Summary + 详细内容。

### Q4: 如何调试 workflow 问题？

1. 读 wrapper output：`/tmp/claude-1002/.../tasks/<taskId>.output`
2. 读 journal：`~/.claude/projects/.../subagents/workflows/<runId>/journal.jsonl`
3. 读各 agent transcript：`~/.claude/projects/.../subagents/workflows/<runId>/agent-*.jsonl`
4. 读 artifacts md 文件：`/tmp/opc-artifacts/<runId>/*.md`

### Q5: 模型权限如何处理？

全 sonnet 执行（GPT Researcher 包装用 haiku），不使用 opus subagent，无需 `--dangerously-skip-permissions` 绕过权限。符合 CLAUDE.md 最高禁令"禁止给任何派发的 agent 选 opus"。

### Q6: 如何修改 workflow？

直接编辑 `/home/Projecrt/opc-deepresearch/workflow.js`。修改后用 `node -c workflow.js` 语法检查。无需重启服务（每次运行时读取最新脚本）。

### Q7: requirementDoc 是必须的吗？

不是。不传 requirementDoc 时 workflow 用默认值（null），SL 基于用户问题字面表达构建 Issue Tree。传 requirementDoc 可提高产出质量（基于明确的需求而非字面表达）。

---

## 十一、设计决策记录

| 决策 | 选择 | 理由 |
|------|------|------|
| 平台 | CC Workflow（非 paperclip） | 一次性 deep research 场景，CC Workflow 更快更可控 |
| 模型分层 | sonnet(全部推理节点) + haiku(GPT Researcher 包装) | 符合 CLAUDE.md 最高禁令，无 opus subagent |
| effort | 全部 xhigh（RA_BRANCH high） | 一次性推理工作，需最强思考 |
| agent 交互 | md 文件（非 prompt 注入 JSON） | 防输出膨胀 + 完整留痕 + 长度控制 |
| GPT Researcher | 每分支深度调研（非通用综述） | 与 MECE 分支匹配，深度 5/5 |
| RA | 多分支并行 subagent | 1.5-2.5x 加速 |
| rework 上限 | 3 轮（仅 ACTIONABLE 消耗） | 基于 Self-Refine 迭代优化思想（Madaan et al. 2023），设定 3 轮作为工程约束 |
| QR2 收敛 | R1→R2→R3 审查范围递减 | 工程实践：防止审查范围膨胀，确保 rework 收敛 |
| ADVISORY | 闭环（MP 强制决策 + 自动过期） | 避免僵尸项 |
| 需求澄清 | 自包含 prompt 模板（非 CC skill） | claude -p 单次执行，skill 多轮交互无法利用 |

---

*文档完成 | 2026-07-12 | 供 AI agent 和人类阅读*
