# OPC DeepResearch 流程优化方案 — 可实现性验证报告

**日期**: 2026-07-16
**角色**: Code Explorer（事实查证，不 redesign）
**对象**: /tmp/shared/opc-deepresearch/opc-opt-20260716/leader-final-plan.md

---

## 验证 1：GPT Researcher RETRIEVER 服务启动方式 + env 注入路径

### 1.1 启动方式

**证据**: Docker 容器 `gpt-researcher`（image: `gpt-researcher:local-with-reasoning`），通过 docker-compose 启动，监听端口 8001。
- Dockerfile: `/home/Projecrt/gpt-researcher/Dockerfile`
- docker-compose: `/home/Projecrt/gpt-researcher/docker-compose.yml`
- 进程: PID 1496071，运行 `uvicorn server:app --host 0.0.0.0 --port 8000`，cwd=`/app`（Docker 容器内）

```bash
# docker ps 输出确认
fbb5093dd62a gpt-researcher gpt-researcher:local-with-reasoning 0.0.0.0:8001->8000/tcp
```

### 1.2 当前 RETRIEVER 值

**证据**: `docker exec gpt-researcher bash -c 'echo $RETRIEVER'` 输出 `jina`。
- Docker 容器 env 配置: `"RETRIEVER=jina"`（docker-compose.jina.yml L20 也确认）
- 默认值: `tavily`（`/home/Projecrt/gpt-researcher/gpt_researcher/config/variables/default.py` L4: `"RETRIEVER": "tavily"`）
- docker-compose.yml 中**未设置** RETRIEVER env，当前值来自 Docker 容器构建时的 env 注入

### 1.3 RETRIEVER 读取机制

**证据**: `/home/Projecrt/gpt-researcher/gpt_researcher/config/config.py` L77-83:
```python
retriever_env = os.environ.get("RETRIEVER", config.get("RETRIEVER", "tavily"))
self.retrievers = self.parse_retrievers(retriever_env)
```
- **进程级配置**：Config 实例化时读取 `os.environ["RETRIEVER"]`，无热重载
- `parse_retrievers()` (L188-201) 支持逗号分隔多值，如 `"tavily,arxiv,semantic_scholar"`
- 路由: `RETRIEVER` env → `config.py Config.__init__()` → `self.retrievers` 列表 → `get_retrievers()` 函数使用

### 1.4 重启要求

**必须重启**。Config 在进程启动时初始化，RETRIEVER 改变后无热重载机制。重启方式：
```bash
cd /home/Projecrt/gpt-researcher && docker-compose restart gpt-researcher
```
或修改 docker-compose.yml 添加 `RETRIEVER: tavily,arxiv,semantic_scholar` 后 `docker-compose up -d gpt-researcher`。

### 1.5 重启影响

- GPT Researcher 容器重启期间（约 10-30 秒），workflow.js 的 curl 调用会失败（连接拒绝）
- **依赖 GPT Researcher 的流程**: workflow.js 的 `callDeepResearchEnginesByDimension` 函数（L1389-1507）通过 curl POST 到 `http://localhost:8001/report/` 调用 GPT Researcher
- STORM（端口 8004）和 dzhng（端口 8003）是独立容器，不受影响
- 重启时如有正在进行的 research task，由于 `generate_in_background=true`，任务状态会丢失（存储在内存中）

### 1.6 Per-request 覆盖 RETRIEVER

**不可行**。证据：
1. POST `/report/` 端点的 `ResearchRequest` model（`/home/Projecrt/gpt-researcher/backend/server/app.py` L53-61）**不包含 `retriever` 字段**：
   ```python
   class ResearchRequest(BaseModel):
       task: str
       report_type: str
       report_source: str
       tone: str
       headers: dict | None = None
       repo_name: str
       branch_name: str
       generate_in_background: bool = True
   ```
2. `GPTResearcher.__init__()`（`/home/Projecrt/gpt-researcher/gpt_researcher/agent.py` L52-82）**不接收 `retriever` 参数**
3. `write_report()` 函数（app.py L318-332）创建 `Config("")` 后直接使用，无法注入 per-request RETRIEVER
4. `server_utils.py` L285 的 `get_config_dict()` 中 `"RETRIEVER": os.getenv("RETRIEVER", "")` 仅读取当前进程 env，不可 per-request 覆盖

**结论**: 方案中"三方共识 RETRIEVER per-request 不可行"的判断**正确**。全局配置 `RETRIEVER=tavily,arxiv,semantic_scholar` 是唯一可行路径。

