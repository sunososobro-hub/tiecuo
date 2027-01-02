# 效能和記憶體

上線前只擋兩樣：手機記憶體超過上限、一張 PR 讓下載一次大很多。其他變慢、變重每天看一次，不擋上線（定案 2027-01-02，#1466；流程在 `docs/dev-line.md`）。

| 什麼時候 | 量什麼 | 工具 |
|---|---|---|
| PR，改到模型、貼圖、3D 程式 | 線上模型的記憶體總量，最多 400 MB | `ONLY=online node tools/perfgate.mjs` |
| PR，改到遊戲 | 下載大小：這張自己比 `main` 多超過一成才紅。比 `tools/perfgate-base.json` 的 `download` 多不到一成直接過，超過才打包 `main` 來比 | `tools/sizegate.mjs` |
| 每天 | 正式站跟前一天比 | `tools/promotegate.mjs`（`daily.yml`） |
| partmoor 換版（那邊的 `perf` 工作） | 固定場景，新版跟線上那版比 | `tools/perfgate.mjs` 全部 |

## 手機記憶體上限（#883）
貼圖＋幾何和緩衝＋離屏圖的總和（MB，`tools/memory-probe.js` 數的），超過就紅，沒有寬限。要改是改 `tools/perfgate-compare.js` 的 `MostMemory`，PR 寫原因。

- **線上模型 400**（`tools/memorygate-online.play.js`）：手機大小、WebGPU、畫質低、假地圖。16 種長相的活人各一個，固定在 8 個地點的鏡頭前站著，附近房子的家具一起載入（#1067）。同版差不到 1 MB；2027-01-01 是 342。
- 上限是「不准比現在多很多」，不是手機撐得住的數字。固定場景只是一個樣本，別的房子和車會載到別的東西。
- CI 直接讀 models.jovenven.com：沒下載到會再試，還是拿不到就紅（不然量到的是備份）。本機連不到就加 `MESHMOOR=<meshmoor 的 checkout>`。
- 素材庫的圖一律用 `openLibraryPicture`（`src/app/world/libraryPicture.ts`）開、`getBitmapTexture`（`src/app/three/bitmapTexture.ts`）傳：各開各的，同一張圖就在顯示卡上占兩份（#1082）。手機的寬度在 `device.ts` 的 `Limits`。
- 量不到：特定手機和驅動程式能用多少、真地圖、走遠換圖磚時漏的、主程式的記憶體（JS）。

## 真手機：看匿名統計（#883）
CI 量不到的手機斷線，靠每小時的漏斗追蹤（#873）看「畫面掛掉」的比例，手機（`mob=1`）和電腦分開。在 D1 查：

```sql
SELECT v.day, CASE v.mob WHEN 1 THEN '手機' WHEN 0 THEN '電腦' ELSE '不明' END 裝置, count(*) 造訪,
  sum(l.step='broken') 畫面掛掉, round(100.0*sum(l.step='broken')/count(*),1) 百分比
FROM pm_visit v JOIN pm_last l ON l.game=v.game AND l.id=v.id
WHERE v.game='tiecuo' AND v.dev=0 GROUP BY 1,2 ORDER BY 1 DESC,2 LIMIT 30;
```

- 算的是「最後停在畫面掛掉」的造訪，之後又按重新開始的不在內，所以是下限。
- 某裝置類型的比例比前幾天高、而且不只一兩次（次數太少寫「樣本不足」），就在 #873 那則紀錄寫出來，並在 #786 留言；附版本。

## 每天：正式站跟前一天比（#993）
同一台機器打包兩版，同時開著、輪流畫（舊、新、新、舊……），機器忽快忽慢兩邊一樣吃到。連兩次都變差才開單；同一項已有開著的單就留言在那張。

| 量什麼 | 怎麼量 | 差多少算差 |
|---|---|---|
| 一格的時間 | WebGPU 真的畫出來，由處理器代替顯示卡，等畫完才算 | 一成 |
| 一格裡程式自己花的時間 | 同一格，只算主程式 | 兩成 |
| 一格的繪製次數、三角形（含影子） | 線上模型：8 種活人、4 隻殭屍排在鏡頭前，電腦畫質「高」 | 一成 |
| 記憶體：貼圖、幾何、離屏圖 | 同一個畫面 | 一成（而且多 2 MB 以上） |
| 換掉的模型和貼圖 | 比兩版的 `config.json`，路徑不同的逐一抓線上檔：面數、貼圖攤開後的 MB、下載大小；旁邊的 `_mid`、`_far`、`_dead*` 一起算 | 一成 |
| 街上的人 | 遊戲實際要了哪些人物檔，加總同上 | 一成 |
| 換模型前後的畫面、遊戲畫面 | 同鏡頭、同光線各拍一張 | 消失、變黑、變糊、大小或明暗差很多；好不好看不判斷 |
| 進場秒數（#1053） | 手機大小、觸控、「當殭屍」：按下 → 人站在街上。輪流各量 5 次，取中位數 | 一成，而且多 0.5 秒以上 |

- **去哪看**：那次執行的摘要有對照表；下載 `against-yesterday-*` 有每個換掉的檔的新舊對照圖（左舊右新）、兩版的遊戲畫面、`result.json`。
- **手動跑**：Actions → daily → Run workflow。本機：兩邊都先 `npm run build`，`LIVE=<舊版的 checkout> node tools/promotegate.mjs <資料夾>`；連不到素材庫加 `MESHMOOR=<checkout>`，只跑一部分加 `ONLY=files`、`game` 或 `enter`。
- **抖動**（2026-12-30，同一版比同一版）：一格時間 −1%、貼圖記憶體 1.6%、進場 +4%。兩核的小機器進場單次能差到 ±25%，本機的結果別直接當真。
- `game` 寫「never got to next-ready」是那一版沒準備好，不是變差：頁面裡另外跑的 `requestAnimationFrame` 迴圈會讓它卡住。
- **量不到**：真顯卡和真手機的幀率、每天都慢一點點的累積、市區／室內／開車／晚上、走路換圖磚時的停頓、素材庫同一個路徑換了檔（兩版拿到同一個檔）。

## partmoor 換版用的固定場景（#744）
partmoor 改 `versions.json` 的 PR 在同一台機器、同一份遊戲上，先量線上那版、再量新版，任一項多超過一成算變差；變差就兩版再量一輪，兩輪都變差才紅。量之前先用新版真的開一次遊戲（`tools/smoke.mjs`），開不起來就紅，後面不量。遊戲自己變重不會擋到換版（2027-01-02）。手機記憶體上限 400 MB 照舊，超過就紅。
本機：`OUT=old.json node tools/perfgate.mjs` 記下舊的，再 `AGAINST=old.json node tools/perfgate.mjs`；兩次各用 `PARTMOOR=`、`PARTMOOR_SHA=` 指定版本。都不給就是跟 `tools/perfgate-base.json` 比。

- `ONLY=views`：街上、低空、高空三個視角和斜坡地面的繪製次數、三角形、著色器程式數，加下載大小。`ONLY=walk`：手機大小在同一塊地來回走 7 圈，看記憶體會不會一直漲（#786，超過一半的圈都多、總共多超過 2%）、有沒有超過內附備份的上限 265 MB，和卡頓次數（#901：當場編的繪圖程式、站著每格寫給顯示卡的量、進場後才貼的皮片）。`ONLY=online`：上面的線上模型。
- 看它變紅：`PERFGATE_EXTRA=500`（多畫）、`PERFGATE_LEAK=2`（每圈漏 2 MB）、`PERFGATE_HITCH=64`（每格多寫）。
