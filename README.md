# OPC DeepResearch

**OPC 顾问式深度调研系统** -- 从模糊客户问题到可执行决策建议的闭环。

> 顾问价值 = 决策建议质量（内容）+ 沟通叙事（结构）

---

## 定位

全业界 DeepResearch 产品（OpenAI/Gemini/Perplexity/STORM/GPT Researcher）均为 **L1 知识综述型** -- 它们止步于"生成报告"。OPC 是唯一包含 **L2/L3 决策转化层**的顾问式系统，在知识综合之上叠加了决策建议、对抗验证和沟通叙事三个差异化能力。

| 层级 | 定义 | 代表产品 | OPC |
|------|------|---------|-----|
| **L1 纯知识综合型** | 信息收集、整合、综述 | STORM, GPT Researcher, OpenAI DR, Gemini DR, Perplexity DR | Stage 0-4（知识综合基线） |
| **L2 评估+建议型** | 在知识综合基础上产出评估、比较、建议 | **业界空白** | Stage 0-5 完整流程 |
| **L3 纯决策型** | 客户已有情报，直接进行决策分析与建议 | **业界空白** | Stage 0-5 完整流程 |

**核心差异**：OPC 不只告诉你"发现了什么"，更告诉你"应该做什么、为什么、怎么做"。

---

## 架构概览

OPC 采用 **混合架构**：DAG 主体（确定性可复现）+ 外挂 teammate（多轮辩论，深度增强）。

### 5 阶段流程

```
问题定义 → 假说调研 → 决策转化 → 可行方案 → 沟通叙事
(Stage 0)   (Stage 1-2)  (Stage 5)   (Stage 5d)  (Stage 4/5d)
```

| 阶段 | 名称 | 职责 | 执行方式 |
|------|------|------|---------|
| Stage 0 | 方案设计 + 反问 | 6 维度反问澄清需求，产出 research-plan.json | Leader 主会话（交互式）或读取已有 plan（非交互式） |
| Stage 1 | SL 框架对抗 | 3 视角（乐观/悲观/中性）构建 Issue Tree，Chamberlin 多元工作假设 | Workflow parallel 3 视角 + pipeline 合并（纯 DAG），或 teammate 辩论（--enable-debate） |
| Stage 2 | 中间研究 | 三引擎（GPT Researcher/STORM/dzhng）并行研究，产出 research-report.md | Workflow pipeline（5 子阶段：引擎调用 -> RA -> DS -> RW） |
| Stage 3 | RW 结论对抗 | 3 视角（Blue Team/Devil's Advocate/Pre-mortem）审查 + 质量门控 + 修补 | Workflow parallel 3 reviewer + pipeline 裁决（纯 DAG），或 teammate 辩论（--enable-debate） |
| Stage 4 | 输出 | 最终报告 + result JSON 写入输出目录 | 自动化（Bash + Write） |
| Stage 5 | 决策转化 | Cynefin 情境诊断 + EtD 12 准则评估 + MCDA 排序 + decision-brief | 工具 scaffold（python）+ Leader 高阶推理（仅 L2/L3，仅 deep tier） |

详细架构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

### 两种运行模式

| 模式 | 触发条件 | 质量预期 | 适用场景 |
|------|---------|---------|---------|
| **纯 DAG** | `--enable-debate=false`（默认） | ~80% | 开源/CI 可复现、快速验证 |
| **DAG + 外挂** | `--enable-debate=true` | ~95% | OPC 生产、深度决策建议 |

纯 DAG 模式用 `parallel + pipeline` 替代实时辩论，牺牲多轮往返涌现的深度质疑，换取确定性可复现。外挂 teammate 通过 `SendMessage` 实现 2 轮横向辩论补偿深度。

---

## 快速开始

### 前置依赖

| 依赖 | 版本要求 | 说明 |
|------|---------|------|
| **Claude Code CLI** | v2.1.181+ | Workflow 工具 + agent() + SendMessage。安装：`npm install -g @anthropic-ai/claude-code` |
| **Python** | 3.11+ | 质量门控 + 决策转化脚本（标准库为主） |
| **Node.js** | 18+ | Workflow 脚本运行时（纯 ES module，无外部 npm 依赖） |
| **GPT Researcher** | 端口 8001 | 深度综述引擎（review-revision 循环 + 树递归） |
| **STORM** | 端口 8004 | 多视角研究引擎（Stanford OVAL） |
| **dzhng/deep-research** | 端口 8003 | 递归循环研究引擎 |
| **LLM 端点** | clawbot:11434 | 统一 LLM API（三引擎共用） |
| **search-gateway MCP** | -- | 网络搜索 + 网页抓取（jina + bocha） |

### 安装

