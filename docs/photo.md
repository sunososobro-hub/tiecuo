# 拍照（#1405）

放鬆模式右上角的相機鈕。全台的放鬆模式都有：綠島、雲蓮島、坐列車。其他模式沒有這顆鈕。

- **風景照**：介面全部收起來，可以轉鏡頭、縮放（滑桿、兩指、滾輪），按快門存下一格。看到什麼就存什麼，所以拍照時拿掉畫面上的顆粒和 CSS 濾鏡。
- **自拍**：按「自拍」，第一次先說明鏡頭畫面怎麼處理，同意才開前鏡頭；人從自己的房間裡切出來，疊在遊戲風景前面。風景是「站在這裡往後看」的那一面；坐列車時背對窗，背景是原本看出去的窗外。手機轉方向，背景跟著轉（陀螺儀，iPhone 會另外問一次）。
  - 單指拖、兩指縮放人像，翻轉、大小、亮度、柔膚；人的亮度和色調自動靠近風景的光。
  - 預設只有真人和風景；「角色入鏡」打開，遊戲的人也站進來，滑桿改成調遠近。坐車時沒有這顆。
  - 開不了鏡頭（沒有鏡頭、不給權限、LINE／Threads 的內建瀏覽器、被嵌在別站）會說一句原因，照樣能拍風景照。
- 出圖右下角有小字：地名、網址、地圖出處（© OpenStreetMap 等，ODbL 要標；完整清單在網站上）。不出現遊戲名稱。
- 分享用系統的分享；不支援就下載。照片只在玩家的裝置上，遊戲不存、不上傳。
- 手機直拿時頁面不轉橫（`sideways.hold('portrait')`），所以能拍直的照片；離開就恢復。
- 離開後視角回到進去前；坐在列車上時車已經往前開，只恢復是不是第一人稱。

## 隱私

- 鏡頭、去背、照片都留在這台裝置：不上傳、不存檔、不進統計、不進問題回報的截圖（回報只讀遊戲那張畫布，人像在另一張）。
- 只有按了自拍才要權限、才下載去背的程式和模型；之前對外沒有任何請求。
- 關鏡頭、離開拍照、切到別的分頁或 App、離開頁面，鏡頭的每個 track 都停掉。
- 統計只有「開、拍、分享」按過沒有。
- 以上都有測試：`src/app/photo/selfie.test.ts`、partmoor `test/selfie.mjs`。

## 程式

| 檔 | 做什麼 |
|---|---|
| `src/app/photo/PhotoMode.ts` | 進出、快門、縮放、按鍵；按了相機鈕才下載 |
| `src/app/photo/PhotoScreen.ts`、`.scss` | 按鈕和剛拍的照片 |
| `src/app/photo/Selfie.ts`、`SelfiePanel.ts` | 自拍：開關鏡頭、每格去背和疊圖；按鈕和說明 |
| `src/app/photo/lens.ts` | 鏡頭的約定：`FreeControlsNavigator` 每格收尾問一次，走路和坐車都經過。鏡頭移開的距離算在 `boom` 裡，所以人站在哪、別的系統看到的都不變 |
| `src/lib/photo/` | 地名、縮放的換算、設定值、自拍時鏡頭站哪（`selfieView.ts`） |
| `partmoor/selfie/` | partmoor 的 `photo`（出圖、小字、下載、人像圖層）、`frontcam`（前鏡頭）、`cutout`（去背和柔邊）、`phoneturn`（轉手機），隨網站打包，不走線上版 |

快門會先用這台裝置最清楚的解析度畫幾格（`photoFrame.isSharp`，不管當時畫質降到哪一級），再存下一格：`screenshot.ts` 的 `onNextFrame` 在畫完的同一段程式裡交出畫布，晚一點讀就是黑圖。WebGPU 和 WebGL2 都走這裡。

## 設定 `photo`（`src/resources/config.json`）

| 名字 | 意思 |
|---|---|
| `fov` | 畫面上下看多寬，度：拉到最近、最遠 |
| `mark` | 小字裡的網址 |
| `file` | 下載的檔名 |
| `selfie.fov` | 自拍時上下看多寬，度 |
| `selfie.distance` | 角色入鏡時鏡頭離它多遠，公尺：最近、最遠、一開始 |
| `selfie.height`、`look` | 角色入鏡時鏡頭多高、看它身上哪個高度，公尺 |
| `selfie.clear` | 鏡頭離地至少多高，公尺 |
| `selfie.figure` | 角色站在畫面左邊算起的哪裡，0～1 |
| `selfie.bright`、`size` | 亮度、人像大小的上下限 |

## 怎麼拍圖檢查

```
REAL=1 ENGINE=three MESHMOOR=../meshmoor WALK=link QUERY='mode=relax&nostats=1' PLAY=tools/photo.play.js node tools/preview.mjs out green=22.65498,121.47393,5,15,30
```

加 `GPU=webgl` 是 WebGL2；`PHONE=1 SIZE=390x760` 直拿、`SIZE=844x390` 橫拿。會檢查按鈕互不相蓋、沒有別的介面、照片不是一片同色、離開後介面回來。

自拍用 `PLAY=tools/selfie.play.js CAMERA=<影片.mjpeg>`（Chromium 的假鏡頭）：會檢查按下去之前沒有請求、先出現說明、按鈕互不相蓋、離開後鏡頭關了、沒有送出像照片那麼大的東西。`BOARD=1` 先上列車，`FIGURE=1` 多拍一張角色入鏡。

## 還不知道的

- 自拍開著時真手機每秒幾張：**未實測**。軟體繪圖的機器上去背每秒 8～10 次；跑不動時 partmoor `cutout` 自己降級。
- LINE、Threads 內建瀏覽器實際開不開得了鏡頭：未實測，只測過「開不了」時的說明。
