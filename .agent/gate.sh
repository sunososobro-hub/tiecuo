#!/usr/bin/env bash
# 排程工人的閘：查一次，決定要不要開工。用法：bash .agent/gate.sh [sonnet|opus]
# 印 STOP 就收工；印 GO 就照下面列的順序接單。
set -euo pipefail
R=sunososobro-hub/tin-apocalypse
SWITCH=495
ROLE="${1:-sonnet}"
all='[]'
for page in 1 2 3 4 5; do
  one=$(gh api "repos/$R/issues?state=open&per_page=100&page=$page") || { echo "STOP 查不到單"; exit 1; }
  all=$(jq -n --slurpfile a <(echo "$all") --slurpfile b <(echo "$one") '$a[0] + $b[0]')
  [ "$(echo "$one" | jq length)" -lt 100 ] && break
done
echo "$all" | jq -r --argjson sw "$SWITCH" --arg role "$ROLE" '
  def has($l): any(.labels[]; .name == $l);
  def mine: .user.login == "sunososobro-hub";
  def p: if has("P0") then 0 elif has("P1") then 1 elif has("P2") then 2 else 3 end;
  def kind: if has("bug") or has("improve") then 0 else 1 end;
  ([.[] | select(.number == $sw and mine) | .body // "" | split("\n")[0]
     | capture("^level: *(?<n>[0-3])\\s*$").n | tonumber] | first) as $level
  | if $level == null then "STOP 讀不到總開關 #\($sw)"
    elif $level == 0 then "STOP level 0"
    else
      ([.[] | select((.pull_request | not) and has("claimed") and has("畫面")
          and (now - (.updated_at | fromdate)) < 3600) | .number]) as $busy
      | [.[] | select(mine and .number != $sw)
          | select((has("claimed") or has("needs-owner") or has("blocked")) | not)
          | select(if $role == "opus" then has("needs-opus")
                   else (has("needs-opus") | not) and ((.pull_request | not) or has("needs-fix")) end)
          | select((($busy | length) > 0 and has("畫面")) | not)
          | select($level > 1 or p <= 1 or (.pull_request and has("needs-fix")))
        ]
      | sort_by([(if .pull_request then 0 else 1 end), p, kind, .number]) as $list
      | if ($list | length) == 0 then "STOP level \($level)，沒有可接的單"
        else "GO level \($level)，一輪最多 \(if $level == 3 then 3 else 1 end) 張",
          (if ($busy | length) > 0 then "畫面單有人在做（#\($busy[0])），這輪不接畫面單" else empty end),
          ($list[] | "\(if .pull_request then "PR" else "#" end)\(.number) [\([.labels[].name] | join(","))] \(.title)")
        end
    end'