```bash
# 克隆仓库
git clone https://github.com/opc-consulting/opc-deepresearch.git
cd opc-deepresearch

# 安装 Python 依赖（均为可选，脚本有 fallback）
pip install -r requirements.txt

# Node.js 无外部依赖（纯 ES module）
# package.json 仅用于项目元数据，无需 npm install
```

### 运行

#### 交互式（推荐：Leader 主会话 Stage 0 反问 -> run-dag.js）

在 Claude Code 主会话中调用 SKILL：

```
/opc-deepresearch "LLM 推理框架选型调研"
```

Leader 执行 Stage 0 多轮反问 -> 产出 research-plan.json -> 用户确认 -> 自动进入 run-dag.js。

#### 非交互式（传 research-plan.json -> run-dag.js）

```bash
# 使用示例 research plan
node run-dag.js \
  --researchPlanPath examples/research-plan-example.json \
  --tier standard \
  --runId opc-dr-$(date +%Y%m%d-%H%M%S)

# 直接传 JSON 参数
node run-dag.js \
  --question "LLM 推理框架选型调研" \
  --tier deep \
  --enableDebate true
```

#### run-dag.js 参数

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `--question` | string | -- | 研究课题（与 researchPlanPath 二选一） |
| `--researchPlanPath` | string | -- | research-plan.json 路径 |
| `--researchPlan` | object | -- | 内联 research plan JSON |
| `--runId` | string | opc-dr-no-runid | 运行 ID（用于输出文件命名） |
| `--enableDebate` | bool | false | 启用外挂 teammate 辩论 |
| `--taskType` | string | L2 | L1/L2/L3 |
| `--tier` | string | standard | light/standard/deep |
| `--budget` | object | {limit_usd:5} | 预算控制 |
| `--maxStage2Retries` | int | 1 | Stage 2 最大重试次数 |
| `--outputDir` | string | /tmp/shared/opc-output | 输出目录 |
| `--artifactsBase` | string | /tmp/shared/opc-deepresearch | 中间产物目录 |

### tier 说明

| tier | 阶段范围 | 预计耗时 | 适用场景 |
|------|---------|---------|---------|
| **light** | Stage 0+2+4 | 30-40 分钟 | 有界事实查询、对比 |
| **standard** | Stage 0+1+2+3+4 | 1-2 小时 | 标准深度调研 |
| **deep** | 全 5 阶段 + 多引擎并行 | 2-3 小时 | 深度论证分析（含决策转化） |

### --enable-debate 开关

纯 DAG 模式（`--enable-debate=false`，默认）将 Stage 1 和 Stage 3 的辩论替换为 parallel+pipeline DAG 执行，牺牲多轮辩论的涌现深度换取确定性可复现。

外挂模式（`--enable-debate=true`）在 DAG 主体之外附加 teammate 辩论：
- Stage 1：3 个 SL Debater 通过 `SendMessage` 进行 2 轮横向辩论
- Stage 3：3 个 RW Reviewer 通过 `SendMessage` 进行 2 轮横向辩论

详细辩论设计见 `teammate-debate-design.md`。

---

## 项目结构

| 文件 | 用途 |
|------|------|
| `run-dag.js` | 端到端 DAG 编排入口（Stage 0->5 串联 + tier 路由 + 预算控制） |
| `stage1-workflow.js` | Stage 1 SL 框架对抗 DAG 主体（parallel 3 视角 + pipeline 合并） |
| `workflow.js` | Stage 2 三引擎研究 Workflow 脚本（引擎调用 -> RA -> DS -> RW） |
| `stage3-workflow.js` | Stage 3 RW 结论对抗 DAG 主体（parallel 3 reviewer + pipeline 裁决） |
| `stage3c-patch-workflow.js` | Stage 3c 修补 DAG（gate_status 驱动条件分支） |
| `quality-gate.py` | Stage 3b 质量门控（cite-check + lint + independence audit） |
| `decision-gate.py` | Stage 5 决策转化工具（scaffold + MCDA + summary） |
| `auto-scorer.py` | E2E 报告自动评分（引用密度 + 逻辑结构 + 方法论忠实度等维度） |
| `stats-compute.py` | 多 roll-out 统计计算 |
| `conclusion-reproducibility-check.py` | 可重复性验证（跨运行结论一致性检测） |
| `n-rollout-runner.sh` | 批量 roll-out 运行器 |
| `etd-checklist.json` | GRADE EtD-inspired 12 准则检查清单 |
| `reviewer-checklist.json` | Stage 3 reviewer 检查维度清单 |
| `teammate-debate-design.md` | Stage 1/3 辩论流程设计（prompt 模板 + 裁决规则） |
| `agent-g-adversarial-framework.md` | 对抗式分析框架理论依据查证报告 |
| `SKILL.md` | 5 阶段完整定义 + 理论依据 + 执行约束（Claude Code Skill） |
| `schemas.js` | 9 角色 JSON Schema |
| `prompts.js` | 9 角色 Prompt 模板 |
| `examples/` | 示例文件（research-plan-example.json） |
| `docs/` | 文档（ARCHITECTURE.md, METHODOLOGY.md） |
| `test/` | 测试文件（unit-test.js） |
| `engines/` | 引擎配置（GPT Researcher/STORM/dzhng） |

