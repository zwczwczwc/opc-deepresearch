# OPC DeepResearch workflow.js Phase 1 实现 Spec

**日期**: 2026-07-16
**状态**: 待实现
**实现者**: code-implementer (haiku)
**审查者**: code-reviewer (sonnet)
**验收者**: Leader (opus)

---

## 一、背景（Why）

OPC DeepResearch 优化方案（用户已确认）核心：三段流程 + 置信度驱动并行。当前 workflow.js Stage 2.1 用 `callDeepResearchEnginesByDimension` 全局调用三引擎一次（task=CLIENT_QUESTION+硬编码后缀），所有 RA_BRANCH 共享同一组维度报告——丢失子课题粒度，且忽略 Issue Tree 中已标注的 parallelStrategy/suggestedEngine/researchQuery 字段（P1.2 已加）。

本 Spec 实现 P1.4-7：callEnginesPerSubtask 替代全局调用 + RA_BRANCH 收分支级报告 + 置信度加权 + 防梯度消失。

## 二、当前架构（实测，行号可能因编辑变化，用 grep 重新定位）

```
main() ~L1511
 ├─ L1128-1133: 全局变量 argsObj/CLIENT_QUESTION/REQUIREMENT_DOC/ISSUE_TREE/UNCERTAINTY_LIST
 ├─ L1138-1148: saveCheckpoint(phase,data) — 只 log 到 journal，不写 md 文件
 ├─ L1228-1234: injectUpstream(label,summary,keyFields,mdFilePath) — 已含 mdFilePath+"用 Read 工具读取"
 ├─ L1236-1378: buildPrompt(role,context,options)
 │   ├─ L1286-1312: RA_BRANCH case — 注入 dimensionReports（纯文本，全局三引擎）
 │   ├─ L1313-1331: RA_MERGE case — 注入 branchResults（含 mdFilePath，已防梯度消失）
 │   ├─ L1332-1344: DS case — 注入 research（含 mdFilePath，已防梯度消失）
 │   └─ L1345-1367: RW case — 注入 research+domain+dimensionReports
 ├─ L1389-1507: callDeepResearchEnginesByDimension(question) — 全局三引擎，task=question+硬编码后缀
 │   ├─ L1390: escapedQuery escape 逻辑
 │   ├─ L1397-1425: GPT Researcher（task+"技术方案 架构 技术栈 开源工具"）
 │   ├─ L1429-1457: STORM（task+"市场分析 竞品对比 市场格局 商业模式"）
 │   └─ L1461-1491: dzhng（query+"成本 ROI 风险 实施路径"，depth=2/breadth=2）
 ├─ L1586-1596: Stage 2.1 — callDeepResearchEnginesByDimension(CLIENT_QUESTION) → dimensionReports
 ├─ L1601-1617: Stage 2.2 — 并行 RA_BRANCH，所有分支传同一 dimensionReports（L1608）
 ├─ L1623-1630: Stage 2.3 — RA_MERGE
 ├─ L1636-1644: Stage 2.4 — DS
 ├─ L1649-1664: Stage 2.5 — RW（传 dimensionReports L1654）
 └─ L1671-1686: 返回值（含 dimensionReports L1681-1685）
```

**Issue Tree branch 字段**（P1.2 已加，teammate-debate-design.md L160-172）：
- `branchName` / `description`（自然语言）/ `researchQuery`（自然语言子课题，非关键词）
- `confidenceRequirement`(high/medium/low) / `factCheckability` / `importance`
- `suggestedEngine`(gpt-researcher/storm/dzhng) / `parallelStrategy`(single/cross-engine-2/all-three)

## 三、目标架构

```
main()
 ├─ Stage 2.1: callEnginesPerSubtask(branches, ctx, artifactsDir) → engineReportsByBranch[]
 │   └─ 每个 branch 按 parallelStrategy 派发引擎，task=branch.researchQuery+背景上下文
 │   └─ 每路引擎报告存独立 md 文件（haiku agent 执行脚本+Write），返回 {text,mdFilePath}
 ├─ Stage 2.2: 并行 RA_BRANCH，每个分支传 engineReportsByBranch[i]（含 mdFilePath，用 Read 读取）
 ├─ Stage 2.3-2.5: RA_MERGE/DS/RW（不变，已防梯度消失）
 └─ RW 移除 dimensionReports 注入（引擎报告已通过 RA_BRANCH→RA_MERGE 整合）
```

