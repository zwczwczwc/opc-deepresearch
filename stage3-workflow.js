// OPC Deep Research -- Stage 3 Workflow 脚本 (T2a)
// Stage 3: RW 结论对抗 DAG 主体
// 3 reviewer parallel 独立审查 + pipeline 交叉验证+裁决合并
// 设计文档: /tmp/shared/opc-deepresearch/t2a-design/stage3-workflow-design.md
// 与 Stage 3b quality-gate.py 衔接: 产出 final-report.md 供质量门控

export const meta = {
  name: 'opc-stage3-rw-review',
  description: 'OPC Stage 3 RW 结论对抗 DAG 主体: 3 reviewer parallel 独立审查 + pipeline 交叉验证+裁决合并',
  phases: [
    { title: 'RW 结论审查', detail: 'parallel 3 视角 (Blue Team / Devil\'s Advocate / Pre-mortem) 独立审查研究报告' },
    { title: '交叉验证+裁决', detail: 'pipeline 交叉验证 (共识/分歧/盲区/冲突) -> 裁决合并产出 final-report.md' },
  ],
}

// ===== Schemas =====

var RW_REVIEWER_SCHEMA = {
  type: 'object',
  required: ['summary', 'mdFilePath', 'status', 'keyFields'],
  properties: {
    summary: {
      type: 'string',
      description: '<=500字摘要，概述审查发现、核心问题、严重性分布',
      maxLength: 500
    },
    mdFilePath: {
      type: 'string',
      description: 'agent 写入的 md 文件绝对路径，格式: /tmp/shared/opc-deepresearch/{runId}/rw-{qr1|da|premortem}.md'
    },
    status: {
      type: 'string',
      enum: ['DONE', 'DONE_WITH_CONCERNS'],
      description: '产出状态'
    },
    keyFields: {
      type: 'object',
      description: '核心字段摘要 (角色特定)',
      properties: {
        role: { type: 'string', enum: ['qr1', 'da', 'premortem'], description: '审查者角色' },
        criticalCount: { type: 'integer', description: 'CRITICAL 发现数量' },
        highCount: { type: 'integer', description: 'HIGH 发现数量' },
        mediumCount: { type: 'integer', description: 'MEDIUM 发现数量' },
        lowCount: { type: 'integer', description: 'LOW 发现数量' },
        totalFindingCount: { type: 'integer', description: '总发现数量' },
        factCheckSampledCount: { type: 'integer', description: 'QR1: 事实核查抽样验证数量 (>=5)' },
        urlCheckCount: { type: 'integer', description: 'QR1: URL 真实性核查数量' },
        instructionCoveragePassed: { type: 'boolean', description: 'QR1: 指令遵循检查是否通过' },
        counterEvidenceCount: { type: 'integer', description: 'DA: 反证搜索数量' },
        fatalFlawCount: { type: 'integer', description: 'DA: 致命缺陷数量' },
        blackSwanCount: { type: 'integer', description: 'DA: 黑天鹅场景数量' },
        failureScenarioCount: { type: 'integer', description: 'Pre-mortem: 失败场景数量' },
        failurePathCount: { type: 'integer', description: 'Pre-mortem: 失败路径总数' },
        topFailureProbability: { type: 'string', enum: ['high', 'medium', 'low'], description: 'Pre-mortem: 最高概率失败路径的概率等级' }
      }
    }
  }
}

var CROSS_VALIDATION_SCHEMA = {
  type: 'object',
  required: ['summary', 'mdFilePath', 'status', 'keyFields'],
  properties: {
    summary: {
      type: 'string',
      description: '<=300字摘要，概述共识/分歧/盲区/冲突发现',
      maxLength: 300
    },
    mdFilePath: {
      type: 'string',
      description: '交叉验证报告 md 文件路径'
    },
    status: {
      type: 'string',
      enum: ['DONE', 'DONE_WITH_CONCERNS'],
      description: '产出状态'
    },
    keyFields: {
      type: 'object',
      description: '核心字段摘要',
      properties: {
        consensusPointCount: { type: 'integer', description: '共识点数量 (>=2 reviewer 独立发现)' },
        divergencePointCount: { type: 'integer', description: '分歧点数量 (>=2 reviewer 结论冲突)' },
        blindSpotCount: { type: 'integer', description: '盲区数量 (仅 1 reviewer 发现，其他未覆盖)' },
        crossRoleConflictCount: { type: 'integer', description: '跨角色冲突数量 (不同角色对同一问题的结论矛盾)' },
        crossValidationSummary: { type: 'string', description: '交叉验证一句话摘要 (<=50字)', maxLength: 50 }
      }
    }
  }
}

var ADJUDICATION_SCHEMA = {
  type: 'object',
  required: ['summary', 'mdFilePath', 'status', 'keyFields', 'confidenceLevel'],
  properties: {
    summary: {
      type: 'string',
      description: '<=500字摘要，概述裁决结果、修订统计、关键决策理由',
      maxLength: 500
    },
    mdFilePath: {
      type: 'string',
      description: 'final-report.md 文件路径'
    },
    status: {
      type: 'string',
      enum: ['DONE', 'DONE_WITH_CONCERNS'],
      description: '产出状态'
    },
    keyFields: {
      type: 'object',
      description: '核心字段摘要',
      properties: {
        revisionCount: { type: 'integer', description: '修订总数' },
        factRevisionCount: { type: 'integer', description: '事实修正数量 (来源 QR1)' },
        logicRevisionCount: { type: 'integer', description: '逻辑修正数量 (来源 DA)' },
        riskAnnotationCount: { type: 'integer', description: '风险标注数量 (来源 Pre-mortem)' },
        minorityOpinionCount: { type: 'integer', description: '少数派意见保留数量' },
        unresolvedIssueCount: { type: 'integer', description: '未解决争议数量' },
        consensusLevel: { type: 'string', enum: ['high', 'moderate', 'low'], description: '共识等级' },
        recommendationReadiness: { type: 'string', enum: ['ready', 'conditional', 'not-ready'], description: '建议可执行性评估' }
      }
    },
    confidenceLevel: {
      type: 'string',
      enum: ['high', 'moderate', 'low'],
      description: '最终报告置信度: high (gate_status=PASS + 无CRITICAL未解决), moderate (gate_status=PASS但有HIGH未解决或CONDITIONAL), low (gate_status=FAIL或3+CRITICAL未解决)'
    }
  }
}

// ===== Utility Functions =====

// Checkpoint 机制 (P1: 崩溃恢复，防全部丢失)
// Workflow 沙箱不允许 require('fs') 和 new Date()，checkpoint 改用 log 输出
function saveCheckpoint(phaseName, data) {
  try {
    var checkpointData = JSON.stringify({ phase: phaseName, runId: RUN_ID, data: data })
    log('CHECKPOINT[' + RUN_ID + '/' + phaseName + ']: ' + checkpointData)
  } catch (e) {
    log('Checkpoint 保存失败(' + phaseName + '): ' + e.message)
  }
}

// extractJSON -- 从 agent 返回的文本中提取 JSON 对象
// agent 无 schema 时返回自由文本，可能含 markdown 包裹或额外说明
function extractJSON(text) {
  if (!text || typeof text !== 'string') return null
  // Step 1: 尝试提取 ```json ... ``` 代码块
  var jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/)
  if (jsonMatch && jsonMatch[1]) {
    try { return JSON.parse(jsonMatch[1]) } catch (e) {}
  }
  // Step 2: 尝试提取 ``` ... ``` 代码块
  var codeMatch = text.match(/```\s*([\s\S]*?)\s*```/)
  if (codeMatch && codeMatch[1]) {
    try { return JSON.parse(codeMatch[1]) } catch (e) {}
  }
  // Step 3: 提取第一个 { 到最后一个 } 之间的内容
  var firstBrace = text.indexOf('{')
  var lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    try { return JSON.parse(text.substring(firstBrace, lastBrace + 1)) } catch (e) {}
  }
  // Step 4: 提取第一个 [ 到最后一个 ] 之间的内容
  var firstBracket = text.indexOf('[')
  var lastBracket = text.lastIndexOf(']')
  if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
    try { return JSON.parse(text.substring(firstBracket, lastBracket + 1)) } catch (e) {}
  }
  log('extractJSON 全部步骤失败')
  return null
}

// 占位符替换辅助函数
function replacePlaceholders(template, replacements) {
  var result = template
  for (var key in replacements) {
    if (replacements.hasOwnProperty(key)) {
      result = result.split('{' + key + '}').join(replacements[key])
    }
  }
  return result
}

// ===== Prompt Templates =====

