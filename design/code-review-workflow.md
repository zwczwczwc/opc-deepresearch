# OPC DeepResearch workflow.js Phase 1 -- 深度审查报告

**审查日期**: 2026-07-16
**审查者**: code-reviewer (sonnet)
**审查范围**: `/home/Projecrt/opc-deepresearch/workflow.js` (1955 行)
**对照依据**: `/tmp/shared/opc-deepresearch/opc-opt-20260716/impl-spec-workflow.md`
**Leader 已确认项**: 13 项基础检查已通过（语法/函数定义/旧函数保留/main调用/RA_BRANCH传参/prompt文案/schema/RW调用/降级4存在/TDZ/闭包/防梯度消失/task参数化），本次审查聚焦 Leader 可能遗漏的边界情况和深层逻辑。

---

## 总体评估: PASS_WITH_CONCERNS

**理由**: 无 CRITICAL 级发现（不会导致运行时崩溃或数据丢失）。存在 2 个 HIGH 级问题和 4 个 MEDIUM 级问题。HIGH 级问题均涉及降级路径 4 的边界情况，在极端场景下（主路径失败 + 降级路径也失败 / 降级路径信息不足）影响 RA_BRANCH 研究质量。这些缺陷在正常操作路径中不触发，但降级场景下存在风险。

---

## 发现清单

### HIGH 级问题

#### H1. 降级路径 4 的 catch 块无二次异常防护 — 降级失败时 workflow 崩溃

**文件**: `workflow.js:1837-1854`
**严重度**: HIGH
**分类**: reliability

**问题描述**: Stage 2.1 的 try/catch 块捕获 `callEnginesPerSubtask` 异常后，调用 `callDeepResearchEnginesByDimension(CLIENT_QUESTION)` 作为降级方案（L1840）。但该调用没有外层 try/catch 保护。若降级路径本身也失败（任何三引擎之一超时/异常），异常会直接传播出 main()，导致 workflow 无错误状态返回、无日志记录、无用户可见错误信息。

**失败场景**:
1. `callEnginesPerSubtask` 因网络/Docker 故障抛异常
2. catch 块进入降级逻辑
3. `callDeepResearchEnginesByDimension` 内部 `parallel([...])` 的任一引擎任务也失败（例如 Docker 服务未恢复）
4. 异常未经捕获直接传播，workflow 崩溃

**当前代码** (L1837-1854):
```javascript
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
```

**修复建议**: 在 catch 块内添加嵌套 try/catch，降级失败时返回结构化错误而非崩溃：
```javascript
} catch (e) {
    log('Stage 2.1 per-subtask 引擎调用异常，回退全局维度分工: ' + ...)
    try {
      const fallbackReports = await callDeepResearchEnginesByDimension(CLIENT_QUESTION)
      engineReportsByBranch = branches.map(...)
    } catch (e2) {
      log('Stage 2.1 降级也失败: ' + (e2 && e2.message ? e2.message : String(e2)))
      return {
        status: 'ERROR',
        phase: 'STAGE2_ENGINES',
        error: '主路径和降级路径均失败。主路径: ' + (e && e.message ? e.message : String(e)) +
               '; 降级路径: ' + (e2 && e2.message ? e2.message : String(e2))
      }
    }
  }
```

---

#### H2. 降级路径 4 的 mdFilePath 为空，RA_BRANCH 仅收到 500 字摘要 — 信息严重不足

**文件**: `workflow.js:1848-1850` (mdFilePath=空) + `workflow.js:1308` (500字截断)
**严重度**: HIGH
**分类**: logic / gradient-dissipation

**问题描述**: 降级路径 4（catch 块回退 callDeepResearchEnginesByDimension）构造的 `engineReportsByBranch` 中，所有引擎报告的 `mdFilePath` 均为空字符串（L1848-1850）。而 buildPrompt RA_BRANCH case 仅注入文本前 500 字（L1308: `((reps[eng].text || '').substring(0, 500))`），且 L1309 检查 `if (reps[eng].mdFilePath)` 为空时不注入 Read 提示。结果是 RA_BRANCH 在降级场景下只能看到每路引擎的 500 字摘要，无法获取完整报告。

**失败场景**:
1. 降级路径触发（callEnginesPerSubtask 异常）
2. `callDeepResearchEnginesByDimension` 返回完整 report（可能数千字），存入 `fallbackReports.gptResearcher` 等字段
3. 构造 `engineReportsByBranch` 时 `mdFilePath: ''`（无法写 md 文件，因为沙箱不允许 require('fs')，且 catch 块内未调用 agent Write）
4. buildPrompt(L1308) 只取前 500 字注入 prompt，完整内容丢失
5. RA_BRANCH 无法 Read 完整报告，也无法从 prompt 获取完整内容

