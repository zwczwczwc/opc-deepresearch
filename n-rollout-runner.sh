#!/bin/bash
# n-rollout-runner.sh — N-rollout 运行编排脚本
# T230-2: 循环 N 次，每次用临时脚本副本注入定制 runId 调 opc-deepresearch.sh，
# 收集产出，调 auto-scorer.py 评分。
#
# 用法:
#   ./n-rollout-runner.sh "用户问题" [N] ["requirementDoc JSON"]
#   N 默认 3
#
# 设计文档: /tmp/shared/opc-deepresearch/n-rollout-design.md Component A

set -e

# ---------------------------------------------------------------------------
# 参数解析
# ---------------------------------------------------------------------------
QUESTION="$1"
N="${2:-3}"
REQUIREMENT_DOC="${3:-null}"

if [ -z "$QUESTION" ]; then
  echo '{"error":"缺少问题参数。用法: ./n-rollout-runner.sh \"用户问题\" [N] [\"requirementDoc JSON\"]"}' >&2
  exit 1
fi

# 验证 N 为正整数
case "$N" in
  ''|*[!0-9]*)
    echo "{\"error\":\"N 必须为正整数，收到: '$N'\"}" >&2
    exit 1
    ;;
esac

if [ "$N" -lt 1 ]; then
  echo "{\"error\":\"N 必须 >= 1，收到: $N\"}" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 路径常量
# ---------------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
OPC_DR_SH="$SCRIPT_DIR/opc-deepresearch.sh"
AUTO_SCORER="$SCRIPT_DIR/auto-scorer.py"
BENCHMARK="/tmp/shared/opc-deepresearch/survey-quality-benchmark.md"
LLM_ENDPOINT="http://100.64.0.1:11434/v1"
LLM_MODEL="deepseek-v4-pro"

# 验证依赖
if [ ! -f "$OPC_DR_SH" ]; then
  echo "{\"error\":\"opc-deepresearch.sh 不存在: $OPC_DR_SH\"}" >&2
  exit 1
fi
if [ ! -f "$AUTO_SCORER" ]; then
  echo "{\"error\":\"auto-scorer.py 不存在: $AUTO_SCORER\"}" >&2
  exit 1
fi
if [ ! -f "$BENCHMARK" ]; then
  echo "{\"error\":\"survey-quality-benchmark.md 不存在: $BENCHMARK\"}" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 从 settings.json 加载 ANTHROPIC env（确保 claude -p 子进程能认证）
# Bash 工具的 shell 不继承 Claude Code 应用层的 env 配置，需手动加载
# ---------------------------------------------------------------------------
if [ -z "$ANTHROPIC_API_KEY" ] && [ -f "$HOME/.claude/settings.json" ]; then
  eval "$(python3 -c "
import json
d = json.load(open('$HOME/.claude/settings.json')).get('env', {})
for k,v in d.items():
    if 'ANTHROPIC' in k or 'PROXY' in k or k in ['NO_PROXY','no_proxy']:
        print(f'export {k}={repr(v)}')
" 2>/dev/null)" 2>/dev/null || true
  echo "[n-rollout-runner] 已从 settings.json 加载 ANTHROPIC env" >&2
fi

# 防止 claude -p 后台任务 600s 超时杀掉 workflow
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0

# ---------------------------------------------------------------------------
# 生成输出目录
# ---------------------------------------------------------------------------
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
NROLLOUT_ID="n-rollout-${TIMESTAMP}"
OUTPUT_DIR="/tmp/shared/opc-deepresearch/${NROLLOUT_ID}"
mkdir -p "$OUTPUT_DIR"

echo "[n-rollout-runner] nRolloutId=$NROLLOUT_ID, N=$N, question=$QUESTION" >&2
echo "[n-rollout-runner] 输出目录: $OUTPUT_DIR" >&2

# ---------------------------------------------------------------------------
# 初始化 manifest.json
# ---------------------------------------------------------------------------
MANIFEST="$OUTPUT_DIR/manifest.json"
MANIFEST_TEMP=$(mktemp)
python3 -c "
import json, sys
manifest = {
    'nRolloutId': '$NROLLOUT_ID',
    'question': '''$QUESTION''',
    'N': $N,
    'createdAt': '$(date -u +%Y-%m-%dT%H:%M:%SZ)',
    'runs': [],
    'sameCondition': None,
    'conditionWindow': 'P7D'
}
json.dump(manifest, sys.stdout, ensure_ascii=False, indent=2)
" > "$MANIFEST_TEMP"
mv "$MANIFEST_TEMP" "$MANIFEST"
echo "[n-rollout-runner] manifest.json 已初始化: $MANIFEST" >&2