---

## 验证 2：SL debater prompt 模板 + Issue Tree 产出格式

### 2.1 SL debater prompt 位置

**证据**: `/tmp/shared/opc-review/teammate-debate-design.md` L92-326（"1.2 Prompt 模板: sl-debater-N" 段）。
- Issue Tree 产出格式定义在 L291-306（"产出文件格式" 段）
- 当前 Issue Tree 段格式为 markdown：
  ```markdown
  ## Issue Tree
  ### Branch 1: {name}
  - **分解方式**: formula / process / dimension
  - **描述**: ...
  - **子分支**: ...
  - **建议研究问题**: ...
  ```
- **当前不包含 `researchSources` 字段**

### 2.2 Issue Tree 当前产出格式

**证据**: 实际产出文件 `/tmp/shared/opc-deepresearch/opc-dr-20260715-184220/issue-tree.json`：
```json
{
  "frameworkName": "...",
  "frameworkRationale": "...",
  "branches": [
    {
      "branchName": "发展时间线与架构创新演进",
      "decompositionMethod": "process",
      "description": "...",
      "researchQuery": "LLM inference framework evolution..."
    }
  ],
  "adjudicationNotes": "..."
}
```

- SL debater 产出 md 文件（`sl-debater-N.md`），Leader 汇总为 `sl-merged-framework.md`，然后**转换**为 `issue-tree.json`
- `issue-tree.json` 的每个分支当前只有 4 个字段：`branchName`, `decompositionMethod`, `description`, `researchQuery`
- **不存在 `researchSources` 字段**

### 2.3 researchSources 应该加在哪

**方案要求**：SL debater prompt 的 Issue Tree 段增加 `researchSources`。这意味着：
1. SL debater 产出的 md 文件中增加 `researchSources` 段
2. Leader 转换 issue-tree.json 时，将 `researchSources` 包含在分支 JSON 中
3. 两处都需要修改

### 2.4 workflow.js 接收 issueTree 后解析

**证据**: `/home/Projecrt/opc-deepresearch/workflow.js` L1551:
```javascript
const branches = (ISSUE_TREE.branches || ISSUE_TREE.issueTree || [])
  .filter(function (b) { return b.researchQuery || b.branchName })
```
- 分支过滤条件：**有 `researchQuery` 或 `branchName`** 即通过
- 新增 `researchSources` 字段**不会破坏此过滤**（且 `researchSources` 为可选字段，缺失时分支仍通过）
- 分支 JSON 传递给 RA_BRANCH 时（L1306: `JSON.stringify(context.branch, null, 2)`），`researchSources` 会**自动包含在上下文中**

### 2.5 验证逻辑

**证据**: L1559-1579 验证分支：
```javascript
branches.forEach((b, i) => {
    if (!b.branchName || typeof b.branchName !== 'string') {
      validationErrors.push('分支 ' + (i+1) + ' 缺少有效 branchName')
    }
    if (!b.researchQuery || typeof b.researchQuery !== 'string' || b.researchQuery.trim() === '') {
      validationErrors.push('分支 ' + (i+1) + ' (' + (b.branchName||'未命名') + ') 缺少有效 researchQuery')
    }
})
```
- 仅验证 `branchName` 和 `researchQuery` 两个必填字段
- 额外字段（如 `researchSources`）**不参与验证，直接透传**

### 2.6 SL_SCHEMA 约束

**SL_SCHEMA 不存在**。`grep -n "SL_SCHEMA" /home/Projecrt/opc-deepresearch/workflow.js` 无结果。
- workflow.js 只定义了 `RA_BRANCH_SCHEMA`, `RA_SCHEMA`, `DS_SCHEMA`, `RW_SCHEMA`（L180-600+）
- Issue Tree 是 workflow.js 的**输入参数**（`argsObj.issueTree`），不是 agent 的 StructuredOutput，**无 schema 约束**
- 因此 `researchSources` 字段**不需要改任何 schema**

---

## 验证 3：RA_BRANCH 论文检索能力

### 3.1 RA_BRANCH 使用的工具

**证据**: `/home/Projecrt/opc-deepresearch/workflow.js` RA_BRANCH_PROMPT (L777-847)：
- L790: "使用 search-gateway MCP（web_search / web_fetch）补充实时搜索"
- L813: "工具：search-gateway MCP（web_search / web_fetch），三模式 auto/fast/deep"
- L686: "主力：search-gateway MCP（web_search / web_fetch）"
- **仅 search-gateway，无其他学术检索工具**

