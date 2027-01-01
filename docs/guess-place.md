# 猜地點（#1100）

能從頭玩到尾，但首頁的入口還關著（`config.json` 的 `guess.entry` 是 `false`）。直達網址 `?guess` 開著關著都進得去。
`entry` 改成 `true` 之後，首頁先問「殭屍／猜地點（開發中）」；`?zombie` 跳過。

- 規則、命中率、出生點挑法：`src/lib/game/guess.ts`；進哪一頁：`guessEntry.ts`；鄉鎮界線和地名：`taiwanMap.ts`。
- 換地方、倒數、判定：`src/app/systems/GuessSystem.ts`；畫面和台灣地圖：`src/app/world/guess/`。
- 界線資料 `src/resources/taiwanTowns.json`（來源和授權在旁邊的 `.LICENSE.md`），進這個模式才下載。
- 不洩漏答案：`html.is-guess` 之下遊戲其他介面全部不顯示，網址不寫座標，鍵盤只留（可走動時的）走路鍵。
  畫面物件在送出前拿不到正確位置。新的介面掛在 `<body>` 上不用另外處理。

## 還沒做
1. 排行榜：榜名 `tiecuo-guess`。`functions/api/board.js` 要加這一項，改 `functions/` 要擁有者放行；之後才做榜的畫面。
2. 用有房子和地形的真畫面看 30 個出生點（雲端工人連不到素材庫和高程，只看得到道路、車和備用模型）。
3. 手機實機：直橫、記憶體、每題載入秒數。
4. 以上做完再把 `guess.entry` 打開。