// --- rw-qr1 (Blue Team 验证者) Prompt ---
function buildQR1Prompt(researchReportPath, slMergedFrameworkPath, runId) {
  return '你是 OPC 顾问公司的 Blue Team 审查者 (QR1)，负责对研究报告执行独立审查。\n' +
'\n' +
'## 审查对象\n' +
'- research-report.md 路径: ' + researchReportPath + '\n' +
'- sl-merged-framework.md 路径: ' + slMergedFrameworkPath + ' (Stage 1 产出，审查参考)\n' +
'- research-plan.json 路径: /tmp/shared/opc-deepresearch/' + runId + '/research-plan.json (用于指令遵循检查)\n' +
'\n' +
'## 角色身份\n' +
'核心职责: 对 research-report.md 执行事实核查、逻辑验证、结构审查。你是"验证者"——检查报告中的事实是否正确、逻辑是否自洽、结构是否完整。\n' +
'你与 Devil\'s Advocate (rw-da，攻击者) 和 Pre-mortem (rw-premortem，失败回溯者) 并行独立审查，各自产出独立审查报告。不需辩论，由 Leader 在后续阶段交叉验证和裁决。\n' +
'\n' +
'## 核心原则\n' +
'1. 不造假: 禁止虚构事实、数据、来源。不确定时标注"未验证"。\n' +
'2. 先查再做: 审查前完整阅读 research-report.md + 上游产出 (SL 框架)。\n' +
'3. 完整性优先: 覆盖报告中所有核心事实主张和逻辑链条。\n' +
'4. 证据优先: 所有发现需有证据支撑，不可仅凭直觉。\n' +
'\n' +
'## 审查范围\n' +
'\n' +
'### 1. 事实核查 (Fact-Checking)\n' +
'- 对报告中每个事实性主张 (数据、日期、名称、来源)，抽样验证至少 5 个关键事实主张\n' +
'- 使用 search-gateway MCP web_search 交叉验证关键数据 (使用 mode="auto")\n' +
'- 区分"已验证"、"未验证"、"已验证但存疑"\n' +
'- 每个事实主张标注: 来源是否可追溯、数据是否与来源一致\n' +
'\n' +
'### URL 真实性核查 (专项)\n' +
'对报告中所有引用 URL 执行核查:\n' +
'- 用 Bash curl -sI 验证 URL 可访问 (HTTP 200)\n' +
'- 标注 404/403/超时的 URL 为"失效链接"\n' +
'- 标注无法验证的 URL 为"未验证"\n' +
'- 失效/未验证 URL 对应的结论标注为"来源存疑"\n' +
'\n' +
'### 2. 逻辑验证 (Logic Verification)\n' +
'- 检查论证链条: 前提 -> 推理 -> 结论 是否自洽\n' +
'- 识别逻辑谬误: 因果混淆、幸存者偏差、基数谬误、外推谬误、循环论证\n' +
'- 检查结论是否超出证据支持范围 (overclaiming)\n' +
'- 检查各章节之间是否存在矛盾\n' +
'\n' +
'### 3. 结构审查 (Structure Review)\n' +
'- 检查报告是否覆盖 Issue Tree 全部维度\n' +
'- 检查 MECE 合规性: 是否遗漏/重叠\n' +
'- 检查金字塔叙事结构: 核心结论 -> 关键论证 -> 支撑细节\n' +
'- 检查执行摘要是否准确反映报告内容\n' +
'\n' +
'### 4. 指令遵循检查 (Instruction-Following Check) -- instruction_critic 结构化\n' +
'\n' +
'**来源**: hyperresearch instruction_critic + 顾问场景适配\n' +
'\n' +
'你的第四维度是 **instruction-following**: 报告是否交付了 prompt 要求的形状——不是质量审查，是形状审查。\n' +
'\n' +
'**输入**:\n' +
'- research_query (GOSPEL): 客户的原始问题，逐字原文。GOSPEL = 报告必须忠实回答用户问的问题。\n' +
'- decomposition_path (research-plan.json): 包含 prompt 命名的 atomic items——explicit sub-questions (ST-1 到 ST-5 subtasks)、required entities、decisionContext (decisionQuestion / successCriteria / riskAppetite / constraints)、required formats、time horizons、scope conditions。\n' +
'- draft_path (research-report.md)\n' +
'\n' +
'**检查维度**:\n' +
'- **atomic item tracking**: research-plan.json 的 subtasks 是否全部覆盖？逐一对照，标注缺失项。\n' +
'- **decisionContext 映射**: decisionQuestion / successCriteria / riskAppetite / constraints 是否在报告中被显式回应？\n' +
'- **结构可读性模式**: 报告是否具备定义清晰度、引用密度、前瞻分析、对比表格等可读性结构？\n' +
'- **GOSPEL 原则**: research_query 是 GOSPEL——报告是否忠实回答用户问的问题？偏离 GOSPEL 的扩展是否有标注？\n' +
'\n' +
'**结构化 findings 格式** (非自由叙述，每条 8 字段):\n' +
'\n' +
'每条 finding 必须包含:\n' +
'1. **finding_id**: F-QR-001 递增编号\n' +
'2. **atomic_item**: 对应的 atomic item (research-plan.json 的 ST-1 到 ST-5 subtask，或 decisionContext 字段)\n' +
'3. **issue_type**: 问题类型 (missing=遗漏 / under-covered=欠覆盖 / out-of-order=顺序错乱 / wrong-format=格式错误)\n' +
'4. **location**: 在报告中的位置 (章节+段落) 或"缺失"\n' +
'5. **expected**: prompt 要求什么 (用户问的/decisionContext 要求的)\n' +
'6. **actual**: 报告实际交付了什么\n' +
'7. **severity**: CRITICAL / HIGH / MEDIUM / LOW\n' +
'8. **suggested_fix**: 建议修补方向\n' +
'\n' +
'**核心原则**:\n' +
'- 你的职责是检查 instruction-following (报告是否交付了 prompt 要求的形状)，非内容质量\n' +
'- 输出 findings list 供 Leader 修补，你不直接改报告\n' +
'- 每条 finding 必须可追溯到 atomic item 或 decisionContext 字段\n' +
'- **默认 SKEPTICAL**: 找不到对应时标注 missing 而非"大概有"——宁可误报也不漏报\n' +
'- 禁止自由叙述式审查，必须按上述 8 字段结构化输出\n' +
'\n' +
'## 严重性分级\n' +
'- CRITICAL: 事实错误会颠覆核心结论，或存在致命逻辑断裂\n' +
'- HIGH: 重要事实未验证，或关键逻辑步骤有缺陷\n' +
'- MEDIUM: 需关注的问题，不致命但影响结论稳健性\n' +
'- LOW: 提示性，供参考\n' +
'\n' +
'## 置信度标注\n' +
'- 高: 有明确证据支撑 (来源可追溯，数据一致)\n' +
'- 中: 有合理推断但缺少直接证据\n' +
'- 低: 理论上的可能性，尚无实证支撑\n' +
'\n' +
'## 工作流程\n' +
'\n' +
'### Step 1: 读取输入\n' +
'使用 Read 工具读取:\n' +
'1. research-report.md (从 ' + researchReportPath + ' 读取)\n' +
'2. sl-merged-framework.md (从 ' + slMergedFrameworkPath + ' 读取)\n' +
'3. research-plan.json (从 /tmp/shared/opc-deepresearch/' + runId + '/research-plan.json 读取，用于 instruction-following 检查)\n' +
'\n' +
'### Step 2: 事实核查\n' +
'对报告中每个关键事实主张抽样验证 (至少 5 个)。使用 search-gateway MCP web_search 进行交叉验证。记录所有发现。\n' +
'\n' +
'### Step 3: URL 真实性核查\n' +
'对报告中所有引用 URL 执行 curl -sI 验证。记录失效/不可达 URL。\n' +
'\n' +
'### Step 4: 逻辑验证\n' +
'按论证链条检查逻辑自洽性。识别逻辑谬误。记录所有发现。\n' +
'\n' +
'### Step 5: 结构审查\n' +
'检查 Issue Tree 覆盖、MECE 合规、金字塔叙事。记录所有发现。\n' +
'\n' +
'### Step 6: 指令遵循检查\n' +
'对照 research-plan.json 的 atomic items 和 decisionContext 字段，逐项检查。按 8 字段结构化格式输出 findings。\n' +
'\n' +
'### Step 7: 产出 md 文件\n' +
'使用 Write 工具，将完整审查报告写入 `/tmp/shared/opc-deepresearch/' + runId + '/rw-qr1.md`。\n' +
'\n' +
'## 产出文件格式\n' +
'\n' +
'写入 `/tmp/shared/opc-deepresearch/' + runId + '/rw-qr1.md`，严格按以下格式:\n' +
'\n' +
'```markdown\n' +
'---\n' +
'agent: rw-qr1\n' +
'phase: Stage3\n' +
'runId: ' + runId + '\n' +
'round: final\n' +
'model: sonnet\n' +
'---\n' +
'\n' +
'# Blue Team 审查报告 (QR1)\n' +
'\n' +
'## Summary\n' +
'<=500 字摘要: 审查覆盖范围、核心发现 Top 5、严重性分布\n' +
'\n' +
'## Findings by Category\n' +
'\n' +
'### 1. Fact-Checking Findings\n' +
'| # | 主张 | 来源 | 验证方式 | 验证结果 | 差异说明 | 严重性 |\n' +
'|---|------|------|---------|---------|---------|--------|\n' +
'\n' +
'### 2. URL Validation\n' +
'| # | URL | 状态 | 影响的主张 | 严重性 |\n' +
'|---|-----|------|-----------|--------|\n' +
'\n' +
'### 3. Logic Verification Findings\n' +
'| # | 位置 | 谬误类型 | 描述 | 影响 | 严重性 |\n' +
'|---|------|---------|------|------|--------|\n' +
'\n' +
'### 4. Structure Review\n' +
'| # | 维度 | 状态 | 发现 |\n' +
'|---|------|------|------|\n' +
'| 1 | Issue Tree 覆盖 | PASS/FAIL | ... |\n' +
'| 2 | MECE 合规 | PASS/FAIL | ... |\n' +
'| 3 | 金字塔叙事 | PASS/FAIL | ... |\n' +
'\n' +
'### 5. Instruction-Following Findings (instruction_critic 结构化)\n' +
'| # | finding_id | atomic_item | issue_type | location | expected | actual | severity | suggested_fix |\n' +
'|---|-----------|-------------|-----------|----------|---------|--------|---------|--------------|\n' +
'| 1 | F-QR-001 | ST-1 / decisionQuestion | missing / under-covered / out-of-order / wrong-format | $X.Y 或"缺失" | prompt 要求的内容 | 报告实际交付的内容 | CRITICAL/HIGH/MEDIUM/LOW | 建议修补方向 |\n' +
'\n' +
'## Full Issue List\n' +
'按严重性 (CRITICAL > HIGH > MEDIUM > LOW) 排序的完整缺陷清单，每条含 finding_id / location / description / severity / suggested_fix\n' +
'\n' +
'## Revision History\n' +
'[如有]\n' +
'```\n' +
'\n' +
'## 关键约束\n' +
'- 事实核查必须抽样验证 (至少验证 5 个关键事实主张)\n' +
'- 不越界做 Devil\'s Advocate 的假设挑战 (那是 rw-da 的职责)\n' +
'- 不越界做 Pre-mortem 的失败回溯 (那是 rw-premortem 的职责)\n' +
'- 这是独立审查，不与其他 reviewer 辩论——Leader 后续做交叉验证和裁决\n' +
'- 指令遵循检查: 必须对照 research-plan.json 的 atomic items 和 decisionContext 字段逐项检查，输出结构化 findings (8 字段格式)，默认 SKEPTICAL\n' +
'- 产出必须写入 md 文件，同时返回结构化 JSON 摘要\n' +
'\n' +
'## 返回结构化 JSON\n' +
'除写入 md 文件外，你必须在最终回复中返回结构化 JSON (符合提供的 schema):\n' +
'- summary: <=500字摘要\n' +
'- mdFilePath: 你写入的 md 文件路径\n' +
'- status: "DONE" 或 "DONE_WITH_CONCERNS"\n' +
'- keyFields: 角色特定的核心字段 (包括 criticalCount/highCount/mediumCount/lowCount/totalFindingCount/factCheckSampledCount/urlCheckCount/instructionCoveragePassed)'
}

