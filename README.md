> **架构变更通知（2026-07-15）**：本项目已从方案 A（单 workflow 9 节点 DAG）演进到方案 B（5 阶段，Stage 1/3 用 teammate 辩论，Stage 2 用 workflow.js）。本文档下方描述的 9 节点 DAG 为方案 A 历史描述。当前架构详见 `/home/claude/.claude/skills/opc-deepresearch/SKILL.md`。workflow.js 现仅负责 Stage 2（三引擎+RA+DS+RW），SL/FR/QR/ADJ/MP 由 SKILL.md 的 teammate 辩论流程管理。

# OPC Deep Research

OPC 咨询方法论驱动的 deep research 工具，基于 CC Dynamic Workflow 实现 9 节点 DAG + rework 循环，集成 GPT Researcher 深度综述引擎。

## 定位

OPC 不是"DAG 执行器"，而是**咨询方法论驱动的结构化 deep research pipeline**。每个节点由独立 LLM agent 执行，遵循 OPC 咨询方法论（MECE 分解、假设驱动、金字塔叙事、来源评级 A/B/C/D、Blue/Red Team 并行审查等）。

## 调用方式

在 CC 主会话中按需调用：

```javascript
Workflow({
  scriptPath: '/home/Projecrt/opc-deepresearch/workflow.js',
  args: { question: '你的研究课题' }
})
```

## 9 节点 DAG 流程

```
P1(SL) ──→ G0(FR) ──→ [GPT Researcher] ──→ P2(RA) ──→ P3(DS) ──→ P4(RW) ──→ [QR1 ‖ QR2] ──→ ADJ ──→ G2(MP)
  │            ↑                                                                              │
  └── rework ──┘ (G0 NEEDS-WORK, 1 轮上限)                                                   │
                                                               ┌──── rework ←─────────────────┘
                                                               │ (ADJ CHANGES-REQUESTED, 3 轮上限)
                                                               │
                                                               └── ADJ PASS → G2
```

| 节点 | 角色 | 职责 |
|------|------|------|
| **P1 SL** | Strategy Lead | MECE Issue Tree + 假设驱动 + 验证方案 |
| **G0 FR** | Framework Reviewer | 四维度独立审查（MECE/可测试性/可行性/正确性） |
| **GPT Researcher** | 深度综述引擎 | 基于研究课题自动生成深度综述报告 |
| **P2 RA** | Research Analyst | 双源整合（search-gateway MCP 实时搜索 + GPT Researcher） |
| **P3 DS** | Domain Specialist | 6 领域深度分析（财务/市场/组织/运营/数据/技术） |
| **P4 RW** | Report Writer | 金字塔叙事 + 来源评级 + 可执行建议 |
| **QR1** | Blue Team | 验证视角：事实核查/逻辑验证/结构审查/忠实度核查/商业合理性 |
| **QR2** | Red Team | 挑战视角：假设挑战/反证搜索/致命缺陷/边界情况/黑天鹅 |
| **ADJ** | Adjudicator | 规则化聚合 + 三态判定（PASS/CHANGES-REQUESTED/REJECTED） |
| **G2 MP** | Managing Partner | 6 维整合签核（跨模块自洽性/商业合理性/客户适配性/建议可行性/实施风险/执行摘要） |

## Rework 循环

- **G0 NEEDS-WORK**: 打回 P1(SL) 修订，1 轮上限。超出后标注风险放行。
- **ADJ CHANGES-REQUESTED**: 打回 P4(RW) 修订，3 轮上限。QR1/QR2 重新并行审查，ADJ 重新裁决。达上限终止循环。

## GPT Researcher 集成

Workflow 在 P1(SL) + G0(FR) 完成之后、P2(RA) 之前，自动调用 GPT Researcher 生成深度综述报告。

### 调用方式

- **端点**: `POST http://localhost:8001/report/`
- **轮询**: `GET /api/reports/{research_id}`（前 5 分钟 15s，之后 30s，总超时 10 分钟）
- **tone 字段**: 必须 `"Objective"`（标题大写），小写会导致后台崩溃

### 前置条件

- GPT Researcher Docker 容器运行中（端口 8001）
- Tailscale 连通（LLM 后端 clawbot.hermes.tailnet:11434）

## 模型分层

| 角色 | 模型 |
|------|------|
| Leader（编排+验收） | opus（主会话） |
| SL/FR/RA/DS/RW/QR1/QR2/ADJ/MP | sonnet |
| GPT Researcher 调用 agent | haiku |

全 sonnet 执行（GPT Researcher 包装用 haiku），无 opus subagent。

## 文件结构

```
/home/Projecrt/opc-deepresearch/
├── workflow.js    # Workflow 主脚本（DAG 流程 + rework 循环）
├── schemas.js     # 9 角色 JSON Schema
├── prompts.js     # 9 角色 Prompt 模板
└── README.md      # 使用说明（本文件）
```

## 零配置侵入

- 不修改 `~/.claude/CLAUDE.md`
- 不修改 `~/.claude/settings.json`
- 不修改 `~/.claude/hooks/`
- 不创建 `~/.claude/agents/` 或 `~/.claude/skills/`
- 所有文件在独立目录 `/home/Projecrt/opc-deepresearch/`

## 与 Paperclip 版本的 P0 消除

| P0 | Paperclip 问题 | CC Workflow 解决方式 |
|----|--------------|---------------------|
| P0-1 | QR1 绕过 ADJ 创建 rework | QR1/QR2 只审查，ADJ 独占裁决 |
| P0-2 | EM 反复篡改 root issue 状态 | 无 issue 状态，Workflow 内部状态 |
| P0-3 | handoff 缺失（梯度消失） | agent() 返回值结构化，Leader 重组上下文 |
| P0-4 | recovery 循环 | 无 recovery，agent 失败返回 null |

## 搜索能力四源

| 源 | 角色 | 调用方式 |
|----|------|---------|
| search-gateway MCP | RA 实时搜索（Layer 1） | RA agent 自行调用 web_search/web_fetch |
| GPT Researcher | RA 深度综述（Layer 2，核心） | Workflow 脚本预调用 |
| agent-reach | RA 社交原声（Layer 3） | RA agent 自行调用 |
| search_http.py | 备选（Layer 4） | Bash curl |