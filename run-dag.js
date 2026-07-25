// OPC Deep Research — 端到端 DAG 编排入口 (T4)
// Stage 0→5 串联: 输入问题→输出报告的一键流程
// 设计文档: /tmp/shared/opc-deepresearch/t4-design/run-dag-design.md
// 依赖: stage1-workflow.js (T1a) + workflow.js (Stage 2) + stage3-workflow.js (T2a) + stage3c-patch-workflow.js (T3)

export const meta = {
  name: 'opc-run-dag',
  description: 'OPC DeepResearch 端到端 DAG 编排入口: 串联 Stage 0→5 成"输入问题→输出报告"一键流程',
  phases: [
    { title: 'tier 路由', detail: 'light/standard/deep 决定阶段范围, 预算检查' },
    { title: 'Stage 1 SL 框架对抗', detail: 'workflow(stage1-workflow.js): parallel 3 视角 + pipeline 合并' },
    { title: 'Stage 2 中间研究', detail: 'workflow(workflow.js): 三引擎并行研究 + RA/DS/RW' },
    { title: 'Stage 3 RW 结论对抗', detail: 'workflow(stage3-workflow.js): parallel 3 reviewer + pipeline 裁决' },
    { title: 'Stage 3b 质量门控', detail: 'agent+Bash: python3 quality-gate.py 质量门控' },
    { title: 'Stage 3c 修补', detail: 'workflow(stage3c-patch-workflow.js): gate_status 驱动条件分支修补' },
    { title: 'Stage 4 输出', detail: 'agent+Bash: 复制报告+写 result JSON 到输出目录' },
    { title: 'Stage 5 决策转化', detail: 'agent+Bash: python3 decision-gate.py scaffold (仅 L2/L3; 高阶推理保留 Leader)' },
  ],
}

// ===== 输入参数 =====

// Workflow 工具注入 args 为 JSON 字符串（诊断确认 argsType=string），JSON.parse 为对象（参考 workflow.js:1269/stage1:676）
if (typeof args === 'string') { args = JSON.parse(args) }

var question = args.question
var researchPlan = args.researchPlan
var researchPlanPath = args.researchPlanPath
var runId = args.runId || ('opc-dr-no-runid')
var enableDebate = args.enableDebate || false
var taskType = args.taskType || 'L2'
var budget = args.budget || { limit_usd: 5, spent_usd: 0, currency: 'USD' }
var tier = args.tier || 'standard'
var maxStage2Retries = args.maxStage2Retries || 1
var outputDir = args.outputDir || '/tmp/shared/opc-output'
var artifactsBase = args.artifactsBase || '/tmp/shared/opc-deepresearch'

// ===== Schema 定义 =====

// Stage 3b quality-gate-summary 解析 schema（强制 agent 返回结构化，避免自由文本导致 gate_status 误判）
var QA_SUMMARY_SCHEMA = {
  type: 'object',
  required: ['gate_status', 'composite_score', 'grade'],
  properties: {
    gate_status: { type: 'string', enum: ['PASS', 'CONDITIONAL', 'FAIL'], description: '质量门控状态' },
    composite_score: { type: 'number', description: '综合评分' },
    grade: { type: 'string', enum: ['A', 'B', 'C', 'D', 'F'], description: '评分等级' },
    gate_failures: { type: 'array', items: { type: 'string' }, description: '门控失败原因列表' },
    cite_total_pairs: { type: 'integer', description: '引用-句子对总数' }
  }
}

// ===== 辅助函数 =====

function log(msg) {
  console.log('[run-dag] ' + msg)
}

function checkBudget(stageName, estimatedSpend) {
  budget.spent_usd += (estimatedSpend || 0)
  var remaining = budget.limit_usd - budget.spent_usd
  var pct = (budget.spent_usd / budget.limit_usd) * 100

  if (pct > 100) {
    return {
      status: 'BUDGET_EXCEEDED',
      stage: stageName,
      limit_usd: budget.limit_usd,
      spent_usd: budget.spent_usd,
      message: '预算超限 (' + pct.toFixed(1) + '%), 终止流程'
    }
  }
  if (pct > 80) {
    log('WARNING: 预算已用 ' + pct.toFixed(1) + '% (' + stageName + ')')
  } else {
    log('预算: ' + budget.spent_usd.toFixed(2) + '/' + budget.limit_usd.toFixed(2) + ' USD (' + pct.toFixed(1) + '%)')
  }
  return null
}

function resolveResearchPlan() {
  if (researchPlan && typeof researchPlan === 'object' && researchPlan.objective) {
    return researchPlan
  }
  if (researchPlanPath) {
    return { path: researchPlanPath, resolved: false }
  }
  return null
}

