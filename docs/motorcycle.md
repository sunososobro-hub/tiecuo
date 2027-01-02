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

缺的素材：放下的側柱（模型只有收起來的）、速克達自己的車頭。

摔車後車停在哪、怎麼找、怎麼叫：[`own-ride.md`](own-ride.md)。
