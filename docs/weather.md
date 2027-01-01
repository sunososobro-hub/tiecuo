# 真實天氣接口（#1336）

`GET /api/weather?kind=sea|land&lat=&lon=`：那個點現在的風、浪（`sea`）或氣溫、積雪（`land`）。程式是 `functions/api/weather.js`；規則是 partmoor 的 `server/weather`（副本在 `functions/_lib/partmoor-weather.js`，版本記在 `partmoor/net/VERSION`，不在這裡改）。

- **頁面不用自己打**：用 partmoor 的 `createWeather({kind, online, fallback})`，預設網址就是這支。名字、單位、方向（從哪來，正北 0 度、順時針）看 partmoor [`docs/net.md`](https://github.com/sunososobro-hub/partmoor/blob/main/docs/net.md)「真實天氣」。
- **有資料**：200，`live: true`、`at`（資料的時間）、`lat`／`lon`（實際取值的格子，岸邊會在外海）、`values`、`source`。
- **沒有即時資料**：一樣 200，`live: false` 和 `why`：`off` 沒有資料庫（測試站就是這樣）、`down` 外面逾時或出錯、`full` 今天對外的份用完、`none` 這裡沒有值（內陸問海）、`busy` 別人正在問。遊戲退回自己的預設值。
- **擋掉的**：地圖外 403、問法不對 400、同一位址一分鐘超過 30 次或全站一天超過 5000 次 429（`createOnline` 會處理）。
- **地圖範圍**：台灣照 mapmoor 的 `tools/map/area.json`（換範圍時 `weatherApi.test.ts` 裡的數字和這裡要手動一起改），富士山一帶只給問陸地。
- 對外一天最多 2000 次（零件預設），同一格一小時只問一次，存在 D1 `tin-board`（綁定 `BOARD`）的 `pm_weather`；次數在 `pm_day`。不存玩家的任何東西。
- **來源標示**：資料是 [Open-Meteo](https://open-meteo.com/)（CC BY 4.0），用到的畫面要放 `source` 的連結。免費版只限非商用：遊戲有廣告或收費之前，要先換付費版或關掉這支。
- `freezingHeight` 和 `temperature` 會對不上（玉山實例：零度高度 4780 m，3479 m 卻是 −3.4 °C），算雪線要兩個一起看。

## 海浪怎麼用（#1293）

- 接線在 `src/app/world/weather/seaReport.ts`，畫浪的 `seaWaves.ts` 每格拿它的數字。**附近有海才問**（鏡頭約 1.2 公里內），同一格（0.1 度）一小時一次；內陸的玩家一次都不問。
- 還沒有答案、或 `live: false`（測試站一定是）：就是 `config.json` `sea.state` 那組。有答案後約一分鐘內慢慢變過去；看不到浪的時候（剛載入、飛很高）直接換。走遠換了一格又問不到，慢慢變回預設。
- 浪高上限是 `sea.most`（示性波高 4.5 公尺），颱風也不會超過。
- **固定的海**：網址有 `?sea=calm`、`?sea=big`、`?sea=off` 就不問即時。程式開的瀏覽器（`navigator.webdriver`：效能關卡、拍圖、巡邏）也不問，每天量到的才一樣；要看即時的加 `?sea=live`。
- 本機看即時：`WEATHER=<存成檔的回應> QUERY='mode=relax&sea=live' node tools/preview.mjs …`。
- **整個關掉**：`sea.live` 改 `false`。
- 額度用完時排行榜不受影響：天氣有自己的 `createOnline`，不共用那個「今天不再問」。

測：`npx jest seaReport seaState`、`npx jest weatherApi`（用真的回應當資料）。
