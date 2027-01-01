#!/usr/bin/env bash
# 總工頭的閘：每 15 分鐘跑一次，照固定六步檢查，每步一盞燈。結論 STOP 就收工，GO 就處理 🟡 的步驟。規矩在 .agent/foreman.md。
# 加 --read-only 只看不寫（不改 #551），測試和查漏撿用。
set -euo pipefail
R=repos/sunososobro-hub/tin-apocalypse
SWITCH=495 NOTE=551 MAX=4 STALE=1500   # 總工頭自己同時最多 4 張；25 分鐘沒動靜算卡住
OWN=總工頭   # 總工頭自己認領的單貼這個標籤，只有它算進 MAX；沒貼的都是指名派工（#1294）
READ_ONLY=""; [ "${1:-}" != --read-only ] || READ_ONLY=1
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
for p in 1 2 3; do gh api "$R/issues?state=open&per_page=100&page=$p"; done | jq -s 'add' > "$T/open.json"
issues=$(jq '[.[]|{number,title,updated_at,draft,labels:[.labels[]|{name}],user:{login:.user.login},pull_request:(.pull_request!=null),body:(if .number==495 or .number==551 then .body else "" end)}]' "$T/open.json")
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
# 漏撿（#1108）：擁有者的單，沒人做、沒排隊，超過 24 小時沒動靜；blocked 的另外看擋它的關了沒
gh api "$R/pulls?state=open&per_page=100" > "$T/pulls.json"
cands=$(jq -r --argjson q "$queue" --slurpfile pr "$T/pulls.json" '
  def has($l): any(.labels[]; .name==$l);
  # 開著的 PR 在做哪些單：分支 item/<單號>、標題的 #單號、內文的 Closes／Refs
  ([$pr[0][] | (.head.ref|capture("^item/(?<n>[0-9]+)").n),
      (.title|scan("(?<![A-Za-z0-9_/.-])#([0-9]+)")|.[0]),
      ((.body//"")|scan("(?i)(?:closes|fixes|resolves|refs) *:? *(?:sunososobro-hub/tin-apocalypse)?#([0-9]+)")|.[0])
    | tonumber]) as $busy
  | .[] | select((.pull_request|not) and .user.login=="sunososobro-hub" and .number!=495 and .number!=551)
  | select((has("claimed") or has("needs-owner") or has("needs-opus") or has("外包"))|not)
  | select(.number as $n | ($q|index($n)|not) and ($busy|index($n)|not))
  | select(has("blocked") or (now-(.updated_at|fromdate)>86400 and any(.labels[].name; test("^(P[012]|bug|improve|feat)$"))))
  | "\(.number) \(.comments)"' "$T/open.json")
: > "$T/cands.json"
while read -r n count; do
  [ -n "$n" ] || continue
  echo '[]' > "$T/c.json"
  if [ "$count" != 0 ]; then
    for p in 1 2 3 4 5; do
      gh api "$R/issues/$n/comments?per_page=100&page=$p" > "$T/page.json"
      jq -s 'add' "$T/c.json" "$T/page.json" > "$T/all.json"; mv "$T/all.json" "$T/c.json"
      [ "$(jq length "$T/page.json")" -ge 100 ] || break
    done
  fi
  jq -c --argjson n "$n" --slurpfile c "$T/c.json" '.[]|select(.number==$n)|{number,title,updated_at,labels:[.labels[].name],body:(.body//""),comments:[$c[0][]|select(.user.login=="sunososobro-hub")|.body//""]}' "$T/open.json" >> "$T/cands.json"
done <<<"$cands"
miss=$(jq -s --slurpfile open "$T/open.json" '
  ([$open[0][].number]) as $alive
  # 寫明先凍結或之後才做；後面寫解凍就不算
  | def frozen: reduce (.title, .body, .comments[]) as $t (false;
      if $t|test("已解凍|解除凍結|已放行開工") then false
      elif $t|test("先凍結|暫不開工|之後才做|上線後(才|再)做|（上線後）|現在不派|先不派") then true else . end);
  # 工頭看過、判斷不排：最新一則留言開頭是「漏撿：不排」。之後有新留言就重看
  def passed: (.comments|last // "")|test("^(\\[CF-Pages-Skip\\] *)?漏撿：不排");
  # 寫明被誰擋：最後一行「依賴／等什麼／前置／被擋：」或「被 #N 擋」
  def blockers: [(.body, .comments[]) | split("\n")[] | select(test("^[\\s>*-]*(依賴|等什麼|前置|被擋)\\**\\s*[:：]") or test("被 ?#[0-9]+ ?擋"))] | (last // "")
    | gsub("（[^）]*）";"") | [scan("([A-Za-z0-9_./-]*)#([0-9]+)") | {repo:.[0], n:(.[1]|tonumber)}] | unique;
  def rank: if any(.labels[]; .=="P0") then 0 elif any(.labels[]; .=="P1") then 1 elif any(.labels[]; .=="P2") then 2 else 3 end;
  [.[] | select((frozen or passed)|not)] | sort_by([rank, .number]) as $list
  | [$list[] | select(.labels|index("blocked")) | . as $i | blockers as $b | select($b|length>0)
      | ($b|map(select(.repo=="" or (.repo|test("(^|/)tin-apocalypse$"))))) as $here
      | ($here|map(select(.n as $n|$alive|index($n)))) as $still
      | if ($still|length)>0 then {free:false, line:"   擋著 #\(.number) \(.title) ← 被 \($still|map("#\(.n)")|join("、")) 擋"}
        elif ($here|length)==($b|length) then {free:true, line:"   可解除 #\($i.number) \($i.title) ← 擋它的 \($b|map("#\(.n)")|join("、")) 已關"}
        else empty end] as $blocked
  | {missed: [$list[] | select(.labels|index("blocked")|not) | "   漏撿 #\(.number) \(.title)（\(((now-(.updated_at|fromdate))/3600)|floor) 小時沒動靜）"],
     blocked: ($blocked|map(.line)), free: ($blocked|map(select(.free))|length)}' "$T/cands.json")
out=$(jq -rn --argjson miss "$miss" --arg done "$done_list" --arg daily "$daily" --arg brake "$brake" --arg used "$used/$DAY_CAP" --argjson i "$issues" --argjson d "$runs" --argjson q "$queue" --argjson none "$none" --argjson max $MAX --arg own "$OWN" --argjson stale $STALE --arg level "$level" '
  def has($l): any(.labels[]; .name==$l);
  def age: now-(.updated_at|fromdate);
  def line: "#\(.number) [\([.labels[].name]|join(","))] \(.title)（\((age/60)|floor) 分前有動靜）";
  ($i|map(select(.user.login=="sunososobro-hub"))) as $m
  | ($m|map(select((.pull_request|not) and has("claimed")))) as $c
  | ($c|map(select(age<$stale))) as $run
  | ($run|map(select(has($own)))) as $mine
  | ($c|map(select(age>=$stale and age<86400))) as $stuck
  | ($m|map(select(.pull_request and (.draft|not) and age>=$stale and age<86400))) as $pr
  | ([$q[] as $n|$m[]|select(.number==$n and (has("claimed")|not) and (has("needs-owner")|not) and (has("needs-opus")|not) and (has("外包")|not))]) as $next
  | ($d.workflow_runs|map(select(.status=="completed" and .conclusion!="cancelled"))|first) as $last
  | (if $last and $last.conclusion!="success" then ["沒上線（dev 沒過關或部署失敗），先跑 node tools/unblock.mjs：\($last.html_url)"] else [] end) as $bad
  | (if $brake=="" then ([$max-($mine|length),1]|min) else 0 end) as $room
  # 被擋的單不叫醒人；全部停下來時才叫，好去看擋它的關了沒
  | ($next|map(select((has("blocked")|not) or ($run|length)==0))) as $ready
  # 有空位、排隊少於 2 張：叫醒去補單
  | ($room>0 and $none==0 and ($next|length)<2) as $low
  | ($miss.missed|length) as $lost
  | def lamp($ok): if $ok then "🟢" else "🟡" end;
  "1 煞車 \(if $brake=="" then "🟢" else "🛑" end) 24 小時開工 \($used) \($brake)",
  "2 上線 \(lamp(($bad|length)==0)) \(if ($bad|length)==0 then "最近一次成功" else $bad[0] end)",
  "3 卡住 \(lamp(($stuck+$pr|length)==0 and $done=="")) \($stuck+$pr|length) 張\(if $done=="" then "" else "；已合併沒收尾：\($done)" end)", ($stuck[]|"   單 "+line), ($pr[]|"   PR "+line),
  "4 接單 \(lamp($room<=0 or ($ready|length)==0)) 在跑 \($run|length)（總工頭 \($mine|length)/\($max)、指名派工 \(($run|length)-($mine|length))）、排隊 \($next|length)、這輪可接 \([$room,0]|max)", ($run[]|"   在跑 "+line), ($next[]|"   排隊 "+line),
  "5 補單 \(lamp(($low|not) and $daily=="" and $lost==0 and $miss.free==0)) \(if $low then "排隊快空了，要補" else "不用補" end)\(if $daily=="" then "" else "；今天還沒開：\($daily)" end)\(if $lost==0 then "" else "；漏撿 \($lost) 張" end)\(if $miss.free==0 then "" else "；可解除 \($miss.free) 張" end)",
  $miss.missed[], $miss.blocked[],
  (if ($bad+$stuck+$pr|length)==0 and $done=="" and ($low|not) and $daily=="" and $lost==0 and $miss.free==0 and ($room<=0 or ($ready|length)==0) then "結論 STOP（\(if $brake!="" then $brake elif $room<=0 then "名額滿，總工頭 \($mine|length) 張在做、\($next|length) 張排隊，有人做完就接" elif ($next|length)>0 then "排隊的都被別張擋著" else "沒有單" end)）" else "結論 GO：處理上面 🟡 的步驟" end)')
echo "$out"
# 6 記錄：改寫 #551 底下同一則留言，只留最近 12 次
[ -z "$READ_ONLY" ] || { echo "6 記錄 ⚪ 唯讀，沒寫"; exit 0; }
LOG=8114098048
now="$(TZ=Asia/Taipei date '+%m-%d %H:%M')　$(grep -E '^[1-5] ' <<<"$out" | cut -d' ' -f2,3 | tr '\n' ' ')$(grep -oE '^結論 (STOP|GO)' <<<"$out")　$(jq -r '"漏撿\(.missed|length) 可解除\(.free)"' <<<"$miss")"
old=$(gh api "$R/issues/comments/$LOG" --jq .body | tr -d '\r' | grep -E '^- ' | head -11 || true)
printf '總工頭巡邏紀錄（每次醒來自動改寫，最新的在最上面）\n\n- %s\n%s\n' "$now" "$old" > "$T/foreman.log"
gh api -X PATCH "$R/issues/comments/$LOG" -F body=@"$T/foreman.log" --jq '"6 記錄 🟢 已寫進 #551"' || echo "6 記錄 🟡 寫不進去"
