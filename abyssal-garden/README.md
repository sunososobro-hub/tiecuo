# abyssal-garden（整包搬進來，#1118 第 0 段）

在雲蓮島下水時（電腦和手機，要有 WebGPU）進去的水下世界。

- `source/`：原樣複製自 https://github.com/Noniv/abyssal-garden commit `a596354eff400d458bc2aeb9bdf5e0a9734b2bcf`，**一個字都不改**。MIT License, Copyright (c) 2026 Maksymilian Dendura（`LICENSE`）。
- `bridge/`：我們的。`page.js` 在打包時（`webpack.config.js`）把他的程式和下面幾個檔拼成 `build/garden/index.html`，授權全文和「有改過」放在頁首。
  - `before.js`：放在他的程式前面。停住畫面、關掉時放手、分段的節拍、叫出 worker、記每段秒數。
  - `main.js.patch.js`：打包時對他的 `main.js` 做的替換，**改了哪些都在這個檔**。只改怎麼準備，不改畫面。找不到要換的地方就打包失敗。
  - `grow.js`：兩個 worker，一個做大件模型、一個長出海底和上面的東西。內容是他的 `math.js`、`world.js` 加上從 `main.js` 切出來的三段；只在 worker 裡把 `Math.hypot` 換成直接開根號（`page.js`），快一倍。
  - `bridge.js`：放在後面，跟他自己的 `dev.js` 同一種接法。進場、停住、浮到水面通知遊戲；暫停選單（Esc）多一顆「回到島上」。
- 遊戲這邊：`src/app/three/garden.ts`（離水多遠要準備、要放手，什麼時候進去）、`gardenDoor.ts`（iframe、淡入淡出、遊戲暫停）、`gardenCover.ts`（還沒備好時的水色畫面）、`gardenStatus.ts`（水下的提示、狀態）。數值在 `src/resources/config.json` 的 `scenery.snorkel.garden`：`on` 改成 `false` 就回到 #1032 的水下；`near`／`far` 是離可下潛的水幾公尺開始準備／放掉。
- 他的聲音是程式算的，沒有音檔；在裡面時遊戲的聲音整個停掉，所以只聽得到一個。

## 怎麼準備（第 0.5 段）
1. 站在離可下潛的水 40 公尺內就開 iframe，透明、不吃點擊。上島的碼頭離水 11.5 公尺，所以一上島就開始備：原本要先往水邊走 2 公尺才備，跑幾秒就下水的人一定先看到舊的礁岸。從碼頭往內陸走的人因此也會載（頁面約 150 KB），離水 120 公尺放掉。
2. 準備時不卡遊戲：著色器非同步編譯，跟海底、大件模型同時做，不互相等；海底密度切 16 片算、一片片讀回；世界在 worker 裡長；上傳和陰影分小塊，每塊之間讓遊戲畫一格。長出來的資料和原本逐位元相同。
3. 備好就停住不畫。他的標題、進度條、選單在進場前直接隱藏（`data-behind`），不靠他的淡出動畫。下潛時遊戲停格，0.4 秒淡入。還沒備好就下潛：整個畫面馬上蓋成水色（`gardenCover.ts`），寫「水下世界準備中 N%」，遊戲停格、不畫圖，讓顯示卡和處理器全給它，好了直接淡入；看不到 #1032 的水下。等的時候左上「回到島上」（電腦也可按 E 或 Esc）會浮回水面，準備照樣繼續。開不了（沒有 WebGPU、記憶體不夠、逾時、上次當掉…）才退回 #1032 的水下，每次下水寫 8 秒原因。
4. 浮上來只是停住，馬上可以再進。離水超過 120 公尺才關掉、放掉顯示卡。

## 手機
- 固定從他的最低檔起跳，像素和看多遠由他的程式自己降（他原本的做法），選單裡的畫質鈕不顯示。
- 操作用他的：按住往前游、滑動轉方向、多按一指加速。不另外要全螢幕；直拿時遊戲已經把整頁轉橫，iframe 跟著轉。左上有「回到島上」鈕（電腦用 Esc 選單）。
- 記憶體：分級用遊戲現有的 `device`。`medium` 才在岸上背景準備；`weak`（含不報記憶體的 iPhone）踏進水裡才載，上岸 3 秒就放掉；報不到 4 GB 的完全不進。
- 開著時整頁被系統關掉、顯示卡斷線，或進去後連續 8 秒不到 10 格，就記在這支手機（`localStorage` 的 `tiecuo-garden`，30 天），之後直接走 #1032 的水下。網址加 `?garden=retry` 會清掉那一筆再試。

## 看狀態（真機回報用）
網址加 `garden=1`（例：`?mode=relax&nostats=1&garden=1`），左邊一直寫著：沒準備／載入中 N%／就緒／失敗和原因、準備花幾秒、上次下潛等幾秒、離水幾公尺、裝置分級、WebGPU 還是 WebGL2。截圖回報就好。

每段花幾秒：在測試站的主控台打 `document.querySelector('iframe[src^=garden]').contentWindow.gardenTimes`，是每段開始的秒數。

例外：這包的模型和畫法是他程式算出來的，不走 meshmoor／R2，也不進 partmoor。第 1～4 段把質感融合進來之後，這個資料夾整個刪掉。

圖（軟體 WebGPU、低細節）：`docs/shots/1118-garden-enter.jpg`、`-kelp.jpg`、`-ship.jpg`。

`docs/shots/1118-cover.jpg`：手機尺寸，還沒備好就下潛。上：原本露出的 #1032；中：現在的水色畫面；下：好了進去。
