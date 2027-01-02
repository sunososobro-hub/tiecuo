# 地圖程式和遊戲的分界（#1044）

地圖程式的正本在 [mapmoor](https://github.com/sunososobro-hub/mapmoor)，遊戲經 `src/lib/mapmoor.ts` 的 `getMapmoor()` 直接呼叫（#1045 起沒有相容層）。`src/lib/tile-processing`、`earthworks` 剩下的是接線：組裝順序、數值、型別，和下面還沒搬的幾項。它們不認識遊戲：不引用 `src/app`、`src/lib/game`，引用了 `npm run lint` 會紅（`.eslintrc.json` 最後一段）。`tile-processing/vector` 排除在這條外，`fetchVectorTile.ts` 要讀 `Config`。

## 遊戲怎麼把東西掛上去
- 掛接點定義在 `tile3d/hooks.ts`，遊戲的內容在 `src/app/world/worker/gameHooks.ts`，由圖磚 Worker 傳入。不給就只是一張地圖。

| 掛接點 | 遊戲用來做什麼 | 回到遊戲的地方 |
|---|---|---|
| `packRoads` | 車開哪些路、路的大小 | 圖磚的 `roads` |
| `packLanes` | 車道圖，加上每條道離路緣多遠、哪一段在橋上（`docs/traffic.md`） | 圖磚的 `lanes` |
| `packParking` | 停車場的格子在哪、朝哪（`docs/traffic.md`「停車場」） | 圖磚的 `parking` |
| `flagBuilding` | 沒人住的建物 | `extruded.flagBuffer` |
| `isTaken` | 有自己模型的地標，地圖的建物讓位 | 那些建物不做 |
| `ownDecks` | 遊戲自己帶橋面的路，車道搬到橋面上（#1356） | `roads`、`lanes` |

- 要新的一種：在 `hooks.ts` 加一個不帶遊戲名詞的掛接點，不要引用遊戲。掛接點跑在 Worker，沒有頁面，也拿不到遊戲狀態。
- 地形：高度檔網址、自製島疊上去的函式、要不要留全尺寸高度，都由 `TerrainSystem` 傳給 `src/app/terrain`。抓取和解碼是 mapmoor 的（mapmoor#6）。`islandLand.ts` 是這款遊戲的島：用 mapmoor 通用的「外加一塊地」（`createExtraLand`），島的數字留在 Tin。

## 留在 Tin 的
| 檔案 | 為什麼留 |
|---|---|
| `tile3d/taiwan/buildingValues` | 建物的顏色表、材質代號對哪張貼圖、零件屋和招牌的尺寸、一定排店面的街 |
| `tile3d/taiwan/houseRecipes`、`shopSigns`、`scooterColors` | 零件屋用哪些模型零件、自製店名和招牌顏色、機車漆色 |
| `tile3d/materialNumbers`、`shoreNumbers`、`groundMaterials`、`textures` | 材質代號對哪張貼圖；著色器要在 mapmoor 載完前就用的記號 |
| `tile3d/villageRoads` | 村落路的接線：`config.json` 的 `villageRoads`、行政區類型、擋土牆用哪種水泥 |
| `earthworks/grid`、`coast` | 同樣是載完前就要用的數字，`mapmoor.test.ts` 比對 |
| `tile3d/armourOnTile` | 消波塊的模型、數值和數量 |
| `tile3d/centreLines` | 雙黃線畫在哪：跟這款的路面著色器同一套算法（跑山計分用，`docs/run-score.md`） |
| `tile3d/shoreGravel` | 海邊礫石的高度條件（規則在 mapmoor，高度和哪裡是海只有遊戲知道） |
| `tile3d/judgedLines`、`trenches`、`handlers/PartHandler`、`toBox`、`providers/Tile3DFromVectorProvider` | 接線：抓鄰居圖磚、把 mapmoor 做的東西放進圖磚 |
| `vector/providers/fetchVectorTile`、`vectorReader`、`fuji` | 讀哪些檔、快取名 |
| `vector/providers/pbf/vector_tile.js` | 只剩測試和 `tools/preview.mjs` 用它做假圖磚；遊戲讀圖磚用 mapmoor 的 |

## 還沒搬到 mapmoor 的地圖規則
沒有了：橋（sunososobro-hub/mapmoor#67）和樹林留白（sunososobro-hub/mapmoor#68）是最後兩項。新的地圖規則直接寫在 mapmoor。
