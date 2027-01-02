# 重機（#1335）

騎起來的手感在 `docs/tuning.md`「重機」；這裡是看到和聽到的怎麼接。

| 什麼 | 在哪 |
|---|---|
| 車身：近、中、遠三級，拆成車身、龍頭、前後輪 | `src/app/world/street/motorcycleModel.ts` 拆，`src/app/three/motorcycles.ts` 畫；材質跟汽車共用（`carMaterials.ts`） |
| 車頭、儀表、後照鏡（第一人稱，速克達也用它） | `src/app/three/scooterCockpit.ts` |
| 騎士的坐姿和過彎內移 | `src/app/world/street/riderPose.ts` 的 `Motorcycle`、`Tuck`、`Over`；算法是 partmoor `sit` |
| 引擎聲：六檔、四段循環、收油放炮、退檔補油 | `src/lib/game/engineSound.ts` 的 `stepMotoMix`，播放在 `controls/DriveSounds.ts`；算法是 partmoor `engine` |
| 顏色 | `src/lib/game/traffic.ts` 的 `MotoPaints`（車殼），第一、第三人稱同一組；飾條固定橘色，因為中、遠景的飾條畫在貼圖裡，染不了 |
| 路上佔幾成 | `config.json` 的 `tuning.traffic.motoShare`、`motoMountainShare` |

- 掛點、輪心、轉向軸從模型檔的 `sockets` 讀；換模型時坐姿的數字要跟著改，`motorcycleModel.test.ts` 會擋。
- 龍頭繞 `steer_axis` 兩點的連線轉。輪子照車輪著地的位置，車身另外加煞車點頭。
- 騎士是三個姿勢（直坐、最右、最左）在顯示卡上照傾角混。當殭屍時改成每格算骨架（`Cast.seatRiders`）。
- 車頭的檔案全部下載、先在畫面角落一個像素裡畫，每一塊的著色器都好了才整組出現。
- 後照鏡沒有再畫一次場景：照反射方向取天空、遠處地面、路三種顏色。
- 路上的重機用的是原本那顆亂數，調比例不會改到其他車。

## 過彎輔助（#1408）

三段，設定裡「重機過彎輔助」可以換，記在瀏覽器；沒選過就照 `rideHelp.start`。

| 段 | 做什麼 | 誰預設 |
|---|---|---|
| 輕鬆 `easy` | 入彎前自動減速（按著 W 也一樣），放開方向鍵會跟著路走；彎前有牌子 | 手機、放鬆模式、其他 |
| 標準 `standard` | 只有彎前的箭頭和建議時速，超過變紅 | 電腦跑山計分 |
| 硬派 `hard` | 什麼都不幫，也不提示 | 沒有 |

- 「輕鬆」開著時畫面下方寫著「彎道降速輔助開啟中」（#1554）：按 `I`、或點那一行，換成「標準」，再一次換回來；跟設定頁是同一個選擇，會記住。拍照、選單開著時不出現。字和停幾秒在 `rideHelp.hint`。
- 有按方向鍵一律聽玩家的，手煞車、倒車、離路太遠時也不插手。直路不管。
- 算法是 partmoor `bends`（沿路接中心線、下一個彎、減速、跟路），全台的路通用；接線在 `src/app/vehicles/rideGuide.ts`，規則在 `src/lib/game/rideHelp.ts`，牌子在 `src/app/world/story/BendSign.ts`。
- 現在用哪一段：`RideSystem.helpLevel`；跑山計分的成績照它分開記。
- 反應、路肩減速、摔車畫面、提示文字不算輔助，三段都有。

`config.json` 的 `rideHelp`：

| 名字 | 做什麼 | 現在 |
|---|---|---|
| `kinds` | 哪些車有：`moto`、`scooter`、`car` | `moto` |
| `start` | 各模式的預設段：`phone`、`relax`、`race`、`zombie`、`infect`、`other` | 看上表 |
| `hold` | 輕鬆：彎裡最多用多少側向力，公尺／秒²；越小越慢、越有餘裕（輪胎抓得住 `tuning.moto.grip`，要小不少，輔助才不會讓人更快） | 5 |
| `brake` | 輕鬆：入彎前用多大的力減速，公尺／秒² | 4 |
| `follow` | 輕鬆：放手時跟路多緊，0～1 | 1 |
| `signHold` | 牌子的建議時速用多少側向力算，要比 `hold` 大一點，輕鬆段才不會一直紅 | 5.5 |
| `signBelow`、`signTurn` | 過得去比這更快（km/h）、或轉不到這麼多度的彎，不放牌子 | 95、15 |
| `signSeconds` | 幾秒前出現 | 4 |
| `hint` | 提示的字（`on`、`off`、`close`、`open`、`tapClose`、`tapOpen`；`{key}` 是按鍵）、開著時停幾秒 `onSeconds`（0＝一直）、切換後停幾秒 `afterSeconds` | 0、6 |

## 摔車和鏡頭（#1408）

- 騎在車上的就是玩家自己的身體（`Cast.putPlayerRider`），摔下來是同一個人。人還沒載到時先用路上的騎士頂著。
- 出了路面先慢下來、晃，撞到樹、牆、護欄才看 `tuning.moto.crashAt` 決定摔不摔。
- 摔車鏡頭後面被擋住時往上抬，不鑽進人和地面。騎車時鏡頭留在路面上方，不進路邊的樹叢。

圖：[過彎](shots/1408/bend.jpg)、[摔車](shots/1408/crash.jpg)、[手機直拿、橫拿](shots/1408/phone.jpg)。

## 試騎腳本

- `tools/moto-run.play.js`：會騎的人，慢慢轉方向。
- `tools/moto-people.play.js`：一般人，只有整顆的鍵、慢 0.3 秒、直路一直按 W。台 7 乙和北宜（`tools/moto-route-beiyi.json`）。
- `tools/moto-crash.play.js`：摔車前後的圖。

缺的素材：放下的側柱（模型只有收起來的）、速克達自己的車頭。

從起點騎到終點計分：[`run-score.md`](run-score.md)。
摔車後車停在哪、怎麼找、怎麼叫：[`own-ride.md`](own-ride.md)。
