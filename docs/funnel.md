# 漏斗：人在哪一步走掉（#872）

遊戲：當殭屍。資料：匿名統計（`docs/stats.md`），台北時間 2026-12-29 19:03～20:11，**只有一個多小時、114 次造訪、手機 108 次**。這是第一眼，不是結論；每格差 5 個百分點以內都可能是巧合。

算進來的：`dev=0` 的 77 次，加上早期誤標成 `dev=1`、但從 Threads 點進來的 37 次。單位是「開一次頁面」，不是人（分得出人要等 #859）。

## 現況

| 走到 | 全部 | 佔造訪 | 上一步留下 | 手機 | 電腦 | Threads | 直接打開 | 新訪客 | 同一天再來 |
|---|---|---|---|---|---|---|---|---|---|
| 開始載入 | 106 | 100% | | 102 | 4 | 74 | 32 | 62 | 44 |
| 首頁出現 | 103 | 97% | 97% | 99 | 4 | 73 | 30 | 60 | 43 |
| 按下開始 | 73 | 69% | 71% | 70 | 3 | 50 | 23 | 44 | 29 |
| 進到遊戲 | 64 | 60% | 88% | 61 | 3 | 44 | 20 | 40 | 24 |
| 咬到第一口 | 23 | 22% | 36% | 21 | 2 | 14 | 9 | 13 | 10 |
| 一局結束 | 2 | 2% | 9% | 2 | 0 | 2 | 0 | 0 | 2 |

- 另外 8 次沒算進表：畫面斷掉或一直重試、一秒都沒玩到。手機 6 次在 25 秒內接連開頁、電腦 2 次相隔 1.5 秒，看起來是兩台裝置（推測）。算進去的話，「進到遊戲」是 56%。
- 再玩：只看到 1 次按重新開始，太少，算不出比例。重新開始會重新載入，所以「同一天再來」裡混著再玩、重新整理和真的回來。
- 有玩的 61 次：中位數 59 秒、平均 2.1 分；30 次滿一分鐘，14 次滿三分鐘。
- 平均時間（開頁後，只看 `dev=0`）：首頁 2.6 秒、按下 15 秒、進場 37 秒、第一口 136 秒。各步的人不同，相減只是粗估：按下到進場約 20 秒。
- 隔天以後回來的：還沒有，統計才剛上線。
- 電腦只有 4 次，不要拿來比。

## 對照公開數字

| 別人的定義 | 別人的數字 | 我們最接近的 | 能不能比 |
|---|---|---|---|
| Poki「轉進遊戲」：打開的人走到第一次可以玩 | 平均約 70%，送審建議 65% 以上 | 進到遊戲 60% | 大致可以；他們是平台上的訪客，本來就想玩遊戲 |
| CrazyGames「轉換」：造訪裡玩滿 1 分鐘的 | 前段班 80% 以上 | 28%（30／106） | 大致可以；那是前段班，不是一般 |
| Poki 平均遊玩時間 | 平均 6 分以上，建議 5 分以上；小量測試 3 分以上 | 2.1 分 | 小心：他們沒寫怎麼算，我們扣掉暫停和 30 秒沒動 |
| CrazyGames 單次平均遊玩時間 | 成功的常到 10 分以上 | 2.1 分 | 同上 |
| CrazyGames 次日回訪：新玩家剛好隔一天回來 | 強的 10～15% | 還沒有 | 有 #859 的代號才能照同樣定義算 |
| GameAnalytics 手機 App 次日回訪 | 中位數約 22%，前 25% 約 30% | 還沒有 | **不要比**：裝好的 App，不是開網頁 |
| GameAnalytics 手機 App 單次時長 | 中位數 3.1～3.5 分 | | **不要比**：同上，算法也不同 |
| CrazyGames 載入 | 10 秒內 | 首頁 2.6 秒；到能玩 37 秒（含停在首頁的時間） | 看「能玩」那個 |

