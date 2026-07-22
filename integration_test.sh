#!/bin/bash
# OPC DeepResearch 集成测试 — E2E 前全链路可用性验证
# 用途：验证 3 引擎真实可用 + RA 合成端到端 + decision-gate/quality-gate 真实文件处理
# 前置：3 引擎容器运行中（GPT Researcher :8001 / STORM :8004 / dzhng :8003）
#       20260722 产出文件位于 /tmp/opc-artifacts/opc-dr-e2e-20260722/
# 预计耗时：~15 分钟（GPT Researcher 180s + STORM 400s + dzhng 120s + 其他 30s）
# 引擎超时：GPT Researcher 36次×5s=180s / STORM 80次×5s=400s（引擎较慢，需较长轮询）

set +e

PASS=0
FAIL=0
SKIP=0

OUTLOG="/tmp/integration-test-out.log"
RESULT_FILE="/tmp/integration-test-result.txt"

# 清理上次产出
rm -rf /tmp/integration-test-qg /tmp/integration-test-dg "$OUTLOG" "$RESULT_FILE"

# ============================================================
# Helper: run_test — 命令写入断言结果到 $RESULT_FILE，然后检查
# ============================================================
run_test() {
  local name="$1"
  local cmd="$2"
  local skip_reason="${3:-}"

  if [ -n "$skip_reason" ]; then
    echo "[$name] SKIP: $skip_reason"
    SKIP=$((SKIP + 1))
    return
  fi

  echo -n "[$name] 运行中..."
  rm -f "$RESULT_FILE"
  eval "$cmd" > "$OUTLOG" 2>&1
  local exit_code=$?

  local result
  if [ -f "$RESULT_FILE" ]; then
    result=$(cat "$RESULT_FILE")
  else
    result="NO_RESULT"
  fi

  if [ "$result" = "PASS" ]; then
    echo " PASS"
    PASS=$((PASS + 1))
  else
    echo " FAIL（exit=$exit_code result=$result，日志见 $OUTLOG）"
    FAIL=$((FAIL + 1))
  fi
}