**对比**: 旧架构（改动前）RA_BRANCH 收到完整的 dimensionReports 文本（全部注入 prompt）。新架构降级路径反而退化——RA_BRANCH 信息量从 "完整报告" 降为 "500 字摘要"。

**修复建议**:
- 短期（Phase 1 可接受）：在代码注释中明确标注此限制，降级路径的 RA_BRANCH 质量预期降低
- 长期（Phase 2）：catch 块内调用 agent Write 将 fallbackReports 写入 md 文件，或扩展 buildPrompt 降级模式下的文本注入量（如 2000 字而非 500 字）

---

### MEDIUM 级问题

#### M1. multiEngineConsensus.divergentFindings 仅存计数，分歧内容无结构化字段

**文件**: `workflow.js:209-218` (schema) + `workflow.js:799` (prompt 要求)
**严重度**: MEDIUM
**分类**: convention / architecture

**问题描述**: RA_BRANCH_PROMPT L799 要求 "标注分歧点+待 Leader 裁决"。schema 中 `multiEngineConsensus.divergentFindings` 仅是一个 integer count（L215），不包含实际分歧内容。RA_MERGE 只能通过读取各分支的 md 文件来获取分歧详情，这增加了 RA_MERGE 的工作量和遗漏风险。

**影响**: RA_MERGE 需要主动 Read 所有分支的 md 文件并人工 (agent) 分析分歧内容。如果 RA_MERGE 遗漏某些 md 文件或不分析分歧，会导致分歧点丢失，无法在最终报告中体现。

**确认**: `multiEngineConsensus` 在 RA_BRANCH_SCHEMA 的 `required` 数组中不存在（L182: `required: ["summary", "mdFilePath", "status", "keyFields"]`），在 `keyFields.required` 也不存在，因此是 optional 字段。这符合 spec——单路引擎的分支不产生 multiEngineConsensus。结构设计正确。

**修复建议**: 在 `multiEngineConsensus` 中增加 `divergentDetails` 数组字段，要求 RA_BRANCH 在 md 文件 AND schema 中均列出分歧点摘要（每条含 topic + engineA结论 + engineB结论 + 建议裁决方向）。这不是阻塞项，但可提升 RA_MERGE 整合效率。

---

#### M2. branches 过滤与验证逻辑不一致 — OR 过滤 vs AND 验证

**文件**: `workflow.js:1792` (OR 过滤) vs `workflow.js:1813` (AND 验证)
**严重度**: MEDIUM
**分类**: logic / convention

**问题描述**: L1792 的 filter 条件为 `b.researchQuery || b.branchName`（OR，任一有值就保留），但 L1813 的验证要求 `researchQuery` 必须为非空字符串。这意味着：仅含 branchName 不含 researchQuery 的分支通过 filter，但被验证拦截。虽然最终结果正确（返回 ERROR），但逻辑路径令人困惑：
1. filter 认为"有 branchName 就够了"
2. 验证说"必须有 researchQuery"
3. 中间代码（L1797-1821 之间的统计和日志）会统计"通过 filter 但验证失败"的分支

**影响**: 低风险。不会导致错误通过，但会增加维护者理解成本。如果未来有人修改 filter 条件但忘记同步验证逻辑，可能导致边界分支漏过。

**修复建议**: 将 filter 条件改为 `b.researchQuery`（只保留有 researchQuery 的分支），与验证逻辑保持一致。或保留 OR 但添加注释说明 "OR 过滤是为了让验证层捕获缺失字段并给出清晰错误信息"。

---

#### M3. callEnginesForBranch 单分支失败导致全量降级 — 无 partial success 机制

**文件**: `workflow.js:1577` (parallel 在 callEnginesForBranch) + `workflow.js:1616` (parallel 在 callEnginesPerSubtask)
**严重度**: MEDIUM
**分类**: performance / reliability

**问题描述**: `callEnginesForBranch` 内部使用 `parallel(engineTasks)`（L1577），若任一引擎任务失败，`parallel` 抛异常，整个分支失败。`callEnginesPerSubtask` 内部使用 `parallel(branchTasks)`（L1616），若任一分支失败，整批降级。这意味着：**一个分支的一个引擎失败 = 所有分支回退到全局维度分工**。

**失败场景**: 3 个分支，分支 2 的 dzhng 引擎超时 → parallel 抛异常 → 所有 3 个分支的引擎调用结果全部丢弃 → 降级到 callDeepResearchEnginesByDimension。

**影响**: 在引擎不稳定时，去重全量降级频率过高。但这是 Phase 1 的设计取舍——all-or-nothing 降级策略简单可靠。Phase 2 可考虑 per-branch 级别的 try/catch，允许部分分支成功。

