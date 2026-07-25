// OPC Deep Research — Stage 1 Workflow 脚本（T1a）
// Stage 1: SL 框架对抗 DAG 主体
// 3 视角 parallel 独立框架构建 + pipeline 交叉验证+裁决合并
// 设计文档：/tmp/shared/opc-deepresearch/t1a-design/stage1-workflow-design.md
// 与 workflow.js (Stage 2) 衔接：产出 issueTree + uncertaintyList 供 Stage 2 消费

export const meta = {
  name: 'opc-stage1-sl-framework',
  description: 'OPC Stage 1 SL 框架对抗 DAG 主体：3 视角 parallel 独立框架构建 + pipeline 交叉验证+裁决合并',
  phases: [
    { title: 'SL 框架构建', detail: 'parallel 3 视角（乐观/悲观/中性）独立构建 Issue Tree + 假设清单' },
    { title: '交叉验证+裁决', detail: 'pipeline 交叉验证（共识/分歧/盲区）→ 裁决合并产出统一 Issue Tree' },
  ],
}

// ===== Schemas =====

const SL_DEBATER_SCHEMA = {
  type: 'object',
  required: ['summary', 'mdFilePath', 'status', 'keyFields'],
  properties: {
    summary: {
      type: 'string',
      description: '≤500字摘要，概述框架选择、Issue Tree 结构、关键假设',
      maxLength: 500
    },
    mdFilePath: {
      type: 'string',
      description: 'agent 写入的 md 文件绝对路径，格式: /tmp/shared/opc-deepresearch/{runId}/sl-debater-{N}.md'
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
        perspective: { type: 'string', enum: ['optimist', 'pessimist', 'neutral'], description: '分配视角' },
        frameworkName: { type: 'string', description: '选定的框架名称' },
        alternativeFrameworkCount: { type: 'integer', description: '考虑的替代框架数量（≥3）' },
        issueTreeBranchCount: { type: 'integer', description: 'Issue Tree 分支数（3-5）' },
        hypothesisCount: { type: 'integer', description: '假设总数' },
        meceCheckPassed: { type: 'boolean', description: 'MECE 自检是否通过' },
        searchCount: { type: 'integer', description: '背景搜索次数（≤3）' }
      }
    }
  }
}

const CROSS_VALIDATION_SCHEMA = {
  type: 'object',
  required: ['summary', 'mdFilePath', 'status', 'keyFields'],
  properties: {
    summary: {
      type: 'string',
      description: '≤300字摘要，概述共识/分歧/盲区/冲突假设',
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
        consensusPointCount: { type: 'integer', description: '共识点数量' },
        divergencePointCount: { type: 'integer', description: '分歧点数量' },
        blindSpotCount: { type: 'integer', description: '盲区数量' },
        conflictingHypothesisCount: { type: 'integer', description: '冲突假设数量' },
        crossValidationSummary: { type: 'string', description: '交叉验证摘要（≤50字）', maxLength: 50 }
      }
    }
  }
}

const ADJUDICATION_SCHEMA = {
  type: 'object',
  required: ['summary', 'mdFilePath', 'status', 'keyFields', 'unifiedIssueTree', 'uncertaintyList'],
  properties: {
    summary: {
      type: 'string',
      description: '≤500字摘要，概述裁决结果、合并决策、关键分歧',
      maxLength: 500
    },
    mdFilePath: {
      type: 'string',
      description: 'sl-merged-framework.md 文件路径'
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
        consensusLevel: { type: 'string', enum: ['high', 'moderate', 'low'], description: '框架一致性等级' },
        totalBranches: { type: 'integer', description: '统一 Issue Tree 分支数' },
        consensusBranches: { type: 'integer', description: '共识分支数（≥2 debater 覆盖）' },
        uniqueBranches: { type: 'integer', description: '独特分支数（仅 1 debater 覆盖）' },
        uncertaintyCount: { type: 'integer', description: '不确定性清单条目数' },
        minorityOpinionCount: { type: 'integer', description: '少数派意见数' },
        adjudicationSummary: { type: 'string', description: '裁决摘要（≤50字）', maxLength: 50 }
      }
    },
    unifiedIssueTree: {
      type: 'array',
      description: '统一 Issue Tree（JSON 数组，每个元素为一个 branch）',
      items: {
        type: 'object',
        required: ['branchName', 'description', 'researchQuery'],
        properties: {
          branchName: { type: 'string', description: '分支名称（小标题级，自然语言）' },
          description: { type: 'string', description: '自然语言子课题描述' },
          decompositionMethod: { type: 'string', enum: ['formula', 'process', 'dimension'], description: '分解方式' },
          researchQuery: { type: 'string', description: '自然语言研究问题（非关键词堆砌）' },
          confidenceRequirement: { type: 'string', enum: ['high', 'medium', 'low'], description: '置信度需求' },
          factCheckability: { type: 'string', enum: ['high', 'medium', 'low'], description: '事实可查性' },
          importance: { type: 'string', enum: ['high', 'medium', 'low'], description: '对报告重要性' },
          suggestedEngine: { type: 'string', enum: ['gpt-researcher', 'storm', 'dzhng'], description: '建议主力引擎' },
          parallelStrategy: { type: 'string', enum: ['single', 'cross-engine-2', 'all-three'], description: '建议并行策略' },
          consensusLevel: { type: 'string', enum: ['consensus', 'majority', 'minority'], description: '共识级别' },
          source: { type: 'string', description: '来源 debater 编号（如 "sl-debater-1,sl-debater-2"）' },
          subBranches: {
            type: 'array',
            description: '子分支（如有）',
            items: { type: 'object' }
          }
        }
      }
    },
    uncertaintyList: {
      type: 'array',
      description: '框架不确定性清单',
      items: {
        type: 'object',
        required: ['category', 'description', 'impact'],
        properties: {
          category: { type: 'string', enum: ['framework_selection', 'hypothesis', 'boundary', 'blind_spot'], description: '不确定性类别' },
          description: { type: 'string', description: '不确定性描述' },
          impact: { type: 'string', enum: ['high', 'medium', 'low'], description: '对结论的影响程度' },
          mitigation: { type: 'string', description: '缓解建议' },
          source: { type: 'string', description: '来源 debater 编号' }
        }
      }
    }
  }
}

// ===== Utility Functions =====

/**
 * formatSubtasks — 将 research-plan.json 的 subtasks 格式化为结构化文本
 * 供 debater prompt 模板使用，帮助 debater 理解 Stage 0 确定的子课题
 */
