// OPC Deep Research -- Stage 3c 修补 Workflow 脚本 (T3)
// Stage 3c: gate_status 驱动条件分支修补
// 门控判定 (PASS/CONDITIONAL/FAIL) → 三分支 → 修补+重跑验证
// 设计文档: /tmp/shared/opc-deepresearch/t3-design/stage3c-patch-design.md
// 与 Stage 3b quality-gate.py 衔接: 读 quality-gate-summary.json 的 gate_status 驱动分支
// 与 Stage 2 衔接: FAIL 时返回 NEEDS_STAGE2_REBUILD 供调用方回 Stage 2

// ===== meta =====
export const meta = {
  name: 'opc-stage3c-patch',
  description: 'OPC Stage 3c 修补 DAG: gate_status 驱动条件分支 (PASS→直接交付 / CONDITIONAL→sonnet修补+重跑验证 / FAIL→回退Stage 2)',
  phases: [
    { title: '门控判定', detail: '读 quality-gate-summary.json 提取 gate_status + gate_failures，三分支路由' },
    { title: '条件修补', detail: 'CONDITIONAL 时 sonnet agent 执行 surgical Edit，记录 patch-log' },
    { title: '重跑验证', detail: '修补后重跑 quality-gate.py 验证，闭环判定 (PASS/CONDITIONAL/FAIL)' },
  ],
}

// ===== Schemas =====

var GATE_STATUS_SCHEMA = {
  type: 'object',
  required: ['gateStatus', 'gateFailures', 'compositeScore', 'grade', 'summary'],
  properties: {
    gateStatus: {
      type: 'string',
      enum: ['PASS', 'CONDITIONAL', 'FAIL'],
      description: '门控状态: PASS=所有检查通过, CONDITIONAL=有条件通过, FAIL=不通过'
    },
    gateFailures: {
      type: 'array',
      items: { type: 'string' },
      description: '门控失败原因列表，如 ["cite_total_pairs_below_20", "composite_score_below_70"]'
    },
    compositeScore: {
      type: 'number',
      description: '综合评分 (0-100)'
    },
    grade: {
      type: 'string',
      enum: ['A', 'B', 'C', 'D', 'F'],
      description: '综合评分等级'
    },
    summary: {
      type: 'string',
      description: '<=100字摘要，概述门控状态和关键失败原因',
      maxLength: 100
    }
  }
}

var PATCH_LOG_ENTRY_SCHEMA = {
  type: 'object',
  required: ['id', 'location', 'original', 'modified', 'reason', 'source'],
  properties: {
    id: { type: 'integer', description: '修补编号 (从 1 开始)' },
    location: { type: 'string', description: '修补位置，如 "报告第 3 节第 2 段"' },
    original: { type: 'string', description: '原文本片段' },
    modified: { type: 'string', description: '修改后文本片段' },
    reason: { type: 'string', description: '修补理由，如 "cite-check 发现引用不支持该主张"' },
    source: { type: 'string', description: '修补来源，如 "cite-check-report.json #pair-5" 或 "gate_failures: cite_total_pairs_below_20"' }
  }
}

var PATCHER_RESULT_SCHEMA = {
  type: 'object',
  required: ['summary', 'patchedReportPath', 'patchLogPath', 'status', 'patchCount', 'patches', 'gateFailuresAddressed'],
  properties: {
    summary: {
      type: 'string',
      description: '<=300字摘要，概述修补内容、覆盖的 gate_failures、修补策略',
      maxLength: 300
    },
    patchedReportPath: {
      type: 'string',
      description: '修补后报告文件路径'
    },
    patchLogPath: {
      type: 'string',
      description: 'patch-log.json 文件路径'
    },
    status: {
      type: 'string',
      enum: ['DONE', 'DONE_WITH_CONCERNS'],
      description: '产出状态'
    },
    patchCount: {
      type: 'integer',
      description: '修补总数'
    },
    patches: {
      type: 'array',
      items: PATCH_LOG_ENTRY_SCHEMA,
      description: '修补清单 (完整 patch-log)'
    },
    gateFailuresAddressed: {
      type: 'array',
      items: { type: 'string' },
      description: '本修补批次已处理的 gate_failures 列表'
    },
    gateFailuresUnresolved: {
      type: 'array',
      items: { type: 'string' },
      description: '本修补批次未能处理的 gate_failures 列表 (受限于 surgical Edit 范围)'
    }
  }
}