### 3.2 search-gateway 学术检索质量

**机制**: search-gateway MCP 的 `web_search` 是**通用 web 搜索**（jina-searcher 为主力），搜索范围是整个 web，不是专门的学术检索。
- 能搜到 arxiv 页面（如 `arxiv.org/abs/2506.21901`），因为 arxiv 页面在 web 上可索引
- 但搜索结果是**非结构化 web 页面**，不是结构化论文元数据（无 title/abstract/author/venue/year/citations 分离字段）
- 无法按论文属性筛选（如按年份、引用数、作者排序）
- 搜索质量取决于搜索引擎对 arxiv 页面的索引覆盖率

**对比 GPT Researcher 的 academic retriever**：
- `arxiv retriever` (`/home/Projecrt/gpt-researcher/gpt_researcher/retrievers/arxiv/arxiv.py`): 使用 `arxiv` Python 包，直接调用 arxiv API，返回结构化数据（title, pdf_url, summary）
- `semantic_scholar retriever` (`/home/Projecrt/gpt-researcher/gpt_researcher/retrievers/semantic_scholar/semantic_scholar.py`): 直接调用 `api.semanticscholar.org/graph/v1/paper/search`，返回结构化数据（title, abstract, url, venue, year, authors, isOpenAccess, openAccessPdf），支持按 relevance/citationCount/publicationDate 排序
- search-gateway: 通用 web 搜索，无结构化论文元数据，无法按学术属性排序

### 3.3 RA_BRANCH 能否直接调 GPT Researcher 的学术 retriever

**不能**。GPT Researcher 的 arxiv/semantic_scholar retriever 是**内部模块**，通过 `get_retrievers()` 函数在 GPT Researcher 进程内调用，**不对外暴露 API**。RA_BRANCH 是 workflow.js 的 subagent，只能通过 prompt 中指定的工具（search-gateway MCP）进行搜索。

### 3.4 semantic_scholar MCP 可用性

**当前不可用**。证据：
- CLAUDE.md L186 列出 `semantic_scholar_search_papers` 作为"200M+论文"的 MCP 工具
- 但 `/home/claude/.claude/settings.json` 的 `mcpServers` 仅包含 `search-gateway`，**无 `semantic-scholar` 服务器配置**
- `grep -rn "semantic_scholar" /home/claude/.claude/settings.json` 无结果
- 因此 `semantic_scholar_search_papers` 在当前环境中**不可用**

**如果启用**: 需要配置 semantic-scholar MCP server，RA_BRANCH 的 prompt 中需要添加 `semantic_scholar_search_papers` 工具声明。这是可实现的，但需要额外配置。

### 3.5 论文检索质量对比

| 维度 | GPT Researcher arxiv/semantic_scholar | RA_BRANCH search-gateway web_search |
|------|--------------------------------------|-------------------------------------|
| 数据源 | arxiv API + Semantic Scholar API | 通用 web 搜索引擎（jina/bocha） |
| 结构化元数据 | 有（title, abstract, authors, venue, year, citations） | 无（web 页面全文） |
| 排序能力 | relevance / citationCount / publicationDate | 搜索引擎默认排序 |
| OA 过滤 | 支持（isOpenAccess + openAccessPdf） | 不支持 |
| 覆盖率 | 完整 arxiv + 200M+ Semantic Scholar 论文 | 仅 web 索引覆盖的论文页面 |
| 搜索结果质量 | 结构化、富元数据、可筛选 | 非结构化、需二次解析 |
| 适用场景 | 学术论文检索 | 通用信息检索 |

**质量差距**: 显著。GPT Researcher 的学术 retriever 提供结构化、富元数据的论文检索，而 search-gateway 的 web_search 仅能检索到 web 上可索引的 arxiv 页面，无结构化元数据，无法按学术属性排序和筛选。方案中"论文 A 级优先"的评级要求需要 RA_BRANCH 手动判断来源质量，缺乏结构化元数据支持。

---

## 综合结论

