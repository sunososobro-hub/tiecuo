# 猜地點（#1100）

目前只有規則，首頁還沒有入口：`src/lib/game/guess.ts`（命中率、一局的階段、出生點、榜的分數），數值在 `config.json` 的 `guess`。

## 還沒做
1. 出生：`pickCandidate` 傳送過去，等圖磚載好，對 `StreetSystem.nearLanes` 用 `pickOnLanes`（回的是地圖單位，要換回經緯度）；沒路、室內、水裡、隧道就換下一個；畫面好了才 `ready`。
2. 看的畫面：只能轉頭（`canWalk` 時只能步行）；拿掉小地圖、地名路名、搜尋、齒輪座標和街景連結、網址座標、回報的座標。
3. 猜的畫面：台灣地圖（庫裡沒有海岸線／縣市界多邊形，要先備資料並標 OSM）、圖釘、公布答案含縣市鄉鎮名（`counties.ts` 只有少數鄉鎮中心點，不夠）。
4. 選模式畫面、直達網址、入口開關、複製成績（partmoor `share`）。
5. 排行榜：榜名 `tiecuo-guess`。`functions/api/board.js` 要加這一項，改 `functions/` 要擁有者放行。
6. 完成標準的實測：三張圖、30 個出生點、5 題記憶體與載入秒數。
