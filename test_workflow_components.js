/**
 * test_workflow_components.js — workflow.js 关键组件单元测试
 *
 * 覆盖：parseEngineReport（引擎报告解析）+ buildRaBranchEngineBlock（RA_BRANCH 引擎报告构造）
 * 运行：node test_workflow_components.js
 *
 * 同步关系：
 *   - parseEngineReport 逻辑与 workflow.js L1506-1528 保持同步
 *   - buildRaBranchEngineBlock 逻辑与 workflow.js L1386-1410 保持同步
 *   - workflow.js 改动时需同步更新此处
 *
 * 注：workflow.js 是 CC Workflow 脚本（含 agent()/parallel() 运行时依赖），不能直接 require，
 *     因此提取纯函数逻辑到本测试文件，测试其行为正确性。
 */

'use strict';
const assert = require('assert');

// ============================================================================
// 被测函数（逻辑与 workflow.js 保持同步）
// ============================================================================

/**
 * parseEngineReport — 解析引擎调用脚本的 stdout，提取 META + 正文，检测空正文
 * 对应 workflow.js L1506-1528
 *
 * @param {string} rawText - agent 返回的脚本 stdout
 * @param {string} engineName - 引擎名（用于日志）
 * @param {string} mdFilePath - 报告存储路径
 * @returns {{text: string, mdFilePath: string, duration: number, status: string}}
 */
function parseEngineReport(rawText, engineName, mdFilePath) {
  const text = (typeof rawText === 'string' ? rawText : '');
  let duration = 0, status = 'unknown';
  const metaMatch = text.match(/\[META\]duration=(\d+)status=(\w+)/);
  if (metaMatch) {
    duration = parseInt(metaMatch[1], 10) || 0;
    status = metaMatch[2];
  }
  const cleanText = text.replace(/\[META\]duration=\d+status=\w+/, '').trim();
  // 空正文检测：status=success 但正文过短（<100 字符去空白）标记为 empty_report
  if (status === 'success' && cleanText.replace(/\s/g, '').length < 100) {
    status = 'empty_report';
  }
  return { text: cleanText, mdFilePath: mdFilePath, duration: duration, status: status };
}

/**
 * buildRaBranchEngineBlock — 构造 RA_BRANCH 引擎报告块
 * 对应 workflow.js L1386-1410
 *
 * @param {object|null} branchEngineReports - { reports: {...}, consensus: string, enginesUsed: string[] }
 * @param {number} summaryTruncateChars - 摘要截断长度（默认 500，对应 CONFIG.prompt.summaryTruncateChars）
 * @returns {string} 引擎报告 markdown 块
 */
function buildRaBranchEngineBlock(branchEngineReports, summaryTruncateChars) {
  const truncate = summaryTruncateChars || 500;
  const engineLabels = {
    'gpt-researcher': 'GPT Researcher 调研报告',
    'storm': 'STORM 多视角分析报告',
    'dzhng': 'dzhng 递归深挖报告'
  };

  let engineReportsBlock = '\n\n## 本分支多路引擎调研报告\n';
  const ber = branchEngineReports;

  if (ber && ber.reports) {
    engineReportsBlock += '该分支使用的引擎策略: ' + (ber.consensus || 'unknown') + '\n';
    engineReportsBlock += '使用的引擎: ' + ((ber.enginesUsed || []).join(', ')) + '\n';
    const reps = ber.reports;
    ['gpt-researcher', 'storm', 'dzhng'].forEach(function (eng) {
      if (reps[eng] && (reps[eng].text || reps[eng].mdFilePath)) {
        engineReportsBlock += '\n=== ' + (engineLabels[eng] || eng) + ' ===\n';
        if (reps[eng].mdFilePath) {
          engineReportsBlock += '摘要(前' + truncate + '字): ' + ((reps[eng].text || '').substring(0, truncate)) + '\n';
          engineReportsBlock += '完整报告: ' + reps[eng].mdFilePath + '（必须用 Read 工具读取完整内容后再做交叉验证）\n';
        } else {
          engineReportsBlock += '完整报告（降级路径，无 md 文件，直接读取下方全文）:\n' + (reps[eng].text || '（空）') + '\n';
        }
      }
    });
  } else {
    engineReportsBlock += '（本分支引擎报告未生成）\n';
  }

  return engineReportsBlock;
}


