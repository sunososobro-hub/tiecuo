# 換引擎：three.js + WebGPU（#224）

so 哥 2026-12-26 拍板。只在分支 `engine/three-webgpu` 做，**他看過才併進 main**，不部署。常把 `main` 併進來。

## 怎麼開

網址加 `?engine=three`（和其他參數一起用：`?fly&engine=three#24.91370,121.14570,25,0,250`）。沒加就是現在的引擎，一行都沒動到。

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
