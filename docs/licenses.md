# 授權盤點（2026-12-25，#8）

結論：貼圖和模型已是自己的或 CC0。商用前要處理：兩個圖示（#40）、別人的免費伺服器（#41，做法已定，程式待改）、授權聲明頁（#42）。這是工程盤點，不是法律意見。

## 檔案（src/resources 和打包內容）

| 檔案 | 來源 | 授權 | 商用 |
|---|---|---|---|
| `textures/surfaces`、`buildings`、`starmap`、`data`（Inter 圖除外） | 自己畫（`tools/own_textures.py`、`ground.py`）或 meshmoor 材質；本次在空資料夾重跑過，都產得出來 | 自己的／CC0 | 可 |
| `textures/data/Inter-Regular.webp`、`Inter-Regular.json` | Inter 字型做的字圖 | SIL OFL 1.1 | 可，附聲明 |
| `models/`、`models.json`、`houseParts.json`，以及執行時從 models.jovenven.com 抓的模型、貼圖 | meshmoor | CC0 | 可 |
| `placeholders.json` | 由上面的貼圖產生 | 同原圖 | 可 |
| `images/favicon.png` | 本專案換過 | 自己的 | 可 |
| `images/osm.png` | Streets GL 原檔，OSM 標誌 | OSMF 商標 | 只限連到 OSM，#40 |
| `images/id.png` | Streets GL 原檔，iD 編輯器圖示 | 本次沒查到單獨授權 | 換掉，#40 |
| `colors.json`、`shaders/`、其他程式 | Streets GL 與本專案 | MIT（`LICENSE` 保留） | 可，附聲明 |
| `partmoor/` | 自家；內含 nipplejs 1.0.4 | MIT | 可，附聲明 |
| Google Fonts 的 Inter（`src/index.html` 連外） | Google | SIL OFL 1.1 | 可 |

## npm 套件（`dependencies` 含間接）

授權讀自各套件的 package.json。沒有只限 GPL 的套件。

| 授權 | 套件 |
|---|---|
| MIT | react、react-dom、recoil、rbush、dagre、dagre-d3、astronomy-bundle、react-icons、react-loading-skeleton、straight-skeleton、polybooljs 等 |
| ISC | d3 系列、earcut、polylabel 等 |
| BSD | pbf、d3 部分模組、simplify-js、suncalc（README 寫 BSD） |
| Unlicense | robust-predicates |

另外打進網站的開發套件：three（MIT，`/street/`）、pmtiles（BSD-3-Clause）。

react-icons 的圖示各有授權：Ant Design、Ionicons、Feather 是 MIT；Material、Grommet 是 Apache-2.0；**Font Awesome、IcoMoon 是 CC BY 4.0（IcoMoon 也可選 GPL），要標出處**（#42）。

## 地圖與高度資料

| 資料 | 授權 | 商用 |
|---|---|---|
| OpenStreetMap、Overture 房子輪廓 | ODbL（畫面右下角標示不能拿掉） | 可，相同方式分享 |
| Shi 等人東亞房子 | CC BY 4.0 | 可，已標出處 |
| 內政部 20 m DTM | 政府資料開放授權第 1 版 | 可，已標出處 |
| Terrain Tiles（DTM 缺的地方） | 各來源不同，見下 | 可，要標出處 |

### Esri Terrain3D（#22 第 1 步）

結論：**不能當成可免費商用**。程式現在不登入、不帶金鑰直接抓 `elevation3d.arcgis.com`。

- Esri 的說明寫這些高度服務「free for users with an ArcGIS Online subscription account」，要登入；商用要看主合約：<https://desktop.arcgis.com/en/arcmap/latest/manage-data/raster-and-images/faqs-for-world-elevation-services.htm>
- 主合約（查到的是 2015 年版）：使用者要是授權的人（匿名使用者另有適用條件），要標示 Esri：<https://www.esri.com/content/dam/esrisites/en-us/media/legal/ma-translations-2015-12/english.pdf>
- Terrain 3D 項目頁（這次讀不到內文，沒核對）：<https://www.arcgis.com/home/item.html?id=7029fb60158543ad845c7e1527af11e4>

**已換掉（#22 第 2、3 步）**，改用下面的 Terrain Tiles。

### Terrain Tiles

AWS 開放資料 `elevation-tiles-prod`（<https://registry.opendata.aws/terrain-tiles>），不用帳號和金鑰。授權跟著各來源：<https://github.com/tilezen/joerd/blob/master/docs/attribution.md>。台灣一帶主要是 SRTM（公有領域）和 ETOPO1（公有領域）；台灣以外有些來源是 CC BY 或類似條款，要標出處，畫面右下角的「Terrain Tiles」連到該清單。收費前若開放台灣以外，要把出處全文放進授權聲明頁（#42）。

## 執行時連到的服務（#41）

2026-12-25 決定，一律不用付費服務。這裡只定做法，程式還沒改。

| 服務 | 現在用在哪 | 條款 | 決定 |
|---|---|---|---|
| tiecuo-map、models.jovenven.com | 自己的地圖、模型 | 自己的 | 保留 |
| tiles.streets.gl | 台灣以外或自己的地圖抓不到時的圖磚、`vector.timestamp`、`vehicles`（飛機，`enabled` 固定 false，沒在抓） | 沒找到使用條款 | **拿掉**：遊戲只在台灣，自己的圖資涵蓋全台。代價：台灣以外空白、R2 掛了沒有備援。`tools/map/check.mjs` 切圖時的比對不在執行時，這次不動 |
| nominatim.openstreetmap.org | 搜尋、存地點時查地名 | 全站合計每秒 1 次、禁自動完成、要能不更新程式就關掉、可能隨時停：<https://operations.osmfoundation.org/policies/nominatim/> | **保留，要改**：現在是停打字 1 秒就送出，改成按 Enter 才查。「不更新就能關」還沒做 |
| tile.openstreetmap.org | 2D 地圖 | 商用沒有禁止，但不保證可用、可能直接擋；要有 OSM 標示和 Referer，不能預抓：<https://operations.osmfoundation.org/policies/tiles/> | **保留**：免費、只抓畫面上的。被擋就拿掉 2D 底圖 |
| overpass-api.de | 「附近這一區」找補給（地圖圖資不走這裡） | 不鼓勵給網站或 App 用，商用幾乎都算違反：<https://wiki.openstreetmap.org/wiki/Overpass_API> | **拿掉** |
| overpass.kumi.systems（現在是 Private.coffee） | 找補給的備援 | 可商用、免註冊；大量查詢要先通知；無保證、可隨時停：<https://osm.hpi.de/overpass/index.html> | **暫時改用這個**（網址換成 `overpass.private.coffee`）；之後**換自己的**：切圖時一起切補給點放 R2（動 `tools/map/`，要 `needs-owner`） |
| overpass.openstreetmap.ru | 找補給的備援 | 沒查到 | **拿掉** |

注意：找補給現在會問清單上全部三台，設定裡停用的也問。地圖圖資不用 Overpass，設定裡的伺服器清單對地圖沒有作用。

收費前要做完：拿掉和改用上面那幾項、Nominatim 的 Enter 與遠端開關，再看一次各家條款。
