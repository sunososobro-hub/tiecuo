# 接下來做什麼（交接，2026-12-25 15:05）

拿最上面還沒打勾、沒人在做的那項。一個視窗做一項：開工先在那項後面寫「進行中 HH:MM」並 push，做完打勾、寫一行結果，再把下一項需要知道的留在這裡。

**2026-12-25**:第 2～5 項準備開 issue 給排程工人,但倉庫的 Issues 還沒開,**單還沒建**;在那之前照原本方式做。

**新功能做在哪**（owner 2026-12-25，#55）：直接做在主地圖的[試作區](test-area.md)，`/street/` 只用來快速試玩；已經在樣品街的東西照那裡的搬移清單搬。

owner 的要求：照規則把台灣地圖建起來；不想付費；技術的事自己決定，不要問他。他看過 14:40 的版本，說還行。

| | 做什麼 | 為什麼排這裡 | 做完的樣子 |
|---|---|---|---|
| ☑ 1 | **地面換掉** | 12-25 做完：鎮上是水泥地、土、雜草混著長，房子後面有一塊水泥，鄉下是草地。14 種地面貼圖換成 meshmoor 的（CC0） | 規則在 `map-rules.md`「地面」 |
| ☐ 1b（已上線，等 owner 開楊梅看；穿牆、掉進屋裡已修） | **地形要有起伏**：owner 說現在看起來全部是平的 | owner 12-25 15:57 指定下一個做 | 線上楊梅看得出坡和台地邊緣；房子、路、電線杆都貼著坡；有起伏的圖三張。細節看下面「地形」 |
| ☐ 1c（樣品街做好了，已併入 main；真地圖第一步做好（已上線）：走近的房子一樓空心、開一扇門；試作區一樓依房型擺家具，零件透天厝也進得去（12-26）；門關著，有的鎖有的沒鎖（12-26）；還沒有隔間、樓梯、二樓，牆角漏一點光） | **房子走得進去**：依房型隨機的室內，之後要能避難 | owner 12-25 19:11 指定；之後搬進地圖，一棟的種子用建物本身決定 | 試作區的房子進得去、上得了樓、每棟不同；下一步：搬進地圖（牆壁碰撞已做好：`WalkCollision.ts`）、台味家具（神明桌、藤椅、沙發、馬桶，meshmoor 還沒有）、屋頂從裡面上去 |
| ☑ 2（已上線，全台生效，#108；圖 `shots/poles-all.jpg`） | **電線杆和機車照規則長在路邊** | 模型都有了，只差規則 | 不擋騎樓、不站在路中間；沒有一排同色機車 |
| ☐ 3（#4 第一塊好了：雙手、有臉有傷的鄰居、會追會咬的殭屍，程式在 `src/street/people.js`；#24 第一塊：機場新聞、第一天、鄰居兩種態度，時間表和台詞在 `src/street/story.js`，還沒有屯貨、車流；兩塊都還在 `/street/`，沒搬進試作區） | **殭屍單機版**，在地圖的[試作區](test-area.md)，照 `zombie-town.md`「順序」第 1 步 | 整個遊戲好不好玩看這個，越早知道越好 | 上線給 owner 玩，等他說可以 |
| ☑ 4 | 招牌（假店名）、盆栽、行道樹、空地雜草 | #9 做完：招牌在蘆洲熱鬧街道，其他在試作區 | 擴到全台看 #108 |
| ☑ 5 | 原本就有畫的小房子換成零件（#10）：試作區先做，`taiwan/mappedHouses.ts`；換掉的房子沒有一樓室內（#14 只開畫出來的房子） | 楊梅很少，市區才明顯 | 改前改後：`shots/mapped-houses.jpg`（假地圖） |

地圖資料已經改抓自己的；owner 12-25 18:52 說全台都搬（全台切圖 19:00 上線；內政部 DTM 做好了，網站重新部署後生效），做法在 `map-data.md`。

## 地形（給 1b）

**12-25 晚**：小黃人撞得到牆了（`src/app/controls/WalkCollision.ts`：圖上的房子用三角形，長出來的透天用方塊），點屋頂改站到旁邊的空地。騎樓走得進去；騎樓柱、電線杆還穿得過。自己寫 collision：partmoor 沒有。

**12-25 18:45**：高度有套上（owner 確認線上看得出坡）。小黃人已上線（0df50fc，`FreeControlsNavigator` 的 `walkState`）：點地面站上去走路；還會穿牆，點到屋頂會掉進屋裡。約 30 m 一格畫不出幾公尺的土坡、擋土牆。等 owner 走過說可以才勾 1b。

**12-25 18:30**：owner 看線上 24.8992,121.1758：沒有紅字，看起來還是平的。SRTM 30 m 實際高度（opentopodata）：該點 246 m、西 288、西南 (24.888,121.165) 322、北 212、西北 (24.91,121.165) 180，約 2.5 km 內差 140 m 的緩坡。還沒分清是「沒套到高度」還是「高空看不出緩坡」：要貼地拍一張，或把真實高度餵進 `preview.mjs` 比對。