var QA_RERUN_RESULT_SCHEMA = {
  type: 'object',
  required: ['gateStatus', 'compositeScore', 'grade', 'gateFailures', 'summary'],
  properties: {
    gateStatus: {
      type: 'string',
      enum: ['PASS', 'CONDITIONAL', 'FAIL'],
      description: '修补后重跑的门控状态'
    },
    compositeScore: {
      type: 'number',
      description: '修补后综合评分'
    },
    grade: {
      type: 'string',
      enum: ['A', 'B', 'C', 'D', 'F'],
      description: '修补后综合评分等级'
    },
    gateFailures: {
      type: 'array',
      items: { type: 'string' },
      description: '修补后仍存在的 gate_failures'
    },
    summary: {
      type: 'string',
      description: '<=100字摘要，对比修补前后的门控状态变化',
      maxLength: 100
    }
  }
}

var PASS_BRANCH_SCHEMA = {
  type: 'object',
  required: ['branch', 'patchedReportPath', 'patchLogPath', 'confidenceLevel', 'criticalUnresolved', 'highUnresolved', 'patchRoundsUsed'],
  properties: {
    branch: {
      type: 'string',
      enum: ['PASS'],
      description: '分支标识'
    },
    patchedReportPath: {
      type: 'string',
      description: '修补后报告文件路径 (实际为 final-report.md 副本)'
    },
    patchLogPath: {
      type: 'string',
      description: 'patch-log.json 文件路径'
    },
    confidenceLevel: {
      type: 'string',
      enum: ['high', 'moderate'],
      description: '置信度: high=无 CRITICAL/HIGH 未解决, moderate=有 HIGH 或 CRITICAL 未解决'
    },
    criticalUnresolved: {
      type: 'integer',
      description: '3 reviewer 中未解决的 CRITICAL 发现数量'
    },
    highUnresolved: {
      type: 'integer',
      description: '3 reviewer 中未解决的 HIGH 发现数量'
    },
    patchRoundsUsed: {
      type: 'integer',
      description: '修补轮次 (PASS 分支固定为 0)'
    }
  }
}

// ===== 辅助函数 =====

// saveCheckpoint -- 记录阶段产出供 Workflow 恢复
function saveCheckpoint(phaseName, data) {
  log('Checkpoint [' + phaseName + ']: ' + JSON.stringify(data))
}

// extractJSON -- 从 agent 返回的文本中提取 JSON 对象
function extractJSON(text) {
  if (typeof text === 'object' && text !== null) return text
  if (typeof text !== 'string') return text

  // 尝试直接解析
  try {
    return JSON.parse(text)
  } catch (e) {
    // 继续
  }

  // 尝试提取 JSON 代码块
  var match = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (match) {
    try {
      return JSON.parse(match[1].trim())
    } catch (e) {
      // 继续
    }
  }

  // 尝试找到 { } 包裹的 JSON
  var startIdx = text.indexOf('{')
  var endIdx = text.lastIndexOf('}')
  if (startIdx >= 0 && endIdx > startIdx) {
    try {
      return JSON.parse(text.substring(startIdx, endIdx + 1))
    } catch (e) {
      // 继续
    }
  }

  log('extractJSON 全部步骤失败')
  return text
}

// buildGateStatusReaderPrompt -- Phase 1 门控状态读取 prompt
function buildGateStatusReaderPrompt(qualityGateSummaryPath) {
  return '你是 OPC Stage 3c 门控状态读取器。你的任务是读取 quality-gate-summary.json 并提取关键字段。\n\n' +
    '## 步骤\n\n' +
    '1. 用 Bash 读取文件:\n' +
    '   Bash: cat ' + qualityGateSummaryPath + '\n\n' +
    '2. 从 JSON 输出中提取以下字段，按指定的 GATE_STATUS_SCHEMA 返回结构化结果:\n' +
    '   - gateStatus: 从 JSON 的 "gate_status" 字段取值 (PASS/CONDITIONAL/FAIL)\n' +
    '   - gateFailures: 从 JSON 的 "gate_failures" 字段取值 (字符串数组)\n' +
    '   - compositeScore: 从 JSON 的 "composite_score" 字段取值 (数字)\n' +
    '   - grade: 从 JSON 的 "grade" 字段取值 (A/B/C/D/F)\n' +
    '   - summary: <=100 字摘要，概述门控状态和关键失败原因\n\n' +
    '3. 如果 gate_status 是 FAIL，summary 中标注"FAIL 表示根本性问题，禁止修补，应回 Stage 2 重建"\n' +
    '4. 如果 gate_status 是 CONDITIONAL，summary 中列出所有 gate_failures 供修补 agent 参考\n' +
    '5. 如果 gate_status 是 PASS，summary 标注"无需修补，直接交付"\n\n' +
    '## 约束\n' +
    '- 仅读取 JSON 文件，不修改任何文件\n' +
    '- 不添加额外分析或建议\n' +
    '- 严格按照 GATE_STATUS_SCHEMA 返回结构化数据'
}

