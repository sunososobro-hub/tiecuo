# 地圖程式和遊戲的分界（#1044）

地圖程式的正本在 [mapmoor](https://github.com/sunososobro-hub/mapmoor)，遊戲經 `src/lib/mapmoor.ts` 的 `getMapmoor()` 直接呼叫（#1045 起沒有相容層）。`src/lib/tile-processing`、`earthworks` 剩下的是接線：組裝順序、數值、型別，和下面還沒搬的幾項。它們不認識遊戲：不引用 `src/app`、`src/lib/game`，引用了 `npm run lint` 會紅（`.eslintrc.json` 最後一段）。`tile-processing/vector` 排除在這條外，`fetchVectorTile.ts` 要讀 `Config`。

## 遊戲怎麼把東西掛上去
- 掛接點定義在 `tile3d/hooks.ts`，遊戲的內容在 `src/app/world/worker/gameHooks.ts`，由圖磚 Worker 傳入。不給就只是一張地圖。

| 掛接點 | 遊戲用來做什麼 | 回到遊戲的地方 |
|---|---|---|
| `packRoads` | 車開哪些路、路的大小 | 圖磚的 `roads` |
| `flagBuilding` | 沒人住的建物 | `extruded.flagBuffer` |
| `isTaken` | 有自己模型的地標，地圖的建物讓位 | 那些建物不做 |

- 要新的一種：在 `hooks.ts` 加一個不帶遊戲名詞的掛接點，不要引用遊戲。掛接點跑在 Worker，沒有頁面，也拿不到遊戲狀態。
- 地形：高度檔網址、自製島疊上去的函式、要不要留全尺寸高度，都由 `TerrainSystem` 傳給 `src/app/terrain`。抓取和解碼是 mapmoor 的（mapmoor#6）。`islandLand.ts` 是這款遊戲的島：用 mapmoor 通用的「外加一塊地」（`createExtraLand`），島的數字留在 Tin。

## 留在 Tin 的
| 檔案 | 為什麼留 |
|---|---|
| `tile3d/taiwan/buildingValues` | 建物的顏色表、材質代號對哪張貼圖、零件屋和招牌的尺寸、一定排店面的街 |
| `tile3d/taiwan/houseRecipes`、`shopSigns`、`scooterColors` | 零件屋用哪些模型零件、自製店名和招牌顏色、機車漆色 |
| `tile3d/materialNumbers`、`shoreNumbers`、`groundMaterials`、`textures` | 材質代號對哪張貼圖；著色器要在 mapmoor 載完前就用的記號 |
| `earthworks/grid`、`coast` | 同樣是載完前就要用的數字，`mapmoor.test.ts` 比對 |
| `tile3d/armourOnTile` | 消波塊的模型、數值和數量 |
| `tile3d/judgedLines`、`trenches`、`handlers/PartHandler`、`toBox`、`providers/Tile3DFromVectorProvider` | 接線：抓鄰居圖磚、把 mapmoor 做的東西放進圖磚 |
| `vector/providers/fetchVectorTile`、`vectorReader`、`fuji` | 讀哪些檔、快取名 |
| `vector/providers/pbf/vector_tile.js` | 製圖流程的 `tools/map/check.mjs` 還在用（sunososobro-hub/mapmoor#8） |

## 還沒搬到 mapmoor 的地圖規則
搬遷期間新加的，各有一張單；搬走前照舊在這裡改。

| 檔案 | 單 |
|---|---|
| `tile3d/shoreGravel`、`handlers/ShoreGravelHandler`（路到海之間的礫石） | sunososobro-hub/mapmoor#66 |
| `tile3d/bridges`、`roadBridges`、`footbridges`、`suspension`（橋的幾何和走上去的高度） | sunososobro-hub/mapmoor#67 |
| `tile3d/forestRoom`（樹林裡哪裡長得下樹） | sunososobro-hub/mapmoor#68 |
