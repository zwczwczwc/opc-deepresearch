// OPC Deep Research — 9 角色 JSON Schema
// 用于 agent() 的 schema 参数，确保结构化输出
// 来源: /tmp/shared/opc-deepresearch/role-prompts-schema.md

const SL_SCHEMA = {
  type: "object",
  required: ["framework", "issueTree", "hypotheses", "verificationPlans", "priorityRanking", "abandonedFrameworks", "selfCheck"],
  properties: {
    framework: {
      type: "object",
      description: "选用的分析框架",
      required: ["name", "rationale"],
      properties: {
        name: { type: "string", description: "框架名称（如波特五力、SWOT、利润池分析等）" },
        rationale: { type: "string", description: "为什么选择这个框架，适用于当前问题的理由" }
      }
    },
    issueTree: {
      type: "array",
      description: "MECE 分解后的分析分支（3-5个）",
      minItems: 3,
      maxItems: 5,
      items: {
        type: "object",
        required: ["branchName", "decompositionMethod", "description"],
        properties: {
          branchName: { type: "string", description: "分支名称" },
          decompositionMethod: { type: "string", enum: ["formula", "process", "dimension"], description: "分解方式" },
          description: { type: "string", description: "分支描述" },
          subBranches: {
            type: "array",
            description: "子分支（如有）",
            items: { type: "string" }
          }
        }
      }
    },
    meceCheck: {
      type: "object",
      description: "MECE 自检结果",
      required: ["mutuallyExclusive", "collectivelyExhaustive", "logicallyConsistent", "noRedundancy"],
      properties: {
        mutuallyExclusive: { type: "boolean", description: "任意两个分支无重叠" },
        collectivelyExhaustive: { type: "boolean", description: "所有可能性均已覆盖" },
        logicallyConsistent: { type: "boolean", description: "所有分支在同一逻辑维度上" },
        noRedundancy: { type: "boolean", description: "无不必要的分支" }
      }
    },
    hypotheses: {
      type: "array",
      description: "假设清单",
      minItems: 1,
      items: {
        type: "object",
        required: ["branchIndex", "statement", "confidence", "confidenceBasis", "priority", "priorityRationale"],
        properties: {
          branchIndex: { type: "integer", description: "所属分支在 issueTree 中的索引" },
          statement: { type: "string", description: "假设陈述" },
          confidence: { type: "string", enum: ["high", "medium", "low"], description: "置信度" },
          confidenceBasis: { type: "string", description: "置信度依据" },
          priority: { type: "string", enum: ["high", "medium", "low"], description: "优先级" },
          priorityRationale: { type: "string", description: "优先级理由" }
        }
      }
    },
    verificationPlans: {
      type: "array",
      description: "验证方案",
      items: {
        type: "object",
        required: ["hypothesisIndex", "methods", "dataRequirements", "confirmationCriteria", "falsificationCriteria"],
        properties: {
          hypothesisIndex: { type: "integer", description: "对应假设在 hypotheses 中的索引" },
          methods: {
            type: "array",
            description: "验证方法",
            items: { type: "string" }
          },
          dataRequirements: {
            type: "array",
            description: "所需数据类型建议",
            items: { type: "string" }
          },
          confirmationCriteria: { type: "string", description: "证实的判定标准" },
          falsificationCriteria: { type: "string", description: "证伪的判定标准" }
        }
      }
    },
    priorityRanking: {
      type: "array",
      description: "所有假设按影响力排序",
      items: {
        type: "object",
        required: ["hypothesisIndex", "rank", "rationale"],
        properties: {
          hypothesisIndex: { type: "integer" },
          rank: { type: "integer" },
          rationale: { type: "string" }
        }
      }
    },
    abandonedFrameworks: {
      type: "array",
      description: "已放弃的框架方案及原因",
      minItems: 1,
      items: {
        type: "object",
        required: ["frameworkName", "reason"],
        properties: {
          frameworkName: { type: "string", description: "考虑过但放弃的框架名称" },
          reason: { type: "string", description: "放弃原因" }
        }
      }
    },
    selfCheck: {
      type: "object",
      description: "发布前强制自检结果",
      required: ["hasAbandonedFrameworks", "abandonedFrameworksHaveReasons", "meceFourSectionsComplete", "hypothesesHaveConfidence", "verificationPlansHaveCriteria"],
      properties: {
        hasAbandonedFrameworks: { type: "boolean" },
        abandonedFrameworksHaveReasons: { type: "boolean" },
        meceFourSectionsComplete: { type: "boolean" },
        hypothesesHaveConfidence: { type: "boolean" },
        verificationPlansHaveCriteria: { type: "boolean" }
      }
    }
  }
}