**修复建议**: Phase 1 接受此限制。在代码注释中标注 "每个分支的引擎调用失败会导致全量降级，Phase 2 考虑 per-branch 隔离"。

---

#### M4. callEnginesPerSubtask 缺少 branches 参数 isValid 检查

**文件**: `workflow.js:1605-1619`
**严重度**: MEDIUM
**分类**: logic / defensive-programming

**问题描述**: `callEnginesPerSubtask` 接收 `branches` 参数后直接使用 `branches.length`（L1606）和 `branches.map`（L1610），未做 null/undefined 检查。虽然当前调用方（main L1836）传入的 `branches` 经过前置验证（L1792-1796）保证非空数组，但作为独立函数，缺少防御性检查会增加未来重用时的风险。

**当前保护**: 仅依赖调用方保证。如果未来有人从其他路径调用 `callEnginesPerSubtask` 传入 null/undefined，会抛 `TypeError: Cannot read property 'length' of null`。

**修复建议**: 在函数开头添加防御性检查：
```javascript
if (!branches || !Array.isArray(branches) || branches.length === 0) {
  log('callEnginesPerSubtask: 无效的 branches 参数')
  return []
}
```

---

### LOW 级问题

#### L1. meta.phases 文案过时

**文件**: `workflow.js:11`
**严重度**: LOW
**分类**: convention

**问题描述**: L11 仍写 "Stage 2.1 三引擎维度分工"，但实际已改为 per-subtask 引擎调用。phase() 调用（L1828）已修正为 "Stage 2.1 per-subtask 引擎调用"，但 meta 声明未同步。

**修复建议**: 改为 `{ title: 'Stage 2.1 per-subtask 引擎调用', detail: '按子课题置信度派发多路引擎(GPT Researcher/STORM/dzhng)' }`。

---

#### L2. RW case dimensionReports 代码块为死代码

**文件**: `workflow.js:1380-1384`
**严重度**: LOW
**分类**: convention

**问题描述**: buildPrompt RW case 中的 `if (context.dimensionReports)` 块（L1380-1384）永远不触发，因为 main 调用 buildPrompt('RW', ...) 时不再传递 `dimensionReports` 字段（L1914-1919）。该代码块是旧架构的残留。

**验证**: `grep -n "dimensionReports" workflow.js` 仅返回 L1380-1384 自身，无其他引用。确认死代码。

**修复建议**: 可安全移除，或保留并添加注释 `// 已废弃：dimensionReports 不再传递给 RW（Phase 1 改造后引擎报告通过 RA_BRANCH→RA_MERGE 整合）`。

---

#### L3. 旧函数 log 文案缺少上下文标识

**文件**: `workflow.js:1633,1745`
**严重度**: LOW
**分类**: convention

**问题描述**: `callDeepResearchEnginesByDimension` 内的 log 仍写 "三引擎维度分工启动/完成"（L1633, L1745）。该函数现在是降级路径专用，log 文案可能与主路径的 "per-subtask 引擎调用" 混淆。虽不影响功能，但排查日志时可能误判为走了主路径。

**修复建议**: 在 log 前添加 `[降级路径]` 前缀，如 `log('[降级路径] 三引擎维度分工启动: ' + question)`。

---

## 降级路径验证（5 条，逐项验证）

| 路径 | 状态 | 验证说明 |
|------|------|----------|
| 1. parallelStrategy 缺失→single | PASS | L1546: `const strategy = branch.parallelStrategy \|\| 'single'` — 正确 |
| 2. researchQuery 缺失→CLIENT_QUESTION+branchName | PASS | L1548-1549: `(branch.researchQuery && String(branch.researchQuery).trim()) \|\| (CLIENT_QUESTION + ' ' + (branch.branchName \|\| ''))` — 正确，branchName 为空时降级为 CLIENT_QUESTION + 空格（非理想但已验证由 L1810-1812 前置拦截） |
| 3. 引擎超时/失败→haiku 返回超时文本 | PASS | callGPTResearcher/callSTORM/callDzhng 的 bash 脚本均含 `set +e` 和超时/失败处理，agent 返回超时文本，Write 写入 md 文件。RA_BRANCH 通过 text 字段看到超时提示 |
| 4. callEnginesPerSubtask 异常→catch 回退 | **PASS_WITH_CONCERNS** | catch 块存在（L1837），降级逻辑正确。但存在两个缺陷：(1) 降级调用 callDeepResearchEnginesByDimension 无二次异常防护（H1）；(2) 降级产出的 mdFilePath 为空，RA_BRANCH 仅获 500 字摘要（H2） |
| 5. RETRIEVER 失败→docker 层 | N/A | 不在 workflow.js 范围内，P1.1 已处理 |

