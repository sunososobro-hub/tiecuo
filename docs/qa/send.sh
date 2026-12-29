# QA_CMD=<folder> sh docs/qa/send.sh '<code>'   — sends one command to the running game and waits (up to 9 minutes)
: "${QA_CMD:?}"
n=$(($(ls "$QA_CMD"/*.js 2>/dev/null | wc -l) + 1))
printf '%s' "$1" > "$QA_CMD/$n.tmp" && mv "$QA_CMD/$n.tmp" "$QA_CMD/$n.js"
for i in $(seq 1 1080); do [ -f "$QA_CMD/$n.out" ] && { cat "$QA_CMD/$n.out"; echo; exit 0; }; sleep 0.5; done
echo "still running: $QA_CMD/$n.out"
