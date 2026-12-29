#!/usr/bin/env bash
# 總工頭的閘：每 15 分鐘跑一次，照固定六步檢查，每步一盞燈。結論 STOP 就收工，GO 就處理 🟡 的步驟。規矩在 .agent/foreman.md。
set -euo pipefail
R=repos/sunososobro-hub/tin-apocalypse
SWITCH=495 NOTE=551 MAX=4 STALE=1500   # 同時最多 4 個工人；25 分鐘沒動靜算卡住
issues=$(for p in 1 2 3; do gh api "$R/issues?state=open&per_page=100&page=$p" --jq '[.[]|{number,title,updated_at,draft,labels:[.labels[]|{name}],user:{login:.user.login},pull_request:(.pull_request!=null),body:(if .number==495 or .number==551 then .body else "" end)}]'; done | jq -s 'add')
# 上線有兩條路：dev 全綠自動升（部署算在 dev 推送的 pr-validate 裡），和直達 main 的 deploy。併起來，新的在前
runs=$(for q in 'pr-validate.yml/runs?branch=dev&event=push' 'deploy.yml/runs?branch=main'; do gh api "$R/actions/workflows/$q&per_page=10" --jq '.workflow_runs[]|{status,conclusion,html_url,created_at}'; done | jq -s '{workflow_runs:(sort_by(.created_at)|reverse)}')
level=$(jq -r --argjson n $SWITCH '.[]|select(.number==$n and .user.login=="sunososobro-hub").body' <<<"$issues" | head -1 | tr -d '\r' | sed -nE 's/^level: *([0-3]) *$/\1/p')
[ -n "$level" ] || { echo "STOP 讀不到總開關 #$SWITCH"; exit 0; }
[ "$level" != 0 ] || { echo "STOP level 0"; exit 0; }
queue=$(jq -r --argjson n $NOTE '.[]|select(.number==$n).body' <<<"$issues" | tr -d '\r' | sed -nE 's/^排隊：//p' | head -1 | grep -oE '#[0-9]+' | tr -d '#' | jq -Rsc 'split("\n")|map(select(.!="")|tonumber)' || true)
[ -n "$queue" ] || queue='[]'
none=$(jq -r --argjson n $NOTE '.[]|select(.number==$n).body' <<<"$issues" | tr -d '\r' | grep -c '^排隊：無' || true)   # 寫「無」就不再叫醒去補單
# 已合併卻還佔著名額的單：分支 item/<單號> 合併超過 10 分鐘，之後單上沒有新留言
done_list=""
merged=$(gh api "$R/pulls?state=closed&sort=updated&direction=desc&per_page=40" --jq '.[]|select(.merged_at)|select(.head.ref|test("^item/[0-9]+"))|"\(.head.ref|capture("^item/(?<n>[0-9]+)").n) \(.merged_at)"')
for n in $(jq -r '.[]|select((.pull_request|not) and any(.labels[];.name=="claimed")).number' <<<"$issues"); do
  m=$(awk -v n="$n" '$1==n{print $2}' <<<"$merged" | sort | tail -1)
  [ -n "$m" ] && [ $(( $(date +%s) - $(date -d "$m" +%s) )) -gt 600 ] || continue
  c=$(gh api "$R/issues/$n/comments?since=$m&per_page=100" --jq "[.[]|select(.created_at>\"$m\")]|length")
  [ "$c" != 0 ] || done_list="$done_list#$n "