// buildPassBranchPrompt -- PASS 分支 prompt
function buildPassBranchPrompt(finalReportPath, patchedReportPath, patchLogPath, rwReportsDir, runId) {
  return '你是 OPC Stage 3c PASS 分支处理器。gate_status=PASS，无需修补。\n\n' +
    '## 步骤\n\n' +
    '1. 用 Bash 复制文件:\n' +
    '   Bash: cp ' + finalReportPath + ' ' + patchedReportPath + '\n\n' +
    '2. 用 Write 写入 patch-log.json 到 ' + patchLogPath + ':\n' +
    '   {"patches": [], "gateStatus": "PASS", "message": "质量门控通过，无需修补。patched-report.md = final-report.md 副本。", "runId": "' + runId + '"}\n\n' +
    '3. 读取 reviewer 报告统计未解决 CRITICAL/HIGH:\n' +
    '   - 用 Read 分别读取 ' + rwReportsDir + '/rw-qr1.md, ' + rwReportsDir + '/rw-da.md, ' + rwReportsDir + '/rw-premortem.md\n' +
    '   - 搜索 "CRITICAL" 和 "HIGH" 关键字\n' +
    '   - 排除已标记为 "Resolved" 的\n\n' +
    '4. 按以下规则返回置信度:\n' +
    '   - 如果 3 reviewer 无 CRITICAL 未解决且无 HIGH 未解决 → confidenceLevel: "high"\n' +
    '   - 如果有 HIGH 未解决 → confidenceLevel: "moderate"\n' +
    '   - 如果有 CRITICAL 未解决 → confidenceLevel: "moderate"\n\n' +
    '## 约束\n' +
    '- 不修改报告内容\n' +
    '- 不添加任何修补\n' +
    '- 返回结构化结果'
}

