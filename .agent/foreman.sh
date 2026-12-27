#!/usr/bin/env bash
# 總工頭的閘：每 15 分鐘跑一次，先花最少力氣看有沒有事。印 STOP 就收工。規矩在 .agent/foreman.md。
set -euo pipefail
R=repos/sunososobro-hub/tin-apocalypse
SWITCH=495 NOTE=551 MAX=4 STALE=1500   # 同時最多 4 個工人；25 分鐘沒動靜算卡住
issues=$(for p in 1 2 3; do gh api "$R/issues?state=open&per_page=100&page=$p" --jq '[.[]|{number,title,updated_at,draft,labels:[.labels[]|{name}],user:{login:.user.login},pull_request:(.pull_request!=null),body:(if .number==495 or .number==551 then .body else "" end)}]'; done | jq -s 'add')
runs=$(gh api "$R/actions/workflows/deploy.yml/runs?branch=main&per_page=10" --jq '{workflow_runs:[.workflow_runs[]|{status,conclusion,html_url}]}')
level=$(jq -r --argjson n $SWITCH '.[]|select(.number==$n and .user.login=="sunososobro-hub").body' <<<"$issues" | head -1 | tr -d '\r' | sed -nE 's/^level: *([0-3]) *$/\1/p')
[ -n "$level" ] || { echo "STOP 讀不到總開關 #$SWITCH"; exit 0; }
[ "$level" != 0 ] || { echo "STOP level 0"; exit 0; }
queue=$(jq -r --argjson n $NOTE '.[]|select(.number==$n).body' <<<"$issues" | tr -d '\r' | sed -nE 's/^排隊：//p' | head -1 | grep -oE '#[0-9]+' | tr -d '#' | jq -Rsc 'split("\n")|map(select(.!="")|tonumber)' || true)
[ -n "$queue" ] || queue='[]'
none=$(jq -r --argjson n $NOTE '.[]|select(.number==$n).body' <<<"$issues" | tr -d '\r' | grep -c '^排隊：無' || true)   # 寫「無」就不再叫醒去補單
jq -rn --argjson i "$issues" --argjson d "$runs" --argjson q "$queue" --argjson none "$none" --argjson max $MAX --argjson stale $STALE --arg level "$level" '
  def has($l): any(.labels[]; .name==$l);
  def age: now-(.updated_at|fromdate);
  def line: "#\(.number) [\([.labels[].name]|join(","))] \(.title)（\((age/60)|floor) 分前有動靜）";
  ($i|map(select(.user.login=="sunososobro-hub"))) as $m
  | ($m|map(select((.pull_request|not) and has("claimed")))) as $c
  | ($c|map(select(age<$stale))) as $run
  | ($c|map(select(age>=$stale and age<86400))) as $stuck
  | ($m|map(select(.pull_request and (.draft|not) and age>=$stale and age<86400))) as $pr
  | ([$q[] as $n|$m[]|select(.number==$n and (has("claimed")|not) and (has("needs-owner")|not))]) as $next
  | ($d.workflow_runs|map(select(.status=="completed" and .conclusion!="cancelled"))|first) as $last
  | (if $last and $last.conclusion!="success" then ["部署失敗：\($last.html_url)"] else [] end) as $bad
  | ([$max-($run|length),2]|min) as $room
  # 被擋的單不叫醒人；全部停下來時才叫，好去看擋它的關了沒
  | ($next|map(select((has("blocked")|not) or ($run|length)==0))) as $ready
  # 有空位、排隊少於 2 張：叫醒去補單
  | ($room>0 and $none==0 and ($next|length)<2) as $low
  | if ($bad+$stuck+$pr|length)==0 and ($low|not) and ($room<=0 or ($ready|length)==0)
    then "STOP 正常：在跑 \($run|length)、排隊 \($next|length)"
    else "GO level \($level)，這輪最多再派 \([$room,0]|max) 個",
      (if $low then "排隊快空了，要補單" else empty end), $bad[], ($stuck[]|"卡住 "+line), ($pr[]|"PR 沒動 "+line), ($run[]|"在跑 "+line), ($next[]|"排隊 "+line)
    end'