## 四、改动清单（9 项，按顺序实现）

### 改动 1：新增 escapeForBash 辅助函数

**位置**：callDeepResearchEnginesByDimension 函数前（~L1380 注释块前）

**代码**：
```javascript
/**
 * escapeForBash — 转义字符串用于 bash curl JSON payload
 * @param {string} s - 原始字符串
 * @returns {string} 转义后字符串
 */
function escapeForBash(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/'/g, "'\\''")
}
```

### 改动 2：新增 callGPTResearcher(task, mdFilePath)

**位置**：escapeForBash 后，callDeepResearchEnginesByDimension 前

**逻辑**：从 callDeepResearchEnginesByDimension L1397-1425 抽取，**去掉硬编码后缀**（task 直接用参数），haiku agent 执行脚本后用 Write 写 md 文件，返回 {text, mdFilePath}。

**代码**：
```javascript
/**
 * callGPTResearcher — 调用 GPT Researcher 引擎，报告存 md 文件
 * @param {string} task - 子课题描述（自然语言，含背景上下文）
 * @param {string} mdFilePath - 报告存储路径
 * @returns {Promise<{text: string, mdFilePath: string}>}
 */
async function callGPTResearcher(task, mdFilePath) {
  const escapedQuery = escapeForBash(task)
  const report = await agent(
    `# 任务：执行 bash 脚本获取 GPT Researcher 报告，写入指定 md 文件，返回报告文本

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
RESP=$(curl -s -X POST http://localhost:8001/report/ -H "Content-Type: application/json" -d '{"task":"${escapedQuery}","report_type":"research_report","report_source":"web","tone":"Objective","repo_name":"","branch_name":"","generate_in_background":true}')
RID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('research_id',''))" 2>/dev/null)
if [ -z "$RID" ]; then echo "[GPT Researcher] 提交失败: $RESP"; exit 0; fi
for i in $(seq 1 30); do
  sleep 30
  RAW=$(curl -s "http://localhost:8001/api/reports/$RID")
  STATUS=$(echo "$RAW" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status','unknown'))" 2>/dev/null)
  if [ "$STATUS" = "done" ]; then
    echo "$RAW" | python3 -c "import sys,json; print(json.load(sys.stdin).get('report',{}).get('report',''))" 2>/dev/null
    exit 0
  fi
  if [ "$STATUS" = "failed" ]; then echo "[GPT Researcher] 失败"; exit 0; fi
done
echo "[GPT Researcher] 超时"
\`\`\`

## 步骤
1. 执行上述脚本，获取 stdout（报告文本或超时/失败提示）
2. 用 Write 工具把 stdout 完整内容写入文件：${mdFilePath}
   - 文件内容格式：第一行写 \`# GPT Researcher 引擎报告\`，第二行空行，然后是脚本 stdout 完整内容
3. 返回 stdout 完整文本（就是报告内容），不要添加任何解释、不要修改脚本`,
    { label: 'DR-GPTResearcher', model: 'haiku', effort: 'xhigh' }
  )
  return { text: (typeof report === 'string' ? report : ''), mdFilePath: mdFilePath }
}
```

### 改动 3：新增 callSTORM(task, mdFilePath)

**逻辑**：从 L1429-1457 抽取，去掉硬编码后缀，参数名保持 `task`，model/max_tokens 保留。

**代码**：
```javascript
/**
 * callSTORM — 调用 STORM 引擎，报告存 md 文件
 * @param {string} task - 子课题描述
 * @param {string} mdFilePath - 报告存储路径
 * @returns {Promise<{text: string, mdFilePath: string}>}
 */
