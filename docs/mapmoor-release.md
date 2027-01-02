# Mapmoor 線上優先、本地備援

路面和地面「是什麼材質」由 [mapmoor](https://github.com/sunososobro-hub/mapmoor) 決定（#1042，搬遷 B3）。Tin 留下的是：材質代號對哪張貼圖、多大一格（`src/lib/tile-processing/tile3d/groundMaterials.ts`），和 `config.json` 的 `ground` 指定表。

## 圖磚讀取和 OSM 解析（C1，mapmoor#4）
程式在 mapmoor `src/vector/`。`src/lib/tile-processing/vector/` 只剩接線（`fetchVectorTile.ts`、`vectorReader.ts`）、型別、列舉、`fuji.ts` 和製圖流程用的 `vector_tile.js`：要改解析規則改 mapmoor，再照下面換版。Tin 傳入：`Config.OwnMapEndpoint`、富士山和自製島的小圖磚檔、快取名 `tiecuo-map`。可能在 mapmoor 載完前就被呼叫的（高度、小地圖、選落點）用 `whenMapmoor()` 等。

## 整地和高度（D2，mapmoor#6）
程式在 mapmoor `src/earthworks/`、`src/terrain/`，說明在那邊的 `docs/ground.md`。Tin 直接呼叫 mapmoor，`src/lib/earthworks/` 只剩數字，`src/app/terrain/` 只剩網址和提示的接線：要改規則改 mapmoor，再照下面換版。
- 高度讀取的位置用 mapmoor 的 `alignToMap` 挪回地圖底下（#1577，台 7 乙假高地）；`?oldheights=1` 看挪之前的樣子。
- 留在 Tin：高度檔網址、快取名 `tiecuo-map`、提示文字、遠近兩級高度的載入（`TileAreaLoader`、`tile-source/`），島的座標、檔名、起點和廟前整平（`island.ts`、`islandLand.ts`）。
- `grid.ts`、`coast.ts` 的常數在 mapmoor 載完前就要用，所以兩邊都寫；`mapmoor.test.ts` 會比對。島的座標換算也是，`island.test.ts` 會比對。
- `TerrainHeightProvider` 在 mapmoor 載完前照「還沒有高度」回答，載完換成 mapmoor 的物件：`heightLoader`、`earthworks` 每次用都從它身上拿，不要先存起來。

## 岸邊（D2，mapmoor#6）
程式在 mapmoor `src/tile3d/shore/`，說明在那邊 `docs/ground.md` 的「岸邊」。組裝在 `Tile3DFromVectorProvider`，直接呼叫；消波塊的堆法和碰撞格（mapmoor#52）是 `stackArmour`、`stampArmour`，海堤（mapmoor#119）是 `createSeaWalls`。
- 留在 Tin：貼圖編號（`shoreNumbers.ts`）、消波塊的模型、數值和線狀堤的寬度（`armourOnTile.ts`，#1069）。
- `SeaLevelFlag`、`StripeMark`、`DitchFlag`（`shoreNumbers.ts`）在 mapmoor 載完前就要用，兩邊都寫，`shoreNumbers.test.ts` 會比對。
- mapmoor 的外框是一般物件，空的面是 `null`：用 `toBox.ts` 轉，不要當成原點上的一個點。

## 道路和路邊的東西（D1，mapmoor#5）
程式在 mapmoor `src/tile3d/`、`src/road-graph/`，說明在那邊的 `docs/geometry.md`。要改路面、標線、人行道、路邊擺設的規則改 mapmoor，再照下面換版。
- 留在 Tin：材質代號對哪張貼圖（`tile3d/materialNumbers.ts`）、哪種東西用哪個模型和看多遠（`features/Tile3DInstance.ts`），以及 `Tile3DFromVectorProvider` 的組裝順序。
- 鋪地一律經過 mapmoor（`useEarthworks`、`cutInCell`）。正在蓋哪一塊的整地只有 mapmoor 記著，**不要在 Tin 再留一份**，不然路和旁邊的地會切得不一樣。
- 面的聯集、外擴用 `getPolygonTools()`：Clipper 只由 mapmoor 帶一份。

## 建物和各種地面（D3，mapmoor#7）
程式在 mapmoor `src/tile3d/`，說明在那邊的 `docs/d3.md`。要改屋頂、外牆、騎樓、店面、連棟、工地、果園的規則改 mapmoor，再照下面換版。
- 留在 Tin（`taiwan/`）：顏色表、貼圖編號、零件屋和招牌的尺寸（`buildingValues.ts`）、零件屋怎麼拼（`houseRecipes.ts`）、招牌內容（`shopSigns.ts`），和算屋頂骨架的套件（`builders/straightSkeleton.ts`，每次做圖磚前交給 mapmoor）。
- `buildingValues.ts` 的廟脊、騎樓柱子、騎樓天花板三個顏色，`openBuilding.ts` 靠它們認三角形：可以改，但不能跟別的部位同色。
- 遊戲自己有房子的地方、交給引擎種的樹林，從 `drawnAreas` 和 `lots` 濾掉再畫；留在 `map` 裡的照樣算房子。
- 牆上、屋頂上哪裡可以掛東西（#1330）：`findWallPlaces` 在 `Tile3DFromVectorProvider` 建物做好之後問，掛什麼在 `tile3d/fittings.ts`（`map-rules.md`「方塊房子掛立體的窗」）。
- 坡地的一樓（mapmoor#69）：`floorToRoad` 開著，每棟的 `floorHeight` 進 `Tile3DBuffersExtruded.floorBuffer`（沒說的是 NaN）。`openBuilding.ts` 有這個值就把室內一樓放在這裡，不再取屋內最高的地面；屋內地面比一樓高時標 `landAbove`，`three/trenches.ts` 用水溝那套「地面開洞」把地板範圍的地形藏起來（只有開著的房子、只在鏡頭附近）。
- 坡地房子腳下整平（mapmoor#120）：`getEarthworks` 把 `getBuildingPads` 的房子和 `getKeptGround` 的路、步道（連人行道、路肩）交給 `createEarthworks` 的 `houses`，房子腳下切到跟正面一樣高，屋後是一道擋土面；`isGroundCut` 讓一樓不再跟著屋後的地抬高。`isFace` 交給 `createStreet`，切面上不擺電線杆、機車。規則在 mapmoor `docs/ground.md`「坡地的房子」。`isTaken`、`isCrossed` 要在整地之前濾，不然沒蓋的房子也會被整平。

## 看周圍判定（mapmoor#43、#78、#87）
小溪／水溝、山徑／鋪面步道、堤上的路、沒標示的地（整塊或一片）由 mapmoor 的 `typeLines`、`typeGround` 判（規則和怎麼加在那邊的 `docs/neighbours.md`）。Tin 的 `tile3d/judgedLines.ts` 抓需要的鄰居圖磚、挑要用哪幾條（`RuleNames`）、改數字（`RuleNumbers`），要在切房子、鋪碼頭之前呼叫。
- 路邊水溝（mapmoor#171）要看地勢：`judgeTile` 先用 `measureLand` 問原始高度（不含路和房子挖填的），再交給 `typeLines`。
- 沒開 `yard`（房子之間鋪水泥）和 `woodside`（樹林邊）：房子四周和樹林的地面這裡已經有定案的畫法（`map-rules.md`「地面」）。要試就把名字加進 `RuleNames`。
- 水泥和馬路之間剩的楔形空白（`quayScrap`，mapmoor#152）由 `layQuays` 併進水泥，用的是同一份 `RuleNames`、`RuleNumbers`。`createShoreGround` 有傳 `coast`，碼頭頂上才不會留一塊塊河岸的面。
- 海邊礫石（`shore`）要知道高度和哪裡是海，所以等 `coast` 算好才問，條件在 `tile3d/shoreGravel.ts`。

## 紅線、黃線（mapmoor#175）
線在圖磚的 `kerbPaint` 圖層，`vectorReader.ts` 開了 `kerbPaint` 才讀；對到哪條路緣由 `createRoadSurface` 算，規則在 mapmoor `docs/kerb-paint.md`。Tin 只有開關（`world/kerbPaint.ts`）、黃漆的編號和顏色，以及 `licenses.html` 的出處。路緣石上的漆跟路緣石同一個網格，著色器看編號分。備用副本（937d8bb）還沒有這段：連不上線上版時照舊用猜的，多出來的圖層會略過。換副本要先讓出約 10 KB 的程式大小（`tools/sizegate.mjs`）。

## 斑馬線、廟、公園照地圖（mapmoor#172、#173）
圖磚的 `crossing`、`worship`、`park` 層（mapmoor#155），要用才讀（`setExtraLayers`），節點要跟其他東西一起轉座標。規則全在 mapmoor。Tin 只有開關（`config.json` 的 `mappedCrossings`、`mappedTemples`、`mappedParks`，`world/mappedPlaces.ts`）和抓鄰居圖磚（`tile3d/mappedTemples.ts`）。`createRoadSurface` 和 `createLaneGraph` 要給一樣的 `mappedCrossings`。

## 橋（mapmoor#67）
程式在 mapmoor `src/tile3d/bridges/`，說明在那邊的 `docs/bridges.md`。圖磚 Worker 呼叫 `getRoadBridges`、`getFootbridges`，頁面的 `app/three/bridges.ts` 把周圍圖磚接起來算橋面，`WalkCollision` 用同一份回答人站多高。
- 國道路寬變化和匝道貼近處的缺角（#1545）：`config.json` 的 `highways.edges.fillNarrowing`，原樣傳給 `getMotorwayEdgesInSteps` 的 `rules`。
- 留在 Tin：`config.json` 的 `bridges`、開關（`bridgeRules.ts`）、橋面、欄杆、橋墩和吊橋的塔與纜繩怎麼畫。

## 怎麼載入
- `src/app/world/worker/mapmoorLoad.ts`：圖磚工人（Worker）一開好就載入。程式只下載一次，同一份文字交給每個 Worker，全部一致才開始做圖磚；開局後不換版。
- 順序：mapmoor `versions.json` 的 `tiecuo`（沒有就 `default`）→ 清單讀不到或沒指定，用 `MapmoorPin` → 都不行，用 `mapmoor/` 裡同一版的副本。清單最多等 3 秒，線上整體最多 8 秒。
- 慢不等於壞（#1498）：背景執行緒還沒回答就一直等（`waitForWorkers`）；真的出錯（程式壞掉、版本不對）才算失敗，重開背景執行緒再照同樣順序試。等太久跳一句話和「重新整理」，地圖到了自己收掉；重試用完蓋一層提示。秒數和重試間隔在 `config.json` 的 `mapCode`。
- 地圖程式怎麼跟遊戲分開、遊戲怎麼掛東西上去，看 `docs/map-boundary.md`。
- 遊戲程式從 `src/lib/mapmoor.ts` 的 `getMapmoor()` 呼叫。多用一個函式就加進 `MapmoorNeeds`，沒加的型別不給呼叫；線上版缺任何一個，整局用副本。
- 除錯：`?mapmoor=local` 強制用副本；主控台 `Mapmoor source:` 或 `window.mapmoorSource` 看這次用的 commit 或 `local`。
- 測試（jest）一律用副本（`tools/jest-mapmoor.ts`）。

## 換版
1. 規則改在 mapmoor，不改 `mapmoor/` 的副本。那邊的 PR 合進 `main`。
2. 從那個 commit 複製 `dist/` 的全部檔案和 `LICENSE`、`NOTICE` 到 `mapmoor/`，`VERSION` 第一行寫 commit，`mapmoorLoad.ts` 的 `MapmoorPin` 改成同一版。三個對不上，`mapmoorOnline.test.ts` 會紅。
3. 驗收過，在 mapmoor 用 `node scripts/release.mjs tiecuo <commit>` 開 PR 換 `versions.json`；遊戲不用重新部署，重開就用到。退版一樣，填舊的 commit。

線上版和 pin 缺遊戲要用的函式，`mapmoorOnline.test.ts` 也會紅，所以**先換版再接新函式**。

## 本機看線上那條路
`tools/preview.mjs` 加 `MAPMOOR=<mapmoor 的 checkout>`，用那個 checkout 回答版本清單和 CDN；不加就是線上被擋掉，用副本。