# ---------------------------------------------------------------------------
# 辅助函数
# ---------------------------------------------------------------------------
append_manifest_entry() {
  local index="$1"
  local run_id="$2"
  local start_time="$3"
  local end_time="$4"
  local status="$5"
  local result_path="$6"
  local report_path="$7"
  local score_path="$8"
  local error="$9"

  python3 -c "
import json, sys

with open('$MANIFEST', 'r') as f:
    m = json.load(f)

m['runs'].append({
    'index': $index,
    'runId': '$run_id',
    'startTime': '$start_time',
    'endTime': '$end_time',
    'status': '$status',
    'resultJson': '$result_path',
    'reportPath': '$report_path',
    'scorePath': '$score_path',
    'error': '$error' if '$error' else None
})

with open('$MANIFEST', 'w') as f:
    json.dump(m, f, ensure_ascii=False, indent=2)
"
}

# 清理函数：删除临时脚本
cleanup_temp_script() {
  local tmp_script="$1"
  if [ -n "$tmp_script" ] && [ -f "$tmp_script" ]; then
    rm -f "$tmp_script"
    echo "[n-rollout-runner] 已清理临时脚本: $tmp_script" >&2
  fi
}

# ---------------------------------------------------------------------------
# 主循环：串行运行 N 次
# ---------------------------------------------------------------------------
SUCCESS_COUNT=0
FAIL_COUNT=0
TIMEOUT_COUNT=0
RUN_TIMEOUT_SEC=$((3 * 3600))  # 每次运行 3 小时超时

