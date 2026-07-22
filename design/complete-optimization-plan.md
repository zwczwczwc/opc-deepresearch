# OPC DeepResearch 优化方案（完整版）

**日期**: 2026-07-16
**状态**: 待实现
**基础**: 11 项调研（权威理论/任务粒度/置信度/并行策略/任务拆分评审）+ 用户三段设计 + 四原则

---

## 一、设计原则（用户确立）

1. **三段流程**：①主会话方案设计+多轮反问 ②多 deepresearch 按任务派发 ③汇总
2. **多轮反问**：调研方案设计阶段，Leader 提方案→用户调整→直到通过
3. **任务粒度**：调度层派发子课题（≈小标题级），引擎接收后自己 Plan-and-Solve 拆解，不人为过细
4. **置信度驱动并行**：置信度=重要性×可查性（非单维度事实可查性）。高置信度多路并行
5. **链接防幻觉**：所有结论+参考资料附明确链接

## 二、并行策略（调研结论）

| 场景 | 策略 | 成本 | 降错 |
|------|------|------|------|
| 默认 | 单路 | 1x | 基线 |
| 需降错 | **异引擎 2 路（GPT Researcher + STORM）** | 2-3x | 高（41.7% 幻觉减少实证） |
| 极致可靠性 | 三引擎全并行 | 3-5x | 最高 |
| 成本敏感+低风险 | 同引擎多路（必须配置 retriever/model 差异化） | 2-3x | 有限 |

**关键约束**（MAD 论文 arxiv 2601.19921）：同质化 agent 无权重更新无效（martingale），同引擎多路必须配置实质性差异（不同 retriever 子集 + 不同 LLM model + 不同 prompt 侧重）。

## 三、三段流程详细设计

### 第一段：主会话方案设计 + 多轮反问

**目标**：将用户问题转化为结构化调研方案，经多轮反问直到用户通过。

**流程**：
1. Leader 分析用户问题，判断是否需反问需求（背景/目标/范围/受众/格式/约束 6 维度，含 skip 条件）
2. Leader 产出**调研方案草案**：子课题列表（粒度≈小标题级，自然语言描述）+ 每子课题标注（置信度需求/建议引擎/建议并行策略）
3. **多轮反问**：Leader 向用户展示方案，用户提调整意见，Leader 修订，直到用户通过
4. 用户通过后，产出 `research-plan.json`（结构化调研方案）

**research-plan.json 结构**：
```json
{
  "meta": {"topic": "...", "createdAt": "...", "version": "v1"},
  "background": "...",
  "objective": "...",
  "subtasks": [
    {
      "id": "ST-1",
      "title": "vLLM 架构设计特点",  // 小标题级，自然语言
      "description": "调研 vLLM 的整体架构设计，包括 PagedAttention 内存管理、Continuous Batching 调度、v1 架构重写等核心设计决策及其技术原理",  // 自然语言子课题描述，非关键词堆砌
      "confidenceRequirement": "high",  // 重要性×可查性评估
      "confidenceRationale": "核心技术原理，事实可查（论文/文档），对选型决策重要",
      "factCheckability": "high",  // 事实可查性
      "importance": "high",  // 对报告重要性
      "suggestedEngine": "gpt-researcher",  // 建议主力引擎
      "parallelStrategy": "cross-engine-2",  // 单路/cross-engine-2/all-three
      "expectedOutput": "架构图解+技术原理+设计权衡"
    }
  ]
}
```

**置信度评估**（重要性×可查性两维度）：
- 重要性：该子课题对最终报告的影响（核心结论/关键汇总=高）
- 可查性：内容是否事实可查（技术/数学/代码/理论=高可查；观点/趋势=低可查但可能高重要性）
- 两者都高 → high（多路并行）
- 高重要性低��查 → high（多路并行+标注不确定性，多路降单点偏差）
- 高可查低重要性 → medium（单路+验证）
- 都低 → low（单路）

**反问触发**：每次 Leader 产出/修订方案后，向用户展示并询问"这个方案可以吗？有需要调整的吗？"，直到用户明确通过。

### 第二段：多 deepresearch 调研

**目标**：按 research-plan.json 派发子课题，引擎内部自己拆解，按置信度选并行策略。