done
# 自動煞車（so 哥睡著也有效）：算最近開工幾個工人，超過就不再接新單；部署連三次失敗也不接
DAY_CAP=150 NIGHT_CAP=12   # so 哥 2026-12-27 16:35 從 80 調到 150；滾動 24 小時／夜裡 0～8 點合計
claims() { local since=$1 p n sum=0; for p in 1 2 3 4 5 6 7 8 9 10; do
  n=$(gh api "$R/issues/comments?since=$since&per_page=100&page=$p" --jq "[length, (map(select(.user.login==\"sunososobro-hub\" and .created_at>=\"$since\" and (.body[0:40]|test(\"認領\"))))|length)]|join(\" \")")
  sum=$((sum + ${n#* })); [ "${n% *}" -ge 100 ] || break; done; echo $sum; }
used=$(claims "$(date -u -d '-24 hours' +%FT%TZ)"); brake=""
hour=$(TZ=Asia/Taipei date +%-H)
if [ "$hour" -lt 8 ]; then
  night=$(claims "$(date -u -d "$(TZ=Asia/Taipei date +%F)T00:00:00+08:00" +%FT%TZ)")
  [ "$night" -lt $NIGHT_CAP ] || brake="夜裡已開工 $night 個，等 8 點"
fi
[ "$used" -lt $DAY_CAP ] || brake="24 小時已開工 $used 個，到上限 $DAY_CAP"
fails=$(jq '[.workflow_runs[]|select(.status=="completed" and .conclusion!="cancelled")][:3]|map(select(.conclusion!="success"))|length' <<<"$runs")
[ "$fails" -lt 3 ] || brake="連三次沒上線（dev 沒過關或部署失敗），先修再派"
# 技術、行銷、法律每天各一張：早上 9 點後，今天還沒開、上一張也關了，才提醒
daily=""
if [ "$hour" -ge 9 ]; then
  for d in 技術 行銷 法律; do
    last=$(gh api -X GET "$R/issues" -f labels=$d -f state=all -f sort=created -f per_page=1 --jq '.[0]|"\(.state // "closed") \(.created_at // "2000-01-01T00:00:00Z")"')
    [ "${last%% *}" = open ] || [ "$(TZ=Asia/Taipei date -d "${last#* }" +%F)" = "$(TZ=Asia/Taipei date +%F)" ] || daily="$daily$d "
  done
fi
out=$(jq -rn --arg done "$done_list" --arg daily "$daily" --arg brake "$brake" --arg used "$used/$DAY_CAP" --argjson i "$issues" --argjson d "$runs" --argjson q "$queue" --argjson none "$none" --argjson max $MAX --argjson stale $STALE --arg level "$level" '
  def has($l): any(.labels[]; .name==$l);
  def age: now-(.updated_at|fromdate);
  def line: "#\(.number) [\([.labels[].name]|join(","))] \(.title)（\((age/60)|floor) 分前有動靜）";
  ($i|map(select(.user.login=="sunososobro-hub"))) as $m
  | ($m|map(select((.pull_request|not) and has("claimed")))) as $c
  | ($c|map(select(age<$stale))) as $run
  | ($c|map(select(age>=$stale and age<86400))) as $stuck
  | ($m|map(select(.pull_request and (.draft|not) and age>=$stale and age<86400))) as $pr
  | ([$q[] as $n|$m[]|select(.number==$n and (has("claimed")|not) and (has("needs-owner")|not) and (has("needs-opus")|not) and (has("外包")|not))]) as $next
  | ($d.workflow_runs|map(select(.status=="completed" and .conclusion!="cancelled"))|first) as $last
  | (if $last and $last.conclusion!="success" then ["沒上線（dev 沒過關或部署失敗）：\($last.html_url)"] else [] end) as $bad
  | (if $brake=="" then ([$max-($run|length),1]|min) else 0 end) as $room
  # 被擋的單不叫醒人；全部停下來時才叫，好去看擋它的關了沒
  | ($next|map(select((has("blocked")|not) or ($run|length)==0))) as $ready
  # 有空位、排隊少於 2 張：叫醒去補單
  | ($room>0 and $none==0 and ($next|length)<2) as $low
  | def lamp($ok): if $ok then "🟢" else "🟡" end;
  "1 煞車 \(if $brake=="" then "🟢" else "🛑" end) 24 小時開工 \($used) \($brake)",
  "2 上線 \(lamp(($bad|length)==0)) \(if ($bad|length)==0 then "最近一次成功" else $bad[0] end)",
  "3 卡住 \(lamp(($stuck+$pr|length)==0 and $done=="")) \($stuck+$pr|length) 張\(if $done=="" then "" else "；已合併沒收尾：\($done)" end)", ($stuck[]|"   單 "+line), ($pr[]|"   PR "+line),
  "4 接單 \(lamp($room<=0 or ($ready|length)==0)) 在跑 \($run|length)、排隊 \($next|length)、這輪可接 \([$room,0]|max)", ($run[]|"   在跑 "+line), ($next[]|"   排隊 "+line),
  "5 補單 \(lamp(($low|not) and $daily=="")) \(if $low then "排隊快空了，要補" else "不用補" end)\(if $daily=="" then "" else "；今天還沒開：\($daily)" end)",
  (if ($bad+$stuck+$pr|length)==0 and $done=="" and ($low|not) and $daily=="" and ($room<=0 or ($ready|length)==0) then "結論 STOP（\(if $brake!="" then $brake elif $room<=0 then "名額滿，\($run|length) 個在做、\($next|length) 張排隊，有人做完就接" elif ($next|length)>0 then "排隊的都被別張擋著" else "沒有單" end)）" else "結論 GO：處理上面 🟡 的步驟" end)')
echo "$out"
# 6 記錄：改寫 #551 底下同一則留言，只留最近 12 次
LOG=8114098048
now="$(TZ=Asia/Taipei date '+%m-%d %H:%M')　$(grep -E '^[1-5] ' <<<"$out" | cut -d' ' -f2,3 | tr '\n' ' ')$(grep -oE '^結論 (STOP|GO)' <<<"$out")"
old=$(gh api "$R/issues/comments/$LOG" --jq .body | tr -d '\r' | grep -E '^- ' | head -11 || true)
printf '總工頭巡邏紀錄（每次醒來自動改寫，最新的在最上面）\n\n- %s\n%s\n' "$now" "$old" > /tmp/foreman.log
gh api -X PATCH "$R/issues/comments/$LOG" -F body=@/tmp/foreman.log --jq '"6 記錄 🟢 已寫進 #551"' || echo "6 記錄 🟡 寫不進去"