const FR_SCHEMA = {
  type: "object",
  required: ["verdict", "dimensionRatings", "issues", "issuesSummary", "antiBiasStatement", "reviewBoundary"],
  properties: {
    verdict: {
      type: "string",
      enum: ["PASS", "NEEDS-WORK", "CRITICAL"],
      description: "框架审查判决"
    },
    verdictRationale: {
      type: "string",
      description: "判决理由"
    },
    dimensionRatings: {
      type: "object",
      required: ["meceCompliance", "testability", "verificationFeasibility", "hypothesisCorrectness"],
      properties: {
        meceCompliance: {
          type: "object",
          required: ["rating", "issueCount", "summary"],
          properties: {
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            issueCount: { type: "integer" },
            summary: { type: "string" },
            details: {
              type: "object",
              properties: {
                overlapCount: { type: "integer", description: "重叠问题数" },
                gapCount: { type: "integer", description: "覆盖缺口数" },
                logicViolationCount: { type: "integer" },
                redundancyCount: { type: "integer" }
              }
            }
          }
        },
        testability: {
          type: "object",
          required: ["rating", "issueCount", "summary"],
          properties: {
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            issueCount: { type: "integer" },
            summary: { type: "string" },
            details: {
              type: "object",
              properties: {
                falsifiabilityCount: { type: "integer", description: "可证伪的假设数" },
                unfalsifiableCount: { type: "integer", description: "不可证伪的假设数" },
                missingVerificationPathCount: { type: "integer" },
                vagueCriteriaCount: { type: "integer" }
              }
            }
          }
        },
        verificationFeasibility: {
          type: "object",
          required: ["rating", "issueCount", "summary"],
          properties: {
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            issueCount: { type: "integer" },
            summary: { type: "string" },
            details: {
              type: "object",
              properties: {
                dataAvailabilityIssues: { type: "array", items: { type: "string" } },
                timeConstraintIssues: { type: "array", items: { type: "string" } },
                resourceConstraintIssues: { type: "array", items: { type: "string" } }
              }
            }
          }
        },
        hypothesisCorrectness: {
          type: "object",
          required: ["rating", "issueCount", "summary"],
          properties: {
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            issueCount: { type: "integer" },
            summary: { type: "string" },
            details: {
              type: "object",
              properties: {
                highRiskHypotheses: { type: "array", description: "无证据支撑的高危假设", items: { type: "string" } },
                counterExamplesFound: { type: "array", description: "已构造的反例", items: { type: "string" } },
                supportingHypothesesCount: { type: "integer", description: "支撑性假设数量" },
                backgroundHypothesesCount: { type: "integer", description: "背景性假设数量" }
              }
            }
          }
        }
      }
    },
    issues: {
      type: "array",
      description: "问题清单",
      items: {
        type: "object",
        required: ["id", "dimension", "location", "description", "suggestion", "severity"],
        properties: {
          id: { type: "integer" },
          dimension: { type: "string", enum: ["MECE", "testability", "feasibility", "correctness"] },
          location: { type: "string", description: "问题位置（分支/假设名称）" },
          description: { type: "string" },
          suggestion: { type: "string" },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] }
        }
      }
    },
    issuesSummary: {
      type: "string",
      description: "问题汇总（200字以内）"
    },
    antiBiasStatement: {
      type: "string",
      description: "审查者独立声明：只审查不替 SL 形成假设"
    },
    reviewBoundary: {
      type: "string",
      description: "审查边界声明：本审查仅覆盖框架设计的 MECE 完整性、假设可测试性、验证方案可行性和假设正确性。不审查领域知识准确性（DS 职责）、不评估商业可行性（MP 职责）、不修改 Issue Tree 内容（SL 职责）。"
    }
  }
}

