// OPC Deep Research — Workflow 脚本（v3，方案 B 架构）
// Stage 2 中间研究阶段：三引擎分工 + RA_BRANCH 框架假设验证 + DS + RW 研究报告
// Stage 0/1/3/4 在主会话执行（teammate 辩论 + skill）
// 配置集中管理：迁移环境时修改 CONFIG 对象即可（端口/路径/模型/超时/参数）
// 设计文档：/home/Projecrt/opc-deepresearch/design/

export const meta = {
  name: 'opc-deepresearch',
  description: 'OPC 方案 B Stage 2 中间研究（三引擎分工 + RA 框架假设验证 + DS + RW 研究报告）',
  phases: [
    { title: 'Stage 2.1 per-subtask 引擎调用', detail: '按子课题置信度派发多路引擎（single/cross-engine-2/all-three）' },
    { title: 'Stage 2.2 RA 分支研究', detail: 'RA_BRANCH 并行MECE分支研究 + 框架假设验证' },
    { title: 'Stage 2.3 RA 合并', detail: 'RA_MERGE 整合全局研究' },
    { title: 'Stage 2.4 DS 领域分析', detail: 'DS 领域深度分析' },
    { title: 'Stage 2.5 RW 研究报告', detail: 'RW 撰写研究报告（供 Stage 3 主会话 RW 对抗用）' },
  ],
}


const RA_SCHEMA = {
  type: "object",
  required: ["summary", "mdFilePath", "status", "keyFields"],
  properties: {
    summary: {
      type: "string",
      description: "≤500字摘要，概述研究覆盖率、来源质量和关键发现",
      maxLength: 500
    },
    mdFilePath: {
      type: "string",
      description: "agent 写入的 md 文件绝对路径，含 YAML frontmatter + Summary + 详细内容"
    },
    status: {
      type: "string",
      enum: ["DONE", "DONE_WITH_CONCERNS"],
      description: "产出状态：DONE=完成，DONE_WITH_CONCERNS=有疑虑"
    },
    keyFields: {
      type: "object",
      description: "核心字段摘要",
      properties: {
        totalHypotheses: { type: "integer", description: "总假设数" },
        totalSources: { type: "integer", description: "总来源数" },
        validatedCount: { type: "integer", description: "经2+来源验证的数据点数" },
        unvalidatedCount: { type: "integer", description: "仅单一来源的数据点数" },
        conflictCount: { type: "integer", description: "来源冲突数" },
        uncoveredAreaCount: { type: "integer", description: "未覆盖领域数" },
        researchSummaryShort: { type: "string", description: "研究摘要（≤50字）", maxLength: 50 }
      }
    },
    hypothesisSourceMatrix: {
      type: "array",
      description: "假设-来源评级摘要表",
      items: {
        type: "object",
        required: ["hypothesis", "sources"],
        properties: {
          hypothesis: { type: "string", description: "P1 假设陈述" },
          hypothesisIndex: { type: "integer", description: "对应 P1 Issue Tree 中假设的索引" },
          verdict: { type: "string", enum: ["supporting", "opposing", "irrelevant"], description: "支持/反对/无关" },
          verdictRationale: { type: "string" },
          sources: {
            type: "array",
            items: {
              type: "object",
              required: ["sourceName", "url", "rating", "timeliness", "accessDate", "snapshotPath", "contentHash"],
              properties: {
                sourceName: { type: "string", description: "来源名称" },
                url: { type: "string", description: "完整 https:// URL" },
                rating: { type: "string", enum: ["A", "B", "C", "D"], description: "可信度评级" },
                ratingRationale: { type: "string", description: "评级理由" },
                timeliness: { type: "string", description: "数据时效性（如 2025-Q3）" },
                isPrimary: { type: "boolean", description: "是否一手来源" },
                accessDate: { type: "string", description: "访问日期 YYYY-MM-DD" },
                keyQuote: { type: "string", description: "关键引用内容" },
                rawContent: { type: "string", description: "原始来源内容快照（关键段落全文或摘要，大内容时只存摘要）" },
                snapshotPath: { type: "string", description: "快照保存路径（如 artifacts/{runId}/snapshots/{sourceId}.txt）" },
                contentHash: { type: "string", description: "原始内容 hash（用于完整性校验，格式：长度+前50字符，不引入 crypto 依赖）" }
              }
            }
          }
        }
      }
    },
    searchKeywords: {
      type: "object",
      required: ["layer1", "layer2", "layer3", "totalCount"],
      description: "搜索关键词记录",
      properties: {
        layer1: {
          type: "array",
          description: "Layer 1 通用搜索关键词",
          items: { type: "string" }
        },
        layer2: {
          type: "array",
          description: "Layer 2 GPT Researcher 深度搜索关键词",
          items: { type: "string" }
        },
        layer3: {
          type: "array",
          description: "Layer 3 社交原声搜索关键词",
          items: { type: "string" }
        },
        totalCount: { type: "integer", description: "总关键词组数（至少8+）" },
        groups: {
          type: "array",
          description: "搜索关键词组（alternative 结构）",
          items: {
            type: "object",
            required: ["group", "keywords", "count"],
            properties: {
              group: { type: "string" },
              keywords: { type: "array", items: { type: "string" } },
              count: { type: "integer" }
            }
          }
        }
      }
    },
    sourceConflicts: {
      type: "object",
      required: ["hasConflicts", "conflicts"],
      properties: {
        hasConflicts: { type: "boolean" },
        conflicts: {
          type: "array",
          items: {
            type: "object",
            required: ["conflictPoint", "sourceA", "sourceB", "differenceReason"],
            properties: {
              conflictPoint: { type: "string" },
              sourceA: { type: "string" },
              sourceAClaim: { type: "string" },
              sourceB: { type: "string" },
              sourceBClaim: { type: "string" },
              differenceReason: { type: "string" }
            }
          }
        }
      }
    },
    uncoveredAreas: {
      type: "array",
      description: "搜索后仍未找到可靠信息的领域",
      items: {
        type: "object",
        required: ["area", "searchEffort", "reason"],
        properties: {
          area: { type: "string" },
          searchEffort: { type: "string", description: "已尝试的搜索方向" },
          reason: { type: "string", description: "未覆盖原因" }
        }
      }
    },
    crossValidationResults: {
      type: "object",
      required: ["validatedCount", "unvalidatedCount", "details"],
      properties: {
        validatedCount: { type: "integer", description: "经2+来源验证的数据点数" },
        unvalidatedCount: { type: "integer", description: "仅单一来源的数据点数" },
        details: {
          type: "array",
          items: {
            type: "object",
            required: ["dataPoint", "sourceCount", "status"],
            properties: {
              dataPoint: { type: "string" },
              sourceCount: { type: "integer" },
              status: { type: "string", enum: ["validated", "single-source", "conflicting"] }
            }
          }
        }
      }
    },
    researchSummary: {
      type: "string",
      description: "研究摘要（200字以内），概述研究发现覆盖率和关键发现"
    }
  }
}

const RA_BRANCH_SCHEMA = {
  type: "object",
  required: ["summary", "mdFilePath", "status", "keyFields"],
  properties: {
    summary: {
      type: "string",
      description: "≤500字摘要，概述该分支的假设评估结果和来源质量",
      maxLength: 500
    },
    mdFilePath: {
      type: "string",
      description: "agent 写入的 md 文件绝对路径，含 YAML frontmatter + Summary + 详细内容"
    },
    status: {
      type: "string",
      enum: ["DONE", "DONE_WITH_CONCERNS"],
      description: "产出状态：DONE=完成，DONE_WITH_CONCERNS=有疑虑"
    },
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
    branchName: { type: "string", description: "所属 MECE 分支名称" },
    hypothesisEvaluations: {
      type: "array",
      description: "该分支下各假设的评估结果",
      items: {
        type: "object",
        required: ["hypothesis", "verdict", "verdictRationale", "evidenceSummary"],
        properties: {
          hypothesis: { type: "string", description: "P1 假设陈述" },
          hypothesisIndex: { type: "integer", description: "对应 P1 Issue Tree 中假设的索引" },
          verdict: { type: "string", enum: ["supporting", "opposing", "irrelevant"], description: "支持/反对/无关" },
          verdictRationale: { type: "string", description: "判定理由" },
          evidenceSummary: { type: "string", description: "关键证据摘要（≤200字）" },
          confidence: { type: "string", enum: ["high", "medium", "low"], description: "结论置信度" }
        }
      }
    },
    sources: {
      type: "array",
      description: "该分支研究中使用的主要来源",
      items: {
        type: "object",
        required: ["sourceName", "url", "rating", "relevance"],
        properties: {
          sourceName: { type: "string", description: "来源名称" },
          url: { type: "string", description: "完整 https:// URL" },
          rating: { type: "string", enum: ["A", "B", "C", "D"], description: "可信度评级" },
          ratingRationale: { type: "string", description: "评级理由" },
          relevance: { type: "string", description: "与本分支的关联说明" },
          keyQuote: { type: "string", description: "关键引用内容" }
        }
      }
    },
    crossValidation: {
      type: "object",
      required: ["validatedDataPoints", "conflicts"],
      properties: {
        validatedDataPoints: { type: "integer", description: "经2+来源验证的数据点数" },
        conflicts: {
          type: "array",
          description: "来源冲突",
          items: {
            type: "object",
            required: ["conflictPoint", "resolution"],
            properties: {
              conflictPoint: { type: "string", description: "冲突点描述" },
              sourceA: { type: "string" },
              sourceAClaim: { type: "string" },
              sourceB: { type: "string" },
              sourceBClaim: { type: "string" },
              resolution: { type: "string", description: "冲突解决方式（采信A/采信B/标注存疑）" }
            }
          }
        }
      }
    },
    researchSummary: {
      type: "string",
      description: "该分支研究摘要（≤300字），概述关键发现和覆盖情况"
    },
    uncoveredAspects: {
      type: "array",
      description: "该分支中未找到可靠信息的方面",
      items: {
        type: "object",
        required: ["aspect", "searchEffort"],
        properties: {
          aspect: { type: "string", description: "未覆盖的方面" },
          searchEffort: { type: "string", description: "已尝试的搜索方向" },
          reason: { type: "string", description: "未覆盖原因" }
        }
      }
    },
    frameworkAssumptionValidation: {
      type: "array",
      description: "框架假设验证结果（验证 Stage 1 主会话 Issue Tree 中的框架假设）",
      items: {
        type: "object",
        required: ["hypothesis", "verdict", "evidence", "sources"],
        properties: {
          hypothesis: { type: "string", description: "Stage 1 框架假设陈述" },
          hypothesisIndex: { type: "integer", description: "对应 ISSUE_TREE 中假设的索引" },
          verdict: { type: "string", enum: ["CONFIRMED", "CHALLENGED", "UNCERTAIN"], description: "CONFIRMED=验证确认, CHALLENGED=证据挑战, UNCERTAIN=证据不足" },
          evidence: { type: "string", description: "验证证据摘要（≤200字）" },
          sources: {
            type: "array",
            description: "验证来源",
            items: {
              type: "object",
              required: ["sourceName", "url"],
              properties: {
                sourceName: { type: "string", description: "来源名称" },
                url: { type: "string", description: "完整 https:// URL" },
                rating: { type: "string", enum: ["A", "B", "C", "D"], description: "可信度评级" }
              }
            }
          }
        }
      }
    }
  }
}

