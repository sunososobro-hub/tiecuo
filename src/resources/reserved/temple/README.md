# 雲蓮島廟口：暫用素材（#1033）

現成的暫用素材，授權還沒整理：**不在 `LICENSE` 的 MIT 裡，也不是 CC0**，不放進 meshmoor，也不要拿去別處用。正式模型到了（meshmoor #440）就換掉。

## 怎麼換

只改 [`temple.json`](temple.json)：
- `files`：代號 → 檔名（本資料夾）或 `library`（meshmoor 路徑，現成的廟零件），加尺寸（公尺）。
- `place`：每一件擺哪。座標公尺，原點在大殿平台正中的地面，+x 東、+y 上、+z 是正面；`at` 是底部中心。`library` 的件照 `height` 等比縮放。
- `floor`：平台地面高度、範圍和正面台階。`colliders`：擋人的方塊（`x0 z0 x1 z1`）和圓（`x z r`）。
- `type: standee` 是去背圖立牌，`size` 是寬、高，`tilt` 是往後仰的弧度。

換成外框大小或原點不同的模型時，`size`、`at` 一起改。

## 現況

- 遊戲裡（第 2 段）：`src/app/three/temple.ts` 只在風景模式、走近 600 公尺內才載；碰撞和台階在 `src/lib/scenery/temple.ts`。
- 落點是 `site`：島上座標（公尺，x 東、z 南），正面朝東對著港口。`level` 是整平後的地面高度，`halfX`、`halfZ` 是整平範圍的一半，`blend` 公尺內接回原地形。
- 模型庫的件寫 `slot`（`modelSlots.json` 的代號），換模型改 `config.json` 的路徑。
- 四尊立牌的大小照人物（下巴到盤腿底）對齊，不是照圖框；會跟著鏡頭轉（最多 75 度），側面不會看成一片紙。
- 大小照模型庫同類上限減量：大殿 12999 面、21 個材質、貼圖 50 萬像素、0.9 MB；小物每件 3000 面以內。
- 四尊的眼睛高度差在 0.5 公尺內、臉的大小差在一成內：地藏、文殊底下各墊一張供桌，普賢連象縮小。換圖或換模型要一起看。
- 大殿只有主殿一棟（沒有左右廂房）。四尊、供桌、跪墊、籤桌、籤筒、筊杯、蓮座分開放；殿裡的靜坐墊、鼓、吊牌等裝飾併在大殿裡。

## 拜拜（第 3 段）

- 跪墊前按 E（手機按右邊的鈕）：上香、跪拜、擲筊、抽籤、離開，電腦也可按 1～5。四尊都能拜，沒有順序、金錢、排名；推搖桿或走路鍵就是離開。
- 數值在 `temple.json` 的 `worship`：神號、多近能拜、聲音檔和音量、香煙多久。聲音走模型庫（本地副本列在 `libraryFiles.json`）；鐘聲目前用鑼聲放慢代替（meshmoor #456）。
- `fortunes.json`：觀音一百籤的傳統籤詩，只有詩文，沒有解說。
- 程式：規則在 `src/lib/scenery/worship.ts`，畫面在 `src/app/three/templeWorship.ts`、`templeSmoke.ts`，按鈕和籤詩卡在 `src/app/world/temple/WorshipPanel.ts`。