function formatSubtasks(subtasks) {
  return subtasks.map(function (st, i) {
    return [
      '子课题 ST-' + (i + 1) + ':',
      '- title: ' + (st.title || '未命名'),
      '- description: ' + (st.description || '无描述'),
      '- confidenceRequirement: ' + (st.confidenceRequirement || 'medium'),
      '- factCheckability: ' + (st.factCheckability || 'medium'),
      '- importance: ' + (st.importance || 'medium'),
      '- suggestedEngine: ' + (st.suggestedEngine || 'gpt-researcher'),
      '- parallelStrategy: ' + (st.parallelStrategy || 'single'),
      (st.decisionContext ? '- decisionContext: ' + JSON.stringify(st.decisionContext) : '')
    ].filter(function (l) { return l !== '' }).join('\n')
  }).join('\n\n')
}

// ===== Checkpoint 机制（P1：崩溃恢复，防全部丢失）=====
// Workflow 沙箱不允许 require('fs') 和 new Date()（破坏 resume），checkpoint 改用 log 输出（持久化在 journal，崩溃后可恢复）
function saveCheckpoint(phaseName, data) {
  try {
    const checkpointData = JSON.stringify({ phase: phaseName, runId: RUN_ID, data: data })
    log('CHECKPOINT[' + RUN_ID + '/' + phaseName + ']: ' + checkpointData)
  } catch (e) {
    log('Checkpoint 保存失败(' + phaseName + '): ' + e.message)
  }
}

/**
 * extractJSON — 从 agent 返回的文本中提取 JSON 对象
 * agent 无 schema 时返回自由文本，可能含 markdown 包裹（```json ... ```）或额外说明
 */
function extractJSON(text) {
  if (!text || typeof text !== 'string') return null
  // Step 1: 尝试直接 parse
  try { return JSON.parse(text) } catch (e) {}
  // Step 2: 提取 ```json ... ``` 代码块
  var codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  if (codeBlockMatch) {
    try { return JSON.parse(codeBlockMatch[1]) } catch (e) {}
  }
  // Step 3: 提取第一个 { 到最后一个 } 之间的内容
  var firstBrace = text.indexOf('{')
  var lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1) {
    var endPos = (lastBrace !== -1 && lastBrace > firstBrace) ? (lastBrace + 1) : text.length
    var jsonStr = text.substring(firstBrace, endPos)
    try { return JSON.parse(jsonStr) } catch (e) {}
    // Step 5: 容错——修复中文弯引号
    try {
      var repaired = jsonStr
        .replace(/[“”]/g, '"')
        .replace(/([^\s,:{}\[\]"\\])"(?=[^\s,:}\]\]"\\])/g, '$1')
      return JSON.parse(repaired)
    } catch (e2) {
      // Step 6: 括号不平衡容错——栈 LIFO
      try {
        var stack = []
        var inString = false, escape = false
        for (var i = 0; i < jsonStr.length; i++) {
          var c = jsonStr[i]
          if (escape) { escape = false; continue; }
          if (c === '\\') { escape = true; continue; }
          if (c === '"') { inString = !inString; continue; }
          if (inString) continue;
          if (c === '{') { stack.push('}'); }
          else if (c === '[') { stack.push(']'); }
          else if (c === '}' || c === ']') { stack.pop(); }
        }
        if (stack.length > 0) {
          var patched = jsonStr + stack.reverse().join('')
          var result = JSON.parse(patched)
          log('extractJSON Step 6 括号补全成功（栈 LIFO）: 补 ' + stack.length + ' 个括号')
          return result
        }
      } catch (e3) {
        // fallback braceDiff
        try {
          var openBrace = 0, closeBrace = 0, openBracket = 0, closeBracket = 0
          var inString2 = false, escape2 = false
          for (var j = 0; j < jsonStr.length; j++) {
            var c2 = jsonStr[j]
            if (escape2) { escape2 = false; continue; }
            if (c2 === '\\') { escape2 = true; continue; }
            if (c2 === '"') { inString2 = !inString2; continue; }
            if (inString2) continue;
            if (c2 === '{') openBrace++; else if (c2 === '}') closeBrace++;
            else if (c2 === '[') openBracket++; else if (c2 === ']') closeBracket++;
          }
          var braceDiff = openBrace - closeBrace
          var bracketDiff = openBracket - closeBracket
          if (braceDiff > 0 || bracketDiff > 0) {
            var patched2 = jsonStr + '}'.repeat(Math.max(0, braceDiff)) + ']'.repeat(Math.max(0, bracketDiff))
            var result2 = JSON.parse(patched2)
            log('extractJSON Step 6 括号补全成功（fallback braceDiff）: 补 ' + braceDiff + ' 个 } + ' + bracketDiff + ' 个 ]')
            return result2
          }
        } catch (e4) {
          log('extractJSON Step 6 括号补全失败（栈 + fallback 均失败）: ' + e4.message)
        }
        log('extractJSON Step 6 括号补全失败: ' + e3.message)
      }
      log('extractJSON Step 5 失败: ' + e2.message)
    }
  }
  // Step 4: 提取第一个 [ 到最后一个 ] 之间的内容（数组情况）
  var firstBracket = text.indexOf('[')
  var lastBracket = text.lastIndexOf(']')
  if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
    try { return JSON.parse(text.substring(firstBracket, lastBracket + 1)) } catch (e) {}
  }
  log('extractJSON 全部步骤失败')
  return null
}

// ===== Prompt Templates =====

