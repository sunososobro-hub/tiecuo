# 雲蓮島街區（#1194）

照原樣搬過來的廟埕（`summit`）、老街（`street`）、溪邊（`river`）、港口（`harbor`），和登山步道：南面（`south`）、南稜（`ridge`）、西面禪院（`zen`）、北面霧天梯（`mist`）、東面崖台（`dawn`）、山頂（`top`）、東南下山路（`descent`）、山腳的溪（`creek`）、兩尊崖佛和山腰的雲（`cliffs`）、藥師佛後面的山洞（`cave`）、四間小廟裡的壁畫和擺設（`altars`）、夜市和熱炒店（`night`），環島路海側（`coast1`～`coast15`）、惜錢公園（`park`）、港口運動公園（`sports`）、路邊的店和聚落（`roadside`）、鄉間小路（`lanes`）。授權跟 [`../temple/README.md`](../temple/README.md) 一樣：**不在 `LICENSE` 的 MIT 裡，也不是 CC0**，不放進 meshmoor，不要拿去別處用。

- `<區>.json`：一區一份，遊戲照這份擺。座標是島上公尺（x 東、y 高、z 南，海面 0）
  - `box` 這區的範圍；`files` 遠看（大件）和近看（小件、室內）兩個檔
  - `props` 模型庫的東西：`modelSlots.json` 的代號 → 一件一列 `[x, y, z, 轉幾弧度, 大小, 寬度另有大小時]`。**以後升級一件，就改這裡或 `config.json` 的路徑**
  - `floors` 可以站的地面，取最高的；`y1` 是斜的（`along` 沒寫是沿 z）
  - `ways` 步道：`half` 半寬、`line` 中線一點 `[x, z, 高]`；有 `laid` 的是貼地的路，只用來不長樹草
  - `solids` 擋人的：方的 `[x0, z0, x1, z1, 底, 頂]`、圓的 `[x, z, 半徑, 底, 頂]`、斜的四個角再加底、頂
  - `timed` 某些時段才有的：檔名、幾點到幾點、那時候擋人的範圍。**換營業時間改這裡**
  - `bare` 不長草的地、`pads` 整平的地
  - `water` 河、瀑布；`wood` 樹和竹子（位置在 `<區>_wood.bin`，數量照 `kinds` 的順序）
- `land.bin` 街區的細地形（1 公尺一格）、`hill.bin` 山區的（2.2 公尺一格）、`park.bin`、`sports.bin`、`court.bin` 公園和球場墊高整平的；怎麼讀在 `land.json`
- `folk.json` 島上的人和動物：誰、在哪、幾點到幾點、做什麼、說什麼。**換位置、時段、台詞，改這裡就好，不用改程式**；欄位寫在 `src/lib/scenery/folk.ts`，做法在 `docs/scenery-areas.md`「人和動物」。`folk_things.glb` 是手上拿的東西和動物，一件一個節點；出家人的長袍在模型庫（`monk_robe`）
- `play.json` 島上能做的事：在哪、按了做什麼、說什麼、座位、碑、傳送點、望遠鏡、渡船。**換位置、台詞、選項，改這裡就好**；欄位寫在 `src/lib/scenery/play.ts`，做法在 `docs/scenery-areas.md`「玩法」。`lots.json` 各廟的籤詩和解說；`play_things.glb` 銅錢、天燈、落葉這些小東西，一件一個節點
- `shows.json` 自己會動的：布袋戲（台詞、走位、鑼鼓、演出時段）、KTV 的燈、燈塔光束。欄位寫在 `src/lib/scenery/shows.ts`，做法在 `docs/scenery-areas.md`「夜生活」。`night_things.glb` 戲台的布幕、麵碗、小吃，一件一個節點；`night_*.glb`、`stage_*.glb` 是 `timed` 的那些檔
- 這些都由 `tools/scenery/` 產生，做法在 [`docs/scenery-areas.md`](../../../../docs/scenery-areas.md)。大殿裡拜拜用的東西在 `../temple/temple.json`
