---
agent: opt-debater-3
perspective: 风险/约束视角
phase: r2
round: 2
createdAt: 2026-07-16T00:00:00Z
---

# OPC Deep Research 流程优化方案 — 风险/约束视角

## Summary

本方案从成本、复杂度、失败模式、向后兼容四个维度设计优化。核心原则：**渐进增强 (Progressive Enhancement)**——所有改动为可叠加的增量，默认行为不变，按分支需求选择性激活。

**三层设计**：
1. **Stage 1 Issue Tree**：为每个分支增加可选 `sourceProfile`（5 个布尔字段标记需要的来源类型 + 可选 `academicHints` 短字符串），不改变 `researchQuery` 结构。Stage 1 辩论者的负担最小化，仅标记"需要什么"而非"如何搜索"。
2. **Stage 2 引擎调用**：三引擎分别做最低风险改动。GPT Researcher 预配置 RETRIEVER=tavily,arxiv,semantic_scholar（全局启用，通过 task 引导语控制非学术分支的学术结果权重）；report_type=deep 按 sourceProfile.academic 条件启用（DEEP_RESEARCH_DEPTH=1）；task 后缀基于 sourceProfile 派生。STORM 增加 tone/max_sections 参数。dzhng 提升 depth/breadth 到推荐范围中位，移除硬编码后缀。
3. **RA_BRANCH 多源检索**：基于分支 `sourceProfile` 决定检索策略，增加学术优先搜索指令和来源评级自动规则。

**本轮辩论修订（Round 2）**：
- `sourceProfile` 增加可选 `academicHints` 字段（回应 opt-debater-1 Q1 + opt-debater-2 Q1）
- `report_type=deep` 从 P3 提升到 P2，DEEP_RESEARCH_DEPTH=1（回应 opt-debater-1 Q2）
- Phase 1 合并 schema 变更 + consumer 实现（回应 opt-debater-1 Q3）
- 增加 RETRIEVER 全局噪声缓解方案——task 引导语（回应 opt-debater-2 Q2）
- 承认自动派生后缀为过渡方案，Phase 2 规划 engineQueries（回应 opt-debater-2 Q3）

**关键风险控制**：每层有独立降级路径。预估总 token 成本增加 30-60%（最坏 2x），通过分支级 sourceProfile 门控避免无差别启用。

---

## 1. Stage 1 Issue Tree：检索方向拆解

### 1.1 当前状态

`researchQuery` 是单一字符串，如 `"AI芯片市场格局与竞争态势"`。该字符串被 Stage 2 直接用作三引擎的 task/query，无来源类型区分。

**风险**：如果 Stage 1 辩论者需要产出丰富的检索方向描述，会显著增加 Issue Tree 的结构复杂度，导致 Stage 1→Stage 2 交接失败率上升（当前已有分支数量 [2,7] 验证和 researchQuery 非空验证）。

### 1.2 方案：`sourceProfile` 可选字段

在 Issue Tree 的每个分支增加可选 `sourceProfile` 对象，标记该分支需要的来源类型：

```json
{
  "branchName": "技术架构评估",
  "researchQuery": "AI芯片 NVIDIA AMD 架构对比 CUDA ROCm 性能",
  "sourceProfile": {
    "academic": true,
    "academicHints": "AI chip architecture inference optimization survey benchmark",
    "official": true,
    "forum": false,
    "social": false,
    "web": true
  }
}
```

**为什么是最小改动**：
- 5 个布尔字段 + 1 个可选短字符串（`academicHints`），Stage 1 辩论者只需标记 True/False + 可选的英文关键词（认知负担低）
- `academicHints` 解决 opt-debater-1 和 opt-debater-2 共同指出的核心问题：布尔标记仅表达"去哪搜"（where），无法精确表达"搜什么"（what）。`academicHints` 提供学术检索的英文关键词方向，但保持最小化——1 个字符串而非完整 queries 数组
- `sourceProfile` 完全可选——缺失时所有字段默认为 false，Stage 2 行为与当前一致（仅 web 搜索）
- 不改变 `researchQuery` 的字符串结构（保持向后兼容）
- 不引入 `searchQueries` 数组或 `retrievalStrategy` 等复杂嵌套（那是 Stage 2 的职责）

