# 屍戰鬼島 tiecuo

殭屍遊戲，世界是一張 3D 台灣地圖。**[▶ 開來玩](https://tin.jovenven.com)**

<img src="docs/shots/readme/demo.gif" width="100%" alt="當殭屍：沿著海邊走過一排機車">

<sub>遊戲實際畫面，軟體渲染截圖，不是真機。房子和道路資料 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者。</sub>

```mermaid
flowchart LR
  A[OpenStreetMap 等地圖資料<br>＋地形高度] --> B[切成圖磚]
  B --> C[瀏覽器生成<br>房子・道路・地形]
  C --> D[three.js 畫面<br>WebGPU / WebGL2]
  M[meshmoor<br>模型・貼圖・音效] --> D
  P[partmoor<br>共用零件] --> D
  D --> E[玩法：當殭屍・打殭屍]
```

| 當殭屍 | 打殭屍（開發中） | 進廟拜拜 |
|:---:|:---:|:---:|
| <img src="docs/shots/readme/zombie.jpg" alt="當殭屍"> | <img src="docs/shots/readme/shoot.jpg" alt="打殭屍"> | <img src="docs/shots/readme/temple.jpg" alt="進廟拜拜"> |
| **浮潛** | **街道** | **城鎮** |
| <img src="docs/shots/readme/reef.jpg" alt="浮潛"> | <img src="docs/shots/readme/street.jpg" alt="街道"> | <img src="docs/shots/readme/town.jpg" alt="城鎮"> |

<sub>小圖是開發過程中拍的遊戲畫面，版本可能和現在的不同。</sub>

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![WebGPU / WebGL2](https://img.shields.io/badge/render-WebGPU%20%2F%20WebGL2-555) ![Web](https://img.shields.io/badge/platform-%E9%9B%BB%E8%85%A6%EF%BC%8F%E6%89%8B%E6%A9%9F%E7%80%8F%E8%A6%BD%E5%99%A8-2ea44f) ![介面：繁體中文](https://img.shields.io/badge/%E4%BB%8B%E9%9D%A2-%E7%B9%81%E9%AB%94%E4%B8%AD%E6%96%87-blue)

## 授權與署名

- 程式是 MIT（[`LICENSE`](LICENSE)）；名稱、劇情、角色、音樂、主視覺保留權利（[`LICENSE-RESERVED.md`](LICENSE-RESERVED.md)）。
- Fork 自 [Streets GL](https://github.com/StrandedKitty/streets-gl)（MIT，StrandedKitty）。
- 地圖資料 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 貢獻者。
- 第三方程式的署名、地形資料來源等見下面「開發說明」。

<details>
<summary><b>開發說明（玩法細節、怎麼跑、怎麼換素材）</b></summary>

這是殭屍遊戲《屍戰鬼島》，3D 台灣地圖是它的世界：讓地圖裡的台灣長得像台灣。房子和道路資料 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 貢獻者。看成品：https://tin.jovenven.com

Fork 自 [Streets GL](https://github.com/StrandedKitty/streets-gl)（MIT，StrandedKitty）。

授權：程式是 MIT；名稱、劇情、角色、音樂、主視覺保留權利，見 [`LICENSE-RESERVED.md`](LICENSE-RESERVED.md)。

第三方程式：浮潛水下的暫代珊瑚、海綿、魚、魟魚形狀（`src/app/three/reef/standIns.ts`）移植自 [Abyssal Garden](https://github.com/Noniv/abyssal-garden)（MIT，Copyright (c) 2026 Maksymilian Dendura，全文在該檔檔頭）。

- 沒標樓高的小房子，猜成 2 到 4 層透天厝；一部分平屋頂加蓋鐵皮，外牆換成台灣常見的瓷磚色。OpenStreetMap 上有標的一律照標的畫，規則在 `src/lib/tile-processing/tile3d/taiwan`
- 電線杆、公車亭、樹這些物件都來自自家的 [meshmoor](https://github.com/sunososobro-hub/meshmoor)（CC0），從 R2 下載，抓不到就用內建的。不要放別人的模型
- 網址不帶 `#` 打開時先到首頁，背景同時載入；按「當殭屍」直接進場：你是第一個殭屍，把附近的活人都咬成同伴就贏（#728）。首頁是分成殭屍模式、放鬆模式的兩層清單（partmoor `homepage`；增刪、排序、改名改 `config.json` 的 `home`，見 `docs/tuning.md`）；打殭屍（生存）是標「測試中」的那列，第一次按先提醒（#792；`config.json` 的 `survival` 可改 `hidden`、`trial`、`full`，網址加 `?survival` 一律叫出來）；它不選角，用預設主角直接進場（#734；`src/app/menu`、`lib/game/who.ts`）；房子和路蓋好前蓋著一張進度條（`menu/entering.ts`）。舊存檔按「繼續」（標「打殭屍的進度」），開新的不會蓋掉（`lib/game/slots.ts`）。背景裡的家人在家裡（吃家裡的乾糧，離開網頁那段不吃；只有大人），機車、汽車停在門口（`lib/game/family.ts`；只有新引擎畫得出家人）。拍圖 `MENU=1 MESHMOOR=../meshmoor node tools/preview.mjs <資料夾>`
- 手機一律畫成橫的（#574、#607）：按開始會試著全螢幕並鎖橫向；網頁還是直的（鎖直向、App 內建瀏覽器），就把 `<body>` 轉 90 度，從首頁就是橫的。只有 partmoor 的 `sideways` 知道這件事（副本在 `partmoor/sideways/`，接線 `src/app/sideways.ts`，版本固定、不跟線上換版）：`innerWidth`、`clientX`、`getBoundingClientRect`、`matchMedia` 在手機上問到的都已經是橫的，照平常寫就好；樣式的 `vw`、`vh`、`env(safe-area-inset-*)` 照平常寫，打包時由 `tools/turn-loader.js` 換成變數（不要寫 `${n}vw` 這種拼出來的，換不到）。要自己貼到 `<html>` 上的東西不會跟著轉，一律放進 `<body>`。平板、電腦不管。觸控檢查：`tools/phone-touch.play.js`（怎麼跑寫在檔頭）
- 手機的按鈕（#573）：位置和大小只在 `src/lib/game/phoneControls.ts` 那張表，樣子在 `world/story/PhoneHud.scss`，接線在 `systems/PhoneHudSystem.ts`。新的動作照舊用 `getActionDock().show()`：要出現在「射」旁邊就把鍵名加進 `NearKeys`，沒加的自動收進「⋯」。`?fly`、`?debug` 用舊的排法。開車：油門按住才走，拇指可以滑到煞車再滑回（#613；`Pedals`，觸控檢查 `tools/phone-drive.play.js`）
- 起床的屋子門沒鎖，第三人稱走路，V 切第一人稱；帶 `#` 的網址，距離 100 公尺內的直接站在那一點第三人稱走路（重新整理回到同一點），更遠的照舊是飛行模式；`?fly#…` 一律飛行。飛行操作跟城下之戰一樣；按 F 切到地圖模式
- 開場只載必要的，貼圖先用模糊小圖頂著，背景慢慢換成清楚的

| 要做什麼 | 怎麼做 |
|---|---|
| 跑起來 | `npm ci`，然後 `npm run dev` |
| 換或加模型、音效、任何看得到聽得到的檔 | 先放進 meshmoor 的 `main`，再登記：照名字用的模型改 `tools/models.mjs` 的對照表，照路徑抓的檔在 `src/resources/libraryFiles.json` 加一行；跑 `node tools/library.mjs ../meshmoor`（一次更新全部打包備援和 `tools/library-list.json`；和別人撞到就重跑）。漏了 `npm test` 會紅（`library.test.ts`） |
| 換花草樹盆栽 | 改 `src/app/objects/models/plantList.ts` 的名字（行道樹、溪邊姑婆芋也在裡面），跑 `node tools/library.mjs ../meshmoor`；哪些樹算行道樹看 `config.json` 的 `streetTrees` |
| 只換東西的樣子 | 改 meshmoor 的 `main`，R2 上傳成功後預覽站（`dev.tiecuo.pages.dev`、其他 Pages 分支預覽）自動讀 `v/main.json`；正式站不跟著更新。會改到大小、原點、節點名的，要確認遊戲端相容再發版 |
| 換用哪個檔、改數值 | 改本倉庫的 [`src/resources/config.json`](src/resources/config.json)（用哪些零件、數值多少，#679），合進 `dev`、過關就自動上線。meshmoor 的 `games/tiecuo/config.json` 只剩 `info`、`groups`（圖鑑的中文名、分類）有在讀，其他是留給舊版的 |
| 正式素材升版／退版 | 預覽驗收並確認 R2 上傳成功後，改 meshmoor 的 `games/tiecuo/version.json` 的 `ref` 成已驗收 main commit；正式站（`tiecuo.pages.dev`、`tin.jovenven.com`）重開後讀該版本，不需要重新部署 Tin。新功能用到新素材時，正式升版前確認該版本包含需要的檔案；讀不到仍使用打包備援 |
| 換主角（或之後其他固定角色）的長相 | 改 `src/app/world/people/characters.ts` 那一行；模型要有 `people_clips` 的骨頭名稱、靜止時不轉、一張圖包在檔案裡（產生器 meshmoor `tools/hero/hero.py`） |
| 房門、招牌重出 GLB | 形狀在 `tools/built/`（只給這支工具用，遊戲只讀 GLB）：`node tools/export_models.mjs <資料夾>`，放進 meshmoor 的 `doors/`、`signs/`，再跑 `tools/library.mjs` |
| 合成音效匯出成 WAV | `node tools/export_sounds.mjs <資料夾>`（放在 meshmoor `base/sfx/`；改了數字要重出、推上去、更新 `src/street/sounds.js` 的 `SFX_COMMIT`） |
| 加貼圖 | 放進 meshmoor `base/textures/`，登記在 `resources.json` 和 `libraryTextures.json`，跑 `node tools/library.mjs ../meshmoor && python3 tools/textures.py` |
| 改誰能看 | 網站公開、免費，不用通行碼（owner 2026-12-25 說發布） |
| 樣品街 | `/street/`：`src/street`，不經過地圖程式，用 three.js 拼 meshmoor 的房屋零件，可以走也可以飛。是假的街，只用來快速試玩，新功能做在地圖上（`docs/test-area.md`）。零件永遠抓最新版。地面是 partmoor 的 `layerGround` 混土、草、苔、碎石，配方在 `groundLayers`；拍圖用 `node tools/street-shots.mjs <資料夾> ../meshmoor`（`PHONE=1` 手機直拿） |
| 房子裡面 | `src/street/interior.js`：每棟照自己的種子決定房型、家具、顏色和地板，樓梯走得上去；走路測試 `node tools/interior.test.mjs`。樣品街按 E 開關鐵門 |
| 更新地圖資料 | 看 `docs/map-data.md` |
| 上線 | PR 合進 `dev`：先上測試站，全綠自動升到 `main` 並上線（[`docs/dev-line.md`](docs/dev-line.md)） |

貼圖是自己畫的或用 meshmoor 的 CC0 材質，成品放在 meshmoor `base/textures/`（產生腳本在那邊的 `tools/surfaces/`），遊戲從 R2 下載，抓不到用內建的；介面字型圖 Inter 是 SIL OFL。地形高度是內政部 2026 年版 20 公尺 DTM（政府資料開放授權第 1 版，`tools/dem/build.py`），海、離島、新竹苗栗間的管制山區和台灣以外用 AWS 上的 Terrain Tiles 補（海面當 0 公尺）。地圖資料是自己切的，涵蓋全台，台灣以外還是抓它的伺服器，見 `docs/map-data.md`。

房子缺了或樓高不對，請直接到 [OpenStreetMap](https://www.openstreetmap.org/) 補。

</details>

<details>
<summary><b>Streets GL 原版 README</b></summary>

![cityscape banner](https://user-images.githubusercontent.com/48140945/235281559-9a78fdbb-7b22-4c2d-8d74-dddaf5eaece6.png)

<div align="center">
    <h1>Streets GL</h1>
    <!--<a href="https://trello.com/b/WJ1D07lT"><img src="https://img.shields.io/static/v1?label=&message=Trello%20board&logo=trello&logoColor=ffffff&color=0052CC" alt="Trello board" /></a>-->
    <a href="https://discord.gg/bewggJ3eMC"><img src="https://img.shields.io/discord/1098082266451820544.svg?label=&logo=discord&logoColor=ffffff&color=6A7EC2" alt="Discord" /></a>
    <img src="https://img.shields.io/github/license/strandedkitty/streets-gl?color=3975cf" alt="License" />
</div>
<br>

**Streets GL** is a real-time 3D map renderer built for visualizing [OpenStreetMap](https://www.openstreetmap.org/) data with a heavy focus on eye-candy features.

The whole project is written in Typescript. Rendering uses three.js with WebGPU (`src/app/three`, the default, falling back to WebGL2; see [docs/engine-three.md](docs/engine-three.md)). The original Streets GL renderer, a custom WebGL2 library with a render graph, is still available with `?engine=old`. Geometry generation is done on the fly; supported map features include but are not limited to complex building shapes (according to the de-facto standard [Simple 3D Buildings](https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings) schema), roads and paths, trees, etc.

The goals of this project include providing a way to explore the feature-rich OSM database in 3D, promoting open data, and offering a way for the mapping community to easily validate the map by visual means.

> **Warning**: This project is still in early development, expect bugs and missing features.

<div align="center">
<b><a href="https://streets.gl/">Visit streets.gl</a></b>
</div>

## ⭐ Features

This list comes from Streets GL; some effects exist only in the old renderer (`?engine=old`).

- Support for the most common OpenStreetMap features
- Configurable time of day
- Global map search powered by Nominatim
- Real-time air traffic
- Terrain with LODs
- Deferred shading with PBR
- Rich postprocessing: TAA, SSAO, depth of field, screen-space reflections, bloom
- Realistic atmosphere and aerial perspective rendering

## 🖼️ Screenshots

<img src="https://user-images.githubusercontent.com/48140945/235284116-a1730bb2-5467-486f-9aca-e7953963fe94.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235284103-0f714011-643d-4d73-a4fd-6d6881acd00b.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235284113-48afe76d-1ac9-4f00-b5cc-b4fb64587125.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235284096-b22d31cf-47c5-4237-9637-fc3de3628778.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235284120-3065b7fd-7706-4c4a-83af-a4cdb1ed7f56.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235284106-b9c0b90f-002b-47ac-a7f0-e1bd3056e2b6.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235664789-a7c19ec2-1dc3-4c03-ba4a-ee18c1cfac0d.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235664814-d2be2ac0-bfa3-4407-a3d0-bd67f10e3fd9.png" width="30%"></img> <img src="https://user-images.githubusercontent.com/48140945/235664795-219e41c8-b03f-4f4b-9972-6ce476b71e06.png" width="30%"></img>

## 💻 Minimum requirements

To run this application, you need a browser that supports WebGPU or WebGL2. It's recommended to use an up-to-date version of Google Chrome. Additionally, for a smooth experience, you will likely need a modern discrete GPU.

## 🗂️ Data sources

Streets GL uses two sources of data to render the map:

- Vector tiles generated from OpenStreetMap data using [modified Planetiler](https://github.com/strandedkitty/planetiler).
- [2026 年版全臺灣 20 公尺網格 DTM](https://data.gov.tw/dataset/178729), Ministry of the Interior, Taiwan (Open Government Data License 1.0).
- [Terrain Tiles](https://registry.opendata.aws/terrain-tiles) (Mapzen, on AWS) where the DTM has no data; [attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

Vector tiles are generated from the latest OSM data pulled from [Planet.osm](https://planet.openstreetmap.org/) or its mirrors. Water bodies formed by coastlines are filled using Shapefiles from [osmdata.openstreetmap.de](https://osmdata.openstreetmap.de/data/water-polygons.html). Currently, there's no automated pipeline to update the vector tiles, so they are updated manually 2-4 times a month.

Map tiles are served from a small Node.js server located at [tiles.streets.gl](https://tiles.streets.gl/).

## 📦 Modules

This repository includes several separable modules without any external dependencies that can be used in other projects with minimal modifications.

- [renderer](src/lib/renderer) — a simple WebGL2 renderer built from scratch, used by the old engine (`?engine=old`).
- [render-graph](src/lib/render-graph) — a minimal render graph (a.k.a. frame graph) implementation for easier rendering pipeline management. It automatically reorders render passes each frame, taking into account their dependencies, and culls out render passes that don't contribute to the final image. It also does basic memory management for framebuffers.
- [math](src/lib/math) — math utilities.
- [core](src/lib/core) — includes scene graph and some basic classes that describe a 3D scene. Depends on `math`.
- [bmfont](src/lib/bmfont) — a bitmap text geometry generator optimized for large bitmaps and real-time use.

## 💡 Contributing

Please report any bugs you find by opening a new issue (but first make sure it hasn't been reported yet). Suggestions and pull requests are also welcome.

If you want to make a significant change, please open an issue first to discuss it.

More information about contributing can be found in [CONTRIBUTING.md](CONTRIBUTING.md).

### Development

1. Clone this repository
2. Install dependencies with `npm i`
3. Run `npm run dev` to start a local development server

Known to work with Node.js 14.19.1.

## ⭐ Sponsors

- **[ONEGEO](https://onegeo.co/)**

</details>
