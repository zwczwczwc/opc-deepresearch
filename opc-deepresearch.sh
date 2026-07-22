#!/bin/bash
# OPC Deep Research CLI wrapper
# 用途：供 OpenHuman 或其他 agent 通过 CLI 调用 OPC deep research workflow
# 用法：./opc-deepresearch.sh "用户问题" ["requirementDoc JSON"]
# 输出：stdout 输出 JSON 元数据，报告写入 /tmp/shared/opc-output/
# 退出码：0=成功，1=参数错误，2=workflow 执行失败

set -e

# 参数检查
QUESTION="$1"
REQUIREMENT_DOC="$2"  # 可选，requirementDoc JSON 字符串，不传则 null

if [ -z "$QUESTION" ]; then
  echo '{"error": "缺少问题参数。用法: ./opc-deepresearch.sh \"用户问题\" [\"requirementDoc JSON\"]"}' >&2
  exit 1
fi

# 如果未传 requirementDoc，设为 null
if [ -z "$REQUIREMENT_DOC" ]; then
  REQUIREMENT_DOC="null"
fi

# 生成运行 ID（shell 层面可用 date）
RUN_ID="run-$(date +%Y%m%d-%H%M%S)"

# 输出目录
OUTPUT_DIR="/tmp/shared/opc-output"
mkdir -p "$OUTPUT_DIR"

# 创建 artifacts 目录（agent 产出 md 文件）
ARTIFACTS_DIR="/tmp/opc-artifacts/$RUN_ID"
mkdir -p "$ARTIFACTS_DIR"
echo "[opc-wrapper] Artifacts 目录: $ARTIFACTS_DIR" >&2

# prompt 模板路径
PROMPT_FILE="/home/Projecrt/opc-deepresearch/cli-prompt.txt"

# 读取 prompt 模板
PROMPT=$(cat "$PROMPT_FILE")

# 替换占位符（用 python3 安全替换，处理特殊字符）
PROMPT=$(python3 -c "
import sys
prompt = sys.stdin.read()
question = sys.argv[1]
run_id = sys.argv[2]
req_doc = sys.argv[3]
prompt = prompt.replace('<<QUESTION>>', question)
prompt = prompt.replace('<<RUN_ID>>', run_id)
prompt = prompt.replace('<<REQUIREMENT_DOC>>', req_doc)
sys.stdout.write(prompt)
" "$QUESTION" "$RUN_ID" "$REQUIREMENT_DOC" <<< "$PROMPT")

# 调用 claude -p 执行 workflow（非交互模式，跳过权限检查）
# --dangerously-skip-permissions: OpenHuman 本机部署，风险可控
# -p: print 模式，输出最终回复后退出
echo "[opc-wrapper] 启动 workflow，run_id=$RUN_ID，问题: $QUESTION" >&2
echo "[opc-wrapper] 预计运行 1-2 小时，请等待..." >&2

claude -p --dangerously-skip-permissions "$PROMPT"

# 检查输出文件是否生成
RESULT_FILE="$OUTPUT_DIR/result-$RUN_ID.json"
REPORT_FILE="$OUTPUT_DIR/report-$RUN_ID.md"

if [ -f "$RESULT_FILE" ]; then
  # 输出元数据 JSON 到 stdout（供调用方解析）
  cat "$RESULT_FILE"
  echo "" >&2
  echo "[opc-wrapper] 完成。报告: $REPORT_FILE" >&2
  exit 0
else
  # workflow 失败，输出错误 JSON
  echo "{\"status\":\"ERROR\",\"run_id\":\"$RUN_ID\",\"error\":\"workflow 执行失败，未生成结果文件\",\"report_path\":\"\"}"
  exit 2
fi