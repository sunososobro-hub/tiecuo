# 拍照（#1405）

放鬆模式右上角的相機鈕。全台的放鬆模式都有：綠島、雲蓮島、坐列車。其他模式沒有這顆鈕。

- **風景照**：介面全部收起來，可以轉鏡頭、縮放（滑桿、兩指、滾輪），按快門存下一格。看到什麼就存什麼，所以拍照時拿掉畫面上的顆粒和 CSS 濾鏡。
- 出圖右下角有小字：地名、網址、地圖出處（© OpenStreetMap 等，ODbL 要標；完整清單在網站上）。不出現遊戲名稱。
- 分享用系統的分享；不支援就下載。照片只在玩家的裝置上，遊戲不存、不上傳。
- 手機直拿時頁面不轉橫（`sideways.hold('portrait')`），所以能拍直的照片；離開就恢復。
- 離開後視角回到進去前；坐在列車上時車已經往前開，只恢復是不是第一人稱。

## 程式

| 檔 | 做什麼 |
|---|---|
| `src/app/photo/PhotoMode.ts` | 進出、快門、縮放、按鍵；按了相機鈕才下載 |
| `src/app/photo/PhotoScreen.ts`、`.scss` | 按鈕和剛拍的照片 |
| `src/app/photo/lens.ts` | 鏡頭的約定：`FreeControlsNavigator` 每格收尾問一次，走路和坐車都經過。鏡頭移開的距離算在 `boom` 裡，所以人站在哪、別的系統看到的都不變 |
| `src/lib/photo/` | 地名、縮放的換算、設定值 |
| `partmoor/selfie/` | partmoor 的 `photo`（出圖、小字、下載），隨網站打包，不走線上版 |

快門會先用這台裝置最清楚的解析度畫幾格（`photoFrame.isSharp`，不管當時畫質降到哪一級），再存下一格：`screenshot.ts` 的 `onNextFrame` 在畫完的同一段程式裡交出畫布，晚一點讀就是黑圖。WebGPU 和 WebGL2 都走這裡。

## 設定 `photo`（`src/resources/config.json`）

| 名字 | 意思 |
|---|---|
| `fov` | 畫面上下看多寬，度：拉到最近、最遠 |
| `mark` | 小字裡的網址 |
| `file` | 下載的檔名 |

## 怎麼拍圖檢查

```
REAL=1 ENGINE=three MESHMOOR=../meshmoor WALK=link QUERY='mode=relax&nostats=1' PLAY=tools/photo.play.js node tools/preview.mjs out green=22.65498,121.47393,5,15,30
```

加 `GPU=webgl` 是 WebGL2；`PHONE=1 SIZE=390x760` 直拿、`SIZE=844x390` 橫拿。會檢查按鈕互不相蓋、沒有別的介面、照片不是一片同色、離開後介面回來。
