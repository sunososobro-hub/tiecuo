# 猜地點（#1100）

**暫時下架（01-01）**：首頁不放入口，之後再開發。程式、資料、排行榜都留著，直達網址 `?guess` 照樣進得去。

**重新打開**：`src/resources/config.json` 的 `guess.entry` 改成 `true`，只改這一行。首頁「放鬆模式」裡就會出現「看點猜點」和它的「排行榜」（#1284）。下架前後：[圖](shots/1100-entry-off.jpg)。

- 規則、命中率、出生點挑法：`src/lib/game/guess.ts`；鄉鎮界線和地名：`taiwanMap.ts`。
- `src/app/systems/GuessSystem.ts` 只負責叫起來；玩的部分都在 `src/app/world/guess/`，是另外一塊下載（`loadGuess.ts`），開始頁出現才抓。不要從別的檔直接 import 裡面的東西，不然又會回到第一次下載。
- 界線資料 `src/resources/taiwanTowns.json`（來源和授權在旁邊的 `.LICENSE.md`）照原檔複製到 `build/guess/`，用 `fetch` 抓。不要 `import`：會變成程式，`codeKB` 多 143 KB。
- 不洩漏答案：`html.is-guess` 之下遊戲其他介面全部不顯示，網址不寫座標，鍵盤只留（可走動時的）走路鍵。
  畫面物件在送出前拿不到正確位置。新的介面掛在 `<body>` 上不用另外處理。
- 出生：先到鄉鎮附近的岸上，再從附近道路抽一段（不含橋；隧道本來就不在道路資料裡），離任何車 7 公尺以上；不行就換一段，再不行換一個鄉鎮。
- 換題：一站到新地方就叫 `TileSystem.forgetFar()` 丟掉搆不著的圖磚。沒有它，電腦會把前幾題的圖磚留到湊滿 150 塊。
- 排行榜：`tiecuo-guess`，規則在 `functions/api/board.js`（0～1000 的整數、至少要過五題看的時間），跟殭屍榜同一張資料表、不同榜名。檢查：`node tools/board-server.mjs`。
- 自己跑一局看圖：`tools/guess.play.js`（用法在檔案開頭）。

## 還沒量
真手機：直橫操作、記憶體、每題載入秒數。