async function callSTORM(task, mdFilePath) {
  const escapedQuery = escapeForBash(task)
  const report = await agent(
    `# 任务：执行 bash 脚本获取 STORM 报告，写入指定 md 文件，返回报告文本

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
RESP=$(curl -s -X POST http://localhost:8004/report/ -H "Content-Type: application/json" -d '{"task":"${escapedQuery}","model":"deepseek-v4-pro","max_tokens":16384}')
RID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('research_id',''))" 2>/dev/null)
if [ -z "$RID" ]; then echo "[STORM] 提交失败: $RESP"; exit 0; fi
for i in $(seq 1 20); do
  sleep 30
  RAW=$(curl -s "http://localhost:8004/api/reports/$RID")
  STATUS=$(echo "$RAW" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status','unknown'))" 2>/dev/null)
  if [ "$STATUS" = "completed" ]; then
    echo "$RAW" | python3 -c "import sys,json; print(json.load(sys.stdin).get('report',''))" 2>/dev/null
    exit 0
  fi
  if [ "$STATUS" = "failed" ]; then echo "[STORM] 失败"; exit 0; fi
done
echo "[STORM] 超时"
\`\`\`

## 步骤
1. 执行上述脚本，获取 stdout
2. 用 Write 工具把 stdout 完整内容写入文件：${mdFilePath}
   - 文件内容格式：第一行写 \`# STORM 引擎报告\`，第二行空行，然后是脚本 stdout 完整内容
3. 返回 stdout 完整文本，不要添加任何解释`,
    { label: 'DR-STORM', model: 'haiku', effort: 'xhigh' }
  )
  return { text: (typeof report === 'string' ? report : ''), mdFilePath: mdFilePath }
}
```

### 改动 4：新增 callDzhng(task, mdFilePath)

**逻辑**：从 L1461-1491 抽取，去掉硬编码后缀，参数名保持 `query`，depth=2/breadth=2（Phase 1 不改参数，Phase 2 再调 3/4）。

**代码**：
```javascript
/**
 * callDzhng — 调用 dzhng 引擎，报告存 md 文件
 * @param {string} task - 子课题描述
 * @param {string} mdFilePath - 报告存储路径
 * @returns {Promise<{text: string, mdFilePath: string}>}
 */
async function callDzhng(task, mdFilePath) {
  const escapedQuery = escapeForBash(task)
  const report = await agent(
    `# 任务：执行 bash 脚本获取 dzhng 报告，写入指定 md 文件，返回报告文本

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
curl -s -X POST http://localhost:8003/api/research -H "Content-Type: application/json" -d '{"query":"${escapedQuery}","depth":2,"breadth":2}' --max-time 300 | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
    answer = d.get('answer', '')
    learnings = d.get('learnings', [])
    print('答案: ' + answer)
    if learnings:
        print()
        print('关键发现:')
        for l in learnings:
            print('- ' + l)
except Exception as e:
    print('[dzhng] 解析失败: ' + str(e))
"
\`\`\`

## 步骤
1. 执行上述脚本，获取 stdout
2. 用 Write 工具把 stdout 完整内容写入文件：${mdFilePath}
   - 文件内容格式：第一行写 \`# dzhng 引擎报告\`，第二行空行，然后是脚本 stdout 完整内容
3. 返回 stdout 完整文本，不要添加任何解释`,
    { label: 'DR-dzhng', model: 'haiku', effort: 'xhigh' }
  )
  return { text: (typeof report === 'string' ? report : ''), mdFilePath: mdFilePath }
}
```

### 改动 5：新增 callEnginesForBranch + callEnginesPerSubtask

**位置**：callDzhng 后，callDeepResearchEnginesByDimension 前

**代码**：
```javascript
/**
 * callEnginesForBranch — 对单个子课题按 parallelStrategy 派发引擎
 * @param {object} branch - Issue Tree 分支（含 researchQuery/parallelStrategy/suggestedEngine）
 * @param {number} i - 分支索引
 * @param {string} background - 背景上下文
 * @param {string} objective - 目标上下文
 * @param {string} artifactsDir - artifacts 目录
 * @returns {Promise<{branchIndex, branchName, consensus, enginesUsed, reports}>}
 */