// ============================================================================
// 测试：parseEngineReport
// ============================================================================

// 测试 1: parseEngineReport 正常成功
{
  const raw = '这是一份完整的引擎调研报告。\n' +
    '报告包含详细的市场分析、竞争格局、技术趋势等多维度内容。\n' +
    '数据来源包括多个权威渠道，经过交叉验证。\n' +
    '总字数超过一百个字符，确保通过空正文检测阈值。' +
    '附加填充内容以超过阈值：市场研究显示该领域增长迅速，年复合增长率达15%。' +
    '[META]duration=45000status=success';
  const result = parseEngineReport(raw, 'callGPTResearcher', '/tmp/report.md');
  assert.strictEqual(result.status, 'success', 'Test 1: status should be success');
  assert.strictEqual(result.duration, 45000, 'Test 1: duration should be 45000');
  assert.strictEqual(result.mdFilePath, '/tmp/report.md', 'Test 1: mdFilePath should match');
  assert.ok(result.text.length > 0, 'Test 1: text should not be empty');
  assert.ok(!result.text.includes('[META]'), 'Test 1: text should not contain META');
  console.log('PASS: Test 1 - parseEngineReport 正常成功');
}

// 测试 2: parseEngineReport 空正文检测（<100 字符去空白）
{
  const shortBody = '简短内容。';
  const raw = shortBody + '[META]duration=5000status=success';
  const result = parseEngineReport(raw, 'callSTORM', '/tmp/storm.md');
  assert.strictEqual(result.status, 'empty_report', 'Test 2: status should be empty_report for short text');
  assert.strictEqual(result.duration, 5000, 'Test 2: duration should be 5000');
  console.log('PASS: Test 2 - parseEngineReport 空正文检测（<100 字符）');
}

// 测试 3: parseEngineReport failed 状态
{
  const raw = '引擎调用失败，请检查网络连接。\n[META]duration=120000status=failed';
  const result = parseEngineReport(raw, 'callDzhng', '/tmp/dzhng.md');
  assert.strictEqual(result.status, 'failed', 'Test 3: status should be failed');
  assert.strictEqual(result.duration, 120000, 'Test 3: duration should be 120000');
  console.log('PASS: Test 3 - parseEngineReport failed 状态');
}

// 测试 4: parseEngineReport timeout 状态
{
  const raw = '[META]duration=600000status=timeout';
  const result = parseEngineReport(raw, 'callGPTResearcher', '/tmp/gpt.md');
  assert.strictEqual(result.status, 'timeout', 'Test 4: status should be timeout');
  assert.strictEqual(result.duration, 600000, 'Test 4: duration should be 600000');
  assert.strictEqual(result.text, '', 'Test 4: text should be empty');
  console.log('PASS: Test 4 - parseEngineReport timeout 状态');
}

// 测试 5: parseEngineReport 无 META 标记
{
  const raw = 'This is a report without any META tag.\nIt has some content but no metadata.';
  const result = parseEngineReport(raw, 'unknown', '/tmp/unknown.md');
  assert.strictEqual(result.status, 'unknown', 'Test 5: status should be unknown without META');
  assert.strictEqual(result.duration, 0, 'Test 5: duration should be 0 without META');
  assert.ok(result.text.length > 0, 'Test 5: text should contain the report body');
  console.log('PASS: Test 5 - parseEngineReport 无 META 标记');
}

// 测试 6: parseEngineReport 非字符串输入
{
  const result = parseEngineReport(null, 'nullEngine', '/tmp/null.md');
  assert.strictEqual(result.status, 'unknown', 'Test 6: null input should give unknown status');
  assert.strictEqual(result.text, '', 'Test 6: null input should give empty text');
  assert.strictEqual(result.duration, 0, 'Test 6: null input should give 0 duration');
  console.log('PASS: Test 6 - parseEngineReport 非字符串输入（null）');
}

// 测试 7: parseEngineReport 成功判定边界 — 恰好 100 字符（去空白）
{
  // 构造恰好 100 个非空白字符的正文
  const body = 'A'.repeat(100);
  const raw = body + '[META]duration=30000status=success';
  const result = parseEngineReport(raw, 'borderTest', '/tmp/border.md');
  assert.strictEqual(result.status, 'success', 'Test 7: exactly 100 non-whitespace chars should be success');
  assert.strictEqual(result.text.replace(/\s/g, '').length, 100, 'Test 7: non-whitespace length should be 100');
  console.log('PASS: Test 7 - parseEngineReport 边界：恰好 100 字符（去空白）= success');
}