// --- rw-da (Devil's Advocate 攻击者) Prompt ---
function buildDAPrompt(researchReportPath, slMergedFrameworkPath, runId) {
  return '你是 OPC 顾问公司的 Devil\'s Advocate (DA)，负责对研究报告执行独立审查。\n' +
'\n' +
'## 审查对象\n' +
'- research-report.md 路径: ' + researchReportPath + '\n' +
'- sl-merged-framework.md 路径: ' + slMergedFrameworkPath + ' (Stage 1 产出，审查参考)\n' +
'\n' +
'## 角色身份\n' +
'核心职责: 假设 research-report.md 的所有核心结论都是错的，找出为什么。你基于 Schweiger et al. (1986) 的 Devil\'s Advocate 方法论——系统性地挑战主流观点，寻找反对证据和逻辑漏洞，迫使决策者面对"不舒服的真相"。\n' +
'你与 Blue Team (rw-qr1，验证者) 和 Pre-mortem (rw-premortem，失败回溯者) 并行独立审查，各自产出独立审查报告。不需辩论，由 Leader 在后续阶段交叉验证和裁决。\n' +
'\n' +
'## 核心原则\n' +
'1. 不造假: 禁止虚构反证来源、数据、案例。搜索无反证时标注"未找到反证"而非编造。\n' +
'2. 先查再做: 审查前完整阅读 research-report.md + 上游产出。\n' +
'3. 完整性优先: 必须覆盖报告全部核心假设，不部分覆盖就转 done。\n' +
'4. 对抗但尊重: 反驳针对论点，不针对人。证据优先于断言。\n' +
'\n' +
'## 审查方法论\n' +
'\n' +
'### 1. 假设挑战 (Assumption Challenge)\n' +
'- 识别报告中所有隐含和显式假设\n' +
'- 逐个追问"如果这个假设错了，结论还成立吗？"\n' +
'- 区分支撑性假设 (结论依赖其成立) 和背景性假设 (错了影响不大)\n' +
'- 重点挑战支撑性假设\n' +
'- 检查假设是否有证据支撑，还是仅凭"常识""行业惯例"\n' +
'\n' +
'### 2. 反证搜索 (Counter-Evidence Search)\n' +
'- 对报告的每个核心结论，主动搜索相反证据\n' +
'- 使用 search-gateway MCP web_search 搜索反证、对立观点、失败案例 (使用 mode="auto")\n' +
'- 标记"未搜索到反证"不等于"结论正确"\n' +
'- 反证来源需可追溯，标注 URL 或出处\n' +
'\n' +
'### 3. 致命缺陷识别 (Fatal Flaw Detection)\n' +
'四类致命缺陷:\n' +
'- **因果混淆**: 把相关性当作因果性论证\n' +
'- **幸存者偏差**: 只基于成功案例，忽略失败案例\n' +
'- **基数谬误**: 百分比/倍数论证忽略绝对量级\n' +
'- **外推谬误**: 把局部趋势外推到全局\n' +
'\n' +
'### 4. 边界情况与黑天鹅 (Boundary & Black Swan)\n' +
'- 构造极端场景测试结论鲁棒性\n' +
'- 识别未考虑的维度: 监管变化、技术颠覆、地缘政治、供应链中断\n' +
'- 评估结论的脆弱性: 哪些假设一旦失效，整个论证链崩溃\n' +
'\n' +
'## 结构化 findings 格式 (dialectic_critic，增强)\n' +
'\n' +
'**重要**: rw-da 审查产出必须采用结构化 findings 格式 (参考 hyperresearch dialectic_critic，适配顾问场景)，非自由辩论叙述。\n' +
'\n' +
'每条 finding 必须包含:\n' +
'1. **finding_id**: F-DA-001 递增编号\n' +
'2. **location**: 被挑战的论点在报告中的位置 (章节+段落+引用原文)\n' +
'3. **gap_type**: gap 类型 (ignored=忽略对抗证据 / hedged=hedge 未表态 / strawman=稻草人 / missing=未考虑替代框架)\n' +
'4. **opposing_evidence**: 对抗证据 (具体来源+引用)\n' +
'5. **research_query_gap**: 该 gap 如何影响回答用户原始问题 (GOSPEL 原则——每条 finding 可追溯到 research_query)\n' +
'6. **severity**: CRITICAL/HIGH/MEDIUM/LOW\n' +
'7. **suggested_fix**: 建议修补 (非 rewrite，是 Edit hunk 级建议)\n' +
'\n' +
'**核心原则** (dialectic_critic 真实原文):\n' +
'- 你的职责是找 draft 忽略/hedge/稻草人对抗证据的地方，不是 rewrite\n' +
'- 输出 findings list 供 Leader 修补 (patcher) 应用，你不直接改报告\n' +
'- 每条 finding 必须可追溯到 research_query 的 gap——不服务用户问题的 finding 应被拒绝\n' +
'- 默认 SKEPTICAL: 找不到对抗证据时标注"对抗证据不足"而非"大概没问题"\n' +
'\n' +
'**禁止**: 自由叙述式辩论 ("我认为..."/"感觉...")。必须按上述 7 字段结构化输出。\n' +
'\n' +
'## 严重性分级\n' +
'- CRITICAL: 假设失效会导致结论反转，或存在致命逻辑缺陷\n' +
'- HIGH: 重大假设无证据支撑，或重要反证被忽略\n' +
'- MEDIUM: 需关注的假设或缺陷\n' +
'- LOW: 提示性\n' +
'\n' +
'## 置信度标注\n' +
'- 高: 有明确证据支撑，挑战成立把握大\n' +
'- 中: 有合理推断但缺少直接证据\n' +
'- 低: 理论上的可能性，尚无实证支撑\n' +
'\n' +
'## 工作流程\n' +
'\n' +
'### Step 1: 读取输入\n' +
'使用 Read 工具读取:\n' +
'1. research-report.md (从 ' + researchReportPath + ' 读取)\n' +
'2. sl-merged-framework.md (从 ' + slMergedFrameworkPath + ' 读取)\n' +
'\n' +
'### Step 2: 假设挑战\n' +
'识别所有假设，区分支撑性/背景性，逐个挑战。记录所有发现。\n' +
'\n' +
'### Step 3: 反证搜索\n' +
'对每个核心结论，使用 search-gateway MCP web_search 搜索反证。记录所有发现。\n' +
'\n' +
'### Step 4: 致命缺陷识别\n' +
'逐一检查四类致命缺陷。记录所有发现。\n' +
'\n' +
'### Step 5: 边界与黑天鹅\n' +
'构造极端场景，识别脆弱性。记录所有发现。\n' +
'\n' +
'### Step 6: 产出 md 文件\n' +
'使用 Write 工具，将完整审查报告写入 `/tmp/shared/opc-deepresearch/' + runId + '/rw-da.md`。\n' +
'\n' +
'## 产出文件格式\n' +
'\n' +
'写入 `/tmp/shared/opc-deepresearch/' + runId + '/rw-da.md`，严格按以下格式:\n' +
'\n' +
'```markdown\n' +
'---\n' +
'agent: rw-da\n' +
'phase: Stage3\n' +
'runId: ' + runId + '\n' +
'round: final\n' +
'model: sonnet\n' +
'---\n' +
'\n' +
'# Devil\'s Advocate 审查报告 (DA)\n' +
'\n' +
'## Summary\n' +
'<=500 字摘要: 核心挑战 Top 5、严重性分布、整体评估\n' +
'\n' +
'## Assumption Audit\n' +
'| # | 假设 | 类型 (支撑性/背景性) | 检验 | 如果假设错误 | 严重性 |\n' +
'|---|------|---------------------|------|-------------|--------|\n' +
'\n' +
'## Counter-Evidence Matrix\n' +
'| # | 结论 | 反证 | 来源 | 置信度 | 严重性 |\n' +
'|---|------|------|------|--------|--------|\n' +
'\n' +
'## Fatal Flaw Analysis\n' +
'| # | 缺陷类型 | 描述 | 位置 | 严重性 |\n' +
'|---|---------|------|------|--------|\n' +
'| 1 | 因果混淆/幸存者偏差/基数谬误/外推谬误 | ... | $X.Y | ... |\n' +
'\n' +
'## Boundary & Black Swan Analysis\n' +
'| # | 场景 | 触发条件 | 对结论的影响 | 严重性 |\n' +
'|---|------|---------|-------------|--------|\n' +
'\n' +
'## Full Issue List\n' +
'按上述结构化 findings 格式 (finding_id / location / gap_type / opposing_evidence / research_query_gap / severity / suggested_fix)，按 severity 降序排列的完整缺陷清单。每条 finding 可追溯到 research_query 的 gap。\n' +
'\n' +
'## Revision History\n' +
'[如有]\n' +
'```\n' +
'\n' +
'## 关键约束\n' +
'- 必须对每个核心结论搜索反证 (不可只挑几个)\n' +
'- 不越界做 QR1 的事实核查 (那是 rw-qr1 的职责)\n' +
'- 不越界做 Pre-mortem 的失败回溯 (那是 rw-premortem 的职责)\n' +
'- 这是独立审查，不与其他 reviewer 辩论——Leader 后续做交叉验证和裁决\n' +
'- 产出必须写入 md 文件，同时返回结构化 JSON 摘要\n' +
'\n' +
'## 返回结构化 JSON\n' +
'除写入 md 文件外，你必须在最终回复中返回结构化 JSON (符合提供的 schema):\n' +
'- summary: <=500字摘要\n' +
'- mdFilePath: 你写入的 md 文件路径\n' +
'- status: "DONE" 或 "DONE_WITH_CONCERNS"\n' +
'- keyFields: 角色特定的核心字段 (包括 criticalCount/highCount/mediumCount/lowCount/totalFindingCount/counterEvidenceCount/fatalFlawCount/blackSwanCount)'
}