async function callEnginesForBranch(branch, i, background, objective, artifactsDir) {
  const strategy = branch.parallelStrategy || 'single'
  // task = researchQuery（自然语言子课题）+ 背景上下文；researchQuery 缺失则降级
  const researchQuery = (branch.researchQuery && String(branch.researchQuery).trim())
    || (CLIENT_QUESTION + ' ' + (branch.branchName || ''))
  let task = researchQuery
  if (background) task += '\n背景：' + background
  if (objective) task += '\n目标：' + objective

  // 根据 strategy 决定调哪些引擎
  let engineList = []
  if (strategy === 'single') {
    engineList = [branch.suggestedEngine || 'gpt-researcher']
  } else if (strategy === 'cross-engine-2') {
    engineList = ['gpt-researcher', 'storm']
  } else if (strategy === 'all-three') {
    engineList = ['gpt-researcher', 'storm', 'dzhng']
  } else {
    engineList = ['gpt-researcher']  // 未知策略降级为单路
  }

  // 并行调用选定的引擎
  const engineTasks = engineList.map(function (engine) {
    return function () {
      const mdFilePath = artifactsDir + '/01-engine-' + engine + '-b' + (i + 1) + '-r1.md'
      if (engine === 'gpt-researcher') return callGPTResearcher(task, mdFilePath)
      if (engine === 'storm') return callSTORM(task, mdFilePath)
      if (engine === 'dzhng') return callDzhng(task, mdFilePath)
      return Promise.resolve({ text: '[未知引擎: ' + engine + ']', mdFilePath: '' })
    }
  })

  const engineResults = await parallel(engineTasks)
  const reports = {}
  const enginesUsed = []
  engineResults.forEach(function (r) {
    if (r && r.mdFilePath) {
      // 用 mdFilePath 反推 engine 名（避免闭包变量丢失）
    }
  })
  // 按 engineList 顺序填充（避免闭包问题）
  engineList.forEach(function (engine, idx) {
    const r = engineResults[idx]
    reports[engine] = { text: (r && r.text) || '', mdFilePath: (r && r.mdFilePath) || '' }
    enginesUsed.push(engine)
  })

  log('子课题 ' + (i + 1) + ' (' + (branch.branchName || '') + ') 引擎调用完成: ' + enginesUsed.join(',') + ' (策略:' + strategy + ')')

  return {
    branchIndex: i,
    branchName: branch.branchName || '',
    consensus: strategy,
    enginesUsed: enginesUsed,
    reports: reports
  }
}

/**
 * callEnginesPerSubtask — 按子课题置信度派发多路引擎（替代全局维度分工）
 * @param {array} branches - Issue Tree 分支列表
 * @param {object} ctx - {background, objective}
 * @param {string} artifactsDir - artifacts 目录
 * @returns {Promise<array>} per-branch 引擎报告数组
 */
async function callEnginesPerSubtask(branches, ctx, artifactsDir) {
  log('per-subtask 引擎调用启动: ' + branches.length + ' 个子课题')
  const background = (ctx && ctx.background) || ''
  const objective = (ctx && ctx.objective) || ''

  const branchTasks = branches.map(function (branch, i) {
    return function () {
      return callEnginesForBranch(branch, i, background, objective, artifactsDir)
    }
  })

  const results = await parallel(branchTasks)
  log('per-subtask 引擎调用完成: ' + (results ? results.length : 0) + ' 个子课题')
  return results
}
```

### 改动 6：保留 callDeepResearchEnginesByDimension（降级用，不改）

**不删除** callDeepResearchEnginesByDimension（L1389-1507），作为 callEnginesPerSubtask 异常时的降级回退。但其内部 escapedQuery 逻辑可改用 escapeForBash（可选，非必须）。

### 改动 7：main() Stage 2.1 改造

**定位**：grep `Stage 2.1: 三引擎按维度分工` 或 `callDeepResearchEnginesByDimension(CLIENT_QUESTION)`

**当前代码**（~L1586-1596）：
```javascript
  // ========== Stage 2.1: 三引擎维度分工 ==========
  phase('Stage 2.1 三引擎维度分工')
  log('Stage 2.1: 三引擎按维度分工并行调研中...')
  let dimensionReports = null
  try {
    dimensionReports = await callDeepResearchEnginesByDimension(CLIENT_QUESTION)
  } catch (e) {
    log('Stage 2.1 三引擎维度分工异常: ' + (e && e.message ? e.message : String(e)))
    dimensionReports = { gptResearcher: '', storm: '', dzhng: '' }
  }
  log('Stage 2.1 完成: GPTResearcher=' + ...)