---

## 边界情况验证（7 项，逐项验证）

| 边界情况 | 状态 | 验证说明 |
|----------|------|----------|
| 1. branches 为空数组 | PASS | L1792-1796 前置拦截：filter 后若为空则返回 ERROR，不会到达 Stage 2.1 |
| 2. branch.researchQuery 为空 | PASS | L1548-1549 降级为 CLIENT_QUESTION+branchName；L1813-1814 前置验证会拦截并返回 ERROR（验证要求 researchQuery 非空） |
| 3. branchName 也为空 | PASS | L1549 降级为 CLIENT_QUESTION + 空格；L1810-1812 前置验证会拦截返回 ERROR |
| 4. 引擎全失败（engineResults 含 null） | PASS | L1582-1583: `(r && r.text) \|\| ''` 和 `(r && r.mdFilePath) \|\| ''` 正确防护 null/undefined。enginesUsed 仍记录引擎名，reports[engine] 含空字符串 |
| 5. engineReportsByBranch[i] 越界 | PASS | L1872: `engineReportsByBranch[i] \|\| null`，若越界则为 undefined→null。buildPrompt RA_BRANCH case L1300: `if (ber && ber.reports)` 正确处理 null。`callEnginesPerSubtask` 返回数组长度与 branches 长度一致（L1610 的 map），不会越界，但 `\|\| null` 是安全兜底 |
| 6. fallback 降级时 mdFilePath 为空 | **PASS_WITH_CONCERNS** | L1309: `if (reps[eng].mdFilePath)` 正确处理空值——不注入 Read 提示，仅用 text 摘要。但信息损失严重（参见 H2） |
| 7. parallelStrategy 未知值 | PASS | L1562-1563 else 分支降级为 `['gpt-researcher']`（单路），覆盖所有非法值 |
| 8. suggestedEngine 非法值 | PASS | L1557: `branch.suggestedEngine \|\| 'gpt-researcher'` 仅覆盖 undefined/null。若 suggestedEngine='unknown'，L1567-1573 的 if/else 链中 else 分支（L1573）返回 `Promise.resolve({ text: '[未知引擎: ' + engine + ']', mdFilePath: '' })`，有兜底 |

---

## 建议修复项

### 必须修（阻塞 E2E）
**无。** 所有 HIGH 问题仅在降级路径触发，主路径不受影响。E2E 测试的正常路径可正常运行。

### 建议修（非阻塞，但应在 Phase 2 前处理）
1. **H1**（降级路径无二次异常防护）：在 catch 块内添加嵌套 try/catch，降级失败时返回结构化错误
2. **H2**（降级路径 mdFilePath 为空）：短期添加注释标注限制；长期在 catch 块调用 agent Write 写 md 文件

### 可选修（低优先级）
3. **L1**: meta.phases L11 文案更新
4. **L2**: RW case dimensionReports 死代码清理或注释
5. **L3**: 旧函数 log 添加 `[降级路径]` 前缀
6. **M2**: branches filter 逻辑与验证逻辑对齐
7. **M4**: callEnginesPerSubtask 添加防御性参数检查

---

## 已验证通过项（无需重复关注）

- 语法检查（node --check 通过）
- 6 函数定义正确（escapeForBash/callGPTResearcher/callSTORM/callDzhng/callEnginesForBranch/callEnginesPerSubtask）
- callDeepResearchEnginesByDimension 保留（降级路径依赖）
- main Stage 2.1 调用 callEnginesPerSubtask
- RA_BRANCH 调用传 branchEngineReports
- RA_BRANCH_PROMPT 含"本分支多路引擎"
- RA_BRANCH_SCHEMA 含 multiEngineConsensus（optional 字段，正确）
- RW 调用移除 dimensionReports
- 降级路径 4 catch 块存在
- const TDZ 无问题（无跨 case 变量名冲突）
- 闭包 idx 对齐正确（engineList.forEach idx 对应 engineResults[idx]）
- 防梯度消失：mdFilePath + Read 提示注入正确
- task 参数化：去掉了硬编码后缀

---

## 总结

Phase 1 改造的核心逻辑正确，主路径可靠。2 个 HIGH 问题均集中在降级路径 4 的边界场景：降级失败时无防护（H1）和降级时 RA_BRANCH 信息不足（H2）。这些在正常操作中不触发，但建议在 Phase 2 中修复以提升降级可靠性。4 个 MEDIUM 问题为架构建议和防御性改进，3 个 LOW 问题为文案和死代码清理。整体可进入 E2E 测试。