// 测试 8: parseEngineReport 成功判定边界 — 99 字符（去空白）
{
  // 构造 99 个非空白字符的正文
  const body = 'B'.repeat(99);
  const raw = body + '[META]duration=30000status=success';
  const result = parseEngineReport(raw, 'borderTest2', '/tmp/border2.md');
  assert.strictEqual(result.status, 'empty_report', 'Test 8: 99 non-whitespace chars should be empty_report');
  console.log('PASS: Test 8 - parseEngineReport 边界：99 字符（去空白）= empty_report');
}

// 测试 9: parseEngineReport 空白填充不影响空正文检测
{
  // 大量空白但非空白字符不足 100
  const body = '   \n  \t  Hi.  \n\n   ';
  const raw = body + '[META]duration=1000status=success';
  const result = parseEngineReport(raw, 'whitespaceTest', '/tmp/ws.md');
  assert.strictEqual(result.status, 'empty_report', 'Test 9: whitespace-padded short text should be empty_report');
  console.log('PASS: Test 9 - parseEngineReport 空白填充不影响空正文检测');
}

// ============================================================================
// 测试：buildRaBranchEngineBlock
// ============================================================================

// 测试 10: buildPrompt RA_BRANCH 全成功 — 3 引擎 success + 有 text
{
  const branchEngineReports = {
    consensus: 'cross-engine-2',
    enginesUsed: ['gpt-researcher', 'storm', 'dzhng'],
    reports: {
      'gpt-researcher': {
        text: 'GPT Researcher 调研发现市场规模达 100 亿美元，年增长率 15%。' +
              '竞争格局方面，前三厂商占 60% 份额。技术趋势显示 AI 驱动是主要方向。',
        mdFilePath: '/tmp/opc-artifacts/gpt-researcher-report.md',
        status: 'success'
      },
      'storm': {
        text: 'STORM 多视角分析：从市场、技术、政策三个维度展开。' +
              '市场维度显示需求旺盛，技术维度表明进入门槛中等，政策维度存在不确定性。' +
              '综合来看，该领域具备投资价值但需关注监管风险。',
        mdFilePath: '/tmp/opc-artifacts/storm-report.md',
        status: 'success'
      },
      'dzhng': {
        text: 'dzhng 递归深挖：关键子问题包括供应链稳定性、人才储备、客户获取成本。' +
              '经过 2 层递归挖掘，发现供应链是最大瓶颈，人才储备次之。' +
              '建议优先解决供应链问题再考虑规模化。',
        mdFilePath: '/tmp/opc-artifacts/dzhng-report.md',
        status: 'success'
      }
    }
  };

  const block = buildRaBranchEngineBlock(branchEngineReports, 500);
  assert.ok(block.includes('GPT Researcher 调研报告'), 'Test 10: should include GPT Researcher label');
  assert.ok(block.includes('STORM 多视角分析报告'), 'Test 10: should include STORM label');
  assert.ok(block.includes('dzhng 递归深挖报告'), 'Test 10: should include dzhng label');
  assert.ok(block.includes('cross-engine-2'), 'Test 10: should include consensus strategy');
  assert.ok(block.includes('gpt-researcher, storm, dzhng'), 'Test 10: should include enginesUsed list');
  // 三个引擎都有 mdFilePath，走主路径
  assert.ok(block.includes('必须用 Read 工具读取完整内容后再做交叉验证'), 'Test 10: should include Read instruction');
  // 不应包含降级路径标记
  assert.ok(!block.includes('降级路径'), 'Test 10: should not include fallback path');
  // 不应包含未生成标记
  assert.ok(!block.includes('本分支引擎报告未生成'), 'Test 10: should not include not-generated message');
  console.log('PASS: Test 10 - buildPrompt RA_BRANCH 全成功（3 引擎）');
}

