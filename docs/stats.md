# 匿名統計（#839）

遊戲送到 `/api/ev`（`functions/api/ev.js`，算法是 partmoor 的 `server/stats.js`），存在排行榜用的那個 D1（綁定 `BOARD`）的 `pm_visit`、`pm_event`、`pm_last` 三張表。不需要金鑰：Cloudflare 後台 → D1 → 那個資料庫 → Console，貼下面的查詢。

- 一次造訪 = 開一次頁面；按「重新開始」會重新載入，算新的一次。新訪客看 `ret=0`。
- 幾個人看 `u`：每台裝置第一次開時產生的亂數代號（存在瀏覽器裡，不含個資、不看 IP、不做指紋）。換瀏覽器、清資料、無痕視窗都算另一台；存不了代號和加欄之前的造訪是 `NULL`，只算造訪、不算人。
- `dev=0` 是玩家；`dev=1` 是開發和自動測試（不是 tiecuo.pages.dev 或 tin.jovenven.com、自動操作的瀏覽器、報上名字的爬蟲、網址有 `?debug`）。爬蟲名單在 `src/app/playStats.ts`，只在瀏覽器裡比對，不送出也不存。
- **2026-12-31 起到 #1579 上線那天的 `pm_event` 加總不可信**：自動開頁被算成玩家，混進加總就拆不開。`pm_visit`、`pm_path` 可以事後濾掉，查詢時加（推論，可能誤傷少數外國玩家，只用來看舊資料；查 `pm_visit` 以外的表要先 join）：`AND NOT (lang NOT LIKE 'zh%' AND cc IN ('US','PL','NO') AND act=0)`。
- `act` 是實際遊玩秒數：人在遊戲裡、沒暫停、30 秒內有操作。
- 2026-12-29 上線後的第一段時間，tin.jovenven.com 來的玩家誤標成 `dev=1`，那天的 `dev=0` 偏少。
- 每次造訪走到各步的時間、斷掉的種類、每秒張數（含版本、沒量滿就離開的部分讀數，#902）在 `pm_path`（`functions/_lib/visit-path.js`，#872）；漏斗、目標和查詢看 [funnel.md](funnel.md)。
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

「畫面斷掉」的原因（#786）：標籤是「哪一種 繪圖方式 瀏覽器 短原因」。`start` 起不來、`lost-load` 進場前顯卡被收走、`lost-play` 玩到一半、`lost-away` 在背景時；`webgpu`／`webgl`／`none`（還沒拿到）；`app` 是別的 app 裡開的網頁（看 user agent，只是粗分）。`recovered` 是同一分頁失敗後又進到遊戲。

```sql
SELECT name, label 種類, dev, sum(n) 次數 FROM pm_event WHERE game='tiecuo' AND name IN ('fail','recovered') GROUP BY 1,2,3 ORDER BY 3,4 DESC;
```

2026-12-29 的舊資料裡，電腦那幾筆斷掉（en-US、無來源、零操作、幾秒內、接在部署後）推測是自動化檢查被算成玩家，看百分比時分開看。

每一步有多少次造訪走到過，`平均秒` 是開頁後多久走到：

```sql
SELECT label 步驟, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='step' GROUP BY label;
```

其中 `mopup` 不是步驟，是時間長度：當殭屍收尾（同伴停手到全島感染）花多久，只記預設設定的局；上面查詢的 `平均秒` 就是平均收尾秒數。

首頁沒按開始就離開或切走的人，停了多久（#871；一次造訪只記第一次，之後又回來按開始的也算在內；首頁出現前就走的看上面的步驟）：

```sql
SELECT label 停留, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='stay' GROUP BY label;
```

## 直拿還是橫拿（#928）

手機在首頁出現時記 `home-portrait`／`home-landscape`，同一次造訪按了開始再記 `press-portrait`／`press-landscape`（按首頁那時的拿法算；借用 `btn` 事件，一次造訪各一次）。只送直／橫，電腦不記；「重新開始」跳過首頁，不算。看的是網頁本身的方向：鎖直向但橫著拿的人會算成直拿。

```sql
SELECT CASE WHEN label LIKE '%portrait' THEN '直拿' ELSE '橫拿' END 拿法,
  sum(CASE WHEN label LIKE 'home-%' THEN n ELSE 0 END) 首頁, sum(CASE WHEN label LIKE 'press-%' THEN n ELSE 0 END) 按下,
  round(100.0-100.0*sum(CASE WHEN label LIKE 'press-%' THEN n ELSE 0 END)/nullif(sum(CASE WHEN label LIKE 'home-%' THEN n ELSE 0 END),0),1) 首頁離開百分比
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='btn' AND day>='2026-12-31'
  AND label IN ('home-portrait','home-landscape','press-portrait','press-landscape') GROUP BY 1;
```

## 哪一個模式（#968）

進到遊戲時記 `in-infect`（當殭屍）、`in-survival`（打殭屍）、`in-duel`（雙人），玩滿一分鐘（在玩的秒數）再記 `minute-…`，當殭屍咬到第一口記 `bite-infect`。借用 `btn` 事件，一次造訪各一次。「進場 → 第一口」只看當殭屍：`bite-infect` ÷ `in-infect`。合併上線的隔天起才完整，舊資料不回補（改 `'2026-12-31'`）。