**流程**：
1. 读取 research-plan.json
2. 对每个子课题，按 parallelStrategy 派发：
   - `single`：单路 GPT Researcher（或按 suggestedEngine）
   - `cross-engine-2`：GPT Researcher + STORM 并行
   - `all-three`：三引擎全并行
   - `same-engine-2`：2 个 GPT Researcher（配置差异化：不同 retriever/model）
3. 每路引擎 task = **该子课题的自然语言 description + 上下文背景**（非全局问题+硬编码后缀）
4. 引擎内部 Plan-and-Solve 自己拆解（GPT Researcher breadth/depth、dzhng 递归、STORM 多视角）
5. 每路返回报告（含链接引用）

**引擎调用改造**（解决 CRITICAL-1）：
- **当前**：`task = CLIENT_QUESTION + "技术方案 架构 技术栈 开源工具"`（全局问题+硬编码后缀，忽略 Issue Tree）
- **改为**：`task = subtask.description + "\n背景：" + research-plan.background + "\n目标：" + research-plan.objective`
- 每子课题独立调用，task 基于该子课题，非全局

**GPT Researcher 学术检索启用**（解决综述检索缺口）：
- docker-compose.jina.yml：`RETRIEVER: jina,arxiv,semantic_scholar`（保留 jina web + 增学术）
- 重启容器（无运行任务时）
- 学术子课题（factCheckability=high）的 GPT Researcher 自动用学术 retriever

**引擎参数按子课题性质选择**：
- 学术/技术子课题 → GPT Researcher report_type=research_report, tone=Objective
- 市场/竞品子课题 → STORM（百科多视角）
- 深挖/成本子课题 → dzhng depth=3/breadth=4
- 综述子课题 → GPT Researcher report_type=deep（Phase 2）

### 第三段：汇总

**目标**：多路结果置信度加权投票 + Judge 裁决，产出最终报告。

**流程**：
1. 每子课题的多路结果收集
2. **置信度加权汇总**：
   - 单路：直接采用，标注置信���
   - 多路：置信度加权投票（每路引擎输出校准置信度）+ 交叉验证（标注一致/分歧/单路提及）
   - 分歧项：Judge 裁决（Leader opus 主会话，基于证据+链接）
3. 跨子课题整合（RA_MERGE 角色）：消除重复、补缺口、理逻辑
4. 领域分析（DS 角色）：深度分析
5. 报告撰写（RW 角色）：金字塔结构，所有结论附链接
6. 对抗审查（Stage 3，3 adversarial-debater）：Blue Team 事实核查+链接验证 / DA 反对 / Pre-mortem 失败回溯
7. Leader 裁决产出 final-report

**链接防幻觉强制**：
- 所有引擎/agent prompt 含"所有结论附可追溯 URL，禁止编造，搜索无果标注'未找到'"
- Stage 3 Blue Team 专项核查 URL 真实性（本次 E2E 已验证有效，查出 2 个 404+1 不可验证 CVE）

---

## 四、交接 prompt 模板改造（解决评审 2 CRITICAL + 3 HIGH）

### 4.1 research-plan.json 替代 issue-tree.json（解决 CRITICAL-2 + HIGH-1/2）

**当前 issue-tree.json branch**：branchName/researchQuery（关键词堆砌）/description
**改为 research-plan.json subtask**：title（小标题级）/description（自然语言）/confidenceRequirement/factCheckability/importance/suggestedEngine/parallelStrategy/expectedOutput

**SL debater prompt 改造**（teammate-debate-design.md L153-176）：
- Issue Tree 产出要求增加：每个分支产出自然语言子课题描述（非关键词堆砌）
- 增加置信度标注指导：评估每个子课题的重要性×可查性
- 增加建议引擎/并行策略指导

### 4.2 引擎调用 task 基于 subtask（解决 CRITICAL-1）

**当前**（workflow.js L1404）：`task = escapedQuery + "技术方案 架构 技术栈 开源工具"`
**改为**：`task = subtask.description + 背景上下文`

