# abyssal-garden（整包搬進來，#1118 第 0 段）

電腦版在雲蓮島下水時進去的水下世界。

- `source/`：原樣複製自 https://github.com/Noniv/abyssal-garden commit `a596354eff400d458bc2aeb9bdf5e0a9734b2bcf`，**一個字都不改**。MIT License, Copyright (c) 2026 Maksymilian Dendura（`LICENSE`）。
- `bridge/`：我們的。`page.js` 在打包時（`webpack.config.js`）把他的程式和下面幾個檔拼成 `build/garden/index.html`，授權全文和「有改過」放在頁首。
  - `before.js`：放在他的程式前面。停住畫面、關掉時放手、分段的節拍、叫出 worker、記每段秒數。
  - `main.js.patch.js`：打包時對他的 `main.js` 做的替換，**改了哪些都在這個檔**。只改怎麼準備，不改畫面。找不到要換的地方就打包失敗。
  - `grow.js`：worker。他的 `math.js`、`world.js` 加上從 `main.js` 切出來的三段，在這裡長出整個世界。
  - `bridge.js`：放在後面，跟他自己的 `dev.js` 同一種接法。進場、停住、浮到水面通知遊戲；暫停選單（Esc）多一顆「回到島上」。
- 遊戲這邊：`src/app/three/garden.ts`（離水多遠要準備、要放手，什麼時候進去）、`gardenDoor.ts`（iframe、淡入淡出、遊戲暫停）。數值在 `src/resources/config.json` 的 `scenery.snorkel.garden`：`on` 改成 `false` 就回到 #1032 的水下；`near`／`far` 是離可下潛的水幾公尺開始準備／放掉。
- 他的聲音是程式算的，沒有音檔；在裡面時遊戲的聲音整個停掉，所以只聽得到一個。

## 怎麼準備（第 0.5 段）
1. 走路靠近水邊（離可下潛的水 40 公尺內，而且比之前近了 2 公尺）才開 iframe，透明、不吃點擊。碼頭起點離水只有 11.5 公尺，所以看「有沒有往水邊走」：進內陸的人不下載、不佔顯示卡。
2. 準備時不卡遊戲：著色器非同步編譯；海底密度切 16 片算、一片片讀回；世界在 worker 裡長；上傳和陰影分小塊，每塊之間讓遊戲畫一格。長出來的資料和原本逐位元相同。
3. 備好就停住不畫。下潛時遊戲停格，0.4 秒淡入。還沒備好就先在 #1032 的水下游，備好了再淡入。
4. 浮上來只是停住，馬上可以再進。離水超過 120 公尺才關掉、放掉顯示卡。

每段花幾秒：在測試站的主控台打 `document.querySelector('iframe[src^=garden]').contentWindow.gardenTimes`，是每段開始的秒數。

例外：這包的模型和畫法是他程式算出來的，不走 meshmoor／R2，也不進 partmoor。第 1～4 段把質感融合進來之後，這個資料夾整個刪掉。

圖（軟體 WebGPU、低細節）：`docs/shots/1118-garden-enter.jpg`、`-kelp.jpg`、`-ship.jpg`。