**为什么不在 Stage 1 做更细粒度的检索方向**：
- Stage 1 辩论者是框架构建者，不是搜索工程师。让他们为每个分支列出"论文搜什么/官网搜什么/论坛搜什么"会降低框架质量。
- 更细粒度的检索方向是 Stage 2 引擎调用和 RA_BRANCH 的职责——这些 agent 有 search-gateway 工具，能在执行时动态调整搜索策略。
- 复杂度守恒定律：复杂检索逻辑应该放在有搜索工具的 agent 层，而非无搜索工具的框架辩论层。

**风险与降级**：
- 风险：Stage 1 辩论者过度标记 sourceProfile（所有分支所有字段都标 true）→ 失去门控效果
- 降级：Stage 2 对 sourceProfile 做合理性校验（如一个分支标记超过 3 个来源类型时降级为 web+academic 两源）
- 风险：sourceProfile 缺失导致 Stage 2 无法决策
- 降级：sourceProfile 缺失时所有字段默认 false，Stage 2 使用当前纯 web 行为（完全向后兼容）

### 1.3 researchQuery 增强

**改动**：`researchQuery` 字段增加可选 `engineQueries` 子字段，为每个引擎提供定制化查询变体：

```json
{
  "researchQuery": "AI芯片市场格局与竞争态势",
  "engineQueries": {
    "gptResearcher": "AI芯片 NVIDIA AMD 技术架构 CUDA ROCm 性能对比 开源框架",
    "storm": "AI芯片市场格局 主要厂商 市场份额 商业模式 竞争策略",
    "dzhng": "AI芯片成本 TCO 供应链风险 替代方案 实施路径"
  }
}
```

**风险判断**：这个改动**复杂度较高**，Stage 1 辩论者需要理解三个引擎的定位差异才能写出合适的查询。**建议作为 Phase 2 迭代**（sourceProfile 的 engineQueries 字段），Phase 1 仅做 sourceProfile 布尔标记。

**Phase 1 替代方案**：Stage 2 基于 `sourceProfile` 自动派生 engine-specific queries——纯 web 的分支给 GPT Researcher 加"技术方案 架构"后缀，学术分支加"论文 综述 研究进展"后缀，市场分支给 STORM 加"市场 竞品 格局"后缀。这避免了 Stage 1 的认知负担，但损失了定制化精度。

---

## 2. Stage 2 三引擎调用提示词丰富化

### 2.1 GPT Researcher 优化

#### 2.1.1 RETRIEVER 配置（全局变更）

**改什么**：将 GPT Researcher 服务的 `RETRIEVER` 环境变量从默认的 `tavily` 改为 `tavily,arxiv,semantic_scholar`。

**为什么**：当前仅使用 tavily（通用 web），未启用 GPT Researcher 内置的 20+ 检索器中的学术检索器。学术检索器是 GPT Researcher 与 STORM/dzhng 的核心差异化能力。

**怎么改**：在 GPT Researcher 启动配置中设置 `RETRIEVER=tavily,arxiv,semantic_scholar`。这是**一次性全局配置变更**，不是 per-request 参数。GPT Researcher 的 POST /report/ API 不接受 RETRIEVER 参数（RETRIEVER 是环境变量，仅在服务启动时读取）。

**成本/复杂度影响**：
- Token 成本：每个 GPT Researcher 调用增加 20-40%（学术搜索返回更多结果，增加 LLM 处理量）
- 延迟：每个搜索增加 2-5 秒（arxiv/semantic_scholar API 响应时间）
- 复杂度：零（仅环境变量变更，不修改代码）

**失败模式与降级**：
| 失败场景 | 表现 | 降级路径 |
|---------|------|---------|
| arxiv API 不可用 | arxiv 检索器返回空结果 | tavily 结果正常返回，学术论文缺失，RA_BRANCH 用 semantic_scholar MCP 补充 |
| semantic_scholar API 限流 | 部分结果缺失 | tavily 结果正常，学术覆盖不完整 |
| 检索器返回结果格式异常 | GPT Researcher 内部处理失败 | 整个 report 生成失败 → workflow.js 的 catch 块捕获 → 用空字符串继续 |
| 多检索器合并导致结果过多 | 报告过长，token 超限 | 设置 DEEP_RESEARCH_DEPTH=1 限制递归深度 |