```json
{
  "summary": "方案整体可实现，Phase 1.1（RETRIEVER 全局配置）需重启 Docker 容器，非零成本但可行。Phase 1.2（researchSources 字段）在 SL debater prompt 和 issue-tree.json 两处新增即可，不破坏现有解析。Phase 1.3（computeEngineParams）需新增函数，对 GPT Researcher 的 task 动态构建。Phase 1.4（RA_BRANCH 多源分层检索）最大风险：RA_BRANCH 仅能通过 search-gateway web_search 搜论文（非结构化），与 GPT Researcher 内部学术 retriever（结构化）有显著质量差距。semantic_scholar MCP 当前不可用，需额外配置。论文 A 级优先的评级要求缺乏结构化元数据支持。",
  "v1_gptResearcherRetriever": {
    "startupMethod": "Docker 容器 gpt-researcher:local-with-reasoning，docker-compose 管理，端口 8001",
    "currentRetriever": "jina（docker-compose.jina.yml 设置，非方案假定的 tavily）",
    "restartRequired": true,
    "restartImpact": "重启期间 workflow curl 调用失败（~10-30s），STORM/dzhng 不受影响。方案称'0 行代码'不准确——需修改 docker-compose.yml 或容器 env 并重启",
    "perRequestOverride": false,
    "perRequestOverrideEvidence": "POST /report/ 端点的 ResearchRequest model 无 retriever 字段（app.py L53-61）；GPTResearcher 构造函数无 retriever 参数（agent.py L82-139）；Config 在进程初始化时读取 RETRIEVER env"
  },
  "v2_issueTreeResearchSources": {
    "slDebaterPromptLocation": "/tmp/shared/opc-review/teammate-debate-design.md L92-326（prompt 模板），L291-306（Issue Tree 格式段）",
    "issueTreeFormat": "SL debater 产出 md → Leader 转换 issue-tree.json。当前分支字段：branchName, decompositionMethod, description, researchQuery。无 researchSources",
    "researchSourcesAddWhere": "两处：SL debater prompt 的 Issue Tree 段（md 产出） + Leader 转换时写入 issue-tree.json 的 branch 对象",
    "parseImpact": "不破坏。workflow.js L1551 仅过滤 researchQuery || branchName，L1559-1579 仅验证 branchName + researchQuery 必填。额外字段透传",
    "schemaConstraint": "无 SL_SCHEMA。Issue Tree 是 workflow.js 输入参数，非 agent StructuredOutput，无 schema 约束。不需要改 schema"
  },
  "v3_raBranchPaperSearch": {
    "raBranchTools": "仅 search-gateway MCP（web_search/web_fetch）。workflow.js RA_BRANCH_PROMPT L790, L813",
    "searchGatewayAcademicQuality": "通用 web 搜索，非专门学术检索。能搜到 arxiv 页面但无结构化论文元数据（title/abstract/author/venue/year/citations 不分离）。无法按学术属性排序筛选",
    "canCallGptResearcherRetriever": false,
    "canCallGptResearcherRetrieverReason": "GPT Researcher 的 arxiv/semantic_scholar retriever 是内部模块，不对外暴露 API。RA_BRANCH 是 workflow.js subagent，只能通过 prompt 工具声明搜索",
    "semanticScholarAvailable": false,
    "semanticScholarAvailableReason": "CLAUDE.md 提及但 settings.json 无 semantic-scholar MCP server 配置。需额外配置",
    "qualityGap": "显著。GPT Researcher 学术 retriever：结构化 API（arxiv Python 包+Semantic Scholar API），富元数据（title/abstract/authors/venue/year/citations），可排序筛选。search-gateway web_search：非结构化 web 页面，无元数据分离，无法按学术属性排序。方案中'论文 A 级优先'的评级要求缺乏结构化元数据支持"
  },
  "verdict": "部分可实现。Phase 1.1-1.3 可行（RETRIEVER 全局配置+researchSources 字段+computeEngineParams）。Phase 1.4 存在质量瓶颈：RA_BRANCH 没有结构化论文检索工具，论文检索质量远低于 GPT Researcher 内部学术 retriever。建议启用 semantic-scholar MCP 或让 RA_BRANCH 的 prompt 指导 web_search 带 site:arxiv.org 关键词提升命中率",
  "blockingIssues": [
    {
      "severity": "HIGH",
      "item": "Phase 1.4 RA_BRANCH 论文检索质量",
      "issue": "RA_BRANCH 仅能通过 search-gateway web_search 搜论文（非结构化），与 GPT Researcher 内部学术 retriever 有显著质量差距。semantic_scholar MCP 当前不可用。方案中'论文 A 级优先'的评级缺乏结构化元数据支持。",
      "mitigation": "选项 A: 配置 semantic-scholar MCP server 并更新 RA_BRANCH prompt 添加工具声明。选项 B: 在 RA_BRANCH prompt 中指导 web_search 使用 site:arxiv.org 关键词提升命中率。选项 C: 在 computeEngineParams 中增强 GPT Researcher 的 task 引导语，让学术分支的 GPT Researcher 返回更多论文引用（利用 RETRIEVER=arxiv,semantic_scholar）"
    },
    {
      "severity": "MEDIUM",
      "item": "Phase 1.1 RETRIEVER 改动非零成本",
      "issue": "方案称'0 行代码'不准确。需修改 docker-compose.yml 添加 RETRIEVER env 或修改容器启动参数，并重启容器。另外当前 RETRIEVER=jina（非方案假定的 tavily），改为 tavily,arxiv,semantic_scholar 后需确认 jina 是否仍需要。",
      "mitigation": "修改 docker-compose.yml，添加 RETRIEVER=tavily,arxiv,semantic_scholar 到 environment 段，然后 docker-compose restart gpt-researcher"
    },
    {
      "severity": "LOW",
      "item": "Phase 1.2 researchSources 的 SL debater 负担",
      "issue": "方案要求 SL debater 为每个分支产出 4 类检索方向（academic/official/forum/social），增加 SL debater 的 prompt 工作量和输出长度。SL debater 是 sonnet 模型，没有搜索工具（只能背景搜索 ≤3 次），这 4 类检索方向的质量取决于 SL debater 对领域的了解程度。",
      "mitigation": "可接受。SL debater prompt 中有背景搜索能力（≤3 次），4 类检索方向是 string 提示而非完整 query，负担可控。方案已通过建议非强制（optional 字段）降低风险"
    }
  ]
}
```

