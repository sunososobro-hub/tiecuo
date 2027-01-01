# 試作區：固定拿來拍圖和檢查的一小塊

owner 2026-12-25：不用樣品接，直接做在地圖上；整個套用很大，先做一小塊（issue #55）。

## 規矩
- 新功能直接做在主地圖，全台生效（so 哥 2026-12-25，#108）
- 可共用的邏輯放 partmoor，模型用 meshmoor
- `/street/` 只用來快速試玩，不是功能的落腳處
- 單上的「去哪看」如果要 so 哥等時間或跑流程，一律附 `?debug` 連結（#338），例如 https://tin.jovenven.com/?debug#24.90678,121.14600,4.9,60,20 ：進場就是第 2 天白天，面板可以跳天數、拿武器、叫殭屍、傳送，用另一份存檔。網址直接帶狀態：`&day=1` 到 `3`、`&night`、`&arm=billhook|knife|bat|tool|pistol|rifle`、`&dead=5`（隻數）、`&ride=moto`（坐在重機上，停在最近的路、面向網址的方向，#1335），例如 `?debug&day=3&night&arm=pistol&dead=5#…`；要先看首頁加 `&menu=1`
- `?debug` 裡先打開「測試模式」的「點地面看材質」（預設關，#1207），再點／按地面，看得到那裡是什麼材質、用哪些貼圖檔、那些檔還用在哪，同材質的地面整片變粉紅（#458，只有新引擎）。卡片上也有那塊地的 OSM 物件編號和材質怎麼選的（#460，寫法見 `map-rules.md`「地面用哪個材質」）。**路面、地面整片桃紅色就是這個，不是缺貼圖**：關掉或按卡片的 ✕ 就恢復。開著的時候點地面不會鎖滑鼠。材質表在 `src/app/three/groundCatalog.ts`，改了地面的畫法要一起改

## 範圍（遊戲起點 `Config.StartPosition` 周圍約 300 公尺見方）

| | 值 |
|---|---|
| 中心 | 24.91370, 121.14570 |
| 緯度 | 24.91235 到 24.91505 |
| 經度 | 121.14421 到 121.14719 |

打開：https://tin.jovenven.com/#24.91370,121.14570,25,0,250

還沒看過這塊的線上實景（房子夠不夠多、路好不好走）。不合適就改這裡的座標。

店家和公共建築（#243）：網址加 `?stores`，起點那一格的房子各換上一種（車站、消防隊、派出所、加油站、大賣場、超市、郵局、銀行、超商兩款、速食、早餐、飲料、咖啡、小吃、零售），只給看樣子用，不是真的店。打開：https://tin.jovenven.com/?stores&fly#24.91370,121.14570,40,0,260 （還沒上線）。真的店平常就照圖上的點出現，規則在 [`map-rules.md`](map-rules.md)「店家和公共建築」

第二塊：蘆洲的熱鬧街道（#91），只做街景。規則在 [`map-rules.md`](map-rules.md)「熱鬧街道」。打開：https://tin.jovenven.com/#25.08046,121.48010,4.9,306,20

## 重機測試路段（#1335）

台 7 乙線，三民往大埔，約 5 公里、12 個彎。數值在 `tuning.moto`（[`tuning.md`](tuning.md)）：

https://tin.jovenven.com/?debug&day=1&ride=moto&nostats=1#24.84278,121.33326,5,330,0

- 改了手感就跑 `tools/moto-run.play.js`（用法在檔案開頭）：自動騎完，列出每個彎的入彎速度、最大傾角、有沒有出路面。路線在 `tools/moto-route.json`（© OpenStreetMap 貢獻者，ODbL）；`MOTO_SHOTS` 會停在指定的彎拍第一、第三人稱。

## 101 固定機位（#420）

信義路五段、市府路口一帶，面向東北東 65°。寫實畫面的改前改後都拍這裡：

https://tin.jovenven.com/?debug&day=1#25.03306,121.56330,5,65,40

- 網址有 `?debug`：天空固定，白天每次同一個太陽位置；加 `&night` 是固定的晚上（台灣 23:00）。時間面板還是可以手動改。
- 沒有 `?debug`：天空和太陽跟著真實時間走。拍圖要固定光線就用 `?debug`，或 `tools/preview.mjs` 的 `TIME=`。

## 搬移清單（現在在 `/street/`，之後搬進地圖；一次搬一樣）