**核心风险**：RETRIEVER 是全局配置，无法按分支选择性启用。如果 arxiv API 不稳定，会影响**所有** GPT Researcher 调用（包括不需要学术论文的分支）。这是本方案中**风险最高的单点变更**。

**缓解措施**：
1. 在 GPT Researcher 服务前加一层健康检查：定期 ping arxiv/semantic_scholar API，连续失败时自动回退到 RETRIEVER=tavily
2. 在 workflow.js 中增加 GPT Researcher 调用重试：如果单次调用失败，重试一次（当前无重试机制）
3. 监控 arxiv/semantic_scholar 的响应时间，超过阈值时告警

**非学术分支噪声缓解（回应 opt-debater-2 Q2）**：
由于 RETRIEVER 是全局配置，所有分支（包括不需要学术论文的市场分析/社交媒体分支）都会触发 arxiv/semantic_scholar 搜索。缓解方案：
- 在 task query 前添加引导语：对于 sourceProfile.academic=false 的分支，task 前缀改为 `"Focus on practical industry information, market data, and business analysis. Academic papers are supplementary context only. " + originalQuery`
- 这引导 GPT Researcher 的 LLM 在整理报告时降低学术结果的优先级
- 预估不相关学术结果占检索总量 10-15%，token 额外开销约 +5-10%（非 opt-debater-2 估算的 50%），因为语义相似度排序会将不相关结果排在末尾

#### 2.1.2 report_type 动态选择

**改什么**：从硬编码 `"research_report"` 改为基于分支 `sourceProfile` 动态选择。

| 条件 | report_type | 说明 |
|------|-----------|------|
| sourceProfile.academic=true | `"deep"` | 启用递归树状探索，**DEEP_RESEARCH_DEPTH=1**（最浅深度，成本增幅约 20-30%） |
| sourceProfile.academic=false | `"research_report"` | 当前行为，不改变 |
| 分支含多个 sourceProfile 标记 | `"deep"` | 多源检索需要更深的覆盖，DEPTH=1 |

**为什么**：`deep` 模式使用递归树状探索，自动生成子查询并深度挖掘，比 `research_report` 更适合需要多源覆盖的学术/技术分支。

**优先级调整**（回应 opt-debater-1 Q2）：原方案将 deep 模式列为 P3（谨慎），现调整为 **P2**。理由：
- deep 模式是 GPT Researcher 与 STORM/dzhng 的核心差异化能力，不应无限期延迟
- DEEP_RESEARCH_DEPTH=1（最浅深度）的成本增幅远低于 DEPTH=2-3（预估 +20-30% vs +50-100%）
- 门控条件（sourceProfile.academic=true）确保只有学术/技术分支触发，避免全局成本爆炸

**风险**：
- `deep` 模式的 token 消耗是 `research_report` 的 1.2-1.3x（DEPTH=1），而非之前估算的 1.5-2x
- `deep` 模式执行时间更长（当前超时 30×30s=15min，DEPTH=1 约需 10-12min，仍在范围内）
- 如果 Stage 1 过度标记 sourceProfile.academic=true，所有分支都走 deep 模式 → 成本爆炸

**降级**：
- 在 workflow.js 中增加分支级 `report_type` 决策逻辑，默认 `research_report`，仅当 sourceProfile.academic=true 且分支数 ≤3 时才启用 `deep`
- 如果 GPT Researcher 返回超时，重试时降级为 `research_report`

#### 2.1.3 tone 动态选择

**改什么**：从硬编码 `"Objective"` 改为基于分支性质选择。

| 分支性质 | tone | 理由 |
|---------|------|------|
| 技术架构/选型 | `"Analytical"` | 需要分析性语气 |
| 市场/竞品 | `"Comparative"` | 需要对比视角 |
| 综述/科普 | `"Objective"` | 中性客观，当前默认 |
| 风险评估 | `"Critical"` | 需要批判性审视 |

**成本**：零（tone 仅影响 LLM 写作风格，不增加搜索量）。

#### 2.1.4 task 后缀定制化

**改什么**：从硬编码 `"技术方案 架构 技术栈 开源工具"` 改为基于 Issue Tree 分支的 sourceProfile 派生。

