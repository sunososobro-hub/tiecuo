# 跑山計分（#1442）

騎重機從起點沿真的路騎到終點，滿分 100 往下扣，騎完看成績。用原本隱藏的 `race` 模式。

直達：`?mode=race`（台 7 乙，5 公里）；`?mode=race&run=起點緯度,經度,終點緯度,經度` 是自選路線。

| 什麼 | 在哪 |
|---|---|
| 沿路進度、倒數、扣分、整台車過線、結算、比成績 | partmoor `course`（副本 `partmoor/course/`，進這個模式才下載） |
| 找路 | partmoor `route`；抓哪些圖磚、哪些路不走在 `src/app/world/run/planRun.ts` |
| 接線：到起點、上車、倒數、哪裡有雙黃線、最佳成績 | `src/app/world/run/RunPlay.ts`，由 `systems/RunSystem.ts` 載入 |
| 上面那一行、扣分字、終點牌、結算 | `src/app/world/run/RunHud.ts` |
| 規則、字、網址、存檔 | `src/lib/game/run.ts`（只有計算） |
| 大地圖點起點終點、兩張地圖畫路線 | `ui/components/Minimap/`，中間的資料是 `src/lib/game/runMap.ts` |
| 雙黃線在哪 | `src/lib/tile-processing/tile3d/centreLines.ts` |

## 怎麼算
- **雙黃線**：從畫路面的同一批三角形讀，U 的算法跟著色器（`three/materials.ts` 的 `readLanes`）一樣，再扣掉被路口柏油蓋住的地方。橋面讀橋面自己的。改了畫法就要一起改這裡，`centreLines.test.ts` 會擋。現在畫面上沒有黃虛線，沒畫雙黃線的路都不算。
- **跨線**：整台車過去才算一次，要整台回來才會有下一次。從路口或缺口騎到對面不算跨線，但在對向照秒扣。左右看的是路線的方向，不是車頭。
- **摔車只算摔車**，不另外算擦撞。摔了時間照跑，車滑出去多遠就從那裡接。
- **捷徑**：離開路線就停在離開的地方，回去才接著算。中途叫車要按兩次，按了這次就不算。重新整理也不算。
- **最佳成績**：`localStorage` 的 `tiecuo-runs`，每條路線、每段過彎輔助一筆（中途換過的算幫最多的那段）。

## 數值：`config.json` 的 `run`

| 名字 | 做什麼 | 現在 |
|---|---|---|
| `count` | 倒數幾秒 | 3 |
| `full` | 滿分 | 100 |
| `faults` | `line` 跨越雙黃線、`off` 騎出路面、`bump` 擦撞、`fall` 摔車。`once` 每次扣、`each` 每秒再扣、`rest` 停多久才算下一次（秒）、`after` 持續多久才算（秒） | 5＋每秒 2、3、10、15 |
| `beside` | 離路邊幾公尺內還算在路線上 | 8 |
| `offBy` | 超出路邊幾公尺才算騎出路面 | 0.5 |
| `least`、`most` | 路線最短（沿路）、最遠（直線），公尺 | 300、8000 |
| `reach` | 點的地方離路多遠內還接得上，公尺 | 150 |
| `courses` | 現成路線，第一條是預設 | 台 7 乙 |

## 檢查
- `tools/run-score.play.js`：真地圖上跨線 20 次、貼線、缺口、捷徑、倒著騎、叫車、騎到終點；`RUN_CASES=ride` 是真的騎完全程。用法在檔案開頭。
- `tools/run-shots.play.js`：倒數、扣分、離開路線、選路線、終點、結算的圖。