// buildPatcherPrompt -- Phase 2 修补 agent prompt (sonnet)
function buildPatcherPrompt(opts) {
  return '你是 OPC 顾问公司的 Stage 3c 修补者 (Patcher)。你的任务是对质量门控发现的问题执行 surgical Edit（手术式修补），不重写全篇。\n\n' +
    '## 修补对象\n' +
    '- 报告路径: ' + opts.currentReportPath + '（当前轮次修补的输入报告，首轮=final-report.md，后续轮=patched-report.md）\n' +
    '- 门控失败清单: ' + JSON.stringify(opts.gateFailures) + '（gate_failures 数组，修补必须覆盖这些失败原因）\n' +
    '- 质量门控子报告:\n' +
    '  - cite-check: ' + opts.qaOutputDir + '/cite-check-report.json\n' +
    '  - lint: ' + opts.qaOutputDir + '/lint-report.json\n' +
    '  - independence: ' + opts.qaOutputDir + '/independence-report.json\n' +
    '- Reviewer 发现 (修补参考):\n' +
    '  - rw-qr1: ' + opts.rwReportsDir + '/rw-qr1.md\n' +
    '  - rw-da: ' + opts.rwReportsDir + '/rw-da.md\n' +
    '  - rw-premortem: ' + opts.rwReportsDir + '/rw-premortem.md\n' +
    '- sources 目录: ' + opts.sourcesDir + ' (引用 source 文件的来源目录)\n' +
    '- 当前修补轮次: ' + opts.currentRound + '/' + opts.maxPatchRounds + '\n\n' +
    '## 修补策略 (surgical Edit，不重写)\n\n' +
    '你是外科医生，不是建筑师——只修补问题区域，不重写整体结构。\n\n' +
    '### 按 gate_failures 类型定点修补:\n\n' +
    '1. **cite_total_pairs_below_20** (cite_total_pairs 不足):\n' +
    '   - 在报告正文中补全结构化引用 [Sn]\n' +
    '   - 确保每个引用对应的 source 文件存在于 sources 目录\n' +
    '   - 在报告末尾补全或更新 Appendix D (结构化引用汇总表)\n' +
    '   - 目标: cite_total_pairs >= 20\n\n' +
    '2. **cite_mechanical_pass_rate_below_30pct** (引用机械通过率低):\n' +
    '   - 检查 cite-check-report.json 中标记为失败的引用对\n' +
    '   - 修正不支持的主张 (删除或改为更保守的表述)\n' +
    '   - 补强引用 (从 sources 目录找更匹配的 source)\n' +
    '   - 目标: cite_pass_rate >= 0.3\n\n' +
    '3. **independence_ratio_below_50pct** (信息源独立性低):\n' +
    '   - 检查 independence-report.json 中标记为近重复的来源\n' +
    '   - 替换近重复来源 (从 sources 目录找独立来源)\n' +
    '   - 减少对单一来源的过度依赖\n' +
    '   - 目标: indep_ratio >= 0.5\n\n' +
    '4. **composite_score_below_70** (综合评分低):\n' +
    '   - 综合修补 cite/lint/independence 三方面的主要缺陷\n' +
    '   - 优先修补扣分最多的维度\n\n' +
    '5. **lint 错误** (quote-integrity/retracted-citations/numeric-consistency):\n' +
    '   - 根据 lint-report.json 的具体错误修正\n' +
    '   - quote-integrity: 确保引用文本与原文一致\n' +
    '   - retracted-citations: 移除或替换撤回的引用\n' +
    '   - numeric-consistency: 确保数字前后一致\n\n' +
    '6. **composite_score_below_60** (综合评分 < 60):\n' +
    '   - 注意: 这是 FAIL 条件之一。如果 gate_status 是 CONDITIONAL 但 composite_score < 60，\n' +
    '     说明其他检查通过但综合评分低。集中修补 cite+lint 的高扣分项。\n\n' +
    '7. **conclusion_challenge** (CONDITIONAL 且 DA 发现致命逻辑缺陷时):\n' +
    '   - 触发条件：gate_status=CONDITIONAL 且 quality-gate 报告中 DA findings 含 critical 级逻辑缺陷\n' +
    '     （如因果混淆/幸存者偏差/外推谬误/框架假设错误）\n' +
    '   - 修补方式：不装饰化加注，而是质疑结论本身——在报告开头显式标注 "结论存疑"\n' +
    '     + 列出致命缺陷（引用 DA findings 具体条目）\n' +
    '     + 建议降级结论置信度或回 Stage 2 重新研究\n' +
    '   - 不直接推翻结论（推翻是 Stage 2 的职责），但必须显式标注存疑而非加限定词掩盖\n' +
    '   - 此修补类型为可选触发：仅当 DA 确实发现致命逻辑缺陷时启用，非每次修补都执行\n\n' +
    '## 致命缺陷升级机制（新增）\n\n' +
    '修补过程中若发现以下情况，必须停止修补并升级回 Stage 2（不装饰化）：\n' +
    '1. DA 未捕获的致命逻辑缺陷（修补时新发现）\n' +
    '2. 核心结论的关键证据全部失效（非个别引用问题）\n' +
    '3. 框架假设被证伪（Stage 1 假设错误）\n\n' +
    '升级方式：patcher 不完成修补，写入 patch-log 标注 "ESCALATE_TO_STAGE2" + 升级原因\n' +
    '  + 发现的致命缺陷详情，返回 { status: \'ESCALATE\', reason: \'...\' }\n' +
    '  由上层 Stage 3c 主流程处理升级请求。\n\n' +
    '## 修补约束\n\n' +
    '1. **不重写全篇**: 只修改问题区域，保持报告原有结构和风格\n' +
    '2. **保留非门控相关内容**: 不修改与 gate_failures 无关的内容\n' +
    '3. **引用格式规范**: 所有引用必须使用 [Sn] 格式 (n 是 source 编号)\n' +
    '4. **Appendix D 完整性**: 修补后确保 Appendix D 包含所有引用的结构化信息\n' +
    '5. **置信度标注**: 修补后报告末尾标注置信度 moderate (CONDITIONAL 修补后上限)\n' +
    '6. **gate 发现问题标注**: 在报告开头或结尾显式标注 gate 发现 (如 "质量门控: CONDITIONAL — cite_total_pairs=15，低于 20 阈值，已修补")\n' +
    '7. **不引入新错误**: 修补一个问题时不要破坏其他正确的内容\n' +
    '8. **反证非装饰化**: 修补不可用加限定词/备注方式掩盖结论缺陷。若结论本身有问题，必须走挑战路径或升级机制，不可"在框架内加注"\n' +
    '9. **修补边界**: 修补是质量门控后的精修，非重新研究。全面挑战结论走升级机制，不自行重做\n\n' +
    '## 产出要求\n\n' +
    '1. **修补报告**: 用 Write 写入 ' + opts.patchedReportPath + ' (修补后的完整报告)\n' +
    '2. **修补日志**: 用 Write 写入 ' + opts.patchLogPath + '，格式:\n' +
    '   ```json\n' +
    '   {\n' +
    '     "patches": [\n' +
    '       {\n' +
    '         "id": 1,\n' +
    '         "location": "报告第 3 节第 2 段",\n' +
    '         "original": "原文本片段",\n' +
    '         "modified": "修改后文本片段",\n' +
    '         "reason": "cite-check 发现引用不支持该主张，补强引用 [S5]",\n' +
    '         "source": "cite-check-report.json #pair-5"\n' +
    '       }\n' +
    '     ],\n' +
    '     "gateStatus": "CONDITIONAL",\n' +
    '     "round": ' + opts.currentRound + ',\n' +
    '     "runId": "' + opts.runId + '"\n' +
    '   }\n' +
    '   ```\n\n' +
    '3. 注意: 不要修改原 final-report.md，只写入 patched-report.md\n\n' +
    '## 步骤\n' +
    '1. 用 Read 读取 ' + opts.currentReportPath + ' (当前轮次的输入报告)\n' +
    '2. 用 Read 读取 cite-check-report.json, lint-report.json, independence-report.json (理解具体失败细节)\n' +
    '3. 用 Read 读取 reviewer 报告 (rw-qr1.md, rw-da.md, rw-premortem.md) 作为修补参考\n' +
    '4. 对每个 gate_failures 中的问题，执行 surgical Edit\n' +
    '5. 用 Write 写入 ' + opts.patchedReportPath + ' (修补后的完整报告)\n' +
    '6. 用 Write 写入 ' + opts.patchLogPath + ' (修补日志)\n' +
    '7. 返回结构化结果: 修补摘要 + 修补数量 + 已处理/未处理的 gate_failures\n\n' +
    '## 约束\n' +
    '- 禁止重写全文，只做 surgical Edit\n' +
    '- 禁止修改与 gate_failures 无关的内容\n' +
    '- 禁止引入新的引用错误\n' +
    '- 修补后置信度上限为 moderate\n' +
    '- 必须用 Write 写入文件（不要用 Bash 写文件）'
}