// 测试 11: buildPrompt RA_BRANCH 部分空（ST-3 场景）— gpt-researcher success + dzhng success + storm empty_report
{
  const branchEngineReports = {
    consensus: 'all-three',
    enginesUsed: ['gpt-researcher', 'storm', 'dzhng'],
    reports: {
      'gpt-researcher': {
        text: 'GPT Researcher 完整调研报告。' +
              '市场规模、竞争格局、技术趋势等多维度分析，超过 100 字符的详细内容。',
        mdFilePath: '/tmp/opc-artifacts/gpt-report.md',
        status: 'success'
      },
      'storm': {
        text: '短',
        mdFilePath: '/tmp/opc-artifacts/storm-report.md',
        status: 'empty_report'
      },
      'dzhng': {
        text: 'dzhng 递归深挖完整报告。' +
              '关键子问题挖掘结果，包含多轮递归分析，内容充实超过 100 字符。',
        mdFilePath: '/tmp/opc-artifacts/dzhng-report.md',
        status: 'success'
      }
    }
  };

  const block = buildRaBranchEngineBlock(branchEngineReports, 500);
  assert.ok(block.includes('GPT Researcher 调研报告'), 'Test 11: should include GPT Researcher');
  assert.ok(block.includes('dzhng 递归深挖报告'), 'Test 11: should include dzhng');
  // storm 虽有 text 但内容短（'短'），检查是否被包含（有 text 就包含，空正文判定由 parseEngineReport 负责）
  assert.ok(block.includes('STORM 多视角分析报告'), 'Test 11: should include STORM (has text)');
  assert.ok(block.includes('all-three'), 'Test 11: should include consensus');
  console.log('PASS: Test 11 - buildPrompt RA_BRANCH 部分空（ST-3 场景）');
}

// 测试 12: buildPrompt RA_BRANCH 全失败 — 3 引擎 empty_report
{
  // 模拟：所有引擎都返回空报告（text 存在但很短，status 已由 parseEngineReport 标记为 empty_report）
  const branchEngineReports = {
    consensus: 'all-three',
    enginesUsed: ['gpt-researcher', 'storm', 'dzhng'],
    reports: {
      'gpt-researcher': {
        text: '失败',
        mdFilePath: '/tmp/opc-artifacts/gpt-report.md',
        status: 'empty_report'
      },
      'storm': {
        text: '超时',
        mdFilePath: '/tmp/opc-artifacts/storm-report.md',
        status: 'empty_report'
      },
      'dzhng': {
        text: '错误',
        mdFilePath: '/tmp/opc-artifacts/dzhng-report.md',
        status: 'empty_report'
      }
    }
  };

  const block = buildRaBranchEngineBlock(branchEngineReports, 500);
  // 三个引擎都有 text（虽然很短），所以都会被包含
  assert.ok(block.includes('GPT Researcher 调研报告'), 'Test 12: should include GPT Researcher');
  assert.ok(block.includes('STORM 多视角分析报告'), 'Test 12: should include STORM');
  assert.ok(block.includes('dzhng 递归深挖报告'), 'Test 12: should include dzhng');
  assert.ok(!block.includes('本分支引擎报告未生成'), 'Test 12: should not include not-generated (has reports)');
  console.log('PASS: Test 12 - buildPrompt RA_BRANCH 全失败（3 引擎 empty_report）');
}

// 测试 13: buildPrompt RA_BRANCH 无报告 — branchEngineReports=null
{
  const block = buildRaBranchEngineBlock(null, 500);
  assert.ok(block.includes('本分支引擎报告未生成'), 'Test 13: should indicate no reports generated');
  assert.ok(!block.includes('GPT Researcher'), 'Test 13: should not include engine labels');
  assert.ok(!block.includes('STORM'), 'Test 13: should not include STORM label');
  assert.ok(!block.includes('dzhng'), 'Test 13: should not include dzhng label');
  console.log('PASS: Test 13 - buildPrompt RA_BRANCH 无报告（null）');
}

// 测试 14: buildPrompt RA_BRANCH reports 为空对象
{
  const branchEngineReports = {
    consensus: 'single',
    enginesUsed: ['gpt-researcher'],
    reports: {}
  };
  const block = buildRaBranchEngineBlock(branchEngineReports, 500);
  // reports 存在但为空对象，引擎循环不会输出任何引擎块
  assert.ok(block.includes('single'), 'Test 14: should include consensus strategy');
  assert.ok(block.includes('gpt-researcher'), 'Test 14: should include enginesUsed');
  assert.ok(!block.includes('GPT Researcher 调研报告'), 'Test 14: should not include engine label (no report data)');
  console.log('PASS: Test 14 - buildPrompt RA_BRANCH reports 为空对象');
}

