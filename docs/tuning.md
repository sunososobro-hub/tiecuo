# 常調參數（#416）

改 meshmoor `games/tiecuo/config.json` 的 `tuning`，推上 `main`（會傳到 R2），玩家重新整理就生效，遊戲不用部署。
R2 連不到、欄位缺漏、不是數字或超出範圍時，用遊戲內建的預設值（`src/lib/game/tuning.ts`）。改內建預設值時，`config.json` 那邊要一起改。

## 遊戲數值 `tuning.game`

| 名字 | 做什麼 | 預設 | 範圍 |
|---|---|---|---|
| `daySeconds` | 遊戲裡一天是幾秒（遊玩時間）。改了以後，存檔算出來的「第幾天」會跟著變 | 240 | 200～7200 |
| `nightShare` | 一天裡天黑佔幾成（第一天沒有黑夜） | 0.3 | 0～0.9 |
| `awaySecondsPerDay` | 離開遊戲時，現實幾秒算遊戲一天 | 3600 | 60～604800 |
| `shambleSpeed` | 殭屍走路速度，公尺/秒（沒目標時是 0.4 倍） | 0.75 | 0.1～4 |
| `sightDay` | 殭屍白天看多遠，公尺 | 14 | 1～60 |
| `sightNight` | 殭屍晚上看多遠，公尺 | 7 | 1～60 |
| `lightReach` | 晚上多遠的殭屍會朝亮燈的窗走，公尺 | 60 | 0～300 |
| `callReach` | 看到人的殭屍，多近的同伴會跟著走，公尺 | 8 | 0～50 |
| `walkNoise` | 走路聲多遠聽得到，公尺（鄰居走路是一半） | 6 | 0～30 |
| `fightNoise` | 徒手和近身打鬥多遠聽得到，公尺 | 20 | 0～100 |
| `daysWithoutFood` | 吃飽能撐幾個遊戲天（越小餓越快） | 1.5 | 0.2～10 |
| `mealValue` | 一餐補回多少飽足（1 是全飽） | 0.6 | 0.05～1 |
| `startMeals` | 新遊戲身上帶幾餐（整數） | 2 | 0～6 |
| `startMoney` | 新遊戲身上的錢 | 600 | 0～100000 |
| `daysToTurn` | 被咬幾天後變身 | 2 | 0.1～14 |
| `daysToFester` | 割傷不治，幾天後沒命 | 4 | 0.1～30 |

## 光影 `tuning.light`（只影響新引擎，`?engine=old` 不吃）

| 名字 | 做什麼 | 預設 | 範圍 |
|---|---|---|---|
| `exposure` | 整體曝光倍率（大=亮）。乘在每個時刻原本的曝光上 | 1 | 0.5～1.8 |
| `haze` | 遠處霧氣濃度倍率（0=沒有） | 1 | 0～5 |
| `mist` | 貼地晨昏薄霧濃度倍率（0=沒有） | 1 | 0～5 |
| `windowGlow` | 晚上窗燈亮度 | 1.5 | 0～6 |
| `windowLit` | 全暗時亮燈窗戶的大約比例（只有新引擎） | 0.35 | 0～1 |
| `wallNight` | 晚上樓身的微光，看得出輪廓（只有新引擎） | 0.03 | 0～0.3 |
| `glassGlow` | 玻璃帷幕大樓窗燈的亮度倍率，再乘在 `windowGlow` 上（只有新引擎） | 0.7 | 0～2 |
| `streetLampPower` | 路燈真光源強度（只有最近幾盞） | 90 | 0～400 |
| `streetPoolStrength` | 路燈照在地上那圈光的濃度 | 0.28 | 0～1 |

`startMeals`、`startMoney` 只影響新遊戲。`/street/` 試玩頁不讀這份設定。

## 材質倍率 `materials`（只影響新引擎，`?engine=old` 不吃）

和 `tuning` 同一份 `config.json`，但是最外層的另一塊。每個數字是**乘在材質原本的值上**的倍率：預設 1（畫面不變），範圍 0～3。
`roughness` 粗糙度（小=亮滑）、`metalness` 金屬度、`normal` 法線強度（0=平）。乘完的粗糙度和金屬度最多到 1。缺漏、不是數字、超出範圍或 R2 連不到時用 1。
例：`"materials": {"road": {"roughness": 0.6}}` 只讓馬路變亮，其他不動。

| 名字 | 是什麼 | 可調 | 原本的值從哪來 |
|---|---|---|---|
| `terrain` | 地形（土、草、水泥地） | `roughness` `normal` | 粗糙度寫死 0.9；法線用地面貼圖 |
| `ground` | 路邊鋪面和圍籬 | `roughness` `normal` | 貼圖（圍籬沒有法線貼圖，`normal` 只影響鋪面） |
| `road` | 馬路 | `roughness` `normal` | 粗糙度寫死 0.9（輪印、瀝青、積水在程式裡算）；法線用碎石貼圖 |
| `paint` | 路面白漆 | `roughness` | 寫死 0.85 |
| `water` | 水 | `roughness` `normal` | 寫死 0.12～0.7（泡沫）；波紋用水的貼圖 |
| `house` | 房子外牆、屋頂 | `roughness` `metalness` `normal` | 貼圖（含走近換的高解析牆面） |
| `model` | 街上擺的模型 | `roughness` | 寫死 0.8 |
| `foliage` | 模型植物的葉和花盆 | `roughness` | 寫死 0.95 |
| `tree` | 遠一點的行道樹 | `roughness` | 寫死 0.9 |
| `wire` | 電線 | `roughness` | 寫死 0.8 |
| `car` | 車身 | `roughness` `metalness` `normal` | 貼圖；沒貼圖的用模型檔裡的數值 |
| `glass` | 車窗、燈罩 | `roughness` | 寫死 0.08（金屬度 0） |
| `person` | 人和殭屍 | `roughness` `normal` | 有貼圖的用貼圖；其他寫死 0.8（血 0.45），沒有法線貼圖 |
| `hands` | 第一人稱的手和手上的東西 | `roughness` | 程式裡每件各給一個數 |

沒有倍率的：森林（partmoor `forest`，非 PBR 材質，法線彎曲 0.42 寫在零件裡）、房間內裝、路燈光暈、平面地圖（不受光的材質）。

## 選角頁版面 `tuning.choose`（#427）

同一份 `config.json` 的 `tuning` 底下。桌機、直拿、橫拿共用一組值。x、y、bottom 是占人物舞台的百分比。換背景圖和面板底圖見 [`choose-page.md`](choose-page.md)。

| 名字 | 做什麼 | 預設 | 範圍 |
|---|---|---|---|
| `shade` | 背景壓暗程度（0=不壓，壓在背景上、人物下面） | 0 | 0～0.9 |
| `standX` | 圓台左右移（正=右） | 0 | -40～40 |
| `standBottom` | 圓台離舞台底部多高 | 4.5 | 0～60 |
| `standSize` | 圓台大小倍率 | 1 | 0.3～2 |
| `personX` | 人物左右移（正=右） | 0 | -40～40 |
| `personY` | 人物上下移（正=上） | 0 | -30～30 |
| `personSize` | 人物大小倍率（腳的位置不動；大於 1 可能切到頭） | 1 | 0.5～1.5 |
| `panelWidth` | 右側資料面板寬（百分比；直拿時面板在下面，不用） | 42 | 28～60 |
| `panelDark` | 面板多暗 | 0.92 | 0～1 |