```sql
SELECT substr(label, instr(label,'-')+1) 模式,
  sum(CASE WHEN label LIKE 'in-%' THEN n ELSE 0 END) 進場, sum(CASE WHEN label LIKE 'minute-%' THEN n ELSE 0 END) 滿一分鐘,
  sum(CASE WHEN label='bite-infect' THEN n END) 第一口
FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='btn' AND day>='2026-12-31'
  AND (label LIKE 'in-%' OR label LIKE 'minute-%' OR label='bite-infect') GROUP BY 1;
```

## 第一口之前走到哪一步（#1295）

當殭屍（不含放鬆、浮潛、打殭屍、雙人），這次造訪第一口之前走到的步，借用 `btn` 事件，一次造訪各一次：`first-coach` 引導第一步出現、`first-nocoach` 引導沒出現（不是新玩家或以前略過）、`first-walk` 走了 2 公尺、`first-near` 有人在咬得到的地方（「咬」有用了）、`first-miss` 按了咬但沒中、`first-refill` 一直沒咬到（`Tuning.firstBite` 的時限）、補了一個人。這次略過引導看 `coach-skip`。分母是 `in-infect`，合併上線的隔天起改日期：

```sql
WITH e AS (SELECT label, sum(n) n FROM pm_event WHERE game='tiecuo' AND dev=0 AND name='btn' AND day>='2027-01-03' GROUP BY label)
SELECT label 步, n 造訪, round(100.0*n/(SELECT n FROM e WHERE label='in-infect'),1) 佔當殭屍進場
FROM e WHERE label LIKE 'first-%' OR label IN ('coach-skip','bite-infect','in-infect') ORDER BY n DESC;
```

## 按鈕：每顆有多少造訪按過（#909）

按鈕和它的快捷鍵送 `btn` 事件，只有名稱（名單在 `src/app/playStats.ts` 的 `Buttons`，`ev.js` 不收名單外的），不記座標、輸入的字、存檔或店名地名。**同一次造訪同一顆只送一次**，所以 `n` 就是「按過的造訪數」，不是按了幾下。加按鈕：寫 `data-stat='名稱'`（按住型或快捷鍵呼叫 `pressed('名稱')`），名稱加進名單。

「按過的造訪 %」，只算真人（`dev=0`，開發、`?debug`、自動操作的瀏覽器都不算）。`佔造訪` 的分母是全部造訪；遊戲裡的按鈕看 `佔進場`（分母是進到遊戲的造訪）。日期從這功能上線的隔天起（改 `'2026-12-31'`）：

```sql
WITH d AS (SELECT '2026-12-31' AS since),
v AS (SELECT count(*) n FROM pm_visit, d WHERE game='tiecuo' AND dev=0 AND day>=since),
i AS (SELECT sum(n) n FROM pm_event, d WHERE game='tiecuo' AND dev=0 AND name='step' AND label='in' AND day>=since)
SELECT label 按鈕, round(100.0*sum(e.n)/(SELECT n FROM v),1) 佔造訪, round(100.0*sum(e.n)/(SELECT n FROM i),1) 佔進場
FROM pm_event e, d WHERE e.game='tiecuo' AND e.dev=0 AND e.name='btn' AND e.day>=d.since GROUP BY label ORDER BY 2 DESC;
```

名單裡沒出現在結果的就是 0%。名稱大多照字面（`home-infect` 首頁「當殭屍」、`infect-again`「再玩一次」、`phone-gas` 油門）。要注意的：

- `view` 換視角（按鈕或 V）、`crouch` 蹲（按鈕或 C）、`minimap` 小地圖／全島地圖（手機的地圖鈕、`.`、M）、`map-big` 大地圖（點小地圖、`,`）、`map-close` 關大地圖、`map-zoom` 放大縮小、`map-home` 回到我、`map-google` 在 Google 地圖開啟（大地圖、設定）、`frame-meter` 幀率（選單或 P）、`copy-perf`（選單或 O）、`flight-mode` 小黃人／回飛行。
- `menu-resume`、`menu-more`、`menu-github`、`menu-support`：齒輪打開的遊戲中選單（partmoor `menu`，partmoor#141）的「繼續」、「更多」、底部兩顆。畫質分段按鈕算 `setting-quality`。
- `act-X` 是右下角那排動作鈕裡鍵盤 X 的那顆，做什麼看當下（`act-fire` 是左鍵那顆；`act-T` 是舌頭或開關電台）。
- `photo-open` 拍照、`photo-shot` 按快門、`photo-share` 分享、`photo-save` 下載（放鬆模式，#1405，[photo.md](photo.md)）、`selfie-open` 開了自拍鏡頭、`selfie-shot` 自拍按快門、`selfie-share` 分享自拍：只有次數，照片本身不離開裝置。
- 不算：走路和開車方向的鍵（WASD、空白、Q）、滑桿、拖曳、點地圖、版權出處的文字連結、`?dev`／`?debug` 才有的工具。

## 停在載入（#967）

`fail` 裡 `stall` 開頭的：開始載入 15 秒首頁還沒出現。`parts` 在等 partmoor、`app` 在等遊戲程式、`page` 程式到了但首頁沒畫出來；`app`／`web` 是不是別的 App 內建瀏覽器。主程式檔本身沒到的記不到。

```sql
SELECT day, label, dev, sum(n) 次數 FROM pm_event WHERE game='tiecuo' AND name='fail' AND label LIKE 'stall%' GROUP BY 1,2,3 ORDER BY 1 DESC;
```