// buildQaRerunPrompt -- Phase 3 重跑质量门控 prompt
function buildQaRerunPrompt(opts) {
  return '你是 OPC Stage 3c 质量门控重跑器。修补完成后重跑 quality-gate.py 验证修补效果。\n\n' +
    '## 步骤\n\n' +
    '1. 用 Bash 执行 quality-gate.py:\n' +
    '   Bash: python3 /home/Projecrt/opc-deepresearch/quality-gate.py ' +
    '--report ' + opts.patchedReportPath + ' ' +
    '--sources ' + opts.sourcesDir + ' ' +
    '--research-plan ' + opts.researchPlanPath + ' ' +
    '--output ' + opts.qaOutputDir + ' ' +
    '--fail-on FAIL\n\n' +
    '2. 用 Bash 读取新生成的 quality-gate-summary.json:\n' +
    '   Bash: cat ' + opts.qaOutputDir + '/quality-gate-summary.json\n\n' +
    '3. 从 JSON 中提取字段 (注意 JSON 字段名是 snake_case):\n' +
    '   - gateStatus: gate_status\n' +
    '   - compositeScore: composite_score\n' +
    '   - grade: grade\n' +
    '   - gateFailures: gate_failures\n\n' +
    '4. 对比修补前后的变化:\n' +
    '   - 修补前 gate_status: ' + opts.previousGateStatus + '\n' +
    '   - 修补前 gate_failures: ' + JSON.stringify(opts.previousGateFailures) + '\n' +
    '   - 修补后 gate_status: 从步骤 2 提取\n' +
    '   - 修补后 gate_failures: 从步骤 2 提取\n\n' +
    '5. 返回结构化结果: 新 gateStatus + 变化对比摘要\n\n' +
    '## 约束\n' +
    '- 不修改任何文件\n' +
    '- 不添加额外分析\n' +
    '- 如果 quality-gate.py 执行失败 (exit code != 0)，记录错误但不中断\n' +
    '- exit code 非 0 时，gate_status 根据 quality-gate-summary.json 内容判定'
}

