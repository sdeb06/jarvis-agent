#!/usr/bin/env bash
set -euo pipefail

API_URL="${API_URL:-http://127.0.0.1:8787}"
JARVIS_API_KEY="${JARVIS_API_KEY:?Set JARVIS_API_KEY before running this script}"

AUTH_HEADER="Authorization: Bearer ${JARVIS_API_KEY}"
LOCAL_TIME="$(date -Iseconds)"

echo "==> 1. Health Check (${API_URL}/api/health)"
curl -fsS "${API_URL}/api/health"
echo ""

echo "==> 2. POST /api/ios/ingest"
INGEST_RESPONSE=$(curl -fsS -X POST "${API_URL}/api/ios/ingest" \
  -H "${AUTH_HEADER}" \
  -H "Content-Type: application/json" \
  -d "{\"transcript\":\"Remind me to drink water at 5pm\",\"local_time\":\"${LOCAL_TIME}\"}")
echo "${INGEST_RESPONSE}"

echo "==> 3. POST /api/tasks (simulate a Windows-created task to sync to iPhone)"
CREATED_TASK=$(curl -fsS -X POST "${API_URL}/api/tasks" \
  -H "${AUTH_HEADER}" \
  -H "Content-Type: application/json" \
  -d "{\"title\":\"Sync test task from Windows\",\"priority\":\"medium\",\"scheduledDate\":\"$(date +%Y-%m-%d)\",\"source\":\"windows\"}")
echo "${CREATED_TASK}"

TASK_ID=$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.task.id);" "${CREATED_TASK}")

echo "==> 4. POST /api/ios/sync (expect task_id=${TASK_ID} in new_reminders)"
SYNC_RESPONSE=$(curl -fsS -X POST "${API_URL}/api/ios/sync" \
  -H "${AUTH_HEADER}" \
  -H "Content-Type: application/json" \
  -d '{"completed_task_ids":[]}')
echo "${SYNC_RESPONSE}"

echo "==> 5. POST /api/ios/ack (acknowledge task_id=${TASK_ID})"
ACK_RESPONSE=$(curl -fsS -X POST "${API_URL}/api/ios/ack" \
  -H "${AUTH_HEADER}" \
  -H "Content-Type: application/json" \
  -d "{\"synced\":[{\"task_id\":\"${TASK_ID}\",\"apple_reminder_id\":\"apple-rem-test-001\"}]}")
echo "${ACK_RESPONSE}"

echo "==> 6. POST /api/ios/sync again (idempotency check: ${TASK_ID} must NOT reappear)"
SECOND_SYNC=$(curl -fsS -X POST "${API_URL}/api/ios/sync" \
  -H "${AUTH_HEADER}" \
  -H "Content-Type: application/json" \
  -d '{"completed_task_ids":[]}')
echo "${SECOND_SYNC}"

node -e '
const res = JSON.parse(process.argv[1]);
const id = process.argv[2];
if (res.new_reminders.some(r => r.task_id === id)) {
  console.error("FAIL: task_id reappeared after /api/ios/ack!");
  process.exit(1);
}
console.log("PASS: /api/ios/sync is idempotent after /api/ios/ack");
' "${SECOND_SYNC}" "${TASK_ID}"