for i in $(seq 1 "$N"); do
  echo "" >&2
  echo "============================================================" >&2
  echo "[n-rollout-runner] === 运行 $i / $N ===" >&2
  echo "============================================================" >&2

  RUN_ID="opc-dr-n-rollout-${N}-${i}-${TIMESTAMP}"
  RUN_DIR="$OUTPUT_DIR/run-$i"
  mkdir -p "$RUN_DIR"

  START_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  START_EPOCH=$(date +%s)

  # Step 1: 创建临时脚本副本（注入定制 runId）
  TMP_SCRIPT="/tmp/opc-n-rollout-run-${N}-${i}.sh"
  cp "$OPC_DR_SH" "$TMP_SCRIPT"
  # 替换 RUN_ID 行：将 "run-$(date +%Y%m%d-%H%M%S)" 替换为固定 runId
  # 使用 sed 替换整行（匹配 RUN_ID= 开头）
  sed -i "s/^RUN_ID=.*$/RUN_ID=\"${RUN_ID}\"/" "$TMP_SCRIPT"
  # 验证替换成功
  if ! grep -q "RUN_ID=\"${RUN_ID}\"" "$TMP_SCRIPT"; then
    echo "[n-rollout-runner] 错误: runId 注入失败，跳过 run-$i" >&2
    END_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    append_manifest_entry "$i" "$RUN_ID" "$START_TIME" "$END_TIME" \
      "FAILED" "" "" "" "runId 注入失败"
    FAIL_COUNT=$((FAIL_COUNT + 1))
    cleanup_temp_script "$TMP_SCRIPT"
    continue
  fi
  echo "[n-rollout-runner] runId 已注入: $RUN_ID (临时脚本: $TMP_SCRIPT)" >&2

  # Step 2: 执行临时脚本
  # 捕获 stdout（result JSON）和 stderr
  STDOUT_FILE="$RUN_DIR/runner-stdout.txt"
  STDERR_FILE="$RUN_DIR/runner-stderr.txt"

  echo "[n-rollout-runner] 启动 workflow (预计 1-2 小时)... pid=$$" >&2

  RUN_EXIT_CODE=0
  RUN_STATUS="DONE"
  timeout "$RUN_TIMEOUT_SEC" bash "$TMP_SCRIPT" "$QUESTION" "$REQUIREMENT_DOC" \
    > "$STDOUT_FILE" 2> "$STDERR_FILE" || RUN_EXIT_CODE=$?

  END_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  END_EPOCH=$(date +%s)
  ELAPSED=$((END_EPOCH - START_EPOCH))
  echo "[n-rollout-runner] 运行完成: exit_code=${RUN_EXIT_CODE:-0}, 耗时=${ELAPSED}s" >&2

  # 检查超时 (timeout 命令退出码 124)
  if [ "${RUN_EXIT_CODE:-0}" -eq 124 ]; then
    echo "[n-rollout-runner] 运行 $i 超时 (>${RUN_TIMEOUT_SEC}s)，标记为 TIMEOUT" >&2
    RUN_STATUS="TIMEOUT"
    TIMEOUT_COUNT=$((TIMEOUT_COUNT + 1))
  elif [ "${RUN_EXIT_CODE:-0}" -ne 0 ]; then
    echo "[n-rollout-runner] 运行 $i 失败 (exit_code=${RUN_EXIT_CODE:-0})" >&2
    RUN_STATUS="FAILED"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi

  # Step 3: 收集产出
  # 解析 stdout 中的 result JSON 获取 reportPath
  RESULT_PATH=""
  REPORT_PATH=""
  DECISION_BRIEF_PATH=""

  if [ "$RUN_STATUS" = "DONE" ]; then
    # 尝试从 stdout 解析 result JSON
    STDOUT_CONTENT=$(cat "$STDOUT_FILE" 2>/dev/null || echo "")
    if [ -n "$STDOUT_CONTENT" ]; then
      # 尝试提取 JSON（可能夹杂其他输出）
      RESULT_JSON=$(echo "$STDOUT_CONTENT" | python3 -c "
import sys, json
text = sys.stdin.read()
# 从左到右找第一个可解析的完整 JSON 对象（以 {\"status\" 开头）
pos = 0
while True:
    start = text.find('{\"status\"', pos)
    if start == -1:
        start = text.find('{\"', pos)
        if start == -1:
            sys.exit(1)
    try:
        decoder = json.JSONDecoder()
        obj, end = decoder.raw_decode(text[start:])
        json.dump(obj, sys.stdout)
        sys.exit(0)
    except json.JSONDecodeError:
        pos = start + 1
        continue
" 2>/dev/null || echo "")

      if [ -n "$RESULT_JSON" ]; then
        echo "$RESULT_JSON" > "$RUN_DIR/result.json"
        RESULT_PATH="run-$i/result.json"
        echo "[n-rollout-runner] result.json 已收集" >&2
      fi
    fi

    # 复制 opc-output 中的报告
    OPC_OUTPUT_REPORT="/tmp/shared/opc-output/report-${RUN_ID}.md"
    if [ -f "$OPC_OUTPUT_REPORT" ]; then
      cp "$OPC_OUTPUT_REPORT" "$RUN_DIR/final-report.md"
      REPORT_PATH="run-$i/final-report.md"
      echo "[n-rollout-runner] final-report.md 已收集 ($(wc -c < "$OPC_OUTPUT_REPORT") bytes)" >&2
    else
      echo "[n-rollout-runner] 警告: 未找到报告文件 $OPC_OUTPUT_REPORT" >&2
      # 尝试查找部分报告
      ALT_REPORT=$(ls /tmp/shared/opc-output/report-*.md 2>/dev/null | tail -1 || echo "")
      if [ -n "$ALT_REPORT" ] && [ -f "$ALT_REPORT" ]; then
        cp "$ALT_REPORT" "$RUN_DIR/final-report.md"
        REPORT_PATH="run-$i/final-report.md"
        echo "[n-rollout-runner] 使用替代报告: $ALT_REPORT" >&2
      fi
    fi

    # 复制 opc-output 中的 result JSON
    OPC_OUTPUT_RESULT="/tmp/shared/opc-output/result-${RUN_ID}.json"
    if [ -f "$OPC_OUTPUT_RESULT" ]; then
      cp "$OPC_OUTPUT_RESULT" "$RUN_DIR/result.json"
      RESULT_PATH="run-$i/result.json"
      echo "[n-rollout-runner] result.json (opc-output) 已收集" >&2
    fi

    # 查找 decision-brief.md
    # 可能的位置：artifacts 目录、opc-deepresearch 输出目录等
    for SEARCH_DIR in \
      "/tmp/opc-artifacts/${RUN_ID}" \
      "/tmp/shared/opc-deepresearch/${RUN_ID}" \
      "/tmp/shared/opc-deepresearch/opc-dr-e2e-"*; do
      if [ -f "$SEARCH_DIR/decision-brief.md" ]; then
        cp "$SEARCH_DIR/decision-brief.md" "$RUN_DIR/decision-brief.md"
        DECISION_BRIEF_PATH="run-$i/decision-brief.md"
        echo "[n-rollout-runner] decision-brief.md 已收集 (from $SEARCH_DIR)" >&2
        break
      fi
    done
  fi

  # Step 4: 调用 auto-scorer.py 评分
  SCORE_PATH=""
  if [ "$RUN_STATUS" = "DONE" ] && [ -f "$RUN_DIR/final-report.md" ]; then
    REPORT_CHARS=$(wc -c < "$RUN_DIR/final-report.md" 2>/dev/null || echo 0)
    if [ "$REPORT_CHARS" -ge 500 ]; then
      echo "[n-rollout-runner] 调用 auto-scorer.py 评分..." >&2
      if python3 "$AUTO_SCORER" \
        --report "$RUN_DIR/final-report.md" \
        --benchmark "$BENCHMARK" \
        --output "$RUN_DIR/score.json" \
        --run-id "$RUN_ID" \
        --model "$LLM_MODEL" \
        --llm-endpoint "$LLM_ENDPOINT" \
        --timeout 300 \
        >> "$RUN_DIR/scorer-stdout.txt" 2>> "$RUN_DIR/scorer-stderr.txt"; then
        SCORE_PATH="run-$i/score.json"
        echo "[n-rollout-runner] score.json 已生成" >&2
      else
        echo "[n-rollout-runner] 警告: auto-scorer.py 退出码非零" >&2
        # 检查是否有部分输出
        if [ -f "$RUN_DIR/score.json" ]; then
          SCORE_PATH="run-$i/score.json"
          echo "[n-rollout-runner] score.json 部分生成（可能评分失败）" >&2
        fi
      fi
    else
      echo "[n-rollout-runner] 报告过短 (${REPORT_CHARS} chars)，标记为 partial" >&2
      RUN_STATUS="PARTIAL"
    fi
  fi

  # Step 5: 清理临时脚本
  cleanup_temp_script "$TMP_SCRIPT"

  # Step 6: 更新 manifest
  append_manifest_entry "$i" "$RUN_ID" "$START_TIME" "$END_TIME" \
    "$RUN_STATUS" "$RESULT_PATH" "$REPORT_PATH" "$SCORE_PATH" ""

  if [ "$RUN_STATUS" = "DONE" ]; then
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
  fi

  # 运行间隔 ≥60s（让引擎服务冷却，避免缓存污染）
  if [ "$i" -lt "$N" ]; then
    echo "[n-rollout-runner] 等待 60s 冷却..." >&2
    sleep 60
  fi
done

# ---------------------------------------------------------------------------
# Step 7: 所有运行完成后，调 stats-compute.py
# ---------------------------------------------------------------------------
echo "" >&2
echo "============================================================" >&2
echo "[n-rollout-runner] N 次运行完成: 成功=$SUCCESS_COUNT, 失败=$FAIL_COUNT, 超时=$TIMEOUT_COUNT" >&2
echo "============================================================" >&2

STATS_SCRIPT="$SCRIPT_DIR/stats-compute.py"
SUMMARY_FILE="$OUTPUT_DIR/N-rollout-summary.json"

if [ -f "$STATS_SCRIPT" ]; then
  if [ "$SUCCESS_COUNT" -ge 1 ]; then
    echo "[n-rollout-runner] 调用 stats-compute.py..." >&2
    python3 "$STATS_SCRIPT" \
      --input-dir "$OUTPUT_DIR" \
      --manifest "$MANIFEST" \
      --output "$SUMMARY_FILE" \
      >> "$OUTPUT_DIR/stats-stdout.txt" 2>> "$OUTPUT_DIR/stats-stderr.txt" || true
    if [ -f "$SUMMARY_FILE" ]; then
      echo "[n-rollout-runner] N-rollout-summary.json 已生成: $SUMMARY_FILE" >&2
    fi
  else
    echo "[n-rollout-runner] 无成功运行，跳过 stats-compute.py" >&2
  fi
else
  echo "[n-rollout-runner] 警告: stats-compute.py 不存在，跳过统计计算" >&2
fi

# ---------------------------------------------------------------------------
# 输出最终摘要
# ---------------------------------------------------------------------------
echo "" >&2
echo "============================================================" >&2
echo "[n-rollout-runner] N-rollout 完成" >&2
echo "  nRolloutId: $NROLLOUT_ID" >&2
echo "  输出目录:   $OUTPUT_DIR" >&2
echo "  manifest:   $MANIFEST" >&2
echo "  summary:    $SUMMARY_FILE" >&2
echo "  成功: $SUCCESS_COUNT / $N" >&2
echo "============================================================" >&2

# 输出最终 JSON 到 stdout
python3 -c "
import json
print(json.dumps({
    'nRolloutId': '$NROLLOUT_ID',
    'outputDir': '$OUTPUT_DIR',
    'manifestPath': '$MANIFEST',
    'summaryPath': '$SUMMARY_FILE' if '$SUMMARY_FILE' and __import__('os').path.exists('$SUMMARY_FILE') else None,
    'successCount': $SUCCESS_COUNT,
    'failCount': $FAIL_COUNT,
    'timeoutCount': $TIMEOUT_COUNT,
    'N': $N
}, ensure_ascii=False, indent=2))
"

# 退出码
if [ "$SUCCESS_COUNT" -eq "$N" ]; then
  exit 0
elif [ "$SUCCESS_COUNT" -eq 0 ]; then
  exit 3
else
  exit 2
fi
