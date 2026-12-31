# 地圖程式和遊戲的分界（#1044）

地圖程式（`src/lib/tile-processing`、`earthworks`）不認識遊戲：不引用 `src/app`、`src/lib/game`。引用了 `npm run lint` 會紅（`.eslintrc.json` 最後一段）。`tile-processing/vector` 先排除，等 sunososobro-hub/mapmoor#4 做完再納入。

## 遊戲怎麼把東西掛上去
- 掛接點定義在 `tile3d/hooks.ts`，遊戲的內容在 `src/app/world/worker/gameHooks.ts`，由圖磚 Worker 傳入。不給就只是一張地圖。

| 掛接點 | 遊戲用來做什麼 | 回到遊戲的地方 |
|---|---|---|
| `packRoads` | 車開哪些路、路的大小 | 圖磚的 `roads` |
| `flagBuilding` | 沒人住的建物 | `extruded.flagBuffer` |
| `isTaken` | 有自己模型的地標，地圖的建物讓位 | 那些建物不做 |

- 要新的一種：在 `hooks.ts` 加一個不帶遊戲名詞的掛接點，不要引用遊戲。掛接點跑在 Worker，沒有頁面，也拿不到遊戲狀態。
- 地形：高度檔網址、自製島疊上去的函式、要不要留全尺寸高度，都由 `TerrainSystem` 傳給 `src/app/terrain`。抓取和解碼是 mapmoor 的（mapmoor#6）。`islandLand.ts` 是這款遊戲的島：用 mapmoor 通用的「外加一塊地」（`createExtraLand`），島的數字留在 Tin。

## `tile3d/taiwan` 逐檔歸屬
寫「D1」的都已經在 mapmoor（`docs/mapmoor-release.md`），這裡只剩轉呼叫的 `polygons`，和房子還在用的 `orchard`、`geometry`（D3 接完一起刪）。

「歸 Mapmoor」是搬遷時整檔過去；「拆」是規則歸 Mapmoor，括號裡的東西留在 Tin、改成傳入；「留 Tin」不搬。測試檔跟著本體走。

| 檔案 | 做什麼 | 歸屬 | 搬的單 |
|---|---|---|---|
| `Grid`、`geometry`、`polygons`、`clipper.d` | 空間索引、平面幾何、面的聯集和外擴（clipper-lib） | 歸 Mapmoor | D1 |
| `region` | 判斷在不在台灣 | 歸 Mapmoor | D1 |
| `roadNetwork`、`roadShape`、`dividers`、`kerbs`、`junctionPaint`、`redLines`、`gutters` | 路網、路面外形、分隔島、路緣、路口標線、紅線、水溝蓋 | 歸 Mapmoor | D1 |
| `RoadSurfaceHandler` | 把上面幾樣組成一片路面 | 拆（貼圖編號） | D1 |
| `sidewalks`、`forecourts`、`bayPad` | 人行道、門前鋪面、機車格柏油 | 歸 Mapmoor | D1 |
| `roadSpace`、`keepOffRoads` | 車道淨空、東西不壓到路 | 歸 Mapmoor | D1 |
| `trafficLights`、`roadside`、`streetTrees`、`pots`、`weeds`、`harbourScooters` | 路邊物件的位置；輸出種類代號和座標，用哪個模型由 Tin 決定 | 歸 Mapmoor | D1 |
| `banks`、`orchard` | 溪邊石頭和姑婆芋、果園和水田的位置 | 歸 Mapmoor | D1 |
| `separate`、`rowHouses`、`roofPosts`、`constructionSite` | 房子不重疊、切連棟、棚架柱、工地高樓 | 歸 Mapmoor | D3 |
| `buildingStyle`、`factory`、`school`、`temple`、`sanheyuan` | 依用途和大小決定高度、屋頂、外牆 | 拆（顏色表） | D3 |
| `streetRows`、`mappedHouses`、`shopFront`、`arcade` | 沿街連棟、換成零件屋、鐵門和招牌位置、騎樓 | 拆（零件屋的寬深、招牌數、鐵門和柱子顏色） | D3 |
| `TaiwanTownHandler` | 把街上的東西組起來 | 拆（貼圖編號、零件屋配方、機車顏色數、招牌數） | D1、D3 |
| `houseRecipes` | 零件屋用哪些模型零件、尺寸、顏色、遠近距離 | 留 Tin | — |
| `shopSigns` | 自製店名和招牌顏色 | 留 Tin | — |
| `scooterColors` | 機車模型的漆色、騎乘時收腳架 | 留 Tin | — |

`tile3d/taiwan` 現在還直接引用留 Tin 的三個檔（`houseRecipes`、`shopSigns`、`scooterColors`）和貼圖編號 `textures.ts`；它們不碰遊戲狀態，等 D1、D3 搬的時候改成傳入。
