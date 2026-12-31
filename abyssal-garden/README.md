# abyssal-garden（整包搬進來，#1118 第 0 段）

電腦版在雲蓮島下水時進去的水下世界。

- `source/`：原樣複製自 https://github.com/Noniv/abyssal-garden commit `a596354eff400d458bc2aeb9bdf5e0a9734b2bcf`，**一個字都不改**。MIT License, Copyright (c) 2026 Maksymilian Dendura（`LICENSE`）。
- `bridge/bridge.js`：我們的。接在他的程式後面跑，跟他自己的 `dev.js` 同一種接法：跳過開始選單、從指定位置進場、浮到水面時通知遊戲、關掉時釋放顯示卡和聲音。他的暫停選單（Esc）多一顆「回到島上」。
- `bridge/page.js`：打包時（`webpack.config.js`）把上面拼成 `build/garden/index.html`，授權全文放在頁首。
- 遊戲這邊：`src/app/three/garden.ts`（什麼時候進去）、`gardenDoor.ts`（藍色淡入淡出、iframe、暫停）。開關和進場位置在 `src/resources/config.json` 的 `scenery.snorkel.garden`；`on` 改成 `false` 就回到 #1032 的水下。
- 他的聲音是程式算的，沒有音檔；在裡面時遊戲的聲音整個停掉，所以只聽得到一個。

例外：這包的模型和畫法是他程式算出來的，不走 meshmoor／R2，也不進 partmoor。第 1～4 段把質感融合進來之後，這個資料夾整個刪掉。

圖（軟體 WebGPU、低細節）：`docs/shots/1118-garden-enter.jpg`、`-kelp.jpg`、`-ship.jpg`。
