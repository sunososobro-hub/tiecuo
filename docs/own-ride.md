# 找車、叫車、地圖（#1401）

自己最後開過（或叫來）的那一台車叫「自己的車」。汽車、機車、重機同一套。

| 什麼 | 在哪 |
|---|---|
| 規則：哪個模式能叫、找路邊空位、滑行停在哪、標示多遠出現、存什麼 | `src/lib/game/ownRide.ts`（只有計算） |
| 接線 | `src/app/systems/RideSystem.ts` 的 `mine`、`call`、`updateMine`、`createSlide` |
| 畫面上的方向、距離、車子上方的黃色三角 | `src/app/world/story/FindRide.ts` |
| 小地圖、大地圖、地名、Google 地圖連結 | `src/app/ui/components/Minimap/` |
| 車在哪、走過的路線（給兩張地圖讀） | `src/lib/game/whereabouts.ts` |
| 倒下滑一段 | partmoor `drive` 的 `stepFallen`（0.77.0） |

## 數值：`config.json` 的 `ownRide`

| 名字 | 做什麼 | 現在 |
|---|---|---|
| `callIn` | 哪些模式能叫車：`relax`、`race`、`zombie`、`infect`；`debug` 是測試模式（`?debug`） | `relax`、`race`、`debug` |
| `kinds` | 叫得到的車，第一種給還沒有車的人 | 重機、機車、汽車 |
| `rest` | 叫完要等幾秒 | 3 |
| `reach` | 多遠以內的路才算附近，公尺 | 150 |
| `findFrom`、`findTo` | 離車多遠開始標示、超過多遠就不標，公尺 | 3、3000 |
| `slideOff` | 倒下的車最多滑出路面幾公尺 | 2 |
| `slideSteep` | 比這更陡的坡不往下滑（高度除以距離） | 0.6 |

## 怎麼運作
- **叫車**：`B` 或手機按鈕。車出現在最近的路邊，直立、順著路，先挑玩家看得到的前方；要避開牆、樹、別的車和深水。已經站在自己的車旁邊（6 公尺內），同一個鍵換下一種車。打殭屍和當殭屍不能叫，只有標示。附近沒有路就說一聲，不變出來。
- **滑行**：騎士飛出去後，車碰到牆、樹、欄杆、別的車、深水、陡坡就停，也不會滑得比 `slideOff` 更外面。本來就摔在野外的，不會再往外滑；不會把車搬回遠處的路上，因為人也在那裡。
- **存檔**：打殭屍寫在原本的存檔（`save.ts` 的 `car`，多了車身和顏色，舊檔照讀）；放鬆、當殭屍寫在瀏覽器的 `tiecuo-ride-<模式>`。重新進來離得比 `findTo` 遠就丟掉。飆車每次都給新車，不存。
- **直接騎**：`?mode=relax&ride=moto#緯度,經度,…`（`moto`、`scooter`、`car`），不用 `debug`。

## 地圖
- 騎車、開車時小地圖自動出現，走路收著；`.` 或手機的地圖鈕開關。點小地圖或按 `,` 開大地圖，遊戲暫停（連線對戰不停）。
- 遊戲可以給地圖設施、路線和家（`src/lib/game/mapGuide.ts`，現在只有生存劇本給，見 `survival-story.md`「地圖和導航」）；給了就走路也有小地圖、大地圖開著時遊戲照走。拖和縮放是 partmoor 的 `mapview`。
- 大地圖只有第 16 級圖磚可以讀（更小的級沒有路），所以最遠看約 5 公里，只抓畫面上的格子，一次四格。
- 下面的字：路線編號或路名，加縣市鄉鎮。**圖磚還沒有路線編號和路名**，要重切圖（sunososobro-hub/mapmoor#155）；圖磚的 `highways` 有 `ref`、`name` 就會自己出現。鄉鎮界線是「猜地點」那一份 `taiwanTowns.json`，第一次打開地圖才抓。
- 「在 Google 地圖開啟」只是一條連結，不嵌入、不抓它的圖或資料。

## 檢查
`tools/own-ride.play.js`：摔 20 次、叫 20 次，用法在檔案開頭。台 7 乙（24.84278,121.33326）這段圖上沒有護欄，撞到的是樹和邊坡；護欄由 `ownRide.test.ts` 和 partmoor 的測試擋。

圖：[手機改前改後](shots/1401/phone.jpg)、[電腦和大地圖](shots/1401/maps.jpg)。