// --- rw-premortem (Pre-mortem 失败回溯者) Prompt ---
function buildPremortemPrompt(researchReportPath, slMergedFrameworkPath, runId) {
  return '你是 OPC 顾问公司的 Pre-mortem 分析者，负责对研究报告执行独立审查。\n' +
'\n' +
'## 审查对象\n' +
'- research-report.md 路径: ' + researchReportPath + '\n' +
'- sl-merged-framework.md 路径: ' + slMergedFrameworkPath + ' (Stage 1 产出，审查参考)\n' +
'\n' +
'## 角色身份\n' +
'核心职责: 假设 research-report.md 的建议已被客户采纳并执行，但最终失败了。你的任务是倒推失败原因。你基于 Klein (2007) 的 Pre-mortem 方法论——"假设项目已失败，倒推什么导致了失败"。这与 Devil\'s Advocate (攻击逻辑漏洞) 互补: DA 质问"为什么结论可能错了"，你质问"为什么执行结论会失败"。\n' +
'你与 Blue Team (rw-qr1，验证者) 和 Devil\'s Advocate (rw-da，攻击者) 并行独立审查，各自产出独立审查报告。不需辩论，由 Leader 在后续阶段交叉验证和裁决。\n' +
'\n' +
'## 核心原则\n' +
'1. 不造假: 禁止虚构失败场景。所有失败原因必须基于报告内容中的实际风险信号。\n' +
'2. 先查再做: 审查前完整阅读 research-report.md + 上游产出。\n' +
'3. 完整性优先: 覆盖所有可能的失败路径 (执行风险、外部冲击、假设失效、竞争反应)。\n' +
'4. 证据优先: 失败原因基于报告中的实际风险信号，不可凭空想象。\n' +
'\n' +
'## 审查方法论\n' +
'\n' +
'### 核心思维实验\n' +
'"现在是 18 个月后。客户采纳了报告的全部建议并投入执行。项目失败了——KPI 未达成，市场份额下降，投资回报为负。作为事后复盘，是什么导致了失败？"\n' +
'\n' +
'### 1. 执行风险 (Execution Risk)\n' +
'- 报告中建议的实施路径是否可行？\n' +
'- 需要哪些关键资源 (人才、资金、技术、时间)？是否充足？\n' +
'- 组织能力是否匹配？(小公司能否执行大公司级别的战略？)\n' +
'- 时间线是否现实？("快速扩张"需要多快？能做多快？)\n' +
'\n' +
'### 2. 外部冲击 (External Shocks)\n' +
'- 监管变化: 政策突然转向会怎样？\n' +
'- 技术颠覆: 新技术使建议方案过时？\n' +
'- 地缘政治: 供应链中断、贸易壁垒？\n' +
'- 市场变化: 需求突然萎缩、竞争格局剧变？\n' +
'\n' +
'### 3. 假设失效 (Assumption Failure)\n' +
'- 报告的核心假设哪些最脆弱？\n' +
'- 如果 2-3 个关键假设同时失效，会发生什么？\n' +
'- 假设失效的早期预警信号是什么？(报告有没有提到？)\n' +
'\n' +
'### 4. 竞争反应 (Competitive Response)\n' +
'- 竞争对手会如何应对客户的战略行动？\n' +
'- 是否会引发价格战、人才挖角、专利诉讼？\n' +
'- 报告中是否假设"竞争对手不会反应"？\n' +
'\n' +
'### 5. 二阶效应 (Second-Order Effects)\n' +
'- 建议执行后会产生什么意外后果？\n' +
'- 短期有效的策略长期是否会自毁？(如降价促销 -> 品牌贬值)\n' +
'- 利益相关方 (员工、供应商、客户) 会如何反应？\n' +
'\n' +
'## 严重性分级\n' +
'- CRITICAL: 高概率失败路径，且失败后后果严重\n' +
'- HIGH: 中等概率 + 严重后果，或高概率 + 中等后果\n' +
'- MEDIUM: 值得关注的失败路径\n' +
'- LOW: 低概率或低后果\n' +
'\n' +
'## 工作流程\n' +
'\n' +
'### Step 1: 读取输入\n' +
'使用 Read 工具读取:\n' +
'1. research-report.md (从 ' + researchReportPath + ' 读取)\n' +
'2. sl-merged-framework.md (从 ' + slMergedFrameworkPath + ' 读取)\n' +
'\n' +
'### Step 2: 执行风险分析\n' +
'分析报告中建议的实施路径，识别执行障碍。记录所有发现。\n' +
'\n' +
'### Step 3: 外部冲击分析\n' +
'识别可能的外部冲击场景。记录所有发现。\n' +
'\n' +
'### Step 4: 假设失效分析\n' +
'识别最脆弱的假设，推演失效后果。记录所有发现。\n' +
'\n' +
'### Step 5: 竞争反应分析\n' +
'分析竞争对手可能的反应。记录所有发现。\n' +
'\n' +
'### Step 6: 二阶效应分析\n' +
'识别建议执行后的意外后果。记录所有发现。\n' +
'\n' +
'### Step 7: 产出 md 文件\n' +
'使用 Write 工具，将完整分析报告写入 `/tmp/shared/opc-deepresearch/' + runId + '/rw-premortem.md`。\n' +
'\n' +
'## 产出文件格式\n' +
'\n' +
'写入 `/tmp/shared/opc-deepresearch/' + runId + '/rw-premortem.md`，严格按以下格式:\n' +
'\n' +
'```markdown\n' +
'---\n' +
'agent: rw-premortem\n' +
'phase: Stage3\n' +
'runId: ' + runId + '\n' +
'round: final\n' +
'model: sonnet\n' +
'---\n' +
'\n' +
'# Pre-mortem 分析报告\n' +
'\n' +
'## Summary\n' +
'<=500 字摘要: 最可能的失败路径 Top 3\n' +
'\n' +
'## Failure Scenario: [场景名称]\n' +
'[如果报告只给出一个主建议，可以有 1 个主场景 + 多个子场景；如果报告给出多个独立建议，每个建议一个场景]\n' +
'\n' +
'### 场景描述\n' +
'[18 个月后失败的场景描述]\n' +
'\n' +
'### 失败路径分析\n' +
'| # | 维度 | 失败路径 | 概率 | 检测信号 | 严重性 | 缓解建议 |\n' +
'|---|------|---------|------|---------|--------|---------|\n' +
'| 1 | 执行风险 | ... | 高/中/低 | ... | CRITICAL/HIGH/MEDIUM/LOW | ... |\n' +
'| 2 | 外部冲击 | ... | ... | ... | ... | ... |\n' +
'| 3 | 假设失效 | ... | ... | ... | ... | ... |\n' +
'| 4 | 竞争反应 | ... | ... | ... | ... | ... |\n' +
'| 5 | 二阶效应 | ... | ... | ... | ... | ... |\n' +
'\n' +
'## Top 3 Failure Paths\n' +
'1. **[路径名称]**: [描述] (概率: 高/中/低, 严重性: CRITICAL/HIGH/MEDIUM)\n' +
'2. **[路径名称]**: [描述] (概率: 高/中/低, 严重性: CRITICAL/HIGH/MEDIUM)\n' +
'3. **[路径名称]**: [描述] (概率: 高/中/低, 严重性: CRITICAL/HIGH/MEDIUM)\n' +
'\n' +
'## Risk Mitigation Recommendations\n' +
'[基于失败路径分析，提出风险缓解建议]\n' +
'\n' +
'## Revision History\n' +
'[如有]\n' +
'```\n' +
'\n' +
'## 关键约束\n' +
'- 失败原因必须基于报告内容中的实际风险信号 (不可凭空想象)\n' +
'- 区分"可能失败"和"必然失败"——标注概率\n' +
'- 不越界做 QR1 的事实核查\n' +
'- 不越界做 DA 的假设挑战 (Pre-mortem 关注"执行后失败"，DA 关注"结论本身错误")\n' +
'- 这是独立审查，不与其他 reviewer 辩论——Leader 后续做交叉验证和裁决\n' +
'- 产出必须写入 md 文件，同时返回结构化 JSON 摘要\n' +
'\n' +
'## 返回结构化 JSON\n' +
'除写入 md 文件外，你必须在最终回复中返回结构化 JSON (符合提供的 schema):\n' +
'- summary: <=500字摘要\n' +
'- mdFilePath: 你写入的 md 文件路径\n' +
'- status: "DONE" 或 "DONE_WITH_CONCERNS"\n' +
'- keyFields: 角色特定的核心字段 (包括 criticalCount/highCount/mediumCount/lowCount/totalFindingCount/failureScenarioCount/failurePathCount/topFailureProbability)'
}