```

**改为**：
```javascript
  // ========== Stage 2.1: per-subtask 引擎调用（按子课题置信度派发） ==========
  phase('Stage 2.1 per-subtask 引擎调用')
  log('Stage 2.1: 按子课题置信度派发多路引擎...')
  let engineReportsByBranch = null
  try {
    const ctx = {
      background: (REQUIREMENT_DOC && REQUIREMENT_DOC.background) || '',
      objective: (REQUIREMENT_DOC && REQUIREMENT_DOC.objective) || ''
    }
    engineReportsByBranch = await callEnginesPerSubtask(branches, ctx, artifactsDir)
  } catch (e) {
    log('Stage 2.1 per-subtask 引擎调用异常，回退全局维度分工: ' + (e && e.message ? e.message : String(e)))
    // 降级：回退 callDeepResearchEnginesByDimension，构造兼容的 engineReportsByBranch
    const fallbackReports = await callDeepResearchEnginesByDimension(CLIENT_QUESTION)
    engineReportsByBranch = branches.map(function (branch, i) {
      return {
        branchIndex: i,
        branchName: branch.branchName || '',
        consensus: 'fallback-dim',
        enginesUsed: ['gpt-researcher', 'storm', 'dzhng'],
        reports: {
          'gpt-researcher': { text: fallbackReports.gptResearcher || '', mdFilePath: '' },
          'storm': { text: fallbackReports.storm || '', mdFilePath: '' },
          'dzhng': { text: fallbackReports.dzhng || '', mdFilePath: '' }
        }
      }
    })
  }
  // 统计引擎调用情况
  let totalEngines = 0
  if (engineReportsByBranch) {
    engineReportsByBranch.forEach(function (r) { totalEngines += (r.enginesUsed || []).length })
  }
  log('Stage 2.1 完成: ' + (engineReportsByBranch ? engineReportsByBranch.length : 0) + ' 个子课题，共 ' + totalEngines + ' 次引擎调用')
