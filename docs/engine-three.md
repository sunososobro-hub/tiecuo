# 換引擎：three.js + WebGPU（#224）

so 哥 2026-12-26 拍板。只在分支 `engine/three-webgpu` 做，**他看過才併進 main**，不部署。常把 `main` 併進來。

## 怎麼開

網址加 `?engine=three`（和其他參數一起用：`?fly&engine=three#24.91370,121.14570,25,0,250`）。沒加就是現在的引擎，一行都沒動到。

- `&gpu=webgl`：假裝沒有 WebGPU，看退回 WebGL2 的樣子（平常會自己退）
- `&fps`：畫面下方顯示引擎、畫了幾次、每秒幾格、最慢一格。舊引擎也能用，兩邊比就看這個
- 拍圖：`ENGINE=three node tools/preview.mjs <資料夾> …`（WebGPU）；加 `GPU=webgl` 快很多，看樣子用這個就好

## 怎麼加一種東西

1. 自己開一個檔 `src/app/three/<名字>.ts`，輸出 `(context: ThreeContext) => ThreePart`（型別在 `parts.ts`），在 `parts.ts` 的 `ThreeParts` 加一行。`ThreeRenderSystem.ts` 不用動。
2. 跟著圖磚走的：`addTile(tile, group)` 把 mesh 加進 `group`，座標是圖磚裡的（x 北、z 東，公尺）；`removeTile` 釋放 geometry。不屬於圖磚的：加進 `context.world`，用 Mercator 公尺，跟 `Tile.position` 一樣。
3. 貼地的東西：高度在頂點著色器算，用 `materials.shape.getAt(xz, ring)`；一般物件用資料層給的 y 就好。
4. 材質用 `MeshStandardNodeMaterial`；貼圖顏色先過 `toLinear`。地面雜訊和混色在 `groundNodes.ts`。鏤空用 `maskNode`，不要用 `Discard`，不然影子是一整塊方的。`If` 裡取貼圖一定要給 `.grad()`，WebGPU 不准不給。
5. 只是同一個模型放很多份：不用寫新引擎的程式，照舊 `SceneSystem.addInstancedObject`，兩個引擎都會畫。

`mesh.receiveShadow`、`castShadow` 要自己開。three.js 的型別都是 `any`（它的型別要新版 TypeScript）。

## 怎麼加一種車（#261）

1. 車身進了 meshmoor 的 `styles/modern/realistic/vehicles/cars/` 之後，在 `src/lib/game/cars.ts` 的 `CarKinds` 加一行：檔名、佔幾成、最小走哪種路、長寬、漆色、輪子（`index.json` 的 `wheels` 或 `note`；後軸雙輪的裡面那顆寫在 `inner`）。
2. `src/app/world/street/carModels.ts` 的 `CarsRef` 換成有那個檔的 meshmoor `main` commit。車有第二種可染色的材質名就加進 `AccentNames`。
3. 看圖：`ONLY=<檔名> node tools/car-shots.mjs ../meshmoor <資料夾>`，幾秒一張，不用整張地圖；`NIGHT=1` 看車燈。

新引擎還沒有環境反光，車漆和玻璃的反光是 `carMaterials.ts` 的 `getMirrored` 自己算的（天空、一圈暗的房子、路面）。第 2 段做好環境反光之後拿掉它，不然會反兩次。車不隨程式打包：R2 連不到就沒有車，30 秒後再試。

對照圖 `shots/cars-261.jpg`：左上改前、右上改後、左下晚上、右下爆發後。

## 盤點：什麼留、什麼換

| 層 | 在哪 | 怎麼辦 |
|---|---|---|
| 圖磚、OSM、生成規則 | `lib/tile-processing`、`app/world/worker` | 留。吐出來的就是頂點陣列（`Tile3DBuffers`），新引擎直接吃 |
| 地形高度 | `app/terrain` 的載入器 | 留。高度在 CPU 上本來就有一份 |
| 帳本、遊戲規則 | `lib/game` | 留 |
| 走路、碰撞、鏡頭、時間 | `app/controls`、`MapTimeSystem` | 留。相機是自己的，每格抄進 three 的相機 |
| 場景 | `SceneSystem`、`app/objects` | 留資料，不用它建 GPU 緩衝（`updateMesh`、`draw`） |
| 介面 | `app/ui` | 留 |
| 畫面 | `app/render`（14 個 pass）、`lib/renderer`、`lib/render-graph`、`resources/shaders`（88 個檔） | 換，見下表 |