---

## 证据索引

| 验证点 | 文件 | 行号 | 关键发现 |
|--------|------|------|----------|
| V1 RETRIEVER env | `gpt-researcher/gpt_researcher/config/config.py` | L77-83 | 进程级读取 `os.environ["RETRIEVER"]` |
| V1 当前 RETRIEVER | Docker 容器实测 | - | `RETRIEVER=jina` |
| V1 per-request 不可行 | `gpt-researcher/backend/server/app.py` | L53-61 | ResearchRequest 无 retriever 字段 |
| V1 per-request 不可行 | `gpt-researcher/gpt_researcher/agent.py` | L82-139 | GPTResearcher 无 retriever 参数 |
| V1 多值支持 | `gpt-researcher/gpt_researcher/config/config.py` | L188-201 | `parse_retrievers()` 支持逗号分隔 |
| V1 有效 retriever 列表 | `gpt-researcher/gpt_researcher/retrievers/utils.py` | L62-83 | arxiv, semantic_scholar 在列表中 |
| V2 SL debater prompt | `/tmp/shared/opc-review/teammate-debate-design.md` | L92-326 | prompt 模板 + Issue Tree 格式 |
| V2 实际 issue-tree.json | `/tmp/shared/opc-deepresearch/opc-dr-20260715-184220/issue-tree.json` | 全文 | 无 researchSources 字段 |
| V2 分支过滤 | `opc-deepresearch/workflow.js` | L1551 | 过滤条件: researchQuery \|\| branchName |
| V2 分支验证 | `opc-deepresearch/workflow.js` | L1559-1579 | 仅验证 branchName + researchQuery |
| V2 无 SL_SCHEMA | `opc-deepresearch/workflow.js` | grep 结果 | SL_SCHEMA 不存在 |
| V3 RA_BRANCH 工具 | `opc-deepresearch/workflow.js` | L790, L813 | 仅 search-gateway MCP |
| V3 GPT Researcher 调用方式 | `opc-deepresearch/workflow.js` | L1389-1507 | curl POST 到 localhost:8001 |
| V3 arxiv retriever | `gpt-researcher/gpt_researcher/retrievers/arxiv/arxiv.py` | 全文 | arxiv Python 包，结构化 API |
| V3 semantic_scholar retriever | `gpt-researcher/gpt_researcher/retrievers/semantic_scholar/semantic_scholar.py` | 全文 | Semantic Scholar API，结构化元数据 |
| V3 MCP 配置 | `~/.claude/settings.json` | 全文 | 仅 search-gateway，无 semantic-scholar |
| V3 CLAUDE.md 提及 | `~/.claude/CLAUDE.md` | L186 | `semantic_scholar_search_papers` 列为可用但未配置 |