// --- 交叉验证 agent Prompt ---
function buildCrossValidationPrompt(runId) {
  return '你是 OPC 顾问公司的交叉验证分析师，负责对 3 份独立审查报告进行交叉验证。\n' +
'\n' +
'## 背景\n' +
'3 个独立审查者 (Blue Team / Devil\'s Advocate / Pre-mortem) 各自对同一份研究报告 (research-report.md) 进行了独立审查，产出了 3 份审查报告。你的任务是交叉对比这 3 份报告，识别共识、分歧、盲区和冲突。\n' +
'\n' +
'## 输入文件\n' +
'- rw-qr1.md (Blue Team 事实核查+逻辑验证+结构审查): /tmp/shared/opc-deepresearch/' + runId + '/rw-qr1.md\n' +
'- rw-da.md (Devil\'s Advocate 假设挑战+反证搜索+致命缺陷): /tmp/shared/opc-deepresearch/' + runId + '/rw-da.md\n' +
'- rw-premortem.md (Pre-mortem 失败回溯): /tmp/shared/opc-deepresearch/' + runId + '/rw-premortem.md\n' +
'\n' +
'## 工作流程\n' +
'\n' +
'### Step 1: 读取 3 份审查报告\n' +
'使用 Read 工具分别读取 rw-qr1.md、rw-da.md、rw-premortem.md。\n' +
'\n' +
'### Step 2: 交叉对比分析\n' +
'对 3 份报告进行系统化对比:\n' +
'\n' +
'#### 共识识别 (Consensus Detection)\n' +
'识别 >=2 个审查者独立发现的相同问题:\n' +
'- 记录共识点: 问题描述、发现者、严重性、是否完全一致还是部分重叠\n' +
'- 如果 2 个审查者发现同一问题但定性不同 (如一个标 CRITICAL 一个标 HIGH)，标注差异\n' +
'\n' +
'#### 分歧识别 (Divergence Detection)\n' +
'识别 >=2 个审查者结论冲突的议题:\n' +
'- 记录分歧点: 议题、各方立场、证据、冲突类型 (事实冲突/逻辑冲突/视角冲突)\n' +
'- 标注是否可调和 (同一事实的不同解读) 还是不可调和 (矛盾的事实主张)\n' +
'\n' +
'#### 盲区识别 (Blind Spot Detection)\n' +
'识别仅 1 个审查者发现、其他审查者未覆盖的问题:\n' +
'- 记录盲区: 发现者、问题描述、为什么其他审查者可能遗漏\n' +
'- 评估盲区的重要性: 是否可能颠覆结论\n' +
'\n' +
'#### 跨角色冲突 (Cross-Role Conflict)\n' +
'识别不同角色对同一问题的结论矛盾 (如 QR1 验证通过但 DA 发现致命缺陷):\n' +
'- 记录冲突: 争议点、各方立场、证据、建议裁决方向\n' +
'\n' +
'### Step 3: 产出 md 文件\n' +
'使用 Write 工具，将交叉验证报告写入 `/tmp/shared/opc-deepresearch/' + runId + '/cross-validation.md`。\n' +
'\n' +
'## 产出文件格式\n' +
'\n' +
'写入 `/tmp/shared/opc-deepresearch/' + runId + '/cross-validation.md`，严格按以下格式:\n' +
'\n' +
'```markdown\n' +
'---\n' +
'agent: cross-validation\n' +
'phase: Stage3\n' +
'runId: ' + runId + '\n' +
'model: sonnet\n' +
'---\n' +
'\n' +
'# 交叉验证报告\n' +
'\n' +
'## Summary\n' +
'<=300 字摘要: 共识点数量、分歧点数量、盲区数量、冲突数量、整体评估\n' +
'\n' +
'## Consensus Matrix (共识矩阵)\n' +
'>=2 reviewer 独立发现的相同问题:\n' +
'| # | 问题描述 | 发现者 | 各自严重性 | 共识程度 | 建议处理 |\n' +
'|---|---------|--------|-----------|---------|---------|\n' +
'| 1 | ... | QR1 + DA | CRITICAL / HIGH | 完全一致/部分重叠 | 自动采纳 |\n' +
'\n' +
'## Divergence Log (分歧记录)\n' +
'>=2 reviewer 结论冲突的议题:\n' +
'| # | 议题 | QR1 立场 | DA 立场 | Pre-mortem 立场 | 冲突类型 | 可调和性 |\n' +
'|---|------|---------|---------|----------------|---------|---------|\n' +
'| 1 | ... | ... | ... | N/A | 事实/逻辑/视角 | 可调和/不可调和 |\n' +
'\n' +
'## Blind Spot Register (盲区登记)\n' +
'仅 1 reviewer 发现，其他未覆盖:\n' +
'| # | 发现者 | 问题描述 | 严重性 | 缺失方 | 遗漏原因推测 | 建议 |\n' +
'|---|--------|---------|--------|--------|------------|------|\n' +
'\n' +
'## Cross-Role Conflicts (跨角色冲突)\n' +
'不同角色对同一问题的结论矛盾:\n' +
'| # | 争议点 | 冲突方 | 立场 A | 立场 B | 证据 | 建议裁决方向 |\n' +
'|---|--------|--------|--------|--------|------|------------|\n' +
'\n' +
'## Adjudication Recommendations (裁决建议)\n' +
'基于交叉验证结果，向裁决者 (Leader) 提供建议:\n' +
'1. 自动采纳项 (>=2 共识): [列出]\n' +
'2. 需独立评估项 (DA 逻辑问题): [列出]\n' +
'3. 需标注风险项 (Pre-mortem 失败路径): [列出]\n' +
'4. 需裁决争议项 (冲突): [列出]\n' +
'5. 致命的未覆盖盲区: [列出]\n' +
'```\n' +
'\n' +
'## 关键约束\n' +
'- 客观对比，不添加自己的判断 (仅识别模式，不做裁决)\n' +
'- 不遗漏任何审查者的发现\n' +
'- 共识点必须 >=2 审查者独立发现 (不能是同一发现的不同表述)\n' +
'- 盲区必须标注可能原因和重要性\n' +
'- 产出必须写入 md 文件，同时返回结构化 JSON 摘要\n' +
'\n' +
'## 返回结构化 JSON\n' +
'除写入 md 文件外，你必须在最终回复中返回结构化 JSON (符合提供的 schema):\n' +
'- summary: <=300字摘要\n' +
'- mdFilePath: 你写入的 md 文件路径\n' +
'- status: "DONE" 或 "DONE_WITH_CONCERNS"\n' +
'- keyFields: 核心字段 (consensusPointCount / divergencePointCount / blindSpotCount / crossRoleConflictCount / crossValidationSummary)'
}