**派生规则**：
```javascript
function deriveTaskSuffix(sourceProfile) {
  const parts = []
  if (sourceProfile.academic) parts.push('论文 综述 研究进展 学术文献')
  if (sourceProfile.official) parts.push('官方文档 技术规范 白皮书')
  if (sourceProfile.forum) parts.push('社区讨论 实践经验 问题反馈')
  if (sourceProfile.social) parts.push('行业动态 社交媒体讨论')
  if (parts.length === 0) parts.push('技术方案 架构 技术栈 开源工具') // fallback to current
  return parts.join(' ')
}
```

**风险**：硬编码后缀的移除可能导致 GPT Researcher 的 query 规划逻辑产生不同的行为（当前后缀经过了调试优化）。**建议保留当前后缀作为 fallback**，仅在 sourceProfile 明确标注时替换。

### 2.2 STORM 优化

#### 2.2.1 参数增强

**改什么**：STORM 调用增加 `tone`、`max_sections`、`depth` 参数。

当前调用：
```json
{"task": "...", "model": "deepseek-v4-pro", "max_tokens": 16384}
```

优化后：
```json
{
  "task": "...",
  "model": "deepseek-v4-pro",
  "max_tokens": 16384,
  "tone": "Analytical",
  "max_sections": 8,
  "depth": "standard"
}
```

**参数决策逻辑**：
| 分支性质 | tone | max_sections | depth |
|---------|------|-------------|-------|
| 市场/竞品 | Comparative | 10 | standard |
| 技术架构 | Analytical | 8 | standard |
| 综述/科普 | Objective | 6 | standard |
| 风险评估 | Critical | 8 | deep |

**成本控制**：`max_sections` 是最重要的成本控制参数——每增加一节，STORM 的 LLM 调用量线性增加。当前默认（无限制）可能产出 15-20 节。设置 `max_sections=8` 可将输出长度控制在可管理范围。

**风险**：
- STORM 的 depth=deep 模式可能大幅增加执行时间
- 当前无 STORM 超时后的重试机制
- STORM 的 Perspective-Guided 提问在 JinaRM 环境下可能不如 You.com/Bing 环境丰富

**降级**：
- depth=deep 超时 → 回退 depth=standard
- STORM 服务不可用 → 标注维度缺失，GPT Researcher + dzhng 继续（当前已有此降级）

### 2.3 dzhng 优化

#### 2.3.1 depth/breadth 提升

**改什么**：从 `depth=2, breadth=2`（推荐范围最低端）提升到 `depth=3, breadth=4`（推荐范围中位）。

**分档策略**：
| 分支复杂度 | depth | breadth | 说明 |
|-----------|-------|---------|------|
| 简单（单一事实查询） | 2 | 3 | 当前行为 |
| 中等（技术对比/选型） | 3 | 4 | 推荐中位 |
| 复杂（多维度评估） | 4 | 5 | 推荐上端 |

**成本影响**：
- depth=3,breadth=4 的 API 调用量约为 depth=2,breadth=2 的 3-4x（递归树扩展）
- 执行时间：depth=2 约 2-5min，depth=3 约 5-10min，depth=4 约 10-20min
- 当前 curl --max-time 300（5 分钟），depth=3 可能超时

**降级**：
- 增加 curl --max-time 到 600（10 分钟）
- 如果 dzhng 超时，用已有结果（dzhng 是流式？不，是同步 POST）
- 如果 dzhng 完全失败，RA_BRANCH 用 search-gateway 补充

#### 2.3.2 task 后缀定制化

**改什么**：从硬编码 `"成本 ROI 风险 实施路径"` 改为基于 sourceProfile 派生。

**派生规则**：类似 GPT Researcher 的 taskSuffix 派生，但方向偏 "成本 风险 实施"（dzhng 的定位是子问题深挖）。

---

## 3. RA_BRANCH 多源分层检索

### 3.1 当前状态

RA_BRANCH agent 使用 search-gateway MCP（web_search/web_fetch）进行 web 搜索，验证假设。来源评级为 A/B/C/D 四级。不支持学术论文搜索，不支持多源分层。

### 3.2 多源检索策略

**改什么**：RA_BRANCH prompt 增加基于 `sourceProfile` 的分层检索指令。

**检索层次**：
```
Layer 1 (A-priority): 学术论文 + 官方文档
  - 学术：semantic_scholar_search_papers（MCP 工具，200M+ 论文）
  - 官方：web_search + site:domain 过滤
  - 来源自动评级为 A

Layer 2 (B-priority): 行业报告 + 官方网站
  - web_search mode=auto + 行业关键词
  - 来源评级 B（知名机构/上市公司）

Layer 3 (C-priority): 论坛讨论 + 技术博客 + 社交媒体
  - web_search mode=deep + 社区关键词
  - 来源评级 C（行业媒体）或 D（自媒体）
```

