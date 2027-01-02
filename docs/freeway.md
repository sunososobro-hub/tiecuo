# 國道模式（#1566）

開車上國道 1 號（楊梅、幼獅一帶往南約 8 公里），對前車閃大燈。直達：`/?mode=freeway`；首頁「國道」。

| 檔案 | 做什麼 |
|---|---|
| `src/lib/game/freeway.ts` | 規則和數字（純計算，有測試）：兩種脾氣、逼車、撞車、分數 |
| `src/app/world/freeway/FreewayPlay.ts` | 用 `planRun` 只走 `motorway` 找路線，把車放上去、畫出來 |
| `src/app/world/freeway/FreewayHud.ts` | 分數、提示、閃大燈和看風景的按鈕 |
| `src/app/three/blinkers.ts` | 方向燈 |

- 數字和字在 `config.json` 的 `freeway`。
- 這個模式裡只看得到它自己的車；原本的車流不畫，其他模式不變。
- 換車道：A／D 或方向滑桿撥一下換一道；S 或煞車踏板煞車；K 或按鈕閃大燈。看風景是自動駕駛，什麼事都不會發生。
- 第一版沒做：尬車型、閃切型、測速照相、排行榜。