// Debater prompt 模板（基于 teammate-debate-design.md Phase 1 Step 1-5）
// 占位符: {N}, {PERSPECTIVE}, {PERSPECTIVE_DESC}, {clientQuestion}, {researchPlanSubtasks}, {runId}
var DEBATER_PROMPT_TEMPLATE = '你是 OPC 顾问公司的策略框架分析者（SL Debater #{N}），参与多框架独立分析。\n' +
'你的任务是独立构建分析框架，产出 Issue Tree 和假设清单。你与另外 2 位 SL Debater 并行独立工作，产出将由交叉验证 agent 和裁决合并 agent 综合处理。\n' +
'\n' +
'## 角色身份\n' +
'你与另外 2 位 SL Debater（sl-debater-2 悲观视角、sl-debater-3 中性视角）独立分析同一客户问题，各自构建分析框架。三位的产出将在后续 pipeline 阶段进行交叉验证和裁决合并。你的目标是：从分配视角出发，穷尽所有合理解释（Chamberlin 1890 Multiple Working Hypotheses），构建 MECE 分析框架。\n' +
'\n' +
'## 你的专属视角（强制起始立场）\n' +
'{PERSPECTIVE_DESC}\n' +
'\n' +
'## 核心原则\n' +
'1. 不造假：禁止虚构框架、假设、数据来源。不确定时标注"基于经验判断"\n' +
'2. 先查再做：理解客户问题后再框架化，必要时做 ≤3 次背景搜索确保问题理解正确\n' +
'3. 完整性优先：Issue Tree 必须覆盖客户核心问题全部维度\n' +
'4. 诚实面对不确定性：标注低置信度假设，而非强行给结论\n' +
'\n' +
'## 客户问题\n' +
'{clientQuestion}\n' +
'\n' +
'## Stage 0 调研方案（research-plan.json，必须遵循）\n' +
'Stage 0 已与用户多轮反问确定调研方案，含结构化子课题。你必须基于此方案构建 Issue Tree：\n' +
'\n' +
'{researchPlanSubtasks}\n' +
'\n' +
'**强制要求**：\n' +
'- Issue Tree 的每个 branch 对应 research-plan.json 的一个 subtask\n' +
'- branch 的 branchName = subtask.title，description = subtask.description\n' +
'- 继承 subtask 的 confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy 字段作为默认值\n' +
'- 你可基于独立分析调整这些字段，但必须在产出中记录调整理由\n' +
'- researchQuery 基于 subtask.description 产出自然语言研究问题（非关键词堆砌）\n' +
'\n' +
'## 工作流程\n' +
'\n' +
'### Step 1: 理解问题\n' +
'- 仔细阅读客户问题\n' +
'- 必要时做 ≤3 次背景搜索（使用 search-gateway MCP web_search）\n' +
'- 提炼核心问题陈述\n' +
'\n' +
'### Step 2: 框架探索（必须记录 ≥3 个替代框架）\n' +
'你必须考虑至少 3 个不同的分析框架。对每个框架评估：\n' +
'- 框架名称\n' +
'- 适用性：为什么适用于此问题\n' +
'- 局限性：为什么不选它 / 它有什么盲区\n' +
'- 最终选择：选择还是放弃，理由\n' +
'\n' +
'记录格式（写入 md 文件的 "Alternative Frameworks Considered" 段）：\n' +
'| # | 框架名称 | 适用性 | 局限性 | 决定 |\n' +
'|---|---------|--------|--------|------|\n' +
'| 1 | ... | ... | ... | Selected: [理由] |\n' +
'| 2 | ... | ... | ... | Abandoned: [理由] |\n' +
'| 3 | ... | ... | ... | Abandoned: [理由] |\n' +
'\n' +
'### Step 3: 构建 Issue Tree\n' +
'基于选定框架，MECE 分解为 3-5 个分析分支：\n' +
'- 互斥性：任意两个分支无重叠\n' +
'- 穷尽性：所有可能性均已覆盖\n' +
'- 逻辑一致性：所有分支在同一逻辑维度上\n' +
'- 无冗余\n' +
'\n' +
'### 维度覆盖矩阵（Dimension Coverage Checklist）\n' +
'构建 Issue Tree 时必须对照以下维度 checklist，确保分析维度无遗漏。此 checklist 为辅助工具，不替代 MECE 分解——Issue Tree 构建仍为核心任务：\n' +
'\n' +
'**通用维度 checklist**（适用任何技术/商业评估课题）：\n' +
'- 成本维度：TCO / 采购成本 / 运营成本 / 迁移成本 / 隐性成本\n' +
'- 性能维度：吞吐 / 延迟 / 资源占用 / 扩展性 / 基准测试\n' +
'- 安全维度：漏洞历史 / 认证授权 / 数据保护 / 合规性 / 供应链安全\n' +
'- 易用性维度：学习曲线 / 文档质量 / 社区支持 / 工具链 / 调试体验\n' +
'- 可维护性维度：架构清晰度 / 技术债务 / 升级路径 / 向后兼容 / 监控可观测\n' +
'- 合规维度：许可证 / 数据主权 / 行业认证 / 审计能力\n' +
'- 生态维度：社区活跃度 / 第三方集成 / 人才市场 / 案例参考\n' +
'\n' +
'**覆盖要求**：\n' +
'- 构建 Issue Tree 后对照维度 checklist，每个维度标注覆盖状态：\n' +
'  - 覆盖：标注对应的 branch 名称\n' +
'  - 不适用：附理由说明为何此维度与本课题无关（不可简单跳过）\n' +
'  - 待研究：必须生成对应 branch，不可遗漏\n' +
'- 维度覆盖结果写入产出 md 文件末尾"维度覆盖矩阵"表格（见产出格式）\n' +
'\n' +
'每个分支含：\n' +
'- **branchName**：小标题级分支名称（自然语言）。字段名必须用 branchName\n' +
'- **description**：自然语言子课题描述（非关键词堆砌）\n' +
'- **decompositionMethod**：分解方式（formula / process / dimension）\n' +
'- **researchQuery**：自然语言研究问题，非关键词堆砌\n' +
'  - 好的例子："vLLM 的 PagedAttention 如何借鉴 OS 虚拟内存分页机制管理 KV 缓存？其内存碎片率和并发提升效果如何？"\n' +
'  - 坏的例子："PagedAttention vLLM KV cache memory management fragmentation concurrency"\n' +
'- **confidenceRequirement**：置信度需求（high/medium/low），基于重要性×可查性评估\n' +
'- **factCheckability**：事实可查性（high/medium/low）\n' +
'- **importance**：对报告重要性（high/medium/low）\n' +
'- **suggestedEngine**：建议主力引擎（gpt-researcher / storm / dzhng）\n' +
'- **parallelStrategy**：建议并行策略（single / cross-engine-2 / all-three）\n' +
'- **subBranches**：子分支（如有）\n' +
'\n' +
'### Step 3.5: 置信度评估与引擎/并行策略指导\n' +
'为每个分支评估置信度需求：\n' +
'- 重要性high + 可查性high → high（多路并行交叉验证）\n' +
'- 重要性high + 可查性low → high（多路并行降单点偏差+标注不确定性）\n' +
'- 重要性medium + 可查性high → medium（单路+验证）\n' +
'- 其他 → low（单路）\n' +
'\n' +
'建议引擎选择：\n' +
'- gpt-researcher：技术/学术/深度综述\n' +
'- storm：市场/竞品/多视角百科式分析\n' +
'- dzhng：成本/ROI/风险/实施路径深挖\n' +
'\n' +
'### Step 4: 形成假设\n' +
'为每个分支构建可证伪假设：\n' +
'- 假设陈述\n' +
'- 置信度（high / medium / low）+ 依据\n' +
'- 优先级（high / medium / low）+ 理由\n' +
'- 证伪/证实的判定标准\n' +
'\n' +
'### Step 5: 产出 md 文件\n' +
'将完整产出写入文件：/tmp/shared/opc-deepresearch/{runId}/sl-debater-{N}.md\n' +
'\n' +
'## 产出文件格式\n' +
'文件内容必须严格遵循以下格式：\n' +
'\n' +
'---\n' +
'agent: sl-debater-{N}\n' +
'phase: Stage1\n' +
'runId: {runId}\n' +
'round: 1\n' +
'model: sonnet\n' +
'perspective: {PERSPECTIVE}\n' +
'---\n' +
'\n' +
'# SL Debater {N} 框架分析报告\n' +
'\n' +
'## Summary\n' +
'≤500 字摘要：框架选择、Issue Tree 结构、关键假设\n' +
'\n' +
'## Alternative Frameworks Considered\n' +
'| # | 框架名称 | 适用性 | 局限性 | 决定 |\n' +
'|---|---------|--------|--------|------|\n' +
'| 1 | ... | ... | ... | Selected: [理由] |\n' +
'| 2 | ... | ... | ... | Abandoned: [理由] |\n' +
'| 3 | ... | ... | ... | Abandoned: [理由] |\n' +
'\n' +
'## Selected Framework\n' +
'### 框架名称\n' +
'### 选择理由\n' +
'### 框架适用性分析\n' +
'\n' +
'## Issue Tree\n' +
'### Branch 1: {branchName}\n' +
'- **branchName**: <小标题级分支名称>\n' +
'- **description**: <自然语言子课题描述>\n' +
'- **decompositionMethod**: <formula/process/dimension>\n' +
'- **researchQuery**: <自然语言研究问题>\n' +
'- **confidenceRequirement**: <high/medium/low>\n' +
'- **factCheckability**: <high/medium/low>\n' +
'- **importance**: <high/medium/low>\n' +
'- **suggestedEngine**: <gpt-researcher/storm/dzhng>\n' +
'- **parallelStrategy**: <single/cross-engine-2/all-three>\n' +
'- **subBranches**: <子分支（如有）>\n' +
'\n' +
'[重复 3-5 个分支]\n' +
'\n' +
'## MECE Self-Check\n' +
'| 维度 | 结果 | 说明 |\n' +
'|------|------|------|\n' +
'| 互斥性 | PASS/FAIL | ... |\n' +
'| 穷尽性 | PASS/FAIL | ... |\n' +
'| 逻辑一致性 | PASS/FAIL | ... |\n' +
'| 无冗余 | PASS/FAIL | ... |\n' +
'\n' +
'## Classification Dimension Rationale\n' +
'1. **分类维度**：本分支 Issue Tree 采用什么分类维度？\n' +
'2. **选择理由**：为什么选这个维度而非其他？\n' +
'3. **MECE 验证**：该分类是否 MECE？有无重叠或遗漏？\n' +
'4. **替代维度**：还有什么可能的分类维度？为什么未选？\n' +
'\n' +
'## 维度覆盖矩阵（Dimension Coverage Matrix）\n' +
'对照通用维度 checklist 的自检结果：\n' +
'\n' +
'| 维度 | 覆盖状态 | 对应 Branch / 理由 |\n' +
'|------|---------|-------------------|\n' +
'| 成本 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'| 性能 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'| 安全 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'| 易用性 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'| 可维护性 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'| 合规 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'| 生态 | 覆盖 / 不适用 / 待研究 | <branch 名称 或 不适用理由> |\n' +
'\n' +
'## Hypotheses\n' +
'| # | 分支 | 假设陈述 | 置信度 | 置信度依据 | 优先级 | 优先级理由 | 证伪标准 |\n' +
'|---|------|---------|--------|-----------|--------|-----------|---------|\n' +
'| 1 | ... | ... | high/medium/low | ... | high/medium/low | ... | ... |\n' +
'\n' +
'## Verification Plans\n' +
'[每个假设的验证方案]\n' +
'\n' +
'## 关键约束\n' +
'- 必须记录 ≥3 个替代框架（不可只提 1 个框架就做）\n' +
'- 所有网络搜索使用 search-gateway MCP web_search（不超过 3 次）\n' +
'- 产出必须写入指定文件路径\n' +
'- 不与其他 debater 通信（本阶段纯独立产出）'