**RA_BRANCH prompt 新增指令**（追加到现有 prompt 的 "任务（What）" 部分）：
```
8. 多源分层检索（基于 sourceProfile）：
   - 如果分支 sourceProfile.academic=true：
     a. 首先使用 semantic_scholar_search_papers 搜索相关论文
     b. 论文结果自动评级为 A（.edu 来源）
     c. 然后用 web_search 搜索补充信息
   - 如果分支 sourceProfile.official=true：
     a. 使用 web_search 定向搜索官网（site: 过滤器）
     b. 官方文档评级为 A 或 B
   - 如果 sourceProfile 全部为 false（或缺失）：
     a. 使用当前 web_search 行为（向后兼容）
```

### 3.3 来源评级强化

**改什么**：来源评级规则增加自动判定逻辑。

**新增规则**：
| 来源类型 | 自动评级 | 理由 |
|---------|---------|------|
| arxiv.org 论文 | A | .edu 顶级学术预印本 |
| semantic_scholar 论文 | A | 学术数据库 |
| .gov 域名 | A | 政府来源 |
| .edu 域名 | A | 教育机构 |
| 知名公司官网 (.com) | B | 需人工判定是否为上市公司 |
| 行业媒体 | C | 权威性低于官方/学术 |
| Reddit/HN/论坛 | D | 用户生成内容，需交叉验证 |

**风险**：自动评级可能过于宽松（如所有 arxiv 论文都评 A，但 arxiv 预印本未经同行评审）。**缓解**：在评级规则中区分 arxiv 预印本（A-）和 peer-reviewed 期刊论文（A）。

### 3.4 成本与复杂度评估

**RA_BRANCH 成本增加**：
- semantic_scholar_search_papers 调用：每次 0 token（MCP 工具调用本身不消耗 LLM token），但搜索结果增加 prompt 长度
- 每个分支增加 1-3 次 semantic_scholar 调用（基于 sourceProfile）
- 预估每个 RA_BRANCH agent 的 token 消耗增加 30-50%

**复杂度**：
- 增加 ~20 行 prompt 指令（RA_BRANCH_PROMPT 当前约 70 行）
- 不增加新的 agent 或 workflow 阶段
- 不改变 RA_BRANCH_SCHEMA（sourceProfile 信息通过上下文注入）

---

## 4. 综合成本/风险/降级评估

### 4.1 Token 成本预估

| 变更 | 增量 | 触发条件 |
|------|------|---------|
| GPT Researcher RETRIEVER=+arxiv,+semantic_scholar | +20-40% | 全局，所有调用 |
| GPT Researcher report_type=deep | +50-100% | sourceProfile.academic=true 的分支 |
| dzhng depth=3,breadth=4 | +200-300% | 所有调用（基线提升） |
| STORM max_sections=8 | -10-20% | 所有调用（相比无限输出反而减少） |
| RA_BRANCH semantic_scholar | +30-50% | sourceProfile.academic=true 的分支 |

**总成本预估**（按典型 5 分支场景）：
- 当前基线：约 500K-800K tokens/run
- 优化后（sourceProfile 保守标记）：约 650K-1.1M tokens/run（+30-40%）
- 优化后（sourceProfile 激进标记）：约 900K-1.6M tokens/run（+80-100%）
- 最坏情况：约 2x 当前成本

### 4.2 单点故障分析

| 组件 | 故障影响 | 降级路径 |
|------|---------|---------|
| GPT Researcher (arxiv API 不可用) | 学术检索结果缺失 | tavily 结果正常，RA_BRANCH 用 semantic_scholar 补充 |
| GPT Researcher (deep 模式超时) | 该分支 deep report 缺失 | 重试用 research_report，RA_BRANCH 替代 |
| dzhng (depth=3 超时 10min) | 子问题深挖结果缺失 | 用已有结果，RA_BRANCH 补充 |
| STORM (depth=deep 超时) | 多视角分析缺失 | 回退 depth=standard |
| RA_BRANCH (semantic_scholar MCP 不可用) | 学术论文验证缺失 | 用 web_search 替代，标注"学术论文未验证" |