# ============================================================
# Test 1: GPT Researcher 引擎实测
# ============================================================
test_gpt_researcher() {
  run_test "1. GPT Researcher" '
    RID=$(curl -s -X POST http://localhost:8001/report/ \
      -H "Content-Type: application/json" \
      -d "{\"task\":\"vLLM PagedAttention\",\"report_type\":\"research_report\",\"report_source\":\"web\",\"tone\":\"Objective\",\"repo_name\":\"\",\"branch_name\":\"\",\"generate_in_background\":true}" \
      --max-time 30 | python3 -c "import sys,json; print(json.load(sys.stdin).get(\"research_id\",\"\"))" 2>/dev/null)

    if [ -z "$RID" ]; then
      echo "ERROR: no research_id" >&2
      echo "FAIL_NO_RID" > '"$RESULT_FILE"'
      exit 0
    fi
    echo "research_id=$RID"

    FINAL_STATUS="unknown"
    REPORT_LEN=0
    LAST_STATUS="unknown"
    for i in $(seq 1 36); do
      sleep 5
      RAW=$(curl -s "http://localhost:8001/api/reports/$RID" --max-time 10)
      STATUS=$(echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get(\"status\") or (d.get(\"report\") or {}).get(\"status\",\"unknown\"))" 2>/dev/null)
      LAST_STATUS="$STATUS"
      echo "poll $i: status=$STATUS"
      if [ "$STATUS" = "done" ] || [ "$STATUS" = "failed" ]; then
        FINAL_STATUS="$STATUS"
        REPORT_LEN=$(echo "$RAW" | python3 -c "
import sys,json
d=json.load(sys.stdin)
r=d.get(\"report\",\"\")
rep=r.get(\"report\",\"\") if isinstance(r,dict) else (r or \"\")
print(len(rep))
" 2>/dev/null)
        echo "final_status=$FINAL_STATUS report_len=$REPORT_LEN poll_count=$i poll_seconds=$((i*5))"
        break
      fi
    done

    if [ "$FINAL_STATUS" = "done" ] && [ "$REPORT_LEN" -gt 500 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    elif [ "$FINAL_STATUS" = "unknown" ] && [ "$LAST_STATUS" != "unknown" ]; then
      echo "FAIL_TIMEOUT_LAST_STATUS=${LAST_STATUS}" > '"$RESULT_FILE"'
    else
      echo "FAIL_STATUS=${FINAL_STATUS}_LEN=${REPORT_LEN}_LAST=${LAST_STATUS}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# Test 2: STORM 引擎实测（含 / 课题，验证路径 bug 修复）
# ============================================================
test_storm() {
  run_test "2. STORM (/课题)" '
    RID=$(curl -s -X POST http://localhost:8004/report/ \
      -H "Content-Type: application/json" \
      -d "{\"task\":\"vLLM/SGLang comparison\",\"model\":\"deepseek-v4-flash\",\"max_tokens\":1000}" \
      --max-time 30 | python3 -c "import sys,json; print(json.load(sys.stdin).get(\"research_id\",\"\"))" 2>/dev/null)

    if [ -z "$RID" ]; then
      echo "ERROR: no research_id" >&2
      echo "FAIL_NO_RID" > '"$RESULT_FILE"'
      exit 0
    fi
    echo "research_id=$RID"

    FINAL_STATUS="unknown"
    REPORT_LEN=0
    LAST_STATUS="unknown"
    for i in $(seq 1 80); do
      sleep 5
      RAW=$(curl -s "http://localhost:8004/api/reports/$RID" --max-time 10)
      STATUS=$(echo "$RAW" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get(\"status\",\"unknown\"))" 2>/dev/null)
      LAST_STATUS="$STATUS"
      echo "poll $i: status=$STATUS"
      if [ "$STATUS" = "completed" ] || [ "$STATUS" = "failed" ]; then
        FINAL_STATUS="$STATUS"
        REPORT_LEN=$(echo "$RAW" | python3 -c "
import sys,json
d=json.load(sys.stdin)
r=d.get(\"report\",\"\")
rep=r.get(\"report\",\"\") if isinstance(r,dict) else (r or \"\")
print(len(rep))
" 2>/dev/null)
        echo "final_status=$FINAL_STATUS report_len=$REPORT_LEN poll_count=$i poll_seconds=$((i*5))"
        break
      fi
    done

    if [ "$FINAL_STATUS" = "completed" ] && [ "$REPORT_LEN" -gt 1000 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    elif [ "$FINAL_STATUS" = "unknown" ] && [ "$LAST_STATUS" = "running" ]; then
      echo "FAIL_TIMEOUT_LAST_STATUS=${LAST_STATUS}" > '"$RESULT_FILE"'
    else
      echo "FAIL_STATUS=${FINAL_STATUS}_LEN=${REPORT_LEN}_LAST=${LAST_STATUS}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# Test 3: dzhng 引擎实测
# ============================================================
test_dzhng() {
  run_test "3. dzhng" '
    RESULT=$(curl -s -X POST http://localhost:8003/api/research \
      -H "Content-Type: application/json" \
      -d "{\"query\":\"vLLM\",\"depth\":1,\"breadth\":2}" \
      --max-time 120)
    echo "$RESULT"

    ANSWER_LEN=$(echo "$RESULT" | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d.get(\"answer\",\"\")))" 2>/dev/null)
    LEARNINGS=$(echo "$RESULT" | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d.get(\"learnings\",[])))" 2>/dev/null)
    echo "ANSWER_LEN=$ANSWER_LEN LEARNINGS=$LEARNINGS"

    if [ "$ANSWER_LEN" -gt 50 ] && [ "$LEARNINGS" -ge 1 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    else
      echo "FAIL_LEN=${ANSWER_LEN}_LEARN=${LEARNINGS}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# Test 4: quality-gate.py 真实文件处理
# ============================================================
test_quality_gate() {
  local artifacts_dir="/tmp/opc-artifacts/opc-dr-e2e-20260722"
  local research_plan="/tmp/shared/opc-deepresearch/opc-dr-e2e-20260722/research-plan.json"
  local report="$artifacts_dir/07-rw-r1.md"

  if [ ! -f "$report" ]; then
    run_test "4. quality-gate.py" "" "缺少 RW 报告文件 $report"
    return
  fi

  run_test "4. quality-gate.py" '
    mkdir -p /tmp/integration-test-qg
    python3 /home/Projecrt/opc-deepresearch/quality-gate.py \
      --report "'"$report"'" \
      --sources "'"$artifacts_dir"'" \
      --research-plan "'"$research_plan"'" \
      --output /tmp/integration-test-qg/ 2>&1
    PY_EXIT=$?
    echo "py_exit=$PY_EXIT"

    FILE_COUNT=$(ls /tmp/integration-test-qg/ 2>/dev/null | wc -l)
    echo "file_count=$FILE_COUNT"
    ls -la /tmp/integration-test-qg/

    if [ "$PY_EXIT" -eq 0 ] && [ "$FILE_COUNT" -ge 4 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    else
      echo "FAIL_EXIT=${PY_EXIT}_FILES=${FILE_COUNT}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# Test 5: decision-gate.py 真实文件处理
# ============================================================
test_decision_gate() {
  local artifacts_dir="/tmp/opc-artifacts/opc-dr-e2e-20260722"
  local research_plan="/tmp/shared/opc-deepresearch/opc-dr-e2e-20260722/research-plan.json"
  local report="$artifacts_dir/07-rw-r1.md"

  if [ ! -f "$report" ]; then
    run_test "5. decision-gate.py" "" "缺少 RW 报告文件 $report"
    return
  fi

  run_test "5. decision-gate" '
    mkdir -p /tmp/integration-test-dg
    echo "=== scaffold ==="
    python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode scaffold \
      --report "'"$report"'" \
      --plan "'"$research_plan"'" \
      --checklist /home/Projecrt/opc-deepresearch/etd-checklist.json \
      --output-dir /tmp/integration-test-dg/ 2>&1
    SCAFFOLD_EXIT=$?
    echo "scaffold_exit=$SCAFFOLD_EXIT"
    ls /tmp/integration-test-dg/

    echo "=== summary ==="
    python3 /home/Projecrt/opc-deepresearch/decision-gate.py --mode summary \
      --output-dir /tmp/integration-test-dg/ 2>&1
    SUMMARY_EXIT=$?
    echo "summary_exit=$SUMMARY_EXIT"
    ls /tmp/integration-test-dg/

    HAS_DC=$(test -f /tmp/integration-test-dg/decision-context.json && echo 1 || echo 0)
    HAS_ETD=$(test -f /tmp/integration-test-dg/etd-assessment.json && echo 1 || echo 0)
    HAS_SUM=$(test -f /tmp/integration-test-dg/decision-gate-summary.json && echo 1 || echo 0)
    echo "has_dc=$HAS_DC has_etd=$HAS_ETD has_sum=$HAS_SUM"

    if [ "$SCAFFOLD_EXIT" -eq 0 ] && [ "$SUMMARY_EXIT" -eq 0 ] && \
       [ "$HAS_DC" -eq 1 ] && [ "$HAS_ETD" -eq 1 ] && [ "$HAS_SUM" -eq 1 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    else
      echo "FAIL_SCAF=${SCAFFOLD_EXIT}_SUM=${SUMMARY_EXIT}_DC=${HAS_DC}_ETD=${HAS_ETD}_SUM=${HAS_SUM}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# Test 6: workflow.js 语法 + 关键函数存在
# ============================================================
test_workflow() {
  run_test "6. workflow.js" '
    node --check /home/Projecrt/opc-deepresearch/workflow.js 2>&1
    SYNTAX_OK=$?
    echo "syntax_check=$SYNTAX_OK"

    MATCH_COUNT=$(grep -c "parseEngineReport\|successEngines\|failedEngines\|empty_report" /home/Projecrt/opc-deepresearch/workflow.js 2>/dev/null || echo 0)
    echo "match_count=$MATCH_COUNT"

    if [ "$SYNTAX_OK" -eq 0 ] && [ "$MATCH_COUNT" -ge 8 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    else
      echo "FAIL_SYNTAX=${SYNTAX_OK}_MATCH=${MATCH_COUNT}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# Test 7: dzhng tsc 编译
# ============================================================
test_dzhng_tsc() {
  if [ ! -d /home/Projecrt/opc-deepresearch/engines/dzhng/src ]; then
    run_test "7. dzhng tsc" "" "dzhng src 目录不存在"
    return
  fi

  run_test "7. dzhng tsc" '
    cd /home/Projecrt/opc-deepresearch/engines/dzhng/src
    npx tsc --noEmit 2>&1
    TSC_EXIT=$?
    echo "tsc_exit=$TSC_EXIT"

    if [ "$TSC_EXIT" -eq 0 ]; then
      echo "PASS" > '"$RESULT_FILE"'
    else
      echo "FAIL_TSC_EXIT=${TSC_EXIT}" > '"$RESULT_FILE"'
    fi
  '
}

# ============================================================
# 执行所有测试
# ============================================================
echo "============================================"
echo " OPC DeepResearch 集成测试"
echo " 时间: $(date '+%Y-%m-%d %H:%M:%S')"
echo "============================================"
echo ""

test_gpt_researcher
test_storm
test_dzhng
test_quality_gate
test_decision_gate
test_workflow
test_dzhng_tsc

echo ""
echo "============================================"
echo " 集成测试结果"
echo "============================================"
echo "PASS: $PASS / FAIL: $FAIL / SKIP: $SKIP"
echo ""

if [ "$FAIL" -eq 0 ]; then
  echo "全链路可用，可进入 E2E"
else
  echo "存在失败，修复后再 E2E"
fi

exit $FAIL