#!/usr/bin/env bash
# Chạy trên VPS mỗi phút (cron): tự kéo bản mới từ GitHub khi CI đã xanh rồi dựng lại.
# Thay cho bước SSH từ GitHub vào VPS (đường mạng đó hay bị timeout).
set -u
REPO="quantrinhansu123/Speegooms"
APP=/opt/speego
STATE=/opt/speego-deploy
COMPOSE="docker compose -f $APP/docker-compose.yml -f $APP/docker-compose.prod.yml"
log() { echo "$(date -u +%FT%TZ) $*"; }

exec 9>"$STATE/lock"
flock -n 9 || exit 0

sha=$(git ls-remote "https://github.com/$REPO.git" refs/heads/main 2>/dev/null | cut -f1)
[ -n "$sha" ] || exit 0
[ "$sha" = "$(cat "$STATE/deployed_sha" 2>/dev/null)" ] && exit 0
# Mỗi commit chỉ thử dựng một lần; commit lỗi không bị lặp lại mỗi phút.
[ "$sha" = "$(cat "$STATE/failed_sha" 2>/dev/null)" ] && exit 0

# Chỉ triển khai khi job "check" (typecheck + test) và "docker" của CI đã thành công.
runs=$(curl -fsS -m 20 "https://api.github.com/repos/$REPO/commits/$sha/check-runs?per_page=50" 2>/dev/null) || exit 0
state=$(printf '%s' "$runs" | python3 -c '
import json,sys
runs={r["name"]:(r["status"],r["conclusion"]) for r in json.load(sys.stdin).get("check_runs",[])}
need=["check","docker"]
if any(n in runs and runs[n][0]=="completed" and runs[n][1] not in ("success","skipped") for n in need): print("bad")
elif all(n in runs and runs[n]==("completed","success") for n in need): print("ok")
else: print("wait")')
case "$state" in
  ok) ;;
  bad) log "CI của ${sha:0:7} không xanh, bỏ qua"; echo "$sha" > "$STATE/failed_sha"; exit 0 ;;
  *) exit 0 ;;
esac

log "triển khai ${sha:0:7}"
tmp=$(mktemp -d)
if ! curl -fsSL -m 120 "https://codeload.github.com/$REPO/tar.gz/$sha" | tar xz -C "$tmp" --strip-components=1; then
  log "tải mã nguồn lỗi"; rm -rf "$tmp"; exit 0
fi
cp -a "$tmp"/. "$APP"/ && rm -rf "$tmp"
cd "$APP" || exit 1
if $COMPOSE up -d --build >"$STATE/build.log" 2>&1; then
  for _ in $(seq 1 30); do
    if docker exec speego-api-1 node -e 'fetch("http://127.0.0.1:4000/api/health").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null; then
      echo "$sha" > "$STATE/deployed_sha"; log "xong ${sha:0:7}"; docker image prune -f >/dev/null 2>&1; exit 0
    fi
    sleep 5
  done
  log "API không khỏe sau khi dựng ${sha:0:7}"
else
  log "dựng lỗi ${sha:0:7} (xem $STATE/build.log)"
fi
echo "$sha" > "$STATE/failed_sha"