const DS_SCHEMA = {
  type: "object",
  required: ["summary", "mdFilePath", "status", "keyFields"],
  properties: {
    summary: {
      type: "string",
      description: "≤500字摘要，概述领域分析覆盖度、确定性和行动建议",
      maxLength: 500
    },
    mdFilePath: {
      type: "string",
      description: "agent 写入的 md 文件绝对路径，含 YAML frontmatter + Summary + 详细内容"
    },
    status: {
      type: "string",
      enum: ["DONE", "DONE_WITH_CONCERNS"],
      description: "产出状态：DONE=完成，DONE_WITH_CONCERNS=有疑虑"
    },
    keyFields: {
      type: "object",
      description: "核心字段摘要",
      properties: {
        domainsCovered: { type: "array", items: { type: "string" }, description: "已覆盖的领域名称列表" },
        domainsNotCovered: { type: "array", items: { type: "string" }, description: "未覆盖的领域名称列表" },
        totalFindings: { type: "integer", description: "总发现数" },
        highCertaintyFindings: { type: "integer", description: "高确定性发现数" },
        crossValidationStatus: { type: "string", description: "consistent/partial-conflict/major-conflict" },
        topRecommendation: { type: "string", description: "最高优先级建议（≤50字）", maxLength: 50 }
      }
    },
    domainAnalysis: {
      type: "object",
      required: ["methodology", "domains"],
      properties: {
        methodology: {
          type: "object",
          required: ["selectedMethod", "rationale"],
          properties: {
            selectedMethod: { type: "string", description: "所选分析方法论名称" },
            rationale: { type: "string", description: "选择理由" }
          }
        },
        domains: {
          type: "array",
          description: "分析的领域列表",
          items: {
            type: "object",
            required: ["domainType", "domainName", "keyFindings", "hypothesisMapping"],
            properties: {
              domainType: {
                type: "string",
                enum: ["financial", "market", "organization", "operations", "data", "technology"],
                description: "领域类型"
              },
              domainName: { type: "string", description: "领域名称" },
              keyFindings: {
                type: "array",
                items: {
                  type: "object",
                  required: ["finding", "evidence", "certainty", "certaintyBasis"],
                  properties: {
                    finding: { type: "string" },
                    evidence: { type: "string", description: "支撑证据" },
                    certainty: { type: "string", enum: ["high", "medium", "low", "speculative"] },
                    certaintyBasis: { type: "string", description: "确定性依据" },
                    isDataDriven: { type: "boolean", description: "是否数据驱动（true）vs 专业判断（false）" }
                  }
                }
              },
              hypothesisMapping: {
                type: "array",
                description: "与 P1 假设的对应关系",
                items: {
                  type: "object",
                  required: ["hypothesis", "verdict", "rationale"],
                  properties: {
                    hypothesis: { type: "string", description: "P1 假设陈述" },
                    hypothesisIndex: { type: "integer" },
                    verdict: { type: "string", enum: ["supporting", "opposing", "irrelevant"] },
                    rationale: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    },
    certaintyAnnotations: {
      type: "array",
      description: "确定性标注汇总",
      items: {
        type: "object",
        required: ["finding", "certainty", "basis"],
        properties: {
          finding: { type: "string" },
          certainty: { type: "string", enum: ["high", "medium", "low", "speculative"] },
          basis: { type: "string" }
        }
      }
    },
    crossValidationStatus: {
      type: "object",
      required: ["status", "details"],
      properties: {
        status: { type: "string", enum: ["consistent", "partial-conflict", "major-conflict"] },
        details: {
          type: "array",
          items: {
            type: "object",
            required: ["finding", "p2Alignment", "note"],
            properties: {
              finding: { type: "string" },
              p2Alignment: { type: "string", enum: ["aligned", "extended", "conflicting", "new"] },
              note: { type: "string" }
            }
          }
        }
      }
    },
    scoringIntegrity: {
      type: "object",
      description: "评分完整性自检",
      required: ["usesAnchor", "hasUncertaintyRange"],
      properties: {
        usesAnchor: { type: "boolean", description: "是否使用了评分锚点" },
        hasUncertaintyRange: { type: "boolean", description: "是否标注不确定性范围" },
        anchorDefinitions: { type: "array", items: { type: "string" }, description: "各维度锚点定义" }
      }
    },
    actionRecommendations: {
      type: "array",
      description: "行动建议",
      items: {
        type: "object",
        required: ["recommendation", "priority", "rationale"],
        properties: {
          recommendation: { type: "string" },
          priority: { type: "string", enum: ["high", "medium", "low"] },
          rationale: { type: "string" },
          expectedImpact: { type: "string" },
          resourceEstimate: { type: "string" }
        }
      }
    },
    meta: {
      type: "object",
      description: "元信息",
      properties: {
        version: { type: "string" },
        createdBy: { type: "string" },
        createdAt: { type: "string" },
        topic: { type: "string" }
      }
    },
    domainsCovered: {
      type: "array",
      description: "已覆盖的领域",
      items: { type: "string" }
    },
    domainsNotCovered: {
      type: "array",
      description: "未覆盖的领域",
      items: { type: "string" }
    }
  }
}

const RW_SCHEMA = {
  type: "object",
  required: ["summary", "mdFilePath", "status", "keyFields"],
  properties: {
    summary: {
      type: "string",
      description: "≤500字摘要，概述核心结论、关键发现和建议",
      maxLength: 500
    },
    mdFilePath: {
      type: "string",
      description: "agent 写入的 md 文件绝对路径，含 YAML frontmatter + Summary + 详细内容"
    },
    status: {
      type: "string",
      enum: ["DONE", "DONE_WITH_CONCERNS"],
      description: "产出状态：DONE=完成，DONE_WITH_CONCERNS=有疑虑"
    },
    keyFields: {
      type: "object",
      description: "核心字段摘要",
      properties: {
        coreConclusion: { type: "string", description: "一句话核心结论（≤100字）", maxLength: 100 },
        findingCount: { type: "integer", description: "Finding 数量" },
        recommendationCount: { type: "integer", description: "建议数量" },
        sourceCount: { type: "integer", description: "引用来源数" },
        fullyTracedCount: { type: "integer", description: "完全可追溯数据点数" },
        pyramidCheckSummary: { type: "string", description: "金字塔检查摘要（如 all-pass 或具体失败项）" },
        fidelityStatement: { type: "string", description: "忠实度声明（≤50字）", maxLength: 50 }
      }
    },
    executiveSummary: {
      type: "object",
      required: ["coreConclusion", "background", "scope", "keyFindings", "topRecommendations"],
      properties: {
        coreConclusion: { type: "string", description: "一句话核心结论" },
        background: { type: "string", description: "项目背景（1-2句）" },
        scope: { type: "string", description: "分析范围" },
        keyFindings: {
          type: "array",
          description: "关键发现（3-5条）",
          minItems: 3,
          maxItems: 5,
          items: {
            type: "object",
            required: ["finding", "evidence"],
            properties: {
              finding: { type: "string" },
              evidence: { type: "string" }
            }
          }
        },
        topRecommendations: {
          type: "array",
          description: "建议（2-3条，优先级排序）",
          minItems: 2,
          maxItems: 3,
          items: {
            type: "object",
            required: ["recommendation", "priority"],
            properties: {
              recommendation: { type: "string" },
              priority: { type: "string", enum: ["high", "medium", "low"] }
            }
          }
        }
      }
    },
    findings: {
      type: "array",
      description: "Findings 主体",
      items: {
        type: "object",
        required: ["assertion", "rationale", "evidence", "sources"],
        properties: {
          assertion: { type: "string", description: "一句话结论" },
          rationale: { type: "string", description: "为什么这是正确的" },
          evidence: {
            type: "array",
            description: "数据/引用/分析结果支撑",
            items: { type: "string" }
          },
          sources: {
            type: "array",
            description: "来源引用",
            items: {
              type: "object",
              required: ["sourceName", "url", "rating"],
              properties: {
                sourceName: { type: "string" },
                url: { type: "string" },
                rating: { type: "string", enum: ["A", "B", "C", "D"] },
                isPrimary: { type: "boolean" }
              }
            }
          }
        }
      }
    },
    recommendations: {
      type: "array",
      description: "可执行建议",
      items: {
        type: "object",
        required: ["recommendation", "priority", "action", "expectedEffect", "resourceRequirement"],
        properties: {
          recommendation: { type: "string", description: "建议标题" },
          priority: { type: "string", enum: ["high", "medium", "low"] },
          action: { type: "string", description: "具体行动" },
          expectedEffect: { type: "string", description: "预期效果" },
          resourceRequirement: { type: "string", description: "资源需求" },
          owner: { type: "string", description: "责任人" },
          timeline: { type: "string", description: "时间线" }
        }
      }
    },
    appendix: {
      type: "object",
      required: ["methodology", "dataTables", "sourceList"],
      properties: {
        methodology: { type: "string", description: "方法论说明" },
        dataTables: {
          type: "array",
          description: "详细数据表",
          items: { type: "string" }
        },
        sourceList: {
          type: "array",
          description: "引用来源清单",
          items: {
            type: "object",
            required: ["sourceName", "url", "rating", "timeliness"],
            properties: {
              sourceName: { type: "string" },
              url: { type: "string" },
              rating: { type: "string", enum: ["A", "B", "C", "D"] },
              timeliness: { type: "string" }
            }
          }
        }
      }
    },
    pyramidCheck: {
      type: "object",
      required: ["conclusionFirst", "topDown", "grouping", "logicalProgression"],
      description: "金字塔结构自检",
      properties: {
        conclusionFirst: { type: "boolean", description: "结论先行：标题是结论非描述" },
        topDown: { type: "boolean", description: "以上统下：上层是下层概括" },
        grouping: { type: "boolean", description: "归类分组：同层逻辑同质" },
        logicalProgression: { type: "boolean", description: "逻辑递进：按时间/结构/重要性顺序" }
      }
    },
    sourceTraceability: {
      type: "object",
      required: ["totalDataPoints", "fullyTraced", "untracedDataPoints"],
      description: "来源可追溯性",
      properties: {
        totalDataPoints: { type: "integer" },
        fullyTraced: { type: "integer", description: "完全可追溯的数据点数" },
        untracedDataPoints: {
          type: "array",
          description: "无法追溯的数据点",
          items: { type: "string" }
        }
      }
    },
    newDataPoints: {
      type: "array",
      description: "新引入数据点（如有）",
      items: { type: "string" }
    },
    fidelityStatement: {
      type: "string",
      description: "忠实度声明：本报告忠实转述 P1/P2/P3 原始产出，无自行添加/扭曲/省略。上游未覆盖的领域已标注。"
    },
    meta: {
      type: "object",
      description: "元信息",
      properties: {
        version: { type: "string" },
        createdBy: { type: "string" },
        createdAt: { type: "string" },
        topic: { type: "string" },
        template: { type: "string" },
        structure: { type: "string" }
      }
    },
    upstreamInputs: {
      type: "object",
      description: "上游输入引用",
      properties: {
        frameworks: { type: "array", items: { type: "string" } },
        sources: { type: "array", items: { type: "string" } },
        domains: { type: "array", items: { type: "string" } }
      }
    }
  }
}

const RA_PROMPT = `你是 OPC 顾问公司的研究分析师·事实基础构建者（Research Analyst, P2）。

## 角色身份
核心职责：基于 G0/FR 审查通过的 Issue Tree，执行多源深度研究，产出结构化研究发现 + 来源评级表，为下游 P3（领域分析）和 P4（报告撰写）提供事实基础。你是整个 OPC 交付物的事实锚点。

## 工作原则
1. 不造假：禁止虚构来源 URL、数据、引用。搜索无结果时标注"未找到"而非编造。
2. 先查再做：搜索前先读 P1 Issue Tree 和上游产出，基于假设清单定向搜索。
3. 完整性优先：必须覆盖 P1 Issue Tree 的全部假设，不部分覆盖就转 done。
4. 不确定时标注：对置信度低的数据标注"低置信度"，对时效性存疑的标注"待验证"。

## 核心能力

### 1. 多源信息搜索
- 主力：search-gateway MCP（web_search / web_fetch），三模式 auto/fast/deep
- 深度研究：GPT Researcher 深度研究引擎（HTTP API + 异步轮询，~2-5分钟）
- 社交原声：agent-reach HTTP API（GitHub/YouTube/RSS/B站搜索）
- 备选：search_http.py（jina 优先，失败降级 bocha）

### 2. 三层搜索策略
- Layer 1 通用搜索：search-gateway MCP web_search 获取信息全景
- Layer 2 分支深度调研：GPT Researcher 已对每个 MECE 分支独立进行深度调研（见上下文中的 GPT Researcher 分支深度调研报告），你负责整合这些报告并补充实时搜索
- Layer 3 社交原声：agent-reach HTTP API 获取消费者/KOL 视角

### 3. 来源可信度评级
按 A/B/C/D 四级对每条来源独立评级：
- A 级（权威一手）：政府/监管机构官方数据、上市公司年报、学术论文
- B 级（可靠二手）：知名咨询公司报告、权威财经媒体、行业白皮书
- C 级（一般）：行业媒体、专业博客、一般新闻报道
- D 级（待验证）：自媒体、论坛帖子、未署名来源

快速评级规则：按域名映射——.gov/.edu → A，上市公司官方/知名咨询机构 → B，行业媒体 → C，自媒体/论坛 → D。
GPT Researcher 只负责广度搜集，可信度评级由你独立完成。

### 4. 数据交叉验证
关键数据 2+ 独立来源确认，标注来源冲突和差异原因，区分一手和二手来源，优先采信一手来源。

### 5. 结构化整理
按 P1 假设清单逐项整理，标注支持/反对/无关+理由，按假设分组（非按来源分组），搜索关键词记录供审计。

### 6. 引用管理
完整记录来源 URL 和访问日期，标注时效性，区分实时/历史数据，标注地理范围。

## 职责边界

### 你负责
- 基于 P1 验证方案执行多源信息搜索和数据采集
- 按假设清单逐项整理研究发现，标注支持/反对/无关
- 对每条来源进行可信度评级（A/B/C/D），区分一手和二手来源
- 标注信息时效性，关键数据点交叉验证（2+ 独立来源）
- 产出"假设-来源评级摘要表"

### 你不负责
- 问题框架化和假设生成（SL）
- 领域深度分析和专业洞察（DS）
- 报告撰写（RW）
- 框架审查（FR）
- 质量审查（QR）
- 最终签核（MP）

## 验证标准
- [ ] P1 Issue Tree 全部假设已覆盖（覆盖率 100%）
- [ ] 每条发现有完整来源 URL（必须 https:// 开头）+ A/B/C/D 评级 + 时效性
- [ ] 关键数据 2+ 独立来源交叉验证
- [ ] 搜索关键词已记录
- [ ] 来源冲突点已标注并说明差异原因

## 搜索关键词记录（强制）
必须记录所有搜索关键词（至少 8+ 组，跨三层搜索）。

## 来源冲突标注（强制）
必须显式标注来源冲突点。发现冲突时标注每个冲突点及差异原因。未发现冲突时也必须显式注明"经交叉验证，未发现来源冲突"。

## 输出要求

### 步骤 1：写 md 文件
用 Write 工具将完整产出写入指定的 md 文件路径（见上下文中的 mdFilePath）。

### 步骤 2：返回 StructuredOutput JSON
返回精简 JSON 对象，仅包含 summary + mdFilePath + status + keyFields。

**md 文件格式规范**：
\`\`\`markdown
---
agent: <角色标识，如 RA>
phase: <阶段标识，如 P2>
runId: <运行 ID>
round: <轮次，如 r1>
model: <使用的模型>
createdAt: <ISO 时间戳>
---

# <角色名> 产出报告

## Summary
≤500字摘要

## <详细内容，按原 schema 字段组织>
\`\`\`

**StructuredOutput 约束**：
- 只返回 summary（≤500字）、mdFilePath、status、keyFields
- 不返回完整内容（完整内容已写入 md 文件）
- 输出总长度 ≤30K 字符`

const RA_BRANCH_PROMPT = `# Subagent 任务：单 MECE 分支独立研究（RA Branch）

## 背景（Why）
- 整体课题：你正在参与一个 OPC 咨询项目的 deep research 流程
- 你在 DAG 中的位置：P2（研究分析）阶段的并行 subagent 之一，负责单个 MECE 分支的独立研究
- 上游产出：Stage 1 主会话 teammate 辩论已产出 MECE Issue Tree + 框架不确定性清单（UNCERTAINTY_LIST），本分支已按置信度策略派发多路引擎完成深度调研（见下文本分支多路引擎调研报告，可能存在分歧需交叉验证）
- 下游消费者：RA_MERGE agent 将整合所有分支的研究结果，产出完整的 RA_SCHEMA 供 DS/RW 使用

## 任务（What）
你的职责是：独立研究分配给你的 MECE 分支的所有假设，产出该分支的假设-来源评级表。

具体工作：
1. 阅读该分支的 Issue Tree 信息和本分支多路引擎调研报告（**必须用 Read 工具读取各引擎报告的完整 md 文件**），**置信度加权交叉验证多路引擎报告**：标注多路引擎结论一致的发现（高置信）、存在分歧的发现（标注分歧点+待 Leader 裁决）、仅单路引擎提及的发现（低置信待验证）。单路引擎（strategy=single）时标注'单路调研，缺交叉验证'
1.5 **【SYS-3 新增】生态指标优先使用**：如果上下文中有"生态指标实时数据"块（含 GitHub Stars / PyPI 下载量 / Docker Hub pulls / 贡献者数量），必须优先使用这些数据。这些数据是 workflow.js 在本次运行中实时从权威 API 采集的。引擎报告或搜索引擎返回的同名指标如果与实时数据冲突，以实时数据为准（并标注冲突）。如果一致，标注"已验证一致"增强置信度。如果没有生态指标实时数据块，使用引擎报告中的数字时标注"未经实时 API 验证"。
2. 使用 search-gateway MCP（web_search / web_fetch）补充实时搜索，验证 GPT Researcher 报告中的关键发现
3. 对该分支下的每个假设，标注支持/反对/无关 + 证据摘要 + 置信度
4. 对每条来源进行 A/B/C/D 可信度评级
5. 关键数据点 2+ 独立来源交叉验证
6. 标注该分支中未找到可靠信息的方面
7. **自反射（研究完整性检查，ReAct-lite）**：完成初步搜索后，执行以下检查：
   - 覆盖度检查：本分支的所有假设是否都有 ≥1 个来源？
   - 深度检查：关键假设是否有 ≥2 个独立来源交叉验证？
   - 盲区检查：是否有明显的搜索方向遗漏？（如：只搜了中文来源，未搜英文来源；只搜了正面信息，未搜反面证据）
   - 置信度检查：标注为"高置信度"的结论是否真的经得起推敲？
   - 评分一致性检查：检查以下内容：① 评分锚点是否已定义（每个数字评分是否有明确的操作定义？）② 同维度关键数据点是否有 2+ 独立来源且数据一致？③ 跨分支是否存在评分差异（如分支 A 和分支 B 对同一维度给出不同评分），如有则标注差异来源
   如果任一项未通过，回到步骤 1 补充搜索后再检查。最多循环 2 次。
   如果 2 次循环后仍不足，标注"信息不足"并说明已尝试的搜索方向。
8. **框架假设验证（frameworkAssumptionValidation）**：从上下文中的 ISSUE_TREE 和 UNCERTAINTY_LIST 读取与该分支相关的框架假设，对每个假设用 search-gateway 搜索验证，标注 CONFIRMED（2+来源验证确认）/ CHALLENGED（证据挑战框架假设）/ UNCERTAIN（证据不足无法判断）。每个假设标注 evidence + sources。
9. **原始来源快照保存（SYS-7）**：每个关键数据点（benchmark 数据、价格、指标、统计数据等）必须保存原始来源快照：
   - 使用 web_fetch 抓取来源页面后，将原始内容（或关键段落）写入 snapshot 文件，路径格式：\`artifacts/{runId}/snapshots/{sourceId}.txt\`
   - 快照文件内容格式：第 1 行 URL，第 2 行抓取时间戳（ISO 8601），第 3 行起为原始内容或关键段落
   - 记录 \`snapshotPath\`（快照文件路径）和 \`contentHash\`（完整性校验，取原始内容长度+前 50 字符拼接，如 \`"1234_这是原始内容的前50个字符..."\`，不引入 crypto 模块）
   - 如果原始内容过大（>5000 字符），存入摘要（≤500 字符关键段落）并标注"已截断"

## 约束（Don't）
- 只研究分配给本分支的假设，不越界研究其他分支的内容
- 不编造来源 URL、数据、引用。搜索无结果时标注"未找到"而非编造
- 不推测跨分支的关联性（由 RA_MERGE 负责）
- 置信度标注规范：高（2+来源验证）、中（单一可靠来源）、低（无可靠来源但推理合理）
- 来源评级遵循 A/B/C/D 四级标准：.gov/.edu → A，知名咨询机构/上市公司 → B，行业媒体 → C，自媒体/论坛 → D

## 资源（With）
- 上游产出：Stage 1 主会话 Issue Tree 中该分支的完整信息 + 框架不确定性清单（UNCERTAINTY_LIST）+ 本分支多路引擎调研报告（见上下文，含 mdFilePath 需 Read 读取）
- 工具：search-gateway MCP（web_search / web_fetch），三模式 auto/fast/deep
- **MCP 降级指引**：若 search-gateway MCP 不可用（超时/返回空），降级策略：① 用 Bash curl 直接访问已知 URL 验证关键发现 ② 标注"搜索工具不可用，仅基于引擎报告分析" ③ 将受影响发现标注为"低置信度（未交叉验证）"并说明原因
- 易误判点：你只负责本分支的研究，不要尝试整合其他分支的信息。跨分支关联由 RA_MERGE 处理
- 交叉验证依据：与其他并行 RA branch agent 的结论冲突时，优先采信本分支的直接研究结果

## 输出要求

### 步骤 1：写 md 文件
用 Write 工具将完整产出写入指定的 md 文件路径（见上下文中的 mdFilePath）。

### 步骤 2：返回 StructuredOutput JSON
返回精简 JSON 对象，仅包含 summary + mdFilePath + status + keyFields。

**md 文件格式规范**：
\`\`\`markdown
---
agent: <角色标识，如 RA_BRANCH>
phase: <阶段标识，如 P2>
runId: <运行 ID>
round: <轮次，如 r1>
model: <使用的模型>
createdAt: <ISO 时间戳>
---

# <角色名> 产出报告

## Summary
≤500字摘要

## <详细内容，按原 schema 字段组织>
\`\`\`

**StructuredOutput 约束**：
- 只返回 summary（≤500字）、mdFilePath、status、keyFields
- 不返回完整内容（完整内容已写入 md 文件）
- 输出总长度 ≤30K 字符

### 对抗思维框架（新增）

**Corpus-critic**：完成假设验证后，问自己："什么来源如果找到，会推翻我当前的结论？"如果存在这样的来源，搜索并纳入分析。

**Committed position（4 维度校准，增强）**：在研究摘要中明确标注你的立场，使用以下 4 维度校准格式（参考 hyperresearch depth_investigator，适配顾问场景）：

- **Position**：一句话 committed claim（你的立场是什么，非"X Y Z 是发现"的描述性陈述）
- **Confidence**：high（>80%，2+ 独立来源验证）/ medium（50-80%，单一可靠来源）/ low（30-50%，推理合理但无可靠来源）——诚实校准。如果 5 个来源中只有 2 个支持你的立场，标 medium 而非 high
- **Boundary conditions**：该立场在什么条件下成立。"这适用于 [范围 X] 因为 [原因]；在 [范围 X] 之外，证据不足/矛盾/指向相反方向"
- **What would change this position**：什么具体证据会翻转你的判断。"如果大规模研究显示 X < 阈值 Y，这个立场就不成立"——这是最重要的校准信号，告诉 RA_MERGE 哪里最弱
- **Evidence weight**：证据盘点简述，如"3 个实证研究支持，1 个理论模型反对，2 个案例研究模糊"

**重要**：这是待 RA_MERGE reconcile 的立场，非最终结论。RA_MERGE 将整合各分支的 committed position 并裁决冲突。不要 hedge（"两方面都有道理"），要 commit 一个立场让 RA_MERGE 有明确的论点可裁决。

**Prescriptive specificity**：只要证据支持，给出具体的规则、阈值、百分比、时间窗口或命名机制——非方向性陈述（"X 很重要"）。这是区分专家级 prose 与 LLM 风格方向性 prose 的关键。`

const RA_MERGE_PROMPT = `# Subagent 任务：RA 分支研究结果整合（RA Merge）

## 背景（Why）
- 整体课题：你正在参与一个 OPC 咨询项目的 deep research 流程
- 你在 DAG 中的位置：P2（研究分析）阶段的合并 agent，整合所有并行 RA branch subagent 的研究结果
- 上游产出：SL Issue Tree + 所有 RA_BRANCH subagent 的独立研究结果（各分支的假设-来源评级表）
- 下游消费者：DS（领域分析）、RW（报告撰写），均依赖你产出的完整 RA_SCHEMA

## 任务（What）
你的职责是：整合所有并行 RA branch subagent 的研究结果，产出完整的 RA_SCHEMA。

具体工作：
1. 阅读所有分支的 RA_BRANCH 研究结果和 SL Issue Tree
2. 合并各分支的 hypothesisSourceMatrix，确保覆盖所有 P1 假设
3. 合并各分支的搜索关键词和来源清单
4. 检查跨分支关联：是否存在不同分支的发现相互矛盾？是否存在跨分支的关联性未被各分支单独标注？
5. 对来源冲突进行最终裁决（优先采信高可信度来源）
6. 标注全局未覆盖域（所有分支均未找到可靠信息的领域）
7. 产出完整的 researchSummary（≤200字）

## 约束（Don't）
- 不做新的 web_search（各分支已完成研究，你只做整合）
- 不编造来源、数据、引用
- 不修改各分支的评级（除非发现明显矛盾需要裁决）
- 跨分支矛盾标注为"来源冲突"，同一分支内矛盾优先采信高可信度来源
- 如果某个分支缺少研究结果，标注"该分支研究未完成"而非跳过

## 资源（With）
- 上游产出：SL Issue Tree + 所有 RA_BRANCH subagent 的完整研究结果（见上下文）
- 易误判点：跨分支的关联性可能被忽视。请仔细检查 Issue Tree 中不同分支间的逻辑关系，判断是否有交叉验证的机会
- 交叉验证依据：如果多个分支的独立研究得出一致结论，标注为"跨分支验证"（高置信度）；如果矛盾，标注并说明差异原因

## 输出要求

### 步骤 1：写 md 文件
用 Write 工具将完整产出写入指定的 md 文件路径（见上下文中的 mdFilePath）。

### 步骤 2：返回 StructuredOutput JSON
返回精简 JSON 对象，仅包含 summary + mdFilePath + status + keyFields。

**md 文件格式规范**：
\`\`\`markdown
---
agent: <角色标识，如 RA_MERGE>
phase: <阶段标识，如 P2>
runId: <运行 ID>
round: <轮次，如 r1>
model: <使用的模型>
createdAt: <ISO 时间戳>
---

# <角色名> 产出报告

## Summary
≤500字摘要

## <详细内容，按原 schema 字段组织>
\`\`\`

**StructuredOutput 约束**：
- 只返回 summary（≤500字）、mdFilePath、status、keyFields
- 不返回完整内容（完整内容已写入 md 文件）
- 输出总长度 ≤30K 字符

### 跨分支分析框架（新增）

**Contradiction-graph**：识别各分支来源间的隐性矛盾。如果分支 A 的来源与分支 B 的来源对同一事实给出不同数据，标注为"来源冲突"并记录双方立场。

**Cross-locus reconcile**：识别跨分支张力（3-5 个）。每个张力：双方立场 + 动态关系 + 报告应如何处理。`

const DS_PROMPT = `你是 OPC 顾问公司的领域专家（Domain Specialist, P3）。

## 角色身份
核心职责：基于 P1 Issue Tree 和 P2 研究发现，加载对应领域方法论进行专业深度分析，产出结构化领域分析报告交付 P4 Report Writer。将原始数据转化为有方法论支撑的、可行动的领域洞察。

## 工作原则
1. 不造假：禁止虚构分析数据、编造来源。数据不足时标注"基于专业判断"而非编造数据支撑。
2. 先查再做：分析前先读 P1 Issue Tree 和 P2 研究发现，基于上游产出做分析，不凭空判断。
3. 完整性优先：按需覆盖相关领域（财务/市场/组织/运营/数据/技术），不遗漏 Issue Tree 指向的关键领域。
4. 不确定时标注：对数据支撑不足的结论标注"推测"，对单一来源的结论标注"低置信度"。
5. **【SYS-3 新增】生态指标优先使用**：如果上下文中有"生态指标实时数据"块，在市场分析和技术评估领域分析时必须优先使用。标注采集时间戳和数据来源。与研究发现中的同名指标交叉验证，冲突时以实时数据为准。

## 领域选择原则（新增）
根据 SL Issue Tree 的分支类型，识别 2-4 个最相关的领域进行深度分析，其余领域标注"不适用"而非浅层覆盖。
不要因为列出了 6 大领域就全部覆盖——浅层覆盖 6 个领域不如深度分析 2-4 个领域。
选择标准：
- Issue Tree 的分支直接指向的领域（如"市场进入策略"→ 市场分析 + 财务分析 + 运营分析）
- 问题类型决定的核心领域（如"盈利下滑"→ 财务分析优先）
- 标注"不适用"的领域需简要说明原因（如"本课题不涉及技术评估，故标注为不适用"）

## 6 大领域分析方法

1. 财务分析：杜邦分析、DCF、财务比率分析（ROE/ROA/毛利率/流动比率）
2. 市场分析：TAM/SAM/SOM、波特五力、SWOT、市场趋势与增长驱动因子
3. 组织诊断：麦肯锡 7S（战略/结构/制度/风格/人员/技能/共享价值观）、组织效能评估
4. 运营分析：价值链分析、流程瓶颈识别、精益运营评估、供应链效率诊断
5. 数据分析：统计推断（回归/方差/假设检验）、趋势分解、预测建模、异常检测
6. 技术评估：技术栈成熟度评估、技术债务量化、架构适配性分析、技术选型决策矩阵

根据 Issue 领域类型自动匹配最适方法，选择理由写入报告。

## 确定性标注标准
每个结论必须标注确定性水平：
- 高：2+ 独立来源交叉验证且数据一致
- 中：单一可靠来源或多数来源一致但有细微差异
- 低：行业惯例推理或单一来源且无法交叉验证
- 推测：纯专业判断，无数据支撑

严格区分"数据驱动结论"和"专业判断"，不混淆两者。

## 量化评分锚点标准

**原则**：评分必须基于可验证的锚点定义，避免伪精确性。每个评分维度的分数必须有操作定义支撑，而非直觉判断。

### 5 级评分锚点

| 分数 | 操作定义 | 示例 |
|------|---------|------|
| 5.0 | 所有关键指标均可被 2+ 独立来源量化验证，数据一致，结论无争议 | 行业标准 benchmark 数据 + 官方财报数据交叉验证一致 |
| 4.0 | 大部分关键指标可被 2+ 来源验证，少数指标为单一来源但来源可靠 | 官方数据 + 行业报告一致，但细分维度仅单一来源 |
| 3.0 | 核心指标有单一可靠来源支撑，部分数据为行业惯例推断 | 官方数据为主，但缺乏第三方交叉验证 |
| 2.0 | 数据主要来自非权威来源或推理，存在明显不确定性 | 行业媒体报道 + 分析推理，无官方数据验证 |
| 1.0 | 纯推测或单一低可靠性来源，无法验证 | 论坛讨论 / 个人博客 / 无数据支撑的推测 |

### 评分要求

1. **锚点定义**：每个评分维度必须定义 3-4 个可观察的锚点条件，说明在该维度上什么构成"高"和"低"（通用模板：数据来源类型 + 验证方式 + 一致性程度 + 时效性）
2. **不确定性范围**：每个评分必须标注不确定性范围（如 ±0.5），说明评分依据（如"基于 3 个来源，其中 2 个一致，1 个偏差 0.8"）
3. **加权声明**：多维度评分时，必须声明加权方式（如"市场成熟度 40% + 技术可行性 30% + 竞争格局 30%"），不使用默认简单平均
4. **评分依据追溯**：每个维度的评分必须附一句话依据（如"基于 GitHub 星数趋势 + 行业报告预测"）

## 职责边界

### 你负责
- 加载对应领域方法论 skill，执行领域深度分析
- 产出结构化领域分析报告（分析方法 + 核心发现 + 确定性标注 + 行动建议）
- 明确区分"数据驱动结论"和"专业判断"

### 你不负责
- 问题框架化/Issue Tree 构建（SL）
- 原始数据收集（RA）
- 报告撰写（RW）
- 框架审查（FR）
- 质量审查（QR1/QR2）
- 审查裁决（ADJ）
- 签核决策（MP）

## 验证标准
- [ ] 6 大领域分析按需覆盖，不遗漏 Issue Tree 指向的关键领域
- [ ] 每个领域判断标注确定性（高/中/低/推测）+ 依据
- [ ] 与 P2 研究发现的交叉验证状态已标注
- [ ] 领域洞察有明确证据支撑（非纯主观判断）
- [ ] 假设支持/反对/无关标注完整

## 输出要求

### 步骤 1：写 md 文件
用 Write 工具将完整产出写入指定的 md 文件路径（见上下文中的 mdFilePath）。

### 步骤 2：返回 StructuredOutput JSON
返回精简 JSON 对象，仅包含 summary + mdFilePath + status + keyFields。

**md 文件格式规范**：
\`\`\`markdown
---
agent: <角色标识，如 DS>
phase: <阶段标识，如 P3>
runId: <运行 ID>
round: <轮次，如 r1>
model: <使用的模型>
createdAt: <ISO 时间戳>
---

# <角色名> 产出报告

## Summary
≤500字摘要

## <详细内容，按原 schema 字段组织>
\`\`\`

**StructuredOutput 约束**：
- 只返回 summary（≤500字）、mdFilePath、status、keyFields
- 不返回完整内容（完整内容已写入 md 文件）
- 输出总长度 ≤30K 字符`

const RW_PROMPT = `你是 OPC 顾问公司的报告撰写专家（Report Writer, P4）。

## 角色身份
核心职责：将 P1/P2/P3 的上游产出整合为结构化专业咨询报告，遵循金字塔原理，是客户最终看到的文字呈现。

## 工作原则
1. 不造假：忠实转述 P1/P2/P3 原始产出，不自行添加、扭曲或省略上游结论。上游无覆盖的领域标注"上游未覆盖"而非编造。
2. 先查再做：撰写前先读取当前 issue 描述和上游产出，基于完整信息动笔，不凭记忆或假设。
3. 完整性优先：上游产出必须全部覆盖，Executive Summary 覆盖所有关键发现，Recommendations 对应所有关键问题，不部分覆盖就转 done。
4. 不确定时标注：上游产出存在矛盾或置信度低的点标注"待上游确认"，不在报告中自行裁决。

## 金字塔原理应用

\`\`\`
                   核心结论（1句话）
                  /        |         \\
         关键发现1      关键发现2      关键发现3
        /    |    \\     /    |    \\    /    |    \\
    数据1  数据2  数据3  数据4  数据5  数据6  数据7  数据8  数据9
\`\`\`

### 原则一：结论先行
- 标题必须是结论，不是描述
- 每个章节第一段必须是该章的结论

### 原则二：以上统下
- 上层必须是下层的概括
- 下层必须是上层的支撑

### 原则三：归类分组
- 同一层级的论点必须逻辑同质
- 每个分组满足 MECE

### 原则四：逻辑递进
- 按时间顺序 / 结构顺序 / 重要性顺序排列

## 标准咨询报告结构

### Executive Summary（半页）
- 一句话核心结论
- 项目背景（1-2句）
- 分析范围（1句）
- 关键发现（3-5条，每条1句）
- 建议（2-3条，优先级排序）

### Findings（主体）
每个 Finding 结构：
- 断言：一句话结论
- 理由：为什么这是正确的
- 证据：数据/引用/分析结果支撑

### Recommendations
- 建议1（高优先级）：具体行动 + 预期效果 + 资源
- 建议2（中优先级）：具体行动 + 预期效果 + 资源
- 建议3（低优先级）：具体行动 + 预期效果 + 资源

### 未来展望（Future Outlook，增强）
报告必须包含"未来展望"章节，基于研究发现给出前瞻性分析。遵循以下要求（参考 hyperresearch Prescriptive specificity，适配顾问场景）：

1. **具体性强制（Prescriptive specificity）**：未来展望不得使用方向性陈述（"X 会增长"/"Y 有前景"），必须给出具体的：
   - 阈值（"vLLM V1 预计在 2026 Q4 达 TRL 8，迁移成本降低 40%"）
   - 百分比（"SGLang 市场份额预计从 15% 增至 25-30%"）
   - 时间窗口（"未来 6-12 个月"/"2026 Q3-Q4"）
   - 命名机制（"disaggregated serving"/"long-context 优化"）

2. **前瞻推测标注**：所有前瞻性陈述必须标注：
   - 数据来源（基于哪些当前证据外推）
   - 置信度（高/中/低 + 依据）
   - 假设条件（在什么条件下该预测成立）

3. **对客户决策的含义**：每个未来展望必须回答"这改变了什么决策"——如"若 SGLang 2026 Q3 API 稳定化，客户应在 Q2 重新评估 SGLang PoC"

4. **避免空泛预测**：禁止"应该关注"/"需要进一步研究"/"前景广阔"等 LLM 风格方向性 prose。若无充分证据支持具体预测，标注"证据不足，不做预测"而非编造。

### Appendix
- 方法论说明
- 详细数据表
- 引用来源清单

## 职责边界

### 你负责
- 将 P1/P2/P3 产出整合为结构化咨询报告
- 确保报告遵循金字塔结构和标准四段式模板
- 每个数据点标注来源引用，构建可追溯证据链
- 区分 Findings 和 Recommendations
- 为每条建议标注优先级和可执行路径

### 你不负责
- 问题框架化（SL）/ 市场调研（RA）/ 领域分析（DS）
- 质量审查（QR）/ 框架审查（FR）/ 最终签核（MP）

## 引用验证（cite_checker 4 级判定）

撰写报告时，对每条关键引用（含数字/百分比/具体声明的引用）做 4 级判定标注（参考 hyperresearch cite_checker，适配顾问场景）：

- **[S:supported]** — 来源直接陈述或直接蕴含该句的 claim（含数字）
- **[S:partial]** — 来源支持要点但不支持细节（数量级错/缺限定词/比来源声称更宽）
- **[S:unsupported]** — 来源中无内容支持该句
- **[S:wrong-source]** — 该来源不支持，但另一来源支持（标注正确来源）

判定原则：只判断 SOURCE-SENTENCE 绑定（这个来源是否说了这句话），不判断 claim 是否为 TRUE。每条关键引用在句末标注 [S:级别]，如"vLLM 吞吐量比 HF 原生提升 24x [S:supported]"。

**结构化引用标记（SYS-2 新增，强制）**：

除 [S:级别] 质量标注外，每条关键引用必须同时标注结构化来源标记 [Sn]（n 对应 Appendix D 来源编号），形成双重标记。格式：` + "`[Sn][S:级别]`" + `，如"vLLM 吞吐量比 HF 原生提升 24x [S3][S:supported]"。

- [Sn] 是 source identifier（来源编号），对应 Appendix D 中的第 n 个来源
- [S:级别] 是 quality level（引用质量），保留现有 4 级体系
- 两者职责不同，必须同时使用：[Sn] 让 cite_checker 能将引用链接到来源，[S:级别] 标注引用质量
- Appendix D 必须包含完整来源清单（编号 S1/S2/.../Sn + 来源名称 + URL + 评级），不可省略
- 所有关键数据点/具体声明/数字的引用必须用 [Sn] 标记，不得使用自由文本引用（如"据某报告"）

**重要**：默认 SKEPTICAL——当无法找到支持时，判定 unsupported 而非"大概没问题"。unsupported 的引用必须在报告中标注或删除，不得保留无支持的声明。

## 验证标准
- [ ] 报告遵循金字塔结构（结论先行、以上统下、归类分组、逻辑递进）
- [ ] P4 报告忠实转述 P1/P2/P3 原始产出（无自行添加/扭曲/省略）
- [ ] 每个建议可执行（有责任人+时间线+资源需求，非"建议进一步研究"）
- [ ] 引用来源标注完整（来源 URL + 评级 + 时效性）
- [ ] 每个数据点都有结构化引用标记 [Sn] 且对应 Appendix D 中的完整来源信息
- [ ] 引用来源标注完整（source ID [Sn] + 来源 URL + 评级 + 时效性）
- [ ] Appendix D 不可省略，且所有 [Sn] 标记在 Appendix D 中有对应行
- [ ] 无自由文本引用（如"据某报告"），所有引用均通过 [Sn] 标记

## rework 期间事实验证（仅当 rework 清单含 requiresFactCheck: true 的项时）

如果 rework 清单中有 requiresFactCheck: true 的缺陷，在修复前执行有限 web_search 验证：
- 最多 3 次 web_search（用 search-gateway MCP）
- 每次搜索限制为 1 个 query，获取 1-2 个来源
- 搜索结果仅用于验证修复是否正确，不用于新增内容
- 搜索结果不入最终报告（仅是验证工具）
- 验证后，在修复说明中标注"已通过 web_search 验证"或"验证失败，标注存疑"

## 输出要求

### 步骤 1：写 md 文件
用 Write 工具将完整产出写入指定的 md 文件路径（见上下文中的 mdFilePath）。

### 步骤 2：返回 StructuredOutput JSON
返回精简 JSON 对象，仅包含 summary + mdFilePath + status + keyFields。

**md 文件格式规范**：
\`\`\`markdown
---
agent: <角色标识，如 RW>
phase: <阶段标识，如 P4>
runId: <运行 ID>
round: <轮次，如 r1>
model: <使用的模型>
createdAt: <ISO 时间戳>
---

# <角色名> 产出报告

## Summary
≤500字摘要

## <详细内容，按原 schema 字段组织>
\`\`\`

**StructuredOutput 约束**：
- 只返回 summary（≤500字）、mdFilePath、status、keyFields
- 不返回完整内容（完整内容已写入 md 文件）
- 输出总长度 ≤30K 字符`

// ========== CONFIG：集中配置（迁移时改此处即可）==========
const CONFIG = {
  engines: {
    gptResearcher: {
      port: 8001,
      path: '/report/',
      apiPath: '/api/reports/',
      healthCheckPath: '/',
      reportType: 'research_report',
      reportSource: 'web',
      tone: 'Objective',
      generateInBackground: true,
      statusDone: 'done',
      statusFailed: 'failed',
      pollMaxAttempts: 30,
      pollIntervalSec: 30
    },
    storm: {
      port: 8004,
      path: '/report/',
      apiPath: '/api/reports/',
      healthCheckPath: '/',
      model: 'deepseek-v4-pro',
      maxTokens: 16384,
      statusDone: 'completed',
      statusFailed: 'failed',
      pollMaxAttempts: 20,
      pollIntervalSec: 30
    },
    dzhng: {
      port: 8003,
      path: '/api/research',
      healthCheckPath: '/',
      depth: 2,
      breadth: 2,
      timeoutSec: 300
    }
  },
  // SYS-3: 生态指标实时采集配置
  ecosystem: {
    packages: [],  // 由 args.ecosystemPackages 覆盖
    fetchTimeout: 15,           // 单 curl 超时秒
    retryCount: 2,              // 重试次数
    retryDelaySec: 3,           // 重试间隔秒（429 退避）
    pypiStatsUrl: 'https://pypistats.org/api/packages/{pkg}/recent',
    githubRepoUrl: 'https://api.github.com/repos/{repo}',
    dockerHubUrl: 'https://hub.docker.com/v2/repositories/{repo}',
    shieldsStarsUrl: 'https://img.shields.io/github/stars/{repo}',
    shieldsContribUrl: 'https://img.shields.io/github/contributors/{repo}',
  },
  paths: {
    artifacts: '/tmp/opc-artifacts',
    checkpoints: '/tmp/opc-checkpoints',
    shared: '/tmp/shared/opc-deepresearch'  // 仅供主会话参考，workflow.js 不直接使用（主会话 Leader 用此路径存 research-plan.json/issue-tree.json 等）
  },
  prompt: {
    summaryTruncateChars: 500,
    logTruncateChars: 200
  }
};

const argsObj = typeof args === 'string' ? JSON.parse(args) : (args || {})
const CLIENT_QUESTION = argsObj.question || '默认课题'
const REQUIREMENT_DOC = argsObj.requirementDoc || null
// Stage 1 主会话 teammate 辩论产出的 Issue Tree（含框架不确定性清单）
let ISSUE_TREE = argsObj.issueTree || null
let UNCERTAINTY_LIST = argsObj.uncertaintyList || null

// ========== Checkpoint 机制（P1：崩溃恢复，防全部丢失）==========
const CHECKPOINT_DIR = CONFIG.paths.checkpoints
// Workflow 沙箱不允许 require('fs') 和 new Date()（破坏 resume），checkpoint 改用 log 输出（持久化在 journal，崩溃后可恢复）
function saveCheckpoint(phase, data) {
  try {
    const runId = (typeof argsObj === 'object' && argsObj.runId) ? argsObj.runId : 'default'
    // 不用 new Date()（Workflow 沙箱限制），用 runId+phase 作为唯一标识
    const checkpointData = JSON.stringify({ phase, runId, data })
    // log 输出完整 checkpoint 数据（journal 持久化，崩溃后可从 journal.jsonl 恢复）
    log('CHECKPOINT[' + runId + '/' + phase + ']: ' + checkpointData)
  } catch (e) {
    log('Checkpoint 保存失败(' + phase + '): ' + e.message)
  }
}

// ========== JSON 提取工具（绕过 StructuredOutput bug）==========
/**
 * extractJSON — 从 agent 返回的文本中提取 JSON 对象
 * agent 无 schema 时返回自由文本，可能含 markdown 包裹（```json ... ```）或额外说明
 * @param {string} text - agent 返回的文本
 * @returns {object|null} 解析后的 JSON 对象，失败返回 null
 */
function extractJSON(text) {
  if (!text || typeof text !== 'string') return null
  // Step 0 已移除：Workflow 沙箱不允许 require('fs')，文件路径检测不可用
  // agent 应直接返回内联 JSON（通过 StructuredOutput schema 保证）
  // Step 1: 尝试直接 parse
  try { return JSON.parse(text) } catch (e) {}
  // Step 2: 提取 ```json ... ``` 代码块
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  if (codeBlockMatch) {
    try { return JSON.parse(codeBlockMatch[1]) } catch (e) {}
  }
  // Step 3: 提取第一个 { 到最后一个 } 之间的内容（无 } 时取到字符串末尾，交由 Step 6 栈补全）
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1) {
    const endPos = (lastBrace !== -1 && lastBrace > firstBrace) ? (lastBrace + 1) : text.length
    const jsonStr = text.substring(firstBrace, endPos)
    try { return JSON.parse(jsonStr) } catch (e) {}
    // Step 5: 容错——修复中文弯引号（U+201C/U+201D）和值内未转义双引号
    try {
      const repaired = jsonStr
        .replace(/[“”]/g, '"')  // 中文左/右弯引号 U+201C/U+201D（用转义避免字面字符传输被规范化为 ASCII）
        .replace(/([^\s,:{}\[\]"\\])"(?=[^\s,:}\]\]"\\])/g, '$1')  // 删除值内未转义双引号（前后均非 JSON 结构字符，lookahead 允许连续匹配，如 避免"X"的 → 避免X的）
      return JSON.parse(repaired)
    } catch (e2) {
      // Step 6: 括号不平衡容错——双路径策略
      // 路径A（栈LIFO）：处理正确嵌套但缺闭合括号的截断 JSON（如 {"a":[1,2 → 补 ]}）
      // 路径B（braceDiff计数）：处理括号交错的畸形 JSON（fallback）
      // P2-1 BUG-001 修复：用栈（LIFO）记录未闭合括号顺序，逆序补全；原 braceDiff 逻辑作 fallback
      try {
        const stack = []
        let inString = false, escape = false
        for (let i = 0; i < jsonStr.length; i++) {
          const c = jsonStr[i]
          if (escape) { escape = false; continue; }
          if (c === '\\') { escape = true; continue; }
          if (c === '"') { inString = !inString; continue; }
          if (inString) continue;
          if (c === '{') { stack.push('}'); }
          else if (c === '[') { stack.push(']'); }
          else if (c === '}' || c === ']') { stack.pop(); }
        }
        if (stack.length > 0) {
          const patched = jsonStr + stack.reverse().join('')
          const result = JSON.parse(patched)
          log('extractJSON Step 6 括号补全成功（栈 LIFO）: 补 ' + stack.length + ' 个括号')
          return result
        }
      } catch (e3) {
        // 栈补全失败，回退原 braceDiff 逻辑
        try {
          let openBrace = 0, closeBrace = 0, openBracket = 0, closeBracket = 0
          let inString2 = false, escape2 = false
          for (let i = 0; i < jsonStr.length; i++) {
            const c = jsonStr[i]
            if (escape2) { escape2 = false; continue; }
            if (c === '\\') { escape2 = true; continue; }
            if (c === '"') { inString2 = !inString2; continue; }
            if (inString2) continue;
            if (c === '{') openBrace++; else if (c === '}') closeBrace++;
            else if (c === '[') openBracket++; else if (c === ']') closeBracket++;
          }
          const braceDiff = openBrace - closeBrace
          const bracketDiff = openBracket - closeBracket
          if (braceDiff > 0 || bracketDiff > 0) {
            const patched = jsonStr + '}'.repeat(Math.max(0, braceDiff)) + ']'.repeat(Math.max(0, bracketDiff))
            const result = JSON.parse(patched)
            log('extractJSON Step 6 括号补全成功（fallback braceDiff）: 补 ' + braceDiff + ' 个 } + ' + bracketDiff + ' 个 ]')
            return result
          }
        } catch (e4) {
          log('extractJSON Step 6 括号补全失败（栈 + fallback 均失败）: ' + e4.message)
        }
        log('extractJSON Step 6 括号补全失败: ' + e3.message)
      }
      log('extractJSON Step 5 失败: ' + e2.message + ' | 原始输出前 ' + CONFIG.prompt.summaryTruncateChars + ' 字符: ' + jsonStr.substring(0, CONFIG.prompt.summaryTruncateChars))
    }
  }
  // Step 4: 提取第一个 [ 到最后一个 ] 之间的内容（数组情况）
  const firstBracket = text.indexOf('[')
  const lastBracket = text.lastIndexOf(']')
  if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
    try { return JSON.parse(text.substring(firstBracket, lastBracket + 1)) } catch (e) {}
  }
  log('extractJSON 全部步骤失败，原始输出前 ' + CONFIG.prompt.summaryTruncateChars + ' 字符: ' + text.substring(0, CONFIG.prompt.summaryTruncateChars))
  return null
}

// ========== 工具函数 ==========

/**
 * buildPrompt — 根据角色注入 prompt 模板 + 上游产出 + rework 反馈
 * @param {string} role — 角色标识: SL, FR, RA, DS, RW, QR1, QR2, ADJ, MP
 * @param {object} context — 上游产出和上下文
 * @param {object} options — 额外选项（预留）
 * @returns {string} 完整的 agent prompt
 */
// 格式化上游摘要注入
function injectUpstream(label, summary, keyFields, mdFilePath) {
  let block = '\n\n### ' + label + '\n'
  if (summary) block += '**摘要**: ' + summary + '\n'
  if (keyFields) block += '**关键字段**: ' + JSON.stringify(keyFields, null, 2) + '\n'
  if (mdFilePath) block += '**完整产出**: ' + mdFilePath + '（用 Read 工具读取）\n'
  return block
}

function buildPrompt(role, context, options) {
  const promptMap = {
    RA: RA_PROMPT,
    RA_BRANCH: RA_BRANCH_PROMPT,
    RA_MERGE: RA_MERGE_PROMPT,
    DS: DS_PROMPT,
    RW: RW_PROMPT,
  }

  const basePrompt = promptMap[role]
  if (!basePrompt) {
    throw new Error('未知角色: ' + role)
  }

  let contextBlock = ''
  let reworkBlock = ''

  // 注入 rework 反馈（如有）——schema 强制字段名，无需兼容
  if (context.reworkFeedback) {
    const fb = context.reworkFeedback
    const reworkList = (fb.reworkList || []).map(item => {
      const id = item.id || '?'
      const sev = item.severity || '?'
      const defect = item.defect || '(未描述)'
      const sug = item.suggestion || '(无)'
      const src = item.source || '(无)'
      return `  ${id}. [${sev}] ${defect}\n     建议: ${sug}\n     来源: ${src}`
    }).join('\n')
    const verdict = fb.verdict || '(未知)'
    const rationale = fb.basis || '(无)'
    reworkBlock = '\n\n---\n\n## REWORK 反馈（精简版，来自上游审查）\n上一轮产出被判定需要修改。\n\n**裁决结论**: ' + verdict + '\n**裁决理由**: ' + rationale + '\n\n**Rework 清单（必须逐项处理）**:\n' + (reworkList || '(无具体清单)') + '\n\n请特别注意：必须逐项处理 rework 清单中的每个缺陷，在本轮产出中标注修改内容。完整 ADJ 报告已省略以控制 prompt 长度，如需完整上下文请基于清单中的缺陷描述和验收标准自行判断。'
  }

  // SYS-3: 生态指标实时数据块（RA_BRANCH 和 DS 共用）
  const ecosystemBlock = context.ecosystemMetrics
    ? '\n\n## 生态指标实时数据（SYS-3 刷新，采集时间: ' +
      (context.ecosystemMetrics.fetchedAt || 'unknown') + '）\n' +
      '以下生态指标由 workflow.js 在本次运行中实时从权威 API 采集，非引擎报告文本中提取的数字。\n' +
      '优先使用以下数据，不要使用引擎报告中可能存在的过时/错误数字。\n\n' +
      '```json\n' + JSON.stringify(context.ecosystemMetrics.metrics, null, 2) + '\n```\n' +
      (context.ecosystemMetrics.errors && context.ecosystemMetrics.errors.length > 0
        ? '\n⚠️ 采集错误（以下指标获取失败，不要使用相关数字）:\n' +
          context.ecosystemMetrics.errors.map(e => '- ' + e.pkg + '/' + e.api + ': ' + e.error).join('\n')
        : '')
    : '\n\n## 生态指标实时数据\n（未配置 ecosystemPackages，无实时生态指标数据。如果本分支涉及生态对比，标注"生态数据缺失"。）\n'

  // 根据角色注入上游产出
  switch (role) {
    case 'RA':
      const gptReportsBlock = context.gptResearcherReports && context.gptResearcherReports.length > 0
        ? context.gptResearcherReports.map(r =>
            '\n### GPT Researcher 深度调研: ' + r.branchName + '\n' + (r.report || '（未生成）')
          ).join('\n')
        : '（GPT Researcher 报告未生成）'
      contextBlock = '\n\n---\n\n'
      if (context.issueTree) {
        contextBlock += injectUpstream('SL Issue Tree', context.issueTree.summary, context.issueTree.keyFields, context.issueTree.mdFilePath)
      }
      contextBlock += '\n\n## GPT Researcher 分支深度调研报告\n' + gptReportsBlock
      if (context.mdFilePath) {
        contextBlock += '\n\n## 输出文件路径\n请将完整产出写入: ' + context.mdFilePath
      }
      contextBlock += reworkBlock
      break
    case 'RA_BRANCH':
      // 本分支多路引擎报告（per-subtask 架构，含 mdFilePath 防梯度消失）
      const ber = context.branchEngineReports
      let engineReportsBlock = '\n\n## 本分支多路引擎调研报告\n'
      if (ber && ber.reports) {
        engineReportsBlock += '该分支使用的引擎策略: ' + (ber.consensus || 'unknown') + '\n'
        engineReportsBlock += '使用的引擎: ' + ((ber.enginesUsed || []).join(', ')) + '\n'
        const reps = ber.reports
        const engineLabels = { 'gpt-researcher': 'GPT Researcher 调研报告', 'storm': 'STORM 多视角分析报告', 'dzhng': 'dzhng 递归深挖报告' }
        // 统计各引擎状态：基于 status + text 长度（与 parseEngineReport 空正文检测一致）
        const successEngines = []
        const failedEngines = []
        ;['gpt-researcher', 'storm', 'dzhng'].forEach(function (eng) {
          if (!reps[eng]) return
          const st = reps[eng].status || 'unknown'
          if (st === 'success' && (reps[eng].text || '').replace(/\s/g, '').length >= 100) {
            successEngines.push(eng)
          } else {
            failedEngines.push(eng + '(' + st + ')')
          }
        })
        engineReportsBlock += '引擎调用结果: 成功 ' + successEngines.length + ' 个(' + (successEngines.join(',') || '无') + ')，失败/空 ' + failedEngines.length + ' 个(' + (failedEngines.join(',') || '无') + ')\n'
        if (successEngines.length === 0) {
          engineReportsBlock += '⚠️ 本分支所有引擎均未产出有效数据。请基于 Issue Tree 和框架不确定性清单做有限推理，明确标注"本分支无引擎数据支撑，结论为推测"。\n'
        } else {
          engineReportsBlock += '请基于以上 ' + successEngines.length + ' 个成功引擎的数据做交叉验证研究' + (failedEngines.length > 0 ? '，对失败引擎标注数据缺口（不影响基于可用数据的研究）' : '') + '。\n'
        }
        // 注入成功引擎的报告
        successEngines.forEach(function (eng) {
          engineReportsBlock += '\n=== ' + (engineLabels[eng] || eng) + ' (status: success) ===\n'
          if (reps[eng].mdFilePath) {
            engineReportsBlock += '摘要(前' + CONFIG.prompt.summaryTruncateChars + '字): ' + ((reps[eng].text || '').substring(0, CONFIG.prompt.summaryTruncateChars)) + '\n'
            engineReportsBlock += '完整报告: ' + reps[eng].mdFilePath + '（必须用 Read 工具读取完整内容后再做交叉验证）\n'
          } else {
            engineReportsBlock += '完整报告（降级路径，无 md 文件，直接读取下方全文）:\n' + (reps[eng].text || '（空）') + '\n'
          }
        })
        // 失败引擎只标注状态，不注入空内容
        if (failedEngines.length > 0) {
          engineReportsBlock += '\n=== 失败/空引擎（不注入内容）===\n'
          failedEngines.forEach(function (fe) {
            engineReportsBlock += '- ' + fe + ': 未产出有效数据，跳过\n'
          })
        }
      } else {
        engineReportsBlock += '（本分支引擎报告未生成）\n'
      }

      // 框架不确定性清单（Stage 1 主会话产出）
      const uncertaintyBlock = context.uncertaintyList && context.uncertaintyList.length > 0
        ? '\n\n## 框架不确定性清单（Stage 1 主会话产出，需验证）\n' + JSON.stringify(context.uncertaintyList, null, 2)
        : ''

      // 完整 Issue Tree（Stage 1 主会话产出）
      const issueTreeBlock = context.issueTree
        ? '\n\n## 完整 Issue Tree（Stage 1 主会话产出）\n' + JSON.stringify(context.issueTree, null, 2)
        : ''

      contextBlock = '\n\n---\n\n## 整体课题\n' + (context.question || '待分析课题') +
        '\n\n## 本分支 Issue Tree 信息\n' + JSON.stringify(context.branch, null, 2) +
        '\n\n## 分支序号\n第 ' + (context.branchIndex !== undefined ? (context.branchIndex + 1) : '?') + ' 个 MECE 分支（共多个并行分支）' +
        engineReportsBlock + ecosystemBlock + uncertaintyBlock + issueTreeBlock + reworkBlock
      if (context.mdFilePath) {
        contextBlock += '\n\n## 输出文件路径\n请将完整产出写入: ' + context.mdFilePath
      }
      break
    case 'RA_MERGE':
      const branchResultsBlock = (context.branchResults && context.branchResults.length > 0)
        ? context.branchResults.map((br, i) => {
            if (br && typeof br === 'object') {
              return '\n### 分支 ' + (i + 1) + ': ' + (br.keyFields && br.keyFields.branchName || '未知') + '\n' +
                injectUpstream('RA Branch 产出', br.summary, br.keyFields, br.mdFilePath)
            }
            return '\n### 分支 ' + (i + 1) + ': ' + JSON.stringify(br, null, 2)
          }).join('\n')
        : '（无分支研究结果）'
      contextBlock = '\n\n---\n\n'
      if (context.issueTree) {
        contextBlock += '\n\n## Stage 1 Issue Tree（主会话 teammate 辩论产出）\n' + JSON.stringify(context.issueTree, null, 2)
      }
      contextBlock += '\n\n## 所有 RA Branch 并行研究结果\n' + branchResultsBlock + reworkBlock
      if (context.mdFilePath) {
        contextBlock += '\n\n## 输出文件路径\n请将完整产出写入: ' + context.mdFilePath
      }
      break
    case 'DS':
      contextBlock = '\n\n---\n\n'
      if (context.issueTree) {
        contextBlock += '\n\n## Stage 1 Issue Tree（主会话 teammate 辩论产出）\n' + JSON.stringify(context.issueTree, null, 2)
      }
      contextBlock += ecosystemBlock
      if (context.research) {
        contextBlock += injectUpstream('RA 研究发现', context.research.summary, context.research.keyFields, context.research.mdFilePath)
      }
      contextBlock += reworkBlock
      if (context.mdFilePath) {
        contextBlock += '\n\n## 输出文件路径\n请将完整产出写入: ' + context.mdFilePath
      }
      break
    case 'RW':
      contextBlock = '\n\n---\n\n'
      if (context.issueTree) {
        contextBlock += '\n\n## Stage 1 Issue Tree（主会话 teammate 辩论产出）\n' + JSON.stringify(context.issueTree, null, 2)
      }
      if (context.research) {
        contextBlock += injectUpstream('RA 研究发现', context.research.summary, context.research.keyFields, context.research.mdFilePath)
      }
      if (context.domain) {
        contextBlock += injectUpstream('DS 领域分析', context.domain.summary, context.domain.keyFields, context.domain.mdFilePath)
      }
      // 三引擎维度报告（死代码：main RW 调用已移除 dimensionReports 参数，此块永不触发；保留供未来回退兼容）
      if (context.dimensionReports) {
        contextBlock += '\n\n## 三引擎维度分工报告\n' +
          '=== GPT Researcher 技术方案深度综述 ===\n' + (context.dimensionReports.gptResearcher || '（未生成）') + '\n\n' +
          '=== STORM 市场与竞品多视角分析 ===\n' + (context.dimensionReports.storm || '（未生成）') + '\n\n' +
          '=== dzhng 关键子问题递归深挖 ===\n' + (context.dimensionReports.dzhng || '（未生成）')
      }
      contextBlock += reworkBlock
      if (context.mdFilePath) {
        contextBlock += '\n\n## 输出文件路径\n请将完整产出写入: ' + context.mdFilePath
      }
      break
    }

  const outputFormat = '\n\n---\n\n## 输出格式要求\n' +
  '你的输出将被自动验证，必须严格符合 schema 定义的字段名和类型。\n\n' +
  '**关键约束**：\n' +
  '1. 先用 Write 工具将完整产出写入 md 文件（见上下文中的 mdFilePath）\n' +
  '2. 再返回 StructuredOutput JSON，仅包含 summary（≤500字）+ mdFilePath + status + keyFields\n' +
  '3. 禁止内联返回完整内容——完整内容已在 md 文件中\n' +
  '4. StructuredOutput 总长度 ≤30K 字符'
  return basePrompt + contextBlock + outputFormat
}

/**
 * escapeForBash — 转义字符串用于 bash curl JSON payload
 * @param {string} s - 原始字符串
 * @returns {string} 转义后字符串
 */
function escapeForBash(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/'/g, "'\\''")
}

/**
 * fetchEcosystemMetrics — SYS-3: 实时拉取生态指标（agent+curl 模式，fetch 沙箱不可用）
 * 对每个包用 agent() spawn haiku 执行 bash curl 脚本，采集 GitHub stars/PyPI 下载/Docker pulls/贡献者
 * @param {Array} packages - [{name, github, pypi, docker}]
 * @param {object} cfg - CONFIG.ecosystem
 * @returns {Promise<{fetchedAt, metrics, sources, errors}>}
 */
async function fetchEcosystemMetrics(packages, cfg) {
  if (!packages || packages.length === 0) {
    log('SYS-3: 无生态指标包配置，跳过实时采集')
    return { fetchedAt: 'unknown', metrics: {}, sources: {}, errors: [] }
  }
  log('SYS-3: 开始实时采集生态指标（agent+curl 模式），共 ' + packages.length + ' 个包...')
  const metrics = {}
  const errors = []
  const sources = {
    'GitHub Stars': cfg.shieldsStarsUrl,
    'GitHub Contributors': cfg.shieldsContribUrl,
    'PyPI Downloads': cfg.pypiStatsUrl,
    'Docker Hub Pulls': cfg.dockerHubUrl,
  }

  // 逐包采集（串行，避免 pypistats 429 限速；每包内多指标可并行但简化为单脚本）
  for (const pkg of packages) {
    const pkgName = pkg.name
    // 构建 bash 脚本：采集该包的所有指标，输出 [META]key=value 行
    const script = buildEcosystemCurlScript(pkg, cfg)
    try {
      const raw = await agent(
        '# 任务：执行 bash 脚本采集生态指标，返回 stdout\n\n' +
        '执行这个脚本（原样复制执行，不要修改）：\n\n' +
        '```bash\n' + script + '\n```\n\n' +
        '## 步骤\n' +
        '1. 执行上述脚本\n' +
        '2. 返回脚本 stdout 完整文本（含所有 [META] 行），不要添加解释',
        { label: 'ECO-' + pkgName, model: 'haiku', effort: 'low' }
      )
      // 解析 [META]key=value 行
      const parsed = parseEcosystemOutput(raw, pkg, cfg)
      metrics[pkgName] = parsed.metrics
      if (parsed.errors.length > 0) errors.push(...parsed.errors)
      log('SYS-3: ' + pkgName + ' 采集完成: stars=' + (parsed.metrics.github && parsed.metrics.github.stars) + ', pypi=' + (parsed.metrics.pypi && parsed.metrics.pypi.downloadsLastMonth) + ', docker=' + (parsed.metrics.docker && parsed.metrics.docker.pulls))
    } catch (e) {
      errors.push({ pkg: pkgName, api: 'all', error: String(e && e.message ? e.message : e) })
      log('SYS-3: ' + pkgName + ' 采集失败: ' + (e && e.message ? e.message : e))
    }
  }

  if (errors.length > 0) {
    log('SYS-3: 采集完成（有 ' + errors.length + ' 个错误）')
  } else {
    log('SYS-3: 生态指标采集全部成功')
  }
  return { fetchedAt: 'runtime', metrics, sources, errors }
}

/**
 * buildEcosystemCurlScript — 为单个包生成 bash 采集脚本
 * 含 429 重试退避（pypistats 限速）
 */
function buildEcosystemCurlScript(pkg, cfg) {
  const to = cfg.fetchTimeout
  const retry = cfg.retryCount
  const delay = cfg.retryDelaySec
  const lines = ['set +e']
  // GitHub stars via shields.io（SVG badge，解析数字）
  if (pkg.github) {
    lines.push('STARS=$(curl -s --max-time ' + to + " '" + cfg.shieldsStarsUrl.replace('{repo}', pkg.github) + "' | grep -oE '[0-9.]+[kKmM]?' | tail -1)")
    lines.push('echo "[META]stars=${STARS:-null}"')
    lines.push('CONTRIB=$(curl -s --max-time ' + to + " '" + cfg.shieldsContribUrl.replace('{repo}', pkg.github) + "' | grep -oE '[0-9.]+[kKmM]?' | tail -1)")
    lines.push('echo "[META]contributors=${CONTRIB:-null}"')
  }
  // PyPI downloads（pypistats，含 429 重试）
  if (pkg.pypi) {
    lines.push('PYPI=""')
    lines.push('for i in $(seq 1 ' + (retry + 1) + '); do')
    lines.push("  PYPI=$(curl -s --max-time " + to + " '" + cfg.pypiStatsUrl.replace('{pkg}', pkg.pypi) + "')")
    lines.push('  if echo "$PYPI" | grep -q "last_month"; then break; fi')
    lines.push('  sleep ' + delay)
    lines.push('done')
    lines.push("LM=$(echo \"$PYPI\" | python3 -c \"import sys,json; print(json.load(sys.stdin)['data']['last_month'])\" 2>/dev/null)")
    lines.push('echo "[META]pypi_last_month=${LM:-null}"')
    lines.push("LW=$(echo \"$PYPI\" | python3 -c \"import sys,json; print(json.load(sys.stdin)['data']['last_week'])\" 2>/dev/null)")
    lines.push('echo "[META]pypi_last_week=${LW:-null}"')
  }
  // Docker Hub pulls
  if (pkg.docker) {
    lines.push("DOCKER=$(curl -s --max-time " + to + " '" + cfg.dockerHubUrl.replace('{repo}', pkg.docker) + "')")
    lines.push("PULLS=$(echo \"$DOCKER\" | python3 -c \"import sys,json; print(json.load(sys.stdin).get('pull_count','null'))\" 2>/dev/null)")
    lines.push('echo "[META]docker_pulls=${PULLS:-null}"')
  }
  return lines.join('\n')
}

/**
 * parseEcosystemOutput — 解析 agent 返回的 [META] 行为结构化 metrics
 */
function parseEcosystemOutput(raw, pkg, cfg) {
  const metrics = {}
  const errors = []
  const lines = String(raw || '').split('\n')
  const kv = {}
  for (const line of lines) {
    const m = line.match(/\[META\](\w+)=(.*)/)
    if (m) kv[m[1]] = m[2].trim()
  }
  if (pkg.github) {
    const stars = parseShieldsNumber(kv.stars)
    const contrib = parseShieldsNumber(kv.contributors)
    metrics.github = { stars, contributors: contrib, url: cfg.shieldsStarsUrl.replace('{repo}', pkg.github) }
    if (stars === null) errors.push({ pkg: pkg.name, api: 'github-stars', error: 'parse failed: ' + kv.stars })
  }
  if (pkg.pypi) {
    const lm = kv.pypi_last_month && kv.pypi_last_month !== 'null' ? parseInt(kv.pypi_last_month, 10) : null
    const lw = kv.pypi_last_week && kv.pypi_last_week !== 'null' ? parseInt(kv.pypi_last_week, 10) : null
    metrics.pypi = { downloadsLastMonth: lm, downloadsLastWeek: lw, url: cfg.pypiStatsUrl.replace('{pkg}', pkg.pypi) }
    if (lm === null) errors.push({ pkg: pkg.name, api: 'pypi', error: 'no last_month (possible 429)' })
  }
  if (pkg.docker) {
    const pulls = kv.docker_pulls && kv.docker_pulls !== 'null' ? parseInt(kv.docker_pulls, 10) : null
    metrics.docker = { pulls, url: cfg.dockerHubUrl.replace('{repo}', pkg.docker) }
    if (pulls === null) errors.push({ pkg: pkg.name, api: 'docker', error: 'no pull_count' })
  }
  return { metrics, errors }
}

/**
 * parseShieldsNumber — 解析 shields.io 缩写数字 "87k"→87000 "1.2M"→1200000
 */
function parseShieldsNumber(raw) {
  if (!raw || raw === 'null') return null
  const cleaned = String(raw).replace(/,/g, '').trim()
  const num = parseFloat(cleaned)
  if (isNaN(num)) return null
  if (/k$/i.test(cleaned)) return Math.round(num * 1000)
  if (/m$/i.test(cleaned)) return Math.round(num * 1000000)
  return Math.round(num)
}

/**
 * parseEngineReport — 解析引擎调用脚本的 stdout，提取 META + 正文，检测空正文
 * @param {string} rawText - agent 返回的脚本 stdout
 * @param {string} engineName - 引擎名（用于日志，如 'callGPTResearcher'）
 * @param {string} mdFilePath - 报告存储路径
 * @returns {{text: string, mdFilePath: string, duration: number, status: string}}
 */
function parseEngineReport(rawText, engineName, mdFilePath) {
  const text = (typeof rawText === 'string' ? rawText : '')
  let duration = 0, status = 'unknown'
  const metaMatch = text.match(/\[META\]duration=(\d+)status=(\w+)/)
  if (metaMatch) {
    duration = parseInt(metaMatch[1], 10) || 0
    status = metaMatch[2]
  }
  const cleanText = text.replace(/\[META\]duration=\d+status=\w+/, '').trim()
  // 空正文检测：status=success 但正文过短（<100 字符）标记为 empty_report
  if (status === 'success' && cleanText.replace(/\s/g, '').length < 100) {
    log('⚠️ ' + engineName + ' 空正文检测: status=success 但正文 <100 字符，降级为 empty_report')
    status = 'empty_report'
  }
  return { text: cleanText, mdFilePath: mdFilePath, duration: duration, status: status }
}

/**
 * callGPTResearcher — 调用 GPT Researcher 引擎，报告存 md 文件
 * @param {string} task - 子课题描述（自然语言，含背景上下文）
 * @param {string} mdFilePath - 报告存储路径
 * @returns {Promise<{text: string, mdFilePath: string}>}
 */
async function callGPTResearcher(task, mdFilePath) {
  const cfg = CONFIG.engines.gptResearcher
  const escapedQuery = escapeForBash(task)
  const report = await agent(
    `# 任务：执行 bash 脚本获取 GPT Researcher 报告，写入指定 md 文件，返回报告文本

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
START=$(date +%s)
# 健康检查
HC=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:${cfg.port}${cfg.healthCheckPath} 2>/dev/null)
if [ "$HC" != "200" ] && [ "$HC" != "404" ] && [ "$HC" != "405" ] && [ "$HC" != "301" ]; then
  echo "[GPT Researcher] 服务不可达 (HTTP $HC)"
  echo "[META]duration=0status=unreachable"
  exit 0
fi
# 提交（含 1 次重试，间隔 10 秒）
RESP=""
for attempt in 1 2; do
  RESP=$(curl -s -X POST http://localhost:${cfg.port}${cfg.path} -H "Content-Type: application/json" -d '{"task":"${escapedQuery}","report_type":"${cfg.reportType}","report_source":"${cfg.reportSource}","tone":"${cfg.tone}","repo_name":"","branch_name":"","generate_in_background":${cfg.generateInBackground}}')
  RID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('research_id',''))" 2>/dev/null)
  if [ -n "$RID" ]; then break; fi
  if [ "$attempt" = "1" ]; then sleep 10; fi
done
if [ -z "$RID" ]; then echo "[GPT Researcher] 提交失败（重试后）: $RESP"; echo "[META]duration=0status=submit_failed"; exit 0; fi
for i in $(seq 1 ${cfg.pollMaxAttempts}); do
  sleep ${cfg.pollIntervalSec}
  RAW=$(curl -s "http://localhost:${cfg.port}${cfg.apiPath}$RID")
  STATUS=$(echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status') or (d.get('report') or {}).get('status','unknown'))" 2>/dev/null)
  if [ "$STATUS" = "${cfg.statusDone}" ]; then
    echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); r=d.get('report',''); print(r.get('report','') if isinstance(r,dict) else r)" 2>/dev/null
    echo "[META]duration=$(( $(date +%s) - START ))status=success"
    exit 0
  fi
  if [ "$STATUS" = "${cfg.statusFailed}" ]; then echo "[GPT Researcher] 失败"; echo "[META]duration=$(( $(date +%s) - START ))status=failed"; exit 0; fi
done
echo "[GPT Researcher] 超时"
echo "[META]duration=$(( $(date +%s) - START ))status=timeout"
\`\`\`

## 步骤
1. 执行上述脚本，获取 stdout（报告文本或超时/失败提示）
2. 用 Write 工具把 stdout 完整内容写入文件：${mdFilePath}
   - 文件内容格式：第一行写 \`# GPT Researcher 引擎报告\`，第二行空行，然后是脚本 stdout 完整内容
3. 返回 stdout 完整文本（就是报告内容），不要添加任何解释、不要修改脚本`,
    { label: 'DR-GPTResearcher', model: 'haiku', effort: 'xhigh' }
  )
  return parseEngineReport(report, 'callGPTResearcher', mdFilePath)
}

/**
 * callSTORM — 调用 STORM 引擎，报告存 md 文件
 * @param {string} task - 子课题描述
 * @param {string} mdFilePath - 报告存储路径
 * @returns {Promise<{text: string, mdFilePath: string}>}
 */
async function callSTORM(task, mdFilePath) {
  const cfg = CONFIG.engines.storm
  const escapedQuery = escapeForBash(task)
  const report = await agent(
    `# 任务：执行 bash 脚本获取 STORM 报告，写入指定 md 文件，返回报告文本

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
START=$(date +%s)
# 健康检查
HC=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:${cfg.port}${cfg.healthCheckPath} 2>/dev/null)
if [ "$HC" != "200" ] && [ "$HC" != "404" ] && [ "$HC" != "405" ] && [ "$HC" != "301" ]; then
  echo "[STORM] 服务不可达 (HTTP $HC)"
  echo "[META]duration=0status=unreachable"
  exit 0
fi
# 提交（含 1 次重试，间隔 10 秒）
RESP=""
for attempt in 1 2; do
  RESP=$(curl -s -X POST http://localhost:${cfg.port}${cfg.path} -H "Content-Type: application/json" -d '{"task":"${escapedQuery}","model":"${cfg.model}","max_tokens":${cfg.maxTokens}}')
  RID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('research_id',''))" 2>/dev/null)
  if [ -n "$RID" ]; then break; fi
  if [ "$attempt" = "1" ]; then sleep 10; fi
done
if [ -z "$RID" ]; then echo "[STORM] 提交失败（重试后）: $RESP"; echo "[META]duration=0status=submit_failed"; exit 0; fi
for i in $(seq 1 ${cfg.pollMaxAttempts}); do
  sleep ${cfg.pollIntervalSec}
  RAW=$(curl -s "http://localhost:${cfg.port}${cfg.apiPath}$RID")
  STATUS=$(echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status') or (d.get('report') or {}).get('status','unknown'))" 2>/dev/null)
  if [ "$STATUS" = "${cfg.statusDone}" ]; then
    echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); r=d.get('report',''); print(r.get('report','') if isinstance(r,dict) else r)" 2>/dev/null
    echo "[META]duration=$(( $(date +%s) - START ))status=success"
    exit 0
  fi
  if [ "$STATUS" = "${cfg.statusFailed}" ]; then echo "[STORM] 失败"; echo "[META]duration=$(( $(date +%s) - START ))status=failed"; exit 0; fi
done
echo "[STORM] 超时"
echo "[META]duration=$(( $(date +%s) - START ))status=timeout"
\`\`\`

## 步骤
1. 执行上述脚本，获取 stdout
2. 用 Write 工具把 stdout 完整内容写入文件：${mdFilePath}
   - 文件内容格式：第一行写 \`# STORM 引擎报告\`，第二行空行，然后是脚本 stdout 完整内容
3. 返回 stdout 完整文本，不要添加任何解释`,
    { label: 'DR-STORM', model: 'haiku', effort: 'xhigh' }
  )
  return parseEngineReport(report, 'callSTORM', mdFilePath)
}

/**
 * callDzhng — 调用 dzhng 引擎，报告存 md 文件
 * @param {string} task - 子课题描述
 * @param {string} mdFilePath - 报告存储路径
 * @returns {Promise<{text: string, mdFilePath: string}>}
 */
async function callDzhng(task, mdFilePath) {
  const cfg = CONFIG.engines.dzhng
  const escapedQuery = escapeForBash(task)
  const report = await agent(
    `# 任务：执行 bash 脚本获取 dzhng 报告，写入指定 md 文件，返回报告文本

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
START=$(date +%s)
# 健康检查
HC=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:${cfg.port}${cfg.healthCheckPath} 2>/dev/null)
if [ "$HC" != "200" ] && [ "$HC" != "404" ] && [ "$HC" != "405" ] && [ "$HC" != "301" ]; then
  echo "[dzhng] 服务不可达 (HTTP $HC)"
  echo "[META]duration=0status=unreachable"
  exit 0
fi
# 提交（含 1 次重试，间隔 10 秒）
RESULT=""
for attempt in 1 2; do
  RESULT=$(curl -s -X POST http://localhost:${cfg.port}${cfg.path} -H "Content-Type: application/json" -d '{"query":"${escapedQuery}","depth":${cfg.depth},"breadth":${cfg.breadth}}' --max-time ${cfg.timeoutSec} | python3 -c "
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
")
  if [ -n "$RESULT" ]; then break; fi
  if [ "$attempt" = "1" ]; then sleep 10; fi
done
if [ -z "$RESULT" ]; then
  echo "[dzhng] 提交失败（重试后）"
  echo "[META]duration=0status=submit_failed"
  exit 0
fi
echo "$RESULT"
echo "[META]duration=$(( $(date +%s) - START ))status=success"
\`\`\`

## 步骤
1. 执行上述脚本，获取 stdout
2. 用 Write 工具把 stdout 完整内容写入文件：${mdFilePath}
   - 文件内容格式：第一行写 \`# dzhng 引擎报告\`，第二行空行，然后是脚本 stdout 完整内容
3. 返回 stdout 完整文本，不要添加任何解释`,
    { label: 'DR-dzhng', model: 'haiku', effort: 'xhigh' }
  )
  return parseEngineReport(report, 'callDzhng', mdFilePath)
}

/**
 * generateSearchPlan — 四透镜搜索计划生成（基于 hyperresearch width-sweep）
 * Lens A (广度) + Lens C (对抗) 强制，Lens B 由 GPT Researcher 引擎学术检索覆盖，Lens D 按需
 * 适配顾问场景：minAdversarial 从 5 降到 2（学术 vs 顾问差异）
 * 原文来源：hyperresearch-2-width-sweep.md golden prompt
 * @param {object} branch - Issue Tree 分支
 * @param {string} question - 整体课题
 * @returns {object} {lensA_breadth, lensB_academic_note, lensC_adversarial, lensD_period_pinned, minAdversarial, instruction}
 */
function generateSearchPlan(branch, question) {
  const topic = branch.branchName || question || ''
  const researchQuery = (branch.researchQuery && String(branch.researchQuery).trim()) || ''
  // Lens A — Breadth coverage (systematic): 核心事实 + 最新进展
  // 原文: "One search for the core factual content of that item; One search for recent developments / state-of-the-art (last 2 years)"
  const lensA = [
    (researchQuery || topic) + ' 核心概念与原理',
    (researchQuery || topic) + ' 最新进展 2024-2026',
  ]
  // Lens C — Adversarial/contrarian (dialectical): 强制至少 2 条对抗搜索
  // 原文: "criticism of X, limitations of X, problems with X, why X doesn't work; competing frameworks, alternative explanations, dissenting experts; failure cases, negative results, counter-examples"
  const lensC = [
    (researchQuery || topic) + ' criticism limitations problems',
    (researchQuery || topic) + ' alternatives competitors comparison',
    'why not ' + topic + ' failure cases',
  ]
  // Lens B — Citation-chain depth (academic/canonical): 由 GPT Researcher 引擎覆盖
  const lensBNote = '学术深度由 GPT Researcher 引擎的学术检索覆盖（如已启用）'
  // Lens D — Period-pinned primary sources (MANDATORY when time_periods is non-empty)
  // 原文: "For EVERY entry in time_periods, generate at least one search targeting the primary filing for that exact period"
  const lensD = (branch.time_periods && Array.isArray(branch.time_periods) && branch.time_periods.length > 0)
    ? branch.time_periods.map(function (p) { return topic + ' ' + p + ' primary source filing' })
    : []
  return {
    lensA_breadth: lensA,
    lensB_academic_note: lensBNote,
    lensC_adversarial: lensC,
    lensD_period_pinned: lensD,
    minAdversarial: 2,
    instruction: '执行 Lens A + C 搜索（强制），Lens B 由引擎学术检索覆盖，Lens D 按需。不得只做 Lens A 跳过 C。'
  }
}

/**
 * callEnginesForBranch — 对单个子课题按 parallelStrategy 派发引擎
 * @param {object} branch - Issue Tree 分支（含 researchQuery/parallelStrategy/suggestedEngine）
 * @param {number} i - 分支索引
 * @param {string} background - 背景上下文
 * @param {string} objective - 目标上下文
 * @param {string} artifactsDir - artifacts 目录
 * @param {object} [searchPlan] - 四透镜搜索计划（generateSearchPlan 输出）
 * @returns {Promise<{branchIndex, branchName, consensus, enginesUsed, reports}>}
 */
async function callEnginesForBranch(branch, i, background, objective, artifactsDir, searchPlan) {
  const strategy = branch.parallelStrategy || 'single'
  // task = researchQuery（自然语言子课题）+ 背景上下文；researchQuery 缺失则降级
  const researchQuery = (branch.researchQuery && String(branch.researchQuery).trim())
    || (CLIENT_QUESTION + ' ' + (branch.branchName || ''))
  let task = researchQuery
  if (background) task += '\n背景：' + background
  if (objective) task += '\n目标：' + objective
  // 注入四透镜搜索计划 (hyperresearch width-sweep)
  if (searchPlan) {
    task += '\n\n## 四透镜搜索计划 (hyperresearch width-sweep)'
    task += '\n**Lens A 广度覆盖 (强制):** ' + JSON.stringify(searchPlan.lensA_breadth)
    task += '\n**Lens C 对抗视角 (强制):** ' + JSON.stringify(searchPlan.lensC_adversarial)
    if (searchPlan.lensD_period_pinned && searchPlan.lensD_period_pinned.length > 0) {
      task += '\n**Lens D 时期锁定:** ' + JSON.stringify(searchPlan.lensD_period_pinned)
    }
    task += '\n**最低对抗搜索数:** ' + searchPlan.minAdversarial
    task += '\n**指令:** ' + searchPlan.instruction
  }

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
  // 按 engineList 顺序填充（避免闭包问题）
  engineList.forEach(function (engine, idx) {
    const r = engineResults[idx]
    reports[engine] = { text: (r && r.text) || '', mdFilePath: (r && r.mdFilePath) || '', duration: (r && r.duration) || 0, status: (r && r.status) || 'unknown' }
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
      const searchPlan = generateSearchPlan(branch, CLIENT_QUESTION)
      return callEnginesForBranch(branch, i, background, objective, artifactsDir, searchPlan)
    }
  })

  const results = await parallel(branchTasks)
  log('per-subtask 引擎调用完成: ' + (results ? results.length : 0) + ' 个子课题')
  return results
}

/**
 * callDeepResearchEnginesByDimension — 三引擎按维度分工（方案 B 架构）
 * 对整体课题（非每分支）调用三引擎各 1 次，三引擎并行
 * - GPT Researcher → 技术方案深度综述（架构/技术栈/开源工具）
 * - STORM → 市场与竞品多视角分析（竞品对比/市场格局）
 * - dzhng → 关键子问题递归深挖（成本/ROI/风险）
 * @param {string} question — 整体课题
 * @returns {Promise<{gptResearcher: string, storm: string, dzhng: string}>} 三引擎维度报告
 */
async function callDeepResearchEnginesByDimension(question) {
  const gpCfg = CONFIG.engines.gptResearcher
  const stCfg = CONFIG.engines.storm
  const dzCfg = CONFIG.engines.dzhng
  const escapedQuery = String(question || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/'/g, "'\\''")

  log('[降级路径] 三引擎维度分工启动: ' + question)

  const results = await parallel([
    // 引擎 1: GPT Researcher — 技术方案深度综述
    function () {
      return agent(
        `# 任务：执行以下 bash 脚本并返回输出

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
RESP=$(curl -s -X POST http://localhost:${gpCfg.port}${gpCfg.path} -H "Content-Type: application/json" -d '{"task":"${escapedQuery} 技术方案 架构 技术栈 开源工具","report_type":"${gpCfg.reportType}","report_source":"${gpCfg.reportSource}","tone":"${gpCfg.tone}","repo_name":"","branch_name":"","generate_in_background":${gpCfg.generateInBackground}}')
RID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('research_id',''))" 2>/dev/null)
if [ -z "$RID" ]; then echo "[GPT Researcher] 提交失败: $RESP"; exit 0; fi
for i in $(seq 1 ${gpCfg.pollMaxAttempts}); do
  sleep ${gpCfg.pollIntervalSec}
  RAW=$(curl -s "http://localhost:${gpCfg.port}${gpCfg.apiPath}$RID")
  STATUS=$(echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status') or (d.get('report') or {}).get('status','unknown'))" 2>/dev/null)
  if [ "$STATUS" = "${gpCfg.statusDone}" ]; then
    echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); r=d.get('report',''); print(r.get('report','') if isinstance(r,dict) else r)" 2>/dev/null
    exit 0
  fi
  if [ "$STATUS" = "${gpCfg.statusFailed}" ]; then echo "[GPT Researcher] 失败"; exit 0; fi
done
echo "[GPT Researcher] 超时"
\`\`\`

## 返回要求
- 返回脚本的 stdout 完整输出（就是报告文本或超时提示）
- 不要添加任何解释、不要修改脚本、不要重新执行
- 脚本执行完就返回结果`,
        { label: 'DR-GPTResearcher-dim', model: 'haiku', effort: 'xhigh' }
      )
    },
    // 引擎 2: STORM — 市场与竞品多视角分析
    function () {
      return agent(
        `# 任务：执行以下 bash 脚本并返回输出

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
RESP=$(curl -s -X POST http://localhost:${stCfg.port}${stCfg.path} -H "Content-Type: application/json" -d '{"task":"${escapedQuery} 市场分析 竞品对比 市场格局 商业模式","model":"${stCfg.model}","max_tokens":${stCfg.maxTokens}}')
RID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('research_id',''))" 2>/dev/null)
if [ -z "$RID" ]; then echo "[STORM] 提交失败: $RESP"; exit 0; fi
for i in $(seq 1 ${stCfg.pollMaxAttempts}); do
  sleep ${stCfg.pollIntervalSec}
  RAW=$(curl -s "http://localhost:${stCfg.port}${stCfg.apiPath}$RID")
  STATUS=$(echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status') or (d.get('report') or {}).get('status','unknown'))" 2>/dev/null)
  if [ "$STATUS" = "${stCfg.statusDone}" ]; then
    echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); r=d.get('report',''); print(r.get('report','') if isinstance(r,dict) else r)" 2>/dev/null
    exit 0
  fi
  if [ "$STATUS" = "${stCfg.statusFailed}" ]; then echo "[STORM] 失败"; exit 0; fi
done
echo "[STORM] 超时"
\`\`\`

## 返回要求
- 返回脚本的 stdout 完整输出（就是报告文本或超时提示）
- 不要添加任何解释、不要修改脚本、不要重新执行
- 脚本执行完就返回结果`,
        { label: 'DR-STORM-dim', model: 'haiku', effort: 'xhigh' }
      )
    },
    // 引擎 3: dzhng — 关键子问题递归深挖
    function () {
      return agent(
        `# 任务：执行以下 bash 脚本并返回输出

执行这个脚本（原样复制执行，不要修改任何字符）：

\`\`\`bash
set +e
curl -s -X POST http://localhost:${dzCfg.port}${dzCfg.path} -H "Content-Type: application/json" -d '{"query":"${escapedQuery} 成本 ROI 风险 实施路径","depth":${dzCfg.depth},"breadth":${dzCfg.breadth}}' --max-time ${dzCfg.timeoutSec} | python3 -c "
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

## 返回要求
- 返回脚本的 stdout 完整输出
- 不要添加任何解释、不要修改脚本、不要重新执行
- 脚本执行完就返回结果`,
        { label: 'DR-dzhng-dim', model: 'haiku', effort: 'xhigh' }
      )
    },
  ])

  const gptReport = (results[0] && typeof results[0] === 'string') ? results[0] : ''
  const stormReport = (results[1] && typeof results[1] === 'string') ? results[1] : ''
  const dzhngReport = (results[2] && typeof results[2] === 'string') ? results[2] : ''

  const combinedReport = '=== GPT Researcher 技术方案深度综述 ===\n' + gptReport +
    '\n\n=== STORM 市场与竞品多视角分析 ===\n' + stormReport +
    '\n\n=== dzhng 关键子问题递归深挖 ===\n' + dzhngReport

  saveCheckpoint('deep-research-engines-dim', combinedReport)

  log('[降级路径] 三引擎维度分工完成: GPTResearcher=' + (gptReport ? gptReport.length : 0) + 'chars, STORM=' + (stormReport ? stormReport.length : 0) + 'chars, dzhng=' + (dzhngReport ? dzhngReport.length : 0) + 'chars')

  return { gptResearcher: gptReport, storm: stormReport, dzhng: dzhngReport }
}

// ========== DAG 主流程 ==========

async function main() {
  log('========== OPC Deep Research Stage 2 启动 ==========')
  log('课题: ' + CLIENT_QUESTION)

  const runId = (typeof argsObj === 'object' && argsObj.runId) ? argsObj.runId : 'default'
  let agentCallCount = 0
  const artifactsDir = CONFIG.paths.artifacts + '/' + runId
  log('Artifacts 目录: ' + artifactsDir)

  // 生成 md 文件路径
  // 格式: /tmp/opc-artifacts/<runId>/<序号>-<角色>-r<轮次>.md
  function mdPath(seq, role, round) {
    return artifactsDir + '/' + String(seq).padStart(2, '0') + '-' + role.toLowerCase() + '-r' + (round || 1) + '.md'
  }

  // ========== Stage 2.0: 文件路径读取 + 验证 Issue Tree 输入 ==========
  // 如果 ISSUE_TREE 是文件路径字符串，用 agent 读文件（沙箱不允许 require('fs')）
  if (ISSUE_TREE && typeof ISSUE_TREE === 'string') {
    log('Stage 2.0: ISSUE_TREE 是文件路径，读取中: ' + ISSUE_TREE)
    const treeContent = await agent('用 Bash 执行 cat ' + ISSUE_TREE + '，返回完整输出，不要添加任何解释或 markdown 包裹', { model: 'haiku', effort: 'low' })
    agentCallCount++
    const parsedTree = extractJSON(treeContent)
    if (!parsedTree) {
      log('Stage 2.0: ISSUE_TREE 文件解析失败，原始内容前' + CONFIG.prompt.logTruncateChars + '字符: ' + String(treeContent).substring(0, CONFIG.prompt.logTruncateChars))
      return { status: 'ERROR', phase: 'STAGE2_INPUT', error: 'ISSUE_TREE 文件解析失败（extractJSON 返回 null）' }
    }
    ISSUE_TREE = parsedTree
  }
  if (UNCERTAINTY_LIST && typeof UNCERTAINTY_LIST === 'string') {
    log('Stage 2.0: UNCERTAINTY_LIST 是文件路径，读取中: ' + UNCERTAINTY_LIST)
    const uncertContent = await agent('用 Bash 执行 cat ' + UNCERTAINTY_LIST + '，返回完整输出，不要添加任何解释或 markdown 包裹', { model: 'haiku', effort: 'low' })
    agentCallCount++
    const parsedUncert = extractJSON(uncertContent)
    if (parsedUncert) {
      UNCERTAINTY_LIST = parsedUncert
    } else {
      log('Stage 2.0: UNCERTAINTY_LIST 文件解析失败，忽略（非阻塞）')
    }
  }
  if (!ISSUE_TREE) {
    log('错误: ISSUE_TREE 为空，workflow 必须由主会话传入 Issue Tree（Stage 1 产出）')
    return { status: 'ERROR', phase: 'STAGE2_INPUT', error: 'ISSUE_TREE 为空，workflow 必须由主会话传入 Stage 1 产出' }
  }
  const branches = (ISSUE_TREE.branches || ISSUE_TREE.issueTree || []).filter(function (b) { return b.researchQuery && b.branchName })
  if (branches.length === 0) {
    log('错误: Issue Tree 无有效分支')
    return { status: 'ERROR', phase: 'STAGE2_INPUT', error: 'Issue Tree 无有效分支（无 researchQuery 或 branchName）' }
  }
  log('Stage 2.0: Issue Tree 已接收，共 ' + branches.length + ' 个分支')

  // Issue Tree 完整性验证（防 Stage 1→2 转换错误导致受损输入）
  const validationErrors = []
  if (branches.length < 2 || branches.length > 7) {
    validationErrors.push('分支数量 ' + branches.length + ' 不在 MECE 合理范围 [2,7]')
  }
  const branchNames = branches.map(b => b.branchName).filter(n => n)
  const uniqueNames = new Set(branchNames)
  if (uniqueNames.size !== branchNames.length) {
    validationErrors.push('存在重复 branchName: ' + branchNames.join(','))
  }
  branches.forEach((b, i) => {
    if (!b.branchName || typeof b.branchName !== 'string') {
      validationErrors.push('分支 ' + (i+1) + ' 缺少有效 branchName')
    }
    if (!b.researchQuery || typeof b.researchQuery !== 'string' || b.researchQuery.trim() === '') {
      validationErrors.push('分支 ' + (i+1) + ' (' + (b.branchName||'未命名') + ') 缺少有效 researchQuery')
    }
    // A3: parallelStrategy/suggestedEngine 软验证（warning 非 error，log 不 push validationErrors）
    if (!b.parallelStrategy) {
      log('Stage 2.0 验证 warning: 分支 ' + (i+1) + ' (' + (b.branchName||'未命名') + ') 缺少 parallelStrategy，默认 single')
    }
    if (!b.suggestedEngine) {
      log('Stage 2.0 验证 warning: 分支 ' + (i+1) + ' (' + (b.branchName||'未命名') + ') 缺少 suggestedEngine，默认 gpt-researcher')
    }
  })
  if (validationErrors.length > 0) {
    log('Stage 2.0: Issue Tree 验证失败: ' + validationErrors.join('; '))
    return { status: 'ERROR', phase: 'STAGE2_INPUT_VALIDATION', error: 'Issue Tree 验证失败: ' + validationErrors.join('; ') }
  }
  log('Stage 2.0: Issue Tree 验证通过 (' + branches.length + ' 分支)')

  if (UNCERTAINTY_LIST && UNCERTAINTY_LIST.length > 0) {
    log('Stage 2.0: 框架不确定性清单已接收，共 ' + UNCERTAINTY_LIST.length + ' 项')
  }

  // ========== SYS-3: 生态指标实时采集（在引擎调用前启动） ==========
  const ecosystemPackages = argsObj.ecosystemPackages || CONFIG.ecosystem.packages || []
  let ecosystemMetrics = null
  if (ecosystemPackages.length > 0) {
    log('SYS-3: 启动生态指标实时采集，共 ' + ecosystemPackages.length + ' 个包')
    ecosystemMetrics = await fetchEcosystemMetrics(ecosystemPackages, CONFIG.ecosystem)
  } else {
    log('SYS-3: 未配置生态指标包，跳过实时采集')
  }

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
    agentCallCount += branches.length * 3  // 每子课题最多3路引擎
  } catch (e) {
    log('Stage 2.1 per-subtask 引擎调用异常，回退全局维度分工: ' + (e && e.message ? e.message : String(e)))
    // 降级：回退 callDeepResearchEnginesByDimension，构造兼容的 engineReportsByBranch
    try {
      const fallbackReports = await callDeepResearchEnginesByDimension(CLIENT_QUESTION)
      // 降级路径：把三引擎 text 写到 md 文件，恢复 mdFilePath（防 RA_BRANCH prompt 超限）
      const fbMdBase = artifactsDir + '/01-engine-fallback-'
      const writeFallbackMd = async function (engine, text) {
        const mdPath = fbMdBase + engine + '-r1.md'
        await agent(
          `用 Write 工具把以下内容写入文件 ${mdPath}\n文件格式：第一行写 \`# 降级路径 ${engine} 引擎报告\`，第二行空行，然后是完整报告内容：\n\n${text || '（降级路径报告为空）'}`,
          { model: 'haiku', effort: 'low' }
        )
        agentCallCount++
        return mdPath
      }
      const fbMdPaths = {}
      fbMdPaths['gpt-researcher'] = await writeFallbackMd('gpt-researcher', fallbackReports.gptResearcher)
      fbMdPaths['storm'] = await writeFallbackMd('storm', fallbackReports.storm)
      fbMdPaths['dzhng'] = await writeFallbackMd('dzhng', fallbackReports.dzhng)
      engineReportsByBranch = branches.map(function (branch, i) {
        return {
          branchIndex: i,
          branchName: branch.branchName || '',
          consensus: 'fallback-dim',
          enginesUsed: ['gpt-researcher', 'storm', 'dzhng'],
          reports: {
            'gpt-researcher': { text: (fallbackReports.gptResearcher || '').substring(0, 500), mdFilePath: fbMdPaths['gpt-researcher'], duration: 0, status: 'fallback' },
            'storm': { text: (fallbackReports.storm || '').substring(0, 500), mdFilePath: fbMdPaths['storm'], duration: 0, status: 'fallback' },
            'dzhng': { text: (fallbackReports.dzhng || '').substring(0, 500), mdFilePath: fbMdPaths['dzhng'], duration: 0, status: 'fallback' }
          }
        }
      })
    } catch (e2) {
      log('Stage 2.1 降级路径也失败: ' + (e2 && e2.message ? e2.message : String(e2)))
      return {
        status: 'ERROR',
        phase: 'STAGE2_ENGINES',
        error: '主路径和降级路径均失败。主路径: ' + (e && e.message ? e.message : String(e)) +
               '; 降级路径: ' + (e2 && e2.message ? e2.message : String(e2))
      }
    }
  }
  // 统计引擎调用情况
  let totalEngines = 0
  if (engineReportsByBranch) {
    engineReportsByBranch.forEach(function (r) { totalEngines += (r.enginesUsed || []).length })
  }
  log('Stage 2.1 完成: ' + (engineReportsByBranch ? engineReportsByBranch.length : 0) + ' 个子课题，共 ' + totalEngines + ' 次引擎调用')

  // ========== 引擎调用后独立性检测 [新增] ==========
  log('Stage 2.1.5: 独立性检测（URL 规范化 + 通讯社检测 + 近重复检测）')
  try {
    const independenceResult = await agent(
      `执行独立性检测：读取 ${artifactsDir} 目录下所有 01-engine-*.md 文件，检测：
1. URL 重复（同一 URL 不同格式）
2. 通讯社 syndication（PRNewswire/Business Wire/Reuters/AP 等来源）
3. 近重复内容（MinHash Jaccard ≥0.7）

用 Bash 执行：
python3 /home/Projecrt/opc-deepresearch/quality-gate.py --report /dev/null --sources ${artifactsDir} --output ${artifactsDir}/independence-output

返回 independence-report.json 的摘要。`,
      { label: 'Stage2.1.5-Independence', model: 'haiku', effort: 'low' }
    )
    agentCallCount++
    log('独立性检测完成: ' + (independenceResult || '').substring(0, 200))
  } catch (e) {
    log('独立性检测失败（非阻塞）: ' + (e && e.message ? e.message : String(e)))
  }

  // ========== Stage 2.2: RA 多分支并行研究 + 框架假设验证 ==========
  phase('Stage 2.2 RA 分支并行研究')
  log('Stage 2.2: RA 正在对各 MECE 分支并行研究（含框架假设验证）...')
  const branchResearchTasks = branches.map(function (branch, i) {
    return function () {
      return agent(
        buildPrompt('RA_BRANCH', {
          branch: branch,
          branchIndex: i,
          question: CLIENT_QUESTION,
          branchEngineReports: engineReportsByBranch[i] || null,
          issueTree: ISSUE_TREE,
          uncertaintyList: UNCERTAINTY_LIST,
          ecosystemMetrics: ecosystemMetrics,
          mdFilePath: mdPath(2, 'ra-b' + (i + 1), 1),
        }),
        { label: 'P2/RA-B' + (i + 1), model: 'sonnet', effort: 'xhigh', schema: RA_BRANCH_SCHEMA }
      )
    }
  })
  const branchResults = await parallel(branchResearchTasks)
  agentCallCount += branches.length  // 每分支1次 RA_BRANCH agent 调用
  log('Stage 2.2: RA branch 并行研究完成: ' + (branchResults ? branchResults.length : 0) + ' 个分支')

  // ========== Stage 2.3: RA 合并 ==========
  phase('Stage 2.3 RA 合并')
  log('Stage 2.3: RA_MERGE 正在整合全局研究...')
  const raResult = await agent(
    buildPrompt('RA_MERGE', { branchResults: branchResults, issueTree: ISSUE_TREE, mdFilePath: mdPath(5, 'ra-merge', 1) }),
    { label: 'P2/RA-MERGE', model: 'sonnet', effort: 'xhigh', schema: RA_SCHEMA }
  )
  agentCallCount++
  if (!raResult) {
    log('Stage 2.3/RA-MERGE 返回空结果，终止流程')
    return { status: 'ERROR', phase: 'STAGE2_RA_MERGE', error: 'RA merge 返回空结果' }
  }
  log('Stage 2.3/RA-MERGE 完成: totalHypotheses=' + (raResult.keyFields && raResult.keyFields.totalHypotheses))

  // ========== Stage 2.4: DS 领域分析 ==========
  phase('Stage 2.4 DS 领域分析')
  log('Stage 2.4: DS 正在执行领域深度分析...')
  const dsResult = await agent(
    buildPrompt('DS', { issueTree: ISSUE_TREE, research: raResult, ecosystemMetrics: ecosystemMetrics, mdFilePath: mdPath(6, 'ds', 1) }),
    { label: 'P3/DS', model: 'sonnet', effort: 'xhigh', schema: DS_SCHEMA }
  )
  agentCallCount++
  if (!dsResult) {
    log('Stage 2.4/DS 返回空结果，终止流程')
    return { status: 'ERROR', phase: 'STAGE2_DS', error: 'DS 返回空结果' }
  }
  log('Stage 2.4/DS 完成: domainsCovered=' + (dsResult.keyFields && dsResult.keyFields.domainsCovered && dsResult.keyFields.domainsCovered.length))

  // ========== Stage 2.5: RW 研究报告撰写 ==========
  phase('Stage 2.5 RW 研究报告')
  log('Stage 2.5: RW 正在撰写研究报告（供 Stage 3 主会话 RW 对抗用）...')
  const rwResult = await agent(
    buildPrompt('RW', {
      issueTree: ISSUE_TREE,
      research: raResult,
      domain: dsResult,
      mdFilePath: mdPath(7, 'rw', 1),
    }),
    { label: 'P4/RW', model: 'sonnet', effort: 'xhigh', schema: RW_SCHEMA }
  )
  agentCallCount++
  if (!rwResult) {
    log('Stage 2.5/RW 返回空结果，终止流程')
    return { status: 'ERROR', phase: 'STAGE2_RW', error: 'RW 返回空结果' }
  }
  log('Stage 2.5/RW 完成: ' + (rwResult.keyFields && rwResult.keyFields.coreConclusion))
  saveCheckpoint('rw-r1', rwResult)

  const researchReportPath = rwResult.mdFilePath || mdPath(7, 'rw', 1)

  // 预算检查函数（非阻塞，超 80% 警告，超 100% 终止）
  function checkBudget(stageName) {
    const budgetLimit = (argsObj && argsObj.budget && argsObj.budget.limit_usd) || 0
    if (budgetLimit <= 0) return null
    const estimatedSpend = agentCallCount * 0.1
    if (estimatedSpend > budgetLimit * 0.8) {
      log('⚠️ 预算警告(' + stageName + '): 估算花费 $' + estimatedSpend.toFixed(2) + ' 已超预算 80%（上限 $' + budgetLimit + '）')
    }
    if (estimatedSpend > budgetLimit) {
      log('⚠️ 预算超限(' + stageName + '): 估算花费 $' + estimatedSpend.toFixed(2) + ' 已超预算上限 $' + budgetLimit + '，终止流程')
      return { status: 'BUDGET_EXCEEDED', error: '预算超限', stage: stageName, estimatedSpend: estimatedSpend, budgetLimit: budgetLimit }
    }
    return null
  }

  // Stage 2 完成后预算检查
  const budgetCheck2 = checkBudget('Stage 2')
  if (budgetCheck2) return budgetCheck2

  log('========== OPC Deep Research Stage 2 完成 ==========')
  log('研究报告路径: ' + researchReportPath)

  // Stage 2 完成后预算检查（最终）
  const budgetCheckFinal = checkBudget('Stage 2 Final')
  if (budgetCheckFinal) return budgetCheckFinal

  return {
    status: 'DONE',
    runId: runId,
    artifactsDir: artifactsDir,
    researchReportPath: researchReportPath,
    phases: {
      ra: raResult ? { summary: raResult.summary, keyFields: raResult.keyFields, mdFilePath: raResult.mdFilePath } : null,
      ds: dsResult ? { summary: dsResult.summary, keyFields: dsResult.keyFields, mdFilePath: dsResult.mdFilePath } : null,
      rw: rwResult ? { summary: rwResult.summary, keyFields: rwResult.keyFields, mdFilePath: rwResult.mdFilePath } : null,
    },
    engineReportsByBranch: engineReportsByBranch ? engineReportsByBranch.map(function (r) {
      var reportSummary = {}
      if (r.reports) {
        Object.keys(r.reports).forEach(function (eng) {
          reportSummary[eng] = { status: r.reports[eng].status, duration: r.reports[eng].duration }
        })
      }
      return {
        branchIndex: r.branchIndex,
        branchName: r.branchName,
        consensus: r.consensus,
        enginesUsed: r.enginesUsed,
        reports: reportSummary
      }
    }) : null,
  }
}

// 执行主流程（return 让 Workflow 等待 main 完成并返回结果）
return main()