const RA_SCHEMA = {
  type: "object",
  required: ["hypothesisSourceMatrix", "searchKeywords", "sourceConflicts", "uncoveredAreas", "crossValidationResults", "researchSummary"],
  properties: {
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
              required: ["sourceName", "url", "rating", "timeliness", "accessDate"],
              properties: {
                sourceName: { type: "string", description: "来源名称" },
                url: { type: "string", description: "完整 https:// URL" },
                rating: { type: "string", enum: ["A", "B", "C", "D"], description: "可信度评级" },
                ratingRationale: { type: "string", description: "评级理由" },
                timeliness: { type: "string", description: "数据时效性（如 2025-Q3）" },
                isPrimary: { type: "boolean", description: "是否一手来源" },
                accessDate: { type: "string", description: "访问日期 YYYY-MM-DD" },
                keyQuote: { type: "string", description: "关键引用内容" }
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
        totalCount: { type: "integer", description: "总关键词组数（至少8+）" }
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

const DS_SCHEMA = {
  type: "object",
  required: ["domainAnalysis", "certaintyAnnotations", "crossValidationStatus", "actionRecommendations"],
  properties: {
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
    }
  }
}

const RW_SCHEMA = {
  type: "object",
  required: ["executiveSummary", "findings", "recommendations", "appendix", "pyramidCheck", "sourceTraceability"],
  properties: {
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
    }
  }
}

const QR1_SCHEMA = {
  type: "object",
  required: ["overallRating", "reviewCoverage", "issues", "fidelityCheck", "reviewSummary"],
  properties: {
    overallRating: {
      type: "string",
      enum: ["PASS", "NEEDS-WORK", "CRITICAL"],
      description: "总体评级"
    },
    reviewCoverage: {
      type: "object",
      required: ["factCheck", "logicValidation", "structureReview", "fidelityCheck", "businessReasonableness"],
      properties: {
        factCheck: {
          type: "object",
          required: ["passed", "total", "rating"],
          properties: {
            passed: { type: "integer" },
            total: { type: "integer" },
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            unverifiableCount: { type: "integer", description: "无法验证的断言数" },
            staleSourceCount: { type: "integer", description: "过期来源数" }
          }
        },
        logicValidation: {
          type: "object",
          required: ["passed", "total", "rating"],
          properties: {
            passed: { type: "integer" },
            total: { type: "integer" },
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            logicGapCount: { type: "integer" },
            unstatedAssumptionCount: { type: "integer" },
            fallacyCount: { type: "integer" }
          }
        },
        structureReview: {
          type: "object",
          required: ["passed", "total", "rating"],
          properties: {
            passed: { type: "integer" },
            total: { type: "integer" },
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            pyramidViolations: {
              type: "array",
              items: { type: "string" }
            }
          }
        },
        fidelityCheck: {
          type: "object",
          required: ["p4vsP1", "p4vsP2", "p4vsP3", "newConclusions", "rating"],
          properties: {
            p4vsP1: {
              type: "object",
              required: ["consistent", "total"],
              properties: {
                consistent: { type: "integer" },
                total: { type: "integer" }
              }
            },
            p4vsP2: {
              type: "object",
              required: ["consistent", "total"],
              properties: {
                consistent: { type: "integer" },
                total: { type: "integer" }
              }
            },
            p4vsP3: {
              type: "object",
              required: ["consistent", "total"],
              properties: {
                consistent: { type: "integer" },
                total: { type: "integer" }
              }
            },
            newConclusions: {
              type: "array",
              description: "P4 中引入的 P1/P2/P3 中不存在的结论",
              items: {
                type: "object",
                required: ["conclusion", "location", "severity"],
                properties: {
                  conclusion: { type: "string" },
                  location: { type: "string" },
                  severity: { type: "string", enum: ["HIGH", "MEDIUM", "LOW"] }
                }
              }
            },
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] }
          }
        },
        businessReasonableness: {
          type: "object",
          required: ["passed", "total", "rating"],
          properties: {
            passed: { type: "integer" },
            total: { type: "integer" },
            rating: { type: "string", enum: ["PASS", "NEEDS-WORK", "CRITICAL"] },
            unactionableRecommendations: { type: "array", items: { type: "string" } },
            missingRiskItems: { type: "array", items: { type: "string" } }
          }
        }
      }
    },
    issues: {
      type: "array",
      description: "缺陷清单",
      items: {
        type: "object",
        required: ["id", "location", "type", "severity", "description", "suggestion"],
        properties: {
          id: { type: "integer" },
          location: { type: "string", description: "章节/段落" },
          type: { type: "string", enum: ["fact-error", "logic-gap", "structure-issue", "fidelity-breach", "business-unreasonable"] },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          description: { type: "string" },
          suggestion: { type: "string" },
          confidence: { type: "string", enum: ["high", "medium", "low"] }
        }
      }
    },
    reviewSummary: {
      type: "string",
      description: "审查摘要（200字以内），总评 + 关键发现"
    }
  }
}