| 樣品街有的 | 程式 | 地圖現況 |
|---|---|---|
| 地面土、草、苔、碎石混色 | `street.js` 的 `groundLayers` | 有（#31）；路面的土、碎石、補丁、褪色標線也有，全圖生效 |
| 草葉片 | `grass.js` | 有（#223，新引擎，全台）：空地、公園、草地、水泥縫和牆腳；只畫鏡頭附近，人走過會撥開（`three/grass.ts`、長在哪 `three/grassLand.ts`，partmoor `grass`） |
| 房子裡面：房型、家具、樓梯、二樓以上 | `interior.js`、`street.js` 的 `furnish` | 一樓走得進去、依房型擺家具：圖上畫的大房子（`openBuilding.ts`）和零件透天厝（`partHouse.ts`，整面鐵捲門進出）；門關著，走到門口按 E 試門把，約六成鎖著（估的；`doors.ts`）；屋內牆漆、磁磚或木地板、踢腳板、窗、日光燈、門框每戶固定（新引擎 `three/interiors.ts`，#194）；隔間、樓梯、二樓以上走得上去、下得來（新引擎，#14，見 `map-rules.md`「樓梯和樓上」） |
| 鐵捲門按 E 開關 | `street.js` | 有（#223，全台的零件透天厝）：站在鐵捲門前或屋裡按 E 或按鈕，整面拉上去、拉下來，有聲音；鎖著的只會晃；半開的那兩種房型沒鎖（`interiors/shutters.ts`、`three/shutters.ts`）。圖上畫的大房子，鐵捲門還是畫在牆上的 |
| 第一人稱雙手 | `people.js` 的 `createHands` | 試作區走路時有空手的雙手，會擺、低頭抬起、不穿牆（`app/world/hands`、`HandsSystem.ts`，#18）；手上拿得到菜刀、球棒、棍子、手槍、步槍（`zombie-town.md`「打鬥和槍」），按左鍵（或「揮」鈕）揮、耗體力、打得到殭屍、打鬥聲引牠們過來（`lib/game/fight.ts`，#37）；手上的傷還沒有 |
| 有名有臉的鄰居、傷口、包紮 | `people.js`、`street.js` 的 `CAST` | 全台有（#286，新引擎）：前臂上看得到咬痕、割傷、抓傷、繃帶；藏傷的穿長袖，按 I 才會捲起袖子舉手給你看，文字和畫面讀同一份資料（`lib/game/inspect.ts` 的 `hurtOf`、`app/world/people/armWear.ts`）；查看和說話時顯示名字，同一人每次一樣（`lib/game/names.ts`）。舊引擎只有文字。臉的精細度是 #234。圖 `docs/shots/286-wounds.jpg` |
| 殭屍：追、咬、延後變身 | `people.js`、`street.js` 的 `DEAD` | 全台有（#4）：慢、成群、看得到聽得到、咬了 2 天後變身、拿傢伙能打、晚上家裡開燈會引來（`lib/game/dead.ts`、`app/world/dead`） |
| 機場新聞、第一天、鄰居兩種態度 | `story.js`（時間表、台詞，不靠 three.js，可直接用）、`people.js` 的口罩手套 | 全台有新聞、第一天、兩種態度和台詞（`app/world/story`）；謹慎的戴口罩手套、兩手提袋、盯著你、提早回家；路上有車和機車、爆發後停在路邊（`app/systems/StreetSystem.ts`、`lib/game/traffic.ts`）；第 2 天過完店裡賣完；菜市場、早餐店也能買；在家拿著工具能釘門窗（#24；花錢、水、藥是 #64）。車是 meshmoor 的寫實車（#261，種類在 `lib/game/cars.ts`） |
| 走路手感、手機按鈕 | `street.js`、partmoor `input` | 有走路和撞牆（`WalkCollision.ts`）、右下角按鈕（#271）、上下樓（#14） |
| 腳步聲、風聲、靜音鈕 | `sounds.js`（partmoor `sound`） | 全台落地走路有（`app/controls/WalkSounds.ts`，#45） |
| 從店家拿食物 | （直接做在地圖）`lib/game/foraging.ts` | 走路時，便利商店、超市 25 公尺內可以拿；藥局拿藥、空屋翻吃的和藥（`supplies.ts` 的帳本扣），有存檔 |

全台的路人來自 `lib/game/households.ts` 的帳本，每人綁一棟房子（#30，`app/world/people/Settlement.ts`）；圖上標成學校、工廠、廟等用途的不住人（`NonHomeKinds`），左上角「活人」是 300 公尺內的住戶。

房屋零件、電線杆兩邊已經在用。地圖不是 three.js（自寫 WebGL2），畫面程式要改寫，不能直接複製。
