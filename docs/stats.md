# 匿名統計（#839）

遊戲送到 `/api/ev`（`functions/api/ev.js`，算法是 partmoor 的 `server/stats.js`），存在排行榜用的那個 D1（綁定 `BOARD`）的 `pm_visit`、`pm_event`、`pm_last` 三張表。不需要金鑰：Cloudflare 後台 → D1 → 那個資料庫 → Console，貼下面的查詢。

- 一次造訪 = 開一次頁面；按「重新開始」會重新載入，算新的一次。新訪客看 `ret=0`。
- 幾個人看 `u`：每台裝置第一次開時產生的亂數代號（存在瀏覽器裡，不含個資、不看 IP、不做指紋）。換瀏覽器、清資料、無痕視窗都算另一台；存不了代號和加欄之前的造訪是 `NULL`，只算造訪、不算人。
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

幾個人、每人幾次、回訪幾人、每人遊玩時間（最近 14 天；`回訪人數` 是隔天以後又回來的人，時間只算有玩的人）：

```sql
WITH d AS (SELECT u, count(*) n, max(ret>=2) back, sum(act) a FROM pm_visit
  WHERE game='tiecuo' AND dev=0 AND u IS NOT NULL AND day>=date('now','-13 days') GROUP BY u),
r AS (SELECT a, row_number() OVER (ORDER BY a) i, count(*) OVER () c FROM d WHERE a>0)
SELECT count(*) 人數, round(avg(n),2) 每人次數, sum(n>1) 來過兩次以上, sum(back) 回訪人數,
  round(avg(CASE WHEN a>0 THEN a END)/60.0,1) 每人平均分鐘,
  round((SELECT avg(a) FROM r WHERE i IN ((c+1)/2,(c+2)/2))/60.0,1) 每人中位數分鐘
FROM d;
```

每人幾次的分布：

```sql
SELECT CASE WHEN n=1 THEN '1' WHEN n=2 THEN '2' WHEN n<=5 THEN '3-5' ELSE '6+' END 次數, count(*) 人數
FROM (SELECT count(*) n FROM pm_visit WHERE game='tiecuo' AND dev=0 AND u IS NOT NULL GROUP BY u) GROUP BY 1 ORDER BY min(n);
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

每一步有多少次造訪走到過，`平均秒` 是開頁後多久走到：

```sql
SELECT label 步驟, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='step' GROUP BY label;
```