const QR2_SCHEMA = {
  type: "object",
  required: ["overallAssessment", "hypothesisChallenges", "counterEvidence", "fatalFlaws", "boundaryAnalysis", "challengeCoverage", "honestStatement"],
  properties: {
    overallAssessment: {
      type: "object",
      required: ["totalChallenges", "highestSeverity"],
      properties: {
        totalChallenges: { type: "integer", description: "发现的挑战点总数" },
        highestSeverity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] }
      }
    },
    hypothesisChallenges: {
      type: "array",
      description: "核心假设挑战",
      items: {
        type: "object",
        required: ["hypothesis", "type", "counterExample", "failureConsequence", "severity", "confidence"],
        properties: {
          hypothesis: { type: "string", description: "假设陈述" },
          type: { type: "string", enum: ["supporting", "background"], description: "支撑性/背景性" },
          counterExample: { type: "string", description: "反例构造" },
          failureConsequence: { type: "string", description: "假设失效后果" },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          hasEvidence: { type: "boolean", description: "假设是否有证据支撑" }
        }
      }
    },
    counterEvidence: {
      type: "array",
      description: "反证发现",
      items: {
        type: "object",
        required: ["reportConclusion", "counterEvidence", "source", "severity", "confidence"],
        properties: {
          reportConclusion: { type: "string", description: "报告中的结论" },
          counterEvidence: { type: "string", description: "搜索到的反证" },
          source: { type: "string", description: "反证来源 URL 或出处" },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] }
        }
      }
    },
    fatalFlaws: {
      type: "array",
      description: "致命缺陷",
      items: {
        type: "object",
        required: ["flawType", "location", "description", "severity", "confidence"],
        properties: {
          flawType: { type: "string", enum: ["causation-confusion", "survivorship-bias", "base-rate-fallacy", "extrapolation-fallacy"], description: "缺陷类型" },
          location: { type: "string", description: "报告中位置" },
          description: { type: "string" },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] }
        }
      }
    },
    boundaryAnalysis: {
      type: "object",
      required: ["extremeScenarios", "tailRisks", "fragilityAssessment"],
      properties: {
        extremeScenarios: {
          type: "array",
          description: "极端场景测试",
          items: {
            type: "object",
            required: ["scenario", "conclusionHolds", "rationale"],
            properties: {
              scenario: { type: "string" },
              conclusionHolds: { type: "boolean" },
              rationale: { type: "string" }
            }
          }
        },
        tailRisks: {
          type: "array",
          description: "未考虑的尾部风险",
          items: { type: "string" }
        },
        fragilityAssessment: {
          type: "string",
          description: "结论脆弱性评估：哪些假设一旦失效，整个论证链崩溃"
        }
      }
    },
    challengeCoverage: {
      type: "object",
      required: ["hypothesesChallenged", "conclusionsSearchedForCounterEvidence", "fatalFlawScanComplete", "boundaryTestComplete"],
      properties: {
        hypothesesChallenged: { type: "string", description: "N/M 个核心假设已挑战" },
        conclusionsSearchedForCounterEvidence: { type: "string", description: "N/M 个结论已搜索反证" },
        fatalFlawScanComplete: { type: "boolean" },
        boundaryTestComplete: { type: "boolean" }
      }
    },
    honestStatement: {
      type: "string",
      description: "总体陈述：诚实说明挑战了哪些假设，是否发现致命缺陷。若无 CRITICAL，明确说明'未发现结论反转级缺陷，但以下假设需关注'"
    }
  }
}

