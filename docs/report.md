# 回報問題（#826）

玩家在斷線畫面或「設定 → 回報問題」按一下才送，拿到 6 碼編號。沒有按就什麼都不傳。

- 能存什麼：`src/lib/report/reportFields.ts`（頁面和伺服器用同一份；多的欄位丟掉，網址參數、座標、信箱、長數字清掉）。
  玩家自己打的那一句清不掉人名，所以按鈕旁寫了別寫個資。
- 伺服器：`functions/api/report.js`，規則是 partmoor 的 `server/report`。D1 `tin-board`（綁定 `BOARD`，只有正式站有）的 `pm_report` 表。
  沒有讀取網址、不存 IP（只在記憶體裡數次數）。
- 上限：每台瀏覽器一天 10 次；同一位址 10 分鐘 5 次；全站一天 200 件、最多留 2000 件；一件文字 8 KB、截圖 150 KB。
- 四個接口（排行榜、統計、回報、天氣）前面另有 partmoor 的 `guard`（partmoor `docs/quota.md`），全站一天：`board` 5000 次、`ev` 8000 次、
  `report` 1000 次、`weather` 5000 次（UTC 換日）；超過回 429。排行榜滿了遊戲照玩，只是沒有排行榜（`online`）。
- 60 天後刪：伺服器沒有定時器，有新回報進來或跑下面的腳本時刪。

## 截圖回報

遊戲中右上角齒輪打開的選單，「更多」裡的「截圖回報」（送出結果顯示在圓鈕左邊；當殭屍在畫面下方中間）：按一下送當下的遊戲畫面（只有畫布，沒有按鈕和面板）和同一份紀錄。畫面縮到最長邊 960 的 JPEG、
150 KB 以內；最多留 500 張。遊戲不讀手機位置。同一天每台瀏覽器連文字回報共 10 次。

取圖：`node tools/reports.mjs shot 編號 [資料夾]`（預設系統暫存區，不准放進本庫）。

## 看回報

```sh
npx wrangler login          # 一次
node tools/reports.mjs      # 同樣的問題算一筆：件數、最早最晚、各晶片幾件、最近 10 件
```

刪一件：`npx wrangler d1 execute tin-board --remote --command "DELETE FROM pm_report WHERE code='編號'"`

## 測

`npm test`（`reportFields.test.ts` 會一起跑 `tools/report-server.mjs`，要 Node 22 以上）。