// ===== main =====
async function main() {
  // ===== 1. 解析 args + 初始化 =====
  if (typeof args === 'string') { args = JSON.parse(args) }
  var FINAL_REPORT_PATH = args.finalReportPath || args.final_report_path
  var QUALITY_GATE_SUMMARY_PATH = args.qualityGateSummaryPath || args.quality_gate_summary_path
  var SOURCES_DIR = args.sourcesDir || args.sources_dir
  var RESEARCH_PLAN_PATH = args.researchPlanPath || args.research_plan_path
  var RW_REPORTS_DIR = args.rwReportsDir || args.rw_reports_dir
  var RUN_ID = args.runId || args.run_id || 'opc-dr-0'
  var MAX_PATCH_ROUNDS = args.maxPatchRounds || args.max_patch_rounds || 2

  var ARTIFACTS_DIR = '/tmp/shared/opc-deepresearch/' + RUN_ID
  var PATCHED_REPORT_PATH = ARTIFACTS_DIR + '/patched-report.md'
  var PATCH_LOG_PATH = ARTIFACTS_DIR + '/patch-log.json'
  var QA_OUTPUT_DIR = ARTIFACTS_DIR + '/qa-output-patch'

  log('========== OPC Stage 3c 修补 DAG 开始 ==========')
  log('Run ID: ' + RUN_ID)
  log('Final Report: ' + FINAL_REPORT_PATH)
  log('Quality Gate Summary: ' + QUALITY_GATE_SUMMARY_PATH)
  log('Sources Dir: ' + SOURCES_DIR)
  log('Max Patch Rounds: ' + MAX_PATCH_ROUNDS)

  saveCheckpoint('phase1-start', { runId: RUN_ID })

  // ===== 2. Phase 1: 门控判定 =====
  log('Phase 1: 门控判定...')
  var gateStatusResult = await agent(
    buildGateStatusReaderPrompt(QUALITY_GATE_SUMMARY_PATH),
    { model: 'haiku', effort: 'low', schema: GATE_STATUS_SCHEMA }
  )

  var gateStatus = gateStatusResult.gateStatus
  var gateFailures = gateStatusResult.gateFailures || []
  var compositeScore = gateStatusResult.compositeScore
  var grade = gateStatusResult.grade

  log('Gate Status: ' + gateStatus)
  log('Gate Failures: ' + JSON.stringify(gateFailures))
  log('Composite Score: ' + compositeScore + ' (' + grade + ')')

  saveCheckpoint('phase1-gate-status', {
    gateStatus: gateStatus,
    gateFailures: gateFailures,
    compositeScore: compositeScore,
    grade: grade
  })

  // ===== 3. 分支路由 =====

  // --- PASS 分支 ---
  if (gateStatus === 'PASS') {
    log('Phase PASS: 直接交付，无需修补')
    var passResult = await agent(
      buildPassBranchPrompt(FINAL_REPORT_PATH, PATCHED_REPORT_PATH, PATCH_LOG_PATH, RW_REPORTS_DIR, RUN_ID),
      { model: 'haiku', effort: 'low', schema: PASS_BRANCH_SCHEMA }
    )
    log('Stage 3c: PASS 分支完成')
    saveCheckpoint('phase-pass-complete', {
      branch: 'PASS',
      confidenceLevel: passResult.confidenceLevel || 'high',
      criticalUnresolved: passResult.criticalUnresolved || 0,
      highUnresolved: passResult.highUnresolved || 0
    })
    log('========== OPC Stage 3c 修补 DAG 完成 (PASS) ==========')
    return {
      status: 'DONE',
      patchedReportPath: PATCHED_REPORT_PATH,
      patchLogPath: PATCH_LOG_PATH,
      finalGateStatus: 'PASS',
      confidenceLevel: passResult.confidenceLevel || 'high',
      patchRoundsUsed: 0,
      qualityGateSummaryPath: QUALITY_GATE_SUMMARY_PATH,
      gateFailures: gateFailures,
      compositeScore: compositeScore,
      grade: grade,
      message: '质量门控 PASS，无需修补。'
    }
  }

  // --- FAIL 分支 ---
  if (gateStatus === 'FAIL') {
    log('Phase FAIL: 不修补，返回 NEEDS_STAGE2_REBUILD')
    log('Gate failures: ' + JSON.stringify(gateFailures))
    saveCheckpoint('phase-fail-complete', {
      branch: 'FAIL',
      gateFailures: gateFailures,
      compositeScore: compositeScore,
      grade: grade
    })
    log('========== OPC Stage 3c 修补 DAG 完成 (FAIL → NEEDS_STAGE2_REBUILD) ==========')
    return {
      status: 'NEEDS_STAGE2_REBUILD',
      patchedReportPath: null,
      patchLogPath: null,
      finalGateStatus: 'FAIL',
      confidenceLevel: 'low',
      patchRoundsUsed: 0,
      qualityGateSummaryPath: QUALITY_GATE_SUMMARY_PATH,
      gateFailures: gateFailures,
      compositeScore: compositeScore,
      grade: grade,
      message: '门控状态 FAIL，根本性问题（grade=' + grade + '），修补无意义。请回 Stage 2 重建或重跑 RW 并修正引用格式。'
    }
  }

  // --- CONDITIONAL 分支 ---
  // gateStatus === 'CONDITIONAL'
  log('Phase CONDITIONAL: 条件修补开始')

  var currentReportPath = FINAL_REPORT_PATH
  var currentRound = 0
  var currentGateStatus = 'CONDITIONAL'
  var currentGateFailures = gateFailures
  var allPatches = []
  var finalConfidence = 'moderate'

  // 修补循环
  while (currentRound < MAX_PATCH_ROUNDS && currentGateStatus === 'CONDITIONAL') {
    currentRound++
    log('修补循环: 第 ' + currentRound + '/' + MAX_PATCH_ROUNDS + ' 轮')

    saveCheckpoint('phase2-patch-round-' + currentRound + '-start', {
      round: currentRound,
      currentGateStatus: currentGateStatus,
      currentGateFailures: currentGateFailures
    })

    // Phase 2: sonnet 修补
    var patcherResult = await agent(
      buildPatcherPrompt({
        currentReportPath: currentReportPath,
        gateFailures: currentGateFailures,
        qaOutputDir: QA_OUTPUT_DIR,
        rwReportsDir: RW_REPORTS_DIR,
        sourcesDir: SOURCES_DIR,
        patchedReportPath: PATCHED_REPORT_PATH,
        patchLogPath: PATCH_LOG_PATH,
        currentRound: currentRound,
        maxPatchRounds: MAX_PATCH_ROUNDS,
        runId: RUN_ID
      }),
      { model: 'sonnet', effort: 'high', schema: PATCHER_RESULT_SCHEMA }
    )

    if (patcherResult.status === 'ESCALATE') {
      log('第 ' + currentRound + ' 轮修补发现致命缺陷，升级回 Stage 2: ' + (patcherResult.reason || '未说明'))
      saveCheckpoint('phase2-patch-round-' + currentRound + '-escalate', {
        round: currentRound,
        reason: patcherResult.reason || '致命缺陷升级',
        patcherStatus: 'ESCALATE'
      })
      log('========== OPC Stage 3c 修补 DAG 完成 (致命缺陷升级) ==========')
      return {
        status: 'NEEDS_STAGE2_REBUILD',
        patchedReportPath: PATCHED_REPORT_PATH,
        patchLogPath: PATCH_LOG_PATH,
        finalGateStatus: 'FAIL',
        confidenceLevel: 'low',
        patchRoundsUsed: currentRound,
        qualityGateSummaryPath: QA_OUTPUT_DIR + '/quality-gate-summary.json',
        gateFailures: currentGateFailures,
        allPatches: allPatches,
        message: '修补发现致命缺陷（' + (patcherResult.reason || '未说明') + '），升级回 Stage 2 重建。'
      }
    }

    if (patcherResult.status !== 'DONE' && patcherResult.status !== 'DONE_WITH_CONCERNS') {
      log('第 ' + currentRound + ' 轮修补失败，退出循环')
      saveCheckpoint('phase2-patch-round-' + currentRound + '-failed', {
        round: currentRound,
        patcherStatus: patcherResult.status
      })
      break
    }

    allPatches = allPatches.concat(patcherResult.patches || [])
    currentReportPath = PATCHED_REPORT_PATH  // 下轮修补输入为当前修补输出

    saveCheckpoint('phase2-patch-round-' + currentRound + '-patched', {
      round: currentRound,
      patchCount: patcherResult.patchCount || 0,
      gateFailuresAddressed: patcherResult.gateFailuresAddressed || [],
      gateFailuresUnresolved: patcherResult.gateFailuresUnresolved || []
    })

    // Phase 3: 重跑 quality-gate 验证
    var qaRerunResult = await agent(
      buildQaRerunPrompt({
        patchedReportPath: PATCHED_REPORT_PATH,
        sourcesDir: SOURCES_DIR,
        researchPlanPath: RESEARCH_PLAN_PATH,
        qaOutputDir: QA_OUTPUT_DIR,
        previousGateStatus: currentGateStatus,
        previousGateFailures: currentGateFailures
      }),
      { model: 'haiku', effort: 'low', schema: QA_RERUN_RESULT_SCHEMA }
    )

    currentGateStatus = qaRerunResult.gateStatus
    currentGateFailures = qaRerunResult.gateFailures || []

    log('第 ' + currentRound + ' 轮验证: gate_status=' + currentGateStatus + ', score=' + qaRerunResult.compositeScore)

    saveCheckpoint('phase3-qa-rerun-round-' + currentRound, {
      round: currentRound,
      newGateStatus: currentGateStatus,
      newCompositeScore: qaRerunResult.compositeScore,
      newGrade: qaRerunResult.grade,
      newGateFailures: currentGateFailures,
      summary: qaRerunResult.summary
    })

    if (currentGateStatus === 'PASS') {
      log('修补成功，gate_status=PASS')
      finalConfidence = 'moderate'  // CONDITIONAL 修补后上限 moderate
      break
    }
    if (currentGateStatus === 'FAIL') {
      log('修补后 gate_status=FAIL，修补无效')
      break
    }
    // CONDITIONAL → 继续循环
  }

  // 循环后判定
  if (currentGateStatus === 'FAIL') {
    log('修补 ' + currentRound + ' 轮后 gate_status=FAIL，返回 NEEDS_STAGE2_REBUILD')
    saveCheckpoint('phase-fail-after-patch', {
      currentRound: currentRound,
      finalGateStatus: 'FAIL',
      allPatches: allPatches
    })
    log('========== OPC Stage 3c 修补 DAG 完成 (修补后 FAIL) ==========')
    return {
      status: 'NEEDS_STAGE2_REBUILD',
      patchedReportPath: PATCHED_REPORT_PATH,
      patchLogPath: PATCH_LOG_PATH,
      finalGateStatus: 'FAIL',
      confidenceLevel: 'low',
      patchRoundsUsed: currentRound,
      qualityGateSummaryPath: QA_OUTPUT_DIR + '/quality-gate-summary.json',
      gateFailures: currentGateFailures,
      allPatches: allPatches,
      message: '修补 ' + currentRound + ' 轮后 gate_status=FAIL，修补无效。请回 Stage 2 重建。'
    }
  }

  if (currentGateStatus === 'CONDITIONAL' && currentRound >= MAX_PATCH_ROUNDS) {
    // 质量受限交付
    log('已修补 ' + currentRound + ' 轮，gate_status 仍为 CONDITIONAL，质量受限交付')
    var limitedPatchLog = {
      patches: allPatches,
      gateStatus: 'CONDITIONAL',
      message: '已修补 ' + currentRound + ' 轮，gate_status 仍为 CONDITIONAL，质量受限交付。未解决: ' + JSON.stringify(currentGateFailures),
      runId: RUN_ID
    }
    await agent(
      '用 Write 工具把以下 JSON 写入文件 ' + PATCH_LOG_PATH + '\n\n' + JSON.stringify(limitedPatchLog, null, 2) + '\n\n不要添加任何解释或 markdown 包裹',
      { model: 'haiku', effort: 'low' }
    )
    finalConfidence = 'moderate'
    saveCheckpoint('phase-quality-limited-delivery', {
      currentRound: currentRound,
      finalGateStatus: 'CONDITIONAL',
      unresolvedFailures: currentGateFailures
    })
  }

  // 修补成功 (CONDITIONAL → PASS 或 质量受限)
  log('========== OPC Stage 3c 修补 DAG 完成 ==========')
  log('修补轮次: ' + currentRound + '/' + MAX_PATCH_ROUNDS)
  log('最终 gate_status: ' + currentGateStatus)
  log('总修补数: ' + allPatches.length)

  saveCheckpoint('phase-conditional-complete', {
    currentRound: currentRound,
    finalGateStatus: currentGateStatus,
    totalPatches: allPatches.length,
    confidenceLevel: finalConfidence,
    gateFailuresResolved: (currentGateStatus === 'PASS')
  })

  return {
    status: 'DONE',
    patchedReportPath: PATCHED_REPORT_PATH,
    patchLogPath: PATCH_LOG_PATH,
    finalGateStatus: currentGateStatus,
    confidenceLevel: finalConfidence,
    patchRoundsUsed: currentRound,
    qualityGateSummaryPath: QA_OUTPUT_DIR + '/quality-gate-summary.json',
    gateFailures: currentGateFailures,
    allPatches: allPatches,
    gateFailuresResolved: (currentGateStatus === 'PASS'),
    message: currentGateStatus === 'PASS'
      ? '修补成功，质量门控 PASS。'
      : '修补 ' + currentRound + ' 轮后 gate_status=' + currentGateStatus + '，质量受限交付。'
  }
}

// 执行主流程
return main()