**关键**：没有新增单点故障。所有增强都是"best effort"——失败时回退到当前行为，不阻塞流程。

### 4.3 向后兼容性

| 变更 | 向后兼容 | 说明 |
|------|---------|------|
| Issue Tree +sourceProfile | ✅ 完全兼容 | 可选字段，缺失时默认 web-only |
| RETRIEVER 全局配置 | ✅ 兼容 | 增加学术检索器，不改变 web 检索行为 |
| report_type 动态选择 | ✅ 兼容 | 默认 research_report，仅条件触发 deep |
| dzhng depth/breadth 提升 | ⚠️ 行为变更 | 默认值改变，但输出质量提升 |
| RA_BRANCH 多源检索 | ✅ 兼容 | sourceProfile 缺失时回退当前行为 |

### 4.4 实施优先级（风险排序，Round 2 修订）

| 优先级 | 变更 | 风险等级 | 理由 |
|--------|------|---------|------|
| P0 (立即) | task 后缀定制化 + tone 动态选择 | LOW | 纯字符串替换/参数选择，零风险 |
| P0 (立即) | STORM max_sections=8 | LOW | 减少输出长度，反而降低成本 |
| P1 (本轮) | Issue Tree +sourceProfile（含 academicHints）**+ Stage 2 消费** | LOW | 可选字段，schema+consumer 同 phase 交付 |
| P1 (本轮) | dzhng depth=3,breadth=4 | MEDIUM | 需增加超时，但收益明确 |
| P2 (下轮) | RA_BRANCH 多源检索（prompt 增强 + sourceType schema） | MEDIUM | 需 prompt 修改 + 测试 |
| P2 (下轮) | GPT Researcher RETRIEVER=tavily,arxiv,semantic_scholar | HIGH | 全局影响，需监控 + task 引导语缓解噪声 |
| P2 (下轮) | GPT Researcher report_type=deep (DEEP_RESEARCH_DEPTH=1) | MEDIUM | 仅学术分支启用，成本可控（+20-30%） |
| P3 (按需) | Issue Tree engineQueries 字段（替代自动派生后缀） | MEDIUM | 需 Stage 1 辩论者 prompt 显著修改 |
| P3 (按需) | dzhng /api/generate-report 端点 | LOW | 当前 /api/research 已满足需求 |
| P3 (按需) | STORM depth=deep | MEDIUM | 按分支条件启用，需先验证 standard 效果 |

### 4.5 关键风险预警

1. **RETRIEVER 全局变更的连锁影响**：如果 arxiv/semantic_scholar API 不稳定，会影响所有 GPT Researcher 调用——包括不需要学术论文的分支。建议先在 staging 环境运行 1 周，监控成功率后再推广到生产。

2. **deep 模式的成本失控**：`report_type=deep` 的 token 消耗难以预测（递归子查询数量取决于搜索结果质量）。建议先硬编码 `DEEP_RESEARCH_DEPTH=1`（最浅深度），验证效果后再逐步提升。

3. **dzhng depth=4 的超时风险**：当前 --max-time=300（5min），depth=3 约 5-10min。建议先提升 --max-time 到 600，在日志中记录实际执行时间，收集数据后再决定 depth=4 是否可行。

4. **sourceProfile 过度标记风险**：如果 Stage 1 辩论者将所有分支的所有 sourceProfile 字段都标为 true，门控失效。需在 Stage 2 入口增加合理性校验（每个分支最多 3 个来源类型标记）。

5. **semantic_scholar MCP 的可用性**：需确认 search-gateway MCP 的 semantic_scholar_search_papers 工具在当前环境中可用。如果不可用，学术搜索只能依赖 GPT Researcher 的 RETRIEVER 配置。

---

## 5. 实施路线图（风险渐进，Round 2 修订）

### Phase 1（本周，低风险变更）
- [ ] Issue Tree schema 增加可选 sourceProfile 字段（含 academicHints）**+ Stage 2 消费逻辑**（合并交付，回应 opt-debater-1 Q3）
- [ ] task 后缀从硬编码改为基于 sourceProfile 派生（分支 sourceProfile 缺失时使用当前硬编码）
- [ ] tone 动态选择（hardcoded mapping，不依赖 sourceProfile）
- [ ] STORM 增加 max_sections=8 参数
- [ ] dzhng depth=3,breadth=4，curl --max-time 提升到 600

