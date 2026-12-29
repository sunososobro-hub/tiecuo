# 匿名統計（#839）

遊戲送到 `/api/ev`（`functions/api/ev.js`，算法是 partmoor 的 `server/stats.js`），存在排行榜用的那個 D1（綁定 `BOARD`）的 `pm_visit`、`pm_event`、`pm_last` 三張表。不需要金鑰：Cloudflare 後台 → D1 → 那個資料庫 → Console，貼下面的查詢。

- 一次造訪 = 開一次頁面；按「重新開始」會重新載入，算新的一次。新訪客看 `ret=0`。
- `dev=0` 是玩家；`dev=1` 是開發和自動測試（不是 tiecuo.pages.dev 或 tin.jovenven.com、自動操作的瀏覽器、網址有 `?debug`）。
- `act` 是實際遊玩秒數：人在遊戲裡、沒暫停、30 秒內有操作。
- 2026-12-29 上線後的第一段時間，tin.jovenven.com 來的玩家誤標成 `dev=1`，那天的 `dev=0` 偏少。
- `day` 是 UTC 日期。`?nostats=1` 的裝置完全不送（`?nostats=0` 恢復）。

每天的造訪、手機、新訪客、實際遊玩分鐘：

```sql
SELECT day, count(*) 造訪, sum(mob=1) 手機, sum(mob=0) 電腦, sum(ret=0) 新訪客, sum(ret>0) 回訪,
  round(sum(act)/60.0,1) 遊玩分鐘, round(avg(CASE WHEN act>0 THEN act END)/60.0,1) 有玩的人平均分鐘
FROM pm_visit WHERE game='tiecuo' AND dev=0 GROUP BY day ORDER BY day DESC LIMIT 30;
```

來源網站：

```sql
SELECT coalesce(nullif(ref,''),'直接打開') 來源, count(*) 造訪
FROM pm_visit WHERE game='tiecuo' AND dev=0 GROUP BY 1 ORDER BY 2 DESC LIMIT 20;
```

在哪一步離開（每次造訪最後走到的那一步）：

```sql
SELECT CASE l.step WHEN 'load' THEN '1 開始載入' WHEN 'home' THEN '2 首頁出現' WHEN 'press' THEN '3 按下開局'
  WHEN 'in' THEN '4 進到遊戲' WHEN 'bite' THEN '5 咬到第一個人' WHEN 'end' THEN '6 一局結束'
  WHEN 'broken' THEN '畫面斷掉' WHEN 'again' THEN '按重新開始' END 最後一步, sum(v.mob=1) 手機, sum(v.mob=0) 電腦, count(*) 全部
FROM pm_last l JOIN pm_visit v ON v.game=l.game AND v.id=l.id
WHERE l.game='tiecuo' AND v.dev=0 GROUP BY 1 ORDER BY 1;
```

「畫面斷掉」不等於玩到一半斷掉：進場前起不來也算（手機自動改省電模式重載的那次也算一次）。分哪一種（#786；這版之前的沒有）：

```sql
SELECT label 種類, dev, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='tiecuo' AND name='step' AND (label LIKE 'lost-%' OR label LIKE 'fail-%') GROUP BY 1,2 ORDER BY 2,3 DESC;
```

`lost-play` 玩到一半繪圖裝置沒了、`lost-load` 進場前沒了、`lost-away` 頁面在背景時沒了；`fail-gpu` 拿不到繪圖功能、`fail-slow` 等太久起不來、`fail-other` 其他（看錯誤訊息裡的字分的，只是粗分）。只有 `broken`、沒有這些的：舊版，或「連續幾次都沒能進到遊戲」那一頁。

每一步有多少次造訪走到過，`平均秒` 是開頁後多久走到：

```sql
SELECT label 步驟, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='step' GROUP BY label;
```

首頁沒按開始就離開或切走的人，停了多久（#871；一次造訪只記第一次，之後又回來按開始的也算在內；首頁出現前就走的看上面的步驟）：

```sql
SELECT label 停留, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='stay' GROUP BY label;
```