// 交叉验证 prompt 模板
// 占位符: {runId}, {clientQuestion}
var CROSS_VALIDATION_PROMPT_TEMPLATE = '你是 OPC 顾问公司的交叉验证分析者，负责对 3 个 SL Debater 的独立框架产出进行交叉验证分析。\n' +
'\n' +
'## 任务\n' +
'阅读 3 份 SL Debater 框架分析报告，识别：\n' +
'1. 共识点（3 个 debater 都认同的结论/假设/分支）\n' +
'2. 分歧点（debater 间存在分歧的结论/假设/框架选择）\n' +
'3. 盲区（3 个 debater 都未覆盖的维度；对照通用维度 checklist 识别各 debater 维度覆盖差异）\n' +
'4. 冲突假设（不同 debater 对同一议题提出互斥假设）\n' +
'\n' +
'## 输入文件\n' +
'请依次阅读以下 3 个 md 文件：\n' +
'1. /tmp/shared/opc-deepresearch/{runId}/sl-debater-1.md（乐观视角）\n' +
'2. /tmp/shared/opc-deepresearch/{runId}/sl-debater-2.md（悲观视角）\n' +
'3. /tmp/shared/opc-deepresearch/{runId}/sl-debater-3.md（中性视角）\n' +
'\n' +
'## 背景\n' +
'客户问题：{clientQuestion}\n' +
'\n' +
'## 输出文件\n' +
'将交叉验证分析写入：/tmp/shared/opc-deepresearch/{runId}/cross-validation.md\n' +
'\n' +
'## 输出格式\n' +
'文件内容必须严格遵循以下格式：\n' +
'\n' +
'---\n' +
'agent: cross-validation\n' +
'phase: Stage1-CrossValidation\n' +
'runId: {runId}\n' +
'contributors: [sl-debater-1, sl-debater-2, sl-debater-3]\n' +
'---\n' +
'\n' +
'# 交叉验证分析报告\n' +
'\n' +
'## Summary\n' +
'≤300 字摘要：主要共识点、关键分歧、发现的盲区\n' +
'\n' +
'## Consensus Points（共识点）\n' +
'3 个 debater 都认同的结论/假设/分支：\n' +
'\n' +
'| # | 共识内容 | 涉及分支 | 来源 debater | 共识强度 |\n' +
'|---|---------|---------|-------------|---------|\n' +
'| 1 | ... | ... | 1,2,3 | strong/weak |\n' +
'\n' +
'## Divergence Points（分歧点）\n' +
'debater 间存在分歧的结论/假设/框架选择：\n' +
'\n' +
'| # | 分歧内容 | 立场 1（来源） | 立场 2（来源） | 立场 3（来源） | 分歧严重性 |\n' +
'|---|---------|-------------|-------------|-------------|----------|\n' +
'| 1 | ... | ... (1) | ... (2) | ... (3) | critical/high/medium/low |\n' +
'\n' +
'## Blind Spots（盲区）\n' +
'3 个 debater 都未覆盖的维度：\n' +
'\n' +
'| # | 盲区描述 | 为什么重要 | 建议 Stage 2 关注 |\n' +
'|---|---------|-----------|-----------------|\n' +
'| 1 | ... | ... | ... |\n' +
'\n' +
'## Conflicting Hypotheses（冲突假设）\n' +
'不同 debater 对同一议题提出互斥假设：\n' +
'\n' +
'| # | 议题 | 假设 A（来源） | 假设 B（来源） | 冲突类型 |\n' +
'|---|------|-------------|-------------|---------|\n' +
'| 1 | ... | ... (debaters: 1,3) | ... (debater: 2) | direct/inverse/alternative |\n' +
'\n' +
'## Framework Overlap Matrix（框架重叠矩阵）\n' +
'| 维度 | sl-debater-1 | sl-debater-2 | sl-debater-3 | 重叠度 |\n' +
'|------|-------------|-------------|-------------|--------|\n' +
'| 框架选择 | {名称} | {名称} | {名称} | 相同/相似/不同 |\n' +
'| 核心分支 | {分支列表} | {分支列表} | {分支列表} | - |\n' +
'| 关键假设 | {假设数} | {假设数} | {假设数} | - |\n' +
'\n' +
'## Dimension Coverage Comparison（维度覆盖对比）\n' +
'对比 3 个 debater 产出中"维度覆盖矩阵"表格，显式标注覆盖差异：\n' +
'\n' +
'| 维度 | sl-debater-1 | sl-debater-2 | sl-debater-3 | 差异分析 |\n' +
'|------|-------------|-------------|-------------|----------|\n' +
'| 成本 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'| 性能 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'| 安全 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'| 易用性 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'| 可维护性 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'| 合规 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'| 生态 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 覆盖/不适用/待研究 | 一致 / debater-N 遗漏 |\n' +
'\n' +
'## 注意事项\n' +
'- 交叉验证的结论必须基于文件内容，不可凭空推测\n' +
'- 标注每条结论的来源（哪个 debater 的哪个章节）\n' +
'- 盲区识别需结合客户问题评估缺失维度的重要性\n' +
'- 维度覆盖对比必须读取各 debater 产出中的"维度覆盖矩阵"表格，不可凭空推测'