**12-25 16:25 做到哪**：用假的山和台地邊拍過，地面、房子、路都跟著高低走，畫法沒壞。加了抓失敗重試兩次，還是失敗或設定被關掉時，畫面下方出紅字（括號裡是原因）。雲端視窗連不到 Esri 的圖磚和線上網站，所以線上為什麼平還沒查出來。
a8e1f17 已上線（12-25 16:54，`deploy.yml` 手動跑成功，版本 290b988）。之後上線一樣要手動跑：`gh workflow run deploy.yml --ref main`。
下一步看 owner 開楊梅的結果：有紅字就照原因修（Esri 不給抓 → 換內政部 DTM）；沒紅字還是平的，先查鏡頭附近實際高度。


程式本來就會畫高低，設定預設也是開的，所以先找出線上為什麼是平的，不要重寫。

- 高度怎麼來：`EsriElevationFetcher.ts` 抓 Esri 的 LERC 圖磚 → `TerrainHeightLoader` → 地面（`terrainRingHeight.frag`）和房子、路（`TerrainHeightProvider`）
- **頭號嫌疑（還沒證實）**：每張圖磚抓失敗只印一行 error，然後當成高度 0，畫面就是整片平的，不會有別的提示。線上先看主控台和 Network 的 `elevation3d.arcgis.com`、`/misc/lerc-wasm.wasm`；瀏覽器存的設定也可能把 `terrainHeight` 關掉。失敗要重試，並且看得出來
- 也可能有高度、只是不明顯：楊梅是緩坡台地。先查鏡頭附近幾點的實際高度再下結論，不要直接把高度乘大
- `tools/preview.mjs` 有假的高度（鎮北邊一道台地邊、東邊一座山）；`FLAT=1` 拿掉，可以看抓不到時的紅字
- 12-25 19:10 換成內政部 2026 年版 20 公尺 DTM：zip 要用台灣的瀏覽器從 tgos.tw 下載（擋 GitHub），`tools/dem/build.py` 切成高度圖塊（111 MB），分段放在 `dem-data` 分支，`dem` workflow 搬進 R2，檔名寫在 `Config.OwnHeightFile`。`OwnElevationFetcher.ts` 先讀自己的，缺的像素用 Esri 補。換新年版：重切、更新 `dem-data`、跑 `dem`、改檔名
- 有起伏以後要重看：一戶內高低差超過 3.5 公尺的不蓋（`MaxSlope`）；房子站在最高的角，低的那邊會懸空：圖上畫的房子 12-25 已讓牆往地下多做 1.5 公尺（#6）；長出來的假房子（`makeUpHouses`，現在關著）還沒補；屋旁水泥板會跟著坡走

## 現成的東西

- 地面：著色器 `src/resources/shaders/terrain.frag`，混地面的方法是 partmoor 的 `ground`（`chunks/ground.glsl` 是複製品，到 partmoor 改）。貼圖在 meshmoor `base/textures/`：改那邊的 `tools/surfaces/ground.py`，再 `node tools/library_textures.mjs ../meshmoor && python3 tools/textures.py`。其他貼圖（路、球場、鐵軌、圍牆、屋頂、外牆、星空）12-25 換成自己畫的：meshmoor 的 `tools/surfaces/drawn.py`，拿回來的指令同上
- 哪裡算鎮上：`TaiwanTownHandler.ts` 的 `getDensityMap`。房子的位置也在那裡，路邊的東西可以跟著房子放，走同一套實例（`Tile3DInstance`）
- 電線杆模型是 `utilityPole`，地圖上已經會畫；電線接法看 `PowerlineHandler.ts`。機車在 meshmoor `styles/taiwan/lowpoly/vehicles/scooter.glb`，還沒登記到 `tools/models.mjs`，全部是紅的，要能換色

## 拍圖

- 地圖：`npm run build && node tools/preview.mjs <資料夾>`。這裡的環境多半連不到地圖伺服器，所以用假路網拍；真的樣子只有線上看得到，網站上鎖，看圖的人是 owner
- 貼圖要載完才清楚，軟體畫圖很慢：近看的圖用 `WAIT=90000`，不然看到的是 16 px 的模糊小圖
- 顏色會變的模型用 `ModelSourceBuffers.color`。只靠調色盤，同一個三角形的角顏色不同就會變彩虹條紋

## 踩過的坑

- `src/street` 的檔案照原樣複製，不要讓 webpack 壓縮（會變成 `require is not defined`）
- commit 訊息開頭加 `[CF-Pages-Skip]` 就不會部署；改了畫面不要加
- 推之前先 `git pull --rebase`，同時有別的視窗在推