完整文件索引见 [docs/ARCHITECTURE.md 附录 A](docs/ARCHITECTURE.md#附录-a-关键文件索引)。

---

## 方法论

OPC 的每个设计决策均可追溯到权威理论/框架/开源项目。核心理论依据包括：

| 理论 | 提出者 | 应用位置 |
|------|--------|---------|
| Multiple Working Hypotheses | Chamberlin, 1890 | Stage 1 SL 框架对抗（3 视角） |
| Analysis of Competing Hypotheses (ACH) | Heuer, 1999 | Stage 1 框架不确定性清单注入 Stage 2 |
| Strategic Assumption Surfacing and Testing (SAST) | Mason & Mitroff, 1981 | 全流程对抗性辩论验证假设 |
| Devil's Advocate | Schweiger et al., 1986 | Stage 3 RW 结论对抗 |
| Pre-mortem | Klein, 2007 | Stage 3 RW 结论对抗（失败倒推） |
| Cynefin Framework | Snowden & Boone, 2007 | Stage 5a 决策情境诊断 |
| GRADE EtD-inspired (de-medicalized) | GRADE Working Group, 2016 (adapted) | Stage 5b 12 准则结构化评估 |
| MCDA (AHP/TOPSIS) | Saaty, 1980 | Stage 5c 多方案定量排序 |
| Pyramid Principle / SCQA | Minto, 1987 | Stage 4 报告叙事结构 |
| MECE Issue Tree | McKinsey (Rasiel, 1999) | Stage 1 子课题分解 |

完整方法论（含理论追溯、参考文献、与业界产品的差异化分析）见 [docs/METHODOLOGY.md](docs/METHODOLOGY.md)。

---

## 测试

```bash
# 全部测试
npm test

# 单独运行
python3 test_quality_gate.py       # 质量门控单元测试
python3 test_decision_gate.py      # 决策转化单元测试
node test/unit-test.js             # Workflow 组件单元测试
bash integration_test.sh           # 集成测试（Stage 2 各子阶段产出验证）
```

---

## Docker

```bash
# 构建镜像
docker build -t opc-deepresearch:1.0.0 .

# 仅启动研究引擎（OPC 在主机运行）
docker compose --profile engines up -d

# 完整栈（含 OPC 容器）
docker compose --profile full up -d

# 在容器中运行 OPC
docker compose run --rm opc node run-dag.js \
  --researchPlanPath /app/examples/research-plan-example.json \
  --tier standard
```

详见 [Dockerfile](Dockerfile) 和 [docker-compose.yml](docker-compose.yml)。

---

## 依赖

### Python（均为可选，脚本有 fallback）

```
pip install -r requirements.txt
```

| 包 | 用途 | 必需？ |
|---|------|--------|
| hyperresearch | quality-gate.py cite-check + lint + independence | 可选（无此包时降级为标准库基础验证） |
| pyDecision | decision-gate.py AHP 权重 + TOPSIS 排序 | 可选（无此包时跳过 MCDA 定量排序） |

### Node.js

无外部 npm 依赖。所有 Workflow 脚本（`run-dag.js` / `workflow.js` / `stage1-workflow.js` / `stage3-workflow.js` / `stage3c-patch-workflow.js`）均为纯 ES module，仅依赖 Claude Code CLI 内建 API（`Workflow()` / `agent()` / `SendMessage`）。

---

## 开源协议

MIT License. 详见 [LICENSE](LICENSE)（待添加）。

---

## 文档索引

| 文档 | 内容 |
|------|------|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 架构设计、设计决策、理论依据、文件索引、术语表 |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | 方法论标准、五环节详细设计、理论追溯、参考文献 |
| [SKILL.md](SKILL.md) | 5 阶段完整定义 + 执行约束（Claude Code Skill 入口） |
| [examples/research-plan-example.json](examples/research-plan-example.json) | 示例 research plan（LLM 推理框架选型课题） |
| [teammate-debate-design.md](teammate-debate-design.md) | Stage 1/3 teammate 辩论流程设计 |
| [agent-g-adversarial-framework.md](agent-g-adversarial-framework.md) | 对抗式分析框架理论依据查证 |

---

## 贡献

OPC DeepResearch 处于早期阶段。欢迎 Issue 和 PR。

当前版本：**v1.0.0** -- 第一截断 DAG 化完成（T1a/T2a/T3/T4），纯 DAG 闭环已打通（`run-dag.js` 串联 Stage 0->5）。