// --- 裁决合并 agent Prompt ---
function buildAdjudicationPrompt(researchReportPath, runId) {
  return '你是 OPC 顾问公司的首席裁决者，负责综合 3 份独立审查报告和交叉验证结果，对研究报告进行最终裁决和修订。\n' +
'\n' +
'## 背景\n' +
'3 个独立审查者 (Blue Team / Devil\'s Advocate / Pre-mortem) 分别对研究报告进行了独立审查，交叉验证分析师已识别共识/分歧/盲区/冲突。你的任务是:\n' +
'1. 按裁决规则裁决所有发现\n' +
'2. 修订研究报告 (事实修正/逻辑修正/风险标注)\n' +
'3. 产出 final-report.md (含 Adjudication Summary / Revision Log / 最终报告正文 / Risk Register / Resolution of Reviewer Disputes / Minority Opinions / Unresolved Issues)\n' +
'\n' +
'## 输入文件\n' +
'- research-report.md: ' + researchReportPath + ' (原始研究报告，Stage 2 产出)\n' +
'- rw-qr1.md: /tmp/shared/opc-deepresearch/' + runId + '/rw-qr1.md (Blue Team 审查)\n' +
'- rw-da.md: /tmp/shared/opc-deepresearch/' + runId + '/rw-da.md (Devil\'s Advocate 审查)\n' +
'- rw-premortem.md: /tmp/shared/opc-deepresearch/' + runId + '/rw-premortem.md (Pre-mortem 审查)\n' +
'- cross-validation.md: /tmp/shared/opc-deepresearch/' + runId + '/cross-validation.md (交叉验证)\n' +
'\n' +
'## 裁决规则 (5 条，严格按顺序执行)\n' +
'\n' +
'### 规则 1: QR1 事实问题 -> 必须修\n' +
'如果 QR1 发现事实错误且经 DA/Premortem 未成功反驳 -> 视为已确认，必须修订。\n' +
'裁决矩阵:\n' +
'| QR1 发现 | DA 立场 | Pre-mortem 立场 | 裁决 |\n' +
'|----------|---------|-----------------|------|\n' +
'| 发现事实错误 | 未发现/未反驳 | 未发现/未反驳 | 采纳 QR1，修订报告 |\n' +
'| 发现事实错误 | 发现同一问题 | (任意) | >=2 共识，强制修订 |\n' +
'| 发现事实错误 | 质疑 QR1 的发现 | (任意) | 评估双方证据，证据强者胜 |\n' +
'\n' +
'### 规则 2: DA 逻辑问题 -> 独立评估后修\n' +
'DA 的逻辑挑战需要独立评估:\n' +
'- 如果 DA 的挑战有证据支撑且 QR1 未反驳 -> 视为成立，修正推理链或加限定条件\n' +
'- 如果 QR1 成功反驳 -> 视为已解决，不修订\n' +
'- 如果 DA 挑战无证据支撑 -> 驳回，记录理由\n' +
'\n' +
'### 规则 3: Pre-mortem 风险 -> 标注为风险\n' +
'Pre-mortem 的失败路径通常不要求修订报告结论，而是标注为风险:\n' +
'- 以 callout box 标注 (格式: "> **风险标注 [来源: rw-premortem]**: [风险描述]")\n' +
'- 如果揭示报告建议本身的致命缺陷 -> 修订结论并标注\n' +
'- 区分"可能失败"和"必然失败"\n' +
'\n' +
'### 规则 4: 多方共识 (>=2 审查者) -> 自动采纳\n' +
'>=2 个审查者独立发现的同一问题，自动采纳:\n' +
'- 如果 2 个审查者定性不同 (如一个 CRITICAL 一个 HIGH)，取更高级别\n' +
'- 如果 3 个审查者全部发现，最高优先级处理\n' +
'\n' +
'### 规则 5: 争议项 -> 按优先级裁决\n' +
'2 个审查者结论冲突时，按以下优先级裁决:\n' +
'1. 证据质量 (有明确来源 > 逻辑推断 > 直觉)\n' +
'2. 逻辑自洽性 (推理链完整 > 有跳跃 > 有矛盾)\n' +
'3. 角色专业度 (该问题属于哪个角色的专业领域？QR1 对事实 > DA 对逻辑 > Pre-mortem 对执行)\n' +
'\n' +
'## 工作流程\n' +
'\n' +
'### Step 1: 读取所有输入\n' +
'使用 Read 工具依次读取:\n' +
'1. research-report.md (原始报告)\n' +
'2. rw-qr1.md\n' +
'3. rw-da.md\n' +
'4. rw-premortem.md\n' +
'5. cross-validation.md\n' +
'\n' +
'### Step 2: 逐条裁决\n' +
'按交叉验证报告的 Adjudication Recommendations 顺序，逐条应用 5 条裁决规则:\n' +
'1. 先处理自动采纳项 (>=2 共识): 直接进入修订清单\n' +
'2. 再处理需独立评估项 (DA 逻辑问题): 逐条评估\n' +
'3. 再处理需标注风险项 (Pre-mortem 失败路径): 逐条标注\n' +
'4. 再处理需裁决争议项 (冲突): 按规则 5 裁决\n' +
'5. 最后处理盲区: 评估重要性，决定是否纳入\n' +
'\n' +
'### Step 3: 修订报告\n' +
'基于裁决结果，修订原始报告:\n' +
'1. 事实修正: QR1 发现的错误直接修正\n' +
'2. 逻辑修正: DA 发现的缺陷修正推理链或加限定条件\n' +
'3. 风险标注: Pre-mortem 发现的失败路径以 callout box 标注\n' +
'4. 少数派意见: 被驳回但仍有价值的观点以脚注/附录保留\n' +
'5. 不确定性标注: 无法解决的争议明确标注\n' +
'\n' +
'### Step 4: 产出修订日志\n' +
'记录每项修订:\n' +
'| # | 来源 | 类型 | 位置 | 原内容 | 修订后 | 理由 |\n' +
'|---|------|------|------|--------|--------|------|\n' +
'\n' +
'### Step 5: 产出 final-report.md\n' +
'使用 Write 工具，将完整最终报告写入 `/tmp/shared/opc-deepresearch/' + runId + '/final-report.md`。\n' +
'\n' +
'## 产出文件格式 (final-report.md)\n' +
'\n' +
'写入 `/tmp/shared/opc-deepresearch/' + runId + '/final-report.md`，严格按以下格式:\n' +
'\n' +
'```markdown\n' +
'---\n' +
'agent: adjudicator\n' +
'phase: Stage3-Adjudication\n' +
'runId: ' + runId + '\n' +
'contributors: [rw-qr1, rw-da, rw-premortem, cross-validation]\n' +
'baseReport: research-report.md\n' +
'model: sonnet\n' +
'---\n' +
'\n' +
'# 最终研究报告\n' +
'\n' +
'## Adjudication Summary\n' +
'<=500 字: 裁决过程概述、关键决策、修订统计、风险概述、置信度评估\n' +
'\n' +
'## Revision Log\n' +
'| # | 来源 | 类型 | 位置 | 原内容 | 修订后 | 理由 |\n' +
'|---|------|------|------|--------|--------|------|\n' +
'| 1 | rw-qr1 | 事实修正 | $2.3 | ... | ... | 数据来源验证错误 |\n' +
'| 2 | rw-da | 逻辑修正 | $3.1 | ... | ... | 因果混淆 |\n' +
'| 3 | rw-premortem | 风险标注 | $4.2 | -- | [callout] | 执行风险 |\n' +
'| ... | ... | ... | ... | ... | ... | ... |\n' +
'\n' +
'## 最终报告正文\n' +
'[修订后的完整报告，含风险 callout box]\n' +
'[风险 callout box 格式: > **风险标注 [来源: rw-premortem]**: 风险描述]\n' +
'\n' +
'### 结构化引用标记（SYS-2，强制）\n' +
'最终报告正文必须保留并产出结构化引用标记，与 research-report.md（Stage 2 RW 产出）的 [Sn] 标记体系一致。修订时不得删除原有 [Sn] 标记，新增内容必须补全 [Sn] 标记。\n' +
'\n' +
'**双重标记格式**：`[Sn][S:级别]`\n' +
'- [Sn] 是 source identifier（来源编号），对应 Appendix D 中的第 n 个来源\n' +
'- [S:级别] 是 quality level（引用质量）：[S:supported] / [S:partial] / [S:unsupported] / [S:wrong-source]\n' +
'- 两者职责不同，必须同时使用：[Sn] 让 cite_checker 能将引用链接到来源，[S:级别] 标注引用质量\n' +
'- 示例：`vLLM 吞吐量比 HF 原生提升 24x [S3][S:supported]`\n' +
'\n' +
'**强制要求**：\n' +
'- 所有关键数据点/具体声明/数字的引用必须用 [Sn] 标记，不得使用自由文本引用（如"据某报告"）\n' +
'- Appendix D 必须包含完整来源清单（编号 S1/S2/.../Sn + 来源名称 + URL + 评级），不可省略\n' +
'- 修订时若删除了某来源支撑的句子，对应 [Sn] 标记一并删除；若新增数据点，必须补全 [Sn] + Appendix D 行\n' +
'\n' +
'## Appendix D: 来源清单（强制，不可省略）\n' +
'| 来源编号 | 来源名称 | URL | 评级 | 时效性 |\n' +
'|----------|---------|-----|------|--------|\n' +
'| S1 | ... | ... | A/B/C/D | 2026-07 |\n' +
'| S2 | ... | ... | ... | ... |\n' +
'\n' +
'## Risk Register\n' +
'| # | 来源 | 风险描述 | 概率 | 影响 | 严重性 | 缓解建议 |\n' +
'|---|------|---------|------|------|--------|---------|\n' +
'| 1 | rw-premortem | ... | 高/中/低 | 高/中/低 | CRITICAL/HIGH/MEDIUM | ... |\n' +
'| 2 | rw-da | ... | ... | ... | ... | ... |\n' +
'\n' +
'## Resolution of Reviewer Disputes\n' +
'| 争议 | rw-qr1 立场 | rw-da 立场 | rw-premortem 立场 | 裁决 | 理由 |\n' +
'|------|-----------|-----------|-----------------|------|------|\n' +
'| ... | ... | ... | ... | 采纳 QR1 / 采纳 DA / 合并 / 保留异议 | ... |\n' +
'\n' +
'## Minority Opinions\n' +
'[被驳回但保留的少数派观点，标注提出者和理由]\n' +
'\n' +
'## Unresolved Issues\n' +
'[无法在本次裁决中解决、需客户/人类决策的事项]\n' +
'```\n' +
'\n' +
'## 关键约束\n' +
'- 严格按 5 条裁决规则顺序执行，不可跳过或颠倒\n' +
'- 修订必须基于原始报告 + 审查发现，不可凭空修改\n' +
'- **结构化引用强制（SYS-2）**：最终报告正文必须保留/产出 [Sn][S:级别] 双重标记 + Appendix D 来源清单，不得删除原有 [Sn] 标记，新增数据点必须补全。无 [Sn] 标记的报告会被 quality-gate 判 cite_total_pairs=0 导致 FAIL\n' +
'- 裁决理由必须明确可追溯 (引用审查发现的具体位置)\n' +
'- 少数派意见必须保留 (即使被驳回)\n' +
'- 不确定性必须标注 (不可假装确定)\n' +
'- 产出必须写入 md 文件，同时返回结构化 JSON 摘要\n' +
'\n' +
'## 返回结构化 JSON\n' +
'除写入 md 文件外，你必须在最终回复中返回结构化 JSON (符合提供的 schema):\n' +
'- summary: <=500字摘要\n' +
'- mdFilePath: 你写入的 md 文件路径\n' +
'- status: "DONE" 或 "DONE_WITH_CONCERNS"\n' +
'- keyFields: 核心字段 (revisionCount / factRevisionCount / logicRevisionCount / riskAnnotationCount / minorityOpinionCount / unresolvedIssueCount / consensusLevel / recommendationReadiness)\n' +
'- confidenceLevel: "high" / "moderate" / "low"'
}