接縫只有一個：`App.ts` 選 `RenderSystem` 或 `ThreeRenderSystem`。

## 畫面一項一項搬

| 現有的 | 新引擎的做法 | 段 |
|---|---|---|
| 地面六圈 + 地形高度 | 一張高度圖陣列，頂點著色器讀 | 1 |
| 地面混色（草、土、水泥、碎石） | TSL 重寫 `terrain.frag`、`ground.glsl` | 1 |
| 房子（`extruded`）、窗光 | TSL 材質 + 貼圖陣列 | 1 |
| 路、標線（`projected`） | TSL 重寫 `wearRoad` | 1 |
| 透天厝、電線杆、樹、機車、人（實例） | `InstancedBufferGeometry` + TSL | 1 |
| 太陽影子 | three 的 `CSMShadowNode` | 1 |
| 天空、遠處的霧 | 先用簡單的；之後換成大氣 | 1 → 2 |
| 圍牆、樹籬（`hugging`） | 跟路同一套 | 1 |
| 水面、河岸 | 重寫 `water.glsl`、`bank.glsl` | 2 |
| 環境反光、SSAO、TAA、光暈、景深 | three 的 TSL 後製節點 | 2 |
| 手、室內、門 | 手要自己的投影；室內跟房子同材質 | 2 |
| 地圖文字、2D 地圖模式、飛機、星空、月光 | 重寫 | 3 |
| 效能：遮擋剔除、GPU 實例剔除、貼圖壓縮（KTX2） | WebGPU 才做得到的 | 3 |
| 拿掉舊引擎、`?engine=` 改成預設 three | 全部不輸現在、so 哥看過之後 | 4 |

## 檔案

| 檔 | 做什麼 |
|---|---|
| `ThreeRenderSystem.ts` | 接到遊戲：相機、光、天空、圖磚進出、實例 |
| `materials.ts`、`groundNodes.ts` | 所有材質（TSL）；一份程式 WebGPU 和 WebGL2 都能跑 |
| `GroundHeights.ts`、`ringGrid.ts` | 地面六圈的高度和格子 |
| `BuiltUpLand.ts` | 哪裡是房子和路邊（水泥、碎石） |
| `PictureArray.ts`、`layerTable.ts` | 貼圖陣列，同一張圖只存一次（舊引擎重複存） |
| `projectedRuns.ts`、`geometry.ts` | 圖磚的頂點變成 three 的 geometry |
| `thinOut.ts` | 小到看不見的不畫（一塊圖磚有幾千叢各 400 面的草） |
| `parts.ts` | 掛新東西的地方 |
| `cars.ts`、`carMaterials.ts` | 路上的車（#261）：三級遠近、每輛的漆色、輪子轉、晚上開燈 |

## 跟舊引擎不一樣的地方

- 座標：以「支點」為原點（鏡頭離開 2 公里就搬），不是以鏡頭為原點，所以圖磚不用每格重算
- 遠的影子兩格、四格才重畫一次；草叢、盆栽、電線沒有影子
- three.js 用 0.188（套件名 `three-webgpu`）；`/street/` 還是 0.170，兩個不相干

## 新舊對照（2026-12-26，假地圖，左舊右新）

![新舊對照](shots/engine-224.jpg)

軟體畫圖（沒有顯示卡，1000×600）每格毫秒，只能看大概，同一版量兩次會差三成：

| 地方 | 舊 | 新 |
|---|---|---|
| 俯看 `24.912380,121.144043,24,60,130` | 1643 | 2246（WebGPU 2398） |
| 高處 `24.91370,121.14570,25,0,250` | 1861 | 2514 |
| 平地 `24.912878,121.143494,14,0,45` | 2120 | 3599 |
| 蘆洲街上 `25.08046,121.48010,4.9,306,20` | 2225 | 6220，改用簡單模型投影子後約 4000 |

新的開了 4 倍反鋸齒（MSAA），軟體畫圖很吃虧，真的顯示卡上要另外量（`&fps`）。