```

### 改动 8：main() RA_BRANCH 调用改造

**定位**：grep `buildPrompt('RA_BRANCH'` 在 main() 内（~L1604）

**当前**：
```javascript
        buildPrompt('RA_BRANCH', {
          branch: branch,
          branchIndex: i,
          question: CLIENT_QUESTION,
          dimensionReports: dimensionReports,
          issueTree: ISSUE_TREE,
          uncertaintyList: UNCERTAINTY_LIST,
          mdFilePath: mdPath(2, 'ra-b' + (i + 1), 1),
        }),
```

**改为**（dimensionReports → branchEngineReports）：
```javascript
        buildPrompt('RA_BRANCH', {
          branch: branch,
          branchIndex: i,
          question: CLIENT_QUESTION,
          branchEngineReports: engineReportsByBranch[i] || null,
          issueTree: ISSUE_TREE,
          uncertaintyList: UNCERTAINTY_LIST,
          mdFilePath: mdPath(2, 'ra-b' + (i + 1), 1),
        }),
```

### 改动 9：main() RW 调用 + 返回值改造

**RW 调用**（~L1649-1657）：移除 dimensionReports 参数（引擎报告已通过 RA_BRANCH→RA_MERGE 整合）。

**当前**：
```javascript
    buildPrompt('RW', {
      issueTree: ISSUE_TREE,
      research: raResult,
      domain: dsResult,
      dimensionReports: dimensionReports,
      mdFilePath: mdPath(7, 'rw', 1),
    }),
```
**改为**：
```javascript
    buildPrompt('RW', {
      issueTree: ISSUE_TREE,
      research: raResult,
      domain: dsResult,
      mdFilePath: mdPath(7, 'rw', 1),
    }),
```

**返回值**（~L1681-1685）：

**当前**：
```javascript
    dimensionReports: {
      gptResearcher: dimensionReports ? dimensionReports.gptResearcher : null,
      storm: dimensionReports ? dimensionReports.storm : null,
      dzhng: dimensionReports ? dimensionReports.dzhng : null,
    },
```
**改为**：
```javascript
    engineReportsByBranch: engineReportsByBranch ? engineReportsByBranch.map(function (r) {
      return {
        branchIndex: r.branchIndex,
        branchName: r.branchName,
        consensus: r.consensus,
        enginesUsed: r.enginesUsed
      }
    }) : null,
```

### 改动 10：buildPrompt RA_BRANCH case 改造

**定位**：buildPrompt 内 `case 'RA_BRANCH':`（~L1286-1312）

**当前**：
```javascript
    case 'RA_BRANCH':
      // 三引擎维度分工报告（方案 B 架构）
      const dimReportsBlock = context.dimensionReports
        ? '\n\n## 三引擎维度分工报告\n' +
          '=== GPT Researcher 技术方案深度综述 ===\n' + (context.dimensionReports.gptResearcher || '（未生成）') + '\n\n' +
          '=== STORM 市场与竞品多视角分析 ===\n' + (context.dimensionReports.storm || '（未生成）') + '\n\n' +
          '=== dzhng 关键子问题递归深挖 ===\n' + (context.dimensionReports.dzhng || '（未生成）')
        : '\n\n（三引擎维度报告未生成）'
      ...（uncertaintyBlock, issueTreeBlock 不变）
      contextBlock = '\n\n---\n\n## 整体课题\n' + (context.question || '待分析课题') +
        '\n\n## 本分支 Issue Tree 信息\n' + JSON.stringify(context.branch, null, 2) +
        '\n\n## 分支序号\n第 ' + (context.branchIndex !== undefined ? (context.branchIndex + 1) : '?') + ' 个 MECE 分支（共多个并行分支）' +
        dimReportsBlock + uncertaintyBlock + issueTreeBlock + reworkBlock
```

**改为**：
```javascript
    case 'RA_BRANCH':
      // 本分支多路引擎报告（per-subtask 架构，含 mdFilePath 防梯度消失）
      const ber = context.branchEngineReports
      let engineReportsBlock = '\n\n## 本分支多路引擎调研报告\n'
      if (ber && ber.reports) {
        engineReportsBlock += '该分支使用的引擎策略: ' + (ber.consensus || 'unknown') + '\n'
        engineReportsBlock += '使用的引擎: ' + ((ber.enginesUsed || []).join(', ')) + '\n'
        const reps = ber.reports
        const engineLabels = { 'gpt-researcher': 'GPT Researcher 调研报告', 'storm': 'STORM 多视角分析报告', 'dzhng': 'dzhng 递归深挖报告' }
        ;['gpt-researcher', 'storm', 'dzhng'].forEach(function (eng) {
          if (reps[eng] && (reps[eng].text || reps[eng].mdFilePath)) {
            engineReportsBlock += '\n=== ' + (engineLabels[eng] || eng) + ' ===\n'
            engineReportsBlock += '摘要(前500字): ' + ((reps[eng].text || '').substring(0, 500)) + '\n'
            if (reps[eng].mdFilePath) {
              engineReportsBlock += '完整报告: ' + reps[eng].mdFilePath + '（必须用 Read 工具读取完整内容后再做交叉验证）\n'
            }
          }
        })
      } else {
        engineReportsBlock += '（本分支引擎报告未生成）\n'
      }
      // uncertaintyBlock, issueTreeBlock 保持不变
      const uncertaintyBlock = context.uncertaintyList && context.uncertaintyList.length > 0
        ? '\n\n## 框架不确定性清单（Stage 1 主会话产出，需验证）\n' + JSON.stringify(context.uncertaintyList, null, 2)
        : ''
      const issueTreeBlock = context.issueTree
        ? '\n\n## 完整 Issue Tree（Stage 1 主会话产出）\n' + JSON.stringify(context.issueTree, null, 2)
        : ''
      contextBlock = '\n\n---\n\n## 整体课题\n' + (context.question || '待分析课题') +
        '\n\n## 本分支 Issue Tree 信息\n' + JSON.stringify(context.branch, null, 2) +
        '\n\n## 分支序号\n第 ' + (context.branchIndex !== undefined ? (context.branchIndex + 1) : '?') + ' 个 MECE 分支（共多个并行分支）' +
        engineReportsBlock + uncertaintyBlock + issueTreeBlock + reworkBlock
      if (context.mdFilePath) {
        contextBlock += '\n\n## 输出文件路径\n请将完整产出写入: ' + context.mdFilePath
      }
      break
```

**注意**：原代码中 uncertaintyBlock/issueTreeBlock 在 dimReportsBlock 之后声明。改造后顺序调整，确保变量声明在使用前（JS const 无提升）。如果原代码用 const 且在 case 内，注意块级作用域——可能需要用 IIFE 或调整声明顺序。**实现时先 Read 该段确认变量声明方式，避免 TDZ 错误**。

### 改动 11：RA_BRANCH_PROMPT 文案改造

**定位**：grep `三引擎（GPT Researcher + STORM + dzhng）已按维度分工` 或读 RA_BRANCH_PROMPT（~L777-847）

**改动点**：
1. L782（背景）："三引擎（GPT Researcher + STORM + dzhng）已按维度分工完成深度调研（见下文三引擎维度报告，可能存在分歧需交叉验证）" → "本分支已按置信度策略派发多路引擎完成深度调研（见下文本分支多路引擎调研报告，可能存在分歧需交叉验证）"

2. L789（任务步骤1）："阅读该分支的 Issue Tree 信息和三引擎（GPT Researcher + STORM + dzhng）深度调研报告，**交叉验证三引擎报告**：标注三引擎结论一致的发现（高置信）、存在分歧的发现（需 search-gateway 补充验证）、仅单引擎提及的发现（低置信待验证）" → "阅读该分支的 Issue Tree 信息和本分支多路引擎调研报告（**必须用 Read 工具读取各引擎报告的完整 md 文件**），**置信度加权交叉验证多路引擎报告**：标注多路引擎结论一致的发现（高置信）、存在分歧的发现（标注分歧点+待 Leader 裁决）、仅单路引擎提及的发现（低置信待验证）。单路引擎（strategy=single）时标注'单路调研，缺交叉验证'"

3. L812（资源）："三引擎维度分工报告（见上下文）" → "本分支多路引擎调研报告（见上下文，含 mdFilePath 需 Read 读取）"

### 改动 12：RA_BRANCH_SCHEMA 增 multiEngineConsensus 字段

**定位**：RA_BRANCH_SCHEMA keyFields（~L198-210��

**当前 keyFields**：
```javascript
    keyFields: {
      type: "object",
      description: "核心字段摘要",
      properties: {
        branchName: { type: "string", description: "分支名称" },
        hypothesisCount: { type: "integer", description: "评估的假设数量" },
        supportingCount: { type: "integer", description: "支持假设数" },
        opposingCount: { type: "integer", description: "反对假设数" },
        sourceCount: { type: "integer", description: "来源数量" },
        conflictCount: { type: "integer", description: "来源冲突数" },
        researchSummaryShort: { type: "string", description: "研究摘要（≤50字）", maxLength: 50 }
      }
    },
```

**改为**（增 multiEngineConsensus）：
```javascript
    keyFields: {
      type: "object",
      description: "核心字段摘要",
      properties: {
        branchName: { type: "string", description: "分支名称" },
        hypothesisCount: { type: "integer", description: "评估的假设数量" },
        supportingCount: { type: "integer", description: "支持假设数" },
        opposingCount: { type: "integer", description: "反对假设数" },
        sourceCount: { type: "integer", description: "来源数量" },
        conflictCount: { type: "integer", description: "来源冲突数" },
        researchSummaryShort: { type: "string", description: "研究摘要（≤50字）", maxLength: 50 },
        multiEngineConsensus: {
          type: "object",
          description: "多路引擎结果一致性分析（置信度加权汇总）",
          properties: {
            enginesUsed: { type: "array", items: { type: "string" }, description: "使用的引擎列表" },
            consistentFindings: { type: "integer", description: "多路引擎一致的发现数（高置信）" },
            divergentFindings: { type: "integer", description: "多路引擎分歧的发现数（待裁决）" },
            singleEngineFindings: { type: "integer", description: "仅单路引擎提及的发现数（低置信）" }
          }
        }
      }
    },
```

## 五、降级路径（5 条，必须实现）

1. **parallelStrategy 缺失** → callEnginesForBranch 默认 'single'（L `const strategy = branch.parallelStrategy || 'single'`）
2. **researchQuery 缺失** → 降级为 CLIENT_QUESTION + branchName（L `|| (CLIENT_QUESTION + ...)`）
3. **引擎超时/失败** → haiku agent 返回超时提示文本，存入 md，reports[engine].text 含提示，RA_BRANCH 标注"引擎报告缺失/超时"
4. **callEnginesPerSubtask 异常** → main() Stage 2.1 catch 块回退 callDeepResearchEnginesByDimension（改动 7 已实现）
5. **RETRIEVER 配置失败** → docker 层回退 jina（已在 P1.1 处理，workflow.js 不涉及）

## 六、验收标准

实现后必须满足：
1. `node -c workflow.js` 语法检查通过（或 `node --check`）
2. grep 确认：`callEnginesPerSubtask` / `callEnginesForBranch` / `callGPTResearcher` / `callSTORM` / `callDzhng` / `escapeForBash` 均已定义
3. grep 确认：`callDeepResearchEnginesByDimension` 仍保留（降级用）
4. grep 确认：main() Stage 2.1 调用 `callEnginesPerSubtask`（非 callDeepResearchEnginesByDimension 作为主路径）
5. grep 确认：RA_BRANCH 调用传 `branchEngineReports`（非 dimensionReports）
6. grep 确认：RA_BRANCH_PROMPT 含"本分支多路引擎"（非"三引擎维度分工"）
7. grep 确认：RA_BRANCH_SCHEMA 含 `multiEngineConsensus`
8. grep 确认：RW 调用不再传 dimensionReports
9. 降级路径 4 已实现（main Stage 2.1 catch 块回退）
10. 无遗留 `dimensionReports` 引用在 RA_BRANCH 调用/buildPrompt RA_BRANCH case 中（RW case 的 dimensionReports 注入块可保留或移除，但 main RW 调用不传则不触发）

## 七、易误判点

1. **const TDZ**：buildPrompt RA_BRANCH case 内 uncertaintyBlock/issueTreeBlock 用 const 声明，改造时注意声明顺序（const 无提升）。实现前先 Read L1286-1312 确认当前声明方式。
2. **闭包变量丢失**：callEnginesForBranch 内 parallel engineTasks 用闭包，engineResults 按 engineList 顺序填充（不要用 forEach 反推 engine 名，用 idx 对齐）。
3. **mdPath 不可用**：callEnginesForBranch 在 main() 外定义，访问不到 mdPath。用 artifactsDir 直接拼路径（`artifactsDir + '/01-engine-...'`）。
4. **Workflow 沙箱限制**：不允许 require('fs')/new Date()。引擎报告写 md 必须靠 haiku agent 的 Write 工具（不能在 workflow.js 脚本层写文件）。
5. **parallel 是 Workflow runtime global**：不是 workflow.js 定义的，直接用即可（L1394 已有先例）。
6. **不要删除 callDeepResearchEnginesByDimension**：它是降级路径 4 的依赖。
7. **escapeForBash 复用**：callDeepResearchEnginesByDimension 内的 escapedQuery 逻辑（L1390）可改用 escapeForBash，但非必须——优先保证新函数正确，旧函数不动。

## 八、Phase 1 范围界定

**Phase 1 实现**（本 Spec）：
- callEnginesPerSubtask 按 parallelStrategy 派发
- 引擎参数保持当前默认（GPT Researcher research_report/web/Objective，STORM deepseek-v4-pro/16384，dzhng depth=2/breadth=2）
- task = researchQuery + 背景上下文（去掉硬编码后缀）

**Phase 2（本 Spec 不实现）**：
- dzhng depth=3/breadth=4（深挖子课题）
- GPT Researcher report_type=deep（综述子课题）
- STORM max_sections 按分支复杂度
- same-engine-2 策略（同引擎多路配置差异化）

## 九、实现顺序建议

1. 先 Read workflow.js L1126-1510（全局变量/saveCheckpoint/buildPrompt/callDeepResearchEnginesByDimension）确认当前代码
2. 改动 1（escapeForBash）→ 改动 2-4（三引擎函数）→ 改动 5（callEnginesForBranch/callEnginesPerSubtask）
3. 改动 7（main Stage 2.1）→ 改动 8（RA_BRANCH 调用）→ 改动 9（RW 调用+返回值）
4. 改动 10（buildPrompt RA_BRANCH case）→ 改动 11（RA_BRANCH_PROMPT）→ 改动 12（RA_BRANCH_SCHEMA）
5. 每步用 grep 验证，最后 `node --check workflow.js` 语法检查
6. 完成后输出结构化状态（DONE/BLOCKED + 改动清单 + 验收结果）