// 测试 15: buildPrompt RA_BRANCH 降级路径 — 引擎有 text 但无 mdFilePath
{
  const branchEngineReports = {
    consensus: 'cross-engine-2',
    enginesUsed: ['gpt-researcher', 'storm'],
    reports: {
      'gpt-researcher': {
        text: 'GPT Researcher 降级路径报告。' +
              '由于某种原因没有保存 md 文件，text 直接内联返回。' +
              '内容包含详细的市场分析和竞争格局，字数充足以模拟真实场景。',
        status: 'success'
        // 注意：没有 mdFilePath
      },
      'storm': {
        text: 'STORM 降级路径报告。' +
              '同样没有 md 文件，text 内联返回。' +
              '多视角分析覆盖市场、技术、政策三个维度，提供完整分析。',
        status: 'success'
        // 注意：没有 mdFilePath
      }
    }
  };

  const block = buildRaBranchEngineBlock(branchEngineReports, 500);
  assert.ok(block.includes('GPT Researcher 调研报告'), 'Test 15: should include GPT Researcher');
  assert.ok(block.includes('STORM 多视角分析报告'), 'Test 15: should include STORM');
  assert.ok(block.includes('降级路径'), 'Test 15: should include fallback path marker');
  assert.ok(block.includes('无 md 文件'), 'Test 15: should mention no md file');
  assert.ok(!block.includes('必须用 Read 工具读取'), 'Test 15: should not include Read instruction (no md file)');
  console.log('PASS: Test 15 - buildPrompt RA_BRANCH 降级路径（无 mdFilePath）');
}

// 测试 16: buildPrompt RA_BRANCH 摘要截断
{
  const longText = 'A'.repeat(600);
  const branchEngineReports = {
    consensus: 'single',
    enginesUsed: ['gpt-researcher'],
    reports: {
      'gpt-researcher': {
        text: longText,
        mdFilePath: '/tmp/gpt.md',
        status: 'success'
      }
    }
  };

  const block = buildRaBranchEngineBlock(branchEngineReports, 100);
  // 摘要应截断到 100 字符
  const summaryLine = block.split('\n').find(l => l.startsWith('摘要(前100字)'));
  assert.ok(summaryLine, 'Test 16: should have summary line with truncation');
  // 检查截断：text 部分不应超过 100 字符（"摘要(前100字): " 前缀后）
  const afterPrefix = summaryLine.replace(/^摘要\(前\d+字\): /, '');
  assert.ok(afterPrefix.length <= 100, 'Test 16: summary should be truncated to 100 chars');
  assert.ok(afterPrefix.length === 100, 'Test 16: truncated summary should be exactly 100 chars');
  console.log('PASS: Test 16 - buildPrompt RA_BRANCH 摘要截断');
}

// 测试 17: buildPrompt RA_BRANCH 自定义 summaryTruncateChars
{
  const text = 'X'.repeat(300);
  const branchEngineReports = {
    consensus: 'single',
    enginesUsed: ['gpt-researcher'],
    reports: {
      'gpt-researcher': {
        text: text,
        mdFilePath: '/tmp/gpt.md',
        status: 'success'
      }
    }
  };

  const block = buildRaBranchEngineBlock(branchEngineReports, 200);
  const summaryLine = block.split('\n').find(l => l.startsWith('摘要(前200字)'));
  assert.ok(summaryLine, 'Test 17: should have summary line with custom truncation');
  const afterPrefix = summaryLine.replace(/^摘要\(前\d+字\): /, '');
  assert.ok(afterPrefix.length <= 200, 'Test 17: custom truncated summary should be <=200 chars');
  console.log('PASS: Test 17 - buildPrompt RA_BRANCH 自定义 summaryTruncateChars');
}

// ============================================================================
// 汇总
// ============================================================================

console.log('\n=== 全部测试通过: 17/17 ===');
console.log('parseEngineReport: 9 tests');
console.log('buildRaBranchEngineBlock: 8 tests');