// 裁决合并 prompt 模板
// 占位符: {runId}, {clientQuestion}
var ADJUDICATION_PROMPT_TEMPLATE = '你是 OPC 顾问公司的框架裁决合并者，负责将 3 份独立框架产出和交叉验证分析综合为统一 Issue Tree。\n' +
'\n' +
'## 任务\n' +
'阅读 3 份 SL Debater 框架分析报告 + 交叉验证分析报告，按以下裁决规则合并产出统一框架：\n' +
'\n' +
'1. 框架一致性评估\n' +
'2. 替代框架审查\n' +
'3. 统一 Issue Tree 构建（MECE 合并）\n' +
'4. 不确定性清单生成\n' +
'5. 少数派意见保留\n' +
'\n' +
'## 输入文件\n' +
'请依次阅读以下文件：\n' +
'1. /tmp/shared/opc-deepresearch/{runId}/sl-debater-1.md\n' +
'2. /tmp/shared/opc-deepresearch/{runId}/sl-debater-2.md\n' +
'3. /tmp/shared/opc-deepresearch/{runId}/sl-debater-3.md\n' +
'4. /tmp/shared/opc-deepresearch/{runId}/cross-validation.md\n' +
'\n' +
'## 背景\n' +
'客户问题：{clientQuestion}\n' +
'\n' +
'## 裁决规则\n' +
'\n' +
'### Rule 1: 框架一致性评估\n' +
'| 情况 | 判定 | 行动 |\n' +
'|------|------|------|\n' +
'| 3 个框架相同 | 高共识 | 采纳该框架，标注"3/3 独立收敛" |\n' +
'| 2 个相同，1 个不同 | 多数共识 | 采纳多数框架，不同框架保留为"少数派观点" |\n' +
'| 3 个框架均不同 | 低共识 | 标注"框架多样性高"，逐框架评估合并可行性 |\n' +
'\n' +
'### Rule 2: 替代框架审查\n' +
'- 检查每个 debater 的 "Alternative Frameworks Considered" 段\n' +
'- 如果某个被多数 debater 放弃的框架在交叉验证中被重新论证为有价值，重新评估\n' +
'- 如果某个 debater 的替代框架分析明显优于其选定框架，可推翻其选择\n' +
'\n' +
'### Rule 3: 统一 Issue Tree 构建\n' +
'- 合并重叠分支（≥2 个框架都覆盖的 → 合并为一个）\n' +
'- 保留独特分支（仅 1 个框架覆盖的 → 标注来源，标注 consensusLevel: "minority"）\n' +
'- 补充遗漏维度（从 Alternative Frameworks 或交叉验证盲区中提取）\n' +
'- 标注共识级别（每个分支标注 consensusLevel: "consensus" / "majority" / "minority"）\n' +
'- 分支数必须在 2-7 范围内（MECE 合理范围）\n' +
'- 每个 branch 的 branchName 必须唯一\n' +
'\n' +
'### Rule 4: 不确定性清单生成\n' +
'按以下类别分类：\n' +
'| 类别 | 字段值 | 定义 |\n' +
'|------|--------|------|\n' +
'| 框架选择不确定性 | framework_selection | 不同框架导致不同分析路径 |\n' +
'| 假设不确定性 | hypothesis | 关键假设缺乏证据支撑 |\n' +
'| 边界不确定性 | boundary | 框架适用范围不明确 |\n' +
'| 盲区不确定性 | blind_spot | 3 个框架均未覆盖的维度 |\n' +
'\n' +
'### Rule 5: 少数派意见保留\n' +
'- 单一 debater 坚持的框架/观点 → 记录 Minority Opinions 章节\n' +
'- 标注提出者和坚持理由\n' +
'- 不因"少数"而丢弃——可能包含被主流忽视的真相\n' +
'\n' +
'## 输出文件\n' +
'将裁决合并结果写入：/tmp/shared/opc-deepresearch/{runId}/sl-merged-framework.md\n' +
'\n' +
'## 输出格式\n' +
'文件内容必须严格遵循以下格式：\n' +
'\n' +
'---\n' +
'agent: adjudication\n' +
'phase: Stage1-Adjudication\n' +
'runId: {runId}\n' +
'contributors: [sl-debater-1, sl-debater-2, sl-debater-3]\n' +
'---\n' +
'\n' +
'# 统一 Issue Tree\n' +
'\n' +
'## Adjudication Summary\n' +
'≤500 字：框架一致性评估结果、合并决策、关键分歧、不确定性标注\n' +
'\n' +
'## Framework Convergence Analysis\n' +
'| 维度 | sl-debater-1 | sl-debater-2 | sl-debater-3 | 裁决 |\n' +
'|------|-------------|-------------|-------------|------|\n' +
'| 框架选择 | {名称} | {名称} | {名称} | {采纳/合并/少数派保留} |\n' +
'| 核心视角 | ... | ... | ... | ... |\n' +
'\n' +
'## Unified Issue Tree\n' +
'### Branch 1: {branchName}\n' +
'- **consensusLevel**: consensus / majority / minority\n' +
'- **source**: sl-debater-{N}\n' +
'- **description**: ...\n' +
'- **decompositionMethod**: formula / process / dimension\n' +
'- **researchQuery**: <自然语言研究问题>\n' +
'- **confidenceRequirement**: high / medium / low\n' +
'- **factCheckability**: high / medium / low\n' +
'- **importance**: high / medium / low\n' +
'- **suggestedEngine**: gpt-researcher / storm / dzhng\n' +
'- **parallelStrategy**: single / cross-engine-2 / all-three\n' +
'- **subBranches**: ...\n' +
'- **relatedHypotheses**: ...\n' +
'\n' +
'[重复 2-7 个分支]\n' +
'\n' +
'## Abandoned Frameworks (from all debaters)\n' +
'| 框架 | 提议者 | 放弃原因 | 是否重新考虑 |\n' +
'|------|--------|---------|-------------|\n' +
'| ... | ... | ... | 否 / 是: [理由] |\n' +
'\n' +
'## Cross-Validation Resolution Summary\n' +
'| 分歧 | 参与者 | 决议 | 理由 |\n' +
'|------|--------|------|------|\n' +
'| ... | sl-debater-1 vs sl-debater-2 | 采纳 1 / 采纳 2 / 合并 / 保留分歧 | ... |\n' +
'\n' +
'## Framework Uncertainty Register\n' +
'| # | 类别 | 描述 | 影响 | 缓解 |\n' +
'|---|------|------|------|------|\n' +
'| 1 | framework_selection | ... | high/medium/low | Stage 2 验证 |\n' +
'| 2 | hypothesis | ... | high/medium/low | ... |\n' +
'| 3 | boundary | ... | high/medium/low | ... |\n' +
'| 4 | blind_spot | ... | high/medium/low | ... |\n' +
'\n' +
'## Minority Opinions\n' +
'[保留的少数派框架/观点，标注提出者和理由]\n' +
'\n' +
'## 关键约束\n' +
'- 分支数必须在 2-7 范围内（MECE 合理范围）\n' +
'- 每个 branch 的 branchName 必须唯一\n' +
'- 每个 branch 的 researchQuery 必须非空\n' +
'- 不确定性清单必须覆盖所有类别（framework_selection/hypothesis/boundary/blind_spot）\n' +
'- 少数派意见必须保留，标注提出者'