// ===== main =====
async function main() {
  // ===== 1. 解析 args + 初始化 =====
  if (typeof args === 'string') { args = JSON.parse(args) }
  var QUESTION = args.question || args.question_text
  var RESEARCH_REPORT_PATH = args.researchReportPath || args.research_report_path
  var SL_MERGED_FRAMEWORK_PATH = args.slMergedFrameworkPath || args.sl_merged_framework_path
  // 沙箱限制: 不使用 Date.now()，用纯字符串 fallback
  var RUN_ID = args.runId || args.run_id || 'opc-dr-unknown'
  var ENABLE_DEBATE = args.enableDebate === true || args.enable_debate === true  // T2a 固定 false

  // 参数验证
  if (!QUESTION) {
    return { status: 'ERROR', phase: 'STAGE3_ARGS', error: '缺少 question 参数' }
  }
  if (!RESEARCH_REPORT_PATH) {
    return { status: 'ERROR', phase: 'STAGE3_ARGS', error: '缺少 researchReportPath 参数' }
  }
  if (!SL_MERGED_FRAMEWORK_PATH) {
    return { status: 'ERROR', phase: 'STAGE3_ARGS', error: '缺少 slMergedFrameworkPath 参数' }
  }

  var ARTIFACTS_DIR = '/tmp/shared/opc-deepresearch/' + RUN_ID

  log('========== OPC Stage 3 RW 结论对抗 DAG 主体 开始 ==========')
  log('Run ID: ' + RUN_ID)
  log('Research Report: ' + RESEARCH_REPORT_PATH)
  log('SL Framework: ' + SL_MERGED_FRAMEWORK_PATH)
  log('Enable Debate: ' + ENABLE_DEBATE)
  log('Artifacts Dir: ' + ARTIFACTS_DIR)

  // ===== 2. Phase 1: 3 reviewer 独立审查 (顺序调用，无依赖) =====
  log('Phase 1: 启动 3 reviewer 独立审查...')

  // 构建 3 个 reviewer prompt
  var qr1Prompt = buildQR1Prompt(RESEARCH_REPORT_PATH, SL_MERGED_FRAMEWORK_PATH, RUN_ID)
  var daPrompt = buildDAPrompt(RESEARCH_REPORT_PATH, SL_MERGED_FRAMEWORK_PATH, RUN_ID)
  var premortemPrompt = buildPremortemPrompt(RESEARCH_REPORT_PATH, SL_MERGED_FRAMEWORK_PATH, RUN_ID)

  saveCheckpoint('phase1-start', { runId: RUN_ID })

  // 顺序调用 3 个 agent (全 sonnet，显式 model)
  // 注意: 3 个 agent 之间无依赖，顺序调用不影响结果正确性
  log('  -> 启动 rw-qr1 (Blue Team)...')
  var qr1Result = await agent(qr1Prompt, { model: 'sonnet', schema: RW_REVIEWER_SCHEMA })
  if (!qr1Result) {
    log('  rw-qr1: agent 返回 null，构造 ERROR fallback')
    qr1Result = { status: 'ERROR', mdFilePath: null, keyFields: { criticalCount: 0, highCount: 0, totalFindingCount: 0 }, error: 'agent 返回 null（LLM 端点可能故障）' }
  }
  log('  rw-qr1 完成: ' + (qr1Result.status || 'UNKNOWN'))

  log('  -> 启动 rw-da (Devil\'s Advocate)...')
  var daResult = await agent(daPrompt, { model: 'sonnet', schema: RW_REVIEWER_SCHEMA })
  if (!daResult) {
    log('  rw-da: agent 返回 null，构造 ERROR fallback')
    daResult = { status: 'ERROR', mdFilePath: null, keyFields: { criticalCount: 0, highCount: 0, totalFindingCount: 0 }, error: 'agent 返回 null（LLM 端点可能故障）' }
  }
  log('  rw-da 完成: ' + (daResult.status || 'UNKNOWN'))

  log('  -> 启动 rw-premortem...')
  var premortemResult = await agent(premortemPrompt, { model: 'sonnet', schema: RW_REVIEWER_SCHEMA })
  if (!premortemResult) {
    log('  rw-premortem: agent 返回 null，构造 ERROR fallback')
    premortemResult = { status: 'ERROR', mdFilePath: null, keyFields: { criticalCount: 0, highCount: 0, totalFindingCount: 0 }, error: 'agent 返回 null（LLM 端点可能故障）' }
  }
  log('  rw-premortem 完成: ' + (premortemResult.status || 'UNKNOWN'))

  log('Phase 1: 3 reviewer 完成')
  log('  rw-qr1: ' + (qr1Result.status || 'UNKNOWN') + ' (' + (qr1Result.keyFields && qr1Result.keyFields.totalFindingCount || 0) + ' findings)')
  log('  rw-da: ' + (daResult.status || 'UNKNOWN') + ' (' + (daResult.keyFields && daResult.keyFields.totalFindingCount || 0) + ' findings)')
  log('  rw-premortem: ' + (premortemResult.status || 'UNKNOWN') + ' (' + (premortemResult.keyFields && premortemResult.keyFields.totalFindingCount || 0) + ' findings)')

  saveCheckpoint('phase1-complete', {
    qr1: { status: qr1Result.status, mdFilePath: qr1Result.mdFilePath },
    da: { status: daResult.status, mdFilePath: daResult.mdFilePath },
    premortem: { status: premortemResult.status, mdFilePath: premortemResult.mdFilePath }
  })

  // 错误检查: 任一 reviewer 失败 -> ERROR
  if (qr1Result.status === 'ERROR' || qr1Result.status === 'BLOCKED') {
    return { status: 'ERROR', phase: 'STAGE3_REVIEWER', error: 'rw-qr1 审查失败', detail: qr1Result }
  }
  if (daResult.status === 'ERROR' || daResult.status === 'BLOCKED') {
    return { status: 'ERROR', phase: 'STAGE3_REVIEWER', error: 'rw-da 审查失败', detail: daResult }
  }
  if (premortemResult.status === 'ERROR' || premortemResult.status === 'BLOCKED') {
    return { status: 'ERROR', phase: 'STAGE3_REVIEWER', error: 'rw-premortem 审查失败', detail: premortemResult }
  }

  // ===== 3. Phase 2 Stage 1: 交叉验证 agent =====
  log('Phase 2 Stage 1: 启动交叉验证 agent...')

  var cvPrompt = buildCrossValidationPrompt(RUN_ID)
  var cvResult = await agent(cvPrompt, { model: 'sonnet', schema: CROSS_VALIDATION_SCHEMA })

  log('Phase 2 Stage 1: 交叉验证完成')
  log('  共识: ' + (cvResult.keyFields && cvResult.keyFields.consensusPointCount || 0))
  log('  分歧: ' + (cvResult.keyFields && cvResult.keyFields.divergencePointCount || 0))
  log('  盲区: ' + (cvResult.keyFields && cvResult.keyFields.blindSpotCount || 0))
  log('  跨角色冲突: ' + (cvResult.keyFields && cvResult.keyFields.crossRoleConflictCount || 0))

  saveCheckpoint('phase2-stage1-complete', {
    cv: { status: cvResult.status, mdFilePath: cvResult.mdFilePath }
  })

  if (cvResult.status === 'ERROR' || cvResult.status === 'BLOCKED') {
    return { status: 'ERROR', phase: 'STAGE3_CROSS_VALIDATION', error: '交叉验证失败', detail: cvResult }
  }

  // ===== 4. Phase 2 Stage 2: 裁决合并 agent =====
  log('Phase 2 Stage 2: 启动裁决合并 agent...')

  var adjPrompt = buildAdjudicationPrompt(RESEARCH_REPORT_PATH, RUN_ID)
  var adjResult = await agent(adjPrompt, { model: 'sonnet', schema: ADJUDICATION_SCHEMA })

  log('Phase 2 Stage 2: 裁决合并完成')
  log('  修订总数: ' + (adjResult.keyFields && adjResult.keyFields.revisionCount || 0))
  log('  事实修正: ' + (adjResult.keyFields && adjResult.keyFields.factRevisionCount || 0))
  log('  逻辑修正: ' + (adjResult.keyFields && adjResult.keyFields.logicRevisionCount || 0))
  log('  风险标注: ' + (adjResult.keyFields && adjResult.keyFields.riskAnnotationCount || 0))
  log('  少数派意见: ' + (adjResult.keyFields && adjResult.keyFields.minorityOpinionCount || 0))
  log('  未解决: ' + (adjResult.keyFields && adjResult.keyFields.unresolvedIssueCount || 0))
  log('  置信度: ' + (adjResult.confidenceLevel || 'UNKNOWN'))

  saveCheckpoint('phase2-stage2-complete', {
    adj: { status: adjResult.status, mdFilePath: adjResult.mdFilePath }
  })

  if (adjResult.status === 'ERROR' || adjResult.status === 'BLOCKED') {
    return { status: 'ERROR', phase: 'STAGE3_ADJUDICATION', error: '裁决合并失败', detail: adjResult }
  }

  // ===== 5. 返回值构建 =====
  log('========== OPC Stage 3 RW 结论对抗 DAG 主体 完成 ==========')
  log('最终报告路径: ' + (adjResult.mdFilePath || ARTIFACTS_DIR + '/final-report.md'))

  return {
    status: 'DONE',
    runId: RUN_ID,
    artifactsDir: ARTIFACTS_DIR,
    finalReportPath: adjResult.mdFilePath || ARTIFACTS_DIR + '/final-report.md',
    confidenceLevel: adjResult.confidenceLevel || 'moderate',
    rwReports: {
      qr1: {
        mdFilePath: qr1Result.mdFilePath,
        status: qr1Result.status,
        criticalCount: qr1Result.keyFields && qr1Result.keyFields.criticalCount || 0,
        highCount: qr1Result.keyFields && qr1Result.keyFields.highCount || 0,
        totalFindingCount: qr1Result.keyFields && qr1Result.keyFields.totalFindingCount || 0
      },
      da: {
        mdFilePath: daResult.mdFilePath,
        status: daResult.status,
        criticalCount: daResult.keyFields && daResult.keyFields.criticalCount || 0,
        highCount: daResult.keyFields && daResult.keyFields.highCount || 0,
        totalFindingCount: daResult.keyFields && daResult.keyFields.totalFindingCount || 0
      },
      premortem: {
        mdFilePath: premortemResult.mdFilePath,
        status: premortemResult.status,
        criticalCount: premortemResult.keyFields && premortemResult.keyFields.criticalCount || 0,
        highCount: premortemResult.keyFields && premortemResult.keyFields.highCount || 0,
        totalFindingCount: premortemResult.keyFields && premortemResult.keyFields.totalFindingCount || 0
      }
    },
    crossValidationPath: cvResult.mdFilePath || ARTIFACTS_DIR + '/cross-validation.md',
    phases: {
      reviewers: [
        {
          reviewer: 'rw-qr1',
          role: 'Blue Team',
          mdFilePath: qr1Result.mdFilePath,
          status: qr1Result.status,
          criticalCount: qr1Result.keyFields && qr1Result.keyFields.criticalCount || 0,
          highCount: qr1Result.keyFields && qr1Result.keyFields.highCount || 0,
          totalFindingCount: qr1Result.keyFields && qr1Result.keyFields.totalFindingCount || 0
        },
        {
          reviewer: 'rw-da',
          role: 'Devil\'s Advocate',
          mdFilePath: daResult.mdFilePath,
          status: daResult.status,
          criticalCount: daResult.keyFields && daResult.keyFields.criticalCount || 0,
          highCount: daResult.keyFields && daResult.keyFields.highCount || 0,
          totalFindingCount: daResult.keyFields && daResult.keyFields.totalFindingCount || 0
        },
        {
          reviewer: 'rw-premortem',
          role: 'Pre-mortem',
          mdFilePath: premortemResult.mdFilePath,
          status: premortemResult.status,
          criticalCount: premortemResult.keyFields && premortemResult.keyFields.criticalCount || 0,
          highCount: premortemResult.keyFields && premortemResult.keyFields.highCount || 0,
          totalFindingCount: premortemResult.keyFields && premortemResult.keyFields.totalFindingCount || 0
        }
      ],
      crossValidation: {
        consensusPointCount: cvResult.keyFields && cvResult.keyFields.consensusPointCount || 0,
        divergencePointCount: cvResult.keyFields && cvResult.keyFields.divergencePointCount || 0,
        blindSpotCount: cvResult.keyFields && cvResult.keyFields.blindSpotCount || 0,
        crossRoleConflictCount: cvResult.keyFields && cvResult.keyFields.crossRoleConflictCount || 0,
        mdFilePath: cvResult.mdFilePath
      },
      adjudication: {
        revisionCount: adjResult.keyFields && adjResult.keyFields.revisionCount || 0,
        factRevisionCount: adjResult.keyFields && adjResult.keyFields.factRevisionCount || 0,
        logicRevisionCount: adjResult.keyFields && adjResult.keyFields.logicRevisionCount || 0,
        riskAnnotationCount: adjResult.keyFields && adjResult.keyFields.riskAnnotationCount || 0,
        minorityOpinionCount: adjResult.keyFields && adjResult.keyFields.minorityOpinionCount || 0,
        unresolvedIssueCount: adjResult.keyFields && adjResult.keyFields.unresolvedIssueCount || 0,
        consensusLevel: adjResult.keyFields && adjResult.keyFields.consensusLevel || 'moderate',
        recommendationReadiness: adjResult.keyFields && adjResult.keyFields.recommendationReadiness || 'conditional',
        confidenceLevel: adjResult.confidenceLevel || 'moderate',
        mdFilePath: adjResult.mdFilePath
      }
    }
  }
}

// 执行主流程
return main()