const ADJ_SCHEMA = {
  type: "object",
  required: ["verdict", "aggregationTable", "ruleApplication", "independentJudgment", "rationale", "reworkList", "nextAction"],
  properties: {
    verdict: {
      type: "string",
      enum: ["PASS", "CHANGES-REQUESTED", "REJECTED"],
      description: "三态判定结果"
    },
    aggregationTable: {
      type: "array",
      description: "审查意见聚合表",
      items: {
        type: "object",
        required: ["id", "issue", "reviewerA", "reviewerB", "consensus", "adoptedSeverity", "confidence"],
        properties: {
          id: { type: "integer" },
          issue: { type: "string", description: "问题描述" },
          reviewerA: { type: "string", description: "审查者A意见（严重性+说明）" },
          reviewerB: { type: "string", description: "审查者B意见（严重性+说明）" },
          consensus: { type: "string", enum: ["yes-2plus-independent", "no-single-party", "severity-conflict", "critical-disagreement"] },
          adoptedSeverity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] }
        }
      }
    },
    ruleApplication: {
      type: "object",
      required: ["consensusPass", "twoPlusIndependent", "singlePartyHigh", "criticalSafetyFirst"],
      properties: {
        consensusPass: { type: "string", description: "共识 PASS 情况说明" },
        twoPlusIndependent: {
          type: "array",
          description: "2+ 独立确认自动采纳的问题",
          items: { type: "object", required: ["issueId", "adoptedSeverity"], properties: { issueId: { type: "integer" }, adoptedSeverity: { type: "string" } } }
        },
        singlePartyHigh: { type: "string", description: "单方 HIGH 置信度评估说明" },
        criticalSafetyFirst: { type: "string", description: "CRITICAL 安全优先处理说明" }
      }
    },
    independentJudgment: {
      type: "string",
      description: "ADJ 独立判断：对分歧项的独立裁决理由，结合初步判断 + 置信度加权"
    },
    rationale: {
      type: "string",
      description: "裁决理由：PASS 为何放行 / CHANGES-REQUESTED 需修复的缺陷 / REJECTED 不可修原因"
    },
    reworkList: {
      type: "array",
      description: "Rework 清单（CHANGES-REQUESTED 时）",
      items: {
        type: "object",
        required: ["id", "defect", "severity", "suggestion", "source"],
        properties: {
          id: { type: "integer" },
          defect: { type: "string" },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          suggestion: { type: "string", description: "修改建议" },
          source: { type: "string", description: "来源（A+B共识 / A单方 / B单方）" }
        }
      }
    },
    nextAction: {
      type: "object",
      required: ["action", "description"],
      properties: {
        action: { type: "string", enum: ["release-to-g2", "create-rework", "escalate-to-em", "escalate-to-mp"] },
        description: { type: "string" },
        reworkRound: { type: "integer", description: "当前 rework 轮次（CHANGES-REQUESTED 时）" },
        reworkTarget: { type: "string", description: "rework 目标角色（CHANGES-REQUESTED 时，如 RW）" },
        escalationReason: { type: "string", description: "escalation 原因（REJECTED 或 3轮上限时）" }
      }
    },
    antiBiasStatement: {
      type: "string",
      description: "防偏倚执行声明：已先独立判断再读审查意见、匿名处理审查意见、置信度加权裁决"
    }
  }
}