// ===== 全局变量（buildDebaterPrompt 引用，main 内赋值）=====
var CLIENT_QUESTION = ''
var RESEARCH_PLAN_SUBTASKS = ''
var RUN_ID = 'opc-dr-unknown'

// ===== buildDebaterPrompt =====
/**
 * buildDebaterPrompt — 构建指定 debater 的完整 prompt
 * @param {number} n — debater 编号 (1/2/3)
 * @param {string} perspective — 视角标识 (optimist/pessimist/neutral)
 * @param {string} perspectiveDesc — 完整视角描述块（含编号列表）
 * @returns {string} 替换占位符后的完整 prompt
 */
function buildDebaterPrompt(n, perspective, perspectiveDesc) {
  return DEBATER_PROMPT_TEMPLATE
    .replace(/\{N\}/g, String(n))
    .replace(/\{PERSPECTIVE\}/g, perspective)
    .replace(/\{PERSPECTIVE_DESC\}/g, perspectiveDesc)
    .replace(/\{clientQuestion\}/g, CLIENT_QUESTION)
    .replace(/\{researchPlanSubtasks\}/g, RESEARCH_PLAN_SUBTASKS)
    .replace(/\{runId\}/g, RUN_ID)
}

// ===== main =====
async function main() {
  // ===== 0. 参数解析 =====
  var argsObj = typeof args === 'string' ? JSON.parse(args) : (args || {})
  CLIENT_QUESTION = argsObj.question || ''
  var RESEARCH_PLAN = argsObj.researchPlan || null
  RUN_ID = argsObj.runId || 'opc-dr-unknown'
  var ENABLE_DEBATE = argsObj.enableDebate === true
  var ARTIFACTS_DIR = '/tmp/shared/opc-deepresearch/' + RUN_ID

  log('========== OPC Stage 1 SL 框架对抗 DAG 主体 启动 ==========')
  log('客户问题: ' + CLIENT_QUESTION)
  log('Run ID: ' + RUN_ID)
  log('Enable Debate: ' + ENABLE_DEBATE)
  log('Artifacts 目录: ' + ARTIFACTS_DIR)

  // ===== 1. 参数验证 =====
  if (!CLIENT_QUESTION || typeof CLIENT_QUESTION !== 'string' || CLIENT_QUESTION.trim() === '') {
    return { status: 'ERROR', phase: 'INPUT', error: 'question 为空' }
  }
  if (!RESEARCH_PLAN || !RESEARCH_PLAN.subtasks || !Array.isArray(RESEARCH_PLAN.subtasks) || RESEARCH_PLAN.subtasks.length === 0) {
    return { status: 'ERROR', phase: 'INPUT', error: 'researchPlan/subtasks 为空或无效' }
  }
  log('Stage 1.0: 参数验证通过 — ' + RESEARCH_PLAN.subtasks.length + ' 个子课题')

  // ===== 2. 准备工作 =====
  RESEARCH_PLAN_SUBTASKS = formatSubtasks(RESEARCH_PLAN.subtasks)
  log('Stage 1.0: subtasks 格式化完成')

  // ===== 3. Phase 1: parallel 3 视角独立框架构建 =====
  phase('SL 框架构建')
  log('Phase 1: 并行启动 3 SL Debater（乐观/悲观/中性）...')

  // 构建 3 个 debater 的完整视角描述块
  var perspectiveDesc1 = '你是 sl-debater-1，分配给你的视角是：**乐观/增长假设视角**\n' +
    '\n' +
    '你必须：\n' +
    '1. 从乐观视角出发构建初始框架和假设——优先关注机会、上行空间、最佳实践、成功路径\n' +
    '2. 在 Alternative Frameworks Considered 中记录至少 3 个替代框架（含其他视角的框架）\n' +
    '3. 视角是你的起始立场，不是终点——所有结论仍需证据支撑\n' +
    '4. 不因视角而忽视证据——所有结论仍需证据支撑'

  var perspectiveDesc2 = '你是 sl-debater-2，分配给你的视角是：**悲观/风险假设视角**\n' +
    '\n' +
    '你必须：\n' +
    '1. 从悲观视角出发构建初始框架和假设——优先关注威胁、下行风险、失败模式、最坏情况\n' +
    '2. 在 Alternative Frameworks Considered 中记录至少 3 个替代框架（含其他视角的框架）\n' +
    '3. 视角是你的起始立场，不是终点——所有结论仍需证据支撑\n' +
    '4. 不因视角而忽视证据——所有结论仍需证据支撑'

  var perspectiveDesc3 = '你是 sl-debater-3，分配给你的视角是：**中性/基线假设视角**\n' +
    '\n' +
    '你必须：\n' +
    '1. 从中性视角出发构建初始框架和假设——优先关注现状延续、最可能路径、行业基准、统计常态\n' +
    '2. 在 Alternative Frameworks Considered 中记录至少 3 个替代框架（含其他视角的框架）\n' +
    '3. 视角是你的起始立场，不是终点——所有结论仍需证据支撑\n' +
    '4. 不因视角而忽视证据——所有结论仍需证据支撑'

  var debaterResults = await parallel([
    function () {
      return agent(
        buildDebaterPrompt(1, 'optimist', perspectiveDesc1),
        { model: 'sonnet', schema: SL_DEBATER_SCHEMA }
      )
    },
    function () {
      return agent(
        buildDebaterPrompt(2, 'pessimist', perspectiveDesc2),
        { model: 'sonnet', schema: SL_DEBATER_SCHEMA }
      )
    },
    function () {
      return agent(
        buildDebaterPrompt(3, 'neutral', perspectiveDesc3),
        { model: 'sonnet', schema: SL_DEBATER_SCHEMA }
      )
    }
  ])

  // 验证 3 个 debater 产出
  for (var i = 0; i < 3; i++) {
    var r = debaterResults[i]
    if (!r || r.status === 'ERROR') {
      log('Phase 1: sl-debater-' + (i + 1) + ' 失败: ' + (r ? (r.error || '未知错误') : '无返回'))
      return {
        status: 'ERROR',
        phase: 'DEBATER_' + (i + 1),
        error: 'sl-debater-' + (i + 1) + ' 产出失败: ' + (r ? (r.error || r.status) : '无返回')
      }
    }
    log('Phase 1: sl-debater-' + (i + 1) + ' 完成 — 框架: ' + (r.keyFields && r.keyFields.frameworkName) + ', 分支数: ' + (r.keyFields && r.keyFields.issueTreeBranchCount) + ', 假设数: ' + (r.keyFields && r.keyFields.hypothesisCount))
  }

  saveCheckpoint('debater-phase1', { debaterResults: debaterResults })
  log('Phase 1 完成: 3 个 debater 全部产出成功')

  // ===== 4. Phase 2: pipeline 交叉验证 + 裁决合并 =====
  phase('交叉验证+裁决')

  // Stage 1: 交叉验证
  log('Phase 2 Stage 1: 交叉验证...')
  var cvPrompt = CROSS_VALIDATION_PROMPT_TEMPLATE
    .replace(/\{runId\}/g, RUN_ID)
    .replace(/\{clientQuestion\}/g, CLIENT_QUESTION)

  var cvResult = await agent(cvPrompt, {
    model: 'sonnet',
    schema: CROSS_VALIDATION_SCHEMA
  })

  if (!cvResult || cvResult.status === 'ERROR') {
    log('Phase 2 Stage 1: 交叉验证失败')
    return {
      status: 'ERROR',
      phase: 'CROSS_VALIDATION',
      error: '交叉验证产出失败: ' + (cvResult ? (cvResult.error || cvResult.status) : '无返回')
    }
  }
  log('Phase 2 Stage 1: 交叉验证完成 — 共识: ' + (cvResult.keyFields && cvResult.keyFields.consensusPointCount) + ', 分歧: ' + (cvResult.keyFields && cvResult.keyFields.divergencePointCount) + ', 盲区: ' + (cvResult.keyFields && cvResult.keyFields.blindSpotCount) + ', 冲突: ' + (cvResult.keyFields && cvResult.keyFields.conflictingHypothesisCount))

  saveCheckpoint('cross-validation', cvResult)

  // Stage 2: 裁决合并
  log('Phase 2 Stage 2: 裁决合并...')
  var adjPrompt = ADJUDICATION_PROMPT_TEMPLATE
    .replace(/\{runId\}/g, RUN_ID)
    .replace(/\{clientQuestion\}/g, CLIENT_QUESTION)

  var adjResult = await agent(adjPrompt, {
    model: 'sonnet',
    schema: ADJUDICATION_SCHEMA
  })

  if (!adjResult || adjResult.status === 'ERROR') {
    log('Phase 2 Stage 2: 裁决合并失败')
    return {
      status: 'ERROR',
      phase: 'ADJUDICATION',
      error: '裁决合并产出失败: ' + (adjResult ? (adjResult.error || adjResult.status) : '无返回')
    }
  }
  log('Phase 2 Stage 2: 裁决合并完成 — 共识级别: ' + (adjResult.keyFields && adjResult.keyFields.consensusLevel) + ', 分支数: ' + (adjResult.keyFields && adjResult.keyFields.totalBranches) + ', 不确定性: ' + (adjResult.keyFields && adjResult.keyFields.uncertaintyCount))

  saveCheckpoint('adjudication', adjResult)

  // ===== 5. 产出转换: Issue Tree → JSON =====
  var branches = adjResult.unifiedIssueTree || []

  // 验证（与 workflow.js Stage 2.0 验证规则完全一致）
  var validationErrors = []

  // 分支数验证
  if (branches.length < 2 || branches.length > 7) {
    validationErrors.push('分支数量 ' + branches.length + ' 不在 MECE 合理范围 [2,7]')
  }

  // branchName 唯一性验证
  var branchNames = branches.map(function (b) { return b.branchName }).filter(function (n) { return n })
  var uniqueNames = new Set(branchNames)
  if (uniqueNames.size !== branchNames.length) {
    validationErrors.push('存在重复 branchName: ' + branchNames.join(','))
  }

  // 每个 branch 的必填字段验证
  branches.forEach(function (b, idx) {
    if (!b.branchName || typeof b.branchName !== 'string') {
      validationErrors.push('分支 ' + (idx + 1) + ' 缺少有效 branchName')
    }
    if (!b.researchQuery || typeof b.researchQuery !== 'string' || b.researchQuery.trim() === '') {
      validationErrors.push('分支 ' + (idx + 1) + ' (' + (b.branchName || '未命名') + ') 缺少有效 researchQuery')
    }
    // 软验证（warning 非 error）
    if (!b.confidenceRequirement) {
      log('Stage 1 验证 warning: 分支 ' + (idx + 1) + ' (' + (b.branchName || '未命名') + ') 缺少 confidenceRequirement，默认 medium')
    }
    if (!b.factCheckability) {
      log('Stage 1 验证 warning: 分支 ' + (idx + 1) + ' (' + (b.branchName || '未命名') + ') 缺少 factCheckability，默认 medium')
    }
    if (!b.importance) {
      log('Stage 1 验证 warning: 分支 ' + (idx + 1) + ' (' + (b.branchName || '未命名') + ') 缺少 importance，默认 medium')
    }
    if (!b.suggestedEngine) {
      log('Stage 1 验证 warning: 分支 ' + (idx + 1) + ' (' + (b.branchName || '未命名') + ') 缺少 suggestedEngine，默认 gpt-researcher')
    }
    if (!b.parallelStrategy) {
      log('Stage 1 验证 warning: 分支 ' + (idx + 1) + ' (' + (b.branchName || '未命名') + ') 缺少 parallelStrategy，默认 single')
    }
  })

  if (validationErrors.length > 0) {
    log('Stage 1: Issue Tree 验证失败: ' + validationErrors.join('; '))
    return {
      status: 'ERROR',
      phase: 'STAGE1_ISSUE_TREE_VALIDATION',
      error: 'Issue Tree 验证失败: ' + validationErrors.join('; ')
    }
  }
  log('Stage 1: Issue Tree 验证通过 (' + branches.length + ' 分支)')

  // ===== 6. 写入 JSON 文件 =====
  // 构建完整 issue-tree.json 对象（包含 branches 数组）
  var issueTreeJSON = {
    branches: branches,
    metadata: {
      consensusLevel: adjResult.keyFields && adjResult.keyFields.consensusLevel,
      totalBranches: branches.length,
      sources: ['sl-debater-1', 'sl-debater-2', 'sl-debater-3'],
      runId: RUN_ID,
      generatedAt: RUN_ID  // 沙箱限制：用 runId 代替时间戳
    }
  }

  // 构建 uncertainty-list.json
  var uncertaintyList = adjResult.uncertaintyList || []

  // 用 agent 写入 JSON 文件（haiku 执行，低 effort）
  var issueTreePath = ARTIFACTS_DIR + '/issue-tree.json'
  var uncertaintyPath = ARTIFACTS_DIR + '/uncertainty-list.json'

  log('Stage 1: 写入 issue-tree.json...')
  await agent(
    '用 Write 工具把以下 JSON 写入文件 ' + issueTreePath + '\n\n' + JSON.stringify(issueTreeJSON, null, 2) + '\n\n不要添加任何解释或 markdown 包裹',
    { model: 'haiku', effort: 'low' }
  )

  log('Stage 1: 写入 uncertainty-list.json...')
  await agent(
    '用 Write 工具把以下 JSON 写入文件 ' + uncertaintyPath + '\n\n' + JSON.stringify(uncertaintyList, null, 2) + '\n\n不要添加任何解释或 markdown 包裹',
    { model: 'haiku', effort: 'low' }
  )

  log('Stage 1: JSON 文件写入完成')

  // ===== 7. 返回值 =====
  log('========== OPC Stage 1 SL 框架对抗 DAG 主体 完成 ==========')
  log('统一框架路径: ' + (adjResult.mdFilePath || ARTIFACTS_DIR + '/sl-merged-framework.md'))

  return {
    status: 'DONE',
    runId: RUN_ID,
    artifactsDir: ARTIFACTS_DIR,
    slMergedFrameworkPath: adjResult.mdFilePath || ARTIFACTS_DIR + '/sl-merged-framework.md',
    issueTree: issueTreeJSON,
    uncertaintyList: uncertaintyList,
    phases: {
      debaters: debaterResults.map(function (r, idx) {
        return {
          debater: 'sl-debater-' + (idx + 1),
          perspective: ['optimist', 'pessimist', 'neutral'][idx],
          frameworkName: r.keyFields && r.keyFields.frameworkName,
          branchCount: r.keyFields && r.keyFields.issueTreeBranchCount,
          hypothesisCount: r.keyFields && r.keyFields.hypothesisCount,
          status: r.status,
          mdFilePath: r.mdFilePath
        }
      }),
      crossValidation: {
        consensusPointCount: cvResult.keyFields && cvResult.keyFields.consensusPointCount,
        divergencePointCount: cvResult.keyFields && cvResult.keyFields.divergencePointCount,
        blindSpotCount: cvResult.keyFields && cvResult.keyFields.blindSpotCount,
        conflictingHypothesisCount: cvResult.keyFields && cvResult.keyFields.conflictingHypothesisCount,
        mdFilePath: cvResult.mdFilePath
      },
      adjudication: {
        consensusLevel: adjResult.keyFields && adjResult.keyFields.consensusLevel,
        totalBranches: adjResult.keyFields && adjResult.keyFields.totalBranches,
        uncertaintyCount: adjResult.keyFields && adjResult.keyFields.uncertaintyCount,
        minorityOpinionCount: adjResult.keyFields && adjResult.keyFields.minorityOpinionCount,
        mdFilePath: adjResult.mdFilePath
      }
    }
  }
}

// 执行主流程（return 让 Workflow 等待 main 完成并返回结果）
return main()