新增 `callEnginesPerSubtask(subtasks)` 替代 `callDeepResearchEnginesByDimension`：
- 每子课题按 parallelStrategy 派发引擎
- task 基于该子课题 description
- 返回 per-subtask 引擎报告

### 4.3 RA_BRANCH 收分支级报告（解决 HIGH-3）

**当前**：RA_BRANCH 收全局三引擎维度报告
**改为**：RA_BRANCH 收该分支对应的引擎报告（per-subtask）

### 4.4 防梯度消失（解决 MEDIUM）

**当前**：RA_MERGE/DS/RW 仅接收上游 summary
**改为**：接收上游 mdFilePath（完整内容），prompt 明确"用 Read 工具读取上游完整 md 文件"

---

## 五、改动清单

| # | 文件 | 改动 | 量 |
|---|------|------|-----|
| 1 | docker-compose.jina.yml | RETRIEVER: jina,arxiv,semantic_scholar | 1 行 + 重启 |
| 2 | teammate-debate-design.md | SL debater prompt 增自然语言子课题+置信度标注 | ~30 行 |
| 3 | SKILL.md | Stage 0 改为"方案设计+多轮反问"，产出 research-plan.json | ~50 行 |
| 4 | workflow.js | callEnginesPerSubtask 替代全局调用 + task 基于 subtask | ~150 行 |
| 5 | workflow.js | RA_BRANCH 收分支级报告 | ~20 行 |
| 6 | workflow.js | RA_MERGE/DS/RW 防梯度消失（Read 完整 md） | ~30 行 |
| 7 | workflow.js | 第三段置信度加权汇总 + Judge 裁决 | ~80 行 |
| **合计** | | | **~360 行 + 1 行配置** |

## 六、降级路径

1. research-plan.json 子课题缺置信度标注 → 默认 medium 单路
2. GPT Researcher 学术检索超时 → 降级纯 web
3. STORM/dzhng 超时 → 标注缺失
4. callEnginesPerSubtask 异常 → 回退 callDeepResearchEnginesByDimension
5. 多路结果全失败 → 该子课题标注"研究失败"
6. RETRIEVER 配置失败 → 回退 jina

## 七、验证计划

实现后用 LLM 推理框架综述课题重跑 E2E，对比：
1. 是否检索到综述论文（arxiv:2506.21901 等，来自 GPT Researcher 学术 retriever）
2. 各框架特点是否系统梳理（基于论文综述）
3. 来源评级是否含 A 级论文
4. 高置信度子课题是否多路并行（GPT Researcher + STORM）
5. 多路结果是否交叉验证
6. 链接引用是否真实可访问（Stage 3 Blue Team 核查）
7. 综述部分是否详实（发展历史+各框架特点优势系统对比）

## 八、与当前架构的关系

**保留**：
- Stage 1 SL 框架对抗（3 adversarial-debater，已验证有效）
- Stage 3 RW 结论对抗（3 adversarial-debater，已验证有效）
- adversarial-debater agent（P1-4 修复新建）
- workflow.js Stage 2 框架（RA_BRANCH/RA_MERGE/DS/RW）

**改造**：
- Stage 0 需求澄清 → 方案设计+多轮反问（产出 research-plan.json）
- Stage 2 三引擎全局维度分工 → per-subtask 按置信度派发
- Issue Tree → research-plan（增置信度/引擎/并行字段，researchQuery 改自然语言）
- 交接 prompt 防梯度消失

**新增**：
- 第三段置信度加权汇总 + Judge 裁决
- GPT Researcher 学术检索启用

---

## 九、待确认

1. **第一段反问的交互形式**：Leader 产出方案后，是阻塞等用户回复，还是异步？建议阻塞（多轮反问需要实时交互）
2. **置信度评估主体**：Leader 评估还是用户确认？建议 Leader 评估+用户可在反问中调整
3. **多路并行的默认触发**：高置信度子课题默认 cross-engine-2，还是用户在反问中指定？建议默认 cross-engine-2，用户可调
4. **实现顺序**：Phase 1（docker 配置+research-plan+引擎调用改造）→ Phase 2（deep 模式+多路汇总）？建议分 Phase

完整方案文档：`/tmp/shared/opc-deepresearch/opc-opt-20260716/complete-optimization-plan.md`