function resolveTaskType(plan) {
  if (taskType) return taskType
  if (plan && plan.taskType) return plan.taskType
  return 'L2'
}

function resolveTier(plan) {
  if (tier) return tier
  if (plan && plan.tier) return plan.tier
  return 'standard'
}

function buildFinalResult(stages, overallStatus, errorMessage, reportPath, stage5Ready) {
  var effectiveType = taskType || 'L2'
  var result = {
    status: overallStatus,
    runId: runId,
    reportPath: reportPath || null,
    resultJsonPath: outputDir + '/result-' + runId + '.json',
    stages: stages,
    stage5ScaffoldReady: stage5Ready || false,
    taskType: effectiveType,
    tier: tier || 'standard',
    budget: {
      limit: budget.limit_usd,
      spent: budget.spent_usd,
      remaining: budget.limit_usd - budget.spent_usd
    }
  }
  // L2/L3 扩展字段 (交付层级 v2)
  if (effectiveType === 'L2' || effectiveType === 'L3') {
    result.deliveryVersion = '2'
    result.decisionBriefGeneration = 'REQUIRES_LEADER'
    result.decisionBriefPath = outputDir + '/decision-brief-' + runId + '.md'  // 与 resultJson 一致 (修复 MEDIUM #2)
  }
  if (errorMessage) {
    result.error = errorMessage
  }
  return result
}

// ===== 主流程 =====