來源（2026-12-29 查）：[Poki 測試怎麼進行](https://developers.poki.com/guide/how-testing-works)、[Poki 怎麼看結果](https://developers.poki.com/guide/reading-results)、[CrazyGames Basic Launch](https://docs.crazygames.com/resources/basic-launch-metrics/)、[GameAnalytics 2026 報告](https://www.gameanalytics.com/reports/2026-mobile-pc-gaming-benchmarks)。

## 目標（自訂，滿 500 次造訪再檢討）

| 指標 | 現在 | 目標 |
|---|---|---|
| 首頁 → 按下開始 | 71% | 85% |
| 造訪 → 進到遊戲 | 60% | 70% |
| 進到遊戲 → 第一口 | 36% | 60% |
| 造訪裡玩滿 1 分鐘 | 28% | 45% |
| 有玩的人平均 | 2.1 分 | 5 分 |
| 按下 → 進場，中位數 | 約 20 秒（粗估） | 10 秒 |
| 新玩家次日回訪 | 還沒有 | 10% |

## 前三個該改的事（照預期效果排）

1. **進場後咬不到第一口（#860）**：64 次進場有 41 次沒咬到人就走，流失最多。平均要開頁後兩分多鐘才咬到，一半的人玩不到一分鐘。為什麼咬不到還不知道：看不懂、找不到人、或太卡（現在開始記每秒張數，可以分）。
2. **停在首頁沒按（#871）**：103 次有 30 次。Threads 點進來的 32%、直接打開的 23%，差距可能是巧合。
3. **按了之後等太久（#874）**：73 次有 9 次沒等到進場。

畫面斷掉（#786）這次多半是少數裝置反覆重試，先看新的「原因」欄再決定要不要往前排。

## 補上的數據

原本只有每天的加總和「最後一步」，所以算不出中位數，也不能分手機、來源看每一步。現在加一張表 `pm_path`，一次造訪一列，對得到 `pm_visit`（`game`、`id`）。時間都是開頁後幾毫秒，沒走到就是空的：

| 欄 | 意思 |
|---|---|
| `home` `press` `enter` `bite` `over` `broken` `again` | 第一次走到：首頁、按下開始、進到遊戲、第一口、一局結束、畫面斷掉、按重新開始 |
| `gone` | 還在載入、或按了還沒進場時，關掉或切走的時間。首頁停留是每天加總的 `stay`（#871，查詢在 stats.md） |
| `part_engine` `part_textures` `part_models` | 引擎程式下載完、貼圖等必要素材好、人物模型好（#874） |
| `part_shaders` | 引擎就緒，第一批著色器編好 |
| `part_stand` `part_street` | 按下後：人站到街上、周圍房子蓋好 |
| `why` | 斷掉的種類：`start` 起不來、`repeat` 連續失敗多次所以先問、`lost` 玩到一半顯卡被收走 |
| `fps` | 進場 5 秒後，15 秒內的平均每秒張數（完整讀數）；沒玩滿 20 秒就沒有 |
| `ver` | 送出每秒張數的那個頁面的版本（commit 前 7 碼）；舊頁面是空的（#902） |
| `fps_part` `fps_part_secs` | 沒量滿就離開（關掉或切走）：進場 5 秒後到當時的平均，和涵蓋的整秒數（1～14） |
| `fps_warm` `fps_warm_secs` | 量不到 1 秒就離開：開頭那幾秒的平均，和涵蓋的整秒數（1～5）；開頭本來就慢，不和上面兩種比 |

- 不含個資：只有這次開頁的亂數代號和時間。`?nostats=1` 一樣完全不送。
- 寫入額度：每走到一步多寫 1 列（最多 7 列），一般造訪 3～4 列；完整的每秒張數搭下一次送出的便車；沒量滿就離開的多送一次、多寫幾列。「開始載入」不寫。等待時切走多寫 2～3 列。
- 2026-12-29 20:54（台北）上線，之前的造訪沒有這張表的資料，不回補；那一刻前後幾分鐘的造訪可能缺幾格。
- 按「重新開始」後會跳過首頁直接進場：`home` 是空的，`press` 有值。算「首頁 → 按下」只看 `home` 有值的（上面「現況」那張表當時分不出來，照走到後面就算走過首頁）。
- 還缺：分得出幾個人和真正的次日回訪（#859）、卡在哪裡走掉（走多遠、看到幾個活人），等第 1 項改完還是低再加。

## 查詢

「進場 → 第一口」要分模式（打殭屍咬不到人，`pm_path` 的「進場」連放鬆模式也算）：第一口改看 `bite-infect` ÷ `in-infect`。第一口之前卡在哪一步看 [stats.md](stats.md) 的「第一口之前」（#1295）。下面 `pm_path` 的漏斗仍是全部模式合在一起，各模式的進場、第一口、滿一分鐘看 [stats.md](stats.md) 的「哪一個模式」一節（#968）。

**自動開頁（#1579）**：2026-12-31 起到修好上線那天，`pm_event` 加總不可信；查 `pm_visit`、`pm_path` 時照 [stats.md](stats.md) 開頭的條件濾掉。

每次分析也看按鈕：每顆有多少造訪按過（%），查詢和名稱在 [stats.md](stats.md) 的「按鈕」一節（#909）。幾乎沒人按、或該按卻沒按的，寫進紀錄。

Cloudflare 後台 → D1 → `tin-board` → Console。

漏斗，分手機／電腦（把 `v.mob` 換成 `v.ref` 看來源、`v.ret` 看新舊）：

```sql
SELECT v.mob 分組, count(*) 造訪, count(p.home) 首頁, count(p.press) 按下, count(p.enter) 進場, count(p.bite) 第一口,
  count(p.over) 結束, count(p.again) 再玩, count(p.broken) 斷掉, sum(v.act>=60) 滿一分鐘
FROM pm_visit v LEFT JOIN pm_path p ON p.game=v.game AND p.id=v.id
WHERE v.game='tiecuo' AND v.dev=0 AND v.day>='2026-12-30' GROUP BY 1 ORDER BY 2 DESC;
```

每一段花幾秒（中位數、75 百分位）：

```sql
WITH s AS (
  SELECT '1 開頁→首頁' 段, p.home ms, v.dev, v.day FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo'
  UNION ALL SELECT '2 首頁→按下', p.press-p.home, v.dev, v.day FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo'
  UNION ALL SELECT '3 按下→進場', p.enter-p.press, v.dev, v.day FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo'
  UNION ALL SELECT '4 進場→第一口', p.bite-p.enter, v.dev, v.day FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo'
), r AS (SELECT 段, ms, row_number() OVER (PARTITION BY 段 ORDER BY ms) i, count(*) OVER (PARTITION BY 段) c FROM s WHERE ms>=0 AND dev=0)
SELECT 段, max(c) 次數, round(max(CASE WHEN i=(c+1)/2 THEN ms END)/1000.0,1) 中位數秒, round(max(CASE WHEN i=(c*3+3)/4 THEN ms END)/1000.0,1) 七五百分位秒
FROM r GROUP BY 段 ORDER BY 段;
```

進場在等什麼（#874；都是開頁後的秒數中位數，同一批造訪比哪一項最晚好；加總版在 `pm_event` 的 `name='part'`）：

```sql
WITH s AS (
  SELECT j.key 項, j.value ms, v.mob FROM pm_path p JOIN pm_visit v USING(game,id), json_each(json_object(
    '1 引擎',p.part_engine,'2 貼圖',p.part_textures,'3 人物模型',p.part_models,'4 著色器',p.part_shaders,'5 按下',p.press,'6 站到街上',p.part_stand,'7 房子蓋好',p.part_street)) j
  WHERE game='tiecuo' AND v.dev=0 AND p.part_street IS NOT NULL
), r AS (SELECT 項, mob, ms, row_number() OVER (PARTITION BY 項,mob ORDER BY ms) i, count(*) OVER (PARTITION BY 項,mob) c FROM s WHERE ms IS NOT NULL)
SELECT mob, 項, max(c) 次數, round(max(CASE WHEN i=(c+1)/2 THEN ms END)/1000.0,1) 中位數秒 FROM r GROUP BY mob, 項 ORDER BY mob, 項;
```

載入時間分布（開頁到首頁出現；換成 `p.enter-p.press` 就是等進場的分布）：

```sql
SELECT CASE WHEN p.home<2000 THEN '1 不到 2 秒' WHEN p.home<4000 THEN '2 2～4 秒' WHEN p.home<8000 THEN '3 4～8 秒' WHEN p.home<15000 THEN '4 8～15 秒'
    WHEN p.home<30000 THEN '5 15～30 秒' ELSE '6 30 秒以上' END 多久, sum(v.mob=1) 手機, sum(v.mob=0) 電腦
FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo' AND v.dev=0 AND p.home IS NOT NULL GROUP BY 1 ORDER BY 1;
```

等不到就走的人（切走以後沒再進場），走之前等了多久：

```sql
SELECT CASE WHEN p.press IS NULL THEN '載入中' ELSE '按下後等進場' END 在等什麼, CASE WHEN p.gone-coalesce(p.press,0)<2000 THEN '1 不到 2 秒' WHEN p.gone-coalesce(p.press,0)<4000 THEN '2 2～4 秒' WHEN p.gone-coalesce(p.press,0)<8000 THEN '3 4～8 秒' WHEN p.gone-coalesce(p.press,0)<15000 THEN '4 8～15 秒'
    WHEN p.gone-coalesce(p.press,0)<30000 THEN '5 15～30 秒' ELSE '6 30 秒以上' END 等了多久, count(*) 造訪
FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo' AND v.dev=0 AND p.gone IS NOT NULL AND p.enter IS NULL AND p.broken IS NULL
  AND (p.press IS NOT NULL OR p.home IS NULL) GROUP BY 1,2 ORDER BY 1,2;
```

畫面斷掉發生在哪一步、哪一種：

```sql
SELECT p.why 種類, CASE WHEN p.bite<p.broken THEN '第一口之後' WHEN p.enter<p.broken THEN '進場後' WHEN p.press<p.broken THEN '等進場'
    WHEN p.home<p.broken THEN '首頁' ELSE '首頁之前' END 在哪一步, sum(v.mob=1) 手機, sum(v.mob=0) 電腦, round(avg(p.broken)/1000,1) 平均秒
FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo' AND v.dev=0 AND p.broken IS NOT NULL GROUP BY 1,2 ORDER BY 3 DESC;
```

太卡的人是不是比較快走（手機預設鎖 30，#843，所以 30 就是滿的；跑得動 60 的會更高，#1006、#1026）：

```sql
SELECT CASE WHEN p.fps<15 THEN '1 不到 15' WHEN p.fps<25 THEN '2 15～24' ELSE '3 25 以上' END 每秒張數, count(*) 造訪, count(p.bite) 第一口, round(avg(v.act)/60.0,1) 平均分鐘
FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo' AND v.dev=0 AND p.fps IS NOT NULL GROUP BY 1 ORDER BY 1;
```

每個版本的每秒張數，分手機／電腦（只算完整讀數）：

```sql
WITH r AS (SELECT p.ver, v.mob, p.fps, v.t0, row_number() OVER (PARTITION BY p.ver, v.mob ORDER BY p.fps) i, count(*) OVER (PARTITION BY p.ver, v.mob) c
  FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo' AND v.dev=0 AND p.fps IS NOT NULL)
SELECT coalesce(ver,'舊頁面') 版本, mob 手機, max(c) 次數, max(CASE WHEN i=(c+1)/2 THEN fps END) 中位數, round(avg(fps),1) 平均
FROM r GROUP BY ver, mob ORDER BY min(t0) DESC, mob;
```

每個版本沒量滿就走的人（部分讀數；之後有回來量滿的不算，和完整的分開看）：

```sql
SELECT coalesce(p.ver,'沒版本') 版本, v.mob 手機,
  CASE WHEN p.fps_part IS NULL THEN '1 開頭就走' ELSE '2 量到一半' END 哪一種, count(*) 造訪,
  round(avg(coalesce(p.fps_part,p.fps_warm)),1) 平均張數, round(avg(coalesce(p.fps_part_secs,p.fps_warm_secs)),1) 平均涵蓋秒
FROM pm_path p JOIN pm_visit v USING(game,id) WHERE game='tiecuo' AND v.dev=0 AND p.fps IS NULL AND coalesce(p.fps_part,p.fps_warm) IS NOT NULL
GROUP BY 1,2,3 ORDER BY max(v.t0) DESC, 2, 3;
```
