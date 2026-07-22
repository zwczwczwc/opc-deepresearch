> **DEPRECATED（2026-07-15）**：本文档描述方案 A 入口流程，已被方案 B 5 阶段架构取代。方案 B 入口使用 `/opc-deepresearch` skill（详见 `/home/claude/.claude/skills/opc-deepresearch/SKILL.md`）。本文档保留作历史参考。

# OPC Deep Research 入口流程指南

**用途**：供 OpenHuman（或其他 AI agent 平台）编排 OPC deep research 的入口流程
**目标**：用户提问 → 需求澄清 → requirementDoc 审核 → 启动 workflow

## 完整流程

```
用户提问
  ↓
[步骤 1] 调用 claude -p（clarity-counter-prompt.txt）
  → 输出 JSON: {clarity, requirementDoc? 或 counterQuestions?}
  ↓
┌─ clarity=clear → 直接拿到 requirementDoc
└─ clarity=fuzzy → 展示 counterQuestions 给用户 → 收集回答
                  → 调用 claude -p（requirement-doc-prompt.txt + 回答）→ 生成 requirementDoc
  ↓
[步骤 2] 展示 requirementDoc 给用户审核（Gemini 模式）
  → 用户可修改/批准
  ↓
用户批准
  ↓
[步骤 3] 调用 ./opc-deepresearch.sh "问题" "requirementDoc JSON"
  → workflow 运行 1-2h → 输出报告 + 元数据 JSON
```

## 步骤详解

### 步骤 1：需求澄清

**调用方式**：
```bash
PROMPT=$(cat /home/Projecrt/opc-deepresearch/clarity-counter-prompt.txt | sed "s/<<QUESTION>>/用户问题/")
claude -p --dangerously-skip-permissions "$PROMPT"
```

**输出 JSON 格式**：
- clear：`{"clarity":"clear","requirementDoc":{...}}`
- fuzzy：`{"clarity":"fuzzy","counterQuestions":["问题1","问题2"]}`

**fuzzy 时**：
1. 展示 counterQuestions 给用户
2. 收集用户回答
3. 调用 requirement-doc-prompt.txt 生成 requirementDoc：
```bash
PROMPT=$(cat /home/Projecrt/opc-deepresearch/requirement-doc-prompt.txt)
PROMPT=${PROMPT/<<QUESTION>>/用户问题}
PROMPT=${PROMPT/<<ANSWERS>>/用户回答}
claude -p --dangerously-skip-permissions "$PROMPT"
```

### 步骤 2：requirementDoc 审核

展示 requirementDoc 给用户，用户可：
- 批准（进入步骤 3）
- 修改（修改后进入步骤 3）

这是 Gemini 模式——展示 AI 打算怎么研究，用户修改计划而非回答问题。

### 步骤 3：启动 workflow

```bash
./opc-deepresearch.sh "用户问题" "requirementDoc JSON 字符串"
```

**输出**：
- stdout：元数据 JSON（status/mp_decision/report_path 等）
- 文件：/tmp/shared/opc-output/report-<run_id>.md（报告）
- 文件：/tmp/shared/opc-output/result-<run_id>.json（元数据）

## 关键设计决策

1. **不做预搜索**：主流应用不做预搜索，术语澄清内化到反问 prompt
2. **不做独立研究计划**：requirementDoc 本身含研究计划要素，审核 requirementDoc = Gemini 模式
3. **批量提问**：CLI 模式无法逐轮交互，一次性生成 2-5 个问题
4. **反问 SOP 6 维度含 skip 条件**：避免 OpenAI 式机械反问

## 错误处理（建议）

- clarity 判断失败：默认按 fuzzy 处理，进入反问
- 反问生成失败：降级为直接启动 workflow（不传 requirementDoc）
- requirementDoc 生成失败：用原始问题启动 workflow
- 用户超时（30 分钟无响应）：用原始问题启动 workflow

## 文件清单

| 文件 | 用途 |
|------|------|
| clarity-counter-prompt.txt | 判断清晰度 + 生成反问/requirementDoc |
| requirement-doc-prompt.txt | 根据回答生成 requirementDoc |
| opc-deepresearch.sh | wrapper 脚本，启动 workflow |
| cli-prompt.txt | workflow 执行 prompt 模板 |
| workflow.js | 9 节点 DAG（不修改） |