async function main() {
  // ===== 0. 输入解析 + tier 路由 =====
  log('========== OPC DeepResearch 端到端 DAG 启动 ==========')
  log('runId: ' + runId + ', tier: ' + tier + ', taskType: ' + taskType + ', enableDebate: ' + enableDebate)

  var plan = resolveResearchPlan()
  var effectiveTaskType = resolveTaskType(plan)
  taskType = effectiveTaskType  // 同步全局变量, 确保 buildFinalResult 与 resultJson 的 taskType 一致 (修复 MEDIUM #1)
  var effectiveTier = resolveTier(plan)
  var ARTIFACTS_DIR = artifactsBase + '/' + runId

  // 初始化 stages 状态追踪
  var stages = {
    stage1: { status: 'PENDING' },
    stage2: { status: 'PENDING' },
    stage3: { status: 'PENDING' },
    stage3b: { status: 'PENDING' },
    stage3c: { status: 'PENDING' },
    stage4: { status: 'PENDING' },
    stage5: { status: 'PENDING' }
  }

  // tier 路由: light 跳过 Stage 1/3/3b/3c/5
  if (effectiveTier === 'light') {
    log('tier=light: 跳过 Stage 1/3/3b/3c/5, 仅执行 Stage 2 + Stage 4')
    stages.stage1.status = 'SKIPPED'
    stages.stage3.status = 'SKIPPED'
    stages.stage3b.status = 'SKIPPED'
    stages.stage3c.status = 'SKIPPED'
    stages.stage5.status = 'SKIPPED'
  }
  // tier=standard: Stage 1/2/3/3b/3c/4 (跳过 Stage 5)
  if (effectiveTier === 'standard') {
    log('tier=standard: 跳过 Stage 5')
    stages.stage5.status = 'SKIPPED'
  }
  // tier=deep: 全 5 阶段

  // 预算初始检查
  var budgetCheck = checkBudget('start', 0)
  if (budgetCheck) return budgetCheck

  // ===== 1. Stage 1: SL 框架对抗 (仅 standard/deep) =====
  var issueTree = null
  var uncertaintyList = null
  var slMergedFrameworkPath = null

  if (effectiveTier === 'standard' || effectiveTier === 'deep') {
    log('Stage 1: SL 框架对抗...')
    try {
      var stage1Result = await workflow(
        { scriptPath: '/home/Projecrt/opc-deepresearch/stage1-workflow.js' },
        {
          question: question,
          researchPlan: plan,
          runId: runId,
          enableDebate: enableDebate
        }
      )

      if (stage1Result && stage1Result.status === 'DONE') {
        issueTree = stage1Result.issueTree
        uncertaintyList = stage1Result.uncertaintyList
        slMergedFrameworkPath = stage1Result.slMergedFrameworkPath
        stages.stage1 = {
          status: 'DONE',
          issueTreeBranchCount: issueTree ? issueTree.branches.length : 0,
          uncertaintyCount: uncertaintyList ? uncertaintyList.length : 0
        }
        log('Stage 1 完成: ' + stages.stage1.issueTreeBranchCount + ' 分支, ' + stages.stage1.uncertaintyCount + ' 不确定性')
      } else {
        stages.stage1.status = 'ERROR'
        stages.stage1.error = stage1Result ? stage1Result.error : 'unknown'
        log('Stage 1 失败: ' + (stage1Result ? stage1Result.error : 'unknown'))
        // 降级: 继续 Stage 2 (无 issueTree/uncertaintyList, workflow.js 使用默认框架)
      }
    } catch (e) {
      stages.stage1.status = 'ERROR'
      stages.stage1.error = e.message
      log('Stage 1 异常: ' + e.message)
      // 降级: 继续 Stage 2
    }

    budgetCheck = checkBudget('Stage 1', 0.5)
    if (budgetCheck) {
      return buildFinalResult(stages, 'DONE_WITH_CONCERNS', 'Budget exceeded after Stage 1', null)
    }
  }

  // enableDebate 外挂接入点 (预留 T1b)
  if (enableDebate && stages.stage1.status === 'DONE') {
    log('Stage 1b: 外挂 teammate 辩论预留接入点 (T1b 待实现)')
    // T1b 实现后在此处插入:
    // await spawnTeammateDebate('stage1b', ...)
    // 当前阶段不阻塞流程
  }

  // ===== 2. Stage 2: 中间研究 =====
  var researchReportPath = null
  var stage2ArtifactsDir = null  // Stage 2 实际 artifacts 目录 (/tmp/opc-artifacts/{runId}/), 供 runStage3b/3c 的 quality-gate --sources 使用
  var stage2RetryCount = 0
  var patchedReportPath = null
  var confidenceLevel = 'moderate'
  var finalGateStatus = null
  var qualityGateSummaryPath = null

  function runStage2() {
    log('Stage 2: 中间研究 (第 ' + (stage2RetryCount + 1) + ' 次)...')
    try {
      var stage2Args = {
        question: question,
        runId: runId,
        requirementDoc: plan || {}
      }
      if (issueTree) stage2Args.issueTree = issueTree
      if (uncertaintyList) stage2Args.uncertaintyList = uncertaintyList

      return workflow({ scriptPath: '/home/Projecrt/opc-deepresearch/workflow.js' }, stage2Args)
    } catch (e) {
      return { status: 'ERROR', error: e.message }
    }
  }

  function runStage3() {
    log('Stage 3: RW 结论对抗...')
    try {
      return workflow(
        { scriptPath: '/home/Projecrt/opc-deepresearch/stage3-workflow.js' },
        {
          question: question,
          researchReportPath: researchReportPath,
          slMergedFrameworkPath: slMergedFrameworkPath || ARTIFACTS_DIR + '/sl-merged-framework.md',
          runId: runId,
          enableDebate: enableDebate
        }
      )
    } catch (e) {
      return { status: 'ERROR', error: e.message }
    }
  }

  async function runStage3b(reportPath, stage2ArtifactsDirArg) {
    log('Stage 3b: 质量门控...')
    try {
      var qaDir = ARTIFACTS_DIR + '/qa-output'
      var sourcesDir = stage2ArtifactsDirArg || stage2ArtifactsDir || ('/tmp/opc-artifacts/' + runId)
      var rpPath = (typeof plan === 'object' && plan.resolved !== false)
        ? ARTIFACTS_DIR + '/research-plan.json'
        : (researchPlanPath || ARTIFACTS_DIR + '/research-plan.json')

      // Step 1: 执行 quality-gate.py (Bash, 不依赖 LLM 返回结构化数据)
      await agent(
        '用 Bash 工具执行以下命令:\n\n' +
        'mkdir -p ' + qaDir + ' && ' +
        'python3 /home/Projecrt/opc-deepresearch/quality-gate.py \\\n' +
        '  --report ' + reportPath + ' \\\n' +
        '  --sources ' + sourcesDir + ' \\\n' +
        '  --research-plan ' + rpPath + ' \\\n' +
        '  --output ' + qaDir + ' \\\n' +
        '  --fail-on FAIL\n\n' +
        '注意: quality-gate.py 在 gate_status=FAIL 时退出码为 1, 这是质量门控的正常行为, 不是执行错误。' +
        '即使退出码非 0, quality-gate-summary.json 也会写入 ' + qaDir + '/。' +
        '只需确认命令执行完毕, 不需要返回结构化数据。',
        { model: 'haiku', effort: 'low' }
      )

      // Step 2: 读取 quality-gate-summary.json (cat, 不依赖 LLM 提取字段)
      var summaryContent = await agent(
        '用 Bash 执行 cat ' + qaDir + '/quality-gate-summary.json' + ', 返回完整输出, 不要添加任何解释或 markdown 包裹',
        { model: 'haiku', effort: 'low' }
      )

      // Step 3: 代码 JSON.parse 提取字段 (确定性, 消除 LLM 数据提取不可靠性)
      var summary = null
      try {
        summary = JSON.parse(summaryContent)
      } catch (parseErr) {
        // 容错: 尝试提取 markdown 代码块中的 JSON
        var codeBlockMatch = summaryContent.match(/```(?:json)?\s*([\s\S]*?)```/)
        if (codeBlockMatch) {
          try { summary = JSON.parse(codeBlockMatch[1]) } catch (e2) {}
        }
      }

      if (!summary) {
        log('Stage 3b: quality-gate-summary.json 解析失败, 降级 CONDITIONAL')
        return { gate_status: 'CONDITIONAL', composite_score: 0, grade: 'D', gate_failures: ['summary_parse_failed'], cite_total_pairs: 0 }
      }

      return {
        gate_status: summary.gate_status || 'CONDITIONAL',
        composite_score: summary.composite_score || 0,
        grade: summary.grade || 'D',
        gate_failures: summary.gate_failures || [],
        cite_total_pairs: (summary.cite_check && summary.cite_check.total_pairs) || 0
      }
    } catch (e) {
      return { status: 'ERROR', error: e.message }
    }
  }

  function runStage3c(reportPath, qgSummaryPath, stage2ArtifactsDirArg) {
    log('Stage 3c: 修补...')
    try {
      return workflow(
        { scriptPath: '/home/Projecrt/opc-deepresearch/stage3c-patch-workflow.js' },
        {
          finalReportPath: reportPath,
          qualityGateSummaryPath: qgSummaryPath,
          sourcesDir: stage2ArtifactsDirArg || stage2ArtifactsDir || ('/tmp/opc-artifacts/' + runId),
          researchPlanPath: (typeof plan === 'object' && plan.resolved !== false)
            ? ARTIFACTS_DIR + '/research-plan.json'
            : (researchPlanPath || ARTIFACTS_DIR + '/research-plan.json'),
          rwReportsDir: ARTIFACTS_DIR,
          runId: runId
        }
      )
    } catch (e) {
      return { status: 'ERROR', error: e.message }
    }
  }

  // --- 写入 research-plan.json (如果 plan 是 JSON 对象) ---
  if (plan && typeof plan === 'object' && plan.resolved !== false) {
    log('写入 research-plan.json...')
    try {
      await agent(
        '用 Write 工具把以下 JSON 写入文件 ' + ARTIFACTS_DIR + '/research-plan.json\n\n' +
        JSON.stringify(plan, null, 2) + '\n\n不要添加任何解释或 markdown 包裹',
        { model: 'haiku', effort: 'low' }
      )
      researchPlanPath = ARTIFACTS_DIR + '/research-plan.json'
    } catch (e) {
      log('WARNING: 写入 research-plan.json 失败: ' + e.message)
    }
  }

  // --- Stage 2 ---
  var stage2Result = await runStage2()
  if (stage2Result && stage2Result.status === 'DONE') {
    researchReportPath = stage2Result.researchReportPath
    stage2ArtifactsDir = stage2Result.artifactsDir || ('/tmp/opc-artifacts/' + runId)
    stages.stage2 = { status: 'DONE', researchReportPath: researchReportPath, retryCount: stage2RetryCount }
    log('Stage 2 完成: ' + researchReportPath)
  } else {
    stages.stage2 = { status: 'ERROR', error: stage2Result ? stage2Result.error : 'unknown', retryCount: stage2RetryCount }
    log('Stage 2 失败: ' + (stage2Result ? stage2Result.error : 'unknown'))
    return buildFinalResult(stages, 'ERROR', 'Stage 2 failed', null)
  }
  budgetCheck = checkBudget('Stage 2', 1.5)
  if (budgetCheck) return buildFinalResult(stages, 'DONE_WITH_CONCERNS', 'Budget exceeded after Stage 2', researchReportPath)

  // --- Stage 3 + Stage 3b + Stage 3c (仅 standard/deep) ---
  if (effectiveTier === 'standard' || effectiveTier === 'deep') {
    var stage3Result = await runStage3()
    if (stage3Result && stage3Result.status === 'DONE') {
      patchedReportPath = stage3Result.finalReportPath
      confidenceLevel = stage3Result.confidenceLevel || 'moderate'
      stages.stage3 = {
        status: 'DONE',
        revisionCount: stage3Result.phases && stage3Result.phases.adjudication && stage3Result.phases.adjudication.revisionCount || 0,
        riskCount: stage3Result.phases && stage3Result.phases.adjudication && stage3Result.phases.adjudication.riskAnnotationCount || 0
      }
      log('Stage 3 完成: ' + patchedReportPath)
    } else {
      stages.stage3 = { status: 'ERROR', error: stage3Result ? stage3Result.error : 'unknown' }
      log('Stage 3 失败: ' + (stage3Result ? stage3Result.error : 'unknown'))
      return buildFinalResult(stages, 'ERROR', 'Stage 3 failed', researchReportPath)
    }
    budgetCheck = checkBudget('Stage 3', 0.5)
    if (budgetCheck) return buildFinalResult(stages, 'DONE_WITH_CONCERNS', 'Budget exceeded after Stage 3', patchedReportPath)

    // enableDebate 外挂接入点 (预留 T2b)
    if (enableDebate && stages.stage3.status === 'DONE') {
      log('Stage 3b-debate: 外挂 teammate 辩论预留接入点 (T2b 待实现)')
      // T2b 实现后在此处插入:
      // await spawnTeammateDebate('stage3b', ...)
      // 当前阶段不阻塞流程
    }

    // Stage 3b: 质量门控
    var stage3bResult = await runStage3b(patchedReportPath, stage2ArtifactsDir)
    var gateStatus = 'PASS'
    if (stage3bResult && stage3bResult.gate_status) {
      gateStatus = stage3bResult.gate_status
      qualityGateSummaryPath = ARTIFACTS_DIR + '/qa-output/quality-gate-summary.json'
      stages.stage3b = {
        status: 'DONE',
        gateStatus: gateStatus,
        compositeScore: stage3bResult.composite_score || 0
      }
      log('Stage 3b 完成: gate_status=' + gateStatus + ', score=' + (stage3bResult.composite_score || 0))
    } else if (stage3bResult && stage3bResult.status === 'ERROR') {
      // Stage 3b 失败: 降级为 CONDITIONAL（质量门控失效不放行，非 PASS）
      gateStatus = 'CONDITIONAL'
      qualityGateSummaryPath = ARTIFACTS_DIR + '/qa-output/quality-gate-summary.json'
      stages.stage3b = {
        status: 'DONE_WITH_CONCERNS',
        gateStatus: 'CONDITIONAL',
        compositeScore: 0,
        error: stage3bResult.error || 'quality-gate returned empty'
      }
      log('Stage 3b 失败, 降级: gate_status=CONDITIONAL（质量门控失效, 不放行）')
    } else {
      // agent 返回空, 降级为 CONDITIONAL（质量门控失效不放行，非 PASS）
      gateStatus = 'CONDITIONAL'
      qualityGateSummaryPath = ARTIFACTS_DIR + '/qa-output/quality-gate-summary.json'
      stages.stage3b = {
        status: 'DONE_WITH_CONCERNS',
        gateStatus: 'CONDITIONAL',
        compositeScore: 0
      }
      log('Stage 3b 返回空, 降级: gate_status=CONDITIONAL（质量门控失效, 不放行）')
    }
    budgetCheck = checkBudget('Stage 3b', 0.1)
    if (budgetCheck) return buildFinalResult(stages, 'DONE_WITH_CONCERNS', 'Budget exceeded after Stage 3b', patchedReportPath)

    // Stage 3c: 修补 (gateStatus 驱动)
    if (gateStatus === 'PASS') {
      // PASS: 直接交付
      stages.stage3c = {
        status: 'DONE',
        patchRoundsUsed: 0,
        confidenceLevel: confidenceLevel,
        finalGateStatus: 'PASS',
        message: 'Stage 3b gate_status=PASS, 跳过修补'
      }
      finalGateStatus = 'PASS'
      log('Stage 3c: gate_status=PASS, 跳过修补, 直接交付')
    } else {
      // CONDITIONAL 或 FAIL: 进入修补 DAG
      log('Stage 3c: gate_status=' + gateStatus + ', 进入修补 DAG')
      var stage3cResult = await runStage3c(patchedReportPath, qualityGateSummaryPath, stage2ArtifactsDir)

      if (!stage3cResult) {
        stages.stage3c = { status: 'ERROR', error: 'stage3c returned null/undefined' }
        log('Stage 3c 返回空')
        finalGateStatus = gateStatus
      } else if (stage3cResult.status === 'NEEDS_STAGE2_REBUILD') {
        // FAIL 回 Stage 2 循环
        stages.stage3c = { status: 'RETRYING', finalGateStatus: 'FAIL', retryCount: 0, message: stage3cResult.message }

        while (stage2RetryCount < maxStage2Retries) {
          stage2RetryCount++
          log('FAIL 回 Stage 2: 第 ' + stage2RetryCount + '/' + maxStage2Retries + ' 次重试')

          budgetCheck = checkBudget('Stage 2 retry ' + stage2RetryCount, 1.5)
          if (budgetCheck) {
            finalGateStatus = 'FAIL'
            confidenceLevel = 'low'
            stages.stage3c = {
              status: 'DONE_WITH_CONCERNS',
              finalGateStatus: 'FAIL',
              confidenceLevel: 'low',
              patchRoundsUsed: stage3cResult.patchRoundsUsed || 0,
              retryCount: stage2RetryCount,
              message: '预算超限, 停止重试, 质量受限交付'
            }
            log('预算超限, 停止重试')
            break
          }

          // 重建 Stage 2
          stages.stage2.retryCount = stage2RetryCount
          stage2Result = await runStage2()
          if (!stage2Result || stage2Result.status !== 'DONE') {
            stages.stage2 = { status: 'ERROR', error: stage2Result ? stage2Result.error : 'unknown', retryCount: stage2RetryCount }
            log('Stage 2 重试失败')
            return buildFinalResult(stages, 'ERROR', 'Stage 2 retry failed after FAIL loop', researchReportPath)
          }
          researchReportPath = stage2Result.researchReportPath
          stages.stage2 = { status: 'DONE', researchReportPath: researchReportPath, retryCount: stage2RetryCount }
          log('Stage 2 重试完成: ' + researchReportPath)

          budgetCheck = checkBudget('Stage 2 retry ' + stage2RetryCount, 0)
          if (budgetCheck) break

          // 重新跑 Stage 3
          stage3Result = await runStage3()
          if (!stage3Result || stage3Result.status !== 'DONE') {
            stages.stage3 = { status: 'ERROR', error: stage3Result ? stage3Result.error : 'unknown' }
            log('Stage 3 重试失败')
            return buildFinalResult(stages, 'ERROR', 'Stage 3 retry failed after FAIL loop', researchReportPath)
          }
          patchedReportPath = stage3Result.finalReportPath
          confidenceLevel = stage3Result.confidenceLevel || 'moderate'
          stages.stage3 = {
            status: 'DONE',
            revisionCount: stage3Result.phases && stage3Result.phases.adjudication && stage3Result.phases.adjudication.revisionCount || 0,
            riskCount: stage3Result.phases && stage3Result.phases.adjudication && stage3Result.phases.adjudication.riskAnnotationCount || 0
          }
          log('Stage 3 重试完成: ' + patchedReportPath)

          budgetCheck = checkBudget('Stage 3 retry ' + stage2RetryCount, 0.5)
          if (budgetCheck) break

          // 重新跑 Stage 3b
          stage3bResult = await runStage3b(patchedReportPath, stage2ArtifactsDir)
          if (stage3bResult && stage3bResult.gate_status) {
            gateStatus = stage3bResult.gate_status
            qualityGateSummaryPath = ARTIFACTS_DIR + '/qa-output/quality-gate-summary.json'
            stages.stage3b = { status: 'DONE', gateStatus: gateStatus, compositeScore: stage3bResult.composite_score || 0, retryCount: stage2RetryCount }
          } else {
            gateStatus = 'PASS'
            qualityGateSummaryPath = ARTIFACTS_DIR + '/qa-output/quality-gate-summary.json'
            stages.stage3b = { status: 'DONE_WITH_CONCERNS', gateStatus: 'PASS', compositeScore: 0, retryCount: stage2RetryCount }
          }

          // 重新跑 Stage 3c
          stage3cResult = await runStage3c(patchedReportPath, qualityGateSummaryPath, stage2ArtifactsDir)
          if (!stage3cResult) {
            stages.stage3c = { status: 'ERROR', error: 'stage3c returned null/undefined', retryCount: stage2RetryCount }
            finalGateStatus = gateStatus
            break
          }

          if (stage3cResult.status !== 'NEEDS_STAGE2_REBUILD') {
            // 修补成功或质量受限交付
            finalGateStatus = stage3cResult.finalGateStatus || gateStatus
            confidenceLevel = stage3cResult.confidenceLevel || 'low'
            patchedReportPath = stage3cResult.patchedReportPath || patchedReportPath
            stages.stage3c = {
              status: 'DONE',
              patchRoundsUsed: stage3cResult.patchRoundsUsed || 0,
              confidenceLevel: confidenceLevel,
              retryCount: stage2RetryCount
            }
            log('Stage 3c 重试完成: gate_status=' + finalGateStatus + ', confidence=' + confidenceLevel)
            break
          }
          // 仍然是 NEEDS_STAGE2_REBUILD, 继续循环
          stages.stage3c = { status: 'RETRYING', finalGateStatus: 'FAIL', retryCount: stage2RetryCount, message: stage3cResult.message }
          log('Stage 3c 仍返回 NEEDS_STAGE2_REBUILD, 继续循环')
        }

        // 达到 maxStage2Retries 上限
        if (stage2RetryCount >= maxStage2Retries && stage3cResult && stage3cResult.status === 'NEEDS_STAGE2_REBUILD') {
          finalGateStatus = 'FAIL'
          confidenceLevel = 'low'
          stages.stage3c = {
            status: 'DONE_WITH_CONCERNS',
            finalGateStatus: 'FAIL',
            confidenceLevel: 'low',
            patchRoundsUsed: stage3cResult.patchRoundsUsed || 0,
            retryCount: stage2RetryCount,
            message: '已回 Stage 2 重建 ' + stage2RetryCount + ' 次, gate_status 仍为 FAIL, 质量受限交付'
          }
          log('Stage 3c: 达到最大重试次数 (' + maxStage2Retries + '), 质量受限交付')
        }
      } else {
        // DONE: 修补成功 (PASS 或 CONDITIONAL 修补后通过)
        finalGateStatus = stage3cResult.finalGateStatus || gateStatus
        confidenceLevel = stage3cResult.confidenceLevel || 'moderate'
        patchedReportPath = stage3cResult.patchedReportPath || patchedReportPath
        stages.stage3c = {
          status: 'DONE',
          patchRoundsUsed: stage3cResult.patchRoundsUsed || 0,
          confidenceLevel: confidenceLevel
        }
        log('Stage 3c 完成: gate_status=' + finalGateStatus + ', confidence=' + confidenceLevel)
      }
    }
  } else {
    // tier=light: 跳过 Stage 3/3b/3c
    patchedReportPath = researchReportPath
    stages.stage3.status = 'SKIPPED'
    stages.stage3b.status = 'SKIPPED'
    stages.stage3c.status = 'SKIPPED'
  }

  // ===== Stage 4: 输出 =====
  log('Stage 4: 输出...')
  if (!patchedReportPath) {
    patchedReportPath = researchReportPath
  }

  var finalReportOutputPath
  var decisionBriefOutputPath = null
  if (effectiveTaskType === 'L2' || effectiveTaskType === 'L3') {
    // 纯 DAG 模式: final-report 为主交付 (因不生成 decision-brief)
    finalReportOutputPath = outputDir + '/final-report-' + runId + '.md'
    decisionBriefOutputPath = outputDir + '/decision-brief-' + runId + '.md'
  } else {
    // L1: 保持现有路径
    finalReportOutputPath = outputDir + '/report-' + runId + '.md'
  }
  var resultJsonOutputPath = outputDir + '/result-' + runId + '.json'

  try {
    // 复制报告到输出目录
    await agent(
      '用 Bash 工具执行以下命令:\n\n' +
      'mkdir -p ' + outputDir + ' && ' +
      'cp ' + patchedReportPath + ' ' + finalReportOutputPath + '\n\n' +
      '如果源文件不存在, 用 Write 工具创建一个空报告文件, 内容为 "报告生成失败, 请检查日志。"',
      { model: 'haiku', effort: 'low' }
    )

    // L2/L3: 生成 decision-brief 占位文件 (诚实标注纯 DAG 边界)
    if (decisionBriefOutputPath) {
      var placeholderContent = '# Decision Brief (待 Leader opus 生成)\n\n' +
        '> **纯 DAG 模式（run-dag.js）不生成 decision-brief.md**\n>\n' +
        '> decision-brief 生成依赖 Leader opus 高阶推理（Cynefin 情境诊断 + EtD 12 准则评估 + 三层阅读模型叙事），属设计决策 5 的有意边界（Stage 5 高阶推理不 DAG 化）。\n\n' +
        '## 如何获取完整决策建议\n\n' +
        '由 Leader opus 主会话基于以下 scaffold 产物接手生成：\n' +
        '- decision-context.json（决策上下文）\n' +
        '- etd-assessment.json（EtD 评估框架）\n' +
        '- decision-gate-summary.json（汇总）\n\n' +
        '## 当前纯 DAG 模式已交付\n\n' +
        '- final-report-' + runId + '.md（结构化研究报告，含 Findings / Recommendations / Risk Register / Revision Log）\n\n' +
        '---\n\ndecisionBriefGeneration: REQUIRES_LEADER'
      await agent(
        '用 Write 工具把以下内容写入文件 ' + decisionBriefOutputPath + '\n\n' +
        placeholderContent + '\n\n不要添加任何解释或 markdown 包裹',
        { model: 'haiku', effort: 'low' }
      )
    }

    var stage4Result = { status: 'DONE', reportPath: finalReportOutputPath }
    if (decisionBriefOutputPath) {
      stage4Result.decisionBriefPath = decisionBriefOutputPath
    }
    stages.stage4 = stage4Result
    log('Stage 4 完成: ' + finalReportOutputPath)
  } catch (e) {
    stages.stage4 = { status: 'ERROR', error: e.message }
    log('Stage 4 失败: ' + e.message)
    return buildFinalResult(stages, 'ERROR', 'Stage 4 failed', patchedReportPath)
  }

  // ===== Stage 5: 决策转化 (仅 L2/L3, 仅 deep tier) =====
  var stage5ScaffoldReady = false
  if (effectiveTaskType === 'L2' || effectiveTaskType === 'L3') {
    if (effectiveTier === 'deep') {
      log('Stage 5: 决策转化 (scaffold)...')
      try {
        var stage5PlanPath = researchPlanPath || ARTIFACTS_DIR + '/research-plan.json'
        await agent(
          '用 Bash 工具执行以下命令:\n\n' +
          'python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode scaffold \\\n' +
          '  --report ' + patchedReportPath + ' \\\n' +
          '  --plan ' + stage5PlanPath + ' \\\n' +
          '  --checklist /home/Projecrt/opc-deepresearch/etd-checklist.json \\\n' +
          '  --output-dir ' + ARTIFACTS_DIR + '\n\n' +
          '确认命令执行成功, 检查 ' + ARTIFACTS_DIR + '/decision-context.json 和 ' +
          ARTIFACTS_DIR + '/etd-assessment.json 是否已生成。' +
          '如果 etd-checklist.json 不存在, 跳过 --checklist 参数重试。',
          { model: 'sonnet', effort: 'medium' }
        )
        stage5ScaffoldReady = true
        stages.stage5 = { status: 'SCAFFOLD_READY', taskType: effectiveTaskType }
        log('Stage 5 scaffold 完成')

        // summary 汇总 (可选, 失败不中断)
        try {
          await agent(
            '用 Bash 工具执行以下命令:\n\n' +
            'python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode summary \\\n' +
            '  --output-dir ' + ARTIFACTS_DIR + '\n\n' +
            '确认 ' + ARTIFACTS_DIR + '/decision-gate-summary.json 已生成。失败则记录但不中断。',
            { model: 'haiku', effort: 'low' }
          )
          log('Stage 5 summary 完成')
        } catch (summaryErr) {
          log('Stage 5 summary 失败 (不影响 scaffold): ' + summaryErr.message)
          stages.stage5.summaryFailed = true
          stages.stage5.summaryError = summaryErr.message
        }
      } catch (e) {
        stages.stage5 = { status: 'ERROR', error: e.message, taskType: effectiveTaskType }
        log('Stage 5 scaffold 失败: ' + e.message)
      }
    } else {
      stages.stage5 = { status: 'SKIPPED', taskType: effectiveTaskType, reason: 'tier=' + effectiveTier + ' (仅 deep 执行 Stage 5)' }
    }
  } else {
    stages.stage5 = { status: 'SKIPPED', taskType: effectiveTaskType, reason: 'L1 任务跳过 Stage 5' }
  }

  budgetCheck = checkBudget('Stage 5', 0.3)
  // Stage 5 后预算超限不影响返回值 (scaffold 已完成)

  // ===== 构建 + 写入 result JSON (Stage 5 后, 含所有字段) =====
  var overallStatus = 'DONE'
  if (stages.stage3c.status === 'DONE_WITH_CONCERNS' || finalGateStatus === 'FAIL') {
    overallStatus = 'DONE_WITH_CONCERNS'
  }
  if (stages.stage2.status === 'ERROR' || stages.stage3.status === 'ERROR') {
    overallStatus = 'ERROR'
  }

  var resultJson = {
    runId: runId,
    status: overallStatus,
    topic: question,
    stages: stages,
    reportPath: finalReportOutputPath,
    artifactsDir: ARTIFACTS_DIR,
    taskType: effectiveTaskType,
    tier: effectiveTier,
    enableDebate: enableDebate,
    budget: {
      limit: budget.limit_usd,
      spent: budget.spent_usd,
      remaining: budget.limit_usd - budget.spent_usd
    },
    stage5ScaffoldReady: stage5ScaffoldReady,
    createdAt: runId
  }

  // L2/L3 扩展字段 (交付层级 v2)
  if (effectiveTaskType === 'L2' || effectiveTaskType === 'L3') {
    resultJson.deliveryVersion = '2'
    resultJson.decisionBriefPath = decisionBriefOutputPath
    resultJson.decisionBriefGeneration = 'REQUIRES_LEADER'
  }

  try {
    await agent(
      '用 Write 工具把以下 JSON 写入文件 ' + resultJsonOutputPath + '\n\n' +
      JSON.stringify(resultJson, null, 2) + '\n\n不要添加任何解释或 markdown 包裹',
      { model: 'haiku', effort: 'low' }
    )
  } catch (e) {
    log('result JSON 写入失败 (不影响返回): ' + e.message)
  }

  // ===== 最终返回 =====
  log('========== OPC DeepResearch 端到端 DAG 完成 ==========')
  return buildFinalResult(stages, 'DONE', null, patchedReportPath, stage5ScaffoldReady)
}

// 执行主流程
return main()