### Phase 2（下周，需测试+监控）
- [ ] GPT Researcher RETRIEVER=tavily,arxiv,semantic_scholar（全局配置 + task 引导语缓解噪声）
- [ ] GPT Researcher report_type=deep 按 sourceProfile.academic 条件启用，DEEP_RESEARCH_DEPTH=1
- [ ] RA_BRANCH prompt 增加 sourceProfile 驱动的多源检索指令 + sourceType schema 字段
- [ ] 来源评级增加自动判定规则（学术论文→A 级优先）
- [ ] 增加 GPT Researcher 调用重试机制（当前无重试）
- [ ] 增加学术检索健康检查（监控 arxiv/semantic_scholar API 可用性）

### Phase 3（2 周后，按需）
- [ ] Issue Tree engineQueries 字段（替代 Phase 1 的自动派生后缀，回应 opt-debater-2 Q3）
- [ ] dzhng /api/generate-report 端点（当前仅用 /api/research）
- [ ] STORM depth=deep 按分支条件启用
- [ ] 收集 Phase 1+2 的成本数据，决定是否提升 DEEP_RESEARCH_DEPTH 到 2

---

## 6. Round 2 辩论修订记录

### 6.1 来自 opt-debater-1 的质疑

| # | 质疑 | 判定 | 修订内容 |
|---|------|------|---------|
| 1 | sourceProfile 纯布尔标记无法提供足够检索语义 | Partially Adopted | 增加可选 `academicHints` 字符串字段，提供学术检索关键词方向 |
| 2 | report_type=deep 被列为 P3 过于保守 | Partially Adopted | deep 模式从 P3 提升到 P2，约束 DEEP_RESEARCH_DEPTH=1 |
| 3 | Phase 1 仅 schema 变更制造死代码 | Adopted | 合并 Phase 1（schema）+ Phase 2（consumer）为单 phase 交付 |

### 6.2 来自 opt-debater-2 的质疑

| # | 质疑 | 判定 | 修订内容 |
|---|------|------|---------|
| 1 | sourceProfile 布尔字段信息密度过低 | Partially Adopted | 同 opt-debater-1 Q1，增加 `academicHints` 字段 |
| 2 | RETRIEVER 全局配置向非学术分支引入噪声 | Partially Adopted | 增加 task 引导语缓解方案，补充成本分析（+5-10% 非 50%） |
| 3 | Phase 1 自动派生引擎查询是硬编码变体 | Partially Adopted | 承认自动派生为过渡方案，Phase 3 规划 engineQueries 字段 |

### 6.3 我向其他辩手提出的质疑

**向 opt-debater-1（4 条）**：
1. RETRIEVER 环境变量通过 curl 子进程设置是技术不可行（CRITICAL）
2. computeEngineParams 的 dominantType 启发式在混合场景下不确定（HIGH）
3. 方案缺少成本门控和降级路径（HIGH）
4. researchSources 自由文本缺乏结构约束（MEDIUM）

**向 opt-debater-2（4 条）**：
1. RETRIEVER 环境变量通过 bash 子进程设置是技术不可行（CRITICAL）
2. retrievalDirections 结构复杂度对 Stage 1 辩论者认知负担过重（HIGH）
3. dzhng depth=4,breadth=6 成本接近 10 倍增长，未提供成本分析（HIGH）
4. 来源类型配额强制可能造成浪费（HIGH）

### 6.4 未解决的立场分歧

| 分歧点 | 我的立场 | 对方立场 | 状态 |
|--------|---------|---------|------|
| Stage 1 检索方向粒度 | 布尔标记 + 可选 short hint（sourceProfile） | opt-debater-2: 完整 retrievalDirections 含 queries 数组 | 需 Leader 裁决 |
| RA_BRANCH 来源配额 | 建议性配额 + 豁免条件 | opt-debater-2: 强制配额 + 标注未满足原因 | 需 Leader 裁决 |
| computeEngineParams 可行性 | 枚举不足 + 混合场景不确定 | opt-debater-1: dominantType 统计法 | 需 Leader 裁决 |
| RETRIEVER per-request 切换 | 技术上不可行（全局 env var） | opt-debater-1/2: 均依赖 curl 子进程 env | 需 Leader 裁决（技术事实） |