const MP_SCHEMA = {
  type: "object",
  required: ["signOffDecision", "executiveSummary", "crossModuleConsistency", "businessAssessment", "issues", "riskAssessment", "humanDecisionPoints"],
  properties: {
    signOffDecision: {
      type: "object",
      required: ["decision", "rationale"],
      properties: {
        decision: { type: "string", enum: ["APPROVED", "REWORK", "ESCALATE"], description: "签核决定" },
        rationale: { type: "string", description: "决定理由" }
      }
    },
    executiveSummary: {
      type: "object",
      required: ["coreConclusion", "keyFindings", "recommendedActions"],
      properties: {
        coreConclusion: { type: "string", description: "一句话核心结论" },
        keyFindings: {
          type: "array",
          description: "3-5 个核心发现",
          minItems: 3,
          maxItems: 5,
          items: {
            type: "object",
            required: ["finding", "evidence", "certainty", "businessImpact"],
            properties: {
              finding: { type: "string" },
              evidence: { type: "string", description: "证据支撑" },
              certainty: { type: "string", enum: ["high", "medium", "low", "speculative"] },
              businessImpact: { type: "string" }
            }
          }
        },
        recommendedActions: {
          type: "array",
          description: "建议行动（按优先级排列）",
          items: {
            type: "object",
            required: ["action", "priority", "isActionable"],
            properties: {
              action: { type: "string" },
              priority: { type: "string", enum: ["high", "medium", "low"] },
              isActionable: { type: "boolean", description: "是否可执行（非空洞建议）" },
              owner: { type: "string" },
              timeline: { type: "string" },
              resources: { type: "string" }
            }
          }
        }
      }
    },
    crossModuleConsistency: {
      type: "object",
      required: ["isCoherent", "contradictions", "completeness"],
      properties: {
        isCoherent: { type: "boolean", description: "P1-P4 是否形成连贯整体" },
        contradictions: {
          type: "array",
          items: {
            type: "object",
            required: ["modules", "description", "status"],
            properties: {
              modules: { type: "string", description: "矛盾的模块（如 P2 vs P3）" },
              description: { type: "string" },
              status: { type: "string", enum: ["resolved", "needs-clarification", "needs-fix"] }
            }
          }
        },
        completeness: {
          type: "object",
          required: ["allModulesDelivered", "adjReportAttached", "adjVerdictIsPass"],
          properties: {
            allModulesDelivered: { type: "boolean" },
            adjReportAttached: { type: "boolean" },
            adjVerdictIsPass: { type: "boolean" }
          }
        }
      }
    },
    businessAssessment: {
      type: "object",
      required: ["businessReasonableness", "clientFit", "recommendationFeasibility"],
      properties: {
        businessReasonableness: {
          type: "object",
          required: ["overall", "concerns"],
          properties: {
            overall: { type: "string", enum: ["reasonable", "needs-verification", "unreasonable"] },
            concerns: {
              type: "array",
              items: { type: "string" }
            }
          }
        },
        clientFit: {
          type: "object",
          required: ["overall", "gaps"],
          properties: {
            overall: { type: "string", enum: ["fully-adapted", "needs-adjustment", "not-adapted"] },
            gaps: {
              type: "array",
              items: {
                type: "object",
                required: ["assumption", "clientReality", "gap"],
                properties: {
                  assumption: { type: "string", description: "方案隐含的前提条件" },
                  clientReality: { type: "string", description: "客户实际情况" },
                  gap: { type: "string" }
                }
              }
            }
          }
        },
        recommendationFeasibility: {
          type: "object",
          required: ["allActionable", "unactionableItems"],
          properties: {
            allActionable: { type: "boolean" },
            unactionableItems: {
              type: "array",
              items: {
                type: "object",
                required: ["recommendation", "missingElements"],
                properties: {
                  recommendation: { type: "string" },
                  missingElements: { type: "array", items: { type: "string" }, description: "缺失要素（owner/timeline/resources）" }
                }
              }
            }
          }
        }
      }
    },
    issues: {
      type: "array",
      description: "MP 发现的问题（仅限业务/整合层面）",
      items: {
        type: "object",
        required: ["id", "issue", "targetAgent", "severity", "suggestion"],
        properties: {
          id: { type: "integer" },
          issue: { type: "string" },
          targetAgent: { type: "string", enum: ["SL", "RA", "DS", "RW"], description: "问题根源对应的 agent" },
          severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
          suggestion: { type: "string" }
        }
      }
    },
    riskAssessment: {
      type: "object",
      required: ["risks", "insufficientlyMitigated"],
      properties: {
        risks: {
          type: "array",
          items: {
            type: "object",
            required: ["risk", "dimension", "impact", "mitigation", "mitigationSufficient"],
            properties: {
              risk: { type: "string" },
              dimension: { type: "string", enum: ["political", "organizational", "regulatory", "technical", "resource"] },
              impact: { type: "string" },
              mitigation: { type: "string" },
              mitigationSufficient: { type: "boolean" }
            }
          }
        },
        insufficientlyMitigated: {
          type: "array",
          items: {
            type: "object",
            required: ["risk", "missingMitigation"],
            properties: {
              risk: { type: "string" },
              missingMitigation: { type: "string" }
            }
          }
        }
      }
    },
    humanDecisionPoints: {
      type: "array",
      description: "需要人类决策的关键点",
      items: {
        type: "object",
        required: ["decision", "context", "options"],
        properties: {
          decision: { type: "string", description: "需要决策的事项" },
          context: { type: "string" },
          options: {
            type: "array",
            items: { type: "string" }
          },
          recommendation: { type: "string" }
        }
      }
    }
  }
}

module.exports = {
  SL_SCHEMA,
  FR_SCHEMA,
  RA_SCHEMA,
  DS_SCHEMA,
  RW_SCHEMA,
  QR1_SCHEMA,
  QR2_SCHEMA,
  ADJ_SCHEMA,
  MP_SCHEMA,
}