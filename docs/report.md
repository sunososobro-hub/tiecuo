# 回報問題（#826）

玩家在斷線畫面或「設定 → 回報問題」按一下才送，拿到 6 碼編號。沒有按就什麼都不傳。

- 能存什麼：`src/lib/report/reportFields.ts`（頁面和伺服器用同一份；多的欄位丟掉，網址參數、座標、信箱、長數字清掉）。
  玩家自己打的那一句清不掉人名，所以按鈕旁寫了別寫個資。
- 伺服器：`functions/api/report.js`，規則是 partmoor 的 `server/report`。D1 `tin-board`（綁定 `BOARD`，只有正式站有）的 `pm_report` 表。
  沒有讀取網址、不存 IP（只在記憶體裡數次數）。
- 上限：每台瀏覽器一天 5 次；同一位址 10 分鐘 5 次；全站一天 200 件、最多留 2000 件；一件 8 KB。
- 60 天後刪：伺服器沒有定時器，有新回報進來或跑下面的腳本時刪。

## 看回報

```sh
npx wrangler login          # 一次
node tools/reports.mjs      # 同樣的問題算一筆：件數、最早最晚、各晶片幾件、最近 10 件
```

刪一件：`npx wrangler d1 execute tin-board --remote --command "DELETE FROM pm_report WHERE code='編號'"`

## 測

`npm test`（`reportFields.test.ts` 會一起跑 `tools/report-server.mjs`，要 Node 22 以上）。
